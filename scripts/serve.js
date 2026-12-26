// Small static file server for the browser tool. Serves only public/ and runs the simulation, on this computer only.
import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml' };
const allowed = ['public'].map((d) => resolve(root, d) + sep);
const exe = resolve(root, process.platform === 'win32' ? 'build/sim.exe' : 'build/sim');
// Only these numbers, inside these ranges, ever reach the program. No shell is used.
const limits = { rpm: [100, 3000], load: [0, 3], rs: [0.6, 1.6], ls: [0.6, 1.6], seed: [1, 9999] };
let running = 0;
function simulate(query, res) {
  const args = Object.entries(limits).map(([k, [lo, hi]]) => { const t = query.get(k) ?? '', v = Number(t); return /^\d{1,4}(\.\d{1,3})?$/.test(t) && v >= lo && v <= hi ? String(v) : null; });
  const reply = (code, body) => res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(body);
  if (args.includes(null)) return reply(400, '{"error":"Value out of range"}');
  if (running >= 4) return reply(429, '{"error":"Busy, try again"}');
  running++;
  execFile(exe, ['run', ...args], { timeout: 5000, maxBuffer: 1e6, windowsHide: true }, (err, out) => { running--; if (err) reply(500, '{"error":"Simulation failed"}'); else reply(200, out); });
}
const port = Number(process.env.PORT ?? 4350);
createServer(async (req, res) => {
  res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
  res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Referrer-Policy', 'no-referrer');
  try {
    if (!['GET', 'HEAD'].includes(req.method)) { res.writeHead(405).end(); return; }
    let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (path === '/api/run') { if (![`127.0.0.1:${port}`, `localhost:${port}`].includes(req.headers.host)) { res.writeHead(403).end(); return; } simulate(new URL(req.url, 'http://x').searchParams, res); return; }
    if (path === '/') path = '/public/index.html';
    const file = resolve(root, '.' + path);
    if (!allowed.some((d) => file.startsWith(d)) || !types[extname(file)]) throw new Error('not found');
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': types[extname(file)], 'Cache-Control': 'no-cache' }).end(req.method === 'HEAD' ? undefined : body);
  } catch { res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found'); }
}).listen(port, '127.0.0.1', () => console.log(`Open http://127.0.0.1:${port}`));
