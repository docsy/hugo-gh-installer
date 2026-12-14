// Test support, not a test: loaded before the command by Node's `--import`, it
// makes every removal of a folder fail, as a file still in use does on Windows.

import fs from 'node:fs';

fs.rmSync = () => {
  throw new Error('a stand-in for a removal that fails');
};
