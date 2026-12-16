/*
 * views.js — page-level composition. It knows the page layout; reusable
 * pieces live in components.js. Every view receives the current state object;
 * state is still owned by app.js.
 */
(() => {
  'use strict';

  const FM = window.FM;
  const { esc, safeUrl, inlineCode, pad2 } = FM.utils;
  const C = FM.components;
  const chapters = FM.chapters;
  const quizData = FM.quiz;
  const byId = new Map(chapters.map((chapter) => [chapter.id, chapter]));

  function sidebar(state, activeView) {
    const totals = FM.stats(state);
    const chapterLinks = chapters.map((chapter) => {
      const active = activeView === chapter.id;
      const done = state.labsDone.includes(chapter.id);
      const correct = state.predict[chapter.id] === chapter.predict.answer;
      return `<li><a class="chapter-link" href="#${chapter.id}"${active ? ' aria-current="page"' : ''}>
        <span class="nav-num">${pad2(chapter.order)}</span>
        <span class="nav-text"><strong>${esc(chapter.nav)}</strong><span class="nav-stage">${esc(chapter.stage)}${correct ? ' · 预测✓' : ''}</span></span>
        <span class="nav-check" aria-hidden="true">${done ? '✓' : ''}</span>
      </a></li>`;
    }).join('');

    return `
      <a class="side-home" href="#home">课程首页</a>
      <p class="side-label"><span>10 章主线</span><span>按深度</span></p>
      <ol class="chapter-list">${chapterLinks}</ol>
      <div class="side-extra">
        <a href="#quiz"${activeView === 'quiz' ? ' aria-current="page"' : ''}>综合理解检验 · 6 题</a>
        <a href="#glossary"${activeView === 'glossary' ? ' aria-current="page"' : ''}>关键术语表</a>
        <a href="#sources"${activeView === 'sources' ? ' aria-current="page"' : ''}>边界、证据与来源</a>
      </div>
      <div class="side-progress" aria-label="学习进度">
        <div class="progress-row"><span class="pr-label">预测答对</span><span class="pr-num">${totals.correct} / ${totals.total}</span>${C.bar(totals.correct, totals.total)}</div>
        <div class="progress-row"><span class="pr-label">实验完成</span><span class="pr-num">${totals.labs} / ${totals.total}</span>${C.bar(totals.labs, totals.total)}</div>
        <div class="progress-row"><span class="pr-label">深水区</span><span class="pr-num">${totals.deep} / ${totals.total}</span>${C.bar(totals.deep, totals.total)}</div>
      </div>
      <button type="button" class="link-btn" data-reset-progress>重置学习进度</button>
    `;
  }

  function home(state) {
    const totals = FM.stats(state);
    const routeCards = [
      {
        mode: 'quick', time: '45–60 分钟', title: '先听懂',
        copy: '10 章主线，每章一个例子、一次预测、一个小实验。不用先会数学，代码可以之后再读。',
        cta: '走直觉线 →'
      },
      {
        mode: 'engineer', time: '约 2.5 小时', title: '项目里试一次',
        copy: '默认展开 L2：规约、反例边界、工程实验和 6 道综合题。够你在一次评审或原型里用起来。',
        cta: '走工程线 →'
      },
      {
        mode: 'expert', time: '按需', title: '评估与引用',
        copy: '默认展开 L3：形式细节、原始出处、版本与校验记录；也可以直接去「边界与来源」。',
        cta: '全展开 →'
      }
    ].map((route) => `
      <button type="button" class="route-card" data-set-mode="${route.mode}" data-go="ch01" aria-pressed="${state.mode === route.mode}">
        <span class="route-time">${route.time} · ${route.title}</span>
        <strong>${route.title === '先听懂' ? '把词听懂，<br>能参与讨论。' : route.title === '项目里试一次' ? '把直觉变成<br>可操作的验证。' : '看证据，<br>不看承诺。'}</strong>
        <p>${route.copy}</p>
        <span class="route-cta">${route.cta}</span>
      </button>`).join('');

    const mapItems = chapters.map((chapter) => {
      const correct = state.predict[chapter.id] === chapter.predict.answer;
      const lab = state.labsDone.includes(chapter.id);
      const deep = state.deep.includes(chapter.id);
      const marks = [correct ? '预测✓' : '', lab ? '实验✓' : '', deep ? '深入✓' : ''].filter(Boolean).join(' · ');
      return `<li class="map-item"><a class="map-link" href="#${chapter.id}">
        <span class="map-num">${pad2(chapter.order)}</span>
        <span><span class="map-stage">${esc(chapter.stage)}</span><span class="map-title">${esc(chapter.title)}</span></span>
        <span class="map-marks">${marks || '→'}</span>
      </a></li>`;
    }).join('');

    const resume = byId.has(state.last) && state.last !== 'home' ? `<a class="btn secondary" href="#${state.last}">继续上次 →</a>` : '';

    return `<div class="home">
      <section class="home-hero">
        <div>
          <p class="eyebrow">FORMAL METHODS, BY DEPTH</p>
          <h1 class="hero-title">从「测试全绿」，<br>走到「<em>为什么可信</em>」。</h1>
          <p class="hero-lede">一门有三个深度的互动课：先给你能参与讨论的直觉，再把规约、实验和证据交到工程师手里。没有必读的序言，也没有低配版和专家版。</p>
          <div class="hero-actions">
            <a class="btn" href="#ch01">从第 1 章开始 →</a>
            ${resume}
          </div>
          <p class="hero-meta">10 章主线 · 10 个实验 · 3 层深度 · 6 道综合题 · 可离线</p>
        </div>
        <aside class="depth-ladder" aria-label="三层深度说明">
          <p class="depth-ladder-title">同一主线，三种深度</p>
          <div class="ladder-step"><span class="ladder-code">L1</span><div><strong>直觉 · 45–60 分钟</strong><small>一个例子、一次预测、一个实验。零数学背景可开始。</small></div></div>
          <div class="ladder-step"><span class="ladder-code">L2</span><div><strong>工程 · 约 2.5 小时</strong><small>定义、假设、规约、反例边界与综合测验。</small></div></div>
          <div class="ladder-step"><span class="ladder-code">L3</span><div><strong>深入 · 按需</strong><small>形式细节、原始出处、版本、校验记录与限制。</small></div></div>
        </aside>
      </section>

      <section aria-labelledby="route-heading">
        <div class="section-head">
          <p class="eyebrow">01 · 入口</p>
          <h2 id="route-heading">你今天想带走什么？</h2>
          <p>选一个来意，只改变默认展开的深度——不锁内容，也不改变主线。之后可随时在页头切换。</p>
        </div>
        <div class="route-grid">${routeCards}</div>
      </section>

      <section aria-labelledby="map-heading">
        <div class="section-head">
          <p class="eyebrow">02 · 课程地图</p>
          <h2 id="map-heading">一条主线，十次动手。</h2>
          <p>从「为什么测试会漏」到「把验证放进项目」。每一章都可以单独进入；没有必须按顺序读完的前置。</p>
        </div>
        <ol class="map-list">${mapItems}</ol>
      </section>

      <section aria-labelledby="how-heading">
        <div class="section-head">
          <p class="eyebrow">03 · 怎么读</p>
          <h2 id="how-heading">先猜，再动手，最后看原理。</h2>
        </div>
        <div class="home-how">
          <div class="how-item"><span class="how-n">01</span><strong>先猜一猜</strong><p>每章先留下一个判断，选完才打开实验。答错没关系，反馈比分数重要。</p></div>
          <div class="how-item"><span class="how-n">02</span><strong>动手，不是看动画</strong><p>改变一个条件，看状态怎样变化。实验是教学模拟，真的 JavaScript 运算会标注出来。</p></div>
          <div class="how-item"><span class="how-n">03</span><strong>三层，不是三套</strong><p>路线只改默认展开。需要时展开 L2 或 L3；所有章节共用同一份内容。</p></div>
        </div>
      </section>

      <p class="home-note"><strong>「你可以跳过，但不能迷路。」</strong>工程师可以直接看规约、反例和边界；初学者也可以在同一页里完成一个完整的 45 分钟闭环。</p>

      <div class="home-progress" aria-label="当前进度">你的进度：预测答对 ${totals.correct}/${totals.total} · 实验完成 ${totals.labs}/${totals.total} · 深水区 ${totals.deep}/${totals.total} · <a href="#sources">来源与边界</a></div>
    </div>`;
  }

  function chapterView(chapter, state) {
    const index = chapters.indexOf(chapter);
    const previous = chapters[index - 1];
    const next = chapters[index + 1];
    const total = chapters.length;
    const hasL2 = Array.isArray(chapter.l2) && chapter.l2.length;
    const hasL3 = Array.isArray(chapter.l3) && chapter.l3.length;
    const l2open = state.mode === 'engineer' || state.mode === 'expert';
    const l3open = state.mode === 'expert';

    const chapterSelect = `<div class="mobile-chapter-select">
      <label for="mobileChapterSelect">跳转到章节</label>
      <select id="mobileChapterSelect">${chapters.map((item) => `<option value="${item.id}" ${item.id === chapter.id ? 'selected' : ''}>${pad2(item.order)} · ${esc(item.nav)}</option>`).join('')}</select>
    </div>`;

    return `${chapterSelect}
    <article class="chapter" data-chapter="${chapter.id}">
      <header class="chapter-head">
        <div class="chapter-eyebrow"><span>${pad2(chapter.order)} / ${pad2(total)}</span><span class="ce-sep">·</span><span>${esc(chapter.stage)}</span></div>
        <h1 class="chapter-title">${chapter.title}</h1>
        <p class="chapter-lede">${chapter.lede || ''}</p>
        <div class="chapter-meta">
          <span class="layer-caption">L1 直觉</span>
          <span class="layer-caption">L2 工程</span>
          <span class="layer-caption">L3 深入</span>
          <span>同一内容 · 按需展开</span>
        </div>
      </header>

      ${C.chapterToc(chapter)}

      <section class="conclusion" aria-label="30 秒结论">
        <span class="conclusion-label">30 秒结论</span>
        <p>${chapter.conclusion || ''}</p>
      </section>

      <section class="story" aria-label="从一个问题开始">
        <p class="kicker">从一个问题开始</p>
        <p class="story-text">${chapter.story || ''}</p>
      </section>

      ${C.predictionCard(chapter, state)}
      ${C.labSection(chapter, state)}

      <section class="layer-l1" id="layer-l1" aria-labelledby="layer-l1-heading">
        <div class="layer-head">
          <div class="step-label">03 · 看懂原理</div>
          <h2 id="layer-l1-heading">你刚刚看到了什么</h2>
          <p class="layer-note">直觉层 · 零数学背景 · 先把刚才的结果讲清楚</p>
        </div>
        <div class="blocks">${C.blocks(chapter.l1)}</div>
        ${C.terms(chapter.terms)}
      </section>

      ${hasL2 ? C.layerSection(chapter, 'l2', l2open) : ''}
      ${hasL3 ? C.layerSection(chapter, 'l3', l3open) : ''}

      ${C.boundarySection(chapter)}

      <section class="chapter-sources" id="chapter-sources"><h3>本章来源</h3>${C.sourceList(chapter.sources)}</section>

      ${C.chapterPager(previous, next)}
    </article>`;
  }

  function quiz(state) {
    const correctCount = quizData.reduce((count, question) => {
      return count + (state.quiz[question.id] === question.correctIndex ? 1 : 0);
    }, 0);

    const items = quizData.map((question, index) => {
      const selected = state.quiz[question.id];
      const answered = Number.isInteger(selected);
      const isCorrect = answered && selected === question.correctIndex;
      const options = question.options.map((option, optionIndex) => {
        const inputId = `quiz-${question.id}-${optionIndex}`;
        let className = 'quiz-option';
        if (answered) {
          className += ' is-answered';
          if (optionIndex === question.correctIndex) className += ' is-correct';
          if (optionIndex === selected && optionIndex !== question.correctIndex) className += ' is-incorrect';
        }
        return `<label class="${className}" for="${inputId}">
          <input type="radio" id="${inputId}" name="quiz-${question.id}" value="${optionIndex}" data-quiz-id="${question.id}" ${optionIndex === selected ? 'checked' : ''} ${answered ? 'disabled' : ''}>
          <span class="q-letter">${'ABCD'[optionIndex]}</span>
          <span>${inlineCode(option)}</span>
        </label>`;
      }).join('');

      const foot = answered ? `<div class="quiz-explain ${isCorrect ? 'good' : ''}"><strong>${isCorrect ? '答对了。' : '还差一点。'}</strong> ${inlineCode(question.explain)}</div>
        <div class="quiz-foot"><span class="quiz-feedback ${isCorrect ? 'ok' : 'no'}">${isCorrect ? '✓ 正确' : `✗ 正确答案是 ${String.fromCharCode(65 + question.correctIndex)}`}</span><button type="button" class="link-btn" data-quiz-redo="${question.id}">重做本题</button></div>` : '';

      let itemClass = 'quiz-item';
      if (answered) itemClass += isCorrect ? ' is-correct' : ' is-wrong';

      return `<section class="${itemClass}" role="group" aria-labelledby="quiz-${question.id}-title">
        <div class="quiz-qhead"><span class="quiz-qnum">QUESTION ${pad2(index + 1)} / ${pad2(quizData.length)}</span><span class="quiz-tag">${question.tag || ''}</span></div>
        <h2 class="quiz-question" id="quiz-${question.id}-title">${inlineCode(question.question)}</h2>
        <div class="quiz-options">${options}</div>
        ${foot}
      </section>`;
    }).join('');

    const allCorrect = quizData.length > 0 && correctCount === quizData.length;
    return `<div>
      <p class="eyebrow">COMPREHENSIVE CHECK</p>
      <h1 class="chapter-title">综合理解检验</h1>
      <p class="quiz-intro">六道题，把这门课里最容易混淆的几个边界放在一起看：模型检验通过了什么、抽样不能证明什么、活性要什么假设、编译通过是否等于证明、该选哪一种验证路线，以及 Agent 有可能怎样绕过你的验收性质。</p>
      <div class="quiz-topbar">
        <span class="quiz-score">答对 <strong id="quiz-score">${correctCount} / ${quizData.length}</strong></span>
        <span class="quiz-bar" aria-hidden="true"><i style="width:${quizData.length ? Math.round(correctCount / quizData.length * 100) : 0}%"></i></span>
        <button type="button" class="link-btn" data-quiz-reset>重置测验</button>
      </div>
      <div class="quiz-list">${items}</div>
      ${allCorrect ? `<div class="quiz-all-correct"><strong>六道全对。</strong>不要把这当成熟悉了所有工具；把它当成能开始读自己的第一个模型了。</div>` : ''}
      <div class="quiz-actions"><a class="btn secondary" href="#home">← 回到课程首页</a><a class="btn" href="#sources">看边界与来源 →</a></div>
    </div>`;
  }

  function allSourceEntries() {
    const map = new Map();
    for (const chapter of chapters) {
      for (const source of (chapter.sources || [])) {
        const url = source.url || '';
        if (!map.has(url)) map.set(url, { ...source, chapters: [] });
        const entry = map.get(url);
        if (!entry.chapters.includes(chapter.id)) entry.chapters.push(chapter.id);
      }
    }
    return Array.from(map.values());
  }

  /**
   * 术语表页：按主题分组，列出中文名、英文名、一句话解释、维基条目与出现章节。
   * 没有维基条目的词条会明确标出「仅课程解释」，读者不必去猜为什么点不开。
   */
  function glossary() {
    const G = FM.glossary;
    const counts = G.stats();
    const groupHTML = G.groups.map((group) => {
      const rows = G.entries
        .filter((entry) => entry.group === group.id)
        .map((entry) => {
          const chapters = FM.chapters
            .filter((chapter) => G.appearsIn(entry, chapter))
            .map((chapter) => `<a href="#${chapter.id}">${pad2(chapter.order)}</a>`)
            .join(' ');
          const wiki = entry.wiki
            ? `<a class="glossary-wiki" href="${esc(FM.utils.safeUrl(entry.wiki))}" target="_blank" rel="noopener noreferrer">${esc(entry.source || '维基')}</a>`
            : '<span class="glossary-wiki is-local">仅课程解释</span>';
          const aliases = (entry.aliases || []).length
            ? `<span class="glossary-alias">正文也写作：${entry.aliases.map((alias) => esc(alias)).join('、')}</span>`
            : '';
          return `<li class="glossary-item" id="term-${esc(entry.id)}">
            <div class="glossary-term"><strong>${esc(entry.zh)}</strong><small>${esc(entry.en)}</small></div>
            <p class="glossary-def">${esc(entry.def)}</p>
            <div class="glossary-foot">${wiki}<span class="glossary-where">出现于：${chapters || '—'}</span>${aliases}</div>
          </li>`;
        }).join('');
      return `<section class="glossary-group" aria-labelledby="glossary-${esc(group.id)}">
        <h2 id="glossary-${esc(group.id)}">${esc(group.title)}</h2>
        <p class="glossary-note">${esc(group.note)}</p>
        <ol class="glossary-list">${rows}</ol>
      </section>`;
    }).join('');

    return `<div class="glossary-page">
      <p class="eyebrow">GLOSSARY</p>
      <h1 class="chapter-title">关键术语表</h1>
      <p class="glossary-intro">${counts.total} 个词条，每个词条给一种规范写法、一句解释，并标明能不能链到维基。正文里的术语会指向这里：${counts.linked} 个有维基条目的词直接跳到维基，${counts.local} 个没有对应条目的词（例如「规约漂移」「轨迹验证」）只在悬停时给出课程自己的解释。</p>
      <p class="glossary-intro">术语表按主题分组，不按章节顺序。同一概念全站只用一种写法；正文里保留的其他写法列在词条下方，方便对照，不表示两者等价。</p>
      ${groupHTML}
      <div class="quiz-actions"><a class="btn secondary" href="#home">← 回到课程首页</a><a class="btn" href="#sources">看边界与来源 →</a></div>
    </div>`;
  }

  function sources() {
    const entries = allSourceEntries();
    const entriesHTML = entries.map((source, index) => {
      const chapterLinks = source.chapters.map((id) => {
        const chapter = byId.get(id);
        return chapter ? `<a href="#${id}">第 ${pad2(chapter.order)} 章</a>` : '';
      }).join('、');
      return `<li class="source-item">
        <span class="source-index">${pad2(index + 1)}</span>
        <div>
          <a class="source-link" href="${esc(safeUrl(source.url))}" target="_blank" rel="noopener noreferrer">${source.label || source.url}</a>
          ${source.note ? `<p class="source-note">${source.note}</p>` : ''}
          <p class="source-url">${esc(source.url || '')}</p>
          <p class="source-where">出现于：${chapterLinks}</p>
        </div>
      </li>`;
    }).join('');

    return `<div class="sources-page">
      <p class="eyebrow">APPENDIX · EPISTEMIC BOUNDARIES &amp; SOURCES</p>
      <h1 class="chapter-title">知道哪种话可以说，<br>也知道哪种话不能说。</h1>
      <p class="sources-intro">一门关于形式化方法的课，最不该做的是制造「已证明，所以没问题」的错觉。这一页集中说明课程怎样区分事实、模拟、工程经验和研究观察，并把关键概念回链到原始资料。</p>

      <section>
        <h2>四种标记</h2>
        <p>它们描述的是这句话的<strong>证据类型</strong>，不是内容的新旧或难易。</p>
        <div class="evidence-grid">
          <div class="evidence-card"><h3><span class="tag fact">来源事实</span></h3><p>有官方文档、原始论文或权威工具页面可核对的内容。例如 TLC 是显式状态模型检验器、Lean 内核检查证明项、模型检验在有限配置内工作。</p></div>
          <div class="evidence-card"><h3><span class="tag research">研究观察</span></h3><p>来自某篇研究在特定基准、模型与时间下的结果，例如 LLM 生成 TLA+ 的语义正确率。文中给出范围与出处，不把它推广成普遍定律。</p></div>
          <div class="evidence-card"><h3><span class="tag experience">工程经验</span></h3><p>工程取舍和落地建议，例如「先写一页纸模型」。它们依赖情境，需要你结合自己的系统判断。</p></div>
          <div class="evidence-card"><h3><span class="tag sim">教学模拟</span></h3><p>浏览器里运行的交互实验。用来解释机制，不是 TLC、TLAPS、Apalache 或 Lean 的实时执行结果。</p></div>
        </div>
      </section>

      <section class="prose">
        <h2>一条底线</h2>
        <p>本实验室明确不声称「模型检验通过 ⇒ 生产系统没有缺陷」或「Lean 通过 ⇒ 生产二进制一定正确」。两者都只是对形式化对象、在显式假设下成立的结果。</p>
        <p>网页上的交互实验是<strong>教学模拟</strong>；它们不是真实 TLC / TLAPS / Apalache / Lean 内核的运行。只有下面「开发期校验记录」明确列出的 v1 片段沿用当时的校验；本版新写的 Inventory 完整模块、库存 BFS 示意、时序公式、<code>stock_nonnegative</code>、维护记录与 Safety 示意等，没有用 TLC / Lean 重新运行，只作教学示意。研究预印本的数字是在特定基准下的观察，不是所有 LLM 的能力上限，也没有被当作定律。</p>
      </section>

      <section>
        <h2>开发期校验记录</h2>
        <p>旧版 v1 正文与实验所引用的 Lean 4 定理片段（<code>compose</code>、<code>map_length</code>、<code>transfer_preserves_total</code>、<code>sorry</code> 示例）在开发时用 <strong>Lean 4.37.0</strong> 检查通过（<code>sorry</code> 示例按预期产生警告与 <code>sorryAx</code>）。TLA+ 的 <code>Order.tla</code>、<code>AgentSave.tla</code>（含 Bug / 修复版本）、<code>BankTransfer.tla</code> 及对应故障变体用 <strong>TLC 2026.12.16</strong>（完整版本号 <code>2026.12.16.022133</code>，即 v1.8.0 的滚动版 CalVer 编译戳）校验；AgentSave 状态数量与 TLC 在相同 20 分上限下的结果一致。</p>
        <p>运行这些演示模型时关闭了 TLC 的死锁检查（<code>-deadlock</code>）：它们允许到达没有后续动作的终态，默认设置会把终态报告为 deadlock，这与业务不变量的结论无关。这些记录只覆盖当时的教学片段与模型，不意味着生产实现或需求被自动证明；本版没有重新运行这些工具。该清单之外的新片段（Inventory、库存 BFS、时序公式、<code>stock_nonnegative</code>、维护记录、Safety 示意等）没有校验记录，只能作为教学示意。</p>
      </section>

      <section>
        <h2>本页不声称</h2>
        <ul>
          <li>任何单一工具适合所有场景。选型器给的是思考起点，不是自动架构决策。</li>
          <li>「模型内无违规」等于需求正确、实现遵守模型或生产系统没有缺陷。</li>
          <li>研究预印本中的数字代表所有 LLM 的上限，或者已经被广泛复现。</li>
          <li>交互实验的「通过」来自真实工具调用。</li>
        </ul>
      </section>

      <section>
        <h2>章节来源聚合</h2>
        <p>下面按去重后的 URL 列出全部章节来源；同一条来源出现在多章时，只列一次。每条来源可以在章节页底部看到它的简短说明。</p>
        <ol class="source-list">${entriesHTML || '<li class="source-item">还没有来源条目。</li>'}</ol>
      </section>

      <p class="home-progress">最后更新：2026-12-16 · 共 ${entries.length} 个去重来源 · <a href="#home">回到课程首页</a></p>
    </div>`;
  }

  FM.views = { sidebar, home, chapter: chapterView, quiz, glossary, sources, allSourceEntries };
})();
