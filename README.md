# Sensorless motor drive

Controls a permanent magnet motor without a position sensor. The controller is portable C99.

**The motor and inverter are simulated.** The code has not run on a microcontroller yet.

![Tool](report/figures/tool.png)

## Features

- Field-oriented control with space-vector modulation
- Rotor angle from a nonlinear flux observer and a phase-locked loop
- Dead-time compensation, overcurrent trip and stall check
- Browser tool that runs the real C code

## Results

| Test | Result |
|---|---|
| Random starts, 500 to 3000 rpm | 600 of 600 |
| Median angle error (electrical) | 1.3° |
| Lowest speed at full load | 200 rpm (100 rpm stops with a fault) |

Method and limits: [report](report/report.pdf).

## Run it

Needs Node.js 22 or newer and a C compiler (gcc, clang or Visual Studio). There are no packages to install.

```
npm start              # http://127.0.0.1:4350
npm test
npm run experiments
```

`firmware/` holds the controller. `sim/` holds the simulated motor.

Developed with AI assistance (Claude).
