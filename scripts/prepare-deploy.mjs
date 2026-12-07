import { readFile, writeFile } from 'node:fs/promises';

const version = process.env.DEPLOY_VERSION || '';
if (!/^[a-f0-9]{7,40}$/i.test(version)) {
  throw new Error('DEPLOY_VERSION must be a Git commit SHA.');
}

const indexPath = new URL('../index.html', import.meta.url);
let indexHtml = await readFile(indexPath, 'utf8');
if ((indexHtml.match(/\?v=dev/g) || []).length !== 2) {
  throw new Error('Expected version placeholders for the stylesheet and app entry in index.html.');
}
indexHtml = indexHtml.replaceAll('?v=dev', `?v=${version}`);
await writeFile(indexPath, indexHtml);

const serviceWorkerPath = new URL('../service-worker.js', import.meta.url);
let serviceWorker = await readFile(serviceWorkerPath, 'utf8');
if (!serviceWorker.includes("const BUILD_VERSION = 'dev';")) {
  throw new Error('Service worker build version placeholder is missing.');
}
serviceWorker = serviceWorker.replace("const BUILD_VERSION = 'dev';", `const BUILD_VERSION = '${version}';`);
await writeFile(serviceWorkerPath, serviceWorker);
