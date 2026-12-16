(() => {
  window.FM = window.FM || { chapters: [] };

  window.FM.chapters.push({
    id: 'ch04',
    order: 4,
    stage: '理解时间',
    nav: '没出错，就算正常吗？',
    title: '没出错，就代表它正常吗？',
    lede: '一份始终没扣错库存、却永远停在「处理中」的订单：没有出错，不等于正常工作。',
    conclusion: '安全性说「坏事永不发生」，活性说「好事最终发生」。一直等待的轨迹安全却从不完成；最终完成的轨迹只是存在性见证；超卖轨迹说明活性成立也补不了安全性的洞。公平性会排除一部分「一直能提交却不提交」的行为。',
    story: '监控里，支付订单的库存从没变成负数，也没有异常日志。可用户刷新半小时后，看到的仍是「处理中」。如果验收标准只有「不要超卖」，这个系统可以拿满分；它缺的是另一类保证：事情最终会发生。',

    predict: {
      question: '下面哪一条需求，只看某一个有限时刻的状态快照无法判定？',
      choices: [
        '库存永远不会小于 0',
        '已受理的订单最终会完成',
        '两位顾客不会同时处于「已提交」状态',
        '订单金额不会超过 100 元'
      ],
      answer: 1,
      why: '「不会小于 0」之类的性质是安全性：一个坏状态就能证伪。「最终完成」是活性：要看整条无限行为里是否真的会出现完成状态，有限前缀里的「还没完成」不能证伪它。'
    },

    terms: [
      { term: '安全性（Safety）', def: '要求坏事永不发生：每个可达状态都满足谓词，一个坏状态就能证伪。' },
      { term: '活性（Liveness）', def: '要求好事最终发生：在整条无限行为上求值，有限前缀里「还没发生」不能证伪。' },
      { term: '公平性（Fairness）', def: '对调度的假设，排除「一直可执行却永远不做」的无限行为；常见有 WF 与 SF。' },
      { term: 'lasso 轨迹', def: '用有限前缀加「末态无限重复」表示的无限行为。' },
      { term: '可达性见证（Witness）', def: '一条从初始状态走到好状态的路径；它证明「存在」，不证明「所有」。' }
    ],

    l1: [
      { type: 'p', text: '实验里的 <code>↻</code> 很关键：它不是「先看五步」，而是明确约定末态会一直重复。安全性只检查每个时刻：到达 <code>t2</code> 时库存已经变成 −1，超卖轨迹立刻失败。活性检查「已受理订单最终离开处理中」：一直等待的轨迹安全，却永远停在处理中，所以活性不成立；最终完成与超卖都离开了处理中，活性成立，后者的问题在库存已经为负。' },
      { type: 'p', text: '最终完成的轨迹同时通过两项，但它只是可达性见证——存在一条路能走通。要论证所有合理调度都会完成，还得排除「明明能提交却永远不提交」的行为；公平性 <code>WF(Commit)</code> 就排除了这条一直等待的轨迹。注意它并不证明别的轨迹也会完成。' }
    ],

    l2: [
      { type: 'h', text: '从状态到无限行为' },
      { type: 'p', text: '设 <code>P</code> 是状态谓词，<code>Q</code> 是目标。安全性写成 <code>[]P</code>（每一步都成立），活性写成 <code>&lt;&gt;Q</code>（某一时刻终于成立），响应性写成 <code>[](P =&gt; &lt;&gt;Q)</code>（每次触发都最终得到回应）。TLA+ 以无限行为 <code>s0 → s1 → …</code> 为求值单位，<code>[]</code> 与 <code>&lt;&gt;</code> 都在整条行为上定义；只看有限前缀无法判定「最终」。' },
      {
        type: 'code',
        lang: 'tla+',
        caption: '时序性质与公平性的常见写法（示意，未运行）',
        code: String.raw`Safety == [](stock >= 0)
Liveness == <>(phase = "done")
Response == [](accepted => <>(phase = "done"))
Fairness == WF_vars(Commit)
Spec == Init /\ [][Next]_vars /\ Fairness`
      },
      { type: 'h', text: '公平性：WF 与 SF' },
      {
        type: 'list',
        items: [
          '<strong>弱公平性（Weak Fairness，WF）</strong>：如果动作 A 从某一时刻起持续可执行，它在之后必须无限多次发生。',
          '<strong>强公平性（Strong Fairness，SF）</strong>：如果 A 在无限行为中无限多次可执行，它必须无限多次发生，即使中间有时不能执行。'
        ]
      },
      { type: 'p', text: '<code>WF(Commit)</code> 排除「Commit 从某刻起持续可执行却永远不发生」的等待轨迹；SF 还会排除「反复可执行、反复被跳过」的轨迹。公平性是对允许行为的限制，不是概率保证。如果 Commit 发生了却因缺少守卫导致超卖，再公平也救不了安全性。' },
      { type: 'callout', tone: 'fact', title: 'TLC 的活性检查需要公平性', text: 'TLC 能检查安全性与活性，但活性检查需要把时序性质和公平性一起交给它，也受状态规模限制。存在一条好路径不是「所有公平行为都完成」的证明。' },
      { type: 'callout', tone: 'experience', title: '常见的轻量做法：Witness 折中', text: '工程上常用更便宜的折中：先用 Witness 检查关键好状态可达，再在必要时做带公平性的完整检查。v1 把这种习惯归于 Quint 社区的讨论，它不是工具强制的规则。' },
      { type: 'p', text: 'Witness 的写法是反着来：把「永远到不了 Good」（<code>[] ~ReachedGood</code>）当不变量交给模型检验器；反例的终点就是一条到达 Good 的路径。它证明可达性（存在一条路），不证明每条公平行为都会到达。' }
    ],

    l3: [
      { type: 'h', text: '形式化细节：公式在无限行为上求值' },
      { type: 'p', text: '在 TLA+ 里，行为是无限状态序列；<code>[]F</code> 表示 F 在每个后缀成立，<code>&lt;&gt;F</code> 表示 F 在某个后缀成立，两者对偶：<code>&lt;&gt;F == ~[]~F</code>。响应性 <code>[](P =&gt; &lt;&gt;Q)</code> 允许 Q 任意晚发生，只要不是永远不发生——这正是有限前缀无法证伪它的原因。本章的 lasso 用有限前缀加末态重复，紧凑描述一条具体无限行为。' },
      { type: 'p', text: '公平性有两个标准定义。记 <code>&lt;&lt;A&gt;&gt;_v</code> 为「A 发生且变量 v 确实改变」，则：' },
      {
        type: 'code',
        lang: 'tla+',
        caption: 'Weak / strong fairness 的 TLA+ 标准形式',
        code: String.raw`WF_v(A) == <>[](ENABLED <<A>>_v) => []<><<A>>_v
SF_v(A) == []<>(ENABLED <<A>>_v) => []<><<A>>_v`
      },
      { type: 'p', text: '前者说持续可执行就必须无限多次发生，后者说无限多次可执行就必须无限多次发生；SF 强于 WF。Witness 只证明有一条路径到 Good，没有排除另一条无限等待的轨迹。要断言「所有公平行为最终完成」，检查的是 <code>Fairness /\\ Spec =&gt; &lt;&gt;Q</code> 这个全称命题；TLC 能做带公平性的检查，但只覆盖给定模型、配置与状态空间。' },
      { type: 'p', text: '别把 <code>[]&lt;&gt;Q</code> 和 <code>&lt;&gt;[]Q</code> 混为一谈：前者说 Q 无限多次成立，后者说从某刻起永远成立。要表达「每个请求各自得到回应」，得把请求放进状态、按标识符建模。' },
      { type: 'callout', tone: 'fact', title: '出处与边界', text: '行为、时序公式与 WF/SF 的定义见 Leslie Lamport《Specifying Systems》；TLC 的能力范围见 TLA+ Tools 页面；Witness 的讨论线索来自 v1 整理的 Quint 资料。本页实验只对三条预置 lasso 逐条求值，是教学模拟，不是 TLC / TLAPS 的实时结果。' }
    ],

    boundary: {
      checked: [
        '三条教学 lasso 轨迹上，逐条给出了安全性（库存 ≥ 0）与活性（最终离开「处理中」）的判定；超卖轨迹在 t2 到达库存 −1。',
        '一直等待的轨迹不满足 WF(Commit)（在尾部，Commit 持续可执行却未发生）；开启公平性视角后它被排除，不再作为活性反例。',
        '在这三条轨迹里，「最终完成」同时满足安全性、活性与 WF(Commit)。'
      ],
      unchecked: [
        '没有穷举所有允许的无限行为；「有一条完成轨迹」不证明所有公平行为最终完成。',
        '不检查真实系统的调度器是否公平，也不调用 TLC 或 TLAPS 做活性检查；公平性判定是简化教学规则。',
        '不覆盖请求失败、超时重试、消息乱序等更复杂的行为。'
      ]
    },

    sources: [
      { label: 'Leslie Lamport · Specifying Systems', url: 'https://lamport.azurewebsites.net/tla/book.html', note: '行为、时序公式、WF/SF 与公平性的经典教材，作者主页提供免费电子版。' },
      { label: 'Leslie Lamport · TLA+ Tools（TLC / Apalache / TLAPS）', url: 'https://lamport.azurewebsites.net/tla/tools.html', note: '官方工具说明：TLC 是显式状态模型检验器，可检查安全性与活性。' },
      { label: 'Quint Docs · Checking Properties', url: 'https://quint.sh/docs/checking-properties', note: 'Quint 官方文档对性质检查的说明；v1 用它作为 Witness 工程习惯的参考线索。' }
    ],

    lab: {
      name: '三条无限轨迹',
      brief: '在「一直等待」「最终完成」「超卖」之间切换，逐条求值安全性与活性，再打开公平性视角看等待轨迹是否被排除。',
      mount(root, api) {
        const TRACES = {
          wait: {
            label: '一直等待',
            tokens: [
              { text: '已提交（库存 1）', cls: 'active' },
              { text: '处理中（库存 1）', cls: '' }
            ],
            loopFrom: 1,
            safety: { cls: 'good', label: '满足（此轨迹）', note: '所有时刻库存都 ≥ 0，没有超卖。' },
            liveness: { cls: 'bad', label: '违反（此轨迹）', note: '尾部一直停在处理中，从未离开。' },
            fair: false,
            fairNote: '从 t1 起 Commit 持续可执行，却永远没有发生：不满足 WF(Commit)。'
          },
          finish: {
            label: '最终完成',
            tokens: [
              { text: '已提交（库存 1）', cls: 'active' },
              { text: '处理中（库存 1）', cls: '' },
              { text: '完成（库存 0）', cls: 'good' }
            ],
            loopFrom: 2,
            safety: { cls: 'good', label: '满足（此轨迹）', note: '最终库存为 0，全程没有低于 0。' },
            liveness: { cls: 'good', label: '满足（此轨迹）', note: '在第 2 步离开处理中并完成。' },
            fair: true,
            fairNote: 'Commit 已在第 2 步发生，之后没有待处理请求。'
          },
          bad: {
            label: '超卖',
            tokens: [
              { text: '已提交（库存 1）', cls: 'active' },
              { text: '处理中（库存 1）', cls: '' },
              { text: '超卖（库存 −1）', cls: 'bad' }
            ],
            loopFrom: 2,
            safety: { cls: 'bad', label: '违反（此轨迹）', note: '第 2 步后库存是 −1，并一直停留。' },
            liveness: { cls: 'good', label: '满足（此轨迹）', note: '第 2 步离开了处理中；按本页定义活性成立，但安全性已经违反。' },
            fair: true,
            fairNote: 'Commit 发生了（甚至重复发生）；公平性不能阻止超卖。'
          }
        };

        let current = 'wait';
        let fairView = false;
        const seen = new Set(['wait']);
        let completed = false;

        root.innerHTML = `
          <div class="actions" role="group" aria-label="选择一条无限轨迹">
            <button type="button" class="btn secondary" data-trace="wait" aria-pressed="true">一直等待</button>
            <button type="button" class="btn secondary" data-trace="finish" aria-pressed="false">最终完成</button>
            <button type="button" class="btn secondary" data-trace="bad" aria-pressed="false">超卖</button>
          </div>
          <div class="actions">
            <button type="button" class="btn secondary" data-fair aria-pressed="false">公平性视角（WF(Commit)）：关</button>
            <button type="button" class="btn ghost" data-act="reset">重置</button>
          </div>
          <div class="scene" style="margin-top:14px">
            <div class="label" data-title>当前轨迹：一直等待</div>
            <div data-timeline></div>
            <p class="small">末态后面的 <span aria-hidden="true">↻</span> 表示它会无限重复（末态文字也写明循环）。安全性、活性都在这条完整无限行为上求值，不是只看前几步。</p>
            <div data-verdicts style="margin-top:14px"></div>
          </div>
          <div data-feedback role="status" aria-live="polite"></div>
          <p class="small" data-seen>已看过 1 / 3 条轨迹。</p>
          <p class="small">教学模拟：只对三条预置 lasso 轨迹逐条求值，判定采用简化的 WF(Commit) 规则；这不是 TLC 或 TLAPS 的实时活性检查，也没有穷举其他无限行为。</p>
        `;

        function timelineHTML(t) {
          let inner = '';
          t.tokens.forEach((token, i) => {
            if (i > 0) inner += '<span class="arr" aria-hidden="true">→</span>';
            inner += `<span class="token ${token.cls}">t${i} · ${token.text}</span>`;
          });
          inner += '<span class="arr" aria-hidden="true">↻</span>';
          inner += `<span class="token">t${t.loopFrom} 起无限重复</span>`;
          const spoken = t.tokens.map((token, i) => `t${i} ${token.text}`).join('，') + `，之后 t${t.loopFrom} 无限重复`;
          return `<div class="timeline" role="group" aria-label="无限行为：${spoken}">${inner}</div>`;
        }

        function fairnessVerdict(t) {
          if (!fairView) {
            return { cls: '', label: '未假设', note: '公平性视角关闭：只按轨迹本身求值。点上面的按钮启用 WF(Commit)。' };
          }
          if (t.fair) {
            return { cls: 'good', label: '满足 WF(Commit)', note: t.fairNote };
          }
          return { cls: 'bad', label: '违反 WF(Commit)', note: t.fairNote };
        }

        function livenessVerdict(t) {
          if (fairView && !t.fair) {
            return { cls: 'warm', label: '被公平性排除', note: '轨迹本身没有完成，但它违反 WF(Commit)，在公平性假设下不能作为活性反例。' };
          }
          return t.liveness;
        }

        function feedbackInfo() {
          if (current === 'wait') {
            if (fairView) {
              return { tone: 'warm', title: '公平性排除了这条等待轨迹', text: 'WF(Commit) 不成立：Commit 从 t1 起持续可执行，却从未发生。因此它不能充当活性反例。但排除它并不证明「所有公平行为都会完成」，还要检查其他轨迹。' };
            }
            return { tone: 'warm', title: '安全，但活性违反', text: '库存始终是 1，没有超卖；可订单永远停在处理中。它说明「没出错」不等于「会完成」。若你觉得调度器不会让一件持续可做的事永远不做，打开公平性视角看看。' };
          }
          if (current === 'finish') {
            return {
              tone: 'good',
              title: '安全 + 活性（仅此轨迹）',
              text: fairView
                ? '这条轨迹安全、完成，也满足 WF(Commit)。它是一个可达性见证：存在一条好路径；不能据此断言所有公平行为都会完成。'
                : '这条轨迹安全、也会完成。它是一个可达性见证：存在一条路能走到完成；并不能说明所有允许的轨迹都会完成。'
            };
          }
          if (fairView) {
            return { tone: 'bad', title: '安全性违反，公平性救不了', text: '它满足 WF(Commit)：Commit 确实发生了。但库存变成了 −1。公平性只限制哪些行为可被讨论，不替你检查每个状态是否安全。' };
          }
          return { tone: 'bad', title: '安全性违反', text: '到达 t2 时库存已变成 −1。这条轨迹其实在第 2 步就离开了处理中，所以活性按本页定义成立——但一个安全漏洞已经足以否定整个系统。' };
        }

        function render() {
          const t = TRACES[current];
          root.querySelectorAll('[data-trace]').forEach((btn) => {
            btn.setAttribute('aria-pressed', btn.dataset.trace === current ? 'true' : 'false');
          });
          const fairBtn = root.querySelector('[data-fair]');
          fairBtn.setAttribute('aria-pressed', fairView ? 'true' : 'false');
          fairBtn.textContent = `公平性视角（WF(Commit)）：${fairView ? '开' : '关'}`;
          root.querySelector('[data-title]').textContent = `当前轨迹：${t.label}`;
          root.querySelector('[data-timeline]').innerHTML = timelineHTML(t);

          const live = livenessVerdict(t);
          const fair = fairnessVerdict(t);
          root.querySelector('[data-verdicts]').innerHTML = `
            <div class="grid2">
              <div class="panel">
                <div class="label">安全性 · 库存永不为负</div>
                <p><span class="status ${t.safety.cls}">${t.safety.label}</span></p>
                <p class="small">${t.safety.note}</p>
              </div>
              <div class="panel">
                <div class="label">活性 · 已受理订单最终离开「处理中」</div>
                <p><span class="status ${live.cls}">${live.label}</span></p>
                <p class="small">${live.note}</p>
              </div>
            </div>
            <div class="panel" style="margin-top:12px">
              <div class="label">公平性 · WF(Commit)</div>
              <p><span class="status ${fair.cls}">${fair.label}</span></p>
              <p class="small">${fair.note}</p>
            </div>`;

          const fb = feedbackInfo();
          root.querySelector('[data-feedback]').innerHTML = `<div class="feedback ${fb.tone}"><strong>${fb.title}</strong><span>${fb.text}</span></div>`;
          root.querySelector('[data-seen]').textContent = `已看过 ${seen.size} / 3 条轨迹。三条都切换过之后，实验记为完成。`;
        }

        function switchTrace(key) {
          if (!TRACES[key] || key === current) return;
          current = key;
          seen.add(key);
          render();
          if (seen.size >= 3 && !completed) {
            completed = true;
            api.complete();
          }
        }

        function onClick(event) {
          const button = event.target.closest ? event.target.closest('button') : null;
          if (!button || !root.contains(button)) return;
          if (button.dataset.trace) {
            switchTrace(button.dataset.trace);
            return;
          }
          if (button.hasAttribute('data-fair')) {
            fairView = !fairView;
            render();
            return;
          }
          if (button.dataset.act === 'reset') {
            current = 'wait';
            fairView = false;
            seen.clear();
            seen.add('wait');
            render();
          }
        }

        root.addEventListener('click', onClick);
        api.onCleanup(() => root.removeEventListener('click', onClick));
        render();
      }
    }
  });
})();
