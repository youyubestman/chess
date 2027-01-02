'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');

function runNode(args) {
  execFileSync(process.execPath, args, { cwd: ROOT, stdio: 'inherit' });
}

// 1. Syntax check every JS & MJS file
const jsFiles = fs
  .readdirSync(path.join(ROOT, 'js'))
  .filter((f) => f.endsWith('.js'))
  .map((f) => path.join('js', f));
const apiFiles = fs
  .readdirSync(path.join(ROOT, 'api'))
  .filter((f) => f.endsWith('.mjs'))
  .map((f) => path.join('api', f));

for (const file of [...jsFiles, ...apiFiles]) {
  runNode(['--check', file]);
}
console.log(`PASS syntax check (${jsFiles.length} js + ${apiFiles.length} api files)`);

// 2. Run all regression suites
for (const suite of [
  'tests/engine.test.js',
  'tests/i18n.test.js',
  'tests/coach.test.js',
  'tests/puzzles.test.js',
  'tests/pgn_library.test.js',
  'tests/api.test.mjs',
]) {
  runNode([suite]);
}

console.log('\nALL REPOSITORY TESTS PASSED!');
