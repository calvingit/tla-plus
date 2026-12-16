(() => {
  window.FM = window.FM || { chapters: [] };

  window.FM.chapters.push({
    id: 'ch05',
    order: 5,
    stage: '数学证明',
    nav: '试一万次不如证明',
    title: '试一万个数字，不如一个证明？',
    lede: '从一道库存算术题说起：样例只是若干个点，证明才覆盖所有满足前提的输入。',
    conclusion: '测试只能说明试过的数字都对。Lean 4 把「对任意满足前提的输入成立」写成一个带类型的证明项，交给内核检查；它保证的是写下的命题与前提，而不是需求本身，也不自动覆盖真实代码。',
    story: '仓库里有 <code>x</code> 件库存，一笔订单要买走 <code>y</code> 件，约定购买量不得超过现有库存。工程师写了一个脚本，随机试了 10 万组 <code>(x, y)</code>，全部通过。下周库存可能达到 100 万——这个数量不在脚本试过的范围里。你凭什么相信「扣完不会小于零」仍然成立？',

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
      { type: 'h', text: '滑杆没有试遍，为什么也算数？' },
      { type: 'p', text: '在这个实验里，只要前提 <code>y ≤ x</code> 成立，无论把两条滑杆拖到什么位置，<code>x − y</code> 都 ≥ 0。你并没有试遍 0 到 30 的所有组合，做的其实是三步推导：从 <code>y ≤ x</code> 出发，两边同时减去 <code>y</code>，得到 <code>0 ≤ x − y</code>。滑杆只是用来挑一个具体例子，推导面对的却是符号 <code>x</code>、<code>y</code>，对任意整数都成立。' },
      { type: 'p', text: '这就是证明与测试的差别。测试给你一批具体的点；证明用符号代表任意输入，只要输入满足前提，结论就成立。所以滑杆范围只有 0 到 30 的实验，也能支撑一句对任意整数都成立的话。' },
      { type: 'p', text: 'Lean 4 把这样的推导变成机器能检查的对象：命题是类型，证明是这种类型里的一个程序项。你写下目标，用 <code>intro</code>、<code>omega</code> 这类策略构造证明项；最后由一个小型内核按类型规则判断它是否属于目标类型。通过检查，你得到的不是「我试过很多次」，而是「存在一个符合规则的证明项」。' },
      { type: 'callout', tone: 'sim', title: '实验与内核的分工', text: '滑杆上的数值是真实整数运算；三步推导和策略选择是教学模拟，页面不调用 Lean 内核。' }
    ],

    l2: [
      { type: 'h', text: '证明状态：上下文里的假设，以及下一行的目标' },
      { type: 'p', text: '在 Lean 的 <code>by</code> 块里，你始终面对一个证明状态：上面是上下文中的假设，下面是 ⊢ 后面的目标。假设 <code>h : y ≤ x</code> 读作「已知 y ≤ x」。策略改变的就是这个状态：<code>intro</code> 把蕴含的前提搬进上下文；<code>apply</code> 把当前目标与某个引理的结论对齐，留下新的子目标；<code>exact</code> 给出类型正好匹配的证明项；<code>omega</code> 处理线性整数算术。策略脚本最终产出内核能读的证明项。在这个例子里，<code>omega</code> 可以直接用上下文里的 <code>h</code> 闭合目标；滑杆旁的三步推导，则是同一结论面向读者展开的数学推导。' },
      { type: 'code', lang: 'lean', code: 'theorem stock_nonnegative (x y : Int)\n    (h : y ≤ x) : 0 ≤ x - y := by\n  omega', caption: '教学片段：显式前提 h : y ≤ x，目标 0 ≤ x − y' },
      { type: 'p', text: '为什么用 <code>Int</code> 而不是 <code>Nat</code>？<code>Nat</code> 的减法在 0 处截断；若改用 <code>Nat</code> 并去掉前提 <code>y ≤ x</code>，「<code>x − y ≥ 0</code>」几乎自动成立，也就不再表达「扣减后不为负」。这里用 <code>Int</code> 做数学整数减法，并把 <code>y ≤ x</code> 写成显式前提，才谈得上真正的证明义务。' },
      { type: 'p', text: '证明的可信度同样可以检查。<code>#print axioms stock_nonnegative</code> 会列出声明用到的公理。<code>sorry</code> 会让 Lean 发出警告并引入 <code>sorryAx</code>——文件能编译，不等于已经证明；自己加的 <code>axiom</code> 也一样，让结论变成「在这些假设下成立」。在验证产物中，应把 <code>sorry</code> 和新增公理当作阻断项，由 CI 拦截。' },
      { type: 'code', lang: 'lean', code: "theorem todo (p : Prop) : p := by\n  sorry\n\n#print axioms todo\n-- warning: declaration uses 'sorry'\n-- 'todo' depends on axioms: [sorryAx]", caption: 'sorry 示例（v1 开发时用 Lean 4.37.0 按预期得到警告与 sorryAx）' },
      { type: 'p', text: '所以「内核通过」的含义相当精确：存在一个符合类型规则的证明项，其类型就是那个命题，并且只依赖列出的公理。它不检查你的前提是否真实、命题是否符合需求，也不检查这个函数与你线上服务的关系。要把证明接进工程，至少要做三件事：写清前提与输入域；在 CI 里拒绝 <code>sorry</code>、审查新增公理；用测试、基于模型的测试或精化论证，把定义和真实实现接起来。' }
    ],

    l3: [
      { type: 'h', text: 'Curry–Howard 与依赖类型' },
      { type: 'p', text: '逻辑与计算的这种对应，就是 Curry–Howard 对应：命题 <code>P</code> 对应类型 <code>P</code>，<code>P</code> 的证明对应这个类型的一个程序项；<code>P → Q</code> 对应函数类型，<code>∧</code> 对应积类型，<code>∨</code> 对应和类型，<code>∀</code> 对应依赖函数类型。于是「证明 q」变成「构造类型为 Q 的项」。按官方文档的说法，Lean 4 建立在一种依赖类型论之上：构造演算，加上非累积的宇宙层级与归纳类型。类型可以提到值，例如 <code>Fin n</code> 是小于 n 的自然数的类型，索引操作拿到 <code>i : Fin n</code> 时，本身就带着 <code>i &lt; n</code> 的证据。' },
      { type: 'p', text: 'Lean 默认采用构造性逻辑，因此不能直接得到 <code>P ∨ ¬P</code>，需要时须显式引入 <code>Classical.choice</code> 等经典公理。Lean 数学库常见的 <code>propext</code>、<code>Classical.choice</code>、<code>Quot.sound</code> 是基础公理；它们与自定义公理一起，构成定理对外的承诺。因此评估一条 Lean 结论时，不能只看定理名，还要看前提、定义和公理清单。' },
      { type: 'p', text: '信任边界在哪儿？源码先经过解析、宏展开和精化（elaboration）：策略、隐式参数和类型类都在这一步处理，最后产出内核能读的证明项。内核不执行策略，也不相信策略的自述，只按类型规则检查。因此即便策略本身有 bug，错误命题通常也不会直接通过；但内核接受的定理仍然依赖它的定义、前提和公理。这也是 <code>#print axioms</code> 值得纳入 CI 的原因。' },
      { type: 'callout', tone: 'fact', title: '本章的校验范围', text: 'v1 在开发时用 Lean 4.37.0 校验过 compose、map_length、transfer_preserves_total 三条教学定理与 sorry 示例；本章的 stock_nonnegative 沿用入门原型的教学写法，本次未重新校验。网页实验不调用 Lean 内核。' }
    ],

    boundary: {
      checked: [
        '滑杆取 x、y ∈ 0…30 的整数，运算按真实整数计算；前提 y ≤ x 成立时，x − y ≥ 0。',
        '三步推导从 y ≤ x 出发，写出两边同减与化简，说明该结论对任意满足前提的整数都成立。',
        '选 omega 作为闭合目标的策略后，实验给出「目标闭合」的教学反馈；它不表示网页运行了 Lean。'
      ],
      unchecked: [
        '不证明去掉前提 y ≤ x 后的命题：此时 x − y 可能为负。',
        '不检查前提是否符合业务、库存数据是否真实，也不检查 Lean 定义与线上实现是否一致。',
        '不运行 Lean 内核，也不产生真实的 #print axioms 输出；策略与公理说明均为教学模拟。'
      ]
    },

    sources: [
      { label: 'Theorem Proving in Lean 4 · Avigad、de Moura、Kong、Ullrich', url: 'https://lean-lang.org/theorem_proving_in_lean4/', note: 'Lean 4 官方教程；依赖类型、命题即类型、策略、目标与公理等概念的主要参考。' },
      { label: 'Lean Language Reference · Elaboration and Compilation', url: 'https://lean-lang.org/doc/reference/latest/Elaboration-and-Compilation/', note: '说明从策略脚本生成证明项、再由内核检查的完整流程。' },
      { label: 'Lean Language Reference · Axioms', url: 'https://lean-lang.org/doc/reference/latest/Axioms/', note: '公理与证明依赖的机制；配合 #print axioms 审查定理依赖。' },
      { label: 'Theorem Proving in Lean 4 · Axioms and Computation', url: 'https://lean-lang.org/theorem_proving_in_lean4/Axioms-and-Computation/', note: '教材第 12 章：公理、计算与可信性边界。' }
    ],

    lab: {
      name: '库存算术证明',
      brief: '拖动 x、y 两条滑杆，看前提 y ≤ x 是否成立；再用「下一步推理」走完三步，最后选一个闭合目标的策略。',
      mount(root, api) {
        const MIN = 0;
        const MAX = 30;
        const DEFAULT = { x: 10, y: 3 };
        const state = { x: DEFAULT.x, y: DEFAULT.y, step: 0, tactic: null, solved: false };

        root.innerHTML = `
          <div class="stack">
            <p class="small">把 <code>x</code> 看成库存、<code>y</code> 看成购买量。两者都是 0 到 30 的整数，减法按数学整数计算。</p>
            <div class="scene">
              <label class="range">库存 x <strong data-x>${state.x}</strong>
                <input type="range" min="${MIN}" max="${MAX}" step="1" value="${state.x}" data-x-input aria-label="库存 x，0 到 30">
              </label>
              <label class="range">购买数量 y <strong data-y>${state.y}</strong>
                <input type="range" min="${MIN}" max="${MAX}" step="1" value="${state.y}" data-y-input aria-label="购买数量 y，0 到 30">
              </label>
              <div class="equation" data-equation>${state.x} − ${state.y} = ${state.x - state.y}</div>
              <div class="split">
                <div class="panel">
                  <div class="label">前提 y ≤ x</div>
                  <p><code data-premise-expr></code></p>
                  <span class="status" data-premise-status></span>
                </div>
                <div class="panel">
                  <div class="label">结论 x − y ≥ 0</div>
                  <p><code data-conclusion-expr></code></p>
                  <span class="status" data-conclusion-status></span>
                </div>
              </div>
              <div class="feedback" data-feedback role="status" aria-live="polite"></div>
            </div>
            <div class="label" style="margin-top:6px">三步推导</div>
            <div class="proofstep" data-step="0" hidden><strong>① 已知条件</strong>　把 <code>h : y ≤ x</code> 放进上下文。</div>
            <div class="proofstep" data-step="1" hidden><strong>② 两边同时减去 y</strong>　由 <code>y ≤ x</code> 得 <code>y − y ≤ x − y</code>。</div>
            <div class="proofstep" data-step="2" hidden><strong>③ 化简</strong>　得 <code>0 ≤ x − y</code>，即 <code>x − y ≥ 0</code>。<br><span class="small">这一步对任意满足前提的整数均成立；滑杆只是让你查看其中一个实例。</span></div>
            <div class="feedback" data-tactic-feedback role="status" aria-live="polite" hidden></div>
            <div data-tactic-panel hidden>
              <div class="label" style="margin-top:14px">最后一步：选一个闭合目标的策略</div>
              <div class="actions">
                <button type="button" class="btn secondary" data-tactic="omega" aria-pressed="false">omega</button>
                <button type="button" class="btn secondary" data-tactic="rfl" aria-pressed="false">rfl</button>
                <button type="button" class="btn secondary" data-tactic="sorry" aria-pressed="false">sorry</button>
              </div>
            </div>
            <div class="actions">
              <button type="button" class="btn" data-next>下一步推理</button>
              <button type="button" class="btn secondary" data-false-case>试一组 y &gt; x</button>
              <button type="button" class="btn secondary" data-reset>重置</button>
            </div>
            <p class="small">滑杆上的数字是真实整数运算；三步推导与策略选择是教学模拟，页面不调用 Lean 内核。</p>
          </div>
        `;

        const xInput = root.querySelector('[data-x-input]');
        const yInput = root.querySelector('[data-y-input]');
        const nextBtn = root.querySelector('[data-next]');
        const tacticFeedback = root.querySelector('[data-tactic-feedback]');
        const tacticPanel = root.querySelector('[data-tactic-panel]');
        const tacticButtons = Array.from(root.querySelectorAll('[data-tactic]'));

        const fmt = (n) => (n < 0 ? `−${-n}` : String(n));

        function resetProgress() {
          state.step = 0;
          state.tactic = null;
          state.solved = false;
        }

        function render() {
          const premiseOK = state.y <= state.x;
          const diff = state.x - state.y;
          const conclusionOK = diff >= 0;

          root.querySelector('[data-x]').textContent = String(state.x);
          root.querySelector('[data-y]').textContent = String(state.y);
          root.querySelector('[data-equation]').textContent = `${state.x} − ${state.y} = ${fmt(diff)}`;
          root.querySelector('[data-premise-expr]').textContent = `${state.y} ≤ ${state.x}`;
          root.querySelector('[data-conclusion-expr]').textContent = `${state.x} − ${state.y} = ${fmt(diff)}`;

          const premiseStatus = root.querySelector('[data-premise-status]');
          premiseStatus.textContent = premiseOK ? '成立' : '不成立';
          premiseStatus.className = `status ${premiseOK ? 'good' : 'bad'}`;
          const conclusionStatus = root.querySelector('[data-conclusion-status]');
          conclusionStatus.textContent = conclusionOK ? '成立' : '不成立';
          conclusionStatus.className = `status ${conclusionOK ? 'good' : 'bad'}`;

          root.querySelectorAll('[data-step]').forEach((el, index) => {
            el.hidden = !(premiseOK && index <= state.step);
            el.classList.toggle('done', index < state.step);
            el.classList.toggle('on', index === state.step && state.step < 3);
          });

          const feedback = root.querySelector('[data-feedback]');
          if (!premiseOK) {
            feedback.className = 'feedback warm';
            feedback.innerHTML = `<strong>前提不成立，推导无法开始。</strong>当前 y = ${state.y} 大于 x = ${state.x}，x − y = ${fmt(diff)}。这个命题只承诺在 <code>y ≤ x</code> 时结论成立；请把 y 调回不超过 x 再试。`;
          } else if (state.solved) {
            feedback.className = 'feedback good';
            feedback.innerHTML = '<strong>在前提 h : y ≤ x 下，目标已闭合。</strong>拖动滑杆或点「重置」，即可换一组数重走三步。';
          } else if (state.step === 3) {
            feedback.className = 'feedback';
            feedback.innerHTML = '<strong>三步推导已完成。</strong>现在选一个能闭合目标 <code>0 ≤ x − y</code> 的策略。';
          } else if (state.step === 0) {
            feedback.className = 'feedback';
            feedback.innerHTML = '<strong>前提成立。</strong>点「下一步推理」，从 <code>h : y ≤ x</code> 开始推导。';
          } else {
            feedback.className = 'feedback';
            feedback.innerHTML = `<strong>继续推导。</strong>当前 x = ${state.x}、y = ${state.y}，前提与结论都成立，还差 ${3 - state.step} 步。`;
          }

          nextBtn.disabled = !premiseOK || state.step >= 3 || state.solved;
          nextBtn.textContent = state.solved ? '证明完成' : state.step >= 3 ? '推导完成，请选择策略' : '下一步推理';

          tacticPanel.hidden = !(premiseOK && state.step >= 3);
          tacticButtons.forEach((btn) => {
            const pressed = state.tactic === btn.dataset.tactic;
            btn.setAttribute('aria-pressed', String(pressed));
            btn.disabled = state.solved;
          });

          tacticFeedback.hidden = !(premiseOK && state.step >= 3 && state.tactic);
          if (state.tactic === 'omega') {
            tacticFeedback.className = 'feedback good';
            tacticFeedback.innerHTML = '<strong>目标闭合。</strong><code>omega</code> 借前提 <code>h : y ≤ x</code> 与线性整数算术，闭合了 <code>0 ≤ x − y</code>。这是教学模拟：页面没有运行 Lean 内核。';
          } else if (state.tactic === 'rfl') {
            tacticFeedback.className = 'feedback warm';
            tacticFeedback.innerHTML = '<strong>rfl 闭合不了这个目标。</strong><code>rfl</code> 只能靠定义展开或定义相等闭合目标；这里必须用上前提 <code>h</code>，所以它不够。请再选一个。';
          } else if (state.tactic === 'sorry') {
            tacticFeedback.className = 'feedback warm';
            tacticFeedback.innerHTML = '<strong>sorry 不是证明。</strong>它会让 Lean 带着警告接受文件，并引入 <code>sorryAx</code>；文件能编译，不等于已经证明。请再选一个。';
          }
        }

        function handleSlide() {
          const nextX = Number(xInput.value);
          const nextY = Number(yInput.value);
          if (!Number.isFinite(nextX) || !Number.isFinite(nextY)) return;
          state.x = Math.min(MAX, Math.max(MIN, Math.round(nextX)));
          state.y = Math.min(MAX, Math.max(MIN, Math.round(nextY)));
          resetProgress();
          render();
        }

        xInput.addEventListener('input', handleSlide);
        yInput.addEventListener('input', handleSlide);

        nextBtn.addEventListener('click', () => {
          if (state.y > state.x || state.step >= 3 || state.solved) return;
          state.step += 1;
          render();
          if (state.step === 3) api.announce('三步推导完成，请选择闭合目标的策略。');
        });

        tacticButtons.forEach((btn) => {
          btn.addEventListener('click', () => {
            if (state.solved || state.y > state.x || state.step < 3) return;
            state.tactic = btn.dataset.tactic;
            if (state.tactic === 'omega') {
              state.solved = true;
              render();
              api.complete();
              api.announce('目标是 0 ≤ x − y，前提 h : y ≤ x；omega 闭合了目标（教学模拟）。实验完成。');
              return;
            }
            render();
            api.announce(state.tactic === 'sorry' ? 'sorry 会引入 sorryAx，不是证明。' : 'rfl 闭合不了这个目标。');
          });
        });

        root.querySelector('[data-false-case]').addEventListener('click', () => {
          state.x = 3;
          state.y = 5;
          xInput.value = '3';
          yInput.value = '5';
          resetProgress();
          render();
          api.announce('前提不成立：y = 5 大于 x = 3，推导不能开始。');
        });

        root.querySelector('[data-reset]').addEventListener('click', () => {
          state.x = DEFAULT.x;
          state.y = DEFAULT.y;
          xInput.value = String(DEFAULT.x);
          yInput.value = String(DEFAULT.y);
          resetProgress();
          render();
          api.announce('已重置：x = 10，y = 3。');
        });

        render();
      }
    }
  });
})();
