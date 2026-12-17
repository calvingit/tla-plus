/*
 * tools/tests/ch02.js — 第 5 章自测：库存交错、两条不变量、随机序列与系统探索。
 * 只调用 FM.labKernels.ch02 的纯函数；断言的是验收标准里属于本章的条款。
 */
'use strict';

module.exports = function ({ FM, check, kernel }) {
  const K = kernel;
  const DEMO = ['readA', 'readB', 'commitA', 'commitB'];

  // --------------------------------------------------------------------- 结构
  check('内核有三条不变量相关的实现版本', Object.keys(K.variants).length === 3, Object.keys(K.variants).join(','));
  check('内核暴露四种动作', K.actions.length === 4, String(K.actions.length));

  // ------------------------------------------------- 相同种子产生相同序列
  const a1 = K.randomSequences({ variant: 'clamp', stock: 1, seed: 'ch05-oversell', count: 12, maxSteps: 6 });
  const a2 = K.randomSequences({ variant: 'clamp', stock: 1, seed: 'ch05-oversell', count: 12, maxSteps: 6 });
  check(
    '相同种子与参数产生完全相同的轨迹',
    JSON.stringify(a1.traces) === JSON.stringify(a2.traces),
    '两次调用的 traces 不一致'
  );
  const a3 = K.randomSequences({ variant: 'clamp', stock: 1, seed: '另一个种子', count: 12, maxSteps: 6 });
  check(
    '不同种子产生不同的轨迹集合',
    JSON.stringify(a1.traces) !== JSON.stringify(a3.traces)
  );

  // ------------------------------------------------- 随机序列只用合法动作
  const legalOk = a1.traces.every((trace) => {
    let state = K.initialState(1);
    return trace.actions.every((id) => {
      const legal = K.legalActions(state).map((action) => action.id);
      if (!legal.includes(id)) return false;
      state = K.apply(state, id, 'clamp');
      return Boolean(state);
    });
  });
  check('随机序列的每一步都是当前可用动作', legalOk);

  // --------------------------------- 夹紧版：库存字段干净，订单已经超卖
  const clampRandom = K.randomSequences({ variant: 'clamp', stock: 1, seed: 'ch05-oversell', count: 40, maxSteps: 6 });
  check('夹紧版的库存字段从不小于 0', clampRandom.stockViolations === 0, String(clampRandom.stockViolations));
  check('夹紧版仍然被订单不变量发现', clampRandom.salesViolations > 0, String(clampRandom.salesViolations));
  const fv = clampRandom.firstViolation;
  check('首个违规轨迹的库存字段为 0 而订单数是 2', Boolean(fv) && fv.violation.invariants.stock === 0 && fv.violation.invariants.orders === 2, fv ? JSON.stringify(fv.violation.invariants) : '没有违规轨迹');

  // --------------------------------- 三种版本的可区分性
  const staleRandom = K.randomSequences({ variant: 'stale', stock: 1, seed: 'ch05-oversell', count: 40, maxSteps: 6 });
  const guardedRandom = K.randomSequences({ variant: 'guarded', stock: 1, seed: 'ch05-oversell', count: 40, maxSteps: 8 });
  check('缺陷版随机序列既撞到库存越界也撞到订单超卖', staleRandom.stockViolations > 0 && staleRandom.salesViolations > 0);
  check('修复版在同样种子下没有违规轨迹', guardedRandom.violatedTraces === 0, String(guardedRandom.violatedTraces));

  // --------------------------------- 回放：守卫被拦下的那一步
  const guardedReplay = K.replay({ variant: 'guarded', stock: 1, actions: DEMO });
  const guardedEnd = K.invariantsOf(guardedReplay.states[4], 1);
  check('修复版回放四步后库存为 0、订单 1 张', guardedReplay.states[4].stock === 0 && guardedEnd.orders === 1, guardedReplay.states[4].stock + '/' + guardedEnd.orders);
  check('修复版第四步被守卫拒绝而不是扣减', guardedReplay.steps[3].outcome === 'rejected', String(guardedReplay.steps[3].outcome));
  const clampReplay = K.replay({ variant: 'clamp', stock: 1, actions: DEMO });
  check('夹紧版回放四步后库存 0、订单 2 张', clampReplay.states[4].stock === 0 && K.invariantsOf(clampReplay.states[4], 1).orders === 2);
  check('夹紧版回放的库存不变量成立而订单不变量失败', (function () {
    const inv = K.invariantsOf(clampReplay.states[4], 1);
    return inv.stockOk && !inv.salesOk;
  })());
  const staleReplay = K.replay({ variant: 'stale', stock: 1, actions: DEMO });
  check('缺陷版回放四步后库存为 −1', staleReplay.states[4].stock === -1, String(staleReplay.states[4].stock));

  // --------------------------------- 回放里守卫不成立时不改状态
  const blocked = K.replay({ variant: 'guarded', stock: 1, actions: ['commitA'] });
  check('未读取就提交会被守卫挡住', blocked.blockedAt === 0 && blocked.states.length === 1);

  // --------------------------------- 系统探索：三种结果可区分
  const complete = K.explore({ variant: 'guarded', stock: 1, checkStock: true, checkSales: true, depthLimit: 12, stateLimit: 2000 });
  check('修复版系统探索返回 complete', complete.status === 'complete', complete.status);
  check('修复版系统探索没有违规', complete.violation === null);
  check('修复版探索访问到有限个状态', complete.stateCount > 0 && complete.stateCount < 100, String(complete.stateCount));

  const violation = K.explore({ variant: 'clamp', stock: 1, checkStock: true, checkSales: true, depthLimit: 12, stateLimit: 2000 });
  check('夹紧版系统探索返回 violation', violation.status === 'violation', violation.status);
  check('夹紧版反例的库存字段不是负数', Boolean(violation.violation) && violation.violation.stock >= 0, violation.violation ? String(violation.violation.stock) : '无');
  check('夹紧版反例的订单数超过初始库存', Boolean(violation.violation) && violation.violation.orders > violation.violation.initialStock);
  check('反例路径从初始状态开始并以违规状态结束', Boolean(violation.violation) && violation.violation.path[0].depth === 0 && violation.violation.path[violation.violation.path.length - 1].depth === violation.violation.depth);

  const depthCut = K.explore({ variant: 'clamp', stock: 1, checkStock: true, checkSales: true, depthLimit: 2, stateLimit: 2000 });
  check('深度上限不足时返回 depth-limit 而不是 complete', depthCut.status === 'depth-limit', depthCut.status);
  const budgetCut = K.explore({ variant: 'clamp', stock: 1, checkStock: true, checkSales: true, depthLimit: 12, stateLimit: 3 });
  check('状态预算耗尽时返回 state-limit 而不是 complete', budgetCut.status === 'state-limit', budgetCut.status);
  check('被截断的探索不报告违规', depthCut.violation === null && budgetCut.violation === null);

  // --------------------------------- 只查库存会放过夹紧实现
  const stockOnly = K.explore({ variant: 'clamp', stock: 1, checkStock: true, checkSales: false, depthLimit: 12, stateLimit: 2000 });
  check('只检查库存字段时夹紧版走完范围且未发现违规', stockOnly.status === 'complete' && stockOnly.violation === null, stockOnly.status);
  const salesOnly = K.explore({ variant: 'clamp', stock: 1, checkStock: false, checkSales: true, depthLimit: 12, stateLimit: 2000 });
  check('只检查订单不变量时夹紧版被发现', salesOnly.status === 'violation', salesOnly.status);

  // --------------------------------- 状态去重真的在生效
  const guardedStates = K.explore({ variant: 'guarded', stock: 1, checkStock: true, checkSales: true, depthLimit: 12, stateLimit: 2000 });
  check('探索报告了合并的重复边', guardedStates.duplicateEdges > 0, String(guardedStates.duplicateEdges));
  const keys = new Set();
  let dup = 0;
  const walk = [K.initialState(1)];
  const seen = new Map();
  while (walk.length) {
    const state = walk.shift();
    const k = K.keyOf(state);
    if (seen.has(k)) { dup += 1; continue; }
    seen.set(k, true);
    K.expand(state, 'guarded').forEach((edge) => walk.push(edge.state));
    keys.add(k);
  }
  check('同一状态键只计一次，状态数与探索结果一致', keys.size === guardedStates.stateCount, keys.size + ' vs ' + guardedStates.stateCount);

  // --------------------------------- 初始状态满足不变量
  const init = K.invariantsOf(K.initialState(1), 1);
  check('初始状态两条不变量都成立', init.stockOk && init.salesOk);
  check('初始库存为 0 时任何提交都建不出订单', (function () {
    const zero = K.replay({ variant: 'clamp', stock: 0, actions: ['readA', 'commitA'] });
    return K.invariantsOf(zero.states[zero.states.length - 1], 0).orders === 0;
  })());
};
