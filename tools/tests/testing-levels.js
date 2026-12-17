/*
 * tools/tests/testing-levels.js — 第 2 章自测。
 *
 * 验收条款：同一个缺陷在不同测试层级下结果不同（矩阵里既有「发现」也有「漏过」），
 * 且每档测试都真实调用本节组件。
 */
'use strict';

module.exports = function ({ check, kernel: K }) {
  // 1. 无缺陷时三档都必须通过（否则实验本身是坏的）
  for (const level of ['unit', 'integration', 'e2e']) {
    const clean = K.runLevel(level, {});
    check('无缺陷时 ' + level + ' 通过', clean.passed === true, JSON.stringify(clean.findings));
  }

  // 2. 扣减数量算错：单元测试就能发现
  const qtyUnit = K.runLevel('unit', { quantity: true });
  check('单元测试发现扣减数量错误', qtyUnit.passed === false);
  check('单元测试的发现指向扣减数量', qtyUnit.findings.some((item) => /扣减数量/.test(item)));

  // 3. 参数传错：单元测试看不见，集成测试能发现
  const argUnit = K.runLevel('unit', { argument: true });
  check('单元测试漏过参数传错', argUnit.passed === true);
  const argIntegration = K.runLevel('integration', { argument: true });
  check('集成测试发现参数传错', argIntegration.passed === false);
  check('集成测试的发现指出 productId 不对', argIntegration.findings.some((item) => /productId/.test(item)));

  // 4. 下单后没更新库存：单元测试与集成测试都能发现
  const staleIntegration = K.runLevel('integration', { 'stale-inventory': true });
  check('集成测试发现「下单后没更新库存」', staleIntegration.passed === false);
  const staleUnit = K.runLevel('unit', { 'stale-inventory': true });
  check('单元测试漏过「下单后没更新库存」（订单服务不在其范围内）', staleUnit.passed === true);

  // 5. 按钮没接线：只有 E2E 能发现
  const wiringUnit = K.runLevel('unit', { 'ui-wiring': true });
  const wiringIntegration = K.runLevel('integration', { 'ui-wiring': true });
  const wiringE2e = K.runLevel('e2e', { 'ui-wiring': true });
  check('单元测试漏过接线缺陷', wiringUnit.passed === true);
  check('集成测试漏过接线缺陷', wiringIntegration.passed === true);
  check('E2E 发现接线缺陷', wiringE2e.passed === false);
  check('E2E 的发现指出没有发出请求', wiringE2e.findings.some((item) => /请求/.test(item)));

  // 6. 契约检查：网关契约漂移时，替身与真实实现的响应形状对不上
  const contractClean = K.runLevel('contract', {});
  check('契约一致时检查通过', contractClean.passed === true, JSON.stringify(contractClean.findings));
  const contractDrift = K.runLevel('contract', { contract: true });
  check('契约漂移时检查失败', contractDrift.passed === false);
  check('契约检查指出响应字段对不上', contractDrift.findings.some((item) => /字段|响应对不上/.test(item)));

  // 7. 矩阵：每行至少一格「发现」、至少一格「漏过」——层级确实互补
  const matrix = K.matrix();
  check('矩阵覆盖四种测试层级', matrix.levels.length === 4 && matrix.levels.join(',') === 'unit,integration,e2e,contract');
  check('矩阵有 5 个缺陷行', matrix.rows.length === 5, String(matrix.rows.length));
  for (const row of matrix.rows) {
    const found = row.cells.filter((cell) => cell.passed === false).length;
    const missed = row.cells.filter((cell) => cell.passed === true).length;
    check('缺陷「' + row.label + '」既有发现也有漏过', found > 0 && missed > 0, '发现 ' + found + ' / 漏过 ' + missed);
  }

  // 8. 没有哪一档能覆盖所有缺陷
  for (const level of matrix.levels) {
    const index = matrix.levels.indexOf(level);
    const caught = matrix.rows.filter((row) => row.cells[index].passed === false).length;
    check(level + ' 不能覆盖全部缺陷', caught < matrix.rows.length, '发现 ' + caught + '/' + matrix.rows.length);
  }

  // 9. 系统真实可运行：下单后库存减少、订单落库
  const system = K.createSystem({});
  const before = system.store.getStock();
  const result = system.orders.create({ userId: 'u-1', productId: 'p-1', quantity: 1, amount: 100 });
  check('下单成功', result.ok === true);
  check('库存真的减少 1', system.store.getStock() === before - 1, before + ' → ' + system.store.getStock());
  check('订单真的落库', system.store.orders().length === 1);
  check('支付真的被记账', system.store.payments() === 100);

  // 10. 缺货时不留残留订单（业务不变量）
  const tight = K.createSystem({ seedData: { stock: 0 } });
  const rejected = tight.orders.create({ userId: 'u-2', productId: 'p-1', quantity: 1, amount: 100 });
  check('缺货时下单被拒绝', rejected.ok === false);
  check('缺货时库存不会被扣成负数', tight.store.getStock() === 0, String(tight.store.getStock()));

  // 11. 每档测试都声明了自己替换了什么——模拟部分必须可见
  check('单元测试声明了替换的依赖', K.runLevel('unit', {}).simulated.length >= 2);
  check('E2E 也声明了模拟部分', K.runLevel('e2e', {}).simulated.length >= 1);
  check('契约检查没有替换依赖', K.runLevel('contract', {}).simulated.length === 0);
};
