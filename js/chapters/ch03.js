(() => {
  window.FM = window.FM || { chapters: [] };

  window.FM.chapters.push({
    id: 'ch03',
    order: 3,
    stage: '自动探索',
    nav: '让电脑试遍所有顺序？',
    title: '让电脑试遍所有顺序？',
    lede: '人脑枚举几种交错还应付得来，交错一多就容易漏；交给 BFS 跑一遍，「没找到」就变成「这个范围里不存在」。',
    conclusion: '模型检验不跑一条程序，而是从初始状态出发，按层扩展模型里所有可达状态。一旦发现坏状态，就沿首次发现它的父指针回溯出一条最短反例；队列走空仍没发现坏状态，也只能说明：在你写下的这个模型及其边界之内，没有坏状态。',
    story: '评审会上，同事说这个小购买流程「一共就两种顺序，我脑内推过了」。你把两名顾客、库存 1 件的模型交给检查器，它给出的反例是：A 读、B 读、A 提交、B 提交——库存 <code>−1</code>。可怕的不是这一条路径，而是「到底还有多少种顺序」——这个问题，人脑从一开始就回答不了。',

    predict: {
      question: '模型检验跑完，报告「没发现反例」。下面哪种情况出现时，这个结论才可信？',
      choices: [
        '初始状态检查过了，库存是 1。',
        '把深度上限调小，很快就跑完了。',
        '在写明的有限模型和配置内，BFS 队列已经走空。',
        '随机换了五次输入，每次都没问题。'
      ],
      answer: 2,
      why: '队列走空意味着：在给定的变量值域与配置内，这个有限模型里的所有可达状态都已检查过。只查初始状态、限制搜索深度、随机抽样，覆盖的都只是其中一部分——没找到反例，不等于没有反例。'
    },

    terms: [
      { term: '状态空间（State Space）', def: '从初始状态出发，所有可达状态，以及这些状态之间的转换。' },
      { term: '可达状态（Reachable State）', def: '能从初始状态经过合法动作到达的状态；走不到的局部状态不计入。' },
      { term: '模型检验（Model Checking）', def: '在给定的模型和有限配置内，检查所有可达行为是否都满足性质。' },
      { term: '广度优先搜索（Breadth-First Search, BFS）', def: '按离初始状态的步数从近到远逐层扩展；因此首次发现的反例路径最短。' },
      { term: '反例（Counterexample）', def: '从初始状态走到违规状态的一条具体轨迹，可以按动作逐步回放。' }
    ],

    l1: [
      { type: 'p', text: '实验里的电脑没有碰运气。它把初始状态放进队列，每次取出队首，生成所有允许的下一步：没见过的状态记下来、放进队尾，见过的只合并计数。由于总是先处理离起点更近的状态，第一次撞上库存小于零时，沿父指针回溯得到的路径就是最短反例。修复版把提交前的库存检查加回去，队列最终走空——这才说明：在这个有限模型里，没有哪个可达状态违反规则。' },
      { type: 'p', text: '看图时要分清两种边：浅色边是每个状态「第一次被发现」的那条，不是所有转换；红色路径才是反例。合并掉的重复状态不是错误，它说明两条不同路线汇到了同一个局面，后续只需检查一次。' },
      { type: 'callout', tone: 'sim', text: '状态、转移与 BFS 都由浏览器里的 JavaScript 实际计算；布局是教学可视化，不是 TLC 的输出。' }
    ],

    l2: [
      { type: 'h', text: '把模型写成 Init、Next 与不变量' },
      { type: 'p', text: '模型只有三个变量：库存 <code>stock</code>，顾客 A、B 的进度 <code>a</code>、<code>b</code>（未读取 → 已读取 → 已提交）。这是对第 2 章模型的再简化：不保存 <code>seenA</code> / <code>seenB</code>，只记阶段。因此缺陷版只要处于「已读」就能提交，而第 2 章的缺陷版还要求读取时见过库存。<code>Init</code> 规定起点，<code>Next</code> 是所有动作的析取，每个动作给出守卫与更新。与本章的简化缺陷版相比，修复版只把提交条件改成「已读且 <code>stock &gt; 0</code>」，其余不变。不变量 <code>stock &gt;= 0</code> 在每个可达状态上逐一检查。' },
      {
        type: 'code',
        lang: 'tla+',
        caption: '示意片段：修复版，未经 TLC 运行',
        code: String.raw`Init == stock = 1 /\ a = "new" /\ b = "new"
ReadA == a = "new" /\ a' = "read" /\ UNCHANGED <<stock, b>>
CommitA == a = "read" /\ stock > 0   \* 修复版的守卫
           /\ stock' = stock - 1 /\ a' = "done" /\ UNCHANGED b
Next == ReadA \/ ReadB \/ CommitA \/ CommitB
Inv == stock >= 0`
      },
      { type: 'p', text: 'BFS 的保证来自两点。队列按层扩展，所以第一次发现的违规路径边数最少，但这条路径未必唯一。同一状态只入队一次，而变量的取值组合有限，所以队列必然走空。缺陷版在第 4 步首次发现 <code>stock = −1</code> 的状态，此时已发现 9 个不同状态；修复版走完 8 个状态、合并 3 次重复，没有反例。' },
      {
        type: 'table',
        head: ['', '缺陷版（无提交守卫）', '修复版（stock > 0 才提交）'],
        rows: [
          ['BFS 已发现状态', '9（发现反例即停）', '8（队列走空）'],
          ['最短反例', '4 步：A 读 → B 读 → A 提交 → B 提交', '无'],
          ['合并的重复状态', '3', '3']
        ],
        caption: '以上是本页三变量简化模型即时计算的结果，只覆盖两名顾客、初始库存 1；状态数字不与第 2 章的五变量模型共享。'
      },
      { type: 'callout', tone: 'experience', title: '先缩小，再谈放大', text: '先用能跑完的小模型找反例：两名顾客、库存 1。修好后再逐项增加顾客和金额范围；一旦状态爆炸，就缩小整数域，或者换用 Apalache 的有界检查、TLAPS 的证明。在小模型里没找到反例，不等于放大之后也有保证。' },
      { type: 'callout', tone: 'fact', title: 'TLC 的按层探索', text: 'TLC 是显式状态模型检验器：把每个具体状态存下来、去重，按层扩展 Next 生成的后继。一旦遇到违反不变量的状态，就沿父指针打印从 Init 到该状态的每一步和动作。' },
      { type: 'callout', tone: 'warn', title: '截断的搜索不是完整检查', text: '如果只展开到固定深度，队列还没走空、也没有反例，结论只能是「在这个深度内没找到」。要得出完整结论，变量值域必须有限，并且队列确实走空。' }
    ],

    l3: [
      { type: 'h', text: 'AgentSave：暂停丢分' },
      { type: 'p', text: 'v1 的状态空间实验换了一个场景，考察的 Agent 会赚积分、保存进度，暂停之后还可能重启。变量是 <code>phase</code>、<code>score</code>、<code>saved</code>、<code>earned</code>。<code>Earn</code> 加积分，<code>Save</code> 把未保存的分数并进 <code>saved</code>，<code>Pause</code> 只改阶段。缺陷藏在 <code>Restart</code>：它把 <code>score</code> 清零，却忘了先并入 <code>saved</code>，于是不变量 <code>saved + score = earned</code> 在重启后立刻不成立。' },
      {
        type: 'code',
        lang: 'tla+',
        caption: '修复后的 Restart。缺陷版把 saved\' = saved + score 换成 UNCHANGED saved（其余相同）；“少掉这一行”在 TLA+ 中不等于 saved 自动不变。',
        code: String.raw`Restart == phase = "paused" /\ phase' = "running"
           /\ saved' = saved + score   \* 修复版：先保存再清零
           /\ score' = 0 /\ UNCHANGED earned`
      },
      { type: 'p', text: '状态一多，问题就从「找不找得到」变成「跑不跑得完」：进程数、消息数、整数域与步数相乘，状态空间随之爆炸。v1 的实验把 <code>earned</code> 的上限设为 2：修复版有 12 个可达状态，与 TLC 对同一模型的结果一致；缺陷版在第 3 步找到反例时已发现 11 个状态。把上限放宽到 20，修复版的状态数就涨到 462 个——状态数按（上限 + 1）×（上限 + 2）增长，这正是「换一条上限，规模就换一个量级」。' },
      { type: 'callout', tone: 'fact', title: '开发期校验记录（沿用 v1）', text: '上述 AgentSave 模型与两个版本曾用 TLC 2026.12.16 校验（该版本号的完整形式为 2026.12.16.022133，即 v1.8.0 的滚动版 CalVer 编译戳）；校验时关闭死锁检查，积分上限设为 2，修复版完整探索得到 12 个可达状态，缺陷版在第 3 步找到反例时已发现 11 个状态。v1 网页实验的 BFS 另设了深度上限 4，这是网页 BFS 的参数，不是 TLC 的配置。这些校验都在开发时完成，对象是教学模型；网页并没有实时调用 TLC。' },
      { type: 'p', text: 'TLC 显式存储每个状态并去重，因此有限的状态空间一定能走完；状态太多时，时间和内存会先到极限。Apalache 把有界执行与部分归纳不变量译成 SMT 约束，TLAPS 则要人写分层证明。它们适合不同类型的问题，但都以你写下的模型为界。' },
      { type: 'callout', tone: 'sim', title: '别把两个模型混在一起', text: '本章 lab 的库存 BFS 是三变量简化模型（不记 seen），与第 2 章的五变量模型以及这里的 AgentSave 都不同，数字不能互相搬运；三者的共同点只有三点：按层扩展、去重、有界。' }
    ],

    boundary: {
      checked: [
        '缺陷版从初始状态实际执行 BFS，在第 4 步首次发现 stock = −1 的状态（已发现 9 个不同状态），并回溯出最短反例：A 读取 → B 读取 → A 提交 → B 提交。',
        '修复版（提交前要求 stock > 0）把队列走空：8 个可达状态，没有 stock < 0。',
        '相同状态只入队一次；两版都合并了 3 次重复发现。'
      ],
      unchecked: [
        '不覆盖三位及以上顾客、复杂动作，也不覆盖真实数据库或网络的交错。',
        '不检查活性，也不证明真实代码符合这个模型。',
        '不是 TLC 的输出；BFS 实现、布局与深度都属于教学模型的一部分；9 / 8 / 3 只属于本章省略 seen 的三变量简化模型，不能套用到第 2 章的五变量模型。'
      ]
    },

    sources: [
      { label: 'Leslie Lamport · Specifying Systems', url: 'https://lamport.azurewebsites.net/tla/book.html', note: '状态机、Init/Next 与模型检验的经典教材，作者主页提供免费电子版。' },
      { label: 'Leslie Lamport · TLA+ Tools（TLC / Apalache / TLAPS）', url: 'https://lamport.azurewebsites.net/tla/tools.html', note: 'TLC 是显式状态模型检验器；这里也能查到 Apalache 与 TLAPS 各自的定位。' },
      { label: 'Hillel Wayne · Learn TLA+', url: 'https://learntla.com/', note: '面向工程师的实践材料，适合接着把本章模型写成可运行的 TLA+。' }
    ],

    lab: {
      name: 'BFS 发现树：最短反例',
      brief: '从初始状态真实执行 BFS：单步推进或自动播放，切换缺陷 / 修复模型，看程序怎样找到最短反例路径。',
      mount(root, api) {
        const INIT = { stock: 1, a: 'new', b: 'new' };
        const PROGRESS = { new: '未读', read: '已读', done: '已提交' };

        const state = {
          model: 'bug',
          nodes: [],
          byKey: new Map(),
          queue: [],
          head: 0,
          expanded: 0,
          merged: 0,
          status: 'exploring',
          foundId: -1,
          timer: null,
          playing: false,
          notice: ''
        };
        let completed = false;

        function keyOf(s) {
          return `${s.stock}|${s.a}|${s.b}`;
        }

        function successors(s, fixed) {
          const out = [];
          if (s.a === 'new') out.push({ action: 'A 读取', next: { ...s, a: 'read' } });
          if (s.b === 'new') out.push({ action: 'B 读取', next: { ...s, b: 'read' } });
          if (s.a === 'read' && (!fixed || s.stock > 0)) out.push({ action: 'A 提交', next: { ...s, stock: s.stock - 1, a: 'done' } });
          if (s.b === 'read' && (!fixed || s.stock > 0)) out.push({ action: 'B 提交', next: { ...s, stock: s.stock - 1, b: 'done' } });
          return out;
        }

        function stopTimer() {
          if (state.timer !== null) {
            window.clearInterval(state.timer);
            state.timer = null;
          }
          state.playing = false;
        }

        function resetSearch() {
          stopTimer();
          state.nodes = [{ id: 0, state: { ...INIT }, parent: -1, action: 'Init', depth: 0 }];
          state.byKey = new Map([[keyOf(INIT), 0]]);
          state.queue = [0];
          state.head = 0;
          state.expanded = 0;
          state.merged = 0;
          state.status = 'exploring';
          state.foundId = -1;
          state.notice = '';
        }

        root.innerHTML = `
          <div class="actions" role="group" aria-label="模型版本">
            <button type="button" class="btn secondary" data-model="bug" aria-pressed="true">缺陷版：提交不检查库存</button>
            <button type="button" class="btn secondary" data-model="fixed" aria-pressed="false">修复版：提交前再检查</button>
          </div>
          <div class="actions">
            <button type="button" class="btn" data-act="play" aria-pressed="false">▶ 自动播放</button>
            <button type="button" class="btn secondary" data-act="step">单步扩展</button>
            <button type="button" class="btn ghost" data-act="reset">重置</button>
          </div>
          <div class="metricrow">
            <div><div class="label">已发现状态</div><div class="big" data-m="nodes">1</div></div>
            <div><div class="label">已扩展</div><div class="big" data-m="expanded">0</div></div>
            <div><div class="label">合并重复</div><div class="big" data-m="merged">0</div></div>
            <div><div class="label">队列待扩展</div><div class="big" data-m="queued">1</div></div>
            <div><div class="label">检查结论</div><span class="status warm" data-m="verdict">探索中</span></div>
          </div>
          <div class="graph" data-graph tabindex="0" role="group" aria-label="BFS 发现树，可横向滚动"></div>
          <p class="small">节点写着库存与 A、B 的进度；浅色边是首次发现边，红色路径是最短反例。同一种局面只计一次；图较宽时可横向滑动。</p>
          <div data-path></div>
          <div data-feedback role="status" aria-live="polite"></div>
          <p class="small">实际 JavaScript BFS；布局与动画是教学可视化，不是 TLC 的输出。</p>
        `;

        const ui = {
          graph: root.querySelector('[data-graph]'),
          path: root.querySelector('[data-path]'),
          feedback: root.querySelector('[data-feedback]'),
          play: root.querySelector('[data-act="play"]'),
          step: root.querySelector('[data-act="step"]'),
          reset: root.querySelector('[data-act="reset"]'),
          modelButtons: Array.from(root.querySelectorAll('[data-model]')),
          nodes: root.querySelector('[data-m="nodes"]'),
          expanded: root.querySelector('[data-m="expanded"]'),
          merged: root.querySelector('[data-m="merged"]'),
          queued: root.querySelector('[data-m="queued"]'),
          verdict: root.querySelector('[data-m="verdict"]')
        };

        function nodeStock(n) {
          return n.state.stock < 0 ? `−${Math.abs(n.state.stock)}` : String(n.state.stock);
        }

        function graphLabel() {
          if (state.foundId >= 0) {
            return `BFS 首次发现树：已发现 ${state.nodes.length} 个状态；第 ${state.nodes[state.foundId].depth} 步出现库存小于零的状态，红色路径是最短反例。`;
          }
          if (state.status === 'done') {
            return `BFS 首次发现树：已发现 ${state.nodes.length} 个状态，队列走空，没有库存小于零的状态。`;
          }
          return `BFS 首次发现树：已发现 ${state.nodes.length} 个状态，探索中。`;
        }

        function graphHTML() {
          const nodes = state.nodes;
          const maxDepth = nodes.reduce((m, n) => Math.max(m, n.depth), 0);
          const W = 640;
          const TOP = 48;
          const ROW = 104;
          const H = TOP + maxDepth * ROW + 64;
          const levels = [];
          nodes.forEach((n) => { (levels[n.depth] = levels[n.depth] || []).push(n.id); });
          const pos = new Map();
          levels.forEach((ids, d) => {
            ids.forEach((id, j) => {
              pos.set(id, { x: (j + 1) * W / (ids.length + 1), y: TOP + d * ROW });
            });
          });
          const path = new Set();
          if (state.foundId >= 0) {
            let cur = state.foundId;
            while (cur >= 0) {
              path.add(cur);
              cur = state.nodes[cur].parent;
            }
          }

          const parts = [];
          parts.push(`<svg class="dense" viewBox="0 0 ${W} ${H}" role="img" aria-label="${graphLabel()}">`);
          parts.push('<defs><marker id="ch03-bfs-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0 L8 4 L0 8 Z" fill="#93a5a7"/></marker><marker id="ch03-bfs-arrow-bad" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0 L8 4 L0 8 Z" fill="#a23832"/></marker></defs>');
          nodes.forEach((n) => {
            if (n.parent < 0) return;
            const p = pos.get(n.parent);
            const c = pos.get(n.id);
            const bad = path.has(n.id);
            parts.push(`<path d="M ${p.x} ${p.y + 25} C ${p.x} ${p.y + 62}, ${c.x} ${c.y - 62}, ${c.x} ${c.y - 25}" fill="none" stroke="${bad ? '#a23832' : '#b3c0c2'}" stroke-width="${bad ? 2.4 : 1.2}" marker-end="url(#${bad ? 'ch03-bfs-arrow-bad' : 'ch03-bfs-arrow'})"/>`);
          });
          nodes.forEach((n) => {
            const p = pos.get(n.id);
            const violation = n.state.stock < 0;
            const onPath = path.has(n.id);
            const fill = violation ? '#fae6e3' : onPath ? '#f7e9df' : '#e9f0f3';
            const stroke = violation ? '#a23832' : onPath ? '#a84e32' : '#88a5b2';
            const color = violation ? '#8f2d27' : '#202b31';
            const action = n.action === 'Init' ? '初始状态' : `动作：${n.action}`;
            parts.push(`<g><title>库存 ${nodeStock(n)}；A ${PROGRESS[n.state.a]}；B ${PROGRESS[n.state.b]}；深度 ${n.depth}；${action}${violation ? '；违反 stock ≥ 0' : ''}</title><rect x="${p.x - 62}" y="${p.y - 23}" width="124" height="46" rx="8" fill="${fill}" stroke="${stroke}" stroke-width="${onPath || violation ? 2 : 1.2}"/><text x="${p.x}" y="${p.y - 4}" text-anchor="middle" font-size="12.5" font-weight="700" fill="${color}">库存 ${nodeStock(n)}</text><text x="${p.x}" y="${p.y + 14}" text-anchor="middle" font-size="9.5" fill="${color}">A ${PROGRESS[n.state.a]} · B ${PROGRESS[n.state.b]}</text></g>`);
          });
          parts.push('</svg>');
          return parts.join('');
        }

        function traceNodes() {
          const out = [];
          let cur = state.foundId;
          let guard = 0;
          while (cur >= 0 && guard < 100) {
            out.unshift(state.nodes[cur]);
            cur = state.nodes[cur].parent;
            guard += 1;
          }
          return out;
        }

        function pathHTML() {
          if (state.foundId < 0) {
            if (state.status === 'done') {
              return '<p class="small">没有反例路径：修复版在提交前检查库存，两个「已读」状态并存时，只有一位顾客能提交成功。</p>';
            }
            return '<p class="small">找到反例后，这里会显示从初始状态到违规状态的最短路径。</p>';
          }
          const trace = traceNodes();
          let inner = '';
          trace.forEach((n, i) => {
            if (i > 0) inner += '<span class="arr" aria-hidden="true">→</span>';
            const label = i === 0 ? '初始' : n.action;
            const cls = n.state.stock < 0 ? 'bad' : i === 0 ? 'active' : '';
            inner += `<span class="token ${cls}">t${i} · ${label} · 库存 ${nodeStock(n)} · A ${PROGRESS[n.state.a]} · B ${PROGRESS[n.state.b]}</span>`;
          });
          const spoken = trace.map((n, i) => `${i === 0 ? '初始状态' : n.action}，库存 ${nodeStock(n)}，A ${PROGRESS[n.state.a]}，B ${PROGRESS[n.state.b]}`).join('；');
          return `<div style="margin-top:14px"><div class="label">最短反例路径 · ${trace.length - 1} 步</div><div class="timeline" role="group" aria-label="最短反例路径：${spoken}">${inner}</div></div>`;
        }

        function feedbackHTML() {
          let tone = '';
          let title = '';
          let body = '';
          const found = state.foundId >= 0 ? state.nodes[state.foundId] : null;
          if (state.status === 'found') {
            tone = ' bad';
            title = '找到最短反例';
            body = `第 ${found.depth} 步到达库存 ${nodeStock(found)}。BFS 按层扩展，所以最先发现的这条违规路径步数最少（路径不一定唯一）：A、B 都读到了 1，各自提交时都没有重新检查库存，第二次提交把库存减成了负数。`;
          } else if (state.status === 'done') {
            tone = ' good';
            title = state.model === 'fixed' ? '修复版：有限模型内没有反例' : '探索完成';
            body = `队列走空，${state.nodes.length} 个可达状态全部检查完，没有哪个状态的库存小于零。结论只覆盖这个有限模型：两名顾客、初始库存 1。`;
          } else if (state.expanded === 0) {
            tone = ' warm';
            title = '从初始状态开始';
            body = '队列里现在只有初始状态。点「单步扩展」取出一个状态生成后继，或者按「自动播放」。只有队列走空，才算把当前模型检查完。';
          } else {
            title = '正在按层扩展';
            body = `已扩展 ${state.expanded} 个状态，队列里还有 ${Math.max(0, state.queue.length - state.head)} 个待扩展；已发现 ${state.nodes.length} 个不同状态，合并了 ${state.merged} 次重复。`;
          }
          const note = state.notice ? `<p class="small">${state.notice}</p>` : '';
          return `<div class="feedback${tone}"><strong>${title}</strong><span>${body}</span>${note}</div>`;
        }

        function render() {
          const ended = state.status !== 'exploring';
          ui.nodes.textContent = String(state.nodes.length);
          ui.expanded.textContent = String(state.expanded);
          ui.merged.textContent = String(state.merged);
          ui.queued.textContent = String(Math.max(0, state.queue.length - state.head));
          ui.modelButtons.forEach((btn) => {
            btn.setAttribute('aria-pressed', btn.dataset.model === state.model ? 'true' : 'false');
          });
          ui.play.textContent = state.playing ? '⏸ 暂停' : '▶ 自动播放';
          ui.play.setAttribute('aria-pressed', state.playing ? 'true' : 'false');
          ui.play.disabled = ended;
          ui.step.disabled = state.playing || ended;
          if (state.status === 'found') {
            ui.verdict.className = 'status bad';
            ui.verdict.textContent = '找到反例';
          } else if (state.status === 'done') {
            ui.verdict.className = 'status good';
            ui.verdict.textContent = '有限模型内无违规';
          } else {
            ui.verdict.className = 'status warm';
            ui.verdict.textContent = '探索中';
          }
          ui.graph.innerHTML = graphHTML();
          ui.graph.setAttribute('aria-label', `${graphLabel()} 可横向滚动。`);
          ui.path.innerHTML = pathHTML();
          ui.feedback.innerHTML = feedbackHTML();
        }

        function markComplete() {
          if (!completed) {
            completed = true;
            api.complete();
          }
        }

        function step() {
          if (state.status !== 'exploring') return false;
          if (state.head >= state.queue.length) {
            state.status = 'done';
            markComplete();
            return true;
          }
          const id = state.queue[state.head];
          state.head += 1;
          state.expanded += 1;
          const node = state.nodes[id];
          const fixed = state.model === 'fixed';
          for (const succ of successors(node.state, fixed)) {
            const k = keyOf(succ.next);
            if (state.byKey.has(k)) {
              state.merged += 1;
              continue;
            }
            const child = {
              id: state.nodes.length,
              state: succ.next,
              parent: id,
              action: succ.action,
              depth: node.depth + 1
            };
            state.nodes.push(child);
            state.byKey.set(k, child.id);
            state.queue.push(child.id);
            if (child.state.stock < 0) {
              state.foundId = child.id;
              state.status = 'found';
              break;
            }
          }
          if (state.status === 'exploring' && state.head >= state.queue.length) {
            state.status = 'done';
          }
          if (state.status === 'found' || state.status === 'done') markComplete();
          return true;
        }

        function togglePlay() {
          if (state.status !== 'exploring') return;
          if (state.playing) {
            stopTimer();
            state.notice = '';
            render();
            return;
          }
          if (api.prefersReducedMotion()) {
            state.notice = '系统设置了「减少动态」：没有启动自动播放，改为推进一步。可以继续点「单步扩展」。';
            step();
            render();
            return;
          }
          state.notice = '';
          state.playing = true;
          state.timer = window.setInterval(() => {
            if (state.status !== 'exploring') {
              stopTimer();
              render();
              return;
            }
            step();
            if (state.status !== 'exploring') stopTimer();
            render();
          }, 620);
          render();
        }

        function onClick(event) {
          const button = event.target.closest ? event.target.closest('button') : null;
          if (!button || !root.contains(button)) return;
          if (button.dataset.model) {
            if (button.dataset.model === state.model) return;
            state.model = button.dataset.model;
            resetSearch();
            state.notice = state.model === 'fixed'
              ? '已切到修复版：提交前先检查 stock > 0，BFS 从初始状态重新开始。'
              : '已切回缺陷版：提交不再检查库存，BFS 从初始状态重新开始。';
            render();
            return;
          }
          const act = button.dataset.act;
          if (act === 'step') {
            if (state.playing || state.status !== 'exploring') return;
            state.notice = '';
            if (step()) render();
          } else if (act === 'play') {
            togglePlay();
          } else if (act === 'reset') {
            resetSearch();
            render();
          }
        }

        root.addEventListener('click', onClick);
        api.onCleanup(() => {
          stopTimer();
          root.removeEventListener('click', onClick);
        });
        resetSearch();
        render();
      }
    }
  });
})();
