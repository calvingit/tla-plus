/*
 * tools/tests/ch09.js — 第 13 章自测（node tools/test-chapter.js ch09）。
 *
 * 覆盖验收里属于本章的条款：七类资产 × 三个版本共 21 格、四态互斥且齐全、
 * Blocked 与通过可区分、至少一类资产 V1→V2 漂移而 V2→V3 恢复、相同种子可复现。
 */
'use strict';

module.exports = function ({ check, kernel: K, engine }) {
  const STATE_KEYS = K.STATES.map((state) => state.key);
  const rows = K.matrix();

  // 1. 七类资产都被覆盖，三个版本都在
  check('资产数量为 7 类', K.ASSETS.length === 7, String(K.ASSETS.length));
  check('版本数量为 3 个', K.VERSIONS.length === 3, String(K.VERSIONS.length));
  check('矩阵为 7 行', rows.length === 7, String(rows.length));
  check('每行 3 格', rows.every((row) => row.cells.length === 3));
  check('每格都带资产 id 与版本号', rows.every((row) => row.cells.every((cell) => cell.assetId === row.id && K.VERSIONS.includes(cell.version))));
  const ids = rows.map((row) => row.id);
  check('七类资产 id 互不重复', new Set(ids).size === 7, ids.join(','));

  // 2. 四态互斥且齐全：每格恰好一个状态，且落在四态里
  const cells = [].concat.apply([], rows.map((row) => row.cells));
  check('共 21 格', cells.length === 21, String(cells.length));
  check('每格状态都属于四态', cells.every((cell) => STATE_KEYS.includes(cell.state)), cells.map((cell) => cell.state).join(','));
  check('每格只有一个 state 字段值（不是数组）', cells.every((cell) => typeof cell.state === 'string'));
  const four = ['in-sync', 'updated', 'bug', 'blocked'];
  check('四态定义齐全', four.every((key) => STATE_KEYS.includes(key)), STATE_KEYS.join(','));
  check('四态标签互不相同', new Set(K.STATES.map((state) => state.label)).size === 4);
  const used = new Set(cells.map((cell) => cell.state));
  check('这 21 格实际用到了全部四种状态', four.every((key) => used.has(key)), [...used].join(','));

  // 3. Blocked 与「通过」可区分
  const blocked = cells.filter((cell) => cell.state === 'blocked');
  check('Blocked 存在', blocked.length > 0, String(blocked.length));
  check('Blocked 不等于 In sync', blocked.every((cell) => cell.state !== 'in-sync'));
  check('Blocked 的标签不是 In sync', K.STATE_INDEX.blocked.label !== K.STATE_INDEX['in-sync'].label);
  check('Blocked 有独立色调，不共用 good', K.STATE_INDEX.blocked.tone !== K.STATE_INDEX['in-sync'].tone);
  check('Blocked 每个格子都写了理由', blocked.every((cell) => typeof cell.reason === 'string' && cell.reason.length > 8));
  check('不存在第五种状态', cells.every((cell) => four.includes(cell.state)));

  // 4. 漂移与恢复：规约在 V1 一致、V2 漂移、V3 恢复
  const spec = rows.find((row) => row.id === 'spec');
  check('规约 V1 未漂移', spec.cells[0].drifted === false);
  check('规约 V2 漂移', spec.cells[1].drifted === true);
  check('规约 V2 因漂移判为 Blocked', spec.cells[1].state === 'blocked', spec.cells[1].state);
  check('规约 V2 原样重跑仍然通过（这正是危险处）', spec.cells[1].rerunPass === true);
  check('规约 V3 漂移消失', spec.cells[2].drifted === false);
  check('规约 V3 不再是 Blocked', spec.cells[2].state !== 'blocked', spec.cells[2].state);
  const recovered = rows.filter((row) => row.cells[0].drifted === false && row.cells[1].drifted === true && row.cells[2].drifted === false);
  check('至少一类资产 V1→V2 漂移而 V2→V3 恢复', recovered.length >= 1, recovered.map((row) => row.id).join(','));
  check('drifted(2) 里包含规约', K.drifted(2).includes('spec'), K.drifted(2).join(','));
  check('drifted(1) 为空', K.drifted(1).length === 0, K.drifted(1).join(','));

  // 5. 计数正确：四态之和恒等于资产数
  for (const version of K.VERSIONS) {
    const tally = K.counts(version);
    const sum = four.reduce((acc, key) => acc + tally[key], 0);
    check('V' + version + ' 四态合计为 7', sum === 7, String(sum));
    check('V' + version + ' 没有多余键', Object.keys(tally).length === 4, Object.keys(tally).join(','));
  }
  check('V1 全部 In sync', K.counts(1)['in-sync'] === 7, String(K.counts(1)['in-sync']));
  check('V2 存在 Bug 也有 Blocked', K.counts(2).bug > 0 && K.counts(2).blocked > 0, JSON.stringify(K.counts(2)));
  check('V2 没有一格被记成 In sync', K.counts(2)['in-sync'] === 0, String(K.counts(2)['in-sync']));

  // 6. 状态由规则现算，不是常量表：改一份资产副本，结论跟着变
  const original = K.classify(2, 'spec', K.EDITIONS.spec[2]);
  check('未对齐的规约在 V2 是 Blocked', original.state === 'blocked', original.state);
  const aligned = K.classify(2, 'spec', K.syncRow('spec', 2).edition);
  check('对齐后规约在 V2 变成 Bug（代码本身有缺陷）', aligned.state === 'bug', aligned.state);
  check('对齐后不再被判为漂移', aligned.drifted === false);
  const v3aligned = K.classify(3, 'spec', K.syncRow('spec', 3).edition);
  check('对齐到 V3 得到 Updated（代码不违反性质）', v3aligned.state === 'updated', v3aligned.state);
  const noEvidence = K.classify(3, 'spec', { assumes: 'atomic', evidence: 'partial', realigned: true });
  check('证据没跑完就是 Blocked', noEvidence.state === 'blocked', noEvidence.state);
  const missing = K.classify(2, 'spec', null);
  check('缺副本时也是 Blocked', missing.state === 'blocked', missing.state);

  // 7. 原样重跑不会把漂移洗成通过
  const rerun = K.rerunStale(2);
  check('原样重跑覆盖七类资产', rerun.total === 7, String(rerun.total));
  check('原样重跑仍有没跑完的资产', rerun.missing.length > 0, rerun.missing.join(','));
  const staleBlocked = rows.filter((row) => row.cells[1].state === 'blocked' && row.cells[1].rerunPass === true);
  check('存在「重跑 PASS 但状态是 Blocked」的格子', staleBlocked.length > 0, staleBlocked.map((row) => row.id).join(','));

  // 8. 随机抽检可复现，且只用 rng 决定抽哪几类
  check('engine 提供了 rng', Boolean(engine) && typeof engine.rng === 'function');
  const a = K.sampleAssets('drift-7', 3);
  const b = K.sampleAssets('drift-7', 3);
  check('相同种子抽到同一组资产', JSON.stringify(a.ids) === JSON.stringify(b.ids), JSON.stringify(a.ids));
  check('抽检数量正确', a.ids.length === 3, String(a.ids.length));
  check('抽检不重复', new Set(a.ids).size === a.ids.length, a.ids.join(','));
  check('抽到的都是真实资产', a.ids.every((id) => Boolean(K.ASSET_INDEX[id])), a.ids.join(','));
  const c = K.sampleAssets('drift-8', 3);
  check('换种子会得到不同组合', JSON.stringify(a.ids) !== JSON.stringify(c.ids), JSON.stringify(c.ids));
  check('抽检数量上限受资产数约束', K.sampleAssets('s', 99).ids.length === 7, String(K.sampleAssets('s', 99).ids.length));
};
