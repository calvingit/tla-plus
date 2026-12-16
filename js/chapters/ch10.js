(() => {
  window.FM = window.FM || { chapters: [] };

  window.FM.chapters.push({
    id: 'ch10',
    order: 10,
    stage: '开始实践',
    nav: '我的项目从哪里开始',
    title: '从一条不能被破坏的规则开始',
    lede: '不用把整个项目改写成数学。先选一条值得守住、又难以穷举的规则。',
    conclusion: '起步不用大而全。挑一条高影响、难穷举、边界说得清的性质，用最小模型或命题在一天内拿到可检查的证据，写清没覆盖什么，再决定要不要扩展。',
    story: '你带一个小团队，维护订单、支付、后台批处理和 Agent 工具执行。你想试一次形式化方法，但只有一天：不打算写一份没人读的文档，也不准备重写整个系统。你要回答的问题只有一个——<strong>先从哪条规则开始？</strong>',

    predict: {
      question: '下面哪一个目标最适合作为第一天的验证对象？',
      choices: [
        '把登录按钮的圆角从 6px 调到 8px',
        '同一支付请求在重试和并发下最多只扣款一次',
        '把首页文案从「立即下单」改成「马上抢购」',
        '让单元测试覆盖率达到 100%'
      ],
      answer: 1,
      why: '高影响（重复扣款有实际损失）、难穷举（请求顺序和重试组合多）、边界清楚（同一支付请求、最多一次）。圆角和文案不是状态行为；覆盖率只统计执行过哪些代码，不说明这条承诺成立。'
    },

    terms: [
      { term: '性质（Property）', def: '你希望系统始终（或在某条件下最终）满足的可检查承诺。' },
      { term: '起始范围（Scope）', def: '第一版模型保留哪些变量、动作与交错，以及明确丢掉什么。' },
      { term: '反例（Counterexample）', def: '一条违反性质的允许轨迹；它把「可能出错」变成可复现的场景。' },
      { term: '故障注入（Fault injection）', def: '故意埋入一个缺陷，确认检查能抓住它，而不是只会亮绿灯。' },
      { term: '证据（Evidence）', def: '模型或命题、范围、命令、版本、结果与未覆盖项的总和。' }
    ],

    l1: [
      { type: 'p', text: '你刚刚切换了几个场景，看到「先做哪个」的答案会随风险变。选第一条性质不必宏大，但要满足三个条件：一旦被破坏，代价足够高；靠手写样例和常规测试很难遍历；边界能在一句话里说清。' },
      { type: 'list', items: [
        '<strong>高影响</strong>：重复扣款、超卖、越权执行，出错会损失钱、库存或信任。',
        '<strong>难穷举</strong>：问题来自顺序、重试或并发，普通样例只走了其中几条路。',
        '<strong>边界清楚</strong>：能指出涉及的变量、动作，以及一个明确的「违反」判据。'
      ] },
      { type: 'p', text: '第一天的产出不是一份厚报告，而是三样小东西：一条能被违反的性质，一条违反它的轨迹，以及一句诚实的边界——「在哪些假设下、检查了什么、没检查什么」。' },
      { type: 'callout', tone: 'warn', title: '不要把「全都要」当第一步', text: '整个系统的模型往往太大、太慢，也没人维护。先选一个最疼的切面，跑通一次「性质—反例—修复—重跑」。' }
    ],

    l2: [
      { type: 'h', text: '一天怎么排' },
      { type: 'table', head: ['阶段', '大约用时', '产出', '完成判据'], rows: [
        ['1 · 写性质', '30 分钟', '一句可证伪的承诺 + 范围', '能说出哪种轨迹算违反'],
        ['2 · 建最小模型', '2 小时', '变量、初始状态、动作与假设', '能跑起来，且只保留相关动作'],
        ['3 · 让它失败', '1.5 小时', '一条反例，或一个被抓住的故意缺陷', '确认检查不是摆设'],
        ['4 · 修复与留证', '1 小时', '重跑结果、命令、版本、边界', '别人能照着跑，并复述没覆盖什么']
      ], caption: '一天的真实产出，不是报告厚度，而是可重复的证据。' },
      { type: 'p', text: '很多团队跳过第三步。一个从没红过的检查，可能性质太弱、条件写错，或者根本没运行。先故意删掉一个检查、调换两步，确认模型能报出违规，再把它改回来。' },
      { type: 'h', text: '把性质写出来' },
      { type: 'code', lang: 'tla+', caption: '示意：先写「什么算违反」，再决定模型要多大。', code: [
          '\\* 同一支付请求最多成功扣款一次',
          'Safety == \\A r \\in Requests : Paid[r] <= 1'
        ].join('\n') },
      { type: 'p', text: '如果关心的是「动作按不同顺序发生」的安全性，状态模型（TLA+ / TLC）是常见起点；如果要的是任意输入都满足的数学命题，就写 Lean 4 命题或性质测试；有界检查要说明界在哪。别让工具选择先于问题。' },
      { type: 'h', text: '把反例变成资产' },
      { type: 'p', text: '模型一旦找到反例，就把它翻译成一条可重复的测试：模型可以简化，回归测试会留在代码库里。修好之后，再故意改坏同一处，确认测试和模型都还能复现它。' },
      { type: 'callout', tone: 'experience', title: '留一条能重复运行的命令', text: '模型、性质、命令、工具版本与覆盖范围放进仓库，和代码一起评审；否则一个月后，没人知道那张截图还能不能重跑。' }
    ],

    l3: [
      { type: 'h', text: '从个人尝试到团队资产' },
      { type: 'p', text: '能落地的形式化方法通常有三个条件：一个具体的痛点，例如重复扣款或协议死锁；一位愿意读反例的负责人；一条能进入 CI 的固定命令。模型不是一次性作业，它的价值来自后续变更时还能提醒你「这里不能这样改」。' },
      { type: 'p', text: '成本主要是读写模型的时间、学习工具的曲线与维护。与其把全系统都塞进去，不如把最贵的那条性质留给模型检验，再用测试、监控与代码评审覆盖其余部分。' },
      { type: 'list', items: [
        '<strong>所有者</strong>：模型、性质、运行命令与覆盖范围有明确的维护人。',
        '<strong>入口</strong>：相关 PR 触发检查；覆盖代码变了，就进入同步流程。',
        '<strong>口径</strong>：报告「在 X 范围、Y 假设内没有反例」，附命令、版本与反例；不写「已证明系统无缺陷」。',
        '<strong>复核</strong>：需求变了要留下依据，不能靠削弱性质换通过。'
      ] },
      { type: 'callout', tone: 'experience', title: '小模型，真问题', text: '一张一页纸的状态机往往比一份没人读的大规约更有用；模型范围可以小，性质不能含糊。' },
      { type: 'callout', tone: 'fact', title: '工业界已经这样用', text: 'Amazon 的工程师在 CACM 2015 的文章里报告，他们在多个 AWS 服务中用 TLA+ 检查分布式协议与状态机设计，借小模型发现深层设计问题；这不代表端到端证明——通常还要靠代码评审与系统测试覆盖实现（<a href="https://doi.org/10.1145/2699417">Newcombe 等，2015</a>）。' },
      { type: 'p', text: '系统教材可以读 Lamport 的 <a href="https://lamport.azurewebsites.net/tla/book.html">Specifying Systems</a>；为什么值得先画一张可检查的图，见 <a href="https://doi.org/10.1145/2736348">Who Builds a House without Drawing Blueprints?</a>；工具入口在 <a href="https://lamport.azurewebsites.net/tla/tools.html">TLA+ Tools</a> 页面。' },
      { type: 'callout', tone: 'sim', title: '本章选择器的范围', text: '它只给出预置的练习建议，不分析你的项目，也不运行任何工具；它不能替代对实际风险与边界的判断。' }
    ],

    boundary: {
      checked: [
        '切换四个场景时，性质、方法、范围、第一步与证据字段都会随场景改变。',
        '选择器记录已查看的场景数；重置后回到未选择状态，并清空这个计数。',
        '路线文本完全在本地生成，不调用 TLA+、Lean 或网络。'
      ],
      unchecked: [
        '不判断你的项目实际风险、团队预算或工具熟练度。',
        '不验证路线里提到的性质；它只是选题建议，不是检查结果。',
        '不覆盖订单、库存、数学与权限以外的场景。'
      ]
    },

    sources: [
      {
        label: 'Leslie Lamport · Specifying Systems',
        url: 'https://lamport.azurewebsites.net/tla/book.html',
        note: 'TLA+ 的系统教材：从状态机到规约与证明。'
      },
      {
        label: 'Leslie Lamport · Who Builds a House without Drawing Blueprints?（CACM 2015）',
        url: 'https://doi.org/10.1145/2736348',
        note: '为什么值得先为复杂部分画一张能讨论、能检查的蓝图。'
      },
      {
        label: 'Newcombe et al. · How Amazon Web Services Uses Formal Methods（CACM 2015）',
        url: 'https://doi.org/10.1145/2699417',
        note: '工业界报告：AWS 工程师如何在设计阶段用 TLA+ 检查真实分布式系统。'
      }
    ],

    lab: {
      name: '4 场景起步路线选择器',
      brief: '选一个与你的工作最接近的场景，得到一条当天可以执行的验证路线。',
      mount(root, api) {
        const SCENARIOS = [
          {
            name: '订单/支付',
            property: '同一支付请求在重试、并发和取消下，最多只扣款一次。',
            method: '状态模型（TLA+ / TLC）为主；把找到的轨迹落成回归测试。',
            scope: '两个请求、一次重试、一次取消；把「订单状态」与「已生效的扣款」分开记录。',
            first: '画出订单状态和扣款记录，允许「超时后重试」发生；让模型试出第二次扣款。',
            evidence: '一条重复扣款的轨迹、触发条件，以及能稳定重现它的测试。',
            route: [
              '30 分钟：写性质与范围——同一 requestId 最多一笔成功扣款，只建两个请求。',
              '2 小时：写最小状态机，保留订单状态、重试、取消、扣款四个动作。',
              '1.5 小时：去掉幂等检查，确认模型能找到重复扣款，并读懂它的轨迹。',
              '1 小时：修复重跑，留下命令、工具版本、边界与未覆盖项。'
            ],
            watch: '模型只覆盖设计层；真实支付网关的幂等契约与回调乱序，还需要契约测试或轨迹验证。'
          },
          {
            name: '库存/并发',
            property: '库存永远不为负；成功预留的总量不超过可用数量。',
            method: '状态模型（TLA+ / TLC）+ 针对真实并发代码的测试。',
            scope: '两名顾客、一件商品、库存 1；把「读取」与「提交」拆成两个动作。',
            first: '把读—检查—写拆开，让 A、B 都先读到 1，再依次提交，看 stock 会不会变成 −1。',
            evidence: '一条最短超卖轨迹、修复后的模型结果，以及一条可重复的并发测试。',
            route: [
              '写性质：stock ≥ 0，且成功订单数 ≤ 初始库存。',
              '建最小模型：两位顾客各有一个读值和提交动作，库存只有 1。',
              '跑出反例：让两次读取都发生在两次提交之前，得到 stock = −1。',
              '用「提交时重查」或「原子化」修复后重跑，留下轨迹与测试。'
            ],
            watch: '模型里的一步在代码里未必原子；要写清锁、事务或 CAS 的边界。'
          },
          {
            name: '数学/算法',
            property: '每个满足输入前提的结果，都符合对应的数学约束。',
            method: '性质测试；边界清楚且需要全称保证时，用 Lean 4 或代码级验证器。',
            scope: '明确整数还是浮点、取值范围、边界条件与前提；先固定一个函数。',
            first: '把口头承诺写成精确命题——例如对满足 y ≤ x 的整数，x − y ≥ 0——再找反例。',
            evidence: '一条含前提的精确命题、生成器或证明，以及未覆盖的输入域。',
            route: [
              '写命题：先写清输入前提与结论，别把假设藏起来。',
              '小样本试探：用性质测试或手算边界，看是否存在反例。',
              '选工具：需要任意规模成立就尝试 Lean 4；只需要有界检查就保留生成测试。',
              '留下证据：命题、假设、工具版本、检查范围，以及不能保证的部分。'
            ],
            watch: '浮点运算、溢出与语言语义也是命题的一部分；只写理想数学模型会漏掉它们。'
          },
          {
            name: 'Agent/权限',
            property: '高风险工具执行前，必须存在与这次操作匹配的有效批准；一次批准只生效一次。',
            method: '状态模型 + 真实执行测试（批准、撤销、执行、重试的状态机）。',
            scope: '一个批准、两个请求、一次取消和一次重试；把批准状态与执行记录分开。',
            first: '允许「先批准、后撤销、再执行」的次序出现，看守卫能否拦住过期的批准。',
            evidence: '一条未授权执行的轨迹、拦截日志，以及故意埋缺陷时测试能变红的记录。',
            route: [
              '写性质：每次高风险执行，都有一个未使用、未撤销且匹配的批准。',
              '建最小状态机：请求、批准、撤销、执行、重试五个动作。',
              '注入缺陷：删除执行前检查，确认能看到一次未授权执行。',
              '修复并重跑，把「一次批准只用一次」写成回归测试。'
            ],
            watch: '状态模型不覆盖提示注入、权限系统配置或真实工具实现；它们需要各自的测试与审计。'
          }
        ];

        root.innerHTML = `
          <div class="stack">
            <div class="actions" role="group" aria-label="选择起步场景">
              ${SCENARIOS.map((scenario, index) => `<button type="button" class="btn secondary" data-scene="${index}" aria-pressed="false">${scenario.name}</button>`).join('')}
            </div>
            <div data-route aria-live="polite" role="status"></div>
            <div class="actions">
              <button type="button" class="btn ghost" data-act="reset">重置</button>
              <span class="small" data-count></span>
            </div>
          </div>`;

        const prompt = '<div class="feedback"><strong>先选一个场景。</strong>不用挑「最正确」的，挑你最想避免一次事故的那个。切换场景会看到不同的性质、方法、范围、第一步与证据。</div>';
        const buttonList = Array.from(root.querySelectorAll('button[data-scene]'));
        const routeBox = root.querySelector('[data-route]');
        const countBox = root.querySelector('[data-count]');

        let active = -1;
        const visited = new Set();

        function card(scenario) {
          return `
            <div class="scene" style="margin-top:0">
              <div class="label">建议性质 · ${scenario.name}</div>
              <div style="font-size:19px; font-weight:650; line-height:1.5; margin:4px 0 14px;">${scenario.property}</div>
              <div class="grid2">
                <div class="panel"><div class="label">建议方法</div><p style="margin:6px 0 0;">${scenario.method}</p></div>
                <div class="panel"><div class="label">先限定范围</div><p style="margin:6px 0 0;">${scenario.scope}</p></div>
                <div class="panel"><div class="label">第一步</div><p style="margin:6px 0 0;">${scenario.first}</p></div>
                <div class="panel"><div class="label">留下什么证据</div><p style="margin:6px 0 0;">${scenario.evidence}</p></div>
              </div>
              <div class="label" style="margin-top:16px;">一天路线</div>
              <ol style="margin:6px 0 0; padding-left:20px; line-height:1.75;">${scenario.route.map((item) => `<li>${item}</li>`).join('')}</ol>
              <p class="small" style="margin:10px 0 0;"><strong>容易走偏：</strong>${scenario.watch}</p>
            </div>
            <div class="feedback good" style="margin-top:12px;"><strong>第一天的成功标准</strong>能讲清一条性质，用一个反例说明真实风险，并写清没覆盖什么——这已经是可复用的起点。</div>`;
        }

        function render() {
          buttonList.forEach((button, index) => {
            button.setAttribute('aria-pressed', String(index === active));
          });
          routeBox.innerHTML = active >= 0 ? card(SCENARIOS[active]) : prompt;
          const viewed = visited.size;
          countBox.textContent = viewed === 0
            ? '已查看 0 / ' + SCENARIOS.length
            : '已查看 ' + viewed + ' / ' + SCENARIOS.length + (viewed === SCENARIOS.length ? ' · 四个场景都看过了' : '');
        }

        function onClick(event) {
          const target = event.target instanceof Element ? event.target : null;
          if (!target) return;

          const sceneButton = target.closest('button[data-scene]');
          if (sceneButton && root.contains(sceneButton)) {
            const index = Number(sceneButton.dataset.scene);
            if (!Number.isInteger(index) || index < 0 || index >= SCENARIOS.length) return;
            active = index;
            visited.add(index);
            render();
            if (!api.isDone()) api.complete();
            else api.announce('已选择场景：' + SCENARIOS[index].name + '。');
            return;
          }

          if (target.closest('[data-act="reset"]')) {
            active = -1;
            visited.clear();
            render();
            api.announce('选择器已重置，请重新选择场景。');
          }
        }

        root.addEventListener('click', onClick);
        api.onCleanup(() => root.removeEventListener('click', onClick));

        render();
      }
    }
  });
})();
