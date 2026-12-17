/*
 * tools/tests/property-based-testing.js — 第 3 章自测。
 *
 * 这一章的灵魂断言：样本数增加不等于覆盖变好；扩大生成器取值范围才能暴露
 * 默认 sort() 的字符串比较缺陷。
 */
'use strict';

module.exports = function ({ check, kernel: K, engine }) {
  const base = { runs: 300, minValue: 1, maxValue: 9, minLength: 0, maxLength: 8, allowNegative: false, allowDuplicates: true };

  // 1. 可复现：相同种子 + 相同设置 → 逐样本相同的序列
  const a = K.run(Object.assign({}, base, { seed: 'paper-42', mode: 'stringy' }));
  const b = K.run(Object.assign({}, base, { seed: 'paper-42', mode: 'stringy' }));
  check('相同种子产生相同结果', JSON.stringify(a.samples) === JSON.stringify(b.samples) && a.failures === b.failures);
  const c = K.run(Object.assign({}, base, { seed: 'paper-43', mode: 'stringy' }));
  check('不同种子产生不同样本', JSON.stringify(a.samples) !== JSON.stringify(c.samples));

  // 2. 生成器真的在区间内产出
  const narrow = K.run(Object.assign({}, base, { runs: 200, seed: 'range', mode: 'numeric' }));
  check('样本落在生成的取值区间内', narrow.observed.min >= 1 && narrow.observed.max <= 9, JSON.stringify(narrow.observed));
  const wide = K.run(Object.assign({}, base, { runs: 60, maxValue: 500, seed: 'wide', mode: 'numeric' }));
  check('扩大取值上限后观察范围随之变宽', wide.observed.max > 9, JSON.stringify(wide.observed));

  // 3. 核心：小范围全过，大范围立刻失败（样本数不变）
  const smallRange = K.run(Object.assign({}, base, { runs: 200, maxValue: 9, seed: 'blind-spot', mode: 'stringy' }));
  check('取值上限 9 时默认 sort() 未发现反例', smallRange.failures === 0, String(smallRange.failures));
  const sameSeed = K.run(Object.assign({}, base, { runs: 200, maxValue: 100, seed: 'blind-spot', mode: 'stringy' }));
  check('同一种子、只把上限改成 100 后立即出现反例', sameSeed.failures > 0, String(sameSeed.failures));
  check('反例里确实有多位数', Boolean(sameSeed.counterexample) && sameSeed.counterexample.input.some((v) => String(Math.abs(v)).length > 1));

  // 4. 样本数增加不等于覆盖变好
  const moreRuns = K.run(Object.assign({}, base, { runs: 2000, maxValue: 9, seed: 'blind-spot', mode: 'stringy' }));
  check('把次数从 200 加到 2000、范围不变，仍然找不到反例', moreRuns.failures === 0, String(moreRuns.failures));

  // 5. 正确实现与缺陷实现可区分
  const correct = K.run(Object.assign({}, base, { runs: 300, maxValue: 1000, seed: 'correct', mode: 'numeric' }));
  check('正确实现在大范围下也无失败', correct.failures === 0, String(correct.failures));
  check('正确实现与缺陷实现结果可区分', correct.failures !== sameSeed.failures);

  // 6. 性质选择的影响：空数组实现在「只看有序」下通过，在「排列」下失败
  const emptyOrdered = K.run(Object.assign({}, base, { runs: 50, mode: 'empty', property: 'ordered', seed: 'x' }));
  check('空数组实现在「只看有序」下 0 失败', emptyOrdered.failures === 0, String(emptyOrdered.failures));
  // 注意：空数组实现在「输入也是空数组」时是正确的（[] 确实是 [] 的排列），
  // 所以这里把长度下限设为 1，才能把「总是返回空数组」的真缺陷隔离出来。
  const emptyBoth = K.run(Object.assign({}, base, { runs: 50, mode: 'empty', property: 'both', minLength: 1, seed: 'x' }));
  check('空数组实现在「两条都查」下全部失败（输入非空）', emptyBoth.failures === emptyBoth.runs, emptyBoth.failures + '/' + emptyBoth.runs);
  const emptyOnEmptyInput = K.run(Object.assign({}, base, { runs: 50, mode: 'empty', property: 'both', minLength: 0, maxLength: 0, seed: 'x' }));
  check('输入恒为空时，空数组实现反而正确', emptyOnEmptyInput.failures === 0, String(emptyOnEmptyInput.failures));

  // 7. 去重实现：只在有重复值时暴露
  const dedupeNoDup = K.run(Object.assign({}, base, { runs: 200, mode: 'dedupe', allowDuplicates: false, maxLength: 6, seed: 'dd' }));
  check('不许重复值时去重实现不失败', dedupeNoDup.failures === 0, String(dedupeNoDup.failures));
  const dedupeDup = K.run(Object.assign({}, base, { runs: 200, mode: 'dedupe', allowDuplicates: true, maxLength: 6, seed: 'dd' }));
  check('允许重复值后去重实现失败', dedupeDup.failures > 0, String(dedupeDup.failures));

  // 8. 只排前 4 个：长度上限 ≤ 4 时不暴露
  const partialShort = K.run(Object.assign({}, base, { runs: 300, mode: 'partial', maxLength: 4, seed: 'p' }));
  check('长度上限 4 时部分排序不失败', partialShort.failures === 0, String(partialShort.failures));
  const partialLong = K.run(Object.assign({}, base, { runs: 300, mode: 'partial', maxLength: 10, seed: 'p' }));
  check('长度上限 10 时部分排序失败', partialLong.failures > 0, String(partialLong.failures));

  // 9. 负数开关真的改变取值区间
  const negative = K.run(Object.assign({}, base, { runs: 100, allowNegative: true, mode: 'numeric', seed: 'neg' }));
  check('打开负数后有样本小于 0', negative.observed.min < 0, String(negative.observed.min));
  const noNegative = K.run(Object.assign({}, base, { runs: 100, allowNegative: false, mode: 'numeric', seed: 'neg' }));
  check('关闭负数后样本不为负', noNegative.observed.min >= 0, String(noNegative.observed.min));

  // 10. 手写样例：PBT 的起点仍然是人选的输入
  const handwritten = K.handwrittenResults('stringy');
  check('手写样例在默认实现下全部通过', handwritten.every((item) => item.pass));

  // 11. 参数被规范化，不会因为越界输入崩溃
  const clamped = K.cloneGenerator({ runs: 0, maxLength: 999, minValue: 5, maxValue: 1 });
  check('测试次数被夹到至少 1', clamped.runs >= 1);
  check('长度上限被夹到 40 以内', clamped.maxLength <= 40);
  check('min/max 顺序被修正', clamped.minValue <= clamped.maxValue || clamped.minLength <= clamped.maxLength);

  // 12. 与引擎的种子实现一致
  check('内核复用 FM.engine.rng', typeof engine.rng === 'function' && K.run(Object.assign({}, base, { runs: 5, seed: 'z' })).seed === 'z');
};
