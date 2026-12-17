#!/usr/bin/env node
/*
 * tools/extract-snippet.js — 从章节源码里抽出代码块，供校验脚本使用。
 *
 *   node tools/extract-snippet.js <chapter-file> <lang> --index <n>
 *   node tools/extract-snippet.js <chapter-file> <lang> --match "<子串>"
 *   node tools/extract-snippet.js <chapter-file> <lang> --list
 *
 * 按 index 取是旧接口；校验清单改用 --match，这样章节增删别的代码块时
 * 不会把校验悄悄指到另一段代码上。匹配不到时以非零退出，绝不输出空内容。
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const [file, lang] = process.argv.slice(2);
const flagIndex = process.argv.indexOf('--index');
const flagMatch = process.argv.indexOf('--match');
const list = process.argv.includes('--list');

if (!file || !lang) {
  console.error('用法：node tools/extract-snippet.js <chapter-file> <lang> (--index n | --match text | --list)');
  process.exit(2);
}

const ROOT = path.resolve(__dirname, '..');
const sandbox = {
  console, JSON, Math, Number, String, Object, Array, Set, Map, Boolean, Date,
  Error, TypeError, RangeError, encodeURI, encodeURIComponent
};
sandbox.globalThis = sandbox;
sandbox.window = sandbox;
sandbox.document = {
  querySelector: () => null, querySelectorAll: () => [], getElementById: () => null,
  addEventListener: () => {}, createElement: () => ({ style: {}, setAttribute() {}, appendChild() {}, addEventListener() {}, classList: { add() {}, remove() {} } }),
  body: { appendChild() {} }
};
sandbox.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
sandbox.location = { hash: '' };
sandbox.matchMedia = () => ({ matches: false });
sandbox.setTimeout = setTimeout;
sandbox.Element = class {};
vm.createContext(sandbox);

for (const dep of ['js/core.js']) {
  const absolute = path.join(ROOT, dep);
  if (fs.existsSync(absolute)) vm.runInContext(fs.readFileSync(absolute, 'utf8'), sandbox, { filename: dep });
}
const chapterPath = path.resolve(ROOT, file);
vm.runInContext(fs.readFileSync(chapterPath, 'utf8'), sandbox, { filename: file });

const chapters = sandbox.FM.chapters;
const chapter = chapters[chapters.length - 1];
const blocks = [];
for (const layer of ['l1', 'l2', 'l3']) {
  for (const block of chapter[layer] || []) {
    if (block.type === 'code' && block.lang === lang) blocks.push(block);
  }
}

if (list) {
  blocks.forEach((block, index) => {
    console.log(index + ' :: ' + (block.caption || '(无 caption)').slice(0, 90));
  });
  process.exit(0);
}

let chosen = null;
if (flagMatch > 0) {
  const needle = process.argv[flagMatch + 1] || '';
  chosen = blocks.find((block) => (block.caption || '').indexOf(needle) >= 0 || (block.code || '').indexOf(needle) >= 0);
  if (!chosen) {
    console.error('在 ' + file + ' 里没有匹配 "' + needle + '" 的 ' + lang + ' 代码块');
    process.exit(1);
  }
} else if (flagIndex > 0) {
  chosen = blocks[Number(process.argv[flagIndex + 1])];
  if (!chosen) {
    console.error(file + ' 里没有第 ' + process.argv[flagIndex + 1] + ' 个 ' + lang + ' 代码块');
    process.exit(1);
  }
} else {
  console.error('需要 --index 或 --match');
  process.exit(2);
}

if (!chosen.code || !chosen.code.trim()) {
  console.error('匹配到的代码块是空的');
  process.exit(1);
}
process.stdout.write(chosen.code);
