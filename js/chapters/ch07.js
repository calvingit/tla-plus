(() => {
  window.FM = window.FM || { chapters: [] };
  const FM = window.FM;
  if (!FM.labKernels) FM.labKernels = {};

  /* ------------------------------------------------------------------------
     可测逻辑：双轨迹回放（实现 vs 模型）、日志字段完整性与轨迹验证判定。
     全部纯函数，mount 只负责渲染。
     ------------------------------------------------------------------------ */

  const INITIAL_STOCK = 1;
  const ACTORS = ['A', 'B'];

  /** 一条 4 步轨迹：两个人先后读到同一件货，然后各自提交。 */
  const TRACE = [
    { id: 1, who: 0, kind: 'read', label: 'A 读取库存' },
    { id: 2, who: 1, kind: 'read', label: 'B 读取库存' },
    { id: 3, who: 0, kind: 'commit', label: 'A 提交购买' },
    { id: 4, who: 1, kind: 'commit', label: 'B 提交购买' }
  ];

  function initialState() {
    return {
      stock: INITIAL_STOCK,
      sold: 0,
      seen: [null, null],
      phase: ['ready', 'ready']
    };
  }

  /**
   * 单步状态转移。recheck 为 true 表示「提交时重新读当前库存」，
   * 也就是已修复的模型；false 表示沿用读取时的旧值，也就是未修复的实现。
   */
  function applyStep(state, action, recheck) {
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
      return { state: next, allowed: true, note: ACTORS[i] + ' 读到的库存是 ' + next.stock };
    }
    const basis = recheck ? next.stock : next.seen[i];
    if (basis > 0) {
      next.stock -= 1;
      next.sold += 1;
      next.phase[i] = 'bought';
      return {
        state: next,
        allowed: true,
        note: ACTORS[i] + ' 提交成功，库存 ' + (next.stock + 1) + ' → ' + next.stock
          + (recheck ? '（按当前库存判断）' : '（按读取时的旧值 ' + basis + ' 判断）')
      };
    }
    next.phase[i] = 'rejected';
    return { state: next, allowed: false, note: ACTORS[i] + ' 的提交被拒绝，库存停在 ' + next.stock };
  }

  /**
   * 双轨迹回放：limit 步内，实现与模型各走一遍，逐步比对。
   * 实现用 fixed 决定提交时是否重新检查库存；模型永远是 recheck = true。
   */
  function replay(limit, fixed) {
    const total = Number.isFinite(limit) ? Math.max(0, Math.min(TRACE.length, Math.trunc(limit))) : TRACE.length;
    let code = initialState();
    let model = initialState();
    const rows = [];
    for (let i = 0; i < total; i += 1) {
      const action = TRACE[i];
      const codeStep = applyStep(code, action, Boolean(fixed));
      const modelStep = applyStep(model, action, true);
      code = codeStep.state;
      model = modelStep.state;
      rows.push({
        index: i + 1,
        action: action,
        code: code,
        model: model,
        codeAllowed: codeStep.allowed,
        modelAllowed: modelStep.allowed,
        codeNote: codeStep.note,
        modelNote: modelStep.note,
        same: code.stock === model.stock && code.sold === model.sold
          && code.phase.every(function (phase, j) { return phase === model.phase[j]; })
      });
    }
    return { code: code, model: model, rows: rows, total: total };
  }

  /**
   * 日志字段。前四个是判定轨迹所必需的，后两个只是让证据更好读。
   * 必需字段缺任意一个，验证就只能给出「不确定」。
   */
  const LOG_FIELDS = [
    { key: 'action', label: '动作名（读 / 提交）', required: true, why: '没有动作名，就不知道这一步对应模型里的哪个动作。' },
    { key: 'requestId', label: '请求 ID', required: true, why: '没有请求 ID，既分不清两次提交分别属于谁，也串不起同一次重试的前后记录。' },
    { key: 'stockBefore', label: '操作前库存', required: true, why: '提交是否合法取决于当时的库存，缺了这一项就算不出守卫。' },
    { key: 'stockAfter', label: '操作后库存', required: true, why: '没有它，就核对不了这一步把状态推进到了哪里。' },
    { key: 'txnId', label: '事务 ID', required: false, why: '用来判断两条日志是否在同一个事务里提交；缺了它会降低结论精度，但不妨碍作出判定。' },
    { key: 'timestamp', label: '时间戳', required: false, why: '用来还原真实顺序；缺了它，只能按日志顺序回放。' }
  ];

  /**
   * 两套日志来源，对应两版实现实际会写下的记录。
   * buggy：两次提交都把库存从 1 扣到 0（缺陷实现的产物）——模型应当拒绝第二次。
   * fixed：一次成功提交，第二次根本没发生——模型应当接受。
   */
  const LOG_SOURCES = {
    buggy: {
      id: 'buggy',
      label: '缺陷实现的日志（两次都扣成功）',
      entries: [
        { id: 1, who: 0, action: 'commit', requestId: 'req-A', stockBefore: 1, stockAfter: 0, txnId: 'tx-1', timestamp: '10:00:01', message: '提交成功' },
        { id: 2, who: 1, action: 'commit', requestId: 'req-B', stockBefore: 1, stockAfter: 0, txnId: 'tx-2', timestamp: '10:00:02', message: '提交成功' }
      ]
    },
    fixed: {
      id: 'fixed',
      label: '修复实现的日志（第二次被拒绝，未提交）',
      entries: [
        { id: 1, who: 0, action: 'commit', requestId: 'req-A', stockBefore: 1, stockAfter: 0, txnId: 'tx-1', timestamp: '10:00:01', message: '提交成功' }
      ]
    }
  };

  /** 当前展示的日志：默认取缺陷实现那一套。 */
  const LOG_ENTRIES = LOG_SOURCES.buggy.entries;
  function presentFieldKeys(options) {
    const opts = options || {};
    const keys = opts.fields && Array.isArray(opts.fields) ? opts.fields : LOG_FIELDS.map(function (f) { return f.key; });
    // 「只记提交成功」的日志：连机器可读的动作名都没有，等价于零个字段。
    if (opts.actionOnly) return [];
    return keys.filter(function (key) {
      return LOG_FIELDS.some(function (f) { return f.key === key; });
    });
  }

  function missingRequired(keys) {
    return LOG_FIELDS.filter(function (field) { return field.required && keys.indexOf(field.key) < 0; })
      .map(function (field) { return field.key; });
  }

  /**
   * 轨迹验证：把日志逐步映射成模型动作，检查模型是否接受这条已经发生的轨迹。
   *
   * 判定规则（顺序不可调换）：
   *   1. 必需字段缺失 → 每一步都是 unknown，整体 status = 'unknown'
   *   2. 某一步模型不接受 → status = 'inconsistent'（找到反例）
   *   3. 全部被接受 → status = 'consistent'
   *
   * status 与 verdict 只有这三种；unknown 对应的中文固定是「不确定（证据不足）」，
   * 任何情况下都不会落回「通过」。
   */
  function validateTrace(options) {
    const opts = options || {};
    const keys = presentFieldKeys(opts);
    const missing = missingRequired(keys);
    const source = LOG_SOURCES[opts.source] ? opts.source : 'buggy';
    const entries = Array.isArray(opts.entries) ? opts.entries : LOG_SOURCES[source].entries;

    if (missing.length) {
      const steps = entries.map(function (entry, index) {
        return {
          index: index + 1,
          entry: entry,
          verdict: 'unknown',
          reason: '缺少必需字段：' + missing.map(function (key) {
            const field = LOG_FIELDS.find(function (item) { return item.key === key; });
            return field ? field.label : key;
          }).join('、')
        };
      });
      return {
        status: 'unknown',
        verdictText: '不确定（证据不足）',
        source: source,
        missingRequired: missing,
        missingOptional: LOG_FIELDS.filter(function (f) { return !f.required && keys.indexOf(f.key) < 0; })
          .map(function (f) { return f.key; }),
        steps: steps,
        accepted: 0,
        rejected: 0,
        unknown: steps.length,
        lastStock: null
      };
    }

    let state = initialState();
    let accepted = 0;
    let rejected = 0;
    let unknown = 0;
    const steps = [];

    for (let i = 0; i < entries.length; i += 1) {
      const entry = entries[i];
      const who = entry.who == null
        ? Math.abs(Number(String(entry.requestId).replace(/[^0-9]/g, '')) || 1) - 1
        : entry.who;
      const action = { who: who < 0 || who > ACTORS.length - 1 ? 0 : who, kind: entry.action };
      const result = applyStep(state, action, true);
      const matches = result.allowed && result.state.stock === entry.stockAfter && state.stock === entry.stockBefore;

      if (!result.allowed) {
        rejected += 1;
        steps.push({
          index: i + 1,
          entry: entry,
          verdict: 'inconsistent',
          reason: '模型在库存 ' + state.stock + ' 时不允许第 ' + (i + 1) + ' 步提交，日志里却记下了一次成功的提交（操作前 ' +
            entry.stockBefore + '、操作后 ' + entry.stockAfter + '）。'
        });
        continue;
      }
      if (!matches) {
        rejected += 1;
        steps.push({
          index: i + 1,
          entry: entry,
          verdict: 'inconsistent',
          reason: '日志写的是操作前 ' + entry.stockBefore + '、操作后 ' + entry.stockAfter +
            '；同样的输入交给模型，得到的是操作前 ' + state.stock + '、操作后 ' + result.state.stock + '。'
        });
        continue;
      }
      accepted += 1;
      state = result.state;
      steps.push({ index: i + 1, entry: entry, verdict: 'consistent', reason: result.note });
    }

    let status = 'consistent';
    if (rejected > 0) status = 'inconsistent';
    else if (unknown > 0) status = 'unknown';

    return {
      status: status,
      source: source,
      verdictText: status === 'inconsistent' ? '发现不一致（反例）' : status === 'unknown' ? '不确定（证据不足）' : '模型接受了这条轨迹',
      missingRequired: [],
      missingOptional: LOG_FIELDS.filter(function (f) { return !f.required && keys.indexOf(f.key) < 0; })
        .map(function (f) { return f.key; }),
      steps: steps,
      accepted: accepted,
      rejected: rejected,
      unknown: unknown,
      lastStock: state.stock
    };
  }

  /** 在字段列表里加入或移除一个字段，返回新数组（不修改入参）。 */
  function toggle(list, key) {
    const current = Array.isArray(list) ? list.slice() : [];
    const index = current.indexOf(key);
    if (index >= 0) current.splice(index, 1);
    else current.push(key);
    return current;
  }

  /** 只记「提交成功」这一种最省事的日志：能判定的信息量几乎为零。 */
  function minimalLog() {
    return LOG_ENTRIES.map(function (entry) {
      return { id: entry.id, who: entry.who, message: '提交成功', action: null, requestId: null, stockBefore: null, stockAfter: null, txnId: null, timestamp: null };
    });
  }

  FM.labKernels.ch07 = {
    INITIAL_STOCK: INITIAL_STOCK,
    ACTORS: ACTORS,
    TRACE: TRACE,
    LOG_FIELDS: LOG_FIELDS,
    LOG_ENTRIES: LOG_ENTRIES,
    LOG_SOURCES: LOG_SOURCES,
    initialState: initialState,
    applyStep: applyStep,
    replay: replay,
    presentFieldKeys: presentFieldKeys,
    missingRequired: missingRequired,
    validateTrace: validateTrace,
    toggle: toggle,
    minimalLog: minimalLog
  };

  FM.chapters.push({
    id: 'ch07',
    order: 10,
    phase: 4,
    stage: '连接现实',
    nav: '模型对，代码就对吗？',
    title: '模型正确，代码就正确吗？',
    lede: '模型检验排除的是模型内部的错误交错；代码有没有照着这份模型执行，要靠另一条证据链来回答。',
    conclusion: '模型检验报出的 PASS 只约束写下来的那份模型：代码可能漏掉守卫、换掉原子边界，日志也可能没记下关键事件。MBT 从模型生成测试，轨迹验证把真实日志映射回模型，精化证明最彻底、代价也最高；这三条桥各自只覆盖它实际检查过的范围。当日志只剩一句「提交成功」时，轨迹验证能说的只有「不确定」——这本身就是一条结论。',
    story: '团队修好了库存模型：提交前重新检查库存。模型检验没有报出任何反例，周会上大家松了口气。可上线后的第一次促销，两个请求还是把库存扣成了 −1。追查后才发现，补丁只打到了实验分支，发布包里的代码仍在按读取时的旧值提交。模型没有说谎——它检查的从来不是那份发布代码。',

    frame: {
      object: '一份库存规约、它的真实实现，以及实现在运行时留下的日志。',
      property: '实现的每一步行为都能被模型解释；日志记下的每一步都能按规约映射成合法动作。',
      exploration: '一条固定的 4 步交错轨迹；轨迹验证能看到多少步，则由日志里包含哪些字段决定。',
      oracle: '双轨迹逐步比对库存、已售数量与各人的阶段；轨迹验证则要求日志字段够用，能算出守卫与状态差。',
      evidence: '「一致」只覆盖这一条轨迹；日志缺字段时，结论降为「不确定」，不能升格成通过。'
    },

    predict: {
      question: '模型检验通过后，下面哪种说法最准确？',
      choices: [
        '模型里没有反例，所以发布代码不会超卖',
        '模型通过只约束模型；代码是否遵守它要另找证据',
        '只要变量名相同，模型与代码就自动对应'
      ],
      answer: 1,
      why: 'TLC 探索的只是给定模型与配置下的可达状态。发布代码可能漏掉守卫、换掉原子边界，也可能根本没有沿用模型的逻辑；要把它和模型接起来，得靠测试、轨迹回放或精化论证。'
    },

    terms: [
      { term: '模型–代码鸿沟（Model–Code Gap）', def: '规约描述的行为与真实实现之间可能出现的差异。' },
      { term: '基于模型的测试（MBT）', def: '从模型生成合法或边界的轨迹，驱动真实实现逐事件执行并比较结果。' },
      { term: '轨迹验证（Trace Validation）', def: '把实现日志映射成模型动作，检查规约是否允许这条已经发生的轨迹。' },
      { term: '精化（Refinement）', def: '证明实现的状态与动作逐步对应规约的抽象行为；一般性最强，成本也最高。' },
      { term: '日志映射（Log Mapping）', def: '决定事件怎样变成模型动作和状态变量；映射写错，回放结论也会错。' }
    ],

    l1: [
      { type: 'p', text: '把模型想成一张地图：图上的每条路都检查过，不等于现实里的路已经按图修好。模型检验器（如 TLC）报告模型里没有超卖反例，这只说明<strong>模型允许的每条交错</strong>都守住了库存；发布代码有没有在提交时重新检查库存，它并不知道。' },
      { type: 'p', text: '模型与代码之间缺三样东西：结构映射（读、检查、写怎样变成模型动作）、环境假设（线程或数据库是否真按那种方式交错）、日志到底记了什么。补这些缺口有三种办法：' },
      { type: 'list', items: [
        '<strong>MBT</strong>：模型 → 生成测试轨迹 → 在真实实现上逐事件回放；',
        '<strong>轨迹验证</strong>：真实日志 → 映射到模型 → 检查这条已经发生的轨迹是否合法；',
        '<strong>精化证明</strong>：证明实现逐步模拟规约，代价最高。'
      ] },
      { type: 'p', text: '实验中，未修复的代码在第 4 步把库存扣成 −1，模型却拒绝了 B，停在 0。修好代码后，两边走完 4 步结果一致，但这也只是这一条轨迹。MBT 与轨迹验证检查的都是「产生出来或观察到的轨迹」，谁都不能自动变成对任意实现的证明。' },
      { type: 'p', text: '更麻烦的一种情况，是日志里只有一句「提交成功」。没有请求 ID，你分不清两条记录分别属于谁；没有操作前后的库存，你算不出守卫是否成立；没有事务号，你不知道两次提交是不是一起生效。这时轨迹验证给不出「通过」，只能给「不确定」。实验里把字段一个个关掉，就能看到结论从「接受」掉进「不确定」那一格。' }
    ],

    l2: [
      { type: 'h', text: '三条桥，各自补哪一段' },
      { type: 'table', head: ['方法', '方向', '实际检查什么', '不保证什么'], rows: [
        ['基于模型的测试（MBT）', '模型 → 实现', '把模型生成的轨迹逐事件放到真实代码上执行，比对返回值与状态', '没有生成的轨迹、模型之外的环境'],
        ['轨迹验证（Trace Validation）', '实现 → 模型', '真实日志能否按规约逐步通过检查；判为拒绝时，原因可能是代码漂移，也可能是规约漏掉了新规则', '日志没有记录的动作、没有出现的交错、映射本身的遗漏'],
        ['精化证明（Refinement）', '实现 ⇒ 模型', '实现的每个动作都对应规约动作，并保持抽象状态之间的关系', '需求是否正确、模型是否值得信任']
      ] },
      { type: 'p', text: 'MBT 的输入不是随手挑的几个样例，而是模型允许的动作序列。实用流程是：先用 TLC 生成的轨迹或模型模拟器产出合法序列，再由测试驱动器把每个事件发给实现，比较库存、返回码与最终状态。与手写样例相比，它更容易覆盖「状态 + 转换」的组合。一旦发现不一致，先要弄清是代码违反了模型，还是模型漏掉了新规则。' },
      { type: 'p', text: '精化把「实现逐步模拟规约」变成一条数学命题，结论覆盖一般实现；但每个模块、每处数据结构与并发热点都要给出证明，代价常比先写一页状态机高得多。' },
      { type: 'h', text: '语义差异与映射：四处最容易错位的地方' },
      { type: 'p', text: '双轨迹回放看似机械，真正难的是把代码里的一件事对应到模型里的一个动作。下面四处错位在工程里反复出现，实验里可以逐条对照：' },
      { type: 'table', head: ['错位', '代码里的样子', '模型里的样子', '回放会怎样'], rows: [
        ['原子性假设', '读、检查、写是三条独立语句，中间可以插入别的请求', '一个 Commit 动作内三步原子完成', '模型接受，真实代码分叉——第 4 步的 −1 就是这条'],
        ['抽象状态映射', '库存存在数据库行、缓存副本、本地变量三处', '一个 stock 变量', '回放「一致」，但一致的是被映射的那一份'],
        ['数据库与外部环境', '默认读已提交、连接池重试、异步补偿任务', '模型里没有这些动作', '日志里出现模型看不懂的写入，只能判为映射失败'],
        ['实现漂移', '补丁只打到实验分支，发布包用旧逻辑', '模型一直是新逻辑', '同一份模型对两版代码，结论完全不同']
      ] },
      { type: 'p', text: '规约本身也可能出错。模型检验能证明「这份规约允许的行为都守住了库存」，可要是「提交前重新检查库存」这条规则本身就漏掉了「同一订单只能扣一次」，模型就会非常确定地告诉你：这个不完整的系统没有反例。验证（verification）与确认（validation）的差别正在这里：前者问有没有照规约造对，后者问这份规约是不是用户真正想要的。' },
      { type: 'callout', tone: 'experience', title: '落地顺序', text: '先用一页模型找出设计问题，再把每条反例轨迹变成回归测试；接着用 MBT 或轨迹验证把实现接上，最后才在高风险处考虑精化。' },
      { type: 'callout', tone: 'fact', title: '工业界怎么用', text: 'Amazon 在 CACM 2015 的文章里报告，工程师用 TLA+ 检查分布式协议与状态机设计，重点放在设计阶段的深层问题；实现的正确性仍由代码评审和系统测试保证。不要把「模型检查过」读成「服务已经过形式化验证」。' }
    ],

    l3: [
      { type: 'h', text: '对应关系到底要证什么' },
      { type: 'p', text: '精化的标准说法是：规约的行为集合包含实现的行为集合，也就是实现满足规约。在 TLA+ 里，通常要先给出抽象状态与具体状态之间的关系，再证明初始状态互相对应，并且每个具体动作要么保持这种对应，要么对应一个抽象动作或一步 stutter（不改变抽象状态的一步）。这背后是一组证明义务，而不是一行公式。' },
      { type: 'p', text: '轨迹验证轻得多：给定一条已经观察到的轨迹和对应的映射，逐步追问「有没有一个规约动作能接受这一步？」。它只能证伪，不能证明：日志被接受，只说明这一段具体的事件序列合法；没有记录的事件、跨请求的交错、没有走到的分支，都不在结论覆盖的范围内。日志一旦经过采样、丢了字段或者被重排，结果同样会失真。' },
      { type: 'p', text: '日志字段缺失，不是「信息少一点」这么轻的事。守卫是否成立要靠操作前库存来算，状态推进要靠操作后库存来核对，请求归属要靠请求 ID 来区分；三者缺一，模型就不知道该拿这一步怎么办。实践中正确的做法，是把「证据不足」当成一个独立结论，而不是默认它通过：轨迹停在某个前缀，结论也只能到那个前缀为止。' },
      { type: 'p', text: '这三条桥都以「模型是对的」为前提，所以它们能抓住代码漂移，却抓不住双方共有的误解；需求改了而模型没改时，回放照样可能通过。精化证明也不例外：它证明的是「实现满足规约」，不是「规约符合业务」。' },
      { type: 'callout', tone: 'research', title: '把日志变成模型动作', text: 'Validating Traces of Distributed Programs Against TLA+ Specifications（arXiv:2404.16075）讨论怎样把分布式程序的执行轨迹映射到 TLA+ 规约，再逐步检查。它一方面说明这条路走得通，一方面也提醒读者：映射写法、日志完整性与输入范围，都会限制结论的适用范围。' },
      { type: 'callout', tone: 'fact', title: '教材里的 refinement', text: 'Lamport 的 Specifying Systems 把规约、行为与精化放进同一套时序逻辑框架里讲；精化属于「实现的行为能不能被规约解释」这一层关系，不是实现细节。' },
      { type: 'p', text: '所以读到「模型检验通过」时，不妨多问一句：被检查的是哪个模型、哪份配置、哪一版代码？从代码到模型，有没有一条完整的证据链？读到「轨迹验证通过」时，还要再追问一句：这条轨迹的日志里，到底有哪些字段？' }
    ],

    report: {
      checked: '一份库存模型与两版实现（提交时重新检查 / 沿用旧读数）在同一条 4 步交错轨迹上逐步展开的行为，以及日志字段是否完整对轨迹验证结论的影响。',
      scope: '1 条固定轨迹、4 步、初始库存 1 件、2 个请求；日志字段共 6 个（4 个必需、2 个可选），逐个开关组合共 64 种。',
      assumptions: '模型假设 Commit 是一个原子动作；实现按「读取时的库存」或「提交时的库存」二者之一判断是否允许；日志按记录顺序回放，不做因果重排。',
      result: '发现反例：未修复的代码在第 4 步把库存扣成 −1，模型拒绝 B 后停在 0，两侧就此分叉；修好代码后，两侧逐步一致。轨迹验证一侧三种结论都出现过——缺陷日志配齐全字段判为不一致（反例），修复日志配齐全字段判为接受，把必需字段关掉后结论固定为「不确定（证据不足）」：剩下的字段算不出守卫与状态差，界面不会把这种情况显示成通过。',
      evidence: '双轨迹对比的每一行都来自页面内真实执行的状态对象；代码的修复状态可以切换，回放可以逐步进行，也可以一次走完。轨迹验证面板显示当前日志有哪些字段、缺哪些必需字段，以及每一步的判定与理由。',
      unchecked: '只回放了这一条 4 步轨迹；其他交错、其他初始库存、其他请求数都没有检查。没有接入真实数据库、线程调度或生产日志；也没有证明代码或模型正确。'
    },

    boundary: {
      checked: [
        '在本页这条 4 步轨迹里，未修复的代码在第 4 步把库存扣成 −1，已修复的模型停在 0，一致性标记在第 4 步变为「分叉」。',
        '切到「实际代码：已修复」之后，同样 4 步里两边都停在库存 0、B 都被拒绝，逐步一致。',
        '日志字段开关会真实改变轨迹验证的判定：只要缺一个必需字段，判定就固定为「不确定（证据不足）」，不会降级成通过。',
        '页面上的双状态对比与轨迹判定都由 JavaScript 真实执行，表格的每一行都来自这些状态对象。'
      ],
      unchecked: [
        '只回放了这一条 4 步轨迹；其他交错、其他初始库存、其他请求数都没有检查。',
        '没有接入真实数据库、线程调度或生产日志；日志内容是教学样本，不是从生产环境采集的数据。',
        '没有证明代码或模型正确；「一致」只说明这条轨迹被当前的模型接受了。'
      ]
    },

    sources: [
      { label: 'Leslie Lamport · Specifying Systems', url: 'https://lamport.azurewebsites.net/tla/book.html', note: 'TLA+ 教材；行为、状态机与精化的定义。' },
      { label: 'Newcombe et al. · How Amazon Web Services Uses Formal Methods（CACM 2015）', url: 'https://doi.org/10.1145/2699417', note: 'AWS 在设计阶段用 TLA+ 检查协议；文章并没有声称做到了端到端的实现证明。' },
      { label: 'Quint Docs · Model-Based Testing', url: 'https://quint.sh/docs/model-based-testing', note: '从模型生成测试、再到实现上回放的流程与工具用法。' },
      { label: 'Validating Traces of Distributed Programs Against TLA+ Specifications（arXiv:2404.16075）', url: 'https://arxiv.org/abs/2404.16075', note: '把分布式程序的执行轨迹映射到 TLA+ 规约并逐步检查的研究。' }
    ],

    lab: {
      name: '双轨迹回放与日志字段',
      brief: '先逐步回放同一条 4 步轨迹，看实现与模型在哪一步分叉；再逐项关掉日志字段，看轨迹验证的结论怎么从「接受」掉进「不确定」。',
      kind: 'real',
      mount(root, api) {
        const K = FM.labKernels.ch07;
        const state = {
          step: 0,
          fixed: false,
          fields: K.LOG_FIELDS.map(function (f) { return f.key; }),
          validated: false,
          notice: ''
        };

        root.innerHTML = [
          '<div class="stack ch07-lab">',
          '  <div class="panel">',
          '    <div class="label">A · 双轨迹回放</div>',
          '    <p class="small">同一条 4 步轨迹分别交给实现与模型走一遍。实现要不要在提交时重新检查库存，可以切换。</p>',
          '    <div class="actions">',
          '      <button type="button" class="btn" data-act="next">执行下一步</button>',
          '      <button type="button" class="btn secondary" data-act="all">执行完整轨迹</button>',
          '      <button type="button" class="btn secondary" data-act="reset">重置</button>',
          '      <button type="button" class="btn ghost" data-act="fixed" aria-pressed="false">实际代码：未修复</button>',
          '    </div>',
          '    <p class="label" data-progress>已执行 0 / 4</p>',
          '    <div class="timeline ch07-timeline" data-timeline role="group" aria-label="4 步轨迹与逐步一致性"></div>',
          '    <div class="split ch07-panes">',
          '      <div class="panel">',
          '        <p class="label" data-code-title>实际代码 · 未修复</p>',
          '        <p class="big" data-code-stock>1 件</p>',
          '        <p class="small" data-code-detail></p>',
          '      </div>',
          '      <div class="panel">',
          '        <p class="label">已修复模型</p>',
          '        <p class="big" data-model-stock>1 件</p>',
          '        <p class="small" data-model-detail></p>',
          '      </div>',
          '    </div>',
          '    <div class="tablewrap ch07-table" data-tablewrap></div>',
          '    <div class="feedback" data-feedback role="status" aria-live="polite"></div>',
          '  </div>',
          '  <div class="panel">',
          '    <div class="label">B · 日志字段：轨迹验证能看见什么</div>',
          '    <p class="small">一条真实日志至少要写下动作名、请求 ID、操作前后库存，模型才能算出守卫、核对状态推进。关掉其中任意一项，结论就不再是「接受」。</p>',
          '    <div class="ch07-fields" data-fields role="group" aria-label="日志字段"></div>',
          '    <div class="actions">',
          '      <button type="button" class="btn" data-act="validate">运行轨迹验证</button>',
          '      <button type="button" class="btn secondary" data-act="minimal">只保留「提交成功」</button>',
          '      <button type="button" class="btn secondary" data-act="full">补齐全部字段</button>',
          '    </div>',
          '    <div class="ch07-verdict" data-verdict-box>',
          '      <div class="label">判定</div>',
          '      <p class="big" data-verdict>尚未验证</p>',
          '      <p class="small" data-verdict-why></p>',
          '    </div>',
          '    <ul class="log ch07-log" data-log></ul>',
          '  </div>',
          '</div>'
        ].join('\n');

        const q = (selector) => root.querySelector(selector);
        const progressEl = q('[data-progress]');
        const timelineEl = q('[data-timeline]');
        const codeTitleEl = q('[data-code-title]');
        const codeStockEl = q('[data-code-stock]');
        const codeDetailEl = q('[data-code-detail]');
        const modelStockEl = q('[data-model-stock]');
        const modelDetailEl = q('[data-model-detail]');
        const tableEl = q('[data-tablewrap]');
        const feedbackEl = q('[data-feedback]');
        const fixedBtn = q('[data-act="fixed"]');
        const fieldsEl = q('[data-fields]');
        const verdictEl = q('[data-verdict]');
        const verdictWhyEl = q('[data-verdict-why]');
        const logEl = q('[data-log]');

        function setFeedback(el, title, body, tone) {
          el.className = 'feedback' + (tone ? ' ' + tone : '');
          const strong = document.createElement('strong');
          strong.textContent = title;
          const span = document.createElement('span');
          span.textContent = ' ' + body;
          el.replaceChildren(strong, span);
        }

        function phaseSummary(status) {
          const names = ['A', 'B'];
          return names.map(function (name, i) {
            const seen = status.seen[i] === null ? '' : '（读到 ' + status.seen[i] + '）';
            return name + '：' + ({ ready: '未读取', read: '已读取', bought: '购买成功', rejected: '拒绝' }[status.phase[i]]) + seen;
          }).join(' · ') + ' · 已售 ' + status.sold + ' 件';
        }

        function feedbackFor(result, lastRow) {
          if (state.notice) return { tone: 'warm', title: '轨迹已重置', text: state.notice };
          if (state.step === 0) {
            return { tone: '', title: '等待回放', text: '两边都从库存 1 开始：实际代码默认没有修复，模型则始终在提交时重新检查库存。' };
          }
          if (!lastRow) return { tone: '', title: '', text: '' };
          if (lastRow.same) {
            return { tone: 'good', title: '第 ' + lastRow.index + ' 步：一致', text: lastRow.modelNote + '。这一步两边走到了同一个状态。' };
          }
          return {
            tone: 'bad',
            title: '第 ' + lastRow.index + ' 步：分叉',
            text: '代码这一侧：' + lastRow.codeNote + '。模型这一侧：' + lastRow.modelNote +
              '。代码把库存扣成了 ' + lastRow.code.stock + '，模型停在 ' + lastRow.model.stock + '。这条真实轨迹不能被当前的模型接受。'
          };
        }

        function renderReplay() {
          const result = K.replay(state.step, state.fixed);
          const lastRow = result.rows.length ? result.rows[result.rows.length - 1] : null;

          progressEl.textContent = '已执行 ' + state.step + ' / ' + K.TRACE.length;
          timelineEl.innerHTML = K.TRACE.map(function (action, index) {
            let cls = 'token';
            if (index < state.step) cls += result.rows[index].same ? ' good' : ' bad';
            else if (index === state.step) cls += ' active';
            const mark = index < state.step ? (result.rows[index].same ? ' ✓' : ' ✗') : '';
            return '<span class="' + cls + '">' + (index + 1) + ' · ' + action.label + mark + '</span>';
          }).join('<span class="arr" aria-hidden="true">→</span>');

          codeTitleEl.textContent = state.fixed ? '实际代码 · 已修复（提交时重新检查）' : '实际代码 · 未修复（用读取时的旧值提交）';
          codeStockEl.textContent = result.code.stock + ' 件';
          codeStockEl.className = 'big' + (result.code.stock < 0 ? ' ch07-bad' : '');
          modelStockEl.textContent = result.model.stock + ' 件';
          codeDetailEl.textContent = phaseSummary(result.code);
          modelDetailEl.textContent = phaseSummary(result.model);

          const head = '<thead><tr><th scope="col">步</th><th scope="col">动作</th><th scope="col">代码库存</th><th scope="col">模型库存</th><th scope="col">一致？</th></tr></thead>';
          const body = result.rows.length
            ? '<tbody>' + result.rows.map(function (row) {
              return '<tr><td>' + row.index + '</td><td>' + row.action.label + '</td><td>' + row.code.stock +
                '</td><td>' + row.model.stock + '</td><td><span class="status ' + (row.same ? 'good' : 'bad') + '">' +
                (row.same ? '一致' : '分叉') + '</span></td></tr>';
            }).join('') + '</tbody>'
            : '<tbody><tr><td colspan="5">还没有执行任何步骤。</td></tr></tbody>';
          tableEl.innerHTML = '<table>' + head + body + '</table>';

          const fb = feedbackFor(result, lastRow);
          if (fb.title) setFeedback(feedbackEl, fb.title, fb.text, fb.tone);
          else setFeedback(feedbackEl, '', '', '');

          fixedBtn.setAttribute('aria-pressed', String(state.fixed));
          fixedBtn.textContent = state.fixed ? '实际代码：已修复' : '实际代码：未修复';
          root.querySelector('[data-act="next"]').disabled = state.step >= K.TRACE.length;
          root.querySelector('[data-act="all"]').disabled = state.step >= K.TRACE.length;
        }

        function renderFields() {
          fieldsEl.innerHTML = K.LOG_FIELDS.map(function (field) {
            const on = state.fields.indexOf(field.key) >= 0;
            return '<button type="button" class="choice ch07-field" data-field="' + field.key + '" aria-pressed="' + on + '">' +
              '<span class="letter">' + (on ? '☑' : '☐') + '</span>' +
              '<span><strong>' + field.label + (field.required ? '（必需）' : '（可选）') + '</strong><br>' +
              '<span class="small">' + field.why + '</span></span></button>';
          }).join('');
        }

        function renderValidation() {
          const source = state.fixed ? 'fixed' : 'buggy';
          const result = K.validateTrace({ fields: state.fields, source: source });
          const tone = result.status === 'consistent' ? 'good' : result.status === 'inconsistent' ? 'bad' : 'warm';
          verdictEl.textContent = result.verdictText;
          verdictEl.className = 'big ch07-verdict-' + result.status;

          if (result.status === 'unknown') {
            const names = result.missingRequired.map(function (key) {
              const field = K.LOG_FIELDS.find(function (item) { return item.key === key; });
              return field ? field.label : key;
            });
            verdictWhyEl.textContent = '（日志来源：' + K.LOG_SOURCES[result.source].label + '）缺 ' + names.length + ' 个必需字段：' + names.join('、') +
              '。字段不够用时，模型既算不出守卫，也核对不了状态推进，所以这条轨迹既不能判为合法，也不能判为非法。结论停在「不确定」，不会被当成通过。';
          } else if (result.status === 'inconsistent') {
            verdictWhyEl.textContent = '（日志来源：' + K.LOG_SOURCES[result.source].label + '）有 ' + result.rejected + ' 步与模型冲突，第一条理由：' + result.steps.filter(function (s) { return s.verdict === 'inconsistent'; })[0].reason;
          } else {
            verdictWhyEl.textContent = '（日志来源：' + K.LOG_SOURCES[result.source].label + '）' + result.accepted + ' 步全部被模型接受，末态库存 ' + result.lastStock +
              '。这只说明这条已被日志记录的轨迹合法：没有记录的动作、没有出现的交错都不在结论里。';
          }

          logEl.innerHTML = result.steps.map(function (step) {
            const mark = step.verdict === 'consistent' ? '✓' : step.verdict === 'inconsistent' ? '✗' : '?';
            return '<li><span class="status ' + (step.verdict === 'consistent' ? 'good' : step.verdict === 'inconsistent' ? 'bad' : 'warm') +
              '">' + mark + '</span> 第 ' + step.index + ' 步 · ' + step.reason + '</li>';
          }).join('');

          verdictEl.classList.remove('ch07-hidden');
          state.validated = true;
          maybeComplete();
          return result;
        }

        function maybeComplete() {
          if (state.step >= K.TRACE.length && state.validated && !api.isDone()) api.complete();
        }

        root.addEventListener('click', (event) => {
          const target = event.target instanceof Element ? event.target : null;
          if (!target) return;

          const fieldButton = target.closest('[data-field]');
          if (fieldButton) {
            state.fields = K.toggle(state.fields, fieldButton.dataset.field);
            renderFields();
            if (state.validated) renderValidation();
            return;
          }

          if (target.closest('[data-act="next"]')) {
            if (state.step >= K.TRACE.length) return;
            state.notice = '';
            state.step += 1;
            renderReplay();
            maybeComplete();
            return;
          }
          if (target.closest('[data-act="all"]')) {
            state.notice = '';
            state.step = K.TRACE.length;
            renderReplay();
            maybeComplete();
            return;
          }
          if (target.closest('[data-act="reset"]')) {
            state.step = 0;
            state.fixed = false;
            state.validated = false;
            state.fields = K.LOG_FIELDS.map(function (f) { return f.key; });
            state.notice = '代码已回到未修复状态，两边重新从库存 1 开始。';
            renderReplay();
            renderFields();
            verdictEl.textContent = '尚未验证';
            verdictEl.className = 'big';
            verdictWhyEl.textContent = '';
            logEl.replaceChildren();
            return;
          }
          if (target.closest('[data-act="fixed"]')) {
            state.fixed = !state.fixed;
            state.step = 0;
            state.notice = state.fixed
              ? '已切换为「实际代码：已修复」：提交时会重新检查当前库存，轨迹回到第 0 步。'
              : '已切换回「实际代码：未修复」：提交时只认读取时的旧值，轨迹也回到第 0 步。';
            renderReplay();
            if (state.validated) renderValidation();
            return;
          }
          if (target.closest('[data-act="validate"]')) {
            renderValidation();
            return;
          }
          if (target.closest('[data-act="minimal"]')) {
            state.fields = [];
            renderFields();
            renderValidation();
            api.announce('日志只剩「提交成功」一句话：必需字段全都缺，结论只能是不确定。');
            return;
          }
          if (target.closest('[data-act="full"]')) {
            state.fields = K.LOG_FIELDS.map(function (f) { return f.key; });
            renderFields();
            renderValidation();
            return;
          }
        });

        renderReplay();
        renderFields();
      }
    }
  });
})();
