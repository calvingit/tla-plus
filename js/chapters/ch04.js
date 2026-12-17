(() => {
  window.FM = window.FM || { chapters: [] };
  const FM = window.FM;
  if (!FM.labKernels) FM.labKernels = {};

  /* ------------------------------------------------------------------------
     可测逻辑：订单状态机、五条 lasso 轨迹、安全性 / 活性 / 公平性求值，
     以及用 BFS 真实搜索出来的可达性见证。全部纯函数，mount 只做渲染。
     轨迹的状态不是手写的：每一条都由 step() 依次算出，守卫不成立就直接报错。
     ------------------------------------------------------------------------ */

  const PHASE_LABEL = {
    submitted: '已提交',
    processing: '处理中',
    retry: '发货失败待重试',
    done: '已完成'
  };

  const ACTIONS = {
    accept: { label: 'Accept·受理', from: 'submitted', to: 'processing' },
    retry: { label: 'Retry·发货失败', from: 'processing', to: 'retry' },
    resume: { label: 'Resume·重新调度', from: 'retry', to: 'processing' },
    idle: { label: 'Idle·空转', from: 'processing', to: 'processing' },
    ship: { label: 'Ship·发货', from: 'processing', to: 'done' }
  };

  /** 动作在当前状态能否发生。Ship 只在「处理中」可执行；修复版还要求库存够一件。 */
  function enabled(action, state, variant) {
    const spec = ACTIONS[action];
    if (!spec) return false;
    if (state.phase !== spec.from) return false;
    if (action === 'ship' && variant !== 'bug' && state.stock <= 0) return false;
    return true;
  }

  function initialState(stock) {
    return { phase: 'submitted', stock: Number.isFinite(stock) ? Math.trunc(stock) : 1 };
  }

  /** 一步动作：Ship 扣一件库存；缺陷版不做库存检查，可能扣成负数。守卫不成立返回 null。 */
  function step(state, action, variant) {
    if (!enabled(action, state, variant)) return null;
    const spec = ACTIONS[action];
    if (action === 'ship') return { phase: 'done', stock: state.stock - 1 };
    return { phase: spec.to, stock: state.stock };
  }

  /** BFS 用的后继：每条边带动作名，供发现树与见证回放使用。 */
  function successors(state, variant) {
    const out = [];
    Object.keys(ACTIONS).forEach((action) => {
      const next = step(state, action, variant);
      if (next) out.push({ state: next, label: ACTIONS[action].label });
    });
    return out;
  }

  /**
   * 一条 lasso 轨迹。state 全部由 step() 算出，不手写——手写状态很容易和状态机脱节。
   *   name/label/note  展示用
   *   variant          这条轨迹描述的实现版本
   *   stock            初始库存
   *   actions          依次执行的动作
   *   loopFrom         从第几步起末态无限重复
   */
  function buildTrace(spec) {
    let state = initialState(spec.stock);
    const steps = [{ action: 'Init', state: state }];
    spec.actions.forEach((action) => {
      const next = step(state, action, spec.variant);
      if (!next) throw new Error('轨迹 ' + spec.name + ' 的动作 ' + action + ' 在 ' + state.phase + ' 状态下不可执行');
      state = next;
      steps.push({ action: action, state: state });
    });
    return {
      name: spec.name,
      label: spec.label,
      note: spec.note,
      variant: spec.variant,
      stock: spec.stock,
      actions: spec.actions.slice(),
      loopFrom: spec.loopFrom,
      steps: steps
    };
  }

  const TRACE_SPECS = [
    {
      name: 'wait',
      label: '一直等待',
      note: '订单已支付，库存始终没变负，但发货动作一次也没有发生。',
      variant: 'fixed',
      stock: 1,
      actions: ['accept'],
      loopFrom: 1
    },
    {
      name: 'finish',
      label: '最终完成',
      note: '受理之后按时发货，库存扣到 0，之后停在完成状态。',
      variant: 'fixed',
      stock: 1,
      actions: ['accept', 'ship'],
      loopFrom: 2
    },
    {
      name: 'oversell',
      label: '超卖',
      note: '库存已被前一笔订单用完（剩 0），这一单发货时没再校验，直接扣成了 −1。',
      variant: 'bug',
      stock: 0,
      actions: ['accept', 'ship'],
      loopFrom: 2
    },
    {
      name: 'retry',
      label: '反复重试但永不完成',
      note: '订单已支付，也没有非法状态；发货每次失败后都重新调度，永远回到处理中。',
      variant: 'fixed',
      stock: 1,
      actions: ['accept', 'retry', 'resume'],
      loopFrom: 1
    },
    {
      name: 'late',
      label: '很久之后才完成',
      note: '前 3 步都停在合法状态中，到第 4 步才发货完成，只看前几步看不出区别。',
      variant: 'fixed',
      stock: 1,
      actions: ['accept', 'idle', 'idle', 'ship'],
      loopFrom: 4
    }
  ];

  const TRACES = TRACE_SPECS.map(buildTrace);

  function traceByName(name) {
    return TRACES.filter((item) => item.name === name)[0] || TRACES[0];
  }

  /**
   * 一条 lasso 的完整求值。
   *   safety   逐状态检查 stock >= 0
   *   liveness 无限行为里是否出现过 done：lasso 用末态无限重复，
   *            所以只要 steps 里出现过 done，<>done 就成立
   *   fairness 只看循环段：Ship 是否持续可执行、是否真的发生。
   *            WF 要求「循环内每个状态都可执行」就必须发生；
   *            SF 只要求「循环内某个状态可执行」就必须发生。
   */
  function lassoVerdicts(lasso) {
    const steps = lasso.steps;
    const loopFrom = Math.max(0, Math.min(lasso.loopFrom, steps.length - 1));
    let safetyOk = true;
    let safetyAt = -1;
    steps.forEach((item, index) => {
      if (item.state.stock < 0 && safetyOk) { safetyOk = false; safetyAt = index; }
    });

    let doneAt = -1;
    steps.forEach((item, index) => {
      if (item.state.phase === 'done' && doneAt < 0) doneAt = index;
    });

    const loopStates = steps.slice(loopFrom);
    const loopActions = steps.slice(loopFrom).map((item) => item.action);
    const shippedInLoop = loopActions.indexOf('ship') >= 0;
    const enabledEverywhere = loopStates.length > 0 && loopStates.every((item) => enabled('ship', item.state, lasso.variant));
    const enabledSomewhere = loopStates.some((item) => enabled('ship', item.state, lasso.variant));
    const wfOk = !(enabledEverywhere && !shippedInLoop);
    const sfOk = !(enabledSomewhere && !shippedInLoop);

    return {
      name: lasso.name,
      safety: {
        ok: safetyOk,
        at: safetyAt,
        detail: safetyOk
          ? '每个状态都满足 stock ≥ 0。'
          : '第 ' + safetyAt + ' 步之后库存是 ' + steps[safetyAt].state.stock + '，安全性不成立。'
      },
      liveness: {
        ok: doneAt >= 0,
        at: doneAt,
        detail: doneAt >= 0
          ? '第 ' + doneAt + ' 步进入完成状态；循环段的完成状态会一直重复。'
          : '整条无限行为里没有出现过完成状态：末态从第 ' + loopFrom + ' 步起一直重复。'
      },
      fairness: {
        wf: {
          ok: wfOk,
          detail: wfOk
            ? '循环段里 Ship 并非在每个状态都可用，或者它确实发生过，因此不构成对 WF(Ship) 的违反。'
            : '循环段的每个状态都能执行 Ship，却一次也没有发生，WF(Ship) 不成立。'
        },
        sf: {
          ok: sfOk,
          detail: sfOk
            ? '循环段里 Ship 从未持续可执行，或者它确实发生过，因此不构成对 SF(Ship) 的违反。'
            : '循环段里 Ship 反复可用却一次也没有发生，SF(Ship) 不成立。'
        },
        shippedInLoop: shippedInLoop,
        enabledEverywhere: enabledEverywhere,
        enabledSomewhere: enabledSomewhere
      },
      loopFrom: loopFrom
    };
  }

  /*
   * 三个不同的问题，各有各的回答方式：
   *   1. 坏事是否可能发生？     BFS 找违反安全性的可达状态（存在性，找到即否证）
   *   2. 好事是否存在一条路？   BFS 找完成状态，把路径当作见证（存在性，存在即证明）
   *   3. 好事是否最终一定发生？ 要对所有公平行为逐一检查，本页只给反例与判定依据。
   */
  function reachability(options) {
    const opts = options || {};
    const variant = opts.variant === 'bug' ? 'bug' : 'fixed';
    const goal = opts.goal === 'done' ? 'done' : 'bad-stock';
    const depthLimit = Number.isFinite(opts.depthLimit) ? opts.depthLimit : 12;
    const stateLimit = Number.isFinite(opts.stateLimit) ? opts.stateLimit : 400;
    const initial = opts.start || initialState(opts.stock);

    // 见证检查反着写：把「还没达到目标」当作不变量交给 BFS，反例的终点就是见证。
    const result = FM.engine.bfs({
      start: initial,
      expand: (state) => successors(state, variant),
      key: (state) => state.phase + '|' + state.stock,
      invariant: goal === 'done'
        ? (state) => state.phase !== 'done'
        : (state) => state.stock >= 0,
      depthLimit: depthLimit,
      stateLimit: stateLimit
    });

    return {
      goal: goal,
      variant: variant,
      status: result.status,
      stateCount: result.stateCount,
      duplicateEdges: result.duplicateEdges,
      maxDepth: result.maxDepth,
      found: result.violation
        ? {
            depth: result.violation.depth,
            state: result.violation.state,
            path: result.violation.path.map((step) => ({ label: step.label, depth: step.depth, state: step.state }))
          }
        : null
    };
  }

  /** 交给学习者的判断题：三个问题必须分开回答。 */
  function judge(options) {
    const opts = options || {};
    const verdict = lassoVerdicts(traceByName(opts.trace));
    const mode = opts.fairness === 'wf' || opts.fairness === 'sf'
      ? opts.fairness
      : (opts.assumeFair === true ? 'wf' : 'off');
    const assumeFair = mode !== 'off';
    const fairOk = mode === 'sf' ? verdict.fairness.sf.ok : verdict.fairness.wf.ok;
    const fairName = mode === 'sf' ? 'SF' : 'WF';
    const questions = {
      safety: {
        question: '坏事是否可能发生？（存在一个状态 stock < 0）',
        answer: verdict.safety.ok ? 'no-counterexample' : 'counterexample',
        detail: verdict.safety.detail
      },
      reachability: {
        question: '好事有没有一条可达路径？（能不能走到完成）',
        answer: verdict.liveness.ok ? 'witness-found' : 'no-witness-in-this-trace',
        detail: verdict.liveness.detail
      },
      guarantee: {
        question: '在公平性假设下，好事是否最终一定发生？',
        answer: assumeFair
          ? (fairOk ? 'need-universal-check' : 'fairness-excludes-this-trace')
          : 'assumption-missing',
        detail: assumeFair
          ? (fairOk
              ? '这条轨迹满足 ' + fairName + '(Ship)，但只能说明它自己合格；要谈「所有公平行为都完成」，得逐一检查其他行为，本页只给反例与见证。'
              : verdict.fairness[mode].detail + ' 在 ' + fairName + ' 假设下，这条轨迹不再参与活性讨论。')
          : '没有写下公平性假设时，这条一直等待的轨迹仍然是合法的无限行为，活性结论自然不成立。'
      }
    };
    return { verdict: verdict, questions: questions, assumeFair: assumeFair, fairness: mode };
  }

  /** 无限行为的前缀与「有限时间内没完成」必须分开看：这里只报告前缀长度。 */
  function prefixCheck(lassoName, prefixLength) {
    const lasso = traceByName(lassoName);
    const limit = Math.max(0, Math.min(Number.isFinite(prefixLength) ? prefixLength : 2, lasso.steps.length - 1));
    const prefix = lasso.steps.slice(0, limit + 1);
    const sawDone = prefix.some((item) => item.state.phase === 'done');
    return {
      traced: lasso.name,
      prefixLength: limit,
      sawDone: sawDone,
      // 关键：前缀里没看到完成，推不出「永远不会完成」
      conclusion: sawDone
        ? '这段前缀里已经出现完成状态，活性因此有了一次见证。'
        : '这段前缀里没有出现完成状态，但前缀有限，它既不能证明最终一定会完成，也不能证明永远不会完成。'
    };
  }

  FM.labKernels.ch04 = {
    phaseLabel: PHASE_LABEL,
    actions: ACTIONS,
    traces: TRACES,
    traceSpecs: TRACE_SPECS,
    traceByName: traceByName,
    buildTrace: buildTrace,
    initialState: initialState,
    enabled: enabled,
    step: step,
    successors: successors,
    lassoVerdicts: lassoVerdicts,
    reachability: reachability,
    judge: judge,
    prefixCheck: prefixCheck
  };

  FM.chapters.push({
    id: 'ch04',
    order: 7,
    phase: 3,
    stage: '理解时间',
    nav: '没出错，就算正常吗？',
    title: '没有出错，就代表系统正常吗？',
    lede: '一笔订单始终没扣错库存，却一直停在「处理中」：没有出错，不等于正常工作。',
    conclusion: '安全性要求「坏事永不发生」，活性要求「好事最终发生」。一直等待的轨迹安全，却从不完成，这说明「没出错」和「会完成」是两件事。但要下结论，还得把三个问题分开：坏事是否可能发生，好事有没有一条可达路径，以及在写明的公平性假设下好事是否最终一定发生。存在一条完成路径只是见证；一直等待的轨迹在加上 WF 假设后被排除；而「有限时间内还没完成」什么也证明不了。',
    story: '监控里，支付订单的库存从没变成负数，也没有异常日志；可用户刷新之后过了半小时，看到的仍然是「处理中」。如果验收标准只有「不要超卖」，这个系统能拿满分；它缺的是另一类保证：事情最终会发生。补一句「发货任务失败会重试」也不够——它在重试，却永远不成功。',

    frame: {
      object: '订单从受理到完成的整条无限行为：订单状态、库存，以及末态反复重来的循环段。',
      property: '安全性：每个状态下的库存都非负；活性：已受理的订单最终离开处理中并进入完成。',
      exploration: '五条手写的 lasso 轨迹，外加用 BFS 在状态机里真实搜索可达状态与见证路径。',
      oracle: '三项判定彼此独立：安全性逐状态检查，活性看整条无限行为里有没有出现过完成，公平性看循环段里 WF/SF 是否成立。',
      evidence: '找到反例就构成了否证；找到完成路径只证明「存在一条」；用公平性排除某条轨迹，并不证明所有公平行为都会完成。'
    },

    predict: {
      question: '一笔订单已经支付，库存始终没变成负数，也没有任何非法状态转移，可发货任务一直不执行。这个系统正确吗？',
      choices: ['正确，没有出现任何错误', '不正确：它没有违反安全性，但违反了「订单最终会完成」这条活性', '仅凭这些信息无法判断，需要再看库存'],
      answer: 1,
      why: '安全性只排除坏状态，不问好事会不会发生。订单停在处理中、永远不完成，仍然安全，却不符合需求——这正是安全性与活性必须分开写的原因。'
    },

    terms: [
      { term: '安全性（Safety）', def: '要求坏事永不发生：每个可达状态都满足谓词，只要出现一个坏状态就能证伪。' },
      { term: '活性（Liveness）', def: '要求好事最终发生：在整条无限行为上求值，有限前缀里的「还没发生」证伪不了它。' },
      { term: '公平性（Fairness）', def: '对调度额外加上的假设，排除「一直可执行却永远不执行」的无限行为；常见弱公平性 WF 与强公平性 SF。' },
      { term: 'lasso 轨迹', def: '用有限前缀加「末态无限重复」表示的无限行为，便于在有限结构上检查活性。' },
      { term: '见证（Witness）', def: '一条能走到目标状态的路径；它证明「存在一条」，不证明「每一条都到得了」。' }
    ],

    l1: [
      { type: 'p', text: '实验里的 <code>↻</code> 很关键：它不只表示「只看前几步」，更明确约定末态会一直重复下去。安全性逐时刻检查：走到 <code>t2</code> 时库存已经变成 −1，超卖轨迹当场失败；活性检查的是「已受理订单最终离开处理中」，一直等待的轨迹虽然安全，却永远停在处理中，所以活性不成立。' },
      { type: 'p', text: '「反复重试但永不完成」这条轨迹更贴近真实故障：订单被受理，发货失败，于是回到待重试，重新调度之后又失败。每个状态都合法，库存也没变负，可它和「一直等待」一样永远完不成。这种情况最难在监控里看出来，因为每一步看上去都在「正常处理」。' },
      { type: 'p', text: '反过来，「很久之后才完成」提醒的是另一件事：只看前 3 步，两条轨迹一模一样，都停在处理中，区别要到第 4 步才出现。所以「当前还没完成」永远不足以得出结论。' },
      { type: 'list', items: [
        '安全性问的是：坏状态会不会出现？一个反例就够。',
        '可达性问的是：好状态有没有一条路能到？一条见证就够。',
        '活性问的是：在写明的假设下，好状态是不是终究会出现？这要检查整条无限行为，而且往往还要带上公平性假设。'
      ] },
      { type: 'p', text: '把这三个问题分开之后，很多争论会自行消失：「我测过，没超卖」回答的是第一个，「我跑通过一次完整下单」回答的是第二个，「用户投诉订单一直不发货」说的则是第三个。三句话都在谈「正确」，说的却不是一回事。' }
    ],

    l2: [
      { type: 'h', text: '从状态到无限行为' },
      { type: 'p', text: '设 <code>P</code> 是状态谓词，<code>Q</code> 是目标。安全性写成 <code>[]P</code>（每一步都成立），活性写成 <code>&lt;&gt;Q</code>（某一时刻终于成立），响应性写成 <code>[](P =&gt; &lt;&gt;Q)</code>（每次触发都最终得到回应）。TLA+ 以无限行为 <code>s0 → s1 → …</code> 作为求值单位，<code>[]</code> 与 <code>&lt;&gt;</code> 都在整条行为上定义，所以只看有限前缀，判断不了「最终」。' },
      { type: 'code', lang: 'tla+', code: [
        "Safety == [](stock >= 0)",
        "Liveness == <>(phase = \"done\")",
        "Response == [](accepted => <>(phase = \"done\"))",
        "Fairness == WF_vars(Commit)   \\* Commit 就是实验里的 Ship 发货动作",
        "Spec == Init /\\ [][Next]_vars /\\ Fairness",
      ].join("\n"), caption: '时序性质与公平性的常见写法（示意，本页未运行 TLC）。' },
      { type: 'h', text: '公平性：WF 与 SF' },
      { type: 'list', items: [
        '<strong>弱公平性（Weak Fairness，WF）</strong>：动作 A 从某一时刻起持续可执行，它在之后就必须无限多次发生。',
        '<strong>强公平性（Strong Fairness，SF）</strong>：A 在无限行为中无限多次可执行，它就必须无限多次发生，即使中间有时不能执行。'
      ] },
      { type: 'p', text: '用循环段检验这两条定义最直接。一直等待的轨迹在循环段里每时每刻都能执行 Ship，却一次也没有执行，同时违反 WF 与 SF。反复重试的轨迹在循环段里有时停在待重试（Ship 不可用），有时回到处理中（Ship 可用），所以这条轨迹不违反 WF——Ship 并非「持续」可执行；但「反复可执行」这一点成立，于是它违反了 SF。这个差别正说明 SF 强于 WF。' },
      { type: 'table', head: ['轨迹', '安全性', '活性', 'WF(Ship)', 'SF(Ship)'], rows: [
        ['一直等待', '满足', '违反', '违反', '违反'],
        ['反复重试但永不完成', '满足', '违反', '满足', '违反'],
        ['最终完成', '满足', '满足', '满足', '满足'],
        ['超卖', '违反', '满足（按本页定义）', '满足', '满足'],
        ['很久之后才完成', '满足', '满足', '满足', '满足']
      ], caption: '上表的判定都由本页逐条求值五条 lasso 轨迹算出。超卖那条的活性之所以「满足」，是因为它确实进入过完成状态；但安全漏洞已经足以否证系统，活性补不上这个缺口。' },
      { type: 'p', text: '<code>WF(Ship)</code> 排除的是「Ship 从某一刻起持续可执行，却永远不发生」的等待轨迹，SF 还会排除「反复可执行、反复被跳过」的重试轨迹。公平性只是对允许行为的限制，不是概率上的保证；Ship 确实发生了、却把库存扣成 −1 时，再公平也救不了安全性。' },
      { type: 'callout', tone: 'fact', title: 'TLC 的活性检查需要公平性', text: 'TLC 既能检查安全性，也能检查活性；检查活性时，必须把时序性质与公平性一起交给它，而且同样受状态规模限制。存在一条好路径，并不等于「所有公平行为都会完成」。' },
      { type: 'callout', tone: 'experience', title: '工程上的折中：先找见证', text: '成本更低的做法是先用见证检查关键的好状态是否可达，必要时再做带公平性的完整检查。v1 把这种习惯追溯到 Quint 社区的讨论，它并非工具强制要求的规则。' },
      { type: 'p', text: '见证的写法反着来：把「永远到不了 Good」（<code>[] ~ReachedGood</code>）当作不变量交给模型检验器，反例的终点就是一条到达 Good 的路径。本页的「可达性见证」按钮做的正是这件事：在订单状态机上真实跑一遍 BFS，把反例路径当作见证显示出来。它证明的只是可达性（存在一条路），并不证明每条公平行为都会到达。' }
    ],

    l3: [
      { type: 'h', text: '公式在无限行为上求值' },
      { type: 'p', text: '在 TLA+ 里，行为是无限的状态序列；<code>[]F</code> 表示 F 在每个后缀上都成立，<code>&lt;&gt;F</code> 表示 F 在某个后缀上成立，两者互为对偶：<code>&lt;&gt;F == ~[]~F</code>。响应性 <code>[](P =&gt; &lt;&gt;Q)</code> 允许 Q 任意晚发生，只要不是永远不发生——这正是有限前缀证伪不了它的原因。本章的 lasso 轨迹用有限前缀加末态重复，把具体的无限行为紧凑地写了出来。' },
      { type: 'p', text: '公平性有两个标准定义。记 <code>&lt;&lt;A&gt;&gt;_v</code> 为「A 发生，并且变量 v 确实改变」，则：' },
      { type: 'code', lang: 'tla+', code: [
        "WeakFair_v(A) == <>[](ENABLED <<A>>_v) => []<><<A>>_v",
        "StrongFair_v(A) == []<>(ENABLED <<A>>_v) => []<><<A>>_v",
      ].join("\n"), caption: '弱公平性与强公平性的展开式。WF_、SF_ 是 TLA+ 的内建语法，不能自行定义同名算符，所以这里的展开式改用普通算符名；实际规约里直接写 WF_vars(A)、SF_vars(A)。' },
      { type: 'p', text: 'WF 要求动作持续可执行时必须无限多次发生，SF 要求动作无限多次可执行时必须无限多次发生，所以 SF 强于 WF。见证只证明有一条路径能到 Good，并没有排除另一条无限等待的轨迹。要断言「所有公平行为最终完成」，得检查 <code>Fairness /\\ Spec =&gt; &lt;&gt;Q</code> 这个全称命题；TLC 能做带公平性的检查，但只覆盖给定的模型、配置与状态空间。' },
      { type: 'p', text: '别把 <code>[]&lt;&gt;Q</code> 和 <code>&lt;&gt;[]Q</code> 混为一谈：前者说 Q 无限多次成立，后者说从某一刻起永远成立。要表达「每个请求各自得到回应」，得把请求放进状态里，并按标识符建模——本页只有一个订单，「最终完成」写起来才这么省事；换成一千个请求，性质就得改成对每个请求分别检查。' },
      { type: 'callout', tone: 'warn', title: '有限时间没完成 ≠ 违反无界活性', text: '工程上常说「支付后 30 秒还没完成就是缺陷」，那是一条带时间界限的活性或服务目标，与 <code>&lt;&gt;Q</code> 不同：<code>&lt;&gt;Q</code> 允许任意长的等待，只要不是永远等下去。本页的「很久之后才完成」轨迹正是这个差别的例子——前 3 步看不出区别，第 4 步才完成。把 SLA 写成安全性或有限前缀的性质，会得到完全不同的结论。' },
      { type: 'callout', tone: 'fact', title: '出处与边界', text: '行为、时序公式与 WF/SF 的定义见 Leslie Lamport《Specifying Systems》；TLC 的能力范围见 TLA+ Tools 页面。本页实验逐条求值五条教学 lasso 轨迹，另用 BFS 在订单状态机上真实搜索见证；它不是 TLC 或 TLAPS 的实时结果，也没有穷举所有无限行为。' }
    ],

    report: {
      checked: '五条教学 lasso 轨迹上的安全性（库存 ≥ 0）、活性（最终进入完成状态）与 WF/SF(Ship)，外加用 BFS 在订单状态机上真实搜出的可达性见证。',
      scope: '五条 lasso 轨迹：一直等待、反复重试但永不完成、最终完成、超卖、很久之后才完成。可达性搜索的深度上限 12、状态预算 400。',
      assumptions: '订单只有一个、库存一件；每步只发生一个动作；lasso 用末态无限重复表示无限行为；公平性判定只按循环段里 Ship 是否可执行、是否发生来计算。',
      result: '发现反例：超卖轨迹违反了安全性（库存 −1）；一直等待与反复重试的轨迹安全性都满足，活性都不成立，前者同时违反 WF 与 SF，后者只违反 SF。在写明的范围内找到见证：订单状态机上存在一条到达完成状态的可达路径，但它不证明所有公平行为都会完成。',
      evidence: '每条轨迹显示逐步状态、安全性 / 活性 / WF / SF 的逐项判定与循环起点；可达性搜索显示 status、访问状态数与见证路径。所有判定由 FM.labKernels.ch04 当次算出。',
      unchecked: '没有穷举所有无限行为；不检查真实调度器是否公平；不调用 TLC 或 TLAPS；不覆盖多订单、超时重试与消息乱序；不把有限时间内未完成当成活性反例。'
    },

    boundary: {
      checked: [
        '五条 lasso 轨迹的安全性、活性与 WF/SF 判定逐条算出，循环段（loopFrom）在界面上标出。',
        '「反复重试但永不完成」与「一直等待」的公平性判定不同：前者满足 WF、违反 SF，后者两者都违反。',
        '可达性见证由 FM.engine.bfs 在订单状态机上真实搜索得到，不是预置路径。'
      ],
      unchecked: [
        '没有穷举所有允许的无限行为；「有一条完成轨迹」不证明所有公平行为都会最终完成。',
        '不检查真实系统的调度器是否公平，也不调用 TLC 或 TLAPS 做活性检查；公平性判定是简化的教学规则。',
        '不覆盖多订单、请求失败、超时重试、消息乱序等更复杂的行为，也不把有限时间内未完成等同于违反无界活性。'
      ]
    },

    sources: [
      { label: 'Leslie Lamport · Specifying Systems', url: 'https://lamport.azurewebsites.net/tla/book.html', note: '行为、时序公式、WF/SF 与公平性的经典教材，作者主页提供免费电子版。' },
      { label: 'Leslie Lamport · TLA+ Tools（TLC / Apalache / TLAPS）', url: 'https://lamport.azurewebsites.net/tla/tools.html', note: '官方工具说明：TLC 是显式状态模型检验器，可检查安全性与活性。' },
      { label: 'Quint · Checking Properties', url: 'https://quint.sh/docs/checking-properties', note: 'Quint 官方文档对性质检查的说明；v1 用它作为见证这一工程习惯的参考线索。' }
    ],

    lab: {
      name: '五条无限轨迹与三个问题',
      brief: '逐条切换轨迹，先只看安全性，再看活性；打开公平性视角，比较 WF 与 SF 的差别。最后用可达性搜索找一条真实见证，并回答「有限时间没完成」到底说明了什么。',
      kind: 'real',
      mount(root, api) {
        const K = FM.labKernels.ch04;
        let current = 'wait';
        let fairnessMode = 'off';
        let prefixLen = 2;
        const seen = new Set(['wait']);
        let completed = false;

        root.innerHTML = [
          '<div class="stack ch04-lab">',
          '  <div class="panel">',
          '    <div class="label">选择一条无限轨迹（末态无限重复）</div>',
          '    <div class="choices ch04-traces" data-traces role="group" aria-label="选择一条无限轨迹"></div>',
          '  </div>',
          '  <div class="panel">',
          '    <div class="label">假设</div>',
          '    <div class="ch04-fair" role="group" aria-label="公平性假设">',
          '      <button type="button" class="btn secondary" data-fair="off">不假设公平性</button>',
          '      <button type="button" class="btn secondary" data-fair="wf">假设 WF(Ship)</button>',
          '      <button type="button" class="btn secondary" data-fair="sf">假设 SF(Ship)</button>',
          '    </div>',
          '  </div>',
          '  <div class="scene">',
          '    <div class="label" data-title>当前轨迹</div>',
          '    <div data-timeline></div>',
          '    <p class="small">循环从标出的那一步开始，末态会一直重复；<span aria-hidden="true">↻</span> 是整个实验的关键，安全性、活性与公平性都在这条完整的无限行为上求值。</p>',
          '    <div data-verdicts></div>',
          '  </div>',
          '  <div class="panel ch04-questions">',
          '    <div class="label">三个不同的问题</div>',
          '    <div data-questions></div>',
          '    <div class="feedback" data-feedback role="status" aria-live="polite" aria-atomic="true"></div>',
          '  </div>',
          '  <div class="panel">',
          '    <div class="label">可达性见证：真的搜一次</div>',
          '    <p class="small">把「还没到达目标」当作不变量交给 BFS，反例的终点就是一条路径。这一步在订单状态机上真实搜索，结果不是预置答案。</p>',
          '    <div class="actions">',
          '      <button type="button" class="btn secondary" data-act="witness-done">搜索：有没有一条到「完成」的路径</button>',
          '      <button type="button" class="btn secondary" data-act="witness-bad">搜索：有没有一条库存为负的路径</button>',
          '    </div>',
          '    <div data-witness></div>',
          '  </div>',
          '  <div class="panel">',
          '    <div class="label">只看前几步会怎样</div>',
          '    <p class="small">截取当前轨迹的一段有限前缀，看它能不能推出「最终会完成」：前缀越长看到的越多，但永远是有限的。</p>',
          '    <label class="ch04-range" for="ch04-prefix"><span class="label">前缀步数</span><input type="range" id="ch04-prefix" data-prefix min="0" max="4" step="1" value="2"></label>',
          '    <div data-prefix-out></div>',
          '  </div>',
          '</div>'
        ].join('\n');

        const ui = {
          traces: root.querySelector('[data-traces]'),
          title: root.querySelector('[data-title]'),
          timeline: root.querySelector('[data-timeline]'),
          verdicts: root.querySelector('[data-verdicts]'),
          questions: root.querySelector('[data-questions]'),
          feedback: root.querySelector('[data-feedback]'),
          witness: root.querySelector('[data-witness]'),
          prefix: root.querySelector('[data-prefix]'),
          prefixOut: root.querySelector('[data-prefix-out]')
        };

        function markDone() {
          if (!completed) { completed = true; api.complete(); }
        }

        function renderTraces() {
          ui.traces.innerHTML = K.traces.map((item) => {
            const on = item.name === current;
            return '<button type="button" class="choice" data-trace="' + item.name + '" aria-pressed="' + on + '">' +
              '<span class="letter">' + (on ? '●' : '○') + '</span>' +
              '<span><strong>' + item.label + '</strong><br><span class="small">' + item.note + '</span></span></button>';
          }).join('');
        }

        function statusOf(ok, yes, no) {
          return '<span class="status ' + (ok ? 'good' : 'bad') + '">' + (ok ? yes : no) + '</span>';
        }

        function renderTimeline(lasso) {
          const tokens = lasso.steps.map((item, index) => {
            const bad = item.state.stock < 0;
            const good = item.state.phase === 'done';
            const cls = bad ? 'bad' : good ? 'good' : (index === 0 ? 'active' : '');
            return '<span class="token ' + cls + '">t' + index + ' · ' + K.phaseLabel[item.state.phase] + ' · 库存 ' + item.state.stock + '</span>';
          }).join('<span class="arr" aria-hidden="true">→</span>');
          const spoken = lasso.steps.map((item, index) => 't' + index + ' ' + K.phaseLabel[item.state.phase] + ' 库存 ' + item.state.stock).join('，');
          ui.timeline.innerHTML = '<div class="timeline" role="group" aria-label="无限行为：' + spoken + '，之后从 t' + lasso.loopFrom + ' 起无限重复">' + tokens +
            '<span class="arr" aria-hidden="true">↻</span><span class="token">t' + lasso.loopFrom + ' 起无限重复</span></div>';
        }

        function renderVerdicts(verdict) {
          const fairOn = fairnessMode !== 'off';
          const wf = verdict.fairness.wf;
          const sf = verdict.fairness.sf;
          const activeFair = fairnessMode === 'sf' ? sf : wf;
          const fairName = fairnessMode === 'sf' ? 'SF' : 'WF';
          const liveOk = fairOn && !activeFair.ok ? null : verdict.liveness.ok;
          const liveLabel = liveOk === null
            ? '<span class="status warm">被 ' + fairName + ' 假设排除</span>'
            : statusOf(Boolean(liveOk), '满足（此轨迹）', '违反（此轨迹）');
          const liveNote = liveOk === null
            ? '这条轨迹本身不完成，却违反了 ' + fairName + '(Ship)，在该假设下不能拿来当活性的反例。注意这只是排除了一条轨迹，并不证明所有公平行为都会完成。'
            : verdict.liveness.detail;
          const fairCell = fairnessMode === 'off'
            ? '<span class="status">未假设</span><span class="small">公平性视角关闭，只按轨迹本身求值；选一条假设再看。</span>'
            : (fairnessMode === 'wf'
              ? statusOf(wf.ok, '满足 WF(Ship)', '违反 WF(Ship)') + '<span class="small">' + wf.detail + '</span>'
              : statusOf(sf.ok, '满足 SF(Ship)', '违反 SF(Ship)') + '<span class="small">' + sf.detail + '</span>');
          ui.verdicts.innerHTML = '<div class="ch04-verdicts">' +
            '<div class="ch04-cell"><span class="label">安全性 · 库存永不为负</span>' + statusOf(verdict.safety.ok, '满足（此轨迹）', '违反（此轨迹）') + '<span class="small">' + verdict.safety.detail + '</span></div>' +
            '<div class="ch04-cell"><span class="label">活性 · 最终进入完成状态</span>' + liveLabel + '<span class="small">' + liveNote + '</span></div>' +
            '<div class="ch04-cell"><span class="label">公平性 · 循环段</span>' + fairCell + '</div>' +
            '</div>';
        }

        function renderQuestions() {
          const judged = K.judge({ trace: current, fairness: fairnessMode });
          const ANSWER = {
            'counterexample': { text: '发现反例', tone: 'bad' },
            'no-counterexample': { text: '这条轨迹上没有反例', tone: 'good' },
            'witness-found': { text: '这条轨迹就是一份见证', tone: 'good' },
            'no-witness-in-this-trace': { text: '这条轨迹上没有见证', tone: 'bad' },
            'fairness-excludes-this-trace': { text: '被公平性假设排除', tone: 'warm' },
            'need-universal-check': { text: '仍需全称检查', tone: 'warm' },
            'assumption-missing': { text: '缺少公平性假设', tone: 'warm' }
          };
          const rows = ['safety', 'reachability', 'guarantee'].map((key) => {
            const item = judged.questions[key];
            const answer = ANSWER[item.answer] || { text: item.answer, tone: '' };
            return '<div class="ch04-question"><span class="label">' + item.question + '</span>' +
              '<span class="status ' + answer.tone + '">' + answer.text + '</span>' +
              '<span class="small"><code>' + item.answer + '</code> · ' + item.detail + '</span></div>';
          }).join('');
          ui.questions.innerHTML = rows;
          return judged;
        }

        function renderFeedback(judged) {
          const verdict = judged.verdict;
          let title = '';
          let body = '';
          let tone = '';
          if (!verdict.safety.ok) {
            tone = 'bad';
            title = '安全性已经违反，公平性救不了';
            body = verdict.safety.detail + ' ' + (verdict.liveness.ok ? '它确实完成了，但库存是错的。' : '');
          } else if (!verdict.liveness.ok && judged.assumeFair && !(judged.fairness === 'sf' ? verdict.fairness.sf.ok : verdict.fairness.wf.ok)) {
            tone = 'warm';
            title = (judged.fairness === 'sf' && verdict.fairness.wf.ok ? 'SF 排除了这条重试轨迹' : '公平性排除了这条等待轨迹');
            body = '假设成立时，这条轨迹就不再参与活性讨论。但排除它并不证明「所有公平行为都会完成」，还得逐一检查其他行为。';
          } else if (!verdict.liveness.ok) {
            tone = 'warm';
            title = '安全，活性却不成立';
            body = '库存始终没变负，可订单永远停在「' + K.phaseLabel[K.traceByName(current).steps[K.traceByName(current).steps.length - 1].state.phase] + '」。没有出错，不等于会完成。';
          } else if (verdict.liveness.ok && !verdict.fairness.shippedInLoop) {
            tone = 'warm';
            title = '安全 + 会完成（仅此轨迹）';
            body = '这条轨迹安全、会完成，也满足公平性，算得上一份可达性见证：确实存在一条好路径。但不能据此断言所有公平行为都会完成。';
          } else {
            tone = 'good';
            title = '安全 + 会完成（仅此轨迹）';
            body = '这条轨迹安全、会完成，也满足公平性，算得上一份可达性见证：确实存在一条好路径。但不能据此断言所有公平行为都会完成。';
          }
          ui.feedback.className = 'feedback' + (tone ? ' ' + tone : '');
          const strong = document.createElement('strong');
          strong.textContent = title;
          const span = document.createElement('span');
          span.textContent = ' ' + body;
          ui.feedback.replaceChildren(strong, span);
        }

        function renderPrefix(lasso) {
          const max = lasso.steps.length - 1;
          ui.prefix.max = String(max);
          if (prefixLen > max) prefixLen = max;
          ui.prefix.value = String(prefixLen);
          const result = K.prefixCheck(current, prefixLen);
          ui.prefixOut.innerHTML = '<div class="feedback ' + (result.sawDone ? 'good' : 'warm') + '"><strong>前 ' + result.prefixLength + ' 步' + (result.sawDone ? '：看到完成了' : '：只看到处理中') + '</strong><span> ' + result.conclusion + '</span></div>';
        }

        function render() {
          const lasso = K.traceByName(current);
          const verdict = K.lassoVerdicts(lasso);
          renderTraces();
          Array.from(root.querySelectorAll('[data-fair]')).forEach((btn) => {
            btn.setAttribute('aria-pressed', btn.dataset.fair === fairnessMode ? 'true' : 'false');
          });
          ui.title.textContent = '当前轨迹：' + lasso.label;
          renderTimeline(lasso);
          renderVerdicts(verdict);
          renderFeedback(renderQuestions());
          renderPrefix(lasso);
        }

        function runWitness(goal) {
          // 按当前轨迹的版本与初始库存去搜：切到「超卖」再看，就能搜到那条负库存路径。
          const lasso = K.traceByName(current);
          const result = K.reachability({ goal: goal, variant: lasso.variant, stock: lasso.stock, depthLimit: 12, stateLimit: 400 });
          if (result.status === 'violation') {
            const found = result.found;
            const trace = found.path.filter((step) => step.depth > 0).map((step) => step.label).join(' → ');
            ui.witness.innerHTML = '<div class="feedback ' + (goal === 'done' ? 'good' : 'bad') + '"><strong>' +
              (goal === 'done' ? '找到一条完成路径（见证）' : '找到一条库存为负的路径（反例）') + '</strong><span> ' +
              (goal === 'done'
                ? '路径：' + trace + '，' + found.depth + ' 步。访问了 ' + result.stateCount + ' 个状态，合并 ' + result.duplicateEdges + ' 条重复边。这证明的是「存在一条」，而不是「每一条都会」。'
                : '路径：' + trace + '，' + found.depth + ' 步达到 stock = ' + found.state.stock + '。当前轨迹是「' + lasso.label + '」，起始库存 ' + lasso.stock + '。') +
              '</span></div>';
          } else if (result.status === 'complete') {
            ui.witness.innerHTML = '<div class="feedback warm"><strong>范围内的 ' + result.stateCount + ' 个可达状态都检查完了，没有找到目标</strong><span> 这次搜索没有找到' + (goal === 'done' ? '完成状态' : '负库存状态') + '，但结论只覆盖这个有限模型（深度上限 12、状态预算 400）。</span></div>';
          } else {
            ui.witness.innerHTML = '<div class="feedback warm"><strong>检查未完成：' + result.status + '</strong><span> 深度上限或状态预算截断了这次探索：既没有找到目标，也没有走完范围。</span></div>';
          }
          if (result.status === 'violation') markDone();
        }

        function onClick(event) {
          const target = event.target instanceof Element ? event.target : null;
          if (!target) return;
          const traceBtn = target.closest('[data-trace]');
          if (traceBtn) {
            if (traceBtn.dataset.trace === current) return;
            current = traceBtn.dataset.trace;
            seen.add(current);
            prefixLen = 2;
            render();
            if (seen.size >= K.traces.length) markDone();
            return;
          }
          const fairBtn = target.closest('[data-fair]');
          if (fairBtn) { fairnessMode = fairBtn.dataset.fair; render(); return; }
          const act = target.closest('[data-act]');
          if (act) {
            if (act.dataset.act === 'witness-done') { runWitness('done'); return; }
            if (act.dataset.act === 'witness-bad') { runWitness('bad-stock'); return; }
          }
        }

        function onInput(event) {
          if (event.target === ui.prefix) {
            prefixLen = Number(ui.prefix.value);
            renderPrefix(K.traceByName(current));
          }
        }

        root.addEventListener('click', onClick);
        root.addEventListener('input', onInput);
        api.onCleanup(() => {
          root.removeEventListener('click', onClick);
          root.removeEventListener('input', onInput);
        });

        render();
      }
    }
  });
})();
