'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

global.ChessCoachLines = require('../js/coach_lines.js');
const ChessI18n = require('../js/i18n.js');

const ROOT = path.resolve(__dirname, '..');
const LANGS = ChessI18n.SUPPORTED_LANGS;
assert.deepEqual(LANGS, ['zh', 'ja', 'en', 'fr', 'de', 'es']);

function extractPlaceholders(str) {
  return Array.from(new Set(String(str || '').match(/\{[a-zA-Z0-9_]+\}/g) || [])).sort();
}

// 1. 100% key and {placeholder} parity across all 6 languages
const zhKeys = Object.keys(ChessI18n.MESSAGES.zh).sort();
for (const lang of LANGS) {
  const dict = ChessI18n.MESSAGES[lang];
  const keys = Object.keys(dict).sort();
  assert.deepEqual(keys, zhKeys, `Key mismatch in locale "${lang}"`);
  for (const k of zhKeys) {
    assert.deepEqual(
      extractPlaceholders(dict[k]),
      extractPlaceholders(ChessI18n.MESSAGES.zh[k]),
      `Placeholder mismatch for "${lang}.${k}"`
    );
  }
}

// 2. Verify every data-i18n* ref in index.html & every t()/tr() literal in js/app.js + js/lan.js
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const htmlRefs = [];
const htmlRe = /data-i18n(?:-(?:html|placeholder|title|aria))?="([^"]+)"/g;
let hm;
while ((hm = htmlRe.exec(html)) !== null) {
  htmlRefs.push(hm[1]);
  assert.ok(hm[1] in ChessI18n.MESSAGES.zh, `Missing HTML i18n key: ${hm[1]}`);
}

const appJs = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
const appKeys = [];
const appRe = /\bt\(\s*'([a-zA-Z0-9_]+)'/g;
let am;
while ((am = appRe.exec(appJs)) !== null) {
  appKeys.push(am[1]);
  assert.ok(am[1] in ChessI18n.MESSAGES.zh, `Missing app.js i18n key: ${am[1]}`);
}

const lanJs = fs.readFileSync(path.join(ROOT, 'js/lan.js'), 'utf8');
const lanKeys = [];
const lanRe = /\btr\(\s*'([a-zA-Z0-9_]+)'/g;
let lm;
while ((lm = lanRe.exec(lanJs)) !== null) {
  lanKeys.push(lm[1]);
  assert.ok(lm[1] in ChessI18n.MESSAGES.zh, `Missing lan.js i18n key: ${lm[1]}`);
}

// 3. CoachLines 6-language flavor parity
const flavors = Object.keys(global.ChessCoachLines.LINES.zh).sort();
for (const lang of LANGS) {
  assert.deepEqual(Object.keys(global.ChessCoachLines.LINES[lang]).sort(), flavors);
  for (const f of flavors) {
    assert.ok(global.ChessCoachLines.LINES[lang][f].length >= 4, `Sparse flavor ${lang}.${f}`);
  }
}

// 4. Browser language detection
assert.equal(ChessI18n.detectBrowserLang({ languages: ['zh-TW', 'en-US'] }), 'zh');
assert.equal(ChessI18n.detectBrowserLang({ languages: ['ja-JP'] }), 'ja');
assert.equal(ChessI18n.detectBrowserLang({ languages: ['fr-CA'] }), 'fr');
assert.equal(ChessI18n.detectBrowserLang({ languages: ['de-AT'] }), 'de');
assert.equal(ChessI18n.detectBrowserLang({ languages: ['es-MX'] }), 'es');
assert.equal(ChessI18n.detectBrowserLang({ languages: ['ko-KR'] }), 'en');

console.log(
  `PASS tests/i18n.test.js (${zhKeys.length} keys × 6 langs, ${htmlRefs.length} HTML refs, ${appKeys.length} app.js keys, ${lanKeys.length} lan.js keys, ${flavors.length} coach flavors)`
);
