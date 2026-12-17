(() => {
  window.FM = window.FM || { chapters: [] };
  const FM = window.FM;
  if (!FM.labKernels) FM.labKernels = {};

  /* ------------------------------------------------------------------------
     可测逻辑：排序的几种实现、两种判断依据、有限穷举。全部是纯函数，
     mount 只负责渲染。Node 里的 tools/tests/ch01.js 直接调用它们。
     ------------------------------------------------------------------------ */
  const IMPLEMENTATIONS = {
    default: { label: '默认 sort()', note: '把元素转成字符串再比较' },
    numeric: { label: '数值比较', note: '传入 (a, b) => a - b' },
    empty: { label: '总是返回空数组', note: '看上去「没有报错」的实现' },
    dedupe: { label: '排序后去掉重复', note: '有序，但元素少了' },
    partial: { label: '只排前 4 个元素', note: '长列表的后半段原样返回' }
  };

  const ORACLES = {
    ordered: { label: '只要输出有序', note: '输出是非降序就算通过' },
    multiset: { label: '有序 + 元素一个不少', note: '输出还必须保持原始元素及其出现次数' }
  };

  function sortBy(mode, input) {
    const xs = Array.isArray(input) ? input.slice() : [];
    if (mode === 'empty') return [];
    if (mode === 'dedupe') {
      const sorted = xs.slice().sort((a, b) => a - b);
      return sorted.filter((value, index) => index === 0 || value !== sorted[index - 1]);
    }
    if (mode === 'partial') {
      const head = xs.slice(0, 4).sort((a, b) => a - b);
      return head.concat(xs.slice(4));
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

  /** 一次检查返回两项独立判断，界面上可以直接看到是哪一项救了命。 */
  function inspectResult(oracle, input, output) {
    const ordered = isNondecreasing(output);
    const complete = sameMultiset(input, output);
    const pass = oracle === 'ordered' ? ordered : ordered && complete;
    return { ordered: ordered, complete: complete, pass: pass };
  }

  /** 有限穷举：给定取值池和长度，枚举全部组合。这不是 PBT，只是把范围走完。 */
  function enumerate(pool, length) {
    let result = [[]];
    for (let i = 0; i < length; i += 1) {
      const next = [];
      for (const prefix of result) {
        for (const value of pool) next.push(prefix.concat([value]));
      }
      result = next;
    }
    return result;
  }

  function sweep(options) {
    const pool = Array.isArray(options.pool) ? options.pool : [1, 2, 10];
    const length = Number.isInteger(options.length) ? options.length : 3;
    const oracle = options.oracle === 'ordered' ? 'ordered' : 'multiset';
    const mode = IMPLEMENTATIONS[options.mode] ? options.mode : 'default';
    const cases = enumerate(pool, length);
    let failures = 0;
    let first = null;
    for (const input of cases) {
      const output = sortBy(mode, input);
      const result = inspectResult(oracle, input, output);
      if (!result.pass) {
        failures += 1;
        if (!first) first = { input: input, output: output, ordered: result.ordered, complete: result.complete };
      }
    }
    return { total: cases.length, failures: failures, first: first, pool: pool.slice(), length: length, oracle: oracle, mode: mode };
  }

  /** 手写样例：两组「看起来够了」的测试。 */
  const HANDWRITTEN = [
    { input: [3, 1, 2], expect: [1, 2, 3], label: '基线样例' },
    { input: [9, 5, 2], expect: [2, 5, 9], label: '倒序样例' }
  ];

  function runHandwritten(mode) {
    return HANDWRITTEN.map((item) => {
      const output = sortBy(mode, item.input);
      return {
        label: item.label,
        input: item.input,
        expect: item.expect,
        output: output,
        pass: output.length === item.expect.length && output.every((value, index) => value === item.expect[index])
      };
    });
  }

  /** 收缩的邻居定义留到第 4 章；这里只提供「最小的一个反例」。 */
  function smallestCounterexample(pool, length, mode, oracle) {
    const result = sweep({ pool: pool, length: length, mode: mode, oracle: oracle });
    if (!result.first) return null;
    const minimal = enumerate(pool, length)
      .filter((input) => !inspectResult(oracle, input, sortBy(mode, input)).pass)
      .sort((a, b) => a.length - b.length || a.join(',').localeCompare(b.join(',')))[0];
    return minimal || result.first.input;
  }

  FM.labKernels.ch01 = {
    implementations: IMPLEMENTATIONS,
    oracles: ORACLES,
    handwritten: HANDWRITTEN,
    sortBy: sortBy,
    isNondecreasing: isNondecreasing,
    sameMultiset: sameMultiset,
    inspectResult: inspectResult,
    enumerate: enumerate,
    sweep: sweep,
    runHandwritten: runHandwritten,
    smallestCounterexample: smallestCounterexample
  };

  FM.chapters.push({
    id: 'ch01',
    order: 1,
    phase: 1,
    stage: '发现问题',
    nav: '测试为什么会漏掉 Bug？',
    title: '测试全绿，为什么还是会出 Bug？',
    lede: '先从一段数字排序代码说起：样例全部通过，缺陷却还在。',
    conclusion: '测试的价值取决于两件事：你检查了哪些输入，以及用什么依据判断结果。样例测试只覆盖你写下的那几组输入，而判断依据一旦不完整，连「返回空数组」这种实现也会被判为通过。想让结论更强，先写清断言究竟对哪些输入、按什么标准成立。',
    story: '同事写了一段数字排序代码，用 <code>[3, 1, 2]</code> 和 <code>[9, 5, 2]</code> 测过，两组都通过。准备上线前，你想再补一组输入，却说不上该补什么——如果「通过」本身不说明问题，那究竟还差什么？',

    frame: {
      object: '一个把数字列表排成非降序的函数。',
      property: '输出按数值非降序，并且是输入的一个排列。',
      exploration: '手写样例、手动尝试，以及在一个有限取值范围内全部枚举。',
      oracle: '两种判断依据：只看输出是否有序，或同时检查有序与元素多重集。',
      evidence: '通过只说明在「已检查的输入」和「这套判断依据」下没有发现问题；换一种实现或换一套依据，结论就会变。'
    },

    predict: {
      question: '下面哪组输入最值得额外测试？',
      choices: ['[2, 1, 3]', '[2, 10, 1]', '[7, 6, 5]'],
      answer: 1,
      why: 'JavaScript 默认 sort() 先把元素转成字符串再比较，10 会排到 2 前面；另外两个选项只含个位数，字典序恰好等于数值序，正好避开了这个缺陷。'
    },

    terms: [
      { term: '测试样例（Test case）', def: '一组具体输入，以及这组输入对应的期望结果。' },
      { term: '判断依据（Test Oracle）', def: '决定「这次运行算不算通过」的标准；它本身可能不完整，而依据一旦不完整，错误的实现也会通过。' },
      { term: '性质（Property）', def: '对一大类输入都应当成立的规则，例如「输出按数值非降序，并且是原列表的一个排列」。' },
      { term: '反例（Counterexample）', def: '使规则失败的一组具体输入，或一条违反规则的执行轨迹。' },
      { term: '量化范围（Scope）', def: '某一条断言究竟对哪些输入、哪些执行成立；样本变多并不等于范围变大。' }
    ],

    l1: [
      { type: 'p', text: '刚才的实验只检查了一条规则：输出必须按<strong>数值</strong>从小到大排列。默认的 <code>sort()</code> 把元素当作字符串比较，于是 <code>10</code> 排到了 <code>2</code> 前面。用个位数做测试时，这个错误恰好不会暴露：不是代码在你的样例里「对」了，而是样例根本没有碰到它。' },
      { type: 'p', text: '第二种失败方式比缺陷本身更隐蔽：代码确实错了，判断依据却没有发现。空列表 <code>[]</code> 本身就是「有序」的，它满足任何非降序要求，所以只要检查有序，一个永远返回空数组的实现就能通过全部样例。' },
      { type: 'p', text: '手写测试的好处是具体、可重复，局限也正在于此：一次测试只覆盖你写下的那一组输入、那一种执行顺序。把某个有限范围内的输入全部枚举一遍，可以把「这几个点」扩成「这一片区域」，但区域之外仍然是空白。' },
      { type: 'list', items: [
        '性质：你要求哪条规则永远成立？例如「输出按数值非降序，而且元素一个不少」。',
        '样本：输入从哪里来？固定的样例、手动尝试，还是把某个有限范围全部枚举一遍？',
        '依据：用什么标准判定这次运行通过？它会不会漏掉你真正在意的需求？',
        '结论：通过只表示在已经检查过的样本与依据下没有发现反例。'
      ] }
    ],

    l2: [
      { type: 'h', text: '四种验证方法各自承诺什么' },
      { type: 'p', text: '「测试通过」这四个字由四种方法说出来，分量并不相同。把「你写什么」「通过意味着什么」「没有保证什么」三栏分开看，差别就清楚了：前两种跑的是真实实现，后两种检查的是抽象模型或形式化命题。' },
      { type: 'table', head: ['方法', '你写什么', '通过意味着', '没有保证'], rows: [
        ['单元测试', '具体输入与期望输出', '真正跑过的那几次运行符合期望', '别的输入、别的顺序'],
        ['性质测试 PBT', '性质 + 输入生成器，通常还带收缩', '已运行的随机样本中没有反例', '生成器没有覆盖的输入；全称结论'],
        ['模型检验 TLA+ / TLC', '状态变量、Init、Next 与待查性质', '在给定的有限配置内，所有可达状态都满足性质', '配置之外的规模；代码是否遵守模型'],
        ['定理证明 Lean 4', '形式化定义、假设与证明', '在给定的定义与假设下，对任意满足前提的输入成立', '命题是否符合真实需求；运行时实现']
      ] },
      { type: 'p', text: '还有一个问题不在这张表里：规约本身对不对？<strong>验证（verification）</strong>问的是「我们有没有按规约把它造对」，<strong>确认（validation）</strong>问的是「这份规约是不是用户真正想要的」。模型可以完美地满足一个错误的需求，测试同样如此。所以先写清性质，再挑工具：你要排除的究竟是错误输入、坏交错，还是任意规模下的算术错误？' },
      { type: 'h', text: '判断依据是可以单独出错的部件' },
      { type: 'p', text: '测试通常分成「输入」「执行」「判断」三段。前两段最受关注，第三段最容易被当成理所当然。判断依据（test oracle）就是把实际结果判成通过或失败的那段代码，断言、快照比对、参考实现、性质检查器都算；它可能比被测代码更简单，也可能比被测代码错得更彻底。' },
      { type: 'code', lang: 'js', code: [
        '// 一条完整的排序性质：既要保证有序，也要保证结果是原列表的排列。',
        'const sortNumeric = xs => [...xs].sort((a, b) => a - b);',
        'const isNondecreasing = ys => ys.every((v, i) => i === 0 || ys[i - 1] <= v);',
        'const sameMultiset = (xs, ys) => {',
        '  if (xs.length !== ys.length) return false;',
        '  const a = [...xs].sort((x, y) => x - y);',
        '  const b = [...ys].sort((x, y) => x - y);',
        '  return a.every((v, i) => v === b[i]);',
        '};',
        'const passes = (xs, ys) => isNondecreasing(ys) && sameMultiset(xs, ys);',
        '// 只写 isNondecreasing(ys)：永远返回 [] 的实现也会通过。'
      ].join('\n'), caption: '两个检查项彼此独立；少写第二项，「元素丢失」这类缺陷就从视野里消失了。' },
      { type: 'callout', tone: 'warn', title: '不完整的依据会让错误实现通过', text: '在实验里把被测实现换成「总是返回空数组」，再把判断依据换成「只要输出有序」，所有输入都会通过。这不是随机性造成的偶发漏判，而是判断依据与需求不匹配的必然结果。' }
    ],

    l3: [
      { type: 'h', text: '量词藏在「通过」两个字里' },
      { type: 'p', text: '测试报告常常省掉量词：一次单元测试实际断言的只是「这一组输入、这一次运行没有违反预期」，而我们真正想要的通常是「对所有允许的输入，性质都成立」。有限穷举把输入范围限定在有限集合 D 之内，即便把 D 全部走完，得到的也只是「D 中没有反例」，D 之外仍是空白。' },
      { type: 'quote', text: '程序测试可以用来表明缺陷的存在，但永远不能表明缺陷的不存在。', cite: 'Edsger W. Dijkstra · EWD249（1970）；转述于 The Humble Programmer（CACM, 1972）' },
      { type: 'p', text: '实验里的自动穷举只覆盖一个很小的集合：长度为 3，每个位置从 {1, 2, 10} 取值，共 3³ = 27 组。反例正好落在这个集合里，所以它能抓到这个缺陷；但修复后的排序在任意长度、任意数字上是否正确，它说明不了。默认比较器先把元素转成字符串，再按 UTF-16 码元比较，因此 <code>[10, 2]</code> 默认得到的还是 <code>[10, 2]</code>，只有传入 <code>(a, b) =&gt; a - b</code>，才会按数值排序。' },
      { type: 'p', text: '判断依据的问题比量词更早出现：在你还没想清楚要检查什么之前，通过与否没有意义。Barr 等人的综述把这类问题拆成「规格 oracle」「隐含 oracle」「经验 oracle」等几类，并指出 oracle 的自动化程度往往比测试生成更能限制测试效果。本章的两种依据分别对应「隐含 oracle」（结果必须有序）与「规格 oracle」（结果必须是输入的排列）。' },
      { type: 'callout', tone: 'fact', title: '这一章不是 PBT', text: '本章的自动穷举在一个明确固定的有限集合上运行，既没有生成器，也没有随机种子和收缩。性质测试（PBT）把这套机制推广到可配置的输入分布，并靠收缩把失败的输入变小，那是第 3、4 章的内容。' }
    ],

    report: {
      checked: '一个排序函数在 5 种实现、2 种判断依据下得到的结果，以及一次覆盖 27 组三元组输入的有限穷举。',
      scope: '取值池 {1, 2, 10}、长度 3 的全部 27 组组合；手写样例 2 组；实现包括默认 sort、数值比较、空数组、去重、只排前 4 个元素。',
      assumptions: 'JavaScript 的默认比较按字符串进行；判断依据里的「有序」按数值非降序定义；输入限定为有限整数列表。',
      result: '默认 sort 在多位数输入上产生反例（例如 [10, 2]），第 3 章会接着处理这类输入；「只查有序」的依据让空数组与去重实现全部通过；「有序 + 多重集」的依据能同时拦下这两种实现。',
      evidence: '实验在浏览器里真实调用 Array.prototype.sort()；点「自动穷举」会显示检查了多少组、第一组反例是什么，换实现或换依据都能复现。',
      unchecked: '任意长度、任意数值范围的输入；输入校验、稳定性这类产品要求；排序之外的代码；判断依据与真实需求是否一致（validation）。'
    },

    boundary: {
      checked: [
        '在默认排序下，实验用真实的 JavaScript sort() 跑过你自己输入的列表，也跑过取值池 {1, 2, 10}、长度 3 的全部 27 组输入。',
        '两种判断依据都由同一份结果算出：是否非降序、是否保持原始元素的多重集，两项各自独立判定。',
        '输出与反例都来自浏览器当前运行的 JavaScript 引擎，不是预置答案。'
      ],
      unchecked: [
        '没有覆盖任意长度、任意数字的列表；27 组只是对一个有限值域的穷举。',
        '没有验证输入校验、去重、稳定性这些产品要求，也没有检查排序之外的代码。',
        '实验不调用模型检验器或定理证明器；修复版通过，也不等于「任意输入都正确」。'
      ]
    },

    sources: [
      { label: 'Koen Claessen & John Hughes · QuickCheck（ICFP 2000）', url: 'https://www.cs.tufts.edu/~nr/cs257/archive/john-hughes/quick.pdf', note: '提出「性质 + 随机生成」这一组合的性质测试论文，也是第 3、4 章的起点。' },
      { label: 'Barr, Harman, McMinn, Shahbaz, Yoo · The Oracle Problem in Software Testing: A Survey', url: 'https://doi.org/10.1109/TSE.2014.2372785', note: '系统梳理判断依据的类别，并说明 oracle 自动化如何限制测试效果。' },
      { label: 'Edsger W. Dijkstra · The Humble Programmer（CACM 1972）', url: 'https://doi.org/10.1145/355604.361591', note: '逐字引语更早出自 EWD249（1970），The Humble Programmer（CACM 1972）中是同义转述。' },
      { label: 'Leslie Lamport · Specifying Systems', url: 'https://lamport.azurewebsites.net/tla/book.html', note: '供后续 TLA+ 与模型检验章节参考的系统教材。' }
    ],

    lab: {
      name: '排序器盲区与判断依据',
      brief: '先跑两组手写样例，再把 10 加进输入；然后换一种判断依据、换一个被测实现，看「通过」是怎么来的。最后用有限穷举把整个小范围走一遍。',
      kind: 'real',
      mount(root, api) {
        let mode = 'default';
        let oracle = 'multiset';
        let pool = [1, 2, 10];
        let length = 3;
        let fixed = false;

        root.innerHTML = [
          '<div class="stack">',
          '  <div class="panel">',
          '    <div class="label">被测实现</div>',
          '    <div class="choices" data-modes role="group" aria-label="选择被测实现"></div>',
          '  </div>',
          '  <div class="panel">',
          '    <div class="label">判断依据（oracle）</div>',
          '    <div class="choices" data-oracles role="group" aria-label="选择判断依据"></div>',
          '    <p class="small" style="margin:10px 0 0">两项检查彼此独立：一项看输出是否非降序，另一项看输出是否保持了原始元素及其出现次数。</p>',
          '  </div>',
          '  <div class="panel">',
          '    <label class="label" for="ch01-input">手动输入（逗号分隔）</label>',
          '    <input type="text" id="ch01-input" value="3, 1, 2" autocomplete="off" spellcheck="false">',
          '    <div class="actions">',
          '      <button type="button" class="btn" data-run>运行一次</button>',
          '      <button type="button" class="btn secondary" data-handwritten>跑两组手写样例</button>',
          '      <button type="button" class="btn secondary" data-add-ten>加入 10：2, 10, 1</button>',
          '      <button type="button" class="btn ghost" data-reset>重置</button>',
          '    </div>',
          '    <div class="split" style="margin-top:12px">',
          '      <div>',
          '        <div class="label">实际输出</div>',
          '        <div class="equation" data-output aria-label="实际输出">—</div>',
          '      </div>',
          '      <div>',
          '        <div class="label">这一项检查结果</div>',
          '        <p style="margin:8px 0 4px"><span class="status warm" data-verdict>等待运行</span></p>',
          '        <ul class="small" data-checks style="margin:0;padding-left:18px"></ul>',
          '      </div>',
          '    </div>',
          '    <div class="feedback" data-feedback role="status" aria-live="polite" aria-atomic="true"><strong>先跑一次</strong><span> 点「加入 10」，在默认实现下看看会发生什么。</span></div>',
          '  </div>',
          '  <div class="panel">',
          '    <div class="label">有限穷举（不是性质测试）</div>',
          '    <p class="small" style="margin:8px 0 0">枚举一个固定的有限集合，逐组调用当前实现，再用当前判断依据检查。它能把「几个点」扩成「一小片区域」，区域之外仍是空白。</p>',
          '    <div class="grid2" style="margin-top:10px">',
          '      <div>',
          '        <label class="label" for="ch01-pool">取值池</label>',
          '        <select id="ch01-pool" data-pool>',
          '          <option value="1,2,10">1 / 2 / 10（27 组）</option>',
          '          <option value="1,2,3,5,10">1 / 2 / 3 / 5 / 10（125 组）</option>',
          '        </select>',
          '      </div>',
          '      <div>',
          '        <label class="label" for="ch01-length">长度</label>',
          '        <select id="ch01-length" data-length>',
          '          <option value="2">2</option>',
          '          <option value="3" selected>3</option>',
          '        </select>',
          '      </div>',
          '    </div>',
          '    <div class="actions">',
          '      <button type="button" class="btn secondary" data-sweep>自动穷举</button>',
          '    </div>',
          '    <div class="feedback" data-sweep-result role="status" aria-live="polite" aria-atomic="true"><strong>尚未穷举</strong><span> 按当前依据与实现，这个小范围里有没有反例？</span></div>',
          '  </div>',
          '</div>'
        ].join('\n');

        const modesEl = root.querySelector('[data-modes]');
        const oraclesEl = root.querySelector('[data-oracles]');
        const input = root.querySelector('#ch01-input');
        const outputEl = root.querySelector('[data-output]');
        const verdictEl = root.querySelector('[data-verdict]');
        const checksEl = root.querySelector('[data-checks]');
        const feedbackEl = root.querySelector('[data-feedback]');
        const sweepEl = root.querySelector('[data-sweep-result]');
        const poolEl = root.querySelector('[data-pool]');
        const lengthEl = root.querySelector('[data-length]');

        function setFeedback(el, title, body, tone) {
          el.className = 'feedback' + (tone ? ' ' + tone : '');
          const strong = document.createElement('strong');
          strong.textContent = title;
          const span = document.createElement('span');
          span.textContent = ' ' + body;
          el.replaceChildren(strong, span);
        }

        function renderChoices() {
          modesEl.innerHTML = Object.keys(IMPLEMENTATIONS).map((key) => {
            const item = IMPLEMENTATIONS[key];
            return '<button type="button" class="choice" data-mode="' + key + '" aria-pressed="' + (mode === key) + '">' +
              '<span class="letter">' + (mode === key ? '●' : '○') + '</span>' +
              '<span><strong>' + item.label + '</strong><br><span class="small">' + item.note + '</span></span></button>';
          }).join('');
          oraclesEl.innerHTML = Object.keys(ORACLES).map((key) => {
            const item = ORACLES[key];
            return '<button type="button" class="choice" data-oracle="' + key + '" aria-pressed="' + (oracle === key) + '">' +
              '<span class="letter">' + (oracle === key ? '●' : '○') + '</span>' +
              '<span><strong>' + item.label + '</strong><br><span class="small">' + item.note + '</span></span></button>';
          }).join('');
        }

        function parseInput() {
          const raw = input.value.trim();
          if (!raw) return { ok: false, reason: '请至少输入一个数字，用逗号或空格分隔。' };
          const parts = raw.split(/[\s,，、;；]+/).filter(Boolean);
          if (parts.length > 60) return { ok: false, reason: '一次最多输入 60 个数字。' };
          const nums = parts.map(Number);
          if (nums.some((value) => !Number.isFinite(value))) {
            return { ok: false, reason: '请输入有限的数字，用逗号分隔，例如 2, 10, 1。' };
          }
          return { ok: true, nums: nums };
        }

        function renderChecks(result) {
          checksEl.replaceChildren();
          const rows = [
            ['输出非降序', result.ordered],
            ['元素与出现次数一致', result.complete]
          ];
          for (const [label, ok] of rows) {
            const item = document.createElement('li');
            item.textContent = (ok ? '✓ ' : '✗ ') + label;
            item.style.color = ok ? 'var(--good)' : 'var(--bad)';
            checksEl.append(item);
          }
        }

        function run() {
          const parsed = parseInput();
          if (!parsed.ok) {
            outputEl.textContent = '—';
            verdictEl.textContent = '输入无效';
            verdictEl.className = 'status warm';
            checksEl.replaceChildren();
            setFeedback(feedbackEl, '输入无效', parsed.reason, 'warm');
            return null;
          }
          const output = sortBy(mode, parsed.nums);
          const result = inspectResult(oracle, parsed.nums, output);
          outputEl.textContent = '[' + output.join(', ') + ']';
          verdictEl.textContent = result.pass ? '按当前依据：通过' : '按当前依据：失败';
          verdictEl.className = 'status ' + (result.pass ? 'good' : 'bad');
          renderChecks(result);

          if (result.pass && !result.complete) {
            setFeedback(feedbackEl, '通过，但元素丢了', '当前判断依据只看输出是否有序，没有检查元素是否一个不少。输入 [' + parsed.nums.join(', ') + '] 得到 [' + output.join(', ') + ']，长度都不一样，却被判为通过。', 'warm');
            api.complete();
            return result;
          }
          if (result.pass) {
            setFeedback(feedbackEl, '这个输入通过了', '按当前判断依据，[' + parsed.nums.join(', ') + '] → [' + output.join(', ') + '] 没有发现问题。可以换成「加入 10」，或换一个被测实现再试。', 'good');
            if (mode === 'numeric' && oracle === 'multiset') api.complete();
            return result;
          }
          const why = !result.ordered
            ? '输出没有按数值非降序排列。默认 sort() 会把元素转成字符串再逐字符比较，于是「10」排到了「2」前面。'
            : '输出虽然有序，但元素与输入不一致：有元素丢失或重复。';
          setFeedback(feedbackEl, '这一次判为失败', '输入 [' + parsed.nums.join(', ') + '] → [' + output.join(', ') + ']。' + why, 'bad');
          api.complete();
          return result;
        }

        function runHandwritten() {
          const results = runHandwrittenImpl(mode);
          const failed = results.filter((item) => !item.pass);
          const text = results.map((item) => item.label + ' [' + item.input.join(', ') + '] → [' + item.output.join(', ') + '] ' + (item.pass ? '✓' : '✗')).join('；');
          if (!failed.length) {
            setFeedback(feedbackEl, '两组手写样例全部通过', text + '。这正好是本章的开头：两组样例都绿，缺陷还在。下一步点「加入 10」。', 'warm');
            return;
          }
          setFeedback(feedbackEl, '手写样例里有失败', text + '。', 'bad');
          api.complete();
        }

        function doSweep() {
          const poolValues = poolEl.value.split(',').map(Number);
          const len = Number(lengthEl.value);
          const result = sweep({ pool: poolValues, length: len, mode: mode, oracle: oracle });
          const scope = '取值池 {' + poolValues.join(', ') + '}、长度 ' + len + '，共 ' + result.total + ' 组';
          if (result.failures > 0) {
            const first = result.first;
            setFeedback(sweepEl, '检查 ' + result.total + ' 组，' + result.failures + ' 组失败', '范围：' + scope + '。第一组反例：[' + first.input.join(', ') + '] → [' + first.output.join(', ') + ']。找到一组反例就构成否证，但它并不说明修复后的实现已经覆盖全部输入。', 'bad');
            api.complete();
            return;
          }
          setFeedback(sweepEl, '检查 ' + result.total + ' 组，没有发现反例', '范围：' + scope + '。这只说明在当前判断依据下，这个有限集合里没有反例。换实现、换取值池，或者把长度加上去，结论都可能变。', 'good');
          if (mode === 'numeric' && oracle === 'multiset') api.complete();
        }

        root.addEventListener('click', (event) => {
          const target = event.target instanceof Element ? event.target : null;
          if (!target) return;
          const modeButton = target.closest('[data-mode]');
          if (modeButton) {
            mode = modeButton.dataset.mode;
            renderChoices();
            run();
            return;
          }
          const oracleButton = target.closest('[data-oracle]');
          if (oracleButton) {
            oracle = oracleButton.dataset.oracle;
            renderChoices();
            run();
            return;
          }
          if (target.closest('[data-run]')) { run(); return; }
          if (target.closest('[data-handwritten]')) { runHandwritten(); return; }
          if (target.closest('[data-add-ten]')) {
            input.value = '2, 10, 1';
            run();
            return;
          }
          if (target.closest('[data-sweep]')) { doSweep(); return; }
          if (target.closest('[data-reset]')) {
            mode = 'default';
            oracle = 'multiset';
            input.value = '3, 1, 2';
            outputEl.textContent = '—';
            verdictEl.textContent = '等待运行';
            verdictEl.className = 'status warm';
            checksEl.replaceChildren();
            renderChoices();
            setFeedback(feedbackEl, '已重置', '已回到默认实现与完整判断依据。可以再走一遍：两组样例、加入 10、换成只查有序。', '');
            setFeedback(sweepEl, '尚未穷举', '按当前依据与实现，这个小范围里有没有反例？', '');
          }
        });

        input.addEventListener('keydown', (event) => {
          if (event.key === 'Enter') { event.preventDefault(); run(); }
        });

        renderChoices();
      }
    }
  });

  /** 手写样例走的是同一个纯函数，界面上只负责排版。 */
  function runHandwrittenImpl(mode) {
    return FM.labKernels.ch01.runHandwritten(mode);
  }
})();
