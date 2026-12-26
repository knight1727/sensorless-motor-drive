// Compiles the controller with the simulated motor. Uses cc/gcc/clang, or Visual Studio on Windows.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('..', import.meta.url)); process.chdir(root); mkdirSync('build', { recursive: true });
const win = process.platform === 'win32', exe = win ? 'build/sim.exe' : 'build/sim', src = ['firmware/foc.c', 'sim/sim.c'], all = [...src, 'firmware/foc.h'];
if (existsSync(exe) && all.every((f) => statSync(f).mtimeMs < statSync(exe).mtimeMs)) process.exit(0);
const cc = [process.env.CC, 'gcc', 'clang', 'cc'].find((c) => c && spawnSync(c, ['--version']).status === 0);
if (cc) execFileSync(cc, ['-std=c99', '-O2', '-Wall', '-Wextra', '-Werror', '-o', exe, ...src, '-lm'], { stdio: 'inherit' });
else if (win) {
  const where = 'C:/Program Files (x86)/Microsoft Visual Studio/Installer/vswhere.exe';
  if (!existsSync(where)) throw new Error('No C compiler found. Install gcc, clang or Visual Studio C++ tools.');
  const vs = execFileSync(where, ['-latest', '-products', '*', '-property', 'installationPath'], { encoding: 'utf8' }).trim();
  writeFileSync('build/compile.cmd', `@call "${vs}\\VC\\Auxiliary\\Build\\vcvars64.bat" >nul || exit /b 1\r\n@cl /nologo /std:c11 /O2 /W4 /WX /D_CRT_SECURE_NO_WARNINGS /Fe:build\\sim.exe /Fo:build\\ ${src.map((s) => s.replaceAll('/', '\\')).join(' ')}\r\n`);
  execFileSync('cmd.exe', ['/d', '/c', 'build\\compile.cmd'], { stdio: 'inherit' });
} else throw new Error('No C compiler found. Install gcc or clang.');
console.log('Built', exe);
