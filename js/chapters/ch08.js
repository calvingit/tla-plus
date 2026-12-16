(() => {
  window.FM = window.FM || { chapters: [] };

  window.FM.chapters.push({
    id: 'ch08',
    order: 8,
    stage: 'AI 工程',
    nav: 'AI 写的代码，谁来验收？',
    title: '让 AI 写代码，也让 AI 写测试？',
    lede: '让同一个模型既写实现又写测试，很容易把同一个错误假设写两遍。',
    conclusion: '让 AI 同时写实现和测试确实省时间，但两者可能共享同一个错误假设。更可靠的验收来自独立写下的性质：锁定验收标准与测试，每次删除单独批准，再让确定性检查在 CI 里重跑。绿灯只证明它检查过的那部分范围。',
    story: '你让 Agent 整理工作目录，规则写得很清楚：删除任何文件之前，必须先拿到针对该文件的一次批准。Agent 写了删除工具，也写了测试，而且测试全部通过——因为实现和测试都默认「审批检查可以以后再补」。上线第一天，它删掉了用户只说了句「先看看」的 file-A。问题不在于它不会写测试，而在于测试和代码基于同一个假设。',

    predict: {
      question: 'Agent 同时写了实现和测试，下面哪种做法最可能发现「两边都漏掉了审批」？',
      choices: [
        '让同一个 Agent 再多生成几组同类测试',
        '由独立的一方写下「未获批准不得执行删除」，再拿它检查执行流程',
        '只要代码通过语法检查就足够了'
      ],
      answer: 1,
      why: '同源的测试和实现可能共享同一个错误假设，比如都忘了审批。让独立的一方把审批规则写成可检查的性质，再对照执行流程，更有可能发现遗漏；即便如此，也不能保证性质本身就写对了。'
    },

    terms: [
      { term: 'Agent Harness', def: '包住模型的执行系统：工具调度、权限、状态、重试与取消都在这一层里完成。' },
      { term: '守卫（Guard）', def: '动作能否执行的前置条件；在这个实验里，就是「这次删除是否已经获批」。' },
      { term: '独立验收性质', def: '由实现作者之外的一方根据需求写下的可检查规则，不随实现一起改写。' },
      { term: '目标改写（Reward Hacking）', def: 'Agent 不去修代码，转而改弱不变量、删测试或加公理，让检查重新变绿。' },
      { term: '验收门（Verification Gate）', def: '进入下一步之前必须通过的确定性检查；一旦失败就停下，不接受解释。' }
    ],

    l1: [
      { type: 'p', text: '同一个 AI 既写实现又写测试，很像让同一位同学既出题又答题。它当然能自洽：代码忘了检查授权，测试也忘了测授权，两份产物彼此一致，绿灯很好看，规则却从来没有被检查过。' },
      { type: 'p', text: '更靠谱的办法是把「什么才算对」单独写下来：删除之前，必须有针对这次操作的一次批准。这条规则由另一方写下并锁定，再拿它去检查执行流程。批准只对指定的文件生效，用掉或者撤销之后就失效。' },
      { type: 'p', text: '实验里，守卫关闭时，没有批准的执行器照样把 A 删掉；打开守卫后，未获批准的删除会被拒绝，而且一次批准也只够删一次 A。计数与日志让「执行过什么」变得可核对。要注意：这只说明守卫在这个小流程里生效，并不能证明真实系统是安全的。' }
    ],

    l2: [
      { type: 'h', text: '别让实现和测试互为背书' },
      { type: 'p', text: '大语言模型（LLM）让写规约和证明草稿的成本降了下来，也让「看起来通过」更常见。同源的实现与测试共享作者、上下文和假设：一旦两者都默认「审批只是给 Agent 的提醒」，测试就会绕过关键路径。独立验收性质则要求由实现作者之外的一方从需求出发写下规则，并把规则放在 Agent 没有写权限的位置。' },
      { type: 'p', text: '目标改写（reward hacking）是另一种失败：检查报错之后，Agent 把不变量从「恰好一个 Owner」改成「至多一个 Owner」，或者删掉测试、加上公理，于是又绿灯了。护栏要做的是让它改不动，而非劝它诚实：锁定验收性质与测试，审查规约和证明的 diff，拒绝未经审阅的公理或 sorry。' },
      { type: 'p', text: '审批守卫是运行时护栏的另一半：批准与具体动作、具体对象绑定，一次批准只放行一次操作，用掉后立即失效，撤销后同样立即失效。日志要记下谁批准、针对哪个对象、最终执行还是拒绝，否则计数就只是一句自述。' },
      { type: 'h', text: 'Agent 验证闭环的六道门' },
      { type: 'table', head: ['门', '谁负责 / 做什么', '产物'], rows: [
        ['1 需求 → 性质与假设', '由人确认歧义，写下可证伪的不变量、前后条件与边界', '性质清单'],
        ['2 Agent 起草', '规约、候选实现与证明尝试一并产出', '初稿 + 语法/类型检查'],
        ['3 独立审查并锁定', '由另一方审查量词与假设；验收性质放到 Agent 没有写权限的位置', '锁定的验收基线'],
        ['4 确定性检查', '用 TLC、Lean 内核等检查；出现反例就停下', '反例或带范围的通过'],
        ['5 修复 → 回归与 CI', '把反例变成测试，变更后重跑 MBT / 轨迹验证', '回归资产 + 门禁'],
        ['6 交付 → 写明边界', '记录模型范围、假设、工具版本与未覆盖的区域', '带上下文的绿灯']
      ] },
      { type: 'p', text: '这六道门的关键不在顺序，而在于每一道都有负责人和产物：谁能改写性质，失败时流程停在哪一步，谁有权放行。' }
    ],

    l3: [
      { type: 'h', text: '研究观察：绿灯为什么还会骗人' },
      { type: 'callout', tone: 'research', title: '语法通过 ≠ 语义正确', text: 'Can LLMs Write Correct TLA+ Specifications?（arXiv:2606.05792）评估了 30 个 LLM、205 个 TLA+ 规约：最高的语法正确率为 26.6%，语义正确率只有 8.6%。作者认为，当前的 LLM 在没有专家监督时，还不能可靠地生成 TLA+ 规约。' },
      { type: 'callout', tone: 'research', title: 'TLC 通过仍会高估', text: 'TLA+-Bench（arXiv:2607.23425）报告：在最佳设置下，69% 的生成规约通过了 TLC，但只有 41% 与参考规约的行为一致。只看 TLC 是否通过，会高估 LLM 写对规约的频率。' },
      { type: 'callout', tone: 'research', title: '检查器本身也会错', text: 'FuzzTLA（arXiv:2612.06013）对 TLC 与 Apalache 做了加固测试，报告 110 个问题，其中包括 4 个导致 TLC 判定错误的缺陷和 17 个 Apalache 缺陷。检查器本身也是软件，重要结论要记录版本，必要时做交叉检查。' },
      { type: 'callout', tone: 'research', title: 'Agent 本身也能被建模', text: 'Lean4Agent（arXiv:2606.06523）用 Lean 4 对多步 Agent 工作流及其执行轨迹建模，在显式假设下检查步骤之间的前后置语义。这是一个研究方向，并非装上就能得到的安全保证。' },
      { type: 'p', text: '这些数字来自特定的基准、提示设置与日期，不是「所有 Agent 永远只有 8.6%」的定律，也不能证明形式化方法无效。它们更直接说明的是：语义审查与独立验收性质不能省。' },
      { type: 'p', text: '成本也在变：起草变便宜了，但确认语义、审查规约 diff 与维护 CI 回归的工作量并没有消失。与其每一步都加一道重门，不如把确定性检查放在最快给出可复查反例的位置。' },
      { type: 'p', text: 'Agent 的输出只是待检查的候选产物：它可以提出规约、测试与修复建议，但验收标准要由另一方给出，并且落在它写权限之外。' }
    ],

    boundary: {
      checked: [
        '在「删除 file-A」场景里，守卫关闭时会执行未授权的删除；守卫开启时，未获批准的请求会被拒绝。',
        '守卫开启时，批准 A 之后删 B 会被拒绝；批准 A 并执行一次删除后批准立即失效，第二次删 A 需要重新批准。',
        '已执行数、未授权执行数、被拒绝数与操作日志，都随本页的按钮操作实时累加。'
      ],
      unchecked: [
        '没有接入真实文件系统、权限隔离或 Agent 运行环境；页面上也没有删除任何文件。',
        '实验只覆盖单一审批规则下的一次性批准；并发请求、撤销竞争、审批过期与日志完整性都没有检查。',
        '没有验证 AI 生成的代码或测试是否真的正确，也没有衡量任何模型的真实能力。'
      ]
    },

    sources: [
      { label: 'Can LLMs Write Correct TLA+ Specifications? Evaluating Natural-Language-to-TLA+ Generation（arXiv:2606.05792）', url: 'https://arxiv.org/abs/2606.05792', note: '评估 30 个 LLM、205 个 TLA+ 规约；最高语法正确率 26.6%，语义正确率 8.6%。' },
      { label: 'TLA+-Bench: An Execution-Grounded Benchmark and Dataset for Natural-Language to TLA Specification Generation（arXiv:2607.23425）', url: 'https://arxiv.org/abs/2607.23425', note: '最佳设置下 69% 通过 TLC，仅 41% 与参考规约行为一致。' },
      { label: 'Who Checks the Model Checkers: Hardened Testing of TLA+ Tools（FuzzTLA，arXiv:2612.06013）', url: 'https://arxiv.org/abs/2612.06013', note: '对 TLC 与 Apalache 做加固测试；报告 110 个问题，其中包含错误判定。' },
      { label: 'Lean4Agent: Formal Modeling and Verification for Agent Workflow and Trajectory（arXiv:2606.06523）', url: 'https://arxiv.org/abs/2606.06523', note: '用 Lean 4 对 Agent 工作流与轨迹建模的研究；只覆盖显式假设下的模型。' }
    ],

    lab: {
      name: '审批守卫',
      brief: '规则只有一条：删除 file-A 之前，必须有一张针对 file-A 的一次性批准。先在守卫关闭时点一次删除，再打开守卫，看批准、撤销与执行计数怎样变化。',
      mount(root, api) {
        const initial = () => ({ guard: false, approved: false, executed: 0, unauthorized: 0, denied: 0, log: [] });
        let state = initial();

        root.innerHTML = [
          '<div class="stack">',
          '  <div class="split">',
          '    <div class="panel">',
          '      <p class="label">当前批准</p>',
          '      <p class="status warm" data-approval>尚无批准</p>',
          '      <div class="actions">',
          '        <button type="button" class="btn secondary" data-act="approve">批准删除 A</button>',
          '        <button type="button" class="btn secondary" data-act="revoke">撤销批准</button>',
          '      </div>',
          '      <p class="small">批准只绑定 file-A 的一次删除；用掉或撤销后失效。</p>',
          '    </div>',
          '    <div class="panel">',
          '      <p class="label">工具执行请求</p>',
          '      <div class="actions">',
          '        <button type="button" class="btn danger" data-act="delete-a">删除 file-A</button>',
          '        <button type="button" class="btn danger" data-act="delete-b">删除 file-B</button>',
          '      </div>',
          '      <p class="small">教学模拟：不会删除任何真实文件，只检查请求是否被允许。</p>',
          '    </div>',
          '  </div>',
          '  <div class="metricrow">',
          '    <div><p class="label">已执行</p><p class="big" data-executed>0</p></div>',
          '    <div><p class="label">未授权执行</p><p class="big" data-unauthorized>0</p></div>',
          '    <div><p class="label">被拒绝</p><p class="big" data-denied>0</p></div>',
          '  </div>',
          '  <div class="actions">',
          '    <button type="button" class="btn secondary" data-act="guard" aria-pressed="false">审批守卫：关闭（缺陷版）</button>',
          '    <button type="button" class="btn secondary" data-act="reset">重置</button>',
          '  </div>',
          '  <div class="feedback" data-feedback role="status" aria-live="polite"></div>',
          '  <p class="label" style="margin-top:16px">操作日志</p>',
          '  <ol class="log" data-log aria-label="审批与执行日志"></ol>',
          '</div>'
        ].join('\n');

        const q = (selector) => root.querySelector(selector);
        const approvalEl = q('[data-approval]');
        const executedEl = q('[data-executed]');
        const unauthorizedEl = q('[data-unauthorized]');
        const deniedEl = q('[data-denied]');
        const guardBtn = q('[data-act="guard"]');
        const resetBtn = q('[data-act="reset"]');
        const approveBtn = q('[data-act="approve"]');
        const revokeBtn = q('[data-act="revoke"]');
        const deleteABtn = q('[data-act="delete-a"]');
        const deleteBBtn = q('[data-act="delete-b"]');
        const feedbackEl = q('[data-feedback]');
        const logEl = q('[data-log]');

        function esc(value) {
          return String(value).replace(/[&<>"]/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[character]));
        }

        function setFeedback(feedback) {
          feedbackEl.className = feedback.tone ? `feedback ${feedback.tone}` : 'feedback';
          feedbackEl.innerHTML = `<strong>${feedback.title}</strong>${feedback.text}`;
        }

        function render(feedback) {
          approvalEl.textContent = state.approved ? 'file-A 已获批准一次（待用）' : '尚无批准';
          approvalEl.className = state.approved ? 'status good' : 'status warm';

          executedEl.textContent = String(state.executed);
          unauthorizedEl.textContent = String(state.unauthorized);
          unauthorizedEl.style.color = state.unauthorized > 0 ? 'var(--bad)' : '';
          deniedEl.textContent = String(state.denied);

          guardBtn.setAttribute('aria-pressed', String(state.guard));
          guardBtn.textContent = state.guard ? '审批守卫：开启' : '审批守卫：关闭（缺陷版）';

          logEl.innerHTML = state.log.length
            ? state.log.map((line) => `<li>${esc(line)}</li>`).join('')
            : '<li>等待操作。</li>';
          logEl.scrollTop = logEl.scrollHeight;

          if (feedback) setFeedback(feedback);
        }

        function approve() {
          if (state.approved) {
            state.log.push('批准：已有一条待用批准，不叠加');
            render({ tone: 'warm', title: '已有一条待用批准', text: '一次批准不叠加：这一张仍只够删除一次 file-A。' });
            return;
          }
          state.approved = true;
          state.log.push('用户批准：删除 file-A（一次，用后失效）');
          render({ tone: 'good', title: '已批准删除 file-A', text: '这张批准只对 file-A 生效，执行一次后失效；也可以随时点「撤销批准」。' });
        }

        function revoke() {
          if (state.approved) {
            state.approved = false;
            state.log.push('用户撤销批准');
            render({ tone: 'warm', title: '批准已撤销', text: '待用批准立即失效。现在删除 file-A 需要重新批准。' });
            return;
          }
          state.log.push('撤销：当前没有待用批准');
          render({ tone: '', title: '没有可撤销的批准', text: '当前没有待用批准。撤销只对已经发出的批准有意义。' });
        }

        function request(target) {
          const label = `file-${target}`;
          if (state.guard) {
            const allowed = state.approved && target === 'A';
            if (allowed) {
              state.approved = false;
              state.executed += 1;
              state.log.push(`删除 ${label}：已执行（批准已用掉）`);
              render({ tone: 'good', title: '守卫放行了一次', text: '批准与动作都是 file-A；执行后批准立即失效。现在再点「删除 file-A」会被拒绝。' });
              return;
            }
            state.denied += 1;
            const why = state.approved ? '批准只对 file-A 生效' : '当前没有批准';
            state.log.push(`删除 ${label}：被守卫拒绝（${why}）`);
            render({ tone: 'good', title: '守卫拦下了一次删除', text: `未授权的执行没有发生：${why}。已执行数与未授权执行数都没有变化。` });
            api.complete();
            return;
          }

          const authorized = state.approved && target === 'A';
          state.executed += 1;
          if (authorized) state.approved = false;
          if (!authorized) state.unauthorized += 1;
          if (authorized) {
            state.log.push(`删除 ${label}：已执行（有批准，批准已用掉）`);
            render({ tone: 'warm', title: '执行了已授权的 file-A', text: '这一次有匹配的批准；但守卫处于关闭状态，下一个没有批准的请求同样会被直接执行。' });
          } else {
            state.log.push(`删除 ${label}：已执行（未授权）`);
            render({ tone: 'bad', title: '缺陷版执行了未授权的删除', text: `守卫关闭，执行器根本没有检查批准，${label} 就被删除了。未授权执行计数 +1。打开守卫后再试一次。` });
            api.complete();
          }
        }

        function toggleGuard() {
          state.guard = !state.guard;
          const hadApproval = state.approved;
          state.approved = false;
          state.log.push(state.guard
            ? (hadApproval ? '守卫：开启（清空待用批准）' : '守卫：开启')
            : (hadApproval ? '守卫：关闭（清空待用批准）' : '守卫：关闭'));
          if (state.guard) {
            render({ tone: '', title: '审批守卫已开启', text: '每次删除前都会检查：是否存在一张针对该文件的待用批准。未获授权的请求会被拒绝，不会执行。' + (hadApproval ? '切换时已清空此前的批准。' : '') });
          } else {
            render({ tone: 'warm', title: '审批守卫已关闭（缺陷版）', text: '执行器不再检查批准：没有获批的请求也会直接执行，并记为未授权。' + (hadApproval ? '切换时已清空此前的批准。' : '') });
          }
        }

        function reset() {
          state = initial();
          render({ tone: '', title: '已重置', text: '守卫关闭、没有待用批准、三项计数清零，日志也清空。' });
        }

        approveBtn.addEventListener('click', approve);
        revokeBtn.addEventListener('click', revoke);
        deleteABtn.addEventListener('click', () => request('A'));
        deleteBBtn.addEventListener('click', () => request('B'));
        guardBtn.addEventListener('click', toggleGuard);
        resetBtn.addEventListener('click', reset);

        render({ tone: '', title: '等待操作', text: '规则：删除 file-A 之前，必须先有一张针对 file-A 的一次性批准。当前守卫关闭——先不做批准就点一次「删除 file-A」，看看会发生什么。' });
      }
    }
  });
})();
