// Checks @molecular-motion/three in a real browser: every step of every example is drawn, each arrow is tested
// against the meshes it points at, and transitions keep their pace and free their GPU memory.
// Needs Chrome (set CHROME_PATH to override). THREE_PATH tries another copy of three. Usage: npm run check:browser:three
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const DEBUG_PORT = 9343;
const VIEWS = [[728, 440, 0], [390, 320, 0], [728, 440, .6], [728, 440, -.6]];
const WALKED = ['homologous-recombination', 'cgas-sting'];
const CHROME = process.env.CHROME_PATH ?? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync);
if (!CHROME) { console.error('Chrome not found; set CHROME_PATH'); process.exit(2); }

const root = path => fileURLToPath(new URL(`../${path}`, import.meta.url));
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const examples = Object.fromEntries(readdirSync(root('examples')).filter(file => file.endsWith('.yaml')).map(file => [file.replace('.yaml', ''), readFileSync(root(`examples/${file}`), 'utf8')]));
const work = mkdtempSync(join(tmpdir(), 'mm-browser-check-three-'));
const { outputFiles: [bundle] } = await build({
  entryPoints: [root('packages/three/test/browser/page.ts')], bundle: true, write: false, format: 'iife', target: 'es2022', define: { EXAMPLES: 'window.EXAMPLES' }, logLevel: 'error',
  alias: {
    '@molecular-motion/core/yaml': root('packages/core/src/yaml.ts'), '@molecular-motion/core': root('packages/core/src/index.ts'), '@molecular-motion/svg': root('packages/svg/src/index.ts'),
    ...(process.env.THREE_PATH && { 'three/addons': join(process.env.THREE_PATH, 'examples/jsm'), three: join(process.env.THREE_PATH, 'build/three.module.js') }),
  },
});
const script = text => text.replaceAll('</script', '<\\/script');
writeFileSync(join(work, 'page.html'), `<!doctype html><html lang="en"><meta charset="utf-8"><title>three</title><body><script>window.EXAMPLES=${script(JSON.stringify(examples))}</script><script>${script(bundle.text)}</script></body></html>`);

const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${DEBUG_PORT}`, `--user-data-dir=${join(work, 'profile')}`, '--no-first-run', '--window-size=1200,900', ...(process.platform === 'darwin' ? ['--use-angle=metal'] : ['--enable-unsafe-swiftshader']), 'about:blank'], { stdio: 'ignore' });
const stop = () => { chrome.kill(); try { rmSync(work, { recursive: true, force: true }); } catch { /* still in use */ } };

try {
  let targets; for (let attempt = 0; !targets; attempt++) try { targets = await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json`)).json(); } catch { if (attempt > 100) throw new Error('Chrome did not start'); await sleep(200); }
  const socket = new WebSocket(targets.find(target => target.type === 'page').webSocketDebuggerUrl); await new Promise(resolve => socket.addEventListener('open', resolve));
  let id = 0; const pending = new Map(); const failures = [];
  socket.addEventListener('message', event => {
    const message = JSON.parse(event.data); pending.get(message.id)?.(message); pending.delete(message.id);
    if (message.method === 'Runtime.exceptionThrown') failures.push(`page error: ${message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text}`);
    if (message.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(message.params.type)) failures.push(`console: ${message.params.args.map(arg => arg.value ?? arg.description).join(' ')}`);
  });
  const send = (method, params = {}) => new Promise(resolve => { pending.set(++id, resolve); socket.send(JSON.stringify({ id, method, params })); });
  const run = async (check, ...args) => {
    const { result } = await send('Runtime.evaluate', { expression: `(async () => checks.${check}(...${JSON.stringify(args)}))()`, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
    failures.push(...(result.result.value?.issues ?? []).map(issue => `${check}(${args.join(', ')}) ${issue}`)); return result.result.value;
  };
  await send('Runtime.enable'); await send('Page.enable');
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }, { name: 'prefers-color-scheme', value: 'light' }] });
  await send('Page.navigate', { url: pathToFileURL(join(work, 'page.html')).href });
  for (let attempt = 0; (await send('Runtime.evaluate', { expression: 'typeof checks' })).result.result.value !== 'object'; attempt++) { if (attempt > 50) throw new Error(`the page did not load: ${failures.join('; ')}`); await sleep(100); }

  let arrows = 0; for (const view of VIEWS) { const start = Date.now(); arrows += (await run('arrows', ...view)).arrows; if (process.env.TIMES) console.log(view.join(), Date.now() - start, 'ms'); }
  await run('behaviour');
  for (const name of WALKED) { const { median, p95, slowestShow } = await run('motion', name); console.log(`${name}: frame ${median.toFixed(1)} ms, p95 ${p95.toFixed(1)} ms, slowest step ${slowestShow.toFixed(0)} ms to build`); }
  if (process.env.SHOTS) for (const [index, args] of JSON.parse(process.env.SHOTS).entries()) {
    await run('show', ...args); await sleep(250); const { result } = await send('Page.captureScreenshot', { clip: { x: 0, y: 0, width: args[2] + 16, height: args[3] + 16, scale: 1 } }); writeFileSync(`${process.env.SHOTS_TO ?? 'shot'}-${index}.png`, Buffer.from(result.data, 'base64'));
  }
  console.log(`${arrows} arrows checked from ${VIEWS.length} views over ${Object.keys(examples).length} examples`);
  if (failures.length) { console.error([...new Set(failures)].join('\n')); process.exitCode = 1; }
} finally { stop(); }
