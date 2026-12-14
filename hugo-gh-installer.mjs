#!/usr/bin/env node
// @ts-check

const usage = `Usage: hugo-gh-installer VERS [-d DIR]
  VERS    the Hugo version to install, as X.Y.Z
  -d DIR  the folder that gets the binary (default: node_modules/.bin)`;

const args = process.argv.slice(2);
let dir = 'node_modules/.bin';
const flag = args.indexOf('-d');
if (flag >= 0) [, dir] = args.splice(flag, 2);
const [version] = args;
if (args.length !== 1 || !/^\d+\.\d+\.\d+$/.test(version) || !dir) {
  console.error(usage);
  process.exit(1);
}
