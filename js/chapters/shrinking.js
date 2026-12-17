(() => {
  window.FM = window.FM || { chapters: [] };
  const FM = window.FM;
  if (!FM.labKernels) FM.labKernels = {};

  /* ======================================================================
     可测逻辑：先找到真实失败，再按「更简单」的方向收缩。

     收缩器本身来自 FM.engine.createShrinker（tick 单步 / run 自动），
     这里定义的是「什么算更简单」：删元素、把数字向 0 收缩、减半、截断。
     每个候选都必须重新跑一遍性质检查；只有仍然失败才被接受。
     ====================================================================== */

  const DEFECTS = {
    stringy: { label: '默认 sort()', note: '按字符串比较；两位数会排错' },
    dedupe: { label: '排序后去重', note: '重复元素被吃掉' },
    partial: { label: '只排前 4 个', note: '长数组后半段原样返回' }
  };

  /** 本章用同一个性质：输出非降序且是输入的排列。 */
  function holds(input, mode) {
    const output = sortLike(mode, input);
    return isNondecreasing(output) && sameMultiset(input, output);
  }

  function sortLike(mode, input) {
    const xs = Array.isArray(input) ? input.slice() : [];
    if (mode === 'dedupe') {
      const sorted = xs.slice().sort((a, b) => a - b);
      return sorted.filter((value, index) => index === 0 || value !== sorted[index - 1]);
    }
    if (mode === 'partial') return xs.slice(0, 4).sort((a, b) => a - b).concat(xs.slice(4));
    return xs.sort();
  }

  function isNondecreasing(values) {
    for (let i = 1; i < values.length; i += 1) if (!(values[i - 1] <= values[i])) return false;
    return true;
  }

  function sameMultiset(left, right) {
    if (left.length !== right.length) return false;
    const a = left.slice().sort((x, y) => x - y);
    const b = right.slice().sort((x, y) => x - y);
    return a.every((value, index) => value === b[index]);
  }

  /** 用性质测试找到一个真实失败；找不到就返回 null（不编造）。 */
  function findFailure(settings) {
    const cfg = Object.assign({
      runs: 400, minLength: 2, maxLength: 9, minValue: 0, maxValue: 99,
      allowNegative: false, allowDuplicates: true, mode: 'stringy', seed: 'shrink-1'
    }, settings || {});
    const random = FM.engine.rng(cfg.seed);
    let attempts = 0;
    for (let index = 0; index < cfg.runs; index += 1) {
      attempts += 1;
      const length = random.int(cfg.minLength, cfg.maxLength);
      const hi = Math.max(Math.abs(cfg.maxValue), 1);
      const lo = cfg.allowNegative ? -hi : Math.max(0, cfg.minValue);
      const input = [];
      const used = new Set();
      for (let i = 0; i < length; i += 1) {
        let value = random.int(lo, hi);
        if (cfg.allowDuplicates === false) {
          let tries = 0;
          while (used.has(value) && tries < 20) { value = random.int(lo, hi); tries += 1; }
        }
        used.add(value);
        input.push(value);
      }
      if (!holds(input, cfg.mode)) {
        return { input: input, attempts: attempts, seed: String(cfg.seed), mode: cfg.mode, runs: cfg.runs, allowNegative: cfg.allowNegative };
      }
    }
    return { input: null, attempts: attempts, seed: String(cfg.seed), mode: cfg.mode, runs: cfg.runs, allowNegative: cfg.allowNegative };
  }

  /**
   * 候选必须严格更简单：
   *   1. 删掉一个元素（更短）
   *   2. 把某个非零元素向 0 挪一步（|x| 变小）
   *   3. 把某个元素减半（|x| 变小）
   *   4. 截掉尾部若干元素（更短）
   * 否则收缩可能原地打转，永远不终止。
   */
  function candidates(current) {
    const out = [];
    if (current.length > 1) {
      for (let i = 0; i < current.length; i += 1) {
        out.push(current.slice(0, i).concat(current.slice(i + 1)));
      }
      const half = Math.ceil(current.length / 2);
      if (half < current.length) out.push(current.slice(0, half));
    }
    for (let i = 0; i < current.length; i += 1) {
      const value = current[i];
      if (value !== 0) {
        const next = current.slice();
        next[i] = value > 0 ? Math.max(0, value - 1) : Math.min(0, value + 1);
        out.push(next);
      }
      if (Math.abs(value) > 1) {
        const halved = current.slice();
        halved[i] = Math.trunc(value / 2);
        out.push(halved);
      }
    }
    // 去重：同样的候选只保留一次，避免重复计算。
    const seen = new Set();
    return out.filter((candidate) => {
      const key = candidate.join(',');
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  /**
   * 复杂度按字典序比较：先看长度，再看绝对值之和。
   * 用元组而不是「长度 * 常数 + 绝对值」的单值，是因为后者在数字很大时会反过来
   * 让短输入显得更复杂——那就不是良基的简化度量了。
   */
  function complexity(list) {
    return {
      length: list.length,
      magnitude: list.reduce((sum, value) => sum + Math.abs(value), 0)
    };
  }

  function isSimpler(candidate, base) {
    const a = complexity(candidate);
    const b = complexity(base);
    return a.length < b.length || (a.length === b.length && a.magnitude < b.magnitude);
  }

  /** 把一次收缩整理成可复制的回归测试片段。 */
  function regressionSnippet(input, mode) {
    const target = mode === 'stringy' ? "sortLike('stringy', input)" : mode === 'dedupe' ? "sortLike('dedupe', input)" : "sortLike('partial', input)";
    return [
      '// 回归测试：这个输入曾经暴露过缺陷，修复后必须继续通过。',
      'test(' + "'sort keeps order and elements: " + JSON.stringify(input) + "'" + ', () => {',
      '  const input = ' + JSON.stringify(input) + ';',
      '  const output = ' + target + ';',
      '  expect(isNondecreasing(output)).toBe(true);',
      '  expect(sameMultiset(input, output)).toBe(true);',
      '});'
    ].join('\n');
  }

  /** 完整跑一遍：找失败 → 自动收缩 → 记录每一步。 */
  function shrinkAll(settings) {
    const found = findFailure(settings);
    if (!found.input) return { found: found, result: null, trace: [], accepted: [], rejected: [] };
    const shrinker = FM.engine.createShrinker({
      start: found.input,
      check: (candidate) => !holds(candidate, found.mode),
      candidates: candidates,
      maxAttempts: 400
    });
    const run = shrinker.run(400);
    return {
      found: found,
      result: run,
      trace: shrinker.trace(),
      accepted: shrinker.accepted(),
      rejected: shrinker.rejected()
    };
  }

  FM.labKernels.shrinking = {
    defects: DEFECTS,
    holds: holds,
    sortLike: sortLike,
    findFailure: findFailure,
    candidates: candidates,
    complexity: complexity,
    isSimpler: isSimpler,
    regressionSnippet: regressionSnippet,
    shrinkAll: shrinkAll
  };

  FM.chapters.push({
    id: 'shrinking',
    order: 4,
    phase: 2,
    stage: '缩小反例',
    nav: '把缺陷缩到最小',
    title: '如何把复杂缺陷缩减成最小反例？',
    lede: '随机测试交给你一个 7 个元素的失败数组。看懂它比找到它更难，那就让程序自己把它变小。',
    conclusion: '收缩只做一件事：反复尝试更简单的候选，仍然失败就收下，不再失败就丢掉。它不承诺找到全局最小反例，却能把一个读不懂的随机数组变成三五行就能贴进 bug 报告的输入，而这段输入还能直接变成一条回归测试。',
    story: '性质测试跑了一次，抓到一个失败数组：<code>[87, 42, 10, 2, -16, 55, 3]</code>。你盯着它看了半分钟，仍然说不出问题出在哪一个数字上。能让程序把无关元素一个个删掉、只留真正触发缺陷的那几个吗？',

    frame: {
      object: '一个已经由随机测试证明会失败的输入数组，以及它对应的那条性质。',
      property: '收缩过程中性质不变：一个候选要被接受，唯一条件是它仍然让同一条性质失败。',
      exploration: '候选由一套固定的简化策略生成：删元素、截半、把数字向 0 挪一步、把数值减半。',
      oracle: '把候选重新喂给被测实现，再用同一条性质判断「还失败吗」。',
      evidence: '收缩的结果是一个仍然失败、但比原输入更简单的具体反例，不保证全局最小。'
    },

    predict: {
      question: '收缩器把一个 7 个元素的失败数组缩到 2 个元素就停下了。下面哪种理解最准确？',
      choices: [
        '这 2 个元素是这类缺陷里数学上最小的反例',
        '按当前候选生成策略已经没有更简单的候选能保持失败，换策略可能得到别的结果',
        '收缩停下来的位置就是缺陷所在的代码行'
      ],
      answer: 1,
      why: '收缩器只认交给它的那套候选生成规则。规则里没有「更简单的 1 元素数组」，它就停在这里；换一套策略（例如允许把元素替换成边界值），则可能得到另一个反例。它也不负责定位代码。'
    },

    terms: [
      { term: '收缩（Shrinking）', def: '性质测试失败后自动尝试更简单的候选，只保留仍然失败的输入。' },
      { term: '反例（Counterexample）', def: '使性质失败的一组具体输入；收缩保留下来的仍然是同一个反例，只是更小。' },
      { term: '随机种子（Seed）', def: '决定采样序列的值；报告里必须写清楚，才能重放出同一个失败。' },
      { term: '回归测试（Regression testing）', def: '把已经暴露过缺陷的输入固化成可以重复运行的测试，防止同类问题再次出现。' },
      { term: '有状态性质测试（Stateful PBT）', def: '把被测对象当成状态机，生成操作序列；这时收缩的对象是序列，而不是单个输入。' }
    ],

    l1: [
      { type: 'p', text: '随机测试给出的原始反例往往很长：元素多、数值大，还有一半跟缺陷无关。人去读这种输入，得先花时间判断「哪些部分是必要的」，而这件事本来就该交给机器。' },
      { type: 'p', text: '收缩的循环非常朴素：拿当前输入生成一批「更简单」的候选，再逐个重新执行。仍然失败的就当成新的当前输入，从头再来；不再失败的直接丢掉。如此反复，直到没有候选可用，或者用完尝试上限。' },
      { type: 'list', ordered: true, items: [
        '更短：删掉一个元素，或截掉尾部一半。',
        '更小：把某个数字向 0 挪一步，或者减半。',
        '每接受一个候选，都要重新验证「它仍然失败」，不能靠猜。',
        '停下来时拿到的是「按这套规则已经最简单」的输入，不一定是全局最小。'
      ] },
      { type: 'p', text: '这件事为什么值得做？因为反例最终要交给人读：要贴进 issue，要写成回归测试。三个元素的输入能让人一分钟内看出问题，七个元素的输入却可能先让人怀疑是测试写错了。' }
    ],

    l2: [
      { type: 'h', text: '收缩器的四个部件' },
      { type: 'table', head: ['部件', '作用', '写错会怎样'], rows: [
        ['候选生成', '决定「更简单」往哪个方向找、按什么顺序找', '候选不比当前简单 → 收缩不终止'],
        ['失败检查', '把候选重新喂给实现，再用同一条性质判断', '检查条件放宽 → 收缩出一个假反例'],
        ['接受策略', '决定第一个失败的候选就收下，还是再挑一个最简单的', '只看第一个 → 结果依赖候选顺序'],
        ['尝试上限', '防止病态输入把收缩拖成死循环', '没有上限 → 可能一直跑下去']
      ], caption: '四项里最关键的是「严格更简单」：少了这一条，收缩会原地打转。' },
      { type: 'p', text: '真实框架的收缩策略更讲究：Hypothesis 会重放失败样例，并尝试多种缩减顺序；fast-check 对数字、数组、对象各有一套专门的「向更小值」规则。它们都守着同一条不变量：候选必须能比较出「更简单」，否则整条流水线都不安全。' },
      { type: 'code', lang: 'js', code: [
        "// fast-check：失败后自动收缩，并把最小反例与种子一起打印出来",
        "fc.assert(fc.property(fc.array(fc.integer()), (xs) => {",
        '  return isNondecreasing(sortNumeric(xs));',
        '}), { numRuns: 500, seed: 42 });',
        '',
        '// 输出形如（示意）：',
        '// Counterexample: [[10, 2]]',
        '// Shrunk 7 time(s)',
        '// Got error: Property failed by returning false',
        '// seed: 42, path: "0:0:1"'
      ].join('\n'), caption: '只有把收缩结果和种子、路径一起给出，才能在没有原始日志时复现。具体输出格式以你使用的版本为准。' },
      { type: 'h', text: '把失败输入变成资产' },
      { type: 'p', text: '收缩真正的产出不是「更小的数组」，而是<strong>一条新的回归测试</strong>。做法是把收缩后的输入直接写进测试集，并注明它来自哪一次失败；这样即使日后有人改了生成器，这条输入仍然会被执行。' },
      { type: 'list', items: [
        '报告里要同时写清：种子、生成器设置、收缩后的输入、实际输出、期望性质。',
        '回归测试只断言性质，不断言「输出等于某个具体数组」，否则修好一个缺陷就把实现锁死了。',
        '如果收缩后的输入要靠随机种子才能重放，就把种子一并固化进用例名或注释。',
        '有状态的场景里，收缩对象是操作序列：删掉无关操作、合并相邻的同类操作，比缩短数组难得多。'
      ] },
      { type: 'callout', tone: 'warn', title: '最小反例 ≠ 最短执行轨迹', text: '输入收缩把「一组输入」变小，执行轨迹收缩把「一串操作」变短；后者还要求每一步都仍然可执行（守卫必须仍然满足），这正是第 11 章 MBT 里收缩失败轨迹比收缩数组更麻烦的原因。' }
    ],

    l3: [
      { type: 'h', text: '收缩为什么不一定全局最小' },
      { type: 'p', text: '求全局最小，就是在一组偏序上求极小元：给定候选关系 ≺（严格更简单），找到 x 使 P(x) 失败，并且不存在 y ≺ x 也使 P(y) 失败。收缩器做的是贪心下降，每次只沿当前能接受的候选往下走。失败域一旦非凸，贪心就会停在局部极小，而失败集合的形状取决于缺陷本身，通常既不正则也不连通。' },
      { type: 'p', text: '另一个限制来自候选语言。候选生成规则如果只会删除元素和缩小数字，「把 10 换成 9」这种能暴露字符串比较缺陷的操作就不在语言里，收缩器自然找不到。候选语言能表达什么，直接决定了收缩能到达哪些极小元。' },
      { type: 'h', text: '终止性与复杂度' },
      { type: 'p', text: '收缩要能终止，就得有一个良基的简化度量：长度严格减小，或者长度不变时「绝对值和」严格减小。本章的候选函数同时满足这两条，所以每接受一次，度量都严格下降；度量取值有限，循环必然结束。实践中还会再加一个尝试次数上限，免得单次检查极慢时拖垮整条流水线。' },
      { type: 'p', text: '收缩的代价是「失败之后还得多跑 N 次」，所以它只在失败路径上付出。设计得好的框架会让收缩本身也能中断、能缓存：同一个候选检查过一次就不再检查，免得重复计算。' },
      { type: 'h', text: '从输入收缩到序列收缩' },
      { type: 'p', text: '被测对象是状态机时，反例是一串操作，而不是一个值，「更简单」的定义也随之改变：删掉一个操作之后，剩下的序列还必须每一步都可执行（守卫仍然满足），否则这个候选根本走不到失败点，反而会被误判成「不再失败」。这也是有状态性质测试的收缩器通常需要模型参与的原因：它得知道哪些操作在当前状态下是合法的。' },
      { type: 'callout', tone: 'fact', title: '本章与下一章的分工', text: '这一章的缺陷都由<strong>单个输入</strong>触发，所以收缩的对象是数组。缺陷要等多个操作交错才出现时，需要生成和检查的就是操作序列——那是第 5 章开始的内容。' }
    ],

    report: {
      checked: '一次真实失败的反例和它的收缩过程：每个候选都被重新执行，接受与拒绝都有记录。',
      scope: '起点的失败由当前种子和生成器设置真实产生；收缩尝试上限为 400 次；候选策略是删元素、截半、数值向 0 收缩、数值减半。',
      assumptions: '性质固定为「非降序且保持元素多重集」；被测实现的缺陷在收缩期间保持不变；候选必须严格更简单。',
      result: '默认设置下能把失败数组收缩成更短的输入，收缩后的输入仍然触发同一处性质失败；起点不同或者缺陷不同，收缩结果也可能不同。',
      evidence: '界面显示原始反例、每一步候选、接受还是拒绝、收缩前后的复杂度，以及可以复制的回归测试片段；种子可以用来重放原始失败。',
      unchecked: '全局最小性；换用其他候选策略可能到达的极小元；有状态操作序列的收缩；修复后的实现是否真的修好了根因。'
    },

    boundary: {
      checked: [
        '每个被接受的候选都重新执行过当前实现，也用同一条性质判断过，从接受记录里能看到它仍然失败。',
        '收缩在有限步内结束：每接受一次，长度或者绝对值和都严格下降，此外还有 400 次尝试上限。',
        '原始失败由当前种子和生成器设置真实产生，不是预置数组；换一个种子，起点可能不同。'
      ],
      unchecked: [
        '不保证全局最小：换一套候选策略，可能得到别的（甚至更小的）反例。',
        '不定位代码行，也不判断根因；它只负责把输入变小。',
        '没有覆盖有状态操作序列的收缩，也没有验证修复后的实现。'
      ]
    },

    sources: [
      { label: 'Koen Claessen & John Hughes · QuickCheck（ICFP 2000）', url: 'https://www.cs.tufts.edu/~nr/cs257/archive/john-hughes/quick.pdf', note: '把收缩（shrink）作为性质测试组成部分的原始描述。' },
      { label: 'Hypothesis · Shrinking', url: 'https://hypothesis.readthedocs.io/en/latest/reference/strategies.html', note: '真实框架怎样组织缩减步骤与失败重放。' },
      { label: 'fast-check · Shrinking', url: 'https://fast-check.dev/docs/core-blocks/arbitraries/', note: '数字、数组、对象的收缩规则与结果输出格式。' },
      { label: 'Hypothesis · Stateful testing', url: 'https://hypothesis.readthedocs.io/en/latest/stateful.html', note: '有状态性质测试里收缩的对象是操作序列，还有随之而来的额外约束。' }
    ],

    lab: {
      name: '反例收缩器',
      brief: '先让 PBT 抓一个真实失败，再看收缩器一步步把它变小。可以单步走，也可以让它自动跑到头，或者直接换一个缺陷版本试试。',
      kind: 'real',
      mount(root, api) {
        const state = { mode: 'stringy', seed: 'shrink-1', shrinker: null, original: null, found: null };

        root.innerHTML = [
          '<div class="stack shrink-lab">',
          '  <div class="panel">',
          '    <div class="label">缺陷版本</div>',
          '    <div class="choices shrink-defects" data-defects role="group" aria-label="选择缺陷版本"></div>',
          '    <div class="shrink-seed">',
          '      <label class="label" for="shrink-seed-input">种子</label>',
          '      <input type="text" id="shrink-seed-input" data-seed value="shrink-1" autocomplete="off" spellcheck="false">',
          '      <label class="pbt-check"><input type="checkbox" data-negative> 生成器包含负数</label>',
          '      <button type="button" class="btn secondary" data-find>找一个真实失败</button>',
          '    </div>',
          '  </div>',
          '  <div class="grid2">',
          '    <div class="panel">',
          '      <div class="label">当前反例</div>',
          '      <div class="equation shrink-current" data-current>—</div>',
          '      <div class="small" data-current-note>还没有找到失败。先点「找一个真实失败」。</div>',
          '      <div class="metricrow shrink-metrics">',
          '        <div><div class="label">长度</div><div class="big" data-len>—</div></div>',
          '        <div><div class="label">绝对值和</div><div class="big" data-mag>—</div></div>',
          '        <div><div class="label">已尝试</div><div class="big" data-attempts>0</div></div>',
          '      </div>',
          '    </div>',
          '    <div class="panel">',
          '      <div class="label">收缩结果</div>',
          '      <p style="margin:8px 0 0"><span class="status warm" data-status>等待开始</span></p>',
          '      <div class="small" data-status-note style="margin-top:8px">收缩只保证「仍然失败且更简单」，不保证全局最小。</div>',
          '      <div class="shrink-compare" data-compare></div>',
          '    </div>',
          '  </div>',
          '  <div class="actions">',
          '    <button type="button" class="btn" data-step>单步收缩</button>',
          '    <button type="button" class="btn secondary" data-auto>自动收缩到底</button>',
          '    <button type="button" class="btn ghost" data-reset>重置</button>',
          '  </div>',
          '  <div class="panel">',
          '    <div class="label">候选树（最近 12 步）</div>',
          '    <ol class="log shrink-log" data-log aria-label="收缩记录"></ol>',
          '  </div>',
          '  <div class="panel">',
          '    <div class="label">回归测试片段</div>',
          '    <pre class="shrink-snippet" data-snippet>找到失败后，这里会出现一段可以直接粘进测试文件的代码。</pre>',
          '    <div class="actions"><button type="button" class="btn secondary" data-copy-snippet>复制片段</button></div>',
          '  </div>',
          '  <div class="feedback" data-feedback role="status" aria-live="polite" aria-atomic="true"><strong>先找一个真实失败</strong><span> 起点数组由当前种子真实产生，不是写死的。</span></div>',
          '</div>'
        ].join('\n');

        const defectsEl = root.querySelector('[data-defects]');
        const seedEl = root.querySelector('[data-seed]');
        const negativeEl = root.querySelector('[data-negative]');
        const currentEl = root.querySelector('[data-current]');
        const currentNote = root.querySelector('[data-current-note]');
        const lenEl = root.querySelector('[data-len]');
        const magEl = root.querySelector('[data-mag]');
        const attemptsEl = root.querySelector('[data-attempts]');
        const statusEl = root.querySelector('[data-status]');
        const statusNote = root.querySelector('[data-status-note]');
        const compareEl = root.querySelector('[data-compare]');
        const logEl = root.querySelector('[data-log]');
        const snippetEl = root.querySelector('[data-snippet]');
        const feedbackEl = root.querySelector('[data-feedback]');

        function fmt(list) { return '[' + list.join(', ') + ']'; }

        function setFeedback(el, title, body, tone) {
          el.className = 'feedback' + (tone ? ' ' + tone : '');
          const strong = document.createElement('strong');
          strong.textContent = title;
          const span = document.createElement('span');
          span.textContent = ' ' + body;
          el.replaceChildren(strong, span);
        }

        function renderDefects() {
          defectsEl.innerHTML = Object.keys(DEFECTS).map((key) => {
            const item = DEFECTS[key];
            const on = state.mode === key;
            return '<button type="button" class="choice" data-defect="' + key + '" aria-pressed="' + on + '">' +
              '<span class="letter">' + (on ? '●' : '○') + '</span>' +
              '<span><strong>' + item.label + '</strong><br><span class="small">' + item.note + '</span></span></button>';
          }).join('');
        }

        function updateView() {
          const current = state.shrinker ? state.shrinker.current() : (state.original || null);
          if (!current) {
            currentEl.textContent = '—';
            lenEl.textContent = '—';
            magEl.textContent = '—';
            currentNote.textContent = '还没有找到失败。先点「找一个真实失败」。';
            return;
          }
          currentEl.textContent = fmt(current);
          const c = FM.labKernels.shrinking.complexity(current);
          lenEl.textContent = String(c.length);
          magEl.textContent = String(c.magnitude);
          attemptsEl.textContent = String(state.shrinker ? state.shrinker.attempts() : 0);
          snippetEl.textContent = FM.labKernels.shrinking.regressionSnippet(current, state.mode);
          // 说明当前这个数组是否仍然失败——收缩过程中和结束后都成立，不能只写「还没找到」。
          const stillFails = !FM.labKernels.shrinking.holds(current, state.mode);
          currentNote.textContent = stillFails
            ? '实际输出 ' + fmt(FM.labKernels.shrinking.sortLike(state.mode, current)) + '，不满足性质，所以它仍然是一个有效反例。'
            : '这个输入在当前实现下已经满足性质，不再构成反例。';
        }

        function pushLog(text, tone) {
          const item = document.createElement('li');
          item.textContent = text;
          if (tone) item.style.color = tone === 'good' ? 'var(--good)' : 'var(--muted)';
          logEl.append(item);
          while (logEl.children.length > 12) logEl.removeChild(logEl.firstChild);
        }

        function find() {
          const settings = {
            seed: seedEl.value.trim() || 'shrink-1',
            mode: state.mode,
            runs: 400,
            allowNegative: negativeEl.checked
          };
          const found = FM.labKernels.shrinking.findFailure(settings);
          logEl.replaceChildren();
          if (!found.input) {
            state.original = null;
            state.shrinker = null;
            updateView();
            statusEl.textContent = '没有找到失败';
            statusEl.className = 'status good';
            compareEl.innerHTML = '';
            setFeedback(feedbackEl, '这个种子里没有失败', '跑了 ' + found.runs + ' 次采样都没触发性质。可以换一个种子，或者换一个缺陷版本。', 'warm');
            return;
          }
          state.original = found.input.slice();
          state.found = found;
          state.shrinker = FM.engine.createShrinker({
            start: found.input.slice(),
            check: (candidate) => !FM.labKernels.shrinking.holds(candidate, state.mode),
            candidates: FM.labKernels.shrinking.candidates,
            maxAttempts: 400
          });
          updateView();
          pushLog('找到失败：' + fmt(found.input) + '（第 ' + found.attempts + ' 次采样）', 'good');
          statusEl.textContent = '已找到反例';
          statusEl.className = 'status warm';
          statusNote.textContent = '现在可以单步收缩，也可以自动收缩到底；每一步都会把候选重新执行一次。';
          setFeedback(feedbackEl, '抓到了', '起点 ' + fmt(found.input) + '，' + fmt(FM.labKernels.shrinking.sortLike(state.mode, found.input)) + ' 不满足性质。点「单步收缩」，看它怎么一步步变小。', 'warm');
          api.complete();
        }

        function step() {
          if (!state.shrinker) { setFeedback(feedbackEl, '还没有反例', '先点「找一个真实失败」。', 'warm'); return; }
          const result = state.shrinker.tick();
          if (result.candidate) {
            pushLog((result.accepted ? '接受 ' : '拒绝 ') + fmt(result.candidate), result.accepted ? 'good' : '');
          }
          updateView();
          if (result.finished) {
            finish(result.stopped);
          } else {
            statusEl.textContent = result.accepted ? '刚刚接受了一个更简单的候选' : '刚刚拒绝了一个候选';
            statusEl.className = 'status ' + (result.accepted ? 'good' : 'warm');
          }
        }

        function auto() {
          if (!state.shrinker) { setFeedback(feedbackEl, '还没有反例', '先点「找一个真实失败」。', 'warm'); return; }
          const before = state.shrinker.current().slice();
          const result = state.shrinker.run(400);
          for (const entry of state.shrinker.trace().slice(-12)) {
            pushLog((entry.accepted ? '接受 ' : '拒绝 ') + fmt(entry.candidate), entry.accepted ? 'good' : '');
          }
          updateView();
          finish(result.stopped, before);
        }

        function finish(stopped, before) {
          const current = state.shrinker.current();
          const a = FM.labKernels.shrinking.complexity(state.original);
          const b = FM.labKernels.shrinking.complexity(current);
          statusEl.textContent = stopped === 'attempts' ? '达到尝试上限' : '已到不动点';
          statusEl.className = 'status ' + (stopped === 'attempts' ? 'warm' : 'good');
          statusNote.textContent = stopped === 'attempts'
            ? '收缩用完了 400 次尝试的预算，结果仍然有效，但不一定是最简形式。'
            : '按当前的候选策略，已经没有更简单的候选能保持失败。换一套策略可能得到别的结果。';
          compareEl.innerHTML = '<div class="shrink-bar"><span>原始 ' + a.length + ' 个元素 / 绝对值和 ' + a.magnitude + '</span><span>收缩后 ' + b.length + ' 个元素 / 绝对值和 ' + b.magnitude + '</span></div>';
          const stillFails = !FM.labKernels.shrinking.holds(current, state.mode);
          setFeedback(
            feedbackEl,
            stillFails ? '收缩完成，反例仍然失败' : '收缩结果不再失败',
            stillFails
              ? fmt(state.original) + ' → ' + fmt(current) + '。长度从 ' + a.length + ' 降到 ' + b.length + '；下面那段代码可以直接当回归测试。'
              : '这次收缩没能保住失败条件，说明候选生成或者失败检查有问题；请重置后重试。',
            stillFails ? 'good' : 'bad'
          );
          if (stillFails) api.complete();
        }

        root.addEventListener('click', (event) => {
          const target = event.target instanceof Element ? event.target : null;
          if (!target) return;
          const defect = target.closest('[data-defect]');
          if (defect) {
            state.mode = defect.dataset.defect;
            renderDefects();
            state.shrinker = null;
            state.original = null;
            updateView();
            find();
            return;
          }
          if (target.closest('[data-find]')) { find(); return; }
          if (target.closest('[data-step]')) { step(); return; }
          if (target.closest('[data-auto]')) { auto(); return; }
          if (target.closest('[data-reset]')) {
            state.shrinker = null;
            state.original = null;
            state.found = null;
            state.mode = 'stringy';
            seedEl.value = 'shrink-1';
            negativeEl.checked = false;
            renderDefects();
            logEl.replaceChildren();
            compareEl.innerHTML = '';
            snippetEl.textContent = '找到失败后，这里会出现一段可以直接粘进测试文件的代码。';
            currentEl.textContent = '—';
            lenEl.textContent = '—';
            magEl.textContent = '—';
            attemptsEl.textContent = '0';
            statusEl.textContent = '等待开始';
            statusEl.className = 'status warm';
            statusNote.textContent = '收缩只保证「仍然失败且更简单」，不保证全局最小。';
            setFeedback(feedbackEl, '已重置', '回到默认缺陷与默认种子。', '');
            return;
          }
          if (target.closest('[data-copy-snippet]')) {
            const text = snippetEl.textContent || '';
            if (!/expect/.test(text)) { setFeedback(feedbackEl, '还没有片段', '先找到一个反例。', 'warm'); return; }
            const area = document.createElement('textarea');
            area.value = text;
            area.style.position = 'fixed';
            area.style.left = '-9999px';
            document.body.appendChild(area);
            area.select();
            let ok = false;
            try { ok = document.execCommand('copy'); } catch (error) { ok = false; }
            area.remove();
            setFeedback(feedbackEl, ok ? '已复制' : '复制失败', ok ? '把这段代码贴进测试文件，它就变成了回归资产。' : '请手动选择代码块。', ok ? 'good' : 'warm');
          }
        });

        seedEl.addEventListener('keydown', (event) => { if (event.key === 'Enter') { event.preventDefault(); find(); } });
        negativeEl.addEventListener('change', find);

        renderDefects();
        find();
      }
    }
  });
})();