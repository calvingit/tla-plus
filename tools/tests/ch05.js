/*
 * tools/tests/ch05.js — 第 8 章自测：随机抽样、两种减法语义、前提删除后的反例。
 * 只调用 FM.labKernels.ch05 里的纯函数，不碰 DOM。
 */
'use strict';

module.exports = function ({ check, kernel }) {
  const K = kernel;

  // ---- 两种减法语义 ----------------------------------------------------
  check('Int 减法允许负差', K.decrementInt(3, 5) === -2, String(K.decrementInt(3, 5)));
  check('Nat 减法在零处截断', K.decrementNat(3, 5) === 0, String(K.decrementNat(3, 5)));
  check('差值非负时两种语义一致', K.decrementNat(9, 4) === K.decrementInt(9, 4), '9 - 4');
  check('decrementNat 从不返回负数', [0, 1, 5, 100].every((x) => [0, 1, 7, 200].every((y) => K.decrementNat(x, y) >= 0)));

  // ---- checkPair 的自洽性 ----------------------------------------------
  const pair = K.checkPair(3, 5);
  check('checkPair 标出前提不成立', pair.premiseHolds === false, JSON.stringify(pair));
  check('checkPair 的 Int 结论为假', pair.intOk === false);
  check('checkPair 的 Nat 结论仍为真', pair.natOk === true);
  check('checkPair 标记出截断', pair.truncated === true);
  check('前提成立时 checkPair 两侧都通过', K.checkPair(10, 3).intOk && K.checkPair(10, 3).natOk);

  // ---- 相同种子可复现 --------------------------------------------------
  const a = K.runSample({ seed: 'same', samples: 200, max: 100, premise: 'keep' });
  const b = K.runSample({ seed: 'same', samples: 200, max: 100, premise: 'keep' });
  check('相同种子与参数产生相同样本序列', JSON.stringify(a.rows) === JSON.stringify(b.rows));
  check('相同种子的计数完全一致', a.checked === b.checked && a.intFailures === b.intFailures && a.truncated === b.truncated);
  const c = K.runSample({ seed: 'other', samples: 200, max: 100, premise: 'keep' });
  check('换种子会换一批样本', JSON.stringify(a.rows) !== JSON.stringify(c.rows));

  // ---- 保留前提：没有反例，但也不是全称结论 ----------------------------
  check('保留前提时 Int 反例为 0', a.intFailures === 0, String(a.intFailures));
  check('保留前提时 Nat 反例为 0', a.natFailures === 0, String(a.natFailures));
  check('已检查样本 + 前提不成立样本 = 总样本', a.checked + a.premiseViolations === a.samples, a.checked + '+' + a.premiseViolations + ' vs ' + a.samples);
  check('保留前提时确实跳过了部分样本', a.checked < a.samples);
  check('截断计数等于前提不成立样本数', a.truncated === a.premiseViolations, a.truncated + ' vs ' + a.premiseViolations);

  // ---- 删除前提：反例与「空真」 ----------------------------------------
  const dropped = K.runSample({ seed: 'same', samples: 200, max: 100, premise: 'drop' });
  check('删除前提后全部样本都进入检查', dropped.checked === dropped.samples, String(dropped.checked));
  check('删除前提后 Int 反例数等于 y > x 的样本数', dropped.intFailures === dropped.premiseViolations, dropped.intFailures + ' vs ' + dropped.premiseViolations);
  check('删除前提后确实找到反例', dropped.intFailures > 0, String(dropped.intFailures));
  check('删除前提后 Nat 反例仍为 0（截断让命题恒真）', dropped.natFailures === 0, String(dropped.natFailures));
  check('Nat 侧被标记为空真', dropped.natVacuous === true);
  check('第一组反例的差值确实为负', dropped.firstCounterexample && dropped.firstCounterexample.intDiff < 0, JSON.stringify(dropped.firstCounterexample));
  check('第一组反例满足 y > x', dropped.firstCounterexample.y > dropped.firstCounterexample.x, JSON.stringify(dropped.firstCounterexample));
  check('第一组反例的 Nat 差值为 0', dropped.firstCounterexample.natDiff === 0);
  check('同一批样本下删除前提只会让反例变多或不变', dropped.intFailures >= a.intFailures);

  // ---- 扩大取值范围不会改变结论的性质，只改变样本 ----------------------
  const narrow = K.runSample({ seed: 'range', samples: 300, max: 10, premise: 'drop' });
  const wide = K.runSample({ seed: 'range', samples: 300, max: 1000, premise: 'drop' });
  check('窄范围样本都落在 0…10 内', narrow.rows.every((row) => row.x <= 10 && row.y <= 10));
  check('宽范围样本都落在 0…1000 内', wide.rows.every((row) => row.x <= 1000 && row.y <= 1000));
  check('两个范围都找到了反例', narrow.intFailures > 0 && wide.intFailures > 0);
  check('两个范围的 Nat 反例都是 0', narrow.natFailures === 0 && wide.natFailures === 0);
  check('宽范围里出现超过 10 的取值（扩大范围真的生效）', wide.rows.some((row) => row.x > 10 || row.y > 10));

  // ---- 三步推导与 Lean 片段 --------------------------------------------
  check('三步推导有 3 步', Array.isArray(K.proofSteps) && K.proofSteps.length === 3, String(K.proofSteps && K.proofSteps.length));
  check('第一步把前提写进上下文', /h\s*:\s*y\s*≤\s*x/.test(K.proofSteps[0].expr), K.proofSteps[0].expr);
  check('最后一步给出结论 0 ≤ x - y', /0\s*≤\s*x\s*-\s*y/.test(K.proofSteps[2].expr), K.proofSteps[2].expr);
  check('Lean 片段包含带前提的整数命题', /theorem stock_nonnegative \(x y : Int\)/.test(K.leanSnippets));
  check('Lean 片段包含自然数上的空真命题', /nat_nonneg_trivial/.test(K.leanSnippets));

  // ---- 边界：样本数与范围的取值 ----------------------------------------
  check('样本数至少为 1', K.runSample({ seed: 'edge', samples: 1, max: 5 }).samples === 1);
  check('max = 0 时所有样本都是 (0, 0)', (() => {
    const zero = K.runSample({ seed: 'edge', samples: 20, max: 0, premise: 'drop' });
    return zero.rows.every((row) => row.x === 0 && row.y === 0) && zero.intFailures === 0;
  })());
  check('样本结果保留种子文本', a.seedText === 'same', a.seedText);
};
