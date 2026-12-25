// Draws the social card of the site (apps/demo/public/og.png, 1200×630) and a still figure
// (docs/assets/parp1-ssb-repair.svg) from the PARP1 example. Build first. The card needs Chrome
// (set CHROME_PATH to override). Usage: npm run build && node scripts/og-image.mjs
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileMechanism } from '../packages/core/dist/index.js';
import { parseMechanism } from '../packages/core/dist/yaml.js';
import { buildSvgScene, exportSvg, mechanismReservation } from '../packages/svg/dist/index.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const CHROME = process.env.CHROME_PATH ?? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync);
if (!CHROME) { console.error('Chrome not found; set CHROME_PATH'); process.exit(2); }

const source = readFileSync(join(root, 'examples/parp1-ssb-repair.yaml'), 'utf8');
const mechanism = compileMechanism(parseMechanism(source));
const reservation = mechanismReservation(mechanism);
const figure = exportSvg(buildSvgScene(mechanism.at('parylation'), { reservation }), { theme: 'light' });
mkdirSync(join(root, 'docs/assets'), { recursive: true });
writeFileSync(join(root, 'docs/assets/parp1-ssb-repair.svg'), figure);

// The two actions that draw the card's figure, quoted from the example. Titles, summaries and references are left out.
const EXCERPT = `
  - id: parylation
    actions:
      - type: parylate
        actor: parp1
        length: 12
  - id: scaffold
    actions:
      - type: recruit
        actor: xrcc1
        target: parp1`.split('\n').slice(1);
// Every line must still be in the example, in this order: the card never shows YAML the project does not have.
const lines = source.split('\n');
let cursor = 0;
for (const line of EXCERPT) {
  cursor = lines.indexOf(line, cursor) + 1;
  if (!cursor) throw new Error(`The card quotes a line that examples/parp1-ssb-repair.yaml no longer has: "${line}"`);
}
const highlighted = EXCERPT.map(line => line.slice(2)
  .replace(/^(\s*(?:- )?)([\w-]+):(.*)$/, (_, indent, key, value) => {
    const name = value.trim();
    const kind = ['parp1', 'xrcc1'].includes(name) ? name : key === 'type' ? 'action' : /^\d+$/.test(name) ? 'number' : 'value';
    return `${indent}<b>${key}</b>:${value && ` <i class="${kind}">${name}</i>`}`;
  })).join('\n');

// The compact figure drops the callouts, too small to read in a preview. The card names the two proteins itself.
const scene = buildSvgScene(mechanism.at('scaffold'), { reservation });
const SCALE = 2.05;
const VIEW = { x: 170, y: 144, width: 1200 / SCALE, height: 630 / SCALE };
const drawing = exportSvg(scene, { theme: 'light', compact: true, background: false })
  .replace(/^<\?xml[^>]*\?>\s*/, '')
  .replace(/viewBox="[^"]+"/, `viewBox="${VIEW.x} ${VIEW.y} ${VIEW.width} ${VIEW.height}"`);
const label = (id, dx, dy) => {
  const actor = scene.actors.find(item => item.id === id);
  return `<span class="${id}" style="left:${(actor.x - VIEW.x) * SCALE + dx}px;top:${(actor.y - VIEW.y) * SCALE + dy}px">${actor.label}</span>`;
};

const page = `<!doctype html><meta charset="utf-8"><style>
  html, body { margin: 0; width: 1200px; height: 630px; overflow: hidden; background: radial-gradient(circle at 74% 52%, #fff 0, #f1f4fb 62%); color: #15213b; font-family: Inter, system-ui, sans-serif; }
  body > svg.mm-svg.mm-export { position: absolute; inset: 0; width: 1200px; height: 630px; }
  header, pre { position: absolute; left: 56px; }
  header { top: 44px; }
  h1 { margin: 0; font-size: 66px; line-height: 1.1; letter-spacing: -.035em; }
  p { margin: 10px 0 0; font-size: 29px; line-height: 1.25; font-weight: 600; color: #2563eb; }
  pre { top: 226px; margin: 0; padding: 24px 32px; width: 336px; border-radius: 18px; background: #15213b; color: #8fa0bd; box-shadow: 0 18px 44px #15213b40; font: 500 22px/31px ui-monospace, "SF Mono", Menlo, Consolas, monospace; }
  b { font-weight: 500; color: #9cc4ff; } i { font-style: normal; color: #e7ecf6; }
  .action { color: #ffd28a; } .number { color: #f0a3ec; } i.parp1 { color: #b9a9ff; } i.xrcc1 { color: #7fd8cc; }
  span { position: absolute; transform: translate(-50%, -50%); padding: 7px 18px; border: 2px solid; border-radius: 99px; background: #fff; font-size: 25px; font-weight: 700; }
  span.parp1 { color: #5b479f; border-color: #c9bff0; } span.xrcc1 { color: #2c6e66; border-color: #a9d8d2; }
</style>${drawing}
<header><h1>Molecular Motion</h1><p>YAML → Animated molecular biology diagrams</p></header>
<pre>${highlighted}</pre>
${label('parp1', 0, -86)}${label('xrcc1', 0, -136)}`;
const work = mkdtempSync(join(tmpdir(), 'mm-og-'));
try {
  writeFileSync(join(work, 'card.html'), page);
  mkdirSync(join(root, 'apps/demo/public'), { recursive: true });
  execFileSync(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1', '--window-size=1200,630', `--user-data-dir=${join(work, 'profile')}`, `--screenshot=${join(root, 'apps/demo/public/og.png')}`, `file://${join(work, 'card.html')}`], { stdio: 'ignore' });
} finally { rmSync(work, { recursive: true, force: true }); }
console.log('Wrote apps/demo/public/og.png and docs/assets/parp1-ssb-repair.svg');
