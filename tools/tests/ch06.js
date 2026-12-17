/*
 * tools/tests/ch06.js — 第 9 章自测：三维坐标、8 个场景、组合评估。
 * 只调用 FM.labKernels.ch06 的纯函数。
 */
'use strict';

module.exports = function ({ check, kernel }) {
  const K = kernel;

  // ---- 三维坐标与场景数量 ----------------------------------------------
  check('三条轴', K.axes.length === 3, String(K.axes.length));
  check('轴 key 分别是 object / exploration / evidence',
    K.axes.map((axis) => axis.key).join(',') === 'object,exploration,evidence',
    K.axes.map((axis) => axis.key).join(','));
  check('8 个场景', K.scenarios.length === 8, String(K.scenarios.length));
  check('8 种方法', K.methods.length === 8, String(K.methods.length));
  check('每个场景都属于三条轴的取值', K.methods.every((method) =>
    K.axes.every((axis) => axis.values.indexOf(method[axis.key]) >= 0)));

  const required = ['sorting', 'oversell', 'db-tx', 'message-dup', 'payment-idempotence', 'approval', 'float', 'ui-purchase'];
  check('场景 id 与规格一致', K.scenarios.map((s) => s.id).join(',') === required.join(','), K.scenarios.map((s) => s.id).join(','));

  // ---- 每个场景都有主要手段、补充手段与理由 ----------------------------
  for (const scenario of K.scenarios) {
    check(scenario.name + '：有主要手段', Array.isArray(scenario.primary) && scenario.primary.length > 0);
    check(scenario.name + '：有补充手段', Array.isArray(scenario.supports) && scenario.supports.length > 0);
    check(scenario.name + '：主要与补充不重叠',
      scenario.primary.every((id) => scenario.supports.indexOf(id) < 0));
    check(scenario.name + '：主要手段都有理由', scenario.primary.every((id) => typeof scenario.notes[id] === 'string' && scenario.notes[id].length > 20));
    check(scenario.name + '：补充手段都有理由', scenario.supports.every((id) => typeof scenario.notes[id] === 'string' && scenario.notes[id].length > 20));
    check(scenario.name + '：写明了哪些方法给不出证据', Object.keys(scenario.limits).length > 0 &&
      Object.keys(scenario.limits).every((id) => Boolean(K.methodById(id)) && scenario.limits[id].length > 20));
  }

  // ---- 「不是唯一正确答案」：同一场景有多种合理组合 ----------------------
  const oversell = K.scenarioById('oversell');
  const comboA = K.evaluate('oversell', ['tla']);
  const comboB = K.evaluate('oversell', ['tla', 'integration']);
  const comboC = K.evaluate('oversell', ['tla', 'integration', 'trace', 'pbt']);
  check('单方法组合包含主要手段', comboA.roles.some((r) => r.role === 'primary'));
  check('两种合理组合都不被判成错', !comboA.hasOwnProperty('correct') && !comboB.hasOwnProperty('correct'));
  check('评估结果不是布尔判定', typeof comboA.summary === 'string' && comboA.summary.length > 20);
  check('加了补充手段后证据轴不变差', comboC.coverage.evidence.hit >= comboA.coverage.evidence.hit,
    comboA.coverage.evidence.hit + ' -> ' + comboC.coverage.evidence.hit);
  check('同一场景的主要手段有多于一种时允许并列', oversell.primary.length >= 1);

  // ---- 角色判定：primary / support / stretch / mismatch -----------------
  check('TLA+ 在超卖场景是主要手段', comboA.roles[0].role === 'primary', comboA.roles[0].role);
  check('集成测试在超卖场景是补充手段', comboB.roles.find((r) => r.id === 'integration').role === 'support');
  check('单元测试在超卖场景被判为给不出证据', K.evaluate('oversell', ['unit']).roles[0].role === 'mismatch',
    K.evaluate('oversell', ['unit']).roles[0].role);
  check('mismatch 的理由来自 limits', K.evaluate('oversell', ['unit']).roles[0].note === oversell.limits.unit);
  check('未在 notes / limits 里出现的方法被判为旁证', K.evaluate('oversell', ['e2e']).roles[0].role === 'stretch',
    K.evaluate('oversell', ['e2e']).roles[0].role);
  check('旁证说明里写出该方法的对象与证据', /完整系统/.test(K.evaluate('oversell', ['e2e']).roles[0].note) &&
    /已执行轨迹/.test(K.evaluate('oversell', ['e2e']).roles[0].note));
  check('空选择不会崩', K.evaluate('oversell', []).roles.length === 0);
  check('未知场景返回 null', K.evaluate('nope', ['tla']) === null);
  check('未知方法被过滤掉', K.evaluate('oversell', ['tla', 'nope']).selected.length === 1);

  // ---- 覆盖率分子分母 ---------------------------------------------------
  const cov = K.axisCoverage(['tla']);
  check('对象轴分母是 5', cov.object.total === 5, String(cov.object.total));
  check('探索轴分母是 5', cov.exploration.total === 5, String(cov.exploration.total));
  check('证据轴分母是 4', cov.evidence.total === 4, String(cov.evidence.total));
  check('TLA+ 在对象轴上命中 1', cov.object.hit === 1, String(cov.object.hit));
  check('覆盖率 = 命中 / 总数', Math.abs(cov.evidence.rate - cov.evidence.hit / cov.evidence.total) < 1e-9);
  check('命中 + 未命中 = 分母', K.axes.every((axis) => cov[axis.key].covered.length + cov[axis.key].missed.length === cov[axis.key].total));
  check('重复选择不会让覆盖超过分母', K.axisCoverage(['tla', 'tla', 'tla']).object.hit === 1);
  check('空选择的覆盖率为 0', K.axisCoverage([]).object.hit === 0);
  check('8 种方法全选时每条轴都是满的', (() => {
    const all = K.axisCoverage(K.methods.map((m) => m.id));
    return K.axes.every((axis) => all[axis.key].hit === all[axis.key].total);
  })());

  // ---- 组合的互补性：单方法一定留下空白 ---------------------------------
  for (const method of K.methods) {
    const single = K.axisCoverage([method.id]);
    const gaps = K.axes.filter((axis) => single[axis.key].hit < single[axis.key].total).length;
    check('单独用 ' + method.short + ' 至少留下一条轴的空白', gaps >= 2, String(gaps));
  }
  check('TLA+ + Lean 4 组合让证据轴命中 2 / 4', (() => {
    const both = K.axisCoverage(['tla', 'lean']);
    return both.evidence.hit === 2;
  })());

  // ---- 整份方案汇总 -----------------------------------------------------
  const empty = K.portfolio({});
  check('没有提交时 submittedCount 为 0', empty.submittedCount === 0);
  check('总场景数为 8', empty.totalScenarios === 8, String(empty.totalScenarios));
  const partial = K.portfolio({ sorting: ['pbt'], oversell: ['tla'] });
  check('只统计已提交的场景', partial.submittedCount === 2, String(partial.submittedCount));
  check('用过的方法去重', partial.methodsUsed.length === 2, partial.methodsUsed.join(','));
  check('缺主要手段的场景数为 0', partial.missingPrimaryCount === 0, String(partial.missingPrimaryCount));
  const missing = K.portfolio({ sorting: ['unit'] });
  check('只选补充手段时记为缺主要手段', missing.missingPrimaryCount === 1, String(missing.missingPrimaryCount));
  check('每场景明细只列已提交的', partial.perScenario.length === 2, String(partial.perScenario.length));
  const dup = K.portfolio({ sorting: ['pbt'], oversell: ['pbt'] });
  check('同一方法在多个场景出现只计一次', dup.methodsUsed.length === 1, dup.methodsUsed.join(','));

  // ---- toggle -----------------------------------------------------------
  check('toggle 加入', K.toggle([], 'pbt').join(',') === 'pbt');
  check('toggle 移除', K.toggle(['pbt', 'tla'], 'pbt').join(',') === 'tla');
  check('toggle 不修改原数组', (() => {
    const original = ['pbt'];
    K.toggle(original, 'tla');
    return original.length === 1;
  })());
  check('toggle 对 null 安全', K.toggle(null, 'pbt').join(',') === 'pbt');

  // ---- 场景的失败描述与不建议方法都写清了 -------------------------------
  check('每个场景都有 failure 描述', K.scenarios.every((s) => typeof s.failure === 'string' && s.failure.length > 5));
  check('UI 购买流程的主要手段是 E2E', K.scenarioById('ui-purchase').primary.indexOf('e2e') >= 0);
  check('浮点场景不建议用 TLA+', Boolean(K.scenarioById('float').limits.tla));
  check('排序场景不建议用 E2E 作为主要手段', K.scenarioById('sorting').primary.indexOf('e2e') < 0);
};
