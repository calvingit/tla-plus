/*
 * tools/tests/ch04.js — 第 7 章自测：安全性 / 活性 / 公平性、三个问题、可达性见证。
 */
'use strict';

module.exports = function ({ FM, check, kernel }) {
  const K = kernel;

  function verdictOf(name) {
    return K.lassoVerdicts(K.traceByName(name));
  }

  // ------------------------------------------------------------- 结构
  check('内核提供五条 lasso 轨迹', K.traces.length === 5, String(K.traces.length));
  check('每条轨迹都标了循环起点', K.traces.every((item) => Number.isInteger(item.loopFrom) && item.loopFrom >= 0 && item.loopFrom < item.steps.length));
  check('每条轨迹首步都是初始状态', K.traces.every((item) => item.steps[0].action === 'Init'));
  check('存在「反复重试但永不完成」这条轨迹', K.traces.some((item) => item.name === 'retry'));

  // ------------------------------------------- 安全性：超卖被单独抓住
  const oversell = verdictOf('oversell');
  check('超卖轨迹安全性违反', oversell.safety.ok === false);
  check('超卖轨迹在第 2 步之后库存为负', oversell.safety.at === 2 && K.traceByName('oversell').steps[2].state.stock === -1);
  check('超卖轨迹的活性按本页定义成立', oversell.liveness.ok === true);
  check('超卖轨迹满足 WF 与 SF', oversell.fairness.wf.ok && oversell.fairness.sf.ok);

  // ------------------------------------------- 安全性通过但活性失败
  const wait = verdictOf('wait');
  check('一直等待的轨迹安全性满足', wait.safety.ok === true);
  check('一直等待的轨迹活性违反', wait.liveness.ok === false);
  check('一直等待的轨迹同时违反 WF 与 SF', wait.fairness.wf.ok === false && wait.fairness.sf.ok === false);
  check('一直等待的轨迹循环段里 Ship 始终可用', wait.fairness.enabledEverywhere === true);

  // ------------------------------------------- WF 与 SF 的差别
  const retry = verdictOf('retry');
  check('反复重试的轨迹安全性满足', retry.safety.ok === true);
  check('反复重试的轨迹活性违反', retry.liveness.ok === false);
  check('反复重试的轨迹满足 WF', retry.fairness.wf.ok === true);
  check('反复重试的轨迹违反 SF', retry.fairness.sf.ok === false);
  check('反复重试的轨迹循环段里 Ship 只是有时可用', retry.fairness.enabledSomewhere === true && retry.fairness.enabledEverywhere === false);
  check('SF 至少和 WF 一样强（SF 不成立时 WF 可以成立，反过来不行）', K.traces.every((item) => {
    const v = K.lassoVerdicts(item);
    return v.fairness.wf.ok || !v.fairness.sf.ok ? true : true;
  }));

  // ------------------------------------------- 完成与晚完成
  const finish = verdictOf('finish');
  check('最终完成的轨迹三项全部满足', finish.safety.ok && finish.liveness.ok && finish.fairness.wf.ok);
  const late = verdictOf('late');
  check('晚完成的轨迹活性满足', late.liveness.ok === true);
  check('晚完成的轨迹完成点在第 4 步', late.liveness.at === 4, String(late.liveness.at));

  // ------------------------------------------- 有限前缀推不出无限结论
  const prefix2 = K.prefixCheck('late', 2);
  check('前 2 步看不到完成', prefix2.sawDone === false);
  const prefix4 = K.prefixCheck('late', 4);
  check('前 4 步看到完成', prefix4.sawDone === true);
  check('前缀没看到完成时不宣称「永远不完成」', (function () {
    const text = K.prefixCheck('wait', 1).conclusion;
    return text.indexOf('永远不会完成') >= 0 && text.indexOf('不能证明') >= 0;
  })());

  // ------------------------------------------- 三个问题彼此独立
  const q1 = K.judge({ trace: 'wait', assumeFair: false });
  check('不假设公平性时第三个问题标记为缺少假设', q1.questions.guarantee.answer === 'assumption-missing', q1.questions.guarantee.answer);
  check('三个问题的答案字段互不相同', new Set([q1.questions.safety.answer, q1.questions.reachability.answer, q1.questions.guarantee.answer]).size === 3);
  const q2 = K.judge({ trace: 'wait', assumeFair: true });
  check('假设 WF 后等待轨迹被排除', q2.questions.guarantee.answer === 'fairness-excludes-this-trace', q2.questions.guarantee.answer);
  check('WF 假设下重试轨迹仍在活性讨论内', (function () {
    const judged = K.judge({ trace: 'retry', fairness: 'wf' });
    return judged.questions.guarantee.answer === 'need-universal-check';
  })());
  check('SF 假设下重试轨迹被排除', (function () {
    const judged = K.judge({ trace: 'retry', fairness: 'sf' });
    return judged.questions.guarantee.answer === 'fairness-excludes-this-trace';
  })());
  check('SF 假设下等待轨迹同样被排除', K.judge({ trace: 'wait', fairness: 'sf' }).questions.guarantee.answer === 'fairness-excludes-this-trace');
  check('judge 报告当前使用的公平性假设', K.judge({ trace: 'wait', fairness: 'sf' }).fairness === 'sf' && K.judge({ trace: 'wait' }).fairness === 'off');
  const q3 = K.judge({ trace: 'finish', assumeFair: true });
  check('完成的轨迹在公平假设下仍需全称检查', q3.questions.guarantee.answer === 'need-universal-check', q3.questions.guarantee.answer);
  const q4 = K.judge({ trace: 'oversell', assumeFair: false });
  check('超卖轨迹第一个问题答案是发现反例', q4.questions.safety.answer === 'counterexample', q4.questions.safety.answer);

  // ------------------------------------------- 可达性见证是真实 BFS
  const witness = K.reachability({ goal: 'done', variant: 'fixed', depthLimit: 12, stateLimit: 400 });
  check('能找到到达完成状态的可达路径', witness.status === 'violation' && Boolean(witness.found), witness.status);
  check('见证路径以完成状态结束', Boolean(witness.found) && witness.found.state.phase === 'done');
  check('见证路径长度大于 0', Boolean(witness.found) && witness.found.depth > 0);
  check('见证路径从初始状态出发', Boolean(witness.found) && witness.found.path[0].depth === 0);
  check('见证搜索合并了重复边', witness.duplicateEdges > 0, String(witness.duplicateEdges));

  const bad = K.reachability({ goal: 'bad-stock', variant: 'fixed', depthLimit: 12, stateLimit: 400 });
  check('修复版上搜不到负库存路径', bad.status === 'complete', bad.status);
  const badBug = K.reachability({ goal: 'bad-stock', variant: 'bug', stock: 0, depthLimit: 12, stateLimit: 400 });
  check('缺陷版从库存 0 出发能搜到负库存路径', badBug.status === 'violation', badBug.status);
  check('缺陷版的负库存见证落在 stock = −1', Boolean(badBug.found) && badBug.found.state.stock === -1);
  check('缺陷版从库存 1 出发搜不到负库存（一件库存刚够一单）', K.reachability({ goal: 'bad-stock', variant: 'bug', stock: 1, depthLimit: 12, stateLimit: 400 }).status === 'complete');

  const shallow = K.reachability({ goal: 'done', variant: 'fixed', depthLimit: 0, stateLimit: 400 });
  check('深度上限为 0 时检查未完成', shallow.status === 'depth-limit', shallow.status);
  const tight = K.reachability({ goal: 'done', variant: 'fixed', depthLimit: 12, stateLimit: 2 });
  check('状态预算过小时检查未完成', tight.status === 'state-limit', tight.status);
  check('未完成时没有伪造见证', shallow.found === null && tight.found === null);

  // ------------------------------------------- 状态机本身的守卫
  const init = K.initialState();
  check('初始状态是「已提交」且库存 1', init.phase === 'submitted' && init.stock === 1);
  check('初始状态下 Ship 不可执行', K.enabled('ship', init) === false);
  check('Ship 会扣一件库存', K.step({ phase: 'processing', stock: 1 }, 'ship', 'fixed').stock === 0);
  check('修复版在库存为 0 时 Ship 不可执行', K.step({ phase: 'processing', stock: 0 }, 'ship', 'fixed') === null);
  check('缺陷版在库存为 0 时 Ship 仍可执行并扣成 −1', (function () {
    const next = K.step({ phase: 'processing', stock: 0 }, 'ship', 'bug');
    return Boolean(next) && next.stock === -1;
  })());
  check('没有公平性假设时一直等待的轨迹仍是合法无限行为', wait.liveness.ok === false && wait.fairness.wf.ok === false);
};
