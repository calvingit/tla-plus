/*
 * components.js — the lightweight component layer.
 *
 * Every component is a plain function returning trusted HTML (strings). No
 * framework, no virtual DOM, no build step. The block renderers are registered
 * under BLOCK_RENDERERS so a new content block type needs one small function.
 */
(() => {
  'use strict';

  const FM = window.FM;
  const { esc, inlineCode, isInteger, pad2 } = FM.utils;
  const EVIDENCE_LABEL = FM.labels.evidence;
  const WARN_TONES = new Set(['warn', 'good', 'fact', 'research', 'experience', 'sim']);

  const BLOCK_RENDERERS = {
    p: (block) => `<p>${block.text || ''}</p>`,
    h: (block) => `<h3>${block.text || ''}</h3>`,
    lead: (block) => `<p class="lead">${block.text || ''}</p>`,
    list: (block) => {
      const tag = block.ordered ? 'ol' : 'ul';
      const items = Array.isArray(block.items) ? block.items : [];
      return `<${tag}>${items.map((item) => `<li>${item}</li>`).join('')}</${tag}>`;
    },
    callout: (block) => {
      const tone = block.tone || 'info';
      const toneClass = WARN_TONES.has(tone) ? ` tone-${tone}` : '';
      const label = block.label || EVIDENCE_LABEL[tone] || (tone === 'warn' ? '注意' : '');
      const labelHTML = label ? `<span class="evidence-tag">${esc(label)}</span>` : '';
      const titleHTML = block.title ? `<strong>${block.title}</strong>` : '';
      return `<aside class="callout${toneClass}"><div class="callout-title">${labelHTML}${titleHTML}</div><div>${block.text || ''}</div></aside>`;
    },
    code: (block) => {
      const caption = block.caption ? `<figcaption>${esc(block.caption)}</figcaption>` : '';
      return `<figure class="code-block"><div class="code-bar"><span>${esc(block.lang || 'code')}</span><button type="button" class="code-copy" data-copy-code aria-label="复制这段代码">复制</button></div><pre><code>${esc(block.code || '')}</code></pre>${caption}</figure>`;
    },
    table: (block) => {
      const head = Array.isArray(block.head) ? block.head : [];
      const rows = Array.isArray(block.rows) ? block.rows : [];
      const headHTML = head.length ? `<thead><tr>${head.map((cell) => `<th scope="col">${cell}</th>`).join('')}</tr></thead>` : '';
      const bodyHTML = `<tbody>${rows.map((row) => `<tr>${row.map((cell) => `<td>${cell}</td>`).join('')}</tr>`).join('')}</tbody>`;
      const caption = block.caption ? `<figcaption class="table-caption">${block.caption}</figcaption>` : '';
      return `<figure class="table-wrap"><table>${headHTML}${bodyHTML}</table>${caption}</figure>`;
    },
    quote: (block) => `<blockquote>${block.text || ''}${block.cite ? `<cite>${esc(block.cite)}</cite>` : ''}</blockquote>`,
    hr: () => '<hr>'
  };

  /** Render one block through the registry; unknown shapes fall back to a paragraph. */
  function renderBlock(block) {
    if (block == null) return '';
    if (typeof block === 'string') return `<p>${block}</p>`;
    if (typeof block !== 'object') return '';
    const renderer = BLOCK_RENDERERS[block.type];
    if (renderer) return renderer(block);
    return block.text ? `<p>${block.text}</p>` : '';
  }

  function blocks(list) {
    if (!Array.isArray(list)) return '';
    return list.map(renderBlock).join('\n');
  }

  function terms(items) {
    if (!Array.isArray(items) || !items.length) return '';
    return `<div class="terms"><p class="terms-title">术语卡 · 先记住这几个词</p><div class="terms-grid">${items.map((term) => {
      const name = typeof term === 'string' ? term : term.term;
      const def = typeof term === 'string' ? '' : term.def;
      // 词名链到维基或术语表；匹配不到词条时原样输出。
      const nameHTML = FM.glossary ? FM.glossary.cardLink(name || '', name) : (name || '');
      return `<div class="term-card"><strong>${nameHTML}</strong><p>${def || ''}</p></div>`;
    }).join('')}</div></div>`;
  }

  function sourceList(sources) {
    if (!Array.isArray(sources) || !sources.length) return '';
    return `<ol>${sources.map((source) => {
      const label = source.label || source.url || '来源';
      return `<li><a href="${esc(FM.utils.safeUrl(source.url))}" target="_blank" rel="noopener noreferrer">${label}</a>${source.note ? ` <span class="source-note">— ${source.note}</span>` : ''}</li>`;
    }).join('')}</ol>`;
  }

  /**
   * Prediction gate. It is rendered both at initial view render and when only
   * the prediction card needs to be refreshed after an answer change.
   */
  function predictionCard(chapter, state) {
    const selected = state.predict[chapter.id];
    const hasSelected = isInteger(selected);
    const skipped = state.skipPredict.includes(chapter.id);
    const correct = hasSelected && selected === chapter.predict.answer;
    const choices = chapter.predict.choices.map((choice, index) => {
      const chosen = selected === index;
      const stateClass = chosen ? (index === chapter.predict.answer ? ' is-correct' : ' is-wrong') : '';
      return `<button type="button" class="predict-choice${stateClass}" data-predict-choice="${index}" aria-pressed="${chosen}">
        <span class="choice-letter">${'ABCD'[index]}</span>
        <span>${choice}</span>
      </button>`;
    }).join('');

    const feedback = hasSelected
      ? `<div class="feedback ${correct ? 'good' : 'warm'}" role="status"><strong>${correct ? '判断正确。' : '值得再想一下。'}</strong><span class="why">${chapter.predict.why}</span></div>`
      : '';
    const skippedNote = !hasSelected && skipped ? `<div class="feedback warm" role="status"><strong>已跳过预测。</strong>你可以随时选一个答案再回来。</div>` : '';
    const hint = hasSelected
      ? '也可以改答案；已经开始的实验不会重置。'
      : skipped ? '你已经跳过预测，实验已解锁。' : '选一个答案后，下面的实验解锁。';
    const skipButton = !hasSelected && !skipped
      ? '<button type="button" class="link-btn" data-skip-predict>跳过预测，直接看实验</button>'
      : '';

    return `<section class="predict" id="predictCard" aria-labelledby="predict-heading">
      <div class="step-label">01 · 先猜一猜</div>
      <h2 id="predict-heading">${chapter.predict.question}</h2>
      <div class="predict-choices">${choices}</div>
      ${feedback}${skippedNote}
      <div class="predict-tools"><span>${hint}</span>${skipButton}</div>
    </section>`;
  }

  function labSection(chapter, state) {
    if (!chapter.lab) return '';
    const unlocked = isInteger(state.predict[chapter.id]) || state.skipPredict.includes(chapter.id);
    const done = state.labsDone.includes(chapter.id);
    return `<section class="lab-section" id="labSection" data-lab-section="${chapter.id}" aria-labelledby="lab-heading">
        <div class="step-label">02 · 动手试试</div>
        <div class="lab-title-row">
          <h2 id="lab-heading">${chapter.lab.name || '本章实验'}</h2>
          <span class="tag sim">教学模拟</span>
          <span class="lab-done-badge" data-lab-done-badge ${done ? '' : 'hidden'}>✓ 已探索</span>
        </div>
        <p class="lab-brief">${chapter.lab.brief || ''}</p>
        ${unlocked
          ? `<div class="lab-mount" id="labMount"></div><p class="lab-foot">所有运算都在此浏览器内进行；本页不调用 TLC、TLAPS、Apalache 或 Lean 内核。</p>`
          : `<div class="lab-locked"><strong>实验还锁着。</strong><p>先在上面选一个预测，再打开实验。答错也可以继续。</p></div>`}
      </section>`;
  }

  function boundarySection(chapter) {
    const boundary = chapter.boundary || {};
    const checked = Array.isArray(boundary.checked) ? boundary.checked : [];
    const unchecked = Array.isArray(boundary.unchecked) ? boundary.unchecked : [];
    return `<section class="boundary-section" id="boundary-section" aria-labelledby="boundary-heading">
        <div class="step-label">边界卡</div>
        <h2 id="boundary-heading">这个实验证明了什么，没证明什么</h2>
        <div class="boundary-grid">
          <div class="boundary-card checked"><h3>已检查</h3><ul>${checked.map((item) => `<li>${item}</li>`).join('')}</ul></div>
          <div class="boundary-card unchecked"><h3>未检查</h3><ul>${unchecked.map((item) => `<li>${item}</li>`).join('')}</ul></div>
        </div>
      </section>`;
  }

  function layerSection(chapter, layer, open) {
    const isL2 = layer === 'l2';
    const body = blocks(isL2 ? chapter.l2 : chapter.l3);
    return `<details class="layer-toggle" data-layer="${layer}" id="layer-${layer}"${open ? ' open' : ''}>
        <summary>
          <span class="layer-badge ${layer}">${layer.toUpperCase()}</span>
          <span class="layer-summary-main"><strong>${isL2 ? '工程线 · 把直觉变成可操作的验证' : '深水区 · 形式细节、出处与限制'}</strong><small>${isL2 ? '定义、假设、规约、反例边界' : '给评估、引用与想再走一步的人'}</small></span>
          <span class="layer-chevron" aria-hidden="true"></span>
        </summary>
        <div class="layer-content"><div class="blocks">${body}</div></div>
      </details>`;
  }

  /**
   * In-page table of contents. Buttons (not hash anchors) keep the hash router
   * untouched: #ch01 must stay the chapter view, not a section fragment.
   */
  function chapterToc(chapter) {
    const entries = [
      ['predictCard', '先猜一猜'],
      ['labSection', '动手试试'],
      ['layer-l1', '看懂原理']
    ];
    if (Array.isArray(chapter.l2) && chapter.l2.length) entries.push(['layer-l2', '工程线']);
    if (Array.isArray(chapter.l3) && chapter.l3.length) entries.push(['layer-l3', '深水区']);
    entries.push(['boundary-section', '边界卡'], ['chapter-sources', '来源']);
    return `<nav class="chapter-toc" aria-label="本章内容目录">
      <span class="toc-label">本页</span>
      ${entries.map(([id, label]) => `<button type="button" class="toc-link" data-scroll-to="${id}">${esc(label)}</button>`).join('')}
    </nav>`;
  }

  function chapterPager(previous, next) {
    return `<nav class="chapter-pager" aria-label="章节翻页">
        ${previous
          ? `<a class="pager-link prev" href="#${previous.id}"><small>上一章 · ${pad2(previous.order)}</small><strong>← ${esc(previous.nav)}</strong></a>`
          : '<a class="pager-link prev" href="#home"><small>回到</small><strong>← 课程首页</strong></a>'}
        ${next
          ? `<a class="pager-link next" href="#${next.id}"><small>下一章 · ${pad2(next.order)}</small><strong>${esc(next.nav)} →</strong></a>`
          : '<a class="pager-link next" href="#quiz"><small>下一站</small><strong>综合理解检验 →</strong></a>'}
      </nav>`;
  }

  function bar(value, total) {
    const percent = total ? Math.round((value / total) * 100) : 0;
    return `<span class="progress-track" aria-hidden="true"><i style="width:${percent}%"></i></span>`;
  }

  FM.components = {
    blocks,
    terms,
    sourceList,
    predictionCard,
    labSection,
    boundarySection,
    layerSection,
    chapterToc,
    chapterPager,
    bar
  };
})();
