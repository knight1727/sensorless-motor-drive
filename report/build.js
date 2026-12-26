// Builds report/report.pdf. All results come from report/results.json (npm run experiments).
import { readFileSync } from 'node:fs';
import { build, plot, box, arrow, defs, dia, fig, table, eq, sub, o, n, frac } from './kit.js';
const R = JSON.parse(readFileSync('report/results.json', 'utf8')), S = R.starts, T = R.trace.trace;
const system = `<svg viewBox="0 0 700 176">${defs}
${box(5, 14, 92, 42, 'Speed', 'control')}${box(140, 14, 92, 42, 'Current', 'control')}${box(275, 14, 110, 42, 'Inverse Park,', 'space vectors')}${box(428, 14, 92, 42, 'Inverter', '48 V, 10 kHz')}${box(580, 14, 105, 42, 'Motor', '4 pole pairs')}
${box(140, 112, 92, 42, 'Clarke, Park')}${box(275, 112, 110, 42, 'Angle and speed', 'estimate')}
${arrow('M97 35H138')}${arrow('M232 35H273')}${arrow('M385 35H426')}${arrow('M520 35H578')}<text x="118" y="28" text-anchor="middle">i ref</text><text x="253" y="28" text-anchor="middle">v ref</text><text x="405" y="28" text-anchor="middle">duty</text>
${arrow('M550 35V133H387')}<text x="470" y="126" text-anchor="middle">phase currents</text>${arrow('M275 133H234')}<text x="254" y="126" text-anchor="middle">angle</text>${arrow('M186 112V58')}<text x="192" y="88">i</text>
${arrow('M330 154V170H51V58')}<text x="57" y="88">speed</text></svg>`;
const flow = `<svg viewBox="0 0 340 300">${defs}
${box(80, 4, 180, 32, 'Turn a fixed current vector', '0 to 500 rpm')}${arrow('M170 36V52')}
${box(80, 54, 180, 32, 'Switch to the estimated angle', 'at 0.8 s')}${arrow('M170 86V102')}
${box(80, 104, 180, 32, 'Control speed and current')}${arrow('M170 136V152')}
${dia(170, 184, 176, 62, 'Current too high', 'or rotor lost?')}${arrow('M82 184H40V120H78')}<text x="62" y="178" text-anchor="middle">No</text>
${arrow('M170 215V244')}<text x="177" y="233">Yes</text>${box(80, 246, 180, 32, 'Stop and keep the fault')}</svg>`;
const figStart = plot({ x: [0, 3.5], y: [0, 2000], xs: [0, 1, 2, 3], ys: [0, 500, 1000, 1500, 2000], xl: 'Time (s)', yl: 'Speed (rpm)', lines: [{ name: 'Real', pts: T.map((x) => [x[0], Math.max(0, x[1])]) }, { name: 'Estimated', pts: T.map((x) => [x[0], Math.max(0, x[2])]), dash: '2 2', width: 1.2 }], legend: { x: 220, y: 110 } });
const sp = (l) => R.speeds.filter((x) => x.load === l && x.ok).map((x) => [x.rpm, x.angle]);
const figAngle = plot({ x: [0, 3100], y: [0, 25], xs: [0, 500, 1000, 1500, 2000, 2500, 3000], ys: [0, 5, 10, 15, 20, 25], xl: 'Speed (rpm)', yl: 'Angle error (°)', lines: [{ name: 'Full load (0.7 N·m)', dots: true, pts: sp(0.7) }, { name: 'Light load (0.05 N·m)', dots: true, pts: sp(0.05) }], legend: { x: 180, y: 40 } });
const P = (what, rpm, f) => { const x = R.params.find((q) => q.what === what && q.rpm === rpm && q.factor === f); return x.ok ? `${x.angle.toFixed(1)}°` : x.fault ? 'stopped' : 'failed'; };
const low = Math.min(...T.filter((x) => x[0] > 2).map((x) => x[1]));
const body = `
<h2>I. Introduction</h2>
<p>A permanent magnet motor needs its rotor angle for smooth torque. A position sensor adds cost and can fail. This project estimates the angle from the currents and voltages instead, as in earlier work [1], [2]. The aims are:</p>
<ul><li>write the controller in portable C;</li><li>start from an unknown rotor angle;</li><li>find where the method stops working.</li></ul>
<h2>II. System</h2>
${fig(system, 'Control system. Only the phase currents and the bus voltage are measured.', true)}
${table('Simulated Motor and Inverter', ['Item', 'Value'], [['Rated load', '0.7 N·m'], ['Speed range tested', '100 to 3000 rpm'], ['Resistance, inductance', '0.12 Ω, 0.25 mH'], ['Magnet flux', '12.5 mWb'], ['Control rate', '10 kHz'], ['Current measurement', '12 bit, 50 mA noise'], ['Dead time', '1 µs (0.9 µs assumed)']])}
<p>The controller has no global state and no dynamic memory. The simulation calls the same C function that a microcontroller would call once per switching period.</p>
<h2>III. Method</h2>
<p>The rotor flux length is known, so the observer corrects the flux estimate until its length is right [1]:</p>
${eq(`<mover>${sub('x', '')}<mo>˙</mo></mover>${o('=')}<mi>v</mi>${o('−')}<mi>R</mi><mi>i</mi>${o('+')}${frac('<mi>γ</mi>', n(2))}<mi>e</mi>${o('(')}<msup><mi>ψ</mi>${n(2)}</msup>${o('−')}<msup><mrow>${o('|')}<mi>e</mi>${o('|')}</mrow>${n(2)}</msup>${o(')')}${o(',')}<mspace width="0.6em"/><mi>e</mi>${o('=')}<mi>x</mi>${o('−')}<mi>L</mi><mi>i</mi>`)}
<p>A phase-locked loop turns <i>e</i> into angle and speed. Three details mattered:</p>
<ul><li>dead-time compensation, because lost voltage looks like a wrong angle;</li><li>using the voltage that really acted during each sample;</li><li>a stall check, so that a stopped motor is not driven blindly.</li></ul>
${fig(flow, 'Start-up and protection.')}
<h2>IV. Results</h2>
<h3>A. Random starts</h3>
<p>The test used ${S.count} random cases: any rotor angle, 500 to 3000 rpm, up to 0.7 N·m, resistance 80 to 140% and inductance 80 to 120% of the assumed value. A start counts as successful when the speed is within 2% (plus 5 rpm) and the angle error is below 25°.</p>
${table('Random Start Test', ['Result', 'Value'], [['Successful starts', `${S.good} of ${S.count}`], ['Median angle error', `${S.median.toFixed(1)}°`], ['95% of cases below', `${S.p95.toFixed(1)}°`]])}
${fig(figStart, `Start and full load at 1500 rpm with 20% extra resistance. The speed falls to ${Math.round(low / 10) * 10} rpm and recovers.`)}
<h3>B. Low speed</h3>
${fig(figAngle, 'Electrical angle error against speed.')}
<p>Below 500 rpm the motor voltage is small, so small voltage errors become large angle errors. At 100 rpm and full load the motor stopped and the fault was reported.</p>
<h3>C. Wrong motor values</h3>
${table('Angle Error With Wrong Motor Values (0.5 N·m)', ['Real / assumed', 'R, 300 rpm', 'R, 1500 rpm', 'L, 300 rpm', 'L, 1500 rpm'], [0.6, 0.8, 1, 1.2, 1.4, 1.6].map((f) => [`${Math.round(f * 100)}%`, P('rs', 300, f), P('rs', 1500, f), P('ls', 300, f), P('ls', 1500, f)]))}
<p>"Failed" means that the motor turned with too large an error. Resistance decides the low-speed limit. It rises when the winding warms, so a real drive should update it.</p>
<h2>V. Interactive Tool</h2>
${fig('<img src="figures/tool.png" alt="" style="width:88%;display:block;margin:auto">', 'Tool in greyscale. Each change runs the C controller again.', true)}
<h2>VI. Limitations</h2>
<ul><li>The motor and inverter are simulated.</li><li>The code has not run on a microcontroller, so its execution time is unknown.</li><li>Magnetic saturation and cogging are not included.</li><li>The motor turns in one direction only.</li></ul>
<h2>VII. Conclusion</h2>
<p>The controller started the simulated motor in all ${S.count} random cases from 500 to 3000 rpm. Below 500 rpm it depends strongly on the winding resistance. The next step is a test on a microcontroller with a small motor.</p>`;
await build({ title: 'Sensorless Control of a Permanent Magnet Motor', subtitle: 'A portable C controller tested with a simulated motor and inverter', body,
  abstract: `This project controls a permanent magnet motor without a position sensor. The controller is written in portable C and estimates the rotor angle from currents and voltages. In simulation it started in all ${S.count} random test cases between 500 and 3000 rpm, with a median electrical angle error of ${S.median.toFixed(1)}°. At lower speeds the method depends strongly on the winding resistance. A stall check stops the motor when the rotor is lost. No hardware was used.`,
  terms: 'Field-oriented control, observers, permanent magnet motors, sensorless control.',
  refs: ['J. Lee, J. Hong, K. Nam, R. Ortega, L. Praly, and A. Astolfi, "Sensorless control of surface-mount permanent-magnet synchronous motors based on a nonlinear observer," <i>IEEE Trans. Power Electron.</i>, vol. 25, no. 2, pp. 290–297, Feb. 2010.',
    'H. Kim, J. Son, and J. Lee, "A high-speed sliding-mode observer for the sensorless speed control of a PMSM," <i>IEEE Trans. Ind. Electron.</i>, vol. 58, no. 9, pp. 4069–4077, Sep. 2011.'] });
