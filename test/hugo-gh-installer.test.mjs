import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import test from 'node:test';

const command = path.join(import.meta.dirname, '../hugo-gh-installer.mjs');

const run = (args, options = {}) =>
  spawnSync(process.execPath, [command, ...args], {
    encoding: 'utf8',
    ...options,
  });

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
