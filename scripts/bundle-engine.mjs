// Puts Python, the engine and its libraries into build/engine for the installer.
// Run it on the operating system the installer is for. The one exception: `--windows` prepares the
// Windows x64 engine on Linux or macOS. It cannot be started there, so check that installer on Windows.
import { execFileSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readdir, rename, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PYTHON = '3.12';
const root = join(import.meta.dirname, '..');
const target = join(root, 'build/engine');
const cross = process.argv.includes('--windows') && process.platform !== 'win32';
const windows = cross || process.platform === 'win32';
const run = (command, args) => execFileSync(command, args, { stdio: 'inherit' });

await rm(target, { recursive: true, force: true });
await mkdir(target, { recursive: true });
const temporary = await mkdtemp(join(tmpdir(), 'gestura-python-'));

// The relocatable builds from python-build-standalone, which uv downloads and verifies.
const request = cross ? `cpython-${PYTHON}-windows-x86_64-none` : PYTHON;
run('uv', ['python', 'install', request, '--install-dir', temporary, '--no-bin']);
const installed = (await readdir(temporary, { withFileTypes: true })).find(
  (entry) => entry.isDirectory() && entry.name.startsWith(`cpython-${PYTHON}.`),
);
if (!installed) throw new Error('uv did not install Python.');
const python = join(target, 'python');
await cp(join(temporary, installed.name), python, { recursive: true, verbatimSymlinks: true });
await rm(temporary, { recursive: true, force: true });

const requirements = join(target, 'requirements.txt');
run('uv', [
  ...['export', '--project', join(root, 'engine'), '--no-dev', '--no-emit-project', '--quiet'],
  ...['--frozen', '--output-file', requirements],
]);
const executable = join(python, windows ? 'python.exe' : 'bin/python3');
run('uv', [
  ...['pip', 'install', '--target', join(target, 'site-packages')],
  ...(cross
    ? ['--python-platform', 'x86_64-pc-windows-msvc', '--python-version', PYTHON]
    : ['--python', executable]),
  ...['--requirements', requirements, '--require-hashes', '--only-binary', ':all:'],
  // Published as source only. It is one pure Python file, pinned by hash like the rest.
  ...['--no-binary', 'docopt', '--quiet'],
]);
await cp(join(root, 'engine/gestura'), join(target, 'app/gestura'), {
  recursive: true,
  filter: (path) => !path.includes('__pycache__'),
});

// Parts of Python that the engine never uses.
const library = windows ? join(python, 'Lib') : join(python, 'lib', `python${PYTHON}`);
const unused = [
  'test',
  'idlelib',
  'tkinter',
  'turtledemo',
  'ensurepip',
  'lib2to3',
  'site-packages',
];
for (const name of unused) await rm(join(library, name), { recursive: true, force: true });
if (!windows) {
  for (const name of await readdir(join(python, 'lib'))) {
    if (/^(tcl|tk|itcl|thread\d|libtcl|libtk)/.test(name)) {
      await rm(join(python, 'lib', name), { recursive: true, force: true });
    }
  }
  await rm(join(python, 'share'), { recursive: true, force: true });
  await rm(join(python, 'include'), { recursive: true, force: true });
} else {
  for (const name of ['tcl', 'include', 'libs', 'Scripts', 'python']) {
    await rm(join(python, name), { recursive: true, force: true });
  }
  for (const name of await readdir(join(python, 'DLLs'))) {
    if (/^(_tkinter|tcl|tk|zlib1)/.test(name)) await rm(join(python, 'DLLs', name));
  }
}
// Second copies of the speech libraries, and command-line starters that point to the build folder.
await rm(join(target, 'site-packages', windows ? 'Scripts' : 'bin'), {
  recursive: true,
  force: true,
});
await rename(requirements, join(target, 'REQUIREMENTS.txt'));

if (cross) {
  console.log('Windows engine prepared. It was not started: this computer does not run Windows.');
  process.exit();
}

// Proof that the bundle works on its own, before it goes into an installer.
execFileSync(executable, ['-B', '-m', 'gestura', 'validate-packs', join(root, 'language-packs')], {
  stdio: 'inherit',
  env: {
    ...(windows ? { SYSTEMROOT: process.env.SYSTEMROOT } : {}),
    PYTHONPATH: [join(target, 'app'), join(target, 'site-packages')].join(windows ? ';' : ':'),
  },
});
execFileSync(executable, ['-B', '-c', 'import sherpa_onnx, espeakng_loader, uvicorn'], {
  stdio: 'inherit',
  env: { PYTHONPATH: join(target, 'site-packages'), SYSTEMROOT: process.env.SYSTEMROOT ?? '' },
});
