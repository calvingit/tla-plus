(() => {
  window.FM = window.FM || { chapters: [] };

  window.FM.chapters.push({
    id: 'ch09',
    order: 9,
    stage: '长期维护',
    nav: '昨天通过还作数吗',
    title: '昨天通过，今天还作数吗？',
    lede: '代码一改，旧模型可能还在替你「通过」。',
    conclusion: '验证器不会自动知道代码变了。旧模型再次 PASS，只能说明它描述的仍是昨天的规则。先确认它是否还对应现在的代码，再同步重跑；不要靠削弱性质换取绿灯。',
    story: '周五下午，库存服务在提测前跑了一遍 TLA+ 模型：<code>stock ≥ 0</code>，PASS。周一，有人为了省一次查询，删掉了提交时的库存再检查，模型却没有跟着改。CI 里的旧模型重跑，照样 PASS。直到两个并发请求把库存扣成 −1，大家才发现：这盏绿灯照的还是上周的代码。',

    predict: {
      question: '代码删掉了提交时的检查，模型没有同步。CI 里的旧模型最可能给出什么结果？',
      choices: [
        '因为代码已经变了，所以必然 FAIL',
        '仍然 PASS，但它已经不代表今天的代码',
        '检查器会自动比对代码，发现这次漂移',
        '模型会自动更新，并给出新的反例'
      ],
      answer: 1,
      why: '模型检验器只检查你交给它的模型。旧模型里还留着「提交时再检查」这条规则，于是它继续证明旧结论；它并不知道生产代码已经删掉了这道检查。'
    },

    terms: [
      { term: '规约漂移（Specification drift）', def: '模型、假设或验证程序与当前代码不再一致。' },
      { term: '同步模型', def: '按当前代码更新模型并重新运行检查，而不是只改版本号。' },
      { term: '不可削弱性质', def: '不能让「已经通过」成为修改安全性的理由；承诺确实变了，也要留下依据。' },
      { term: '反例回放', def: '把模型给出的违反轨迹拿到真实代码上逐步重放，确认它能否发生。' },
      { term: '同步提交（sync commit）', def: '最后一次确认「这份验证仍然描述那份代码」的提交号。' }
    ],

    l1: [
      { type: 'p', text: '你刚刚把同一份代码放进了两条时间线：代码升到 V2，模型还停在 M1。旧模型照样通过，因为它检查的是 V1 的规则。工具不认识你的仓库，也不知道你删掉了一行检查；它只回答一个问题：按这份模型，有没有反例。' },
      { type: 'p', text: '所以「模型通过了」至少隐含三个前提：通过的是哪个版本的模型，它还在不在描述当前的代码，它检查的性质有没有被悄悄削弱。三条里有一条对不上，绿灯就只是一张历史截图。' },
      { type: 'callout', tone: 'warn', title: '真正危险的不是红灯', text: '红灯逼你行动；旧模型的绿灯让你以为不必行动。' },
      { type: 'p', text: '维护也不等于把模型重跑一遍。先看代码改了什么，判断它是否改变了模型所描述的行为；如果改了，就把模型改到与当前代码一致，再跑一次。新结果 FAIL 有两种可能：代码真有 Bug，或者模型改错了。两种情况都要回到代码确认，不能靠削弱性质收场。' }
    ],

    l2: [
      { type: 'h', text: '一次漂移，四种判断' },
      { type: 'p', text: '「模型和代码不一致」不是结论，而是需要分类的信号。先把旧检查跑一遍留底，再逐个读同步提交以来覆盖范围内代码的改动，逐项判断：' },
      { type: 'table', head: ['改动', '对验证意味着什么', '动作'], rows: [
        ['语义没变（改名、格式化、等价重构）', '模型仍描述当前行为', '确认后更新同步提交与覆盖范围'],
        ['一步被拆成两步、检查被删除或移动', '模型不再描述代码', '按当前代码更新模型，再重跑'],
        ['承诺有意改变（有文档或变更记录为证）', '性质需要随承诺修改', '写下旧表述、新表述与依据'],
        ['代码变了，但找不到承诺改变的根据', '可能是 Bug', '更新模型并回放反例，不要先削弱性质']
      ] },
      { type: 'h', text: '让 CI 有机会发现漂移' },
      { type: 'p', text: '把模型、性质、运行命令和产品代码放进同一个仓库，走同一套评审。在验证 Skill 里记录覆盖了哪些文件或函数、边界与假设、运行命令、工具版本，以及最后确认「这份验证仍描述那份代码」的提交号 <code>sync commit</code>。CI 每天重跑旧检查还不够；它应当在 <code>sync commit..HEAD</code> 碰到覆盖代码时提醒维护。' },
      { type: 'code', lang: 'text', caption: '维护记录示意（不是已校验的模型）', code: [
          '维护记录（示意）',
          'Property   = stock >= 0',
          'Covers     = inventory.commit, inventory.reserve',
          'Bound      = 2 requests, stock in 0..2',
          'SyncCommit = 7c1e9a2'
        ].join('\n') },
      { type: 'p', text: '同步时最常见的事故，是为了让检查通过而削弱性质：把 <code>stock ≥ 0</code> 改成 <code>stock ≥ −1</code>，或者把边界从两个请求减到一个。这不是修复，是把警报关掉。只有变更记录明确说明业务承诺确实变了——例如产品允许预售，文档和测试也一起改过——才可以改性质，并留下旧表述、新表述和依据。' },
      { type: 'callout', tone: 'experience', title: '先让它会失败', text: '改完模型后，故意删掉一处检查或者调换一步，确认新模型还能抓到违规；如果抓不到，它可能已经变成一张安慰剂。' },
      { type: 'p', text: '同步模型后如果 FAIL，还要回放：把模型给出的轨迹拿到真实代码上逐步验证。每一步都能发生，才算代码缺陷；只要有一步发生不了，就说明模型写错了。' }
    ],

    l3: [
      { type: 'h', text: 'pstack 的 create / maintain 双 Skill' },
      { type: 'p', text: 'pstack 把维护写成了两个项目级 Skill。<code>create-formal-verification-skill</code> 从代码里挑出「失败代价最高、测试覆盖最少」的承诺，记录工具、边界、命令与同步提交，再用故障注入检验这套检查能不能失败。<code>maintain-formal-verification-skill</code> 处理绕过它发生的代码改动：先原样跑一次，逐个读覆盖范围内的 commit，按代码更新模型而不是照着结果改模型，再重跑并回放反例。' },
      { type: 'list', items: [
        '<strong>in sync</strong>：同步之后，代码里没有出现改变所描述行为的改动，检查通过。',
        '<strong>updated</strong>：代码变了，验证已重新对齐，检查通过。',
        '<strong>bug</strong>：验证已描述当前代码，失败说明代码违反性质，不是漂移。',
        '<strong>blocked</strong>：无法重新对齐，或者根本跑不起来，必须说明原因。'
      ] },
      { type: 'p', text: '这四种结果不是互斥的分类。同一份检查可以既是 <code>updated</code> 又是 <code>bug</code>：对齐之后，验证重新描述了当前代码，而代码本身违反了性质——两件事同时成立，报告要分开写清。' },
      { type: 'callout', tone: 'fact', title: '维护 Skill 的强制规则', text: '只改验证文件，不改产品代码；失败时不得削弱性质；更新后仍要故意破坏一次，确认检查还能失败；报告里要逐项说明哪些是过时模型，哪些是代码缺陷。' },
      { type: 'p', text: '模型同步后仍然 FAIL，同样有两种解释：代码错，或者模型改错了。回放能把两者分开：只有轨迹的每一步都能在真实代码里出现，才算 Bug 候选，同时要给出引入它的 commit 和一句实际影响。' },
      { type: 'p', text: '2024 年的轨迹验证（trace validation）工作把真实程序轨迹映射到 TLA+ 规约，再用 TLC 检查两者是否一致。作者报告在若干个分布式程序上都发现了规约与实现之间的差异，也提醒轨迹只记录变量更新，判定结果要结合插桩范围来解释（<a href="https://arxiv.org/abs/2404.16075">Cirstea 等，arXiv:2404.16075</a>）。' },
      { type: 'callout', tone: 'sim', title: '本章实验的范围', text: '实验里的 V1、V2、M1、M2 与反例轨迹都是预置的教学模拟，没有运行 TLC、Apalache 或任何验证器。' }
    ],

    boundary: {
      checked: [
        '在预置的两个版本里，旧模型 M1 跑 V2 代码仍然 PASS，实验把这次结果标成「过期」。',
        '把模型同步到 V2 后它允许两次提交，反例轨迹显示 stock 从 1 降到 −1。',
        '重置后代码、模型、性质和运行结果都回到初始状态，可以沿同一条路径再走一遍。'
      ],
      unchecked: [
        '不运行 TLC、TLAPS、Apalache 或 Lean，也不检查示例是否对应真实代码。',
        '不覆盖读—检查—写之外的并发缺陷、崩溃恢复或多节点场景。',
        '不判断一次真实变更是否属于「承诺有意改变」，这要由变更依据决定。'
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
      name: '规约漂移',
      brief: '代码升级到 V2 后，先跑一次旧模型，再把它同步到当前代码，看看真正会发生什么。',
      mount(root, api) {
        const CODE = {
          1: [
            'commit(req) {',
            '  if (req.qty > stock) return DENY;',
            '  stock -= req.qty;',
            '  return OK;',
            '}'
          ].join('\n'),
          2: [
            'commit(req) {',
            '  // 优化：删掉提交时的库存再检查',
            '  stock -= req.qty;',
            '  return OK;',
            '}'
          ].join('\n')
        };
        const MODEL = {
          1: [
            'Commit(p) ==',
            '  /\\ stock >= qty[p]',
            "  /\\ stock' = stock - qty[p]"
          ].join('\n'),
          2: [
            'Commit(p) ==',
            "  /\\ stock' = stock - qty[p]   \\* 守卫已随代码移除"
          ].join('\n')
        };

        root.innerHTML = `
          <div class="stack">
            <div class="split">
              <div class="panel">
                <div class="label">生产代码 · <span data-code-ver>V1</span></div>
                <p class="small" data-code-note style="margin:4px 0 0"></p>
                <pre class="mono small" data-code-pre style="margin:10px 0 0; white-space:pre-wrap; line-height:1.6"></pre>
              </div>
              <div class="panel">
                <div class="label">验证模型 · <span data-model-ver>M1</span></div>
                <p class="small" data-model-note style="margin:4px 0 0"></p>
                <pre class="mono small" data-model-pre style="margin:10px 0 0; white-space:pre-wrap; line-height:1.6"></pre>
              </div>
            </div>

            <div class="metricrow">
              <div>
                <div class="label">代码 ↔ 模型</div>
                <span class="status warm" data-sync-state>同步</span>
              </div>
              <div>
                <div class="label">检查的性质</div>
                <span class="status good" data-property>stock ≥ 0</span>
              </div>
              <div>
                <div class="label">最近一次结果</div>
                <span class="status" data-verdict>尚未运行</span>
              </div>
            </div>

            <div class="actions">
              <button type="button" class="btn" data-act="v2">修改代码 → V2</button>
              <button type="button" class="btn secondary" data-act="run">运行当前模型</button>
              <button type="button" class="btn secondary" data-act="sync">同步模型到 V2</button>
              <button type="button" class="btn secondary" data-act="weaken" aria-pressed="false">把性质削弱为 stock ≥ −1</button>
              <button type="button" class="btn ghost" data-act="reset">重置</button>
            </div>
            <p class="small" data-hint></p>

            <div class="feedback" data-result role="status" aria-live="polite"></div>
          </div>`;

        const q = (selector) => root.querySelector(selector);
        const el = {
          codeVer: q('[data-code-ver]'),
          codeNote: q('[data-code-note]'),
          codePre: q('[data-code-pre]'),
          modelVer: q('[data-model-ver]'),
          modelNote: q('[data-model-note]'),
          modelPre: q('[data-model-pre]'),
          syncState: q('[data-sync-state]'),
          property: q('[data-property]'),
          verdict: q('[data-verdict]'),
          hint: q('[data-hint]'),
          result: q('[data-result]')
        };
        const btns = {
          v2: q('[data-act="v2"]'),
          run: q('[data-act="run"]'),
          sync: q('[data-act="sync"]'),
          weaken: q('[data-act="weaken"]'),
          reset: q('[data-act="reset"]')
        };

        let code = 1;
        let model = 1;
        let run = null;            // null | 'match' | 'stale' | 'fail' | 'weak'
        let sawStalePass = false;
        let weakened = false;

        const arrow = '<span class="arr" aria-hidden="true">→</span>';
        const tok = (text, cls) => `<span class="token${cls ? ' ' + cls : ''}">${text}</span>`;

        function trace(tokens, label) {
          return `<div class="timeline" role="group" aria-label="${label}">${tokens.join(arrow)}</div>`;
        }

        function render() {
          el.codeVer.textContent = 'V' + code;
          el.modelVer.textContent = 'M' + model;
          el.codePre.textContent = CODE[code];
          el.modelPre.textContent = MODEL[model];
          el.codeNote.textContent = code === 1 ? '提交时重新检查库存' : '提交时不再重新检查库存';
          el.modelNote.textContent = model === 1 ? '守卫：提交时 stock ≥ qty' : '守卫已删除：直接扣减';

          if (code === model) {
            el.syncState.textContent = `同步 · V${code} ↔ M${model}`;
            el.syncState.className = 'status good';
          } else {
            el.syncState.textContent = `漂移 · 模型仍停在 M${model}`;
            el.syncState.className = 'status warm';
          }

          if (weakened) {
            el.property.textContent = 'stock ≥ −1（已削弱）';
            el.property.className = 'status warm';
          } else {
            el.property.textContent = 'stock ≥ 0';
            el.property.className = 'status good';
          }

          let verdict = '尚未运行';
          let verdictClass = 'status';
          let resultClass = 'feedback';
          let resultHTML = '<strong>从哪一步开始？</strong>先点击「修改代码 → V2」，看看旧模型还会不会通过。';
          let hint = code === 1
            ? '先改代码，看看模型会不会跟着变。'
            : '代码已是 V2，模型仍是 M1。先跑一次旧模型，再决定要不要同步。';

          const passTrace = trace([
            tok('stock = 1'),
            tok('A 读 1'),
            tok('B 读 1'),
            tok('A 提交 → 0', 'good'),
            tok('B 提交被拒', 'good')
          ], '旧模型内的一条轨迹');

          const failTrace = trace([
            tok('stock = 1'),
            tok('A 读 1'),
            tok('B 读 1'),
            tok('A 提交 → 0'),
            tok('B 提交 → −1', 'bad')
          ], '同步后的反例轨迹');

          if (run === 'match') {
            verdict = 'PASS';
            verdictClass = 'status good';
            resultClass = 'feedback good';
            resultHTML = '<strong>模型与代码同步：PASS。</strong>V1 模型在提交时会重新检查库存：两个请求都读到了 1，但守卫会拒绝第二次提交。' + passTrace;
            hint = 'V1 与 M1 是同步的。点击「修改代码 → V2」，看看漂移怎么发生。';
          } else if (run === 'stale') {
            verdict = 'PASS · 过期';
            verdictClass = 'status warm';
            resultClass = 'feedback warm';
            resultHTML = '<strong>旧模型仍然 PASS。</strong>这次通过只覆盖 M1 的规则：提交时会重新检查库存。当前代码 V2 已经删掉这道检查，所以它不代表今天的代码。' + passTrace + '<p class="small" style="margin:8px 0 0">接下来点「同步模型到 V2」，让模型描述当前代码，再跑一次。</p>';
            hint = '旧模型 PASS 了，但它检查的仍是 V1 的规则。现在可以「同步模型到 V2」，看看当前代码的真实结果。';
          } else if (run === 'fail') {
            verdict = 'FAIL';
            verdictClass = 'status bad';
            resultClass = 'feedback bad';
            resultHTML = '<strong>同步到 V2 后：FAIL。</strong>模型和代码一样不再重新检查库存，两次提交都成功。' + failTrace + '<p class="small" style="margin:8px 0 0">A、B 都读到了 stock = 1，最后一笔提交把库存扣成 −1，违反 <code>stock ≥ 0</code>。这是代码的缺陷，不是模型出错。你也可以故意把性质削弱一次，看看会发生什么。</p>';
            hint = '模型与代码都在 V2，反例已经出现。下一步是修代码，而不是削弱 stock ≥ 0。';
          } else if (run === 'weak') {
            verdict = 'PASS · 性质已削弱';
            verdictClass = 'status warm';
            resultClass = 'feedback warm';
            resultHTML = '<strong>PASS 又回来了，因为性质被削弱了。</strong>检查条件从 <code>stock ≥ 0</code> 变成 <code>stock ≥ −1</code>，但反例并没有消失：A、B 还是把库存扣成了 −1。这不是修复，是把警报关掉。' + failTrace + '<p class="small" style="margin:8px 0 0">把性质切回 <code>stock ≥ 0</code>，就能再次看到 FAIL。</p>';
            hint = '削弱性质只是把红灯换成绿灯。真正的修法是让代码在提交时重新检查库存，或者把扣减原子化。';
          }

          el.verdict.textContent = verdict;
          el.verdict.className = verdictClass;
          el.result.className = resultClass;
          el.result.innerHTML = resultHTML;
          el.hint.textContent = hint;

          btns.v2.disabled = code === 2;
          btns.run.disabled = false;
          btns.sync.disabled = !(code === 2 && model === 1 && sawStalePass);
          btns.weaken.disabled = model !== 2;
          btns.weaken.setAttribute('aria-pressed', String(weakened));
          btns.weaken.textContent = weakened ? '恢复性质 stock ≥ 0' : '把性质削弱为 stock ≥ −1';
        }

        function onClick(event) {
          const button = event.target instanceof Element ? event.target.closest('button[data-act]') : null;
          if (!button || !root.contains(button) || button.disabled) return;
          const act = button.dataset.act;

          if (act === 'v2') {
            if (code !== 1) return;
            code = 2;
            run = null;
            render();
            api.announce('代码已升级到 V2，提交时不再重新检查库存；模型仍是 M1。');
            return;
          }

          if (act === 'run') {
            if (model === 1) {
              if (code === 2) {
                run = 'stale';
                sawStalePass = true;
              } else {
                run = 'match';
              }
            } else {
              run = weakened ? 'weak' : 'fail';
            }
            render();
            if (run === 'stale') api.announce('旧模型仍然 PASS，但它不代表当前代码。');
            else if (run === 'fail') api.announce('模型与代码同步到 V2 后检查失败：库存被扣成负一。');
            else if (run === 'weak') api.announce('性质削弱后检查通过，但反例仍然存在。');
            else api.announce('模型与代码同步，检查通过。');
            return;
          }

          if (act === 'sync') {
            if (code !== 2 || model !== 1 || !sawStalePass) return;
            model = 2;
            run = 'fail';
            render();
            api.complete();
            api.announce('模型已同步到 V2，检查失败：库存被扣成负一。');
            return;
          }

          if (act === 'weaken') {
            if (model !== 2) return;
            weakened = !weakened;
            run = weakened ? 'weak' : 'fail';
            render();
            api.announce(weakened ? '性质已削弱为 stock 大于等于负一，结果是 PASS；反例仍在。' : '性质已恢复为 stock 大于等于零，检查再次失败。');
            return;
          }

          if (act === 'reset') {
            code = 1;
            model = 1;
            run = null;
            sawStalePass = false;
            weakened = false;
            render();
            api.announce('实验已重置。');
          }
        }

        root.addEventListener('click', onClick);
        api.onCleanup(() => root.removeEventListener('click', onClick));

        render();
      }
    }
  });
})();
