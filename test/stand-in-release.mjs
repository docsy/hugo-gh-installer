// Test support, not a test: makes the files of a stand-in for a release of
// Hugo, for `stand-in-network.mjs` to serve.
// FIXME: not for Windows, whose archive is a `.zip` that holds a `hugo.exe`.

import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// This system and its architecture, as a release names them.
export const system = process.platform;
export const arch = process.arch === 'x64' ? 'amd64' : process.arch;

// The archive that a stand-in release has for this system by default.
export const archiveOfThisSystem =
  system === 'darwin' ? 'darwin-universal.pkg' : `${system}-${arch}.tar.gz`;

// Makes a new folder at every call, and returns its path; the caller removes
// it. The folder holds the release's checksums file, and an archive for each of
// `archives`, named as `darwin-universal.pkg` is. The Hugo in an archive is a
// script that says which archive it is from.
export function makeStandInRelease(version, archives = [archiveOfThisSystem]) {
  const release = fs.mkdtempSync(path.join(os.tmpdir(), 'stand-in-release-'));
  const checksums = archives.map((archive) => {
    const archivePath = path.join(release, `hugo_${version}_${archive}`);
    const root = fs.mkdtempSync(path.join(release, 'root-'));
    fs.writeFileSync(
      path.join(root, 'hugo'),
      `#!/bin/sh\necho "stand-in Hugo from ${archive}"\n`,
      { mode: 0o755 },
    );
    if (archive.endsWith('.pkg')) {
      execFileSync('pkgbuild', [
        ...['--root', root, '--identifier', 'stand-in.hugo'],
        ...['--install-location', '/', archivePath],
      ]);
    } else {
      execFileSync('tar', ['-czf', archivePath, '-C', root, 'hugo']);
    }
    fs.rmSync(root, { recursive: true });
    const sha256 = crypto
      .createHash('sha256')
      .update(fs.readFileSync(archivePath))
      .digest('hex');
    return `${sha256}  ${path.basename(archivePath)}\n`;
  });
  fs.writeFileSync(
    path.join(release, `hugo_${version}_checksums.txt`),
    checksums.join(''),
  );
  return release;
}
