import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { getModuleImportSpecifiers, versionModuleImports } from '../scripts/versionImports.mjs';
import { prepareDeploy } from '../scripts/prepare-deploy.mjs';

const SHA = 'a1b2c3d';

test('module import versioning updates only same-site module string literals and leaves comments, strings, URLs, and queries alone', async (context) => {
  const source = `// import './comment.js';
const note = "import('./ordinary-string.js')";
const pattern = /import\\('\\.\\/regexp\\.js'\\)/;
import view from './x.js';
import './side-effect.mjs';
export * from '../y.js';
export { value } from './z.js';
const lazy = import('./lazy.js');
const templated = import(\`./template.js\`);
const firebase = import(\`\${sdkRoot}/firebase-app.js\`);
const moduleUrl = import.meta.url
import afterMeta from './after-meta.js';
import remote from 'https://example.test/remote.js';
import queried from './query.js?raw';
`;
  const versioned = versionModuleImports(source, SHA);
  assert.match(versioned, /from '\.\/x\.js\?v=a1b2c3d'/);
  assert.match(versioned, /import '\.\/side-effect\.mjs\?v=a1b2c3d'/);
  assert.match(versioned, /from '\.\.\/y\.js\?v=a1b2c3d'/);
  assert.match(versioned, /from '\.\/z\.js\?v=a1b2c3d'/);
  assert.match(versioned, /import\('\.\/lazy\.js\?v=a1b2c3d'\)/);
  assert.match(versioned, /import\(`\.\/template\.js\?v=a1b2c3d`\)/);
  assert.match(versioned, /import\(`\$\{sdkRoot\}\/firebase-app\.js`\)/);
  assert.match(versioned, /from 'https:\/\/example\.test\/remote\.js'/);
  assert.match(versioned, /from '\.\/after-meta\.js\?v=a1b2c3d'/);
  assert.match(versioned, /from '\.\/query\.js\?raw'/);
  assert.match(versioned, /\/\/ import '\.\/comment\.js';/);
  assert.match(versioned, /"import\('\.\/ordinary-string\.js'\)"/);
  assert.equal(versioned.split('\n').find((line) => line.startsWith('const pattern =')), source.split('\n').find((line) => line.startsWith('const pattern =')));
  assert.deepEqual(getModuleImportSpecifiers(versioned), [
    `./x.js?v=${SHA}`, './side-effect.mjs?v=a1b2c3d', `../y.js?v=${SHA}`, `./z.js?v=${SHA}`,
    `./lazy.js?v=${SHA}`, `./template.js?v=${SHA}`, `./after-meta.js?v=${SHA}`,
    'https://example.test/remote.js', './query.js?raw',
  ]);
  assert.equal(versionModuleImports(versioned, SHA), versioned, 'running the transformer twice with the same version is idempotent');

  const root = await mkdtemp(join(process.cwd(), '.yujian-version-import-test-'));
  context.after(() => rm(root, { recursive:true, force:true }));
  await writeFile(join(root, 'package.json'), '{"type":"module"}');
  const outputPath = join(root, 'fixture.mjs');
  await writeFile(outputPath, versioned);
  const check = spawnSync(process.execPath, ['--check', outputPath], { encoding:'utf8' });
  assert.equal(check.status, 0, check.stderr || check.stdout);
});

test('prepare-deploy versions every module, checks references and syntax, and versions service-worker source assets', async (context) => {
  const root = await mkdtemp(join(process.cwd(), '.yujian-prepare-deploy-test-'));
  context.after(() => rm(root, { recursive:true, force:true }));
  await mkdir(join(root, 'scripts'), { recursive:true });
  await mkdir(join(root, 'src', 'domain'), { recursive:true });
  await mkdir(join(root, 'src', 'dynamic'), { recursive:true });
  await writeFile(join(root, 'index.html'), '<link href="./styles.css?v=dev"><script type="module" src="./src/app.js?v=dev"></script>');
  await writeFile(join(root, 'service-worker.js'), `const BUILD_VERSION = 'dev';\nconst SOURCE_ASSETS = [\n  // __SRC_ASSETS_START__\n  // __SRC_ASSETS_END__\n];\nconst APP_ENTRY = './src/app.js?v=' + BUILD_VERSION;`);
  await writeFile(join(root, 'src', 'app.js'), `import { value } from './domain/value.js';\nconst load = () => import('./dynamic/lazy.mjs');\nconst firebase = import(\u0060\u0024{sdkRoot}/firebase-app.js\u0060);\nconsole.log(value, load, firebase);`);
  await writeFile(join(root, 'src', 'domain', 'value.js'), 'export const value = 42;');
  await writeFile(join(root, 'src', 'dynamic', 'lazy.mjs'), 'export default 1;');

  await prepareDeploy({ rootDir:root, version:SHA });
  const app = await readFile(join(root, 'src', 'app.js'), 'utf8');
  const html = await readFile(join(root, 'index.html'), 'utf8');
  const worker = await readFile(join(root, 'service-worker.js'), 'utf8');
  assert.match(app, new RegExp(`from '\.\/domain\/value\\.js\\?v=${SHA}'`));
  assert.ok(app.includes(`import('./dynamic/lazy.mjs?v=${SHA}')`));
  assert.match(app, /import\(`\$\{sdkRoot\}\/firebase-app\.js`\)/);
  assert.equal((html.match(new RegExp(`\\?v=${SHA}`, 'g')) || []).length, 2);
  assert.match(worker, new RegExp(`const BUILD_VERSION = '${SHA}';`));
  const manifestBody = worker.split('// __SRC_ASSETS_START__')[1].split('// __SRC_ASSETS_END__')[0];
  const assetPaths = [...manifestBody.matchAll(/"([^\"]+)"/g)].map((match) => match[1]);
  assert.equal(assetPaths.length, 2);
  assert.ok(assetPaths.every((path) => path.startsWith('./src/') && path.endsWith(`?v=${SHA}`)));
  assert.deepEqual(new Set(assetPaths), new Set([`./src/domain/value.js?v=${SHA}`, `./src/dynamic/lazy.mjs?v=${SHA}`]));

  await prepareDeploy({ rootDir:root, version:SHA });
  const rerunApp = await readFile(join(root, 'src', 'app.js'), 'utf8');
  assert.equal((rerunApp.match(/\?v=/g) || []).length, 2);
  await assert.rejects(prepareDeploy({ rootDir:root, version:'b2c3d4e' }), /clean source tree/);
});

test('prepare-deploy aborts if a versioned relative module target does not exist', async (context) => {
  const root = await mkdtemp(join(process.cwd(), '.yujian-prepare-deploy-missing-'));
  context.after(() => rm(root, { recursive:true, force:true }));
  await mkdir(join(root, 'src'), { recursive:true });
  await writeFile(join(root, 'index.html'), '<link href="./styles.css?v=dev"><script src="./src/app.js?v=dev"></script>');
  await writeFile(join(root, 'service-worker.js'), `const BUILD_VERSION = 'dev';\n// __SRC_ASSETS_START__\n// __SRC_ASSETS_END__`);
  await writeFile(join(root, 'src', 'app.js'), "import './missing.js';");
  await assert.rejects(prepareDeploy({ rootDir:root, version:SHA }), /imports missing file/);
  assert.match(await readFile(join(root, 'index.html'), 'utf8'), /\?v=dev/);
});
