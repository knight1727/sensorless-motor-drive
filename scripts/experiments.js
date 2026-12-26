// Final tests with seeds that were not used for tuning. Writes report/results.json.
import { execFile } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { promisify } from 'node:util';
const exe = process.platform === 'win32' ? 'build/sim.exe' : 'build/sim', run = async (...a) => JSON.parse((await promisify(execFile)(exe, a, { maxBuffer: 1e8 })).stdout);
const [a, b, c, speeds, params, trace] = await Promise.all([run('starts', '200', '901'), run('starts', '200', '902'), run('starts', '200', '903'), run('speeds'), run('params'), run('run', '1500', '0.7', '1.2', '1', '9')]);
const runs = [a, b, c].flatMap((x) => x.runs), ang = runs.filter((r) => r.ok).map((r) => r.angle).sort((x, y) => x - y);
const starts = { count: runs.length, good: runs.filter((r) => r.ok).length, median: ang[ang.length >> 1], p95: ang[Math.floor(ang.length * 0.95)], failed: runs.filter((r) => !r.ok) };
writeFileSync('report/results.json', JSON.stringify({ starts, speeds, params, trace }));
console.log(starts); console.log('speed drop after full load:', 1500 - Math.min(...trace.trace.filter((x) => x[0] > 2).map((x) => x[1])));
