(() => {
  window.FM = window.FM || { chapters: [] };

  const FM = window.FM;
  if (!FM.labKernels) FM.labKernels = {};

  /* ------------------------------------------------------------------------
     可测逻辑：场景 × 方法的验证计划生成器。全部是纯函数，不碰 DOM、不读时钟，
     同一组输入必然得到同一份计划。tools/tests/ch10.js 直接调用这些函数。
     ------------------------------------------------------------------------ */

  /** 跨场景的风险词汇表：方法用这些类型声明「能检查哪一类风险」。 */
  const RISK_TYPES = {
    interleaving: { label: '交错与竞态', note: '多个请求或多步动作以不同顺序发生' },
    boundary: { label: '边界与极值', note: '空集、末页、单元素、最大值' },
    arithmetic: { label: '算术与累计误差', note: '累加、换算、精度与溢出' },
    contract: { label: '外部依赖契约不一致', note: '缓存、网关或下游消费方的语义与真实实现不一致' },
    retry: { label: '重试与重复执行', note: '超时重试、回调乱序、同一操作执行两次' },
    authz: { label: '权限判定与凭证时效', note: '越权执行、批准过期、一次批准被重复使用' },
    datashape: { label: '数据形状与空值', note: '字段缺失、编码不同、排序键重复' },
    scale: { label: '规模与参数组合', note: '分片、断点续跑、批量大小与深度' },
    aiassumption: { label: 'AI 生成代码的隐含假设', note: '实现与测试共享同一个错误的假设' }
  };

  /**
   * 六个工程场景。risks 里的 weight 是「这类风险在本场景里占多大比重」的教学估计，
   * 用来排序、算覆盖和写遗漏项，不是对任何真实系统的测量。
   */
  const SCENARIOS = [
    {
      id: 'inventory',
      name: '并发扣减库存',
      brief: '两名顾客同时下单，库存只有一件。',
      property: '库存永不为负；成功扣减的总量不超过初始库存。',
      riskNote: '最要紧的是读写之间的交错，以及超时重试把同一次扣减做了两遍；其次是小数库存的舍入，外部依赖口径不一致排在最后。',
      starter: '把「读取库存」和「提交扣减」拆成两步，让两个请求都先读到 1，再依次提交。',
      risks: [
        { type: 'interleaving', weight: 40, note: '读—检查—写不是原子操作，两个请求都读到 1' },
        { type: 'retry', weight: 25, note: '超时重试让同一笔扣减执行两次' },
        { type: 'arithmetic', weight: 20, note: '小数库存累加与舍入让总量对不上' },
        { type: 'contract', weight: 15, note: '缓存与数据库看到的库存不是同一个值' }
      ]
    },
    {
      id: 'payment',
      name: '支付重试幂等',
      brief: '网关超时、客户端重试、回调乱序。',
      property: '同一支付请求在重试、并发和回调乱序下，最多成功扣款一次。',
      riskNote: '主要风险是重复执行与重试：超时后的重试、乱序到达的回调。其次是网关是否真的按幂等键去重；回调字段缺失影响最小。',
      starter: '让同一 requestId 先超时、再重试，同时插入一条乱序回调，看会不会产生两笔扣款。',
      risks: [
        { type: 'retry', weight: 45, note: '超时重试与重复回调各扣一次款' },
        { type: 'interleaving', weight: 25, note: '重试与回调并发到达，两次都穿过了幂等判断' },
        { type: 'contract', weight: 20, note: '网关对幂等键的语义与文档不一致' },
        { type: 'datashape', weight: 10, note: '回调字段缺失或金额精度不同' }
      ]
    },
    {
      id: 'authz',
      name: '权限校验',
      brief: '批准、撤销、执行、重试之间的时序。',
      property: '执行高风险操作之前，必须已经存在一份与本次操作匹配、尚未被使用的有效批准。',
      riskNote: '风险主要出在判定本身：越权放行、批准范围与这次操作对不上；其次是撤销与执行的时序，以及一次批准被两次执行共用。',
      starter: '允许「先批准、后撤销、再执行」的次序出现，看守卫能不能拦住过期的批准。',
      risks: [
        { type: 'authz', weight: 50, note: '判定漏写，没拿到批准的调用照样放行' },
        { type: 'interleaving', weight: 20, note: '撤销批准与执行撞在同一刻' },
        { type: 'datashape', weight: 15, note: '路径未规范化，批准范围与实际目标不一致' },
        { type: 'retry', weight: 15, note: '重试后的两次执行共用了一次批准' }
      ]
    },
    {
      id: 'pagination',
      name: '分页游标',
      brief: '翻页期间有人插入和删除记录。',
      property: '按游标翻页时每一行恰好出现一次：不重复、不遗漏，顺序稳定。',
      riskNote: '风险集中在边界（空页、末页、单元素）和游标自身的形状（编码、排序键重复）；翻页期间的增删是典型的交错问题，和前端约定的排序稳定性排在最后。',
      starter: '把空结果、单元素、末页三个边界各构造一次，再在翻页途中插入一行。',
      risks: [
        { type: 'boundary', weight: 35, note: '空页、末页、只有一条记录时的游标语义' },
        { type: 'datashape', weight: 30, note: '游标编码、排序键重复、时区不同' },
        { type: 'interleaving', weight: 20, note: '翻页期间的插入删除造成跳项或重复' },
        { type: 'contract', weight: 15, note: '和前端约定的排序稳定性没有落实' }
      ]
    },
    {
      id: 'migration',
      name: '数据迁移',
      brief: '一亿行、可中断、要能重跑。',
      property: '迁移前后每个业务对象的值等价；中断后继续执行，不会重复处理同一批数据。',
      riskNote: '风险主要是数据形状（空值、编码、历史脏数据）与换算精度；规模带来的分片与断点续跑同样容易失败，下游仍按旧字段读取排在最后。',
      starter: '抽一批含空值和边界值的记录，先算一遍迁移前后的等价性，再中断一次任务看能否接着跑。',
      risks: [
        { type: 'datashape', weight: 30, note: '空值、编码、历史脏数据' },
        { type: 'arithmetic', weight: 25, note: '金额换算与精度截断' },
        { type: 'scale', weight: 25, note: '分片、断点续跑与批量大小' },
        { type: 'contract', weight: 20, note: '下游消费方仍按旧字段读取' }
      ]
    },
    {
      id: 'aigen',
      name: 'AI 生成代码入库',
      brief: 'Agent 同时写了实现和测试。',
      property: '合入的实现必须满足独立一方写下的验收性质；删除、写入这类危险操作必须有独立批准。',
      riskNote: '最容易被忽略的是实现与测试共享同一个错误假设：两边漏掉同一条规则，测试照样会变绿；越权与依赖误用次之，边界值常常一起漏。',
      starter: '把「未获批准不得删除」交给独立的一方写下，再拿它去检查 Agent 的执行流程。',
      risks: [
        { type: 'aiassumption', weight: 35, note: '实现与测试同源，漏掉同一条规则' },
        { type: 'authz', weight: 25, note: '危险操作缺少独立批准或批准范围过宽' },
        { type: 'contract', weight: 20, note: '误用依赖库的语义，测试替身跟着一起错' },
        { type: 'boundary', weight: 20, note: '空输入、超长输入、异常分支没有覆盖' }
      ]
    }
  ];

  /**
   * 八种可选方法。finds 声明的只是「这一类风险它有手段去看」，
   * 不是说它一定能发现；每条都配一句 limit，写清它给不出什么结论。
   */
  const METHODS = [
    {
      id: 'example',
      name: '样例测试',
      en: 'Example-based testing',
      cost: '1 小时内',
      finds: ['boundary', 'datashape'],
      prerequisites: '能写出具体的输入与期望输出，判断依据也能分清对错',
      limit: '样例只说明写下的那几组输入，推不出全称结论',
      evidence: '失败样例、输入与复现步骤',
      angle: '先手写三组最容易写错的输入，再固化成回归测试'
    },
    {
      id: 'pbt',
      name: '性质测试',
      en: 'Property-based testing',
      cost: '2–4 小时',
      finds: ['boundary', 'arithmetic', 'datashape', 'retry'],
      prerequisites: '一条可检查的性质、输入生成器，以及可复现的随机种子',
      limit: '覆盖范围只到生成器实际采样到的输入分布，分布之外的空白它填不上',
      evidence: '失败样本、随机种子与收缩后的最小反例',
      angle: '把「输入怎么变都该成立」的那句话写成性质，让程序自己去找反例'
    },
    {
      id: 'modelcheck',
      name: '模型检验',
      en: 'Model checking',
      cost: '半天到一天',
      finds: ['interleaving', 'retry', 'authz'],
      prerequisites: '一个能跑起来的最小状态模型（Init / Next / 性质），以及写明的边界配置',
      limit: '它检查的是模型而不是代码；配置之外的状态空间没有探索，实现是否遵守模型还要另外找证据',
      evidence: '违反性质的轨迹与检查时的边界配置',
      angle: '把动作拆到「一步不可再分」，再让检查器穷举所有允许的交错'
    },
    {
      id: 'theorem',
      name: '定理证明',
      en: 'Theorem proving',
      cost: '一天以上',
      finds: ['arithmetic'],
      prerequisites: '形式化的定义、前提，以及一条可以证明的命题',
      limit: '命题把需求写错了，证明照样成立；它不覆盖运行时实现与并发时序',
      evidence: '命题、假设、证明脚本与工具版本',
      angle: '把「任意规模都成立」的那部分算术从代码里单独抽出来'
    },
    {
      id: 'mbt',
      name: 'MBT（基于模型的测试）',
      en: 'Model-based testing',
      cost: '一天',
      finds: ['contract', 'datashape', 'retry', 'boundary'],
      prerequisites: '一份不共享实现代码的参考模型，以及能驱动真实实现的测试驱动器',
      limit: '模型与实现共享同一个错误假设时，两边会一起错；测试驱动器到不了的分支，它同样测不到',
      evidence: '模型生成的用例、执行轨迹与不一致的位置',
      angle: '让参考模型生成用例，再拿真实实现的结果和模型逐条比对'
    },
    {
      id: 'trace',
      name: '轨迹验证',
      en: 'Trace validation',
      cost: '一天',
      finds: ['contract', 'aiassumption', 'scale', 'datashape'],
      prerequisites: '一份规约、一份真实执行日志，以及日志到状态的映射',
      limit: '它只能验证日志里记录下来的那几条轨迹，没有采到的执行仍是空白',
      evidence: '被验证的轨迹、映射规则与对不上的步号',
      angle: '拿线上或测试里的真实日志对照规约，找出「模型里根本没出现过」的行为'
    },
    {
      id: 'refinement',
      name: '精化检查',
      en: 'Refinement checking',
      cost: '一到两天',
      finds: ['authz', 'interleaving', 'contract'],
      prerequisites: '抽象规约、实现级规约，以及两者之间的状态映射',
      limit: '它只检查两份规约之间的关系；真实代码是否精化了实现级规约，还要另外找证据',
      evidence: '抽象规约、具体规约与精化关系的检查结果',
      angle: '先写「允许做什么」的抽象规约，再证明实现级规约没有多做一步'
    },
    {
      id: 'guard',
      name: '运行时守卫',
      en: 'Runtime guard',
      cost: '半天',
      finds: ['retry', 'authz', 'boundary'],
      prerequisites: '一个能在执行路径上拦截的检查点，以及可以观测的拒绝日志',
      limit: '守卫只能拒绝已经发生的调用，给不出「不存在其他违规路径」的证据',
      evidence: '拒绝日志、被拦下的调用与被放行的调用',
      angle: '在真正写入或删除之前加一道检查，让违规操作在执行前就失败'
    }
  ];

  function weightOf(list) {
    return list.reduce((sum, item) => sum + item.weight, 0);
  }

  function weightText(list) {
    return list.map((risk) => risk.label + '（占 ' + risk.weight + '%）').join('、');
  }

  function scenarioById(id) {
    return SCENARIOS.filter((item) => item.id === id)[0] || null;
  }

  function methodById(id) {
    return METHODS.filter((item) => item.id === id)[0] || null;
  }

  /** 生成计划正文：纯文本、可整段复制，只含计划本身，不含任何检查结果。 */
  function planText(result) {
    const lines = [];
    lines.push('ch10 · 验证计划（教学模拟，不执行任何检查）');
    lines.push('场景：' + result.scenarioName);
    lines.push('建议性质：' + result.property);
    lines.push('风险分布（教学估计）：' + weightText(result.risks));
    lines.push('已选方法（' + result.entries.length + ' 项）：' + (result.entries.length ? result.selectedNames.join('、') : '尚未选择'));
    lines.push('');
    lines.push('一、逐项说明');
    if (!result.entries.length) {
      lines.push('  （还没有选方法，下面是这个场景的全部风险。）');
      lines.push('');
    }
    result.entries.forEach((entry, index) => {
      lines.push('[' + (index + 1) + '] ' + entry.name + '（' + entry.en + '）');
      lines.push('  能发现什么：' + (entry.finds.length ? weightText(entry.finds) : '本场景的清单里没有它直接覆盖的类型'));
      lines.push('  发现不了什么：' + (entry.misses.length ? weightText(entry.misses) : '本场景每一类它都声明覆盖，但仍受后面那句限制') + '；' + entry.limit);
      lines.push('  前置条件：' + entry.prerequisites);
      lines.push('  先问一句：' + entry.angle);
      lines.push('  证据形态：' + entry.evidence);
      lines.push('  大致投入：' + entry.cost);
      lines.push('');
    });
    lines.push('二、风险覆盖');
    lines.push('  已覆盖 ' + result.coveredWeight + '%：' + (result.covered.length ? weightText(result.covered) : '无'));
    lines.push('  未覆盖 ' + result.uncoveredWeight + '%：');
    if (!result.uncovered.length) {
      lines.push('    · 每一类风险都有方法去看；这只说明分工齐了，不等于系统正确');
    }
    result.uncovered.forEach((risk) => {
      lines.push('    · ' + risk.label + '（占 ' + risk.weight + '%）—— ' + risk.note);
    });
    if (result.suggestions.length) {
      lines.push('  如需补强：' + result.suggestions.map((item) => item.name + '（可再加 ' + item.gain + '%）').join('、'));
    }
    lines.push('');
    lines.push('三、必须写明的边界');
    lines.push('  · 没有任何单一方法能覆盖这个场景的全部风险：上面每一项都写明了盲区和前置条件。');
    lines.push('  · 百分比是预置的工程经验估计，不是对你项目的测量；换一个系统，分布就会变。');
    lines.push('  · 即使覆盖到 100%，也只说明每一类风险都有人去看，不说明系统正确。');
    lines.push('  · 本计划不运行 TLA+、TLC、Lean 或任何测试，也不含工具版本与运行结果。');
    if (result.singlePick) {
      lines.push('');
      lines.push('四、只选一项方法时的遗漏');
      lines.push('  你只选了「' + result.selectedNames[0] + '」这一项方法，还有 ' + result.uncoveredWeight + '% 的风险权重没有任何方法去看。');
      lines.push('  遗漏项：' + (result.uncovered.length ? weightText(result.uncovered) : '无') + '。');
      if (result.suggestions.length) {
        lines.push('  下一步最值得补的是「' + result.suggestions[0].name + '」，它能再覆盖 ' + result.suggestions[0].gain + '% 的风险权重。');
      }
      lines.push('  只选一项时，计划既要说明它拦得住什么，也要说明它拦不住什么；拦不住的那部分，才决定要不要再加方法。');
    }
    return lines.join('\n');
  }

  /**
   * 生成一份计划。methodIds 为多选的方法 id，顺序无关、重复项会被去掉；
   * 未选方法时也会给出这个场景的完整风险清单。
   */
  function buildPlan(scenarioId, methodIds) {
    const scenario = scenarioById(scenarioId) || SCENARIOS[0];
    const wanted = Array.isArray(methodIds) ? methodIds : [];
    const selected = METHODS.filter((method) => wanted.indexOf(method.id) >= 0);
    const risks = scenario.risks.map((risk) => ({
      type: risk.type,
      label: RISK_TYPES[risk.type].label,
      weight: risk.weight,
      note: risk.note
    }));

    const entries = selected.map((method) => {
      const finds = risks.filter((risk) => method.finds.indexOf(risk.type) >= 0);
      const misses = risks.filter((risk) => method.finds.indexOf(risk.type) < 0);
      return {
        methodId: method.id,
        name: method.name,
        en: method.en,
        cost: method.cost,
        prerequisites: method.prerequisites,
        limit: method.limit,
        evidence: method.evidence,
        angle: method.angle,
        finds: finds,
        misses: misses,
        findWeight: weightOf(finds),
        missWeight: weightOf(misses)
      };
    });

    const coveredTypes = [];
    selected.forEach((method) => {
      method.finds.forEach((type) => {
        if (coveredTypes.indexOf(type) < 0) coveredTypes.push(type);
      });
    });
    const covered = risks.filter((risk) => coveredTypes.indexOf(risk.type) >= 0);
    const uncovered = risks.filter((risk) => coveredTypes.indexOf(risk.type) < 0);

    const suggestions = METHODS
      .filter((method) => selected.indexOf(method) < 0)
      .map((method) => ({
        methodId: method.id,
        name: method.name,
        gain: weightOf(uncovered.filter((risk) => method.finds.indexOf(risk.type) >= 0))
      }))
      .filter((item) => item.gain > 0)
      .sort((a, b) => b.gain - a.gain || METHODS.indexOf(methodById(a.methodId)) - METHODS.indexOf(methodById(b.methodId)))
      .slice(0, 3);

    const result = {
      scenarioId: scenario.id,
      scenarioName: scenario.name,
      property: scenario.property,
      riskNote: scenario.riskNote,
      starter: scenario.starter,
      selectedIds: selected.map((method) => method.id),
      selectedNames: selected.map((method) => method.name),
      entries: entries,
      risks: risks,
      covered: covered,
      uncovered: uncovered,
      totalWeight: weightOf(risks),
      coveredWeight: weightOf(covered),
      uncoveredWeight: weightOf(uncovered),
      singlePick: selected.length === 1,
      suggestions: suggestions
    };
    result.text = planText(result);
    return result;
  }

  FM.labKernels.ch10 = {
    riskTypes: RISK_TYPES,
    scenarios: SCENARIOS,
    methods: METHODS,
    scenarioById: scenarioById,
    methodById: methodById,
    planText: planText,
    buildPlan: buildPlan
  };

  window.FM.chapters.push({
    id: 'ch10',
    order: 14,
    phase: 6,
    stage: '开始实践',
    nav: '我的项目从哪里开始',
    title: '从一条不能被破坏的规则开始',
    lede: '不必把整个项目改写成数学，先挑一条值得守住、又难以穷举的规则就够了。',
    conclusion: '起步不必求大求全。挑一条高影响、难穷举、边界说得清的性质，用一个最小模型或一个命题，在一天之内拿到可检查的证据，写清哪些地方没有覆盖，再决定要不要往外扩展。',
    story: '你带着一个小团队，负责的系统包括订单、支付、后台批处理和 Agent 工具执行。你想试一次形式化方法，但手上只有一天：既不想写一份没人读的文档，也不打算重写整个系统。你只需要回答一个问题——<strong>先从哪条规则开始？</strong>',

    frame: {
      object: '一份候选的验证方案：六个真实工程场景各自的风险分布，配上八种可选方法各自的能力边界。',
      property: '计划必须说清每个所选方法能发现什么、发现不了什么、需要哪些前置条件，并逐条列出没有被任何方法覆盖的风险。',
      exploration: '在六个场景之间切换，在八种方法里任意多选、增删组合，看同一个方法换到另一个场景时，覆盖与盲区怎么变。',
      oracle: '把方法的能力与场景的风险类型取交集，就得到覆盖；覆盖权重加未覆盖权重必须等于 100%，未覆盖的项还要逐条点名写出来。',
      evidence: '计划只能支持「这个组合在这个场景下有哪些盲区」这一个结论，支持不了「系统正确」；其中的比重是预置的教学估计。'
    },

    predict: {
      question: '下面哪一个目标最适合作为第一天的验证对象？',
      choices: [
        '把登录按钮的圆角从 6px 调到 8px',
        '同一支付请求在重试和并发下最多只扣款一次',
        '把首页文案从「立即下单」改成「马上抢购」',
        '让单元测试覆盖率达到 100%'
      ],
      answer: 1,
      why: '它影响很大（重复扣款会造成实际损失），又难以穷举（请求顺序和重试的组合太多），边界也清楚（同一支付请求、最多一次）。圆角和文案不属于状态行为；覆盖率只统计哪些代码运行过，说明不了这条承诺成立。'
    },

    terms: [
      { term: '性质（Property）', def: '你希望系统始终满足、或者在某个条件下最终满足的可检查承诺。' },
      { term: '量化范围（Scope）', def: '第一版模型保留哪些变量、动作和交错，又明确舍弃了什么；范围写错，结论就无从谈起。' },
      { term: '反例（Counterexample）', def: '一条违反性质的允许轨迹，它把「可能出错」变成可以复现的场景。' },
      { term: '故障注入（Fault injection）', def: '故意埋入一个缺陷，确认检查真能抓住它，而不只是会亮绿灯。' },
      { term: '证据（Evidence）', def: '模型或命题、范围、命令、版本、结果与未覆盖项的总和。' }
    ],

    l1: [
      { type: 'p', text: '你刚刚在六个场景之间切换、在八项方法之间多选，已经看到两件事：同一句「先做哪个」，答案会跟着风险分布变；同一个方法换到另一个场景，覆盖到的和看不见的也跟着变。第一条性质不必宏大，但要同时满足三个条件：一旦被破坏，代价足够高；靠手写样例和常规测试很难遍历到；边界能用一句话说清。' },
      { type: 'p', text: '这也是计划要逐项写「发现不了什么」的原因。说「我们用了模型检验」本身不算证据；能说清它在并发交错上看见了什么、在算术和外部契约上又看不见什么，才是可以拿来讨论的结论。' },
      { type: 'list', items: [
        '<strong>高影响</strong>：重复扣款、超卖、越权执行，一旦出错，损失的就是金钱、库存或者信任。',
        '<strong>难穷举</strong>：问题出在顺序、重试或者并发上，普通样例只走通了其中几条路径。',
        '<strong>边界清楚</strong>：能指出涉及哪些变量和动作，并给出明确的「违反」判据。'
      ] },
      { type: 'p', text: '第一天的产出不是一份厚报告，而是三样具体的东西：一条能被违反的性质、一条违反它的轨迹，以及一句写得清楚的边界——「在哪些假设下，检查了什么，没检查什么」。' },
      { type: 'callout', tone: 'warn', title: '不要把「全都要」当第一步', text: '整个系统的模型往往太大、太慢，也没人维护。先挑代价最高的那一处入手，跑通一次「性质—反例—修复—重跑」。' }
    ],

    l2: [
      { type: 'h', text: '一天怎么排' },
      { type: 'table', head: ['阶段', '大约用时', '产出', '完成判据'], rows: [
        ['1 · 写性质', '30 分钟', '一句可证伪的承诺与范围', '能说出哪种轨迹算违反'],
        ['2 · 建最小模型', '2 小时', '变量、初始状态、动作与假设', '能跑起来，而且只保留相关动作'],
        ['3 · 让它失败', '1.5 小时', '一条反例，或者一个故意埋入、又被检查抓住的缺陷', '确认检查不是摆设'],
        ['4 · 修复与留证', '1 小时', '重跑结果、命令、版本与边界', '别人能照着跑，并复述没覆盖什么']
      ], caption: '一天的真实产出不是报告的厚度，而是一份可以重复运行的证据。' },
      { type: 'p', text: '很多团队会跳过第三步。一个从来没红过的检查，可能性质太弱、条件写错，也可能根本没跑起来。不妨先故意删掉一处检查、调换两步，确认模型真能报出违规，再把它改回来。' },
      { type: 'h', text: '把性质写出来' },
      { type: 'code', lang: 'tla+', caption: '示意：先写「什么算违反」，再决定模型要多大。', code: [
          '\\* 同一支付请求最多成功扣款一次',
          'Safety == \\A r \\in Requests : Paid[r] <= 1'
        ].join('\n') },
      { type: 'p', text: '如果你关心的是「动作以不同顺序发生」时还安全不安全，状态模型（TLA+ / TLC）是常见的起点；如果你要的是一条对任意输入都成立的数学命题，就写 Lean 4 命题，或者做性质测试；如果要作有界检查，则要说明界划在哪里。别让工具选型跑到问题前面。' },
      { type: 'h', text: '把反例变成资产' },
      { type: 'p', text: '模型一旦找到反例，就把它翻译成一条可以重复运行的测试：模型可以简化，回归测试却会留在代码库里。修好之后再故意改坏同一处，确认测试和模型都还能复现它。' },
      { type: 'callout', tone: 'experience', title: '留一条能重复运行的命令', text: '把模型、性质、命令、工具版本和覆盖范围一起放进仓库，跟代码一起评审；否则一个月以后，没人说得清那张截图还能不能重跑。' },
      { type: 'h', text: '组合方法，而不是挑一个信仰' },
      { type: 'p', text: '八种方法的差别不在「强弱」，而在它们各自看得见哪一类风险，以及为了看见这类风险要付出哪些前置条件。样例测试便宜、随时能跑，但只覆盖写下的那几组输入；模型检验能穷举所有允许的交错，代价是先建一个状态模型，而且它检查的是模型而不是代码；定理证明能给出对任意规模都成立的命题，但它不覆盖并发时序，命题把需求写错了，证明照样成立；MBT 和轨迹验证把模型与真实执行对上，中间靠的是一份参考模型或者一份真实日志；运行时守卫能在执行路径上拦住已经发生的调用，却给不出「不存在其他违规路径」的结论。' },
      { type: 'table', head: ['方法', '最适合的风险', '明确给不出什么'], rows: [
        ['样例测试', '边界值、数据形状', '写下的那几组之外，它没有结论'],
        ['性质测试', '边界、算术、数据形状、重试', '生成器分布之外的输入'],
        ['模型检验', '交错与竞态、重试、权限时序', '代码是否遵守模型；配置之外的规模'],
        ['定理证明', '算术与任意规模的全称命题', '运行时实现、并发时序'],
        ['MBT', '契约、数据形状、重试', '模型与实现共享同一个错误假设时，两边一起错'],
        ['轨迹验证', '契约、隐含假设、规模、数据形状', '日志里没有记录下来的执行'],
        ['精化检查', '权限、交错、契约', '真实代码是否精化了实现级规约'],
        ['运行时守卫', '重试、权限、边界', '「不存在其他违规路径」这类全称结论']
      ], caption: '这张表的用处，是防止把「用了某个方法」当成结论；每一行的第三列都要能写进报告。' },
      { type: 'p', text: '组合这些方法时，真正要判断的是两件事：在这个系统里，哪一类风险一旦发生代价最高；以及哪一类方法的前置条件你已经具备。前置条件不具备时强行上方法，只会产出一份没人能复查的材料；一个没人会跑第二次的模型，比不写还糟。' }
    ],

    l3: [
      { type: 'h', text: '从个人尝试到团队资产' },
      { type: 'p', text: '形式化方法要真正落地，通常需要三个条件：一个具体的痛点，例如重复扣款或者协议死锁；一位愿意读反例的负责人；一条能进 CI 的固定命令。模型不是一次性的作业，它的价值在于往后再改代码时，还能提醒你「这里不能这样改」。' },
      { type: 'p', text: '成本主要花在读模型、写模型的时间上，此外还有学习工具的门槛和长期维护的投入。与其把整个系统都塞进模型，不如只把代价最高的那条性质交给模型检验，其余部分交给测试、监控和代码评审。' },
      { type: 'list', items: [
        '<strong>所有者</strong>：模型、性质、运行命令和覆盖范围都有明确的维护人。',
        '<strong>入口</strong>：相关 PR 会触发检查；覆盖范围内的代码一变，就进入同步流程。',
        '<strong>口径</strong>：报告写「在 X 范围、Y 假设内没有发现反例」，并附上命令、版本和反例；不写「已证明系统没有缺陷」。',
        '<strong>复核</strong>：需求变了要留下依据，不能靠削弱性质去换取通过。'
      ] },
      { type: 'callout', tone: 'experience', title: '小模型，真问题', text: '一页纸的状态机，往往比一份没人读的大规约更有用：模型范围可以小，性质却含糊不得。' },
      { type: 'callout', tone: 'fact', title: '工业界已经这样用', text: 'Amazon 的工程师在 CACM 2015 的文章里报告，他们在多个 AWS 服务中用 TLA+ 检查分布式协议和状态机设计，靠小模型发现了深层的设计问题；但这不等于端到端证明——实现层面通常还要靠代码评审和系统测试来覆盖（<a href="https://doi.org/10.1145/2699417">Newcombe 等，2015</a>）。' },
      { type: 'p', text: '系统教材可以读 Lamport 的 <a href="https://lamport.azurewebsites.net/tla/book.html">Specifying Systems</a>。为什么值得先画一张能被检查的图，可以读 <a href="https://doi.org/10.1145/2736348">Who Builds a House without Drawing Blueprints?</a> 一文；工具的入口在 <a href="https://lamport.azurewebsites.net/tla/tools.html">TLA+ Tools</a> 页面。' },
      { type: 'callout', tone: 'sim', title: '本章组合器的范围', text: '六个场景的风险分布与八种方法的能力边界都是预置的工程经验：它既不分析你的项目，也不运行 TLA+、TLC、Lean 或任何测试。生成的计划可以拿来当讨论底稿，代替不了你对实际风险和边界的判断。' }
    ],

    report: {
      checked: '这一章检查的是一套验证计划的生成规则：六个场景各自的风险分布、八种方法各自声明覆盖的风险类型，以及两者取交集之后得到的覆盖清单与遗漏清单。',
      scope: '六场景 × 八方法 = 48 种单选组合，此外还支持任意多选；每个场景固定四类风险、权重合计 100%；方法的能力边界是写死在 kernel 里的一张表。',
      assumptions: '风险类型与方法的对应关系、以及各风险的权重，都是预置的工程经验，不是对任何真实项目的分析；「该方法能发现这类风险」只表示它有手段去看，不表示它一定找得到。',
      result: '在写明的范围内未发现反例：把六场景 × 八方法的 48 种单选全部算了一遍，没有任何单一方法的覆盖权重达到 100%（最高的三项是模型检验在权限校验占 85%、MBT 在分页游标占 80%、MBT 在支付重试幂等占 75%）；八种方法全部选中时，每个场景的覆盖权重都到 100%，未覆盖清单为空。这个结论只针对上面那张预置的规则表，不针对任何真实系统，也不代表有任何检查器跑过。',
      evidence: '页面内可复现：生成结果由场景与方法的选择状态决定；同一组合的纯文本计划由 FM.labKernels.ch10.buildPlan 按确定性算出，tools/tests/ch10.js 断言了相同输入得到逐字相同的输出。',
      unchecked: '没有运行 TLA+、TLC、Lean 或任何测试，也没有记录工具版本；不判断你的真实风险分布、团队预算与工具熟练度；不检查计划里提到的任何性质；覆盖面只到这六个场景与八种方法。'
    },

    boundary: {
      checked: [
        '六个场景各自固定四类风险，权重合计 100%；一切换场景，风险清单、建议性质与起点也跟着全变。',
        '八种方法都可以任意多选、增删；覆盖权重由「所选方法声明的风险类型」与场景风险取交集算出，覆盖权重加未覆盖权重恒等于 100%。',
        '只选一项时，计划第四节会点名写出未被覆盖的风险与权重；一个方法都不选时，未覆盖清单就是该场景的全部风险。',
        '计划正文是纯文本，完全在本地由纯函数生成，不调用 TLA+、Lean，也不访问网络。'
      ],
      unchecked: [
        '风险类型与权重是预置的教学估计，既不来自对你项目的分析，也不是行业统计。',
        '不验证计划里提到的任何性质，也不证明覆盖权重高的组合更有效。',
        '不覆盖这六个场景与八种方法之外的情况，也不评估团队预算、工具熟练度与工期。'
      ]
    },

    sources: [
      {
        label: 'Leslie Lamport · Specifying Systems',
        url: 'https://lamport.azurewebsites.net/tla/book.html',
        note: 'TLA+ 的系统性教材，内容从状态机讲到规约与证明。'
      },
      {
        label: 'Leslie Lamport · Who Builds a House without Drawing Blueprints?（CACM 2015）',
        url: 'https://doi.org/10.1145/2736348',
        note: '为什么值得先为复杂部分画一张能讨论、也能检查的蓝图。'
      },
      {
        label: 'Newcombe et al. · How Amazon Web Services Uses Formal Methods（CACM 2015）',
        url: 'https://doi.org/10.1145/2699417',
        note: '工业界报告：AWS 工程师如何在设计阶段用 TLA+ 检查真实的分布式系统。'
      }
    ],

    lab: {
      name: '六场景验证方案组合器',
      brief: '先挑一个场景，再多选几种方法，然后读这份计划：每种方法能发现什么、发现不了什么、需要哪些前置条件，以及还有什么风险没人看。计划可以整段复制走。',
      kind: 'sim',
      mount(root, api) {
        const K = FM.labKernels.ch10;
        const { esc } = FM.utils;
        const SCENARIOS = K.scenarios;
        const METHODS = K.methods;

        let scenarioId = '';
        const picked = [];

        root.innerHTML = [
          '<div class="stack plan-lab">',
          '  <div class="panel">',
          '    <div class="label">① 选择场景</div>',
          '    <div class="choices plan-scenes" data-scenes role="group" aria-label="选择工程场景"></div>',
          '  </div>',
          '  <div class="panel">',
          '    <div class="label">② 选择方法（可多选）</div>',
          '    <div class="choices plan-methods" data-methods role="group" aria-label="选择验证方法，可多选"></div>',
          '    <p class="small">八项都能选，选了就一起进计划。这里没有唯一正确答案，不同组合换来的是不同的盲区。</p>',
          '  </div>',
          '  <div class="actions">',
          '    <button type="button" class="btn secondary" data-act="all">全选八项</button>',
          '    <button type="button" class="btn secondary" data-act="clear">清空方法</button>',
          '    <button type="button" class="btn ghost" data-act="reset">重置</button>',
          '    <span class="small" data-count role="status" aria-live="polite"></span>',
          '  </div>',
          '  <div data-plan></div>',
          '</div>'
        ].join('\n');

        const scenesBox = root.querySelector('[data-scenes]');
        const methodsBox = root.querySelector('[data-methods]');
        const planBox = root.querySelector('[data-plan]');
        const countBox = root.querySelector('[data-count]');

        function scenarioButtons() {
          scenesBox.innerHTML = SCENARIOS.map((scenario) => {
            const on = scenario.id === scenarioId;
            return '<button type="button" class="choice plan-scene" data-scene="' + scenario.id + '" aria-pressed="' + on + '">' +
              '<span class="letter">' + (on ? '●' : '○') + '</span>' +
              '<span><strong>' + esc(scenario.name) + '</strong><br><span class="small">' + esc(scenario.brief) + '</span></span></button>';
          }).join('');
        }

        function methodButtons() {
          methodsBox.innerHTML = METHODS.map((method) => {
            const on = picked.indexOf(method.id) >= 0;
            return '<button type="button" class="choice plan-method" data-method="' + method.id + '" aria-pressed="' + on + '">' +
              '<span class="letter">' + (on ? '☑' : '☐') + '</span>' +
              '<span><strong>' + esc(method.name) + '</strong><br><span class="small">' + esc(method.en) + ' · ' + esc(method.cost) + '</span></span></button>';
          }).join('');
        }

        function riskLine(risks) {
          return risks.map((risk) => '<span class="plan-risk">' + esc(risk.label) + ' <em>' + risk.weight + '%</em></span>').join('');
        }

        function entryCard(entry, index) {
          const finds = entry.finds.length
            ? entry.finds.map((risk) => esc(risk.label) + '（' + risk.weight + '%）').join('、')
            : '本场景的清单里没有它直接覆盖的类型';
          const misses = entry.misses.length
            ? entry.misses.map((risk) => esc(risk.label) + '（' + risk.weight + '%）').join('、')
            : '本场景每一类它都声明覆盖，但仍受下面那句限制';
          return '<div class="plan-entry">' +
            '<div class="plan-entry-head"><strong>' + (index + 1) + ' · ' + esc(entry.name) + '</strong>' +
            '<span class="small">' + esc(entry.en) + ' · ' + esc(entry.cost) + '</span></div>' +
            '<dl class="plan-facts">' +
            '<dt>能发现什么</dt><dd>' + finds + '</dd>' +
            '<dt>发现不了什么</dt><dd>' + misses + '；' + esc(entry.limit) + '</dd>' +
            '<dt>前置条件</dt><dd>' + esc(entry.prerequisites) + '</dd>' +
            '<dt>先问一句</dt><dd>' + esc(entry.angle) + '</dd>' +
            '<dt>证据形态</dt><dd>' + esc(entry.evidence) + '</dd>' +
            '</dl></div>';
        }

        function renderPrompt() {
          planBox.innerHTML = '<div class="feedback"><strong>先选一个场景。</strong>六个场景的风险分布各不相同，同一套方法换过去，覆盖和盲区都会变。选完场景，可以一项一项加方法，也可以直接全选八项，看还剩下什么。</div>';
        }

        function renderPlan() {
          const plan = K.buildPlan(scenarioId, picked);
          const parts = [];
          parts.push('<div class="scene plan-scene-card">');
          parts.push('<div class="label">建议性质 · ' + esc(plan.scenarioName) + '</div>');
          parts.push('<p class="plan-property">' + esc(plan.property) + '</p>');
          parts.push('<div class="label">这个场景最主要的风险</div>');
          parts.push('<p class="small plan-risknote">' + esc(plan.riskNote) + '</p>');
          parts.push('<div class="plan-risks">' + riskLine(plan.risks) + '</div>');
          parts.push('<div class="label">第一步</div>');
          parts.push('<p class="small">' + esc(plan.starter) + '</p>');
          parts.push('</div>');

          parts.push('<div class="metricrow plan-metrics">');
          parts.push('<div><div class="label">已覆盖权重</div><div class="big">' + plan.coveredWeight + '%</div></div>');
          parts.push('<div><div class="label">未覆盖权重</div><div class="big">' + plan.uncoveredWeight + '%</div></div>');
          parts.push('<div><div class="label">已选方法</div><div class="big">' + plan.entries.length + ' / ' + METHODS.length + '</div></div>');
          parts.push('</div>');
          parts.push('<div class="plan-bar" role="img" aria-label="已覆盖 ' + plan.coveredWeight + '%，未覆盖 ' + plan.uncoveredWeight + '%"><span style="width:' + plan.coveredWeight + '%"></span></div>');
          parts.push('<p class="small">覆盖权重 = 所选方法声明能看的风险类型 ∩ 本场景风险类型。它衡量的是「有没有人去看」，而不是「有没有看住」。</p>');

          parts.push('<div class="feedback warn plan-always"><strong>没有任何单一方法能覆盖这个场景的全部风险。</strong>每张卡片的「发现不了什么」都写明了盲区；下面未覆盖清单里的风险，眼下没有任何方法在看。</div>');

          if (!plan.entries.length) {
            parts.push('<div class="feedback"><strong>还没有选方法。</strong>当前清单就是这个场景的全部风险；每加一项方法，都能看到它补上了哪一块、又留下哪一块。</div>');
          } else {
            parts.push('<div class="label plan-section">逐项说明</div>');
            parts.push(plan.entries.map(entryCard).join(''));
          }

          parts.push('<div class="label plan-section">未被覆盖的风险</div>');
          if (!plan.uncovered.length) {
            parts.push('<div class="feedback good"><strong>每一类风险都有方法去看。</strong>这只说明分工齐了，覆盖权重 100% 并不等于系统正确。</div>');
          } else {
            parts.push('<ul class="plan-missed">' + plan.uncovered.map((risk) => '<li><strong>' + esc(risk.label) + '（' + risk.weight + '%）</strong>' + esc(risk.note) + '</li>').join('') + '</ul>');
          }

          if (plan.suggestions.length) {
            parts.push('<p class="small">如需补强：' + plan.suggestions.map((item) => esc(item.name) + '（可再加 ' + item.gain + '%）').join('、') + '</p>');
          }

          if (plan.singlePick) {
            parts.push('<div class="feedback warm plan-single"><strong>你只选了一项方法。</strong>它留下 ' + plan.uncoveredWeight + '% 的风险权重没有任何方法去看：' +
              (plan.uncovered.length ? plan.uncovered.map((risk) => esc(risk.label)).join('、') : '（无）') + '。' +
              (plan.suggestions.length ? '下一步最值得补的是「' + esc(plan.suggestions[0].name) + '」。' : '') + '</div>');
          }

          parts.push('<div class="label plan-section">可复制的纯文本计划</div>');
          parts.push('<pre class="plan-text" id="ch10-plan-text"></pre>');
          parts.push('<div class="actions"><button type="button" class="btn secondary" data-copy-text="ch10-plan-text">复制验证计划</button>' +
            '<span class="small">复制的是上面这段纯文本；它不包含任何检查结果。</span></div>');
          planBox.innerHTML = parts.join('\n');

          const pre = planBox.querySelector('#ch10-plan-text');
          if (pre) pre.textContent = plan.text;

          countBox.textContent = '已选 ' + plan.entries.length + ' / ' + METHODS.length + ' 项方法 · 未覆盖 ' + plan.uncoveredWeight + '%';
          return plan;
        }

        function renderAll() {
          scenarioButtons();
          methodButtons();
          if (!scenarioId) {
            planBox.innerHTML = '';
            countBox.textContent = '';
            renderPrompt();
            return null;
          }
          return renderPlan();
        }

        function toggle(id) {
          const at = picked.indexOf(id);
          if (at >= 0) picked.splice(at, 1);
          else picked.push(id);
        }

        function onClick(event) {
          const target = event.target instanceof Element ? event.target : null;
          if (!target) return;

          const sceneButton = target.closest('button[data-scene]');
          if (sceneButton && scenesBox.contains(sceneButton)) {
            const id = sceneButton.dataset.scene;
            if (!K.scenarioById(id)) return;
            scenarioId = id;
            const plan = renderAll();
            if (!api.isDone()) api.complete();
            else api.announce('已选择场景：' + (plan ? plan.scenarioName : id) + '。');
            return;
          }

          const methodButton = target.closest('button[data-method]');
          if (methodButton && methodsBox.contains(methodButton)) {
            const id = methodButton.dataset.method;
            if (!K.methodById(id)) return;
            toggle(id);
            const plan = renderAll();
            if (plan && plan.entries.length && !api.isDone()) api.complete();
            else api.announce('已选 ' + picked.length + ' 项方法。');
            return;
          }

          if (target.closest('[data-act="all"]')) {
            picked.length = 0;
            METHODS.forEach((method) => picked.push(method.id));
            const plan = renderAll();
            if (plan && !api.isDone()) api.complete();
            return;
          }

          if (target.closest('[data-act="clear"]')) {
            picked.length = 0;
            renderAll();
            api.announce('已清空方法选择。');
            return;
          }

          if (target.closest('[data-act="reset"]')) {
            scenarioId = '';
            picked.length = 0;
            renderAll();
            api.announce('组合器已重置，请重新选择场景。');
          }
        }

        root.addEventListener('click', onClick);
        api.onCleanup(() => root.removeEventListener('click', onClick));

        renderAll();
      }
    }
  });
})();
