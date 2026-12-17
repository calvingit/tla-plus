/*
 * core.js — namespace + pure helpers shared by all course scripts.
 *
 * 这里没有构建/框架，也没有 ES module import：课程要能直接以 file:// 双击打开，
 * 所以全部脚本都通过 window.FM 这个唯一命名空间相接。
 */
(() => {
  'use strict';

  const FM = (window.FM = window.FM || {});
  if (!Array.isArray(FM.chapters)) FM.chapters = [];
  if (!Array.isArray(FM.quiz)) FM.quiz = [];
  // 每章把可测的纯逻辑注册到这里：mount 只渲染，逻辑不进 DOM。
  if (!FM.labKernels) FM.labKernels = {};

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, (character) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[character]));
  }

  function safeUrl(url) {
    const text = String(url || '');
    return /^https?:\/\//i.test(text) ? text : '#';
  }

  function inlineCode(value) {
    return esc(value).replace(/`([^`]+)`/g, (_, code) => `<code>${code}</code>`);
  }

  function isInteger(value) {
    return Number.isInteger(value);
  }

  function pad2(value) {
    return String(value).padStart(2, '0');
  }

  const MODE_LABEL = { quick: '直觉', engineer: '工程', expert: '深入' };
  const MODE_FULL = { quick: '先听懂', engineer: '项目里试一次', expert: '评估与引用' };
  const EVIDENCE_LABEL = {
    fact: '来源事实',
    research: '研究观察',
    experience: '工程经验',
    sim: '教学模拟'
  };

  /**
   * 六个阶段只是叙事分组，不代表能力等级：同一章里的方法可以互相交叉。
   * order 由章节数据的 order 决定，阶段只负责导航分组。
   */
  const PHASES = [
    { id: 1, title: '理解传统测试', note: '样例测试能证明什么，以及它覆盖到哪一层。' },
    { id: 2, title: '从测试样例到测试性质', note: '把「一组输入」换成「一条性质」，再让程序自己找反例。' },
    { id: 3, title: '从测试到形式化验证', note: '状态、交错、无限行为与数学证明：被验证的对象开始变化。' },
    { id: 4, title: '连接模型与真实实现', note: '模型与代码之间的那段距离，只能靠映射、轨迹和测试来量。' },
    { id: 5, title: 'AI 软件工程与长期维护', note: '实现者、验证者与需求同时漂移时，证据还能不能算数。' },
    { id: 6, title: '综合工程实践', note: '把方法组合成一份可以执行、可以复查的验证方案。' }
  ];

  const LAB_KIND_LABEL = { real: '真实执行', sim: '教学模拟' };

  function chaptersWithLab() {
    return FM.chapters.filter((chapter) => chapter.lab && typeof chapter.lab.mount === 'function');
  }

  /**
   * Progress counters shared by the header, sidebar, home and sources.
   * A prediction counts only when it is correct; "deep" means the reader has
   * opened that chapter's L3 at least once.
   */
  function stats(state) {
    const chapters = FM.chapters;
    const total = chapters.length;
    let correct = 0;
    let labs = 0;
    let deep = 0;
    for (const chapter of chapters) {
      if (state.predict[chapter.id] === chapter.predict.answer) correct += 1;
      if (state.labsDone.includes(chapter.id)) labs += 1;
      if (state.deep.includes(chapter.id)) deep += 1;
    }
    return {
      total,
      correct,
      labs,
      deep,
      labTotal: chaptersWithLab().length,
      quizTotal: FM.quiz.length,
      termTotal: FM.glossary ? FM.glossary.entries.length : 0
    };
  }

  /** 首页、页脚和导航里出现的数量都由数据算出来，避免文案与课程脱节。 */
  function catalog() {
    const sources = new Set();
    for (const chapter of FM.chapters) {
      for (const source of (chapter.sources || [])) if (source.url) sources.add(source.url);
    }
    return {
      chapters: FM.chapters.length,
      labs: chaptersWithLab().length,
      quiz: FM.quiz.length,
      phases: PHASES.length,
      terms: FM.glossary ? FM.glossary.entries.length : 0,
      sources: sources.size
    };
  }

  function phaseOf(chapter) {
    return PHASES.find((phase) => phase.id === chapter.phase) || PHASES[0];
  }

  FM.utils = { $, $$, esc, safeUrl, inlineCode, isInteger, pad2 };
  FM.labels = { modeLabel: MODE_LABEL, modeFull: MODE_FULL, evidence: EVIDENCE_LABEL, labKind: LAB_KIND_LABEL };
  FM.phases = PHASES;
  FM.stats = stats;
  FM.catalog = catalog;
  FM.phaseOf = phaseOf;
})();
