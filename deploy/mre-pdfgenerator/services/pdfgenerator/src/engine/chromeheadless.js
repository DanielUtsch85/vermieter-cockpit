// Vermieter Cockpit overlay (backlog VC-X-93; docs/development/betrieb.md §11.7): this file is
// services/pdfgenerator/src/engine/chromeheadless.js of MicroRealEstate 479d0ad703436071b64dfdf4e48321c121d8efb5 (the
// pinned image), changed only in generate(): the HTML and the PDF file of a document must lie inside their directories
// (TEMPORARY_DIRECTORY, PDF_DIRECTORY), checked on the resolved paths, a second line behind the checks of the route
// (src/routes/documents.js) and of the file name (data/index.js).
// This is our own change against the MIT-licensed base 479d0ad; no code of MRE 1.x is used (it is under another
// licence, docs/development/betrieb.md §11.7). deploy/mre-pdfgenerator/vcx93-pdf-route.patch holds the change;
// .github/scripts/mre-overlay-check.sh checks it reproduces this file from the original. The overlay stays as long as
// 479d0ad is the base (VC-X-06: MRE 1.x is excluded).
import { logger, Service } from '@microrealestate/common';
import fileUrl from 'file-url';
import fs from 'fs';
import path from 'path';
import puppeteer from 'puppeteer';

const BROWSER = {
  INSTANCE: null,
  ARGS: [
    '--allow-pre-commit-input',
    '--autoplay-policy=user-gesture-required',
    '--block-new-web-contents',
    '--disable-features=IsolateOrigins',
    '--disable-accelerated-2d-canvas',
    '--disable-background-networking',
    '--disable-background-timer-throttling',
    '--disable-backgrounding-occluded-windows',
    '--disable-breakpad',
    '--disable-client-side-phishing-detection',
    '--disable-component-extensions-with-background-pages',
    '--disable-component-update',
    '--disable-crash-reporter',
    '--disable-crashpad-forwarding',
    '--disable-default-apps',
    '--disable-dev-shm-usage',
    '--disable-domain-reliability',
    '--disable-extensions',
    '--disable-features=AudioServiceOutOfProcess',
    '--disable-features=AutofillServerCommunication',
    '--disable-features=InterestFeedContentSuggestions',
    '--disable-features=Translate',
    '--disable-features=CalculateNativeWinOcclusion',
    '--disable-features=CertificateTransparencyComponentUpdater',
    '--disable-features=DestroyProfileOnBrowserClose',
    '--disable-features=MediaRouter',
    '--disable-features=PaintHolding',
    '--disable-features=site-per-process',
    '--disable-gpu',
    '--disable-hang-monitor',
    '--disable-ipc-flooding-protection',
    '--disable-notifications',
    '--disable-offer-store-unmasked-wallet-cards',
    '--disable-partial-raster',
    '--disable-popup-blocking',
    '--disable-print-preview',
    '--disable-prompt-on-repost',
    '--disable-renderer-backgrounding',
    '--disable-session-crashed-bubble',
    '--disable-setuid-sandbox',
    '--disable-site-isolation-trials',
    '--disable-skia-runtime-opts',
    '--disable-software-rasterizer',
    '--disable-speech-api',
    '--disable-sync',
    '--enable-automation',
    '--enable-low-end-device-mode',
    '--hide-scrollbars',
    '--ignore-gpu-blacklist',
    '--metrics-recording-only',
    '--mute-audio',
    '--no-default-browser-check',
    '--no-first-run',
    '--no-pings',
    '--no-sandbox',
    '--no-service-autorun',
    '--no-zygote',
    '--noerrdialogs',
    '--password-store=basic',
    //'--single-process',  --> crash browser if activated
    '--use-gl=swiftshader',
    '--use-mock-keychain'
  ]
};

export async function start() {
  const { CHROMIUM_BIN } = Service.getInstance().envConfig.getValues();
  try {
    BROWSER.INSTANCE = await puppeteer.launch({
      executablePath: CHROMIUM_BIN || null,
      headless: true,
      args: BROWSER.ARGS
    });
    BROWSER.INSTANCE.on('error', (error) =>
      logger.error('chromium error:', error)
    );
    BROWSER.INSTANCE.on('disconnected', () =>
      logger.warn('chromium has been disconnected')
    );
  } catch (error) {
    logger.error('something went wrong when starting chromium', error);
  }
}

export async function stop() {
  try {
    if (BROWSER.INSTANCE) {
      await BROWSER.INSTANCE.close();
      await BROWSER.INSTANCE.process()?.kill(9);
    }
  } catch (error) {
    logger.error(error);
  }
}

export async function generate(documentId, html, fileName) {
  if (!BROWSER.INSTANCE) {
    throw new Error('chromium has not been started');
  }

  const page = await BROWSER.INSTANCE.newPage();
  page.on('error', (error) => {
    logger.error('chromium page error', error);
  });

  const { TEMPORARY_DIRECTORY, PDF_DIRECTORY } =
    Service.getInstance().envConfig.getValues();
  const html_file = path.join(TEMPORARY_DIRECTORY, `${fileName}.html`);
  const pdf_file = path.join(PDF_DIRECTORY, `${fileName}.pdf`);
  // VC-X-93: both files stay inside their directories
  for (const [directory, file] of [
    [TEMPORARY_DIRECTORY, html_file],
    [PDF_DIRECTORY, pdf_file]
  ]) {
    if (!path.resolve(file).startsWith(path.resolve(directory) + path.sep)) {
      await page.close();
      throw new Error('document file outside its directory');
    }
  }

  logger.debug(`writing ${html_file} on disk`);
  fs.writeFileSync(html_file, html, 'utf8');
  logger.debug('write html done');

  const pageUrl = fileUrl(html_file);
  logger.debug(`chromium navigating to ${pageUrl}`);
  await page.goto(pageUrl);

  logger.debug(`chromium started generating pdf for ${pageUrl}`);
  const buffer = await page.pdf({
    format: 'A4',
    printBackground: true
  });
  fs.writeFileSync(pdf_file, buffer);
  logger.debug(`done ${pdf_file}`);

  await page.close();

  return pdf_file;
}
