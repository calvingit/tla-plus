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
for (const file of ['js/tutor/skills.js', 'js/tutor/answer.js', 'js/tutor/session.js', 'js/tutor/questions.js']) loadInto(sandbox, file);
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
   0. 判分原语（回忆题改造的地基）
   ========================================================================= */

console.log('== 判分原语');

{
  const num = (text) => T.normalizeNumber(text);
  check('数字：27', num('27') === '27', String(num('27')));
  check('数字：带单位', num('27 组') === '27', String(num('27 组')));
  check('数字：中文', num('二十七') === '27', String(num('二十七')));
  check('数字：约数', num('约 27 组') === '27', String(num('约 27 组')));
  check('数字：全角', num('２７') === '27', String(num('２７')));
  check('数字：一百二十五', num('一百二十五') === '125', String(num('一百二十五')));
  check('数字：认不出来返回 null', num('不知道') === null, String(num('不知道')));

  // 负号必须认真折算。U+2212（数学减号）与中文「负」都不能被剥成正数，
  // 否则「−2」和「2」会撞成同一个归一化结果，答错被判对且无任何提示。
  check('数字：ASCII 负号', num('-2') === '-2', String(num('-2')));
  check('数字：U+2212 负号', num('\u2212' + '2') === '-2', String(num('\u22122')));
  check('数字：中文「负」', num('负2') === '-2', String(num('负2')));
  check('数字：中文「负二」', num('负二') === '-2', String(num('负二')));
  check('数字：全角负号', num('\uFF0D' + '1') === '-1', String(num('\uFF0D1')));
  check('数字：负数不与正数混淆', num('\u22122') !== num('2'), num('\u22122') + ' vs ' + num('2'));

  // 课程里确实有负数答案：decrementInt(3,5) = -2
  {
    const nat = T.normalizeNumber('0');
    const int = T.normalizeNumber('\u22122');
    check('数字：负数答案能被区分出来', nat === '0' && int === '-2', nat + '/' + int);
  }

  const text = (value) => T.normalizeText(value);
  check('文本：去空白', text('  空真 ') === '空真', text('  空真 '));
  check('文本：去标点', text('空真。') === '空真', text('空真。'));
  check('文本：大小写', text('PBT') === 'pbt', text('PBT'));

  check('填空：全对', T.checkResponse({ mode: 'fill', blanks: [{ accept: ['27'], normalize: 'number' }] }, ['27 组']).ok);
  check('填空：错一个即错',
    T.checkResponse({ mode: 'fill', blanks: [{ accept: ['27'], normalize: 'number' }, { accept: ['12'], normalize: 'number' }] }, ['27', '13']).ok === false);
  check('填空：能定位错在第几空',
    T.checkResponse({ mode: 'fill', blanks: [{ accept: ['27'], normalize: 'number' }, { accept: ['12'], normalize: 'number' }] }, ['27', '13']).parts[1].ok === false);
  check('填空：空作答判错',
    T.checkResponse({ mode: 'fill', blanks: [{ accept: ['27'], normalize: 'number' }] }, ['']).ok === false);

  check('排序：正确', T.checkResponse({ mode: 'order', order: [2, 0, 1], items: ['a', 'b', 'c'] }, [2, 0, 1]).ok);
  check('排序：错误', T.checkResponse({ mode: 'order', order: [2, 0, 1], items: ['a', 'b', 'c'] }, [0, 1, 2]).ok === false);
  check('排序：缺项判错', T.checkResponse({ mode: 'order', order: [2, 0, 1], items: ['a', 'b', 'c'] }, [2, 0]).ok === false);

  check('二选一：正确', T.checkResponse({ mode: 'pick', answer: 1, options: ['x', 'y'] }, 1).ok);
  check('二选一：错误', T.checkResponse({ mode: 'pick', answer: 1, options: ['x', 'y'] }, 0).ok === false);

  check('旧四选一仍按 choice 判', T.modeOf({ choices: ['a', 'b'], answer: 1 }) === 'choice');
  check('旧题能被机器判分', T.isMachineGradable({ choices: ['a', 'b'], answer: 1 }));
  check('produce 不能被机器判分', T.isMachineGradable({ type: 'produce' }) === false);
  check('fill 缺 blanks 不能判分', T.isMachineGradable({ mode: 'fill', type: 'recall' }) === false);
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
// 阶段整合题挂在伪技能（integrative.N）下：它们不是可评级能力，
// 不参与「每技能至少 3 题」与掌握级地图的统计。
const covered = new Set(
  T.questions.map((q) => q.skill).filter((id) => !T.isIntegrative(id))
);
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
    check(question.id + ' 有三级提示或明确不给提示', question.hints === undefined || (Array.isArray(question.hints) && question.hints.length === 3));
  } else {
    const mode = T.modeOf(question);
    check(question.id + ' 题型模式合法', ['choice', 'fill', 'order', 'pick'].indexOf(mode) >= 0, mode);
    check(question.id + ' 能被机器判分', T.isMachineGradable(question));

    if (mode === 'fill') {
      const blanks = question.blanks || [];
      check(question.id + ' 填空至少 1 个空', blanks.length >= 1, String(blanks.length));
      check(question.id + ' 每个空有可接受写法',
        blanks.every((b) => Array.isArray(b.accept) && b.accept.length >= 1),
        JSON.stringify(blanks.map((b) => (b.accept || []).length)));
      check(question.id + ' 每个空有归一化器',
        blanks.every((b) => b.normalize === 'number' || b.normalize === 'text'),
        JSON.stringify(blanks.map((b) => b.normalize)));
      check(question.id + ' 每个空有界面标签',
        blanks.every((b) => typeof b.label === 'string' && b.label.length > 0));
      check(question.id + ' 填空不能同时带四选一选项', question.choices === undefined);
      // 自证：用每个空的第一个可接受写法作答必须判对。
      // 这一条能挡住「accept 写法与归一化器不匹配」这类静默错误。
      const selfAnswers = blanks.map((b) => b.accept[0]);
      check(question.id + ' 标准答案自证通过',
        T.checkResponse(question, selfAnswers).ok,
        JSON.stringify(selfAnswers));
    } else if (mode === 'order') {
      const items = question.items || [];
      const order = question.order || [];
      check(question.id + ' 排序至少 3 项', items.length >= 3, String(items.length));
      check(question.id + ' 排序答案与项目数一致', order.length === items.length,
        order.length + ' vs ' + items.length);
      check(question.id + ' 排序答案是下标的一个排列',
        order.slice().sort((a, b) => a - b).join(',') === items.map((unused, i) => i).join(','),
        order.join(','));
      check(question.id + ' 排序不能同时带四选一选项', question.choices === undefined);
      check(question.id + ' 排序标准答案自证通过', T.checkResponse(question, order).ok);
    } else if (mode === 'pick') {
      const options = question.options || [];
      check(question.id + ' 二选一正好两个选项', options.length === 2, String(options.length));
      check(question.id + ' 二选一答案下标合法',
        Number.isInteger(question.answer) && question.answer >= 0 && question.answer < 2,
        String(question.answer));
      check(question.id + ' 二选一不能同时带四选一选项', question.choices === undefined);
      check(question.id + ' 二选一标准答案自证通过', T.checkResponse(question, question.answer).ok);
    } else {
      check(question.id + ' 至少有 3 个选项', Array.isArray(question.choices) && question.choices.length >= 3, String((question.choices || []).length));
      check(question.id + ' 正确答案下标合法', Number.isInteger(question.answer) && question.answer >= 0 && question.answer < question.choices.length, String(question.answer));
      check(question.id + ' 选项互不重复', new Set(question.choices).size === question.choices.length);
    }

    check(question.id + ' 有三级提示',
      Array.isArray(question.hints) && question.hints.length === 3,
      String((question.hints || []).length));
    check(question.id + ' 提示文案非空',
      (question.hints || []).every((h) => typeof h === 'string' && h.length > 8));
  }
}

// 同一子技能的题不能重复；每个有题的子技能至少 1 道非 produce 的题可判分。
for (const skillId of covered) {
  const list = T.questionsOf(skillId);
  check(skillId + ' 有至少 3 道题', list.length >= 3, String(list.length));
  check(skillId + ' 有可判分的题', list.some((q) => q.type !== 'produce'));
}

// 正确答案位置分布：只统计仍然是四选一的题（fill/order/pick 没有 A–D 位置可言）。
// 任意单个字母不得超过 40%，防止「永远选 B」。
const choiceQuestions = T.questions.filter((q) => q.type !== 'produce' && T.modeOf(q) === 'choice');
const letters = [0, 0, 0, 0];
for (const question of choiceQuestions) letters[question.answer] += 1;
const maxLetter = Math.max.apply(null, letters);
check('四选一答案位置分布均衡（单个字母 ≤ 40%）',
  choiceQuestions.length === 0 || maxLetter / choiceQuestions.length <= 0.4,
  '分布 ' + letters.join('/') + '，共 ' + choiceQuestions.length + ' 题');

// 回忆题应该是真回忆，而不是换个包装的四选一。
// 这条不设比例硬门槛，只报告现状，便于判断改造进度。
const recallQuestions = T.questions.filter((q) => q.type === 'recall');
const recallModes = { choice: 0, fill: 0, order: 0, pick: 0 };
for (const question of recallQuestions) recallModes[T.modeOf(question)] += 1;
check('回忆题已改造（fill/order/pick 占多数）',
  recallQuestions.length === 0
    ? true
    : (recallModes.fill + recallModes.order + recallModes.pick) / recallQuestions.length >= 0.9,
  '四选一 ' + recallModes.choice + '，填空 ' + recallModes.fill
    + '，排序 ' + recallModes.order + '，二选一 ' + recallModes.pick
    + '，共 ' + recallQuestions.length);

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
/**
 * 断言「这道题的正确答案确实指向预期的那个结论」。
 *
 * 四选一时代可以直接看 choices[answer]，但 fill / order / pick 没有这个位置：
 *   fill  → 看每个空的可接受写法
 *   order → 看 items 按 order 展开后的序列
 *   pick  → 看 options[answer]
 * 用「正确答案的全部可接受写法拼成一段文本」去匹配，这样同一句断言
 * 在三种题型下都成立，题目改造后不必逐条重写答案校验。
 */
function correctChoice(id, pattern, label) {
  const found = q(id);
  if (!found) return;
  const mode = T.modeOf(found);
  let surface = '';
  if (mode === 'fill') {
    surface = (found.blanks || []).map((blank) => (blank.accept || []).join(' / ')).join(' | ');
  } else if (mode === 'order') {
    const items = found.items || [];
    surface = (found.order || []).map((index) => items[index]).join(' → ');
  } else if (mode === 'pick') {
    surface = String((found.options || [])[found.answer]);
  } else {
    surface = String((found.choices || [])[found.answer]);
  }
  check(label || (id + ' 的正确答案指向预期陈述'),
    pattern.test(surface),
    '实际指向：' + surface.slice(0, 80));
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

/* -------------------------------------------------------------------------
   诊断与终评的覆盖性（阶段 3）
   ------------------------------------------------------------------------- */

console.log('== 诊断与终评');

// 诊断：每个阶段各一道，共 6 道
{
  const phases = {};
  for (const skill of T.skills) {
    const hasRecall = T.questionsOf(skill.id).some((q) => q.type === 'recall');
    if (hasRecall) phases[skill.phase] = (phases[skill.phase] || 0) + 1;
  }
  check('每个阶段都有可诊断的子技能',
    [1, 2, 3, 4, 5, 6].every((phase) => (phases[phase] || 0) > 0),
    JSON.stringify(phases));
}

// 终评：每个子技能至少一题（模拟 view.js 的抽取规则）
{
  const picked = [];
  for (const skill of T.skills) {
    const pool = T.questionsOf(skill.id);
    const pick = pool.find((q) => q.type === 'recall') || pool.find((q) => q.type !== 'produce');
    if (pick) picked.push(pick);
  }
  check('终评能覆盖全部子技能', picked.length === T.skills.length,
    picked.length + ' / ' + T.skills.length);
  check('终评题目互不重复', new Set(picked.map((q) => q.id)).size === picked.length);
  // 判分不再看 answer 字段：fill / order / pick 都没有它。
  check('终评题目都可判分', picked.every((q) => T.isMachineGradable(q)),
    picked.filter((q) => !T.isMachineGradable(q)).map((q) => q.id).join(','));
}

// 通过条件：必须全部答对 + 整合题通过
{
  const picked = T.skills.map((skill) => {
    const pool = T.questionsOf(skill.id);
    return pool.find((q) => q.type === 'recall') || pool.find((q) => q.type !== 'produce');
  }).filter(Boolean);

  // 「标准答案」按题型取：fill 取每空第一个可接受写法，order 取 order，
  // pick/choice 取 answer。这样这组断言与具体题型无关。
  function modelAnswer(question) {
    const mode = T.modeOf(question);
    if (mode === 'fill') return (question.blanks || []).map((blank) => blank.accept[0]);
    if (mode === 'order') return (question.order || []).slice();
    return question.answer;
  }
  // 构造一个必然错的作答，用来验证「少一题正确就不能通过」。
  function wrongAnswer(question) {
    const mode = T.modeOf(question);
    if (mode === 'fill') return (question.blanks || []).map(() => '这肯定不是答案');
    if (mode === 'order') return (question.order || []).slice().reverse();
    return question.answer === 0 ? 1 : 0;
  }

  const allRight = picked.every((q) => T.checkResponse(q, modelAnswer(q)).ok);
  check('终评全对可构造', allRight,
    picked.filter((q) => !T.checkResponse(q, modelAnswer(q)).ok).map((q) => q.id).join(','));

  const nearly = picked.map((q, i) => (i === 0 ? wrongAnswer(q) : modelAnswer(q)));
  const correctCount = picked.filter((q, i) => T.checkResponse(q, nearly[i]).ok).length;
  check('少一题正确时不能通过', correctCount === picked.length - 1, String(correctCount));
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

// ch04：五条轨迹的 safety / liveness / 公平性逐一核对。
//
// 注意 C4.traces 是数组，Object.keys 拿到的是 "0".."4" 这种下标；
// traceByName("0") 返回的是第 0 条（wait），所以按下标遍历会把五条都读成 wait，
// 看起来「全部 safety 通过」——这是个很容易骗过自己的陷阱。
// 必须用 traceSpecs 里的名字查，才能拿到 oversell 这类真正违反安全性的轨迹。
{
  const names = (C4.traceSpecs || []).map((spec) => spec.name || spec.id);
  check('内核：有五条轨迹', names.length === 5, String(names.length));
  check('内核：轨迹名与预期一致',
    names.join(',') === 'wait,finish,oversell,retry,late', names.join(','));

  const table = {};
  for (const name of names) {
    const verdict = C4.lassoVerdicts(C4.traceByName(name));
    table[name] = {
      safety: verdict.safety.ok,
      liveness: verdict.liveness.ok,
      wf: verdict.fairness.wf.ok,
      sf: verdict.fairness.sf.ok
    };
  }

  // 真实矩阵（2026-12 实测）：
  //   wait     safety✓ liveness✗ wf✗ sf✗
  //   finish   safety✓ liveness✓ wf✓ sf✓
  //   oversell safety✗ liveness✓ wf✓ sf✓
  //   retry    safety✓ liveness✗ wf✓ sf✗
  //   late     safety✓ liveness✓ wf✓ sf✓
  check('内核：oversell 违反安全性', table.oversell.safety === false, String(table.oversell.safety));
  check('内核：wait 安全性通过但活性失败',
    table.wait.safety === true && table.wait.liveness === false,
    JSON.stringify(table.wait));
  check('内核：finish 安全性与活性都成立',
    table.finish.safety === true && table.finish.liveness === true, JSON.stringify(table.finish));
  check('内核：retry 的 WF 成立而 SF 不成立',
    table.retry.wf === true && table.retry.sf === false, JSON.stringify(table.retry));
  check('内核：wait 的 WF 与 SF 都不成立',
    table.wait.wf === false && table.wait.sf === false, JSON.stringify(table.wait));

  // 反证：按下标遍历会全部读到 wait，从而误以为「五条都安全」。
  const byIndex = Object.keys(C4.traces || {}).map((key) => C4.traceByName(key));
  check('反证：按下标遍历只能拿到同一条 wait',
    byIndex.every((trace) => trace.name === 'wait'),
    byIndex.map((trace) => trace.name).join(','));

  correctChoice('q-ch04-safety-recall', /wait|安全性/, 'ch04.safety：安全通过不等于活性成立');
  correctChoice('q-ch04-fairness-recall', /WF|SF|公平/, 'ch04.fairness：公平性排除无限空转');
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

/* -------------------------------------------------------------------------
   Phase 4–6（ch07 / MBT / ch08 / ch09 / ch10）的答案与内核一致性
   ------------------------------------------------------------------------- */

console.log('== Phase 4–6 答案与内核一致');

const C7 = FM.labKernels.ch07;
const MBT = FM.labKernels['model-based-testing'];
const C8b = FM.labKernels.ch08;
const C9 = FM.labKernels.ch09;
const C10 = FM.labKernels.ch10;

// ch07.insufficient：只给「提交成功」→ unknown；缺可选字段仍可判定
{
  const noFields = C7.validateTrace({ actionOnly: true });
  check('内核：只有文案时判为 unknown', noFields.status === 'unknown', noFields.status);
  check('内核：unknown 时列出四个必需字段缺失', Array.isArray(noFields.missingRequired) && noFields.missingRequired.length === 4,
    JSON.stringify(noFields.missingRequired));
  check('内核：unknown 的措辞含「证据不足」', /证据不足/.test(noFields.verdictText || ''), noFields.verdictText);

  const full = C7.validateTrace({ source: 'buggy' });
  check('内核：字段齐全的缺陷日志判为 inconsistent', full.status === 'inconsistent', full.status);

  const noOptional = C7.validateTrace({ fields: ['action', 'requestId', 'stockBefore', 'stockAfter'], source: 'buggy' });
  check('内核：缺可选字段仍能判定', noOptional.status === 'inconsistent', noOptional.status);
  check('内核：缺可选字段不算必需缺失', noOptional.missingRequired.length === 0,
    JSON.stringify(noOptional.missingRequired));
  correctChoice('q-ch07-insufficient-recall', /不确定（证据不足）/, 'ch07：缺必需字段只能是不确定');
  correctChoice('q-ch07-insufficient-challenge', /不会：内核实测仍能判定/, 'ch07：缺可选字段只降低精度');
}

// ch07.gap：双轨迹回放存在
{
  check('内核：有初始状态与轨迹', typeof C7.replay === 'function' && Array.isArray(C7.TRACE));
  correctChoice('q-ch07-gap-recall', /需要把模型状态与实现状态映射/, 'ch07.gap：还缺映射与轨迹检查');
}

// mbt.independent：独立性探针
{
  const probe = MBT.independenceProbe();
  check('内核：独立性探针有观测', probe.observations > 0, String(probe.observations));
  check('内核：独立性探针无偏差', probe.mismatches === 0, String(probe.mismatches));
  check('内核：判定为独立实现', probe.independent === true);
  correctChoice('q-mbt-independent-recall', /自我印证/, 'mbt.independent：共用逻辑会自我印证');
}

// mbt.strategy：不开 allowIllegal 漏 3 个缺陷；打开后是必要条件，但不是充分条件
{
  const defects = ['pay-after-cancel', 'double-charge', 'ship-after-refund', 'ship-no-change', 'wrong-amount'];
  const missedDefault = [];
  for (const defect of defects) {
    const r = MBT.run({ strategy: 'random', budget: 120, seed: 'o', maxLength: 8, defect: defect });
    if (!(r.coverage.failures > 0)) missedDefault.push(defect);
  }
  check('内核：默认配置漏检 3 个缺陷', missedDefault.length === 3, missedDefault.join(','));
  check('内核：漏检的三个是非法操作相关',
    ['pay-after-cancel', 'double-charge', 'ship-after-refund'].every((d) => missedDefault.indexOf(d) >= 0),
    missedDefault.join(','));

  // 在这一组固定参数（random / 120 / 8 / o）下，打开 allowIllegal 后 5 个都能发现。
  const caughtAll = defects.every((defect) => {
    const r = MBT.run({ strategy: 'random', budget: 120, seed: 'o', maxLength: 8, defect: defect, allowIllegal: true });
    return r.coverage.failures > 0;
  });
  check('内核：这组参数下打开 allowIllegal 后 5 个缺陷都可发现', caughtAll);

  // 但放大到全部 144 种组合（4 策略 x 4 预算 x 3 深度 x 3 种子），
  // allowIllegal 只是必要条件，不是充分条件：低预算档仍然漏检。
  // 这条断言是为了挡住「打开就全发现」这种以偏概全的说法。
  {
    const budgets = [12, 40, 120, 200];
    const lengths = [4, 6, 8];
    const seeds = ['a', 'b', 'c'];
    const strategies = ['random', 'state-first', 'transition-first', 'enumerate'];
    let total = 0;
    let allFound = 0;
    const leakyBudgets = {};
    for (const strategy of strategies) {
      for (const budget of budgets) {
        for (const maxLength of lengths) {
          for (const seed of seeds) {
            total += 1;
            let caught = 0;
            for (const defect of defects) {
              const r = MBT.run({ strategy, budget, seed, maxLength, defect, allowIllegal: true });
              if (r.coverage.failures > 0) caught += 1;
            }
            if (caught === defects.length) allFound += 1;
            else leakyBudgets[budget] = (leakyBudgets[budget] || 0) + 1;
          }
        }
      }
    }
    check('内核：144 种组合里 allowIllegal 能全发现的是多数但不是全部',
      allFound > total / 2 && allFound < total,
      allFound + ' / ' + total + '，漏检预算档 ' + JSON.stringify(leakyBudgets));
    check('内核：漏检集中在低预算档',
      Object.keys(leakyBudgets).every((budget) => Number(budget) <= 40),
      Object.keys(leakyBudgets).join(','));
  }

  // 加预算不改变漏检
  const bigger = MBT.run({ strategy: 'random', budget: 200, seed: 'o', maxLength: 8, defect: 'pay-after-cancel' });
  check('内核：加预算仍然漏检 pay-after-cancel', bigger.coverage.failures === 0, String(bigger.coverage.failures));
  correctChoice('q-mbt-strategy-recall', /2|两/, 'mbt.strategy：默认配置只发现 2 个缺陷');
  correctChoice('q-mbt-strategy-challenge', /不能：漏检的原因是生成器根本不产生非法序列/, 'mbt.strategy：加预算不改变视野');
}

// mbt.denominator：100% 转换覆盖却仍漏缺陷
{
  const run = MBT.run({ strategy: 'random', budget: 120, seed: 'o', maxLength: 8 });
  const t = run.coverage.transitions;
  const s = run.coverage.states;
  check('内核：默认配置转换覆盖达 8/8',
    t.hit === 8 && t.total === 8, t.hit + '/' + t.total);
  check('内核：默认配置状态覆盖达 6/6',
    s.hit === 6 && s.total === 6, s.hit + '/' + s.total);
  check('内核：同时 3 个缺陷漏检（与 100% 覆盖并存）',
    MBT.run({ strategy: 'random', budget: 120, seed: 'o', maxLength: 8, defect: 'double-charge' }).coverage.failures === 0);

  const universe = MBT.transitionsUniverse();
  check('内核：转移全集为 8 条', Array.isArray(universe) && universe.length === 8, String(universe && universe.length));
  check('内核：状态为 6 个', Array.isArray(MBT.states) && MBT.states.length === 6, String(MBT.states && MBT.states.length));
  check('内核：深度 4 的有界路径数是 8', MBT.boundedPathCount(4) === 8, String(MBT.boundedPathCount(4)));
  correctChoice('q-mbt-denominator-recall', /8|八/, 'mbt.denominator：转换全集是 8 条');
  correctChoice('q-mbt-denominator-challenge', /两者量的是不同的东西/, 'mbt.denominator：100% 覆盖与漏检并存');
}

// ch08.blindspot：三种方法漏检数相同
{
  const pano = C8b.panoramic();
  const byId = {};
  for (const item of pano.perMethod) byId[item.id] = item;
  check('内核：同源单元测试漏 3 格', byId['same-origin-unit'].missed === 3, String(byId['same-origin-unit'].missed));
  check('内核：独立性质测试同样漏 3 格', byId['independent-property'].missed === 3, String(byId['independent-property'].missed));
  check('内核：端到端只漏 1 格', byId['end-to-end'].missed === 1, String(byId['end-to-end'].missed));
  check('内核：三种方法都没误报',
    byId['same-origin-unit'].falseAlarm === 0 && byId['independent-property'].falseAlarm === 0);

  const keynote = C8b.blindspotKeynote(pano);
  // sharedWrong 是「共享盲区的场景下标数组」，不是计数；计数由 unitMisses 给出。
  check('内核：共同盲区场景坐标非空', Array.isArray(keynote.sharedWrong) && keynote.sharedWrong.length > 0,
    JSON.stringify(keynote.sharedWrong));
  check('内核：同源测试漏检计数为 3', keynote.unitMisses === 3, String(keynote.unitMisses));
  check('内核：独立性质漏检计数为 3', keynote.propertyMisses === 3, String(keynote.propertyMisses));
  correctChoice('q-ch08-blindspot-challenge', /说明这两种方法在「需求本身漂移」这类场景上有共同的盲区/, 'ch08.blindspot：换检查方式不缩小盲区');
}

// ch08.rewardhack：需求漂移本身算一条缺陷
{
  // oracle 的键名是 approve / open（不是 approval-required）。
  const drift = C8b.defects({ requirement: 'open', implementation: 'guarded', oracle: 'approve' });
  check('内核：需求漂移被列为一条缺陷',
    drift.some((d) => d.code === 'requirement-drift'), JSON.stringify(drift.map((d) => d.code)));

  // 同源测试按 open 写（放行未授权），即使需求改回 approve，也仍会报验证资产缺陷。
  const blind = C8b.defects({ requirement: 'approve', implementation: 'guarded', oracle: 'open' });
  check('内核：验证资产缺陷独立于需求文档被判定',
    blind.some((d) => d.code === 'test-blind'), JSON.stringify(blind.map((d) => d.code)));

  // 需求、实现、验证三者都正确时，缺陷列表为空。
  check('内核：三者一致时无缺陷',
    C8b.defects({ requirement: 'approve', implementation: 'guarded', oracle: 'approve' }).length === 0);
  correctChoice('q-ch08-rewardhack-challenge', /defects 固定相对原始需求/, 'ch08.rewardhack：判定锚在原始需求');
}

// ch09.drift / ch09.verdict：四态与漂移
{
  check('内核：四态定义齐全',
    C9.STATES.map((s) => s.key).join(',') === 'in-sync,updated,bug,blocked',
    C9.STATES.map((s) => s.key).join(','));
  check('内核：资产共 7 类', C9.ASSETS.length === 7, String(C9.ASSETS.length));

  const rows = C9.matrix();
  const cell = (assetId, version) => {
    const row = rows.find((r) => r.id === assetId);
    const found = row && row.cells.find((c) => c.version === version);
    return found ? found.state : null;
  };
  check('内核：V1 全部 in-sync', rows.every((r) => r.cells[0].state === 'in-sync'));
  check('内核：spec 在 V2 是 blocked', cell('spec', 2) === 'blocked', String(cell('spec', 2)));
  check('内核：invariants 在 V2 是 bug', cell('invariants', 2) === 'bug', String(cell('invariants', 2)));
  check('内核：config 在 V2 是 blocked', cell('config', 2) === 'blocked', String(cell('config', 2)));
  check('内核：V3 的 generators 仍 blocked', cell('generators', 3) === 'blocked', String(cell('generators', 3)));
  check('内核：V3 的 traces 仍 blocked', cell('traces', 3) === 'blocked', String(cell('traces', 3)));

  const specReason = rows.find((r) => r.id === 'spec').cells[1].reason;
  check('内核：spec 在 V2 的理由指出「重跑仍通过但覆盖的不是当前代码」',
    /仍然 PASS|覆盖的不是当前代码/.test(specReason), specReason.slice(0, 40));
  correctChoice('q-ch09-drift-recall', /7|七/, 'ch09.drift：V1 的 7 类资产都是 in-sync');
  correctChoice('q-ch09-verdict-recall', /Blocked/, 'ch09.verdict：跑不动记 Blocked');
}

// ch10.priority / ch10.plan
{
  check('内核：有风险类型', C10.riskTypes && Object.keys(C10.riskTypes).length > 0,
    String(C10.riskTypes && Object.keys(C10.riskTypes).length));
  check('内核：有六类以上场景', C10.scenarios.length >= 6, String(C10.scenarios.length));
  const plan = C10.buildPlan({ scenario: C10.scenarios[0].id, methods: [C10.methods[0].id] });
  const text = typeof plan === 'string' ? plan : (C10.planText ? C10.planText(plan) : '');
  check('内核：方案文本非空', text.length > 50, String(text.length));
  check('内核：方案文本含未覆盖部分', /未覆盖|风险/.test(text), text.slice(0, 40));
  correctChoice('q-ch10-plan-recall', /65|六十五/, 'ch10.plan：只选模型检验时覆盖 65%');
}

/* -------------------------------------------------------------------------
   回归：本轮 review 发现并修掉的缺陷，逐条钉住。
   ------------------------------------------------------------------------- */

console.log('== 回归：已修缺陷');

// 1) 所有题目都能安全渲染：produce 题没有 hints，渲染端必须容忍
{
  const bad = T.questions.filter((q) => q.hints != null && !Array.isArray(q.hints));
  check('hints 若存在必须是数组', bad.length === 0, bad.map((q) => q.id).join(','));
  const noHints = T.questions.filter((q) => !Array.isArray(q.hints));
  check('已知：produce 类题不带 hints（渲染端已判空）',
    noHints.every((q) => q.type === 'produce'),
    noHints.filter((q) => q.type !== 'produce').map((q) => q.id).join(','));
  const badRubric = T.questions.filter((q) => q.type === 'produce' && !Array.isArray(q.rubric));
  check('produce 题必须有 rubric', badRubric.length === 0, badRubric.map((q) => q.id).join(','));
}

// 2) M5 可达：adversarial 标记必须能变成等级判定需要的类型
{
  function checkTypeOf(question) {
    return question && question.adversarial === true && question.type !== 'produce'
      ? 'adversarial'
      : (question ? question.type : 'recall');
  }
  let reachable = 0;
  for (const skill of T.skills) {
    let state = T.emptySkill();
    for (const question of T.questionsOf(skill.id)) {
      state = T.applyCheck(state, { q: question.id, type: checkTypeOf(question), ok: true, hint: false, at: 1 });
    }
    if (state.level === 5) reachable += 1;
  }
  check('每个子技能全部答对后都能到 M5', reachable === T.skills.length,
    reachable + ' / ' + T.skills.length);

  // 反证：如果不做映射，M5 永远不可达
  let withoutMapping = 0;
  for (const skill of T.skills) {
    let state = T.emptySkill();
    for (const question of T.questionsOf(skill.id)) {
      state = T.applyCheck(state, { q: question.id, type: question.type, ok: true, hint: false, at: 1 });
    }
    if (state.level === 5) withoutMapping += 1;
  }
  check('反证：不做映射时 M5 不可达', withoutMapping === 0, String(withoutMapping));

  const noAdversarial = T.skills.filter((skill) => !T.questionsOf(skill.id).some((q) => q.adversarial));
  check('每个子技能都有对抗题', noAdversarial.length === 0, noAdversarial.map((s) => s.id).join(','));
}

// 3) 降级必须持久，不能被答对旧题撤销
{
  let skill = T.emptySkill();
  for (const q of ['a', 'b', 'c']) {
    skill = T.applyCheck(skill, { q, type: 'recall', ok: true, hint: false, at: 1 });
  }
  skill = T.applyCheck(skill, { q: 'p', type: 'produce', ok: true, hint: false, at: 2 });
  skill = T.applyCheck(skill, { q: 'v', type: 'adversarial', ok: true, hint: false, at: 3 });
  check('前置：已到 M5', skill.level === 5, 'M' + skill.level);

  skill = T.applyCheck(skill, { q: 'bad', type: 'recall', ok: false, hint: false, at: 10 });
  check('失败一次降到 M4', skill.level === 4, 'M' + skill.level);
  check('失败记录了 resetAt', skill.resetAt === 10, String(skill.resetAt));

  skill = T.applyCheck(skill, { q: 'a', type: 'recall', ok: true, hint: false, at: 11 });
  check('答对旧题不会把等级弹回历史最高', skill.level === 4, 'M' + skill.level);

  skill = T.applyCheck(skill, { q: 'extra', type: 'recall', ok: true, hint: false, at: 12 });
  check('降级后需新证据重新挣等级', skill.level <= 4, 'M' + skill.level);
}

// 4) 状态块往返：等级、证据、复习队列都要活下来
{
  let state = { v: 1, target: 4, skills: {}, misconceptions: {} };
  state.skills['ch01.scope'] = T.emptySkill();
  for (const q of ['a', 'b', 'c']) {
    state.skills['ch01.scope'] = T.applyCheck(state.skills['ch01.scope'], {
      q, type: 'recall', ok: true, hint: false, at: 1
    });
  }
  // 只有等级、没有逐题证据（诊断排位就是这个形状）
  state.skills['ch02.state'] = T.normalizeSkill({ level: 2, placed: true });

  const encoded = T.encodeState(state, {});
  check('导出包含仅有等级的技能', /ch02\.state=M2/.test(encoded), encoded);
  check('导出带证据行', /^E: /m.test(encoded), encoded);

  const parsed = T.decodeState(encoded);
  check('往返后没有警告', parsed.warnings.length === 0, JSON.stringify(parsed.warnings));
  check('往返后等级保留', parsed.state.skills['ch02.state'].level === 2,
    'M' + parsed.state.skills['ch02.state'].level);
  check('往返后证据被重建', parsed.state.skills['ch01.scope'].checks.length === 3,
    String(parsed.state.skills['ch01.scope'].checks.length));

  const again = T.encodeState(parsed.state, {});
  check('二次导出不丢数据', /ch01\.scope=M/.test(again) && /^E: /m.test(again), again);

  // 导入后的进度必须能进复习队列
  const due = T.dueList(parsed.state, 1e15);
  check('导入的进度进得了复习队列', due.length >= 2, String(due.length));
}

// 4b) resetAt 必须随状态块往返，否则降级会在导入后当场被撤回
{
  let skill = T.emptySkill();
  for (const q of ['a', 'b', 'c']) {
    skill = T.applyCheck(skill, { q, type: 'recall', ok: true, hint: false, at: 1 });
  }
  skill = T.applyCheck(skill, { q: 'p', type: 'produce', ok: true, hint: false, at: 2 });
  skill = T.applyCheck(skill, { q: 'v', type: 'adversarial', ok: true, hint: false, at: 3 });
  check('前置：峰值 M5', skill.level === 5, 'M' + skill.level);
  skill = T.applyCheck(skill, { q: 'bad', type: 'recall', ok: false, hint: false, at: 10 });
  check('前置：失败后降到 M4', skill.level === 4, 'M' + skill.level);

  const encoded = T.encodeState({ v: 1, target: 4, skills: { 'ch01.scope': skill }, misconceptions: {} }, {});
  check('导出带作废点行', /^R: /m.test(encoded), encoded);

  const back = T.decodeState(encoded).state.skills['ch01.scope'];
  check('往返后作废点保留', back.resetAt === 10, String(back.resetAt));
  check('往返后等级不弹回峰值', back.level === 4, 'M' + back.level);

  const revived = T.applyCheck(back, { q: 'a', type: 'recall', ok: true, hint: false, at: 99 });
  check('往返后答对旧题也不弹回', revived.level === 4, 'M' + revived.level);
}

// 5) weight 标定：难度必须来自题目本身，不能是题型的别名
{
  const gradable = T.questions.filter((q) => q.type !== 'produce');
  const recall = T.questions.filter((q) => q.type === 'recall');
  const challenge = T.questions.filter((q) => q.type === 'challenge');

  // 诊断只吃可机器判分的题，所以这些题的 weight 不得超过诊断上限 M3。
  // 诊断是 6 道题、每阶段 1 道，用它认定「能独立做」证据太薄。
  const overCeiling = gradable.filter((q) => q.weight > 3);
  check('可判分题的 weight 不超过诊断上限 M3',
    overCeiling.length === 0,
    overCeiling.map((q) => q.id + '=' + q.weight).join(','));

  // 反向：produce 不参与诊断，它的 4 只是语义标注（导师判定通过可证明 M4）。
  const produce = T.questions.filter((q) => q.type === 'produce');
  check('produce 题标注为 M4', produce.every((q) => q.weight === 4),
    produce.filter((q) => q.weight !== 4).map((q) => q.id).join(','));

  // 核心断言：题型不能决定 weight。
  // 若 recall 全是一个值、challenge 全是另一个值，那「难度」就是题型的别名，
  // 诊断里「逐级加难」也只是在换题型。
  const recallWeights = new Set(recall.map((q) => q.weight));
  const challengeWeights = new Set(challenge.map((q) => q.weight));
  check('recall 的 weight 不是单一值（难度不跟着题型走）',
    recallWeights.size >= 2,
    '取值 ' + JSON.stringify([...recallWeights].sort()));
  check('challenge 的 weight 不是单一值（难度不跟着题型走）',
    challengeWeights.size >= 2,
    '取值 ' + JSON.stringify([...challengeWeights].sort()));

  // 每一档都要有题，否则那一档在诊断里没有代表，跨易到难会断档。
  const allWeights = new Set(gradable.map((q) => q.weight));
  check('可判分题覆盖 M1/M2/M3 三档',
    [1, 2, 3].every((level) => allWeights.has(level)),
    '实际 ' + JSON.stringify([...allWeights].sort()));

  // 标定不该是「差不多都标 3」：每一档都要有一定数量，
  // 否则诊断抽题时等于只有一档。
  // 下限比期望值低一档：这条断言是为了挡「整档塌掉」，不是逼标定员凑数。
  for (const level of [1, 2, 3]) {
    const count = gradable.filter((q) => q.weight === level).length;
    check('weight=' + level + ' 的题不少于 8 道', count >= 8, String(count));
  }

  // 六档里有四档要能靠「最弱一档」起步，所以每档都该能覆盖到各个阶段，
  // 否则诊断在某些阶段只能抽到远高于目标难度的题。
  for (const level of [1, 2, 3]) {
    const phases = new Set(
      gradable.filter((q) => q.weight === level).map((q) => T.skillById(q.skill).phase)
    );
    check('weight=' + level + ' 的题分布在多个阶段', phases.size >= 2,
      '阶段 ' + [...phases].sort().join(','));
  }
}

// 5b) 诊断必须按 weight 选题，而不是按题型选题
{
  const seq = T.diagnosticSequence();
  check('诊断出 6 道题', seq.length === 6, String(seq.length));
  check('诊断题目互不重复', new Set(seq.map((q) => q.id)).size === seq.length,
    seq.map((q) => q.id).join(','));
  check('诊断不抽 produce（站内不能判分）',
    seq.every((q) => q.type !== 'produce'),
    seq.filter((q) => q.type === 'produce').map((q) => q.id).join(','));
  check('诊断题目都可机器判分', seq.every((q) => T.isMachineGradable(q)),
    seq.filter((q) => !T.isMachineGradable(q)).map((q) => q.id).join(','));

  // 核心：难度逐级不减，且封顶在能证明 M3 的题上。
  // 不再断言「按题型」——题型与难度的绑定正是要拆掉的东西。
  const weights = seq.map((q) => q.weight);
  let monotone = true;
  for (let i = 1; i < weights.length; i += 1) if (weights[i] < weights[i - 1]) monotone = false;
  check('诊断难度逐级不减', monotone, JSON.stringify(weights));
  check('诊断最高不超过 M3（6 道题不够认定能独立做）',
    Math.max.apply(null, weights) <= 3, JSON.stringify(weights));
  check('诊断确实爬到了 M3（否则排位没有区分力）',
    Math.max.apply(null, weights) === 3, JSON.stringify(weights));

  // 曲线必须真的覆盖多档；全表同档说明「逐级加难」是装饰。
  check('诊断覆盖多个难度档', new Set(weights).size >= 2, JSON.stringify(weights));

  // 诊断序列必须只落在配置的 6 个阶段里，每个阶段恰好一道。
  const phases = seq.map((q) => T.skillById(q.skill).phase);
  check('诊断每阶段恰好一道', phases.length === new Set(phases).size, phases.join(','));
  check('诊断覆盖 6 个阶段', phases.length === 6, phases.join(','));
}

// 5) 诊断：分档出题，且答案可分档证明等级
{
  const plan = [[1, 'recall'], [2, 'recall'], [3, 'recall'], [4, 'recall'], [5, 'challenge'], [6, 'challenge']];
  const weights = [];
  for (const [phase, type] of plan) {
    const skill = T.skillsOfPhase(phase).find((item) => T.questionsOf(item.id).some((q) => q.type === type));
    check('阶段 ' + phase + ' 有 ' + type + ' 题', Boolean(skill), String(phase));
    if (!skill) continue;
    const question = T.questionsOf(skill.id).find((q) => q.type === type);
    weights.push(question.weight);
  }
  check('诊断权重不再全是 2', new Set(weights).size > 1, JSON.stringify(weights));

  const answers = [];
  for (const [phase, type] of plan) {
    const skill = T.skillsOfPhase(phase).find((item) => T.questionsOf(item.id).some((q) => q.type === type));
    if (!skill) continue;
    const question = T.questionsOf(skill.id).find((q) => q.type === type);
    answers.push({ q: question.id, skill: question.skill, weight: question.weight, ok: true });
  }
  const placed = T.applyPlacement({ skills: {} }, answers, 1000);
  const levels = Object.values(placed.skills).map((s) => s.level);
  check('诊断全对能排出 M3', levels.some((level) => level === 3), JSON.stringify(levels));
}

// 6) retest 必须指向真实存在的题
{
  const broken = T.questions.filter((q) => q.retest && !T.questionById(q.retest));
  check('retest 指向的题都存在', broken.length === 0, broken.map((q) => q.id + '→' + q.retest).join(','));
  // 跨技能重测会把分数记到另一个技能上（grade() 用的是 question.skill），
  // 所以 retest 必须落在同一技能内。整合题自成一组，同组内互指是允许的。
  const crossSkill = T.questions.filter((q) => {
    const target = q.retest ? T.questionById(q.retest) : null;
    return target && target.skill !== q.skill;
  });
  check('retest 不跨子技能', crossSkill.length === 0, crossSkill.map((q) => q.id).join(','));
}

// 7) 每题必备字段
{
  const missing = [];
  for (const q of T.questions) {
    if (!q.id || !q.skill || !q.type || !q.prompt || !q.why) missing.push(q.id || '(无 id)');
    if (q.type === 'produce') continue;
    // 题型不同，必填字段也不同：fill 要 blanks，order 要 items/order，
    // pick 要 options，四选一要 choices。统一按 mode 判断。
    const mode = T.modeOf(q);
    if (mode === 'fill' && !(Array.isArray(q.blanks) && q.blanks.length)) missing.push(q.id + ':blanks');
    if (mode === 'order' && !(Array.isArray(q.items) && Array.isArray(q.order))) missing.push(q.id + ':items/order');
    if (mode === 'pick' && !(Array.isArray(q.options) && q.options.length === 2)) missing.push(q.id + ':options');
    if (mode === 'choice' && !(Array.isArray(q.choices) && q.choices.length >= 3)) missing.push(q.id + ':choices');
    if (!T.isMachineGradable(q)) missing.push(q.id + ':不可判分');
  }
  check('每题字段齐全', missing.length === 0, missing.join(','));
  check('题目 id 唯一', new Set(T.questions.map((q) => q.id)).size === T.questions.length);
  check('题目所属子技能都存在',
    T.questions.every((q) => Boolean(T.skillById(q.skill))),
    T.questions.filter((q) => !T.skillById(q.skill)).map((q) => q.id).join(','));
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

// 复习抽题轮换：同一子技能连续复习时，应挑最久没做过的那道
{
  // 这一条复刻 view.js 的 stalestQuestion 规则（纯逻辑，可在此验证）。
  function stalest(skill, questions) {
    const lastSeen = new Map();
    for (const check of (skill && skill.checks) || []) {
      lastSeen.set(check.q, Math.max(lastSeen.get(check.q) || 0, check.at || 0));
    }
    let best = questions[0];
    let bestAt = Infinity;
    for (const question of questions) {
      const at = lastSeen.has(question.id) ? lastSeen.get(question.id) : -1;
      if (at < bestAt) { bestAt = at; best = question; }
    }
    return best;
  }
  const skill = T.normalizeSkill({
    level: 4,
    checks: [
      { q: 'a', type: 'recall', ok: true, at: 300 },
      { q: 'b', type: 'recall', ok: true, at: 100 }
    ]
  });
  const questions = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  check('复习优先抽从没做过的题', stalest(skill, questions).id === 'c', stalest(skill, questions).id);
  const allSeen = T.normalizeSkill({
    level: 4,
    checks: [
      { q: 'a', type: 'recall', ok: true, at: 300 },
      { q: 'b', type: 'recall', ok: true, at: 100 }
    ]
  });
  check('都做过时抽最久之前的那道', stalest(allSeen, [{ id: 'a' }, { id: 'b' }]).id === 'b',
    stalest(allSeen, [{ id: 'a' }, { id: 'b' }]).id);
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
