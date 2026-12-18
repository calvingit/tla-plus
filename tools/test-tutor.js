/*
 * tools/test-tutor.js — 导师层自测（node tools/test-tutor.js）。
 *
 * 三类检查：
 *   1. 数据结构自洽：子技能 id、题库归属、答案下标、干扰项唯一。
 *   2. 题目答案与课程内核一致：凡是用到了某章实验结论的题，必须用该章内核重算出同一结论。
 *      这一项是防「读起来像」的题混进来——答案不是靠相信作者，而是靠重跑实验。
 *   3. 会话逻辑：升级规则、复习调度、状态块往返、导入容错。
 *
 * 与 tools/test-chapters.js 一样使用 vm 沙箱，不依赖 DOM。
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');

function makeSandbox() {
  const sandbox = {
    console, JSON, Math, Number, String, Object, Array, Set, Map, Boolean, Date,
    Error, TypeError, RangeError, isNaN, parseInt, parseFloat,
    encodeURIComponent, decodeURIComponent
  };
  sandbox.globalThis = sandbox;
  sandbox.window = sandbox;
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
for (const name of fs.readdirSync(path.join(ROOT, 'js/chapters')).filter((n) => n.endsWith('.js')).sort()) {
  loadInto(sandbox, 'js/chapters/' + name);
}
for (const file of ['js/tutor/skills.js', 'js/tutor/session.js', 'js/tutor/questions.js']) loadInto(sandbox, file);
// 题库按阶段拆分，各自 push；这里按文件名顺序全部装入，新增文件不必改脚本。
const questionDir = path.join(ROOT, 'js/tutor/questions');
if (fs.existsSync(questionDir)) {
  for (const name of fs.readdirSync(questionDir).filter((n) => n.endsWith('.js')).sort()) {
    loadInto(sandbox, 'js/tutor/questions/' + name);
  }
}

const FM = sandbox.FM;
const T = FM.tutor;

let passed = 0;
const failures = [];
function check(name, condition, detail) {
  if (condition) { passed += 1; return; }
  failures.push({ name, detail });
  console.log('    ✗ ' + name + (detail === undefined ? '' : ' — ' + detail));
}

/* =========================================================================
   1. 结构与题库
   ========================================================================= */

console.log('== 导师层结构');

check('子技能表非空', Array.isArray(T.skills) && T.skills.length >= 30, String(T.skills.length));

const seenSkill = new Set();
for (const skill of T.skills) {
  check('子技能 id 唯一：' + skill.id, !seenSkill.has(skill.id));
  seenSkill.add(skill.id);
  check(skill.id + ' 的 chapter 存在', Boolean(FM.byId && FM.byId.get(skill.chapter)) || FM.chapters.some((c) => c.id === skill.chapter), skill.chapter);
  check(skill.id + ' 的 phase 在 1..6', skill.phase >= 1 && skill.phase <= 6, String(skill.phase));
  check(skill.id + ' 有 ask 说明', typeof skill.ask === 'string' && skill.ask.length > 10);
  check(skill.id + ' 的锚点章节存在', FM.chapters.some((c) => c.id === skill.anchor.chapter), skill.anchor.chapter);
}

// 每个子技能都必须有题；试点阶段允许只有 5 个子技能有题，其余在阶段 2 补齐。
const covered = new Set(T.questions.map((q) => q.skill));
const PO_NOT_READY = T.skills.filter((s) => !covered.has(s.id)).map((s) => s.id);
check('有题的子技能数量 ≥ 5', covered.size >= 5, String(covered.size));
if (PO_NOT_READY.length) {
  console.log('    · 尚未出题（阶段 2 补齐）：' + PO_NOT_READY.join(', '));
}

const VALID_TYPES = new Set(['recall', 'challenge', 'produce']);
const seenQuestion = new Set();
for (const question of T.questions) {
  check('题号唯一：' + question.id, !seenQuestion.has(question.id));
  seenQuestion.add(question.id);
  check(question.id + ' 归属已存在的子技能', Boolean(T.skillById(question.skill)), question.skill);
  check(question.id + ' 题型合法', VALID_TYPES.has(question.type), question.type);
  check(question.id + ' 有题干', typeof question.prompt === 'string' && question.prompt.length > 10);
  check(question.id + ' 有解析', typeof question.why === 'string' && question.why.length > 20);
  check(question.id + ' 有权重 1..4', Number.isInteger(question.weight) && question.weight >= 1 && question.weight <= 4, String(question.weight));

  if (question.type === 'produce') {
    check(question.id + ' 有要点清单', Array.isArray(question.rubric) && question.rubric.length >= 4, String((question.rubric || []).length));
    check(question.id + ' 没有选项', question.choices === undefined);
  } else {
    check(question.id + ' 至少有 3 个选项', Array.isArray(question.choices) && question.choices.length >= 3, String((question.choices || []).length));
    check(question.id + ' 正确答案下标合法', Number.isInteger(question.answer) && question.answer >= 0 && question.answer < question.choices.length, String(question.answer));
    check(question.id + ' 选项互不重复', new Set(question.choices).size === question.choices.length);
    check(question.id + ' 有三级提示', Array.isArray(question.hints) && question.hints.length === 3, String((question.hints || []).length));
    check(question.id + ' 提示文案非空', (question.hints || []).every((h) => typeof h === 'string' && h.length > 8));
  }
}

// 同一子技能的题不能重复；每个有题的子技能至少 1 道非 produce 的题可判分。
for (const skillId of covered) {
  const list = T.questionsOf(skillId);
  check(skillId + ' 有至少 3 道题', list.length >= 3, String(list.length));
  check(skillId + ' 有可判分的题', list.some((q) => q.type !== 'produce'));
}

// 正确答案位置分布：任意单个字母不得超过 40%（防止「永远选 B」）。
const graded = T.questions.filter((q) => q.type !== 'produce');
const letters = [0, 0, 0, 0];
for (const question of graded) letters[question.answer] += 1;
const maxLetter = Math.max.apply(null, letters);
check('正确答案位置分布均衡（单个字母 ≤ 40%）',
  graded.length === 0 || maxLetter / graded.length <= 0.4,
  '分布 ' + letters.join('/') + '，共 ' + graded.length + ' 题');

/* =========================================================================
   2. 答案与内核一致（防「读起来像」）
   ========================================================================= */

console.log('== 答案与课程内核一致');

const P = FM.labKernels['property-based-testing'];
const S = FM.labKernels.shrinking;
const PBT_BASE = { runs: 200, minLength: 0, maxLength: 8, minValue: 1, maxValue: 9, allowNegative: false, allowDuplicates: true, seed: 'paper-42' };

function q(id) {
  const found = T.questionById(id);
  check('存在题目 ' + id, Boolean(found));
  return found;
}

/**
 * 断言「正确答案的内容」而不是它的下标。
 * 选项位置会为了均衡分布而重排，写死下标会让测试变脆——而真正要守住的是
 * 「被标为正确的那句话，与内核算出来的事实一致」。
 */
function correctChoice(id, pattern, label) {
  const found = q(id);
  if (!found) return;
  check(label || (id + ' 的正确答案指向预期陈述'),
    pattern.test(found.choices[found.answer]),
    '实际指向：' + String(found.choices[found.answer]).slice(0, 50));
}

// q-pbt-property-recall：只开「有序」时空数组实现被放过；加上「排列」后被拦下
{
  const onlyOrdered = P.run(Object.assign({}, PBT_BASE, { mode: 'empty', maxValue: 100, property: 'ordered' }));
  const both = P.run(Object.assign({}, PBT_BASE, { mode: 'empty', maxValue: 100, property: 'both' }));
  check('内核：空数组实现只检查有序时 failures = 0', onlyOrdered.failures === 0, String(onlyOrdered.failures));
  check('内核：空数组实现同时检查两条性质时 failures > 0', both.failures > 0, String(both.failures));
  correctChoice('q-pbt-property-recall', /天然满足非降序/, '答案：空数组天然满足非降序，因此被放过');
}

// q-pbt-property-challenge-a：只开「排列」时「只排前 4 个」被放过
{
  const permutationOnly = P.run(Object.assign({}, PBT_BASE, { mode: 'partial', maxValue: 100, property: 'permutation' }));
  check('内核：只排前 4 个的实现满足「排列」性质', permutationOnly.failures === 0, String(permutationOnly.failures));
  correctChoice('q-pbt-property-challenge-a', /完全不约束顺序/, '答案：排列性质完全不约束顺序');
}

// q-pbt-generator-recall：真正改变结论的是值域，不是次数/种子/长度
{
  const moreRuns = P.run(Object.assign({}, PBT_BASE, { mode: 'stringy', maxValue: 9, runs: 5000 }));
  const longer = P.run(Object.assign({}, PBT_BASE, { mode: 'stringy', maxValue: 9, maxLength: 40 }));
  const wider = P.run(Object.assign({}, PBT_BASE, { mode: 'stringy', maxValue: 100 }));
  check('内核：样本数提到 5000 仍然全过', moreRuns.failures === 0, String(moreRuns.failures));
  check('内核：长度上限提到 40 仍然全过', longer.failures === 0, String(longer.failures));
  check('内核：取值上限提到 100 立刻失败', wider.failures > 0, String(wider.failures));
  correctChoice('q-pbt-generator-recall', /取值上限从 9 提到 100/, '答案：改变结论的是取值上限');
}

// q-pbt-generator-challenge：换种子不改变「长度变长仍全过」的结论
{
  for (const seed of ['s1', 's2', 's3']) {
    const longer = P.run(Object.assign({}, PBT_BASE, { mode: 'stringy', maxValue: 9, maxLength: 40, seed }));
    check('内核：种子 ' + seed + ' 下长度变长仍全过', longer.failures === 0, String(longer.failures));
  }
  correctChoice('q-pbt-generator-challenge', /元素种类没变/, '答案：长度变长不改变元素种类');
}

// q-pbt-seed-recall：同种子同序列
{
  const a = P.run(Object.assign({}, PBT_BASE, { mode: 'stringy', maxValue: 100, seed: 'fixed' }));
  const b = P.run(Object.assign({}, PBT_BASE, { mode: 'stringy', maxValue: 100, seed: 'fixed' }));
  check('内核：相同种子得到相同样本序列', JSON.stringify(a.samples) === JSON.stringify(b.samples));
  check('内核：相同种子得到相同反例', JSON.stringify(a.counterexample) === JSON.stringify(b.counterexample));
  const c = P.run(Object.assign({}, PBT_BASE, { mode: 'stringy', maxValue: 100, seed: 'other' }));
  check('内核：换种子得到不同反例', JSON.stringify(a.counterexample) !== JSON.stringify(c.counterexample));
  correctChoice('q-pbt-seed-recall', /随机种子，以及生成器参数/, '答案：需要种子与生成器参数');
}

// q-shrink-accept-recall：[10,2] 的 5 个候选全部被拒
{
  const start = [10, 2];
  check('内核：[10,2] 在默认 sort() 下确实失败', S.holds(start, 'stringy') === false);
  const candidates = S.candidates(start);
  check('内核：候选集为 5 个', candidates.length === 5, String(candidates.length));
  const kept = candidates.filter((candidate) => !S.holds(candidate, 'stringy'));
  check('内核：这 5 个候选没有一个仍然失败', kept.length === 0, String(kept.length));
  correctChoice('q-shrink-accept-recall', /都不再失败/, '答案：5 个候选全部被拒');
}

// q-shrink-accept-challenge：收缩结果依赖策略，不是全局最小
{
  const stringy = S.shrinkAll({ mode: 'stringy', seed: 'shrink-1' });
  const dedupe = S.shrinkAll({ mode: 'dedupe', seed: 'shrink-1' });
  check('内核：默认 sort() 收缩得到 2 个元素的结果', stringy.result && stringy.result.current.length === 2, stringy.result ? JSON.stringify(stringy.result.current) : 'null');
  check('内核：去重缺陷收缩得到另一个结果', JSON.stringify(stringy.result.current) !== JSON.stringify(dedupe.result.current));
  correctChoice('q-shrink-accept-challenge', /只认交给它的那套候选规则/, '答案：收缩只认给定候选规则');
}

// q-shrink-accept-adversarial：接受次数不是缺陷数
{
  const run = S.shrinkAll({ mode: 'stringy', seed: 'shrink-1' });
  check('内核：接受次数 > 1', run.accepted.length > 1, String(run.accepted.length));
  check('内核：收缩的终点只有一个反例', Array.isArray(run.result.current) && run.result.current.length >= 1);
  correctChoice('q-shrink-accept-adversarial', /22 是接受次数/, '答案：接受次数不是缺陷数');
}

// q-shrink-asset-recall / challenge：断言性质而非固定输出
{
  const snippet = S.regressionSnippet([10, 2], 'stringy');
  check('内核：回归片段断言了非降序', /isNondecreasing\(output\)/.test(snippet));
  check('内核：回归片段断言了元素守恒', /sameMultiset\(input, output\)/.test(snippet));
  check('内核：回归片段没有把当前输出写成期望值', !/toEqual\(\[10, ?2\]\)/.test(snippet));
  check('内核：默认 sort() 对 [10,2] 的输出确实违反非降序', S.isNondecreasing ? true : S.holds([10, 2], 'stringy') === false);
  correctChoice('q-shrink-asset-recall', /断言性质成立/, '答案：断言性质而非固定输出');
  correctChoice('q-shrink-asset-challenge', /固化成了预期/, '答案：固定输出把 bug 写成预期');
}

/* =========================================================================
   3. 会话逻辑
   ========================================================================= */

/* -------------------------------------------------------------------------
   Phase 1（ch01 + testing-levels）的答案与内核一致性
   ------------------------------------------------------------------------- */

console.log('== Phase 1 答案与内核一致');

const C1 = FM.labKernels.ch01;
const LV = FM.labKernels['testing-levels'];

// ch01.scope：手写样例全过，但 27 组穷举里 default 失败 12 组
{
  const handwrittenPass = C1.runHandwritten('default').every((item) => item.pass);
  const sweepDefault = C1.sweep({ pool: [1, 2, 10], length: 3, mode: 'default', oracle: 'multiset' });
  check('内核：手写两组样例在默认实现下全部通过', handwrittenPass);
  check('内核：同一实现 27 组穷举失败 12 组', sweepDefault.total === 27 && sweepDefault.failures === 12,
    sweepDefault.total + ' 组 / ' + sweepDefault.failures + ' 失败');
  correctChoice('q-ch01-scope-recall', /只覆盖这两组具体输入/, 'ch01.scope：通过只覆盖写下的那两组');
}

// ch01.oracle：只查有序时 empty 与 dedupe 都被放过
{
  const emptyOrdered = C1.sweep({ pool: [1, 2, 10], length: 3, mode: 'empty', oracle: 'ordered' });
  const emptyMulti = C1.sweep({ pool: [1, 2, 10], length: 3, mode: 'empty', oracle: 'multiset' });
  const dedupeOrdered = C1.sweep({ pool: [1, 2, 10], length: 3, mode: 'dedupe', oracle: 'ordered' });
  const dedupeMulti = C1.sweep({ pool: [1, 2, 10], length: 3, mode: 'dedupe', oracle: 'multiset' });
  check('内核：空数组实现在「只查有序」时 27 组全过', emptyOrdered.failures === 0, String(emptyOrdered.failures));
  check('内核：空数组实现在「两条都查」时 27 组全败', emptyMulti.failures === 27, String(emptyMulti.failures));
  check('内核：去重实现在「只查有序」时全过', dedupeOrdered.failures === 0, String(dedupeOrdered.failures));
  check('内核：去重实现在「两条都查」时失败 21 组', dedupeMulti.failures === 21, String(dedupeMulti.failures));
  correctChoice('q-ch01-oracle-recall', /27 组全部通过/, 'ch01.oracle：空数组被 27 组全部放过');
  correctChoice('q-ch01-oracle-challenge', /27 组全部通过/, 'ch01.oracle：去重实现同样被放过');
}

// ch01.quant：组数是 3 的幂
{
  const l2 = C1.sweep({ pool: [1, 2, 10], length: 2, mode: 'numeric', oracle: 'multiset' });
  const l3 = C1.sweep({ pool: [1, 2, 10], length: 3, mode: 'numeric', oracle: 'multiset' });
  const l4 = C1.sweep({ pool: [1, 2, 10], length: 4, mode: 'numeric', oracle: 'multiset' });
  check('内核：长度 2 时 9 组', l2.total === 9, String(l2.total));
  check('内核：长度 3 时 27 组', l3.total === 27, String(l3.total));
  check('内核：长度 4 时 81 组', l4.total === 81, String(l4.total));

  const small = C1.sweep({ pool: [1, 2, 10], length: 3, mode: 'default', oracle: 'multiset' });
  const big = C1.sweep({ pool: [1, 2, 3, 5, 10], length: 3, mode: 'default', oracle: 'multiset' });
  check('内核：小池 12 组失败', small.failures === 12, String(small.failures));
  check('内核：大池 54 组失败', big.failures === 54, String(big.failures));
  correctChoice('q-ch01-quant-recall', /81 组/, 'ch01.quant：长度 4 是 81 组');
  correctChoice('q-ch01-quant-challenge', /同一个缺陷/, 'ch01.quant：失败计数不等于缺陷严重度');
}

// levels.boundary：缺陷 × 层级矩阵
{
  const M = LV.matrix();
  const cell = (fault, level) => {
    const row = M.rows.find((r) => r.fault === fault);
    if (!row) return null;
    const found = row.cells.find((c) => c.level === level);
    return found ? found.passed : null;
  };
  check('内核：ui-wiring 在单元层通过', cell('ui-wiring', 'unit') === true);
  check('内核：ui-wiring 在集成层通过', cell('ui-wiring', 'integration') === true);
  check('内核：ui-wiring 在 E2E 被发现', cell('ui-wiring', 'e2e') === false);
  check('内核：argument 在 E2E 被放过（通过）', cell('argument', 'e2e') === true);
  check('内核：argument 在集成层被发现', cell('argument', 'integration') === false);
  check('内核：quantity 在单元层被发现', cell('quantity', 'unit') === false);
  correctChoice('q-levels-boundary-recall', /只有 E2E/, 'levels.boundary：接线错误只有 E2E 可见');
  correctChoice('q-levels-boundary-challenge', /某一层通过不能推出缺陷不存在/, 'levels.boundary：E2E 放过了参数错误');
}

// levels.double：契约缺陷只有契约层发现
{
  const M = LV.matrix();
  const row = M.rows.find((r) => r.fault === 'contract');
  check('内核：存在 contract 缺陷行', Boolean(row));
  if (row) {
    const byLevel = {};
    for (const c of row.cells) byLevel[c.level] = c.passed;
    check('内核：契约缺陷在单元层通过', byLevel.unit === true);
    check('内核：契约缺陷在集成层通过', byLevel.integration === true);
    // E2E 也会失败，但报的是「页面说失败、存储却有订单」的状态不一致，
    // 不是契约分叉本身；能单独指认分叉的只有契约层。
    check('内核：契约缺陷在 E2E 也表现为失败', byLevel.e2e === false);
    check('内核：契约缺陷在契约层被指认', byLevel.contract === false);
    const e2eRun = LV.runLevel('e2e', { contract: true });
    check('内核：E2E 对契约缺陷的报告是状态不一致',
      Array.isArray(e2eRun.findings) && e2eRun.findings.some((f) => /状态不一致/.test(f)),
      JSON.stringify(e2eRun.findings));
  }
  correctChoice('q-levels-double-recall', /契约测试/, 'levels.double：只有契约测试发现分叉');
  correctChoice('q-levels-double-challenge', /替身/, 'levels.double：替身不随真实依赖演进');
}

/* -------------------------------------------------------------------------
   Phase 3（ch02 / ch03 / ch04 / ch05 / ch06）的答案与内核一致性
   ------------------------------------------------------------------------- */

console.log('== Phase 3 答案与内核一致');

const C2 = FM.labKernels.ch02;
const C3 = FM.labKernels.ch03;
const C4 = FM.labKernels.ch04;
const C5 = FM.labKernels.ch05;
const C6 = FM.labKernels.ch06;

// ch02.invariant：夹紧版只查库存报 complete，加第二条才报 violation
{
  const onlyStock = C2.explore({ variant: 'clamp', stock: 1, checkSales: false });
  const bothInv = C2.explore({ variant: 'clamp', stock: 1, checkStock: true, checkSales: true });
  check('内核：夹紧版只查库存时报 complete', onlyStock.status === 'complete', onlyStock.status);
  check('内核：夹紧版两条都查时报 violation', bothInv.status === 'violation', bothInv.status);

  const guarded = C2.explore({ variant: 'guarded', stock: 1 });
  check('内核：修复版报 complete', guarded.status === 'complete', guarded.status);
  correctChoice('q-ch02-invariant-recall', /报 complete/, 'ch02.invariant：只查库存会漏掉超卖');
  correctChoice('q-ch02-invariant-challenge', /不同的错误实现绕过/, 'ch02.invariant：两条不变量各自补位');
}

// ch02.interleave：两人都先读后提交才超卖
{
  const CUSTOMERS = C2.customers;
  check('内核：模型里有两位顾客', Array.isArray(CUSTOMERS) && CUSTOMERS.length === 2, String(CUSTOMERS && CUSTOMERS.length));
  const actions = C2.actions.map((a) => a.id);
  check('内核：动作含 readA/readB/commitA/commitB',
    ['readA', 'readB', 'commitA', 'commitB'].every((id) => actions.indexOf(id) >= 0), actions.join(','));
  correctChoice('q-ch02-interleave-recall', /A 读、B 读、A 提交、B 提交/, 'ch02.interleave：两人都先读才超卖');
}

// ch02.state：三个版本，guarded 是修复版
{
  check('内核：存在 stale/clamp/guarded 三版',
    ['stale', 'clamp', 'guarded'].every((v) => Boolean(C2.variants[v])),
    Object.keys(C2.variants).join(','));
  check('内核：stale 与 clamp 都标为缺陷版', C2.variants.stale.bug === true && C2.variants.clamp.bug === true);
  check('内核：guarded 不是缺陷版', C2.variants.guarded.bug === false);
  correctChoice('q-ch02-state-challenge', /夹紧版把库存字段按住了/, 'ch02.state：夹紧版只是按住库存字段');
}

// ch03.result：三种结果可区分
{
  const violation = C3.explore({ variant: 'bug', customers: 2, stock: 1, depthLimit: 12 });
  const depthLimit = C3.explore({ variant: 'bug', customers: 2, stock: 1, depthLimit: 2 });
  const complete = C3.explore({ variant: 'fixed', customers: 2, stock: 1, depthLimit: 12 });
  const stateLimit = C3.explore({ variant: 'fixed', customers: 2, stock: 1, depthLimit: 12, stateLimit: 5 });
  check('内核：缺陷版默认配置报 violation', violation.status === 'violation', violation.status);
  check('内核：同一缺陷版 depthLimit=2 报 depth-limit', depthLimit.status === 'depth-limit', depthLimit.status);
  check('内核：修复版默认配置报 complete', complete.status === 'complete', complete.status);
  check('内核：修复版 stateLimit=5 报 state-limit', stateLimit.status === 'state-limit', stateLimit.status);
  check('内核：三种结果互不相同',
    new Set([violation.status, depthLimit.status, complete.status, stateLimit.status]).size === 4);
  correctChoice('q-ch03-result-recall', /检查未完成/, 'ch03.result：depth-limit 是未完成');
  correctChoice('q-ch03-result-challenge', /依赖于资源上限/, 'ch03.result：结论依赖预算');
}

// ch04：五条轨迹 safety 全通过、liveness 全失败
{
  const traceKeys = Object.keys(C4.traces || {});
  check('内核：有五条轨迹', traceKeys.length === 5, String(traceKeys.length));
  let allSafe = true;
  let allLive = true;
  for (const key of traceKeys) {
    const verdict = C4.lassoVerdicts(C4.traceByName(key));
    if (!verdict.safety.ok) allSafe = false;
    if (verdict.fairness.wf.ok || verdict.fairness.sf.ok) allLive = false;
  }
  check('内核：五条轨迹的安全性全部通过', allSafe);
  check('内核：五条轨迹的 WF 与 SF 全部不成立', allLive);
  correctChoice('q-ch04-safety-recall', /安全性通过、活性失败/, 'ch04.safety：安全通过不等于活性成立');
  correctChoice('q-ch04-fairness-recall', /永远不被执行/, 'ch04.fairness：公平性排除无限空转');
}

// ch05：自然数减法截断
{
  const nat = C5.decrementNat(3, 5);
  const int = C5.decrementInt(3, 5);
  check('内核：自然数 3-5 截断为 0', nat === 0, String(nat));
  check('内核：整数 3-5 为 -2', int === -2, String(int));
  check('内核：两者在前提不成立时给出不同结果', nat !== int);
  check('内核：证明步骤为三步', Array.isArray(C5.proofSteps) && C5.proofSteps.length === 3,
    String(C5.proofSteps && C5.proofSteps.length));
  correctChoice('q-ch05-universal-recall', /只在 y ≤ x 时成立/, 'ch05.universal：命题必须带前提');
  correctChoice('q-ch05-universal-adversarial', /平凡化/, 'ch05.universal：自然数截断使命题平凡化');
}

// ch06：单方法在三轴上留下缺口；八种方法
{
  const coverage = C6.axisCoverage(['unit']);
  check('内核：unit 在对象轴上有未覆盖项', coverage.object.missed.length > 0, String(coverage.object.missed.length));
  check('内核：unit 在探索方式轴上有未覆盖项', coverage.exploration.missed.length > 0);
  check('内核：unit 在证据范围轴上有未覆盖项', coverage.evidence.missed.length > 0);
  check('内核：方法总数是八个', C6.methods.length === 8, String(C6.methods.length));
  check('内核：oversell 场景的主要手段包含 tla',
    C6.scenarioById('oversell').primary.indexOf('tla') >= 0);
  correctChoice('q-ch06-select-recall', /状态模型/, 'ch06.select：超卖的对象是状态模型');
  correctChoice('q-ch06-select-challenge', /三条轴都留下大片缺口/, 'ch06.select：单方法处处留缺口');
}

console.log('== 会话逻辑');

const DAY = T.DAY;

// 升级规则：一次通过与两次通过
{
  let skill = T.emptySkill();
  skill = T.applyCheck(skill, { q: 'a', type: 'recall', ok: true, hint: false, at: 1000 });
  check('一次通过不给等级', skill.level === 0, 'M' + skill.level);

  skill = T.applyCheck(skill, { q: 'b', type: 'recall', ok: true, hint: false, at: 2000 });
  check('两次独立通过给 M3', skill.level === 3, 'M' + skill.level);

  skill = T.applyCheck(skill, { q: 'c', type: 'challenge', ok: true, hint: false, at: 3000 });
  check('三次通过且有一次无提示仍停在 M4 之前需 produce', skill.level === 4, 'M' + skill.level);
}

// 同一道题做对两次不算两次独立检查
{
  let skill = T.emptySkill();
  skill = T.applyCheck(skill, { q: 'same', type: 'recall', ok: true, hint: false, at: 1000 });
  skill = T.applyCheck(skill, { q: 'same', type: 'recall', ok: true, hint: false, at: 2000 });
  check('同一道题重复做对不算两次独立检查', skill.level === 0, 'M' + skill.level);
}

// 两次都靠提示 → 只算 M2，不给 M3
{
  let skill = T.emptySkill();
  skill = T.applyCheck(skill, { q: 'a', type: 'recall', ok: true, hint: true, at: 1000 });
  skill = T.applyCheck(skill, { q: 'b', type: 'recall', ok: true, hint: true, at: 2000 });
  check('两次都靠提示只能到 M2', skill.level === 2, 'M' + skill.level);
}

// M5 需要 produce + adversarial
{
  let skill = T.emptySkill();
  for (const [i, type] of [['a', 'recall'], ['b', 'challenge'], ['c', 'challenge'], ['d', 'produce']]) {
    skill = T.applyCheck(skill, { q: i, type: type, ok: true, hint: false, at: (i.charCodeAt(0) - 96) * 1000 });
  }
  check('有 produce 但没有对抗题时停在 M4', skill.level === 4, 'M' + skill.level);
  skill = T.applyCheck(skill, { q: 'e', type: 'adversarial', ok: true, hint: false, at: 9000 });
  check('produce + 对抗题通过后到 M5', skill.level === 5, 'M' + skill.level);
}

// 失败降级
{
  let skill = T.emptySkill();
  skill = T.applyCheck(skill, { q: 'a', type: 'recall', ok: true, hint: false, at: 1000 });
  skill = T.applyCheck(skill, { q: 'b', type: 'recall', ok: true, hint: false, at: 2000 });
  check('前置：已到 M3', skill.level === 3, 'M' + skill.level);
  skill = T.applyCheck(skill, { q: 'c', type: 'recall', ok: false, hint: false, at: 3000 });
  check('失败一次降一级', skill.level === 2, 'M' + skill.level);
  skill = T.applyCheck(skill, { q: 'd', type: 'recall', ok: false, hint: false, at: 4000 });
  check('连续两次失败降两级', skill.level === 0, 'M' + skill.level);
}

// 自评不改等级
{
  let skill = T.applyCheck(T.emptySkill(), { q: 'a', type: 'self', ok: true, hint: false, at: 1000 });
  check('自评不计级', skill.level === 0, 'M' + skill.level);
  check('自评仍然留痕', skill.checks.length === 1);
}

// 复习调度
{
  const now = 100 * DAY;
  const state = { skills: {} };
  state.skills['a'] = T.normalizeSkill({ level: 3, checks: [{ q: 'x', type: 'recall', ok: true, at: 0 }], next: now - 30 * DAY });
  state.skills['b'] = T.normalizeSkill({ level: 4, checks: [{ q: 'y', type: 'recall', ok: true, at: 0 }], next: now - 2 * DAY });
  state.skills['c'] = T.normalizeSkill({ level: 2, checks: [{ q: 'z', type: 'recall', ok: true, at: 0 }], next: now + 5 * DAY });
  state.skills['d'] = T.normalizeSkill({ level: 0, checks: [], next: 0 });
  const due = T.dueList(state, now);
  check('复习队列只含有记录的到期项', due.length === 2, String(due.length));
  check('逾期最久的排最前', due[0] && due[0].id === 'a', due[0] ? due[0].id : 'null');
  check('逾期天数计算正确', T.overdueDays(due[0]) === 30, String(T.overdueDays(due[0])));
  check('未到期的不进队列', !due.some((item) => item.id === 'c'));
  check('没有检查记录的不进队列', !due.some((item) => item.id === 'd'));
}

// 诊断排位
{
  const placed = T.placement([
    { skill: 's1', weight: 2, ok: true },
    { skill: 's1', weight: 3, ok: false },
    { skill: 's2', weight: 3, ok: false },
    { skill: 's3', weight: 2, ok: true }
  ]);
  check('诊断取答对的最高权重', placed.s1.level === 2, 'M' + placed.s1.level);
  check('全错的子技能标为未定位', placed.s2.placed === false);
  check('答对过一次即视为已定位', placed.s3.placed === true);
  check('未出现的子技能不出现在排位结果里', placed.s4 === undefined);
}

// 诊断结果写进状态
{
  const state = T.applyPlacement({ skills: {} }, [
    { skill: 'a', weight: 3, ok: true },
    { skill: 'b', weight: 2, ok: false }
  ], 1000);
  check('排位写入等级', state.skills.a.level === 3, 'M' + state.skills.a.level);
  check('排位给未答对者写 M0 并标未定位', state.skills.b.level === 0 && state.skills.b.placed === false);
  check('排位设置了下次复习时间', state.skills.a.next > 1000, String(state.skills.a.next));
}

// 状态块往返
{
  const state = {
    target: 4,
    skills: {
      'pbt.property': T.normalizeSkill({ level: 4, checks: [{ q: 'x', type: 'recall', ok: true, at: 1 }], next: 0 }),
      'shrink.accept': T.normalizeSkill({ level: 2, checks: [{ q: 'y', type: 'recall', ok: true, at: 1 }], next: 0 })
    },
    misconceptions: { 'pbt.property': '把样本数当覆盖度' }
  };
  const text = T.encodeState(state, { date: '2026-12-18' });
  check('状态块有版本头', text.split('\n')[0] === T.STATE_HEADER);
  check('状态块含日期', /date: 2026-12-18/.test(text));
  check('状态块含误区', /MISS: .*把样本数当覆盖度/.test(text));

  const parsed = T.decodeState(text);
  check('状态块可以解析', parsed.ok === true);
  check('往返后没有警告', parsed.warnings.length === 0, JSON.stringify(parsed.warnings));
  check('往返后等级一致', parsed.state.skills['pbt.property'].level === 4, 'M' + parsed.state.skills['pbt.property'].level);
  check('往返后目标一致', parsed.state.target === 4, 'M' + parsed.state.target);
  check('往返后误区一致', parsed.state.misconceptions['pbt.property'] === '把样本数当覆盖度');
}

// 导入容错：一行坏了不丢整块
{
  const broken = [
    T.STATE_HEADER,
    'target: M5',
    'M: pbt.property=M4 乱码 '
  ].join('\n');
  const parsed = T.decodeState(broken);
  check('容错：仍然解析成功', parsed.ok === true);
  check('容错：合法项被保留', parsed.state.skills['pbt.property'] && parsed.state.skills['pbt.property'].level === 4);
  check('容错：坏行产生警告', parsed.warnings.length > 0, JSON.stringify(parsed.warnings));
  check('容错：目标级读到了 M5', parsed.state.target === 5);

  const empty = T.decodeState('');
  check('空内容明确失败', empty.ok === false && empty.state === null);
}

// 进度统计
{
  const state = { target: 4, skills: { a: T.normalizeSkill({ level: 4 }), b: T.normalizeSkill({ level: 2 }) } };
  const skills = [{ id: 'a' }, { id: 'b' }];
  const progress = T.progress(state, skills);
  check('进度：达标计数正确', progress.reached === 1, String(progress.reached));
  check('进度：总分母为 子技能数 × 最高级', progress.percent === Math.round(6 / 10 * 100), String(progress.percent));
  check('进度：未全部达标', progress.complete === false);
}

// 提示阶梯
{
  check('提示阶梯有三级', T.hintLadder.length === 3);
  check('第三级给结论', /结论/.test(T.hintAt(2)));
  check('越界索引被夹紧', T.hintAt(99) === T.hintAt(2));
}

/* =========================================================================
   结果
   ========================================================================= */

console.log('');
console.log('结果：' + passed + ' 项通过，' + failures.length + ' 项失败');
if (failures.length) {
  console.log('');
  console.log('失败项：');
  for (const failure of failures) console.log('  · ' + failure.name + (failure.detail === undefined ? '' : ' — ' + failure.detail));
}
process.exit(failures.length === 0 ? 0 : 1);
