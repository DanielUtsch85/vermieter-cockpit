// Vermieter Cockpit overlay (issue #396, backlog VC-X-82; docs/development/betrieb.md §11.7): this file is
// services/pdfgenerator/src/routes/documents.js of MicroRealEstate 479d0ad703436071b64dfdf4e48321c121d8efb5 (the pinned
// image), changed only so that the PDF route passes the realm that Middlewares.checkOrganization() authorized
// (req.realm) on to the data of the document, which reads the tenant by id and realm (data/index.js).
// This is our own change against the MIT-licensed base 479d0ad. The problem was reported upstream as
// microrealestate/microrealestate#273, named here only as the place it was found; no code of MRE 1.x is used (it is
// under another licence, docs/development/betrieb.md §11.7). deploy/mre-pdfgenerator/realm-396.patch holds the change;
// .github/scripts/mre-overlay-check.sh checks it reproduces this file from the original. The overlay stays as long as
// 479d0ad is the base (VC-X-06: MRE 1.x is excluded).
// Issue #398 (deploy/mre-pdfgenerator/realm-398.patch, on top of realm-396.patch): the Realm of the list, update and
// delete routes is req.realm instead of the organizationid header, and a file document's url must lie in the upload
// folder of its own Realm to be stored, read or deleted (_isOwnFile).
// VC-X-93 (deploy/mre-pdfgenerator/vcx93-pdf-route.patch, on top of realm-398.patch): the PDF route takes only the four
// document types of the pinned templates, a tenant id and a term of digits; anything else is answered 404 before a
// template, data module or file name is built from it (data/index.js, src/engine/chromeheadless.js).
import * as pdf from '../pdf.js';
import * as s3 from '../utils/s3.js';
import {
  Collections,
  Format,
  logger,
  Middlewares,
  Service,
  ServiceError
} from '@microrealestate/common';
import express from 'express';
import fs from 'fs-extra';
import Handlebars from 'handlebars';
import moment from 'moment';
import path from 'path';
import uploadMiddleware from '../utils/uploadmiddelware.js';

// VC-X-93: what the PDF route accepts. The landlord app asks for a term of 10 digits (YYYYMMDDHH), its accounting page
// for a year of 4 digits; data/index.js selects the rents whose term starts with it.
const PDF_DOCUMENT_TYPES = ['invoice', 'rentcall', 'rentcall_reminder', 'rentcall_last_reminder'];
const PDF_TENANT_ID = /^[0-9a-f]{24}$/i;
const PDF_TERM = /^\d{4,10}$/;

// issue #398: a file document's url is a path inside the upload folder of its own Realm (`<name>-<realm id>/…`, as the
// upload route builds it): relative, no empty, `.` or `..` segment, no backslash or NUL, and a first folder that ends
// with this Realm's id (the name part may have changed since). Anything else is never read, deleted or stored.
function _isOwnFile(realm, url) {
  if (typeof url !== 'string' || /[\\\0]/.test(url)) {
    return false;
  }
  const segments = url.split('/');
  return (
    segments.length > 1 &&
    segments.every((segment) => segment && segment !== '.' && segment !== '..') &&
    segments[0].endsWith(`-${realm._id}`)
  );
}

async function _getTempate(organization, templateId) {
  const template = await Collections.Template.findOne({
    _id: templateId,
    realmId: organization._id
  }).lean();

  return template;
}

async function _getTemplateValues(organization, tenantId, leaseId) {
  const tenant = await Collections.Tenant.findOne({
    _id: tenantId,
    realmId: organization._id
  })
    .populate('properties.propertyId')
    .lean();

  const lease = await Collections.Lease.findOne({
    _id: leaseId,
    realmId: organization._id
  }).lean();

  // compute rent, expenses and surface from properties
  const PropertyGlobals = tenant.properties.reduce(
    (acc, { rent, expenses = [], property: { surface } }) => {
      acc.rentAmount += rent;
      acc.expensesAmount +=
        expenses.reduce((sum, { amount }) => {
          sum += amount;
          return sum;
        }, 0) || 0;
      acc.surface += surface;
      return acc;
    },
    { rentAmount: 0, expensesAmount: 0, vatAmount: 0, surface: 0 }
  );

  // manage legacy discount
  if (tenant.discount) {
    PropertyGlobals.rentAmount -= tenant.discount;
  }

  // manage vat
  if (tenant.isVat && tenant.vatRatio) {
    PropertyGlobals.vatAmount =
      Math.round(
        (PropertyGlobals.rentAmount + PropertyGlobals.expensesAmount) *
          tenant.vatRatio *
          100
      ) / 100;
  }

  const landlordCompanyInfo = organization.companyInfo
    ? {
        ...organization.companyInfo,
        capital: organization.companyInfo.capital
          ? Format.formatCurrency(
              organization.locale,
              organization.currency,
              organization.companyInfo.capital
            )
          : ''
      }
    : null;

  moment.locale(organization.locale);
  const today = moment();
  const templateValues = {
    current: {
      date: today.format('LL'),
      day: today.format('D'),
      month: today.format('MMMM'),
      year: today.format('YYYY'),
      location: organization.addresses?.[0]?.city
    },

    landlord: {
      name: organization.name,
      contact: organization.contacts?.[0] || {},
      address: organization.addresses?.[0] || {},
      companyInfo: landlordCompanyInfo
    },

    tenant: {
      name: tenant?.name,

      companyInfo: {
        legalRepresentative: tenant?.manager,
        legalStructure: tenant?.legalForm,
        capital: tenant?.capital
          ? Format.formatCurrency(
              organization.locale,
              organization.currency,
              tenant.capital
            )
          : '',
        ein: tenant?.siret,
        dos: tenant?.rcs
      },

      address: {
        street1: tenant?.street1,
        street2: tenant?.street2,
        zipCode: tenant?.zipCode,
        city: tenant?.city,
        state: tenant?.state,
        country: tenant?.country
      },

      contacts:
        tenant?.contacts.map(({ contact, email, phone }) => ({
          name: contact,
          email,
          phone
        })) || []
    },

    properties: {
      total: {
        surface: Format.formatNumber(
          organization.locale,
          PropertyGlobals.surface
        ),
        rentAmount: Format.formatCurrency(
          organization.locale,
          organization.currency,
          PropertyGlobals.rentAmount
        ),
        expensesAmount: Format.formatCurrency(
          organization.locale,
          organization.currency,
          PropertyGlobals.expensesAmount
        ),
        allInclusiveRentAmount: Format.formatCurrency(
          organization.locale,
          organization.currency,
          PropertyGlobals.rentAmount + PropertyGlobals.expensesAmount
        ),
        allInclusiveRentWithVATAmount: Format.formatCurrency(
          organization.locale,
          organization.currency,
          PropertyGlobals.rentAmount +
            PropertyGlobals.expensesAmount +
            PropertyGlobals.vatAmount
        )
      },
      list: tenant?.properties.map(
        ({
          propertyId: {
            name,
            description,
            type,
            surface,
            phone,
            address,
            digicode,
            price
          }
        }) => ({
          name,
          description,
          type,
          rent: Format.formatCurrency(
            organization.locale,
            organization.currency,
            price
          ),
          surface: Format.formatNumber(organization.locale, surface),
          phone,
          address,
          digicode
        })
      )
    },

    lease: {
      name: lease?.name,
      description: lease?.description,
      numberOfTerms: lease?.numberOfTerms,
      timeRange: lease?.timeRange,
      beginDate: moment(tenant.beginDate).format('LL'),
      endDate: moment(tenant.endDate).format('LL'),
      deposit: Format.formatCurrency(
        organization.locale,
        organization.currency,
        tenant.guaranty || 0
      )
    }
  };
  return templateValues;
}

function _resolveTemplates(element, templateValues) {
  if (element.content) {
    element.content = element.content.map((childElement) =>
      _resolveTemplates(childElement, templateValues)
    );
  }

  if (element.type === 'template') {
    element.type = 'text';
    element.text = Handlebars.compile(element.attrs.id)(templateValues) || ' '; // empty text node are not allowed in tiptap editor
    // TODO check if this doesn't open XSS issues
    element.text = element.text.replace(/&#x27;/g, "'");
    delete element.attrs;
  }
  return element;
}

export default function () {
  /**
   * routes:
   * GET    /documents                         -> JSON
   * GET    /documents/:id                     -> JSON | pdf | image file
   * GET    /documents/:document/:id/:term     -> pdf file
   * POST   /documents/upload                  -> JSON
   * (input: FormData with pdf or image file)
   * POST   /documents                         -> JSON
   * (input: Document model)
   * PATCH  /documents                         -> JSON
   * input: Document model
   * DELETE /documents/:ids
   */
  const { UPLOADS_DIRECTORY } = Service.getInstance().envConfig.getValues();
  const documentsApi = express.Router();

  documentsApi.get(
    '/:document/:id/:term',
    Middlewares.asyncWrapper(async (req, res) => {
      try {
        logger.debug(`generate pdf file for ${JSON.stringify(req.params)}`);
        const { document, id, term } = req.params;
        if (!PDF_DOCUMENT_TYPES.includes(document) || !PDF_TENANT_ID.test(id) || !PDF_TERM.test(term)) {
          throw new Error('document not found');
        }
        // the realm the middleware authorized, read with the tenant (issue #396)
        const authorizedRealmId = req.realm ? req.realm._id : undefined;
        const pdfFile = await pdf.generate(req.params.document, { ...req.params, realmId: authorizedRealmId });
        return res.download(pdfFile);
      } catch (error) {
        throw new ServiceError(error, 404);
      }
    })
  );

  documentsApi.get(
    '/',
    Middlewares.asyncWrapper(async (req, res) => {
      const organizationId = req.realm._id;

      const documentsFound = await Collections.Document.find({
        realmId: organizationId
      });
      if (!documentsFound) {
        throw new ServiceError('document not found', 404);
      }

      return res.status(200).json(documentsFound);
    })
  );

  documentsApi.get(
    '/:id',
    Middlewares.asyncWrapper(async (req, res) => {
      const documentId = req.params.id;

      if (!documentId) {
        logger.error('missing document id');
        throw new ServiceError('missing fields', 422);
      }

      let documentFound = await Collections.Document.findOne({
        _id: documentId,
        realmId: req.realm._id
      });

      if (!documentFound) {
        logger.warn(`document ${documentId} not found`);
        throw new ServiceError('document not found', 404);
      }

      if (documentFound.type === 'text') {
        return res.status(200).json(documentFound);
      }

      if (documentFound.type === 'file') {
        if (!documentFound?.url) {
          logger.error('document url required');
          throw new ServiceError('missing fields', 422);
        }

        if (documentFound.url.indexOf('..') !== -1) {
          logger.error('document url invalid containing ".."');
          throw new ServiceError('missing fields', 422);
        }

        if (!_isOwnFile(req.realm, documentFound.url)) {
          logger.warn(`document ${documentId} points outside its realm`);
          throw new ServiceError('document not found', 404);
        }

        // first try to download from file system
        const filePath = path.join(UPLOADS_DIRECTORY, documentFound.url);
        if (fs.existsSync(filePath)) {
          try {
            return fs.createReadStream(filePath).pipe(res);
          } catch (error) {
            logger.error(
              `cannot download file ${documentFound.url} from file system`,
              error
            );
            throw new ServiceError('cannot download file', 404);
          }
        }

        // otherwise download from s3
        if (s3.isEnabled(req.realm.thirdParties.b2)) {
          try {
            return s3
              .downloadFile(req.realm.thirdParties.b2, documentFound.url)
              .pipe(res);
          } catch (error) {
            logger.error(
              `cannot download file ${documentFound.url} from s3`,
              error
            );
            throw new ServiceError('cannot download file', 404);
          }
        }
      }

      logger.error(`document ${documentId} not found`);
      throw new ServiceError('document not found', 404);
    })
  );

  documentsApi.post(
    '/upload',
    uploadMiddleware(),
    Middlewares.asyncWrapper(async (req, res) => {
      const key = [req.body.s3Dir, req.body.fileName].join('/');
      if (s3.isEnabled(req.realm.thirdParties.b2)) {
        try {
          const data = await s3.uploadFile(req.realm.thirdParties.b2, {
            file: req.file,
            fileName: req.body.fileName,
            url: key
          });
          return res.status(201).send(data);
        } catch (error) {
          throw new ServiceError(error, 500);
        } finally {
          try {
            fs.removeSync(req.file.path);
          } catch (err) {
            // catch error and do nothing
          }
        }
      } else {
        return res.status(201).send({
          fileName: req.body.fileName,
          key
        });
      }
    })
  );

  documentsApi.post(
    '/',
    Middlewares.asyncWrapper(async (req, res) => {
      const dataSet = req.body || {};

      if (!dataSet.tenantId) {
        logger.error('missing tenant Id to generate document');
        throw new ServiceError('missing fields', 422);
      }

      if (!dataSet.leaseId) {
        logger.error('missing lease Id to generate document');
        throw new ServiceError('missing fields', 422);
      }

      let template;
      if (dataSet.templateId) {
        template = await _getTempate(req.realm, dataSet.templateId);
        if (!template) {
          throw new ServiceError('template not found', 404);
        }
      }

      const documentToCreate = {
        realmId: req.realm._id,
        tenantId: dataSet.tenantId,
        leaseId: dataSet.leaseId,
        templateId: dataSet.templateId,
        type: dataSet.type || template.type,
        name: dataSet.name || template.name,
        description: dataSet.description || ''
      };

      if (documentToCreate.type === 'text') {
        documentToCreate.contents = '';
        documentToCreate.html = '';
        if (template) {
          const templateValues = await _getTemplateValues(
            req.realm,
            dataSet.tenantId,
            dataSet.leaseId
          );

          documentToCreate.contents = _resolveTemplates(
            template.contents,
            templateValues
          );
        }
      }

      if (documentToCreate.type === 'file') {
        documentToCreate.mimeType = dataSet.mimeType || '';
        documentToCreate.expiryDate = dataSet.expiryDate || '';
        documentToCreate.url = dataSet.url || '';
        if (!_isOwnFile(req.realm, documentToCreate.url)) {
          logger.error('document url outside the realm');
          throw new ServiceError('missing fields', 422);
        }
        if (dataSet.versionId) {
          documentToCreate.versionId = dataSet.versionId;
        }
      }

      const createdDocument =
        await Collections.Document.create(documentToCreate);
      return res.status(201).json(createdDocument);
    })
  );

  documentsApi.patch(
    '/',
    Middlewares.asyncWrapper(async (req, res) => {
      const organizationId = req.realm._id;
      if (!req.body._id) {
        logger.error('document id is missing');
        throw new ServiceError('missing fields', 422);
      }

      const doc = req.body || {};

      if (!['text'].includes(doc.type)) {
        throw new ServiceError('document cannot be modified', 405);
      }

      const updatedDocument = await Collections.Document.findOneAndUpdate(
        {
          _id: doc._id,
          realmId: organizationId
        },
        {
          $set: {
            ...doc,
            realmId: organizationId
          }
        },
        { new: true }
      );

      if (!updatedDocument) {
        throw new ServiceError('document not found', 404);
      }

      return res.status(201).json(updatedDocument);
    })
  );

  documentsApi.delete(
    '/:ids',
    Middlewares.asyncWrapper(async (req, res) => {
      const organizationId = req.realm._id;
      const documentIds = req.params.ids.split(',');

      // fetch documents
      const documents = await Collections.Document.find({
        _id: { $in: documentIds },
        realmId: organizationId
      });

      // delete documents from file systems
      documents.forEach((doc) => {
        if (
          doc.type !== 'file' ||
          doc.url.indexOf('..') !== -1 ||
          !_isOwnFile(req.realm, doc.url)
        ) {
          return;
        }
        const filePath = path.join(UPLOADS_DIRECTORY, doc.url);
        if (fs.existsSync(filePath)) {
          fs.unlinkSync(filePath);
        }
      });

      // delete document from s3
      if (s3.isEnabled(req.realm.thirdParties?.b2)) {
        const urlsIds = documents
          .filter((doc) => doc.type === 'file' && _isOwnFile(req.realm, doc.url))
          .map(({ url, versionId }) => ({ url, versionId }));

        s3.deleteFiles(req.realm.thirdParties.b2, urlsIds).catch((err) => {
          logger.error('error deleting files from s3', err);
        });
      }

      // delete documents from mongo
      const result = await Collections.Document.deleteMany({
        _id: { $in: documentIds },
        realmId: organizationId
      });

      if (!result.acknowledged) {
        throw new ServiceError('document not found', 404);
      }

      return res.sendStatus(204);
    })
  );

  return documentsApi;
}
