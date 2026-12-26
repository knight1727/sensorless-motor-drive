const $ = (s) => document.querySelector(s), NS = 'http://www.w3.org/2000/svg';
const el = (t, a = {}, x) => { const n = document.createElementNS(NS, t); for (const k in a) n.setAttribute(k, a[k]); if (x !== undefined) n.textContent = x; return n; };
let data, seed = 1, latest = 0, timer;
const show = () => { $('#rpmO').textContent = `${$('#rpm').value} rpm`; $('#loadO').textContent = `${(+$('#load').value).toFixed(1)} N·m`; $('#rsO').textContent = `${Math.round($('#rs').value * 100)}%`; };
async function run() {
  const id = ++latest, v = $('#verdict');
  try {
    const r = await fetch(`/api/run?rpm=${$('#rpm').value}&load=${$('#load').value}&rs=${$('#rs').value}&ls=1&seed=${seed}`), d = await r.json();
    if (id !== latest) return; if (!r.ok) throw new Error(d.error); data = d;
  } catch { if (id === latest) { v.className = 'bad'; v.textContent = 'Test did not run'; $('#sub').textContent = 'Check that the program is still open, then try again.'; } return; }
  const on = data.fault === 0;
  v.className = data.ok ? 'good' : 'bad'; v.textContent = data.ok ? 'Holds the set speed' : !on ? 'Motor stopped safely' : Math.abs(data.speed - $('#rpm').value) > 20 ? 'Does not hold the speed' : 'Runs with a large angle error';
  $('#sub').textContent = on ? `${Math.round(data.speed)} rpm, angle error ${data.angle.toFixed(1)}°` : data.fault === 1 ? 'Current was too high.' : 'The load was too high to follow the rotor.';
  chart(); dial();
}
function chart() {
  if (!data) return; const box = $('#chart'), W = Math.max(280, box.clientWidth), H = 380, L = 44, R = 10, T = 30, B = 44, D = data.trace;
  const top = Math.ceil(Math.max(+$('#rpm').value, ...D.map((d) => d[1])) * 1.05 / 500) * 500, px = (t) => L + (t / 3.5) * (W - L - R), py = (s) => T + (1 - Math.max(0, Math.min(top, s)) / top) * (H - T - B), step = top > 2000 ? 1000 : 500;
  const root = el('svg', { viewBox: `0 0 ${W} ${H}`, height: H, role: 'img', 'aria-label': 'Real and estimated speed during start, run and full load' });
  for (let s = 0; s <= top; s += step) root.append(el('line', { class: 'grid', x1: L, x2: W - R, y1: py(s), y2: py(s) }), el('text', { x: L - 6, y: py(s) + 4, 'text-anchor': 'end' }, s));
  for (let t = 0; t <= 3; t++) root.append(el('text', { x: px(t), y: H - 24, 'text-anchor': 'middle' }, t));
  root.append(el('text', { x: 0, y: 12 }, 'rpm'), el('text', { x: (L + W) / 2, y: H - 4, 'text-anchor': 'middle' }, 'Time (s)'));
  for (const [t, name] of [[0.8, W < 500 ? 'Sensorless' : 'Sensorless control'], [2, 'Full load']]) root.append(el('line', { class: 'mark', x1: px(t), x2: px(t), y1: T - 4, y2: H - B }), el('text', { x: px(t) + 6, y: T - 8 }, name));
  const line = (k) => D.map((d, i) => `${i ? 'L' : 'M'}${px(d[0]).toFixed(1)} ${py(d[k]).toFixed(1)}`).join('');
  root.append(el('path', { class: 'speed', d: line(1) }), el('path', { class: 'guess', d: line(2) })); box.replaceChildren(root);
}
function dial() {
  const s = el('svg', { viewBox: '0 0 210 210', role: 'img', 'aria-label': data.fault ? 'Motor stopped' : `Estimated rotor angle is ${data.angle.toFixed(1)} degrees from the real angle` }), at = (deg, r) => [105 + r * Math.cos(deg * Math.PI / 180), 105 - r * Math.sin(deg * Math.PI / 180)];
  s.append(el('circle', { class: 'stator', cx: 105, cy: 105, r: 94 })); for (let k = 0; k < 12; k++) { const [x, y] = at(k * 30 + 15, 85), [u, v] = at(k * 30 + 15, 103); s.append(el('line', { class: 'slot', x1: x, y1: y, x2: u, y2: v })); }
  s.append(el('circle', { class: 'body', cx: 105, cy: 105, r: 78 })); const err = data.trace.slice(-100).reduce((a, d) => a + d[3], 0) / 100, [x, y] = at(60, 68); s.append(el('line', { class: 'needle', x1: 105, y1: 105, x2: x, y2: y }));
  if (!data.fault) { const [u, v] = at(60 + err, 68); s.append(el('line', { class: 'ghost', x1: 105, y1: 105, x2: u, y2: v })); } s.append(el('circle', { class: 'hub', cx: 105, cy: 105, r: 9 })); $('#dial').replaceChildren(s);
}
for (const id of ['rpm', 'load', 'rs']) $('#' + id).addEventListener('input', () => { show(); clearTimeout(timer); timer = setTimeout(run, 120); });
$('#run').addEventListener('click', () => { seed = seed % 9999 + 1; run(); }); new ResizeObserver(chart).observe($('main')); show(); run();
