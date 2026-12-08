import { readdir, readFile, writeFile } from 'node:fs/promises';
import { relative, sep, join } from 'node:path';
import { fileURLToPath } from 'node:url';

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

const serviceWorkerPath = new URL('../service-worker.js', import.meta.url);
let serviceWorker = await readFile(serviceWorkerPath, 'utf8');
if (!serviceWorker.includes("const BUILD_VERSION = 'dev';")) {
  throw new Error('Service worker build version placeholder is missing.');
}
serviceWorker = serviceWorker.replace("const BUILD_VERSION = 'dev';", `const BUILD_VERSION = '${version}';`);

const sourceRoot = fileURLToPath(new URL('../src/', import.meta.url));
async function listSourceModules(directory) {
  const entries = await readdir(directory, { withFileTypes:true });
  const nested = await Promise.all(entries.map(async (entry) => {
    const filePath = join(directory, entry.name);
    if (entry.isDirectory()) return listSourceModules(filePath);
    if (!entry.isFile() || !/\.(?:js|mjs)$/i.test(entry.name)) return [];
    const relativePath = relative(sourceRoot, filePath).split(sep).join('/');
    return relativePath === 'app.js' ? [] : [relativePath];
  }));
  return nested.flat().sort();
}

const sourceModules = await listSourceModules(sourceRoot);
if (!sourceModules.length) throw new Error('No source modules were found under src/.');
const startMarker = '// __SRC_ASSETS_START__';
const endMarker = '// __SRC_ASSETS_END__';
const startIndex = serviceWorker.indexOf(startMarker);
const endIndex = serviceWorker.indexOf(endMarker);
if (startIndex < 0 || endIndex <= startIndex || serviceWorker.indexOf(startMarker, startIndex + startMarker.length) >= 0) {
  throw new Error('Service worker source asset markers are missing or duplicated.');
}
const moduleLines = sourceModules.map((path) => `  ${JSON.stringify(`./src/${path}`)}`).join(',\n');
serviceWorker = `${serviceWorker.slice(0, startIndex + startMarker.length)}\n${moduleLines}\n  ${serviceWorker.slice(endIndex)}`;

await writeFile(indexPath, indexHtml);
await writeFile(serviceWorkerPath, serviceWorker);
