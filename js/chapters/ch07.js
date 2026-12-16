(() => {
  window.FM = window.FM || { chapters: [] };

  window.FM.chapters.push({
    id: 'ch07',
    order: 7,
    stage: '连接现实',
    nav: '模型对，代码就对吗？',
    title: '模型正确，代码就正确吗？',
    lede: '模型检验排除的是模型内部的错误交错；代码是否照着这份模型执行，要靠另一条证据链。',
    conclusion: '模型检验报出的 PASS 只约束写下来的模型：代码可能漏掉守卫、换掉原子边界，日志也可能没有记下关键事件。MBT 从模型生成测试，轨迹验证把真实日志映射回模型，精化证明最彻底、代价也最高；这三条桥各自只覆盖它实际检查过的范围。',
    story: '团队修好了库存模型：提交前重新检查库存。模型检验没有报出任何反例，周会上大家松了口气。可上线后的第一次促销，两个请求还是把库存扣成了 −1。追查后发现，补丁只打到了实验分支，发布包里的代码仍然在用读取时的旧值提交。模型没有说谎——它检查的从来不是那份发布代码。',

    predict: {
      question: '模型检验通过后，下面哪种说法最准确？',
      choices: [
        '模型里没有反例，所以发布代码不会超卖',
        '模型通过只约束模型；代码是否遵守它要另找证据',
        '只要变量名相同，模型与代码就自动对应'
      ],
      answer: 1,
      why: 'TLC 探索的是给定模型与配置下的可达状态。发布代码可能漏掉守卫、换掉原子边界，或者根本没有沿用模型的逻辑，需要靠测试、轨迹回放或精化论证把它和模型接起来。'
    },

    terms: [
      { term: '模型–代码鸿沟（Model–Code Gap）', def: '规约描述的行为与真实实现之间可能出现的差异。' },
      { term: '基于模型的测试（MBT）', def: '从模型生成合法或边界的轨迹，驱动真实实现逐事件执行并比较结果。' },
      { term: '轨迹验证（Trace Validation）', def: '把实现日志映射成模型动作，检查规约是否允许这条已经发生的轨迹。' },
      { term: '精化（Refinement）', def: '证明实现的状态与动作逐步对应规约的抽象行为；一般性最强，成本也最高。' },
      { term: '日志映射（Log Mapping）', def: '决定事件怎样变成模型动作和状态变量；映射写错，回放结论也会错。' }
    ],

    l1: [
      { type: 'p', text: '把模型想成一张地图：每条路都检查过，不等于现实里的路已经按图修好。模型检验器（如 TLC）报告模型里没有超卖反例，这只能说明<strong>模型允许的每条交错</strong>都守住了库存；发布代码有没有在提交时重新检查库存，它并不知道。' },
      { type: 'p', text: '模型与代码之间缺三样东西：结构映射（读、检查、写怎样变成模型动作）、环境假设（线程或数据库是否真按那种方式交错），以及日志里到底记了什么。补上这些缺口有三种办法：' },
      { type: 'list', items: [
        '<strong>MBT</strong>：模型 → 生成测试轨迹 → 在真实实现上逐事件回放；',
        '<strong>轨迹验证</strong>：真实日志 → 映射到模型 → 检查这条已经发生的轨迹是否合法；',
        '<strong>精化证明</strong>：证明实现逐步模拟规约，成本最高。'
      ] },
      { type: 'p', text: '实验中，未修复的代码在第 4 步把库存扣成 −1，模型却拒绝 B，停在 0。修好代码后，两边走完 4 步结果一致，但这也只是这一条轨迹。MBT 与轨迹验证检查的都是「产生或观察到的轨迹」，都不能自动变成对任意实现的证明。' }
    ],

    l2: [
      { type: 'h', text: '三条桥，各自补哪一段' },
      { type: 'table', head: ['方法', '方向', '实际检查什么', '不保证什么'], rows: [
        ['基于模型的测试（MBT）', '模型 → 实现', '把模型生成的轨迹逐事件放在真实代码上执行，比对返回值与状态', '没有生成的轨迹、模型之外的环境'],
        ['轨迹验证（Trace Validation）', '实现 → 模型', '真实日志能否按规约逐步通过检查；被拒绝可能是代码漂移，也可能是规约漏了新规则', '日志没有记录的动作、没有出现的交错、映射本身的遗漏'],
        ['精化证明（Refinement）', '实现 ⇒ 模型', '实现的每个动作都对应规约动作，并保持抽象状态之间的关系', '需求是否正确、模型是否值得信任']
      ] },
      { type: 'p', text: 'MBT 的输入不是随手挑的几个样例，而是模型允许的动作序列。实用流程是：先用 TLC 生成的轨迹或模型模拟器产出合法序列，再在测试驱动里把每个事件发给实现，比较库存、返回码与最终状态。相比手写样例，它更容易覆盖「状态 + 转换」的组合。一旦发现不一致，先确认是代码违反了模型，还是模型漏了新规则。' },
      { type: 'p', text: '轨迹验证反过来读日志：把每个事件映射成模型动作，并据此推进模型状态。要让映射可检查，日志至少要带动作名、输入、关键的前后值和请求标识；只记一句「提交成功」，往往无法判断它对应哪个模型动作。回放被拒绝时，先分清是代码漂移、日志缺失，还是模型漏了新规则。' },
      { type: 'p', text: '精化把「实现逐步模拟规约」变成一条数学命题，结论覆盖一般实现；但每个模块、每处数据结构与并发热点都要证明，代价常比先写一页状态机高得多。' },
      { type: 'callout', tone: 'experience', title: '落地顺序', text: '先用一页模型找出设计问题，再把每条反例轨迹变成回归测试；接着用 MBT 或轨迹验证把实现接上，最后才在高风险处考虑精化。' },
      { type: 'callout', tone: 'fact', title: '工业界怎么用', text: 'Amazon 在 CACM 2015 的文章中报告，工程师用 TLA+ 检查分布式协议与状态机设计，重点在设计阶段的深层问题；实现的正确性仍由代码评审和系统测试覆盖。不要把「模型检查过」读成「服务已经过形式化验证」。' }
    ],

    l3: [
      { type: 'h', text: '对应关系到底要证什么' },
      { type: 'p', text: '精化的标准说法是：规约的行为集合包含实现的行为集合，也就是实现满足规约。在 TLA+ 里，通常要先给出抽象状态与具体状态之间的关系，再证明初始状态互相对应，并且每个具体动作要么保持这种对应，要么对应一个抽象动作或一步 stutter（不改变抽象状态的一步）。这背后是一组证明义务，而非一行公式。' },
      { type: 'p', text: '轨迹验证轻量得多：给定一条已经观察到的轨迹和对应映射，逐步追问「是否存在一个规约动作能接受这一步？」。它只能证伪，不能证明：日志被接受，只说明这段具体事件序列合法；没有记录的事件、跨请求的交错以及没有走到的分支，都不在结论覆盖范围内。日志一旦经过采样、丢了字段或者被重排，结果也会失真。' },
      { type: 'p', text: '这几条桥都以「模型是对的」为前提，因此能抓住代码漂移，却抓不住双方共有的误解；需求改了而模型没改时，回放照样可能通过。精化证明也不例外：它证明的是「实现满足规约」，不是「规约符合业务」。' },
      { type: 'callout', tone: 'research', title: '把日志变成模型动作', text: 'Validating Traces of Distributed Programs Against TLA+ Specifications（arXiv:2404.16075）讨论如何把分布式程序的执行轨迹映射到 TLA+ 规约，再逐步检查。它既说明这条路可行，也提醒读者：映射、日志完整性与输入范围都会限制结论的适用范围。' },
      { type: 'callout', tone: 'fact', title: '教材里的 refinement', text: 'Lamport 的 Specifying Systems 把规约、行为与精化放在同一套时序逻辑框架里讲；精化属于「实现的行为能否被规约解释」这一层关系，而非实现细节。' },
      { type: 'p', text: '所以读到「模型检验通过」时，不妨多问一句：被检查的是哪个模型、哪份配置、哪一版代码？从代码到模型，是否存在一条证据链？' }
    ],

    boundary: {
      checked: [
        '在本页的 4 步轨迹里，未修复代码第 4 步的库存为 −1，已修复模型为 0，一致性标记在第 4 步变为「分叉」。',
        '切换到「实际代码：已修复」后，同样 4 步两边都停在库存 0、B 被拒绝，逐步一致。',
        '页面上的双状态对比由 JavaScript 真实执行，表格每一行都来自这两个状态对象。'
      ],
      unchecked: [
        '只回放了这一条 4 步轨迹；其他交错、其他初始库存与其他请求数都没有检查。',
        '没有接入真实数据库、线程调度或生产日志；日志映射与字段完整性不在实验范围内。',
        '没有证明代码或模型正确；「一致」只说明这条轨迹被当前模型接受。'
      ]
    },

    sources: [
      { label: 'Leslie Lamport · Specifying Systems', url: 'https://lamport.azurewebsites.net/tla/book.html', note: 'TLA+ 教材；行为、状态机与精化的定义。' },
      { label: 'Newcombe et al. · How Amazon Web Services Uses Formal Methods（CACM 2015）', url: 'https://doi.org/10.1145/2699417', note: 'AWS 在设计阶段用 TLA+ 检查协议；文章没有声称端到端实现证明。' },
      { label: 'Quint Docs · Model-Based Testing', url: 'https://quint.sh/docs/model-based-testing', note: '从模型生成测试、再在实现上回放的流程与工具用法。' },
      { label: 'Validating Traces of Distributed Programs Against TLA+ Specifications（arXiv:2404.16075）', url: 'https://arxiv.org/abs/2404.16075', note: '把分布式程序的执行轨迹映射到 TLA+ 规约并逐步检查的研究。' }
    ],

    lab: {
      name: '双状态轨迹回放',
      brief: '同一条 4 步轨迹，分别交给「实际代码」和「已修复模型」。切换代码的修复状态后逐步执行，观察两边何时一致、何时分叉。',
      mount(root, api) {
        const ACTIONS = [
          { label: 'A 读取库存', who: 0, kind: 'read' },
          { label: 'B 读取库存', who: 1, kind: 'read' },
          { label: 'A 提交购买', who: 0, kind: 'commit' },
          { label: 'B 提交购买', who: 1, kind: 'commit' }
        ];
        const PHASE_TEXT = { ready: '未读取', read: '已读取', bought: '购买成功', rejected: '拒绝' };
        const TOTAL = ACTIONS.length;

        function initialState() {
          return { stock: 1, sold: 0, seen: [null, null], phase: ['ready', 'ready'] };
        }

        function apply(state, action, recheck) {
          const next = {
            stock: state.stock,
            sold: state.sold,
            seen: state.seen.slice(),
            phase: state.phase.slice()
          };
          const i = action.who;
          if (action.kind === 'read') {
            next.seen[i] = next.stock;
            next.phase[i] = 'read';
            return next;
          }
          const allowed = recheck ? next.stock > 0 : next.seen[i] > 0;
          if (allowed) {
            next.stock -= 1;
            next.sold += 1;
            next.phase[i] = 'bought';
          } else {
            next.phase[i] = 'rejected';
          }
          return next;
        }

        function replay(limit, fixed) {
          let code = initialState();
          let model = initialState();
          const rows = [];
          for (let i = 0; i < limit; i += 1) {
            const action = ACTIONS[i];
            code = apply(code, action, fixed);
            model = apply(model, action, true);
            const same = code.stock === model.stock
              && code.sold === model.sold
              && code.phase.every((phase, j) => phase === model.phase[j]);
            rows.push({ action, code, model, same });
          }
          return { code, model, rows };
        }

        root.innerHTML = [
          '<div class="stack">',
          '  <div class="actions">',
          '    <button type="button" class="btn" data-act="next">执行下一步</button>',
          '    <button type="button" class="btn secondary" data-act="all">执行完整轨迹</button>',
          '    <button type="button" class="btn secondary" data-act="reset">重置</button>',
          '    <button type="button" class="btn secondary" data-act="fixed" aria-pressed="false">实际代码：未修复</button>',
          '  </div>',
          '  <div>',
          '    <p class="label" data-progress>已执行 0 / 4</p>',
          '    <div class="timeline" role="group" data-timeline aria-label="4 步轨迹及每一步两边是否一致"></div>',
          '  </div>',
          '  <div class="split">',
          '    <div class="panel">',
          '      <p class="label" data-code-title>实际代码 · 未修复</p>',
          '      <p class="big" data-code-stock>1 件</p>',
          '      <p class="small" data-code-detail></p>',
          '    </div>',
          '    <div class="panel">',
          '      <p class="label">已修复模型</p>',
          '      <p class="big" data-model-stock>1 件</p>',
          '      <p class="small" data-model-detail></p>',
          '    </div>',
          '  </div>',
          '  <div class="tablewrap" data-tablewrap></div>',
          '  <div class="feedback" data-feedback role="status" aria-live="polite"></div>',
          '  <p class="small">回放由页面内的 JavaScript 真实执行两套状态转移；不调用 TLC，也不连接真实库存服务。</p>',
          '</div>'
        ].join('\n');

        const q = (selector) => root.querySelector(selector);
        const nextBtn = q('[data-act="next"]');
        const allBtn = q('[data-act="all"]');
        const resetBtn = q('[data-act="reset"]');
        const fixedBtn = q('[data-act="fixed"]');
        const progressEl = q('[data-progress]');
        const timelineEl = q('[data-timeline]');
        const codeTitleEl = q('[data-code-title]');
        const codeStockEl = q('[data-code-stock]');
        const codeDetailEl = q('[data-code-detail]');
        const modelStockEl = q('[data-model-stock]');
        const modelDetailEl = q('[data-model-detail]');
        const tableEl = q('[data-tablewrap]');
        const feedbackEl = q('[data-feedback]');

        const state = { step: 0, fixed: false, notice: '' };

        function phaseSummary(status) {
          return `A：${PHASE_TEXT[status.phase[0]]}${status.seen[0] === null ? '' : `（读到 ${status.seen[0]}）`}`
            + ` · B：${PHASE_TEXT[status.phase[1]]}${status.seen[1] === null ? '' : `（读到 ${status.seen[1]}）`}`
            + ` · 已售 ${status.sold} 件`;
        }

        function feedbackFor(step, fixed, notice, lastSame) {
          if (notice) return { tone: 'warm', title: '轨迹已重置', text: notice };
          if (step === 0) {
            return { tone: '', title: '等待回放', text: '按「执行下一步」逐步执行，或者直接点「执行完整轨迹」。两边都从库存 1 开始：实际代码默认不做修复，模型则始终在提交时重新检查库存。' };
          }
          if (step === 1) {
            return { tone: '', title: '第 1 步：两边一致', text: 'A 读到库存 1。实际代码把这个读数记下来，提交时直接拿来用；已修复模型只在提交时重新检查当前库存。' };
          }
          if (step === 2) {
            return { tone: '', title: '第 2 步：两边一致', text: 'B 也读到库存 1。两个读数到提交时都可能已经过期——区别就在于提交时是沿用旧读数，还是重新检查。' };
          }
          if (step === 3) {
            return { tone: '', title: '第 3 步：两边一致', text: 'A 提交成功，库存从 1 降到 0，此时两边仍然一致。' };
          }
          if (fixed) {
            return { tone: 'good', title: '第 4 步：一致', text: '修复后的代码在提交时重新检查库存，读到 0，于是拒绝 B。两边都停在库存 0、已售 1。这条轨迹被模型接受，其他交错仍要另外检查。' };
          }
          if (lastSame) {
            return { tone: 'good', title: '第 4 步：一致', text: '两边走完 4 步的状态相同。' };
          }
          return { tone: 'bad', title: '第 4 步：分叉', text: '代码沿用 B 读到的旧值 1 又扣了一次，库存降到 −1、已售 2；模型重新检查库存，读到 0，于是拒绝 B，库存停在 0。这条实际轨迹不能被当前模型接受。' };
        }

        function render() {
          const result = replay(state.step, state.fixed);
          const lastSame = state.step ? result.rows[state.step - 1].same : true;

          progressEl.textContent = `已执行 ${state.step} / ${TOTAL}`;

          const tokens = ACTIONS.map((action, index) => {
            let cls = 'token';
            if (index < state.step) {
              cls += result.rows[index].same ? ' good' : ' bad';
            } else if (index === state.step) {
              cls += ' active';
            }
            const mark = index < state.step ? (result.rows[index].same ? '✓' : '✗') : '';
            return `<span class="${cls}">${index + 1} · ${action.label}${mark ? ` ${mark}` : ''}</span>`;
          });
          timelineEl.innerHTML = tokens.join('<span class="arr" aria-hidden="true">→</span>');

          codeTitleEl.textContent = state.fixed ? '实际代码 · 已修复（提交时重新检查）' : '实际代码 · 未修复（用读取时的旧值提交）';
          codeStockEl.textContent = `${result.code.stock} 件`;
          codeStockEl.style.color = result.code.stock < 0 ? 'var(--bad)' : '';
          modelStockEl.textContent = `${result.model.stock} 件`;
          codeDetailEl.textContent = phaseSummary(result.code);
          modelDetailEl.textContent = phaseSummary(result.model);

          const head = '<thead><tr><th scope="col">步</th><th scope="col">动作</th><th scope="col">代码库存</th><th scope="col">模型库存</th><th scope="col">一致？</th></tr></thead>';
          let body = '';
          if (!result.rows.length) {
            body = '<tbody><tr><td colspan="5">尚未执行任何步骤。</td></tr></tbody>';
          } else {
            body = `<tbody>${result.rows.map((row, index) => `<tr>
              <td>${index + 1}</td>
              <td>${row.action.label}</td>
              <td>${row.code.stock}</td>
              <td>${row.model.stock}</td>
              <td><span class="status ${row.same ? 'good' : 'bad'}">${row.same ? '一致' : '分叉'}</span></td>
            </tr>`).join('')}</tbody>`;
          }
          tableEl.innerHTML = `<table>${head}${body}</table>`;

          const fb = feedbackFor(state.step, state.fixed, state.notice, lastSame);
          feedbackEl.className = fb.tone ? `feedback ${fb.tone}` : 'feedback';
          feedbackEl.innerHTML = `<strong>${fb.title}</strong>${fb.text}`;

          fixedBtn.setAttribute('aria-pressed', String(state.fixed));
          fixedBtn.textContent = state.fixed ? '实际代码：已修复' : '实际代码：未修复';
          nextBtn.disabled = state.step >= TOTAL;
          allBtn.disabled = state.step >= TOTAL;
        }

        nextBtn.addEventListener('click', () => {
          if (state.step >= TOTAL) return;
          state.notice = '';
          state.step += 1;
          render();
          if (state.step === TOTAL) api.complete();
        });

        allBtn.addEventListener('click', () => {
          if (state.step >= TOTAL) return;
          state.notice = '';
          state.step = TOTAL;
          render();
          api.complete();
        });

        resetBtn.addEventListener('click', () => {
          state.step = 0;
          state.fixed = false;
          state.notice = '代码已回到未修复状态，两边从库存 1 重新开始。';
          render();
        });

        fixedBtn.addEventListener('click', () => {
          state.fixed = !state.fixed;
          state.step = 0;
          state.notice = state.fixed
            ? '已切换为「实际代码：已修复」：提交时会重新检查当前库存，轨迹回到第 0 步。'
            : '已切换回「实际代码：未修复」：提交时只认读取时的旧值，轨迹回到第 0 步。';
          render();
        });

        render();
      }
    }
  });
})();
