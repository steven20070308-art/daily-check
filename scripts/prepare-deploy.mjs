import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { relative, resolve, sep, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { getModuleImportSpecifiers, versionModuleImports } from './versionImports.mjs';

const SHA_PATTERN = /^[a-f0-9]{7,40}$/i;
const startMarker = '// __SRC_ASSETS_START__';
const endMarker = '// __SRC_ASSETS_END__';

async function listSourceModules(sourceRoot) {
  const modules = [];
  async function visit(directory) {
    const entries = await readdir(directory, { withFileTypes:true });
    entries.sort((left, right) => left.name.localeCompare(right.name));
    for (const entry of entries) {
      const filePath = join(directory, entry.name);
      if (entry.isDirectory()) await visit(filePath);
      else if (entry.isFile() && /\.(?:js|mjs)$/i.test(entry.name)) {
        modules.push({
          filePath,
          relativePath:relative(sourceRoot, filePath).split(sep).join('/'),
        });
      }
    }
  }
  await visit(sourceRoot);
  return modules.sort((left, right) => left.relativePath.localeCompare(right.relativePath));
}

function versionEntryAssets(indexHtml, version) {
  const entryPaths = ['styles.css', 'src/app.js'];
  for (const path of entryPaths) {
    const placeholder = `${path}?v=dev`;
    const escaped = path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const deployedPattern = new RegExp(`${escaped}\\?v=[a-f0-9]{7,40}`, 'gi');
    const placeholderCount = indexHtml.split(placeholder).length - 1;
    const deployedMatches = [...indexHtml.matchAll(deployedPattern)];
    if (placeholderCount === 1) indexHtml = indexHtml.replace(placeholder, `${path}?v=${version}`);
    else if (placeholderCount === 0 && deployedMatches.length === 1) {
      indexHtml = indexHtml.replace(deployedPattern, `${path}?v=${version}`);
    } else {
      throw new Error(`Expected exactly one version placeholder for ${path} in index.html.`);
    }
  }
  return indexHtml;
}

function versionBuildVersion(serviceWorker, version) {
  const buildPattern = /const BUILD_VERSION = '([^']+)';/;
  const match = serviceWorker.match(buildPattern);
  if (!match || (match[1] !== 'dev' && !SHA_PATTERN.test(match[1]))) {
    throw new Error('Service worker build version is missing or invalid.');
  }
  return serviceWorker.replace(buildPattern, `const BUILD_VERSION = '${version}';`);
}

function replaceSourceAssetManifest(serviceWorker, modules, version) {
  const startIndex = serviceWorker.indexOf(startMarker);
  const endIndex = serviceWorker.indexOf(endMarker);
  if (startIndex < 0 || endIndex <= startIndex || serviceWorker.indexOf(startMarker, startIndex + startMarker.length) >= 0) {
    throw new Error('Service worker source asset markers are missing or duplicated.');
  }
  const assets = modules.filter(({ relativePath }) => relativePath !== 'app.js')
    .map(({ relativePath }) => `./src/${relativePath}?v=${version}`);
  if (!assets.length) throw new Error('No source modules were found under src/.');
  const moduleLines = assets.map((path) => `  ${JSON.stringify(path)}`).join(',\n');
  return {
    serviceWorker:`${serviceWorker.slice(0, startIndex + startMarker.length)}\n${moduleLines}\n  ${serviceWorker.slice(endIndex)}`,
    assets,
  };
}

async function validateModuleReferences(modules, transformedByPath, version) {
  for (const { filePath, relativePath } of modules) {
    const source = transformedByPath.get(relativePath);
    for (const specifier of getModuleImportSpecifiers(source)) {
      if (!specifier.startsWith('./') && !specifier.startsWith('../')) continue;
      const versionQuery = specifier.match(/[?&]v=([^&#]+)/)?.[1];
      if (versionQuery && versionQuery !== version) {
        throw new Error(`Module ${relativePath} already contains version ${versionQuery}; deploy from a clean source tree.`);
      }
      const cleanSpecifier = specifier.split(/[?#]/, 1)[0];
      const resolvedUrl = new URL(cleanSpecifier, pathToFileURL(filePath));
      if (resolvedUrl.protocol !== 'file:') continue;
      const referencedPath = fileURLToPath(resolvedUrl);
      try {
        if (!(await stat(referencedPath)).isFile()) throw new Error('not a file');
      } catch {
        throw new Error(`Module ${relativePath} imports missing file ${specifier}.`);
      }
    }
  }
}

async function syntaxCheckModules(modules, transformedByPath, rootDir) {
  const stagingRoot = await mkdtemp(join(rootDir, '.prepare-deploy-check-'));
  try {
    await writeFile(join(stagingRoot, 'package.json'), '{"type":"module"}');
    for (const { relativePath } of modules) {
      const outputPath = join(stagingRoot, relativePath);
      const outputDirectory = dirname(outputPath);
      await mkdir(outputDirectory, { recursive:true });
      await writeFile(outputPath, transformedByPath.get(relativePath));
      const check = spawnSync(process.execPath, ['--check', outputPath], { encoding:'utf8' });
      if (check.status !== 0) {
        throw new Error(`Syntax check failed for versioned src/${relativePath}:\n${check.stderr || check.stdout}`);
      }
    }
  } finally {
    await rm(stagingRoot, { recursive:true, force:true });
  }
}

export async function prepareDeploy({ rootDir = fileURLToPath(new URL('../', import.meta.url)), version = process.env.DEPLOY_VERSION || '' } = {}) {
  if (!SHA_PATTERN.test(version)) throw new Error('DEPLOY_VERSION must be a Git commit SHA.');
  const indexPath = join(rootDir, 'index.html');
  const serviceWorkerPath = join(rootDir, 'service-worker.js');
  const sourceRoot = join(rootDir, 'src');
  let indexHtml = versionEntryAssets(await readFile(indexPath, 'utf8'), version);
  let serviceWorker = versionBuildVersion(await readFile(serviceWorkerPath, 'utf8'), version);
  const modules = await listSourceModules(sourceRoot);
  if (!modules.length) throw new Error('No source modules were found under src/.');

  const transformedByPath = new Map();
  for (const { filePath, relativePath } of modules) {
    transformedByPath.set(relativePath, versionModuleImports(await readFile(filePath, 'utf8'), version));
  }
  await validateModuleReferences(modules, transformedByPath, version);
  await syntaxCheckModules(modules, transformedByPath, rootDir);

  const { serviceWorker: versionedServiceWorker } = replaceSourceAssetManifest(serviceWorker, modules, version);
  serviceWorker = versionedServiceWorker;
  for (const { filePath, relativePath } of modules) await writeFile(filePath, transformedByPath.get(relativePath));
  await writeFile(indexPath, indexHtml);
  await writeFile(serviceWorkerPath, serviceWorker);
}

const invokedPath = process.argv[1] ? resolve(process.argv[1]) : '';
if (invokedPath && invokedPath === fileURLToPath(import.meta.url)) await prepareDeploy();
