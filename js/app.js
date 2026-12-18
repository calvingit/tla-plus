/*
 * app.js — state, routing, event wiring and the lab lifecycle.
 *
 * Rendering lives in views.js / components.js. This file owns the small amount
 * of mutable state: localStorage progress, the current view, and the cleanup
 * function of the currently mounted lab.
 *
 * 进度存储仍是 'fm-layered-v2'：章节 id 没有变，旧记录可以继续用；新章节因为
 * 没有记录，默认就是未完成。分母由 js/core.js 的 stats() 按当前章节数计算。
 */
(() => {
  'use strict';

  const FM = window.FM;
  const { $, $$, isInteger } = FM.utils;
  const C = FM.components;
  const chapters = Array.isArray(FM.chapters) ? FM.chapters : [];
  const COURSE_NAME = '软件正确性：从测试到形式化验证';

  chapters.sort((a, b) => a.order - b.order);
  FM.byId = new Map(chapters.map((chapter) => [chapter.id, chapter]));

  const STATIC_VIEWS = ['home', 'map', 'quiz', 'glossary', 'sources', 'tutor'];
  const validViews = new Set([...STATIC_VIEWS, ...chapters.map((chapter) => chapter.id)]);
  const STORE_KEY = 'fm-layered-v2';
  const MODE_FULL = FM.labels.modeFull;

  function defaultState() {
    return {
      v: 2,
      route: 'home',
      mode: 'quick',
      predict: {},
      skipPredict: [],
      labsDone: [],
      deep: [],
      quiz: {},
      last: 'home'
    };
  }

  function sanitizeState(raw) {
    const state = defaultState();
    if (!raw || typeof raw !== 'object') return state;

    if (['quick', 'engineer', 'expert'].includes(raw.mode)) state.mode = raw.mode;
    if (validViews.has(raw.route)) state.route = raw.route;
    if (validViews.has(raw.last)) state.last = raw.last;

    if (raw.predict && typeof raw.predict === 'object' && !Array.isArray(raw.predict)) {
      for (const chapter of chapters) {
        const answer = raw.predict[chapter.id];
        if (isInteger(answer) && answer >= 0 && answer < (chapter.predict ? chapter.predict.choices.length : 0)) {
          state.predict[chapter.id] = answer;
        }
      }
    }

    if (Array.isArray(raw.skipPredict)) state.skipPredict = [...new Set(raw.skipPredict.filter((id) => FM.byId.has(id)))];
    if (Array.isArray(raw.labsDone)) state.labsDone = [...new Set(raw.labsDone.filter((id) => FM.byId.has(id)))];
    if (Array.isArray(raw.deep)) state.deep = [...new Set(raw.deep.filter((id) => FM.byId.has(id)))];

    if (raw.quiz && typeof raw.quiz === 'object' && !Array.isArray(raw.quiz)) {
      for (const question of FM.quiz) {
        const answer = raw.quiz[question.id];
        if (isInteger(answer) && answer >= 0 && answer < question.options.length) state.quiz[question.id] = answer;
      }
    }
    return state;
  }

  function loadState() {
    try {
      const raw = window.localStorage.getItem(STORE_KEY);
      if (!raw) return defaultState();
      return sanitizeState(JSON.parse(raw));
    } catch (error) {
      return defaultState();
    }
  }

  let state = loadState();
  let activeView = null;
  let activeCleanup = null;

  function saveState() {
    try { window.localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (error) { /* file:// private mode */ }
  }

  function hashView() {
    let raw = '';
    try { raw = decodeURIComponent((window.location.hash || '').replace(/^#/, '')).trim(); } catch (error) { raw = ''; }
    return validViews.has(raw) ? raw : null;
  }

  function go(view) {
    if (!validViews.has(view)) view = 'home';
    if (window.location.hash === `#${view}`) {
      showView(view);
    } else {
      window.location.hash = view;
    }
  }

  function announce(message) {
    const node = document.getElementById('announcer');
    if (!node) return;
    node.textContent = '';
    window.setTimeout(() => { node.textContent = message; }, 30);
  }

  function prefersReducedMotion() {
    return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function updateChrome() {
    const totals = FM.stats(state);
    const progress = $('#headerProgress');
    if (progress) {
      progress.innerHTML = `<span>预测 <b>${totals.correct}</b>/${totals.total}</span><span class="hp-sep">·</span><span>实验 <b>${totals.labs}</b>/${totals.labTotal}</span><span class="hp-sep">·</span><span>深入 <b>${totals.deep}</b>/${totals.total}</span>`;
      progress.setAttribute('aria-label', `学习进度：预测答对 ${totals.correct} / ${totals.total}，实验完成 ${totals.labs} / ${totals.labTotal}，深水区已打开 ${totals.deep} / ${totals.total}`);
    }
    $$('.mode-btn').forEach((button) => {
      button.setAttribute('aria-pressed', String(button.dataset.setMode === state.mode));
    });
    document.body.dataset.mode = state.mode;

    const root = document.getElementById('sidebarNav');
    if (root) root.innerHTML = FM.views.sidebar(state, activeView);
  }

  function cleanupActive() {
    if (typeof activeCleanup === 'function') {
      try { activeCleanup(); } catch (error) { console.error(error); }
    }
    activeCleanup = null;
  }

  function titleFor(view) {
    if (view === 'home') return COURSE_NAME;
    if (view === 'map') return `方法地图 · ${COURSE_NAME}`;
    if (view === 'quiz') return `综合理解检验 · ${COURSE_NAME}`;
    if (view === 'glossary') return `关键术语表 · ${COURSE_NAME}`;
    if (view === 'sources') return `边界、证据与来源 · ${COURSE_NAME}`;
    if (view === 'tutor') return `导师模式 · ${COURSE_NAME}`;
    const chapter = FM.byId.get(view);
    return chapter ? `${chapter.title} · ${COURSE_NAME}` : COURSE_NAME;
  }

  function showView(view, options = {}) {
    if (!validViews.has(view)) view = 'home';
    cleanupActive();
    activeView = view;
    state.route = view;
    if (FM.byId.has(view)) state.last = view;
    saveState();

    const container = document.getElementById('view');
    if (view === 'home') {
      container.innerHTML = FM.views.home(state);
    } else if (view === 'map') {
      container.innerHTML = FM.views.map();
    } else if (view === 'quiz') {
      container.innerHTML = FM.views.quiz(state);
    } else if (view === 'glossary') {
      container.innerHTML = FM.views.glossary();
    } else if (view === 'sources') {
      container.innerHTML = FM.views.sources();
    } else if (view === 'tutor') {
      // 导师层自带状态与事件，挂在独立容器里，不进阅读模式的进度与渲染管线。
      container.innerHTML = '';
      const mountTutor = FM.tutor && FM.tutor.view ? FM.tutor.view.mount : null;
      if (mountTutor) activeCleanup = mountTutor(container);
      else container.innerHTML = '<div class="chapter"><p>导师模块未加载。</p></div>';
      updateChrome();
      document.title = titleFor(view);
      if (!options.preserveScroll) window.scrollTo(0, 0);
      if (!options.silent) {
        announce(document.title);
        const mainNode = document.getElementById('main-content');
        if (mainNode) mainNode.focus({ preventScroll: true });
      }
      return;
    } else {
      const chapter = FM.byId.get(view);
      // 正文里的术语在这里统一加标注；linkChapter 返回副本，不改动原始数据。
      const linked = chapter && FM.glossary ? FM.glossary.linkChapter(chapter) : chapter;
      container.innerHTML = FM.views.chapter(linked, state);
      afterChapter(chapter);
    }

    document.title = titleFor(view);
    updateChrome();
    if (!options.preserveScroll) window.scrollTo(0, 0);
    if (!options.silent) {
      announce(document.title);
      const main = document.getElementById('main-content');
      if (main) main.focus({ preventScroll: true });
    }
  }

  function mountLab(chapter) {
    const mount = document.getElementById('labMount');
    if (!mount || !chapter.lab || typeof chapter.lab.mount !== 'function') return;

    const cleanupFns = [];
    let cleaned = false;

    const api = {
      complete() {
        if (!state.labsDone.includes(chapter.id)) {
          state.labsDone.push(chapter.id);
          saveState();
          updateChrome();
        }
        const badge = document.querySelector('[data-lab-done-badge]');
        if (badge) badge.hidden = false;
        api.announce('实验已完成。');
      },
      isDone() { return state.labsDone.includes(chapter.id); },
      announce(message) { announce(String(message || '')); },
      prefersReducedMotion() { return prefersReducedMotion(); },
      onCleanup(fn) { if (typeof fn === 'function') cleanupFns.push(fn); }
    };

    try {
      const maybeCleanup = chapter.lab.mount(mount, api);
      if (typeof maybeCleanup === 'function') cleanupFns.push(maybeCleanup);
      activeCleanup = () => {
        if (cleaned) return;
        cleaned = true;
        for (const fn of cleanupFns.slice().reverse()) {
          try { fn(); } catch (error) { console.error(error); }
        }
      };
    } catch (error) {
      console.error('Lab failed to mount:', error);
      mount.innerHTML = `<div class="feedback bad" role="alert"><strong>实验加载失败</strong>请刷新页面重试；如果仍失败，可先读下面的原理与边界卡。</div>`;
    }
  }

  function markDeep(chapterId) {
    if (!FM.byId.has(chapterId) || state.deep.includes(chapterId)) return;
    state.deep.push(chapterId);
    saveState();
    updateChrome();
  }

  function afterChapter(chapter) {
    const details = $$('#view details.layer-toggle');
    details.forEach((detail) => {
      detail.addEventListener('toggle', () => {
        if (detail.dataset.layer === 'l3' && detail.open) markDeep(chapter.id);
      });
      if (detail.open && detail.dataset.layer === 'l3') markDeep(chapter.id);
    });

    const select = document.getElementById('mobileChapterSelect');
    if (select) {
      select.addEventListener('change', () => go(select.value));
    }

    if (isInteger(state.predict[chapter.id]) || state.skipPredict.includes(chapter.id)) {
      mountLab(chapter);
    }
  }

  function setMode(mode, options = {}) {
    if (!['quick', 'engineer', 'expert'].includes(mode)) return;
    state.mode = mode;
    saveState();
    updateChrome();

    if (activeView === 'home' && !options.leavingHome) {
      showView('home', { preserveScroll: true, silent: true });
    } else if (FM.byId.has(activeView)) {
      const l2 = document.getElementById('layer-l2');
      const l3 = document.getElementById('layer-l3');
      if (l2) l2.open = (mode === 'engineer' || mode === 'expert');
      if (l3) l3.open = (mode === 'expert');
      if (l3 && l3.open) markDeep(activeView);
      announce(`学习路线：${MODE_FULL[mode]}。只改变默认展开，随时可手动展开其他层级。`);
    } else {
      announce(`学习路线：${MODE_FULL[mode]}。`);
    }
  }

  function resetProgress() {
    if (!window.confirm('清除本浏览器中的全部学习进度（预测、实验完成、深水区和测验答案）？')) return;
    try { window.localStorage.removeItem(STORE_KEY); } catch (error) { /* noop */ }
    state = defaultState();
    saveState();
    go('home');
    updateChrome();
  }

  async function copyText(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (error) { /* fall through to the textarea fallback */ }
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.left = '-9999px';
    document.body.appendChild(area);
    area.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (error) { ok = false; }
    area.remove();
    return ok;
  }

  /* ------------------------------------------------------------------------
     Events
     ------------------------------------------------------------------------ */

  document.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;

    const scrollButton = target.closest('[data-scroll-to]');
    if (scrollButton) {
      const node = document.getElementById(scrollButton.dataset.scrollTo);
      if (node) node.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
      return;
    }

    const copyButton = target.closest('[data-copy-code]');
    if (copyButton) {
      const codeBlock = copyButton.closest('.code-block');
      const code = codeBlock ? codeBlock.querySelector('pre code') : null;
      if (!code) return;
      copyText(code.textContent || '').then((ok) => {
        if (!copyButton.isConnected) return;
        copyButton.textContent = ok ? '已复制' : '复制失败';
        copyButton.setAttribute('aria-label', ok ? '已复制' : '复制失败');
        announce(ok ? '代码已复制。' : '复制失败，请手动选择代码。');
        window.setTimeout(() => {
          if (!copyButton.isConnected) return;
          copyButton.textContent = '复制';
          copyButton.setAttribute('aria-label', '复制这段代码');
        }, 1600);
      });
      return;
    }

    const copyTextButton = target.closest('[data-copy-text]');
    if (copyTextButton) {
      const source = document.getElementById(copyTextButton.dataset.copyText);
      const text = source ? (source.dataset.copyValue || source.textContent || '') : '';
      copyText(text).then((ok) => {
        if (!copyTextButton.isConnected) return;
        const original = copyTextButton.dataset.label || copyTextButton.textContent;
        copyTextButton.dataset.label = original;
        copyTextButton.textContent = ok ? '已复制' : '复制失败';
        announce(ok ? '已复制到剪贴板。' : '复制失败，请手动选择文本。');
        window.setTimeout(() => {
          if (!copyTextButton.isConnected) return;
          copyTextButton.textContent = original;
        }, 1600);
      });
      return;
    }

    const modeButton = target.closest('[data-set-mode]');
    if (modeButton) {
      setMode(modeButton.dataset.setMode, { leavingHome: Boolean(modeButton.dataset.go) });
      if (modeButton.dataset.go) go(modeButton.dataset.go);
      return;
    }

    const predictionButton = target.closest('[data-predict-choice]');
    if (predictionButton && FM.byId.has(activeView)) {
      const chapter = FM.byId.get(activeView);
      const choice = Number(predictionButton.dataset.predictChoice);
      if (isInteger(choice) && choice >= 0 && choice < chapter.predict.choices.length) {
        const hadLab = Boolean(document.getElementById('labMount'));
        state.predict[chapter.id] = choice;
        state.skipPredict = state.skipPredict.filter((id) => id !== chapter.id);
        saveState();

        if (hadLab) {
          // 轻量局部更新：只替换预测卡，不重新挂载正在进行的实验。
          // 卡片里的「为什么」同样带术语标注，与整页渲染保持一致。
          const card = document.getElementById('predictCard');
          const cardSource = FM.glossary ? FM.glossary.linkChapter(chapter) : chapter;
          if (card) card.outerHTML = C.predictionCard(cardSource, state);
          updateChrome();
        } else {
          showView(activeView, { preserveScroll: true, silent: true });
        }
        const chosen = document.querySelector(`.predict-choice[data-predict-choice="${choice}"]`);
        if (chosen) chosen.focus({ preventScroll: true });
      }
      return;
    }

    const skipButton = target.closest('[data-skip-predict]');
    if (skipButton && FM.byId.has(activeView)) {
      const id = activeView;
      if (!state.skipPredict.includes(id)) state.skipPredict.push(id);
      saveState();
      showView(id, { preserveScroll: true, silent: true });
      const firstLabControl = document.querySelector('#labMount button, #labMount input, #labMount select');
      if (firstLabControl) firstLabControl.focus({ preventScroll: true });
      return;
    }

    const redoButton = target.closest('[data-quiz-redo]');
    if (redoButton) {
      delete state.quiz[redoButton.dataset.quizRedo];
      saveState();
      showView('quiz', { preserveScroll: true, silent: true });
      return;
    }

    const resetQuiz = target.closest('[data-quiz-reset]');
    if (resetQuiz) {
      if (!window.confirm('清除综合测验的全部答案？')) return;
      state.quiz = {};
      saveState();
      showView('quiz', { preserveScroll: true, silent: true });
      return;
    }

    if (target.closest('[data-reset-progress]')) resetProgress();
  });

  document.addEventListener('change', (event) => {
    const target = event.target;
    if (!(target instanceof HTMLInputElement)) return;
    if (!target.matches('input[type="radio"][data-quiz-id]')) return;
    const quizId = target.dataset.quizId;
    if (!quizId) return;
    state.quiz[quizId] = Number(target.value);
    saveState();
    showView('quiz', { preserveScroll: true, silent: true });
  });

  window.addEventListener('hashchange', () => {
    showView(hashView() || 'home');
  });

  window.addEventListener('storage', (event) => {
    if (event.key !== STORE_KEY) return;
    state = loadState();
    showView(activeView || 'home', { preserveScroll: true, silent: true });
  });

  const initial = hashView() || (validViews.has(state.route) ? state.route : 'home');
  showView(initial, { silent: true });
})();
