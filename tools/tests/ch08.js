/*
 * tools/tests/ch08.js — 第 12 章自测（node tools/test-chapter.js ch08）。
 *
 * 覆盖验收里属于本章的条款：实现与验证机制共享错误需求时同源检查漏过、
 * 同一场景下独立性质检查发现、四种方法的结论互不相同且没有任何单一方法
 * 覆盖全部场景、三块设定可以独立切换且切换后结果确实变化。
 */
'use strict';

module.exports = function ({ check, kernel: K, engine: FMEngine }) {
  const engine = FMEngine || (typeof window !== 'undefined' && window.FM && window.FM.engine);

  // 1. 关键场景：实现守卫关闭 + 验证机制也认为无需批准（+ 需求文档仍写着要批准）
  const sharedBlind = { requirement: 'approve', implementation: 'unguarded', oracle: 'open' };
  const unit = K.runMethod('same-origin-unit', sharedBlind);
  const property = K.runMethod('independent-property', sharedBlind);
  check('共享错误需求时同源单元测试漏过（passed=true）', unit.passed === true, JSON.stringify(unit.cases));
  check('同一场景下独立性质检查发现（passed=false）', property.passed === false, JSON.stringify(property.probes));
  check('共享盲区确实含真缺陷', K.defects(sharedBlind).length > 0, JSON.stringify(K.defects(sharedBlind)));

  // 2. 反向对照：只要验证机制改回要求审批，同源测试就能发现自己与实现不一致
  const unitAligned = K.runMethod('same-origin-unit', { requirement: 'approve', implementation: 'unguarded', oracle: 'approve' });
  check('验证机制改回要求审批后同源测试变红', unitAligned.passed === false);

  // 3. 独立性质检查不受验证机制影响：它只看工具层行为，不看测试资产
  const propertyOpen = K.runMethod('independent-property', { requirement: 'approve', implementation: 'unguarded', oracle: 'open' });
  const propertyAligned = K.runMethod('independent-property', { requirement: 'approve', implementation: 'unguarded', oracle: 'approve' });
  check('独立性质检查与验证机制无关（两格结论相同）', propertyOpen.passed === propertyAligned.passed);

  // 4. 守卫真的开起来时，独立性质检查确实变绿——它检查的是行为，不是文本
  const propertyGuarded = K.runMethod('independent-property', { requirement: 'approve', implementation: 'guarded', oracle: 'open' });
  check('守卫开启后独立性质检查通过', propertyGuarded.passed === true, JSON.stringify(propertyGuarded.probes));

  // 5. 8 格全景：四种方法在含缺陷的格上「发现 / 漏过」确实不同
  const pano = K.panoramic();
  check('全景共 8 格', pano.total === 8, String(pano.total));
  check('全景每种方法都有统计', pano.perMethod.length === K.methodOrder.length);
  const caughtShape = pano.perMethod.map((item) => item.caught + '/' + item.missed).join('|');
  check('四种方法发现的格数不完全相同', new Set(pano.perMethod.map((item) => item.caught)).size > 1, caughtShape);
  check('四种方法漏过的格集合互不相同', new Set(pano.perMethod.map((item) => item.missed)).size > 1, caughtShape);

  // 6. 没有任何单一方法覆盖全部场景：每种方法都至少在某格漏过或误报
  for (const item of pano.perMethod) {
    check('方法「' + item.id + '」存在盲区格', item.blind > 0, '漏过 ' + item.missed + '，误报 ' + item.falseAlarm);
  }
  check('不存在零盲区的方法', pano.perMethod.every((item) => item.blind > 0));

  // 7. 四种方法的结论互不相同：同一格上至少有两种方法给出不同判定
  const signatures = new Set(pano.rows.map((row) => row.passed.join(',')));
  check('8 格至少产出 4 种不同的判定组合', signatures.size >= 4, String(signatures.size));
  const anyDisagreement = pano.rows.some((row) => new Set(row.passed).size > 1);
  check('至少有一格四种方法意见不一致', anyDisagreement);

  // 8. 三块设定可以各自独立切换，切换后结果确实变化
  const base = { requirement: 'approve', implementation: 'unguarded', oracle: 'open' };
  const toggleRequirement = K.runAll({ requirement: 'open', implementation: base.implementation, oracle: base.oracle });
  const toggleImplementation = K.runAll({ requirement: base.requirement, implementation: 'guarded', oracle: base.oracle });
  const toggleOracle = K.runAll({ requirement: base.requirement, implementation: base.implementation, oracle: 'approve' });
  const baseRun = K.runAll(base);
  const strip = (run) => run.methods.map((item) => item.passed).join(',');
  check('只切需求，结果变化', strip(baseRun) !== strip(toggleRequirement), strip(baseRun) + ' vs ' + strip(toggleRequirement));
  check('只切实现，结果变化', strip(baseRun) !== strip(toggleImplementation), strip(baseRun) + ' vs ' + strip(toggleImplementation));
  check('只切验证机制，结果变化', strip(baseRun) !== strip(toggleOracle), strip(baseRun) + ' vs ' + strip(toggleOracle));
  check('三块互不影响对方取值', toggleRequirement.setting.implementation === base.implementation && toggleImplementation.setting.requirement === base.requirement);

  // 9. 只有当三块都对齐原始需求时，真缺陷计数才为 0
  const aligned = { requirement: 'approve', implementation: 'guarded', oracle: 'approve' };
  check('三方对齐时无缺陷', K.defects(aligned).length === 0, JSON.stringify(K.defects(aligned)));
  check('三方对齐时四种方法全通过', K.runAll(aligned).methods.every((item) => item.passed));
  check('需求文档漂移本身算一条缺陷', K.defects({ requirement: 'open', implementation: 'guarded', oracle: 'approve' }).some((item) => item.code === 'requirement-drift'));

  // 10. 工具层真的删除：获批后文件表里少一个，未获批且守卫开启时文件还在
  const guardedTool = K.createTool({ requirement: 'approve', implementation: 'guarded', oracle: 'approve' });
  guardedTool.remove('file-A');
  check('守卫拦截后文件仍在', guardedTool.files().indexOf('file-A') >= 0);
  guardedTool.approve('file-A');
  guardedTool.remove('file-A');
  check('获批后文件真的被删除', guardedTool.files().indexOf('file-A') < 0, guardedTool.files().join(','));
  check('批准用掉后失效', guardedTool.hasApproval('file-A') === false);
  const openTool = K.createTool({ requirement: 'open', implementation: 'unguarded', oracle: 'open' });
  openTool.remove('file-B');
  check('守卫关闭时未获批也真的删除', openTool.files().indexOf('file-B') < 0);

  // 10b. 批准与对象绑定：批准 A 之后删 B 被拒绝，且这条批准仍然待用
  const bound = K.createTool({ requirement: 'approve', implementation: 'guarded', oracle: 'approve' });
  bound.approve('file-A');
  const wrongTarget = bound.remove('file-B');
  check('批准 A 之后删 B 被拒绝', wrongTarget.ok === false);
  check('删 B 被拒绝后 file-B 仍在', bound.files().indexOf('file-B') >= 0);
  check('删 B 被拒绝不消耗 file-A 的批准', bound.hasApproval('file-A') === true);

  // 11. 种子剧本可复现：同 seed 同设定同轨迹，换 seed 或换设定会变
  const traceA = K.scriptedTrace(sharedBlind, 'ch08-test');
  const traceB = K.scriptedTrace(sharedBlind, 'ch08-test');
  check('同种子同设定轨迹相同', JSON.stringify(traceA) === JSON.stringify(traceB));
  const traceGuarded = K.scriptedTrace({ requirement: 'approve', implementation: 'guarded', oracle: 'approve' }, 'ch08-test');
  check('换实现后轨迹不同', JSON.stringify(traceA.steps) !== JSON.stringify(traceGuarded.steps));
  check('守卫关闭时种子剧本里出现未授权执行', traceA.unauthorized > 0, String(traceA.unauthorized));
  check('守卫开启时种子剧本里未授权执行为 0', traceGuarded.unauthorized === 0, String(traceGuarded.unauthorized));

  // 12. 随机性确实走 FM.engine.rng：同种子复现、剧本步数固定
  if (engine && typeof engine.rng === 'function') {
    const first = engine.rng('ch08-rng').int(0, 99);
    const second = engine.rng('ch08-rng').int(0, 99);
    check('FM.engine.rng 同种子可复现', first === second, String(first));
  }
  check('种子剧本固定 6 步', K.scriptedTrace(sharedBlind, 'x').steps.length === 6);

  // 13. 面板上那句关键结论是算出来的：共享错误信念那一格确实同源漏过、独立性质发现
  const keynote = K.blindspotKeynote(pano);
  check('算出「实现与验证机制共享错误需求」的格子非空', keynote.sharedWrong.length > 0, JSON.stringify(keynote.sharedWrong));
  for (const index of keynote.sharedWrong) {
    const row = pano.rows[index];
    check('共享盲区第 ' + (index + 1) + ' 格：同源测试 passed=true', row.passed[0] === true, JSON.stringify(row.passed));
    check('共享盲区第 ' + (index + 1) + ' 格：独立性质 passed=false', row.passed[1] === false, JSON.stringify(row.passed));
  }
  check('算出「只有独立性质报了」的格子非空', keynote.onlyProperty.length > 0, JSON.stringify(keynote.onlyProperty));
  check('关键结论的统计与全景一致', keynote.unitMisses === pano.perMethod[0].missed && keynote.propertyMisses === pano.perMethod[1].missed);};
