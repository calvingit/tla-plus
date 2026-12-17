/*
 * tools/tests/ch03.js — 第 6 章自测：三条探索路径、status 三态区分、对称性规约。
 */
'use strict';

module.exports = function ({ FM, check, kernel }) {
  const K = kernel;

  // ------------------------------------------------------------- 结构
  check('内核有两种模型版本', Object.keys(K.variants).length === 2, Object.keys(K.variants).join(','));
  check('三种 status 都有界面文案', ['violation', 'complete', 'depth-limit', 'state-limit'].every((key) => K.statusInfo[key] && K.statusInfo[key].text));
  check('complete 与 limit 的文案互不相同', new Set(['violation', 'complete', 'depth-limit', 'state-limit'].map((key) => K.statusInfo[key].text)).size === 4);
  check('complete 标记为完成，两种 limit 都没有', K.statusInfo.complete.done === true && K.statusInfo['depth-limit'].done === false && K.statusInfo['state-limit'].done === false);

  // --------------------------------------------- BFS 真实探索后继
  const bug = K.explore({ variant: 'bug', customers: 2, stock: 1, depthLimit: 20, stateLimit: 4000 });
  check('两位顾客库存 1 的缺陷版发现反例', bug.status === 'violation', bug.status);
  check('缺陷版反例在第 4 步', Boolean(bug.violation) && bug.violation.depth === 4, bug.violation ? String(bug.violation.depth) : '无');
  check('缺陷版反例的库存为 −1', Boolean(bug.violation) && bug.violation.state.stock === -1);
  check('缺陷版已发现 9 个状态', bug.stateCount === 9, String(bug.stateCount));
  check('缺陷版合并了 3 条重复边', bug.duplicateEdges === 3, String(bug.duplicateEdges));
  check('反例路径从深度 0 到深度 4', Boolean(bug.violation) && bug.violation.path[0].depth === 0 && bug.violation.path[bug.violation.path.length - 1].depth === 4);

  const fixed = K.explore({ variant: 'fixed', customers: 2, stock: 1, depthLimit: 20, stateLimit: 4000 });
  check('修复版返回 complete', fixed.status === 'complete', fixed.status);
  check('修复版没有反例', fixed.violation === null);
  check('修复版走完 8 个状态', fixed.stateCount === 8, String(fixed.stateCount));

  check('两位顾客库存 2 时缺陷版也走完（一件库存才可能被卖两次）', K.explore({ variant: 'bug', customers: 2, stock: 2, depthLimit: 20, stateLimit: 4000 }).status === 'complete');
  check('三位顾客库存 1 时状态数多于两位', K.explore({ variant: 'bug', customers: 3, stock: 1, depthLimit: 20, stateLimit: 4000 }).stateCount > bug.stateCount);
  check('探索结果回传本次使用的深度与状态预算', bug.depthLimit === 20 && bug.stateLimit === 4000, bug.depthLimit + '/' + bug.stateLimit);

  // ------------------------------------- 三种结果严格可区分
  const depthCut = K.explore({ variant: 'fixed', customers: 3, stock: 3, depthLimit: 2, stateLimit: 4000 });
  check('深度截断返回 depth-limit', depthCut.status === 'depth-limit', depthCut.status);
  check('深度截断不是 complete', depthCut.status !== 'complete');
  check('深度截断没有报告反例', depthCut.violation === null);
  check('深度截断记录了 truncated.depth', Boolean(depthCut.truncated) && depthCut.truncated.depth === true, JSON.stringify(depthCut.truncated));
  const budgetCut = K.explore({ variant: 'fixed', customers: 3, stock: 3, depthLimit: 20, stateLimit: 4 });
  check('预算截断返回 state-limit', budgetCut.status === 'state-limit', budgetCut.status);
  check('预算截断访问的状态数等于预算', budgetCut.stateCount === 4, String(budgetCut.stateCount));
  check('预算截断不是 complete', budgetCut.status !== 'complete');
  check('三种结果互不相同', new Set([fixed.status, depthCut.status, budgetCut.status]).size === 3);

  // ------------------------------------- 顾客数与库存确实改变规模
  const one = K.explore({ variant: 'fixed', customers: 1, stock: 1, depthLimit: 20, stateLimit: 4000 });
  const three = K.explore({ variant: 'fixed', customers: 3, stock: 1, depthLimit: 20, stateLimit: 4000 });
  check('一位顾客时只有 3 个状态', one.stateCount === 3, String(one.stateCount));
  check('三位顾客的状态数多于两位', three.stateCount > fixed.stateCount, three.stateCount + ' vs ' + fixed.stateCount);
  check('一位顾客时缺陷版也不违规', one.status === 'complete');

  // ------------------------------------- 对称性规约真的减少状态数
  const plain = K.explore({ variant: 'bug', customers: 3, stock: 2, depthLimit: 20, stateLimit: 4000 });
  const sym = K.explore({ variant: 'bug', customers: 3, stock: 2, depthLimit: 20, stateLimit: 4000, symmetry: true });
  check('对称性规约减少了访问的状态数', sym.stateCount < plain.stateCount, sym.stateCount + ' vs ' + plain.stateCount);
  check('对称性规约不改变是否发现反例', (sym.status === 'violation') === (plain.status === 'violation'), sym.status + ' vs ' + plain.status);

  // ------------------------------------- 随机探索：可复现、不宣完成
  const r1 = K.randomExplore({ variant: 'bug', customers: 3, stock: 1, seed: 'ch06-explore', traces: 12, maxSteps: 8 });
  const r2 = K.randomExplore({ variant: 'bug', customers: 3, stock: 1, seed: 'ch06-explore', traces: 12, maxSteps: 8 });
  check('相同种子产生相同的轨迹统计', JSON.stringify(r1.logs) === JSON.stringify(r2.logs));
  check('相同种子产生相同的覆盖统计', r1.edgeCovered === r2.edgeCovered && r1.distinctStates === r2.distinctStates);
  check('随机探索从不宣称完成', r1.finished === false);
  check('随机探索记录已执行轨迹数', r1.completedTraces === 12, String(r1.completedTraces));
  check('随机探索的轨迹数不超过配置', r1.logs.length <= 12);
  check('随机探索统计的重复访问不为负', r1.repeatedVisits >= 0);
  check('随机探索给出未访问后继的计数', r1.unvisitedCount === Math.max(0, r1.edgeTotal - r1.edgeCovered));
  const r3 = K.randomExplore({ variant: 'bug', customers: 3, stock: 1, seed: '别的种子', traces: 12, maxSteps: 8 });
  check('不同种子产生不同轨迹', JSON.stringify(r1.logs) !== JSON.stringify(r3.logs));

  // ------------------------------------- 禁掉提交动作后状态空间退化
  const noCommit = K.explore({ variant: 'bug', customers: 2, stock: 1, depthLimit: 20, stateLimit: 4000, allowCommit: false });
  check('禁掉提交后没有反例', noCommit.status === 'complete', noCommit.status);
  check('禁掉提交后状态数变少', noCommit.stateCount < bug.stateCount, noCommit.stateCount + ' vs ' + bug.stateCount);

  // ------------------------------------- 手写轨迹只覆盖一条
  const hand = K.replay({ variant: 'bug', customers: 2, stock: 1, actions: K.handTrace });
  check('手写轨迹在缺陷版下走到库存 −1', hand.steps[hand.steps.length - 1].state.stock === -1);
  const handFixed = K.replay({ variant: 'fixed', customers: 3, stock: 2, actions: ['read0', 'read1', 'read2', 'commit0', 'commit1', 'commit2'] });
  check('修复版下手写轨迹不会走到负库存', handFixed.steps.every((step) => step.state.stock >= 0));
  check('修复版下手写轨迹有动作被守卫挡住或库存停在 0', handFixed.blockedAt >= 0 || handFixed.steps[handFixed.steps.length - 1].state.stock === 0);

  // ------------------------------------- 状态键去重的正确性
  const keys = new Set();
  bug.nodes.forEach((node) => keys.add(K.keyOf(node.state)));
  check('发现树里的状态键互不重复', keys.size === bug.nodes.length, keys.size + ' vs ' + bug.nodes.length);
  check('每个非根节点都有父节点', bug.nodes.filter((node) => node.id > 0).every((node) => node.parent >= 0));
  check('根节点的父指针是 −1', bug.nodes[0].parent === -1);
};
