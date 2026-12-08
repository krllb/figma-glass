// Pixel test against Figma's calibration board, plus the React stand, in headless Chromium.
// The board's cells are rendered by the library over a backdrop cut from Figma's own export and
// compared inside the shape, as research/calib/score.py does. Limits sit a little above the values
// measured with Playwright's Chromium (software raster): a change to the math or the filter graph that
// moves the glass away from Figma fails here.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Every cell: 160×120 glass at (40, 60) in a 240×240 cell, radius 32, frost 0, light off unless set.
const base = { lightAngle: -45, lightIntensity: 0, refraction: 0.8, depth: 20, dispersion: 0, frost: 0, splay: 0, radius: 32 };
const uv = { board: 'uv', backdrop: 0 };
const grey = { board: 'uv', backdrop: 'rgb(128,128,128)' };
const checker = { board: 'checker', backdrop: 15 };
const screenshot = { lightIntensity: 0.8, dispersion: 0.5, frost: 4, fill: 'rgba(217,217,217,.2)' };
// [name, board and cell, options, limit on mean, limit on p99, rim] in levels of 255. rim, where the
// light is on: the measured value on the outer ring, kept within RIM; the inside leaves the highlight out.
const CELLS = [
  ['refraction 80', { ...uv, cell: 1 }, {}, 1.2, 4],
  ['refraction 40', { ...uv, cell: 2 }, { refraction: 0.4 }, 1.2, 4],
  ['refraction 100', { ...uv, cell: 3 }, { refraction: 1 }, 1.2, 4],
  ['depth 8', { ...uv, cell: 4 }, { depth: 8 }, 1.2, 4],
  ['depth 40', { ...uv, cell: 5 }, { depth: 40 }, 1.2, 4],
  ['splay 50', { ...uv, cell: 6 }, { splay: 0.5 }, 1.2, 4],
  ['splay 100', { ...uv, cell: 7 }, { splay: 1 }, 1.2, 4],
  ['radius 0', { ...uv, cell: 8 }, { radius: 0 }, 1.2, 4],
  ['dispersion 50', { ...uv, cell: 10 }, { dispersion: 0.5 }, 1.6, 5],
  ['dispersion 100, UV', { ...uv, cell: 11 }, { dispersion: 1 }, 1.6, 5],
  ['light −45° 80%', { ...grey, cell: 13 }, { lightIntensity: 0.8 }, 1.4, 4, -0.2],
  ['light 30° 80%', { ...grey, cell: 14 }, { lightAngle: 30, lightIntensity: 0.8 }, 1.4, 4, 0.9],
  ['frost 4', { ...checker, cell: 16 }, { refraction: 0, frost: 4 }, 1.5, 7],
  ['frost 10', { ...checker, cell: 17 }, { refraction: 0, frost: 10 }, 2.1, 11],
  ['frost 20', { ...checker, cell: 18 }, { refraction: 0, frost: 20 }, 1.9, 7],
  ['dispersion 100, checker', { ...checker, cell: 19 }, { dispersion: 1 }, 2.4, 20],
  ['screenshot config', { ...checker, cell: 20 }, screenshot, 2.2, 13, -0.2],
  // Mirror renders the same pixels as backdrop in Chromium.
  ['screenshot config, mirror', { ...checker, cell: 20 }, { ...screenshot, mode: 'mirror' }, 2.2, 13, -0.3],
  ['frost 10, mirror', { ...checker, cell: 17 }, { refraction: 0, frost: 10, mode: 'mirror' }, 2.1, 11],
];

// research/react/test.html reports these; React itself comes from esm.sh.
const REACT = {
  rerendersWithoutGlassUpdate: 0, frostUpdateRenders: 1, text: 'Buy 30', tag: 'BUTTON', refIsButton: 'BUTTON',
  layerSets: 3, mode: 'backdrop', afterUnmount: { glass: false, filters: 0, clones: 0 }, errors: [],
};

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.png': 'image/png' };
const server = http.createServer((req, res) => {
  const file = path.join(root, decodeURIComponent(new URL(req.url, 'http://localhost').pathname));
  if (!file.startsWith(root + path.sep)) { res.writeHead(403); res.end(); return; }
  fs.readFile(file, (err, body) => {
    if (err) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
    res.end(body);
  });
});
await new Promise(ok => server.listen(0, '127.0.0.1', ok));
const origin = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 400, height: 300 }, deviceScaleFactor: 1 });
const RIM = 0.5;
const failures = [];

for (const [name, cell, extra, maxMean, maxP99, wantRim] of CELLS) {
  const page = await context.newPage();
  await page.goto(`${origin}/test/pixels.html`);
  await page.waitForFunction(() => window.ready);
  const options = { ...base, ...extra };
  const mode = await page.evaluate(c => window.setup(c), { ...cell, options });
  const png = await page.screenshot({ clip: { x: 0, y: 0, width: 240, height: 240 } });
  const shot = 'data:image/png;base64,' + png.toString('base64');
  const { mean, p99, rim } = await page.evaluate(a => window.score(a), { board: cell.board, cell: cell.cell, radius: options.radius, shot });
  const rimOk = wantRim === undefined || Math.abs(rim - wantRim) <= RIM;
  const ok = mean <= maxMean && p99 <= maxP99 && rimOk && mode === (options.mode || 'backdrop');
  const rimText = wantRim === undefined ? '' : `  rim ${rim.toFixed(1)} (${wantRim} ± ${RIM})`;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name.padEnd(27)} ${mode.padEnd(8)} mean ${mean.toFixed(2)} (≤ ${maxMean})  p99 ${p99.toFixed(1)} (≤ ${maxP99})${rimText}`);
  if (!ok) failures.push(name);
  await page.close();
}

{
  const page = await context.newPage();
  await page.goto(`${origin}/research/react/test.html`);
  await page.waitForFunction(() => document.getElementById('result').textContent, null, { timeout: 30000 });
  const text = await page.locator('#result').textContent();
  let got;
  try { got = JSON.parse(text); } catch { got = { error: text }; }
  const wrong = Object.keys(REACT).filter(k => JSON.stringify(got[k]) !== JSON.stringify(REACT[k]));
  console.log(`${wrong.length ? 'FAIL' : 'ok  '} React stand${wrong.length ? ': ' + wrong.map(k => `${k} ${JSON.stringify(got[k])}`).join(', ') : ''}`);
  if (wrong.length) failures.push('React stand');
  await page.close();
}

await browser.close();
server.close();
if (failures.length) {
  console.error(`\n${failures.length} failed: ${failures.join(', ')}`);
  process.exit(1);
}
