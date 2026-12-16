(() => {
  window.FM = window.FM || { chapters: [] };

  window.FM.chapters.push({
    id: 'ch01',
    order: 1,
    stage: '发现问题',
    nav: '测试为什么会漏掉 Bug？',
    title: '测试全绿，为什么还是会出 Bug？',
    lede: '先从一次数字排序开始：样例全部通过，缺陷却还在。',
    conclusion: '测试通过，只能说明实际跑过的那些输入和顺序符合预期。换一批输入、换一种分布、换一个执行顺序，缺陷仍可能出现。想得到更强的保证，先要说清你的断言覆盖了哪些情况。',
    story: '一个同事写了数字排序功能，用 <code>[3, 1, 2]</code> 和 <code>[9, 5, 2]</code> 做了测试，两组都通过。准备上线时，你想再补一组输入。',

    predict: {
      question: '下面哪组输入最值得额外测试？',
      choices: ['[2, 1, 3]', '[2, 10, 1]', '[7, 6, 5]'],
      answer: 1,
      why: 'JavaScript 默认 sort() 会把元素转成字符串再比较，10 会被排到 2 前面。另外两个只含个位数的选项，字典序恰好等于数值序，正好避开了这个缺陷。'
    },

    terms: [
      { term: '测试样例（Test case）', def: '一组具体输入和对应的期望结果。' },
      { term: '性质（Property）', def: '对一大类输入都应当成立的规则，例如「输出按数值非降序，而且是原列表的排列」。' },
      { term: '反例（Counterexample）', def: '让规则失败的一组具体输入，或一条违反规则的执行轨迹。' },
      { term: '性质测试（Property-based testing，PBT）', def: '用生成器产生大量输入并检查性质，失败时尝试把输入收缩得更小。' },
      { term: '量化范围（Scope）', def: '一条断言究竟对哪些输入、哪些执行成立。测试样本变多，不自动等于范围扩大。' }
    ],

    l1: [
      { type: 'p', text: '刚才的实验只检查了一条规则：输出必须按<strong>数值</strong>从小到大。默认的 <code>sort()</code> 把元素当成字符串比较，所以 <code>10</code> 排在 <code>2</code> 前面。用个位数测试时，这个错误恰好不会出现——不是代码在你的样例里「对」了，而是样例没有碰到它。' },
      { type: 'p', text: '手写测试好在具体、可重复，局限也在这里：每一次测试只覆盖你写下的那一组输入和那一种执行顺序。随机生成输入能把范围扩大，但如果生成器只产出个位数，它照样会绕开多位数。' },
      { type: 'list', items: [
        '性质：你到底要求什么永远成立？例如「输出按数值非降序，而且元素一个不少」。',
        '样本：输入从哪里来？固定样例、随机生成器，还是把某个有限范围全部枚举？',
        '结论：通过只表示已经检查的样本里没发现反例，不表示反例不存在。'
      ] }
    ],

    l2: [
      { type: 'h', text: '四种验证方法，各自承诺什么' },
      { type: 'p', text: '同样一句「测试通过」，四种方法给出的保证并不一样。把「你写什么」「通过意味着什么」「没有保证什么」分开看，差别就清楚了：前两种运行真实实现，后两种检查抽象模型或形式化命题。' },
      { type: 'table', head: ['方法', '你写什么', '通过意味着', '没有保证'], rows: [
        ['单元测试', '具体输入与期望输出', '被选中的这些运行符合期望', '别的输入、别的顺序'],
        ['性质测试 PBT', '性质 + 输入生成器，常带收缩', '已运行的随机样本中没有反例', '生成器没覆盖的输入；全称结论'],
        ['模型检验 TLA+ / TLC', '状态变量、Init、Next 与待查性质', '给定有限配置内，所有可达状态都满足性质', '配置之外的规模；代码是否遵守模型'],
        ['定理证明 Lean 4', '形式化定义、假设与证明', '给定定义与假设下，对任意满足前提的输入成立', '命题是否符合真实需求；运行时实现']
      ] },
      { type: 'p', text: '还有一个问题不在这张表里：规约本身对不对？<strong>验证（verification）</strong>问「我们是否按规约把它造对了」，<strong>确认（validation）</strong>问「这个规约是不是用户真正要的」。模型可以完美满足一个错误的需求，测试也一样。先写清性质，再选工具：你要排除的是错输入、坏交错，还是任意规模下的算术错误？' },
      { type: 'h', text: '性质测试的三个零件' },
      { type: 'p', text: '性质测试（Property-based testing，PBT）把「应该永远成立什么」写成性质，再用生成器产生大量输入，失败时用收缩把反例变小。三个零件缺一不可：<strong>性质</strong>决定检查什么，<strong>生成器</strong>决定可能采到什么分布，<strong>收缩</strong>决定失败后能不能得到容易定位的小输入。生成器只产出个位数时，<code>[10, 2]</code> 永远不会出现——换随机种子也没用。' },
      { type: 'code', lang: 'js', code: [
        'const sortNumeric = xs => [...xs].sort((a, b) => a - b);',
        'const isSorted = ys => ys.every((v, i) => i === 0 || ys[i - 1] <= v);',
        'const isPermutation = (xs, ys) => {',
        '  const a = [...xs].sort((x, y) => x - y);',
        '  const b = [...ys].sort((x, y) => x - y);',
        '  return a.length === b.length && a.every((v, i) => v === b[i]);',
        '};',
        '// 性质：isSorted(sortNumeric(xs)) && isPermutation(xs, sortNumeric(xs))'
      ].join('\n'), caption: '一条完整的排序性质：既要有序，也要是原列表的排列。' },
      { type: 'callout', tone: 'warn', title: '通过的范围不同', text: 'PBT 通过只说明已采样范围内没发现反例；模型检验通过只说明给定有限模型内所有可达状态都满足性质。两者都没有覆盖模型之外或生成器之外的输入，也不是对生产代码的证明。' }
    ],

    l3: [
      { type: 'h', text: '量词藏在「通过」两个字里' },
      { type: 'p', text: '测试报告常常省略量词。一次单元测试实际断言的是「这一组输入、这一次运行没有违反预期」；我们想要的通常是「对所有允许的输入，性质都成立」。有限穷举把输入范围限定在一个有限集合 D：把 D 全部走完，也只得到「D 中没有反例」，D 之外仍是空白。随机抽样更弱：它从不保证覆盖任何完整集合，只看生成器吐出哪些点。' },
      { type: 'quote', text: '程序测试可以用来表明缺陷的存在，但永远不能表明缺陷的不存在。', cite: 'Edsger W. Dijkstra · EWD249（1970）；转述于 The Humble Programmer（CACM, 1972）' },
      { type: 'p', text: '实验里的自动穷举只覆盖「长度为 3、每个位置取 1 / 2 / 10」的 3³ = 27 组输入。它能把默认 <code>sort()</code> 的缺陷揪出来，因为反例就在这个集合里；它不能说明修复后的排序在任意长度、任意数字上都正确。默认比较器先把元素转成字符串，再按 UTF-16 码元比较，所以 <code>[10, 2]</code> 默认得到 <code>[10, 2]</code>；传入 <code>(a, b) =&gt; a - b</code> 才按数值排序。' },
      { type: 'p', text: '要覆盖任意整数列表，可以把「结果有序且是输入的排列」写成全称命题，对算法本身做定理证明；也可以接受 PBT 属于采样。QuickCheck（ICFP 2000）把性质与随机生成带入主流；Hypothesis 文档把生成器与收缩作为基本构件。工具能检查的范围，取决于你的生成器、样本数和模型边界。' },
      { type: 'callout', tone: 'fact', title: '一个边界提醒', text: '有限穷举发现反例是有力的否证；没有发现反例只说明这个范围暂时干净。把「没找到」改写成「不存在」，是一种常见的越界。' }
    ],

    boundary: {
      checked: [
        '默认排序下，实验用真实的 JavaScript sort() 跑过你输入的列表，以及 1 / 2 / 10 三元组的全部 27 组输入。',
        '性质检查同时验证「按数值非降序」和「元素是原列表的排列」；切到数值比较后，同样 27 组输入全部通过。',
        '输出与反例来自浏览器当前运行的 JavaScript 引擎，不是预置答案。'
      ],
      unchecked: [
        '没有覆盖任意长度、任意数字的列表；27 组只是一个有限值域的穷举。',
        '没有验证输入校验、去重或稳定性等产品要求，也没有检查排序之外的其他代码。',
        '实验不调用模型检验器或定理证明器；修复版通过也不等于「任意输入都正确」。'
      ]
    },

    sources: [
      { label: 'Koen Claessen & John Hughes · QuickCheck（ICFP 2000）', url: 'https://www.cs.tufts.edu/~nr/cs257/archive/john-hughes/quick.pdf', note: '提出「性质 + 随机生成」的性质测试论文。' },
      { label: 'Hypothesis · Property-based testing docs', url: 'https://hypothesis.readthedocs.io/en/latest/', note: '策略生成器、性质与收缩的实践文档。' },
      { label: 'Edsger W. Dijkstra · The Humble Programmer（CACM 1972）', url: 'https://doi.org/10.1145/355604.361591', note: '逐字引语更早出于 EWD249（1970）；The Humble Programmer（CACM 1972）有同义转述。' },
      { label: 'Leslie Lamport · Specifying Systems', url: 'https://lamport.azurewebsites.net/tla/book.html', note: '后续 TLA+ 与模型检验部分的系统教材。' }
    ],

    lab: {
      name: '排序器盲区',
      brief: '输入几个数字，看 JavaScript 默认 sort() 的真实输出；切换数值比较，或自动穷举 1 / 2 / 10 的三元组。',
      mount(root, api) {
        const DEFAULT_INPUT = '3, 1, 2';
        let fixed = false;

        root.innerHTML = [
          '<div class="stack">',
          '  <div class="panel">',
          '    <label class="label" for="ch01-sort-input">数字列表（逗号分隔）</label>',
          '    <input type="text" id="ch01-sort-input" value="3, 1, 2" autocomplete="off" spellcheck="false" aria-describedby="ch01-input-hint">',
          '    <div class="actions">',
          '      <button type="button" class="btn" data-run>运行排序</button>',
          '      <button type="button" class="btn secondary" data-preset="digits">只测个位数</button>',
          '      <button type="button" class="btn secondary" data-preset="tens">加入 10</button>',
          '      <button type="button" class="btn secondary" data-fix aria-pressed="false">修复：使用数值比较</button>',
          '      <button type="button" class="btn ghost" data-reset>重置</button>',
          '    </div>',
          '    <p class="small" id="ch01-input-hint" style="margin:8px 0 0">直接调用浏览器里的 <code>Array.prototype.sort()</code>，不是预置答案。</p>',
          '  </div>',
          '  <div class="split">',
          '    <div class="panel">',
          '      <div class="label">实际输出</div>',
          '      <div class="equation" data-output aria-label="实际输出">—</div>',
          '      <div class="small" data-mode>比较方式：默认（先转成字符串）</div>',
          '    </div>',
          '    <div class="panel">',
          '      <div class="label">性质检查</div>',
          '      <p style="margin:8px 0 4px"><span class="status warm" data-verdict>等待运行</span></p>',
          '      <div class="small">性质：输出按数值非降序，且元素一个不少（是原列表的排列）。</div>',
          '    </div>',
          '  </div>',
          '  <div class="feedback" data-feedback role="status" aria-live="polite" aria-atomic="true"><strong>先运行一次</strong><span> 点「加入 10」再点「运行排序」，看看默认 sort() 会输出什么。</span></div>',
          '  <div class="panel">',
          '    <div class="label">自动穷举 · 1 / 2 / 10 的三元组</div>',
          '    <p class="small" style="margin:8px 0 0">枚举 3³ = 27 组输入（每个位置取 1、2 或 10），逐组调用真实 sort() 并检查同一条性质。</p>',
          '    <div class="actions">',
          '      <button type="button" class="btn secondary" data-sweep>自动穷举 27 组</button>',
          '    </div>',
          '    <div class="feedback" data-sweep-result role="status" aria-live="polite" aria-atomic="true"><strong>尚未穷举</strong><span> 当前比较方式下，这个小范围里有没有反例？</span></div>',
          '  </div>',
          '</div>'
        ].join('\n');

        const input = root.querySelector('#ch01-sort-input');
        const runBtn = root.querySelector('[data-run]');
        const presetBtns = Array.from(root.querySelectorAll('[data-preset]'));
        const fixBtn = root.querySelector('[data-fix]');
        const resetBtn = root.querySelector('[data-reset]');
        const sweepBtn = root.querySelector('[data-sweep]');
        const outputEl = root.querySelector('[data-output]');
        const modeEl = root.querySelector('[data-mode]');
        const verdictEl = root.querySelector('[data-verdict]');
        const feedbackEl = root.querySelector('[data-feedback]');
        const sweepEl = root.querySelector('[data-sweep-result]');

        function setFeedback(el, title, body, tone) {
          el.className = 'feedback' + (tone ? ` ${tone}` : '');
          const strong = document.createElement('strong');
          strong.textContent = title;
          const span = document.createElement('span');
          span.textContent = ` ${body}`;
          el.replaceChildren(strong, span);
        }

        function parseInput() {
          const raw = input.value.trim();
          if (!raw) return { ok: false, reason: '请输入至少一个数字，用逗号或空格分隔。' };
          const parts = raw.split(/[\s,，、;；]+/).filter(Boolean);
          if (parts.length > 80) return { ok: false, reason: '一次最多输入 80 个数字。' };
          const nums = parts.map(Number);
          if (nums.some((n) => !Number.isFinite(n))) {
            return { ok: false, reason: '请输入用逗号分隔的有限数字，例如 2, 10, 1。' };
          }
          return { ok: true, nums };
        }

        function sortedCopy(nums) {
          const copy = nums.slice();
          return fixed ? copy.sort((a, b) => a - b) : copy.sort();
        }

        function isNondecreasing(values) {
          for (let i = 1; i < values.length; i += 1) {
            if (!(values[i - 1] <= values[i])) return false;
          }
          return true;
        }

        function sameMultiset(a, b) {
          if (a.length !== b.length) return false;
          const sa = a.slice().sort((x, y) => x - y);
          const sb = b.slice().sort((x, y) => x - y);
          return sa.every((value, index) => value === sb[index]);
        }

        function updateModeLabel() {
          modeEl.textContent = fixed
            ? '比较方式：数值比较 (a, b) => a - b'
            : '比较方式：默认（先转成字符串）';
          fixBtn.setAttribute('aria-pressed', String(fixed));
        }

        function resetSweep() {
          setFeedback(sweepEl, '尚未穷举', '当前比较方式下，这个小范围里有没有反例？', '');
        }

        function showInvalid(reason) {
          outputEl.textContent = '—';
          verdictEl.textContent = '输入无效';
          verdictEl.className = 'status warm';
          setFeedback(feedbackEl, '输入无效', reason, 'warm');
        }

        function run() {
          const parsed = parseInput();
          if (!parsed.ok) {
            showInvalid(parsed.reason);
            return;
          }
          const actual = sortedCopy(parsed.nums);
          const ordered = isNondecreasing(actual);
          const complete = sameMultiset(parsed.nums, actual);
          const ok = ordered && complete;

          outputEl.textContent = `[${actual.join(', ')}]`;
          verdictEl.textContent = ok ? '符合性质' : '违反性质';
          verdictEl.className = `status ${ok ? 'good' : 'bad'}`;

          if (ok) {
            if (fixed) {
              setFeedback(feedbackEl, '修复后通过', `数值比较得到 [${actual.join(', ')}]，按数值非降序，元素也没有丢失。可以再切换输入或点「自动穷举 27 组」，看看有限范围里是否还有反例。`, 'good');
              api.complete();
            } else {
              setFeedback(feedbackEl, '这个样例碰巧通过', `默认 sort() 得到 [${actual.join(', ')}]，恰好符合数值顺序。默认比较器会把元素转成字符串；试试含 10 的输入，或点「自动穷举 27 组」。`, 'warm');
            }
            return;
          }

          let aside = '输出的元素与输入不一致';
          for (let i = 1; i < actual.length; i += 1) {
            if (actual[i - 1] > actual[i]) {
              aside = `第 ${i} 项 ${actual[i - 1]} 大于后一项 ${actual[i]}`;
              break;
            }
          }
          if (!ordered && !fixed) {
            aside += '。默认 sort() 会把元素转成字符串：按字符逐个比较时，「10」排在「2」前面。';
          } else if (!ordered) {
            aside += '。';
          } else {
            aside = '输出的元素与输入不一致。';
          }
          setFeedback(feedbackEl, '找到反例：不符合数值顺序', `输入 [${parsed.nums.join(', ')}] 得到 [${actual.join(', ')}]：${aside}`, 'bad');
          if (!fixed) api.complete();
        }

        function sweep() {
          const pool = [1, 2, 10];
          let total = 0;
          let failures = 0;
          let first = null;
          for (const a of pool) {
            for (const b of pool) {
              for (const c of pool) {
                total += 1;
                const nums = [a, b, c];
                const out = sortedCopy(nums);
                if (!isNondecreasing(out) || !sameMultiset(nums, out)) {
                  failures += 1;
                  if (!first) first = { nums, out };
                }
              }
            }
          }

          if (failures > 0) {
            setFeedback(sweepEl, `检查了 ${total} 组，找到 ${failures} 组反例`, `例如 [${first.nums.join(', ')}] → [${first.out.join(', ')}]。这 27 组已经足以否定「默认 sort() 对数字总是正确」；但发现反例不等于知道修复后的实现覆盖了全部输入。`, 'bad');
            if (!fixed) api.complete();
          } else {
            setFeedback(sweepEl, `检查了 ${total} 组，没有发现反例`, '在 1 / 2 / 10 的三元组里符合性质。这只说明这 27 组是干净的，不说明任意长度、任意数字都正确。', 'good');
            if (fixed) api.complete();
          }
        }

        runBtn.addEventListener('click', run);
        presetBtns.forEach((button) => {
          button.addEventListener('click', () => {
            input.value = button.dataset.preset === 'digits' ? '9, 5, 2' : '2, 10, 1';
            run();
          });
        });
        fixBtn.addEventListener('click', () => {
          fixed = !fixed;
          updateModeLabel();
          resetSweep();
          run();
        });
        resetBtn.addEventListener('click', () => {
          fixed = false;
          input.value = DEFAULT_INPUT;
          updateModeLabel();
          outputEl.textContent = '—';
          verdictEl.textContent = '等待运行';
          verdictEl.className = 'status warm';
          resetSweep();
          setFeedback(feedbackEl, '已重置', '数字列表回到 [3, 1, 2]。点「加入 10」再运行，或切换数值比较重新检查。', '');
        });
        sweepBtn.addEventListener('click', sweep);
        input.addEventListener('keydown', (event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            run();
          }
        });
      }
    }
  });
})();
