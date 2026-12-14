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

const command = path.join(import.meta.dirname, '../hugo-gh-installer.mjs');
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
const run = (args, { cwd, release = '', env = process.env } = {}) =>
  spawnSync(
    process.execPath,
    [
      ...['--import', import.meta.resolve('./stand-in-network.mjs')],
      ...[command, ...args],
    ],
    { cwd, encoding: 'utf8', env: { ...env, STAND_IN_RELEASE: release } },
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

test('hugo-gh-installer puts Hugo in the folder named by `-d`, and prints its path', (t) => {
  const cwd = makeFolder(t);
  const hugo = path.join(cwd, 'some/folder/hugo');

  const installRun = run([version, '-d', 'some/folder'], {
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
