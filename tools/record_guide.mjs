// Records the animated Home Screen guide (docs/demo.js) as a video and a GIF.
// Needs Google Chrome, Node 22 or later and ffmpeg: FFMPEG=/path/to/ffmpeg node tools/record_guide.mjs
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync, readFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import http from 'node:http';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2' };
const PAGE = `<!DOCTYPE html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="style.css"><style>
body { display: grid; justify-items: center; align-content: center; gap: 14px; height: 100vh; min-height: 0; margin: 0; padding: 0; background: #fff4f8; }
h1 { font-size: 25px; font-weight: 500; letter-spacing: -.02em; } .demo .ph { zoom: .85; }</style>
<h1>Add it to your Home Screen</h1><div class="demo" id="demo"></div>`;
const server = http.createServer((q, r) => {
  const p = q.url.split('?')[0];
  if (p === '/') return r.end(PAGE);
  try { const b = readFileSync(path.join(ROOT, 'docs', path.normalize(p))); r.writeHead(200, { 'content-type': TYPES[path.extname(p)] ?? 'text/plain' }); r.end(b); } catch { r.writeHead(404); r.end(); }
}).listen(4390, '127.0.0.1');

const work = mkdtempSync(path.join(tmpdir(), 'guide-'));
mkdirSync(path.join(work, 'f'));
const browser = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', '--remote-debugging-port=9390', `--user-data-dir=${work}/p`, '--no-first-run', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let tabs;
while (!tabs) { await wait(200); tabs = await fetch('http://127.0.0.1:9390/json').then((r) => r.json()).catch(() => null); }
const ws = new WebSocket(tabs.find((t) => t.type === 'page').webSocketDebuggerUrl);
await new Promise((r) => { ws.onopen = r; });
let n = 0;
const waiting = new Map();
ws.onmessage = ({ data }) => { const d = JSON.parse(data); waiting.get(d.id)?.(d.result); waiting.delete(d.id); };
const send = (method, params) => new Promise((r) => { waiting.set(++n, r); ws.send(JSON.stringify({ id: n, method, params })); });
const run = (expression) => send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });

const FPS = 30;
await send('Emulation.setDeviceMetricsOverride', { width: 360, height: 640, deviceScaleFactor: 3, mobile: true });
await send('Page.navigate', { url: 'http://127.0.0.1:4390/' });
await wait(800);
const { result } = await run(`(async () => { const m = await import('./demo.js'); await document.fonts.ready; window.all = m.build(document.getElementById('demo')); await Promise.all([...document.images].map((i) => i.decode())); window.seek = (t) => m.seek(all, t); return m.LENGTH; })()`);
const frames = Math.round((result.value / 1000) * FPS);
for (let i = 0; i < frames; i++) {
  await run(`seek(${(i * 1000) / FPS}); new Promise((r) => requestAnimationFrame(() => r()))`);
  const { data } = await send('Page.captureScreenshot', { format: 'jpeg', quality: 95 });
  writeFileSync(path.join(work, 'f', `${String(i).padStart(4, '0')}.jpg`), Buffer.from(data, 'base64'));
}
browser.kill();
server.close();
const ffmpeg = (...args) => { const r = spawnSync(process.env.FFMPEG ?? 'ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', path.join(work, 'f', '%04d.jpg'), ...args], { stdio: 'inherit' }); if (r.status) process.exitCode = 1; };
mkdirSync(path.join(ROOT, 'guide'), { recursive: true });
ffmpeg('-vf', 'scale=1080:1920:out_color_matrix=bt709:out_range=tv,format=yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-c:v', 'libx264', '-crf', '18', '-preset', 'medium', '-movflags', '+faststart', path.join(ROOT, 'guide', 'add-to-home-screen.mp4'));
ffmpeg('-vf', 'fps=15,scale=360:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=96:stats_mode=diff[p];[b][p]paletteuse=dither=none:diff_mode=rectangle', path.join(ROOT, 'guide', 'add-to-home-screen.gif'));
await wait(400);
rmSync(work, { recursive: true, force: true, maxRetries: 5 });
process.exit();
