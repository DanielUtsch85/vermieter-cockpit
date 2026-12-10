/** How long the file's object URL lives after the click: long enough for every browser to start the download. */
export const OBJECT_URL_LIFETIME_MS = 60_000;

/**
 * Hands a downloaded file to the browser as a download (`<a download>` on an object URL): the file was fetched with the
 * session's token and Realm header, which a plain link to the API could not send (Issue #441). The URL is revoked after
 * `OBJECT_URL_LIFETIME_MS`, so the file does not stay in memory.
 */
export function saveFile(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), OBJECT_URL_LIFETIME_MS);
}
