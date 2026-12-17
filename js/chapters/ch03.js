(() => {
  window.FM = window.FM || { chapters: [] };
  const FM = window.FM;
  if (!FM.labKernels) FM.labKernels = {};

  /* ------------------------------------------------------------------------
     可测逻辑：N 位顾客购买同一库存的状态机、随机轨迹生成、BFS 系统探索。
     状态数、违规结论、status 全部由 FM.engine.bfs 当次算出，没有预置答案。
     tools/tests/ch03.js 直接调用这些纯函数。
     ------------------------------------------------------------------------ */

  const PHASE_LABEL = { fresh: '未读', read: '已读', done: '已提交' };

  const VARIANTS = {
    bug: {
      label: '缺陷版',
      note: '提交的守卫只要求「已读」，不重新检查当前库存。',
      guardStock: false
    },
    fixed: {
      label: '修复版',
      note: '提交的守卫要求「已读且当前 stock > 0」。',
      guardStock: true
    }
  };

  function clampInt(value, lo, hi, fallback) {
    const n = Number.isFinite(value) ? Math.floor(value) : fallback;
    return Math.max(lo, Math.min(hi, n));
  }

  function initialState(customers, stock) {
    const count = clampInt(customers, 1, 4, 2);
    const phases = [];
    for (let i = 0; i < count; i += 1) phases.push('fresh');
    return { stock: clampInt(stock, 0, 4, 1), phases: phases };
  }

  function nameOf(index) {
    return String.fromCharCode(65 + index);
  }

  function keyOf(state) {
    return state.stock + '|' + state.phases.join(',');
  }

  /** 对称性规约用的规范键：顾客编号互换后得到同一个键（只对「所有顾客同构」的模型成立）。 */
  function symmetricKeyOf(state) {
    return state.stock + '|' + state.phases.slice().sort().join(',');
  }

  function actionSet(options) {
    const opts = options || {};
    return {
      allowRead: opts.allowRead !== false,
      allowCommit: opts.allowCommit !== false
    };
  }

  /** 一个状态的全部允许动作：读取（未读时）与提交（已读时）。 */
  function legalActions(state, options) {
    const allowed = actionSet(options);
    const out = [];
    state.phases.forEach((phase, index) => {
      if (phase === 'fresh' && allowed.allowRead) out.push({ id: 'read' + index, index: index, kind: 'read', label: nameOf(index) + ' 读取' });
      if (phase === 'read' && allowed.allowCommit) out.push({ id: 'commit' + index, index: index, kind: 'commit', label: nameOf(index) + ' 提交' });
    });
    return out;
  }

  /** 一步动作。守卫不成立返回 null（BFS 里就不产生这条边）。 */
  function apply(state, id, variant) {
    const index = Number(String(id).replace(/[^0-9]/g, ''));
    if (!Number.isInteger(index) || index < 0 || index >= state.phases.length) return null;
    const isRead = String(id).indexOf('read') === 0;
    const phase = state.phases[index];
    const phases = state.phases.slice();
    if (isRead) {
      if (phase !== 'fresh') return null;
      phases[index] = 'read';
      return { stock: state.stock, phases: phases };
    }
    if (phase !== 'read') return null;
    if (VARIANTS[variant] && VARIANTS[variant].guardStock && state.stock <= 0) return null;
    phases[index] = 'done';
    return { stock: state.stock - 1, phases: phases };
  }

  /** BFS 用的后继：每条边带动作名，供发现树与反例回放使用。 */
  function expand(state, variant, options) {
    const out = [];
    legalActions(state, options).forEach((action) => {
      const next = apply(state, action.id, variant);
      if (next) out.push({ state: next, label: action.label });
    });
    return out;
  }

  function invariantOptions(options) {
    const opts = options || {};
    return { checkStock: opts.checkStock !== false };
  }

  /**
   * 系统探索：把 expand 的边记录下来，交给 FM.engine.bfs 跑，再把结果还原成发现树。
   * status / stateCount / duplicateEdges / maxDepth 全部来自 FM.engine.bfs；
   * tree 只补上「第一次被发现时的父节点与动作」，用于画图和逐步展开。
   */
  function explore(options) {
    const opts = options || {};
    const variant = VARIANTS[opts.variant] ? opts.variant : 'bug';
    const start = opts.start || initialState(opts.customers, opts.stock);
    const allowed = actionSet(opts);
    const invariant = invariantOptions(opts);
    const symmetry = opts.symmetry === true;
    const keyFn = symmetry ? symmetricKeyOf : keyOf;
    const edges = new Map();

    const result = FM.engine.bfs({
      start: start,
      expand: (state) => {
        const list = expand(state, variant, allowed);
        edges.set(keyFn(state), list.map((edge) => ({ key: keyFn(edge.state), label: edge.label, state: edge.state })));
        return list;
      },
      key: keyFn,
      invariant: (state) => !invariant.checkStock || state.stock >= 0,
      depthLimit: clampInt(opts.depthLimit, 0, 60, 20),
      stateLimit: clampInt(opts.stateLimit, 1, 20000, 4000)
    });

    const discovered = new Map();
    const nodes = [];
    result.visited.forEach((record) => {
      const key = keyFn(record.state);
      discovered.set(key, nodes.length);
      nodes.push({ id: nodes.length, state: record.state, depth: record.depth, parent: -1, label: '初始状态', key: key });
    });
    // 还原「第一次被发现」的边：按发现顺序遍历已访问状态，第一个认领子状态的父节点胜出。
    const claimed = new Set();
    result.visited.forEach((record) => {
      const parentId = discovered.get(keyFn(record.state));
      const list = edges.get(keyFn(record.state)) || [];
      list.forEach((edge) => {
        const childId = discovered.get(edge.key);
        if (childId === undefined || childId === parentId || claimed.has(childId)) return;
        claimed.add(childId);
        nodes[childId].parent = parentId;
        nodes[childId].label = edge.label;
      });
    });

    const violation = result.violation
      ? {
          state: result.violation.state,
          depth: result.violation.depth,
          nodeId: discovered.has(keyFn(result.violation.state)) ? discovered.get(keyFn(result.violation.state)) : -1,
          path: result.violation.path.map((step) => ({ label: step.label, depth: step.depth, state: step.state }))
        }
      : null;

    return {
      variant: variant,
      customers: start.phases.length,
      stock: start.stock,
      allowRead: allowed.allowRead,
      allowCommit: allowed.allowCommit,
      symmetry: symmetry,
      checkStock: invariant.checkStock,
      depthLimit: clampInt(opts.depthLimit, 0, 60, 20),
      stateLimit: clampInt(opts.stateLimit, 1, 20000, 4000),
      status: result.status,
      stateCount: result.stateCount,
      duplicateEdges: result.duplicateEdges,
      edgeCount: result.edgeCount,
      maxDepth: result.maxDepth,
      frontier: result.frontier,
      truncated: result.truncated,
      violation: violation,
      nodes: nodes
    };
  }

  /* 固定手写轨迹：人脑认为「唯一合理」的那一条。 */
  const HAND_TRACE = ['read0', 'read1', 'commit0', 'commit1'];

  /** 逐步回放一条给定动作序列，返回每一步之后的状态与动作名。 */
  function replay(options) {
    const opts = options || {};
    const variant = VARIANTS[opts.variant] ? opts.variant : 'bug';
    const start = opts.start || initialState(opts.customers, opts.stock);
    const ids = Array.isArray(opts.actions) ? opts.actions : HAND_TRACE;
    let state = start;
    const steps = [{ index: -1, label: '初始状态', state: state, blocked: false }];
    for (let i = 0; i < ids.length; i += 1) {
      const next = apply(state, ids[i], variant);
      const index = Number(String(ids[i]).replace(/[^0-9]/g, ''));
      const label = (String(ids[i]).indexOf('read') === 0 ? nameOf(index) + ' 读取' : nameOf(index) + ' 提交');
      if (!next) {
        steps.push({ index: i, label: label, state: state, blocked: true });
        return { steps: steps, blockedAt: i, variant: variant, start: start };
      }
      state = next;
      steps.push({ index: i, label: label, state: state, blocked: false });
    }
    return { steps: steps, blockedAt: -1, variant: variant, start: start };
  }

  /**
   * 随机探索：按种子生成若干条合法轨迹，统计覆盖到的东西。
   * 它不会穷尽范围：finished 恒为 false，这是随机抽样的固有边界，不是实现缺陷。
   */
  function randomExplore(options) {
    const opts = options || {};
    const variant = VARIANTS[opts.variant] ? opts.variant : 'bug';
    const start = opts.start || initialState(opts.customers, opts.stock);
    const allowed = actionSet(opts);
    const invariant = invariantOptions(opts);
    const traces = clampInt(opts.traces, 1, 200, 12);
    const maxSteps = clampInt(opts.maxSteps, 1, 40, 6);
    const seedText = String(opts.seed == null ? 'ch06-explore' : opts.seed);
    const rng = FM.engine.rng(seedText);

    const visitedStates = new Set();
    const takenEdges = new Set();
    const possibleEdges = new Set();
    let stateVisits = 0;
    let maxDepth = 0;
    let violation = null;
    const logs = [];

    // 先算出「从初始状态能走到的所有后继边」，作为未访问后继的分母。
    const reachable = [];
    const reachableKeys = new Set();
    const queue = [start];
    reachableKeys.add(keyOf(start));
    while (queue.length && reachable.length < 4000) {
      const state = queue.shift();
      reachable.push(state);
      expand(state, variant, allowed).forEach((edge) => {
        possibleEdges.add(keyOf(state) + '>' + keyOf(edge.state));
        if (!reachableKeys.has(keyOf(edge.state))) {
          reachableKeys.add(keyOf(edge.state));
          queue.push(edge.state);
        }
      });
    }

    for (let t = 0; t < traces; t += 1) {
      let state = start;
      visitedStates.add(keyOf(state));
      stateVisits += 1;
      const actions = [];
      let depth = 0;
      for (let step = 0; step < maxSteps; step += 1) {
        const legal = legalActions(state, allowed);
        if (!legal.length) break;
        const choice = legal[rng.int(0, legal.length - 1)];
        const next = apply(state, choice.id, variant);
        if (!next) break;
        takenEdges.add(keyOf(state) + '>' + keyOf(next));
        state = next;
        actions.push(choice.id);
        depth += 1;
        maxDepth = Math.max(maxDepth, depth);
        visitedStates.add(keyOf(state));
        stateVisits += 1;
        if (invariant.checkStock && state.stock < 0 && !violation) {
          violation = { traceIndex: t, depth: depth, state: state, actions: actions.slice() };
        }
      }
      logs.push({ index: t, actions: actions, depth: depth, end: state });
    }

    const unvisitedEdges = [];
    possibleEdges.forEach((edge) => { if (!takenEdges.has(edge) && unvisitedEdges.length < 60) unvisitedEdges.push(edge); });

    return {
      variant: variant,
      customers: start.phases.length,
      stock: start.stock,
      seedText: seedText,
      traces: traces,
      maxSteps: maxSteps,
      completedTraces: logs.length,
      traceCount: traces,
      distinctStates: visitedStates.size,
      stateVisits: stateVisits,
      repeatedVisits: Math.max(0, stateVisits - visitedStates.size),
      maxDepth: maxDepth,
      edgeCovered: takenEdges.size,
      edgeTotal: possibleEdges.size,
      unvisitedEdges: unvisitedEdges,
      unvisitedCount: Math.max(0, possibleEdges.size - takenEdges.size),
      violation: violation,
      finished: false,
      logs: logs
    };
  }

  /** 界面上三种结论的文案与色调：不能都写成「通过」。 */
  const STATUS_INFO = {
    violation: { text: '发现反例', cls: 'bad', done: true },
    complete: { text: '范围内的状态全部检查完，未发现违规', cls: 'good', done: true },
    'depth-limit': { text: '检查未完成：达到深度上限', cls: 'warm', done: false },
    'state-limit': { text: '检查未完成：达到状态预算', cls: 'warm', done: false }
  };

  FM.labKernels.ch03 = {
    phaseLabel: PHASE_LABEL,
    variants: VARIANTS,
    handTrace: HAND_TRACE.slice(),
    nameOf: nameOf,
    initialState: initialState,
    keyOf: keyOf,
    symmetricKeyOf: symmetricKeyOf,
    legalActions: legalActions,
    apply: apply,
    expand: expand,
    replay: replay,
    explore: explore,
    randomExplore: randomExplore,
    statusInfo: STATUS_INFO
  };

  FM.chapters.push({
    id: 'ch03',
    order: 6,
    phase: 3,
    stage: '自动探索',
    nav: '让电脑试遍所有顺序？',
    title: '让电脑试遍所有可能的执行顺序',
    lede: '人脑枚举几种交错还应付得来，交错一多就会漏；一旦把模型交给搜索，三种探索方式给出的结论分量又完全不同。',
    conclusion: '模型检验不跑某一条程序，而是从初始状态出发，按层扩展模型里所有可达状态。三种探索给出的结论要分开看：手写轨迹只证明了这一条走法；随机轨迹能撞到反例，撞不到却也不等于没有；只有 BFS 把给定范围内的状态全部走完，才谈得上「这个范围里没有坏状态」。深度上限、状态预算一旦截断搜索，结论只能是「检查未完成」。',
    story: '评审会上，同事说这个小购买流程「一共就两种顺序，我脑内推过了」。你把两位顾客、库存 1 件的模型交给搜索，它给出的反例是：A 读、B 读、A 提交、B 提交，库存 <code>−1</code>。真正糟糕的不是这一条路径，而是「到底还有多少种顺序」——这个问题人脑从一开始就回答不了。',

    frame: {
      object: 'N 位顾客争抢同一份库存的状态机，以及从初始状态出发能够到达的所有状态与转换。',
      property: '每个可达状态都满足库存非负；此外还要分清「检查完了」和「检查被预算截断」两种情形。',
      exploration: '三条路径：固定手写轨迹、按种子随机生成多条轨迹、BFS 系统枚举全部可达后继。',
      oracle: '两步判断：状态是否违反不变量；搜索的 status 是 violation / complete / depth-limit / state-limit 中的哪一种。',
      evidence: 'violation 给出最短反例轨迹；complete 说明这个有限配置内全部可达状态都查过；两种 limit 只能报「未完成」。'
    },

    predict: {
      question: '模型检验跑完，报告「没发现反例」。要出现下面哪种情况，这个结论才可信？',
      choices: [
        '初始状态检查过了，库存是 1。',
        '把深度上限调小，很快就跑完了。',
        '在写明的有限模型和配置内，BFS 队列已经走空。',
        '随机换了五次种子，每次都没问题。'
      ],
      answer: 2,
      why: '队列走空意味着：在给定的变量值域与配置内，这个有限模型里的所有可达状态都已检查过。只查初始状态、限制深度或者随机抽样，覆盖到的都只是其中一部分——没找到反例，不等于没有反例。'
    },

    terms: [
      { term: '状态空间（State Space）', def: '从初始状态出发能够到达的所有状态，以及这些状态之间的转换；模型检验的成本主要由状态空间的大小决定。' },
      { term: '可达状态（Reachable State）', def: '能从初始状态经合法动作到达的状态；走不到的状态不在检查范围内。' },
      { term: '模型检验（Model Checking）', def: '穷举有限模型里所有可达状态，检查每条行为是否满足性质；发现违规就给出反例轨迹。' },
      { term: '广度优先搜索（Breadth-First Search, BFS）', def: '按离初始状态的步数由近到远扩展，因此第一次发现的反例路径最短。' },
      { term: '反例（Counterexample）', def: '让性质失败的一条执行轨迹，可以从初始状态逐步回放。' }
    ],

    l1: [
      { type: 'p', text: '实验里的程序并没有碰运气：它把初始状态放进队列，每次取出队首，生成所有允许的下一步——没见过的状态记下来、放进队尾，见过的只合并计数。由于总是先处理离起点更近的状态，第一次撞上库存小于零时，沿父指针回溯得到的路径就是最短反例。' },
      { type: 'p', text: '三种探索给出的结论分量并不相同：固定手写轨迹只说明你想到的那一条走法；随机轨迹能撞到反例，可没撞到也只说明这批轨迹恰好干净；只有 BFS 在变量值域有限的模型上把队列走空，才说明这个范围内的每个可达状态都检查过了。' },
      { type: 'list', items: [
        '反例（violation）：找到了一条具体的坏轨迹，结论是「存在」，可以立刻否证。',
        '探索完成（complete）：队列走空，结论是「这个有限模型、这组配置里没有坏状态」。',
        '检查未完成（depth-limit / state-limit）：搜索被深度或状态预算截断，结论只能是「不知道」。'
      ] },
      { type: 'p', text: '第三种结果最容易被误读成「通过」：把深度上限调到 2，页面上几秒钟就能跑完一轮，一条违规都没有——可队列根本没走空，有些后继从未被展开。界面用不同的颜色和文案区分这两种结果，就是为了拦住这个误读。' }
    ],

    l2: [
      { type: 'h', text: '把模型写成 Init、Next 与不变量' },
      { type: 'p', text: '模型只有两个变量：库存 <code>stock</code>，以及每位顾客的进度 <code>phase[i]</code>（未读 → 已读 → 已提交）。这是对第 5 章模型的再简化：不保存读取那一刻的判断，只记阶段。于是缺陷版只要处于「已读」就能提交，而第 5 章的缺陷版还要求读取时见过库存。<code>Init</code> 规定起点，<code>Next</code> 是所有动作的析取，每个动作给出守卫与更新。' },
      { type: 'code', lang: 'tla+', code: [
        "Init == stock = 1 /\\ phase = [i \\in Customers |-> \"new\"]",
        "",
        "Read(i) ==",
        "  /\\ i \\in Customers",
        "  /\\ phase[i] = \"new\"",
        "  /\\ phase' = [phase EXCEPT ![i] = \"read\"]",
        "  /\\ UNCHANGED stock",
        "",
        "Commit(i) ==",
        "  /\\ i \\in Customers",
        "  /\\ phase[i] = \"read\"",
        "  /\\ stock > 0          \\* 修复版的守卫；缺陷版删掉这一行",
        "  /\\ stock' = stock - 1",
        "  /\\ phase' = [phase EXCEPT ![i] = \"done\"]",
        "",
        "Next == \\E i \\in Customers : Read(i) \\/ Commit(i)",
        "",
        "Inv == stock >= 0",
      ].join("\n"), caption: '写成函数式的 N 位顾客版本，语法已经通过 SANY 解析；本页不运行它，也没有用 TLC 检查状态数。' },
      { type: 'p', text: '这条规约对应的就是实验里那台状态机：<code>Customers</code> 就是顾客数，<code>stock</code> 就是库存，<code>phase</code> 就是那组阶段。实验里的三条路径都以它为起点：手写轨迹挑出一条具体行为，随机轨迹按种子抽一批行为，BFS 则把从 <code>Init</code> 可达的状态全部列出来。三者检查的是同一个模型，区别只在覆盖方式和结论类型。' },
      { type: 'p', text: 'BFS 有两条保证，需要单独说明。一是队列按层扩展，所以第一次发现的违规路径边数最少，但这条路径未必唯一；二是同一状态只入队一次，而变量的取值组合有限，所以队列必然走空。本章实验把这两条性质都直接显示成数字：已访问状态数、合并的重复边、最大深度。' },
      { type: 'p', text: '把顾客数从 2 调到 3，状态数从 9 跳到 18；把库存从 1 调到 2，两位顾客时缺陷版反而走完了——因为一件库存卖出两件才越界，而两件库存刚好够两人各买一件。这些数字并非巧合，而是这台状态机在给定配置下的可达状态计数；换一组参数就得重新算。' },
      { type: 'table', head: ['顾客数', '库存', '缺陷版', '修复版'], rows: [
        ['1', '1', 'complete，3 个状态', 'complete，3 个状态'],
        ['2', '1', 'violation，9 个状态，反例 4 步', 'complete，8 个状态'],
        ['3', '1', 'violation，18 个状态', 'complete，20 个状态']
      ], caption: '以上数字由本页模型当次算出（深度上限 20、状态预算 4000），只覆盖这组配置。顾客每加一位、库存每加一件，状态数就往上跳一截。' },
      { type: 'callout', tone: 'experience', title: '先缩小，再谈放大', text: '先用跑得完的小模型找反例——两位顾客、库存 1；修好之后再逐项增加顾客与库存。一旦状态数量爆炸，就缩小整数域，或者改用 Apalache 的有界检查、TLAPS 的证明。小模型里没找到反例，不等于放大之后也有保证。' },
      { type: 'callout', tone: 'fact', title: 'TLC 的按层探索', text: 'TLC 是显式状态模型检验器：把每个具体状态存下来、去重，按层扩展 Next 生成的后继。遇到违反不变量的状态，就沿父指针打印从 Init 到该状态的每一步与对应的动作。' },
      { type: 'callout', tone: 'warn', title: '被截断的搜索不是完整检查', text: '如果只展开到固定深度，或者状态预算先耗尽，队列还没走空、也没有反例，结论只能是「检查未完成」。要谈完整结论，变量值域必须有限，并且队列确实走空。' }
    ],

    l3: [
      { type: 'h', text: '显式、符号、有界：三种模型检验各查到了什么' },
      { type: 'p', text: '本页的 BFS 是<strong>显式状态</strong>模型检验的最小版本：每个具体状态占一份内存，用键去重。<strong>TLC</strong> 就是这样工作的，它的极限来自状态数与内存。<strong>Apalache</strong> 走另一条路：把有界执行与不变量编码成 SMT 约束，让求解器一次处理大批状态，适合含整数与数据结构的模型。<strong>有界</strong>模型检验明确只查长度不超过 k 的执行：找到反例就结束，但「k 步内没问题」永远不等于「永远没问题」。<strong>TLAPS</strong> 不属于上述任何一种：它把时序性质分解成一条条证明义务，可以交给 SMT 或交互式证明，靠写证明而不是枚举状态。' },
      { type: 'p', text: '<strong>Quint</strong> 是另一套面向 TLA+ 生态的规约语言与工具，用更接近编程语言的语法写状态机，再经由后端做模拟与检查。这里不展开它的语法，要点在于：这些工具回答的是同一个问题——在你写下的模型与配置之内，性质是否成立——只是枚举方式和代价不同。' },
      { type: 'p', text: '<strong>状态去重</strong>是显式检验能否走完的关键。没有去重，两条不同路线汇到同一个局面就要各查一遍，状态数会立刻指数膨胀。实验里的「合并重复边」就是这个计数器：两位顾客时合并 3 次，三位顾客时合并 11 次。去重的前提是能给出稳定的状态键：键太粗会把不同状态误合并、漏掉真实差异，键太细则重复劳动。' },
      { type: 'p', text: '去重之外，还有另一类规约手段叫<strong>对称性</strong>。如果所有顾客在模型里完全同构，「A 已读、B 未读」与「B 已读、A 未读」就属于同一类局面，映射到同一个规范键即可。本页在三位顾客、库存 2 的配置上把它从 27 个状态压到 10 个。代价是规约必须真的对称：一旦某位顾客有特殊余额或身份，粗暴合并就会漏掉真实差异，检查出来的「通过」也就不作数。' },
      { type: 'p', text: '<strong>归纳不变量</strong>走的是另一条路，不靠枚举，只证明两件事：初始状态满足 P，任何满足 P 的状态走一步之后仍然满足 P。由此可知 P 对所有可达状态成立。它不受状态数限制，但需要人找出一条足够强的不变量，而找不变量本身没有通用算法。找不到时通常不是性质不成立，而是不变量不够强——这两件事必须分开说。' },
      { type: 'h', text: '一个用 TLC 校验过的模型：AgentSave' },
      { type: 'p', text: 'v1 的状态空间实验换过一个场景：被考察的 Agent 会赚积分、保存进度，暂停之后还可能重启。变量是 <code>phase</code>、<code>score</code>、<code>saved</code>、<code>earned</code>。<code>Earn</code> 加积分，<code>Save</code> 把未保存的分数并进 <code>saved</code>，<code>Pause</code> 只改阶段。缺陷藏在 <code>Restart</code>：它把 <code>score</code> 清零，却忘了先并入 <code>saved</code>，于是不变量 <code>saved + score = earned</code> 在重启后立刻不成立。' },
      { type: 'code', lang: 'tla+', code: [
        "Restart == phase = \"paused\" /\\ phase' = \"running\"",
        "           /\\ saved' = saved + score   \\* 修复版：先保存再清零",
        "           /\\ score' = 0 /\\ UNCHANGED earned",
      ].join("\n"), caption: '修复后的 Restart。缺陷版把 saved&apos; = saved + score 换成 UNCHANGED saved；「少掉这一行」在 TLA+ 中不等于 saved 自动不变。' },
      { type: 'p', text: '状态一多，问题就从「找不找得到」变成「跑不跑得完」：进程数、消息数、整数域与步数相乘，状态空间随之爆炸。这个模型把 <code>earned</code> 的上限设为 2：修复版 12 个可达状态，缺陷版在第 3 步找到反例时已发现 11 个状态。把上限放宽到 20，修复版的状态数涨到 462 个——上限换一条，规模就差一个量级。' },
      { type: 'callout', tone: 'fact', title: '开发期校验记录（已复核）', text: '上述 AgentSave 模型与两个版本用 TLC 2026.12.16.022133（CalVer 编译戳，对应 1.8.0 滚动版）校验过：关闭死锁检查，积分上限 2，修复版完整探索 12 个可达状态、输出 No error has been found；缺陷版在第 3 步找到不变量违反，已发现 11 个状态。积分上限改成 20 后修复版为 462 个可达状态。校验对象是教学模型，网页没有实时调用 TLC。' },
      { type: 'p', text: '回到本页的实验：它检验的模型与 AgentSave 无关，两个模型的状态数不能互相搬运。真正可复用的只有方法：按层扩展、状态去重、把预算写清楚，并且把「走完了」和「被截断」当成两种不同的结果处理。' },
      { type: 'callout', tone: 'sim', title: '别把三个模型混在一起', text: '本章的实验模型只记「阶段」不记「读取时的判断」，与第 5 章的模型不同；AgentSave 又是第三个模型。三者的数字不能互相搬运，共同点只有三条：按层扩展、状态去重、有界。' }
    ],

    report: {
      checked: 'N 位顾客争抢同一份库存的状态机在缺陷版与修复版下的全部可达状态，以及探索结果的 status（violation / complete / depth-limit / state-limit）。',
      scope: '顾客数 1–3、库存 1–3、深度上限 0–60、状态预算 1–20000；三条探索路径分别是 1 条固定手写轨迹、可配置条数的随机轨迹、BFS 系统探索。默认配置为两位顾客、库存 1、深度 12、预算 4000。',
      assumptions: '每一步只发生一个动作；读取与提交各算一个原子步骤；顾客在模型里完全同构（对称性规约只在勾选时启用）；状态空间在给定预算内有限。',
      result: '发现反例：两位顾客、库存 1 的缺陷版在第 4 步被发现库存为 −1，共 9 个状态。在写明的范围内未发现反例：修复版走完 8 个状态后 complete。检查未完成：深度上限降到 2 返回 depth-limit，状态预算降到 4 返回 state-limit，两者都不报告违规，也不得显示成通过。',
      evidence: '界面显示三条路径各自的轨迹数、已访问不同状态数、重复访问次数、未访问后继、当前深度、status 与首条反例路径。所有数字由 FM.engine.bfs 与 FM.engine.rng 当次算出；同一随机种子与参数重跑得到同一批轨迹。',
      unchecked: '不覆盖四位以上顾客、真实数据库或网络的交错；不检查活性；不是 TLC 的输出；没有证明真实代码符合这个模型。'
    },

    boundary: {
      checked: [
        '缺陷版与修复版都从同一个初始状态出发做真实 BFS，9 / 8 个状态、3 次重复合并、4 步最短反例都由当次执行算出。',
        '触发深度上限或状态预算时，status 分别为 depth-limit 和 state-limit，界面上的文案与颜色跟 complete 明确区分。',
        '随机探索按 FM.engine.rng 的种子生成轨迹，同一种子重跑得到相同的轨迹与统计。'
      ],
      unchecked: [
        '不覆盖四位及以上顾客、复杂动作，也不覆盖真实数据库或网络的交错。',
        '不检查活性，也不证明真实代码符合这个模型。',
        '不是 TLC 的输出；BFS 实现、布局与深度都属于教学模型的一部分。AgentSave 的 12 / 11 / 462 来自 TLC，与本页模型无关。'
      ]
    },

    sources: [
      { label: 'Leslie Lamport · Specifying Systems', url: 'https://lamport.azurewebsites.net/tla/book.html', note: '状态机、Init/Next 与模型检验的经典教材，作者主页提供免费电子版。' },
      { label: 'Leslie Lamport · TLA+ Tools（TLC / Apalache / TLAPS）', url: 'https://lamport.azurewebsites.net/tla/tools.html', note: 'TLC 是显式状态模型检验器；这里也能查到 Apalache 与 TLAPS 各自的定位。' },
      { label: 'Hillel Wayne · Learn TLA+', url: 'https://learntla.com/', note: '面向工程师的实践材料，适合接着把本章模型写成可运行的 TLA+。' },
      { label: 'Quint · 官方文档', url: 'https://quint.sh/docs', note: '面向 TLA+ 生态的规约语言与工具链；本章只作定位介绍，不展开语法。' }
    ],

    lab: {
      name: '随机探索与系统探索对照',
      brief: '同一个状态机，三条路径各跑一遍：固定手写轨迹、随机轨迹、BFS 系统探索。调整顾客数与库存，看状态数怎么涨；把深度或预算调小，看结论怎样从「完成」变成「未完成」。',
      kind: 'real',
      mount(root, api) {
        const K = FM.labKernels.ch03;
        let variant = 'bug';
        let customers = 2;
        let stock = 1;
        let allowCommit = true;
        let completed = false;
        let lastRandom = null;
        let lastExplore = null;

        root.innerHTML = [
          '<div class="stack ch03-lab">',
          '  <div class="panel">',
          '    <div class="label">模型配置</div>',
          '    <div class="choices ch03-variants" data-variants role="group" aria-label="选择模型版本"></div>',
          '    <div class="ch03-controls">',
          '      <label class="ch03-field" for="ch03-customers"><span class="label">顾客数</span><select id="ch03-customers" data-customers><option value="1">1</option><option value="2" selected>2</option><option value="3">3</option></select></label>',
          '      <label class="ch03-field" for="ch03-stock"><span class="label">初始库存</span><select id="ch03-stock" data-stock><option value="1" selected>1</option><option value="2">2</option><option value="3">3</option></select></label>',
          '      <label class="ch03-field" for="ch03-depth"><span class="label">深度上限</span><select id="ch03-depth" data-depth><option value="2">2</option><option value="12" selected>12</option><option value="20">20</option></select></label>',
          '      <label class="ch03-field" for="ch03-budget"><span class="label">状态预算</span><select id="ch03-budget" data-budget><option value="4">4</option><option value="4000" selected>4000</option></select></label>',
          '    </div>',
          '    <div class="ch03-checks" role="group" aria-label="允许的动作">',
          '      <label><input type="checkbox" checked disabled> 读取（必须保留）</label>',
          '      <label><input type="checkbox" data-allow-commit checked> 提交</label>',
          '      <label><input type="checkbox" data-symmetry> 对称性规约（合并同构顾客）</label>',
          '    </div>',
          '  </div>',
          '  <div class="panel">',
          '    <div class="label">路径 ① 固定手写轨迹</div>',
          '    <p class="small">按「每位顾客先读、再依次提交」这一条写死的顺序回放，看它在当前版本下走到哪个状态。</p>',
          '    <div class="actions"><button type="button" class="btn secondary" data-act="hand">回放手写轨迹</button></div>',
          '    <div data-hand-out></div>',
          '  </div>',
          '  <div class="panel">',
          '    <div class="label">路径 ② 随机轨迹</div>',
          '    <div class="ch03-controls">',
          '      <label class="ch03-field" for="ch03-seed"><span class="label">随机种子</span><input type="text" id="ch03-seed" data-seed value="ch06-explore" autocomplete="off" spellcheck="false"></label>',
          '      <label class="ch03-field" for="ch03-traces"><span class="label">轨迹条数</span><select id="ch03-traces" data-traces><option value="6">6</option><option value="12" selected>12</option><option value="40">40</option></select></label>',
          '      <label class="ch03-field" for="ch03-steps"><span class="label">每条最多步数</span><select id="ch03-steps" data-steps><option value="4">4</option><option value="8" selected>8</option><option value="12">12</option></select></label>',
          '    </div>',
          '    <div class="actions"><button type="button" class="btn" data-act="random">生成随机轨迹</button></div>',
          '    <div class="metricrow" data-random-metrics></div>',
          '    <div data-random-verdict></div>',
          '    <div data-unvisited></div>',
          '  </div>',
          '  <div class="panel">',
          '    <div class="label">路径 ③ BFS 系统探索</div>',
          '    <div class="actions"><button type="button" class="btn" data-act="explore">开始系统探索</button></div>',
          '    <div class="ch03-verdict" data-explore-verdict></div>',
          '    <div class="metricrow" data-explore-metrics></div>',
          '    <div class="graph" data-graph tabindex="0" role="group" aria-label="BFS 发现树，可横向滚动"></div>',
          '    <div data-path></div>',
          '  </div>',
          '</div>'
        ].join('\n');

        const ui = {
          variants: root.querySelector('[data-variants]'),
          customers: root.querySelector('[data-customers]'),
          stock: root.querySelector('[data-stock]'),
          depth: root.querySelector('[data-depth]'),
          budget: root.querySelector('[data-budget]'),
          allowCommit: root.querySelector('[data-allow-commit]'),
          symmetry: root.querySelector('[data-symmetry]'),
          seed: root.querySelector('[data-seed]'),
          traces: root.querySelector('[data-traces]'),
          steps: root.querySelector('[data-steps]'),
          handOut: root.querySelector('[data-hand-out]'),
          randomMetrics: root.querySelector('[data-random-metrics]'),
          randomVerdict: root.querySelector('[data-random-verdict]'),
          unvisited: root.querySelector('[data-unvisited]'),
          exploreVerdict: root.querySelector('[data-explore-verdict]'),
          exploreMetrics: root.querySelector('[data-explore-metrics]'),
          graph: root.querySelector('[data-graph]'),
          path: root.querySelector('[data-path]')
        };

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

        function options() {
          return {
            variant: variant,
            customers: customers,
            stock: stock,
            allowCommit: allowCommit,
            symmetry: ui.symmetry.checked,
            depthLimit: Number(ui.depth.value),
            stateLimit: Number(ui.budget.value)
          };
        }

        function stateText(state) {
          const parts = state.phases.map((phase, index) => K.nameOf(index) + ' ' + K.phaseLabel[phase]);
          return '库存 ' + state.stock + ' · ' + parts.join(' · ');
        }

        function runHand() {
          const trace = K.handTrace.slice(0, customers * 2);
          const result = K.replay({ variant: variant, customers: customers, stock: stock, actions: trace });
          const tokens = result.steps.map((step, index) => {
            const tone = step.state.stock < 0 ? 'bad' : (index === 0 ? 'active' : '');
            return '<span class="token ' + tone + '">t' + index + ' · ' + step.label + ' · 库存 ' + step.state.stock + '</span>';
          }).join('<span class="arr" aria-hidden="true">→</span>');
          const end = result.steps[result.steps.length - 1];
          const bad = end.state.stock < 0;
          ui.handOut.innerHTML = '<div class="timeline" role="group" aria-label="手写轨迹回放">' + tokens + '</div>' +
            '<div class="feedback ' + (bad ? 'bad' : 'warm') + '"><strong>' + (bad ? '这一条轨迹就撞到了库存为负' : '这一条轨迹顺利走完了') + '</strong><span> ' +
            (bad
              ? '手写轨迹只覆盖这一种顺序：撞到一次就足以否证，但它撞不到，也不说明别的顺序安全。'
              : '手写轨迹只有一条：它只说明这条顺序没出问题，不能说明别的顺序也没问题。要得出结论，还得看系统探索。') + '</span></div>';
          if (bad) markDone();
        }

        function statusHTML(info, label) {
          return '<div class="feedback ' + info.cls + '"><strong>' + (label || '结论：' + info.text) + '</strong>';
        }

        function metricCells(el, cells) {
          el.innerHTML = cells.map((cell) =>
            '<div><div class="label">' + cell[0] + '</div>' + (cell[2] ? '<span class="status ' + cell[2] + '">' + cell[1] + '</span>' : '<div class="big">' + cell[1] + '</div>') + '</div>'
          ).join('');
        }

        function runRandom() {
          const result = K.randomExplore({
            variant: variant,
            customers: customers,
            stock: stock,
            allowCommit: allowCommit,
            seed: ui.seed.value.trim() || 'ch06-explore',
            traces: Number(ui.traces.value),
            maxSteps: Number(ui.steps.value)
          });
          lastRandom = result;
          metricCells(ui.randomMetrics, [
            ['种子', result.seedText],
            ['已执行轨迹', String(result.completedTraces)],
            ['不同状态', String(result.distinctStates)],
            ['重复访问', String(result.repeatedVisits)],
            ['已走过的转换', result.edgeCovered + ' / ' + result.edgeTotal],
            ['当前深度', String(result.maxDepth)]
          ]);
          if (result.violation) {
            ui.randomVerdict.innerHTML = '<div class="feedback bad"><strong>第 ' + (result.violation.traceIndex + 1) + ' 条轨迹撞到库存为负</strong><span> 第 ' + result.violation.depth + ' 步达到 stock = ' + result.violation.state.stock + '。随机探索能撞到反例就足以否证，但没撞到不等于没有。</span></div>';
            markDone();
          } else {
            ui.randomVerdict.innerHTML = '<div class="feedback warm"><strong>这批随机轨迹没有撞到违规</strong><span> 这是抽样结论：' + result.completedTraces + ' 条轨迹覆盖了 ' + result.edgeCovered + ' 条转换，另外还有 ' + result.unvisitedCount + ' 条转换没有走过。随机探索不会给出「范围检查完毕」这种结论。</span></div>';
          }
          if (result.unvisitedCount) {
            const list = result.unvisitedEdges.slice(0, 8).map((edge) => {
              const parts = edge.split('>');
              return '<li class="ch03-edge">' + parts[0] + ' <span class="arr" aria-hidden="true">→</span> ' + parts[1] + '</li>';
            }).join('');
            ui.unvisited.innerHTML = '<div class="ch03-unvisited"><div class="label">未访问的后继（前 ' + Math.min(8, result.unvisitedCount) + ' 条，共 ' + result.unvisitedCount + ' 条）</div><ul>' + list + '</ul></div>';
          } else {
            ui.unvisited.innerHTML = '<p class="small">这批轨迹走遍了当前范围内全部 ' + result.edgeTotal + ' 条转换——但这只是这次抽样恰好走全，并不构成覆盖保证。</p>';
          }
        }

        function graphHTML(result) {
          const nodes = result.nodes;
          if (!nodes.length) return '';
          const maxDepth = nodes.reduce((m, n) => Math.max(m, n.depth), 0);
          const levels = [];
          nodes.forEach((node) => { (levels[node.depth] = levels[node.depth] || []).push(node.id); });
          const width = 640;
          const top = 46;
          const row = 104;
          const height = top + maxDepth * row + 60;
          const pos = new Map();
          levels.forEach((ids, depth) => {
            ids.forEach((id, index) => {
              pos.set(id, { x: (index + 1) * width / (ids.length + 1), y: top + depth * row });
            });
          });
          const onPath = new Set();
          if (result.violation) {
            let cursor = result.violation.nodeId;
            let guard = 0;
            while (cursor >= 0 && guard < 200) {
              onPath.add(cursor);
              cursor = nodes[cursor].parent;
              guard += 1;
            }
          }
          const parts = [];
          parts.push('<svg class="dense" viewBox="0 0 ' + width + ' ' + height + '" role="img" aria-label="BFS 发现树：' + nodes.length + ' 个已访问状态，最大深度 ' + result.maxDepth + '">');
          parts.push('<defs><marker id="ch03-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0 L8 4 L0 8 Z" fill="#93a5a7"/></marker><marker id="ch03-arrow-bad" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0 L8 4 L0 8 Z" fill="#a23832"/></marker></defs>');
          nodes.forEach((node) => {
            if (node.parent < 0) return;
            const from = pos.get(node.parent);
            const to = pos.get(node.id);
            if (!from || !to) return;
            const hot = onPath.has(node.id) && onPath.has(node.parent);
            parts.push('<path d="M ' + from.x + ' ' + (from.y + 25) + ' C ' + from.x + ' ' + (from.y + 62) + ', ' + to.x + ' ' + (to.y - 62) + ', ' + to.x + ' ' + (to.y - 25) + '" fill="none" stroke="' + (hot ? '#a23832' : '#b3c0c2') + '" stroke-width="' + (hot ? 2.4 : 1.2) + '" marker-end="url(#' + (hot ? 'ch03-arrow-bad' : 'ch03-arrow') + ')"/>');
          });
          nodes.forEach((node) => {
            const at = pos.get(node.id);
            if (!at) return;
            const bad = node.state.stock < 0;
            const hot = onPath.has(node.id);
            const fill = bad ? '#fae6e3' : hot ? '#f7e9df' : '#e9f0f3';
            const stroke = bad ? '#a23832' : hot ? '#a84e32' : '#88a5b2';
            const color = bad ? '#8f2d27' : '#202b31';
            const phases = node.state.phases.map((phase, index) => K.nameOf(index) + K.phaseLabel[phase].charAt(0)).join(' ');
            parts.push('<g><title>库存 ' + node.state.stock + '；' + phases + '；深度 ' + node.depth + '；动作：' + node.label + '</title>' +
              '<rect x="' + (at.x - 58) + '" y="' + (at.y - 23) + '" width="116" height="46" rx="8" fill="' + fill + '" stroke="' + stroke + '" stroke-width="' + (hot || bad ? 2 : 1.2) + '"/>' +
              '<text x="' + at.x + '" y="' + (at.y - 4) + '" text-anchor="middle" font-size="12.5" font-weight="700" fill="' + color + '">库存 ' + node.state.stock + '</text>' +
              '<text x="' + at.x + '" y="' + (at.y + 14) + '" text-anchor="middle" font-size="9.5" fill="' + color + '">' + phases + '</text></g>');
          });
          parts.push('</svg>');
          return parts.join('');
        }

        function runExplore() {
          const result = K.explore(options());
          lastExplore = result;
          const info = K.statusInfo[result.status] || { text: result.status, cls: '' };
          const scope = result.customers + ' 位顾客、库存 ' + result.stock + (result.symmetry ? '、对称性规约已开启' : '');
          const detail = result.violation
            ? '最短反例是第 ' + result.violation.depth + ' 步走到 stock = ' + result.violation.state.stock + '：' + result.violation.path.filter((step) => step.label).map((step) => step.label).join(' → ') + '。'
            : result.status === 'complete'
              ? '队列走空：' + result.stateCount + ' 个可达状态全部检查完，' + scope + ' 之内没有违反库存非负的状态。'
              : '队列没有走空（先到的是' + (result.status === 'depth-limit' ? '深度上限 ' + result.depthLimit : '状态预算 ' + result.stateLimit) + '），因此这次检查没有得出任何关于安全的结论。';
          ui.exploreVerdict.innerHTML = '<div class="feedback ' + info.cls + '"><strong>结论：' + info.text + '</strong><span> ' + detail + '</span></div>';
          metricCells(ui.exploreMetrics, [
            ['已访问状态', String(result.stateCount)],
            ['合并重复边', String(result.duplicateEdges)],
            ['已扩展转换', String(result.edgeCount)],
            ['最大深度', String(result.maxDepth)],
            ['status', result.status, info.cls]
          ]);
          ui.graph.innerHTML = graphHTML(result);
          ui.graph.setAttribute('aria-label', 'BFS 发现树：' + result.stateCount + ' 个已访问状态，最大深度 ' + result.maxDepth + '，结论 ' + info.text + '。可横向滚动。');
          if (result.violation) {
            const trace = result.violation.path.filter((step) => step.label);
            ui.path.innerHTML = '<div class="ch03-path"><div class="label">最短反例路径 · ' + trace.length + ' 步</div><div class="timeline">' +
              trace.map((step, index) => '<span class="token ' + (step.state.stock < 0 ? 'bad' : '') + '">t' + (index + 1) + ' · ' + step.label + ' · 库存 ' + step.state.stock + '</span>').join('<span class="arr" aria-hidden="true">→</span>') +
              '</div></div>';
            markDone();
          } else if (result.status === 'complete') {
            ui.path.innerHTML = '<p class="small">没有反例路径：修复版在提交前检查库存，两位「已读」并存时只有一位能提交成功。这仍然只是这个有限模型的结论。</p>';
            markDone();
          } else {
            ui.path.innerHTML = '<p class="small">这次没有反例，也没有走完——深度或预算先到，检查停在半路。把上限调大再跑一次。</p>';
          }
        }

        function syncModel() {
          customers = Number(ui.customers.value);
          stock = Number(ui.stock.value);
          allowCommit = ui.allowCommit.checked;
          lastRandom = null;
          lastExplore = null;
          ui.randomMetrics.innerHTML = '';
          ui.randomVerdict.innerHTML = '';
          ui.unvisited.innerHTML = '';
          ui.exploreVerdict.innerHTML = '';
          ui.exploreMetrics.innerHTML = '';
          ui.graph.innerHTML = '';
          ui.path.innerHTML = '';
          ui.handOut.innerHTML = '';
        }

        function onClick(event) {
          const target = event.target instanceof Element ? event.target : null;
          if (!target) return;
          const variantBtn = target.closest('[data-variant]');
          if (variantBtn) {
            if (variantBtn.dataset.variant === variant) return;
            variant = variantBtn.dataset.variant;
            renderVariants();
            syncModel();
            return;
          }
          const act = target.closest('[data-act]');
          if (!act) return;
          if (act.dataset.act === 'hand') { runHand(); return; }
          if (act.dataset.act === 'random') { runRandom(); return; }
          if (act.dataset.act === 'explore') { runExplore(); return; }
        }

        function onChange() { syncModel(); }

        root.addEventListener('click', onClick);
        root.addEventListener('change', onChange);
        api.onCleanup(() => {
          root.removeEventListener('click', onClick);
          root.removeEventListener('change', onChange);
        });

        renderVariants();
        syncModel();
      }
    }
  });
})();
