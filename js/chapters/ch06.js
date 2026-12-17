(() => {
  window.FM = window.FM || { chapters: [] };
  const FM = window.FM;
  if (!FM.labKernels) FM.labKernels = {};

  /* ------------------------------------------------------------------------
     可测逻辑：三维选型框架、8 个场景、组合评估。全部纯函数，mount 只渲染。

     这里刻意不设置「唯一正确答案」：每个场景给出主要手段、补充手段，
     以及在该场景下提供不了证据的方法。评估结果说明「这套组合覆盖了什么、
     留下了什么」，而不是判对错。
     ------------------------------------------------------------------------ */

  const AXES = [
    {
      key: 'object',
      title: '被验证对象',
      note: '你真正要检查的对象：一段函数、一个组件、整套系统、状态模型，还是一条数学命题。',
      values: ['函数', '组件', '完整系统', '状态模型', '数学命题']
    },
    {
      key: 'exploration',
      title: '探索方式',
      note: '输入、状态或执行路径按什么方式选出：手写、随机生成、由模型生成、系统穷举，还是逻辑推导。',
      values: ['具体样例', '随机生成', '模型生成', '系统探索', '逻辑证明']
    },
    {
      key: 'evidence',
      title: '证据范围',
      note: '通过之后，你实际拿到了什么：若干个跑过的样例、一条执行轨迹、一个有限模型，还是一条带前提的全称命题。',
      values: ['已运行样例', '已执行轨迹', '有限模型', '满足假设的全称命题']
    }
  ];

  const METHODS = [
    { id: 'unit', label: '单元测试', short: '单元', object: '函数', exploration: '具体样例', evidence: '已运行样例' },
    { id: 'pbt', label: '性质测试（PBT）', short: 'PBT', object: '函数', exploration: '随机生成', evidence: '已运行样例' },
    { id: 'integration', label: '集成测试', short: '集成', object: '组件', exploration: '具体样例', evidence: '已执行轨迹' },
    { id: 'e2e', label: '端到端测试（E2E）', short: 'E2E', object: '完整系统', exploration: '具体样例', evidence: '已执行轨迹' },
    { id: 'tla', label: 'TLA+ 模型检验', short: 'TLA+', object: '状态模型', exploration: '系统探索', evidence: '有限模型' },
    { id: 'lean', label: 'Lean 4 定理证明', short: 'Lean 4', object: '数学命题', exploration: '逻辑证明', evidence: '满足假设的全称命题' },
    { id: 'mbt', label: '基于模型的测试（MBT）', short: 'MBT', object: '完整系统', exploration: '模型生成', evidence: '已执行轨迹' },
    { id: 'trace', label: '轨迹验证', short: '轨迹', object: '状态模型', exploration: '模型生成', evidence: '已执行轨迹' }
  ];

  const SCENARIOS = [
    {
      id: 'sorting',
      name: '排序算法正确性',
      question: '一个订单列表排序函数，要求输出非降序，并且不丢、不重复元素。',
      failure: '某些输入下排序结果出错、元素被丢弃或被重复。',
      primary: ['pbt'],
      supports: ['unit', 'lean'],
      notes: {
        pbt: '排序是纯函数，性质（非降序 + 多重集相同）可以直接写成检查器；随机生成器能把长列表、重复值、负数都喂进去，失败时还能收缩。通过之后你拿到的是「已采样范围内没有反例」。',
        unit: '手写样例适合钉住边界与回归：空列表、单元素、全相同、恰好已排序。它不负责扩大覆盖，只负责防止回退。',
        lean: '如果算法里有一处逻辑本身可疑（例如归并的分段不变量），可以把这一步抽成数学命题单独证明；但要证明整个命令式实现对任意列表都正确，成本远高于用生成器跑几十万组。'
      },
      limits: {
        tla: '排序没有并发交错，也没有消息重排；状态模型在这里能表达的只是「排序前后元素不变」，换来的证据比直接用性质检查弱。',
        e2e: '从页面点到下单的完整流程会经过排序，但一次 E2E 只在一条具体数据上跑；它说明的是「这条数据下页面正常」。'
      }
    },
    {
      id: 'oversell',
      name: '多线程库存超卖',
      question: '两个请求同时扣同一件商品的库存，担心扣成负数。',
      failure: '读—检查—写不在同一个原子边界内，两个请求都通过了检查，库存被扣了两次。',
      primary: ['tla'],
      supports: ['integration', 'trace', 'pbt'],
      notes: {
        tla: '超卖的根因是交错：读、检查、写三步之间允许别的请求插进来。把这三个动作写进状态模型，BFS 会把所有可达交错走一遍，找到「两个都检查通过」的最短反例。',
        integration: '模型能指出反例，却答不出目标数据库在这个隔离级别下是否真的允许这种交错。只有在真实数据库上并发跑几十个请求，才能确认条件更新、锁或事务边界确实生效。',
        trace: '上线后把真实请求日志映射成「读 / 检查 / 写」事件，逐步对照规约，可以判断某次超卖是否走了模型禁止的路径——前提是日志里带请求 ID 与前后库存。',
        pbt: '把并发压测写成有状态性质测试：随机交错执行 N 个操作后，检查「成功售出数 ≤ 初始库存」。它覆盖实现层面的大量交错组合，与模型检验互补：一个查设计，一个查代码。'
      },
      limits: {
        unit: '单线程单元测试里根本不存在交错：两个请求总是顺序执行，这条超卖路径永远走不到。',
        lean: 'Lean 能证明扣减函数的算术性质，但「谁先读、谁后写」不在它的证明对象里；交错要么建模成状态机，要么在真实并发下跑出来。'
      }
    },
    {
      id: 'db-tx',
      name: '数据库事务',
      question: '转账在一个事务里更新两行余额，担心隔离级别不够导致丢失更新。',
      failure: '两个事务读到旧余额各自写回，一笔更新被覆盖；或者读到写了一半的中间状态。',
      primary: ['tla', 'integration'],
      supports: ['mbt', 'trace'],
      notes: {
        tla: '把隔离级别写成允许的交错集合（谁先提交、能读到哪个版本），模型检验能回答这套级别下「丢失更新」是否可达；换一个级别，允许的交错集合就变了。',
        integration: '隔离级别的真实语义由数据库实现决定，文档只是文档。在目标数据库与目标版本上并发跑事务，才能确认条件更新、行锁与重试逻辑按预期工作。',
        mbt: '事务状态机（开始、读、写、提交、回滚）可以驱动测试驱动器生成序列，覆盖「先写后读」「回滚后再写」这类手写样例常漏的组合。',
        trace: '把数据库审计日志或应用日志映射成读写事件，就能复核生产上有没有出现过模型不允许的提交顺序。'
      },
      limits: {
        unit: '事务语义来自数据库，与你的函数无关；用测试替身跑单元测试，只能验证调用顺序，验证不了隔离级别。',
        lean: '把某个数据库的 MVCC 实现逐条形式化，成本极高。Lean 在这里能做的是证明抽象事务语义（例如可串行化判定的算法），不是证明你的数据库遵守它。'
      }
    },
    {
      id: 'message-dup',
      name: '消息重复投递',
      question: '消息队列按至少一次投递，消费者可能重复收到同一条消息。',
      failure: '同一条消息被处理了两次，积分或库存被重复扣减。',
      primary: ['tla'],
      supports: ['pbt', 'integration', 'trace'],
      notes: {
        tla: '投递语义、重试与去重状态可以写成状态机：消息能重复到达，去重记录可能晚于副作用提交。模型检验能找出「副作用已提交、去重记录还没提交」的那个窗口。',
        pbt: '把「同一条消息处理两次的结果等于处理一次」写成性质，随机生成去重键与到达顺序，能在实现层面反复验证幂等。',
        integration: '只有在真实中间件（重投、分区、再均衡）上跑一遍，才能确认去重键跨实例生效，而不只是单进程内存里去重。',
        trace: '在生产日志里找同一 message id 的多条记录，检查副作用是否只发生一次；这要求日志带上 message id 与副作用记录。'
      },
      limits: {
        e2e: '一次端到端流程只走一条消息，手写样例碰不到重复投递这类概率事件。',
        lean: '可以把去重函数证明成幂等；但「去重表与业务写入是否在同一事务里提交」是架构问题，不是函数等式问题。'
      }
    },
    {
      id: 'payment-idempotence',
      name: '支付请求幂等性',
      question: '客户端超时重试，同一个支付请求可能被提交多次。',
      failure: '同一笔订单被扣两次款；或者第二次请求返回失败，而第一次其实已经成功。',
      primary: ['pbt', 'tla'],
      supports: ['integration', 'lean', 'trace'],
      notes: {
        pbt: '把「同一个 idempotency key 执行两次等于执行一次」写成性质，用生成器造出乱序重试、并发重试与部分失败，直接检查返回值与账户余额。',
        tla: '超时与重试会引入「请求已到达、响应丢失」的状态；把它写进模型，可以检查是否所有重试路径都收敛到同一个终态。',
        integration: '幂等键最终落在存储里：唯一索引、事务边界、过期策略，都得在真实数据库与真实支付网关上验证。',
        lean: '如果幂等性由一段纯函数（请求签名、键派生、状态归并）保证，可以把它证明成定理；证明对象是这段函数，不是整条链路。',
        trace: '核对生产日志里同一 idempotency key 的多条记录，确认只扣了一次款；这依赖日志带上 key、金额与前后余额。'
      },
      limits: {
        unit: '只测一次调用，测不到「调用两次」才暴露的问题；用替身也看不到唯一索引冲突。',
        e2e: '重试发生在网络层，正常流程不会触发它；除非专门注入超时，否则跑多少遍都碰不到。'
      }
    },
    {
      id: 'approval',
      name: '权限与审批控制',
      question: '高风险操作必须先审批，担心存在绕过审批的执行路径。',
      failure: '某个操作序列能让未审批的请求直接执行，或者审批人批准了自己的申请。',
      primary: ['tla'],
      supports: ['mbt', 'unit', 'lean'],
      notes: {
        tla: '「任何执行都经过审批」是状态模型上的不变量：把申请、审批、执行、撤销写成动作，BFS 可以直接回答「未审批即执行」是否可达，并给出最短路径。',
        mbt: '有了审批状态机，就能生成合法与非法的操作序列，驱动真实 API 逐条执行，看实现能不能在非法序列上正确拒绝。',
        unit: '策略判定通常是一个纯函数（角色、资源、动作 → 允许/拒绝），表驱动样例能钉住每条规则与典型越权组合。',
        lean: '策略函数若足够核心（例如「审批人不能是申请人」这类结构性约束），可以证明它对所有输入成立；它证明的是判定函数，不是权限系统。'
      },
      limits: {
        e2e: '在页面上点一遍，只能证明这条路径走得通，证明不了「不存在其他路径」；绕过往往发生在没人点的接口上。',
        pbt: '随机生成的操作序列大多非法，很容易被拒绝，反而探不到深层的合法路径；这里只有按状态机生成才有意义。'
      }
    },
    {
      id: 'float',
      name: '浮点数计算',
      question: '金额与费率都用双精度浮点计算，担心累加误差与比较失效。',
      failure: '0.1 + 0.2 不等于 0.3；大数加小数时小数被吞掉；用 == 比较浮点导致分支走错。',
      primary: ['pbt'],
      supports: ['unit', 'integration'],
      notes: {
        pbt: '把「误差在给定容差内」「结果单调」「交换律在容差内成立」写成性质，再随机生成跨数量级的输入，很快就能找到精度边界。',
        unit: '钉住已知边界值：极小值、极大值、正好落在舍入中点、NaN 与无穷。这些取值随机生成器不保证覆盖。',
        integration: '浮点结果最终落在数据库字段与序列化格式上：精度会不会被截断、十进制与二进制如何互转，只有在真实存储上才看得见。'
      },
      limits: {
        lean: 'Lean 有浮点类型，也能对浮点的数学模型证明性质；但把真实硬件的 IEEE-754 语义完整形式化是另一件事，成本极高，不是一条常规路线。本课程不声称做到。',
        tla: '浮点误差与交错无关；写状态模型也拿不到任何关于数值精度的证据。'
      }
    },
    {
      id: 'ui-purchase',
      name: 'UI 完整购买流程',
      question: '从商品页一路走到下单成功，担心按钮没有触发请求，或者页面状态不同步。',
      failure: '按钮没绑事件；请求发出去了页面却没更新；失败之后仍然显示成功。',
      primary: ['e2e'],
      supports: ['mbt', 'integration', 'unit'],
      notes: {
        e2e: '只有真实浏览器能把渲染、事件绑定与网络串起来；这类缺陷也没有别的观察面。',
        mbt: '购买流程本身就是状态机（浏览、加购、下单、支付、完成），可以生成路径来驱动 E2E，覆盖手写脚本常漏的分支组合。',
        integration: '用集成测试钉住页面背后的接口约定（字段、错误码、幂等键），比在 E2E 里排查便宜得多。',
        unit: '按钮点击后的状态归约、格式化和校验大多是纯函数，单元测试能覆盖大量输入；但它测不到「按钮有没有绑上」。'
      },
      limits: {
        tla: '模型能证明流程设计里没有非法转换，却证明不了浏览器里那个按钮是不是真的会调用接口。',
        lean: '把 DOM 渲染与设计稿形式化，收益远低于成本；这类问题只能靠真实渲染与交互检查。'
      }
    }
  ];

  function methodById(id) {
    return METHODS.find(function (item) { return item.id === id; }) || null;
  }

  function scenarioById(id) {
    return SCENARIOS.find(function (item) { return item.id === id; }) || null;
  }

  /** 选中方法在三条轴上的覆盖情况：分子分母都由引擎的 coverage 算出。 */
  function axisCoverage(selectedIds) {
    const picks = (selectedIds || []).map(methodById).filter(Boolean);
    const result = {};
    for (const axis of AXES) {
      const observed = picks.map(function (method) { return method[axis.key]; });
      result[axis.key] = Object.assign(
        { title: axis.title, values: axis.values.slice() },
        FM.engine.coverage(observed, axis.values)
      );
    }
    return result;
  }

  /**
   * 评估一个场景的选择。不返回「对 / 错」，只返回角色、覆盖与未覆盖项。
   * primary  选中了主要手段
   * support  选中了补充手段
   * stretch  说不出坏话、但也补不上这块的缺口（按轴推导）
   * mismatch 该场景下提供不了对应证据（limits 里写明理由）
   */
  function evaluate(scenarioId, selectedIds) {
    const scenario = scenarioById(scenarioId);
    if (!scenario) return null;
    const chosen = (selectedIds || []).filter(function (id) { return Boolean(methodById(id)); });
    const roles = chosen.map(function (id) {
      const method = methodById(id);
      if (scenario.limits[id]) {
        return { id: id, label: method.label, role: 'mismatch', note: scenario.limits[id] };
      }
      if (scenario.primary.indexOf(id) >= 0) {
        return { id: id, label: method.label, role: 'primary', note: scenario.notes[id] || '' };
      }
      if (scenario.supports.indexOf(id) >= 0) {
        return { id: id, label: method.label, role: 'support', note: scenario.notes[id] || '' };
      }
      return {
        id: id,
        label: method.label,
        role: 'stretch',
        note: '这种方法检查的是「' + method.object + '」上的「' + method.exploration + '」，证据止于「' + method.evidence +
          '」；它不直接覆盖这个场景的主要失败（' + scenario.failure + '），只能作为旁证。'
      };
    });

    const coverage = axisCoverage(chosen);
    const gaps = [];
    for (const axis of AXES) {
      const missed = coverage[axis.key].missed;
      if (missed.length) gaps.push(axis.title + '未覆盖：' + missed.join('、'));
    }

    const missingPrimary = scenario.primary.filter(function (id) { return chosen.indexOf(id) < 0; });
    const parts = [];
    if (!chosen.length) {
      parts.push('你还没有选任何方法。');
    } else {
      const primaryLabels = scenario.primary.map(function (id) { return methodById(id).label; });
      parts.push('这个场景的主要手段是 ' + primaryLabels.join(' 或 ') + '，这类方法直接检查的正是「' + scenario.failure + '」。');
      const primaryChosen = roles.filter(function (item) { return item.role === 'primary'; });
      const supportChosen = roles.filter(function (item) { return item.role === 'support'; });
      const mismatchChosen = roles.filter(function (item) { return item.role === 'mismatch'; });
      if (primaryChosen.length) {
        parts.push('你选中的 ' + primaryChosen.map(function (item) { return item.label; }).join('、') + ' 给出了这一类证据。');
      } else {
        parts.push('你选的方法里没有主要手段，剩下的组合覆盖不到这条失败路径。');
      }
      if (supportChosen.length) {
        parts.push('补充：' + supportChosen.map(function (item) { return item.label; }).join('、') + ' 换了一个对象或一种证据，正好接上主要手段够不到的那一段。');
      }
      if (mismatchChosen.length) {
        parts.push('注意：' + mismatchChosen.map(function (item) { return item.label; }).join('、') + ' 在这个场景里提供不了对应证据（理由见下）。');
      }
      if (missingPrimary.length && primaryChosen.length) {
        parts.push('另一种主要手段 ' + missingPrimary.map(function (id) { return methodById(id).label; }).join('、') + ' 没有被选中，这一类证据仍然空白。');
      }
    }

    return {
      scenarioId: scenario.id,
      name: scenario.name,
      question: scenario.question,
      failure: scenario.failure,
      primary: scenario.primary.slice(),
      supports: scenario.supports.slice(),
      selected: chosen.slice(),
      roles: roles,
      coverage: coverage,
      gaps: gaps,
      missingPrimary: missingPrimary,
      summary: parts.join('')
    };
  }

  /**
   * 整份方案的汇总：所有已提交场景用到的轴值并集，以及哪些场景还缺主要手段。
   * 分母固定是三条轴的完整取值集合，所以「覆盖率」有明确含义。
   */
  function portfolio(answers) {
    const submitted = answers && typeof answers === 'object' ? answers : {};
    const used = [];
    let submittedCount = 0;
    let missingPrimaryCount = 0;
    const perScenario = [];
    for (const scenario of SCENARIOS) {
      const chosen = Array.isArray(submitted[scenario.id]) ? submitted[scenario.id] : null;
      if (!chosen) continue;
      submittedCount += 1;
      for (const id of chosen) if (used.indexOf(id) < 0) used.push(id);
      const missing = scenario.primary.filter(function (id) { return chosen.indexOf(id) < 0; });
      if (missing.length) missingPrimaryCount += 1;
      perScenario.push({ id: scenario.id, name: scenario.name, selected: chosen.slice(), missingPrimary: missing });
    }
    const coverage = axisCoverage(used);
    return {
      submittedCount: submittedCount,
      totalScenarios: SCENARIOS.length,
      methodsUsed: used,
      distinctMethods: used.length,
      coverage: coverage,
      missingPrimaryCount: missingPrimaryCount,
      perScenario: perScenario
    };
  }

  function toggle(list, id) {
    const current = Array.isArray(list) ? list.slice() : [];
    const index = current.indexOf(id);
    if (index >= 0) current.splice(index, 1);
    else current.push(id);
    return current;
  }

  FM.labKernels.ch06 = {
    axes: AXES,
    methods: METHODS,
    scenarios: SCENARIOS,
    methodById: methodById,
    scenarioById: scenarioById,
    axisCoverage: axisCoverage,
    evaluate: evaluate,
    portfolio: portfolio,
    toggle: toggle
  };

  FM.chapters.push({
    id: 'ch06',
    order: 9,
    phase: 3,
    stage: '选择方法',
    nav: '两把尺子怎么选',
    title: 'TLA+ 和 Lean 4，各自在回答什么？',
    lede: '一个追问「是否存在违反性质的执行顺序」，一个追问「是否对所有合法输入都成立」。问题不同，该选的方法也不同。',
    conclusion: 'TLA+ 把并发与异常顺序写成状态机，让 TLC / Apalache 去找反例，或用 TLAPS 写分层证明；Lean 4 为「对任意规模都成立」的命题构造证明项，再交给内核检查。但真正要选的不是两个工具，而是三个坐标：被验证对象、探索方式、证据范围。同一份需求常常需要几种方法接力，而每种方法都会在某个坐标上留下空白。',
    story: '同一笔库存扣减，两位工程师起了争执。一位说：「问题出在 A 读取之后、提交之前，B 也把库存读走了。」另一位说：「我的扣减函数对任意 <code>x</code>、<code>y</code> 都满足 <code>y ≤ x ⇒ x − y ≥ 0</code>，这里根本没有错。」他们说的，是同一个问题吗？',

    frame: {
      object: '同一个业务需求下，要检查的对象可能是函数、组件、完整系统、状态模型或数学命题。',
      property: '你要排除的失败是哪一种：某组输入算错，某种执行顺序让系统进入坏状态，还是某条数学命题不成立。',
      exploration: '具体样例、随机生成、模型生成、系统探索、逻辑证明，这五种探索方式覆盖的空间互不相同。',
      oracle: '每种方法自带判断依据：期望值、性质检查器、不变量、内核的类型检查，能判定的东西各不相同。',
      evidence: '证据范围分四档：已运行样例、已执行轨迹、有限模型、满足假设的全称命题；它们不能互相替代。'
    },

    predict: {
      question: '最担心的是两个支付请求以某种交错顺序执行，导致同一订单被扣两次款。应该先从哪里入手？',
      choices: [
        '先建模请求的交错与订单状态，用 TLA+ / TLC 找反例',
        '只要证明扣款函数对任意整数都满足减法性质就够了',
        '把并发 UI 的截图测试多加几百张'
      ],
      answer: 0,
      why: '竞态来自多个动作的交错；扣款函数的算术定理不涉及「谁先读、谁先写、哪次写入生效」。所以要先写清要排除哪一种失败，再挑工具。'
    },

    terms: [
      { term: '模型检验（Model Checking）', def: '在给定的有限模型和配置范围内系统地探索可达状态，寻找违反性质的状态或执行。' },
      { term: '定理证明（Theorem Proving）', def: '把命题形式化，按推理规则构造证明项，再交内核检查。Lean 4 属于这一类。' },
      { term: '反例轨迹（Counterexample Trace）', def: '从初始状态走到违规状态的一串动作；修复后可将它变成回归测试。' },
      { term: '轨迹验证（Trace Validation）', def: '把真实执行记录映射到模型，检查观察到的轨迹是否落在规约允许的范围内。' },
      { term: '基于模型的测试（MBT）', def: '从模型生成测试轨迹，在实际实现上执行并比较结果，用来发现模型与代码的分歧。' }
    ],

    l1: [
      { type: 'p', text: '同样一句「库存不能为负」，可以拆成两种问法。第一种问法：是否存在某种执行顺序——A 读完、B 也读、随后两人分别提交——会让系统走到库存为负的状态？TLA+ 把系统写成由状态和动作组成的模型，TLC 这类模型检验器系统地探索可达状态与交错；一旦发现问题，它就给出从初始状态走到违规状态的反例轨迹。' },
      { type: 'p', text: '第二种问法：对任意满足 <code>y ≤ x</code> 的整数，是否都有 <code>x − y</code> ≥ 0？这是全称命题，与具体是哪两个请求、按哪种顺序执行无关。Lean 4 把它写成一个类型，再检查这个类型下是否构造得出证明项。证明覆盖任意大的数字，但不会替你枚举线程交错。' },
      { type: 'p', text: '所以不必急着问「哪个更强」，先判断三件事：' },
      { type: 'list', items: [
        '<strong>被验证对象</strong>是一个函数、一个组件、整套系统、一份状态模型，还是一条数学命题？',
        '<strong>探索方式</strong>要手写样例、随机生成输入、由模型生成轨迹、系统穷举状态，还是做逻辑推导？',
        '<strong>证据范围</strong>你要的是「这些样例跑过了」、「这条轨迹合法」、「这个有限模型里没有坏状态」，还是「满足前提的任意输入都成立」？'
      ] },
      { type: 'p', text: '决定方法的是这三个问题合在一起，而不是「先选工具再找问题」。下面的选择器摆出 8 个真实场景：每个场景往往需要两种以上方法接力，选法不同，你能下的结论也不同。' }
    ],

    l2: [
      { type: 'h', text: '三维框架：被验证对象、探索方式、证据范围' },
      { type: 'p', text: '把各种方法排成「弱 → 强」并不成立：一种方法既可以只检查一个小函数，也可以检查整个系统；既可以随机采样，也可以做逻辑证明。真正决定强弱的是三个坐标的组合。下面这张表把教材里出现过的方法放进同一个坐标系，每一格写的都是该方法实际能提供什么。' },
      { type: 'table', head: ['方法', '被验证对象', '探索方式', '证据范围', '通过之后仍不知道'], rows: [
        ['单元测试', '函数', '具体样例', '已运行样例', '没写到的输入'],
        ['性质测试 PBT', '函数', '随机生成', '已运行样例', '生成器没覆盖的分布'],
        ['集成测试', '组件', '具体样例', '已执行轨迹', '其他依赖状态与顺序'],
        ['端到端测试 E2E', '完整系统', '具体样例', '已执行轨迹', '没走过的用户路径'],
        ['TLA+ 模型检验', '状态模型', '系统探索', '有限模型', '配置之外的规模；代码是否遵守模型'],
        ['Lean 4 定理证明', '数学命题', '逻辑证明', '满足假设的全称命题', '命题是否符合需求；运行时实现'],
        ['MBT', '完整系统', '模型生成', '已执行轨迹', '没有生成的轨迹'],
        ['轨迹验证', '状态模型', '模型生成', '已执行轨迹', '日志没记录的动作与交错']
      ], caption: '同一行里的「证据范围」写的是该方法的通过条件，不是它的宣传语。' },
      { type: 'p', text: '这张表里最容易被误读的一句话是「Lean 覆盖所有输入，所以最强」。它的证据范围确实最宽，但能处理的对象只有数学命题：如果你的失败来自两个请求的交错，那条命题根本描述不了这类失败。反过来，TLA+ 的有限模型结论也不能推广到「任意规模的系统」，配置之外仍是空白。' },
      { type: 'h', text: '同一笔转账，两种说法' },
      { type: 'p', text: 'Alice 有 70 元、Bob 有 30 元。两种写法都在谈「转账后总额守恒」，区别在于一边把金额逐个放进初始状态，另一边把「任意金额」写进命题。' },
      { type: 'code', lang: 'tla+', code: "Init == alice = 70 /\\ bob = 30\nTransfer(amt) ==\n  /\\ amt \\in 1..100\n  /\\ amt <= alice\n  /\\ alice' = alice - amt\n  /\\ bob'   = bob + amt\nNext == \\E amt \\in 1..100 : Transfer(amt)\nSafety == alice >= 0 /\\ alice + bob = 100", caption: 'BankTransfer.tla 核心：金额逐个枚举进状态。开发期用 TLC 2026.12.16（完整版本号 2026.12.16.022133）校验' },
      { type: 'code', lang: 'lean', code: "def transfer (src dst amount : Nat) : Nat × Nat :=\n  (src - amount, dst + amount)\n\ntheorem transfer_preserves_total\n    (src dst amount : Nat) (h : amount ≤ src) :\n    (transfer src dst amount).1 + (transfer src dst amount).2\n      = src + dst := by\n  simp [transfer]\n  omega", caption: 'BankTransfer.lean：对任意 Nat 的全称命题。开发期用 Lean 4.37.0 编译通过' },
      { type: 'p', text: 'TLA+ 这一版在开发时交给 TLC 探索：保留守卫时共 71 个可达状态、没有违规；去掉守卫后，一步就能找到 <code>amt = 71</code> 的反例（alice = −1，bob = 101）。Lean 这一版先用 <code>simp [transfer]</code> 展开定义，再由 <code>omega</code> 借助前提 <code>h</code> 闭合目标。前提不能省：取 src = 0、dst = 0、amount = 1，<code>Nat</code> 减法在 0 处截断，总额守恒便不成立。' },
      { type: 'callout', tone: 'warn', title: '两个工具都只验证你写下的东西', text: '模型漏了变量、需求写错或代码偏离模型，工具都不会自动提醒。方法组合的意义正在于此：让不同的对象与证据互相补位，而不是指望某一种方法覆盖全部。' }
    ],

    l3: [
      { type: 'h', text: '动作、时间与有限边界' },
      { type: 'p', text: 'TLA+ 把一次执行看作状态序列，用动作公式描述相邻状态之间的关系。安全性写成 <code>[]</code> 公式，活性写成 <code>&lt;&gt;</code> 公式；常见规约 <code>Spec == Init /\\ [][Next]_vars</code> 表示初态满足 Init，此后每一步要么执行 Next，要么保持 vars 不变。TLC 对固定配置做穷尽的有限探索，到达固定点后，它能给出的结论是「这个有限模型里没有反例」。把具体数字换成未定参数之后，有限枚举不再覆盖所有情况，这时要改用 Apalache 的归纳不变量或 TLAPS 的证明。' },
      { type: 'h', text: 'TLC、Apalache、TLAPS 的分工与限制' },
      { type: 'list', items: [
        '<strong>TLC</strong>：显式枚举状态。它在给定的有限配置内检查安全性与活性，给出可达状态数与反例；主要瓶颈是状态爆炸。',
        '<strong>Apalache</strong>：把有界执行与（部分）归纳不变量翻译成 SMT 约束，对整数约束较多的规约往往更有效；它不能直接替代 TLC，官方也把它描述成仍在发展中的工具。',
        '<strong>TLAPS</strong>：分层证明系统，能为参数化的无限行为写证明；但写证明的代价远高于跑一次模型检验。'
      ] },
      { type: 'p', text: 'Lean 4 走的是类型论路线：依赖类型、命题即类型（Curry–Howard），策略与自动化负责构造证明项，内核只负责检查。定理 <code>transfer_preserves_total</code> 中的 <code>h : amount ≤ src</code> 是显式前提；<code>#print axioms</code> 能列出它用到的公理。策略与精化过程可能相当聪明，也难免出错，但它们交出的是内核按规则检查过的项。' },
      { type: 'h', text: '为什么组合不是「把强的方法都加上」' },
      { type: 'p', text: '每种方法都有成本，而成本落在不同的地方。PBT 的成本主要在写生成器与性质：性质写弱了，跑一百万组也只是重复确认一件不重要的事。模型检验的成本在建模与状态规模：变量多一个数量级，探索时间就可能从几秒变成跑不完。精化证明的成本在证明义务：每个模块、每处数据结构都要证，改一行实现可能要重做一片证明。方法组合要回答的是「哪一段证据还空着，补上它值不值得」，而不是「还能不能再加一个工具」。' },
      { type: 'p', text: '另外，坐标之间并不独立。把被验证对象从「函数」上移到「状态模型」，能表达交错，但代价是丢掉实现细节；把证据范围从「已执行轨迹」推到「全称命题」，能覆盖任意输入，但前提往往正好假设掉了最想检查的那部分现实。选型时该看的是这种交换，而不是某个方法的名字。' },
      { type: 'callout', tone: 'fact', title: '开发时的校验范围', text: 'v1 用 TLC 2026.12.16（完整版本号 2026.12.16.022133，即 v1.8.0 的滚动版 CalVer）校验了 Order.tla、AgentSave.tla、BankTransfer.tla 及故障变体，用 Lean 4.37.0 校验了 transfer_preserves_total 等教学定理。这些校验都在开发阶段完成，对象是教学片段与模型，既不是网页上的实时运行，也不构成对生产系统的证明。' }
    ],

    report: {
      checked: '8 个真实场景下，学习者选择的方法组合在三条轴（被验证对象、探索方式、证据范围）上的覆盖情况，以及每种方法在该场景下能提供哪些证据、提供不了哪些证据。',
      scope: '8 个固定场景、8 种可选方法；每条轴的取值集合固定（被验证对象 5 个、探索方式 5 个、证据范围 4 个），覆盖率的分母就是这些取值。',
      assumptions: '不同方法的互补关系是按教学需要整理的；场景描述是简化后的工程问题，不含具体系统的实现细节。三条轴上的归类是教学约定，不是工具能力的正式定义。',
      result: '在写明的范围内未发现反例：这里没有「正确答案」可判，实验给出的是每个组合覆盖了哪几条轴、哪些轴值仍是空白。任何单一方法都会在至少一条轴上留下缺口（例如 PBT 的证据范围停在已运行样例，模型检验停在有限模型）。',
      evidence: '页面显示当前选择在三条轴上命中的个数与分母（由 FM.engine.coverage 计算得出），以及每个场景的「主要 / 补充 / 不适用」判定及其理由；整份方案可以导出。',
      unchecked: '不判断你的项目应当采用哪种方法；场景里的工程结论不构成架构决策；网页实验不运行 TLC、Apalache、TLAPS 或 Lean 内核，也不检查模型与真实代码是否一致。'
    },

    boundary: {
      checked: [
        '8 个场景各自的主要手段与补充手段、每条轴上的覆盖计数，都由页面内的 JavaScript 按 FM.engine.coverage 实时算出。',
        '每个场景都可以任选多种方法，评估结果说明「这套组合覆盖了什么、还缺什么」，不判对错。',
        '对比对象是 TLA+ 状态机（TLC / Apalache / TLAPS）与 Lean 4 证明助手；银行转账片段沿用开发期记录的校验范围：带守卫的 BankTransfer.tla 经 TLC 探索 71 个可达状态、没有违规，去掉守卫后一步就找到了 amt = 71 的反例。'
      ],
      unchecked: [
        '不判断你的项目究竟该用哪种方法；场景里的建议依赖情境，不构成自动化的架构决策。',
        '网页实验不运行 TLC、Apalache、TLAPS 或 Lean 内核，也不检查模型与真实代码是否一致。',
        '不涵盖 Alloy、SMT 求解器、静态分析等其他方法的完整选型。'
      ]
    },

    sources: [
      { label: 'Leslie Lamport · Specifying Systems', url: 'https://lamport.azurewebsites.net/tla/book.html', note: 'TLA+ 系统教材，讲解状态机、动作、时序逻辑、公平性与证明。' },
      { label: 'Leslie Lamport · TLA+ Tools（TLC / Apalache / TLAPS）', url: 'https://lamport.azurewebsites.net/tla/tools.html', note: '官方工具说明：TLC 做显式状态的模型检验；Apalache 用 SMT 做有界检查与不变量检查；TLAPS 是分层证明系统。' },
      { label: 'Theorem Proving in Lean 4 · Avigad、de Moura、Kong、Ullrich', url: 'https://lean-lang.org/theorem_proving_in_lean4/', note: 'Lean 4 官方教程；依赖类型、命题即类型、策略与公理等概念的主要参考。' },
      { label: 'Hillel Wayne · Learn TLA+', url: 'https://learntla.com/', note: '面向工程师的 TLA+ 实践材料，涵盖建模模式，以及怎样寻找有效的小模型。' }
    ],

    lab: {
      name: '验证方法组合选择器',
      brief: '8 个场景，每个都可以勾选多种方法。提交后页面会说明这套组合覆盖了哪几条轴、留下哪些空白，而不是判对错。',
      kind: 'real',
      mount(root, api) {
        const K = FM.labKernels.ch06;
        const state = { current: 0, answers: {}, submitted: {} };

        root.innerHTML = [
          '<div class="stack ch06-lab">',
          '  <div class="panel">',
          '    <div class="label">三条独立的轴</div>',
          '    <div class="ch06-axes" data-axes></div>',
          '  </div>',
          '  <div class="panel">',
          '    <div class="label">选一个场景，勾上你打算用的方法（可多选）</div>',
          '    <div class="ch06-nav" data-nav role="group" aria-label="场景"></div>',
          '    <div class="ch06-scene" data-scene></div>',
          '    <div class="actions">',
          '      <button type="button" class="btn" data-submit>提交这个场景</button>',
          '      <button type="button" class="btn secondary" data-clear>清空本场景</button>',
          '      <button type="button" class="btn ghost" data-prev>← 上一个</button>',
          '      <button type="button" class="btn ghost" data-next>下一个 →</button>',
          '    </div>',
          '    <div class="feedback" data-note role="status" aria-live="polite"></div>',
          '  </div>',
          '  <div class="panel">',
          '    <div class="label">整份方案</div>',
          '    <div class="metricrow" data-summary></div>',
          '    <div class="ch06-bars" data-bars></div>',
          '    <div class="feedback" data-portfolio role="status" aria-live="polite"></div>',
          '  </div>',
          '</div>'
        ].join('\n');

        const q = (selector) => root.querySelector(selector);
        const axesEl = q('[data-axes]');
        const navEl = q('[data-nav]');
        const sceneEl = q('[data-scene]');
        const noteEl = q('[data-note]');
        const summaryEl = q('[data-summary]');
        const barsEl = q('[data-bars]');
        const portfolioEl = q('[data-portfolio]');

        axesEl.innerHTML = K.axes.map((axis) =>
          '<div class="ch06-axis"><strong>' + axis.title + '</strong><p class="small">' + axis.note + '</p>' +
          '<p class="ch06-values">' + axis.values.map((v) => '<span class="ch06-val">' + v + '</span>').join('') + '</p></div>'
        ).join('');

        navEl.innerHTML = K.scenarios.map((scenario, index) =>
          '<button type="button" class="btn secondary ch06-navbtn" data-scenario="' + index + '" aria-pressed="false">' +
          (index + 1) + ' · ' + scenario.name + '</button>'
        ).join('');

        function setFeedback(el, title, body, tone) {
          el.className = 'feedback' + (tone ? ' ' + tone : '');
          const strong = document.createElement('strong');
          strong.textContent = title;
          const span = document.createElement('span');
          span.textContent = ' ' + body;
          el.replaceChildren(strong, span);
        }

        function renderNav() {
          navEl.querySelectorAll('[data-scenario]').forEach((button) => {
            const index = Number(button.dataset.scenario);
            button.setAttribute('aria-pressed', String(index === state.current));
            button.classList.toggle('ch06-done', Boolean(state.submitted[K.scenarios[index].id]));
          });
        }

        function renderScene() {
          const scenario = K.scenarios[state.current];
          const chosen = state.answers[scenario.id] || [];
          const result = state.submitted[scenario.id];

          sceneEl.innerHTML = [
            '<p class="ch06-qtitle"><strong>' + (state.current + 1) + ' / ' + K.scenarios.length + ' · ' + scenario.name + '</strong></p>',
            '<p>' + scenario.question + '</p>',
            '<p class="small">主要担心的失败：' + scenario.failure + '</p>',
            '<div class="ch06-methods" role="group" aria-label="选择验证方法">',
            K.methods.map((method) => {
              const on = chosen.indexOf(method.id) >= 0;
              return '<button type="button" class="choice ch06-method" data-method="' + method.id + '" aria-pressed="' + on + '">' +
                '<span class="letter">' + (on ? '☑' : '☐') + '</span>' +
                '<span><strong>' + method.label + '</strong><br><span class="small">对象：' + method.object +
                ' · 探索：' + method.exploration + ' · 证据：' + method.evidence + '</span></span></button>';
            }).join(''),
            '</div>',
            '<div class="ch06-result" data-result>' + (result ? resultHTML(result) : '') + '</div>'
          ].join('\n');
        }

        function resultHTML(result) {
          const roleLabel = { primary: '主要手段', support: '补充手段', stretch: '旁证', mismatch: '这块给不出证据' };
          const rows = result.roles.map((role) =>
            '<li class="ch06-role is-' + role.role + '"><strong>' + roleLabel[role.role] + ' · ' + role.label + '</strong><span>' + role.note + '</span></li>'
          ).join('');
          const bars = K.axes.map((axis) => {
            const cov = result.coverage[axis.key];
            const percent = Math.round(cov.rate * 100);
            return '<div class="ch06-bar"><span class="ch06-bar-label">' + axis.title + '</span>' +
              '<span class="ch06-track" aria-hidden="true"><i style="width:' + percent + '%"></i></span>' +
              '<span class="ch06-bar-num">' + cov.hit + ' / ' + cov.total + '</span></div>';
          }).join('');
          const gaps = result.gaps.length
            ? '<p class="small ch06-gaps">空白：' + result.gaps.join('；') + '</p>'
            : '<p class="small ch06-gaps">三条轴上的取值都出现过。注意这只说明「每种取值都碰过」，并不说明每条轴都被完整覆盖。</p>';
          return '<div class="feedback ch06-explain"><strong>这套组合覆盖了什么</strong><span>' + result.summary + '</span></div>' +
            '<ul class="ch06-roles">' + (rows || '<li class="small">没有选中任何方法。</li>') + '</ul>' +
            '<div class="ch06-bars">' + bars + '</div>' + gaps;
        }

        function renderBars(container, coverage) {
          container.innerHTML = K.axes.map((axis) => {
            const cov = coverage[axis.key];
            const percent = Math.round(cov.rate * 100);
            return '<div class="ch06-bar"><span class="ch06-bar-label">' + axis.title + '</span>' +
              '<span class="ch06-track" aria-hidden="true"><i style="width:' + percent + '%"></i></span>' +
              '<span class="ch06-bar-num">' + cov.hit + ' / ' + cov.total + '</span></div>';
          }).join('');
        }

        function renderPortfolio() {
          const submittedOnly = {};
          for (const key of Object.keys(state.submitted)) submittedOnly[key] = state.answers[key] || [];
          const p = K.portfolio(submittedOnly);
          summaryEl.innerHTML = [
            '<div><div class="label">已提交场景</div><div class="big">' + p.submittedCount + ' / ' + p.totalScenarios + '</div></div>',
            '<div><div class="label">用过的方法</div><div class="big">' + p.distinctMethods + '</div></div>',
            '<div><div class="label">缺主要手段的场景</div><div class="big">' + p.missingPrimaryCount + '</div></div>'
          ].join('');
          renderBars(barsEl, p.coverage);
          if (!p.submittedCount) {
            setFeedback(portfolioEl, '还没有提交', '先选一个场景、勾上几种方法，再点「提交这个场景」。', '');
            return;
          }
          const missing = p.perScenario.filter((item) => item.missingPrimary.length);
          if (missing.length) {
            setFeedback(portfolioEl, '已提交 ' + p.submittedCount + ' 个场景，其中 ' + missing.length + ' 个还缺主要手段',
              '缺的分别是：' + missing.map((item) => item.name).join('、') + '。三条轴上的进度只统计已提交的组合，不代表真实系统的风险分布。', 'warm');
          } else {
            setFeedback(portfolioEl, '已提交的 ' + p.submittedCount + ' 个场景都包含主要手段',
              '三条轴上的取值覆盖率见上方条形；每条轴的分母是固定取值集合，命中数由实际选择算出。覆盖率满格也只表示「每种取值都碰过」，不表示你的方案已经完整。', 'good');
          }
        }

        function sync() {
          renderNav();
          renderScene();
          renderPortfolio();
          if (Object.keys(state.submitted).length === K.scenarios.length && !api.isDone()) api.complete();
        }

        root.addEventListener('click', (event) => {
          const target = event.target instanceof Element ? event.target : null;
          if (!target) return;

          const methodButton = target.closest('[data-method]');
          if (methodButton) {
            const scenario = K.scenarios[state.current];
            state.answers[scenario.id] = K.toggle(state.answers[scenario.id], methodButton.dataset.method);
            delete state.submitted[scenario.id];
            renderScene();
            renderPortfolio();
            return;
          }

          const navButton = target.closest('[data-scenario]');
          if (navButton) {
            state.current = Number(navButton.dataset.scenario);
            renderNav();
            renderScene();
            return;
          }

          if (target.closest('[data-submit]')) {
            const scenario = K.scenarios[state.current];
            const chosen = state.answers[scenario.id] || [];
            if (!chosen.length) {
              setFeedback(noteEl, '先勾上至少一种方法', '一个都不选，就没有组合可以评估。', 'warm');
              return;
            }
            const result = K.evaluate(scenario.id, chosen);
            state.submitted[scenario.id] = result;
            renderNav();
            renderScene();
            renderPortfolio();
            const primaryCount = result.roles.filter((role) => role.role === 'primary').length;
            setFeedback(noteEl, primaryCount ? '已提交，包含主要手段' : '已提交，但没有主要手段',
              result.gaps.length ? '三条轴上还有空白，见下方。' : '三条轴的取值都碰到了，但碰到不等于覆盖完整。',
              primaryCount ? 'good' : 'warm');
            api.announce(scenario.name + ' 已提交，共 ' + result.roles.length + ' 种方法。');
            if (Object.keys(state.submitted).length === K.scenarios.length && !api.isDone()) api.complete();
            return;
          }

          if (target.closest('[data-clear]')) {
            const scenario = K.scenarios[state.current];
            delete state.answers[scenario.id];
            delete state.submitted[scenario.id];
            renderScene();
            renderPortfolio();
            return;
          }

          if (target.closest('[data-prev]')) {
            state.current = (state.current + K.scenarios.length - 1) % K.scenarios.length;
            renderNav();
            renderScene();
            return;
          }

          if (target.closest('[data-next]')) {
            state.current = (state.current + 1) % K.scenarios.length;
            renderNav();
            renderScene();
            return;
          }
        });

        sync();
      }
    }
  });
})();
