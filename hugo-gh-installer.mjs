#!/usr/bin/env node
// @ts-check

import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const usage = `Usage: hugo-gh-installer VERS [-d DIR]
       hugo-gh-installer --uninstall [-d DIR]
  VERS            the Hugo version to install, as X.Y.Z
  --uninstall     remove Hugo's binary from the folder
  -d, --dest DIR  the binary's folder (default: node_modules/.bin)`;

const args = process.argv.slice(2);
const [version = '', flag, dirGiven = 'node_modules/.bin'] = args;
const uninstall = version === '--uninstall';
const formIsOk =
  args.length === 1 ||
  // A folder whose name starts with a dash is written as `./-name`.
  (args.length === 3 &&
    (flag === '-d' || flag === '--dest') &&
    /^[^-]/.test(dirGiven));
if (!formIsOk || !(uninstall || /^\d+\.\d+\.\d+$/.test(version))) {
  console.error(usage);
  process.exit(1);
}

const onWindows = process.platform === 'win32';
const binary = onWindows ? 'hugo.exe' : 'hugo';

if (uninstall) {
  // The folder by its real path, as an install takes it. One that is not there
  // has no Hugo: no other path stands in for it.
  const hugo =
    fs.statSync(dirGiven, { throwIfNoEntry: false }) &&
    path.join(fs.realpathSync.native(dirGiven), binary);
  // Not `existsSync`, which takes a link to nothing for no Hugo.
  if (hugo && fs.lstatSync(hugo, { throwIfNoEntry: false })) {
    fs.rmSync(hugo);
    console.log(hugo);
  } else {
    console.error(`hugo-gh-installer: no Hugo to uninstall from ${dirGiven}`);
  }
  process.exit();
}

/**
 * Ends the run as a failure.
 *
 * @param {string} cause
 * @returns {never}
 */
function fail(cause) {
  console.error(`hugo-gh-installer: ${cause}`);
  process.exit(1);
}

/**
 * Gets a file of the release. A request that fails for a cause that may pass
 * is made again, after each of the waits.
 *
 * @param {string} name
 */
async function request(name) {
  const url = `https://github.com/gohugoio/hugo/releases/download/v${version}/${name}`;
  const waitsInSeconds = [1, 5, 10];
  for (let failedTries = 0; ; failedTries++) {
    let cause;
    let mayPass = true;
    try {
      const response = await fetch(url);
      if (response.ok) return Buffer.from(await response.arrayBuffer());
      cause = `status ${response.status}`;
      mayPass = response.status >= 500 || [408, 429].includes(response.status);
    } catch (error) {
      const { message, cause: inner } = /** @type {Error} */ (error);
      cause = inner instanceof Error ? inner.message : message;
    }
    const wait = waitsInSeconds[failedTries];
    if (!mayPass || wait === undefined) fail(`${url}: ${cause}`);
    console.error(
      `hugo-gh-installer: ${url}: ${cause}. Trying again in ${wait} s.`,
    );
    await new Promise((resolve) => setTimeout(resolve, wait * 1000));
  }
}

// Each line of the checksums file is a SHA-256, two spaces, and an archive's
// name.
const checksums = (await request(`hugo_${version}_checksums.txt`)).toString();
const sha256Of = new Map(
  checksums
    .trim()
    .split('\n')
    .map((line) => {
      const [sha256, name] = line.split(/\s+/);
      return [name, sha256];
    }),
);

// A release names a system and an architecture as Go does. On macOS, the
// universal archive serves a machine whose architecture has none of its own.
const system = onWindows ? 'windows' : process.platform;
const arch = process.arch === 'x64' ? 'amd64' : process.arch;
const wanted = [
  `${system}-${arch}`,
  ...(system === 'darwin' ? ['darwin-universal'] : []),
].flatMap((systemAndArch) =>
  ['.tar.gz', '.zip', '.pkg'].map(
    (type) => `hugo_${version}_${systemAndArch}${type}`,
  ),
);
const archive = wanted.find((name) => sha256Of.has(name));
if (!archive) {
  fail(`Hugo ${version}'s release has none of: ${wanted.join(', ')}`);
}

const bytes = await request(archive);
const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
if (sha256 !== sha256Of.get(archive)) {
  fail(`${archive} does not match its SHA-256 in the release's checksums file`);
}

// Unpacked beside its place, then renamed into it: Hugo appears there whole,
// or what was there stays. The folder by its real path, so that every step
// means the folder that was made, whatever links and `..` the given path has.
fs.mkdirSync(dirGiven, { recursive: true });
const dir = fs.realpathSync.native(dirGiven);
const workFolder = fs.mkdtempSync(path.join(dir, 'hugo-gh-installer-'));
try {
  const archivePath = path.join(workFolder, archive);
  fs.writeFileSync(archivePath, bytes);
  // For a tool called by name: a `PATH` without the commands of the project's
  // dependencies, which npm puts first.
  const withSystemPath = {
    env: {
      ...process.env,
      PATH: (process.env.PATH ?? '')
        .split(path.delimiter)
        .filter((folder) => !folder.endsWith('node_modules/.bin'))
        .join(path.delimiter),
    },
  };
  let unpackedBinary = path.join(workFolder, binary);
  if (archive.endsWith('.pkg')) {
    const unpackedFolder = path.join(workFolder, 'pkg');
    execFileSync(
      'pkgutil',
      ['--expand-full', archivePath, unpackedFolder],
      withSystemPath,
    );
    unpackedBinary = path.join(unpackedFolder, 'Payload', binary);
  } else {
    // On Windows, the system's own `tar`, by its path: it reads a `.zip`,
    // which another `tar` on `PATH`, such as Git's, does not.
    const tar = onWindows
      ? path.join(process.env.SystemRoot ?? 'C:/Windows', 'System32/tar.exe')
      : 'tar';
    execFileSync(
      tar,
      ['-xf', archivePath, '-C', workFolder, binary],
      withSystemPath,
    );
  }
  fs.renameSync(unpackedBinary, path.join(dir, binary));
} finally {
  // Hugo is in place by now, or the run has failed already: a work folder
  // that stays is not a failure of its own.
  try {
    fs.rmSync(workFolder, { recursive: true });
  } catch (error) {
    const { message } = /** @type {Error} */ (error);
    console.error(
      `hugo-gh-installer: could not remove ${workFolder}: ${message}`,
    );
  }
}

console.log(path.join(dir, binary));
