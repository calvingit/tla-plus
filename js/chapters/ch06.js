(() => {
  window.FM = window.FM || { chapters: [] };

  window.FM.chapters.push({
    id: 'ch06',
    order: 6,
    stage: '选择方法',
    nav: '两把尺子怎么选',
    title: 'TLA+ 和 Lean 4，各自在回答什么？',
    lede: '一个追问「是否存在违反性质的执行顺序」，一个追问「是否对所有合法输入都成立」。先看问题，再选工具。',
    conclusion: 'TLA+ 把并发与异常顺序写成状态机，让 TLC / Apalache 去找反例，或用 TLAPS 写分层证明；Lean 4 则为任意规模成立的命题构造证明项，交由内核检查。两者回答的是不同问题，而且都不能自动证明你的代码实现了需求。',
    story: '同一笔库存扣减，两位工程师起了争执。一位说：「问题出在 A 读取之后、提交之前，B 也把库存读走了。」另一位说：「我的扣减函数对任意 <code>x</code>、<code>y</code> 都满足 <code>y ≤ x ⇒ x − y ≥ 0</code>，这里根本没有错。」他们说的，是同一个问题吗？',

    predict: {
      question: '最担心的是两个支付请求以某种交错顺序执行，导致同一订单被扣两次款。应该先从哪里入手？',
      choices: [
        '先建模请求的交错与订单状态，用 TLA+ / TLC 找反例',
        '只要证明扣款函数对任意整数都满足减法性质就够了',
        '把并发 UI 的截图测试多加几百张'
      ],
      answer: 0,
      why: '竞态来自多个动作的交错；扣款函数的算术定理不涉及「谁先读、谁先写、哪次写入生效」。所以要先写清要排除的失败，再选工具。'
    },

    terms: [
      { term: '模型检验（Model Checking）', def: '在给定的有限模型和配置范围内系统地探索可达状态，寻找违反性质的状态或执行。' },
      { term: '反例轨迹（Counterexample Trace）', def: '从初始状态走到违规状态的一串动作；修复后可将它变成回归测试。' },
      { term: '定理证明（Theorem Proving）', def: '把命题形式化，按推理规则构造证明项，再交内核检查。Lean 4 属于这一类。' },
      { term: '轨迹验证（Trace Validation）', def: '把真实执行记录映射到模型，检查观察到的轨迹是否落在规约允许的范围内。' },
      { term: '基于模型的测试（MBT）', def: '从模型生成测试轨迹，在实际实现上执行并比较结果，用来发现模型与代码的分歧。' }
    ],

    l1: [
      { type: 'h', text: '两种问法' },
      { type: 'p', text: '同样一句「库存不能为负」，可以拆成两种问法。第一种问：是否存在某种执行顺序——A 读完、B 也读、随后两人分别提交——会让系统走到库存为负的状态？TLA+ 把系统写成由状态和动作组成的模型，TLC 这类模型检验器会系统地探索可达状态与交错；一旦发现问题，它就给出一条从初始状态走出来的反例轨迹。' },
      { type: 'p', text: '第二种问：对任意满足 <code>y ≤ x</code> 的整数，是否都有 <code>x − y</code> ≥ 0？这是全称命题，与具体是哪两个请求、按哪种顺序执行无关。Lean 4 把它写成一个类型，再检查该类型下的证明项。证明覆盖任意大的数字，但不会替你枚举线程交错。' },
      { type: 'p', text: '所以不必急着问「哪个更强」。先判断：你担心的失败出在事件顺序上，还是出在对所有输入的推理上？两者也可能同时存在——那就先让 TLA+ 找交错，再让 Lean 4 证核心性质，最后用测试把模型接回代码。' }
    ],

    l2: [
      { type: 'h', text: '一张表：两把尺子，验证对象各不相同' },
      { type: 'table', head: ['维度', 'TLA+（TLC / Apalache / TLAPS）', 'Lean 4'], rows: [
        ['核心问题', '是否存在某种交错或异常顺序，把系统带入违反性质的状态？', '这个全称命题是否对所有满足前提的输入都有证明？'],
        ['验证对象', '由状态变量、Init 与 Next 定义的状态机；并发与异常顺序可以直接表达。', '定义、依赖类型与数学命题；并发与状态机需另行建模。'],
        ['通过的含义', '在给定有限模型、配置和边界内，没有违反安全性的可达状态，或没有满足公平性的反例。', '在给定定义与声明的公理下，目标类型存在通过内核检查的证明项，且不含 sorry。'],
        ['自动化与代价', 'TLC 显式枚举；Apalache 用 SMT 做有界与归纳检查；TLAPS 写分层证明。状态多时可能爆炸。', '归纳证明能覆盖任意自然数、任意长度列表；自动化能力有限，常需人工分解目标。'],
        ['典型失败', '找到反例、状态爆炸、模型漏掉关键变量或假设。', '证明卡住、命题为假、sorry / 额外公理 / 定义与需求错位。']
      ] },
      { type: 'h', text: '同一笔转账，两种说法' },
      { type: 'p', text: 'Alice 有 70 元、Bob 有 30 元。两边都可以谈「转账后总额守恒」，区别在于一边把金额逐一放进初始状态，另一边把「任意金额」写进命题。' },
      { type: 'code', lang: 'tla+', code: "Init == alice = 70 /\\ bob = 30\nTransfer(amt) ==\n  /\\ amt \\in 1..100\n  /\\ amt <= alice\n  /\\ alice' = alice - amt\n  /\\ bob'   = bob + amt\nNext == \\E amt \\in 1..100 : Transfer(amt)\nSafety == alice >= 0 /\\ alice + bob = 100", caption: 'BankTransfer.tla 核心：金额被枚举进状态（v1 用 TLC 2026.12.16 校验）' },
      { type: 'code', lang: 'lean', code: "def transfer (src dst amount : Nat) : Nat × Nat :=\n  (src - amount, dst + amount)\n\ntheorem transfer_preserves_total\n    (src dst amount : Nat) (h : amount ≤ src) :\n    (transfer src dst amount).1 + (transfer src dst amount).2\n      = src + dst := by\n  simp [transfer]\n  omega", caption: 'BankTransfer.lean：对任意 Nat 的全称命题（v1 用 Lean 4.37.0 校验）' },
      { type: 'p', text: 'TLA+ 这一版在开发时由 TLC 探索：保留守卫时共 71 个可达状态、无违规；去掉守卫后，一步就能找到 <code>amt = 71</code> 的反例（alice = −1，bob = 101）。Lean 这一版先用 <code>simp [transfer]</code> 展开定义，再由 <code>omega</code> 借前提 <code>h</code> 闭合目标。前提不能省：取 src = 0、dst = 0、amount = 1，<code>Nat</code> 减法在 0 处截断，总额守恒便不成立。' },
      { type: 'callout', tone: 'warn', title: '共同边界', text: '两者验证的都是你写下的模型或命题。模型漏了变量、需求写错或代码偏离模型，工具都不会自动提醒。' }
    ],

    l3: [
      { type: 'h', text: '动作、时间与有限边界' },
      { type: 'p', text: 'TLA+ 把一次执行看作状态序列，用动作公式描述相邻状态之间的关系。安全性写成 <code>[]</code> 公式，活性写成 <code>&lt;&gt;</code> 公式；常见规约 <code>Spec == Init /\\ [][Next]_vars</code> 表示初态满足 Init，此后每一步要么执行 Next，要么保持 vars 不变。TLC 对固定配置做完整的有限探索，到达固定点后，它能给出的结论是「这个有限模型里没有反例」。一旦把具体数字换成未定参数，有限枚举便不再覆盖所有情况，此时需改用 Apalache 的归纳不变量或 TLAPS 的证明。' },
      { type: 'h', text: 'TLC、Apalache、TLAPS 的分工与限制' },
      { type: 'list', items: [
        '<strong>TLC</strong>：显式状态枚举。它在给定有限配置内检查安全性与活性，给出可达状态数和反例；状态爆炸是主要瓶颈。',
        '<strong>Apalache</strong>：把有界执行与（部分）归纳不变量翻译成 SMT 约束，对整数约束较多的规约可能更有效；它不是 TLC 的即插即用替代品，官方也将其描述为仍在发展的工具。',
        '<strong>TLAPS</strong>：分层证明系统，能对参数化的无限行为写证明；证明成本远高于跑一次模型检验。'
      ] },
      { type: 'p', text: 'Lean 4 走的是类型论路线：依赖类型、命题即类型（Curry–Howard），策略和自动化负责构造证明项，内核负责检查。定理 <code>transfer_preserves_total</code> 中的 <code>h : amount ≤ src</code> 是显式前提；<code>#print axioms</code> 能列出它用到的公理。策略和精化可能相当聪明，也难免有 bug，但它们交出的是内核按规则检查的项。' },
      { type: 'p', text: '两边都存在「看起来成功」的陷阱。TLC 的 PASS 只覆盖你给的配置，模型里少一个重试分支就可能漏掉问题；Lean 的 QED 只覆盖写下的定义与前提，命题本身与业务不符时，证明写得再漂亮也于事无补。工程上常见的组合是：TLA+ 找交错反例，Lean 4 证与参数规模无关的算术核心，再用基于模型的测试或轨迹验证检查实现是否遵守模型。' },
      { type: 'callout', tone: 'fact', title: '开发时的校验范围', text: 'v1 用 TLC 2026.12.16（完整版本号 2026.12.16.022133，即 v1.8.0 的滚动版 CalVer）校验了 Order.tla、AgentSave.tla、BankTransfer.tla 及故障变体，用 Lean 4.37.0 校验了 transfer_preserves_total 等教学定理。这些校验都在开发时完成，对象是教学片段与模型，既非网页实时运行，也不构成对生产系统的证明。' }
    ],

    boundary: {
      checked: [
        '四个场景的选择器会记录你为每个场景选择的路线，并解释该路线对应的是顺序问题、全称命题、直接测试还是模型与代码的对应关系。',
        '对比对象是 TLA+ 状态机（TLC / Apalache / TLAPS）与 Lean 4 证明助手；银行转账片段沿用 v1 记录的校验范围。',
        'v1 记录：带守卫的 BankTransfer.tla 经 TLC 探索 71 个可达状态、无违规；去掉守卫后一步即找到 amt = 71 的反例。'
      ],
      unchecked: [
        '不判断你的项目究竟该用哪种工具；场景题的「合理路线」只是教学建议，不构成自动化的架构决策。',
        '网页实验不运行 TLC、Apalache、TLAPS 或 Lean 内核，也不检查模型与真实代码是否一致。',
        '不涵盖 Alloy、SMT 求解器等其他方法的完整选型。'
      ]
    },

    sources: [
      { label: 'Leslie Lamport · Specifying Systems', url: 'https://lamport.azurewebsites.net/tla/book.html', note: 'TLA+ 系统教材，讲解状态机、动作、时序逻辑、公平性与证明。' },
      { label: 'Leslie Lamport · TLA+ Tools（TLC / Apalache / TLAPS）', url: 'https://lamport.azurewebsites.net/tla/tools.html', note: '官方工具说明：TLC 做显式状态模型检验；Apalache 用 SMT 做有界与不变量检查；TLAPS 是分层证明系统。' },
      { label: 'Theorem Proving in Lean 4 · Avigad、de Moura、Kong、Ullrich', url: 'https://lean-lang.org/theorem_proving_in_lean4/', note: 'Lean 4 官方教程；依赖类型、命题即类型、策略与公理等概念的主要参考。' },
      { label: 'Hillel Wayne · Learn TLA+', url: 'https://learntla.com/', note: '面向工程师的 TLA+ 实践材料，涵盖建模模式与如何寻找有效的小模型。' }
    ],

    lab: {
      name: '验证路线选择器',
      brief: '四个场景，四道单选题。为每个场景选出你认为最合适的验证路线，提交后立刻看到解释；四个场景各作答一次即可完成。',
      mount(root, api) {
        const SCENARIOS = [
          {
            name: '并发扣款',
            question: '两个支付请求同时修改同一订单，担心重复扣款。',
            answer: 0,
            notes: [
              '对：把两个请求的读取、提交与订单状态写进模型，让 TLC 探索所有可达状态，看重复扣款是否可达；然后修正设计，并把反例变成回归测试。',
              'Lean 4 能证明扣款函数的算术性质，却不会自动枚举两个请求的交错；竞态风险得先靠状态机或并发测试暴露出来。',
              'UI 测试能覆盖你写下的顺序，但很难穷举并发交错；重复扣款的根因通常就藏在顺序里。',
              '轨迹验证需要先有模型，并拿到真实执行日志；设计阶段尚无实现可供对照时，直接用 TLA+ 找错序更省事。'
            ]
          },
          {
            name: '任意整数性质',
            question: '希望证明一个整数算法对所有满足前提的输入都符合数学性质。',
            answer: 1,
            notes: [
              'TLC 枚举的是有限配置，「对所有整数」的全称命题不是它的强项。',
              '对：把算法、输入域和前提写成定义与定理，用策略构造证明项，交给 Lean 内核检查；覆盖范围不受规模限制。',
              '样例测试只能说明试过的输入都成立，替代不了针对任意整数的全称证明。',
              'MBT 和轨迹验证检查的都是具体执行，而非对任意输入成立的数学性质。'
            ]
          },
          {
            name: '改按钮间距',
            question: '修改了页面按钮的间距，想检查布局是否符合设计稿。',
            answer: 2,
            notes: [
              '为按钮间距建状态机、跑模型检验，成本远高于直接观察页面。',
              '要用 Lean 证明布局，得先把渲染与设计稿形式化；对付这类静态样式问题并不划算。',
              '对：截图比对或端到端测试可以直接查看真实渲染。先弄清风险在哪儿，再决定是否值得引入形式化方法。',
              '这里既没有模型，也没有可对照的轨迹，为布局做轨迹验证属于过度设计。'
            ]
          },
          {
            name: '模型与代码不一致',
            question: '已经有库存模型，希望发现生产代码里的行为和模型不一致。',
            answer: 3,
            notes: [
              '重跑 TLC 只能检查模型本身，发现不了代码是否已经偏离模型。',
              '再证一条定理，证明对象依然是你写的 Lean 定义，而不是「线上代码与模型一致」。',
              '普通测试只检查断言覆盖到的行为；要系统地检查一致性，得从模型生成测试，或回放实际轨迹。',
              '对：用基于模型的测试生成轨迹，或把真实执行日志回放进规约；模型拒绝某一步时，再判断是代码漂移，还是模型漏了新规则。'
            ]
          }
        ];
        const OPTIONS = [
          'TLA+ / TLC：建模请求交错与状态',
          'Lean 4：证明任意输入的全称命题',
          '直接测试：截图、手动检查或 E2E',
          '轨迹验证 / MBT：对照模型与真实执行'
        ];
        const state = { current: 0, answers: [null, null, null, null], completed: false };

        root.innerHTML = `
          <div class="stack">
            <p class="small">先判断每个场景的验证对象，再看解释。四个场景各作答一次即可完成。</p>
            <div class="actions" data-scenario-nav></div>
            <div class="scene" data-scene></div>
            <div class="actions">
              <button type="button" class="btn secondary" data-prev>← 上一个场景</button>
              <button type="button" class="btn secondary" data-next>下一个场景 →</button>
              <button type="button" class="btn ghost" data-reset>重置作答</button>
              <span class="small" data-progress></span>
            </div>
            <p class="small" data-summary hidden>四个场景都已作答。同一个需求可能同时需要多条验证路线，所以要先问清要排除的失败，再选工具。</p>
          </div>
        `;

        const nav = root.querySelector('[data-scenario-nav]');
        const scene = root.querySelector('[data-scene]');
        const progress = root.querySelector('[data-progress]');
        const summary = root.querySelector('[data-summary]');
        const prevBtn = root.querySelector('[data-prev]');
        const nextBtn = root.querySelector('[data-next]');

        nav.innerHTML = SCENARIOS.map((scenario, i) =>
          `<button type="button" class="btn secondary" data-scenario="${i}" aria-pressed="false"><span data-nav-label>${i + 1} · ${scenario.name}</span></button>`
        ).join('');
        const navButtons = Array.from(nav.querySelectorAll('[data-scenario]'));

        function syncNav() {
          const answered = state.answers.filter((answer) => answer !== null).length;
          navButtons.forEach((btn, i) => {
            btn.setAttribute('aria-pressed', String(i === state.current));
            btn.querySelector('[data-nav-label]').textContent = `${i + 1} · ${SCENARIOS[i].name}${state.answers[i] !== null ? ' ✓' : ''}`;
          });
          progress.textContent = `已作答 ${answered} / 4`;
          prevBtn.disabled = state.current === 0;
          nextBtn.disabled = state.current === SCENARIOS.length - 1;
          summary.hidden = answered !== 4;
        }

        function renderFeedback() {
          const box = scene.querySelector('[data-feedback]');
          if (!box) return;
          const scenario = SCENARIOS[state.current];
          const selected = state.answers[state.current];
          if (selected === null) {
            box.className = 'feedback';
            box.innerHTML = '还没作答。先判断一下：这里的失败主要来自事件顺序、对任意输入的推理，还是真实实现的偏差？';
            return;
          }
          const ok = selected === scenario.answer;
          box.className = `feedback ${ok ? 'good' : 'warm'}`;
          const correct = `最直接的路线：${'ABCD'[scenario.answer]} · ${OPTIONS[scenario.answer]}。`;
          box.innerHTML = `<strong>${ok ? '路线合适' : '换一种路线更直接'}</strong>${scenario.notes[selected]}${ok ? '' : `<br><span class="small">${correct}</span>`}`;
        }

        function renderScene() {
          const scenario = SCENARIOS[state.current];
          const selected = state.answers[state.current];
          scene.innerHTML = `
            <div class="label">场景 ${state.current + 1} / 4 · ${scenario.name}</div>
            <h3 style="margin:8px 0 4px;font-size:19px;line-height:1.5">${scenario.question}</h3>
            <p class="small">请选出你认为最合适的验证路线。</p>
            <div class="choices">
              ${OPTIONS.map((label, i) => `<button type="button" class="choice" data-choice="${i}" aria-pressed="${selected === i}"><span class="letter">${'ABCD'[i]}</span><span>${label}</span></button>`).join('')}
            </div>
            <div class="feedback" data-feedback role="status" aria-live="polite"></div>
          `;
          renderFeedback();
        }

        function choose(index) {
          state.answers[state.current] = index;
          scene.querySelectorAll('[data-choice]').forEach((btn, i) => {
            btn.setAttribute('aria-pressed', String(i === index));
          });
          renderFeedback();
          syncNav();
          if (!state.completed && state.answers.every((answer) => answer !== null)) {
            state.completed = true;
            api.complete();
            api.announce('四个场景都已作答，验证路线选择器实验完成。');
          }
        }

        function go(index) {
          if (index < 0 || index >= SCENARIOS.length) return;
          state.current = index;
          renderScene();
          syncNav();
        }

        root.addEventListener('click', (event) => {
          const btn = event.target.closest ? event.target.closest('button') : null;
          if (!btn || !root.contains(btn)) return;
          if (btn.hasAttribute('data-choice')) {
            choose(Number(btn.dataset.choice));
          } else if (btn.hasAttribute('data-scenario')) {
            go(Number(btn.dataset.scenario));
          } else if (btn.hasAttribute('data-prev')) {
            go(state.current - 1);
          } else if (btn.hasAttribute('data-next')) {
            go(state.current + 1);
          } else if (btn.hasAttribute('data-reset')) {
            state.current = 0;
            state.answers = [null, null, null, null];
            state.completed = false;
            renderScene();
            syncNav();
            api.announce('已重新开始：四个场景的作答均已清空。');
          }
        });

        renderScene();
        syncNav();
      }
    }
  });
})();
