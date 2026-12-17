/*
 * tools/test-chapters.js — 章节自测总入口（node tools/test-chapters.js）。
 *
 * 把 js/core.js、js/engine.js、js/glossary.js 与全部章节装进一个 vm 沙箱，
 * 再逐个运行 tools/tests/<id>.js。章节文件在 Node 里不会碰 DOM，因为它们只
 * 注册数据和 mount 函数；测试直接调用 FM.labKernels[<id>] 里的纯逻辑。
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');

function makeSandbox() {
  const sandbox = {
    console, JSON, Math, Number, String, Object, Array, Set, Map, Boolean, Date,
    Error, TypeError, RangeError, isNaN, parseInt, parseFloat, encodeURIComponent, decodeURIComponent
  };
  sandbox.globalThis = sandbox;
  sandbox.window = sandbox;
  // 章节只注册数据与 mount，但少数文件会在顶层引用 document；给一个空壳，
  // 保证「Node 里加载章节」不会因为环境差异失败。
  sandbox.document = {
    querySelector: () => null,
    querySelectorAll: () => [],
    getElementById: () => null,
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
  return sandbox;
}

function loadInto(sandbox, relative) {
  const absolute = path.join(ROOT, relative);
  vm.runInContext(fs.readFileSync(absolute, 'utf8'), sandbox, { filename: relative });
}

const sandbox = makeSandbox();
for (const file of ['js/core.js', 'js/engine.js', 'js/glossary.js']) loadInto(sandbox, file);

const chapterDir = path.join(ROOT, 'js/chapters');
const chapterFiles = fs.readdirSync(chapterDir).filter((name) => name.endsWith('.js')).sort();
for (const name of chapterFiles) loadInto(sandbox, 'js/chapters/' + name);

const FM = sandbox.FM;

let failed = 0;
let passed = 0;
const failures = [];

function check(name, condition, detail) {
  if (condition) { passed += 1; return; }
  failed += 1;
  failures.push({ name, detail });
  console.log('    ✗ ' + name + (detail === undefined ? '' : ' — ' + detail));
}

// ---------------------------------------------------------------------------
// 课程级结构检查：先保证目录数据本身自洽，再跑各章逻辑测试。
// ---------------------------------------------------------------------------
console.log('== 课程结构');

const seenIds = new Set();
const seenOrders = new Set();
for (const chapter of FM.chapters) {
  if (seenIds.has(chapter.id)) check('章节 id 唯一：' + chapter.id, false);
  seenIds.add(chapter.id);
  if (seenOrders.has(chapter.order)) check('章节 order 唯一：' + chapter.order, false);
  seenOrders.add(chapter.order);
}

check('章节数量为 14', FM.chapters.length === 14, String(FM.chapters.length));
check('order 连续覆盖 1..14', FM.chapters.map((c) => c.order).sort((a, b) => a - b).every((v, i) => v === i + 1), FM.chapters.map((c) => c.order).join(','));

const EXPECTED = [
  ['ch01', 1, 1], ['testing-levels', 2, 1], ['property-based-testing', 3, 2], ['shrinking', 4, 2],
  ['ch02', 5, 3], ['ch03', 6, 3], ['ch04', 7, 3], ['ch05', 8, 3], ['ch06', 9, 3],
  ['ch07', 10, 4], ['model-based-testing', 11, 4], ['ch08', 12, 5], ['ch09', 13, 5], ['ch10', 14, 6]
];
for (const [id, order, phase] of EXPECTED) {
  const chapter = FM.chapters.find((c) => c.id === id);
  if (!chapter) { check('存在章节 ' + id, false); continue; }
  check(id + ' 的 order 为 ' + order, chapter.order === order, String(chapter.order));
  check(id + ' 的 phase 为 ' + phase, chapter.phase === phase, String(chapter.phase));
}

for (const chapter of FM.chapters) {
  const prefix = chapter.id + ' ';
  check(prefix + '有 frame 五问', Boolean(chapter.frame) && ['object', 'property', 'exploration', 'oracle', 'evidence'].every((key) => typeof chapter.frame[key] === 'string' && chapter.frame[key].length > 8));
  check(prefix + '有 report 六字段', Boolean(chapter.report) && ['checked', 'scope', 'assumptions', 'result', 'evidence', 'unchecked'].every((key) => typeof chapter.report[key] === 'string' && chapter.report[key].length > 4));
  check(prefix + '有 predict 与三个以上选项', Boolean(chapter.predict) && Array.isArray(chapter.predict.choices) && chapter.predict.choices.length >= 3 && Number.isInteger(chapter.predict.answer));
  check(prefix + '有实验', Boolean(chapter.lab) && typeof chapter.lab.mount === 'function');
  check(prefix + '实验标注了 kind', Boolean(chapter.lab) && ['real', 'sim'].includes(chapter.lab.kind));
  check(prefix + '有术语卡', Array.isArray(chapter.terms) && chapter.terms.length >= 3);
  check(prefix + '有来源', Array.isArray(chapter.sources) && chapter.sources.length >= 2 && chapter.sources.every((s) => /^https?:\/\//.test(s.url || '')));
  check(prefix + 'L1/L2/L3 非空', ['l1', 'l2', 'l3'].every((layer) => Array.isArray(chapter[layer]) && chapter[layer].length > 0));
  check(prefix + '正文没有硬编码章节总数', !/\b10\s*章\b|十\s*章/.test(JSON.stringify({ l1: chapter.l1, l2: chapter.l2, l3: chapter.l3 })));
}

// 术语卡的词名必须是 glossary 里已有的规范词形（去掉括号里的英文/缩写后比对）。
// 这一条防止章节作者自造词，让「点术语卡跳词条」这个交互有东西可跳。
const glossaryZh = (FM.glossary && FM.glossary.entries ? FM.glossary.entries : []).map((entry) => entry.zh);
function termBase(term) {
  return String(term).replace(/[（(][^）)]*[）)]\s*$/, '').trim();
}
for (const chapter of FM.chapters) {
  const terms = Array.isArray(chapter.terms) ? chapter.terms : [];
  for (const item of terms) {
    const base = termBase(item.term);
    check(chapter.id + ' 的术语「' + base + '」在术语表里', glossaryZh.includes(base), '词条里没有这个写法');
  }
}

// ---------------------------------------------------------------------------
// 各章自测
// ---------------------------------------------------------------------------
const testDir = path.join(ROOT, 'tools/tests');
const testFiles = fs.existsSync(testDir)
  ? fs.readdirSync(testDir).filter((name) => name.endsWith('.js')).sort()
  : [];

for (const name of testFiles) {
  const id = name.replace(/\.js$/, '');
  console.log('== ' + id);
  if (!FM.chapters.some((chapter) => chapter.id === id)) {
    check(id + ' 的自测对应一个存在的章节', false);
    continue;
  }
  if (!FM.labKernels[id]) {
    check(id + ' 注册了 FM.labKernels', false);
    continue;
  }
  let run;
  try {
    run = require(path.join(testDir, name));
  } catch (error) {
    check(id + ' 测试文件可以加载', false, error.message);
    continue;
  }
  try {
    run({ FM, check, engine: FM.engine, kernel: FM.labKernels[id] });
  } catch (error) {
    check(id + ' 测试运行不抛异常', false, error && error.message);
  }
}

for (const chapter of FM.chapters) {
  if (!FM.labKernels[chapter.id]) check(chapter.id + ' 缺少 tools/tests/' + chapter.id + '.js 对应的内核', false);
}

console.log('');
console.log('结果：' + passed + ' 项通过，' + failed + ' 项失败');
if (failed) {
  console.log('');
  console.log('失败项：');
  for (const failure of failures) console.log('  · ' + failure.name + (failure.detail === undefined ? '' : ' — ' + failure.detail));
}
process.exit(failed === 0 ? 0 : 1);
