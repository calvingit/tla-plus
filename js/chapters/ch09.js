(() => {
  window.FM = window.FM || { chapters: [] };
  const FM = window.FM;
  if (!FM.labKernels) FM.labKernels = {};

  /* ------------------------------------------------------------------------
     验证资产漂移的内核：七类资产 × 三个代码版本 = 21 格。
     每一格的状态都由下面三条事实现算，表格里没有写死的状态常量：
       1. 资产声明的行为投影 vs 当前代码的行为投影（是否漂移）；
       2. 该资产这一版的检查证据是否跑完（complete / partial / none）；
       3. 当前代码版本是否仍满足 stock >= 0，以及这一版是否重写过资产。
     规则顺序：证据不完整 → Blocked；行为投影对不上 → Blocked（原样重跑
     可能仍 PASS，但覆盖的不是当前代码）；已对齐且性质失败 → Bug；
     已对齐、重写过 → Updated；其余 → In sync。
     ------------------------------------------------------------------------ */

  const VERSIONS = [1, 2, 3];

  const ASSETS = [
    { id: 'spec', label: '规约', detail: 'Commit 动作与库存变量' },
    { id: 'invariants', label: '不变量与性质', detail: 'stock >= 0，两笔并发提交的边界' },
    { id: 'config', label: '模型配置', detail: '常量、并发请求数与搜索预算' },
    { id: 'tests', label: '测试用例', detail: '并发提交的固定样例' },
    { id: 'generators', label: '测试生成器', detail: '交错生成规则与覆盖目标' },
    { id: 'traces', label: '轨迹 / 日志', detail: '插桩点与回放用的执行记录' },
    { id: 'docs', label: '文档与假设', detail: '维护记录、覆盖范围、同步提交' }
  ];
  const ASSET_INDEX = {};
  for (const asset of ASSETS) ASSET_INDEX[asset.id] = asset;

  /** 三个代码版本：行为投影、性质是否成立、给读者看的说明与代码片段。 */
  const CODE = {
    1: {
      label: 'V1',
      behavior: 'guarded',
      invariantHolds: true,
      note: '提交前重新检查库存：两笔并发请求里，第二笔会被守卫拒绝。',
      code: [
        'commit(req) {',
        '  if (stock < req.qty) return DENY;',
        '  stock -= req.qty;',
        '  return OK;',
        '}'
      ].join('\n')
    },
    2: {
      label: 'V2',
      behavior: 'unguarded',
      invariantHolds: false,
      note: '「省一次查询」把提交时的库存再检查删掉了：两笔并发请求都能扣成功。',
      code: [
        'commit(req) {',
        '  // 优化：删掉提交时的库存再检查',
        '  stock -= req.qty;',
        '  return OK;',
        '}'
      ].join('\n')
    },
    3: {
      label: 'V3',
      behavior: 'atomic',
      invariantHolds: true,
      note: '扣减改成原子的比较并扣减：库存不够就拒绝，库存不会再变成负数。',
      code: [
        'commit(req) {',
        '  // 原子扣减：比较失败就拒绝，成功则一次性写入',
        '  if (!cas(&stock, req.qty)) return DENY;',
        '  return OK;',
        '}'
      ].join('\n')
    }
  };

  const BEHAVIOR = {
    guarded: '提交时重新检查库存',
    unguarded: '提交时不再检查库存',
    atomic: '原子地比较并扣减'
  };

  const EVIDENCE = {
    complete: '检查跑完',
    partial: '只跑了一部分',
    none: '没有跑起来'
  };

  /**
   * 七类资产在三个版本里的快照。字段是「当时仓库里的事实」，不是结论：
   *   assumes   —— 这份资产描述的是哪种提交行为；
   *   evidence  —— 这一版的检查证据跑到了什么程度；
   *   realigned —— 这一版里有没有人把资产重写过以跟上代码。
   * 这些场景事实是教学模拟；状态由 classify() 现算。
   */
  const EDITIONS = {
    spec: {
      1: { assumes: 'guarded', evidence: 'complete', realigned: false },
      2: { assumes: 'guarded', evidence: 'complete', realigned: false },
      3: { assumes: 'atomic', evidence: 'complete', realigned: true }
    },
    invariants: {
      1: { assumes: 'guarded', evidence: 'complete', realigned: false },
      2: { assumes: 'unguarded', evidence: 'complete', realigned: true },
      3: { assumes: 'atomic', evidence: 'complete', realigned: true }
    },
    config: {
      1: { assumes: 'guarded', evidence: 'complete', realigned: false },
      2: { assumes: 'unguarded', evidence: 'none', realigned: false },
      3: { assumes: 'atomic', evidence: 'complete', realigned: true }
    },
    tests: {
      1: { assumes: 'guarded', evidence: 'complete', realigned: false },
      2: { assumes: 'unguarded', evidence: 'complete', realigned: true },
      3: { assumes: 'atomic', evidence: 'complete', realigned: true }
    },
    generators: {
      1: { assumes: 'guarded', evidence: 'complete', realigned: false },
      2: { assumes: 'unguarded', evidence: 'partial', realigned: false },
      3: { assumes: 'guarded', evidence: 'none', realigned: false }
    },
    traces: {
      1: { assumes: 'guarded', evidence: 'complete', realigned: false },
      2: { assumes: 'unguarded', evidence: 'complete', realigned: true },
      3: { assumes: 'guarded', evidence: 'none', realigned: false }
    },
    docs: {
      1: { assumes: 'guarded', evidence: 'complete', realigned: false },
      2: { assumes: 'guarded', evidence: 'complete', realigned: false },
      3: { assumes: 'atomic', evidence: 'complete', realigned: true }
    }
  };

  const STATES = [
    { key: 'in-sync', label: 'In sync', zh: '一致', tone: 'good', def: '资产描述的行为与当前代码一致，检查通过。' },
    { key: 'updated', label: 'Updated', zh: '已更新', tone: 'good', def: '本版本重写过资产以对齐代码，检查通过。' },
    { key: 'bug', label: 'Bug', zh: '实现有缺陷', tone: 'bad', def: '资产已对齐当前代码，检查失败说明代码违反性质。' },
    { key: 'blocked', label: 'Blocked', zh: '证据不足', tone: 'warm', def: '证据不足或检查未完成，不能算通过。' }
  ];
  const STATE_INDEX = {};
  for (const state of STATES) STATE_INDEX[state.key] = state;

  /**
   * 判定一格，返回的 state 只会是 STATES 里的一个键，四态互斥。
   * reason 说明这一格为什么是这个状态，界面与测试都直接引用它。
   */
  function classify(version, assetId, edition) {
    const code = CODE[version];
    const asset = ASSET_INDEX[assetId];
    if (!code || !asset) return null;
    const base = { version: version, assetId: assetId, assetLabel: asset.label };
    if (!edition || !edition.assumes) {
      return Object.assign(base, {
        state: 'blocked',
        drifted: true,
        rerunPass: false,
        evidence: 'none',
        assumes: null,
        reason: '这一版里找不到「' + asset.label + '」的可用副本：证据不足，检查未完成。'
      });
    }
    const assumes = edition.assumes;
    const evidence = edition.evidence;
    const drifted = assumes !== code.behavior;
    const rerunPass = evidence === 'complete';
    const common = Object.assign(base, {
      assumes: assumes,
      evidence: evidence,
      drifted: drifted,
      rerunPass: rerunPass
    });
    if (evidence !== 'complete') {
      return Object.assign(common, {
        state: 'blocked',
        reason: '这一版的检查没有跑完（' + EVIDENCE[evidence] + '）：结论缺失，不能记成通过。'
      });
    }
    if (drifted) {
      return Object.assign(common, {
        state: 'blocked',
        reason: '资产描述的是「' + BEHAVIOR[assumes] + '」，当前代码是「' + BEHAVIOR[code.behavior] + '」' +
          (rerunPass ? '；原样重跑仍然 PASS，但它覆盖的不是当前代码。' : '。')
      });
    }
    if (!code.invariantHolds) {
      return Object.assign(common, {
        state: 'bug',
        reason: '资产已对齐当前代码，检查失败：' + code.label + ' 能把库存扣成负数，这是实现缺陷，不是漂移。'
      });
    }
    if (edition.realigned === true) {
      return Object.assign(common, {
        state: 'updated',
        reason: '这一版重写过资产以对齐代码，检查通过。'
      });
    }
    return Object.assign(common, {
      state: 'in-sync',
      reason: '代码与资产描述同一行为，检查通过。'
    });
  }

  /** 七行 × 三列。overrides 用来放「这一版同步过」之后的新副本。 */
  function matrix(overrides) {
    const patch = overrides || {};
    return ASSETS.map((asset) => {
      const cells = VERSIONS.map((version) => {
        const own = patch[asset.id] && patch[asset.id][version];
        return classify(version, asset.id, own || EDITIONS[asset.id][version]);
      });
      return { id: asset.id, label: asset.label, detail: asset.detail, cells: cells };
    });
  }

  /** 某一版的四态计数，总和恒为资产数。 */
  function counts(version, overrides) {
    const tally = {};
    for (const state of STATES) tally[state.key] = 0;
    for (const row of matrix(overrides)) {
      const cell = row.cells[version - 1];
      if (cell && tally[cell.state] !== undefined) tally[cell.state] += 1;
    }
    return tally;
  }

  /** 某一版里行为投影与代码对不上的资产。 */
  function drifted(version, overrides) {
    return matrix(overrides)
      .filter((row) => row.cells[version - 1] && row.cells[version - 1].drifted)
      .map((row) => row.id);
  }

  /**
   * 把一类资产对齐到指定版本：行为投影换成当前代码的投影，检查重跑一遍。
   * 只产出新的资产副本，下一步判定仍走 classify()，所以代码本身有缺陷时
   * 对齐动作照样只会得到 Bug。
   */
  function syncRow(assetId, version) {
    const code = CODE[version];
    if (!ASSET_INDEX[assetId] || !code) return null;
    return {
      assetId: assetId,
      version: version,
      edition: { assumes: code.behavior, evidence: 'complete', realigned: true }
    };
  }

  /**
   * 「原样重跑旧资产」：不修改资产，按你手上那份副本把它自己的检查跑一遍。
   * 返回的 pass 只说明那份副本自己的模型自洽；漂移的资产状态仍是 Blocked。
   */
  function rerunStale(version, overrides) {
    const rows = matrix(overrides);
    const pass = [];
    const missing = [];
    for (const row of rows) {
      const cell = row.cells[version - 1];
      if (!cell) continue;
      if (cell.rerunPass) pass.push(row.id);
      else missing.push(row.id);
    }
    return { pass: pass, missing: missing, total: rows.length };
  }

  /** 抽检：用 FM.engine.rng(seed) 选 count 类资产，相同种子结果相同。 */
  function sampleAssets(seed, count) {
    const size = Math.max(1, Math.min(ASSETS.length, Number.isInteger(count) ? count : 3));
    const random = FM.engine.rng(seed);
    const pool = ASSETS.map((asset) => asset.id);
    const ids = [];
    while (ids.length < size && pool.length) {
      ids.push(pool.splice(random.int(0, pool.length - 1), 1)[0]);
    }
    return { seed: random.seedText, count: size, ids: ids };
  }

  FM.labKernels.ch09 = {
    VERSIONS: VERSIONS,
    ASSETS: ASSETS,
    ASSET_INDEX: ASSET_INDEX,
    CODE: CODE,
    BEHAVIOR: BEHAVIOR,
    EVIDENCE: EVIDENCE,
    EDITIONS: EDITIONS,
    STATES: STATES,
    STATE_INDEX: STATE_INDEX,
    classify: classify,
    matrix: matrix,
    counts: counts,
    drifted: drifted,
    syncRow: syncRow,
    rerunStale: rerunStale,
    sampleAssets: sampleAssets
  };

  window.FM.chapters.push({
    id: 'ch09',
    order: 13,
    phase: 5,
    stage: '长期维护',
    nav: '昨天通过还作数吗',
    title: '昨天通过，今天还作数吗？',
    lede: '代码一改，旧模型可能还在替你「通过」。',
    conclusion: '验证器不会自动知道代码变了。旧模型再次 PASS，只能说明它描述的仍是昨天的规则。先确认它是否还对应现在的代码，再同步重跑；不要为了换取绿灯而削弱性质。',
    story: '周五下午，库存服务在提测前跑了一遍 TLA+ 模型：<code>stock ≥ 0</code>，PASS。周一，有人为了省一次查询，删掉了提交时的库存再检查，模型却没有跟着改；CI 里的旧模型重跑，照样 PASS。直到两个并发请求把库存扣成 −1，大家才发现这盏绿灯照的还是上周的代码。',

    frame: {
      object: '一个只允许两笔并发提交的库存模型，以及围绕它维护的七类验证资产：规约、不变量与性质、模型配置、测试用例、测试生成器、轨迹 / 日志、文档与假设。',
      property: '每一类资产是否仍然描述当前代码：代码与资产的行为投影要一致，资产自己的检查还要能在当前代码上通过。',
      exploration: '在 V1、V2、V3 三个代码版本之间切换，把七类资产逐类对齐到当前版本，再比较同一类资产在三个版本上的投影。',
      oracle: '四态判定：投影一致且检查通过，记 In sync 或 Updated；实现违反性质，记 Bug；证据不足或检查未完成（含尚未重新对齐），记 Blocked。',
      evidence: '一份逐格写明判定理由的矩阵，只能说明这三个版本里哪些资产还对得上当前代码；它不运行 TLC，也不代表真实仓库里的验证仍然有效。'
    },

    predict: {
      question: '代码删掉了提交时的检查，模型没有同步。CI 里的旧模型最可能给出什么结果？',
      choices: [
        '因为代码已经变了，所以必然 FAIL',
        '仍然 PASS，但它已经不代表今天的代码',
        '检查器会自动比对代码，发现这次漂移',
        '模型会自动更新，并给出新的反例'
      ],
      answer: 1,
      why: '模型检验器只检查你交给它的模型。旧模型里还留着「提交时再检查」这条规则，于是它继续证明旧结论，并不知道生产代码已经删掉了这道检查。'
    },

    terms: [
      { term: '规约漂移（Specification drift）', def: '模型、假设或验证程序与当前代码不再一致。' },
      { term: '同步模型', def: '按当前代码更新模型并重新运行检查，而不是只改版本号。' },
      { term: '不可削弱性质', def: '不能让「已经通过」成为修改安全性的理由；承诺确实变了，也要留下依据。' },
      { term: '反例回放', def: '把模型给出的违反轨迹拿到真实代码上逐步重放，确认它能否发生。' },
      { term: '同步提交（sync commit）', def: '最后一次确认「这份验证仍然描述那份代码」的提交号。' }
    ],

    l1: [
      { type: 'p', text: '你把同一份代码放进了两条时间线：代码已经升到 V2，规约、模型配置、轨迹这些资产却还停在 V1 的描述上，于是旧模型照样通过，因为它检查的是 V1 的规则。工具不认识你的仓库，也不知道你删掉了一行检查，它只回答一个问题：按这份模型，有没有反例。' },
      { type: 'p', text: '所以「模型通过了」至少隐含三个前提：通过的是哪个版本的模型，它是否还在描述当前的代码，它检查的性质有没有被悄悄削弱。三条里只要有一条对不上，绿灯就只是一张历史截图。' },
      { type: 'callout', tone: 'warn', title: '真正危险的不是红灯', text: '红灯逼你行动；旧模型的绿灯让你以为不必行动。' },
      { type: 'p', text: '维护也不只是把模型重跑一遍。先看代码改了什么，判断它是否改变了模型所描述的行为；如果确实改了，就把模型改到与当前代码一致，再跑一次。新结果 FAIL 有两种可能：代码真有 Bug，或者模型改错了。两种情况都要回到代码确认，不能靠削弱性质收场。' }
    ],

    l2: [
      { type: 'h', text: '一次漂移，四种判断' },
      { type: 'p', text: '「模型和代码不一致」不是一个结论，而是一个需要分类的信号。先把旧检查跑一遍留底，再逐个读同步提交以来覆盖范围内的代码改动，逐项判断：' },
      { type: 'table', head: ['改动', '对验证意味着什么', '动作'], rows: [
        ['语义没变（改名、格式化、等价重构）', '模型仍描述当前行为', '确认后更新同步提交与覆盖范围'],
        ['一步拆成两步，或检查被删除、被移动', '模型已不再描述代码', '按当前代码更新模型，再重跑'],
        ['承诺有意改变（有文档或变更记录为证）', '性质需要随承诺修改', '写下旧表述、新表述与依据'],
        ['代码变了，但找不到承诺改变的根据', '可能是 Bug', '更新模型并回放反例，不要先削弱性质']
      ] },
      { type: 'h', text: '漂移不止发生在模型上' },
      { type: 'p', text: '「规约漂移」这个名字容易让人以为只有 TLA+ 文件会过期。真实维护里，同一份承诺拆在七类资产上，每一类都会各自过期：模型配置里的并发请求数没跟着改，测试生成器还在生成旧的交错，轨迹里的插桩点已经挪了位置，文档还在按旧假设写。只检查其中一类，剩下六类照样给出绿灯。' },
      { type: 'list', items: [
        '<strong>规约</strong>：动作与状态变量是否还描述当前代码。',
        '<strong>不变量与性质</strong>：要保证的条件有没有被悄悄放宽，或反过来漏了新的约束。',
        '<strong>模型配置</strong>：常量、并发数、搜索预算是否还盖得住当前的代码路径。',
        '<strong>测试用例</strong>：固定样例是否还触发当前版本的代码。',
        '<strong>测试生成器</strong>：生成规则与覆盖目标是否还对准当前的行为。',
        '<strong>轨迹 / 日志</strong>：插桩点、采样范围与回放脚本是否还能对上真实执行。',
        '<strong>文档与假设</strong>：覆盖范围、同步提交与「为什么这样建模」是否还成立。'
      ] },
      { type: 'p', text: '这七类里只有「代码本身违反性质」可以记成 Bug；只要有一类的检查没跑完，或者它描述的已经不是当前代码，正确的结论都是证据不足（Blocked）——原样重跑拿到 PASS 也改变不了这一点，因为那份 PASS 覆盖的是旧行为。' },
      { type: 'h', text: '让 CI 有机会发现漂移' },
      { type: 'p', text: '把模型、性质、运行命令和产品代码放进同一个仓库，走同一套评审。在验证 Skill 里记下覆盖了哪些文件或函数、边界与假设、运行命令、工具版本，以及最后确认「这份验证仍描述那份代码」的提交号 <code>sync commit</code>。CI 每天重跑旧检查还不够，它应当在 <code>sync commit..HEAD</code> 碰到覆盖范围内的代码时提醒维护。' },
      { type: 'code', lang: 'text', caption: '维护记录示意（不是已校验的模型）', code: [
          '维护记录（示意）',
          'Property   = stock >= 0',
          'Covers     = inventory.commit, inventory.reserve',
          'Bound      = 2 requests, stock in 0..2',
          'SyncCommit = 7c1e9a2'
        ].join('\n') },
      { type: 'p', text: '同步时最常见的事故，是为了让检查通过而削弱性质：把 <code>stock ≥ 0</code> 改成 <code>stock ≥ −1</code>，或者把边界从两个请求减到一个。这不是修复，是把警报关掉。只有变更记录明确说明业务承诺确实变了——例如产品允许预售，文档和测试也一起改过——才可以改性质，同时留下旧表述、新表述和依据。' },
      { type: 'callout', tone: 'experience', title: '先让它会失败', text: '改完模型之后，故意删掉一处检查或者调换一步，确认新模型还能抓到违规；如果抓不到，它可能已经退化成一张安慰剂。' },
      { type: 'p', text: '同步模型之后如果仍然 FAIL，还要做回放：把模型给出的轨迹拿到真实代码上逐步验证。只有每一步都能发生，才算代码缺陷；只要有一步发生不了，就说明模型写错了。' }
    ],

    l3: [
      { type: 'h', text: 'pstack 的 create / maintain 双 Skill' },
      { type: 'p', text: 'pstack 把维护写成了两个项目级 Skill。<code>create-formal-verification-skill</code> 从代码里挑出「失败代价最高、测试覆盖最少」的承诺，记下工具、边界、命令与同步提交，再用故障注入检验这套检查能不能失败。<code>maintain-formal-verification-skill</code> 处理绕过它的代码改动：先原样跑一次，逐个读覆盖范围内的 commit，按代码更新模型而不是照着结果改模型，最后重跑并回放反例。' },
      { type: 'list', items: [
        '<strong>in sync</strong>：同步之后，代码里没有出现改变所描述行为的改动，检查通过。',
        '<strong>updated</strong>：代码变了，验证已重新对齐，检查通过。',
        '<strong>bug</strong>：验证已描述当前代码，失败说明代码违反性质，不是漂移。',
        '<strong>blocked</strong>：无法重新对齐，或者根本跑不起来，必须说明原因。'
      ] },
      { type: 'p', text: '英文报告里的这四个词并不是同一维度上的互斥分类：一份检查可以既 <code>updated</code>（重新对齐过）又 <code>bug</code>（对齐后检查仍然失败），报告要把这两件事分开写。实验为了保证逐格可核对，把每一格收敛成一个主结论——先看证据是否跑完，再看投影是否对齐，最后才轮到 Bug 与 Updated／In sync——所以同一格只会出现一个状态；代价是「已对齐」这一维度并入了理由里。' },
      { type: 'callout', tone: 'fact', title: '维护 Skill 的强制规则', text: '只改验证文件，不改产品代码；失败时不得削弱性质；更新后仍要故意破坏一次，确认检查还能失败；报告里要逐项说明哪些属于过时模型，哪些属于代码缺陷。' },
      { type: 'p', text: '模型同步后仍然 FAIL，同样有两种解释：代码错了，或者模型改错了。回放能把两者分开：只有轨迹的每一步都能在真实代码里出现，才算 Bug 候选；此时还要给出引入它的 commit 和一句实际影响。' },
      { type: 'p', text: '2024 年的轨迹验证（trace validation）工作把真实程序轨迹映射到 TLA+ 规约，再用 TLC 检查两者是否一致。作者报告在若干个分布式程序上都发现了规约与实现之间的差异，同时提醒轨迹只记录变量更新，判定结果要结合插桩范围来解释（<a href="https://arxiv.org/abs/2404.16075">Cirstea 等，arXiv:2404.16075</a>）。' },
      { type: 'callout', tone: 'sim', title: '本章实验的范围', text: '实验里的三个代码版本 V1、V2、V3、七类资产的版本快照与漂移关系，都是预置的教学模拟，没有运行 TLC、Apalache 或任何验证器。真正参与计算的只有判定本身：每一格的四态由判定函数按当次选中的版本现算，界面不存状态常量。' }
    ],

    report: {
      checked: '七类验证资产（规约、不变量与性质、模型配置、测试用例、测试生成器、轨迹 / 日志、文档与假设）在三个代码版本 V1、V2、V3 上是否仍描述当前代码：行为投影是否一致、该版检查证据是否跑完、代码是否仍满足 stock ≥ 0。合计 7 × 3 = 21 格四态判定。',
      scope: '三个手写版本的库存提交逻辑，每个版本只允许两笔并发提交、库存初值为 1；每类资产每版只有一份副本，证据分成「跑完 / 只跑了一部分 / 没跑起来」三档。判定规则由 classify() 现算，没有写死的状态表。',
      assumptions: '假设并发交错只有「两笔请求都读到 stock = 1」这一种；假设四种状态足以概括一次维护的结论；假设资产的证据档位都能如实记录。V1/V2/V3 的代码文本、七类资产的版本快照与漂移关系都是预置的教学模拟，不对应任何真实仓库。',
      result: '在写明的版本范围内：V1 的七类资产全部一致；V2 有 3 类判为 Bug（不变量与性质、测试用例、轨迹 / 日志已对齐当前代码，检查发现库存被扣成 −1），4 类判为 Blocked（规约与文档仍停留在 V1 的守卫描述，模型配置与测试生成器本轮检查没有跑完）；V3 有 5 类判为 Updated，2 类仍为 Blocked（测试生成器与轨迹 / 日志尚未重新对齐）。没有一类被混记为通过。',
      evidence: '真正参与计算的是四态判定、逐版计数与抽检：判定函数是纯函数 FM.labKernels.ch09.classify/matrix/counts，页面逐格显示判定理由，随机抽检用 FM.engine.rng(seed) 并显示种子，相同种子给出同一组资产。预置的部分是三个代码版本 V1/V2/V3 的文本、七类资产的版本快照与漂移关系。可用 node tools/test-chapter.js ch09 复查同一套断言。',
      unchecked: '不运行 TLC、TLAPS、Apalache 或 Lean，没有真实代码与真实日志；不覆盖读—检查—写之外的并发缺陷、崩溃恢复与多节点场景；不判断一次真实变更是否属于「承诺有意改变」；Blocked 的格子只说明证据不足，不说明代码正确。'
    },

    boundary: {
      checked: [
        '21 格（7 类资产 × 3 个版本）的状态由 FM.labKernels.ch09.classify() 现算，依据是当前版本的代码行为投影、检查证据与性质成立情况，界面不存任何状态常量。',
        '四态互斥且齐全：同一格只会取 In sync / Updated / Bug / Blocked 之一，Blocked 在界面上单独配色并写明理由，不会渲染成通过。',
        '「原样重跑旧资产」只报告那份旧副本自己的检查是否自洽，不会把漂移的资产改成一致；把某类资产同步到当前版本之后，判定仍然走同一条规则。',
        '随机抽检使用 FM.engine.rng(seed)，界面显示种子，相同种子给出同一组资产。'
      ],
      unchecked: [
        '浏览器里运行的是本页的判定函数，不是 TLC、TLAPS、Apalache 或 Lean；V1/V2/V3 的代码、轨迹与七类资产的版本快照都是预置的教学模拟。',
        '不读取真实仓库、真实 CI 日志或真实同步提交，因此「某类资产是否真的漂移了」在这里只取决于预置快照。',
        '不覆盖读—检查—写之外的并发缺陷、崩溃恢复或多节点场景，也不判断一次真实变更是否属于「承诺有意改变」。'
      ]
    },

    sources: [
      {
        label: 'pstack · create-formal-verification-skill',
        url: 'https://github.com/cursor/plugins/blob/main/pstack/skills/create-formal-verification-skill/SKILL.md',
        note: '从代码里选目标、记录覆盖范围与同步提交，并用故障注入检验这套检查能不能失败。'
      },
      {
        label: 'pstack · maintain-formal-verification-skill',
        url: 'https://github.com/cursor/plugins/blob/main/pstack/skills/maintain-formal-verification-skill/SKILL.md',
        note: '代码变更后重新对齐验证：四种结果、先跑旧检查、回放反例、不得削弱性质。'
      },
      {
        label: 'Cirstea et al. · Validating Traces of Distributed Programs Against TLA+ Specifications（2024）',
        url: 'https://arxiv.org/abs/2404.16075',
        note: '用 TLC 把真实程序轨迹与 TLA+ 规约对照检查的框架与经验。'
      },
      {
        label: 'Leslie Lamport · Specifying Systems',
        url: 'https://lamport.azurewebsites.net/tla/book.html',
        note: 'TLA+ 的系统教材，写模型和性质时的底层参考。'
      }
    ],

    lab: {
      name: '七类验证资产 × 三个版本',
      brief: '在 V1 / V2 / V3 之间切换，逐类检查七类验证资产是否还在描述当前代码。每个格子只会出现 In sync、Updated、Bug、Blocked 四种结果之一，Blocked 永远不会显示成通过。',
      kind: 'sim',
      mount(root, api) {
        const K = FM.labKernels.ch09;
        const q = (selector) => root.querySelector(selector);

        root.innerHTML = [
          '<div class="stack">',
          '  <div class="panel">',
          '    <div class="label">代码版本</div>',
          '    <div class="choices drift-versions" data-versions role="group" aria-label="选择代码版本"></div>',
          '    <p class="small" data-code-note style="margin:6px 0 0"></p>',
          '    <pre class="mono small drift-code" data-code-pre style="margin:10px 0 0"></pre>',
          '  </div>',
          '  <div class="panel">',
          '    <div class="label">七类验证资产 × 三个版本</div>',
          '    <p class="small" style="margin:6px 0 0">每一行是一类资产，每一列是一个代码版本。格子里的结果都按当前版本现算：只要行为投影对不上，或者这一版的检查没跑完，就记 Blocked，不会记成通过。点一下格子就能看到判定理由。</p>',
          '    <div class="tablewrap" style="margin-top:10px"><table class="drift-table" data-table></table></div>',
          '    <ul class="drift-legend small" data-legend></ul>',
          '  </div>',
          '  <div class="panel">',
          '    <div class="label">当前版本 <span data-tally-ver>V2</span> 的四态分布</div>',
          '    <div class="metricrow" data-counts></div>',
          '    <div class="actions">',
          '      <button type="button" class="btn secondary" data-act="rerun">原样重跑当前版本的旧资产</button>',
          '      <button type="button" class="btn secondary" data-act="sync-drifted">把漂移的资产对齐到当前版本</button>',
          '      <button type="button" class="btn ghost" data-act="reset">重置</button>',
          '    </div>',
          '    <div class="feedback" data-feedback role="status" aria-live="polite" aria-atomic="true"></div>',
          '  </div>',
          '  <div class="panel">',
          '    <label class="label" for="ch09-seed">抽检种子（相同种子得到同一组资产）</label>',
          '    <input type="text" id="ch09-seed" data-seed value="drift-7" autocomplete="off" spellcheck="false">',
          '    <div class="actions">',
          '      <button type="button" class="btn secondary" data-act="sample">按种子抽检 3 类资产</button>',
          '    </div>',
          '    <div class="feedback" data-sample-out role="status" aria-live="polite" aria-atomic="true"></div>',
          '    <p class="small" style="margin:8px 0 0">抽检只用 <code>FM.engine.rng(seed)</code> 决定抽哪几类，每格的状态仍然由判定函数现算。</p>',
          '  </div>',
          '</div>'
        ].join('\n');

        const el = {
          versions: q('[data-versions]'),
          codeNote: q('[data-code-note]'),
          codePre: q('[data-code-pre]'),
          table: q('[data-table]'),
          legend: q('[data-legend]'),
          counts: q('[data-counts]'),
          tallyVer: q('[data-tally-ver]'),
          feedback: q('[data-feedback]'),
          sampleOut: q('[data-sample-out]'),
          seed: q('[data-seed]')
        };

        let version = 2;
        let overrides = {};   // { assetId: { version: edition } }，只在点「对齐」后出现
        let message = null;

        function chip(cell) {
          const state = K.STATE_INDEX[cell.state];
          const mark = cell.drifted ? '<span class="drift-mark" aria-hidden="true">漂移</span>' : '';
          return '<button type="button" class="drift-chip drift-' + cell.state + '" data-cell="' + cell.assetId + ':' + cell.version + '">' +
            '<strong>' + state.label + '</strong><span class="drift-zh">' + state.zh + '</span>' + mark + '</button>';
        }

        function setFeedback(title, body, tone) {
          el.feedback.className = 'feedback' + (tone ? ' ' + tone : '');
          const strong = document.createElement('strong');
          strong.textContent = title;
          const span = document.createElement('span');
          span.textContent = ' ' + body;
          el.feedback.replaceChildren(strong, span);
        }

        function setSample(text, tone) {
          el.sampleOut.className = 'feedback' + (tone ? ' ' + tone : '');
          const span = document.createElement('span');
          span.textContent = text;
          el.sampleOut.replaceChildren(span);
        }

        function renderVersions() {
          el.versions.innerHTML = K.VERSIONS.map((number) => {
            const code = K.CODE[number];
            return '<button type="button" class="choice" data-version="' + number + '" aria-pressed="' + (version === number) + '">' +
              '<span class="letter">' + (version === number ? '●' : '○') + '</span>' +
              '<span><strong>' + code.label + '</strong><br><span class="small">' + code.note + '</span></span></button>';
          }).join('');
        }

        function renderTable() {
          const rows = K.matrix(overrides);
          const head = ['验证资产'].concat(K.VERSIONS.map((number) => 'V' + number)).concat(['当前版本判定']);
          let html = '<thead><tr>' + head.map((text, index) => {
            const active = index > 0 && index <= K.VERSIONS.length && K.VERSIONS[index - 1] === version;
            return '<th scope="col"' + (active ? ' class="drift-active"' : '') + '>' + text + '</th>';
          }).join('') + '</tr></thead><tbody>';
          for (const row of rows) {
            html += '<tr data-row="' + row.id + '">';
            html += '<th scope="row"><strong>' + row.label + '</strong><br><span class="small">' + row.detail + '</span></th>';
            for (const cell of row.cells) {
              const active = cell.version === version;
              html += '<td' + (active ? ' class="drift-active"' : '') + '>' + chip(cell) + '</td>';
            }
            const current = row.cells[version - 1];
            html += '<td><div class="drift-cellnote">' + current.reason + '</div>' +
              '<button type="button" class="btn ghost drift-sync" data-sync="' + row.id + '">对齐到 V' + version + '</button></td>';
            html += '</tr>';
          }
          html += '</tbody>';
          el.table.innerHTML = html;
        }

        function renderCounts() {
          const tally = K.counts(version, overrides);
          el.tallyVer.textContent = 'V' + version;
          el.counts.innerHTML = K.STATES.map((state) => {
            return '<div><div class="label">' + state.label + ' · ' + state.zh + '</div>' +
              '<span class="big drift-count drift-' + state.key + '">' + tally[state.key] + '</span></div>';
          }).join('');
          const total = K.ASSETS.length;
          const sum = K.STATES.reduce((acc, state) => acc + tally[state.key], 0);
          el.counts.insertAdjacentHTML('beforeend',
            '<div><div class="label">合计</div><span class="status">' + sum + ' / ' + total + ' 类资产</span></div>');
        }

        function renderLegend() {
          el.legend.innerHTML = K.STATES.map((state) => {
            return '<li><span class="drift-chip drift-' + state.key + '"><strong>' + state.label + '</strong><span class="drift-zh">' + state.zh + '</span></span> ' + state.def + '</li>';
          }).join('');
        }

        function render() {
          const code = K.CODE[version];
          renderVersions();
          renderTable();
          renderCounts();
          el.codeNote.textContent = '提交行为：' + K.BEHAVIOR[code.behavior] +
            (code.invariantHolds ? '；在当前版本上 stock ≥ 0 成立。' : '；当前版本能把库存扣成负数，stock ≥ 0 不成立。');
          el.codePre.textContent = code.code;
          if (!message) {
            const blockedCount = K.counts(version, overrides).blocked;
            setFeedback('当前是 ' + code.label,
              blockedCount > 0
                ? '这一版有 ' + blockedCount + ' 类资产不能算通过（Blocked）：它们也许有 PASS，但覆盖的不是当前代码，或者检查根本没有跑完。'
                : '七类资产在这一版都拿到了明确结果，没有 Blocked。', blockedCount > 0 ? 'warm' : 'good');
          }
        }

        function syncOne(assetId) {
          const row = K.matrix(overrides).find((item) => item.id === assetId);
          if (!row) return;
          const result = K.syncRow(assetId, version);
          if (!result) return;
          overrides[assetId] = Object.assign({}, overrides[assetId], { [version]: result.edition });
          const cell = K.classify(version, assetId, result.edition);
          message = true;
          const tone = cell.state === 'bug' ? 'bad' : cell.state === 'blocked' ? 'warm' : 'good';
          setFeedback('「' + row.label + '」在 V' + version + '：' + K.STATE_INDEX[cell.state].label,
            cell.reason + (cell.state === 'in-sync' || cell.state === 'updated'
              ? ' 对齐不等于代码正确：性质还得在当前版本上真正跑过一遍。'
              : ''), tone);
          render();
          api.announce(row.label + ' 在 V' + version + ' 判定为 ' + K.STATE_INDEX[cell.state].label + '。');
          if (cell.state === 'bug') api.complete();
        }

        root.addEventListener('click', (event) => {
          const target = event.target instanceof Element ? event.target : null;
          if (!target) return;

          const versionButton = target.closest('[data-version]');
          if (versionButton) {
            version = Number(versionButton.dataset.version);
            message = true;
            const tally = K.counts(version, overrides);
            setFeedback('已切到 V' + version,
              '这一版：In sync ' + tally['in-sync'] + ' 类，Updated ' + tally.updated + ' 类，Bug ' + tally.bug +
              ' 类，Blocked ' + tally.blocked + ' 类。Blocked 不是通过。', tally.blocked > 0 ? 'warm' : 'good');
            render();
            api.announce('代码版本切换到 V' + version + '。');
            return;
          }

          const syncButton = target.closest('[data-sync]');
          if (syncButton) { syncOne(syncButton.dataset.sync); return; }

          const cellButton = target.closest('[data-cell]');
          if (cellButton) {
            const parts = cellButton.dataset.cell.split(':');
            const assetId = parts[0];
            const number = Number(parts[1]);
            const cell = K.classify(number, assetId, (overrides[assetId] || {})[number] || K.EDITIONS[assetId][number]);
            const state = K.STATE_INDEX[cell.state];
            message = true;
            setFeedback(K.ASSET_INDEX[assetId].label + ' · V' + number + '：' + state.label + '（' + state.zh + '）',
              cell.reason, cell.state === 'blocked' ? 'warm' : cell.state === 'bug' ? 'bad' : 'good');
            return;
          }

          if (target.closest('[data-act="sync-drifted"]')) {
            const ids = K.drifted(version, overrides);
            if (!ids.length) {
              message = true;
              setFeedback('没有可对齐的资产', 'V' + version + ' 里七类资产的行为投影都与当前代码一致，没有漂移的项。', 'good');
              return;
            }
            for (const assetId of ids) {
              const result = K.syncRow(assetId, version);
              overrides[assetId] = Object.assign({}, overrides[assetId], { [version]: result.edition });
            }
            const tally = K.counts(version, overrides);
            message = true;
            setFeedback('对齐了 ' + ids.length + ' 类资产', '对齐后 V' + version + '：In sync ' + tally['in-sync'] +
              ' 类，Updated ' + tally.updated + ' 类，Bug ' + tally.bug + ' 类，Blocked ' + tally.blocked +
              ' 类。对齐只让资产转而描述当前代码；代码本身有缺陷时，检查结果仍会变成 Bug。', tally.bug > 0 ? 'bad' : tally.blocked > 0 ? 'warm' : 'good');
            render();
            api.complete();
            api.announce('已把 ' + ids.length + ' 类资产对齐到 V' + version + '，其中 ' + tally.bug + ' 类判为 Bug。');
            return;
          }

          if (target.closest('[data-act="rerun"]')) {
            const result = K.rerunStale(version, overrides);
            const tally = K.counts(version, overrides);
            message = true;
            setFeedback('原样重跑：' + result.pass.length + ' 类资产自洽通过',
              '这 ' + result.pass.length + ' 类只说明各自的旧副本仍然自洽；其中 ' + tally.blocked +
              ' 类仍是 Blocked（漂移或证据不足），不能算通过；另有 ' + result.missing.length + ' 类这一轮没跑起来。要先对齐，再重跑。',
              tally.blocked > 0 ? 'warm' : 'good');
            render();
            api.announce('原样重跑完成：' + result.pass.length + ' 类自洽通过，' + result.missing.length + ' 类未跑完。');
            return;
          }

          if (target.closest('[data-act="sample"]')) {
            const seedText = el.seed.value.trim() || 'drift-7';
            const sample = K.sampleAssets(seedText, 3);
            const rows = K.matrix(overrides);
            const parts = sample.ids.map((assetId) => {
              const row = rows.find((item) => item.id === assetId);
              const cell = row.cells[version - 1];
              return row.label + '=' + K.STATE_INDEX[cell.state].label;
            });
            setSample('种子「' + sample.seed + '」抽到 ' + sample.count + ' 类：' + parts.join('，') +
              '。换一个种子会抽到别的资产，但每一格的状态仍然按同一条规则现算。', '');
            api.announce('按种子 ' + sample.seed + ' 抽检：' + parts.join('，') + '。');
            return;
          }

          if (target.closest('[data-act="reset"]')) {
            version = 2;
            overrides = {};
            message = null;
            el.seed.value = 'drift-7';
            setSample('尚未抽检。', '');
            render();
            api.announce('实验已重置到 V2 的初始资产状态。');
          }
        });

        renderLegend();
        render();
      }
    }
  });
})();
