(() => {
  window.FM = window.FM || { chapters: [] };
  const FM = window.FM;
  if (!FM.labKernels) FM.labKernels = {};

  /* ======================================================================
     可测逻辑：生成器、五种实现、两条性质、一次运行。
     全部是纯函数，不碰 DOM。tools/tests/property-based-testing.js 直接调用。
     ====================================================================== */

  /** 生成器设置：测试次数、长度区间、整数区间、是否含负数、是否含重复值。 */
  const DEFAULT_GENERATOR = {
    runs: 200,
    minLength: 0,
    maxLength: 8,
    minValue: 1,
    maxValue: 9,
    allowNegative: false,
    allowDuplicates: true
  };

  const IMPLEMENTATIONS = {
    numeric: { label: '数值排序（正确）', note: '[...xs].sort((a, b) => a - b)' },
    stringy: { label: '默认 sort()', note: '按字符串比较，10 会排到 2 前面' },
    empty: { label: '总是返回空数组', note: '有序，但什么都没留下' },
    dedupe: { label: '排序后去重', note: '有序，但重复元素被吃掉了' },
    partial: { label: '只排前 4 个', note: '长数组的后半段原样返回' }
  };

  const PROPERTIES = {
    ordered: { label: '输出非降序', note: '按数值从小到大' },
    permutation: { label: '输出是输入的排列', note: '元素与出现次数都不变' }
  };

  function sortBy(mode, input) {
    const xs = Array.isArray(input) ? input.slice() : [];
    if (mode === 'empty') return [];
    if (mode === 'dedupe') {
      const sorted = xs.slice().sort((a, b) => a - b);
      return sorted.filter((value, index) => index === 0 || value !== sorted[index - 1]);
    }
    if (mode === 'partial') {
      return xs.slice(0, 4).sort((a, b) => a - b).concat(xs.slice(4));
    }
    if (mode === 'numeric') return xs.sort((a, b) => a - b);
    return xs.sort();
  }

  function isNondecreasing(values) {
    for (let i = 1; i < values.length; i += 1) {
      if (!(values[i - 1] <= values[i])) return false;
    }
    return true;
  }

  function sameMultiset(left, right) {
    if (left.length !== right.length) return false;
    const a = left.slice().sort((x, y) => x - y);
    const b = right.slice().sort((x, y) => x - y);
    return a.every((value, index) => value === b[index]);
  }

  function cloneGenerator(settings) {
    const merged = Object.assign({}, DEFAULT_GENERATOR, settings || {});
    const min = Math.min(merged.minLength, merged.maxLength);
    const max = Math.max(merged.minLength, merged.maxLength);
    return {
      runs: Math.max(1, Math.min(20000, Math.trunc(merged.runs))),
      minLength: Math.max(0, Math.min(40, Math.trunc(min))),
      maxLength: Math.max(0, Math.min(40, Math.trunc(max))),
      minValue: Math.trunc(merged.minValue),
      maxValue: Math.trunc(merged.maxValue),
      allowNegative: Boolean(merged.allowNegative),
      allowDuplicates: merged.allowDuplicates !== false
    };
  }

  /** 一次生成：长度在区间内，值在区间内；按设置决定负数与重复值。 */
  function generateOne(random, settings) {
    const cfg = cloneGenerator(settings);
    const length = random.int(cfg.minLength, cfg.maxLength);
    const lo = cfg.allowNegative ? Math.min(cfg.minValue, -cfg.maxValue) : Math.max(cfg.minValue, 0);
    const hi = Math.max(cfg.minValue, cfg.maxValue);
    const low = Math.min(lo, hi);
    const high = Math.max(lo, hi);
    const out = [];
    const used = new Set();
    for (let i = 0; i < length; i += 1) {
      if (!cfg.allowDuplicates) {
        // 不放回抽样：区间里没有可选值时提前停止，长度自然变短。
        let candidate = null;
        for (let attempt = 0; attempt < 40; attempt += 1) {
          const value = random.int(low, high);
          if (!used.has(value)) { candidate = value; break; }
        }
        if (candidate === null) break;
        used.add(candidate);
        out.push(candidate);
      } else {
        out.push(random.int(low, high));
      }
    }
    return out;
  }

  function check(property, input, output) {
    if (property === 'ordered') return isNondecreasing(output);
    if (property === 'permutation') return sameMultiset(input, output);
    return isNondecreasing(output) && sameMultiset(input, output);
  }

  /**
   * run：用相同种子与相同设置，一定得到相同结果。
   * 返回 runs（实际执行次数）、counterexample（第一次失败）、samples（前若干个样本）、
   * distribution（最小值与最大值，用来看生成器真的覆盖了什么）。
   */
  function run(settings) {
    const cfg = cloneGenerator(settings);
    const mode = IMPLEMENTATIONS[settings && settings.mode] ? settings.mode : 'numeric';
    const property = settings && settings.property === 'ordered' ? 'ordered'
      : settings && settings.property === 'permutation' ? 'permutation' : 'both';
    const seed = settings && settings.seed != null ? settings.seed : 'default';
    const random = FM.engine.rng(seed);

    const samples = [];
    let failures = 0;
    let first = null;
    let observedMin = null;
    let observedMax = null;
    let executed = 0;

    for (let index = 0; index < cfg.runs; index += 1) {
      const input = generateOne(random, cfg);
      const output = sortBy(mode, input);
      executed += 1;
      for (const value of input) {
        if (observedMin === null || value < observedMin) observedMin = value;
        if (observedMax === null || value > observedMax) observedMax = value;
      }
      if (samples.length < 6) samples.push({ input: input, output: output });
      if (!check(property, input, output)) {
        failures += 1;
        if (!first) first = { input: input, output: output };
      }
    }

    return {
      seed: String(seed),
      settings: cfg,
      mode: mode,
      property: property,
      runs: executed,
      failures: failures,
      counterexample: first,
      samples: samples,
      observed: { min: observedMin, max: observedMax },
      verdict: first ? 'counterexample' : 'no-counterexample'
    };
  }

  /** 手写样例：PBT 的起点仍是人选的几个输入。 */
  const HANDWRITTEN = [
    { input: [3, 1, 2], label: '[3, 1, 2]' },
    { input: [9, 5, 2], label: '[9, 5, 2]' }
  ];

  function handwrittenResults(mode) {
    return HANDWRITTEN.map((item) => {
      const output = sortBy(mode || 'numeric', item.input);
      return { label: item.label, input: item.input, output: output, pass: check('both', item.input, output) };
    });
  }

  FM.labKernels['property-based-testing'] = {
    defaultGenerator: DEFAULT_GENERATOR,
    implementations: IMPLEMENTATIONS,
    properties: PROPERTIES,
    handwritten: HANDWRITTEN,
    cloneGenerator: cloneGenerator,
    generateOne: generateOne,
    sortBy: sortBy,
    check: check,
    isNondecreasing: isNondecreasing,
    sameMultiset: sameMultiset,
    run: run,
    handwrittenResults: handwrittenResults
  };

  FM.chapters.push({
    id: 'property-based-testing',
    order: 3,
    phase: 2,
    stage: '自动生成',
    nav: '不再手写每个用例',
    title: '不再手写每一个测试用例',
    lede: '同一段排序代码换一种测试方式：你只写下「什么必须成立」，剩下的事交给生成器和随机种子。',
    conclusion: '性质测试不再比用例数量，改比性质的强度；不再靠人挑输入，改为设计输入分布。它比手写样例更容易撞见反例，但结论仍然停在采样范围内：样本数增加并不等于覆盖变好，生成器想不到的数就测不到。',
    story: '上一章你手写了两个输入，又补了一个 <code>[2, 10, 1]</code>，缺陷暴露了。可如果这段代码不是排序，而是一个金额计算、一个分页游标、一个权限判断呢？你根本不知道该补哪一个输入——那能不能让程序自己去找？',

    frame: {
      object: '一个排序函数在「长度 0–8、取值 1–9 的所有整数数组」上的行为。',
      property: '输出按数值非降序，并且是输入的一个排列；两条性质可以分开检查，也可以一起检查。',
      exploration: '生成器按给定分布随机采样，样本数、长度、取值区间、负数与重复值都可以调，采样序列由种子决定。',
      oracle: '性质检查函数：只要违反其中任何一条性质，这个样本就算失败。',
      evidence: '没发现反例只说明在这一条分布上没撞到；换一条分布或者换一个种子，结论都可能翻转。'
    },

    predict: {
      question: '默认 sort() 在「取值 1–9、长度 0–8」的 200 个随机样本上全部通过。下面哪种改法最可能立刻暴露缺陷？',
      choices: [
        '把测试次数从 200 提到 5000',
        '把取值上限从 9 提到 100',
        '换成同一个生成器下的固定种子'
      ],
      answer: 1,
      why: '默认 sort() 按字符串比较，只有出现两位以上的数字才会出错。次数和种子只改变采样密度，改变不了「1–9 里根本没有两位数」这个事实；只有把上限提到 100，样本里才会出现 10、42 这类数。'
    },

    terms: [
      { term: '性质测试（Property-based testing，PBT）', def: '写下性质，由生成器产生大量输入并逐一检查，失败后再把反例收缩得更小。' },
      { term: '生成器（Generator）', def: '决定样本从哪些输入里取的那部分代码；它的分布就是测试的实际视野。' },
      { term: '随机种子（Seed）', def: '初始化伪随机数生成器的值；相同种子与参数产生相同样本序列，是失败可复现的前提。' },
      { term: '反例（Counterexample）', def: '使性质失败的一组具体输入。' },
      { term: '蜕变测试（Metamorphic testing）', def: '在算不出正确输出时，检查输入之间已知的关系在输出上是否仍然成立。' }
    ],

    l1: [
      { type: 'p', text: '手写测试里，你同时决定了「测什么输入」和「什么算对」。性质测试把这两件事拆开：<strong>性质</strong>负责写清「什么必须永远成立」，<strong>生成器</strong>负责写清「从哪些输入里取」。你不再挑输入，改为设计输入的形状。' },
      { type: 'p', text: '排序有两条性质：输出按数值非降序；输出是输入的一个排列。第一条挡住「没排好」，第二条挡住「排好了但元素丢了或多了」。两条都写下来，才挡得住「先去重再排序」这种看起来很合理的错误实现。' },
      { type: 'list', ordered: true, items: [
        '先手写几个输入，看它们是否都通过——这一步是上一章的做法。',
        '把「期望输出」换成「必须成立的性质」，程序就不需要你给出正确答案。',
        '让生成器造样本，数量、长度、取值区间、是否包含负数和重复值，全由你定。',
        '固定种子，失败之后可以原样重放；换一个种子或者换一条分布，则可能撞见别的问题。'
      ] },
      { type: 'p', text: '最反直觉的一点：<strong>样本数增加不等于覆盖变好</strong>。200 个样本全过，加到 5000 个可能还是全过——生成器不产出的那类输入，采多少次都不会出现。真正改变结论的，往往是把取值上限、长度上限或者负数开关改掉。' }
    ],

    l2: [
      { type: 'h', text: '一次 PBT 运行由哪些部分组成' },
      { type: 'table', head: ['部件', '你决定什么', '出错时的表现'], rows: [
        ['性质', '哪几条规则必须成立、是否对全部输入成立', '把一个合法实现判为失败（假阳性）'],
        ['生成器', '分布、边界、约束、是否产生无效输入', '永远不生成能触发缺陷的输入'],
        ['样本数', '跑多少次、失败后是否继续', '样本太少：结论不稳；太多：反馈变慢'],
        ['种子', '是否可复现、失败后是否保留', '无法重放，报告也就没法复核'],
        ['收缩', '失败后如何把输入变小', '反例可复现但读不懂（第 4 章）']
      ], caption: '五项里最容易出错的是生成器：它一旦有盲区，加样本数、换种子都救不回来。' },
      { type: 'p', text: '真实框架里，「生成器」分别叫 Arbitrary（Haskell QuickCheck）、Strategy（Hypothesis）和 Arbitrary（fast-check）。名字不同，语义一致：一个能从随机源造出合法值的对象，通常还带组合子，用来拼出数组、对象和递归结构。' },
      { type: 'code', lang: 'js', code: [
        '// fast-check：<code>fc.assert</code> 会在失败时自动收缩并给出种子',
        "import fc from 'fast-check';",
        '',
        'const sortNumeric = (xs) => [...xs].sort((a, b) => a - b);',
        '',
        'fc.assert(',
        '  fc.property(fc.array(fc.integer()), (xs) => {',
        '    const ys = sortNumeric(xs);',
        '    // 性质 1：非降序',
        '    for (let i = 1; i < ys.length; i += 1) if (ys[i - 1] > ys[i]) return false;',
        '    // 性质 2：是原数组的排列',
        '    return JSON.stringify([...xs].sort((a, b) => a - b)) === JSON.stringify(ys);',
        '  }),',
        '  { seed: 42, numRuns: 1000 }   // 种子固定，失败可复现',
        ');'
      ].join('\n'), caption: 'fast-check 的典型形状：一个 Arbitrary、一个 property、一组运行参数。具体 API 以官方文档为准。' },
      { type: 'p', text: 'Hypothesis 用 <code>@given</code> 装饰器把策略注入测试函数，失败时把最小反例写进 <code>.hypothesis/examples</code>，留作回归用例；fast-check 默认把失败样例连同种子与重放参数一起存下来。两者都把「失败 → 变小 → 固化」串成了一条流水线，这也是 PBT 与手写测试在工程上最大的差别。' },
      { type: 'h', text: 'PBT 与 Fuzzing 的联系与区别' },
      { type: 'p', text: '两者都靠大量输入找缺陷，也常常共用生成与收缩的工程手段，区别在判断依据：Fuzzing 通常只关心「程序有没有崩溃、有没有触发 sanitizer、有没有超时」，输入可以是任意字节串；PBT 关心的是<strong>你写下的性质</strong>，输入必须是合法数据，检查的是语义，而不是崩溃。' },
      { type: 'list', items: [
        'Fuzzing 的强项是解析器、编解码、内存安全这类「坏输入」场景，AFL/libFuzzer 会做覆盖率引导。',
        'PBT 的强项是数据结构与业务规则：排序、去重、金额计算、状态机的合法操作序列。',
        '两者的失效前提相同：生成器造不出能触发缺陷的输入。',
        '覆盖率引导（coverage-guided）是 Fuzzing 的核心机制，PBT 框架通常不做，但接得上。'
      ] },
      { type: 'callout', tone: 'warn', title: '「通过」的量词很窄', text: '一次 PBT 通过，断言的只是「这组生成器设置、这个样本数、这个种子的采样范围内没有发现反例」。它既没有断言「对所有数组成立」，也没有断言「这条性质已经写全」。' }
    ],

    l3: [
      { type: 'h', text: '全称量化与有限采样之间的缝隙' },
      { type: 'p', text: 'PBT 想验证的是全称命题 ∀x ∈ D. P(x)，实际执行的却是一串有限样本 x₁…xₙ。从「n 个样本都满足 P」推不出「D 中所有元素都满足 P」——这个跳跃属于逻辑层面，样本量再大也补不上。反过来，一个样本违反 P 就足以否定全称命题，所以 PBT 在不成立的方向上是可靠的：它是<strong>否证工具</strong>，不是证明工具。' },
      { type: 'p', text: 'QuickCheck（ICFP 2000）的贡献，正是把这件事做成了工程手段：性质用 Haskell 写，按类型驱动生成（type-directed generation），失败后自动收缩。它让随机测试从一次性脚本变成可组合的规格表达方式，也让「生成什么」成为需要设计的东西，而不是随手调一次 rand()。' },
      { type: 'h', text: '自定义生成器：分布就是视野' },
      { type: 'p', text: '生成器不是「随便造点数据」。真实项目里常见的三种设计错误：' },
      { type: 'list', items: [
        '只用均匀分布。真实数据的分布几乎总是偏斜的：金额集中在某个区间，ID 带前缀，时间集中在工作日。',
        '回避边界。0、1、最大值、空集合、单元素集合都应当显式加权，否则只能靠运气。',
        '生成无效输入。给排序喂 <code>[NaN]</code>，给分页喂负数页码，再花时间讨论「这个算不算 bug」——与其如此，不如先约束生成器，再谈结论。'
      ] },
      { type: 'p', text: '蜕变测试处理的是另一种困境：有些函数的正确输出本身就算不出来，比如数值积分、编译器、机器学习模型，于是改成检查输入之间已知的关系在输出上是否仍然成立，例如「对同一份输入加一条无关记录，结果集只会变大」「把数组反转两次，结果与原来相等」。这类性质不需要判断依据，只需要关系。' },
      { type: 'p', text: '有状态性质测试把被测对象当成状态机：先生成合法的操作序列，每步之后检查不变量，此时收缩的对象是操作序列，而不是单个值。fast-check 的 <code>fc.commands</code>、Hypothesis 的 <code>RuleBasedStateMachine</code> 都属于这一类，它正好是第 5 章库存交错问题的测试版本，也是第 11 章 MBT 的近亲。' },
      { type: 'callout', tone: 'fact', title: '本章的定位', text: '这一章只做输入维度上的随机化：一个函数、一个输入、一条性质。缺陷要等多个操作交错才出现时，采样的对象就得从「输入」换成「执行序列」——那是第 5 章开始的内容。' }
    ],

    report: {
      checked: '五种排序实现在可配置生成器下的性质检查结果，以及生成器分布怎样影响结论。',
      scope: '样本数、数组长度区间、整数取值区间、负数与重复值开关、种子、性质选择都可以调；每次运行，界面都会显示实际执行次数与观察到的取值区间。',
      assumptions: '性质写法正确（有序 + 排列两项都检查）；生成器产出的是合法数组；「正确」按数值序定义。',
      result: '正确实现在所有设置下都没有发现反例；默认 sort() 在取值上限 ≤ 9 时大量样本全过，把上限提到 100 之后立刻出现反例；空数组与去重实现被「排列」性质拦下；只排前 4 个的实现要等长度超过 4 才暴露。',
      evidence: '每次运行都会显示种子与设置，用同一个种子可以重放出同一串样本；反例输入与实际输出都来自当前这次浏览器执行。',
      unchecked: '生成器分布之外的输入；性质没写到的需求（稳定性、输入校验）；任意长度与任意整数范围的全称结论；性能与并发。'
    },

    boundary: {
      checked: [
        '排序实现、生成器参数与性质选择都会真实影响本次运行的结果，界面上显示的执行次数与反例都来自当前这一次执行。',
        '种子相同、设置相同，得到的样本序列完全相同；换种子或者换设置，序列就不同。',
        '「排列」性质能拦下空数组和去重实现，「有序」性质拦不住——两个开关的差别在结果里看得到。'
      ],
      unchecked: [
        '没有覆盖生成器分布之外的输入，也没有证明任何全称命题。',
        '没有检查稳定性、输入校验、异常处理这些产品需求，也没有做性能或并发检查。',
        '实验里的收缩只做到「把这个反例报出来」，完整的收缩过程留到下一章。'
      ]
    },

    sources: [
      { label: 'Koen Claessen & John Hughes · QuickCheck: A Lightweight Tool for Random Testing of Haskell Programs（ICFP 2000）', url: 'https://www.cs.tufts.edu/~nr/cs257/archive/john-hughes/quick.pdf', note: '讲性质、类型驱动生成与自动收缩的原始论文。' },
      { label: 'fast-check · 官方文档', url: 'https://fast-check.dev/', note: 'Arbitrary、property、seed 与复现参数，以及模型测试（fc.commands）的官方说明。' },
      { label: 'Hypothesis · Property-based testing docs', url: 'https://hypothesis.readthedocs.io/en/latest/', note: '策略（strategy）、@given、收缩与示例数据库的官方文档。' },
      { label: 'Barr et al. · The Oracle Problem in Software Testing: A Survey', url: 'https://doi.org/10.1109/TSE.2014.2372785', note: '判断依据为什么常常比输入生成更难自动化。' },
      { label: 'Chen et al. · Metamorphic Testing: A Review of Challenges and Opportunities', url: 'https://doi.org/10.1145/3143561', note: '蜕变测试的综述，第 3 章深水区引用的关系型判断依据。' }
    ],

    lab: {
      name: 'PBT 工作台',
      brief: '选一个实现、两条性质、一组生成器参数，看程序自己去找反例。先让「默认 sort()」在 1–9 里跑满 200 次、全部通过，再把取值上限改成 100。',
      kind: 'real',
      mount(root, api) {
        const state = {
          mode: 'stringy',
          property: 'both',
          settings: Object.assign({}, DEFAULT_GENERATOR, { runs: 200, maxValue: 9 }),
          seed: 'paper-42',
          last: null
        };

        root.innerHTML = [
          '<div class="stack pbt-lab">',
          '  <div class="panel">',
          '    <div class="label">被测实现</div>',
          '    <div class="choices pbt-modes" data-modes role="group" aria-label="选择被测实现"></div>',
          '  </div>',
          '  <div class="panel">',
          '    <div class="label">检查哪些性质</div>',
          '    <div class="choices pbt-props" data-props role="group" aria-label="选择性质"></div>',
          '  </div>',
          '  <div class="panel">',
          '    <div class="label">生成器设置</div>',
          '    <div class="pbt-controls">',
          '      <div class="range"><span>测试次数</span><strong data-runs-label>200</strong><input type="range" min="10" max="2000" step="10" value="200" data-runs aria-label="测试次数"></div>',
          '      <div class="range"><span>整数取值上限</span><strong data-max-label>9</strong><input type="range" min="2" max="1000" step="1" value="9" data-max aria-label="整数取值上限"></div>',
          '      <div class="range"><span>数组最大长度</span><strong data-len-label>8</strong><input type="range" min="1" max="30" step="1" value="8" data-len aria-label="数组最大长度"></div>',
          '    </div>',
          '    <div class="pbt-toggles">',
          '      <label class="pbt-check"><input type="checkbox" data-negative> 包含负数</label>',
          '      <label class="pbt-check"><input type="checkbox" data-duplicates checked> 允许重复值</label>',
          '    </div>',
          '    <div class="pbt-seed">',
          '      <label class="label" for="pbt-seed-input">随机种子</label>',
          '      <input type="text" id="pbt-seed-input" data-seed value="paper-42" autocomplete="off" spellcheck="false">',
          '      <button type="button" class="btn secondary" data-rerun>用同一个种子重跑</button>',
          '      <button type="button" class="btn ghost" data-reseed>换一个种子</button>',
          '    </div>',
          '  </div>',
          '  <div class="actions">',
          '    <button type="button" class="btn" data-run>运行</button>',
          '    <button type="button" class="btn secondary" data-reset>重置到「全过」的设置</button>',
          '  </div>',
          '  <div class="grid2">',
          '    <div class="panel">',
          '      <div class="label">运行结果</div>',
          '      <div class="metricrow pbt-metrics">',
          '        <div><div class="label">已执行</div><div class="big" data-executed>0</div></div>',
          '        <div><div class="label">失败</div><div class="big" data-failures>0</div></div>',
          '        <div><div class="label">观察到的取值</div><div class="small" data-observed>—</div></div>',
          '      </div>',
          '      <p style="margin:6px 0 0"><span class="status warm" data-verdict>尚未运行</span></p>',
          '      <p class="small" data-verdict-note style="margin:8px 0 0">先点「运行」。</p>',
          '    </div>',
          '    <div class="panel">',
          '      <div class="label">第一个反例</div>',
          '      <div class="equation pbt-counter" data-counter>—</div>',
          '      <div class="small" data-counter-note>失败时会显示输入、实际输出和种子。</div>',
          '      <div class="actions">',
          '        <button type="button" class="btn secondary" data-copy-counter>复制这组反例</button>',
          '      </div>',
          '    </div>',
          '  </div>',
          '  <div class="panel">',
          '    <div class="label">样本流（前 6 个）</div>',
          '    <div class="tablewrap"><table class="pbt-samples"><thead><tr><th scope="col">#</th><th scope="col">输入</th><th scope="col">实际输出</th><th scope="col">检查</th></tr></thead><tbody data-samples></tbody></table></div>',
          '    <p class="small" style="margin:8px 0 0">这些样本由本次运行真实产生，不是预置的表格。</p>',
          '  </div>',
          '  <div class="feedback" data-feedback role="status" aria-live="polite" aria-atomic="true"><strong>先跑一次「默认 sort()」</strong><span> 200 次、取值 1–9：大概率全部通过；然后把取值上限拖到 100。</span></div>',
          '</div>'
        ].join('\n');

        const modesEl = root.querySelector('[data-modes]');
        const propsEl = root.querySelector('[data-props]');
        const runsEl = root.querySelector('[data-runs]');
        const maxEl = root.querySelector('[data-max]');
        const lenEl = root.querySelector('[data-len]');
        const runsLabel = root.querySelector('[data-runs-label]');
        const maxLabel = root.querySelector('[data-max-label]');
        const lenLabel = root.querySelector('[data-len-label]');
        const negativeEl = root.querySelector('[data-negative]');
        const duplicatesEl = root.querySelector('[data-duplicates]');
        const seedEl = root.querySelector('[data-seed]');
        const executedEl = root.querySelector('[data-executed]');
        const failuresEl = root.querySelector('[data-failures]');
        const observedEl = root.querySelector('[data-observed]');
        const verdictEl = root.querySelector('[data-verdict]');
        const verdictNote = root.querySelector('[data-verdict-note]');
        const counterEl = root.querySelector('[data-counter]');
        const counterNote = root.querySelector('[data-counter-note]');
        const samplesEl = root.querySelector('[data-samples]');
        const feedbackEl = root.querySelector('[data-feedback]');

        function setFeedback(el, title, body, tone) {
          el.className = 'feedback' + (tone ? ' ' + tone : '');
          const strong = document.createElement('strong');
          strong.textContent = title;
          const span = document.createElement('span');
          span.textContent = ' ' + body;
          el.replaceChildren(strong, span);
        }

        function fmt(list) {
          return '[' + list.join(', ') + ']';
        }

        function renderChoices() {
          modesEl.innerHTML = Object.keys(IMPLEMENTATIONS).map((key) => {
            const item = IMPLEMENTATIONS[key];
            const on = state.mode === key;
            return '<button type="button" class="choice" data-mode="' + key + '" aria-pressed="' + on + '">' +
              '<span class="letter">' + (on ? '●' : '○') + '</span>' +
              '<span><strong>' + item.label + '</strong><br><span class="small">' + item.note + '</span></span></button>';
          }).join('');
          const propertyChoices = Object.keys(PROPERTIES).concat(['both']);
          propsEl.innerHTML = propertyChoices.map((key) => {
            const label = key === 'both' ? '两条都检查' : PROPERTIES[key].label;
            const note = key === 'both' ? '有序 + 排列，缺一不可' : PROPERTIES[key].note;
            const on = state.property === key;
            return '<button type="button" class="choice" data-property="' + key + '" aria-pressed="' + on + '">' +
              '<span class="letter">' + (on ? '●' : '○') + '</span>' +
              '<span><strong>' + label + '</strong><br><span class="small">' + note + '</span></span></button>';
          }).join('');
        }

        function readSettings() {
          return {
            runs: Number(runsEl.value),
            minValue: 1,
            maxValue: Number(maxEl.value),
            minLength: 0,
            maxLength: Number(lenEl.value),
            allowNegative: negativeEl.checked,
            allowDuplicates: duplicatesEl.checked,
            mode: state.mode,
            property: state.property,
            seed: seedEl.value.trim() || 'paper-42'
          };
        }

        function renderSamples(samples) {
          if (!samples.length) {
            samplesEl.innerHTML = '<tr><td colspan="4">尚未运行。</td></tr>';
            return;
          }
          samplesEl.innerHTML = samples.map((sample, index) => {
            const property = state.property;
            const ok = FM.labKernels['property-based-testing'].check(property, sample.input, sample.output);
            return '<tr><td>' + (index + 1) + '</td><td><code>' + fmt(sample.input) + '</code></td><td><code>' + fmt(sample.output) + '</code></td><td>' +
              (ok ? '<span class="status good">通过</span>' : '<span class="status bad">失败</span>') + '</td></tr>';
          }).join('');
        }

        function run() {
          const settings = readSettings();
          const result = FM.labKernels['property-based-testing'].run(settings);
          state.last = result;
          state.settings = result.settings;
          state.seed = result.seed;

          executedEl.textContent = String(result.runs);
          failuresEl.textContent = String(result.failures);
          executedEl.style.color = '';
          failuresEl.style.color = result.failures ? 'var(--bad)' : 'var(--good)';
          observedEl.textContent = result.observed.min === null
            ? '这次没有生成任何元素'
            : result.observed.min + ' … ' + result.observed.max;

          renderSamples(result.samples);

          if (result.counterexample) {
            verdictEl.textContent = '发现反例';
            verdictEl.className = 'status bad';
            verdictNote.textContent = '这次运行的前 ' + result.runs + ' 次里出现了失败；第一个失败的输入见右侧。';
            counterEl.textContent = fmt(result.counterexample.input);
            counterNote.textContent = '输出 ' + fmt(result.counterexample.output) + '，种子 "' + result.seed + '"。';
            setFeedback(feedbackEl, '找到反例了', '在 ' + result.runs + ' 次采样里出现了 ' + result.failures + ' 次失败。用种子 "' + result.seed + '" 可以原样重放这一整串样本。', 'bad');
            api.complete();
          } else {
            verdictEl.textContent = '未发现反例';
            verdictEl.className = 'status good';
            verdictNote.textContent = '注意这只覆盖了当前分布：取值 ' + (result.settings.allowNegative ? '-' + result.settings.maxValue + '…' : '0…') + result.settings.maxValue + '、长度 0–' + result.settings.maxLength + '。';
            counterEl.textContent = '—';
            counterNote.textContent = '这次没有失败的输入。可以换一个种子、加大长度、把取值上限拉高再试。';
            setFeedback(feedbackEl, '这次没抓到', result.runs + ' 次采样都没有违反当前性质。别把它读成「实现正确」：先问一问生成器产出了哪些数（见「观察到的取值」）。', 'warm');
          }

          const numeric = state.mode === 'numeric';
          const twoProps = state.property === 'both';
          if (numeric && twoProps && result.failures === 0) api.complete();
          return result;
        }

        function resetToPassing() {
          state.mode = 'stringy';
          state.property = 'both';
          runsEl.value = '200';
          maxEl.value = '9';
          lenEl.value = '8';
          negativeEl.checked = false;
          duplicatesEl.checked = true;
          seedEl.value = 'paper-42';
          runsLabel.textContent = '200';
          maxLabel.textContent = '9';
          lenLabel.textContent = '8';
          renderChoices();
          run();
          setFeedback(feedbackEl, '已回到「全过」的设置', '默认 sort()、取值 1–9、200 次。现在把「整数取值上限」拖到 100 再运行一次——样本数一个都没变。', 'warm');
        }

        root.addEventListener('click', (event) => {
          const target = event.target instanceof Element ? event.target : null;
          if (!target) return;
          const modeButton = target.closest('[data-mode]');
          if (modeButton) { state.mode = modeButton.dataset.mode; renderChoices(); run(); return; }
          const propertyButton = target.closest('[data-property]');
          if (propertyButton) { state.property = propertyButton.dataset.property; renderChoices(); run(); return; }
          if (target.closest('[data-run]')) { run(); return; }
          if (target.closest('[data-reset]')) { resetToPassing(); return; }
          if (target.closest('[data-rerun]')) { run(); return; }
          if (target.closest('[data-reseed]')) {
            seedEl.value = 'seed-' + Math.floor(Math.random() * 100000);
            run();
            return;
          }
          if (target.closest('[data-copy-counter]')) {
            if (!state.last || !state.last.counterexample) {
              setFeedback(feedbackEl, '还没有反例', '先运行到一个失败，再复制。', 'warm');
              return;
            }
            const text = 'input: ' + fmt(state.last.counterexample.input) +
              '\noutput: ' + fmt(state.last.counterexample.output) +
              '\nseed: ' + state.last.seed +
              '\nmode: ' + state.mode + ' property: ' + state.property;
            const area = document.createElement('textarea');
            area.value = text;
            area.style.position = 'fixed';
            area.style.left = '-9999px';
            document.body.appendChild(area);
            area.select();
            let ok = false;
            try { ok = document.execCommand('copy'); } catch (error) { ok = false; }
            area.remove();
            setFeedback(feedbackEl, ok ? '已复制' : '复制失败', ok ? text.replace(/\n/g, ' · ') : '请手动选择右侧的反例文本。', ok ? 'good' : 'warm');
          }
        });

        runsEl.addEventListener('input', () => { runsLabel.textContent = runsEl.value; });
        maxEl.addEventListener('input', () => { maxLabel.textContent = maxEl.value; });
        lenEl.addEventListener('input', () => { lenLabel.textContent = lenEl.value; });
        runsEl.addEventListener('change', run);
        maxEl.addEventListener('change', run);
        lenEl.addEventListener('change', run);
        negativeEl.addEventListener('change', run);
        duplicatesEl.addEventListener('change', run);
        seedEl.addEventListener('keydown', (event) => { if (event.key === 'Enter') { event.preventDefault(); run(); } });

        renderChoices();
        run();
      }
    }
  });
})();