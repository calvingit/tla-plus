/*
 * tutor/answer.js — 回忆题的判分原语。
 *
 * 四选一改成「填空 / 排序 / 二选一」，最大的代价是判分：一道填空题的正确答案
 * 可能被写成 27、27 组、二十七、２７。这里把「什么算答对」写成显式规则，
 * 而不是在渲染层散落一堆字符串比较。
 *
 * 三种题型：
 *   fill   多空填空。每空给一组可接受写法 + 一个归一化器。
 *   order  排序。给定项目与正确顺序，比较序列。
 *   pick   二选一（机器判），可附一段「说明理由」（给导师看，不判分）。
 *
 * 判分只回答「对不对」，不解释为什么——解释在题目的 why 与提示阶梯里。
 */
(() => {
  'use strict';

  const FM = (window.FM = window.FM || {});
  const tutor = (FM.tutor = FM.tutor || {});

  const CN_DIGITS = { 零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
  const CN_UNITS = { 十: 10, 百: 100 };

  /** 把全角字符与各种空白收拾成半角。 */
  function toHalfWidth(text) {
    return String(text == null ? '' : text)
      .replace(/[\uFF01-\uFF5E]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
      .replace(/[\u3000\u00A0]/g, ' ');
  }

  /**
   * 中文数字转阿拉伯数字，支持 0–999（课程里出现的最大数是 200 次采样、125 组）。
   * 认不出来就返回 null，交给调用方决定怎么处理。
   */
  function parseChineseNumber(text) {
    const source = String(text || '');
    if (!source) return null;
    if (/^[零〇一二两三四五六七八九十百]+$/.test(source)) {
      let total = 0;
      let current = 0;
      for (const ch of source) {
        if (CN_DIGITS[ch] != null) {
          current = CN_DIGITS[ch];
        } else if (CN_UNITS[ch] != null) {
          const unit = CN_UNITS[ch];
          if (unit === 10 && current === 0) current = 1;
          total += current * unit;
          current = 0;
        } else {
          return null;
        }
      }
      return total + current;
    }
    return null;
  }

  /**
   * 数字归一化：抽出第一个整数，容忍「27 组」「约 27」「27组」这类写法。
   * 不认小数与分数——课程里的答案都是整数计数。
   *
   * 负号必须认真处理。数学减号 U+2212（−）、全角减号与中文「负」都要折算成 -，
   * 否则「−2」会被剥成正数 2，和正确答案 2 撞在一起 —— 那是静默错判：
   * 答错的被判对，而且没有任何提示。课程里确有负数答案（decrementInt(3,5) = -2）。
   */
  function normalizeNumber(value) {
    const raw = String(value == null ? '' : value);
    // 先把各种负号写法统一成 ASCII 减号，再做后续归一。
    const unified = toHalfWidth(raw)
      .replace(/[\u2212\u2013\u2014\uFE63\uFF0D]/g, '-')
      .replace(/负/g, '-')
      .replace(/\s+/g, '');
    if (!unified) return null;

    // 中文数字要单独处理，避免「负二」里的「二」被当成正数。
    const negative = unified.indexOf('-') >= 0;
    const chinese = /[零〇一二两三四五六七八九十百]+/.exec(unified);
    const digits = /-?\d+/.exec(unified);

    if (digits) return String(Number(digits[0]));
    if (chinese) {
      const parsed = parseChineseNumber(chinese[0]);
      if (parsed == null) return null;
      return String(negative ? -parsed : parsed);
    }
    return null;
  }

  /** 文本归一化：全角转半角、去空白、去首尾标点、统一小写。 */
  function normalizeText(value) {
    const half = toHalfWidth(value).toLowerCase();
    const stripped = half
      .replace(/\s+/g, '')
      .replace(/^[.,;:!?'"()\[\]{}]+/, '')
      .replace(/[.,;:!?'"()\[\]{}。，、；：！？「」『』（）【】]+$/, '');
    return stripped;
  }

  const NORMALIZERS = {
    number: normalizeNumber,
    text: normalizeText,
    exact: (value) => String(value == null ? '' : value).trim()
  };

  /**
   * 判一个空。
   * blank: { accept: ['27', '27 组'], normalize: 'number' }
   * 返回 { ok, normal } —— normal 是归一化后的作答，便于记录「当时写了什么」。
   */
  function checkBlank(blank, response) {
    const spec = blank || {};
    const normalizer = NORMALIZERS[spec.normalize] || NORMALIZERS.text;
    const normal = normalizer(response);
    const accepted = (Array.isArray(spec.accept) ? spec.accept : [])
      .map((item) => normalizer(item))
      .filter((item) => item != null && item !== '');
    if (normal == null || normal === '') return { ok: false, normal: normal || '' };
    if (!accepted.length) return { ok: false, normal };
    return { ok: accepted.indexOf(normal) >= 0, normal };
  }

  /**
   * 统一判分入口。所有路径（练习、诊断、终评）都走这里，
   * 免得「练习按一种规则、终评按另一种规则」。
   *
   * response 的形态按题型：
   *   fill  → 字符串数组，顺序对应 blanks
   *   order → 下标数组（response[i] 是第 i 个位置放的原始项目下标）
   *   pick  → 下标数字
   *   choice（旧四选一）→ 下标数字
   */
  function checkResponse(question, response) {
    if (!question) return { ok: false, detail: '题目不存在', parts: [] };
    const mode = modeOf(question);

    if (mode === 'fill') {
      const blanks = Array.isArray(question.blanks) ? question.blanks : [];
      const given = Array.isArray(response) ? response : [];
      const parts = blanks.map((blank, index) => checkBlank(blank, given[index]));
      const ok = parts.length > 0 && parts.every((part) => part.ok);
      const wrong = parts.filter((part) => !part.ok).length;
      return {
        ok,
        parts,
        detail: ok ? '全部填对' : (wrong ? wrong + ' 个空不对' : '没有作答')
      };
    }

    if (mode === 'order') {
      const expected = Array.isArray(question.order) ? question.order : [];
      const given = Array.isArray(response) ? response : [];
      const ok = given.length === expected.length && expected.every((value, index) => given[index] === value);
      // 不报「第几个位置错了」：那等于把答案逐位透露出去。
      return { ok, parts: [], detail: ok ? '顺序正确' : '顺序不对' };
    }

    // pick 与旧的四选一：比下标。
    const ok = Number(response) === Number(question.answer);
    return { ok, parts: [], detail: ok ? '选对了' : '选错了' };
  }

  /** 题型归一：老题没有 mode，但有 choices + answer，按 choice 处理。 */
  function modeOf(question) {
    if (!question) return 'choice';
    if (question.mode === 'fill' || question.mode === 'order' || question.mode === 'pick') return question.mode;
    return 'choice';
  }

  /** 这道题能不能被机器判分（produce 不能）。 */
  function isMachineGradable(question) {
    const type = question && question.type;
    if (type === 'produce') return false;
    const mode = modeOf(question);
    if (mode === 'fill') return Array.isArray(question.blanks) && question.blanks.length > 0;
    if (mode === 'order') return Array.isArray(question.order) && question.order.length > 1;
    return Number.isInteger(question.answer);
  }

  /** 一道题有几个「位置」需要作答——用于判断是否漏答。 */
  function slotCount(question) {
    const mode = modeOf(question);
    if (mode === 'fill') return (question.blanks || []).length;
    if (mode === 'order') return (question.items || []).length;
    return 1;
  }

  tutor.modeOf = modeOf;
  tutor.checkBlank = checkBlank;
  tutor.checkResponse = checkResponse;
  tutor.isMachineGradable = isMachineGradable;
  tutor.slotCount = slotCount;
  tutor.normalizeNumber = normalizeNumber;
  tutor.normalizeText = normalizeText;
})();
