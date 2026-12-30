import busboy from 'busboy';
import express, { type Request, type Router } from 'express';
import { z } from 'zod';
import {
  type ConflictingTransaction,
  type GetImportBatch,
  type ImportBankStatement,
  IMPORT_BATCH_STATUSES,
  type ImportBatch,
  type ImportBatchSummary,
  type ListImportBatches,
  type ListReviewItems,
  type ResolveReviewItem,
  type ReviewItem,
} from '../application/index.js';
import { principalOf } from './access-middleware.js';
import { sendError } from './errors.js';
import { readRouteInput } from './route-input.js';
import { anyOf } from './transaction-dto.js';
import { fieldErrors, jsonBody, NO_QUERY, PAGING, parse, readBody, readQuery, refuseQuery, RESOURCE_ID, sendValidationError } from './validation.js';

/** Upper bound of an uploaded statement, enforced while streaming, before any parsing. */
export const MAX_IMPORT_FILE_BYTES = 5 * 1024 * 1024;
const MAX_METADATA_BYTES = 64 * 1024;
/** Boundaries and part headers of a two-part upload, generously. */
const MULTIPART_OVERHEAD_BYTES = 16 * 1024;

/**
 * The `metadata` part: the import target and adapter, plus the adapter's own
 * options (e.g. `columnMapping`) at the same level (api-design.md §32.1).
 */
export const metadataSchema = z
  .object({
    financialAccountId: z.string().regex(RESOURCE_ID),
    adapterId: z.string().min(1).max(100),
    adapterVersion: z.string().min(1).max(20),
  })
  .passthrough();

const listQuery = z.object({ status: z.enum(['PENDING', 'RESOLVED']).optional() });
/** `GET /imports` (§32.6): both filters optional and combined with AND, `status` any of a comma-separated list; §58W's paging. */
const batchListQuery = z.object({
  financialAccountId: z.string().regex(RESOURCE_ID).optional(),
  status: anyOf(IMPORT_BATCH_STATUSES).optional(),
  ...PAGING,
});
/** Exported for its type only (client-contract.ts `ResolveInputDto`). */
export const resolveBody = z.object({ resolution: z.enum(['CREATE', 'SKIP']) }).strict();

export interface ImportCommands {
  readonly importStatement: ImportBankStatement;
  readonly getBatch: GetImportBatch;
  readonly listBatches: ListImportBatches;
  readonly listReviewItems: ListReviewItems;
  readonly resolveReviewItem: ResolveReviewItem;
}

type Upload =
  | {
      readonly kind: 'OK';
      readonly metadata: string | undefined;
      readonly file: Buffer | undefined;
      readonly filename: string | null;
    }
  | { readonly kind: 'TOO_LARGE' }
  | { readonly kind: 'INVALID'; readonly message: string };

/** Bank Import API (api-design.md §32). */
export function importRoutes(commands: ImportCommands): Router {
  const router = express.Router();

  router.post('/imports/bank-transactions', (req, res, next) => {
    const query = readQuery(NO_QUERY, req);
    if (!query.ok) {
      // §58W: the upload is not read for a refused query; end the connection instead of draining it.
      res.setHeader('Connection', 'close');
      refuseQuery(res, query);
      return;
    }
    readUpload(req)
      .then((upload) => {
        if (upload.kind === 'TOO_LARGE') {
          // The rest of the body is not read: end the connection instead of draining it.
          res.setHeader('Connection', 'close');
          sendError(res, 413, 'VALIDATION_ERROR', 'The uploaded file is too large.', { maxBytes: MAX_IMPORT_FILE_BYTES });
          return undefined;
        }
        if (upload.kind === 'INVALID') {
          sendError(res, 400, 'VALIDATION_ERROR', upload.message);
          return undefined;
        }
        const missing = [
          ...(upload.metadata === undefined ? [{ field: 'metadata', code: 'REQUIRED' }] : []),
          ...(upload.file === undefined ? [{ field: 'file', code: 'REQUIRED' }] : []),
        ];
        if (missing.length > 0 || upload.metadata === undefined || upload.file === undefined) {
          sendValidationError(res, missing);
          return undefined;
        }
        let json: unknown;
        try {
          json = JSON.parse(upload.metadata);
        } catch {
          sendValidationError(res, [{ field: 'metadata', code: 'INVALID_FORMAT' }]);
          return undefined;
        }
        const parsed = parse(metadataSchema, json);
        if (!parsed.success) {
          sendValidationError(res, fieldErrors(parsed.error));
          return undefined;
        }
        const { financialAccountId, adapterId, adapterVersion, ...options } = parsed.data;
        return commands
          .importStatement({
            principal: principalOf(res),
            financialAccountId: financialAccountId.toLowerCase(),
            adapterId,
            adapterVersion,
            options,
            file: upload.file,
            sourceFilename: upload.filename,
          })
          .then((batch) => {
            res.status(201).json(toDto(batch));
          });
      })
      .catch(next);
  });

  // §32.6 (#369, VC-X-74): the Realm's batches, newest first, without their rows. Its own path, never `/:importBatchId`.
  router.get('/imports', (req, res, next) => {
    const input = readRouteInput(req, res, { querySchema: batchListQuery });
    if (input === undefined) return;
    const { financialAccountId, status, page, pageSize } = input.queryData;
    commands
      .listBatches({
        principal: principalOf(res),
        filter: {
          ...(financialAccountId === undefined ? {} : { financialAccountId: financialAccountId.toLowerCase() }),
          ...(status === undefined ? {} : { statuses: status }),
        },
        page: { page, pageSize },
      })
      .then((result) => {
        res.json({ items: result.items.map(toSummaryDto), page: result.page, pageSize: result.pageSize, total: result.total });
      })
      .catch(next);
  });

  router.get('/imports/:importBatchId', (req, res, next) => {
    const query = readQuery(NO_QUERY, req);
    const id = req.params['importBatchId'] ?? '';
    if (!RESOURCE_ID.test(id)) {
      sendValidationError(res, [{ field: 'importBatchId', code: 'INVALID_FORMAT' }]);
      return;
    }
    if (refuseQuery(res, query)) return;
    commands
      .getBatch({
        principal: principalOf(res),
        importBatchId: id.toLowerCase(),
      })
      .then((batch) => {
        res.json(toDto(batch));
      })
      .catch(next);
  });

  router.get('/imports/:importBatchId/review-items', (req, res, next) => {
    const query = readQuery(listQuery, req);
    const id = req.params['importBatchId'] ?? '';
    if (!RESOURCE_ID.test(id)) {
      sendValidationError(res, [{ field: 'importBatchId', code: 'INVALID_FORMAT' }]);
      return;
    }
    if (refuseQuery(res, query)) return;
    commands
      .listReviewItems({
        principal: principalOf(res),
        importBatchId: id.toLowerCase(),
        ...(query.data.status === undefined ? {} : { status: query.data.status }),
      })
      .then(({ items, conflicting }) => {
        const byId = new Map(conflicting.map((t) => [t.id, t]));
        res.json({ importBatchId: id.toLowerCase(), items: items.map((item) => toItemDto(item, byId)) });
      })
      .catch(next);
  });

  router.post('/imports/:importBatchId/review-items/:reviewItemId/resolve', jsonBody('1kb'), (req, res, next) => {
    const query = readQuery(NO_QUERY, req);
    const batchId = req.params['importBatchId'] ?? '';
    const itemId = req.params['reviewItemId'] ?? '';
    const ids = [
      ...(RESOURCE_ID.test(batchId) ? [] : [{ field: 'importBatchId', code: 'INVALID_FORMAT' }]),
      ...(RESOURCE_ID.test(itemId) ? [] : [{ field: 'reviewItemId', code: 'INVALID_FORMAT' }]),
    ];
    if (ids.length > 0) {
      sendValidationError(res, ids);
      return;
    }
    if (refuseQuery(res, query)) return;
    const body = readBody(resolveBody, req);
    if (!body.ok) {
      // An invalid resolution value, and an unknown field, is a validation issue of the request content (§32.2 → 422; §58X).
      sendError(res, 422, 'VALIDATION_ERROR', 'Validation failed.', { fields: body.errors });
      return;
    }
    commands
      .resolveReviewItem({
        principal: principalOf(res),
        importBatchId: batchId.toLowerCase(),
        reviewItemId: itemId.toLowerCase(),
        resolution: body.data.resolution,
      })
      .then(({ item, replayed }) => {
        if (replayed) res.setHeader('Idempotent-Replayed', 'true');
        res.json(toItemDto(item, new Map()));
      })
      .catch(next);
  });

  return router;
}

/**
 * Reads the multipart body: one `metadata` field and one `file` part. The file
 * is capped while streaming, so an oversized upload is never held in memory.
 */
function readUpload(req: Request): Promise<Upload> {
  return new Promise((resolve) => {
    // A declared length beyond file + metadata + multipart framing is refused before reading anything.
    const declared = Number(req.headers['content-length']);
    if (Number.isFinite(declared) && declared > MAX_IMPORT_FILE_BYTES + MAX_METADATA_BYTES + MULTIPART_OVERHEAD_BYTES) {
      resolve({ kind: 'TOO_LARGE' });
      return;
    }
    let parser: busboy.Busboy;
    try {
      parser = busboy({
        headers: req.headers,
        // busboy reports `partsLimit` once the count reaches the limit, so 3 flags a third part.
        limits: {
          files: 1,
          fields: 1,
          parts: 3,
          fileSize: MAX_IMPORT_FILE_BYTES,
          fieldSize: MAX_METADATA_BYTES,
        },
      });
    } catch {
      resolve({
        kind: 'INVALID',
        message: 'Expected a multipart/form-data upload.',
      });
      return;
    }
    let metadata: string | undefined;
    let file: Buffer | undefined;
    let filename: string | null = null;
    let failure: Upload | undefined;
    const fail = (upload: Upload) => {
      failure ??= upload;
    };

    parser.on('field', (name, value, info) => {
      if (name !== 'metadata') fail({ kind: 'INVALID', message: `Unexpected part "${name}".` });
      else if (info.valueTruncated) fail({ kind: 'INVALID', message: 'The metadata part is too large.' });
      else metadata = value;
    });
    parser.on('file', (name, stream, info) => {
      if (name !== 'file') {
        fail({ kind: 'INVALID', message: `Unexpected part "${name}".` });
        stream.resume();
        return;
      }
      const chunks: Buffer[] = [];
      stream.on('data', (chunk: Buffer) => chunks.push(chunk));
      stream.on('limit', () => {
        // Stop at the limit; reading on would only hold the connection for bytes we discard.
        req.unpipe(parser);
        resolve({ kind: 'TOO_LARGE' });
      });
      stream.on('close', () => {
        file = Buffer.concat(chunks);
        filename = info.filename ? info.filename.slice(0, 255) : null;
      });
    });
    const limited = () =>
      fail({
        kind: 'INVALID',
        message: 'Expected exactly one metadata part and one file part.',
      });
    parser.on('partsLimit', limited);
    parser.on('filesLimit', limited);
    parser.on('fieldsLimit', limited);
    parser.on('error', () => {
      fail({ kind: 'INVALID', message: 'Malformed multipart body.' });
      resolve(failure as Upload);
    });
    parser.on('close', () => {
      resolve(failure ?? { kind: 'OK', metadata, file, filename });
    });
    req.pipe(parser);
  });
}

/** A batch as listed by `GET /imports` (§32.6): the single read without `rows` and `continuity`; exported for its type (client-contract.ts). */
export function toSummaryDto(batch: ImportBatchSummary) {
  return {
    importBatchId: batch.id,
    mreRealmId: batch.mreRealmId,
    financialAccountId: batch.financialAccountId,
    adapterId: batch.adapterId,
    adapterVersion: batch.adapterVersion,
    sourceFilename: batch.sourceFilename,
    contentHash: batch.contentHash,
    status: batch.status,
    transactionCount: batch.transactionCount,
    duplicateCount: batch.duplicateCount,
    needsReviewCount: batch.needsReviewCount,
    errorCount: batch.errorCount,
    skippedCount: batch.skippedCount,
    importedAt: batch.importedAt.toISOString(),
    importedBy: batch.importedBy,
    // VC-X-75: `YYYY-MM-DD` as every booking date; both null when no row of the batch counts (§32.6).
    firstBookingDate: batch.firstBookingDate,
    lastBookingDate: batch.lastBookingDate,
  };
}

/** The batch as answered by the upload and `GET /imports/{id}`; exported for its type (client-contract.ts). */
export function toDto(batch: ImportBatch) {
  return {
    ...toSummaryDto(batch),
    rows: batch.rows,
    // generic-csv v2 (§70.6): null when the file had no balance column or no valid row with a balance.
    continuity: batch.continuity,
    // VC-X-77: which of the two, null while there is a report (and for v2 batches stored before migration 0079).
    continuityMissing: batch.continuityMissing,
  };
}

/** A review item as listed and resolved; exported for its type (client-contract.ts). */
export function toItemDto(item: ReviewItem, transactions: ReadonlyMap<string, ConflictingTransaction>) {
  return {
    reviewItemId: item.id,
    importBatchId: item.importBatchId,
    financialAccountId: item.financialAccountId,
    adapterId: item.adapterId,
    adapterVersion: item.adapterVersion,
    status: item.status,
    ambiguityReason: item.ambiguityReason,
    normalizedRow: item.normalizedRow,
    conflictingTransactionIds: item.conflictingTransactionIds,
    // The other side of the decision, next to the row (only in the list).
    ...(transactions.size === 0
      ? {}
      : {
          conflictingTransactions: item.conflictingTransactionIds.flatMap((id) => {
            const t = transactions.get(id);
            return t === undefined ? [] : [toConflictDto(t)];
          }),
        }),
    priorReviewItemIds: item.priorReviewItemIds,
    resolution: item.resolution,
    resolvedByAccountId: item.resolvedBy,
    resolvedAt: item.resolvedAt?.toISOString() ?? null,
    createdTransactionId: item.createdTransactionId,
    createdAt: item.createdAt.toISOString(),
  };
}

/** A conflicting Transaction next to a review item; exported for its type (client-contract.ts). */
export function toConflictDto(t: ConflictingTransaction) {
  return {
    transactionId: t.id,
    importBatchId: t.importBatchId,
    bookingDate: t.bookingDate,
    valueDate: t.valueDate,
    amount: t.amount.toJSON(),
    direction: t.direction,
    counterpartyNameRaw: t.counterpartyNameRaw,
    counterpartyIbanRaw: t.counterpartyIbanRaw,
    description: t.description,
    externalTransactionId: t.externalTransactionId,
  };
}
