// Test support, not a test: loaded before the command by Node's `--import`, it
// answers `fetch` in place of the network, and ends every wait at once, with
// the wait that it was given said on standard error. Each
// request gets the next outcome listed in `STAND_IN_OUTCOMES`: a status,
// `no response`, or `null` for the file of its name in the folder
// `STAND_IN_RELEASE`. Once the list is used up, every request gets its file, or
// a 404 when the folder has none.

import fs from 'node:fs';
import path from 'node:path';

const outcomes = JSON.parse(process.env.STAND_IN_OUTCOMES ?? '[]');

globalThis.fetch = async (url) => {
  const outcome = outcomes.shift();
  if (outcome === 'no response') throw new TypeError('no response');
  if (outcome) return new Response('', { status: outcome });
  const file = path.join(
    process.env.STAND_IN_RELEASE ?? '',
    path.basename(String(url)),
  );
  return fs.existsSync(file)
    ? new Response(fs.readFileSync(file))
    : new Response('', { status: 404 });
};

const realSetTimeout = globalThis.setTimeout;
globalThis.setTimeout = (callback, wait) => {
  console.error(`stand-in clock: a wait of ${wait} ms`);
  return realSetTimeout(callback);
};
