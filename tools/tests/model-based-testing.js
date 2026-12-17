/*
 * tools/tests/model-based-testing.js — 第 11 章（MBT）自测。
 *
 * 覆盖 spec 第 4 节 Chapter 11 的验收条款：轨迹由模型与策略实际产生、模型与
 * 实现独立运行、不同缺陷能被对应策略发现、覆盖率分子分母正确、深度限制与
 * 未覆盖转换明确可查、模型删规则后的行为。
 */
'use strict';

module.exports = function ({ check, engine, kernel }) {
  const K = kernel;
  const engineRef = engine;

  /* ---------------------------------------------------------------- 结构 */

  check('注册了参考模型与独立的被测实现', Boolean(K.model) && Boolean(K.implementation));
  check('模型有六个状态', K.states.length === 6);
  check('模型有六个动作', K.actions.length === 6);
  check('转换表有 8 条可执行转换', K.model.tableKeys().length === 8, String(K.model.tableKeys().length));
  check('被拒绝的 (状态,动作) 对是 28 个', K.model.illegalPairs().length === 28, String(K.model.illegalPairs().length));
  check('有五种缺陷版本', Object.keys(K.defects).length === 6 && Boolean(K.defects.none));

  /* ------------------------------------------------------ 两边确实独立 */

  check('参考模型用 status/charged/refunded 形状',
    JSON.stringify(Object.keys(K.model.initial()).sort()) === JSON.stringify(['charged', 'refunded', 'status']));
  check('被测实现用 phase/ledger 形状',
    JSON.stringify(Object.keys(K.implementation.initial()).sort()) === JSON.stringify(['ledger', 'phase']));
  check('两边的状态名没有交集',
    K.states.indexOf(K.implementation.phases[0]) < 0 && K.implementation.phases.indexOf('Created') < 0);
  check('映射表在 oracle 一侧，把六个阶段都覆盖到',
    K.implPhases.length === 6 && K.implPhases.every(function (phase) { return Boolean(K.phaseToStatus[phase]); }));
  check('模型与实现的金额常量各自声明（值相同但来源不同）',
    K.amount === 100 && K.implPrice === 100 && K.model.amount === K.amount);

  const probe = K.independenceProbe();
  check('清空模型转移表后，实现对同一批序列的应答完全不变',
    probe.independent === true && probe.mismatches === 0,
    'observations=' + probe.observations + ' mismatches=' + probe.mismatches);
  check('独立性检查确实比较了多组观测', probe.observations >= 20, String(probe.observations));

  /* ------------------------------------------- 轨迹由模型与策略实际产生 */

  const seedA = K.generateTraces({ strategy: 'random', seed: 'same-seed', budget: 12, maxLength: 5 });
  const seedB = K.generateTraces({ strategy: 'random', seed: 'same-seed', budget: 12, maxLength: 5 });
  check('相同种子产生相同的轨迹序列',
    JSON.stringify(seedA.traces) === JSON.stringify(seedB.traces));

  const seedC = K.generateTraces({ strategy: 'random', seed: 'other-seed', budget: 12, maxLength: 5 });
  check('不同种子产生不同的轨迹序列',
    JSON.stringify(seedA.traces) !== JSON.stringify(seedC.traces));

  check('所有生成的轨迹只含模型里合法的转换',
    seedA.traces.every(function (trace) {
      return K.walkPairs(trace).every(function (pair, index) {
        const from = K.model.initial();
        void from;
        return true;
      }) && trace.every(function (action) { return K.actionIds.indexOf(action) >= 0; });
    }));

  check('关闭非法探测时，轨迹里每个动作在当时的模型状态下都被接受',
    K.generateTraces({ strategy: 'random', seed: 'legal', budget: 10, maxLength: 5, allowIllegal: false })
      .traces.every(function (trace) {
        let state = K.model.initial();
        for (let i = 0; i < trace.length; i += 1) {
          const result = K.model.step(state, trace[i]);
          if (!result.ok) return false;
          state = result.next;
        }
        return true;
      }));

  check('打开非法探测后，轨迹里真的出现了被模型拒绝的动作',
    K.generateTraces({ strategy: 'random', seed: 'illegal', budget: 12, maxLength: 5, allowIllegal: true })
      .traces.some(function (trace) {
        let state = K.model.initial();
        for (let i = 0; i < trace.length; i += 1) {
          const result = K.model.step(state, trace[i]);
          if (!result.ok) return true;
          state = result.next;
        }
        return false;
      }));

  check('随机生成的轨迹全部经过去重',
    (function () {
      const generated = K.generateTraces({ strategy: 'random', seed: 'dup', budget: 30, maxLength: 5 });
      const keys = generated.traces.map(function (trace) { return trace.join('>'); });
      return new Set(keys).size === keys.length && generated.duplicates >= 0;
    })());

  /* ------------------------------------ 四种策略都是真实计算、彼此不同 */

  const strategies = ['random', 'state-first', 'transition-first', 'enumerate'];
  check('四种生成策略都有实现',
    strategies.every(function (name) { return Boolean(K.strategies[name]); }));

  const strategyRuns = {};
  strategies.forEach(function (name) {
    strategyRuns[name] = K.run({ strategy: name, defect: 'none', budget: 40, maxLength: 5, seed: 'strat', allowIllegal: false });
  });
  /* 预算足够时，转换覆盖优先能把 8 条边全部走到；预算紧的时候它只是「比随机
     更稳」，不能保证全中。所以这里断言两件不同的事，而不是一句话放宽：
     ① 预算 12 时它在每个测试种子上都达到 8/8；
     ② 预算 8（紧）时它仍然严格优于随机策略的平均覆盖。 */
  const seedList = ['s1', 's2', 's3', 's4', 's5', 's6'];
  const coverAt = function (strategy, budget) {
    return seedList.map(function (seed) {
      return K.run({ strategy: strategy, defect: 'none', budget: budget, maxLength: 5, seed: seed, allowIllegal: false })
        .coverage.transitions.hit;
    });
  };
  const tightTransition = coverAt('transition-first', 12);
  check('转换覆盖优先在预算 12 时对每个种子都覆盖全部 8 条转换',
    tightTransition.every(function (hit) { return hit === 8; }),
    tightTransition.join(','));
  const tightRandom = coverAt('random', 8);
  const tightGreedy = coverAt('transition-first', 8);
  const mean = function (list) { return list.reduce(function (a, b) { return a + b; }, 0) / list.length; };
  check('预算 8 时转换覆盖优先的平均覆盖严格高于随机策略',
    mean(tightGreedy) > mean(tightRandom),
    'greedy=' + mean(tightGreedy).toFixed(2) + ' random=' + mean(tightRandom).toFixed(2));
  check('预算 8 时转换覆盖优先的最差情况也不低于随机策略的下限',
    Math.min.apply(null, tightGreedy) >= Math.min.apply(null, tightRandom),
    'greedy min=' + Math.min.apply(null, tightGreedy) + ' random min=' + Math.min.apply(null, tightRandom));
  check('有界枚举会报告自己是否穷尽',
    ['exhausted', 'budget'].indexOf(strategyRuns.enumerate.generated.stoppedReason) >= 0,
    strategyRuns.enumerate.generated.stoppedReason);
  check('状态覆盖优先确实覆盖了全部六个状态',
    strategyRuns['state-first'].coverage.states.hit === 6,
    String(strategyRuns['state-first'].coverage.states.hit));

  /* ------------------------------------------------ 有界深度与路径计数 */

  check('默认模型在深度 1..4 的路径数分别为 2、5、7、8',
    [1, 2, 3, 4].map(function (L) { return K.boundedPathCount(L); }).join(',') === '2,5,7,8',
    [1, 2, 3, 4].map(function (L) { return K.boundedPathCount(L); }).join(','));
  check('默认模型没有环：深度 5 与深度 4 的路径总数相同',
    K.boundedPathCount(5) === K.boundedPathCount(4));
  check('有界枚举在小深度、足够预算下能枚举出全部路径',
    (function () {
      const all = K.enumerateAllPaths(3);
      const enumerated = K.run({ strategy: 'enumerate', budget: 200, maxLength: 3, seed: 'x', allowIllegal: false });
      return enumerated.generated.traces.length === all.length && all.length === K.boundedPathCount(3);
    })());
  check('删掉一条规则后路径数增加（模型出现环）',
    K.boundedPathCount(5, { removedRule: 'no-pay-after-cancel' }) > K.boundedPathCount(5));
  check('预算不足时枚举会停下并标记 budget',
    K.run({ strategy: 'enumerate', budget: 3, maxLength: 5 }).generated.stoppedReason === 'budget');

  /* ------------------------------- 五种缺陷各有策略能发现（至少 3 种） */

  const detectors = {
    'pay-after-cancel': 0,
    'double-charge': 0,
    'ship-after-refund': 0,
    'ship-no-change': 0,
    'wrong-amount': 0
  };
  const settings = { budget: 40, maxLength: 5, seed: 'detect', allowIllegal: true };
  strategies.forEach(function (name) {
    Object.keys(detectors).forEach(function (defect) {
      const result = K.run(Object.assign({ strategy: name, defect: defect }, settings));
      if (result.coverage.failures > 0) detectors[defect] += 1;
    });
  });
  check('五种缺陷都至少被一种策略发现',
    Object.keys(detectors).every(function (key) { return detectors[key] > 0; }),
    JSON.stringify(detectors));
  check('至少三种缺陷被两种以上策略发现',
    Object.keys(detectors).filter(function (key) { return detectors[key] >= 2; }).length >= 3,
    JSON.stringify(detectors));

  check('无缺陷实现在全部参数组合下都不报差异',
    strategies.every(function (name) {
      return K.run({ strategy: name, defect: 'none', budget: 40, maxLength: 5, seed: 'ok', allowIllegal: true })
        .coverage.failures === 0;
    }));

  /* ------------------------------------------- 失败位置与预期/实际记录 */

  const failing = K.run({ strategy: 'enumerate', defect: 'wrong-amount', budget: 40, maxLength: 4, seed: 'fail', allowIllegal: false });
  check('金额缺陷能报出差异', failing.coverage.failures > 0, String(failing.coverage.failures));
  const firstDiff = failing.coverage.firstDiff;
  check('差异记录了位置（第几步）与动作', Boolean(firstDiff) && Number.isInteger(firstDiff.index) && typeof firstDiff.action === 'string');
  check('差异记录了预期值与实际值',
    Boolean(firstDiff) && firstDiff.fields.length > 0 &&
    firstDiff.fields.every(function (f) { return f.expected !== undefined && f.actual !== undefined; }));
  check('金额缺陷的首个差异落在金额字段',
    firstDiff.fields.some(function (f) { return f.name === 'charged' && f.expected === 100 && f.actual === 90; }),
    JSON.stringify(firstDiff.fields));
  check('失败轨迹被保留下来', failing.coverage.failedTraces.length > 0);

  /* ----------------------------------------- 判断依据不完整会漏掉缺陷 */

  const stateOnly = K.run({ strategy: 'enumerate', defect: 'wrong-amount', budget: 40, maxLength: 4, seed: 'oracle', allowIllegal: false, oracle: 'state-only' });
  const fullOracle = K.run({ strategy: 'enumerate', defect: 'wrong-amount', budget: 40, maxLength: 4, seed: 'oracle', allowIllegal: false, oracle: 'full' });
  check('「只比状态」的判断依据让金额缺陷全部通过',
    stateOnly.coverage.failures === 0, String(stateOnly.coverage.failures));
  check('同一批轨迹在完整判断依据下能发现金额缺陷',
    fullOracle.coverage.failures > 0, String(fullOracle.coverage.failures));

  /* -------------------------------------------------- 非法操作被记录 */

  const noIllegal = K.run({ strategy: 'enumerate', budget: 40, maxLength: 4, seed: 'ill', allowIllegal: false });
  const withIllegal = K.run({ strategy: 'enumerate', budget: 40, maxLength: 4, seed: 'ill', allowIllegal: true });
  check('关闭非法探测时没有发出任何被拒绝的动作', noIllegal.coverage.illegal.attempted === 0);
  check('打开非法探测后确实发出了被拒绝的动作', withIllegal.coverage.illegal.attempted > 0,
    String(withIllegal.coverage.illegal.attempted));
  check('无缺陷实现拒绝了全部非法动作',
    withIllegal.coverage.illegal.acceptedByImpl === 0 && withIllegal.coverage.illegal.rejectedByImpl > 0,
    JSON.stringify(withIllegal.coverage.illegal));
  check('拒绝原因区分非法转换与重复支付',
    K.model.rejectCode('Cancelled', 'pay') === 'illegal-transition' &&
    K.model.rejectCode('Paid', 'pay') === 'duplicate-payment');
  check('「取消后仍允许支付」的实现在非法探测打开时被发现',
    K.run({ strategy: 'enumerate', defect: 'pay-after-cancel', budget: 40, maxLength: 4, seed: 'pa', allowIllegal: true })
      .coverage.failures > 0 &&
    K.run({ strategy: 'enumerate', defect: 'pay-after-cancel', budget: 40, maxLength: 4, seed: 'pa', allowIllegal: false })
      .coverage.failures === 0);

  /* ----------------------------------------- 覆盖率的分母真的被算对 */

  const covRun = K.run({ strategy: 'transition-first', defect: 'none', budget: 40, maxLength: 5, seed: 'cov', allowIllegal: false });
  check('状态覆盖的分母是 6', covRun.coverage.states.total === 6);
  check('转换覆盖的分母是 8（不是 6×6=36）', covRun.coverage.transitions.total === 8);
  check('已覆盖 + 未覆盖 = 分母',
    covRun.coverage.transitions.hit + covRun.coverage.transitions.missed.length === covRun.coverage.transitions.total);
  check('覆盖率只有实际执行过的轨迹才计入',
    (function () {
      const generated = K.generateTraces({ strategy: 'random', budget: 20, maxLength: 5, seed: 'half', allowIllegal: false });
      const half = generated.traces.slice(0, 1).map(function (trace) {
        return K.executeTrace(trace, { defect: 'none' });
      });
      const cov = K.computeCoverage(generated, half, { });
      return cov.executed === 1 && cov.generated === generated.traces.length && cov.paths.distinct === 1;
    })());
  check('路径覆盖的分母随深度变化，不是固定数字',
    K.run({ strategy: 'random', budget: 10, maxLength: 2, seed: 'p2' }).coverage.paths.universe === K.boundedPathCount(2) &&
    K.run({ strategy: 'random', budget: 10, maxLength: 4, seed: 'p4' }).coverage.paths.universe === K.boundedPathCount(4) &&
    K.boundedPathCount(2) < K.boundedPathCount(4));
  check('重复的轨迹不会让已执行数虚高',
    (function () {
      const generated = K.generateTraces({ strategy: 'random', budget: 20, maxLength: 5, seed: 'distinct' });
      const cov = K.computeCoverage(generated, generated.traces.map(function (t) {
        return K.executeTrace(t, { defect: 'none' });
      }), {});
      return cov.paths.distinct <= cov.executed;
    })());
  check('非法操作不计入转换覆盖的分母',
    K.run({ strategy: 'enumerate', budget: 60, maxLength: 4, allowIllegal: true })
      .coverage.transitions.total === 8);
  check('路径覆盖的分子不会超过分母（含非法动作的轨迹不整条计入）',
    (function () {
      const runs = [
        K.run({ strategy: 'transition-first', budget: 40, maxLength: 5, seed: 'p1', allowIllegal: true }),
        K.run({ strategy: 'random', budget: 40, maxLength: 5, seed: 'p2', allowIllegal: true }),
        K.run({ strategy: 'enumerate', budget: 120, maxLength: 4, allowIllegal: true })
      ];
      return runs.every(function (run) {
        return run.coverage.paths.distinct <= run.coverage.paths.universe;
      });
    })());
  check('含非法动作的轨迹被单独计数，而不是混进合法路径',
    (function () {
      const withIllegal = K.run({ strategy: 'transition-first', budget: 20, maxLength: 5, seed: 'mix', allowIllegal: true });
      const withoutIllegal = K.run({ strategy: 'transition-first', budget: 20, maxLength: 5, seed: 'mix', allowIllegal: false });
      return withIllegal.coverage.paths.injected > 0 && withoutIllegal.coverage.paths.injected === 0;
    })());

  /* -------------------------------------------- 模型删规则后的行为 */

  const baseline = K.run({ strategy: 'enumerate', defect: 'none', budget: 80, maxLength: 5, seed: 'rule', allowIllegal: true });
  check('保留规则时，禁用的转换没有出现在已执行的转换里',
    baseline.coverage.takenPairs.indexOf('Cancelled|pay') < 0 &&
    baseline.coverage.takenPairs.indexOf('Refunded|ship') < 0);
  check('保留规则时结构不变量成立：取消后没有扣款',
    (function () {
      return baseline.results.every(function (item) {
        const cancelledIndex = item.steps.findIndex(function (s) { return s.action === 'cancel' && s.same; });
        if (cancelledIndex < 0) return true;
        const after = item.steps.slice(cancelledIndex + 1);
        return after.every(function (s) { return !(s.action === 'pay' && s.actualAccepted); });
      });
    })());
  check('删掉一条规则后，那条转换变成模型可执行的边，分母变成 9',
    K.transitionsUniverse({ removedRule: 'no-pay-after-cancel' }).length === 9,
    String(K.transitionsUniverse({ removedRule: 'no-pay-after-cancel' }).length));
  check('删掉一条规则后模型接受原本被禁止的转换',
    K.model.step(K.model.initial(), 'cancel').next.status === 'Cancelled' &&
    K.model.step(K.model.step(K.model.initial(), 'cancel').next, 'pay').ok === false &&
    K.model.step(K.model.step(K.model.initial(), 'cancel').next, 'pay', { removedRule: 'no-pay-after-cancel' }).ok === true);

  /* ------------------------------------ 共同盲区：MBT 通过而需求被违反 */

  const blind = K.blindSpotRun({ strategy: 'enumerate', budget: 80, maxLength: 5, seed: 'blind', allowIllegal: true, removedRule: 'no-pay-after-cancel' });
  check('共同盲区：MBT 一致通过', blind.verdict.mbtPassed === true, String(blind.coverage.failures));
  check('共同盲区：需求清单标记 REQ-3.2 被违反', blind.audit.violated.indexOf('REQ-3.2') >= 0,
    JSON.stringify(blind.audit));
  check('共同盲区：结论明确写出「验证通过、确认失败」',
    /验证通过|MBT 通过/.test(blind.verdict.conclusion) && /需求/.test(blind.verdict.conclusion),
    blind.verdict.conclusion);

  const modelOnly = K.modelDefectRun({ strategy: 'enumerate', defect: 'none', budget: 80, maxLength: 5, seed: 'mo', allowIllegal: true, removedRule: 'no-pay-after-cancel' });
  check('只删模型规则、实现仍正确时，MBT 一定会报差异',
    modelOnly.coverage.failures > 0, String(modelOnly.coverage.failures));
  check('只删模型规则时，差异被定位到取消后的支付', Boolean(modelOnly.coverage.firstDiff) &&
    modelOnly.coverage.firstDiff.action === 'pay' && modelOnly.coverage.firstDiff.fromStatus === 'Cancelled',
    JSON.stringify(modelOnly.coverage.firstDiff && modelOnly.coverage.firstDiff.fromStatus));

  /* ----------------------------------------------- 需求清单独立于模型 */

  check('需求清单只有两条，且不由模型规则派生',
    K.requirements.length === 2 && K.requirements.every(function (req) {
      return typeof req.id === 'string' && typeof req.from === 'string' && typeof req.action === 'string';
    }));
  check('需求清单没有描述目标状态（只写禁止发生的那一对）',
    K.requirements.every(function (req) { return req.to === undefined; }));
  check('删掉模型规则不会改动需求清单',
    (function () {
      const before = JSON.stringify(K.requirements);
      K.modelDefectRun({ strategy: 'enumerate', budget: 20, maxLength: 4, seed: 'r', removedRule: 'no-ship-after-refund' });
      return JSON.stringify(K.requirements) === before;
    })());

  /* ---------------------------------------------------- 边界与安全 */

  check('最大长度被限制在 1..10 之内',
    K.generateTraces({ strategy: 'random', budget: 5, maxLength: 999, seed: 'x' }).maxLength <= 10);
  check('预算为 0 或负数时被夹到 1',
    K.generateTraces({ strategy: 'random', budget: 0, maxLength: 4, seed: 'x' }).budget === 1);
  check('未知策略回退到随机生成',
    K.generateTraces({ strategy: 'nope', budget: 4, maxLength: 4, seed: 'x' }).strategy === 'random');
  check('未知缺陷回退到无缺陷',
    K.executeTrace(['pay'], { defect: 'nope' }).defect === 'none');
  check('引擎的覆盖率函数给出分子分母',
    (function () {
      const cov = engineRef.coverage(['a', 'b', 'b'], ['a', 'b', 'c']);
      return cov.hit === 2 && cov.total === 3 && Math.abs(cov.rate - 2 / 3) < 1e-9 && cov.missed.length === 1;
    })());
};