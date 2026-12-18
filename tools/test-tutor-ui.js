#!/usr/bin/env node
/*
 * tools/test-tutor-ui.js — 导师模式的真实浏览器回归。
 *
 * 为什么要单独一套：`tools/test-tutor.js` 只加载 skills / session / questions，
 * 从不加载 view.js。于是「produce 题没有 hints、渲染时读 undefined.length、
 * 视图永久空白」这类缺陷能一路穿过 1851 项测试。这套脚本就是补那一段：
 * 用无头 Chrome 真的把界面点一遍，任何未捕获异常都算失败。
 *
 *   node tools/test-tutor-ui.js            # 全部场景
 *   node tools/test-tutor-ui.js m5         # 只跑某个场景
 *
 * 每个场景在全新的 profile 里跑，互不污染。
 */
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { connect } = require('./lib/ws.js');

const CHROME = process.platform === 'darwin'
  ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
  : '/usr/bin/google-chrome';

const ROOT = path.resolve(__dirname, '..');
const only = process.argv[2] || null;

function sleep(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }

async function waitForJson(url, attempts = 80) {
  for (let i = 0; i < attempts; i += 1) {
    try {
      const response = await fetch(url);
      if (response.ok) return await response.json();
    } catch (error) { /* 还没起来 */ }
    await sleep(150);
  }
  throw new Error('Chrome 调试端口未就绪');
}

/* ---------------------------------------------------------------------------
   一个场景 = 一段 page 里执行的 async 函数体，返回 { ok, detail }。
   所有场景都能用 helpers 里的 t（FM.tutor）与 sleep。
   --------------------------------------------------------------------------- */

const SCENARIOS = [
  {
    name: 'produce',
    title: 'M4 技能出题时渲染 produce 题（曾在此崩溃并永久锁死视图）',
    body: `
      // 把全部技能推到 M4（recall + challenge 全对，不碰 produce）
      // 只把一个技能推到 M4，其余留在 M0：全都推满会直接进终评，就没有「出题」按钮了。
      const skills = {};
      let st = t.emptySkill();
      for (const q of t.questionsOf('ch01.scope')) {
        if (q.type !== 'produce') st = t.applyCheck(st, { q: q.id, type: q.type, ok: true, hint: false, at: 1 });
      }
      skills['ch01.scope'] = st;
      save({ v: 1, target: 4, skills: skills, misconceptions: {}, diagDone: true, diagIndex: 6,
             focus: 'ch01.scope', activeQuestion: null, revealed: 0, placedAt: 1 });
      mount();
      const next = document.querySelector('[data-tutor-next]');
      if (!next) return { ok: false, detail: '找不到「出题」按钮' };
      next.click();
      await sleep(60);

      const answer = document.querySelector('[data-tutor-answer]');
      const grade = document.querySelector('[data-tutor-grade="pass"]');
      if (!answer || !grade) return { ok: false, detail: 'produce 题没渲染出产出框或判分按钮' };
      if (!document.querySelector('.chapter-title')) return { ok: false, detail: '页面标题消失' };
      return { ok: true, detail: '产出框与判分按钮都在' };
    `
  },
  {
    name: 'produce-lock',
    title: '卡在 produce 题的历史状态能自动恢复（不再永久空白）',
    body: `
      // 直接构造「activeQuestion 指向 produce 题」的状态，模拟旧版本崩过之后留下的存储
      const skills = {};
      for (const sk of t.skills) {
        let st = t.emptySkill();
        for (const q of t.questionsOf(sk.id)) {
          if (q.type !== 'produce') st = t.applyCheck(st, { q: q.id, type: q.type, ok: true, hint: false, at: 1 });
        }
        skills[sk.id] = st;
      }
      const produce = t.questionsOf('ch01.scope').find((q) => q.type === 'produce');
      save({ v: 1, target: 4, skills: skills, misconceptions: {}, diagDone: true, diagIndex: 6,
             focus: 'ch01.scope', activeQuestion: produce.id, revealed: 0, placedAt: 1 });
      mount();
      if (!document.querySelector('.chapter-title')) return { ok: false, detail: '视图空白' };
      if (!document.querySelector('[data-tutor-answer]')) return { ok: false, detail: 'produce 题框没出来' };
      return { ok: true, detail: '恢复后能正常渲染' };
    `
  },
  {
    name: 'review',
    title: '复习队列点「现在复习」不崩（M4 技能会抽到 produce 题）',
    body: `
      const skills = {};
      for (const sk of t.skills) {
        let st = t.emptySkill();
        for (const q of t.questionsOf(sk.id)) {
          if (q.type !== 'produce') st = t.applyCheck(st, { q: q.id, type: q.type, ok: true, hint: false, at: 1 });
        }
        st.next = 1;
        skills[sk.id] = st;
      }
      save({ v: 1, target: 4, skills: skills, misconceptions: {}, diagDone: true, diagIndex: 6,
             focus: null, activeQuestion: null, revealed: 0, placedAt: 1 });
      mount();
      const btn = document.querySelector('[data-tutor-review]');
      if (!btn) return { ok: false, detail: '复习队列为空（应已到期）' };
      btn.click();
      await sleep(60);
      if (!document.querySelector('.chapter-title')) return { ok: false, detail: '点复习后视图空白' };
      return { ok: true, detail: '复习题正常渲染' };
    `
  },
  {
    name: 'm5',
    title: '目标改成 M5 后能真正走到 M5（不再死循环）',
    body: `
      // 先把每个技能都答满，包含 produce 与对抗题
      const skills = {};
      for (const sk of t.skills) {
        let st = t.emptySkill();
        for (const q of t.questionsOf(sk.id)) {
          const type = (q.adversarial === true && q.type !== 'produce') ? 'adversarial' : q.type;
          st = t.applyCheck(st, { q: q.id, type: type, ok: true, hint: false, at: 1 });
        }
        skills[sk.id] = st;
      }
      const levels = Object.values(skills).map((s) => s.level);
      const reached5 = levels.filter((l) => l >= 5).length;
      if (reached5 !== t.skills.length) {
        return { ok: false, detail: '满答后达到 M5 的技能只有 ' + reached5 + '/' + t.skills.length };
      }
      save({ v: 1, target: 5, skills: skills, misconceptions: {}, diagDone: true, diagIndex: 6,
             focus: null, activeQuestion: null, revealed: 0, placedAt: 1 });
      mount();
      if (!document.querySelector('#tutor-final-heading')) {
        return { ok: false, detail: '全部 M5 达标后终评仍未出现' };
      }
      return { ok: true, detail: '全部 M5 且终评已开放' };
    `
  },
  {
    name: 'diagnostic-reload',
    title: '诊断中途刷新不丢已答证据',
    body: `
      localStorage.removeItem('fm-tutor-v1');
      mount();
      const seq = FM.tutor.view.diagnosticSequence();

      // 按题型作答：诊断现在会抽到填空/排序/二选一，不能再假定是四选一。
      async function answerDiagnostic() {
        const st = JSON.parse(localStorage.getItem('fm-tutor-v1') || '{}');
        const q = seq[st.diagIndex || 0];
        if (!q) return false;
        const mode = t.modeOf(q);
        if (mode === 'fill') {
          const inputs = [...document.querySelectorAll('[data-tutor-diag-blank]')];
          if (!inputs.length) return false;
          inputs.forEach((input, i) => { input.value = q.blanks[i].accept[0]; });
          document.querySelector('[data-tutor-submit-fill]').click();
        } else if (mode === 'order') {
          for (const index of q.order) {
            const btn = document.querySelector('[data-tutor-order-add="' + index + '"]');
            if (btn) btn.click();
            await sleep(15);
          }
          document.querySelector('[data-tutor-submit-order]').click();
        } else {
          const pick = mode === 'pick'
            ? document.querySelector('[data-tutor-diag-pick="' + q.answer + '"]')
            : document.querySelectorAll('[data-tutor-diag-pick]')[q.answer];
          if (!pick) return false;
          pick.click();
        }
        await sleep(40);
        return true;
      }

      for (let i = 0; i < 3; i++) {
        if (!(await answerDiagnostic())) return { ok: false, detail: '第 ' + (i + 1) + ' 题无法作答' };
      }
      mount();
      for (let i = 0; i < 3; i++) {
        if (!(await answerDiagnostic())) return { ok: false, detail: '刷新后第 ' + (i + 4) + ' 题无法作答' };
      }
      const after = JSON.parse(localStorage.getItem('fm-tutor-v1'));
      const placed = Object.entries(after.skills || {}).filter(([, v]) => v.level > 0);
      if (placed.length !== 6) {
        return { ok: false, detail: '刷新后只有 ' + placed.length + ' 个技能拿到等级，应为 6' };
      }
      return { ok: true, detail: '6 道诊断全部计入排位' };
    `
  },
  {
    name: 'import-roundtrip',
    title: '导出 → 清空 → 导入，进度与复习队列都要回来',
    body: `
      localStorage.removeItem('fm-tutor-v1');
      const skills = {};
      for (const id of ['ch01.scope', 'ch02.state']) {
        let st = t.emptySkill();
        for (const q of t.questionsOf(id).slice(0, 3)) {
          const type = (q.adversarial === true && q.type !== 'produce') ? 'adversarial' : q.type;
          st = t.applyCheck(st, { q: q.id, type: type, ok: true, hint: false, at: 1 });
        }
        skills[id] = st;
      }
      save({ v: 1, target: 4, skills: skills, misconceptions: { 'ch02.state': '把状态当成库存一个字段' },
             diagDone: true, diagIndex: 6, focus: null, activeQuestion: null, revealed: 0, placedAt: 1 });
      mount();

      const out = document.querySelector('[data-tutor-state-out]');
      if (!out) return { ok: false, detail: '导出框缺失' };
      const text = out.value;
      if (!/^E: /m.test(text)) return { ok: false, detail: '导出里没有证据行 E:' };

      // 清空后导入
      localStorage.removeItem('fm-tutor-v1');
      mount();
      const input = document.querySelector('[data-tutor-state-in]');
      input.value = text;
      document.querySelector('[data-tutor-import]').click();
      await sleep(80);

      const reloaded = JSON.parse(localStorage.getItem('fm-tutor-v1'));
      const level = reloaded.skills['ch01.scope'] ? reloaded.skills['ch01.scope'].level : 0;
      const checks = reloaded.skills['ch01.scope'] ? reloaded.skills['ch01.scope'].checks.length : 0;
      if (level < 3) return { ok: false, detail: '导入后等级只剩 M' + level };
      if (checks < 1) return { ok: false, detail: '导入后逐题证据为空，复习队列会失效' };
      const due = FM.tutor.dueList(reloaded, 1e15);
      if (!due.length) return { ok: false, detail: '导入后进度进不了复习队列' };
      return { ok: true, detail: '等级 M' + level + '、证据 ' + checks + ' 条、复习队列 ' + due.length + ' 项' };
    `
  },
  {
    name: 'm5-roundtrip',
    title: 'M5 状态导出再导入后等级仍站得住（证据类型要能重建）',
    body: `
      localStorage.removeItem('fm-tutor-v1');
      let st = t.emptySkill();
      for (const q of t.questionsOf('ch01.scope')) {
        const type = (q.adversarial === true && q.type !== 'produce') ? 'adversarial' : q.type;
        st = t.applyCheck(st, { q: q.id, type: type, ok: true, hint: false, at: 1 });
      }
      if (st.level !== 5) return { ok: false, detail: '前置失败：答满后只有 M' + st.level };
      const text = t.encodeState({ v: 1, target: 4, skills: { 'ch01.scope': st }, misconceptions: {} }, {});

      save({ v: 1, target: 4, skills: {}, misconceptions: {}, diagDone: true, diagIndex: 6,
             focus: null, activeQuestion: null, revealed: 0, placedAt: 1 });
      mount();
      document.querySelector('[data-tutor-state-in]').value = text;
      document.querySelector('[data-tutor-import]').click();
      await sleep(80);

      const after = JSON.parse(localStorage.getItem('fm-tutor-v1'));
      const skill = after.skills['ch01.scope'];
      if (!skill) return { ok: false, detail: '导入后该技能丢失' };
      if (skill.level !== 5) return { ok: false, detail: '导入后等级变成 M' + skill.level };
      const earned = t.earnedLevel(skill);
      if (earned !== 5) {
        return { ok: false, detail: '等级写着 M5 但证据只支持 M' + earned + '（类型：' + [...new Set(skill.checks.map((c) => c.type))].join(',') + '）' };
      }
      return { ok: true, detail: 'M5 往返后证据仍支持 M5' };
    `
  },
  {
    name: 'hint-bypass',
    title: '看了提示再答对，必须记为「有提示」，不能算无提示回忆',
    body: `
      save({ v: 1, target: 4, skills: {}, misconceptions: {}, diagDone: true, diagIndex: 6,
             focus: 'ch01.scope', activeQuestion: null, revealed: 0, placedAt: 1 });
      mount();
      document.querySelector('[data-tutor-next]').click();
      await sleep(60);
      const before = JSON.parse(localStorage.getItem('fm-tutor-v1'));
      const questionId = before.activeQuestion;
      const question = t.questionById(questionId);
      if (!question) return { ok: false, detail: '没抽到题' };

      // 把提示全部展开：最后一条基本等于给出结论
      let revealed = 0;
      for (let i = 0; i < 3; i++) {
        const btn = document.querySelector('[data-tutor-hint]');
        if (!btn) break;
        btn.click();
        revealed += 1;
        await sleep(30);
      }
      if (!revealed) return { ok: false, detail: '提示按钮点了没反应' };

      // 按题型作答
      const mode = t.modeOf(question);
      if (mode === 'fill') {
        const inputs = [...document.querySelectorAll('[data-tutor-blank]')];
        if (!inputs.length) return { ok: false, detail: '填空框缺失' };
        inputs.forEach((input, i) => { input.value = question.blanks[i].accept[0]; });
        document.querySelector('[data-tutor-submit-fill]').click();
      } else if (mode === 'order') {
        for (const index of question.order) {
          const btn = document.querySelector('[data-tutor-order-add="' + index + '"]');
          if (btn) btn.click();
          await sleep(15);
        }
        document.querySelector('[data-tutor-submit-order]').click();
      } else {
        const buttons = [...document.querySelectorAll('[data-tutor-pick]')];
        if (!buttons[question.answer]) return { ok: false, detail: '选项缺失' };
        buttons[question.answer].click();
      }
      await sleep(100);

      const after = JSON.parse(localStorage.getItem('fm-tutor-v1'));
      const record = (after.skills[question.skill] || { checks: [] }).checks
        .filter((c) => c.q === questionId)[0];
      if (!record) return { ok: false, detail: '答对了但没有留下任何记录' };
      if (record.ok !== true) return { ok: false, detail: '答对却记成了未通过' };
      if (record.hint !== true) {
        return { ok: false, detail: '展开了 ' + revealed + ' 条提示仍被记为无提示回忆' };
      }
      const unprompted = t.unpromptedSet(after.skills[question.skill]);
      if (unprompted.has(questionId)) {
        return { ok: false, detail: '这道题仍被算进「无提示通过」集合' };
      }
      return { ok: true, detail: '看了 ' + revealed + ' 条提示，记为有提示，不进无提示集合' };
    `
  },
  {
    name: 'integrative',
    title: '阶段整合题能出且能判分，不影响 33 个主技能的等级',
    body: `
      save({ v: 1, target: 4, skills: {}, misconceptions: {}, diagDone: true, diagIndex: 6,
             focus: 'ch01.scope', activeQuestion: null, revealed: 0, placedAt: 1 });
      mount();
      const btn = document.querySelector('[data-tutor-integ]');
      if (!btn) return { ok: false, detail: '没有阶段整合入口' };
      btn.click();
      await sleep(60);

      const stored = JSON.parse(localStorage.getItem('fm-tutor-v1'));
      const questionId = stored.activeQuestion;
      const question = t.questionById(questionId);
      if (!question) return { ok: false, detail: '整合题没抽出来' };
      if (!t.isIntegrative(question.skill)) {
        return { ok: false, detail: '抽到的不是整合题：' + question.skill };
      }
      const buttons = [...document.querySelectorAll('[data-tutor-pick]')];
      if (!buttons[question.answer]) return { ok: false, detail: '整合题选项缺失' };
      buttons[question.answer].click();
      await sleep(80);

      const after = JSON.parse(localStorage.getItem('fm-tutor-v1'));
      const recorded = after.skills[question.skill];
      if (!recorded || !recorded.checks.length) return { ok: false, detail: '答对了但没记录' };
      // 主技能的等级不应被整合题抬起来
      const main = Object.keys(after.skills).filter((id) => !t.isIntegrative(id));
      const polluted = main.filter((id) => (after.skills[id].level || 0) > 0);
      if (polluted.length) {
        return { ok: false, detail: '整合题污染了主技能等级：' + polluted.join(',') };
      }
      return { ok: true, detail: '整合题记录在 ' + question.skill + '，33 个主技能未被污染' };
    `
  },
  {
    name: 'downgrade-reason',
    title: '答错后界面写清退回哪一级、为什么、怎么升回去',
    body: `
      // 直接构造到 M3：同一技能两道不同题都无提示答对。
      // 走界面点两轮不行——第一轮答对后 pickFocus 会切到别的技能。
      let skill = t.emptySkill();
      const pool = t.questionsOf('ch01.scope').filter((q) => q.type !== 'produce');
      skill = t.applyCheck(skill, { q: pool[0].id, type: pool[0].type, ok: true, hint: false, at: 1 });
      skill = t.applyCheck(skill, { q: pool[1].id, type: pool[1].type, ok: true, hint: false, at: 2 });
      const levelBefore = skill.level;
      if (levelBefore < 2) return { ok: false, detail: '前置失败：两道题答对后只有 M' + levelBefore };
      save({ v: 1, target: 4, skills: { 'ch01.scope': skill }, misconceptions: {}, diagDone: true,
             diagIndex: 6, focus: 'ch01.scope', activeQuestion: null, revealed: 0, placedAt: 1 });
      mount();

      // 再出题并故意答错
      const nextBtn = document.querySelector('[data-tutor-next]');
      if (!nextBtn) return { ok: false, detail: '没有出题入口' };
      nextBtn.click();
      await sleep(60);
      const state = JSON.parse(localStorage.getItem('fm-tutor-v1'));
      const question = t.questionById(state.activeQuestion);
      if (!question) return { ok: false, detail: '没抽到题' };
      const buttons = [...document.querySelectorAll('[data-tutor-pick]')];
      const wrong = question.answer === 0 ? 1 : 0;
      buttons[wrong].click();
      await sleep(80);

      const feedback = document.querySelector('[data-tutor-feedback]');
      if (!feedback) return { ok: false, detail: '没有反馈区' };
      const text = feedback.textContent.trim();
      if (!text) return { ok: false, detail: '答错了但反馈区是空的（重渲染把提示吞掉了）' };
      if (!/退回/.test(text)) return { ok: false, detail: '没说清退回到哪一级：' + text.slice(0, 60) };
      if (!/作废|重新挣/.test(text)) return { ok: false, detail: '没说清恢复条件：' + text.slice(0, 60) };
      return { ok: true, detail: 'M' + levelBefore + ' 降级后给出了等级、原因与恢复条件' };
    `
  },
  {
    name: 'recall-fill',
    title: '填空回忆题能渲染、能判分、答错时指出第几个空',
    body: `
      const question = t.questions.find((q) => t.modeOf(q) === 'fill');
      if (!question) return { ok: false, detail: '题库里还没有填空类回忆题' };
      save({ v: 1, target: 4, skills: {}, misconceptions: {}, diagDone: true, diagIndex: 6,
             focus: question.skill, activeQuestion: question.id, revealed: 0, placedAt: 1 });
      mount();

      const inputs = [...document.querySelectorAll('[data-tutor-blank]')];
      if (inputs.length !== question.blanks.length) {
        return { ok: false, detail: '输入框数 ' + inputs.length + ' 与空数 ' + question.blanks.length + ' 不一致' };
      }
      if (!document.querySelector('[data-tutor-submit-fill]')) {
        return { ok: false, detail: '没有提交按钮' };
      }

      // 1) 空着提交：应该提示还没填，而不是判错
      document.querySelector('[data-tutor-submit-fill]').click();
      await sleep(60);
      let feedback = document.querySelector('[data-tutor-feedback]').textContent;
      if (!/还没填/.test(feedback)) return { ok: false, detail: '空着提交应提示还没填，实际：' + feedback.slice(0, 40) };

      // 2) 填入标准答案：应该判对
      inputs.forEach((input, index) => { input.value = question.blanks[index].accept[0]; });
      document.querySelector('[data-tutor-submit-fill]').click();
      await sleep(80);
      const after = JSON.parse(localStorage.getItem('fm-tutor-v1'));
      const record = (after.skills[question.skill] || { checks: [] }).checks.filter((c) => c.q === question.id)[0];
      if (!record) return { ok: false, detail: '答对了但没有记录' };
      if (!record.ok) return { ok: false, detail: '标准答案被判错了：' + document.querySelector('[data-tutor-feedback]').textContent.slice(0, 60) };
      return { ok: true, detail: question.blanks.length + ' 个空，标准答案判对，空着提交被拦住' };
    `
  },
  {
    name: 'recall-order',
    title: '排序回忆题能点选、能判分。顺序错时不明示正确答案',
    body: `
      const question = t.questions.find((q) => t.modeOf(q) === 'order');
      if (!question) return { ok: false, detail: '题库里还没有排序类回忆题' };
      save({ v: 1, target: 4, skills: {}, misconceptions: {}, diagDone: true, diagIndex: 6,
             focus: question.skill, activeQuestion: question.id, revealed: 0, placedAt: 1 });
      mount();

      const total = question.items.length;
      if (document.querySelectorAll('[data-tutor-order-add]').length !== total) {
        return { ok: false, detail: '待排项数量不对' };
      }
      // 按正确答案的顺序点
      for (const index of question.order) {
        const btn = document.querySelector('[data-tutor-order-add="' + index + '"]');
        if (!btn) return { ok: false, detail: '找不到第 ' + index + ' 项' };
        btn.click();
        await sleep(20);
      }
      if (document.querySelectorAll('[data-tutor-order-picked] .tutor-order-item').length !== total) {
        return { ok: false, detail: '已选区项目数不对' };
      }
      document.querySelector('[data-tutor-submit-order]').click();
      await sleep(80);
      const after = JSON.parse(localStorage.getItem('fm-tutor-v1'));
      const record = (after.skills[question.skill] || { checks: [] }).checks.filter((c) => c.q === question.id)[0];
      if (!record || !record.ok) {
        return { ok: false, detail: '按正确顺序提交却被判错：' + document.querySelector('[data-tutor-feedback]').textContent.slice(0, 60) };
      }
      return { ok: true, detail: total + ' 项排序，正确顺序判对' };
    `
  },
  {
    name: 'pick-reason',
    title: '二选一的「说明理由」会留下，不判分也不丢弃',
    body: `
      const question = t.questions.find((q) => t.modeOf(q) === 'pick' && q.askReason);
      if (!question) return { ok: false, detail: '题库里没有带 askReason 的二选一题' };
      save({ v: 1, target: 4, skills: {}, misconceptions: {}, diagDone: true, diagIndex: 6,
             focus: question.skill, activeQuestion: question.id, revealed: 0, placedAt: 1 });
      mount();

      const box = document.querySelector('[data-tutor-reason]');
      if (!box) return { ok: false, detail: '理由输入框没渲染' };
      const reason = '因为空数组没有相邻元素可比';
      box.value = reason;
      document.querySelector('[data-tutor-pick="' + question.answer + '"]').click();
      await sleep(100);

      const after = JSON.parse(localStorage.getItem('fm-tutor-v1'));
      const record = (after.skills[question.skill] || { checks: [] })
        .checks.filter((c) => c.q === question.id)[0];
      if (!record) return { ok: false, detail: '作答没有记录' };
      if (record.reason !== reason) {
        return { ok: false, detail: '理由没保存下来（实际：' + JSON.stringify(record.reason) + '）' };
      }
      // 理由不判分：等级结论只取决于选对与否。
      if (!record.ok) return { ok: false, detail: '选对了却记为错' };
      return { ok: true, detail: '理由已留存，且不影响判级' };
    `
  },
  {
    name: 'order-no-leak',
    title: '排序题的提示不泄露正确顺序',
    body: `
      const orders = t.questions.filter((q) => t.modeOf(q) === 'order');
      if (!orders.length) return { ok: false, detail: '题库里没有排序题' };

      // 泄露有两种形态，都必须抓：
      //   A. orderHint 里用箭头把正确顺序写了一遍
      //   B. 题干按答案顺序把各项名字罗列出来
      // 判据不用「字符串包含项名」——项名前缀常与提示用词不一致
      // （项是「被验证对象」，提示写「对象」），那样会漏。
      // 改为找提示里的箭头链，再看链上各段的相对次序是否与答案一致。
      function arrowChainLeaks(question) {
        const hint = String(question.orderHint || '');
        if (!/[→>-]|再到|接着|然后|之后/.test(hint)) return false;
        const seq = (question.order || []).map((index) => String((question.items || [])[index] || ''));
        // 把每项切成「词」，取长度 ≥2 的中文片段，看它们出现在提示里的先后
        const positions = [];
        for (const item of seq) {
          const head = item.replace(/[：:（(].*$/, '').trim();
          let at = head.length >= 2 ? hint.indexOf(head) : -1;
          // 前缀对不上时，退化到「项名前缀的后半段」（如 被验证对象 → 对象）
          if (at < 0 && head.length >= 4) {
            const tail = head.slice(-2);
            at = hint.indexOf(tail);
          }
          if (at >= 0) positions.push(at);
        }
        // 至少两项在提示里出现，且出现次序与答案一致 → 泄露
        if (positions.length < 2) return false;
        let ascending = true;
        for (let i = 1; i < positions.length; i += 1) {
          if (positions[i] < positions[i - 1]) { ascending = false; break; }
        }
        return ascending;
      }

      const problems = [];
      for (const question of orders) {
        if (arrowChainLeaks(question)) {
          problems.push(question.id + ' 的 orderHint 复述了正确顺序');
        }
        const seq = (question.order || []).map((index) => String((question.items || [])[index] || ''));
        const prompt = String(question.prompt || '');
        const named = seq.filter((item) => {
          const head = item.replace(/[：:（(].*$/, '').trim();
          return head.length >= 2 && prompt.indexOf(head) >= 0;
        });
        if (named.length === seq.length && seq.length >= 3) {
          problems.push(question.id + ' 的题干按答案顺序列出了全部 ' + seq.length + ' 项');
        }
      }

      return problems.length
        ? { ok: false, detail: problems.join('；') }
        : { ok: true, detail: orders.length + ' 道排序题的提示都不泄露顺序' };
    `
  },
  {
    name: 'decay',
    title: '答错后等级保持降级，不会被下一道旧题弹回去',
    body: `
      localStorage.removeItem('fm-tutor-v1');
      const skills = {};
      let st = t.emptySkill();
      for (const q of t.questionsOf('ch01.scope')) {
        const type = (q.adversarial === true && q.type !== 'produce') ? 'adversarial' : q.type;
        st = t.applyCheck(st, { q: q.id, type: type, ok: true, hint: false, at: 1 });
      }
      const peak = st.level;
      const dropped = t.applyCheck(st, { q: 'wrong', type: 'recall', ok: false, hint: false, at: 10 });
      const revived = t.applyCheck(dropped, {
        q: t.questionsOf('ch01.scope')[0].id, type: 'recall', ok: true, hint: false, at: 11
      });
      if (revived.level !== dropped.level) {
        return { ok: false, detail: '降级被旧题撤销：M' + dropped.level + ' → M' + revived.level + '（峰值 M' + peak + '）' };
      }
      return { ok: true, detail: 'M' + peak + ' → 失败 → M' + dropped.level + '，答对旧题后仍是 M' + revived.level };
    `
  }
];

/* ---------------------------------------------------------------------------
   驱动
   --------------------------------------------------------------------------- */

async function runScenario(scenario) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'fm-tutor-ui-'));
  const port = 9800 + Math.floor(Math.random() * 400);
  const problems = [];
  let ws = null;
  let chrome = null;

  const prelude = `
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const t = window.FM.tutor;
    const save = (state) => localStorage.setItem('fm-tutor-v1', JSON.stringify(state));
    const mount = () => {
      const c = document.getElementById('view');
      c.innerHTML = '';
      window.FM.tutor.view.mount(c);
    };
  `;

  try {
    chrome = spawn(CHROME, [
      '--headless=new',
      '--remote-debugging-port=' + port,
      '--user-data-dir=' + profile,
      '--no-first-run',
      '--no-default-browser-check',
      '--no-sandbox',
      '--disable-gpu',
      '--hide-scrollbars',
      '--window-size=1280,900',
      '--allow-file-access-from-files',
      'about:blank'
    ], { stdio: 'ignore' });

    await waitForJson('http://127.0.0.1:' + port + '/json/version');
    const list = await waitForJson('http://127.0.0.1:' + port + '/json/list');
    const page = list.find((item) => item.type === 'page');
    if (!page) throw new Error('找不到页面目标');

    ws = await connect(page.webSocketDebuggerUrl);
    let id = 0;
    const pending = new Map();
    ws.onMessage((raw) => {
      let msg;
      try { msg = JSON.parse(raw); } catch (error) { return; }
      if (msg.id && pending.has(msg.id)) {
        const settle = pending.get(msg.id);
        pending.delete(msg.id);
        settle(msg);
        return;
      }
      if (msg.method === 'Runtime.exceptionThrown') {
        const details = msg.params && msg.params.exceptionDetails;
        const text = details && (details.exception && details.exception.description || details.text);
        problems.push('未捕获异常：' + String(text).split('\n')[0]);
      }
      if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
        const text = (msg.params.args || []).map((a) => a.value !== undefined ? a.value : a.description).join(' ');
        problems.push('console.error：' + text);
      }
    });

    function send(method, params = {}, timeoutMs = 25000) {
      id += 1;
      const messageId = id;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          pending.delete(messageId);
          reject(new Error(method + ' 超时'));
        }, timeoutMs);
        pending.set(messageId, (message) => {
          clearTimeout(timer);
          if (message.error) reject(new Error(method + ' → ' + message.error.message));
          else resolve(message.result || {});
        });
        ws.send(JSON.stringify({ id: messageId, method, params }));
      });
    }

    await send('Runtime.enable');
    await send('Page.enable');
    await send('Page.navigate', { url: 'file://' + path.join(ROOT, 'index.html') + '#tutor' });
    await sleep(1200);

    const expression = `(async () => {
      ${prelude}
      ${scenario.body}
    })()`;

    const result = await send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true
    }, 30000);

    if (result.exceptionDetails) {
      const text = result.exceptionDetails.exception
        ? result.exceptionDetails.exception.description
        : result.exceptionDetails.text;
      problems.push('场景内异常：' + String(text).split('\n')[0]);
    }

    const value = result.result && result.result.value;
    return { value, problems };
  } finally {
    if (ws) ws.close();
    if (chrome) {
      // 先等 Chrome 真的退出再删 profile：SIGKILL 之后它还会短暂写盘，
      // 立刻 rmSync 会撞上 ENOTEMPTY，把真实结论盖成一个假失败。
      const exited = new Promise((resolve) => {
        chrome.once('exit', resolve);
        setTimeout(resolve, 3000);
      });
      chrome.kill('SIGKILL');
      await exited;
    }
    // 删不掉不算本场景失败：目录在系统临时区，残留无害。
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        fs.rmSync(profile, { recursive: true, force: true });
        break;
      } catch (error) {
        await sleep(150);
      }
    }
  }
}

(async () => {
  const list = only ? SCENARIOS.filter((s) => s.name === only) : SCENARIOS;
  if (!list.length) {
    console.log('没有这个场景：' + only + '（可选：' + SCENARIOS.map((s) => s.name).join(', ') + '）');
    process.exitCode = 1;
    return;
  }

  let failed = 0;
  for (const scenario of list) {
    let result;
    try {
      result = await runScenario(scenario);
    } catch (error) {
      failed += 1;
      console.log('✗ ' + scenario.name + ' — ' + error.message);
      continue;
    }
    const value = result.value || {};
    const ok = value.ok === true && result.problems.length === 0;
    if (ok) {
      console.log('✓ ' + scenario.name + ' — ' + (value.detail || ''));
    } else {
      failed += 1;
      console.log('✗ ' + scenario.name + ' — ' + (value.detail || '未返回结果'));
      for (const problem of result.problems) console.log('    · ' + problem);
    }
  }

  console.log('');
  console.log('结果：' + (list.length - failed) + ' 通过，' + failed + ' 失败');
  process.exitCode = failed ? 1 : 0;
})();
