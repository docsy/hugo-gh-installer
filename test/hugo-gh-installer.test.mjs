import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  arch,
  archiveOfThisSystem,
  makeStandInRelease,
  system,
} from './stand-in-release.mjs';

const packageRoot = path.join(import.meta.dirname, '..');
const command = path.join(packageRoot, 'hugo-gh-installer.mjs');
const version = '0.160.1';

// A new folder, removed when the test ends. Its real path, since the command
// prints one.
const makeFolder = (t) => {
  const folder = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), 'hugo-gh-installer-')),
  );
  t.after(() => fs.rmSync(folder, { recursive: true }));
  return folder;
};

// A stand-in for the release of Hugo `version`, removed when the test ends.
const makeRelease = (t, archives) => {
  const release = makeStandInRelease(version, archives);
  t.after(() => fs.rmSync(release, { recursive: true }));
  return release;
};

// Runs the command in `cwd`, with stand-ins for the network and the clock
// (`stand-in-network.mjs`).
const run = (
  args,
  {
    cwd,
    release = '',
    outcomes = [],
    failingCleanup = false,
    env = process.env,
  } = {},
) =>
  spawnSync(
    process.execPath,
    [
      ...['--import', import.meta.resolve('./stand-in-network.mjs')],
      ...(failingCleanup
        ? ['--import', import.meta.resolve('./stand-in-failing-cleanup.mjs')]
        : []),
      ...[command, ...args],
    ],
    {
      cwd,
      encoding: 'utf8',
      env: {
        ...env,
        STAND_IN_RELEASE: release,
        STAND_IN_OUTCOMES: JSON.stringify(outcomes),
      },
    },
  );

const whatHugoSays = (hugo) =>
  spawnSync(hugo, { encoding: 'utf8' }).stdout?.trim();

test('hugo-gh-installer shows its usage for arguments that it does not take', () => {
  const argumentLists = [
    [],
    ['v0.160.1'],
    ['0.160'],
    ['0.160.1', '0.161.0'],
    ['0.160.1', '--extended'],
    ['0.160.1', '-d'],
    ['-d', 'out', '0.160.1'],
    ['0.160.1', '-d', '--extended'],
    ['0.160.1', '-d', '-d'],
    ['--uninstall', '0.160.1'],
  ];
  for (const args of argumentLists) {
    const refusedRun = run(args);
    const given = `given ${JSON.stringify(args)}`;
    assert.equal(refusedRun.status, 1, `run fails, ${given}`);
    assert.match(
      refusedRun.stderr,
      /^Usage: hugo-gh-installer VERS \[-d DIR\]/,
      `standard error is the usage, ${given}`,
    );
    assert.equal(refusedRun.stdout, '', `standard output is empty, ${given}`);
  }
});

for (const flag of ['-d', '--dest']) {
  test(`hugo-gh-installer puts Hugo in the folder named by \`${flag}\`, and prints its path`, (t) => {
    const cwd = makeFolder(t);
    const hugo = path.join(cwd, 'some/folder/hugo');

    const installRun = run([version, flag, 'some/folder'], {
      cwd,
      release: makeRelease(t),
    });

    assert.equal(installRun.stderr, '', 'standard error is empty');
    assert.equal(
      installRun.stdout,
      `${hugo}\n`,
      "standard output is the binary's absolute path",
    );
    assert.equal(
      whatHugoSays(hugo),
      `stand-in Hugo from ${archiveOfThisSystem}`,
      "binary is the Hugo of the release's archive",
    );
  });
}

test('hugo-gh-installer puts Hugo in `node_modules/.bin` of the current folder by default, in place of an earlier one', (t) => {
  const cwd = makeFolder(t);
  const hugo = path.join(cwd, 'node_modules/.bin/hugo');
  fs.mkdirSync(path.dirname(hugo), { recursive: true });
  fs.writeFileSync(hugo, 'the earlier Hugo');

  const installRun = run([version], { cwd, release: makeRelease(t) });

  assert.equal(installRun.stdout, `${hugo}\n`, 'printed path is the default');
  assert.equal(
    whatHugoSays(hugo),
    `stand-in Hugo from ${archiveOfThisSystem}`,
    "binary is the Hugo of the release's archive",
  );
  assert.deepEqual(
    fs.readdirSync(path.dirname(hugo)),
    ['hugo'],
    'folder holds Hugo alone',
  );
});

test('hugo-gh-installer puts Hugo in the folder that it made, through a link and `..`', (t) => {
  const cwd = makeFolder(t);
  fs.mkdirSync(path.join(cwd, 'group/src'), { recursive: true });
  fs.symlinkSync('group/src', path.join(cwd, 'current'));
  fs.mkdirSync(path.join(cwd, 'out'));
  const hugo = path.join(cwd, 'group/out/hugo');

  const installRun = run([version, '-d', 'current/../out'], {
    cwd,
    release: makeRelease(t),
  });

  assert.equal(
    installRun.stdout,
    `${hugo}\n`,
    "printed path is the made folder's real one",
  );
  assert.equal(
    whatHugoSays(hugo),
    `stand-in Hugo from ${archiveOfThisSystem}`,
    "binary there is the Hugo of the release's archive",
  );
  assert.deepEqual(
    fs.readdirSync(path.join(cwd, 'out')),
    [],
    'folder of that name in the current folder is left alone',
  );
});

test('hugo-gh-installer takes a folder whose name starts with a dash, written as `./-name`', (t) => {
  const cwd = makeFolder(t);

  const installRun = run([version, '-d', './-docs'], {
    cwd,
    release: makeRelease(t),
  });

  assert.equal(
    installRun.stdout,
    `${path.join(cwd, '-docs/hugo')}\n`,
    'printed path is in the folder',
  );
});

test('hugo-gh-installer succeeds when Hugo is in place and the cleanup alone fails', (t) => {
  const cwd = makeFolder(t);

  const installRun = run([version, '-d', '.'], {
    cwd,
    release: makeRelease(t),
    failingCleanup: true,
  });

  assert.equal(installRun.status, 0, 'run succeeds');
  assert.equal(
    installRun.stdout,
    `${path.join(cwd, 'hugo')}\n`,
    "standard output is the binary's path",
  );
  assert.match(
    installRun.stderr,
    /could not remove/,
    'standard error names what was left',
  );
});

test(
  "hugo-gh-installer takes the archive of the machine's architecture before the universal one",
  { skip: system !== 'darwin' && 'macOS alone has a universal archive' },
  (t) => {
    const cwd = makeFolder(t);
    const ofTheArchitecture = `darwin-${arch}.tar.gz`;

    run([version, '-d', '.'], {
      cwd,
      release: makeRelease(t, ['darwin-universal.pkg', ofTheArchitecture]),
    });

    assert.equal(
      whatHugoSays(path.join(cwd, 'hugo')),
      `stand-in Hugo from ${ofTheArchitecture}`,
      "binary is the Hugo of the architecture's archive",
    );
  },
);

test('hugo-gh-installer fails when the release has no archive for the system, and names what it looked for', (t) => {
  const cwd = makeFolder(t);

  const failedRun = run([version], {
    cwd,
    release: makeRelease(t, ['plan9-amd64.tar.gz']),
  });

  assert.equal(failedRun.status, 1, 'run fails');
  assert.ok(
    failedRun.stderr.includes(`hugo_${version}_${system}-${arch}.tar.gz`),
    "standard error names an archive of the system's",
  );
  assert.deepEqual(fs.readdirSync(cwd), [], 'current folder is left empty');
});

test('hugo-gh-installer refuses an archive that does not match its SHA-256, and leaves the earlier Hugo', (t) => {
  const cwd = makeFolder(t);
  const release = makeRelease(t);
  fs.appendFileSync(
    path.join(release, `hugo_${version}_${archiveOfThisSystem}`),
    'a byte more',
  );
  fs.writeFileSync(path.join(cwd, 'hugo'), 'the earlier Hugo');

  const refusedRun = run([version, '-d', '.'], { cwd, release });

  assert.equal(refusedRun.status, 1, 'run fails');
  assert.match(
    refusedRun.stderr,
    /SHA-256/,
    'standard error gives the SHA-256 as the cause',
  );
  assert.deepEqual(fs.readdirSync(cwd), ['hugo'], 'folder holds nothing new');
  assert.equal(
    fs.readFileSync(path.join(cwd, 'hugo'), 'utf8'),
    'the earlier Hugo',
    'earlier Hugo is as it was',
  );
});

test("hugo-gh-installer unpacks with the system's tool, not a dependency's command", (t) => {
  const cwd = makeFolder(t);
  // Stand-ins for a dependency's commands, which npm puts first on `PATH`.
  const bin = path.join(cwd, 'node_modules/.bin');
  fs.mkdirSync(bin, { recursive: true });
  for (const tool of ['pkgutil', 'tar']) {
    fs.writeFileSync(path.join(bin, tool), '#!/bin/sh\nexit 1\n', {
      mode: 0o755,
    });
  }

  const installRun = run([version], {
    cwd,
    release: makeRelease(t),
    env: {
      ...process.env,
      PATH: [bin, process.env.PATH].join(path.delimiter),
    },
  });

  assert.equal(installRun.status, 0, 'run succeeds');
  assert.equal(
    whatHugoSays(path.join(bin, 'hugo')),
    `stand-in Hugo from ${archiveOfThisSystem}`,
    "binary is the Hugo of the release's archive",
  );
});

const linesOf = (text) => text.trim().split('\n');
// The waits that the command announces, in seconds, and the ones that it asks
// the clock for, in milliseconds.
const announcedWaits = (stderr) =>
  [...stderr.matchAll(/Trying again in (\d+) s\./g)].map(([, s]) => Number(s));
const clockWaits = (stderr) =>
  [...stderr.matchAll(/stand-in clock: a wait of (\d+) ms/g)].map(([, ms]) =>
    Number(ms),
  );

test('hugo-gh-installer makes a failed request again, for the checksums file as for the archive', (t) => {
  const cwd = makeFolder(t);

  const installRun = run([version], {
    cwd,
    release: makeRelease(t),
    outcomes: ['no response', 503, null, 429],
  });

  assert.equal(installRun.status, 0, 'run succeeds');
  assert.deepEqual(
    announcedWaits(installRun.stderr),
    [1, 5, 1],
    'standard error has a line for each failed try, with its wait',
  );
  assert.deepEqual(
    clockWaits(installRun.stderr),
    [1000, 5000, 1000],
    'each wait is the one announced',
  );
});

test('hugo-gh-installer gives up on a request that keeps failing, and gives the cause', (t) => {
  const cwd = makeFolder(t);

  const failedRun = run([version], {
    cwd,
    release: makeRelease(t),
    outcomes: [503, 503, 503, 503],
  });

  assert.equal(failedRun.status, 1, 'run fails');
  assert.deepEqual(
    clockWaits(failedRun.stderr),
    [1000, 5000, 10000],
    'request is made again three times, after waits of 1, 5 and 10 s',
  );
  assert.match(
    linesOf(failedRun.stderr).at(-1),
    /503/,
    'last line gives the cause',
  );
});

test('hugo-gh-installer takes a status of 404 as final', (t) => {
  const cwd = makeFolder(t);

  const failedRun = run([version], {
    cwd,
    release: makeRelease(t),
    outcomes: [404],
  });

  assert.equal(failedRun.status, 1, 'run fails');
  assert.deepEqual(
    linesOf(failedRun.stderr).map((line) => /404/.test(line)),
    [true],
    'standard error is one line, which names the status',
  );
});

test('hugo-gh-installer --uninstall removes Hugo from `node_modules/.bin` of the current folder by default, and prints its path', (t) => {
  const cwd = makeFolder(t);
  const bin = path.join(cwd, 'node_modules/.bin');
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(path.join(bin, 'hugo'), 'a Hugo');
  fs.writeFileSync(path.join(bin, 'other'), 'another command');

  const uninstallRun = run(['--uninstall'], { cwd });

  assert.equal(uninstallRun.status, 0, 'run succeeds');
  assert.equal(
    uninstallRun.stdout,
    `${path.join(bin, 'hugo')}\n`,
    "standard output is the removed binary's absolute path",
  );
  assert.deepEqual(
    fs.readdirSync(bin),
    ['other'],
    'folder holds what else was there',
  );
});

test('hugo-gh-installer --uninstall removes Hugo from the folder named by `-d`', (t) => {
  const cwd = makeFolder(t);
  fs.mkdirSync(path.join(cwd, 'some/folder'), { recursive: true });
  fs.writeFileSync(path.join(cwd, 'some/folder/hugo'), 'a Hugo');

  const uninstallRun = run(['--uninstall', '-d', 'some/folder'], { cwd });

  assert.equal(uninstallRun.status, 0, 'run succeeds');
  assert.deepEqual(
    fs.readdirSync(path.join(cwd, 'some/folder')),
    [],
    'folder is left empty',
  );
});

test('hugo-gh-installer --uninstall removes Hugo from the folder that `-d` names, through a link and `..`', (t) => {
  const cwd = makeFolder(t);
  fs.mkdirSync(path.join(cwd, 'group/src'), { recursive: true });
  fs.symlinkSync('group/src', path.join(cwd, 'current'));
  for (const folder of ['group/out', 'out']) {
    fs.mkdirSync(path.join(cwd, folder));
    fs.writeFileSync(path.join(cwd, folder, 'hugo'), 'a Hugo');
  }

  const uninstallRun = run(['--uninstall', '-d', 'current/../out'], { cwd });

  assert.equal(
    uninstallRun.stdout,
    `${path.join(cwd, 'group/out/hugo')}\n`,
    "printed path is under the folder's real one",
  );
  assert.deepEqual(
    fs.readdirSync(path.join(cwd, 'group/out')),
    [],
    'folder is left empty',
  );
  assert.deepEqual(
    fs.readdirSync(path.join(cwd, 'out')),
    ['hugo'],
    'folder of that name in the current folder is left alone',
  );
});

test('hugo-gh-installer --uninstall removes nothing where the folder that `--dest` names, through a link and `..`, is not there', (t) => {
  const cwd = makeFolder(t);
  fs.mkdirSync(path.join(cwd, 'group/src'), { recursive: true });
  fs.symlinkSync('group/src', path.join(cwd, 'current'));
  fs.mkdirSync(path.join(cwd, 'out'));
  fs.writeFileSync(path.join(cwd, 'out/hugo'), 'a Hugo');

  const uninstallRun = run(['--uninstall', '--dest', 'current/../out'], {
    cwd,
  });

  assert.equal(uninstallRun.status, 0, 'run succeeds');
  assert.equal(
    uninstallRun.stderr,
    'hugo-gh-installer: no Hugo to uninstall from current/../out\n',
    'standard error names the folder as given',
  );
  assert.deepEqual(
    fs.readdirSync(path.join(cwd, 'out')),
    ['hugo'],
    'folder of that name in the current folder is left alone',
  );
});

test('hugo-gh-installer --uninstall removes a `hugo` that is a link to nothing', (t) => {
  const cwd = makeFolder(t);
  const bin = path.join(cwd, 'node_modules/.bin');
  fs.mkdirSync(bin, { recursive: true });
  fs.symlinkSync('nothing', path.join(bin, 'hugo'));

  const uninstallRun = run(['--uninstall'], { cwd });

  assert.equal(
    uninstallRun.stdout,
    `${path.join(bin, 'hugo')}\n`,
    "standard output is the removed link's absolute path",
  );
  assert.deepEqual(fs.readdirSync(bin), [], 'folder is left empty');
});

test('hugo-gh-installer --uninstall succeeds where there is no Hugo, and says so', (t) => {
  const cwd = makeFolder(t);
  const bin = path.join(cwd, 'node_modules/.bin');
  fs.mkdirSync(bin, { recursive: true });

  const uninstallRun = run(['--uninstall'], { cwd });

  assert.equal(uninstallRun.status, 0, 'run succeeds');
  assert.equal(uninstallRun.stdout, '', 'standard output is empty');
  assert.equal(
    uninstallRun.stderr,
    'hugo-gh-installer: no Hugo to uninstall from node_modules/.bin\n',
    'standard error says so, and names the folder',
  );
  assert.deepEqual(fs.readdirSync(bin), [], 'folder is left in place');
});

test('hugo-gh-installer runs by its name, as npm links it in a project', (t) => {
  const project = makeFolder(t);
  // The package as npm installs it: its files, and its command linked in
  // `node_modules/.bin`.
  // FIXME: a link, so not for Windows, where npm writes a script per command.
  const manifest = JSON.parse(
    fs.readFileSync(path.join(packageRoot, 'package.json'), 'utf8'),
  );
  const installedPackage = path.join(project, 'node_modules', manifest.name);
  const bin = path.join(project, 'node_modules/.bin');
  fs.mkdirSync(installedPackage, { recursive: true });
  fs.mkdirSync(bin);
  for (const file of ['package.json', ...manifest.files]) {
    fs.cpSync(path.join(packageRoot, file), path.join(installedPackage, file));
  }
  const script = manifest.bin['hugo-gh-installer'];
  fs.chmodSync(path.join(installedPackage, script), 0o755);
  fs.symlinkSync(
    path.join('..', manifest.name, script),
    path.join(bin, 'hugo-gh-installer'),
  );

  // Run the way an npm script does.
  const installRun = spawnSync('hugo-gh-installer', [version], {
    cwd: project,
    encoding: 'utf8',
    env: {
      ...process.env,
      PATH: [bin, process.env.PATH].join(path.delimiter),
      NODE_OPTIONS: `--import=${import.meta.resolve('./stand-in-network.mjs')}`,
      STAND_IN_RELEASE: makeRelease(t),
    },
  });

  assert.equal(
    installRun.stdout,
    `${path.join(bin, 'hugo')}\n`,
    "printed path is in the project's `node_modules/.bin`",
  );
});

test('the package holds its command, its manifest, its license and its readme', () => {
  const packRun = spawnSync('npm', ['pack', '--dry-run', '--json'], {
    cwd: packageRoot,
    encoding: 'utf8',
  });
  assert.equal(packRun.status, 0, `npm pack succeeds\n${packRun.stderr}`);
  const [{ files }] = JSON.parse(packRun.stdout);

  assert.deepEqual(
    files.map((file) => file.path).sort(),
    ['LICENSE', 'README.md', 'hugo-gh-installer.mjs', 'package.json'],
    'packed files are the command, the manifest, the license and the readme',
  );
});

test('hugo-gh-installer installs, from GitHub, a Hugo that answers the version asked for', (t) => {
  const cwd = makeFolder(t);

  const installRun = spawnSync(
    process.execPath,
    [command, version, '-d', '.'],
    { cwd, encoding: 'utf8' },
  );

  assert.equal(installRun.status, 0, `run succeeds\n${installRun.stderr}`);
  const versionRun = spawnSync(installRun.stdout.trim(), ['version'], {
    encoding: 'utf8',
  });
  assert.match(
    versionRun.stdout ?? '',
    new RegExp(`v${version.replaceAll('.', '\\.')}(?!\\d)`),
    `Hugo at the printed path is v${version}`,
  );
});
