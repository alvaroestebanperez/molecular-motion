// Checks the packages as a user gets them: packs them, installs the tarballs into an empty
// project and uses them from there. Build first. Needs the network, to install react, three and esbuild. Usage: npm run check:pack
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const PACKAGES = ['core', 'svg', 'react', 'element', 'three'];
/** What a tarball has besides its main entry. */
const ENTRIES = {
  core: ['dist/yaml.js', 'dist/yaml.d.ts', 'schema.json'],
  svg: ['dist/dom.js', 'dist/dom.d.ts'],
  element: ['dist/define.js', 'dist/define.d.ts', 'dist/molecular-motion.js'],
};
const work = mkdtempSync(join(tmpdir(), 'mm-pack-check-'));
const run = (command, args, cwd) => execFileSync(command, args, { cwd, stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8' });

try {
  const version = JSON.parse(readFileSync(join(root, 'packages/core/package.json'), 'utf8')).version;
  for (const name of PACKAGES) {
    const manifest = JSON.parse(readFileSync(join(root, `packages/${name}/package.json`), 'utf8'));
    if (manifest.version !== version) throw new Error(`@molecular-motion/${name} is ${manifest.version}, core is ${version}: the packages are released together`);
    for (const [dependency, range] of Object.entries(manifest.dependencies ?? {})) {
      if (dependency.startsWith('@molecular-motion/') && range !== '^' + version) {
        throw new Error(`${manifest.name} needs ${dependency}@^${version}, found ${range}`);
      }
    }
    run('npm', ['pack', '--pack-destination', work], join(root, `packages/${name}`));
  }
  const tarballs = readdirSync(work).filter(file => file.endsWith('.tgz'));
  for (const tarball of tarballs) {
    const files = run('tar', ['-tzf', join(work, tarball)]).split('\n');
    const entries = Object.entries(ENTRIES).find(([name]) => tarball.includes(`-${name}-`))?.[1] ?? [];
    for (const needed of ['package/dist/index.js', 'package/dist/index.d.ts', 'package/README.md', 'package/LICENSE', ...entries.map(file => `package/${file}`)]) {
      if (!files.includes(needed)) throw new Error(`${tarball} has no ${needed.replace('package/', '')}`);
    }
  }

  const app = join(work, 'app');
  run('mkdir', [app]);
  writeFileSync(join(app, 'package.json'), JSON.stringify({ name: 'pack-check', private: true, type: 'module' }));
  run('npm', ['install', '--no-audit', '--no-fund', ...tarballs.map(file => join(work, file)), 'react', 'react-dom', 'three', 'esbuild'], app);
  copyFileSync(join(root, 'examples/gene-expression.yaml'), join(app, 'mechanism.yaml'));
  writeFileSync(join(app, 'check.mjs'), `
import { readFileSync } from 'node:fs';
import { build } from 'esbuild';
import { dirname, join } from 'node:path';
import * as core from '@molecular-motion/core';
import { compileMechanism, MechanismValidationError } from '@molecular-motion/core';
import { parseMechanism } from '@molecular-motion/core/yaml';
import { buildSvgScene, exportSvg, mechanismReservation, renderSvg } from '@molecular-motion/svg';
import { MolecularMechanism } from '@molecular-motion/react';
import { isWebGLAvailable, ThreeStage } from '@molecular-motion/three';
import { hasThreeRenderer, MolecularMotionElement, registerThreeRenderer } from '@molecular-motion/element';
import '@molecular-motion/element/define';
import '@molecular-motion/element/standalone';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';

const mechanism = compileMechanism(parseMechanism(readFileSync('mechanism.yaml', 'utf8')));
const reservation = mechanismReservation(mechanism);
for (let step = 0; step < mechanism.length; step += 1) {
  if (!renderSvg(buildSvgScene(mechanism.at(step), { reservation })).startsWith('<svg')) throw new Error('step ' + step + ' did not render');
}
if (!exportSvg(buildSvgScene(mechanism.at(0)), { theme: 'light' }).includes('<style')) throw new Error('the exported figure carries no styles');
if (!renderToString(createElement(MolecularMechanism, { definition: mechanism.definition, controls: true })).includes('<svg')) throw new Error('the player did not render');
// The three.js renderer draws only in a browser, but loads anywhere.
if (typeof ThreeStage !== 'function' || isWebGLAvailable()) throw new Error('the three.js renderer did not load without a DOM');
if (typeof ThreeStage.prototype.selectActor !== 'function' || typeof ThreeStage.prototype.capturePng !== 'function' || typeof ThreeStage.prototype.toDataURL !== 'function') throw new Error('ThreeStage is missing selection or capture methods');
// The Web Component loads where there is no DOM too, from each of its entries.
if (!MolecularMotionElement.observedAttributes.includes('src') || !MolecularMotionElement.observedAttributes.includes('view')) throw new Error('the element did not load without a DOM');
if (typeof registerThreeRenderer !== 'function' || hasThreeRenderer()) throw new Error('the element 3D renderer registry did not load cleanly');
// The two entries of core are one package: an error thrown by the YAML entry is the class the main entry exports.
if ('parseMechanism' in core) throw new Error('the main entry of core exports parseMechanism');
try { parseMechanism('actors: ['); throw new Error('invalid YAML was accepted'); }
catch (error) { if (!(error instanceof MechanismValidationError)) throw new Error('the entries of core do not share MechanismValidationError: ' + error.message); }

// The main entry of core, and everything it loads, never imports the YAML parser. The other packages use only that entry.
const packageImports = entry => {
  const seen = new Set(); const found = new Set();
  const visit = file => {
    if (seen.has(file)) return;
    seen.add(file);
    for (const [, specifier] of readFileSync(file, 'utf8').matchAll(/(?:import|export)[^'"]*?from\\s*["']([^"']+)["']/g)) {
      if (specifier.startsWith('.')) visit(join(dirname(file), specifier)); else found.add(specifier);
    }
  };
  visit(entry);
  return [...found];
};
const installed = name => join('node_modules/@molecular-motion', name, 'dist/index.js');
const fromCore = packageImports(installed('core'));
if (fromCore.length) throw new Error('the main entry of core imports ' + fromCore.join(', '));
for (const name of ['svg', 'react', 'three']) {
  const wrong = packageImports(installed(name)).filter(specifier => specifier.startsWith('@molecular-motion/core/'));
  if (wrong.length) throw new Error('@molecular-motion/' + name + ' imports ' + wrong.join(', '));
}
// Likewise the main entry of svg does without the code for a live document.
if (readFileSync(installed('svg'), 'utf8').includes('requestAnimationFrame')) throw new Error('the main entry of svg carries its browser entry');
// The file for a CDN stands alone, and carries the licence of the parser it includes.
const standalone = join('node_modules/@molecular-motion/element/dist/molecular-motion.js');
if (packageImports(standalone).length || /\\bimport\\s*["'(]/.test(readFileSync(standalone, 'utf8').replace(/^\\/\\*![^]*?\\*\\//, ''))) throw new Error('the standalone file imports something');
if (!readFileSync(standalone, 'utf8').includes('Eemeli Aro')) throw new Error('the standalone file has no licence for yaml');
// A bundler that drops unused code keeps the entry that registers the tag, and drops the one that does not.
const bundle = async entry => (await build({ stdin: { contents: 'import "' + entry + '"', resolveDir: '.' }, bundle: true, write: false, format: 'esm', logLevel: 'silent' })).outputFiles[0].text;
if (!(await bundle('@molecular-motion/element/define')).includes('customElements.define')) throw new Error('a bundler drops the registration of the element');
if ((await bundle('@molecular-motion/element')).includes('customElements.define')) throw new Error('importing the main entry of the element has a side effect');
console.log(mechanism.length + ' steps rendered from the installed packages; the main entry of core loads no YAML parser');
`);
  process.stdout.write(run('node', ['check.mjs'], app));
  console.log(`Packed and installed @molecular-motion/{${PACKAGES.join(',')}}@${version}`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
