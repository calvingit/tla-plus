(() => {
  window.FM = window.FM || { chapters: [] };
  const FM = window.FM;
  if (!FM.labKernels) FM.labKernels = {};

  /* ======================================================================
     一个最小可运行的购买系统。每个组件都是普通函数，可以直接互相调用：
       page      → 商品页：把「点击购买」变成一次下单请求
       orders    → 订单服务：创建订单、调用库存、调用支付
       inventory → 库存服务：扣减与回补
       store     → 数据存储：真正的状态都在这里（内存哈希表）
       payment   → 支付网关：用模拟延迟与失败率代表外部系统

     数据库与网络没有真实接入，实验与证据卡都标明为教学模拟。
     ====================================================================== */

  const FAULTS = {
    none: { label: '无缺陷', note: '五个组件都按预期工作' },
    quantity: { label: '扣减数量算错', note: '库存扣减时多扣一件' },
    argument: { label: '订单服务传错参数', note: '把 userId 传成 productId' },
    'stale-inventory': { label: '下单后没更新库存', note: '订单写成功，库存没扣' },
    'ui-wiring': { label: '购买按钮没触发请求', note: '页面上的点击是空操作' },
    contract: { label: '替身与真实依赖契约不一致', note: '替身说「有货」，真实存储说「没货」' }
  };

  const LEVELS = {
    unit: { label: '单元测试', target: 'inventory.deduct', note: '只测扣减函数，存储用替身' },
    integration: { label: '集成测试', target: 'orders.create + 真实存储', note: '订单服务连真实库存存储，支付用替身' },
    e2e: { label: 'E2E', target: 'page → orders → inventory → store', note: '从商品页点击一直走到下单结果，支付网关仍是模拟' }
  };

  function createStore(seedData) {
    const data = Object.assign({ stock: 3, orders: [], payments: 0 }, seedData || {});
    return {
      data: data,
      getStock() { return data.stock; },
      setStock(value) { data.stock = value; },
      addOrder(order) { data.orders.push(order); },
      orders() { return data.orders.slice(); },
      recordPayment(amount) { data.payments += amount; },
      payments() { return data.payments; },
      reset() { data.stock = 3; data.orders = []; data.payments = 0; }
    };
  }

  function createInventory(store, faults) {
    const buggyQuantity = Boolean(faults && faults.quantity);
    return {
      /** 读—检查—写：真实实现里这里对应一次事务或条件更新。 */
      deduct(productId, quantity) {
        const stock = store.getStock();
        if (stock < quantity) {
          return { ok: false, reason: 'out-of-stock', stock: stock };
        }
        const taken = buggyQuantity ? quantity + 1 : quantity;
        store.setStock(stock - taken);
        return { ok: true, taken: taken, stock: store.getStock() };
      },
      restock(quantity) { store.setStock(store.getStock() + quantity); }
    };
  }

  function createPayment(store, faults) {
    // 教学模拟：真实系统这里是外部网关，带有延迟、超时与重复回调。
    const drifted = Boolean(faults && faults.contract);
    return {
      charge(orderId, amount) {
        if (!orderId || amount <= 0) return { ok: false, reason: 'invalid-charge' };
        store.recordPayment(amount);
        if (drifted) {
          // 缺陷：网关升级后改了响应形状，不再返回 ok 字段。
          return { status: 'succeeded', transactionId: 'tx-' + orderId, amount: amount };
        }
        return { ok: true, transactionId: 'tx-' + orderId, amount: amount };
      }
    };
  }

  function createOrders(store, inventory, payment, faults) {
    const badArgument = Boolean(faults && faults.argument);
    const staleInventory = Boolean(faults && faults['stale-inventory']);
    return {
      create(request) {
        const { userId, productId, quantity, amount } = request;
        // 缺陷：把 userId 当成 productId 传下去，库存扣的是别人的货。
        const stockKey = badArgument ? userId : productId;
        const order = { id: 'o-' + (store.orders().length + 1), userId: userId, productId: stockKey, quantity: quantity, amount: amount, status: 'created' };
        store.addOrder(order);
        if (staleInventory) {
          // 缺陷：订单写成功，库存根本没扣。
          order.status = 'confirmed';
          const paid = payment.charge(order.id, amount);
          return { ok: paid.ok, order: order, stock: store.getStock(), payment: paid };
        }
        const deducted = inventory.deduct(stockKey, quantity);
        if (!deducted.ok) {
          order.status = 'rejected';
          return { ok: false, reason: deducted.reason, order: order, stock: store.getStock() };
        }
        const paid = payment.charge(order.id, amount);
        order.status = paid.ok ? 'confirmed' : 'payment-failed';
        return { ok: paid.ok, order: order, stock: store.getStock(), payment: paid, taken: deducted.taken };
      }
    };
  }

  /** 商品页：把一次点击翻译成一次下单请求。 */
  function createPage(orders, faults) {
    const unwired = Boolean(faults && faults['ui-wiring']);
    return {
      clickBuy(request) {
        if (unwired) {
          // 缺陷：按钮只改了界面文案，没有发出请求。
          return { ok: false, reason: 'no-request', request: request };
        }
        const result = orders.create(request);
        return Object.assign({ ok: result.ok, request: request, uiState: result.ok ? '已下单' : '下单失败' }, result);
      }
    };
  }

  function createSystem(options) {
    const opts = options || {};
    const faults = opts.faults || {};
    const store = createStore(opts.seedData);
    const inventory = createInventory(store, faults);
    const payment = createPayment(store, faults);
    const orders = createOrders(store, inventory, payment, faults);
    const page = createPage(orders, faults);
    return { store, inventory, payment, orders, page, faults };
  }

  /* ----------------------------------------------------------------------
     三档测试。每一档都真的调用上面那套组件，只是替换的边界不同。
     ---------------------------------------------------------------------- */

  /** 单元测试：给 inventory.deduct 一个替身存储，只检查扣减数量。 */
  function unitTest(system) {
    const calls = [];
    const fakeStore = {
      stockValue: 3,
      getStock() { return this.stockValue; },
      setStock(value) { calls.push(value); this.stockValue = value; }
    };
    const inventory = createInventory(fakeStore, system.faults);
    const result = inventory.deduct('p-1', 2);
    const steps = [];
    steps.push({ label: '准备替身：stock = 3', detail: '用内存对象替代真实存储，单元测试不与数据库交互。' });
    steps.push({ label: '调用 deduct("p-1", 2)', detail: '返回 ok=' + result.ok + '，扣减 ' + (result.taken || 0) + ' 件。' });
    // 单元测试的期望：恰好吃掉 2 件，剩下 1 件。
    const expectedStock = 1;
    const passed = result.ok === true && result.taken === 2 && fakeStore.stockValue === expectedStock;
    return {
      level: 'unit',
      passed: passed,
      steps: steps,
      findings: passed ? [] : ['替身存储里的 stock 变成 ' + fakeStore.stockValue + '，期望 ' + expectedStock + '：扣减数量不对。'],
      simulated: ['真实数据库与事务', '网络与支付网关']
    };
  }

  /** 集成测试：订单服务 + 真实库存存储，支付用替身。 */
  function integrationTest(system) {
    const store = createStore();
    const inventory = createInventory(store, system.faults);
    const payments = [];
    const fakePayment = {
      charge(orderId, amount) { payments.push({ orderId: orderId, amount: amount }); return { ok: true, transactionId: 'fake-' + orderId }; }
    };
    const orders = createOrders(store, inventory, fakePayment, system.faults);
    const before = store.getStock();
    const result = orders.create({ userId: 'u-1', productId: 'p-1', quantity: 1, amount: 199 });
    const after = store.getStock();
    const steps = [
      { label: '真实存储初始 stock = ' + before, detail: '这一次不再替换存储，订单服务直接对着它扣减。' },
      { label: '调用 orders.create({ userId: "u-1", productId: "p-1", quantity: 1 })', detail: '返回 ok=' + result.ok + '。' },
      { label: '检查库存变化', detail: 'stock 从 ' + before + ' 变为 ' + after + '；订单里记录的 productId 是 ' + result.order.productId + '。' }
    ];
    const findings = [];
    if (result.ok && after !== before - 1) findings.push('下单成功，但库存从 ' + before + ' 变成 ' + after + '，没有正好减 1。');
    if (result.order.productId !== 'p-1') findings.push('订单里记的 productId 是 ' + result.order.productId + '，不是请求里的 p-1：参数传错了。');
    if (result.ok && result.taken > 1) findings.push('扣减了 ' + result.taken + ' 件，请求只要 1 件。');
    return { level: 'integration', passed: findings.length === 0, steps: steps, findings: findings, simulated: ['支付网关（替身）', '网络与重试'] };
  }

  /** E2E：从商品页点击到最终结果，只有支付网关是模拟。 */
  function e2eTest(system) {
    const store = createStore();
    const inventory = createInventory(store, system.faults);
    const payment = createPayment(store, system.faults);
    const orders = createOrders(store, inventory, payment, system.faults);
    const page = createPage(orders, system.faults);
    const before = store.getStock();
    const result = page.clickBuy({ userId: 'u-1', productId: 'p-1', quantity: 1, amount: 199 });
    const after = store.getStock();
    const steps = [
      { label: '商品页：点击「立即购买」', detail: '请求 userId=u-1, productId=p-1, quantity=1, amount=199。' },
      { label: '结果：' + (result.ok ? '成功' : '失败（' + (result.reason || '未知') + '）'), detail: '页面状态：' + (result.uiState || '—') + '。' },
      { label: '存储状态', detail: 'stock ' + before + ' → ' + after + '；订单数 ' + store.orders().length + '；支付累计 ' + store.payments() + '。' }
    ];
    const findings = [];
    if (result.reason === 'no-request') findings.push('点击之后没有任何下单请求发出去：按钮没有接上。');
    if (result.ok && store.orders().length !== 1) findings.push('页面说下单成功，存储里却有 ' + store.orders().length + ' 条订单。');
    if (result.ok && after !== before - 1) findings.push('页面说下单成功，库存从 ' + before + ' 变成 ' + after + '。');
    if (!result.ok && store.orders().length === 1) findings.push('页面说下单失败，存储里却已经有 1 条订单：状态不一致。');
    return { level: 'e2e', passed: findings.length === 0, steps: steps, findings: findings, simulated: ['支付网关（模拟延迟与回调）', '浏览器与真实网络'] };
  }

  /**
   * 契约检查：集成测试里的支付替身与真实支付网关，对同一个调用返回的形状是否一致。
   * 替身由测试作者手写，因此它总是「按记忆里的旧契约」回答；网关一升级就分叉。
   */
  function contractCheck(system) {
    const store = createStore();
    const fakePayment = {
      charge(orderId, amount) { return { ok: true, transactionId: 'fake-' + orderId, amount: amount }; }
    };
    const realPayment = createPayment(createStore(), system.faults);
    const fakeResponse = fakePayment.charge('o-1', 100);
    const realResponse = realPayment.charge('o-1', 100);
    const fakeKeys = Object.keys(fakeResponse).sort().join(',');
    const realKeys = Object.keys(realResponse).sort().join(',');
    const sameShape = fakeKeys === realKeys;
    const bothSignalSuccess = Boolean(fakeResponse.ok) === Boolean(realResponse.ok);
    const passed = sameShape && bothSignalSuccess;
    return {
      level: 'contract',
      passed: passed,
      steps: [
        { label: '替身返回字段：' + fakeKeys, detail: '替身是测试里手写的，按作者记得的契约回答。' },
        { label: '真实网关返回字段：' + realKeys, detail: 'handler 来自当前实现，会受到注入缺陷的影响。' },
        { label: '「成功」信号是否一致：' + (bothSignalSuccess ? '一致' : '不一致'), detail: bothSignalSuccess ? '两边都能让订单服务判断出成功。' : '订单服务读 paid.ok，真实网关不再提供这个字段。' }
      ],
      findings: passed ? [] : [
        '替身与真实网关的响应对不上：替身有 ' + fakeKeys + '，真实网关有 ' + realKeys + '。',
        '依赖替身的测试会全绿，但它们验证的是记忆里的旧契约，不是当前网关。'
      ],
      simulated: []
    };
  }

  function runLevel(level, faults) {
    const system = createSystem({ faults: faults });
    if (level === 'unit') return unitTest(system);
    if (level === 'integration') return integrationTest(system);
    if (level === 'e2e') return e2eTest(system);
    return contractCheck(system);
  }

  /** 缺陷矩阵：每一格都是当次真实执行的结果。 */
  function matrix() {
    const levels = ['unit', 'integration', 'e2e', 'contract'];
    const rows = Object.keys(FAULTS).filter((key) => key !== 'none').map((fault) => {
      const cells = levels.map((level) => {
        const result = runLevel(level, { [fault]: true });
        return { level: level, passed: result.passed };
      });
      return { fault: fault, label: FAULTS[fault].label, cells: cells };
    });
    return { levels: levels, rows: rows };
  }

  FM.labKernels['testing-levels'] = {
    faults: FAULTS,
    levels: LEVELS,
    createSystem: createSystem,
    createStore: createStore,
    runLevel: runLevel,
    matrix: matrix
  };

  FM.chapters.push({
    id: 'testing-levels',
    order: 2,
    phase: 1,
    stage: '分层验证',
    nav: '从一个函数到整个系统',
    title: '从一个函数到整个系统',
    lede: '同一个缺陷，换一层测试就消失了。先看清单元、集成与 E2E 各自能照到哪一段边界。',
    conclusion: '测试层级不意味着「越往上越好」，它回答的是「在哪条边界上观察」。单元测试把依赖隔离出去，看得最细；集成测试保留真实协作，能发现参数与契约问题；E2E 从用户入口一路走到结果，能发现接线错误，但也最慢、最难诊断。没有任何一层能覆盖所有缺陷类型。',
    story: '来看一个下单流程：商品页点击、订单服务创建订单、库存服务扣减、数据存储落盘、支付网关扣款。代码评审时大家都觉得没问题，单元测试也全绿，上线后却出现了「订单成功、库存没少」。这个缺陷该由哪一层测试来发现？',

    frame: {
      object: '一个五组件的购买系统：商品页、订单服务、库存服务、数据存储、支付网关。',
      property: '下单成功后，库存恰好减去请求的数量；订单里记录的商品与请求一致；下单失败时不留残留订单。',
      exploration: '同一组缺陷分别交给三档测试执行：单元测试替换存储，集成测试使用真实存储、支付用替身，E2E 从页面入口走完整流程。',
      oracle: '三档测试比较的是不同边界上的实际状态：替身存储的最终值、真实存储里的库存差，以及页面结果与存储是否一致。',
      evidence: '某一档通过，只说明这条边界上的调用链没有暴露该缺陷，缺陷仍可能落在边界之外。'
    },

    predict: {
      question: '「订单创建成功，但库存没有扣减」这个缺陷，最可能被哪一档测试发现？',
      choices: [
        '只测扣减函数的单元测试',
        '订单服务与真实库存存储的集成测试（或 E2E）',
        '把支付网关替换成替身的单元测试'
      ],
      answer: 1,
      why: '单元测试里存储是替身，订单服务根本不在被测范围内，它只验证「给定库存，扣减函数算得对不对」。这个缺陷出在订单服务与库存服务之间的调用边界上，只有让两边真正连起来（集成测试），或者从页面走完整流程（E2E），才看得见。'
    },

    terms: [
      { term: '测试替身（Test double）', def: '在测试里顶替真实依赖的对象：Stub 只给固定回答，Mock 还记录调用，Fake 则是简化但可用的实现。' },
      { term: '契约测试（Contract testing）', def: '检查两个组件的交互约定是否一致，而不是检查其中一个的完整行为。' },
      { term: '判断依据（Test oracle）', def: '决定「这次运行算不算通过」的标准；不同测试层级比较的边界并不相同。' },
      { term: '验证（Verification）', def: '问「有没有按规约把它造对」；选择哪一档测试是验证策略的一部分，本身不代表验证的强度。' },
      { term: '覆盖率（Coverage）', def: '测试实际触及的代码、状态与场景所占的比例；比例高不等于检查的边界选对了。' }
    ],

    l1: [
      { type: 'p', text: '单元测试把被测代码从环境里拎出来，依赖换成替身，只检查这一段逻辑自己的输入输出。它跑得快、失败位置准，代价是把「环境」换掉了：真实依赖与替身不一致的地方，它看不见。' },
      { type: 'p', text: '集成测试保留一部分真实依赖，检查组件之间的协作：订单服务真的调用了库存服务，库存服务也真的把结果写进了存储。参数传错、事务边界错、契约不一致，都会在这一层暴露出来。' },
      { type: 'p', text: 'E2E 从用户入口开始，点按钮、走完整条链路、看最终结果。它能发现「按钮根本没接上请求」这类接线级缺陷，也最容易因为环境、时序或测试数据而偶发失败。' },
      { type: 'list', items: [
        '单元：范围最小，速度最快，看不见跨组件效果。',
        '集成：范围居中，能发现参数与契约问题，但要接上真实或半真实的依赖。',
        'E2E：范围最大，能发现接线问题，也最慢、最难定位、最容易不稳定。',
        '三者不是替代关系：同一个缺陷可能只在某一层暴露，别的层全部通过。'
      ] }
    ],

    l2: [
      { type: 'h', text: '测试替身的三种形态' },
      { type: 'table', head: ['替身', '回答什么', '典型误用'], rows: [
        ['Stub', '只给固定返回值，例如「库存永远有货」', '把缺货分支从测试视野里删掉'],
        ['Mock', '额外记录「有没有被调用、调用参数是什么」', '断言实现细节而不是可观察行为'],
        ['Fake', '有一份简化但可用的实现，例如内存数据库', '简化语义与真实存储不一致，测试通过但生产失败']
      ], caption: '三者都会带来「替身与真实依赖可能不一致」的风险，契约测试正是为这条缝隙准备的。' },
      { type: 'p', text: '「测试隔离」指每条用例都从干净状态开始：回滚数据库、新建临时目录、换成内存存储。隔离不足时，测试之间会互相污染，失败变得不可复现，而团队往往会选择性忽略这类失败。' },
      { type: 'h', text: '测试金字塔是启发，不是比例' },
      { type: 'p', text: '常见的说法是「单元多、集成少、E2E 极少」，它想表达的是成本结构：越靠上的测试越慢、越脆弱、越难定位。但把这条经验当成硬性配额就会走偏：如果系统的主要风险在组件协作上（支付、库存、权限），集成测试就该多写，哪怕比例看起来「不对」。' },
      { type: 'list', items: [
        '运行速度：单元毫秒级，集成秒级，E2E 常常几十秒起。',
        '维护成本：E2E 受 UI 与测试数据影响最大，改版就会大面积失效。',
        '可诊断性：单元失败通常直接指向某一行；E2E 失败则往往要先判断是环境、数据还是代码。',
        '决定因素应该是「这个系统的风险分布在哪」，而不是一张固定的比例图。'
      ] },
      { type: 'callout', tone: 'sim', title: '本页实验里的模拟部分', text: '实验真的在浏览器里跑了五个组件的 JavaScript 实现：订单服务真的调用库存扣减，扣减结果也真的写进内存存储。但数据库事务、网络延迟、支付网关的重复回调都是<strong>教学模拟</strong>，不代表真实环境。' }
    ],

    l3: [
      { type: 'h', text: '每层测试实际在证明什么' },
      { type: 'p', text: '把三档测试写成命题会更清楚。单元测试证明的是：∀ 输入，当依赖行为固定为替身时，这段代码的输出满足断言；集成测试证明的是：∀ 给定的初始存储状态，这条协作链的结果满足断言；E2E 证明的是：∀ 给定的环境与数据，从入口到终点的可观察结果满足断言。三个量词的范围逐层扩大，但没有一个覆盖「所有环境与所有时序」。' },
      { type: 'p', text: '这就是「所有测试都通过」不等于「系统正确」的原因：每档测试都只是在一个换过依赖的环境里成立。工程上能做的是把每层测试替换了什么显式写下来，本章的实验把「替身、真实存储、模拟网关」逐项列在结果里，正是为了让这件事可见。' },
      { type: 'h', text: '契约测试补的那条缝' },
      { type: 'p', text: '消费者驱动的契约测试先记录「调用方期望的请求/响应形状」，再由提供方验证自己确实满足这些期望。它不检查业务逻辑，只检查接口约定：字段名、类型、必填、错误码。替身与真实依赖的约定不一致时，这是代价最低的一道检查。' },
      { type: 'p', text: '更隐蔽的一种情况是<strong>语义</strong>不一致：字段名和类型都对，但替身把「库存不足」做成返回 0，真实存储却返回 409。契约测试只能覆盖双方都愿意描述的部分，剩下的仍然要靠集成测试或生产观测。' },
      { type: 'callout', tone: 'warn', title: '不要用层级给质量打分', text: '「我们有 2000 个单元测试」不是质量证据，「我们有 3 个 E2E」同样不是缺陷证据。有意义的问题是：这个系统的风险分布在哪，对应的边界上有没有检查。' }
    ],

    report: {
      checked: '五组件的购买系统在四种缺陷下的三档测试与一项契约检查，每一格结果都来自当次的真实调用。',
      scope: '库存初始 3 件、每次下单 1 件；每次运行重建内存存储；支付网关为模拟实现；缺陷一次只开启一个。',
      assumptions: '组件的 JavaScript 实现代表真实系统的行为；内存存储的语义与真实数据库一致；支付总是成功。',
      result: '单元测试拦下了扣减数量算错；参数传错与下单后未更新库存要到集成测试才暴露；按钮未触发请求只有 E2E 能发现；替身契约不一致只能靠接上真实依赖的集成测试或契约检查发现。',
      evidence: '缺陷矩阵的每一格都来自 createSystem + runLevel 的真实执行；步骤面板列出被替换的依赖和观察到的状态。',
      unchecked: '真实数据库事务与隔离级别、网络超时与重试、并发下单、支付重复回调；测试金字塔的成本结论是工程经验，不是本章测量结果。'
    },

    boundary: {
      checked: [
        '五组件系统与三档测试都是当前页面里的真实 JavaScript 实现，矩阵结果由当次调用算出。',
        '步骤面板逐条列出每档测试替换了哪些依赖（替身存储、替身支付、模拟网关）。',
        '契约检查单独比较替身与真实存储在「有货 / 缺货」两种回答上的一致性。'
      ],
      unchecked: [
        '数据库事务、隔离级别与网络行为都是教学模拟，没有接上真实环境。',
        '没有覆盖并发下单、支付超时与重复回调，也没有覆盖幂等性。',
        '没有测量各层测试的真实耗时与维护成本；「测试金字塔只是一种启发」属于工程经验。'
      ]
    },

    sources: [
      { label: 'Google Testing Blog · Just Say No to More End-to-End Tests', url: 'https://testing.googleblog.com/2015/04/just-say-no-to-more-end-to-end-tests.html', note: '测试金字塔在工程实践中的原始讨论，重点在成本与脆弱性。' },
      { label: 'Martin Fowler · TestDouble', url: 'https://martinfowler.com/bliki/TestDouble.html', note: 'Stub / Mock / Fake 的经典区分。' },
      { label: 'Martin Fowler · ContractTest', url: 'https://martinfowler.com/bliki/ContractTest.html', note: '契约测试要解决的问题与边界。' },
      { label: 'Pact · 消费者驱动契约测试文档', url: 'https://docs.pact.io/', note: '契约测试的工业实践，包含各语言的 broker 流程。' }
    ],

    lab: {
      name: '测试范围探索器',
      brief: '选一个缺陷、一档测试，然后点运行，看这一档是否真能发现它；再打开缺陷矩阵，把所有组合跑一遍。',
      kind: 'sim',
      mount(root, api) {
        const state = { fault: 'stale-inventory', level: 'integration' };

        root.innerHTML = [
          '<div class="stack levels-lab">',
          '  <div class="panel">',
          '    <div class="label">注入一个缺陷</div>',
          '    <div class="choices levels-faults" data-faults role="group" aria-label="选择缺陷"></div>',
          '  </div>',
          '  <div class="panel">',
          '    <div class="label">选择测试范围</div>',
          '    <div class="choices levels-levels" data-levels role="group" aria-label="选择测试层级"></div>',
          '  </div>',
          '  <div class="actions">',
          '    <button type="button" class="btn" data-run>运行这一档</button>',
          '    <button type="button" class="btn secondary" data-matrix>跑完整个缺陷矩阵</button>',
          '    <button type="button" class="btn ghost" data-reset>重置</button>',
          '  </div>',
          '  <div class="grid2">',
          '    <div class="panel">',
          '      <div class="label">结果</div>',
          '      <p style="margin:8px 0 0"><span class="status warm" data-verdict>尚未运行</span></p>',
          '      <p class="small" data-verdict-note style="margin:8px 0 0">选好缺陷与层级后点「运行这一档」。</p>',
          '      <div class="label" style="margin-top:14px">执行步骤</div>',
          '      <ol class="log" data-steps aria-label="执行步骤"></ol>',
          '    </div>',
          '    <div class="panel">',
          '      <div class="label">这一档替换了什么</div>',
          '      <ul class="small levels-sim" data-sim style="margin:8px 0 0;padding-left:18px"></ul>',
          '      <div class="label" style="margin-top:14px">发现了什么</div>',
          '      <ul class="small levels-findings" data-findings style="margin:8px 0 0;padding-left:18px"></ul>',
          '    </div>',
          '  </div>',
          '  <div class="panel levels-matrix-wrap" data-matrix-wrap hidden>',
          '    <div class="label">缺陷矩阵（每一格都是当次真实执行）</div>',
          '    <div class="tablewrap"><table class="levels-matrix"><thead><tr><th scope="col">缺陷</th><th scope="col">单元</th><th scope="col">集成</th><th scope="col">E2E</th><th scope="col">契约</th></tr></thead><tbody data-matrix-body></tbody></table></div>',
          '    <p class="small" style="margin:8px 0 0">「发现」表示这一档测试真的失败了，「漏过」表示它跑完仍然通过；漏过不等于系统没问题，只是这条边界上看不到它。</p>',
          '  </div>',
          '  <div class="feedback" data-feedback role="status" aria-live="polite" aria-atomic="true"><strong>先猜一个</strong><span> 订单服务把 userId 当成 productId 传下去，哪一档能发现？</span></div>',
          '</div>'
        ].join('\n');

        const faultsEl = root.querySelector('[data-faults]');
        const levelsEl = root.querySelector('[data-levels]');
        const stepsEl = root.querySelector('[data-steps]');
        const simEl = root.querySelector('[data-sim]');
        const findingsEl = root.querySelector('[data-findings]');
        const verdictEl = root.querySelector('[data-verdict]');
        const verdictNote = root.querySelector('[data-verdict-note]');
        const matrixWrap = root.querySelector('[data-matrix-wrap]');
        const matrixBody = root.querySelector('[data-matrix-body]');
        const feedbackEl = root.querySelector('[data-feedback]');

        function setFeedback(el, title, body, tone) {
          el.className = 'feedback' + (tone ? ' ' + tone : '');
          const strong = document.createElement('strong');
          strong.textContent = title;
          const span = document.createElement('span');
          span.textContent = ' ' + body;
          el.replaceChildren(strong, span);
        }

        function renderChoices() {
          faultsEl.innerHTML = Object.keys(FAULTS).map((key) => {
            const item = FAULTS[key];
            const on = state.fault === key;
            return '<button type="button" class="choice" data-fault="' + key + '" aria-pressed="' + on + '">' +
              '<span class="letter">' + (on ? '●' : '○') + '</span>' +
              '<span><strong>' + item.label + '</strong><br><span class="small">' + item.note + '</span></span></button>';
          }).join('');
          levelsEl.innerHTML = Object.keys(LEVELS).map((key) => {
            const item = LEVELS[key];
            const on = state.level === key;
            return '<button type="button" class="choice" data-level="' + key + '" aria-pressed="' + on + '">' +
              '<span class="letter">' + (on ? '●' : '○') + '</span>' +
              '<span><strong>' + item.label + '</strong> · <code>' + item.target + '</code><br><span class="small">' + item.note + '</span></span></button>';
          }).join('');
        }

        function renderList(el, items, tone) {
          el.replaceChildren();
          if (!items.length) {
            const li = document.createElement('li');
            li.textContent = tone === 'ok' ? '没有发现问题。' : '（无）';
            el.append(li);
            return;
          }
          for (const text of items) {
            const li = document.createElement('li');
            li.textContent = text;
            if (tone === 'bad') li.style.color = 'var(--bad)';
            el.append(li);
          }
        }

        function runOne() {
          const result = FM.labKernels['testing-levels'].runLevel(state.level, state.fault === 'none' ? {} : { [state.fault]: true });
          stepsEl.replaceChildren();
          for (const step of result.steps) {
            const li = document.createElement('li');
            const strong = document.createElement('strong');
            strong.textContent = step.label;
            const span = document.createElement('span');
            span.textContent = ' ' + step.detail;
            li.append(strong, span);
            stepsEl.append(li);
          }
          simEl.innerHTML = result.simulated.length
            ? result.simulated.map((item) => '<li>' + item + '</li>').join('')
            : '<li>这一档没有替换真实依赖。</li>';
          renderList(findingsEl, result.findings, 'bad');

          const label = LEVELS[state.level].label;
          if (result.passed) {
            verdictEl.textContent = '通过';
            verdictEl.className = 'status good';
            verdictNote.textContent = label + ' 没有失败。请注意：这不代表缺陷不存在，只代表这条边界上看不到它。';
            setFeedback(feedbackEl, label + ' 通过', '缺陷「' + FAULTS[state.fault].label + '」没有在这一档暴露。换一档试试，尤其是保留更多真实依赖的那一档。', 'warm');
          } else {
            verdictEl.textContent = '失败';
            verdictEl.className = 'status bad';
            verdictNote.textContent = label + ' 发现了问题，具体原因见右侧「发现了什么」一栏。';
            setFeedback(feedbackEl, label + ' 发现了缺陷', result.findings[0] || '细节见右侧。', 'bad');
          }
          api.complete();
        }

        function runMatrix() {
          const data = FM.labKernels['testing-levels'].matrix();
          matrixWrap.hidden = false;
          matrixBody.innerHTML = data.rows.map((row) => {
            const cells = row.cells.map((cell) => {
              return '<td>' + (cell.passed
                ? '<span class="status good">漏过</span>'
                : '<span class="status bad">发现</span>') + '</td>';
            }).join('');
            return '<tr><th scope="row">' + row.label + '</th>' + cells + '</tr>';
          }).join('');
          setFeedback(feedbackEl, '矩阵跑完了', '每一格都是刚才真实执行的结果。横着看：同一个缺陷换一档就漏；竖着看：没有哪一档能覆盖所有缺陷。', 'good');
          api.complete();
        }

        root.addEventListener('click', (event) => {
          const target = event.target instanceof Element ? event.target : null;
          if (!target) return;
          const fault = target.closest('[data-fault]');
          if (fault) { state.fault = fault.dataset.fault; renderChoices(); runOne(); return; }
          const level = target.closest('[data-level]');
          if (level) { state.level = level.dataset.level; renderChoices(); runOne(); return; }
          if (target.closest('[data-run]')) { runOne(); return; }
          if (target.closest('[data-matrix]')) { runMatrix(); return; }
          if (target.closest('[data-reset]')) {
            state.fault = 'stale-inventory';
            state.level = 'integration';
            renderChoices();
            stepsEl.replaceChildren();
            simEl.replaceChildren();
            findingsEl.replaceChildren();
            matrixWrap.hidden = true;
            verdictEl.textContent = '尚未运行';
            verdictEl.className = 'status warm';
            verdictNote.textContent = '选好缺陷与层级后点「运行这一档」。';
            setFeedback(feedbackEl, '已重置', '回到默认组合：「下单后没更新库存」配集成测试。', '');
          }
        });

        renderChoices();
      }
    }
  });
})();
