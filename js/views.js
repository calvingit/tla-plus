/*
 * views.js — page-level composition. It knows the page layout; reusable
 * pieces live in components.js. Every view receives the current state object;
 * state is still owned by app.js.
 *
 * 这一版新增两件事：
 *   1. 数量（章 / 实验 / 题 / 词条 / 来源）全部由数据算出来，不写死。
 *   2. 首页与「方法地图」共用同一张证据地图的数据，避免两处说法不一致。
 */
(() => {
  'use strict';

  const FM = window.FM;
  const { esc, safeUrl, inlineCode, pad2 } = FM.utils;
  const C = FM.components;
  const chapters = FM.chapters;
  const quizData = FM.quiz;
  const byId = new Map(chapters.map((chapter) => [chapter.id, chapter]));
  const phases = FM.phases;

  const COURSE_NAME = '软件正确性：从测试到形式化验证';

  function sidebar(state, activeView) {
    const totals = FM.stats(state);
    const groups = phases.map((phase) => {
      const items = chapters.filter((chapter) => chapter.phase === phase.id).map((chapter) => {
        const active = activeView === chapter.id;
        const done = state.labsDone.includes(chapter.id);
        const correct = state.predict[chapter.id] === chapter.predict.answer;
        return `<li><a class="chapter-link" href="#${chapter.id}"${active ? ' aria-current="page"' : ''}>
          <span class="nav-num">${pad2(chapter.order)}</span>
          <span class="nav-text"><strong>${esc(chapter.nav)}</strong><span class="nav-stage">${esc(chapter.stage)}${correct ? ' · 预测✓' : ''}</span></span>
          <span class="nav-check" aria-hidden="true">${done ? '✓' : ''}</span>
        </a></li>`;
      }).join('');
      return `<li class="nav-phase"><span class="nav-phase-title">${esc(phase.id)} · ${esc(phase.title)}</span></li>${items}`;
    }).join('');

    return `
      <a class="side-home" href="#home">课程首页</a>
      <p class="side-label"><span>${totals.total} 章主线</span><span>${phases.length} 个阶段</span></p>
      <ol class="chapter-list">${groups}</ol>
      <div class="side-extra">
        <a href="#tutor"${activeView === 'tutor' ? ' aria-current="page"' : ''}>导师模式 · 诊断与复习</a>
        <a href="#map"${activeView === 'map' ? ' aria-current="page"' : ''}>方法地图</a>
        <a href="#quiz"${activeView === 'quiz' ? ' aria-current="page"' : ''}>综合理解检验 · ${totals.quizTotal} 题</a>
        <a href="#glossary"${activeView === 'glossary' ? ' aria-current="page"' : ''}>关键术语表</a>
        <a href="#sources"${activeView === 'sources' ? ' aria-current="page"' : ''}>边界、证据与来源</a>
      </div>
      <div class="side-progress" aria-label="学习进度">
        <div class="progress-row"><span class="pr-label">预测答对</span><span class="pr-num">${totals.correct} / ${totals.total}</span>${C.bar(totals.correct, totals.total)}</div>
        <div class="progress-row"><span class="pr-label">实验完成</span><span class="pr-num">${totals.labs} / ${totals.labTotal}</span>${C.bar(totals.labs, totals.labTotal)}</div>
        <div class="progress-row"><span class="pr-label">深水区</span><span class="pr-num">${totals.deep} / ${totals.total}</span>${C.bar(totals.deep, totals.total)}</div>
      </div>
      <button type="button" class="link-btn" data-reset-progress>重置学习进度</button>
    `;
  }

  function home(state) {
    const totals = FM.stats(state);
    const catalog = FM.catalog();
    const routeCards = [
      {
        mode: 'quick', time: '60–90 分钟', title: '先听懂',
        copy: `${catalog.chapters} 章主线，每章一个例子、一次预测、一个小实验。不用先会数学，代码可以之后再读。`,
        cta: '走直觉线 →'
      },
      {
        mode: 'engineer', time: '3–4 小时', title: '项目里试一次',
        copy: `默认展开 L2：规约、反例边界、工程实验和 ${catalog.quiz} 道综合题。够你在一次评审或原型里用起来。`,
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

    const mapItems = phases.map((phase) => {
      const rows = chapters.filter((chapter) => chapter.phase === phase.id).map((chapter) => {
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
      return `<li class="map-phase">
        <p class="map-phase-head"><span class="map-phase-num">PHASE ${phase.id}</span><strong>${esc(phase.title)}</strong><span class="map-phase-note">${esc(phase.note)}</span></p>
        <ol class="map-list">${rows}</ol>
      </li>`;
    }).join('');

    const resume = byId.has(state.last) && state.last !== 'home' ? `<a class="btn secondary" href="#${state.last}">继续上次 →</a>` : '';

    return `<div class="home">
      <section class="home-hero">
        <div>
          <p class="eyebrow">SOFTWARE CORRECTNESS · FROM TESTING TO VERIFICATION</p>
          <h1 class="hero-title">从「测试全绿」，<br>走到「<em>为什么可信</em>」。</h1>
          <p class="hero-lede">一门有三个深度的互动课：先给你能参与讨论的直觉，再把性质、规约、模型和证据交到工程师手里。同一个案例从手写样例走到模型检验、定理证明和基于模型的测试。</p>
          <div class="hero-actions">
            <a class="btn" href="#ch01">从第 1 章开始 →</a>
            ${resume}
            <a class="btn ghost" href="#map">先看方法地图</a>
          </div>
          <p class="hero-meta">${catalog.chapters} 章 · ${catalog.phases} 个阶段 · ${catalog.labs} 个实验 · ${catalog.quiz} 道综合题 · 可离线</p>
        </div>
        <aside class="depth-ladder" aria-label="三层深度说明">
          <p class="depth-ladder-title">同一主线，三种深度</p>
          <div class="ladder-step"><span class="ladder-code">L1</span><div><strong>直觉 · 60–90 分钟</strong><small>一个例子、一次预测、一个实验。零数学背景可开始。</small></div></div>
          <div class="ladder-step"><span class="ladder-code">L2</span><div><strong>工程 · 3–4 小时</strong><small>定义、假设、规约、反例边界与综合测验。</small></div></div>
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
          <h2 id="map-heading">六个阶段，${catalog.labs} 次动手。</h2>
          <p>阶段只是叙事分组，不是能力等级：PBT 可以驱动集成测试，MBT 可以驱动 E2E，形式化验证也可以直接对着实现做。每一章都可以单独进入。</p>
        </div>
        <ol class="map-list map-phase-list">${mapItems}</ol>
        <p class="home-note">想按「检查对象 / 探索方式 / 证据范围」横向比较方法，看 <a href="#map">方法地图</a>。</p>
      </section>

      <section aria-labelledby="tutor-heading">
        <div class="section-head">
          <p class="eyebrow">02b · 要被追问一遍</p>
          <h2 id="tutor-heading">读完了，能不能自己讲出来？</h2>
          <p>阅读模式是「我讲你看」。导师模式反过来：先诊断你从哪儿开始，再一题一题问，答对了才升级，隔一段时间还会无预警回来重测。它记录 ${
            (FM.tutor && FM.tutor.skills) ? FM.tutor.skills.length : 33
          } 个子技能的掌握级（M0–M5），并导出成一段可以贴到任何地方的状态块。</p>
        </div>
        <p class="home-note">追问与判卷由你的导师（人或 agent）负责；站内只做题库、排位与复习调度，所以它不会假装自己能判分。<a href="#tutor">进入导师模式 →</a></p>
      </section>

      <section aria-labelledby="how-heading">
        <div class="section-head">
          <p class="eyebrow">03 · 怎么读</p>
          <h2 id="how-heading">先猜，再动手，最后看原理。</h2>
        </div>
        <div class="home-how">
          <div class="how-item"><span class="how-n">01</span><strong>先猜一猜</strong><p>每章先留下一个判断，选完才打开实验。答错没关系，反馈比分数重要。</p></div>
          <div class="how-item"><span class="how-n">02</span><strong>动手，不是看动画</strong><p>改变一个条件，看状态怎样变化。哪些是真实执行、哪些是教学模拟，实验标题旁会标出来。</p></div>
          <div class="how-item"><span class="how-n">03</span><strong>三层，不是三套</strong><p>路线只改默认展开。需要时展开 L2 或 L3；所有章节共用同一份内容。</p></div>
          <div class="how-item"><span class="how-n">04</span><strong>证据卡</strong><p>每章末尾用同一张表回答 Checked / Scope / Assumptions / Result / Evidence / Unchecked。</p></div>
        </div>
      </section>

      <p class="home-note"><strong>「你可以跳过，但不能迷路。」</strong>工程师可以直接看规约、反例和边界；初学者也可以在同一页里完成一个完整的直觉闭环。</p>

      <div class="home-progress" aria-label="当前进度">你的进度：预测答对 ${totals.correct}/${totals.total} · 实验完成 ${totals.labs}/${totals.labTotal} · 深水区 ${totals.deep}/${totals.total} · <a href="#sources">来源与边界</a></div>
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
    const phase = FM.phaseOf(chapter);

    const chapterSelect = `<div class="mobile-chapter-select">
      <label for="mobileChapterSelect">跳转到章节</label>
      <select id="mobileChapterSelect">${chapters.map((item) => `<option value="${item.id}" ${item.id === chapter.id ? 'selected' : ''}>${pad2(item.order)} · ${esc(item.nav)}</option>`).join('')}</select>
    </div>`;

    return `${chapterSelect}
    <article class="chapter" data-chapter="${chapter.id}">
      <header class="chapter-head">
        <div class="chapter-eyebrow"><span>${pad2(chapter.order)} / ${pad2(total)}</span><span class="ce-sep">·</span><span>阶段 ${phase.id} · ${esc(phase.title)}</span><span class="ce-sep">·</span><span>${esc(chapter.stage)}</span></div>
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

      ${C.frameStrip(chapter)}
      ${C.reportCard(chapter)}
      ${C.boundarySection(chapter)}

      <section class="chapter-sources" id="chapter-sources"><h3>本章来源</h3>${C.sourceList(chapter.sources)}</section>

      ${C.chapterPager(previous, next)}
    </article>`;
  }

  function quiz(state) {
    const correctCount = quizData.reduce((count, question) => {
      return count + (state.quiz[question.id] === question.correctIndex ? 1 : 0);
    }, 0);
    const total = quizData.length;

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
        <div class="quiz-qhead"><span class="quiz-qnum">QUESTION ${pad2(index + 1)} / ${pad2(total)}</span><span class="quiz-tag">${question.tag || ''}</span></div>
        <h2 class="quiz-question" id="quiz-${question.id}-title">${inlineCode(question.question)}</h2>
        <div class="quiz-options">${options}</div>
        ${foot}
      </section>`;
    }).join('');

    const allCorrect = total > 0 && correctCount === total;
    return `<div>
      <p class="eyebrow">COMPREHENSIVE CHECK</p>
      <h1 class="chapter-title">综合理解检验</h1>
      <p class="quiz-intro">${total} 道题，把课程里最容易混淆的几个边界放在一起看：样例通过了什么、抽样不能证明什么、收缩为什么有价值、活性要什么假设、模型检验与定理证明各在回答什么、模型检验通过后为什么还要测实现、覆盖率的分母是什么，以及 AI 有可能怎样绕过你的验收性质。</p>
      <div class="quiz-topbar">
        <span class="quiz-score">答对 <strong id="quiz-score">${correctCount} / ${total}</strong></span>
        <span class="quiz-bar" aria-hidden="true"><i style="width:${total ? Math.round(correctCount / total * 100) : 0}%"></i></span>
        <button type="button" class="link-btn" data-quiz-reset>重置测验</button>
      </div>
      <div class="quiz-list">${items}</div>
      ${allCorrect ? `<div class="quiz-all-correct"><strong>全部答对。</strong>不要把这当成熟悉了所有工具；把它当成能开始读自己的第一个模型了。</div>` : ''}
      <div class="quiz-actions"><a class="btn secondary" href="#home">← 回到课程首页</a><a class="btn" href="#sources">看边界与来源 →</a></div>
    </div>`;
  }

  /**
   * 方法地图：不是「弱 → 强」的阶梯，而是三条互不重合的坐标轴。
   * 数据来自 FM.evidenceMap（js/map-data.js），与首页的课程地图共用同一份章节表。
   */
  function map() {
    const data = FM.evidenceMap;
    if (!data) return '<div class="chapter"><h1 class="chapter-title">方法地图</h1><p>方法地图数据未加载。</p></div>';

    const axes = data.axes.map((axis) => `
      <div class="map-axis">
        <h3>${esc(axis.title)}</h3>
        <p class="map-axis-note">${esc(axis.note)}</p>
        <ol class="axis-values">${axis.values.map((value) => `<li><strong>${esc(value.label)}</strong><span>${esc(value.note)}</span></li>`).join('')}</ol>
      </div>`).join('');

    const cards = data.methods.map((method) => {
      const chapterLinks = method.chapters
        .map((id) => {
          const chapter = byId.get(id);
          return chapter ? `<a href="#${id}">${pad2(chapter.order)} · ${esc(chapter.nav)}</a>` : '';
        })
        .filter(Boolean)
        .join('');
      const rows = [
        ['检查对象', method.object],
        ['机制', method.mechanism],
        ['判断依据', method.oracle],
        ['通过条件', method.pass],
        ['失败证据', method.failure],
        ['未覆盖', method.unchecked],
        ['常见成本', method.cost]
      ].map(([label, value]) => `<div class="method-row"><dt>${esc(label)}</dt><dd>${value}</dd></div>`).join('');
      return `<article class="method-card" id="method-${esc(method.id)}">
        <header><h3>${esc(method.name)}</h3><p class="method-tagline">${method.tagline}</p></header>
        <dl class="method-grid">${rows}</dl>
        <p class="method-chapters">出现在：${chapterLinks || '—'}</p>
      </article>`;
    }).join('');

    return `<div class="map-page">
      <p class="eyebrow">EVIDENCE MAP</p>
      <h1 class="chapter-title">软件验证方法地图</h1>
      <p class="sources-intro">这不是一张「从弱到强」的阶梯图。下面三条轴彼此独立：一种方法可以检查小函数也可以检查整个系统，可以用随机采样也可以用逻辑证明。先看轴，再看每种方法承诺了什么。</p>

      <section aria-labelledby="axes-heading">
        <h2 id="axes-heading">三条独立坐标轴</h2>
        <div class="axis-grid">${axes}</div>
      </section>

      <section aria-labelledby="methods-heading">
        <h2 id="methods-heading">每种方法承诺什么</h2>
        <p class="sources-intro">同一套字段：检查对象、机制、判断依据、通过条件、失败证据、未覆盖范围、常见成本。它们是判断的起点，不是自动架构决策。</p>
        <div class="method-list">${cards}</div>
      </section>

      <section class="prose">
        <h2>统一报告格式</h2>
        <p>课程里每一章末尾都有一张证据卡，字段固定：</p>
        <ul>
          <li><strong>Checked</strong>：检查了什么。</li>
          <li><strong>Scope</strong>：检查范围。</li>
          <li><strong>Assumptions</strong>：依赖的假设。</li>
          <li><strong>Result</strong>：实际结果，只允许「发现反例」「在写明的范围内未发现反例」「检查未完成」三种。</li>
          <li><strong>Evidence</strong>：可复查证据。</li>
          <li><strong>Unchecked</strong>：未检查范围。</li>
        </ul>
        <p>换一种方法时，字段不变。这样两份证据可以直接并排比较，而不是比谁的形容词更强。</p>
      </section>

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
          const chapterLinks = FM.chapters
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
            <div class="glossary-foot">${wiki}<span class="glossary-where">出现于：${chapterLinks || '—'}</span>${aliases}</div>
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
      <p class="glossary-intro">${counts.total} 个词条，每个词条给一种规范写法、一句解释，并标明能不能链到维基。正文里的术语会指向这里：${counts.linked} 个有维基条目的词直接跳到维基，${counts.local} 个没有对应条目的词（例如「规约漂移」「反例回放」）只在悬停时给出课程自己的解释。</p>
      <p class="glossary-intro">术语表按主题分组，不按章节顺序。同一概念全站只用一种写法；正文里保留的其他写法列在词条下方，方便对照，不表示两者等价。</p>
      ${groupHTML}
      <div class="quiz-actions"><a class="btn secondary" href="#home">← 回到课程首页</a><a class="btn" href="#sources">看边界与来源 →</a></div>
    </div>`;
  }

  function sources() {
    const entries = allSourceEntries();
    const catalog = FM.catalog();
    const verification = FM.verificationRecord;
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

    const recordRows = verification && Array.isArray(verification.items)
      ? verification.items.map((item) => `<tr>
          <td>${esc(item.chapter)}${item.where ? `<br><span class="source-url">${esc(item.where)}</span>` : ''}</td>
          <td>${esc(item.tool)}</td>
          <td><code>${esc(item.command)}</code>${item.detail ? `<br><span class="source-note">${esc(item.detail)}</span>` : ''}</td>
          <td><span class="tag ${item.status === 'pass' ? 'fact' : item.status === 'fail' ? 'sim' : 'experience'}">${esc(item.status === 'pass' ? '通过' : item.status === 'fail' ? '失败' : '未运行')}</span></td>
        </tr>`).join('')
      : '<tr><td colspan="4">没有校验记录。</td></tr>';

    const toolList = verification && Array.isArray(verification.tools)
      ? verification.tools.map((tool) => `<li><strong>${esc(tool.name)}</strong> · <code>${esc(tool.version)}</code></li>`).join('')
      : '';

    return `<div class="sources-page">
      <p class="eyebrow">APPENDIX · EPISTEMIC BOUNDARIES &amp; SOURCES</p>
      <h1 class="chapter-title">知道哪种话可以说，<br>也知道哪种话不能说。</h1>
      <p class="sources-intro">一门关于软件正确性的课，最不该做的是制造「已证明，所以没问题」的错觉。这一页集中说明课程怎样区分事实、模拟、工程经验和研究观察，并把关键概念回链到原始资料。</p>

      <section>
        <h2>四种标记</h2>
        <p>它们描述的是这句话的<strong>证据类型</strong>，不是内容的新旧或难易。</p>
        <div class="evidence-grid">
          <div class="evidence-card"><h3><span class="tag fact">来源事实</span></h3><p>有官方文档、原始论文或权威工具页面可核对的内容。例如 TLC 是显式状态模型检验器、Lean 内核检查证明项、模型检验在有限配置内工作。</p></div>
          <div class="evidence-card"><h3><span class="tag research">研究观察</span></h3><p>来自某篇研究在特定基准、模型与时间下的结果。文中给出范围与出处，不把它推广成普遍定律。</p></div>
          <div class="evidence-card"><h3><span class="tag experience">工程经验</span></h3><p>工程取舍和落地建议，例如「先写一页纸模型」。它们依赖情境，需要你结合自己的系统判断。</p></div>
          <div class="evidence-card"><h3><span class="tag sim">教学模拟</span></h3><p>浏览器里运行的交互实验中，凡标注为模拟的部分（数据库、网络、并发调度、Lean 证明构造过程、TLC 内部机制）。用来解释机制，不是真实工具的执行结果。</p></div>
        </div>
      </section>

      <section class="prose">
        <h2>一条底线</h2>
        <p>本课程明确不声称「模型检验通过 ⇒ 生产系统没有缺陷」或「Lean 通过 ⇒ 生产二进制一定正确」。两者都只是对形式化对象、在显式假设下成立的结果。</p>
        <p>网页上的交互实验分两类：标注<strong>真实执行</strong>的实验（排序、PBT 生成与性质检查、收缩、BFS 状态探索、MBT 轨迹生成与执行、覆盖率统计）由当前浏览器的 JavaScript 真实计算；标注<strong>教学模拟</strong>的部分不调用 TLC、TLAPS、Apalache 或 Lean 内核。</p>
      </section>

      <section>
        <h2>开发期校验记录</h2>
        <p>下表的每一行都由 <code>tools/verify-snippets.sh</code> 在开发机上真实运行得到。没有运行过的片段一律标为「未运行」，不算通过。</p>
        <ul class="tool-versions">${toolList}</ul>
        <div class="tablewrap">
          <table>
            <thead><tr><th scope="col">章节</th><th scope="col">检查对象</th><th scope="col">工具与命令</th><th scope="col">结果</th></tr></thead>
            <tbody>${recordRows}</tbody>
          </table>
        </div>
        <p class="source-note">${verification ? esc(verification.note) : ''}</p>
      </section>

      <section>
        <h2>本页不声称</h2>
        <ul>
          <li>任何单一工具适合所有场景。方法地图给的是判断起点，不是自动架构决策。</li>
          <li>「模型内无违规」等于需求正确、实现遵守模型或生产系统没有缺陷。</li>
          <li>研究预印本中的数字代表所有可比系统的上限，或者已经被广泛复现。</li>
          <li>交互实验里的「通过」来自真实工具调用。</li>
        </ul>
      </section>

      <section>
        <h2>章节来源聚合</h2>
        <p>下面按去重后的 URL 列出全部章节来源；同一条来源出现在多章时，只列一次。每条来源可以在章节页底部看到它的简短说明。</p>
        <ol class="source-list">${entriesHTML || '<li class="source-item">还没有来源条目。</li>'}</ol>
      </section>

      <p class="home-progress">共 ${catalog.chapters} 章 · ${catalog.labs} 个实验 · ${catalog.quiz} 道综合题 · ${entries.length} 个去重来源 · <a href="#home">回到课程首页</a></p>
    </div>`;
  }

  FM.views = { sidebar, home, chapter: chapterView, quiz, glossary, sources, map, allSourceEntries, COURSE_NAME };
})();
