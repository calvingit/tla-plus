(() => {
  window.FM = window.FM || { chapters: [] };
  const FM = window.FM;
  if (!FM.labKernels) FM.labKernels = {};

  /* ------------------------------------------------------------------------
     第 11 章 kernel：订单状态机的基于模型测试（MBT）。纯函数，不碰 DOM。

     独立性约定——本章验收项，tools/tests/model-based-testing.js 会机械检查：
     1. 参考模型 model 用「转换表 + 命名禁止规则」表达业务，判定靠查表；
        被测实现 implementation 用「按动作分派的 if 分支 + 账目数组」表达，
        判定靠在分支里逐条判断。两者不共用任何转移函数或转移数据。
     2. 金额常量各自声明（模型 AMOUNT、实现 PRICE），都来自需求文本，
        不是从对方代码里读来的。
     3. 两边状态形状不同（status/charged/refunded 与 phase/ledger），
        比较必须经过判断依据里的显式映射表，映射写在 oracle 一侧。
     4. independenceProbe 会真的把模型的转移依据清空，再检查实现对同一批
        序列的观测结果是否逐一不变。
     ------------------------------------------------------------------------ */

  const AMOUNT = 100;                 // 订单金额，需求规定
  const STATES = ['Created', 'Paid', 'Shipped', 'Completed', 'Cancelled', 'Refunded'];
  const STATE_LABELS = {
    Created: '已创建', Paid: '已支付', Shipped: '已发货',
    Completed: '已完成', Cancelled: '已取消', Refunded: '已退款'
  };

  const ACTIONS = [
    { id: 'pay', label: '支付', note: '首次支付，从已创建出发' },
    { id: 'cancel', label: '取消', note: '取消订单；已支付时一并退款' },
    { id: 'ship', label: '发货', note: '仓库出库' },
    { id: 'confirm', label: '确认收货', note: '买家确认收到' },
    { id: 'refund', label: '退款', note: '把已收金额退回' },
    { id: 'payAgain', label: '重复支付', note: '客户端超时重试发出的第二次支付' }
  ];
  const ACTION_IDS = ACTIONS.map(function (item) { return item.id; });
  const ACTION_LABELS = {};
  ACTIONS.forEach(function (item) { ACTION_LABELS[item.id] = item.label; });

  /* 转换表：键是「起始状态|动作」，值是目标状态与资金效果。表里没有的键
     一律拒绝，拒绝原因由 rejectCode 给出。这是模型侧唯一的转移依据。 */
  const TRANSITIONS = {
    'Created|pay': { to: 'Paid', charge: true },
    'Created|cancel': { to: 'Cancelled' },
    'Paid|ship': { to: 'Shipped' },
    'Paid|cancel': { to: 'Cancelled', refund: true },
    'Paid|refund': { to: 'Refunded', refund: true },
    'Shipped|confirm': { to: 'Completed' },
    'Shipped|refund': { to: 'Refunded', refund: true },
    'Completed|refund': { to: 'Refunded', refund: true }
  };

  /* 命名禁止规则：每条对应需求文档里的一句话。规则在场时，它禁止的那条边
     不在表里；一旦从模型里删掉某条，被它禁止的转换就按 rule.to 发生。这是
     「模型漏了一条业务规则」实验的入口，也是 Verification 与 Validation 的分界。 */
  const RULES = [
    {
      id: 'no-pay-after-cancel', requirement: 'REQ-3.2',
      from: 'Cancelled', action: 'pay', to: 'Paid', charge: true,
      why: '订单一旦取消就不能再支付'
    },
    {
      id: 'no-ship-after-refund', requirement: 'REQ-3.5',
      from: 'Refunded', action: 'ship', to: 'Shipped',
      why: '退款完成的订单不允许再发货'
    }
  ];

  /* 需求清单：只写「哪一对（状态，动作）在任何情况下都不许发生」。它由需求
     文本独立维护，删模型规则不会改动它——这是 validation 的参照点。 */
  const REQUIREMENTS = [
    { id: 'REQ-3.2', from: 'Cancelled', action: 'pay', why: '取消后的订单不得再发起支付' },
    { id: 'REQ-3.5', from: 'Refunded', action: 'ship', why: '已退款订单不得发货' }
  ];

  function cloneState(state) {
    return { status: state.status, charged: state.charged, refunded: state.refunded };
  }

  /* 拒绝原因由「状态 + 动作」决定，不由查表决定：支付类动作在已经收过钱的
     状态上重来一次属于重复支付；其余一律是非法转换。 */
  function rejectCode(status, action) {
    const paying = action === 'pay' || action === 'payAgain';
    if (paying && (status === 'Paid' || status === 'Shipped' || status === 'Completed')) {
      return 'duplicate-payment';
    }
    return 'illegal-transition';
  }

  function applyEntry(state, entry) {
    const next = { status: entry.to, charged: state.charged, refunded: state.refunded };
    if (entry.charge) next.charged = state.charged + AMOUNT;
    if (entry.refund) next.refunded = next.charged;
    return next;
  }

  function removedRuleId(patch) {
    return patch && patch.removedRule ? patch.removedRule : null;
  }

  const model = {
    states: STATES,
    stateLabels: STATE_LABELS,
    actions: ACTIONS,
    actionIds: ACTION_IDS,
    transitions: TRANSITIONS,
    rules: RULES,
    amount: AMOUNT,

    initial() {
      return { status: 'Created', charged: 0, refunded: 0 };
    },

    /** 查表；表里没有再看「被删掉的规则」是否把这条边打开。 */
    step(state, action, patch) {
      const removed = removedRuleId(patch);
      const entry = model.transitions[state.status + '|' + action];
      if (entry) return { ok: true, code: null, next: applyEntry(state, entry) };

      for (let i = 0; i < model.rules.length; i += 1) {
        const rule = model.rules[i];
        if (rule.id === removed && rule.from === state.status && rule.action === action) {
          return { ok: true, code: null, next: applyEntry(state, rule), viaRule: rule.id };
        }
      }
      return { ok: false, code: rejectCode(state.status, action), next: cloneState(state) };
    },

    legalActions(state, patch) {
      return ACTION_IDS.filter(function (action) { return model.step(state, action, patch).ok; });
    },

    tableKeys() {
      return Object.keys(model.transitions).sort();
    },

    /** 被当前模型（含 patch）拒绝的 (状态,动作) 对：非法操作覆盖的分母。 */
    illegalPairs(patch) {
      const removed = removedRuleId(patch);
      const list = [];
      STATES.forEach(function (status) {
        ACTION_IDS.forEach(function (action) {
          const pair = status + '|' + action;
          if (model.transitions[pair]) return;
          const opened = model.rules.some(function (rule) {
            return rule.id === removed && rule.from === status && rule.action === action;
          });
          if (!opened) list.push(pair);
        });
      });
      return list.sort();
    },

    rejectCode: rejectCode,
    cloneState: cloneState
  };


  /* ------------------------------------------------------------------------
     被测实现：另写一套。它用自己的阶段名（new / authorized / inTransit /
     done / void / reversed），用自己的账目数组记流水，用 if 分支判断能不能
     做；不认识上面的 TRANSITIONS、RULES、AMOUNT。
     ------------------------------------------------------------------------ */

  const PRICE = 100;                  // 实现里独立声明的单价，同样来自需求

  const IMPL_PHASES = ['new', 'authorized', 'inTransit', 'done', 'void', 'reversed'];

  const DEFECTS = {
    none: { label: '无缺陷', note: '实现与需求一致' },
    'pay-after-cancel': { label: '取消后仍允许支付', note: '已取消订单能重新扣款' },
    'double-charge': { label: '重复支付导致重复扣款', note: '第二次支付被接受，多记一笔流水' },
    'ship-after-refund': { label: '退款后仍可发货', note: '已退款订单还能出库' },
    'ship-no-change': { label: '发货成功却未改状态', note: '流水记了出库，阶段仍停在上一个' },
    'wrong-amount': { label: '状态正确但金额错误', note: '扣款 90，状态转换全部正确' }
  };

  function implInitial() {
    return { phase: 'new', ledger: [] };
  }

  function sumLedger(ledger, kind) {
    let total = 0;
    for (let i = 0; i < ledger.length; i += 1) {
      if (ledger[i].kind === kind) total += ledger[i].amount;
    }
    return total;
  }

  function chargeAmount(defect) {
    return defect === 'wrong-amount' ? 90 : PRICE;
  }

  /* 一个动作一个分支，分支里逐条判断阶段。写法与上面的查表刻意不同。 */
  function implStep(state, action, defect) {
    const mode = defect || 'none';
    const phase = state.phase;
    const ledger = state.ledger.map(function (item) {
      return { kind: item.kind, amount: item.amount };
    });

    function commit(nextPhase, extra) {
      if (extra) ledger.push(extra);
      return { ok: true, code: null, obs: { phase: nextPhase, ledger: ledger } };
    }
    function refuse(code) {
      return { ok: false, code: code, obs: { phase: phase, ledger: ledger } };
    }

    if (action === 'pay' || action === 'payAgain') {
      if (phase === 'new' && action === 'pay') {
        return commit('authorized', { kind: 'charge', amount: chargeAmount(mode) });
      }
      if (mode === 'pay-after-cancel' && phase === 'void' && action === 'pay') {
        return commit('authorized', { kind: 'charge', amount: chargeAmount(mode) });
      }
      if (phase === 'authorized' || phase === 'inTransit' || phase === 'done') {
        if (mode === 'double-charge') {
          ledger.push({ kind: 'charge', amount: chargeAmount(mode) });
          return { ok: true, code: null, obs: { phase: phase, ledger: ledger } };
        }
        return refuse('duplicate-payment');
      }
      return refuse('illegal-transition');
    }

    if (action === 'cancel') {
      if (phase === 'new') return commit('void');
      if (phase === 'authorized') {
        // 只退「已收但还没退」的那部分：重复退款会把退款额堆到超过实收。
        const back = sumLedger(ledger, 'charge') - sumLedger(ledger, 'refund');
        return commit('void', back > 0 ? { kind: 'refund', amount: back } : null);
      }
      return refuse('illegal-transition');
    }

    if (action === 'ship') {
      if (phase === 'authorized') {
        if (mode === 'ship-no-change') {
          ledger.push({ kind: 'shipment', amount: 0 });
          return { ok: true, code: null, obs: { phase: phase, ledger: ledger } };
        }
        return commit('inTransit');
      }
      if (mode === 'ship-after-refund' && phase === 'reversed') {
        return commit('inTransit');
      }
      return refuse('illegal-transition');
    }

    if (action === 'confirm') {
      if (phase === 'inTransit') return commit('done');
      return refuse('illegal-transition');
    }

    if (action === 'refund') {
      if (phase === 'authorized' || phase === 'inTransit' || phase === 'done') {
        const back = sumLedger(ledger, 'charge') - sumLedger(ledger, 'refund');
        return commit('reversed', back > 0 ? { kind: 'refund', amount: back } : null);
      }
      return refuse('illegal-transition');
    }

    return refuse('unknown-action');
  }

  const implementation = {
    phases: IMPL_PHASES,
    price: PRICE,
    defects: DEFECTS,
    initial: implInitial,
    step: implStep
  };


  /* ------------------------------------------------------------------------
     判断依据（Oracle）：把被测实现的观测映射成模型的状态形状，再逐字段比较。
     映射表写在 oracle 这一侧——这是「两边确实是两个东西」的可检查证据。
     ------------------------------------------------------------------------ */

  const PHASE_TO_STATUS = {
    new: 'Created', authorized: 'Paid', inTransit: 'Shipped',
    done: 'Completed', void: 'Cancelled', reversed: 'Refunded'
  };

  const ORACLE_MODES = {
    'state-only': { label: '只比状态与接受/拒绝', note: '不看金额：金额算错也会被判为一致' },
    full: { label: '状态 + 金额', note: '同时比较已收金额与已退金额' }
  };

  function implToModel(implState) {
    return {
      status: PHASE_TO_STATUS[implState.phase],
      charged: sumLedger(implState.ledger, 'charge'),
      refunded: sumLedger(implState.ledger, 'refund')
    };
  }

  function field(name, label, expected, actual) {
    return { name: name, label: label, expected: expected, actual: actual, same: expected === actual };
  }

  function compare(expected, actual, mode) {
    const fields = [field('accepted', '接受/拒绝',
      expected.ok ? '接受' : '拒绝', actual.ok ? '接受' : '拒绝')];

    if (expected.ok && actual.ok) {
      fields.push(field('status', '状态', expected.state.status, actual.state.status));
      if (mode === 'full') {
        fields.push(field('charged', '已收金额', expected.state.charged, actual.state.charged));
        fields.push(field('refunded', '已退金额', expected.state.refunded, actual.state.refunded));
      }
    } else if (!expected.ok && !actual.ok) {
      fields.push(field('rejectCode', '拒绝原因', expected.code, actual.code));
    }
    const diff = fields.filter(function (item) { return !item.same; });
    return { same: diff.length === 0, fields: fields, diff: diff };
  }


  /* ------------------------------------------------------------------------
     轨迹生成器（Trace Generator）：四种策略，全部从参考模型取动作。

     随机性一律走 FM.engine.rng(seed)。allowIllegal 打开时，奇数步被确定性地
     换成「当前状态下模型拒绝的动作」，这样非法分支真的会被执行到，而不是靠
     运气；状态/转换覆盖优先则每步挑「已访问次数最少」的那个候选。
     ------------------------------------------------------------------------ */

  const STRATEGIES = {
    random: { label: '随机生成', note: '每步从当前状态的合法动作里等概率抽一个' },
    'state-first': { label: '状态覆盖优先', note: '每步优先走「会到达访问次数最少的状态」的动作' },
    'transition-first': { label: '转换覆盖优先', note: '每步优先走「被执行次数最少的 (状态,动作)」' },
    enumerate: { label: '指定深度内有界枚举', note: '按长度递增 DFS 枚举全部合法路径，直到预算用尽' }
  };

  function clampInt(value, min, max, fallback) {
    const number = Math.round(Number(value));
    if (!Number.isFinite(number)) return fallback;
    return Math.max(min, Math.min(max, number));
  }

  function probeState(status) {
    return { status: status, charged: 0, refunded: 0 };
  }

  /* 从某个状态出发、长度恰为 remaining 的合法路径条数，按状态记忆化。 */
  function countPathsFrom(status, remaining, patch, memo) {
    if (remaining === 0) return 1;
    const key = status + '|' + remaining;
    if (memo.has(key)) return memo.get(key);
    let total = 0;
    const base = probeState(status);
    const actions = model.legalActions(base, patch);
    for (let i = 0; i < actions.length; i += 1) {
      const next = model.step(base, actions[i], patch);
      total += countPathsFrom(next.next.status, remaining - 1, patch, memo);
    }
    memo.set(key, total);
    return total;
  }

  /** 深度恰为 maxLength 的合法路径数：路径覆盖的分母（指定深度内）。 */
  function exactPathCount(maxLength, patch) {
    return countPathsFrom('Created', Math.max(1, maxLength), patch, new Map());
  }

  /** 长度 1..maxLength 的合法路径总数：有界 DFS 的上界，随深度增长。 */
  function boundedPathCount(maxLength, patch) {
    const memo = new Map();
    let total = 0;
    for (let length = 1; length <= Math.max(1, maxLength); length += 1) {
      total += countPathsFrom('Created', length, patch, memo);
    }
    return total;
  }

  /** 枚举长度 1..maxLength 的全部合法路径，只在小深度下用于核对分母。 */
  function enumerateAllPaths(maxLength, patch) {
    const out = [];
    function walk(state, prefix) {
      if (prefix.length >= maxLength) return;
      const actions = model.legalActions(state, patch);
      for (let i = 0; i < actions.length; i += 1) {
        const next = model.step(state, actions[i], patch);
        const path = prefix.concat([actions[i]]);
        out.push(path);
        walk(next.next, path);
      }
    }
    walk(model.initial(), []);
    return out;
  }

  function generateTraces(options) {
    const opts = options || {};
    const strategy = STRATEGIES[opts.strategy] ? opts.strategy : 'random';
    const maxLength = clampInt(opts.maxLength, 1, 10, 4);
    const budget = clampInt(opts.budget, 1, 200, 12);
    const allowIllegal = Boolean(opts.allowIllegal);
    const patch = opts.patch || null;
    const rnd = FM.engine.rng(opts.seed == null ? 'mbt' : opts.seed);

    const traces = [];
    const stateVisits = new Map();
    const transitionVisits = new Map();
    let attempts = 0;
    let duplicates = 0;

    /* 有界枚举一次性展开大量路径，用它统计访问次数；其余三种策略在
       randomWalk 里边走边记。 */
    function noteTrace(trace) {
      let state = model.initial();
      stateVisits.set(state.status, (stateVisits.get(state.status) || 0) + 1);
      for (let i = 0; i < trace.length; i += 1) {
        const key = state.status + '|' + trace[i];
        transitionVisits.set(key, (transitionVisits.get(key) || 0) + 1);
        const result = model.step(state, trace[i], patch);
        if (result.ok) {
          state = result.next;
          stateVisits.set(state.status, (stateVisits.get(state.status) || 0) + 1);
        }
      }
    }

    function legalFor(state) {
      return model.legalActions(state, patch);
    }

    function illegalFor(state) {
      return ACTION_IDS.filter(function (action) {
        return !model.step(state, action, patch).ok;
      });
    }

    function lowestScore(list, scoreOf) {
      let best = [];
      let bestScore = Infinity;
      for (let i = 0; i < list.length; i += 1) {
        const score = scoreOf(list[i]);
        if (score < bestScore) { bestScore = score; best = [list[i]]; }
        else if (score === bestScore) best.push(list[i]);
      }
      return best;
    }

    function chooseAction(state, step) {
      if (allowIllegal && step % 2 === 1) {
        const bad = illegalFor(state);
        if (bad.length) return rnd.pick(bad);
      }
      const legal = legalFor(state);
      if (!legal.length) {
        const bad = allowIllegal ? illegalFor(state) : [];
        return bad.length ? rnd.pick(bad) : null;
      }
      if (strategy === 'state-first') {
        return rnd.pick(lowestScore(legal, function (action) {
          return stateVisits.get(model.step(state, action, patch).next.status) || 0;
        }));
      }
      if (strategy === 'transition-first') {
        return rnd.pick(lowestScore(legal, function (action) {
          return transitionVisits.get(state.status + '|' + action) || 0;
        }));
      }
      return rnd.pick(legal);
    }

    function randomWalk() {
      let state = model.initial();
      const trace = [];
      for (let step = 0; step < maxLength; step += 1) {
        const action = chooseAction(state, step);
        if (!action) break;
        trace.push(action);
        const result = model.step(state, action, patch);
        /* 计数边走边记：覆盖优先的「优先」必须基于走到这一步之前已经走过多少。
           只在新轨迹被整条接受时才记账，生成器会卡在同一条贪心路径上。 */
        const pair = state.status + '|' + action;
        transitionVisits.set(pair, (transitionVisits.get(pair) || 0) + 1);
        if (result.ok) {
          state = result.next;
          stateVisits.set(state.status, (stateVisits.get(state.status) || 0) + 1);
        }
      }
      return trace;
    }

    if (strategy === 'enumerate') {
      const seen = new Set();
      function walk(state, prefix) {
        if (traces.length >= budget || prefix.length >= maxLength) return;
        const choices = allowIllegal ? ACTION_IDS.slice() : model.legalActions(state, patch);
        for (let i = 0; i < choices.length; i += 1) {
          if (traces.length >= budget) return;
          const action = choices[i];
          const path = prefix.concat([action]);
          const key = path.join('>');
          if (!seen.has(key)) {
            seen.add(key);
            traces.push(path);
            noteTrace(path);
          }
          const result = model.step(state, action, patch);
          if (result.ok) walk(result.next, path);
        }
      }
      walk(model.initial(), []);
      return {
        strategy: strategy, traces: traces, budget: budget, maxLength: maxLength,
        allowIllegal: allowIllegal, seed: opts.seed == null ? null : opts.seed, seedUsed: false,
        attempts: traces.length, duplicates: 0,
        exactPaths: exactPathCount(maxLength, patch),
        boundedPaths: boundedPathCount(maxLength, patch),
        stoppedReason: traces.length >= budget ? 'budget' : 'exhausted'
      };
    }

    const seenRandom = new Set();
    for (let index = 0; index < budget; index += 1) {
      attempts += 1;
      const trace = randomWalk();
      if (!trace.length) continue;
      const key = trace.join('>');
      if (seenRandom.has(key)) { duplicates += 1; continue; }
      seenRandom.add(key);
      traces.push(trace);
    }

    return {
      strategy: strategy, traces: traces, budget: budget, maxLength: maxLength,
      allowIllegal: allowIllegal, seed: opts.seed == null ? null : opts.seed, seedUsed: true,
      attempts: attempts, duplicates: duplicates,
      exactPaths: exactPathCount(maxLength, patch),
      boundedPaths: boundedPathCount(maxLength, patch),
      stoppedReason: 'budget'
    };
  }


  /* ------------------------------------------------------------------------
     测试驱动器（Test Driver）：把轨迹逐动作发给实现，同时让参考模型走同一条
     轨迹，在每个位置比较两者。失败位置与预期/实际都原样留下。
     ------------------------------------------------------------------------ */

  function executeTrace(trace, options) {
    const opts = options || {};
    const defect = DEFECTS[opts.defect] ? opts.defect : 'none';
    const oracleMode = ORACLE_MODES[opts.oracle] ? opts.oracle : 'full';
    const patch = opts.patch || null;

    let modelState = model.initial();
    let implState = implementation.initial();
    const steps = [];
    let firstDiff = null;

    for (let i = 0; i < trace.length; i += 1) {
      const action = trace[i];
      const expectedRaw = model.step(modelState, action, patch);
      const implRaw = implStep(implState, action, defect);
      const expected = { ok: expectedRaw.ok, code: expectedRaw.code, state: expectedRaw.next };
      const actual = { ok: implRaw.ok, code: implRaw.code, state: implToModel(implRaw.obs) };
      const verdict = compare(expected, actual, oracleMode);

      steps.push({
        index: i,
        action: action,
        actionLabel: ACTION_LABELS[action] || action,
        fromStatus: modelState.status,
        fromPhase: implState.phase,
        expectedAccepted: expectedRaw.ok,
        expectedState: expectedRaw.next,
        expectedCode: expectedRaw.code,
        actualAccepted: implRaw.ok,
        actualCode: implRaw.code,
        actualState: actual.state,
        actualPhase: implRaw.obs.phase,
        same: verdict.same,
        fields: verdict.fields,
        diff: verdict.diff
      });

      if (!verdict.same && !firstDiff) {
        firstDiff = {
          index: i,
          action: action,
          actionLabel: ACTION_LABELS[action] || action,
          fromStatus: modelState.status,
          fromPhase: implState.phase,
          fields: verdict.diff
        };
      }

      if (expectedRaw.ok) modelState = expectedRaw.next;
      implState = implRaw.obs;
    }

    return {
      trace: trace.slice(), defect: defect, oracle: oracleMode, steps: steps,
      same: steps.every(function (step) { return step.same; }),
      firstDiff: firstDiff,
      finalModel: modelState,
      finalImpl: implToModel(implState)
    };
  }

  /* ------------------------------------------------------------------------
     覆盖率：全部由实际执行结果算出。状态、转换、路径三个分母都显式给出；
     非法操作单独统计「尝试了多少 / 实现拒绝了多少」。
     ------------------------------------------------------------------------ */

  /* 转换覆盖的分母：当前模型（含 patch）里真正可执行的那些边。规则是「禁止」
     而不是边，默认不进分母；只有把某条规则删掉、它变成可执行边时才计入。 */
  function transitionsUniverse(patch) {
    const keys = model.tableKeys();
    const removed = removedRuleId(patch);
    if (removed) {
      for (let i = 0; i < model.rules.length; i += 1) {
        const rule = model.rules[i];
        if (rule.id === removed) keys.push(rule.from + '|' + rule.action);
      }
    }
    return keys.sort();
  }

  /** 一条轨迹在模型上走过的 (状态,动作) 对，包括被拒绝的那些。 */
  function walkPairs(trace, patch) {
    const pairs = [];
    let state = model.initial();
    for (let i = 0; i < trace.length; i += 1) {
      pairs.push(state.status + '|' + trace[i]);
      const result = model.step(state, trace[i], patch);
      if (result.ok) state = result.next;
    }
    return pairs;
  }

  /* 覆盖率只按「已经执行过的轨迹」算：生成出来但还没跑的序列不能计入分子，
     否则单步执行时覆盖率会虚高。 */
  function computeCoverage(generated, results, options) {
    const opts = options || {};
    const patch = opts.patch || null;
    const list = Array.isArray(results) ? results : [];
    const traces = list.map(function (item) { return item.trace; });
    const maxLength = generated && generated.maxLength ? generated.maxLength : clampInt(opts.maxLength, 1, 10, 4);

    const states = [];
    const taken = [];
    const attempted = [];
    const distinctLegal = {};
    const distinctInjected = {};
    const legal = { accepted: 0 };
    const illegal = { attempted: 0, rejectedByImpl: 0, acceptedByImpl: 0 };
    let missingStepRecords = 0;

    for (let i = 0; i < traces.length; i += 1) {
      // 路径覆盖的分子只数「全程被模型接受」的轨迹：注入非法动作的轨迹不构成
      // 模型里的一条合法路径，把它算进分子会让覆盖率超过 100%。
      let state = model.initial();
      states.push(state.status);
      const traceKey = traces[i].join('>');
      const prefix = [];
      for (let j = 0; j < traces[i].length; j += 1) {
        const action = traces[i][j];
        const pair = state.status + '|' + action;
        const result = model.step(state, action, patch);
        attempted.push(pair);
        if (result.ok) {
          prefix.push(action);
          legal.accepted += 1;
          taken.push(pair);
          state = result.next;
          states.push(state.status);
        } else {
          // 模型拒绝的动作：只统计「实现是否也拒绝」，不计入转换覆盖。
          illegal.attempted += 1;
          const step = list[i] && list[i].steps ? list[i].steps[j] : null;
          if (step) {
            if (step.actualAccepted) illegal.acceptedByImpl += 1;
            else illegal.rejectedByImpl += 1;
          } else {
            missingStepRecords += 1;
          }
        }
      }
      /* 一条轨迹只要有一个动作被模型拒绝，它就不再是模型里的一条完整路径；
         但它的合法前缀仍然是。所以合法前缀计入路径覆盖，整条轨迹计入 injected。 */
      if (prefix.length === traces[i].length) distinctLegal[traceKey] = true;
      else {
        distinctInjected[traceKey] = true;
        if (prefix.length) distinctLegal[prefix.join('>')] = true;
      }
    }

    const illegalPairs = model.illegalPairs(patch);
    const failed = list.filter(function (item) { return item && item.same === false; });

    return {
      generated: generated && Array.isArray(generated.traces) ? generated.traces.length : traces.length,
      executed: list.length,
      states: FM.engine.coverage(states, model.states),
      transitions: FM.engine.coverage(taken, transitionsUniverse(patch)),
      legal: legal,
      illegal: illegal,
      illegalPairs: {
        total: illegalPairs.length,
        attempted: illegalPairs.filter(function (pair) { return attempted.indexOf(pair) >= 0; }).length,
        untouchedSample: illegalPairs.filter(function (pair) { return attempted.indexOf(pair) < 0; }).slice(0, 8)
      },
      paths: {
        generated: traces.length,
        distinct: Object.keys(distinctLegal).length,
        injected: Object.keys(distinctInjected).length,
        universe: generated && Number.isFinite(generated.boundedPaths) ? generated.boundedPaths : boundedPathCount(maxLength, patch),
        exactAtDepth: generated && Number.isFinite(generated.exactPaths) ? generated.exactPaths : exactPathCount(maxLength, patch),
        maxLength: maxLength
      },
      attemptedPairs: attempted,
      takenPairs: taken,
      missingStepRecords: missingStepRecords,
      failures: failed.length,
      failedTraces: failed.map(function (item) { return item.trace.slice(); }).slice(0, 6),
      firstDiff: failed.length && failed[0].firstDiff ? failed[0].firstDiff : null
    };
  }

  /** 一轮完整 MBT：生成 → 执行 → 覆盖率统计。界面与测试走同一个入口。 */
  function run(options) {
    const opts = options || {};
    const generated = generateTraces(opts);
    const results = generated.traces.map(function (trace) { return executeTrace(trace, opts); });
    const coverage = computeCoverage(generated, results, opts);
    return { options: opts, generated: generated, results: results, coverage: coverage };
  }


  /* ------------------------------------------------------------------------
     独立性检查：把参考模型的转移依据整体清空（表为空、规则为空），再对同一批
     序列重新观测实现。实现的应答必须逐一不变——否则说明它在用模型。
     ------------------------------------------------------------------------ */

  const PROBE_TRACES = [
    ['pay', 'ship', 'confirm', 'refund'],
    ['cancel', 'pay', 'ship'],
    ['pay', 'payAgain', 'refund', 'ship'],
    ['ship', 'confirm'],
    ['pay', 'cancel', 'pay']
  ];

  function snapshotImplementation(trace, defect) {
    let state = implementation.initial();
    const out = [];
    for (let i = 0; i < trace.length; i += 1) {
      const result = implStep(state, trace[i], defect);
      out.push([result.ok, result.code, result.obs.phase,
        sumLedger(result.obs.ledger, 'charge'), sumLedger(result.obs.ledger, 'refund')].join('/'));
      state = result.obs;
    }
    return out;
  }

  function independenceProbe() {
    const defects = Object.keys(DEFECTS);
    const before = [];
    const after = [];
    const savedTransitions = model.transitions;
    const savedRules = model.rules;
    try {
      for (let d = 0; d < defects.length; d += 1) {
        for (let t = 0; t < PROBE_TRACES.length; t += 1) {
          before.push(snapshotImplementation(PROBE_TRACES[t], defects[d]).join(' ; '));
        }
      }
      // 把参考模型的转移依据整体清空：表为空、规则为空。
      model.transitions = {};
      model.rules = [];
      for (let d = 0; d < defects.length; d += 1) {
        for (let t = 0; t < PROBE_TRACES.length; t += 1) {
          after.push(snapshotImplementation(PROBE_TRACES[t], defects[d]).join(' ; '));
        }
      }
    } finally {
      model.transitions = savedTransitions;
      model.rules = savedRules;
    }
    let mismatches = 0;
    for (let i = 0; i < before.length; i += 1) if (before[i] !== after[i]) mismatches += 1;
    return { observations: before.length, mismatches: mismatches, independent: mismatches === 0 };
  }

  /* ------------------------------------------------------------------------
     模型缺陷实验：从模型里删掉一条业务规则，再跑同一轮 MBT，最后对着需求清单
     逐条核对。需求清单只写「哪一对（状态，动作）不许发生」，由 REQUIREMENTS
     独立维护，删模型规则不会动到它。
     ------------------------------------------------------------------------ */

  function requirementAudit(coverage) {
    const attempted = coverage.attemptedPairs || [];
    const taken = coverage.takenPairs || [];
    const reached = coverage.states.covered || [];
    const items = REQUIREMENTS.map(function (req) {
      const pair = req.from + '|' + req.action;
      let status;
      if (taken.indexOf(pair) >= 0) status = 'violated';
      else if (attempted.indexOf(pair) >= 0) status = 'rejected';
      else if (reached.indexOf(req.from) >= 0) status = 'not-attempted';
      else status = 'unreached';
      return { id: req.id, from: req.from, action: req.action, why: req.why, pair: pair, status: status };
    });
    return {
      total: items.length,
      items: items,
      violated: items.filter(function (item) { return item.status === 'violated'; }).map(function (item) { return item.id; }),
      inconclusive: items.filter(function (item) {
        return item.status === 'not-attempted' || item.status === 'unreached';
      }).map(function (item) { return item.id; })
    };
  }

  function modelDefectRun(options) {
    const opts = options || {};
    const removed = opts.removedRule || null;
    const patch = removed ? { removedRule: removed } : null;
    const result = run(Object.assign({}, opts, { patch: patch }));
    const audit = requirementAudit(result.coverage);
    const mbtPassed = result.coverage.failures === 0;
    let conclusion;
    if (audit.violated.length && mbtPassed) {
      conclusion = 'MBT 一致通过，但需求 ' + audit.violated.join('、') + ' 已被违反：模型与实现一起错了。';
    } else if (audit.violated.length) {
      conclusion = '需求 ' + audit.violated.join('、') + ' 已被违反；本轮 MBT 也报了 ' + result.coverage.failures + ' 条差异。';
    } else if (audit.inconclusive.length) {
      conclusion = 'MBT 未报差异，需求 ' + audit.inconclusive.join('、') + ' 对应的状态或动作没有被本轮轨迹触达：既不算通过，也不算失败。';
    } else {
      conclusion = 'MBT 未报差异，被触达的需求条目都没有被违反。';
    }
    const rule = removed ? RULES.filter(function (item) { return item.id === removed; })[0] : null;
    return Object.assign({}, result, {
      patch: patch,
      removedRule: rule || null,
      audit: audit,
      verdict: { mbtPassed: mbtPassed, needsViolated: audit.violated.length > 0, conclusion: conclusion }
    });
  }

  /* 每条被禁止的规则，都有一个「实现里也漏掉它」的缺陷版本。两者同时生效时，
     模型与实现互相一致，MBT 会一路绿灯——这正是共同盲区。 */
  const BLIND_SPOT_DEFECT = {
    'no-pay-after-cancel': 'pay-after-cancel',
    'no-ship-after-refund': 'ship-after-refund'
  };

  /**
   * 共同盲区实验：从模型删掉一条规则，同时让被测实现漏掉同一条。
   * MBT 的通过与需求清单的核对结果分开返回——两者不一致才是重点。
   */
  function blindSpotRun(options) {
    const opts = options || {};
    const removed = opts.removedRule || 'no-pay-after-cancel';
    const defect = BLIND_SPOT_DEFECT[removed] || 'none';
    const result = run(Object.assign({}, opts, {
      patch: { removedRule: removed },
      defect: defect
    }));
    const audit = requirementAudit(result.coverage);
    const mbtPassed = result.coverage.failures === 0;
    const rule = RULES.filter(function (item) { return item.id === removed; })[0] || null;
    return Object.assign({}, result, {
      removedRule: rule,
      defect: defect,
      audit: audit,
      verdict: {
        mbtPassed: mbtPassed,
        needsViolated: audit.violated.length > 0,
        conclusion: mbtPassed && audit.violated.length
          ? '模型与实现一致，MBT 通过；需求 ' + audit.violated.join('、') + ' 却被违反。验证通过、确认失败。'
          : '本轮没有同时出现「MBT 通过 + 需求被违反」，重跑或延长轨迹再看。'
      }
    });
  }

  FM.labKernels['model-based-testing'] = {
    states: STATES,
    stateLabels: STATE_LABELS,
    actions: ACTIONS,
    actionIds: ACTION_IDS,
    actionLabels: ACTION_LABELS,
    strategies: STRATEGIES,
    defects: DEFECTS,
    oracleModes: ORACLE_MODES,
    rules: RULES,
    requirements: REQUIREMENTS,
    blindSpotDefect: BLIND_SPOT_DEFECT,
    amount: AMOUNT,
    implPrice: PRICE,
    implPhases: IMPL_PHASES,
    phaseToStatus: PHASE_TO_STATUS,

    model: model,
    implementation: implementation,

    generateTraces: generateTraces,
    executeTrace: executeTrace,
    computeCoverage: computeCoverage,
    run: run,

    exactPathCount: exactPathCount,
    boundedPathCount: boundedPathCount,
    enumerateAllPaths: enumerateAllPaths,
    transitionsUniverse: transitionsUniverse,
    walkPairs: walkPairs,

    requirementAudit: requirementAudit,
    modelDefectRun: modelDefectRun,
    blindSpotRun: blindSpotRun,
    independenceProbe: independenceProbe,
    snapshotImplementation: snapshotImplementation,

    requirementOf(from, action) {
      const hit = REQUIREMENTS.filter(function (item) {
        return item.from === from && item.action === action;
      })[0];
      return hit || null;
    }
  };

  /* ------------------------------------------------------------------------
     章节数据与实验
     ------------------------------------------------------------------------ */

  FM.chapters.push({
    id: 'model-based-testing',
    order: 11,
    phase: 4,
    stage: '模型驱动',
    nav: '让模型生成测试',
    title: '让模型替我们生成测试',
    lede: '把订单状态机写成参考模型，让它生成动作序列，再用同一条序列驱动实现——测试用例不必再由人一条条写。',
    conclusion: 'MBT 让「想测哪些场景」从手写用例变成模型加生成策略。它的判断依据就是模型本身，所以只能发现模型与实现的分歧；模型漏掉的业务规则，测试照样一路绿灯。转换覆盖 100% 只说明模型里每条边都被走过一次；路径数随深度增长，深度之外永远是空白。',
    story: '订单服务有六个状态、六个动作；上一季度的回归用例两百多条，全部手写：支付后发货、支付后退款、取消后再支付……每加一条业务规则就得补一批用例，还总有人漏掉组合。质量负责人问：状态机早就画在文档里了，为什么不能让它自己把该测的序列跑一遍？',

    frame: {
      object: '一个订单状态机：六个业务状态、六个动作，以及一张写下来的转换表。',
      property: '给定一条动作序列，实现的状态转换、接受与拒绝、金额，都必须与参考模型逐步一致；模型拒绝的动作，实现也必须拒绝。',
      exploration: '四种生成策略——随机、状态覆盖优先、转换覆盖优先、指定深度内有界枚举——都从模型产生动作序列，长度与预算可调。',
      oracle: '逐步比较接受与拒绝、状态、已收金额、已退金额；两边状态形状不同，比较前要先经过一次显式映射。',
      evidence: '执行过的轨迹数与覆盖率。结果一致只说明这些序列上没有分歧；模型本身有没有漏掉规则，要另外对着需求清单核对。'
    },

    predict: {
      question: '模型里每条转换都被走到过一次（转换覆盖 100%），下面哪个结论成立？',
      choices: [
        '所有执行路径都测过了，实现不会再有状态相关的缺陷',
        '所有转换都执行过，但长度更长的路径组合大多还没走过',
        '转换覆盖 100% 意味着模型本身也是正确的'
      ],
      answer: 1,
      why: '转换覆盖的分母是模型里边的数量，与路径长度无关；同一批边能拼出的路径远多于边数，深度一加上去就爆炸。模型对不对是另一个问题，覆盖率对此一个字都没说。'
    },

    terms: [
      { term: '基于模型的测试（MBT）', def: '从模型生成合法或边界的轨迹，驱动真实实现逐事件执行并比较结果，用来看模型与代码的分歧。' },
      { term: '测试驱动器（Test Driver）', def: '把模型生成的动作翻译成对被测实现的实际调用，并把观测结果交回比较器的那层代码。' },
      { term: '状态覆盖（State Coverage）', def: '已执行的轨迹到达过模型中的哪些状态；分母是模型里的状态集合，不是真实系统的全部状态。' },
      { term: '转换覆盖（Transition Coverage）', def: '已执行的轨迹触发过模型中的哪些状态转换；100% 只表示这些转换被执行过，不表示所有路径都走完。' },
      { term: '确认（Validation）', def: '问「这份规约是不是用户真正想要的」；验证通过、确认失败，是工程里最常见的组合。' }
    ],


    l1: [
      { type: 'p', text: '手写用例的做法是：想一个场景，写下来，跑一遍，断言。问题不在于想得不认真，而在于<strong>想不全</strong>。六个状态配六个动作，合法组合只有八条边；四步长的路径已经不止一种走法，五步、六步更多。把这些序列一条条列全，人很难做到；模型却天生就是「所有合法序列」的紧凑写法。' },
      { type: 'p', text: '实验里那张转换表只有八行，却同时是三样东西：文档，说明谁能接在谁后面；生成器，决定从当前状态能挑哪些动作；判断依据，规定走完这一步该到哪个状态。人只要把这张表写对，剩下的序列交给程序去挑——这就是基于模型的测试（MBT）最直接的价值：<strong>把「测哪些场景」从人的记忆搬到一张可执行的表里</strong>。' },
      { type: 'p', text: '但模型不是万能的。实验里有一个下拉框，让你从模型里删掉一条业务规则，再让实现漏掉同一条；这时 MBT 会一路通过，订单其实已经违反需求。这不是实现骗过了测试，而是<strong>模型和判断依据一起错了</strong>。所以 MBT 能回答的只有一件事：实现像不像这份模型。' },
      { type: 'list', items: [
        '<strong>模型</strong>：状态、动作、合法转换，决定「能测什么」。',
        '<strong>生成器</strong>：从模型挑出动作序列，深度、条数、种子都可调，决定「这次测了什么」。',
        '<strong>驱动器</strong>：把动作翻成对实现的调用，逐条执行，决定「测的东西对不对得上真实接口」。',
        '<strong>判断依据</strong>：比较实现与模型的结果，决定「什么算不一致」。',
        '<strong>证据</strong>：执行了多少条轨迹、覆盖了多少状态与转换、第一个差异落在第几步，决定「这次通过能支撑什么结论」。'
      ] },
      { type: 'p', text: '建议的阅读顺序：先用「无缺陷」跑一遍，看清五个部分各自负责什么；再把被测实现换成「取消后仍允许支付」，看差异落在第几步；最后从模型里删掉这条规则，观察 MBT 如何恢复绿灯、需求清单如何开始报警。' }
    ],


    l2: [
      { type: 'h', text: '四个部件，各自能坏在哪' },
      { type: 'p', text: '把 MBT 拆成模型、生成器、驱动器、判断依据四段，是因为它们的失败方式完全不同：模型错了，「该测的」就没测；生成器偏了，「测到的」都成了同一类；驱动器写错，断言会错配到别的动作上；判断依据不完整，差异就从视野里消失了。下面这张表列出本章实验里各部分的失败模式，顺序也就是排查顺序。' },
      { type: 'table', head: ['部件', '负责什么', '典型失败', '本章实验怎么暴露它'], rows: [
        ['参考模型', '状态、动作、合法转换', '漏掉一条业务规则，或把非法动作写成合法', '「模型里的规则」下拉框：删掉一条后 MBT 通过，需求清单报警'],
        ['轨迹生成器', '决定这次测哪些序列', '反复走同一条前缀；深度不够，碰不到深层状态', '四种策略互相对照；转换覆盖与路径覆盖分开看'],
        ['测试驱动器', '把动作翻成实现调用', '参数错，调用顺序错，状态没传进去', '「发货成功却未改状态」：接口返回成功，阶段却没动'],
        ['判断依据', '比较实现与模型', '只比状态不比金额，或者映射表写错', '「只比状态」模式下，金额错误全部通过'],
        ['覆盖统计', '说明这次检查的范围', '分子分母混淆，或把被拒绝的动作算进转换覆盖', '每项覆盖都写成「分子 / 分母」，非法操作单独统计']
      ], caption: '表格里每条「典型失败」都能在本章实验里单独复现一遍，不需要改代码。' },
      { type: 'callout', tone: 'experience', title: '模型不是越细越好', text: 'fast-check 的模型测试文档讲得很明确：模型要简化实现，别写成实现的临摹本，否则等于拿代码跟自己比较。本章的参考模型只保留「状态 + 金额」两件事，数据库事务、重试队列与超时补偿都没有建模——这些要靠集成测试与轨迹验证去补，不归 MBT 管。' },
      { type: 'h', text: '独立性不是形式主义' },
      { type: 'p', text: '要求参考模型和被测实现各自独立，用意很实际：实现要是直接调用模型的转移函数，MBT 就永远通过，因为它比较的只是同一段代码的两次调用。本章的两份实现在结构上刻意写得不同：模型查表，实现走 if 分支；模型用 <code>status / charged / refunded</code>，实现用 <code>phase / ledger</code>；金额常量也各写一份。' },
      { type: 'code', lang: 'js', code: [
        '// 模型：查表。表里查不到就拒绝。',
        'step(state, action, patch) {',
        '  const entry = TRANSITIONS[state.status + "|" + action];',
        '  if (entry) return { ok: true, next: applyEntry(state, entry) };',
        '  return { ok: false, code: rejectCode(state.status, action), next: cloneState(state) };',
        '}',
        '',
        '// 实现：按动作分派，分支里逐条判断阶段。',
        'function implStep(state, action, defect) {',
        '  if (action === "cancel") {',
        '    if (phase === "new") return commit("void");',
        '    if (phase === "authorized") {',
        '      const back = sum(ledger, "charge") - sum(ledger, "refund");',
        '      return commit("void", back > 0 ? { kind: "refund", amount: back } : null);',
        '    }',
        '    return refuse("illegal-transition");',
        '  }',
        '  // …… 其余四个动作各一个分支',
        '}',
        '',
        '// 判断依据：两边形状不同，比较前必须先映射。',
        'const PHASE_TO_STATUS = { new: "Created", authorized: "Paid", inTransit: "Shipped",',
        '  done: "Completed", void: "Cancelled", reversed: "Refunded" };'
      ].join('\n'), caption: '三种写法对应三处各自独立的决策：查表、分支、映射。任何一处被复用，一致性证据就失效了。' },
      { type: 'p', text: '独立性可以交给机器检查，不必只靠自觉：把参考模型的转换表与规则清空，再对同一批序列重新问实现一遍。正确的实现会给出完全相同的应答，因为它根本没读过那张表。本章的 <code>independenceProbe()</code> 做的就是这件事，自测里也断言了它的结果。' },
      { type: 'h', text: '生成策略与工具落地' },
      { type: 'p', text: '四种策略在实验里可以直接对照。随机生成容易反复走同一条前缀；状态覆盖优先会先把六个状态都点到，但可能反复走同一条边；转换覆盖优先在预算 12 以上时，对测试过的每个种子都能走到全部八条边，而随机在同样预算下经常漏掉最深的两条——要到 <code>Shipped</code> 得连续两步不出岔子，再走一次确认或退款，才会碰到 <code>Shipped|confirm</code> 与 <code>Completed|refund</code>。有界枚举最彻底，代价是路径数随长度增长，深度一加上去就不可控。预算紧到 8 时，转换覆盖优先也只能覆盖得更稳，不再保证全中，这一点同样该如实报告。' },
      { type: 'p', text: '工程上这些能力大多有现成的工具可用，MBT 也分几种形态。<strong>GraphWalker</strong> 用有向图描述状态与边，能从图上生成路径并驱动测试；<strong>fast-check</strong> 把命令与模型组合起来，把「检查能不能执行」和「执行」拆成两个方法，并按命令序列收缩失败场景；<strong>Quint</strong> 这类规约工具能从模型直接产出轨迹（通常是一段 JSON），再配一个测试驱动器，把轨迹翻译成对实现的调用。<strong>Playwright</strong> 常被放在驱动器那一侧：模型给出「加购 → 下单 → 支付」这样的业务序列，驱动器把它翻译成浏览器操作。这些工具的分工与本章实验一致，只是模型语言和驱动器的实现不同。' },
      { type: 'p', text: '失败轨迹要留下来当回归。带种子的随机生成能复现某条失败序列，但把这条序列直接固化成一个具体测试用例更稳：它不再依赖生成器实现、预算和库版本，谁重跑都得到同一个结果。本章实验给出失败轨迹的动作列表与首个差异位置，就是为了让人能把它原样抄进回归用例。' },
      { type: 'callout', tone: 'warn', title: '别把覆盖率当成进度条', text: '转换覆盖 100% 的分母是「模型里当前可执行的边」。删掉一条规则，分母就变，边数从 8 变成 9：覆盖率会因为模型改动而变化，与实现质量无关。所以读覆盖率之前，先读分母是怎么算出来的。' }
    ],


    l3: [
      { type: 'h', text: '三种覆盖率的定义与它们的分母' },
      { type: 'p', text: '把全覆盖写成集合关系，就不会混淆。设模型的状态集合为 <code>S</code>，可执行转换集合为 <code>T ⊆ S × A</code>，从初始状态出发、长度不超过 <code>k</code> 的合法路径集合为 <code>P(k)</code>；一次测试运行产生一批轨迹，把它们展开成走过的状态 <code>S′</code>、走过的转换 <code>T′</code> 与走过的路径 <code>P′</code>：' },
      { type: 'list', ordered: true, items: [
        '状态覆盖 = |S′| / |S|：到达过哪些状态；分母是模型里的六个状态。',
        '转换覆盖 = |T′| / |T|：走过哪些边；分母是模型里当前可执行的八条边，不是 |S|×|A| = 36。',
        '路径覆盖 = |P′| / |P(k)|：走过哪些状态序列；分母随 k 变化，本章默认模型在 k = 1..4 时分别是 2、5、7、8 条。'
      ] },
      { type: 'p', text: '三者互不蕴含：状态覆盖 100% 时，转换覆盖可能只有一半——走到 <code>Completed</code> 并不要求走过 <code>Completed|refund</code>。反方向的缺口更值得记住：在默认模型上，只要五条轨迹（支付→发货→确认→退款、支付→发货→退款、支付→取消、支付→退款、取消）就能走遍八条边，而深度 4 以内共有八条路径，只走了其中五条。八分之五的路径覆盖对应百分之百的转换覆盖，这就是「100% 转换覆盖不等于全部路径覆盖」的确切含义，不是修辞。' },
      { type: 'p', text: '路径数随深度增长得多快，取决于模型里有没有环。<strong>默认模型没有环</strong>：从 <code>Created</code> 出发最多四步就到头，长度 1..4 的路径数因此分别是 2、5、7、8，而长度<em>恰好</em>为 5 的路径数是 0——这正是「已穷尽」的判据：再加深度也不会冒出新的路径，有界枚举在深度 5 处返回 exhausted。一旦把「取消后仍可支付」这条边放回模型，<code>Cancelled → Paid → Cancelled</code> 就构成一个环，长度 1..8 的路径数变成 2、6、12、19、26、33、40、47，随深度稳定增长。可见<strong>路径覆盖的分母不是固定数字，它由模型和深度共同决定</strong>，报告里必须一并写出 k。' },
      { type: 'callout', tone: 'research', title: '有界枚举到底限制了谁', text: '有界模型检验与有界路径枚举有个共同前提：只检查深度不超过 k 的执行。这带来两个后果。其一，k 之外的违规查不到——实验里把深度设为 3 时，需要四步才能到的 Completed|refund 永远走不到；转换覆盖缺这一项，不是实现有问题，是深度不够。其二，k 由人选定，于是「探索完成」与「探索到边界」成了两种必须区分的结果：本章的有界枚举用 stoppedReason 区分 exhausted 与 budget，预算耗尽不能写成「已穷尽」。' },
      { type: 'h', text: 'MBT 与 PBT、模型检验、E2E 的关系' },
      { type: 'p', text: '四者常常共存于同一个项目，区别在于「用什么产生输入」和「拿什么判断」。<strong>PBT</strong> 从输入分布采样，判断依据是手写的性质，收缩的对象是单个输入。<strong>有状态 PBT</strong> 也能生成操作序列，但序列的合法性来自命令自己的 <code>check</code> 方法，未必有一份独立的模型。<strong>MBT</strong> 的序列由模型产生，判断依据就是模型的期望行为，所以能发现「实现和模型不一致」，却对「模型本身错了」无能为力。<strong>模型检验</strong>不碰实现，它在模型内部穷尽可达状态，找违反时序性质的行为。<strong>E2E 测试</strong>走真实环境，能发现网络、渲染、部署上的问题，但序列通常还是人写的。' },
      { type: 'p', text: '这几种方法合起来用，因此有实际意义：用模型检验确认设计里没有坏的交错，用 MBT 检查实现是否照着模型执行，用 PBT 检查单个函数在输入分布下的算术性质，用 E2E 检查整条链路在真实环境里能不能跑通。它们的分母各不相同——状态空间、轨迹数、输入样本数、真实链路条数——所以「都通过了」构不成一个更强的结论，只是四份范围不同的证据。' },
      { type: 'quote', text: '验证（verification）问的是「有没有按规约把它造对」；确认（validation）问的是「这份规约是不是用户真正想要的」。', cite: '实验里删掉模型规则后 MBT 照样通过的那一幕，正是这两句话的分界线' },
      { type: 'p', text: '最后回到判断依据。比较器要有用，就得真能区分不同缺陷：实验里把判断依据切成「只比状态」之后，「状态正确但金额错误」的所有轨迹都会通过，差异数量直接掉到 0。这不是随机性带来的偶发漏判，而是判断依据与需求不匹配的必然结果，后果和判断依据本身出错时一模一样。' }
    ],


    report: {
      checked: '订单状态机在 6 种被测实现、4 种生成策略、2 种判断依据下的表现：轨迹是否逐步一致，以及状态覆盖、转换覆盖、路径覆盖三者的分母。',
      scope: '模型有 6 个状态、6 个动作、8 条可执行转换，被拒绝的（状态,动作）对 28 个；轨迹长度 1–8，预算 1–120，用同一颗种子可以重跑；有界枚举按长度顺序展开到深度上限。',
      assumptions: '参考模型只建模状态与金额，数据库事务、重试队列与超时都不在模型里；被测实现是同页 JavaScript 另写的一份，不连接真实订单服务与支付网关；判断依据里的映射表（phase → status）由人工维护。',
      result: '在写明的预算与深度内，5 种缺陷每一种都有能发现它的策略；判断依据切成「只比状态」后，金额缺陷的差异数降到 0；只从模型删掉一条规则、实现不动时，MBT 报出差异，需求清单也把该规则标为被违反；删规则的同时让实现漏掉同一条，MBT 一致通过，需求清单仍标为被违反。',
      evidence: '页面里每一步比较都取自当次执行的模型与实现两份状态；界面给出种子、预算、最大长度、已执行轨迹数、覆盖率的分子与分母、首个差异的位置与轨迹；同一组参数加同一颗种子可以原样重跑。',
      unchecked: '没有连接真实订单服务、数据库与支付网关；模型之外的行为（并发、超时、退款对账、幂等重放）一概未检查；需求清单只有两条，代表不了真实业务规则；模型本身符不符合需求，只能由人对照需求文本核对。'
    },

    boundary: {
      checked: [
        '参考模型与被测实现是两份各自独立的代码：模型查转换表，实现走 if 分支；两边状态形状不同，比较只能经由判断依据里的映射表。',
        '页面里的真实执行会验证这一点：清空模型的转换表与规则后，实现对同一批序列的应答逐条不变。',
        '状态覆盖、转换覆盖、路径覆盖的分子都来自实际执行过的轨迹，分母分别是 6 个状态、8 条可执行转换，以及随深度变化的路径数。',
        '非法操作单独统计：模型拒绝的动作一共试着发出过多少次，其中实现拒绝了多少次。',
      ],
      unchecked: [
        '没有接入真实订单服务、数据库或支付网关；实验里的「实现」只是同页的另一份 JavaScript。',
        '模型只覆盖状态与金额，并发、超时、重试幂等、退款对账都不在模型里，MBT 自然也检查不到。',
        '需求清单里的 REQ-3.2、REQ-3.5 只有两条，是照教学需要写定的；真实业务规则远不止两条。',
        '没有做轨迹收缩：失败序列原样保留，最短失败序列不在结论范围内。',
        '模型本身对不对（validation），本页的任何自动检查都回答不了。'
      ]
    },

    sources: [
      { label: 'Utting, Pretschner & Legeard · A Taxonomy of Model-Based Testing Approaches（STVR 2012）', url: 'https://eprints.qut.edu.au/57853/8/master_pdflatex.pdf', note: '按模型来源与测试生成方式给 MBT 分类；本章四种生成策略对应其中「随机」与「基于覆盖」两类。' },
      { label: 'fast-check · Model based testing', url: 'https://fast-check.dev/docs/advanced/model-based-testing/', note: '把命令的 check 与 run 分成两段，并按命令序列收缩；文档同时提醒，模型不该写成实现的临摹本。' },
      { label: 'Quint · Model-based Testing', url: 'https://quint.sh/docs/model-based-testing', note: '讲的是从模型产出轨迹、再写测试驱动器调用实现的流程；同页还对比了轨迹验证这条路。' },
      { label: 'GraphWalker', url: 'https://graphwalker.github.io/', note: '用有向图描述状态与边，并从图上生成测试路径的工具；本章「转换覆盖优先」策略的工业形态。' },
      { label: 'Leslie Lamport · Specifying Systems', url: 'https://lamport.azurewebsites.net/tla/book.html', note: '状态机、行为与规约的经典表述；本章的参考模型沿用同一种状态机视角。' }
    ],


    lab: {
      name: '订单状态机 MBT 工作台',
      brief: '选好生成策略与被测实现，点「开始运行」，就能看到参考模型与实现逐步比较的过程、覆盖率的分母、第一个差异落在第几步；再把模型里的一条规则删掉，看 MBT 怎样重新变绿。',
      kind: 'real',
      mount(root, api) {
        const K = FM.labKernels['model-based-testing'];

        const state = {
          strategy: 'transition-first',
          defect: 'none',
          oracle: 'full',
          maxLength: 5,
          budget: 40,
          seed: 'order-42',
          allowIllegal: true,
          removedRule: '',
          result: null,
          traceIndex: 0
        };

        root.innerHTML = [
          '<div class="mbt">',
          '  <div class="panel">',
          '    <p class="label">① 轨迹生成器（Trace Generator）与参数</p>',
          '    <div class="mbt-controls">',
          '      <div class="mbt-field">',
          '        <label class="label" for="mbt-strategy">生成策略</label>',
          '        <select id="mbt-strategy" data-strategy></select>',
          '      </div>',
          '      <div class="mbt-field">',
          '        <label class="label" for="mbt-defect">被测实现</label>',
          '        <select id="mbt-defect" data-defect></select>',
          '      </div>',
          '      <div class="mbt-field">',
          '        <label class="label" for="mbt-oracle">判断依据</label>',
          '        <select id="mbt-oracle" data-oracle></select>',
          '      </div>',
          '      <div class="mbt-field">',
          '        <label class="label" for="mbt-rule">模型里的规则</label>',
          '        <select id="mbt-rule" data-rule></select>',
          '      </div>',
          '    </div>',
          '    <div class="mbt-sliders">',
          '      <label class="range"><span>最大序列长度 <strong data-len-label>5</strong></span>',
          '        <input type="range" min="1" max="8" step="1" value="5" data-len aria-label="最大序列长度">',
          '      </label>',
          '      <label class="range"><span>测试预算（条） <strong data-budget-label>40</strong></span>',
          '        <input type="range" min="1" max="120" step="1" value="40" data-budget aria-label="测试预算">',
          '      </label>',
          '    </div>',
          '    <div class="mbt-row">',
          '      <label class="mbt-check"><input type="checkbox" data-illegal checked> 尝试非法操作</label>',
          '      <label class="mbt-seed"><span class="label">种子</span>',
          '        <input type="text" value="order-42" data-seed autocomplete="off" spellcheck="false" aria-label="随机种子">',
          '      </label>',
          '    </div>',
          '    <div class="actions">',
          '      <button type="button" class="btn" data-run>开始运行</button>',
          '      <button type="button" class="btn secondary" data-rerun>同参数重跑</button>',
          '      <button type="button" class="btn secondary" data-reseed>换一个种子</button>',
          '      <button type="button" class="btn ghost" data-reset>重置</button>',
          '    </div>',
          '    <p class="small" data-seed-note></p>',
          '  </div>',

          '  <div class="panel">',
          '    <p class="label">② 参考模型（Reference Model）</p>',
          '    <div class="mbt-graph" data-graph></div>',
          '    <p class="small" data-graph-note></p>',
          '  </div>',

          '  <div class="panel">',
          '    <p class="label">③ 测试驱动器与判断依据（Test Driver + Oracle）</p>',
          '    <div class="actions">',
          '      <button type="button" class="btn secondary" data-prev>上一条</button>',
          '      <button type="button" class="btn secondary" data-next>下一条</button>',
          '      <span class="small" data-trace-counter></span>',
          '    </div>',
          '    <div class="mbt-trace" data-trace></div>',
          '    <div class="tablewrap mbt-tablewrap" data-steptable></div>',
          '  </div>',

          '  <div class="panel">',
          '    <p class="label">④ 覆盖证据（Evidence，分子 / 分母）</p>',
          '    <div class="metricrow" data-metrics></div>',
          '    <div class="mbt-bars" data-bars></div>',
          '    <p class="small" data-illegal-note></p>',
          '  </div>',

          '  <div class="panel">',
          '    <p class="label">⑤ 结论：验证（Verification）与确认（Validation）分开读</p>',
          '    <div class="feedback" data-verdict role="status" aria-live="polite" aria-atomic="true"><strong>尚未运行</strong><span> 选好参数后点「开始运行」。</span></div>',
          '    <div class="mbt-audit" data-audit></div>',
          '  </div>',
          '</div>'
        ].join('\n');

        const q = function (sel) { return root.querySelector(sel); };
        const el = {
          strategy: q('[data-strategy]'), defect: q('[data-defect]'), oracle: q('[data-oracle]'),
          rule: q('[data-rule]'), len: q('[data-len]'), budget: q('[data-budget]'),
          illegal: q('[data-illegal]'), seed: q('[data-seed]'),
          lenLabel: q('[data-len-label]'), budgetLabel: q('[data-budget-label]'),
          seedNote: q('[data-seed-note]'), graph: q('[data-graph]'), graphNote: q('[data-graph-note]'),
          metrics: q('[data-metrics]'), bars: q('[data-bars]'), illegalNote: q('[data-illegal-note]'),
          trace: q('[data-trace]'), stepTable: q('[data-steptable]'),
          traceCounter: q('[data-trace-counter]'), verdict: q('[data-verdict]'), audit: q('[data-audit]')
        };

        function escapeHtml(text) {
          return String(text == null ? '' : text)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        }

        function actionName(action) {
          return K.actionLabels[action] || action;
        }

        el.strategy.innerHTML = Object.keys(K.strategies).map(function (key) {
          return '<option value="' + key + '">' + escapeHtml(K.strategies[key].label) + '</option>';
        }).join('');
        el.defect.innerHTML = Object.keys(K.defects).map(function (key) {
          return '<option value="' + key + '">' + escapeHtml(K.defects[key].label) + '</option>';
        }).join('');
        el.oracle.innerHTML = Object.keys(K.oracleModes).map(function (key) {
          return '<option value="' + key + '">' + escapeHtml(K.oracleModes[key].label) + '</option>';
        }).join('');
        el.strategy.value = state.strategy;
        el.defect.value = state.defect;
        el.oracle.value = state.oracle;

        function renderRuleSelect() {
          el.rule.innerHTML = ['<option value="">（保留全部规则）</option>'].concat(
            K.rules.map(function (rule) {
              return '<option value="' + rule.id + '">删掉：' + escapeHtml(rule.why) + '</option>';
            })
          ).join('');
          el.rule.value = state.removedRule;
        }
        renderRuleSelect();

        function currentPatch() {
          return state.removedRule ? { removedRule: state.removedRule } : null;
        }


        /* ---- ② 参考模型：六个状态 + 当前转换表里的边 ---- */
        const LAYOUT = {
          Created: [70, 58], Paid: [232, 58], Shipped: [392, 58],
          Completed: [392, 190], Cancelled: [70, 190], Refunded: [232, 190]
        };

        function currentEdges() {
          const edges = K.model.tableKeys().slice();
          K.rules.forEach(function (rule) {
            if (rule.id === state.removedRule) edges.push(rule.from + '|' + rule.action);
          });
          return edges;
        }

        function renderGraph() {
          const edges = currentEdges();
          const w = 470;
          const h = 258;
          const parts = ['<svg viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="订单状态机：六个状态与当前转换表">'];
          parts.push('<defs><marker id="mbt-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">');
          parts.push('<path d="M 0 0 L 10 5 L 0 10 z" fill="currentColor"></path></marker></defs>');

          edges.forEach(function (pair) {
            const bits = pair.split('|');
            const from = LAYOUT[bits[0]];
            const to = LAYOUT[bits[1]];
            if (!from || !to) return;
            const removedEdge = state.removedRule && K.rules.some(function (rule) {
              return rule.id === state.removedRule && rule.from === bits[0] && rule.action === bits[1];
            });
            const covered = Boolean(state.result) && state.result.coverage.takenPairs.indexOf(pair) >= 0;
            const cls = 'mbt-edge' + (removedEdge ? ' is-removed' : '') + (covered ? ' is-covered' : '');
            const dx = to[0] - from[0];
            const dy = to[1] - from[1];
            const dist = Math.sqrt(dx * dx + dy * dy) || 1;
            const off = 30;
            const x1 = from[0] + (dx / dist) * off;
            const y1 = from[1] + (dy / dist) * off;
            const x2 = to[0] - (dx / dist) * off;
            const y2 = to[1] - (dy / dist) * off;
            parts.push('<line class="' + cls + '" x1="' + x1.toFixed(1) + '" y1="' + y1.toFixed(1) +
              '" x2="' + x2.toFixed(1) + '" y2="' + y2.toFixed(1) + '" marker-end="url(#mbt-arrow)"></line>');
            parts.push('<text class="mbt-edge-label" x="' + ((x1 + x2) / 2).toFixed(1) + '" y="' +
              ((y1 + y2) / 2 - 8).toFixed(1) + '" text-anchor="middle">' + escapeHtml(actionName(bits[1])) + '</text>');
          });

          K.states.forEach(function (status) {
            const pos = LAYOUT[status];
            const reached = Boolean(state.result) && state.result.coverage.states.covered.indexOf(status) >= 0;
            parts.push('<g class="mbt-node' + (reached ? ' is-covered' : '') + '">');
            parts.push('<circle cx="' + pos[0] + '" cy="' + pos[1] + '" r="27"></circle>');
            parts.push('<text x="' + pos[0] + '" y="' + (pos[1] + 4) + '" text-anchor="middle">' +
              escapeHtml(K.stateLabels[status]) + '</text></g>');
          });
          parts.push('</svg>');
          el.graph.innerHTML = parts.join('');

          el.graphNote.textContent = state.removedRule
            ? '已从模型删掉一条规则：虚线边是这条规则放开的转换，模型现在把它当作合法转换，转换覆盖的分母因此变成 ' + edges.length + '。'
            : '实线是模型里当前可执行的 ' + edges.length + ' 条转换，高亮表示本轮轨迹走过。';
        }

        /* ---- ③ 覆盖率：每个数字都写成「分子 / 分母」 ---- */
        function pct(hit, total) {
          return total ? (hit / total * 100).toFixed(0) + '%' : '0%';
        }

        function edgeText(pair) {
          const bits = pair.split('|');
          return (K.stateLabels[bits[0]] || bits[0]) + ' —' + actionName(bits[1]) + '→';
        }

        function renderMetrics() {
          const result = state.result;
          if (!result) {
            el.metrics.innerHTML = '<div class="mbt-metric"><div class="big">—</div><div class="small">尚未运行</div></div>';
            el.bars.innerHTML = '';
            el.illegalNote.textContent = '';
            return;
          }
          const cov = result.coverage;
          const cells = [
            ['已生成轨迹', String(cov.generated), '条'],
            ['已执行轨迹', String(cov.executed), '条'],
            ['状态覆盖', cov.states.hit + ' / ' + cov.states.total, pct(cov.states.hit, cov.states.total)],
            ['转换覆盖', cov.transitions.hit + ' / ' + cov.transitions.total, pct(cov.transitions.hit, cov.transitions.total)],
            ['路径覆盖', cov.paths.distinct + ' / ' + cov.paths.universe,
              '深度 ≤ ' + cov.paths.maxLength + (cov.paths.injected ? '（另有 ' + cov.paths.injected + ' 条含非法动作）' : '')],
            ['不一致轨迹', String(cov.failures), '条']
          ];
          el.metrics.innerHTML = cells.map(function (cell) {
            return '<div class="mbt-metric"><div class="label">' + cell[0] + '</div>' +
              '<div class="big">' + escapeHtml(cell[1]) + '</div>' +
              '<div class="small">' + escapeHtml(cell[2]) + '</div></div>';
          }).join('');

          const rows = [
            ['状态', cov.states.hit, cov.states.total, cov.states.missed,
              function (key) { return K.stateLabels[key] || key; }],
            ['转换', cov.transitions.hit, cov.transitions.total, cov.transitions.missed, edgeText]
          ];
          el.bars.innerHTML = rows.map(function (row) {
            const width = row[2] ? (row[1] / row[2] * 100) : 0;
            const missed = row[3].map(row[4]);
            return '<div class="mbt-bar">' +
              '<div class="mbt-bar-head"><strong>' + row[0] + '覆盖 ' + row[1] + ' / ' + row[2] + '</strong>' +
              '<span class="small">' + pct(row[1], row[2]) + '</span></div>' +
              '<div class="mbt-bar-track"><div class="mbt-bar-fill" style="width:' + width.toFixed(1) + '%"></div></div>' +
              '<p class="small">' + (missed.length ? '未覆盖：' + escapeHtml(missed.join('、')) : '全部覆盖（分母是模型里的边，不是路径数）') + '</p>' +
              '</div>';
          }).join('');

          const ill = cov.illegal;
          el.illegalNote.textContent = state.allowIllegal
            ? '非法操作：本轮共发出 ' + ill.attempted + ' 个被模型拒绝的动作，实现拒绝了 ' + ill.rejectedByImpl +
              ' 个、接受了 ' + ill.acceptedByImpl + ' 个。模型里一共禁止了 ' + cov.illegalPairs.total +
              ' 个（状态,动作）对，本轮触达 ' + cov.illegalPairs.attempted + ' 个。'
            : '非法操作探测已关闭：本轮没有发出任何被模型拒绝的动作，「实现是不是也拒绝」这一点完全没有证据。';
        }


        /* ---- ④ 轨迹视图：有失败就只展示失败轨迹，可逐条切换 ---- */
        function failingTraces() {
          if (!state.result) return [];
          return state.result.results.filter(function (item) { return !item.same; });
        }

        function shownTraces() {
          const failed = failingTraces();
          if (failed.length) return failed;
          return state.result ? state.result.results.slice(0, 3) : [];
        }

        function currentTrace() {
          const list = shownTraces();
          if (!list.length) return null;
          return list[Math.min(state.traceIndex, list.length - 1)];
        }

        function describeState(side) {
          return K.stateLabels[side.status] + '（收 ' + side.charged + ' / 退 ' + side.refunded + '）';
        }

        function renderTrace() {
          const result = state.result;
          const list = shownTraces();
          if (!result || !list.length) {
            el.trace.innerHTML = '<p class="small">还没有轨迹，先点「开始运行」。</p>';
            el.stepTable.innerHTML = '';
            el.traceCounter.textContent = '';
            return;
          }
          const trace = currentTrace();
          const failedCount = failingTraces().length;
          el.traceCounter.textContent = failedCount
            ? '第 ' + (Math.min(state.traceIndex, failedCount - 1) + 1) + ' / ' + failedCount + ' 条不一致轨迹'
            : '未发现差异，只展示前 ' + list.length + ' 条里的第 ' + (Math.min(state.traceIndex, list.length - 1) + 1) + ' 条';

          el.trace.innerHTML = trace.steps.map(function (step) {
            return '<span class="mbt-step' + (step.same ? '' : ' is-bad') + '">' +
              '<span class="mbt-step-idx">' + (step.index + 1) + '</span>' +
              escapeHtml(step.actionLabel) + '</span>';
          }).join('<span class="arr">→</span>');

          const head = ['#', '动作', '起始状态 / 实现阶段', '模型期望', '实现实际', '判定'];
          const rows = trace.steps.map(function (step) {
            const expected = step.expectedAccepted
              ? describeState(step.expectedState)
              : '拒绝：' + step.expectedCode;
            const actual = step.actualAccepted
              ? describeState(step.actualState)
              : '拒绝：' + step.actualCode;
            const verdict = step.same
              ? '一致'
              : '✗ ' + step.diff.map(function (d) {
                return d.label + '：模型 ' + d.expected + '、实现 ' + d.actual;
              }).join('；');
            return '<tr' + (step.same ? '' : ' class="mbt-bad-row"') + '><td>' + (step.index + 1) + '</td>' +
              '<td>' + escapeHtml(step.actionLabel) + '</td>' +
              '<td>' + escapeHtml(K.stateLabels[step.fromStatus] || step.fromStatus) + ' / ' + escapeHtml(step.fromPhase) + '</td>' +
              '<td>' + escapeHtml(expected) + '</td>' +
              '<td>' + escapeHtml(actual) + '</td>' +
              '<td>' + escapeHtml(verdict) + '</td></tr>';
          }).join('');

          el.stepTable.innerHTML = '<table><caption class="mbt-caption">轨迹：' +
            escapeHtml(trace.trace.map(actionName).join(' → ')) +
            '（判断依据：' + escapeHtml(K.oracleModes[state.oracle].label) + '）</caption>' +
            '<thead><tr>' + head.map(function (h) { return '<th scope="col">' + h + '</th>'; }).join('') + '</tr></thead>' +
            '<tbody>' + rows + '</tbody></table>';
        }

        /* ---- ⑤ 结论：MBT 判定与需求核对分开写 ---- */
        function renderVerdict() {
          const result = state.result;
          if (!result) {
            el.verdict.className = 'feedback';
            el.verdict.innerHTML = '<strong>尚未运行</strong><span> 选好参数后点「开始运行」。</span>';
            el.audit.innerHTML = '';
            return;
          }
          const cov = result.coverage;
          const audit = K.requirementAudit(cov);
          const rule = state.removedRule
            ? K.rules.filter(function (item) { return item.id === state.removedRule; })[0]
            : null;

          let tone;
          let title;
          let body;
          if (cov.failures > 0) {
            const first = cov.firstDiff;
            tone = 'bad';
            title = '有 ' + cov.failures + ' 条轨迹与模型不一致';
            body = '首个差异在第 ' + (first.index + 1) + ' 步「' + actionName(first.action) + '」（模型停在 ' +
              (K.stateLabels[first.fromStatus] || first.fromStatus) + '）：' +
              first.fields.map(function (f) {
                return f.label + '：模型 ' + f.expected + '、实现 ' + f.actual;
              }).join('；') + '。这条轨迹可以原样固化成一条回归用例。';
          } else if (audit.violated.length) {
            tone = 'warn';
            title = 'MBT 一致通过，但需求已被违反';
            body = '模型与实现在 ' + cov.executed + ' 条轨迹上逐步一致，一条差异都没有；可需求 ' +
              audit.violated.join('、') + ' 对应的转换已经在轨迹里被接受过。验证通过、确认失败——' +
              '这时候该改的是模型，不是实现。';
          } else if (audit.inconclusive.length) {
            tone = 'warn';
            title = 'MBT 未发现差异，检查未完成';
            body = '本轮 ' + cov.executed + ' 条轨迹都一致，但需求 ' + audit.inconclusive.join('、') +
              ' 对应的状态或动作没有触达，这部分既不算通过，也不算失败。可以加长序列、加大预算，或打开非法操作探测再跑一次。';
          } else {
            tone = 'good';
            title = '在写明的范围内未发现差异';
            body = '执行了 ' + cov.executed + ' 条轨迹、' + cov.legal.accepted + ' 个合法动作，逐步一致；' +
              '需求清单里的 ' + audit.total + ' 条也都没有被违反。不过这只覆盖这些轨迹与这个深度。';
          }

          el.verdict.className = 'feedback' + (tone ? ' ' + tone : '');
          el.verdict.innerHTML = '<strong>' + escapeHtml(title) + '</strong><span> ' + escapeHtml(body) + '</span>';

          const listRows = audit.items.map(function (item) {
            const mark = item.status === 'violated' ? '违反'
              : item.status === 'rejected' ? '发过、被正确拒绝'
              : item.status === 'not-attempted' ? '状态到过，动作没发过'
              : '状态没走到';
            const cls = item.status === 'violated' ? 'is-bad'
              : (item.status === 'rejected' ? 'is-good' : 'is-idle');
            return '<li class="' + cls + '"><strong>' + item.id + '</strong>（' + escapeHtml(item.from) +
              ' 后不得' + escapeHtml(actionName(item.action)) + '）—— ' + escapeHtml(mark) + '</li>';
          }).join('');

          el.audit.innerHTML = '<p class="small">' +
            (rule
              ? '已从模型删掉「' + escapeHtml(rule.why) + '」（' + escapeHtml(rule.requirement) + '），模型与实现现在都放行它。'
              : '模型里 ' + K.rules.length + ' 条禁止规则全部保留。') +
            ' 需求清单独立于模型维护：</p><ul class="mbt-audit-list">' + listRows + '</ul>';

          if (cov.failures > 0 || audit.violated.length) api.complete();
        }


        function renderAll() {
          el.lenLabel.textContent = String(state.maxLength);
          el.budgetLabel.textContent = String(state.budget);
          el.seedNote.textContent = state.strategy === 'enumerate'
            ? '有界枚举不用种子：它按固定顺序展开合法路径，预算与深度一样，结果必然一样。'
            : '同一组参数配同一颗种子，得到的轨迹序列完全一样，可以直接重跑复核。';
          renderGraph();
          renderMetrics();
          renderTrace();
          renderVerdict();
        }

        function syncFromControls() {
          state.strategy = el.strategy.value;
          state.defect = el.defect.value;
          state.oracle = el.oracle.value;
          state.removedRule = el.rule.value;
          state.maxLength = Number(el.len.value);
          state.budget = Number(el.budget.value);
          state.allowIllegal = el.illegal.checked;
          state.seed = el.seed.value.trim() || 'order-42';
        }

        function doRun(newSeed) {
          syncFromControls();
          const options = {
            strategy: state.strategy,
            defect: state.defect,
            oracle: state.oracle,
            maxLength: state.maxLength,
            budget: state.budget,
            seed: state.seed,
            allowIllegal: state.allowIllegal,
            patch: currentPatch()
          };
          state.result = K.run(options);
          if (newSeed) {
            // 新种子来自当前种子的散列，不用 Date：同样的起点仍能复现同样的新种子。
            state.seed = 'order-' + (FM.engine.hashSeed(state.seed + '/' + state.budget) % 9973);
            el.seed.value = state.seed;
            options.seed = state.seed;
            state.result = K.run(options);
          }
          state.traceIndex = 0;
          renderAll();
          api.announce(state.result.coverage.failures
            ? '运行完成，有 ' + state.result.coverage.failures + ' 条轨迹与模型不一致'
            : '运行完成，没有发现不一致');
        }

        root.addEventListener('click', function (event) {
          const target = event.target instanceof Element ? event.target : null;
          if (!target) return;
          if (target.closest('[data-run]') || target.closest('[data-rerun]')) { doRun(false); return; }
          if (target.closest('[data-reseed]')) { doRun(true); return; }
          if (target.closest('[data-prev]')) {
            const list = shownTraces();
            if (!list.length) return;
            state.traceIndex = (state.traceIndex - 1 + list.length) % list.length;
            renderTrace();
            return;
          }
          if (target.closest('[data-next]')) {
            const list = shownTraces();
            if (!list.length) return;
            state.traceIndex = (state.traceIndex + 1) % list.length;
            renderTrace();
            return;
          }
          if (target.closest('[data-reset]')) {
            state.strategy = 'transition-first';
            state.defect = 'none';
            state.oracle = 'full';
            state.removedRule = '';
            state.maxLength = 5;
            state.budget = 40;
            state.seed = 'order-42';
            state.allowIllegal = true;
            state.result = null;
            state.traceIndex = 0;
            el.strategy.value = state.strategy;
            el.defect.value = state.defect;
            el.oracle.value = state.oracle;
            el.len.value = String(state.maxLength);
            el.budget.value = String(state.budget);
            el.seed.value = state.seed;
            el.illegal.checked = true;
            renderRuleSelect();
            renderAll();
            api.announce('已重置参数');
          }
        });

        root.addEventListener('change', function (event) {
          const target = event.target;
          if (!(target instanceof Element)) return;
          if (!target.matches('[data-strategy], [data-defect], [data-oracle], [data-rule], [data-illegal], [data-seed]')) return;
          if (state.result) doRun(false);
          else renderAll();
        });

        root.addEventListener('input', function (event) {
          const target = event.target;
          if (!(target instanceof Element)) return;
          if (!target.matches('[data-len], [data-budget]')) return;
          syncFromControls();
          el.lenLabel.textContent = String(state.maxLength);
          el.budgetLabel.textContent = String(state.budget);
        });

        renderAll();
        doRun(false);
      }
    }
  });
})();
