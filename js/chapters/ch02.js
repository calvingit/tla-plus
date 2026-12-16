(() => {
  window.FM = window.FM || { chapters: [] };

  window.FM.chapters.push({
    id: 'ch02',
    order: 2,
    stage: '理解行为',
    nav: '只剩一件，谁能买到？',
    title: '只剩一件商品，谁能买到？',
    lede: '同一段程序，换一个执行顺序，结果可能完全不同。',
    conclusion: '只看单个操作是否合法，看不到多个操作交错时的状态。把库存、读取结果和提交流程写进状态，再检查每个可达状态是否满足 stock ≥ 0：缺陷版会走到 −1，修复版要求提交时重新检查库存。',
    story: '商店只剩一件商品。A 和 B 同时打开购买页，程序先读取库存做判断，再提交扣减。两个人都看到库存大于零——接下来会发生什么？',

    predict: {
      question: '两个顾客都看到库存为 1，然后分别提交，会发生什么？',
      choices: ['总有一个请求自动失败', '可能卖出两件，库存变成 −1', '只要有单元测试就不会出错'],
      answer: 1,
      why: '两次读取可能都发生在任何扣减之前。两个请求各自拿着「库存为 1」的旧判断去提交，各减 1，库存就变成了 −1。'
    },

    terms: [
      { term: '状态（State）', def: '某一时刻各个变量的取值快照，例如库存、两位顾客的读取结果和执行阶段。' },
      { term: '动作（Action）', def: '一步状态转换，由「什么条件下能做」和「做完后状态怎么变」两部分组成。' },
      { term: '交错（Interleaving）', def: '多个独立操作的执行顺序；每一步只发生一个动作，但先做哪个可以有多种选择。' },
      { term: '不变量（Invariant）', def: '每个可达状态都必须满足的规则，例如库存 stock 始终 ≥ 0。' },
      { term: '非确定性（Nondeterminism）', def: '下一步允许多种选择；模型检验会把所有允许的选择都算进去。' }
    ],

    l1: [
      { type: 'p', text: '刚才两次「读取」都发生在「提交」之前：A 读到 1，B 也读到 1，两人都相信还有货。接着他们各自按手里的旧判断扣减，库存就变成了 −1。' },
      { type: 'p', text: '单看每个操作都没写错：读取如实报告库存，提交也真的减了 1。问题出在顺序——「读到什么」和「提交时库存是多少」之间，插进了别人的操作。' },
      { type: 'p', text: '把系统想成一盘棋：局面是<strong>状态</strong>，走法是<strong>动作</strong>。要判断是否安全，就把从初始状态出发所有允许的走法都走一遍，看有没有哪个局面破坏了规则（<strong>不变量</strong>）。只推演一条自己喜欢的路线，不够。' },
      { type: 'list', items: [
        '状态至少包含：剩余库存，以及每位顾客读到了什么。',
        '动作要写清：什么条件下能做，做完以后状态怎么变。',
        '交错让每一步只发生一个动作，但先做哪个由所有参与者共同决定。'
      ] }
    ],

    l2: [
      { type: 'h', text: '把一次购买拆成动作' },
      { type: 'p', text: '在模型里，状态只需保留判断要用的东西：<code>stock</code>（库存）、<code>seenA</code> / <code>seenB</code>（读取时的判断）、<code>phaseA</code> / <code>phaseB</code>（未读、已读、已提交）。初始状态是 <code>stock = 1</code>，两人都未读。每个动作由<strong>守卫（guard）</strong>和<strong>更新</strong>组成：守卫为真才能发生，发生后状态按规则改写。' },
      { type: 'table', head: ['动作', '守卫（何时可执行）', '更新'], rows: [
        ['ReadA', 'phaseA = "idle"', 'seenA := (stock > 0)；phaseA := "read"'],
        ['CommitA（缺陷版）', 'phaseA = "read" 且 seenA', 'stock := stock − 1；phaseA := "done"'],
        ['CommitA（修复版）', 'phaseA = "read" 且 stock > 0', 'stock := stock − 1；phaseA := "done"']
      ], caption: 'B 的动作与 A 对称；未列出的变量保持不变。缺陷版若读取时判断无货，Commit 的守卫不成立（实验中显示为拒绝）。' },
      { type: 'p', text: '「提交时重新检查库存」并不神秘：把缺陷版守卫里的 <code>seenA</code> 换成当前状态上的 <code>stock &gt; 0</code> 即可。这样两人都读到 1 后，A 先提交把 stock 变成 0，B 的提交就不再满足守卫，无法扣减。实验中，修复版被拦下的提交会显示「已拒绝」；在 TLA+ 里，也可以把它写成守卫不成立、动作不发生。对 stock 是否可能为负，两种记法结论相同。工程上对应条件更新（如 <code>UPDATE ... WHERE stock &gt; 0</code>）、事务或加锁；到底哪一种成立，要看真实系统的原子边界。' },
      { type: 'p', text: '原子边界是建模时最容易被忽略的假设。本实验把「读取」和「提交」各算一个原子动作，所以两次读取之间可以插进另一次读取；真实数据库若用一条语句把检查和扣减合并，模型中就该把它合成一个动作。反过来，把本来可分步的操作当成原子，也会让模型漏掉交错。故障注入就是故意放松一个守卫，看看反例什么时候出现。' },
      { type: 'p', text: '两人两动作时你还能手动画出所有顺序；顾客或步骤一多，交错的数量就会迅速膨胀。下一章会从初始状态出发做系统搜索，这一章先把规则写对。' },
      { type: 'callout', tone: 'sim', title: '这是教学模拟', text: '两位顾客、初始库存 1，动作由按钮触发。它不是 TLC 实时运行，也不连接你的数据库。' }
    ],

    l3: [
      { type: 'h', text: '写成一个 TLA+ 状态机' },
      { type: 'p', text: '把上面的动作写成 TLA+ 的初始谓词与下一状态关系。下面给出两位顾客的完整动作；这是未在网页中运行、也未用 TLC 校验的教学片段。' },
      { type: 'code', lang: 'tla+', code: String.raw`---- MODULE Inventory ----
EXTENDS Integers
VARIABLES stock, seenA, seenB, phaseA, phaseB
vars == <<stock, seenA, seenB, phaseA, phaseB>>

Init ==
  /\ stock = 1
  /\ seenA = FALSE /\ seenB = FALSE
  /\ phaseA = "idle" /\ phaseB = "idle"

ReadA ==
  /\ phaseA = "idle"
  /\ seenA' = (stock > 0)
  /\ phaseA' = "read"
  /\ UNCHANGED <<stock, seenB, phaseB>>

CommitA ==
  /\ phaseA = "read"
  /\ seenA
  /\ stock' = stock - 1
  /\ phaseA' = "done"
  /\ UNCHANGED <<seenA, seenB, phaseB>>

ReadB ==
  /\ phaseB = "idle"
  /\ seenB' = (stock > 0)
  /\ phaseB' = "read"
  /\ UNCHANGED <<stock, seenA, phaseA>>

CommitB ==
  /\ phaseB = "read"
  /\ seenB
  /\ stock' = stock - 1
  /\ phaseB' = "done"
  /\ UNCHANGED <<seenA, phaseA, seenB>>
\* 缺陷版：两个 Commit 都只检查「已读」，不检查当前 stock。
\* 修复版把 CommitA 里的 /\ seenA 和 CommitB 里的 /\ seenB
\* 都换成 /\ stock > 0，其余不变。

Next ==
  \/ ReadA \/ CommitA
  \/ ReadB \/ CommitB

Invariant == stock >= 0
====`, caption: '缺陷版（教学用；未用 TLC 校验，也不在 v1 校验记录内）。修复版把两个 Commit 动作的守卫改成当前 stock > 0。' },
      { type: 'p', text: '<code>Next</code> 是动作的析取：每一步任选一个守卫为真的动作，而不是规定好的执行顺序。TLC 这类模型检验器会从 <code>Init</code> 出发，枚举所有可达状态并检查 <code>Invariant == stock &gt;= 0</code>；缺陷模型中，先 ReadA、ReadB 再 CommitA、CommitB 的路径到达 stock = −1。完整规约通常写成 <code>Spec == Init /\\ [][Next]_vars</code>：方括号允许系统停在原地（stuttering），而活性（例如「已读的顾客最终收到答复」）需要另写性质并考虑公平性。' },
      { type: 'p', text: '这里有一个必须说清的假设：模型把读取与提交当作两个原子步骤，并把「提交」写成一步完成检查与扣减。若真实实现用锁或单条条件更新让提交原子化，模型也要按同样的原子边界来写；若网络重试、超时或失败回滚存在，它们也要进入状态。模型检验的结论是「在这组初始条件、动作划分与有限配置内，所有可达状态满足性质」，不是对真实系统的普遍证明。' },
      { type: 'callout', tone: 'warn', title: '别把模型结论搬到实现', text: '本模型只有固定的一件库存、两位顾客，并且假定每一步只发生一个动作。真实数据库的隔离级别、重试与时钟都要另外建模。' }
    ],

    boundary: {
      checked: [
        '在两位顾客、初始库存 1、每人只能读取和提交一次的教学模型里，缺陷版可达 stock = −1，修复版的所有可达状态满足 stock ≥ 0。',
        '实验的读取、提交、修复开关与日志都按这个模型执行；修复版的提交在重新检查 stock > 0 时才扣减。',
        '「演示典型交错」执行的是 A 读 → B 读 → A 提交 → B 提交 的顺序。'
      ],
      unchecked: [
        '不覆盖更多顾客、重复提交、取消、重试、崩溃或数据库事务隔离。',
        '不能说明真实代码正确，也没有验证活性（例如顾客是否最终得到答复）。',
        '修复版只演示了「提交时重新检查」这一种做法，没有比较锁、条件更新或乐观并发控制的实现细节。'
      ]
    },

    sources: [
      { label: 'Leslie Lamport · Specifying Systems', url: 'https://lamport.azurewebsites.net/tla/book.html', note: 'TLA+ 系统教材：状态机、动作、时序逻辑与公平性。' },
      { label: 'Leslie Lamport · TLA+ Tools', url: 'https://lamport.azurewebsites.net/tla/tools.html', note: 'TLC、Apalache、TLAPS 的官方定位；模型检验受配置和状态空间限制。' },
      { label: 'Hillel Wayne · Learn TLA+', url: 'https://learntla.com/', note: '面向工程师的 TLA+ 入门材料。' }
    ],

    lab: {
      name: '库存状态机',
      brief: '两位顾客依次读取库存、各自提交购买。先试着让两人都读到 1，再提交；然后打开修复开关，重走同一段交错。',
      mount(root, api) {
        const INITIAL_STOCK = 1;
        const NAMES = ['A', 'B'];
        let stock = INITIAL_STOCK;
        let phases = ['idle', 'idle'];
        let seen = [false, false];
        let log = [];
        let fixed = false;

        root.innerHTML = [
          '<div class="stack">',
          '  <div class="actions" role="group" aria-label="模型控制">',
          '    <button type="button" class="btn secondary" data-fix aria-pressed="false">修复：提交时重新检查库存</button>',
          '    <button type="button" class="btn" data-demo>演示典型交错</button>',
          '    <button type="button" class="btn secondary" data-reset>重置场景</button>',
          '  </div>',
          '  <p class="small" data-mode-note style="margin:0">当前：缺陷版——提交只看读取时的判断。</p>',
          '  <div class="scene">',
          '    <div class="inventory">',
          '      <div>',
          '        <div class="label">剩余库存 stock</div>',
          '        <div class="big" data-stock>1</div>',
          '      </div>',
          '      <div class="shelf" aria-hidden="true"><span class="box" data-box>□</span></div>',
          '      <div>',
          '        <div class="label">成功提交</div>',
          '        <div class="big" data-sold>0</div>',
          '      </div>',
          '    </div>',
          '    <div class="metricrow">',
          '      <div><div class="label">当前模型</div><span class="status warm" data-mode>缺陷版</span></div>',
          '      <div><div class="label">不变量 stock ≥ 0</div><span class="status good" data-safe>成立</span></div>',
          '    </div>',
          '    <div class="split" style="margin-top:4px">',
          '      <div class="panel" data-actor="0">',
          '        <div class="actor"><span class="avatar" aria-hidden="true">A</span><div><strong>顾客 A</strong><br><span class="small" data-state>A · 未读取</span></div></div>',
          '        <div class="actions">',
          '          <button type="button" class="btn secondary" data-act="read" aria-label="顾客 A 读取库存">读取库存</button>',
          '          <button type="button" class="btn" data-act="commit" aria-label="顾客 A 提交购买">提交购买</button>',
          '        </div>',
          '      </div>',
          '      <div class="panel" data-actor="1">',
          '        <div class="actor"><span class="avatar b" aria-hidden="true">B</span><div><strong>顾客 B</strong><br><span class="small" data-state>B · 未读取</span></div></div>',
          '        <div class="actions">',
          '          <button type="button" class="btn secondary" data-act="read" aria-label="顾客 B 读取库存">读取库存</button>',
          '          <button type="button" class="btn" data-act="commit" aria-label="顾客 B 提交购买">提交购买</button>',
          '        </div>',
          '      </div>',
          '    </div>',
          '  </div>',
          '  <div class="feedback" data-feedback role="status" aria-live="polite" aria-atomic="true"><strong>先让 A、B 都读取</strong><span> 再分别点「提交购买」，或者直接点「演示典型交错」。</span></div>',
          '  <div class="panel">',
          '    <div class="label">操作日志</div>',
          '    <ol class="log" data-log aria-label="操作日志"></ol>',
          '  </div>',
          '</div>'
        ].join('\n');

        const fixBtn = root.querySelector('[data-fix]');
        const demoBtn = root.querySelector('[data-demo]');
        const resetBtn = root.querySelector('[data-reset]');
        const modeNote = root.querySelector('[data-mode-note]');
        const stockEl = root.querySelector('[data-stock]');
        const boxEl = root.querySelector('[data-box]');
        const soldEl = root.querySelector('[data-sold]');
        const modeEl = root.querySelector('[data-mode]');
        const safeEl = root.querySelector('[data-safe]');
        const feedbackEl = root.querySelector('[data-feedback]');
        const logEl = root.querySelector('[data-log]');
        const actors = Array.from(root.querySelectorAll('[data-actor]')).map((panel) => ({
          panel,
          stateEl: panel.querySelector('[data-state]'),
          readBtn: panel.querySelector('[data-act="read"]'),
          commitBtn: panel.querySelector('[data-act="commit"]')
        }));

        function setFeedback(title, body, tone) {
          feedbackEl.className = 'feedback' + (tone ? ` ${tone}` : '');
          const strong = document.createElement('strong');
          strong.textContent = title;
          const span = document.createElement('span');
          span.textContent = ` ${body}`;
          feedbackEl.replaceChildren(strong, span);
        }

        function pushLog(text) {
          log.push(text);
          const item = document.createElement('li');
          item.textContent = text;
          logEl.append(item);
        }

        function rebuildLog() {
          logEl.replaceChildren();
          for (const entry of log) {
            const item = document.createElement('li');
            item.textContent = entry;
            logEl.append(item);
          }
        }

        function stateLabel(index) {
          const name = NAMES[index];
          if (phases[index] === 'idle') return `${name} · 未读取`;
          if (phases[index] === 'read') return `${name} · 已读取，判断${seen[index] ? '有货' : '无货'}`;
          if (phases[index] === 'done') return `${name} · 已提交，扣减成功`;
          return `${name} · 已拒绝，未扣减`;
        }

        function update() {
          stockEl.textContent = String(stock);
          stockEl.style.color = stock < 0 ? 'var(--bad)' : '';
          soldEl.textContent = String(INITIAL_STOCK - stock);
          safeEl.textContent = stock < 0 ? '被破坏：stock < 0' : '成立：stock ≥ 0';
          safeEl.className = `status ${stock < 0 ? 'bad' : 'good'}`;
          modeEl.textContent = fixed ? '修复版' : '缺陷版';
          modeEl.className = `status ${fixed ? 'good' : 'warm'}`;
          modeNote.textContent = fixed
            ? '当前：修复版——提交前重新检查 stock > 0，不满足就拒绝。'
            : '当前：缺陷版——提交只看读取时的判断。';
          fixBtn.setAttribute('aria-pressed', String(fixed));
          boxEl.className = `box${stock <= 0 ? ' empty' : ''}`;
          boxEl.textContent = stock < 0 ? '!' : (stock === 0 ? '—' : '□');
          actors.forEach((actor, index) => {
            actor.stateEl.textContent = stateLabel(index);
            actor.readBtn.disabled = phases[index] !== 'idle';
            actor.commitBtn.disabled = phases[index] !== 'read';
          });
        }

        function resetState() {
          stock = INITIAL_STOCK;
          phases = ['idle', 'idle'];
          seen = [false, false];
          log = ['初始：stock = 1，A、B 都未读取'];
          rebuildLog();
          update();
        }

        function doRead(index) {
          if (phases[index] !== 'idle') return;
          const name = NAMES[index];
          seen[index] = stock > 0;
          phases[index] = 'read';
          pushLog(`${name} 读取 stock = ${stock}，判断${seen[index] ? '有货' : '无货'}`);
          update();
          if (phases[0] === 'read' && phases[1] === 'read') {
            setFeedback('A、B 都读完了', `两人拿到的都是读取时的判断（stock = ${stock}）。接下来分别提交，看看同一件库存会不会被扣两次。`, 'warm');
          } else {
            setFeedback(`${name} 读取：判断${seen[index] ? '有货' : '无货'}`, `读取不改变库存，stock 仍是 ${stock}。这一步只记下判断。`, seen[index] ? '' : 'warm');
          }
        }

        function doCommit(index) {
          if (phases[index] !== 'read') return;
          const name = NAMES[index];
          const before = stock;
          let success = false;
          let rejectedReason = '';
          if (fixed) {
            if (stock > 0) {
              stock -= 1;
              phases[index] = 'done';
              success = true;
              pushLog(`${name} 提交：重新检查 stock = ${before} > 0，扣减 → ${stock}`);
            } else {
              phases[index] = 'rejected';
              rejectedReason = '库存不足';
              pushLog(`${name} 提交：重新检查 stock = ${before}，不满足 > 0，拒绝`);
            }
          } else if (seen[index]) {
            stock -= 1;
            phases[index] = 'done';
            success = true;
            pushLog(`${name} 提交：按读取时的判断「有货」，stock ${before} → ${stock}`);
          } else {
            phases[index] = 'rejected';
            rejectedReason = '读取时判断无货';
            pushLog(`${name} 提交：按读取时的判断「无货」，拒绝`);
          }
          update();

          if (success && fixed) {
            setFeedback('修复版：重新检查后扣减', `提交前 stock = ${before} > 0，扣减后 stock = ${stock}。`, 'good');
            api.complete();
          } else if (success && !fixed && stock < 0) {
            setFeedback('超卖发生了：stock = −1', 'A 和 B 都按读取时的旧判断各扣了 1，成功提交 2 次。不变量 stock ≥ 0 被破坏。', 'bad');
            api.complete();
          } else if (success) {
            setFeedback(`${name} 提交：使用读取时的判断`, `提交前 stock = ${before}，扣减后 stock = ${stock}。另一人的判断可能已经过期。`, 'warm');
          } else if (fixed) {
            setFeedback('修复版：提交被拒绝', `重新检查时 stock = ${before}，不满足 stock > 0，没有扣减。${rejectedReason === '库存不足' ? '这正是修复想拦住的情况。' : ''}`, 'good');
          } else {
            setFeedback(`${name} 提交被拒绝`, '读取时判断无货，提交沿用这个判断，没有扣减。', '');
          }
        }

        function demo() {
          resetState();
          doRead(0);
          doRead(1);
          doCommit(0);
          doCommit(1);
          update();
          if (fixed) {
            setFeedback('修复版：典型交错也没有超卖', 'A、B 都先读到 stock = 1；A 提交时重新检查通过并扣减，B 提交时再检查 stock = 0，被拒绝。最终 stock = 0。', 'good');
            api.complete();
          } else {
            setFeedback('典型交错：库存变成 −1', 'A、B 都先读到 stock = 1，然后各自提交。两次都基于旧判断扣减，最终 stock = −1。', 'bad');
            api.complete();
          }
        }

        actors.forEach((actor, index) => {
          actor.readBtn.addEventListener('click', () => doRead(index));
          actor.commitBtn.addEventListener('click', () => doCommit(index));
        });
        fixBtn.addEventListener('click', () => {
          fixed = !fixed;
          resetState();
          if (fixed) {
            setFeedback('已开启修复，场景已重置', '现在提交前会重新检查 stock > 0。再次让 A、B 都读取，然后提交：A 成功后，B 的提交应该被拒绝。', 'good');
          } else {
            setFeedback('已回到缺陷版，场景已重置', '提交再次只看读取时的判断。让 A、B 都先读取，再分别提交，看看会发生什么。', 'warm');
          }
          update();
        });
        resetBtn.addEventListener('click', () => {
          resetState();
          setFeedback('场景已重置', fixed ? '当前仍是修复版；再次让 A、B 读取并提交。' : '当前仍是缺陷版；让 A、B 都先读取，再分别提交。', '');
          update();
        });
        demoBtn.addEventListener('click', demo);

        resetState();
      }
    }
  });
})();
