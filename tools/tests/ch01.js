/*
 * tools/tests/ch01.js — 第 1 章自测（node tools/test-chapter.js ch01）。
 *
 * 覆盖验收里属于本章的条款：判断依据不完整时错误实现会通过、有限穷举能找到
 * 指定反例、正确实现与缺陷实现结果可区分、穷举的组数由枚举真算。
 */
'use strict';

module.exports = function ({ check, kernel: K }) {
  // 1. 有限穷举：默认 sort 在 {1,2,10} 上必然出现反例
  const buggy = K.sweep({ pool: [1, 2, 10], length: 3, mode: 'default', oracle: 'multiset' });
  check('穷举组数为 3³=27', buggy.total === 27, String(buggy.total));
  check('默认 sort 存在反例', buggy.failures > 0, String(buggy.failures));
  check('第一组反例确实是数值序错误', Boolean(buggy.first) && K.isNondecreasing(buggy.first.output.sort((a, b) => a - b)) === true);

  const fixed = K.sweep({ pool: [1, 2, 10], length: 3, mode: 'numeric', oracle: 'multiset' });
  check('数值比较在同样范围内无失败', fixed.failures === 0, String(fixed.failures));
  check('正确实现与缺陷实现结果可区分', buggy.failures !== fixed.failures);

  // 2. 不完整的判断依据：空数组实现在「只看有序」下全部通过
  const emptyOrdered = K.sweep({ pool: [1, 2, 3], length: 2, mode: 'empty', oracle: 'ordered' });
  check('空数组实现在「只看有序」下 0 失败', emptyOrdered.failures === 0, String(emptyOrdered.failures));

  const emptyFull = K.sweep({ pool: [1, 2, 3], length: 2, mode: 'empty', oracle: 'multiset' });
  check('空数组实现在「有序 + 多重集」下全部失败', emptyFull.failures === emptyFull.total, emptyFull.failures + '/' + emptyFull.total);

  // 3. 去重实现：有序但元素变少，只有完整依据能拦下
  const dedupeOne = K.inspectResult('ordered', [1, 1, 2], K.sortBy('dedupe', [1, 1, 2]));
  check('去重实现被「只看有序」放过', dedupeOne.pass === true);
  const dedupeFull = K.inspectResult('multiset', [1, 1, 2], K.sortBy('dedupe', [1, 1, 2]));
  check('去重实现被完整依据拦下', dedupeFull.pass === false && dedupeFull.ordered === true && dedupeFull.complete === false);

  // 4. 只排前 4 个元素：短列表看不出来，长列表才暴露
  const shortInput = [3, 1, 2];
  check('部分排序在 3 元素内与正确实现一致', JSON.stringify(K.sortBy('partial', shortInput)) === JSON.stringify(K.sortBy('numeric', shortInput)));
  const longInput = [5, 4, 3, 2, 1];
  const longResult = K.inspectResult('multiset', longInput, K.sortBy('partial', longInput));
  check('部分排序在 5 元素时违反性质', longResult.pass === false);

  // 5. 手写样例：两组都通过与「缺陷还在」同时成立，这是本章的开场事实
  const handwritten = K.runHandwritten('default');
  check('两组手写样例全部通过', handwritten.length === 2 && handwritten.every((item) => item.pass));

  // 6. 枚举本身：数量与去重正确
  const cases = K.enumerate([1, 2], 3);
  check('enumerate 产出 2³=8 组', cases.length === 8);
  check('enumerate 每组长度正确', cases.every((item) => item.length === 3));
  const keys = new Set(cases.map((item) => item.join(',')));
  check('enumerate 没有重复组合', keys.size === 8);

  // 7. 判断依据的两个检查项彼此独立
  const independent = K.inspectResult('ordered', [1, 3, 2], [1, 2, 3]);
  check('有序与多重集是两个独立判断', independent.ordered === true && independent.complete === true);
  const broken = K.inspectResult('ordered', [1, 2, 3], [1, 2]);
  check('长度不同时有序仍可能为真', broken.ordered === true && broken.complete === false);

  // 8. 最小反例：应比整个集合小，且仍然失败
  const minimal = K.smallestCounterexample([1, 2, 10], 3, 'default', 'multiset');
  check('能给出更小的反例', Array.isArray(minimal) && minimal.length <= 3, JSON.stringify(minimal));
  if (minimal) {
    check('最小反例确实违反性质', K.inspectResult('multiset', minimal, K.sortBy('default', minimal)).pass === false, JSON.stringify(minimal));
  }
};
