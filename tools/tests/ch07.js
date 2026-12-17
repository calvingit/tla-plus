/*
 * tools/tests/ch07.js — 第 10 章自测：双轨迹回放、日志字段缺失与「不确定」结论。
 * 只调用 FM.labKernels.ch07 的纯函数。
 */
'use strict';

module.exports = function ({ check, kernel }) {
  const K = kernel;
  const FULL = K.LOG_FIELDS.map(function (field) { return field.key; });

  // ---- 双轨迹回放 -------------------------------------------------------
  check('轨迹有 4 步', K.TRACE.length === 4, String(K.TRACE.length));
  check('初始库存为 1', K.INITIAL_STOCK === 1);

  const unfixed = K.replay(4, false);
  check('未修复代码走完 4 步', unfixed.rows.length === 4);
  check('未修复代码第 4 步分叉', unfixed.rows[3].same === false);
  check('未修复代码前 3 步一致', unfixed.rows.slice(0, 3).every(function (row) { return row.same; }));
  check('未修复代码最终库存为 −1', unfixed.code.stock === -1, String(unfixed.code.stock));
  check('模型最终库存停在 0', unfixed.model.stock === 0, String(unfixed.model.stock));
  check('未修复代码卖出 2 件（超卖）', unfixed.code.sold === 2, String(unfixed.code.sold));
  check('模型只卖出 1 件', unfixed.model.sold === 1, String(unfixed.model.sold));
  check('模型在第 4 步拒绝 B', unfixed.model.phase[1] === 'rejected', unfixed.model.phase[1]);

  const fixed = K.replay(4, true);
  check('修复后 4 步全部一致', fixed.rows.every(function (row) { return row.same; }));
  check('修复后两侧库存相同', fixed.code.stock === fixed.model.stock);
  check('修复后最终库存为 0', fixed.code.stock === 0, String(fixed.code.stock));
  check('修复后 B 被拒绝', fixed.code.phase[1] === 'rejected');
  check('两种实现的最终状态可区分', unfixed.code.stock !== fixed.code.stock);

  check('replay(0) 没有任何行', K.replay(0, false).rows.length === 0);
  check('replay 的 limit 被截到轨迹长度', K.replay(99, true).rows.length === 4);
  check('replay 不修改初始状态对象', (() => {
    const before = JSON.stringify(K.initialState());
    K.replay(4, false);
    return JSON.stringify(K.initialState()) === before;
  })());

  // ---- applyStep 的原子性假设 ------------------------------------------
  const start = K.initialState();
  const readStep = K.applyStep(start, { who: 0, kind: 'read' }, false);
  check('读取不改变库存', readStep.state.stock === 1 && readStep.state.seen[0] === 1);
  check('读取不增加已售', readStep.state.sold === 0);
  const commitOld = K.applyStep(readStep.state, { who: 0, kind: 'commit' }, false);
  check('沿用旧读数时可以扣到 0', commitOld.state.stock === 0);
  const stale = { stock: 0, sold: 1, seen: [1, 1], phase: ['bought', 'read'] };
  check('沿用旧读数时库存已为 0 仍允许提交（这就是缺陷）', K.applyStep(stale, { who: 1, kind: 'commit' }, false).state.stock === -1);
  check('重新检查时同一步被拒绝', K.applyStep(stale, { who: 1, kind: 'commit' }, true).state.stock === 0);

  // ---- 日志字段：必需与可选 --------------------------------------------
  check('共 6 个日志字段', K.LOG_FIELDS.length === 6, String(K.LOG_FIELDS.length));
  check('必需字段是 4 个', K.LOG_FIELDS.filter(function (f) { return f.required; }).length === 4);
  check('动作名是必需字段', K.LOG_FIELDS.find(function (f) { return f.key === 'action'; }).required === true);
  check('请求 ID 是必需字段', K.LOG_FIELDS.find(function (f) { return f.key === 'requestId'; }).required === true);
  check('操作前后库存都是必需字段',
    K.LOG_FIELDS.find(function (f) { return f.key === 'stockBefore'; }).required === true &&
    K.LOG_FIELDS.find(function (f) { return f.key === 'stockAfter'; }).required === true);
  check('事务 ID 是可选字段', K.LOG_FIELDS.find(function (f) { return f.key === 'txnId'; }).required === false);
  check('每个字段都写明了缺失后果', K.LOG_FIELDS.every(function (f) { return typeof f.why === 'string' && f.why.length > 8; }));
  check('missingRequired 在字段齐全时为空', K.missingRequired(FULL).length === 0);
  check('missingRequired 列出缺失的必需字段', K.missingRequired(['action']).length === 3, K.missingRequired(['action']).join(','));
  check('missingRequired 不把可选字段算成缺失', K.missingRequired(FULL.filter(function (key) { return key !== 'txnId'; })).length === 0);

  // ---- 字段齐全：缺陷日志被判为不一致 ----------------------------------
  const buggy = K.validateTrace({ fields: FULL, source: 'buggy' });
  check('缺陷日志 + 齐全字段 = inconsistent', buggy.status === 'inconsistent', buggy.status);
  check('缺陷日志第 1 步被接受', buggy.steps[0].verdict === 'consistent', buggy.steps[0].verdict);
  check('缺陷日志第 2 步被拒绝', buggy.steps[1].verdict === 'inconsistent', buggy.steps[1].verdict);
  check('判定文本写明发现不一致', /不一致/.test(buggy.verdictText), buggy.verdictText);
  check('拒绝理由包含库存数字', /[0-9]/.test(buggy.steps[1].reason), buggy.steps[1].reason);

  const good = K.validateTrace({ fields: FULL, source: 'fixed' });
  check('修复日志 + 齐全字段 = consistent', good.status === 'consistent', good.status);
  check('修复日志全部被接受', good.steps.every(function (s) { return s.verdict === 'consistent'; }));
  check('修复日志末态库存为 0', good.lastStock === 0, String(good.lastStock));
  check('同一套字段下两版日志结论可区分', buggy.status !== good.status);

  // ---- 字段缺失：必须降级为「不确定」，不得判为通过 --------------------
  const minimal = K.validateTrace({ actionOnly: true, source: 'fixed' });
  check('只记「提交成功」时结论是 unknown', minimal.status === 'unknown', minimal.status);
  check('unknown 的判定文本是「不确定（证据不足）」', /不确定/.test(minimal.verdictText) && /证据不足/.test(minimal.verdictText), minimal.verdictText);
  check('unknown 绝不写成通过', !/通过|接受|一致（/.test(minimal.verdictText.replace('证据不足', '')), minimal.verdictText);
  check('unknown 时列出 4 个缺失字段', minimal.missingRequired.length === 4, String(minimal.missingRequired.length));
  check('unknown 时每一步都是 unknown', minimal.steps.every(function (s) { return s.verdict === 'unknown'; }));
  check('unknown 时 accepted 为 0', minimal.accepted === 0, String(minimal.accepted));
  check('unknown 时不给出末态库存', minimal.lastStock === null);

  // 逐个删掉一个必需字段，结论都必须掉到 unknown
  for (const field of ['action', 'requestId', 'stockBefore', 'stockAfter']) {
    const partial = K.validateTrace({ fields: FULL.filter(function (key) { return key !== field; }), source: 'fixed' });
    check('缺 ' + field + ' 时结论为 unknown', partial.status === 'unknown', partial.status);
    check('缺 ' + field + ' 时能说清缺的是它', partial.missingRequired.indexOf(field) >= 0, partial.missingRequired.join(','));
  }

  // 只关掉可选字段，结论不应降级
  for (const field of ['txnId', 'timestamp']) {
    const partial = K.validateTrace({ fields: FULL.filter(function (key) { return key !== field; }), source: 'fixed' });
    check('缺可选字段 ' + field + ' 时结论仍是 consistent', partial.status === 'consistent', partial.status);
    check('缺可选字段 ' + field + ' 时被记进 missingOptional', partial.missingOptional.indexOf(field) >= 0, partial.missingOptional.join(','));
  }

  // ---- 全字段组合枚举：只要缺必需字段就不可能得出「接受」 -------------
  let combos = 0;
  let audited = 0;
  for (let mask = 0; mask < (1 << FULL.length); mask += 1) {
    const keys = FULL.filter(function (key, index) { return (mask & (1 << index)) !== 0; });
    const required = K.LOG_FIELDS.filter(function (f) { return f.required; }).map(function (f) { return f.key; });
    const complete = required.every(function (key) { return keys.indexOf(key) >= 0; });
    const result = K.validateTrace({ fields: keys, source: 'fixed' });
    combos += 1;
    if (!complete && result.status === 'consistent') audited += 1;
    if (complete && result.status !== 'consistent') audited += 1;
  }
  check('64 种字段组合全部跑过', combos === 64, String(combos));
  check('没有任何不完整日志被判成接受', audited === 0, String(audited));

  // ---- 无论哪种情况，结论都落在三种状态里 -----------------------------
  const allStatuses = [];
  for (let mask = 0; mask < (1 << FULL.length); mask += 1) {
    const keys = FULL.filter(function (key, index) { return (mask & (1 << index)) !== 0; });
    for (const source of ['buggy', 'fixed']) allStatuses.push(K.validateTrace({ fields: keys, source: source }).status);
  }
  check('状态只有 consistent / inconsistent / unknown',
    allStatuses.every(function (s) { return ['consistent', 'inconsistent', 'unknown'].indexOf(s) >= 0; }));
  check('三种状态都出现过', ['consistent', 'inconsistent', 'unknown'].every(function (s) { return allStatuses.indexOf(s) >= 0; }));

  // ---- 日志来源 ---------------------------------------------------------
  check('有两套日志来源', Object.keys(K.LOG_SOURCES).length === 2, Object.keys(K.LOG_SOURCES).join(','));
  check('缺陷日志有 2 条记录', K.LOG_SOURCES.buggy.entries.length === 2);
  check('修复日志只有 1 条记录', K.LOG_SOURCES.fixed.entries.length === 1);
  check('未知来源回落到 buggy', K.validateTrace({ fields: FULL, source: 'nope' }).source === 'buggy');
  check('两条记录的操作前库存都是 1（这就是缺陷日志的样子）',
    K.LOG_SOURCES.buggy.entries.every(function (e) { return e.stockBefore === 1 && e.stockAfter === 0; }));

  // ---- 日志只记一句话时的信息量 ----------------------------------------
  const bare = K.minimalLog();
  check('minimalLog 每条只有一句话', bare.every(function (e) { return e.message === '提交成功'; }));
  check('minimalLog 不含请求 ID', bare.every(function (e) { return e.requestId === null; }));
  check('minimalLog 不含库存前后值', bare.every(function (e) { return e.stockBefore === null && e.stockAfter === null; }));
  check('一句话日志无法通过字段校验', K.missingRequired(['action']).length === 3);

  // ---- 纯函数：同一输入重复判定结果相同 --------------------------------
  for (const source of ['buggy', 'fixed']) {
    const first = K.validateTrace({ fields: FULL, source: source });
    const second = K.validateTrace({ fields: FULL, source: source });
    check(source + '：同一份日志重复判定结果相同', JSON.stringify(first) === JSON.stringify(second));
  }
  const repeatMinimal = K.validateTrace({ actionOnly: true, source: 'fixed' });
  check('字段缺失时重复判定也稳定', JSON.stringify(repeatMinimal) === JSON.stringify(K.validateTrace({ actionOnly: true, source: 'fixed' })));
  check('判定不修改传入的字段数组', (() => {
    const keys = FULL.slice();
    K.validateTrace({ fields: keys, source: 'fixed' });
    return keys.length === FULL.length && keys.join(',') === FULL.join(',');
  })());
  check('replay 是纯函数：同样参数结果相同', JSON.stringify(K.replay(4, false)) === JSON.stringify(K.replay(4, false)));

  // ---- 三态互斥：每次判定只落在一种状态里 ------------------------------
  const triples = [
    K.validateTrace({ fields: FULL, source: 'fixed' }),
    K.validateTrace({ fields: FULL, source: 'buggy' }),
    K.validateTrace({ actionOnly: true, source: 'fixed' })
  ];
  check('三态互斥：每次判定恰好命中一种状态', triples.every(function (r) {
    return ['consistent', 'inconsistent', 'unknown'].filter(function (s) { return r.status === s; }).length === 1;
  }));
  check('三态可构造：一致 / 反例 / 不确定各一个',
    triples.map(function (r) { return r.status; }).sort().join(',') === 'consistent,inconsistent,unknown',
    triples.map(function (r) { return r.status; }).join(','));
  check('unknown 的 accepted 与 rejected 都不计入通过', triples[2].accepted === 0 && triples[2].rejected === 0);
  check('unknown 时 unknown 计数等于日志条数', triples[2].unknown === K.LOG_SOURCES.fixed.entries.length, String(triples[2].unknown));
  check('unknown 的判定文本与 consistent 的判定文本不同', triples[2].verdictText !== triples[0].verdictText);
  check('任何状态下 verdictText 都非空', triples.every(function (r) { return typeof r.verdictText === 'string' && r.verdictText.length > 3; }));
};
