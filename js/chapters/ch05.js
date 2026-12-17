(() => {
  window.FM = window.FM || { chapters: [] };
  const FM = window.FM;
  if (!FM.labKernels) FM.labKernels = {};

  const NL = String.fromCharCode(10);

  /* ------------------------------------------------------------------------
     可测逻辑：两种减法语义、随机抽样、三步推导。纯函数，mount 只负责渲染。
     ------------------------------------------------------------------------ */

  /** 数学整数减法：差值可以为负。 */
  function decrementInt(x, y) { return x - y; }

  /** 自然数减法：按 Lean / Coq 的 Nat.sub 语义，在 0 处截断。 */
  function decrementNat(x, y) { return x - y < 0 ? 0 : x - y; }

  const PROOF_STEPS = [
    {
      id: 1,
      title: '把前提放进上下文',
      expr: 'h : y ≤ x',
      note: '已知购买量不超过库存。从此只用这条假设推理，不再看具体数字。'
    },
    {
      id: 2,
      title: '两边同时减去 y',
      expr: 'y - y ≤ x - y',
      note: '不等式两边减去同一个数，方向不变。'
    },
    {
      id: 3,
      title: '化简左边',
      expr: '0 ≤ x - y，即 x - y ≥ 0',
      note: 'y - y = 0，得到要证的结论：扣减后不小于零。这串推导对任意整数成立。'
    }
  ];

  const SEEDS = ['ch05-1', 'ch05-2', 'ch05-3', 'ch05-4', 'ch05-5'];

  /**
   * 随机抽样：同一批 (x, y) 同时按 Int 与 Nat 求值。
   * 保留前提时，前提不成立的样本不进入检查（因此不会被算成反例）；
   * 删掉前提时，全部样本都进入检查——这正是「找反例」的动作。
   *
   * 返回的计数之间存在恒等关系，测试直接断言它们：
   *   truncated      === premiseViolations        （恰好是 y > x 的样本）
   *   intFailures    === 前提删除时的 premiseViolations（全部扣成负数）
   *   natFailures    === 0                        （截断让反例不可能出现）
   */
  function runSample(options) {
    const opts = options || {};
    const samples = Number.isFinite(opts.samples) ? Math.max(1, Math.trunc(opts.samples)) : 200;
    const max = Number.isFinite(opts.max) ? Math.max(0, Math.trunc(opts.max)) : 100;
    const premiseKept = !(opts.premise === false || opts.premise === 'drop');
    const seedText = opts.seed == null ? SEEDS[0] : String(opts.seed);
    const random = FM.engine.rng(seedText);

    let checked = 0;
    let premiseViolations = 0;
    let intFailures = 0;
    let natFailures = 0;
    let truncated = 0;
    let firstCounterexample = null;
    let firstTruncated = null;
    const rows = [];

    for (let i = 0; i < samples; i += 1) {
      const x = random.int(0, max);
      const y = random.int(0, max);
      const holds = y <= x;
      const intDiff = decrementInt(x, y);
      const natDiff = decrementNat(x, y);
      if (!holds) premiseViolations += 1;
      if (natDiff !== intDiff) {
        truncated += 1;
        if (!firstTruncated) firstTruncated = { x: x, y: y, intDiff: intDiff, natDiff: natDiff, index: i + 1 };
      }

      const counted = premiseKept ? holds : true;
      if (counted) {
        checked += 1;
        if (intDiff < 0) intFailures += 1;
        if (natDiff < 0) natFailures += 1;
        if (!premiseKept && !firstCounterexample && intDiff < 0) {
          firstCounterexample = { x: x, y: y, intDiff: intDiff, natDiff: natDiff, index: i + 1 };
        }
      }
      if (rows.length < 8) {
        rows.push({ x: x, y: y, intDiff: intDiff, natDiff: natDiff, holds: holds, counted: counted });
      }
    }

    return {
      seedText: seedText,
      samples: samples,
      max: max,
      premiseKept: premiseKept,
      checked: checked,
      premiseViolations: premiseViolations,
      intFailures: intFailures,
      natFailures: natFailures,
      truncated: truncated,
      firstCounterexample: firstCounterexample,
      firstTruncated: firstTruncated,
      rows: rows,
      /** Nat 上的「非负」恒真：只要样本里出现过 y > x，就能看到截断把负差抹平。 */
      natVacuous: natFailures === 0 && truncated > 0
    };
  }

  /** 给一组具体数字，同时给出两种语义下的前提与结论状态。 */
  function checkPair(x, y) {
    const intDiff = decrementInt(x, y);
    const natDiff = decrementNat(x, y);
    return {
      x: x,
      y: y,
      premiseHolds: y <= x,
      intDiff: intDiff,
      natDiff: natDiff,
      intOk: intDiff >= 0,
      natOk: natDiff >= 0,
      truncated: natDiff !== intDiff
    };
  }

  const LEAN_SNIPPETS = [
    '-- 命题：对任意整数，若购买量不超过库存，则扣减后不小于零',
    'theorem stock_nonnegative (x y : Int)',
    '    (h : y <= x) : 0 <= x - y := by',
    '  omega',
    '',
    '-- 换成自然数再去掉前提：命题仍然成立，但已经变成恒真',
    'theorem nat_nonneg_trivial (x y : Nat) : 0 <= x - y := by',
    '  omega',
    '',
    '-- 能区分截断的表达式在 Nat 上就不成立了',
    'theorem nat_sub_cannot_restore : Not (forall x y : Nat, x - y + y = x) := by',
    '  intro h',
    '  have hc := h 0 1',
    '  omega'
  ].join(NL);

  FM.labKernels.ch05 = {
    decrementInt: decrementInt,
    decrementNat: decrementNat,
    proofSteps: PROOF_STEPS,
    seeds: SEEDS,
    runSample: runSample,
    checkPair: checkPair,
    leanSnippets: LEAN_SNIPPETS
  };

  FM.chapters.push({
    id: 'ch05',
    order: 8,
    phase: 3,
    stage: '数学证明',
    nav: '试一万次不如证明',
    title: '试一万个数字，不如一个证明？',
    lede: '从一个库存扣减函数说起：随机试过的数字只是有限几个点，证明才覆盖所有满足前提的输入。',
    conclusion: '随机性质测试能给出反例，但给不出全称结论：它只检查跑过的那批输入。证明从前提出发，按推理规则推出结论，覆盖任意大小的整数。Lean 4 把「对任意满足前提的输入成立」写成一个带类型的证明项，由证明内核检查；它保证的是写下的命题与前提，不包括需求本身，也不包括真实代码。换成自然数还要多一层小心：减法在零处截断，会让「非负」变成一条不需要证明的恒真命题。',
    story: '仓库里有 <code>x</code> 件库存，一笔订单要买走 <code>y</code> 件，约定购买量不得超过现有库存。工程师写了脚本，随机试了 10 万组 <code>(x, y)</code>，全部通过。下周库存可能到 100 万，这个数量级不在脚本试过的范围里。你凭什么相信「扣完不会小于零」仍然成立？',

    frame: {
      object: '一个库存扣减函数的算术性质：整数减法 x − y 在什么前提下非负。',
      property: '对任意满足 y ≤ x 的整数，x − y ≥ 0；换成自然数时，这条性质是否还表达同一个业务约束。',
      exploration: '按种子随机生成 (x, y) 样本；删掉前提，让样本越过 y ≤ x 去找反例。',
      oracle: '把 x − y 与 0 比较；再用两种减法语义各算一遍，看换掉语义之后命题会不会变空。',
      evidence: '「范围内没发现反例」只能支持有限结论；把 Lean 片段写出来并通过证明内核检查，才能支持全称结论，而这条结论仍以定义、前提、公理为界。'
    },

    predict: {
      question: '已经试过 10 万组整数 (x, y) 都没发现问题，能说明「只要 y ≤ x，就有 x − y ≥ 0」吗？',
      choices: [
        '能：10 万组已经足够多',
        '不能：样例只覆盖试过的输入，需要从前提推出结论的证明',
        '能：只要 x 不超过 10 万'
      ],
      answer: 1,
      why: '10 万组只是 10 万个点：只要有一个没试过的输入让结论为假，全称命题就不成立。证明从 y ≤ x 出发，按推理规则推出结论，覆盖任意大小的整数。'
    },

    terms: [
      { term: '命题（Proposition）', def: '一个能判断真假的陈述，例如「对任意满足 y ≤ x 的整数，x − y ≥ 0」。' },
      { term: '证明（Proof）', def: '从假设出发、按推理规则构造的理由；在 Lean 里，它最终是一个可被检查的证明项。' },
      { term: '证明目标（Goal）', def: '证明状态中尚未构造的部分。上下文列出已知假设，目标行写出要证明的结论。' },
      { term: '策略（Tactic）', def: '用来分解、化简和闭合目标的命令，例如 intro、apply、omega。它只负责构造证明项，不做最终判定。' },
      { term: '证明内核（Kernel）', def: 'Lean 中只按类型规则检查证明项是否属于目标命题的小型程序。它不执行策略，也不判断需求。' }
    ],

    l1: [
      { type: 'p', text: '随机测试跑完之后，屏幕上通常只有两个数字：试了多少组、失败多少组。前提成立时，<code>x − y</code> 无论 <code>x</code>、<code>y</code> 怎么取值都 ≥ 0，因为「购买量不超过库存」本身就排除了差额为负的可能。你并没有试遍所有整数，真正做的是三步推导：从 <code>y ≤ x</code> 出发，两边同时减去 <code>y</code>，得到 <code>0 ≤ x − y</code>。推导面对的是符号 <code>x</code>、<code>y</code>，对任意整数都成立；随机样本只用来挑几个具体例子对照。' },
      { type: 'p', text: '删掉前提，同一个测试立刻变了样：样本里总有一部分 <code>y &gt; x</code>，此时 <code>x − y</code> 为负。这不是程序有 bug，而是命题本身为假。反例一旦出现，全称命题就被否掉了——这正是随机测试最擅长的动作：证伪；而证明恰好是它做不到的。样本再多，也只能说明「这批输入里没碰到」。' },
      { type: 'p', text: '两者的差别，一句话就能说清：' },
      { type: 'list', items: [
        '<strong>测试</strong>问「我试过的这群输入里，有没有让结论为假？」——答「没有」时，结论仍可能被没试过的输入推翻。',
        '<strong>证明</strong>问「从前提能不能推出结论？」——答案与具体数字无关，覆盖所有满足前提的输入。',
        '<strong>反例</strong>是证伪的完整证据：一组具体输入就够，不需要再多试。',
        '<strong>前提</strong>是命题的一部分：删掉它，<code>y &gt; x</code> 的时候结论自然不成立，问题出在命题，不在样本数。'
      ] },
      { type: 'p', text: 'Lean 4 让这样的推导成为机器可以检查的对象：命题就是类型，证明则是这个类型里的一个程序项。你写下目标，用 <code>intro</code>、<code>omega</code> 这类策略构造证明项；最后由一个很小的证明内核按类型规则判断它是否属于目标类型。检查通过之后，你得到的是「存在一个符合规则的证明项」，而不是「我试过很多次」。' }
    ],

    l2: [
      { type: 'h', text: '证明状态：上下文里的假设，以及下一行的目标' },
      { type: 'p', text: '在 Lean 的 <code>by</code> 块里，你始终面对一个证明状态：上面是上下文里的假设，下面是 ⊢ 之后的目标。假设 <code>h : y ≤ x</code> 读作「已知 y ≤ x」。策略改变的就是这个状态：<code>intro</code> 把蕴含的前提搬进上下文；<code>apply</code> 把当前目标与某个引理的结论对齐，留下新的子目标；<code>exact</code> 给出类型正好匹配的证明项；<code>omega</code> 处理线性整数算术。策略脚本最终产出证明内核能读的证明项。滑杆旁的三步推导，是把同一个结论展开给读者看的数学推导；<code>omega</code> 则把这一步交给自动化。' },
      { type: 'code', lang: 'lean', code: 'theorem stock_nonnegative (x y : Int)\n    (h : y ≤ x) : 0 ≤ x - y := by\n  omega', caption: '教学片段：显式前提 h : y ≤ x，目标 0 ≤ x − y。开发期用 Lean 4.37.0 编译通过。' },
      { type: 'p', text: '为什么用 <code>Int</code> 而不是 <code>Nat</code>？<code>Nat</code> 的减法在 0 处截断；若改用 <code>Nat</code> 并去掉前提 <code>y ≤ x</code>，「<code>x − y ≥ 0</code>」几乎自动成立，也就不再表达「扣减后不为负」。这里用 <code>Int</code> 做数学整数减法，并把 <code>y ≤ x</code> 写成显式前提，才谈得上真正的证明义务。下一节把这一点展开来讲。' },
      { type: 'h', text: '证明的可信度也要检查：sorry 与公理' },
      { type: 'p', text: '<code>#print axioms</code> 会列出声明用到的公理。<code>sorry</code> 会让 Lean 发出警告并引入 <code>sorryAx</code>：文件能编译，不等于已经证明；自己加的 <code>axiom</code> 同样如此，结论只在这些假设下成立。验证产物里应当把 <code>sorry</code> 和新增公理当作阻断项，交给 CI 拦截。' },
      { type: 'code', lang: 'lean', code: "theorem todo (p : Prop) : p := by\n  sorry\n\n#print axioms todo\n-- warning: declaration uses 'sorry'\n-- 'todo' depends on axioms: [sorryAx]", caption: 'sorry 示例（开发期用 Lean 4.37.0 按预期得到警告与 sorryAx）' },
      { type: 'callout', tone: 'warn', title: '公理清单比定理名值得看', text: '<code>stock_nonnegative</code> 在 Lean 4.37.0 下的 <code>#print axioms</code> 输出是 <code>[propext, Classical.choice, Quot.sound]</code>：这三条是 Lean 数学库的基础公理，属于正常的信任基。它们不会让定理变错，但意味着「已证明」更准确的说法是「在这些公理与这份定义下成立」。如果清单里出现了自己声明的 <code>axiom</code>，性质就已经被假设掉了。' },
      { type: 'h', text: '整数与自然数：同一个不等式，两种含义' },
      { type: 'p', text: '把 <code>Int</code> 换成 <code>Nat</code>，<code>0 ≤ x − y</code> 这条「业务性质」会悄悄变成恒真的命题：自然数减法在零处截断，<code>5 − 9</code> 的结果是 <code>0</code> 而不是 <code>−4</code>，于是不论 <code>x</code>、<code>y</code> 取什么，<code>x − y</code> 都不为负。实验里删掉前提再跑一遍，<code>Int</code> 列的反例随样本成比例增加，<code>Nat</code> 列始终是 0：自然数版本并没有更安全，它只是不再检查任何东西了。' },
      { type: 'table', head: ['表达式', 'Int（数学整数）', 'Nat（减法在 0 处截断）'], rows: [
        ['x − y，y &gt; x', '负数，例如 3 − 5 = −2', '0'],
        ['0 ≤ x − y，不带前提', '假，反例 (3, 5)', '真，对所有 x、y 成立'],
        ['0 ≤ x − y，前提 y ≤ x', '真，需要证明', '真，不需要任何前提'],
        ['x − y + y = x', '恒成立', '只在 y ≤ x 时成立'],
        ['当业务性质用', '有验证内容', '不构成任何约束']
      ], caption: '判断一条形式化命题是否「有内容」，要看它在去掉前提或换掉语义之后是否仍然为真。' },
      { type: 'code', lang: 'lean', code: "-- 换到 Nat 上：减法在 0 处截断，非负性不带前提就成立\ntheorem nat_nonneg_trivial (x y : Nat) : 0 ≤ x - y := by\n  omega\n\n-- 「恒真」到什么程度：y > x 时差值被抹成 0，它照样为真\nexample : (5 : Nat) - 9 = 0 := by decide\n\n-- 想表达真正的扣减语义，得换一条会被截断证伪的等式\ntheorem nat_sub_cannot_restore : ¬ (∀ x y : Nat, x - y + y = x) := by\n  intro h\n  have hc := h 0 1\n  omega", caption: '同一个「库存非负」，在 Nat 上是不需要证明的恒真命题；换成等式才重新有内容。开发期用 Lean 4.37.0 编译通过。' },
      { type: 'callout', tone: 'experience', title: '写形式化命题时的自查', text: '命题写完后先做两件事：把前提去掉，看它是否还能被证；把语义换成会截断的版本，看它是否还表达原来的约束。两条都过关，才说明这条性质除了读起来通顺，还真的约束了行为。' },
      { type: 'p', text: '所以「证明内核通过」的含义其实很确切：存在一个符合类型规则的证明项，它的类型正是那个命题，并且只依赖列出的公理。你的前提是否真实、命题是否符合需求、这个函数与线上服务是什么关系，都不在它的检查范围里。要把证明接进工程，至少要做三件事：写清前提与输入域；在 CI 里拒绝 <code>sorry</code>、审查新增公理；用测试、基于模型的测试或精化论证，把定义和真实实现接起来。' }
    ],

    l3: [
      { type: 'h', text: 'Curry–Howard 与依赖类型' },
      { type: 'p', text: '逻辑与计算的这种对应，就是 Curry–Howard 对应：命题 <code>P</code> 对应类型 <code>P</code>，<code>P</code> 的证明对应这个类型的一个程序项；<code>P → Q</code> 对应函数类型，<code>∧</code> 对应积类型，<code>∨</code> 对应和类型，<code>∀</code> 对应依赖函数类型。于是「证明 Q」就变成「构造一个类型为 Q 的项」。Lean 4 建立在一种依赖类型论之上：构造演算，加上非累积的宇宙层级与归纳类型。类型里可以出现值：例如 <code>Fin n</code> 是小于 n 的自然数的类型，索引操作拿到 <code>i : Fin n</code> 时，本身就带着 <code>i &lt; n</code> 的证据。' },
      { type: 'p', text: 'Lean 默认采用构造性逻辑，因此推不出 <code>P ∨ ¬P</code>；要用它，得显式引入 <code>Classical.choice</code> 这类经典公理。Lean 数学库常见的 <code>propext</code>、<code>Classical.choice</code>、<code>Quot.sound</code> 是基础公理；它们与自定义公理一起，构成定理对外的承诺。所以评估一条 Lean 结论时，不能只看定理名，还得看前提、定义和公理清单。' },
      { type: 'p', text: '信任边界在哪儿？源码先经过解析、宏展开和精化（elaboration）：策略、隐式参数和类型类都在这一步处理，最后产出证明内核能读的证明项。证明内核既不执行策略，也不采信策略的自述，只按类型规则检查。所以即便策略本身有 bug，错误命题通常也不会直接通过；但证明内核接受的定理仍然依赖它的定义、前提和公理。' },
      { type: 'p', text: '自然数减法的截断不是实现细节，而是有引理为证的结论：在 Lean 4 的 <code>Nat</code> 上，<code>Nat.sub_eq_zero_of_le</code> 说明 <code>y ≤ x</code> 不成立时 <code>x − y = 0</code>。这条引理让「非负」在 <code>Nat</code> 上恒真，也让任何用「差值不小于零」表达的业务约束在这个语义下失去内容。评估形式化命题时先问三件事：定义域是什么、减法按哪种语义、前提有没有被写进命题本身。' },
      { type: 'callout', tone: 'fact', title: '本页的校验范围', text: '网页实验里的随机样本、两种差值与三步推导都由当前浏览器的 JavaScript 真实计算。Lean 片段的编译与 <code>#print axioms</code> 输出在开发期完成（Lean 4.37.0，命令 <code>lean Stock.lean</code>），由 <code>tools/verify-snippets.sh</code> 复核；页面不调用 Lean 的证明内核，实验里的策略演示是教学模拟。' }
    ],

    report: {
      checked: '库存扣减 x − y 在 Int 与 Nat 两种语义下的非负性，以及删掉前提 y ≤ x 之后，同一命题会不会被反例推翻。',
      scope: '随机样本数与取值范围由实验控件决定（默认 500 组、x、y ∈ 0…100）；Lean 片段在开发期编译一次，覆盖的是写死的那个命题。',
      assumptions: '随机样本独立均匀取自给定整数区间；Int 减法为数学整数减法、Nat 减法在零处截断；Lean 片段只包含命题本身，不包含任何真实库存代码。',
      result: '发现反例：删掉前提 y ≤ x 后，Int 侧的反例数等于进入检查的样本数（每个 y > x 的样本都给出负差）；保留前提时 Int 与 Nat 的反例计数均为 0，但这只是「写明的输入范围内未发现反例」，不是全称结论。Nat 侧删掉前提后反例仍是 0，因为截断让命题变成恒真。Lean 片段在 Lean 4.37.0 下编译通过，#print axioms 显示依赖 [propext, Classical.choice, Quot.sound]。',
      evidence: '页面显示随机种子，相同种子与参数产生相同样本序列；实验给出每组样本的 x、y 与两种语义下的差值。Lean 侧的可复查命令是 tools/verify-snippets.sh，输出记录在「边界、证据与来源」页。',
      unchecked: '没有覆盖任意大整数的全称结论（随机样本不构成证明，证明由 Lean 片段承担）；没有验证前提是否符合业务、库存数据是否真实；没有检查 Lean 定义与线上实现的对应关系（精化、基于模型的测试）。'
    },

    boundary: {
      checked: [
        '随机抽样按 FM.engine.rng(seed) 生成 (x, y)，同一组样本分别用 Int 与 Nat 两种语义求差值，计数由当次执行算出。',
        '删掉前提 y ≤ x 后，实验会把每个 y > x 的样本记成 Int 侧的反例；Nat 侧因为截断恒为 0，界面上同时显示两者，避免把「没有反例」误读成更强的结论。',
        '三步推导从 h : y ≤ x 出发，写出两边同减与化简，说明结论对任意满足前提的整数成立。'
      ],
      unchecked: [
        '随机样本支持不了全称结论：10 万组全过，也排除不了第 10 万零一组失败。',
        '页面不运行 Lean 的证明内核；策略演示与 #print axioms 的说明都是教学模拟，真实输出由 tools/verify-snippets.sh 在开发期产生。',
        '不检查前提是否符合业务、库存数据是否真实，也不检查 Lean 定义与线上实现的对应关系。'
      ]
    },

    sources: [
      { label: 'Theorem Proving in Lean 4 · Avigad、de Moura、Kong、Ullrich', url: 'https://lean-lang.org/theorem_proving_in_lean4/', note: 'Lean 4 官方教程；依赖类型、命题即类型、策略、目标与公理等概念的主要参考。' },
      { label: 'Lean Language Reference · Elaboration and Compilation', url: 'https://lean-lang.org/doc/reference/latest/Elaboration-and-Compilation/', note: '说明从策略脚本生成证明项、再由证明内核检查的完整流程。' },
      { label: 'Lean Language Reference · Axioms', url: 'https://lean-lang.org/doc/reference/latest/Axioms/', note: '公理与证明依赖的机制；配合 #print axioms 审查定理依赖。' },
      { label: 'Theorem Proving in Lean 4 · Axioms and Computation', url: 'https://lean-lang.org/theorem_proving_in_lean4/Axioms-and-Computation/', note: '教材第 12 章：公理、计算与可信性边界。' }
    ],

    lab: {
      name: '库存扣减：随机测试、反例与证明',
      brief: '先保留前提跑一次随机测试，再删掉前提跑一次看反例；然后把三步推导走完，对照 Lean 4 里同一个命题的写法，最后看看自然数减法会不会让这条性质变成恒真命题。',
      kind: 'real',
      mount(root, api) {
        const K = FM.labKernels.ch05;
        const { esc } = FM.utils;
        const state = {
          seed: K.seeds[0],
          samples: 500,
          max: 100,
          premise: 'keep',
          step: 0,
          tactic: null,
          ranKeep: false,
          ranDrop: false,
          last: null
        };

        root.innerHTML = [
          '<div class="stack ch05-lab">',
          '  <div class="grid2">',
          '    <div class="panel">',
          '      <div class="label">随机种子</div>',
          '      <label class="label" for="ch05-seed" style="display:block;margin:6px 0 4px">改动种子会换一批样本；相同种子与参数重跑得到同一批</label>',
          '      <input type="text" id="ch05-seed" data-seed autocomplete="off" spellcheck="false">',
          '      <div class="actions">',
          '        <button type="button" class="btn" data-run>跑一次随机测试</button>',
          '        <button type="button" class="btn secondary" data-rerun>用同一种子重跑</button>',
          '        <button type="button" class="btn ghost" data-reset>重置</button>',
          '      </div>',
          '    </div>',
          '    <div class="panel">',
          '      <div class="label">样本规模与前提</div>',
          '      <div class="ch05-fields">',
          '        <label for="ch05-samples">样本数',
          '          <select id="ch05-samples" data-samples>',
          '            <option value="100">100</option>',
          '            <option value="500" selected>500</option>',
          '            <option value="2000">2000</option>',
          '          </select>',
          '        </label>',
          '        <label for="ch05-max">取值范围 0…N',
          '          <select id="ch05-max" data-max>',
          '            <option value="10">10</option>',
          '            <option value="100" selected>100</option>',
          '            <option value="1000">1000</option>',
          '          </select>',
          '        </label>',
          '      </div>',
          '      <div class="choices" data-premise-group role="group" aria-label="是否保留前提">',
          '        <button type="button" class="choice" data-premise="keep"><span class="letter">●</span><span><strong>保留前提 y ≤ x</strong><br><span class="small">只检查购买量不超过库存的样本</span></span></button>',
          '        <button type="button" class="choice" data-premise="drop"><span class="letter">○</span><span><strong>删除前提</strong><br><span class="small">全部样本都检查，看 y &gt; x 时会发生什么</span></span></button>',
          '      </div>',
          '    </div>',
          '  </div>',
          '  <div class="panel">',
          '    <div class="ch05-metrics">',
          '      <div><div class="label">已检查样本</div><div class="big" data-checked>0</div></div>',
          '      <div><div class="label">Int 反例</div><div class="big" data-intfail>0</div></div>',
          '      <div><div class="label">Nat 反例</div><div class="big" data-natfail>0</div></div>',
          '      <div><div class="label">差值被截断的样本</div><div class="big" data-trunc>0</div></div>',
          '    </div>',
          '    <div class="feedback" data-result role="status" aria-live="polite"><strong>还没跑</strong><span> 先保留前提跑一次，再删掉前提跑一次。</span></div>',
          '    <div class="tablewrap ch05-rows" data-rows></div>',
          '  </div>',
          '  <div class="panel">',
          '    <div class="label">从具体数字到全称命题：三步推导</div>',
          '    <p class="small">随机测试给的是点，推导给的是符号。下面三步与跑过多少组样本无关。</p>',
          '    <div class="ch05-steps" data-steps></div>',
          '    <div class="actions">',
          '      <button type="button" class="btn secondary" data-step-next>下一步推理</button>',
          '      <button type="button" class="btn ghost" data-step-reset>重走推导</button>',
          '    </div>',
          '    <div class="feedback" data-step-note role="status" aria-live="polite"></div>',
          '  </div>',
          '  <div class="panel">',
          '    <div class="label">Lean 4 里的同一个命题</div>',
          '    <pre class="ch05-snippet" data-snippet></pre>',
          '    <p class="small">最后一步由策略闭合目标。策略只负责构造证明项，判定权在证明内核；页面不运行 Lean。</p>',
          '    <div class="actions" data-tactics>',
          '      <button type="button" class="btn secondary" data-tactic="omega">omega</button>',
          '      <button type="button" class="btn secondary" data-tactic="rfl">rfl</button>',
          '      <button type="button" class="btn secondary" data-tactic="sorry">sorry</button>',
          '    </div>',
          '    <div class="feedback" data-tactic-note role="status" aria-live="polite" hidden></div>',
          '  </div>',
          '</div>'
        ].join('\n');

        const q = (selector) => root.querySelector(selector);
        const seedEl = q('[data-seed]');
        const samplesEl = q('[data-samples]');
        const maxEl = q('[data-max]');
        const premiseGroup = q('[data-premise-group]');
        const checkedEl = q('[data-checked]');
        const intFailEl = q('[data-intfail]');
        const natFailEl = q('[data-natfail]');
        const truncEl = q('[data-trunc]');
        const resultEl = q('[data-result]');
        const rowsEl = q('[data-rows]');
        const stepsEl = q('[data-steps]');
        const stepNoteEl = q('[data-step-note]');
        const snippetEl = q('[data-snippet]');
        const tacticNoteEl = q('[data-tactic-note]');

        seedEl.value = state.seed;
        snippetEl.textContent = K.leanSnippets;

        function setFeedback(el, title, body, tone) {
          el.className = 'feedback' + (tone ? ' ' + tone : '');
          const strong = document.createElement('strong');
          strong.textContent = title;
          const span = document.createElement('span');
          span.textContent = ' ' + body;
          el.replaceChildren(strong, span);
        }

        function renderPremise() {
          premiseGroup.querySelectorAll('[data-premise]').forEach((button) => {
            const on = button.dataset.premise === state.premise;
            button.setAttribute('aria-pressed', String(on));
            const mark = button.querySelector('.letter');
            if (mark) mark.textContent = on ? '●' : '○';
          });
        }

        function renderSteps() {
          stepsEl.replaceChildren();
          K.proofSteps.forEach((step, index) => {
            const node = document.createElement('div');
            node.className = 'proofstep' + (index < state.step ? ' done' : index === state.step ? ' on' : '');
            node.dataset.step = String(step.id);
            const head = document.createElement('strong');
            head.textContent = ['① ', '② ', '③ '][index] + step.title;
            const expr = document.createElement('div');
            expr.className = 'ch05-expr';
            expr.textContent = step.expr;
            const note = document.createElement('div');
            note.className = 'small';
            note.textContent = step.note;
            node.append(head, expr, note);
            stepsEl.append(node);
          });
          if (state.step === 0) {
            setFeedback(stepNoteEl, '还没推导', '点「下一步推理」，从前提 h : y ≤ x 开始。', '');
          } else if (state.step < K.proofSteps.length) {
            setFeedback(stepNoteEl, '第 ' + state.step + ' 步', '结论已推进到「' + K.proofSteps[state.step - 1].expr + '」，还剩 ' + (K.proofSteps.length - state.step) + ' 步。', '');
          } else {
            setFeedback(stepNoteEl, '三步走完', '结论 0 ≤ x − y 是从 h : y ≤ x 推出来的，与跑过多少组样本无关。接下来选一个策略，看看 Lean 靠什么闭合这个目标。', 'good');
          }
        }

        function renderRows(result) {
          const head = '<thead><tr><th scope="col">#</th><th scope="col">x</th><th scope="col">y</th><th scope="col">Int x−y</th><th scope="col">Nat x−y</th><th scope="col">进入检查</th></tr></thead>';
          const body = result.rows.map((row, index) => '<tr><td>' + (index + 1) + '</td><td>' + row.x + '</td><td>' + row.y + '</td><td>' + row.intDiff + '</td><td>' + row.natDiff + '</td><td>' + (row.counted ? '是' : '否（前提不成立）') + '</td></tr>').join('');
          rowsEl.innerHTML = '<table>' + head + '<tbody>' + body + '</tbody></table>';
        }

        function renderResult(result) {
          state.last = result;
          checkedEl.textContent = String(result.checked);
          intFailEl.textContent = String(result.intFailures);
          natFailEl.textContent = String(result.natFailures);
          truncEl.textContent = String(result.truncated);
          intFailEl.className = 'big' + (result.intFailures ? ' ch05-bad' : '');
          natFailEl.className = 'big' + (result.natFailures ? ' ch05-bad' : '');
          renderRows(result);

          const scope = '种子 ' + result.seedText + '，' + result.samples + ' 组，x、y ∈ 0…' + result.max + '，共检查 ' + result.checked + ' 组';
          if (result.premiseKept) {
            if (result.intFailures === 0) {
              setFeedback(resultEl, '范围内没发现反例', '（' + scope + '）前提成立时 x − y ≥ 0，这 ' + result.checked + ' 组都没违反。这只说明这批样本里没有反例：换种子、把范围调大都会引入新样本，而结论仍然不是全称的。', 'good');
            } else {
              setFeedback(resultEl, '找到反例', '（' + scope + '）Int 侧出现 ' + result.intFailures + ' 组负差，这与前提冲突，请检查实验逻辑。', 'bad');
            }
            return;
          }
          if (result.intFailures > 0) {
            const first = result.firstCounterexample;
            setFeedback(resultEl, '前提删掉，反例 ' + result.intFailures + ' 组', '（' + scope + '）第一组：x = ' + first.x + '、y = ' + first.y + '，Int 侧 x − y = ' + first.intDiff + '。Nat 侧同一组算出 ' + first.natDiff + '：截断把负差抹成了 0，所以 Nat 反例计数仍是 ' + result.natFailures + '。', 'bad');
          } else {
            setFeedback(resultEl, '这批样本恰好没越过前提', '（' + scope + '）没有出现 y &gt; x 的样本，删掉前提和保留前提的结果一样。换种子或调大范围再试。', 'warm');
          }
        }

        function run() {
          const seedText = seedEl.value.trim() || K.seeds[0];
          state.seed = seedText;
          state.samples = Number(samplesEl.value);
          state.max = Number(maxEl.value);
          const result = K.runSample({
            seed: seedText,
            samples: state.samples,
            max: state.max,
            premise: state.premise === 'keep'
          });
          renderResult(result);
          if (state.premise === 'keep') state.ranKeep = true;
          if (state.premise === 'drop' && result.intFailures > 0) state.ranDrop = true;
          maybeComplete();
          api.announce('检查 ' + result.checked + ' 组：Int 反例 ' + result.intFailures + ' 组，Nat 反例 ' + result.natFailures + ' 组。');
          return result;
        }

        function maybeComplete() {
          if (state.ranKeep && state.ranDrop && state.step >= K.proofSteps.length && !api.isDone()) {
            api.complete();
          }
        }

        root.addEventListener('click', (event) => {
          const target = event.target instanceof Element ? event.target : null;
          if (!target) return;

          const premiseButton = target.closest('[data-premise]');
          if (premiseButton) {
            state.premise = premiseButton.dataset.premise;
            renderPremise();
            run();
            return;
          }
          if (target.closest('[data-run]') || target.closest('[data-rerun]')) { run(); return; }
          if (target.closest('[data-step-next]')) {
            if (state.step < K.proofSteps.length) state.step += 1;
            renderSteps();
            maybeComplete();
            return;
          }
          if (target.closest('[data-step-reset]')) {
            state.step = 0;
            renderSteps();
            return;
          }

          const tacticButton = target.closest('[data-tactic]');
          if (tacticButton) {
            state.tactic = tacticButton.dataset.tactic;
            tacticNoteEl.hidden = false;
            if (state.tactic === 'omega') {
              setFeedback(tacticNoteEl, '目标闭合（教学模拟）', 'omega 借上下文里的 h : y ≤ x，用线性算术闭合 0 ≤ x − y。真实的证明内核检查发生在 Lean 里：开发期用 Lean 4.37.0 编译通过，#print axioms 输出 [propext, Classical.choice, Quot.sound]。', 'good');
            } else if (state.tactic === 'rfl') {
              setFeedback(tacticNoteEl, 'rfl 闭合不了这个目标', 'rfl 只靠定义展开或定义相等，而这个目标必须用上前提 h : y ≤ x，所以 rfl 不够。', 'warm');
            } else {
              setFeedback(tacticNoteEl, 'sorry 不是证明', 'sorry 会让 Lean 带着警告接受文件，并引入 sorryAx；文件编译通过，不等于命题被证明。', 'warm');
            }
            return;
          }

          if (target.closest('[data-reset]')) {
            state.seed = K.seeds[0];
            state.samples = 500;
            state.max = 100;
            state.premise = 'keep';
            state.step = 0;
            state.tactic = null;
            state.ranKeep = false;
            state.ranDrop = false;
            state.last = null;
            seedEl.value = state.seed;
            samplesEl.value = '500';
            maxEl.value = '100';
            renderPremise();
            renderSteps();
            checkedEl.textContent = '0';
            intFailEl.textContent = '0';
            natFailEl.textContent = '0';
            truncEl.textContent = '0';
            intFailEl.className = 'big';
            natFailEl.className = 'big';
            rowsEl.replaceChildren();
            setFeedback(resultEl, '已重置', '种子回到 ' + K.seeds[0] + '，样本 500 组，范围 0…100，前提重新保留。', '');
            tacticNoteEl.hidden = true;
            return;
          }
        });

        seedEl.addEventListener('keydown', (event) => {
          if (event.key === 'Enter') { event.preventDefault(); run(); }
        });

        renderPremise();
        renderSteps();
        setFeedback(resultEl, '还没跑', '先保留前提跑一次，再删掉前提跑一次。两个结果对着看，才知道「没有反例」在两种前提下分别是什么意思。', '');
      }
    }
  });
})();
