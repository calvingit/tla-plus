#!/usr/bin/env node
/*
 * tools/test-chapter.js — 只跑一章的自测：node tools/test-chapter.js property-based-testing
 * 供并行开发时单章验证；总入口仍是 tools/test-chapters.js。
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const id = process.argv[2];
if (!id) {
  console.error('用法：node tools/test-chapter.js <chapter-id>');
  process.exit(2);
}

const sandbox = {
  console, JSON, Math, Number, String, Object, Array, Set, Map, Boolean, Date,
  Error, TypeError, RangeError, isNaN, parseInt, parseFloat, encodeURIComponent, decodeURIComponent
};
sandbox.globalThis = sandbox;
sandbox.window = sandbox;
sandbox.document = {
  querySelector: () => null, querySelectorAll: () => [], getElementById: () => null,
  addEventListener: () => {},
  createElement: () => ({ style: {}, setAttribute() {}, appendChild() {}, addEventListener() {}, classList: { add() {}, remove() {} } }),
  body: { appendChild() {} }
};
sandbox.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
sandbox.location = { hash: '' };
sandbox.matchMedia = () => ({ matches: false });
sandbox.setTimeout = setTimeout;
sandbox.clearTimeout = clearTimeout;
sandbox.requestAnimationFrame = (fn) => setTimeout(fn, 0);
sandbox.Element = class {};
vm.createContext(sandbox);

for (const file of ['js/core.js', 'js/engine.js', 'js/glossary.js', 'js/chapters/' + id + '.js']) {
  const absolute = path.join(ROOT, file);
  if (!fs.existsSync(absolute)) { console.error('缺少文件：' + file); process.exit(1); }
  vm.runInContext(fs.readFileSync(absolute, 'utf8'), sandbox, { filename: file });
}

const FM = sandbox.FM;
const chapter = FM.chapters.find((item) => item.id === id);
if (!chapter) { console.error('章节没有注册：' + id); process.exit(1); }

let failed = 0;
let passed = 0;
function check(name, condition, detail) {
  if (condition) { passed += 1; return; }
  failed += 1;
  console.log('  ✗ ' + name + (detail === undefined ? '' : ' — ' + detail));
}

console.log('== 结构：' + id);
check('注册了 labKernels', Boolean(FM.labKernels[id]));
check('有 frame 五问', Boolean(chapter.frame) && ['object', 'property', 'exploration', 'oracle', 'evidence'].every((k) => typeof chapter.frame[k] === 'string' && chapter.frame[k].length > 8));
check('有 report 六字段', Boolean(chapter.report) && ['checked', 'scope', 'assumptions', 'result', 'evidence', 'unchecked'].every((k) => typeof chapter.report[k] === 'string' && chapter.report[k].length > 4));
check('实验标注了 kind', Boolean(chapter.lab) && ['real', 'sim'].includes(chapter.lab.kind));
check('有术语卡', Array.isArray(chapter.terms) && chapter.terms.length >= 3);
check('有来源', Array.isArray(chapter.sources) && chapter.sources.length >= 2 && chapter.sources.every((s) => /^https?:\/\//.test(s.url || '')));
check('L1/L2/L3 非空', ['l1', 'l2', 'l3'].every((layer) => Array.isArray(chapter[layer]) && chapter[layer].length > 0));

const testFile = path.join(ROOT, 'tools/tests/' + id + '.js');
if (!fs.existsSync(testFile)) {
  check('存在 tools/tests/' + id + '.js', false);
} else {
  console.log('== 逻辑：' + id);
  try {
    require(testFile)({ FM, check, engine: FM.engine, kernel: FM.labKernels[id] });
  } catch (error) {
    check('测试不抛异常', false, error && error.stack ? error.stack.split('\n')[0] : String(error));
  }
}

console.log('');
console.log('结果：' + passed + ' 项通过，' + failed + ' 项失败');
process.exit(failed === 0 ? 0 : 1);
