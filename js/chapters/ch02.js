(() => {
  window.FM = window.FM || { chapters: [] };
  const FM = window.FM;
  if (!FM.labKernels) FM.labKernels = {};

  /* ------------------------------------------------------------------------
     可测逻辑：库存 / 订单状态机、三种实现、两条不变量、随机序列与 BFS。
     全部是纯函数，mount 只做渲染。Node 里的 tools/tests/ch02.js 直接调用。
     ------------------------------------------------------------------------ */

  const CUSTOMERS = ['A', 'B'];

  const VARIANTS = {
    stale: {
      label: '缺陷版：提交沿用读取时的判断',
      note: '提交只查「读取那一刻见过库存」，不重新看当前 stock。',
      bug: true
    },
    clamp: {
      label: '夹紧版：把库存夹到 0，订单照建',
      note: '提交仍按旧判断执行，库存取 max(0, stock − 1)，订单照建一张。',
      bug: true
    },
    guarded: {
      label: '修复版：提交前重新检查库存',
      note: '提交要求当前 stock > 0，否则把这次请求标成拒绝。',
      bug: false
    }
  };

  const ACTIONS = [
    { id: 'readA', actor: 0, kind: 'read', label: 'A 读取库存' },
    { id: 'readB', actor: 1, kind: 'read', label: 'B 读取库存' },
    { id: 'commitA', actor: 0, kind: 'commit', label: 'A 提交购买' },
    { id: 'commitB', actor: 1, kind: 'commit', label: 'B 提交购买' }
  ];

  const ACTION_BY_ID = {};
  ACTIONS.forEach((action) => { ACTION_BY_ID[action.id] = action; });

  function initialState(stock) {
    return { stock: stock, seen: [false, false], phase: ['idle', 'idle'] };
  }

  function keyOf(state) {
    return state.stock + '|' + state.phase.join(',') + '|' + state.seen.map((v) => (v ? 1 : 0)).join(',');
  }

  /** 已生成的订单：每一次进入 done 就对应一张订单，与库存字段无关。 */
  function ordersOf(state) {
    const list = [];
    state.phase.forEach((phase, index) => { if (phase === 'done') list.push(CUSTOMERS[index]); });
    return list;
  }

  /** 两条不变量分开算：库存字段与订单数量是两件事。 */
  function invariantsOf(state, initialStock) {
    const orders = ordersOf(state);
    return {
      stock: state.stock,
      orders: orders.length,
      initialStock: initialStock,
      stockOk: state.stock >= 0,
      salesOk: orders.length <= initialStock,
      orderLabels: orders
    };
  }

  function legalActions(state) {
    const out = [];
    ACTIONS.forEach((action) => {
      const phase = state.phase[action.actor];
      if (action.kind === 'read' && phase === 'idle') out.push(action);
      if (action.kind === 'commit' && phase === 'read') out.push(action);
    });
    return out;
  }

  /** 一步动作：读取只记判断，提交按当前实现版本处理。守卫不成立返回 null。 */
  function apply(state, id, variant) {
    const action = ACTION_BY_ID[id];
    if (!action) return null;
    const actor = action.actor;
    if (action.kind === 'read') {
      if (state.phase[actor] !== 'idle') return null;
      const seen = state.seen.slice();
      seen[actor] = state.stock > 0;
      const phase = state.phase.slice();
      phase[actor] = 'read';
      return { stock: state.stock, seen: seen, phase: phase, outcome: 'read' };
    }
    if (state.phase[actor] !== 'read') return null;
    const phase = state.phase.slice();
    let stock = state.stock;
    if (variant === 'guarded') {
      if (stock > 0) {
        stock -= 1;
        phase[actor] = 'done';
        return { stock: stock, seen: state.seen.slice(), phase: phase, outcome: 'sold' };
      }
      phase[actor] = 'rejected';
      return { stock: stock, seen: state.seen.slice(), phase: phase, outcome: 'rejected' };
    }
    if (!state.seen[actor]) {
      phase[actor] = 'rejected';
      return { stock: stock, seen: state.seen.slice(), phase: phase, outcome: 'rejected' };
    }
    stock = variant === 'clamp' ? Math.max(0, stock - 1) : stock - 1;
    phase[actor] = 'done';
    return { stock: stock, seen: state.seen.slice(), phase: phase, outcome: 'sold' };
  }

  /** BFS 用的后继：每条边带动作名。 */
  function expand(state, variant) {
    const out = [];
    legalActions(state).forEach((action) => {
      const next = apply(state, action.id, variant);
      if (next) out.push({ state: next, label: action.label });
    });
    return out;
  }

  /** 回放一条给定动作序列，逐步检查守卫，并记录每一步之后的状态。 */
  function replay(options) {
    const opts = options || {};
    const variant = VARIANTS[opts.variant] ? opts.variant : 'guarded';
    const stock = Number.isFinite(opts.stock) ? opts.stock : 1;
    const ids = Array.isArray(opts.actions) ? opts.actions : [];
    let state = initialState(stock);
    const states = [state];
    const steps = [];
    for (let i = 0; i < ids.length; i += 1) {
      const action = ACTION_BY_ID[ids[i]];
      const label = action ? action.label : ids[i];
      const next = apply(state, ids[i], variant);
      if (!next) {
        steps.push({ index: i, action: ids[i], label: label, blocked: true });
        return { states: states, steps: steps, blockedAt: i, variant: variant, stock: stock, actions: ids.slice() };
      }
      state = next;
      states.push(state);
      steps.push({ index: i, action: ids[i], label: label, blocked: false, outcome: state.outcome, invariants: invariantsOf(state, stock) });
    }
    return { states: states, steps: steps, blockedAt: -1, variant: variant, stock: stock, actions: ids.slice() };
  }

  /** 随机生成合法动作序列：每一步只从当前可用动作里挑，种子决定整串结果。 */
  function randomSequences(options) {
    const opts = options || {};
    const variant = VARIANTS[opts.variant] ? opts.variant : 'clamp';
    const stock = Number.isFinite(opts.stock) ? opts.stock : 1;
    const count = Math.max(1, Math.min(200, Number.isFinite(opts.count) ? Math.floor(opts.count) : 40));
    const maxSteps = Math.max(1, Math.min(20, Number.isFinite(opts.maxSteps) ? Math.floor(opts.maxSteps) : 6));
    const seedText = String(opts.seed == null ? 'ch05-oversell' : opts.seed);
    const rng = FM.engine.rng(seedText);
    const traces = [];
    let stockViolations = 0;
    let salesViolations = 0;
    let firstViolation = null;
    for (let index = 0; index < count; index += 1) {
      let state = initialState(stock);
      const states = [state];
      const ids = [];
      let stopped = 'step-limit';
      for (let step = 0; step < maxSteps; step += 1) {
        const legal = legalActions(state);
        if (!legal.length) { stopped = 'dead-end'; break; }
        const choice = legal[rng.int(0, legal.length - 1)];
        state = apply(state, choice.id, variant);
        states.push(state);
        ids.push(choice.id);
      }
      let violation = null;
      for (let i = 0; i < states.length; i += 1) {
        const inv = invariantsOf(states[i], stock);
        if (!inv.stockOk || !inv.salesOk) { violation = { index: i, invariants: inv }; break; }
      }
      if (violation) {
        if (!violation.invariants.stockOk) stockViolations += 1;
        if (!violation.invariants.salesOk) salesViolations += 1;
        if (!firstViolation) firstViolation = { traceIndex: index, actions: ids.slice(), states: states, violation: violation };
      }
      traces.push({ index: index, actions: ids, states: states, stopped: stopped, violation: violation });
    }
    return {
      variant: variant,
      stock: stock,
      count: count,
      maxSteps: maxSteps,
      seedText: seedText,
      traces: traces,
      traceCount: traces.length,
      stockViolations: stockViolations,
      salesViolations: salesViolations,
      violatedTraces: traces.filter((trace) => Boolean(trace.violation)).length,
      firstViolation: firstViolation
    };
  }

  /** 系统探索：FM.engine.bfs 枚举全部允许的后继状态。 */
  function explore(options) {
    const opts = options || {};
    const variant = VARIANTS[opts.variant] ? opts.variant : 'clamp';
    const stock = Number.isFinite(opts.stock) ? opts.stock : 1;
    const checkStock = opts.checkStock !== false;
    const checkSales = opts.checkSales !== false;
    const depthLimit = Number.isFinite(opts.depthLimit) ? opts.depthLimit : 12;
    const stateLimit = Number.isFinite(opts.stateLimit) ? opts.stateLimit : 2000;
    const result = FM.engine.bfs({
      start: initialState(stock),
      expand: (state) => expand(state, variant),
      key: keyOf,
      invariant: (state) => {
        const inv = invariantsOf(state, stock);
        return (!checkStock || inv.stockOk) && (!checkSales || inv.salesOk);
      },
      depthLimit: depthLimit,
      stateLimit: stateLimit
    });
    let violation = null;
    if (result.violation) {
      const inv = invariantsOf(result.violation.state, stock);
      violation = {
        stockOk: inv.stockOk,
        salesOk: inv.salesOk,
        stock: inv.stock,
        orders: inv.orders,
        initialStock: inv.initialStock,
        depth: result.violation.depth,
        path: result.violation.path
      };
    }
    return {
      variant: variant,
      stock: stock,
      checkStock: checkStock,
      checkSales: checkSales,
      depthLimit: depthLimit,
      stateLimit: stateLimit,
      status: result.status,
      stateCount: result.stateCount,
      duplicateEdges: result.duplicateEdges,
      maxDepth: result.maxDepth,
      truncated: result.truncated,
      violation: violation
    };
  }

  FM.labKernels.ch02 = {
    customers: CUSTOMERS.slice(),
    variants: VARIANTS,
    actions: ACTIONS,
    initialState: initialState,
    keyOf: keyOf,
    ordersOf: ordersOf,
    invariantsOf: invariantsOf,
    legalActions: legalActions,
    apply: apply,
    expand: expand,
    replay: replay,
    randomSequences: randomSequences,
    explore: explore
  };

  FM.chapters.push({
    id: 'ch02',
    order: 5,
    phase: 3,
    stage: '理解交错',
    nav: '只剩一件，谁能买到？',
    title: '只剩一件商品，谁能买到？',
    lede: '同一段程序，换一种执行顺序，结果就可能完全不同：库存字段还是 0，订单却已经卖出了两件。',
    conclusion: '只看单个操作是否合法，看不出多个操作交错之后会落到什么状态。把库存、读取结果和提交阶段都写进状态，再检查两条彼此独立的不变量：库存不得为负，成功订单数不得超过初始库存。执行顺序不靠人脑推演——随机轨迹能把超卖撞出来，系统探索能把给定范围内的每个可达状态走完。两种做法给出的结论分量不同：找到反例就否证了这条性质，走完范围也只能说明这个模型、这组不变量下没有反例。',
    story: '商店只剩一件商品。A 和 B 同时打开购买页，程序先读取库存做出判断，再提交扣减；两人看到的库存都大于零，接下来会发生什么？如果实现把库存夹到 0，页面上就一个负数都看不到，可两张订单照样都建了出来。',

    frame: {
      object: '两位顾客各自读取、提交同一件库存并创建订单，以及这些操作所有允许的交错。',
      property: '每个可达状态都满足两条不变量：库存 stock ≥ 0，成功订单数不超过初始库存。',
      exploration: '手动选择操作顺序，按种子随机生成合法的动作轨迹，再用 BFS 枚举全部允许的后继状态。',
      oracle: '两条不变量分别计算：一条读库存字段，一条数已创建订单；只查其中一条，就会放过夹紧版。',
      evidence: '随机轨迹找到反例，只证明存在一条坏交错；BFS 走空，也只说明这个有限模型的全部可达状态都检查过。'
    },

    predict: {
      question: '两位顾客都读到库存 1，随后各自提交；实现把库存写成 max(0, stock − 1)，页面上的库存永远是 0。这算不算超卖？',
      choices: ['不算，库存没有变成负数', '算，因为建了两张订单，而初始库存只有一件', '要等看到订单金额才能判断'],
      answer: 1,
      why: '超卖的业务定义是卖出的数量超过库存。夹紧写法把负数藏在库存字段里，订单照建；只查 stock ≥ 0，这种情况就会被全部放过。'
    },

    terms: [
      { term: '状态（State）', def: '某一时刻各状态变量取值的快照：剩余库存、每位顾客读取时的判断、每位顾客走到了哪一步。' },
      { term: '动作（Action）', def: '一步状态转换，由守卫与更新两部分组成；守卫不成立时这一步不允许发生。' },
      { term: '守卫（Guard）', def: '动作能否执行的前置条件。提交动作的守卫写读取时的判断、还是写当前库存，这决定了会不会超卖。' },
      { term: '交错（Interleaving）', def: '多个并发操作的执行顺序：每一步只发生一个动作，但先做哪一个可以有多种选择。' },
      { term: '不变量（Invariant）', def: '每个可达状态都必须满足的谓词。库存非负、订单数不超过初始库存，是两条彼此独立的谓词。' }
    ],

    l1: [
      { type: 'p', text: '两次读取都可能发生在任何一次提交之前：A 读到 1，B 也读到 1，两人都按各自读取时的判断去扣减。单看每个动作都没写错——读取如实报告了库存，提交也真的减了 1；出问题的是顺序：在「读到什么」和「提交时库存是多少」之间，插进了别人的动作。' },
      { type: 'p', text: '更麻烦的是第二种失败，它比库存变成 −1 更难发现。有的实现会把库存夹到 0：<code>stock = max(0, stock − 1)</code>。页面上再也看不到负数，可两次提交各自创建了一张订单，卖出了两件，而初始库存只有一件。只查 <code>stock ≥ 0</code> 这一条，这种实现就会一路通过。' },
      { type: 'p', text: '所以要判断超卖，两条不变量缺一不可：库存不得为负，查的是库存字段；成功订单数不得超过初始库存，查的是业务结果。字段干净，不代表结果正确。' },
      { type: 'list', items: [
        '状态至少要写出三项：剩余库存、每位顾客读到了什么、每位顾客走到了哪一步。',
        '动作要写清两件事：什么条件下能做（守卫），做完之后状态怎么变（更新）。',
        '交错让每一步只发生一个动作，而先做哪一步并不预先规定。',
        '两条不变量分开算：一条成立，不代表另一条也成立。'
      ] },
      { type: 'p', text: '人脑推演两三个动作还应付得来，动作一多就得换一种方式：先让程序按种子随机生成合法轨迹，把坏交错撞出来；再让程序把给定范围内的所有后继状态走一遍。前一种做法撞到的是「存在一条坏交错」，后一种做法走完的只是「这个范围内没有坏状态」，两种结论的分量完全不同。' }
    ],

    l2: [
      { type: 'h', text: '把一次购买拆成有守卫的动作' },
      { type: 'p', text: '模型里的状态只保留做判断需要的那几项：<code>stock</code>（库存）、<code>seenA</code> / <code>seenB</code>（读取那一刻的判断）、<code>phaseA</code> / <code>phaseB</code>（未读、已读、已提交或已拒绝）。初始状态取 <code>stock = 1</code>，两人都未读。每个动作都由<strong>守卫</strong>和<strong>更新</strong>两部分组成：守卫为真才允许发生，发生之后状态按更新规则改写。' },
      { type: 'table', head: ['动作', '守卫（何时可执行）', '更新'], rows: [
        ['ReadA / ReadB', 'phase = idle', 'seen := (stock &gt; 0)；phase := read'],
        ['Commit（缺陷版）', 'phase = read 且 seen', 'stock := stock − 1；phase := done'],
        ['Commit（夹紧版）', 'phase = read 且 seen', 'stock := max(0, stock − 1)；phase := done'],
        ['Commit（修复版，有货）', 'phase = read 且当前 stock &gt; 0', 'stock := stock − 1；phase := done'],
        ['Commit（修复版，无货）', 'phase = read 且 stock = 0', 'phase := rejected，不扣减也不建订单']
      ], caption: 'B 的动作与 A 对称，表中未列出的变量保持不变。缺陷版与夹紧版都只看读取时的判断；夹紧版把负库存藏了起来，于是订单不变量成了唯一能发现它的检查。' },
      { type: 'p', text: '「提交时重新检查库存」并不神秘：把缺陷版守卫里的 <code>seenA</code> 换成当前状态上的 <code>stock &gt; 0</code> 即可。A 先提交，把 stock 扣到 0，B 的提交守卫随即不成立，这次请求只会被标成拒绝。' },
      { type: 'code', lang: 'js', code: [
        "// 读—检查—写：检查用的是旧读数，写的时候库存可能已经变了",
        "const before = await db.get('SELECT stock FROM items WHERE id = 1');",
        "if (before.stock > 0) {",
        "  await db.run('UPDATE items SET stock = stock - 1 WHERE id = 1');",
        "  await db.run('INSERT INTO orders (item_id, customer) VALUES (1, ?)', [customer]);",
        "}",
        "",
        "// 条件更新：检查与写在同一条语句里，判定用的就是即将被改的那一行",
        "const res = await db.run(",
        "  'UPDATE items SET stock = stock - 1 WHERE id = 1 AND stock > 0'",
        ");",
        "if (res.changes === 0) throw new Error('库存不足');  // 不再依赖旧读数",
        "await db.run('INSERT INTO orders (item_id, customer) VALUES (1, ?)', [customer]);",
      ].join("\n"), caption: '条件更新把「检查」放进同一条语句的 WHERE 里；订单插入仍要在同一个事务内完成，否则只是把缺口挪到了下一步。' },
      { type: 'p', text: '这里的<strong>原子边界</strong>是建模时最容易忽略的假设。实验把「读取」和「提交」各算一个原子动作，所以两次读取之间能插进另一次读取。真实数据库若用一条语句就把检查和扣减合并了，模型里也该把这条语句合成一个动作；反过来，把本来可以分步的操作当成原子，模型就会漏掉交错。' },
      { type: 'callout', tone: 'warn', title: '夹紧只是把症状藏起来', text: '把库存写成 <code>max(0, stock − 1)</code> 能让页面永远不出现负数，但它约束不了订单：两次提交各自建单，卖出两件，而初始库存只有一件。要发现这种实现，检查必须落到订单上。' },
      { type: 'p', text: '三种常见的提交写法，各自的原子边界并不相同。数据库条件更新把检查写进 WHERE，检查与修改在一条语句里完成；事务加行锁把「读一行、判断、改一行」包进同一个临界区；CAS 要求读到的值与提交时一致，不一致就重试。前两种直接消除窗口，CAS 把冲突转成一次可重试的失败，代价是重试逻辑要自己写对。选哪种取决于数据库能力、冲突频率与重试成本。' },
      { type: 'p', text: '模型里的每个动作要能对应到代码里的某个原子步骤。如果模型写的是「提交」一步完成检查与扣减，代码里却是先查询、再判断、再更新三条语句，那么被验证的就不是这段代码。下一章用系统探索把这种对应关系展开。' }
    ],

    l3: [
      { type: 'h', text: '写成一个 TLA+ 状态机' },
      { type: 'p', text: '把上面的动作写成 TLA+ 的初始谓词与下一状态关系，就得到下面这段代码。它把两位顾客的动作完整写了出来，但只是教学片段：网页里不运行，也没有用 TLC 校验过。' },
      { type: 'code', lang: 'tla+', code: String.raw`---- MODULE Inventory ----
EXTENDS Integers
VARIABLES stock, seenA, seenB, phaseA, phaseB
vars == <<stock, seenA, seenB, phaseA, phaseB>>

Init ==
  /\ stock = 1
  /\ seenA = FALSE /\ seenB = FALSE
  /\ phaseA = "idle" /\ phaseB = "idle"

ReadA ==
  /\ phaseA = "idle"
  /\ seenA' = (stock > 0)
  /\ phaseA' = "read"
  /\ UNCHANGED <<stock, seenB, phaseB>>

CommitA ==
  /\ phaseA = "read"
  /\ seenA
  /\ stock' = stock - 1
  /\ phaseA' = "done"
  /\ UNCHANGED <<seenA, seenB, phaseB>>

ReadB ==
  /\ phaseB = "idle"
  /\ seenB' = (stock > 0)
  /\ phaseB' = "read"
  /\ UNCHANGED <<stock, seenA, phaseA>>

CommitB ==
  /\ phaseB = "read"
  /\ seenB
  /\ stock' = stock - 1
  /\ phaseB' = "done"
  /\ UNCHANGED <<seenA, phaseA, seenB>>
\* 缺陷版：两个 Commit 都只检查「已读」，不检查当前 stock。
\* 修复版把 CommitA 里的 /\ seenA 和 CommitB 里的 /\ seenB
\* 都换成 /\ stock > 0，其余不变。

Next ==
  \/ ReadA \/ CommitA
  \/ ReadB \/ CommitB

Invariant == stock >= 0
====
`, caption: '缺陷版（教学用，未用 TLC 校验，也不在校验记录内）。修复版把两个 Commit 动作的守卫都改成当前 stock > 0。' },
      { type: 'p', text: '<code>Next</code> 是若干动作的析取：每一步任选一个守卫为真的动作，执行顺序并不预先规定。<code>Spec == Init /\\ [][Next]_vars</code> 里的方括号允许系统停在原地不动，也就是 stuttering。TLC 从 <code>Init</code> 出发枚举所有可达状态，检查 <code>Invariant</code>；缺陷模型里，先 ReadA、ReadB 再 CommitA、CommitB 这条路径会走到 <code>stock = −1</code>。' },
      { type: 'p', text: '这段规约只写了第一条不变量。要检查订单数，还需要在模型里加一个计数变量 <code>sold</code>：每次提交成功时加一，再把不变量写成 <code>stock &gt;= 0 /\\ sold &lt;= InitialStock</code>。夹紧版只改 <code>stock</code> 的写法，<code>sold</code> 照样加一，于是第一条恒真、第二条被违反。哪一条先被发现，取决于你把哪一条交给检验器。' },
      { type: 'p', text: '这里有一个必须说清的假设：模型把读取和提交当作两个原子步骤，并把提交写成一步完成检查与扣减。若真实实现用锁或单条条件更新使提交原子化，模型也要按同样的原子边界写；若还有网络重试、超时或失败回滚，这些因素同样要进入状态。模型检验的结论是「在这组初始条件、这种动作划分和这个有限配置之内，所有可达状态都满足这条不变量」，而不是真实系统的普遍证明。' },
      { type: 'callout', tone: 'sim', title: '实验不连接数据库', text: '实验里的读取、提交与订单创建都在浏览器里用普通对象完成，没有真实事务与锁。原子边界、隔离级别与重试只出现在正文的讨论里。' }
    ],

    report: {
      checked: '两位顾客、初始库存 1 的购买流程在三种提交实现下的可达状态，以及两条不变量：库存不得为负、成功订单数不得超过初始库存。',
      scope: '默认种子下 40 条随机合法轨迹，每条最多 6 步；系统探索在状态预算 2000、深度 12 内穷举全部可达状态。三种实现分别是旧判断提交、夹紧库存、提交前重新检查。',
      assumptions: '每一步只发生一个动作；读取与提交各算一个原子步骤；初始库存固定为 1；订单创建与库存扣减在同一个提交动作里完成，没有网络重试与失败回滚。',
      result: '发现反例：默认种子下的随机轨迹与系统探索都能找到订单数超过初始库存的状态，夹紧版下库存字段始终不小于 0，只有订单不变量能发现它。在写明的范围内未发现反例：只勾选库存不变量时，系统探索把范围走完并报告 complete。',
      evidence: '界面显示种子、轨迹条数、每条步数、逐条轨迹与首个违规轨迹；系统探索显示状态数、合并的重复边、最大深度与 status（violation / complete / depth-limit / state-limit）。同一种子与参数重跑得到同一组轨迹。',
      unchecked: '更多顾客、初始库存大于 1 的状态空间增长；真实数据库的事务、隔离级别、锁与重试；订单金额、退货与取消；代码是否与该模型一致。'
    },

    boundary: {
      checked: [
        '教学模型只有两位顾客、初始库存 1，每人只读取和提交一次；三种提交实现都从同一初始状态出发。',
        '两条不变量由同一份状态算出，但彼此独立：库存字段的值与已创建订单的数量分开判断。',
        '随机轨迹的每一步都从当前可用动作里按种子选出；同一种子与参数重跑，得到完全相同的轨迹集合。'
      ],
      unchecked: [
        '不覆盖三位及以上顾客、重复提交、取消、重试、崩溃或真实数据库的事务隔离。',
        '不检查活性，也没有证明真实代码符合这个模型；实验不连接数据库。',
        '只演示三种提交写法，没有比较不同隔离级别与乐观锁重试策略的代价。'
      ]
    },

    sources: [
      { label: 'Leslie Lamport · Specifying Systems', url: 'https://lamport.azurewebsites.net/tla/book.html', note: '状态机、动作、交错与不变量的系统教材。' },
      { label: 'Leslie Lamport · TLA+ Tools', url: 'https://lamport.azurewebsites.net/tla/tools.html', note: 'TLC、Apalache、TLAPS 的官方定位；模型检验受配置与状态空间限制。' },
      { label: 'Hillel Wayne · Learn TLA+', url: 'https://learntla.com/', note: '面向工程师的入门材料，适合接着把本章模型写成可运行的 TLA+。' },
      { label: 'PostgreSQL Documentation · Concurrency Control', url: 'https://www.postgresql.org/docs/current/mvcc.html', note: '并发控制与隔离级别的一般说明；本章的条件更新写法与它一致，实验不连接数据库。' }
    ],

    lab: {
      name: '库存交错工作台',
      brief: '先手动让 A、B 都读到 1 再分别提交；然后用随机种子生成一批合法轨迹；最后让系统探索走完所有可达状态。换实现版本，看哪条不变量能发现订单超卖。',
      kind: 'real',
      mount(root, api) {
        const K = FM.labKernels.ch02;
        let variant = 'clamp';
        let manual = K.initialState(1);
        const log = [];
        let completed = false;

        root.innerHTML = [
          '<div class="stack ch02-lab">',
          '  <div class="panel">',
          '    <div class="label">提交实现</div>',
          '    <div class="choices ch02-variants" data-variants role="group" aria-label="选择提交实现"></div>',
          '    <p class="small ch02-hint">换实现时手动场景会重置。三条不变量提示都按当前状态重新计算，不由文案决定。</p>',
          '  </div>',
          '  <div class="scene">',
          '    <div class="inventory">',
          '      <div><div class="label">剩余库存 stock</div><div class="big" data-stock>1</div></div>',
          '      <div class="shelf" aria-hidden="true"><span class="box" data-box>□</span></div>',
          '      <div><div class="label">已创建订单</div><div class="big" data-orders>0</div></div>',
          '    </div>',
          '    <div class="ch02-invariants" data-inv aria-live="polite"></div>',
          '    <div class="split ch02-actors">',
          '      <div class="panel" data-actor="0">',
          '        <div class="actor"><span class="avatar" aria-hidden="true">A</span><div><strong>顾客 A</strong><br><span class="small" data-state>A · 未读取</span></div></div>',
          '        <div class="actions">',
          '          <button type="button" class="btn secondary" data-manual="readA">读取库存</button>',
          '          <button type="button" class="btn" data-manual="commitA">提交购买</button>',
          '        </div>',
          '      </div>',
          '      <div class="panel" data-actor="1">',
          '        <div class="actor"><span class="avatar b" aria-hidden="true">B</span><div><strong>顾客 B</strong><br><span class="small" data-state>B · 未读取</span></div></div>',
          '        <div class="actions">',
          '          <button type="button" class="btn secondary" data-manual="readB">读取库存</button>',
          '          <button type="button" class="btn" data-manual="commitB">提交购买</button>',
          '        </div>',
          '      </div>',
          '    </div>',
          '    <div class="actions">',
          '      <button type="button" class="btn secondary" data-manual-path>演示：A 读 → B 读 → A 提交 → B 提交</button>',
          '      <button type="button" class="btn ghost" data-manual-reset>重置手动场景</button>',
          '    </div>',
          '    <div class="feedback ch02-manual-fb" data-manual-fb role="status" aria-live="polite" aria-atomic="true"><strong>从初始状态开始</strong><span> 让 A、B 都先读取，再分别提交；也可以直接点「演示」。</span></div>',
          '  </div>',
          '  <div class="panel">',
          '    <div class="label">随机生成合法轨迹</div>',
          '    <p class="small">每一步只从当前可用动作里按种子挑一个。同一种子与参数重跑，得到完全相同的轨迹集合。</p>',
          '    <div class="ch02-controls">',
          '      <label class="ch02-field" for="ch02-seed"><span class="label">随机种子</span><input type="text" id="ch02-seed" data-seed value="ch05-oversell" autocomplete="off" spellcheck="false"></label>',
          '      <label class="ch02-field" for="ch02-count"><span class="label">轨迹条数</span><select id="ch02-count" data-count><option value="10">10</option><option value="40" selected>40</option><option value="100">100</option></select></label>',
          '      <label class="ch02-field" for="ch02-steps"><span class="label">每条最多步数</span><select id="ch02-steps" data-steps><option value="4">4</option><option value="6" selected>6</option><option value="8">8</option></select></label>',
          '    </div>',
          '    <div class="actions">',
          '      <button type="button" class="btn" data-act="random">生成并检查</button>',
          '      <button type="button" class="btn secondary" data-act="reseed">换一个种子</button>',
          '    </div>',
          '    <div class="metricrow" data-random-metrics></div>',
          '    <div class="feedback" data-random-fb role="status" aria-live="polite" aria-atomic="true"><strong>尚未生成</strong><span> 点「生成并检查」，看这批随机轨迹能撞到什么。</span></div>',
          '    <div class="ch02-traces" data-traces aria-label="随机轨迹列表"></div>',
          '  </div>',
          '  <div class="panel">',
          '    <div class="label">系统探索全部可达状态</div>',
          '    <p class="small">从初始状态出发，按广度优先把每个可达状态的后继全部展开，逐个检查不变量。队列走空与预算耗尽不是同一个结论。</p>',
          '    <div class="ch02-checks" role="group" aria-label="选择要检查的不变量">',
          '      <label><input type="checkbox" data-check="stock" checked> 库存不得为负（stock ≥ 0）</label>',
          '      <label><input type="checkbox" data-check="sales" checked> 订单数不得超过初始库存</label>',
          '    </div>',
          '    <div class="ch02-controls">',
          '      <label class="ch02-field" for="ch02-depth"><span class="label">深度上限</span><select id="ch02-depth" data-depth><option value="2">2</option><option value="12" selected>12</option></select></label>',
          '      <label class="ch02-field" for="ch02-budget"><span class="label">状态预算</span><select id="ch02-budget" data-budget><option value="3">3</option><option value="2000" selected>2000</option></select></label>',
          '    </div>',
          '    <div class="actions">',
          '      <button type="button" class="btn" data-act="explore">开始系统探索</button>',
          '    </div>',
          '    <div class="ch02-verdict" data-explore-verdict></div>',
          '    <div class="metricrow" data-explore-metrics></div>',
          '    <div data-explore-detail></div>',
          '  </div>',
          '  <div class="panel">',
          '    <div class="label">操作日志</div>',
          '    <ol class="log" data-log aria-label="手动操作日志"></ol>',
          '  </div>',
          '</div>'
        ].join('\n');

        const ui = {
          variants: root.querySelector('[data-variants]'),
          stock: root.querySelector('[data-stock]'),
          box: root.querySelector('[data-box]'),
          orders: root.querySelector('[data-orders]'),
          inv: root.querySelector('[data-inv]'),
          manualFb: root.querySelector('[data-manual-fb]'),
          log: root.querySelector('[data-log]'),
          seed: root.querySelector('[data-seed]'),
          count: root.querySelector('[data-count]'),
          steps: root.querySelector('[data-steps]'),
          depth: root.querySelector('[data-depth]'),
          budget: root.querySelector('[data-budget]'),
          randomMetrics: root.querySelector('[data-random-metrics]'),
          randomFb: root.querySelector('[data-random-fb]'),
          traces: root.querySelector('[data-traces]'),
          exploreVerdict: root.querySelector('[data-explore-verdict]'),
          exploreMetrics: root.querySelector('[data-explore-metrics]'),
          exploreDetail: root.querySelector('[data-explore-detail]'),
          actors: Array.from(root.querySelectorAll('[data-actor]')).map((panel) => ({
            panel: panel,
            stateEl: panel.querySelector('[data-state]'),
            readBtn: panel.querySelector('[data-manual="readA"], [data-manual="readB"]'),
            commitBtn: panel.querySelector('[data-manual="commitA"], [data-manual="commitB"]')
          }))
        };

        const ACTION_LABEL = {};
        K.actions.forEach((action) => { ACTION_LABEL[action.id] = action.label; });

        function feedback(el, title, body, tone) {
          el.className = 'feedback' + (tone ? ' ' + tone : '');
          const strong = document.createElement('strong');
          strong.textContent = title;
          const span = document.createElement('span');
          span.textContent = ' ' + body;
          el.replaceChildren(strong, span);
        }

        function markDone() {
          if (!completed) { completed = true; api.complete(); }
        }

        function renderVariants() {
          ui.variants.innerHTML = Object.keys(K.variants).map((key) => {
            const item = K.variants[key];
            const on = key === variant;
            return '<button type="button" class="choice" data-variant="' + key + '" aria-pressed="' + on + '">' +
              '<span class="letter">' + (on ? '●' : '○') + '</span>' +
              '<span><strong>' + item.label + '</strong><br><span class="small">' + item.note + '</span></span></button>';
          }).join('');
        }

        function invariantHTML(state) {
          const inv = K.invariantsOf(state, 1);
          const rows = [
            {
              ok: inv.stockOk,
              label: '库存不得为负',
              value: 'stock = ' + inv.stock,
              note: inv.stockOk ? '库存字段没有出现负数。' : '库存字段出现了负数。'
            },
            {
              ok: inv.salesOk,
              label: '成功订单数 ≤ 初始库存',
              value: inv.orders + ' 张订单 / 初始库存 ' + inv.initialStock,
              note: inv.salesOk ? '卖出的数量没有超过库存。' : '卖出的数量超过了初始库存。'
            }
          ];
          return '<div class="ch02-inv-row">' + rows.map((row) =>
            '<div class="ch02-inv-cell ' + (row.ok ? 'ok' : 'broken') + '">' +
            '<span class="label">' + row.label + '</span>' +
            '<span class="status ' + (row.ok ? 'good' : 'bad') + '">' + (row.ok ? '成立' : '被破坏') + '</span>' +
            '<span class="small">' + row.value + ' — ' + row.note + '</span></div>'
          ).join('') + '</div>';
        }

        function stateLabel(index) {
          const name = index === 0 ? 'A' : 'B';
          const phase = manual.phase[index];
          if (phase === 'idle') return name + ' · 未读取';
          if (phase === 'read') return name + ' · 已读取，判断为' + (manual.seen[index] ? '有货' : '无货');
          if (phase === 'done') return name + ' · 已提交，创建订单';
          return name + ' · 已拒绝，未建订单';
        }

        function renderScene() {
          const inv = K.invariantsOf(manual, 1);
          ui.stock.textContent = String(manual.stock);
          ui.stock.style.color = manual.stock < 0 ? 'var(--bad)' : '';
          ui.orders.textContent = String(inv.orders);
          ui.box.className = 'box' + (manual.stock <= 0 ? ' empty' : '');
          ui.box.textContent = manual.stock < 0 ? '!' : (manual.stock === 0 ? '—' : '□');
          ui.inv.innerHTML = invariantHTML(manual);
          ui.actors.forEach((actor, index) => {
            actor.stateEl.textContent = stateLabel(index);
            actor.readBtn.disabled = manual.phase[index] !== 'idle';
            actor.commitBtn.disabled = manual.phase[index] !== 'read';
          });
          ui.log.replaceChildren();
          log.forEach((entry) => {
            const item = document.createElement('li');
            item.textContent = entry;
            ui.log.append(item);
          });
        }

        function resetManual() {
          manual = K.initialState(1);
          log.length = 0;
          log.push('初始状态：stock = 1，A、B 都未读取，订单 0 张');
          renderScene();
        }

        function manualStep(id) {
          const before = K.invariantsOf(manual, 1);
          const next = K.apply(manual, id, variant);
          if (!next) return;
          manual = next;
          const after = K.invariantsOf(manual, 1);
          const detail = next.outcome === 'read'
            ? '读取不改库存，只记下判断为' + (manual.seen[K.actions.find((a) => a.id === id).actor] ? '有货' : '无货')
            : (next.outcome === 'sold' ? '扣减后 stock = ' + manual.stock + '，创建订单，累计 ' + after.orders + ' 张' : '守卫不成立，标记为拒绝，未扣减也未建单');
          log.push(ACTION_LABEL[id] + '：' + detail);
          renderScene();
          if (!after.stockOk && before.stockOk) {
            feedback(ui.manualFb, '库存先越界了：stock = ' + after.stock, '两条不变量分开看：库存字段已经为负。这一版是「提交沿用旧判断」。', 'bad');
            markDone();
          } else if (!after.salesOk) {
            feedback(ui.manualFb, '订单数超过初始库存', '已创建 ' + after.orders + ' 张订单，初始库存只有 ' + after.initialStock + ' 件，而库存字段是 ' + after.stock + '。只检查 stock ≥ 0 会漏掉这个状态。', 'bad');
            markDone();
          } else {
            feedback(ui.manualFb, ACTION_LABEL[id], detail + '。', next.outcome === 'rejected' ? 'good' : '');
          }
        }

        function demoPath() {
          resetManual();
          ['readA', 'readB', 'commitA', 'commitB'].forEach((id) => manualStep(id));
        }

        let lastRandom = null;

        function metricCells(el, cells) {
          el.innerHTML = cells.map((cell) =>
            '<div><div class="label">' + cell[0] + '</div>' + (cell[2] ? '<span class="status ' + cell[2] + '">' + cell[1] + '</span>' : '<div class="big">' + cell[1] + '</div>') + '</div>'
          ).join('');
        }

        function traceLabel(trace) {
          const names = trace.actions.length ? trace.actions.map((id) => ACTION_LABEL[id]).join(' → ') : '（没有可执行的动作）';
          return names;
        }

        function renderTraces() {
          if (!lastRandom) { ui.traces.replaceChildren(); return; }
          const shown = lastRandom.traces.slice(0, 12);
          const rows = shown.map((trace) => {
            const bad = Boolean(trace.violation);
            const inv = trace.states[trace.states.length - 1];
            const end = K.invariantsOf(inv, 1);
            return '<li class="ch02-trace ' + (bad ? 'bad' : '') + '">' +
              '<span class="ch02-trace-id">#' + (trace.index + 1) + '</span>' +
              '<span class="ch02-trace-body">' + traceLabel(trace) + '</span>' +
              '<span class="ch02-trace-end">stock ' + end.stock + ' · 订单 ' + end.orders + (bad ? ' · 违规' : '') + '</span></li>';
          }).join('');
          const more = lastRandom.traces.length > shown.length
            ? '<p class="small">只列出前 ' + shown.length + ' 条，共 ' + lastRandom.traces.length + ' 条。改动种子或条数会重新生成。</p>'
            : '';
          ui.traces.innerHTML = '<ol class="ch02-trace-list">' + rows + '</ol>' + more;
        }

        function runRandom() {
          const result = K.randomSequences({
            variant: variant,
            stock: 1,
            seed: ui.seed.value.trim() || 'ch05-oversell',
            count: Number(ui.count.value),
            maxSteps: Number(ui.steps.value)
          });
          lastRandom = result;
          metricCells(ui.randomMetrics, [
            ['种子', result.seedText],
            ['已执行轨迹', String(result.traceCount)],
            ['违规轨迹', String(result.violatedTraces), result.violatedTraces ? 'bad' : 'good'],
            ['库存越界', String(result.stockViolations), result.stockViolations ? 'bad' : null],
            ['订单超卖', String(result.salesViolations), result.salesViolations ? 'bad' : null]
          ]);
          renderTraces();
          if (result.firstViolation) {
            const inv = result.firstViolation.violation.invariants;
            const which = !inv.stockOk && !inv.salesOk
              ? '库存为 ' + inv.stock + '，订单 ' + inv.orders + ' 张'
              : (!inv.stockOk ? '库存降到 ' + inv.stock : '订单 ' + inv.orders + ' 张超过初始库存 ' + inv.initialStock);
            feedback(ui.randomFb, '第 ' + (result.firstViolation.traceIndex + 1) + ' 条轨迹撞到违规',
              '动作轨迹：' + result.firstViolation.actions.map((id) => ACTION_LABEL[id]).join(' → ') + '。' + which + '。种子 ' + result.seedText + ' 与这组参数可以重跑出同一条轨迹。', 'bad');
            markDone();
          } else {
            feedback(ui.randomFb, result.traceCount + ' 条轨迹都没撞到违规',
              '这是随机采样的结论：这批轨迹里没有坏交错，不代表不存在。把条数或步数加大，或者换种子再试。', 'warm');
          }
        }

        const STATUS_LABEL = {
          violation: { text: '发现反例', cls: 'bad' },
          complete: { text: '探索完成，范围内未发现违规', cls: 'good' },
          'depth-limit': { text: '检查未完成：达到深度上限', cls: 'warm' },
          'state-limit': { text: '检查未完成：达到状态预算', cls: 'warm' }
        };

        function runExplore() {
          const checkStock = root.querySelector('[data-check="stock"]').checked;
          const checkSales = root.querySelector('[data-check="sales"]').checked;
          if (!checkStock && !checkSales) {
            ui.exploreVerdict.innerHTML = '<div class="feedback warm"><strong>没有选中任何不变量</strong><span> 先勾选至少一条，否则探索没有可检查的目标。</span></div>';
            return;
          }
          const result = K.explore({
            variant: variant,
            stock: 1,
            checkStock: checkStock,
            checkSales: checkSales,
            depthLimit: Number(ui.depth.value),
            stateLimit: Number(ui.budget.value)
          });
          const tone = STATUS_LABEL[result.status] || { text: result.status, cls: '' };
          metricCells(ui.exploreMetrics, [
            ['已访问状态', String(result.stateCount)],
            ['合并重复边', String(result.duplicateEdges)],
            ['最大深度', String(result.maxDepth)],
            ['结论', tone.text, tone.cls]
          ]);
          const checks = (checkStock ? '库存 ≥ 0' : '') + (checkStock && checkSales ? ' 且 ' : '') + (checkSales ? '订单数 ≤ 初始库存' : '');
          let body = '检查：' + checks + '。';
          if (result.violation) {
            const v = result.violation;
            body += '在第 ' + v.depth + ' 步走到 stock = ' + v.stock + '、订单 ' + v.orders + ' 张的状态。路径：' +
              v.path.filter((node) => node.label).map((node) => node.label).join(' → ') + '。';
          } else if (result.status === 'complete') {
            body += '队列走空，' + result.stateCount + ' 个可达状态全部检查过，在这组不变量下没有发现反例。';
          } else if (result.status === 'depth-limit') {
            body += '有后继因为深度上限 ' + result.depthLimit + ' 没有展开，队列没有走空，因此不能报告「未发现违规」。';
          } else if (result.status === 'state-limit') {
            body += '状态预算 ' + result.stateLimit + ' 已用尽，还有后继没有入队，因此不能报告「未发现违规」。';
          }
          ui.exploreVerdict.innerHTML = '<div class="feedback ' + tone.cls + '"><strong>' + tone.text + '</strong><span> ' + body + '</span></div>';
          const notes = [];
          if (result.status === 'complete' && !checkSales) {
            notes.push('这次只检查了库存字段。换成「夹紧版」之后，库存永远不小于 0，范围走完也发现不了超卖——把订单不变量勾上再跑一次。');
          }
          if (result.status === 'complete' && result.stateCount <= 8) {
            notes.push('这个范围里只有 ' + result.stateCount + ' 个可达状态，可以穷举；一旦增加顾客或库存，状态数就会迅速增长。');
          }
          ui.exploreDetail.innerHTML = notes.map((text) => '<p class="small">' + text + '</p>').join('');
          if (result.status === 'violation') markDone();
        }

        function setVariant(next) {
          if (!K.variants[next] || next === variant) return;
          variant = next;
          renderVariants();
          resetManual();
          ui.exploreVerdict.innerHTML = '';
          ui.exploreMetrics.innerHTML = '';
          ui.exploreDetail.innerHTML = '';
          lastRandom = null;
          ui.randomMetrics.innerHTML = '';
          ui.traces.replaceChildren();
          feedback(ui.randomFb, '尚未生成', '当前是「' + K.variants[variant].label + '」。点「生成并检查」跑一批随机轨迹。', '');
          feedback(ui.manualFb, '已切换到「' + K.variants[variant].label + '」', '手动场景已重置。让 A、B 都先读取，再分别提交。', '');
        }

        function onClick(event) {
          const target = event.target instanceof Element ? event.target : null;
          if (!target) return;
          const variantBtn = target.closest('[data-variant]');
          if (variantBtn) { setVariant(variantBtn.dataset.variant); return; }
          const manualBtn = target.closest('[data-manual]');
          if (manualBtn) { manualStep(manualBtn.dataset.manual); return; }
          if (target.closest('[data-manual-path]')) { demoPath(); return; }
          if (target.closest('[data-manual-reset]')) {
            resetManual();
            feedback(ui.manualFb, '手动场景已重置', '从 stock = 1、两人都未读取开始。', '');
            return;
          }
          const act = target.closest('[data-act]');
          if (!act) return;
          if (act.dataset.act === 'random') { runRandom(); return; }
          if (act.dataset.act === 'reseed') {
            const rng = FM.engine.rng('reseed-' + Date.now());
            ui.seed.value = 'seed-' + rng.int(1000, 9999);
            runRandom();
            return;
          }
          if (act.dataset.act === 'explore') { runExplore(); return; }
        }

        root.addEventListener('click', onClick);
        api.onCleanup(() => root.removeEventListener('click', onClick));

        renderVariants();
        resetManual();
        feedback(ui.manualFb, '从初始状态开始', '让 A、B 都先读取，再分别提交；也可以直接点「演示」。', '');
      }
    }
  });
})();
