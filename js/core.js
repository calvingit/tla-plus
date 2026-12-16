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
    return esc(value).replace(/`([^`]+)`/g, (_, code) => `<code>$1</code>`);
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
    return { total, correct, labs, deep };
  }

  FM.utils = { $, $$, esc, safeUrl, inlineCode, isInteger, pad2 };
  FM.labels = { modeLabel: MODE_LABEL, modeFull: MODE_FULL, evidence: EVIDENCE_LABEL };
  FM.stats = stats;
})();
