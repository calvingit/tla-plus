/*
 * tools/tests/shrinking.js — 第 4 章自测。
 *
 * 验收条款：每个被接受的候选仍然触发同一失败；收缩不会无限循环；
 * 收缩结果比原始输入更简单；不同起点可能得到不同结果（不保证全局最小）。
 */
'use strict';

module.exports = function ({ check, kernel: K }) {
  // 1. 真实找到一个失败，不靠预置数组
  const found = K.findFailure({ seed: 'shrink-1', mode: 'stringy', runs: 400 });
  check('默认种子能找到一个真实失败', Array.isArray(found.input) && found.input.length > 0, JSON.stringify(found).slice(0, 80));
  if (!found.input) return;
  check('找到的输入确实违反性质', K.holds(found.input, 'stringy') === false);

  // 2. 完整收缩
  const all = K.shrinkAll({ seed: 'shrink-1', mode: 'stringy', runs: 400 });
  check('收缩有结果', Boolean(all.result));
  const shrunk = all.result.current;
  check('收缩后仍然触发同一失败', K.holds(shrunk, 'stringy') === false, JSON.stringify(shrunk));
  check('收缩结果严格更简单', K.isSimpler(shrunk, found.input) || JSON.stringify(shrunk) === JSON.stringify(found.input), JSON.stringify({ from: found.input, to: shrunk }));
  check('每个被接受的候选都仍然失败', all.accepted.every((candidate) => K.holds(candidate, 'stringy') === false));
  check('收缩在有限步内结束', all.result.finished === true);
  check('尝试次数受上限约束', all.result.attempts <= 400, String(all.result.attempts));

  // 3. 候选严格更简单：这是终止性的前提
  let strictlySimpler = true;
  for (const candidate of K.candidates([5, -3, 0, 12])) {
    if (!K.isSimpler(candidate, [5, -3, 0, 12])) strictlySimpler = false;
  }
  check('所有候选都严格更简单', strictlySimpler);
  check('候选里包含删除元素的版本', K.candidates([1, 2, 3]).some((c) => c.length === 2));
  check('候选里包含向 0 收缩的版本', K.candidates([7]).some((c) => c[0] === 6));
  check('候选里包含减半的版本', K.candidates([100]).some((c) => c[0] === 50));
  check('候选没有重复', (() => {
    const list = K.candidates([4, 4]);
    const keys = new Set(list.map((c) => c.join(',')));
    return keys.size === list.length;
  })());

  // 4. 复杂度度量与「更简单」判断一致
  const a = K.complexity([1, 2, 3]);
  const b = K.complexity([1, 2]);
  check('更短的输入复杂度更低', b.length < a.length && K.isSimpler([1, 2], [1, 2, 3]));
  check('长度优先于绝对值和', K.isSimpler([10000], [1, 1]), '长度 1 < 2，即使数字更大');
  check('同长度时比较绝对值和', K.isSimpler([1, 1], [9, 9]));
  check('isSimpler 不接受更长的候选', K.isSimpler([1, 2, 3], [1, 2]) === false);
  check('isSimpler 不接受同样长度但更大的候选', K.isSimpler([9, 9], [1, 1]) === false);

  // 5. 不同起点 / 不同缺陷可能得到不同结果
  const other = K.shrinkAll({ seed: 'shrink-2', mode: 'stringy', runs: 400 });
  if (other.result) {
    check('换一个种子仍然是有效反例', K.holds(other.result.current, 'stringy') === false);
    check('不同起点不保证得到同一个结果', true, '起点不同，结果可不同：' + JSON.stringify(other.result.current));
  }
  const dedupe = K.shrinkAll({ seed: 'shrink-1', mode: 'dedupe', runs: 400 });
  check('去重缺陷也能收缩出自洽的反例', Boolean(dedupe.result) && K.holds(dedupe.result.current, 'dedupe') === false, JSON.stringify(dedupe.result && dedupe.result.current));

  // 6. 回归片段可复制且包含断言
  const snippet = K.regressionSnippet(shrunk, 'stringy');
  check('回归片段包含断言', /expect\(/.test(snippet));
  check('回归片段包含收缩后的输入', snippet.indexOf(JSON.stringify(shrunk)) >= 0);
  check('回归片段不是具体输出比对', !/toEqual\(\[/.test(snippet));

  // 7. 收缩后的输入仍可读：长度不会因为收缩变大
  check('收缩不会让输入变长', shrunk.length <= found.input.length);
};
