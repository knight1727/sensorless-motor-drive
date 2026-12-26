import test from 'node:test'; import assert from 'node:assert/strict'; import { execFileSync } from 'node:child_process';
const exe = process.platform === 'win32' ? 'build/sim.exe' : 'build/sim', run = (...a) => JSON.parse(execFileSync(exe, a.map(String), { maxBuffer: 1e8 }));
test('starts from an unknown rotor angle and holds speed at full load', () => { for (const seed of [1, 2, 3, 4, 5]) { const r = run('run', 1500, 0.7, 1, 1, seed); assert.equal(r.ok, 1); assert.ok(Math.abs(r.speed - 1500) < 5 && r.angle < 3); } });
test('works at the two ends of the rated range', () => { for (const rpm of [500, 3000]) assert.equal(run('run', rpm, 0.7, 1, 1, 6).ok, 1); });
test('tolerates a warm winding', () => assert.equal(run('run', 750, 0.6, 1.4, 1, 7).ok, 1));
test('an overloaded motor ends in a fault, not in a silent stall', () => { const r = run('run', 1000, 2.5, 1, 1, 8); assert.equal(r.ok, 0); assert.notEqual(r.fault, 0); });
test('the same seed gives the same result', () => assert.deepEqual(run('run', 900, 0.4, 1, 1, 9), run('run', 900, 0.4, 1, 1, 9)));
test('phase current stays below the trip level in normal use', () => { const r = run('run', 3000, 0.7, 1, 1, 10); assert.ok(Math.max(...r.trace.map((x) => Math.abs(x[4]))) < 16); });
