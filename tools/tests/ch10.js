/*
 * tools/tests/ch10.js — 第 14 章自测（node tools/test-chapter.js ch10）。
 *
 * 覆盖验收里属于本章的条款：六个场景都存在且各有非空的风险说明、八项方法都可被
 * 选中、计划文本包含所选方法与「发现不了什么」、只选一项时确实写出遗漏项、
 * 生成计划是纯函数且同样输入得到逐字相同的输出。
 */
'use strict';

module.exports = function ({ check, kernel: K }) {
  // 1. 六个场景：存在、id 唯一、风险说明非空、风险权重合计 100%
  check('有六个场景', Array.isArray(K.scenarios) && K.scenarios.length === 6, String(K.scenarios && K.scenarios.length));

  const expectedScenarios = ['inventory', 'payment', 'authz', 'pagination', 'migration', 'aigen'];
  check('场景 id 与验收清单一致', K.scenarios.map((item) => item.id).join(',') === expectedScenarios.join(','), K.scenarios.map((item) => item.id).join(','));

  for (const scenario of K.scenarios) {
    const tag = '场景「' + scenario.name + '」';
    check(tag + '有非空风险说明', typeof scenario.riskNote === 'string' && scenario.riskNote.length > 20, scenario.riskNote);
    check(tag + '有非空性质', typeof scenario.property === 'string' && scenario.property.length > 10);
    check(tag + '有风险清单', Array.isArray(scenario.risks) && scenario.risks.length >= 3, String(scenario.risks && scenario.risks.length));
    check(tag + '每类风险都有类型、权重与非空说明', scenario.risks.every((risk) => K.riskTypes[risk.type] && risk.weight > 0 && typeof risk.note === 'string' && risk.note.length > 4));
    const total = scenario.risks.reduce((sum, risk) => sum + risk.weight, 0);
    check(tag + '的风险权重合计 100%', total === 100, String(total));
  }

  // 2. 八项方法：都在、都能被选中、都有盲区与前置条件
  check('有八项方法', Array.isArray(K.methods) && K.methods.length === 8, String(K.methods && K.methods.length));

  const expectedMethods = ['example', 'pbt', 'modelcheck', 'theorem', 'mbt', 'trace', 'refinement', 'guard'];
  check('方法 id 与验收清单一致', K.methods.map((item) => item.id).join(',') === expectedMethods.join(','), K.methods.map((item) => item.id).join(','));

  for (const method of K.methods) {
    const single = K.buildPlan('inventory', [method.id]);
    check('方法「' + method.name + '」可被选中', single.selectedIds.length === 1 && single.selectedIds[0] === method.id, single.selectedIds.join(','));
    check('方法「' + method.name + '」有计划条目', single.entries.length === 1);
    check('方法「' + method.name + '」写明前置条件', typeof method.prerequisites === 'string' && method.prerequisites.length > 5);
    check('方法「' + method.name + '」写明限制', typeof method.limit === 'string' && method.limit.length > 5);
    check('方法「' + method.name + '」声明的风险类型都存在', method.finds.every((type) => Boolean(K.riskTypes[type])));
  }

  // 3. 计划文本：包含所选方法名，并包含「发现不了什么」这一类字段
  const two = K.buildPlan('inventory', ['example', 'pbt']);
  check('计划文本包含每一个所选方法名', two.selectedNames.every((name) => two.text.indexOf(name) >= 0), two.selectedNames.join(',') + ' | ' + two.text.slice(0, 80));
  check('计划文本有「发现不了什么」一节', two.text.indexOf('发现不了什么') >= 0);
  check('计划文本有「能发现什么」一节', two.text.indexOf('能发现什么') >= 0);
  check('计划文本有前置条件', two.text.indexOf('前置条件') >= 0);
  check('计划文本显式说明没有单一方法能覆盖全部风险', two.text.indexOf('没有任何单一方法能覆盖') >= 0);
  check('计划文本声明不运行任何工具', two.text.indexOf('不运行 TLA+') >= 0);
  check('每一项方法都写了自己的盲区', two.entries.every((entry) => entry.limit.length > 5 && Array.isArray(entry.misses)));
  check('计划里每一类风险都被能找到的条目覆盖或列入未覆盖', two.covered.length + two.uncovered.length === two.risks.length);

  // 4. 只选一项：计划里确实写出了遗漏项，并点名了未覆盖的风险
  const single = K.buildPlan('inventory', ['example']);
  check('只选一项时标记为单选', single.singlePick === true);
  check('只选一项时确实有遗漏项', single.uncovered.length > 0, String(single.uncovered.length));
  check('只选一项时文本里有「遗漏」小节', single.text.indexOf('只选一项方法时的遗漏') >= 0);
  check('只选一项时文本点名了遗漏的风险', single.uncovered.every((risk) => single.text.indexOf(risk.label) >= 0), single.uncovered.map((risk) => risk.label).join(','));
  check('只选一项时未覆盖权重等于 100 减覆盖权重', single.uncoveredWeight === 100 - single.coveredWeight, single.coveredWeight + '+' + single.uncoveredWeight);

  // 每个场景都至少要有一项方法单独选上时留下遗漏，否则「单一方法不够」这句话在这个场景里就不成立
  for (const scenario of K.scenarios) {
    const singles = K.methods.map((method) => K.buildPlan(scenario.id, [method.id]));
    check('场景「' + scenario.name + '」没有任何单一方法覆盖 100%', singles.every((plan) => plan.uncoveredWeight > 0), singles.map((plan) => plan.uncoveredWeight).join(','));
  }

  // 5. 多选与全选：覆盖权重单调不减，全选八项时覆盖 100%
  const one = K.buildPlan('payment', ['guard']);
  const more = K.buildPlan('payment', ['guard', 'modelcheck']);
  check('多选一项不会降低覆盖权重', more.coveredWeight >= one.coveredWeight, one.coveredWeight + ' -> ' + more.coveredWeight);

  for (const scenario of K.scenarios) {
    const all = K.buildPlan(scenario.id, K.methods.map((method) => method.id));
    check('场景「' + scenario.name + '」全选八项时覆盖 100%', all.coveredWeight === 100 && all.uncoveredWeight === 0, all.coveredWeight + '/' + all.uncoveredWeight);
    check('场景「' + scenario.name + '」全选时不是单选提示', all.singlePick === false);
  }

  // 6. 纯函数可重复：同样输入 → 同样输出，且与选择顺序、重复项无关
  const a = K.buildPlan('migration', ['pbt', 'trace']);
  const b = K.buildPlan('migration', ['pbt', 'trace']);
  check('相同输入得到逐字相同的计划', a.text === b.text);
  check('相同输入得到相同的覆盖权重', a.coveredWeight === b.coveredWeight && a.uncoveredWeight === b.uncoveredWeight);

  const reversed = K.buildPlan('migration', ['trace', 'pbt']);
  check('选择顺序不影响计划', reversed.selectedIds.join(',') === a.selectedIds.join(','), a.selectedIds.join(',') + ' vs ' + reversed.selectedIds.join(','));
  check('选择顺序不影响计划文本', reversed.text === a.text);

  const duplicated = K.buildPlan('migration', ['pbt', 'pbt', 'trace']);
  check('重复选择同一方法会被去掉', duplicated.selectedIds.length === 2, duplicated.selectedIds.join(','));

  const callAgain = K.buildPlan('migration', ['pbt', 'trace']);
  check('重复调用不改动内核数据', callAgain.text === a.text && K.scenarios.length === 6 && K.methods.length === 8);

  // 7. 一个方法都不选：未覆盖清单就是该场景的全部风险
  const none = K.buildPlan('authz', []);
  check('不选方法时没有条目', none.entries.length === 0);
  check('不选方法时未覆盖权重为 100%', none.uncoveredWeight === 100);
  check('不选方法时未覆盖清单等于全部风险', none.uncovered.length === none.risks.length);
  check('不选方法时不算单选', none.singlePick === false);

  // 8. 未知输入不退化成异常：退回第一个场景，未知方法 id 被忽略
  const unknown = K.buildPlan('does-not-exist', ['nope']);
  check('未知场景退回第一个场景', unknown.scenarioId === K.scenarios[0].id, unknown.scenarioId);
  check('未知方法 id 被忽略', unknown.entries.length === 0);
};
