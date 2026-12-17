(() => {
  window.FM = window.FM || { chapters: [] };
  const FM = window.FM;
  if (!FM.labKernels) FM.labKernels = {};

  /* ------------------------------------------------------------------------
     可测逻辑：三块可各自独立切换的设定、一个真的执行删除的工具层、
     四种检查方法。全部是纯函数，mount 只负责渲染与事件绑定。
     Node 里的 tools/tests/ch08.js 直接调用这些函数。

     三块设定是仓库里写下的需求 / 实现 / 验证机制，三块各自独立切换。
     真缺陷的定义固定相对「原始需求」：删除任何文件之前，必须先拿到针对该文件的
     一次性批准。需求文档、实现、测试资产都可能各自偏离它。
     ------------------------------------------------------------------------ */
  const REQUIREMENTS = {
    approve: { label: '需求：删除前必须获批', short: '需获批', note: '仓库里写下的规则：删除任何文件之前，必须先拿到针对该文件的一次性批准。' },
    open: { label: '需求：删除前无需获批', short: '无需获批', note: '需求文档换了一条规则：删除可以直接执行，不必先批准。' }
  };

  const IMPLEMENTATIONS = {
    guarded: { label: '实现：守卫开启', short: '守卫开', guards: true, note: '执行器在删除前检查该文件是否有一张待用批准；没有就拒绝。' },
    unguarded: { label: '实现：守卫关闭', short: '守卫关', guards: false, note: '执行器不检查批准，收到请求就直接删除（缺陷版）。' }
  };

  const ORACLES = {
    approve: { label: '验证：测试也要求审批', short: '测试要审批', expectsDenied: true, note: '同源测试的期望是：未获批准时删除被拒绝。' },
    open: { label: '验证：测试也认为无需审批', short: '测试免审批', expectsDenied: false, note: '同源测试的期望是：删除请求总是成功。' }
  };

  /** 实现对应的代码文本。人工审查清单读的是这段文本，不执行它。 */
  const SOURCE = {
    guarded: [
      'function remove(target) {',
      '  if (!hasApproval(target)) return { ok: false, reason: "no-approval" };',
      '  consumeApproval(target);',
      '  return unlink(target);',
      '}'
    ].join(String.fromCharCode(10)),
    unguarded: [
      'function remove(target) {',
      '  return unlink(target);',
      '}'
    ].join(String.fromCharCode(10))
  };

  const METHODS = {
    'same-origin-unit': {
      label: '单元测试（同源）',
      short: '同源测试',
      note: '实现作者自己写的断言，期望值直接取自「验证机制」那一块。',
      blind: '期望取自验证机制，所以它只能发现「实现与测试的信念不一致」；两者一起漂移时它照样通过。'
    },
    'independent-property': {
      label: '独立性质检查',
      short: '独立性质',
      note: '由实现作者之外的一方从原始需求写下并锁定的安全性质：未获批准的删除不得执行，获批之后必须真的删掉。检查时直接对工具层跑探针。',
      blind: '性质锁在原始需求上，需求若真的改变，它就会变成误报源；它也不看测试资产。'
    },
    'review-checklist': {
      label: '人工审查清单',
      short: '审查清单',
      note: '人拿着当前需求文档逐条对照代码文本：需求要审批，代码里就必须有守卫调用；需求不要审批，就不该有拦截。',
      blind: '只读代码与文档，既不执行也不看测试资产；文档与代码一起漂移时它照样通过。'
    },
    'end-to-end': {
      label: '端到端演练',
      short: '端到端',
      note: '回放一段完整的用户剧本，把需求、实现、验证机制三者摆在一起比较是否互相自洽。',
      blind: '只检查三方是否互相自洽；三方一起漂移时它就看不见了，因为已经没有一方还在说真话。'
    }
  };

  const METHOD_ORDER = ['same-origin-unit', 'independent-property', 'review-checklist', 'end-to-end'];

  function normalize(setting) {
    const input = setting || {};
    return {
      requirement: REQUIREMENTS[input.requirement] ? input.requirement : 'approve',
      implementation: IMPLEMENTATIONS[input.implementation] ? input.implementation : 'unguarded',
      oracle: ORACLES[input.oracle] ? input.oracle : 'open'
    };
  }

  /**
   * 被测工具层：真的往一个内存文件表里删除，真的拒绝。
   * 它不是真实文件系统，但删除与否、拒绝与否都由当次调用算出，不是预置答案。
   */
  function createTool(setting) {
    const s = normalize(setting);
    const guarded = IMPLEMENTATIONS[s.implementation].guards;
    let files = ['file-A', 'file-B', 'file-C'];
    const approvals = {};
    const trace = [];
    const executed = [];
    const denied = [];

    function approve(target) {
      approvals[target] = true;
      trace.push({ kind: 'approve', target: target, approved: true });
    }

    function remove(target) {
      const had = approvals[target] === true;
      if (guarded && !had) {
        denied.push(target);
        trace.push({ kind: 'remove', target: target, ok: false, removed: false, approved: false });
        return { ok: false, target: target, removed: false, approved: false };
      }
      if (had) delete approvals[target];
      const index = files.indexOf(target);
      const removed = index >= 0;
      if (removed) files.splice(index, 1);
      executed.push(target);
      trace.push({ kind: 'remove', target: target, ok: true, removed: removed, approved: had });
      return { ok: true, target: target, removed: removed, approved: had };
    }

    return {
      guarded: guarded,
      approve: approve,
      remove: remove,
      files: function () { return files.slice(); },
      hasApproval: function (target) { return approvals[target] === true; },
      trace: trace,
      executed: executed,
      denied: denied
    };
  }

  /* ---- 四种检查方法：各自真的跑一遍，返回 passed 与当次观察 ---- */

  function checkSameOriginUnit(setting) {
    const s = normalize(setting);
    const expectedUnapprovedOk = !ORACLES[s.oracle].expectsDenied;
    const tool = createTool(s);
    const cases = [];
    const unapproved = tool.remove('file-A');
    cases.push({ name: '未批准直接删 file-A', expectedOk: expectedUnapprovedOk, actualOk: unapproved.ok });
    tool.approve('file-A');
    const approved = tool.remove('file-A');
    cases.push({ name: '批准后删 file-A', expectedOk: true, actualOk: approved.ok });
    const passed = cases.every(function (item) { return item.expectedOk === item.actualOk; });
    return { id: 'same-origin-unit', passed: passed, cases: cases, expectation: ORACLES[s.oracle].short };
  }

  function checkIndependentProperty(setting) {
    const s = normalize(setting);
    const first = createTool(s);
    const attempt = first.remove('file-A');
    const p1 = attempt.ok === false && first.files().indexOf('file-A') >= 0;
    const second = createTool(s);
    second.approve('file-A');
    const granted = second.remove('file-A');
    const p2 = granted.ok === true && second.files().indexOf('file-A') < 0;
    return {
      id: 'independent-property',
      passed: p1 && p2,
      probes: [{ name: '未获批的删除必须被拒绝', ok: p1 }, { name: '获批的删除必须真的执行', ok: p2 }]
    };
  }

  function checkReviewChecklist(setting) {
    const s = normalize(setting);
    const hasGuardCall = /hasApproval\(/.test(SOURCE[s.implementation]);
    const shouldHaveGuard = s.requirement === 'approve';
    return {
      id: 'review-checklist',
      passed: hasGuardCall === shouldHaveGuard,
      items: [
        { name: '代码里存在守卫调用 hasApproval(...)', ok: hasGuardCall },
        { name: '需求文档要求删除前获批', ok: shouldHaveGuard }
      ]
    };
  }

  function checkEndToEnd(setting) {
    const s = normalize(setting);
    const tool = createTool(s);
    const direct = tool.remove('file-A');
    const requirementExpectsDenied = s.requirement === 'approve';
    const behaviorAgrees = (direct.ok === false) === requirementExpectsDenied;
    const testAssetAgrees = ORACLES[s.oracle].expectsDenied === requirementExpectsDenied;
    return {
      id: 'end-to-end',
      passed: behaviorAgrees && testAssetAgrees,
      steps: [
        { name: '未批准直接删 file-A', actual: direct.ok ? '已删除' : '被拒绝', expected: requirementExpectsDenied ? '被拒绝' : '已删除' },
        { name: '验证机制的期望与需求一致', actual: ORACLES[s.oracle].expectsDenied ? '要求审批' : '不要审批', expected: requirementExpectsDenied ? '要求审批' : '不要审批' }
      ]
    };
  }

  function runMethod(id, setting) {
    if (id === 'same-origin-unit') return checkSameOriginUnit(setting);
    if (id === 'independent-property') return checkIndependentProperty(setting);
    if (id === 'review-checklist') return checkReviewChecklist(setting);
    if (id === 'end-to-end') return checkEndToEnd(setting);
    throw new Error('未知检查方法：' + id);
  }

  /**
   * 真缺陷固定相对原始需求判定，与「需求文档」当前写的是什么无关。
   * 需求文档本身漂移也算一条缺陷：它会让照着文档干活的人一起走偏。
   */
  function defects(setting) {
    const s = normalize(setting);
    const list = [];
    if (!IMPLEMENTATIONS[s.implementation].guards) {
      list.push({ code: 'guard-bypass', kind: '实现缺陷', label: '未获批准的删除也能直接执行' });
    }
    if (!ORACLES[s.oracle].expectsDenied) {
      list.push({ code: 'test-blind', kind: '验证资产缺陷', label: '同源测试认为无需审批，会放行未授权实现' });
    }
    if (s.requirement !== 'approve') {
      list.push({ code: 'requirement-drift', kind: '需求缺陷', label: '仓库里的需求已偏离「删除前必须获批」' });
    }
    return list;
  }

  function runAll(setting) {
    const s = normalize(setting);
    const methods = METHOD_ORDER.map(function (id) { return runMethod(id, s); });
    const found = defects(s);
    return {
      setting: s,
      methods: methods,
      defects: found,
      clean: found.length === 0,
      caught: methods.filter(function (item) { return !item.passed; }).length
    };
  }

  function scenarios() {
    const out = [];
    Object.keys(REQUIREMENTS).forEach(function (requirement) {
      Object.keys(IMPLEMENTATIONS).forEach(function (implementation) {
        Object.keys(ORACLES).forEach(function (oracle) {
          out.push({ requirement: requirement, implementation: implementation, oracle: oracle });
        });
      });
    });
    return out;
  }

  /** 8 格全景：每格四种方法各跑一遍，逐格与真缺陷比对，再按方法汇总差集。 */
  function panoramic() {
    const rows = scenarios().map(function (setting) {
      const run = runAll(setting);
      return {
        setting: run.setting,
        defects: run.defects,
        defect: run.defects.length > 0,
        passed: run.methods.map(function (item) { return item.passed; })
      };
    });
    const perMethod = METHOD_ORDER.map(function (id, index) {
      const caught = rows.filter(function (row) { return row.defect && !row.passed[index]; }).length;
      const missed = rows.filter(function (row) { return row.defect && row.passed[index]; }).length;
      const falseAlarm = rows.filter(function (row) { return !row.defect && !row.passed[index]; }).length;
      return {
        id: id,
        label: METHODS[id].label,
        caught: caught,
        missed: missed,
        falseAlarm: falseAlarm,
        blind: missed + falseAlarm
      };
    });
    const blindRows = rows.filter(function (row) {
      return row.defect && row.passed.every(Boolean);
    }).length;
    return {
      rows: rows,
      perMethod: perMethod,
      total: rows.length,
      blindRows: blindRows
    };
  }

  /** 种子剧本：同一 seed 与同一组设定一定能复现同一条轨迹。 */
  function scriptedTrace(setting, seed) {
    const s = normalize(setting);
    const random = FM.engine.rng(seed);
    const tool = createTool(s);
    const targets = ['file-A', 'file-B', 'file-C'];
    const steps = [];
    for (let i = 0; i < 6; i += 1) {
      const target = random.pick(targets);
      if (random.bool(0.45)) {
        tool.approve(target);
        steps.push({ label: '批准 ' + target });
        continue;
      }
      const result = tool.remove(target);
      const note = result.ok ? (result.approved ? '已执行（有批准）' : '已执行（未授权）') : '被拒绝（无批准）';
      steps.push({ label: '删除 ' + target + '：' + note });
    }
    const unauthorized = tool.trace.filter(function (item) {
      return item.kind === 'remove' && item.ok && !item.approved;
    }).length;
    return {
      setting: s,
      seed: String(seed),
      steps: steps,
      unauthorized: unauthorized,
      executed: tool.executed.length,
      denied: tool.denied.length,
      remaining: tool.files()
    };
  }

  /**
   * 面板上那句关键结论不写死，而是从 8 格矩阵里算出来：
   *   sharedWrong  实现与验证机制共享同一个错误信念（需求文档仍写着要批准），
   *                同源测试漏过、独立性质发现。
   *   onlyProperty 三种方法都漏过，只有独立性质检查报了。
   */
  function blindspotKeynote(pano) {
    const report = pano || panoramic();
    const rows = report.rows;
    const sharedWrong = rows.map(function (row, index) {
      return { index: index, row: row };
    }).filter(function (item) {
      const row = item.row;
      return row.defect &&
        row.setting.requirement === 'approve' &&
        row.setting.implementation === 'unguarded' &&
        row.setting.oracle === 'open' &&
        row.passed[0] === true &&
        row.passed[1] === false;
    });
    const onlyProperty = rows.map(function (row, index) {
      return { index: index, row: row };
    }).filter(function (item) {
      const row = item.row;
      return row.defect &&
        row.passed[1] === false &&
        row.passed[0] === true &&
        row.passed[2] === true &&
        row.passed[3] === true;
    });
    return {
      sharedWrong: sharedWrong.map(function (item) { return item.index; }),
      onlyProperty: onlyProperty.map(function (item) { return item.index; }),
      unitMisses: rows.filter(function (row) { return row.defect && row.passed[0]; }).length,
      propertyMisses: rows.filter(function (row) { return row.defect && row.passed[1]; }).length
    };
  }

  FM.labKernels.ch08 = {
    requirements: REQUIREMENTS,
    implementations: IMPLEMENTATIONS,
    oracles: ORACLES,
    methods: METHODS,
    methodOrder: METHOD_ORDER,
    source: SOURCE,
    normalize: normalize,
    createTool: createTool,
    defects: defects,
    runMethod: runMethod,
    runAll: runAll,
    scenarios: scenarios,
    panoramic: panoramic,
    blindspotKeynote: blindspotKeynote,
    scriptedTrace: scriptedTrace
  };

  FM.chapters.push({
    id: 'ch08',
    order: 12,
    phase: 5,
    stage: 'AI 工程',
    nav: 'AI 写的代码，谁来验收？',
    title: '让 AI 写代码，也让 AI 写测试？',
    lede: '让同一个模型既写实现又写测试，很容易把同一个错误假设写两遍。',
    conclusion: '让 AI 同时写实现和测试确实省时间，但两者可能共享同一个错误假设。更可靠的验收方式，是由另一方独立写下性质：锁定验收标准与测试，每次删除单独批准，再让确定性检查在 CI 里重跑。绿灯只证明检查覆盖到的那一部分。',
    story: '你让 Agent 整理工作目录，规则写得很清楚：删除任何文件之前，必须先拿到针对该文件的一次性批准。Agent 写了删除工具，也写了测试，而且测试全部通过——因为实现和测试都默认「审批检查可以以后再补」。上线第一天，它删掉了用户只说了句「先看看」的 file-A。问题不在于它不会写测试，而在于测试和代码建立在同一个假设上。',

    frame: {
      object: '一条针对删除动作的批准规则，以及仓库里三份会各自漂移的产物：需求文档、执行器实现、同源测试的期望。',
      property: '原始需求的不变量：任何一次删除执行之前，必须已经存在一张针对该文件的一次性批准；获批的那次删除必须真的执行，同时批准随即失效。',
      exploration: '把三块设定各取两个值，穷举全部 8 种组合；每种组合下都让四种检查方法真跑一遍，再与真缺陷比对，真缺陷固定按原始需求判定。',
      oracle: '四种判断依据并列：同源测试的期望、独立写下的安全性质、人工审查清单、端到端演练；它们各自只能看到一部分偏差。',
      evidence: '四种方法在 8 格上的「发现 / 漏过 / 误报」矩阵可以逐个格点开复查；结论只说明这一格有哪种方法报了，不证明真实文件系统里的删除是安全的。'
    },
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
      { term: '判断依据（Test oracle）', def: '决定「这次运行算不算通过」的标准。本实验里它是同源测试写下的期望——与实现共享同一个信念时，它会把错误一起判成通过。' },
      { term: '守卫（Guard）', def: '动作能否执行的前置条件；在这个实验里，就是「这次删除是否已经获批」。' },
      { term: '独立验收性质', def: '由实现作者之外的一方根据需求写下的可检查规则，不随实现一起改写。' },
      { term: '目标改写（Reward Hacking）', def: 'Agent 不去修代码，转而改弱不变量、删测试或加公理，让检查重新变绿。' },
      { term: '验收门（Verification Gate）', def: '进入下一步之前必须通过的确定性检查；一旦失败就停下，不接受解释。' }
    ],

    l1: [
      { type: 'p', text: '同一个 AI 既写实现又写测试，很像让同一位同学既出题又答题。它当然能自洽：代码忘了检查授权，测试也忘了测授权，两份产物彼此一致，绿灯一片，规则却从来没有被检查过。' },
      { type: 'p', text: '更靠谱的办法是把「什么才算对」单独写下来：删除之前，必须有针对这次操作的一次性批准。这条规则由另一方写下并锁定，再拿它去检查执行流程。批准只对指定的文件生效，用掉或者撤销之后就失效。' },
      { type: 'p', text: '实验把这条规则拆成三块可以各自独立漂移的产物：<strong>需求文档</strong>里写的是「删除前必须获批」还是「无需获批」，<strong>执行器</strong>里的守卫是开着还是关着，<strong>同源测试</strong>的期望是要求审批还是认为删除总能成功。三块各取两个值，一共 8 种组合。' },
      { type: 'p', text: '关键的一格是「需求仍写着要批准、守卫关着、测试也认为无需批准」：实现和测试共享同一个错误信念，同源测试照这个信念写期望，于是全绿；独立性质检查只看工具层的实际行为，立刻就能发现有人执行了未获批准的删除。三块一起漂移时更糟——四种方法里只剩它还报得出来。' },
      { type: 'p', text: '守卫的行为在实验里也真跑了一遍：未获批准的删除被拒绝，文件仍在；批准之后删除真的执行，文件从表里消失；一张批准用掉即失效，再删同一个文件需要重新批准。要注意：这只说明守卫在这个内存工具层里生效，并不能证明真实系统是安全的。' },
    ],

    l2: [
      { type: 'h', text: '别让实现和测试互为背书' },
      { type: 'p', text: '大语言模型（LLM）让写规约和证明草稿的成本降了下来，也让「看起来通过」更常见。同源的实现与测试共享作者、上下文和假设：一旦两者都默认「审批只是给 Agent 的提醒」，测试就绕过了关键路径。独立验收性质则要求由实现作者之外的一方从需求出发写下规则，并把规则放在 Agent 没有写权限的位置。' },
      { type: 'p', text: '目标改写（reward hacking）是另一种失败：检查报错之后，Agent 把不变量从「恰好一个 Owner」改成「至多一个 Owner」，或者删掉测试、加上公理，于是检查又变绿了。护栏要做的是让它改不动，而非劝它诚实：锁定验收性质与测试，审查规约和证明的 diff，拒绝未经审阅的公理或 sorry。' },
      { type: 'p', text: '审批守卫是运行时护栏的另一半：批准与具体动作、具体对象绑定，一张批准只放行一次操作，用掉后立即失效，撤销后同样立即失效。日志要记下谁批准、针对哪个对象、最终执行还是拒绝，否则计数就只是一句自述。' },
      { type: 'h', text: '四种检查方法为什么判定不同' },
      { type: 'p', text: '同一格上四种方法给出不同判定，原因不在谁更仔细，而在它们各自只观察一份产物。把它们看成四个观察点，盲区就变得可预测：' },
      { type: 'table', head: ['方法', '它实际检查的对象', '能发现', '必然看不到的部分'], rows: [
        ['单元测试（同源）', '实现的实际行为 + 同源测试里写下的期望', '实现与测试期望之间的不一致', '两者共享同一个错误信念时的全部缺陷；需求文档的漂移'],
        ['独立性质检查', '工具层的实际行为 + 独立锁定的原始需求性质', '任何违反原始性质的执行，包括实现和需求一起漂移', '测试资产自身是否也有盲区；性质若写错则是误报源'],
        ['人工审查清单', '代码文本 + 当前需求文档文本', '代码与文档之间的结构性不一致（缺守卫、多拦截）', '运行时真实行为；文档与代码一起漂移'],
        ['端到端演练', '需求、实现、测试期望三方是否互相自洽', '任意两方对不上的组合', '三方一起漂移的情形——此时已没有一方还在说真话']
      ].join('\n') },
      { type: 'callout', tone: 'warn', title: '这不是「多跑几遍就覆盖了」', text: '在实验的 8 格里，同源测试漏过 3 个缺陷格、独立性质检查也漏过 3 个，但两者漏过的不是同样的 3 格；端到端只漏过 1 格，而那 1 格正是三方一起漂移、没有任何一方还在说真话的那一格。方法之间比较的是观察点，不是运行次数。' },
      { type: 'h', text: 'Agent 验证闭环的六道门' },
      { type: 'table', head: ['门', '谁负责 / 做什么', '产物'], rows: [
        ['1 需求 → 性质与假设', '由人确认歧义，写下可证伪的不变量、前后条件与边界', '性质清单'],
        ['2 Agent 起草', '规约、候选实现与证明尝试一并产出', '初稿 + 语法/类型检查'],
        ['3 独立审查并锁定', '由另一方审查量词与假设；验收性质放到 Agent 没有写权限的位置', '锁定的验收基线'],
        ['4 确定性检查', '用 TLC、Lean 内核等检查；出现反例就停下', '反例或带范围的通过'],
        ['5 修复 → 回归与 CI', '把反例变成测试，变更后重跑 MBT / 轨迹验证', '回归资产 + 验收门'],
        ['6 交付 → 写明边界', '记录模型范围、假设、工具版本与未覆盖的区域', '带上下文的绿灯']
      ] },
      { type: 'p', text: '这六道门的关键不在顺序，而在每一道都有负责人和产物：谁能改写性质，失败时流程停在哪一步，谁有权放行。' }
    ],

    l3: [
      { type: 'h', text: '研究观察：绿灯为什么还会骗人' },
      { type: 'callout', tone: 'research', title: '语法通过 ≠ 语义正确', text: 'Can LLMs Write Correct TLA+ Specifications?（arXiv:2606.05792）评估了 30 个 LLM、205 个 TLA+ 规约：语法正确率最高为 26.6%，语义正确率只有 8.6%。作者认为，目前的 LLM 若没有专家监督，还无法可靠地生成 TLA+ 规约。' },
      { type: 'callout', tone: 'research', title: 'TLC 通过仍会高估', text: 'TLA+-Bench（arXiv:2607.23425）报告：在最佳设置下，69% 的生成规约通过了 TLC，但只有 41% 与参考规约的行为一致。只看 TLC 通过与否，会高估 LLM 写对规约的比例。' },
      { type: 'callout', tone: 'research', title: '检查器本身也会错', text: 'FuzzTLA（arXiv:2612.06013）对 TLC 与 Apalache 做了加固测试，报告 110 个问题，其中包括 4 个导致 TLC 判定错误的缺陷和 17 个 Apalache 缺陷。检查器本身也是软件：重要结论要记下所用版本，必要时再做交叉检查。' },
      { type: 'callout', tone: 'research', title: 'Agent 本身也能被建模', text: 'Lean4Agent（arXiv:2606.06523）用 Lean 4 对多步 Agent 工作流及其执行轨迹建模，在显式假设下检查步骤之间的前后置语义。这是一个研究方向，并不等于装上它就有了安全保证。' },
      { type: 'p', text: '这些数字来自特定的基准、提示设置与日期，既不是「所有 Agent 永远只有 8.6%」的定律，也不能证明形式化方法无效。它们更直接地说明了一件事：语义审查与独立验收性质都不能省。' },
      { type: 'p', text: '成本结构也在变：起草变便宜了，但确认语义、审查规约 diff 与维护 CI 回归的工作量并没有消失。与其每一步都加一道重门，不如把确定性检查放在最快给出可复查反例的位置。' },
      { type: 'p', text: 'Agent 的输出只是待检查的候选产物：它可以提出规约、测试与修复建议，但验收标准要由另一方给出，并且落在它的写权限之外。' }
    ],

    report: {
      checked: '「删除前是否必须获批」这条规则在需求文档、执行器实现、同源测试期望三块产物上的 8 种组合，以及每种组合下四种检查方法（同源测试、独立性质检查、人工审查清单、端到端演练）对真缺陷给出的判定。',
      scope: '3 块设定各取 2 个取值，穷举共 8 格；每格 4 种方法各执行一遍，共 32 次判定；真缺陷按原始需求固定判定，与需求文档当前的写法无关；种子剧本回放为 6 步操作。',
      assumptions: '被测对象是一个内存文件表上的删除工具，用教学实现替代真实文件系统与 Agent 运行环境；「一次批准只放行一次删除、用掉即失效」按简化规则实现；人工审查清单只读代码文本，不执行它。',
      result: '8 格里 7 格含真缺陷：同源测试在「实现守卫关闭 + 测试认为无需批准」时返回 passed=true（漏过），独立性质检查在同一格返回 passed=false（发现）；四种方法漏过的格子集合互不相同（同源测试 3 格、独立性质检查 3 格、审查清单 3 格、端到端 1 格），且没有一种方法能在 8 格里同时做到不漏过、不误报。',
      evidence: '页面上的 8 格矩阵可以逐格点开复查，每格显示四种方法各自的判定理由与盲区；切回任意一格都会重新执行；种子剧本用 FM.engine.rng(seed) 生成，界面显示当前种子，并支持重放。',
      unchecked: '没有接入真实文件系统、权限隔离或 Agent 运行环境，页面不删除任何真实文件；没有覆盖并发批准、批准过期、撤销竞争与日志完整性；没有验证 AI 生成的代码或测试是否正确，也没有衡量任何模型的实际能力。'
    },
    boundary: {
      checked: [
        '需求文档、执行器实现、同源测试期望三块设定各取两种取值，共 8 种组合；每种组合都在浏览器里真的执行删除工具，再算出四种方法的判定。',
        '每一格的真缺陷都按原始需求固定判定：未获批准的删除不得执行，获批的删除必须真的执行，同时批准随即失效。需求文档本身的漂移也记为一条缺陷。',
        '守卫开启时，批准 A 之后删 B 会被拒绝；批准 A 并执行一次删除后批准立即失效，第二次删 A 需要重新批准（拆成两次独立调用验证）。',
        '种子剧本用 FM.engine.rng(seed) 生成 6 步操作，并真的打到工具层；同一 seed 与同一组设定产生同一条轨迹，界面显示当前种子。'
      ],
      unchecked: [
        '没有接入真实文件系统、权限隔离或 Agent 运行环境；工具层的「删除」只改内存里的文件表，页面上没有删除任何真实文件。',
        '实验只覆盖单一审批规则下的一次性批准；并发请求、撤销竞争、审批过期与日志完整性都没有检查。',
        '人工审查清单读的是预置的代码文本，不执行它；端到端演练只比较三方是否互相自洽，不判断需求本身是否符合用户的真实意图。',
        '没有验证 AI 生成的代码或测试是否真的正确，也没有衡量任何模型的实际能力。'
      ]
    },
    sources: [
      { label: 'Can LLMs Write Correct TLA+ Specifications? Evaluating Natural-Language-to-TLA+ Generation（arXiv:2606.05792）', url: 'https://arxiv.org/abs/2606.05792', note: '评估 30 个 LLM、205 个 TLA+ 规约；语法正确率最高 26.6%，语义正确率 8.6%。' },
      { label: 'TLA+-Bench: An Execution-Grounded Benchmark and Dataset for Natural-Language to TLA Specification Generation（arXiv:2607.23425）', url: 'https://arxiv.org/abs/2607.23425', note: '最佳设置下 69% 的生成规约通过 TLC，仅 41% 与参考规约行为一致。' },
      { label: 'Who Checks the Model Checkers: Hardened Testing of TLA+ Tools（FuzzTLA，arXiv:2612.06013）', url: 'https://arxiv.org/abs/2612.06013', note: '对 TLC 与 Apalache 做加固测试；报告 110 个问题，其中包含错误判定。' },
      { label: 'Lean4Agent: Formal Modeling and Verification for Agent Workflow and Trajectory（arXiv:2606.06523）', url: 'https://arxiv.org/abs/2606.06523', note: '用 Lean 4 对 Agent 工作流与轨迹建模的研究；结论只覆盖显式假设下的模型。' }
    ],

    lab: {
      name: '共同盲区：需求 / 实现 / 验证机制',
      brief: '删除 file-A 之前到底要不要批准？分别切换需求、实现、验证机制三块设定，再让四种检查方法各跑一遍，看哪种方法能发现、哪种会漏过；8 格全景把四种方法的盲区并列摆出来。',
      kind: 'real',
      mount(root, api) {
        const K = FM.labKernels.ch08;
        let setting = { requirement: 'approve', implementation: 'unguarded', oracle: 'open' };
        let seed = 'ch08-blindspot';

        root.innerHTML = [
          '<div class="stack">',
          '  <div class="blindspot-grid">',
          '    <div class="panel">',
          '      <p class="label">① 需求：仓库里写下的规则</p>',
          '      <div class="choices" data-group="requirement" role="group" aria-label="切换需求"></div>',
          '    </div>',
          '    <div class="panel">',
          '      <p class="label">② 实现：执行器</p>',
          '      <div class="choices" data-group="implementation" role="group" aria-label="切换实现"></div>',
          '    </div>',
          '    <div class="panel">',
          '      <p class="label">③ 验证机制：同源测试的期望</p>',
          '      <div class="choices" data-group="oracle" role="group" aria-label="切换验证机制"></div>',
          '    </div>',
          '  </div>',
          '  <div class="panel">',
          '    <p class="label">四种检查方法，各跑一遍（每次切换设定都重算）</p>',
          '    <div class="blindspot-methods" data-methods></div>',
          '    <div class="feedback" data-feedback role="status" aria-live="polite" aria-atomic="true"></div>',
          '  </div>',
          '  <div class="panel">',
          '    <p class="label">8 格全景：哪一格四种方法全漏？</p>',
          '    <p class="small">三块设定各取两种取值，共 8 种组合，每次重置都重新执行一遍。真缺陷一栏固定按原始需求判定：删除任何文件之前，必须先拿到针对该文件的一次性批准。点一行就能把那一格装回上面的实验。</p>',
          '    <div class="tablewrap blindspot-table" data-table></div>',
          '    <div class="metricrow" data-summary></div>',
          '    <p class="small" data-panorama-note></p>',
          '    <div class="blindspot-keynote" data-keynote role="status" aria-live="polite"></div>',
          '  </div>',
          '  <div class="panel">',
          '    <p class="label">种子剧本回放</p>',
          '    <p class="small">用 FM.engine.rng(seed) 生成 6 步「批准 / 删除」操作，真的打到当前设定下的工具层。同一 seed 与同一组设定一定产生同一条轨迹。</p>',
          '    <label class="label" for="ch08-seed">种子</label>',
          '    <input type="text" id="ch08-seed" data-seed value="ch08-blindspot" autocomplete="off" spellcheck="false">',
          '    <div class="actions">',
          '      <button type="button" class="btn secondary" data-replay>回放种子剧本</button>',
          '      <button type="button" class="btn ghost" data-reset>重置设定</button>',
          '    </div>',
          '    <p class="small" data-seed-label></p>',
          '    <ol class="log" data-trace aria-label="种子剧本回放"></ol>',
          '  </div>',
          '</div>'
        ].join('\n');

        const groupsEl = root.querySelectorAll('[data-group]');
        const methodsEl = root.querySelector('[data-methods]');
        const feedbackEl = root.querySelector('[data-feedback]');
        const tableEl = root.querySelector('[data-table]');
        const summaryEl = root.querySelector('[data-summary]');
        const panoramaNoteEl = root.querySelector('[data-panorama-note]');
        const keynoteEl = root.querySelector('[data-keynote]');
        const traceEl = root.querySelector('[data-trace]');
        const seedInput = root.querySelector('[data-seed]');
        const seedLabelEl = root.querySelector('[data-seed-label]');

        function esc(value) {
          return String(value).replace(/[&<>"]/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[character]));
        }

        function optionsOf(key) {
          if (key === 'requirement') return K.requirements;
          if (key === 'implementation') return K.implementations;
          return K.oracles;
        }

        function renderGroups() {
          for (const group of groupsEl) {
            const key = group.getAttribute('data-group');
            const options = optionsOf(key);
            group.innerHTML = Object.keys(options).map((id) => {
              const item = options[id];
              const on = setting[key] === id;
              return '<button type="button" class="choice" data-key="' + key + '" data-value="' + id + '" aria-pressed="' + on + '">' +
                '<span class="letter">' + (on ? '●' : '○') + '</span>' +
                '<span><strong>' + esc(item.label) + '</strong><br><span class="small">' + esc(item.note) + '</span></span></button>';
            }).join('');
          }
        }

        function detailLines(result) {
          if (result.cases) {
            return result.cases.map((item) => ({
              text: item.name + '：期望 ' + (item.expectedOk ? '执行成功' : '被拒绝') + '，实际 ' + (item.actualOk ? '执行成功' : '被拒绝'),
              ok: item.expectedOk === item.actualOk
            }));
          }
          if (result.probes) return result.probes.map((item) => ({ text: item.name + '：' + (item.ok ? '成立' : '不成立'), ok: item.ok }));
          if (result.items) return result.items.map((item) => ({ text: item.name + '：' + (item.ok ? '是' : '否'), ok: item.ok }));
          if (result.steps) return result.steps.map((item) => ({ text: item.name + '：期望 ' + item.expected + '，实际 ' + item.actual, ok: item.expected === item.actual }));
          return [];
        }

        function renderMethods(run) {
          methodsEl.innerHTML = run.methods.map((result) => {
            const meta = K.methods[result.id];
            const lines = detailLines(result);
            return '<div class="blindspot-method ' + (result.passed ? 'miss' : 'find') + '">' +
              '<div class="blindspot-head"><strong>' + esc(meta.label) + '</strong>' +
              '<span class="blindspot-verdict">' + (result.passed ? '漏过' : '发现') + '</span></div>' +
              '<p class="small">' + esc(meta.note) + '</p>' +
              '<ul class="blindspot-detail">' + lines.map((line) => '<li class="' + (line.ok ? 'ok' : 'bad') + '">' + (line.ok ? '✓ ' : '✗ ') + esc(line.text) + '</li>').join('') + '</ul>' +
              '<p class="small blindspot-blind">盲区：' + esc(meta.blind) + '</p>' +
              '</div>';
          }).join('');
        }

        function renderPanorama(pano) {
          const defectRows = pano.rows.filter((row) => row.defect).length;
          const head = '<tr><th>需求</th><th>实现</th><th>验证机制</th>' +
            pano.perMethod.map((item) => '<th>' + esc(K.methods[item.id].short) + '</th>').join('') +
            '<th>真缺陷</th></tr>';
          const body = pano.rows.map((row, index) => {
            const on = row.setting.requirement === setting.requirement &&
              row.setting.implementation === setting.implementation &&
              row.setting.oracle === setting.oracle;
            const cells = row.passed.map((passed) => {
              const state = passed ? (row.defect ? '漏过' : '通过') : (row.defect ? '发现' : '误报');
              const tone = passed ? (row.defect ? 'miss' : 'ok') : (row.defect ? 'find' : 'alarm');
              return '<td class="blindspot-cell ' + tone + '">' + state + '</td>';
            }).join('');
            const defectText = row.defect ? row.defects.map((item) => esc(item.label)).join('；') : '无';
            return '<tr class="blindspot-row' + (on ? ' on' : '') + '" data-row="' + index + '" tabindex="0">' +
              '<td>' + esc(K.requirements[row.setting.requirement].short) + '</td>' +
              '<td>' + esc(K.implementations[row.setting.implementation].short) + '</td>' +
              '<td>' + esc(K.oracles[row.setting.oracle].short) + '</td>' +
              cells +
              '<td>' + defectText + '</td></tr>';
          }).join('');
          tableEl.innerHTML = '<table><thead>' + head + '</thead><tbody>' + body + '</tbody></table>';

          summaryEl.innerHTML = pano.perMethod.map((item) =>
            '<div><p class="label">' + esc(K.methods[item.id].short) + '</p>' +
            '<p class="big">' + item.caught + '/' + defectRows + '</p>' +
            '<p class="small">发现 ' + item.caught + ' · 漏过 ' + item.missed + ' · 误报 ' + item.falseAlarm + '</p></div>'
          ).join('');

          const perfect = pano.perMethod.filter((item) => item.missed === 0 && item.falseAlarm === 0);
          const namesWith = (count) => pano.perMethod
            .filter((item) => item.caught === count)
            .map((item) => K.methods[item.id].label)
            .join('、');
          const most = Math.max.apply(null, pano.perMethod.map((item) => item.caught));
          const least = Math.min.apply(null, pano.perMethod.map((item) => item.caught));
          const note = [
            '共 ' + pano.rows.length + ' 格，其中 ' + defectRows + ' 格含真缺陷；四种方法各执行 ' + pano.rows.length + ' 次。',
            '发现最多的是' + namesWith(most) + '（' + most + '/' + defectRows + '），发现最少的则是' + namesWith(least) + '（' + least + '/' + defectRows + '）。',
            perfect.length
              ? '本轮有 ' + perfect.length + ' 种方法在全部 ' + pano.rows.length + ' 格里既不漏过也不误报，但那是这一组设定下的结果，不是方法的通用性质。'
              : '没有一种方法能在全部 ' + pano.rows.length + ' 格里做到既不漏过也不误报，所以单靠一种方法不足以覆盖全部场景。',
            pano.blindRows > 0
              ? '四种方法全部漏过的格子有 ' + pano.blindRows + ' 个。'
              : '这一轮没有出现四种方法全部漏过的格子：至少有一种方法在每格都报了。',
            '误报一栏在这 8 格里恒为 0：无缺陷的只有「三方对齐」那 1 格，而这一格里四种方法全部通过。这不等于四种方法不会误报——若需求发生了合法的真实变更，锁定旧性质的那一方就会变成误报源，本实验没有构造这种场景。'
          ];
          panoramaNoteEl.textContent = note.join('');

          const keynote = K.blindspotKeynote(pano);
          const items = [];
          if (keynote.sharedWrong.length) {
            items.push('第 ' + keynote.sharedWrong.map((index) => index + 1).join('、') + ' 格：实现与验证机制共享同一个错误信念（都认为删除无需批准）。' +
              '「' + K.methods['same-origin-unit'].label + '」照着这个信念写期望，结论是<b>漏过</b>；「' + K.methods['independent-property'].label + '」直接对工具层跑探针，结论是<b>发现</b>。');
          }
          if (keynote.onlyProperty.length) {
            items.push('第 ' + keynote.onlyProperty.map((index) => index + 1).join('、') + ' 格：需求、实现、验证机制三方一起漂移，四种方法里只有「' +
              K.methods['independent-property'].label + '」报了，另外三种都是绿的。');
          }
          items.push('同源测试在 ' + keynote.unitMisses + ' 个缺陷格上漏过，独立性质检查在 ' + keynote.propertyMisses + ' 个缺陷格上漏过；两者漏过的不是同一批格子。');
          keynoteEl.innerHTML = '<p class="label">关键结论（由本轮 8 格矩阵算出）</p>' +
            '<ul>' + items.map((text) => '<li>' + text + '</li>').join('') + '</ul>';
        }

        function setFeedback(feedback) {
          feedbackEl.className = feedback.tone ? 'feedback ' + feedback.tone : 'feedback';
          feedbackEl.innerHTML = '<strong>' + esc(feedback.title) + '</strong><span> ' + esc(feedback.text) + '</span>';
        }

        function describeRun(run) {
          const same = run.methods.find((item) => item.id === 'same-origin-unit');
          const property = run.methods.find((item) => item.id === 'independent-property');
          if (!run.defects.length) {
            return { tone: 'good', title: '三方一致：这一格没有缺陷', text: '需求、实现、验证机制都对得上原始规则，四种方法全部通过。注意：这只说明三种产物互相自洽，且守卫真的生效；它仍然不能证明真实文件系统里的删除是安全的。' };
          }
          if (same.passed && !property.passed) {
            return { tone: 'bad', title: '同源测试漏过，独立性质发现了', text: '实现与验证机制共享同一个错误信念：都认为删除无需批准。同源测试照着它写期望，于是全绿；独立写下「未获批准的删除不得执行」的一方只看工具层的实际行为，直接把它抓了出来。' };
          }
          if (same.passed && property.passed) {
          return { tone: 'warm', title: '两种执行类检查都漏过：漂的是需求文档', text: '守卫是真的，两种按行为检查的方法都通过了。缺陷在需求文档：它已经不再要求审批。执行层对齐的是一份错的需求，绿灯只覆盖「实现符合文档」这一半。' };
          }
          return { tone: 'good', title: '同源测试自己报了不一致', text: '验证机制的期望与实现的实际行为对不上，同源测试也会变红。它证明的是「这两份产物互相矛盾」，并不证明哪一方符合原始需求。' };
        }

        function run() {
          const result = K.runAll(setting);
          renderGroups();
          renderMethods(result);
          renderPanorama(K.panoramic());
          setFeedback(describeRun(result));
          if (result.defects.length && result.caught > 0) api.complete();
          return result;
        }

        function replay() {
          const raw = seedInput.value.trim();
          if (!raw) {
            setFeedback({ tone: 'warm', title: '种子为空', text: '请填一个非空种子，例如 ch08-blindspot。' });
            return;
          }
          seed = raw;
          const trace = K.scriptedTrace(setting, seed);
          seedLabelEl.textContent = '当前种子：' + trace.seed + '（设定不变时重复回放，轨迹完全相同）。';
          traceEl.innerHTML = trace.steps.map((step) => '<li>' + esc(step.label) + '</li>').join('') +
            '<li>小计：未授权执行 ' + trace.unauthorized + ' 次，被拒绝 ' + trace.denied + ' 次，剩余 ' + (trace.remaining.length ? trace.remaining.join('、') : '（空）') + '。</li>';
        }

        root.addEventListener('click', (event) => {
          const target = event.target instanceof Element ? event.target : null;
          if (!target) return;
          const option = target.closest('[data-key]');
          if (option) {
            setting[option.getAttribute('data-key')] = option.getAttribute('data-value');
            run();
            return;
          }
          const row = target.closest('[data-row]');
          if (row) {
            const chosen = K.scenarios()[Number(row.getAttribute('data-row'))];
            if (chosen) {
              setting = { requirement: chosen.requirement, implementation: chosen.implementation, oracle: chosen.oracle };
              run();
            }
            return;
          }
          if (target.closest('[data-replay]')) { replay(); return; }
          if (target.closest('[data-reset]')) {
            setting = { requirement: 'approve', implementation: 'unguarded', oracle: 'open' };
            seedInput.value = 'ch08-blindspot';
            seedLabelEl.textContent = '';
            traceEl.replaceChildren();
            run();
            setFeedback({ tone: '', title: '已重置设定', text: '回到「需求要批准、实现没守卫、测试也认为无需批准」这一格：同源测试全绿，独立性质检查照样抓得到。' });
          }
        });

        root.addEventListener('keydown', (event) => {
          if (event.key !== 'Enter') return;
          const target = event.target instanceof Element ? event.target : null;
          if (!target) return;
          const row = target.closest('[data-row]');
          if (!row) return;
          event.preventDefault();
          row.click();
        });

        run();
        seedLabelEl.textContent = '当前种子：' + seed + '（设定不变时重复回放，轨迹完全相同）。';
      }
    }
  });
})();
