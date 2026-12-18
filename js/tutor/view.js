/*
 * tutor/view.js — 导师模式视图（#tutor）。
 *
 * 与阅读模式并列：章节视图完全不变，这里只做「诊断 → 逐题练习 → 复习 → 导出」。
 * 状态自己存在 'fm-tutor-v1'，与阅读模式的 'fm-layered-v2' 互不干扰——
 * 预测答对和掌握级不是同一件事，混在一个键里会互相污染。
 */
(() => {
  'use strict';

  const FM = window.FM;
  const T = FM.tutor;
  const { esc } = FM.utils;
  const STORE_KEY = 'fm-tutor-v1';

  /* ------------------------------------------------------------------------
     状态：读 / 写 / 归一化
     ------------------------------------------------------------------------ */

  function defaultState() {
    return {
      v: 1,
      target: 4,
      skills: {},
      misconceptions: {},
      diagDone: false,
      diagIndex: 0,
      diagAnswers: [],
      focus: null,
      activeQuestion: null,
      revealed: 0,
      placedAt: 0
    };
  }

  function loadState() {
    try {
      const raw = window.localStorage.getItem(STORE_KEY);
      if (!raw) return defaultState();
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return defaultState();
      const state = defaultState();
      state.target = parsed.target === 5 ? 5 : 4;
      state.diagDone = parsed.diagDone === true;
      state.diagIndex = Math.max(0, Math.trunc(Number(parsed.diagIndex) || 0));
      state.focus = typeof parsed.focus === 'string' ? parsed.focus : null;
      state.activeQuestion = typeof parsed.activeQuestion === 'string' ? parsed.activeQuestion : null;
      state.revealed = Math.max(0, Math.trunc(Number(parsed.revealed) || 0));
      state.placedAt = Number(parsed.placedAt) || 0;
      // 诊断答案必须一起存：只存 diagIndex 的话，中途刷新会保留「问到第几题」
      // 却丢掉已经答过的证据，最后只有刷新之后答的几道计入排位。
      if (Array.isArray(parsed.diagAnswers)) {
        state.diagAnswers = parsed.diagAnswers
          .filter((a) => a && typeof a.q === 'string' && typeof a.skill === 'string')
          .map((a) => ({
            q: a.q,
            skill: a.skill,
            weight: Number.isFinite(a.weight) ? a.weight : 2,
            ok: a.ok === true
          }));
      }
      if (parsed.misconceptions && typeof parsed.misconceptions === 'object') {
        for (const key of Object.keys(parsed.misconceptions)) {
          if (typeof parsed.misconceptions[key] === 'string') state.misconceptions[key] = parsed.misconceptions[key];
        }
      }
      if (parsed.skills && typeof parsed.skills === 'object') {
        for (const id of T.skillIds) {
          if (parsed.skills[id]) state.skills[id] = T.normalizeSkill(parsed.skills[id]);
        }
      }
      return state;
    } catch (error) {
      return defaultState();
    }
  }

  function saveState(state) {
    try { window.localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (error) { /* file:// 隐私模式 */ }
  }

  function skillState(state, id) {
    if (!state.skills[id]) state.skills[id] = T.emptySkill();
    return state.skills[id];
  }

  const now = () => Date.now();

  /* ------------------------------------------------------------------------
     选题
     ------------------------------------------------------------------------ */

  /**
   * 诊断序列：6 道，逐级加难。
   *
   * 不逐个技能问 —— 33 个技能各问一题要半小时，而且诊断只该回答「从哪儿开始」，
   * 不该顺便把所有位置都测一遍（那会让诊断变成一次考试）。
   *
   * 难度必须分档，否则排位没有区分力：全部抽 recall 的话每题 weight 都是 2，
   * 答满 6 道也只到 M2，「跨易到难」就成了一句空话。所以：
   *   前 4 个阶段的代表技能出 recall（能证明 M2），
   *   后 2 个阶段出 challenge（能证明 M3）——难度靠题型体现，不靠改 weight。
   */
  function diagnosticSequence() {
    const plan = [
      { phase: 1, type: 'recall' },
      { phase: 2, type: 'recall' },
      { phase: 3, type: 'recall' },
      { phase: 4, type: 'recall' },
      { phase: 5, type: 'challenge' },
      { phase: 6, type: 'challenge' }
    ];
    const out = [];
    for (const step of plan) {
      const skills = T.skillsOfPhase(step.phase);
      const skill = skills.find((item) => T.questionsOf(item.id).some((q) => q.type === step.type))
        || skills.find((item) => T.questionsOf(item.id).length > 0);
      if (!skill) continue;
      const pool = T.questionsOf(skill.id);
      const question = pool.find((q) => q.type === step.type) || pool[0];
      if (question) out.push(question);
    }
    return out;
  }

  /** 当前该练哪个子技能：优先已排位但没达标的，其次没排位的，最后是逾期复习。 */
  function pickFocus(state) {
    const t = now();
    const due = T.dueList(state, t);
    if (due.length) return due[0].id;

    const candidates = T.skills
      .filter((skill) => T.questionsOf(skill.id).length > 0)
      .map((skill) => ({ id: skill.id, level: skillState(state, skill.id).level, target: state.target }))
      .filter((item) => item.level < item.target);
    if (!candidates.length) return null;
    candidates.sort((a, b) => a.level - b.level || a.id.localeCompare(b.id));
    return candidates[0].id;
  }

  /**
   * 给一个子技能挑下一道题：
   *   M0–M1  → recall（先确认能取回）
   *   M2–M3  → challenge（能找茬才算真的懂）
   *   M4     → produce（能产出才能到 M5）
   * 同一道题不重复用来升级：做对过的题只在复习时出现。
   */
  function pickQuestion(state, skillId) {
    const skill = skillState(state, skillId);
    const passed = T.passedSet(skill);
    const pool = T.questionsOf(skillId).filter((question) => !passed.has(question.id));
    if (!pool.length) {
      // 全做对了：进入复习模式，挑「最久没做过」的那道，避免每次复习都出同一题。
      return stalestQuestion(skill, skillId);
    }
    // 上一次如果看了最后一级提示（S3 直接说了结论），必须换一道题重测，
    // 不能接着用同一道：那道题的答案刚刚被念出来了。
    const last = skill.checks.length ? skill.checks[skill.checks.length - 1] : null;
    if (last && last.hint) {
      const previous = T.questionById(last.q);
      const retestId = previous && previous.retest;
      const retest = retestId ? pool.find((question) => question.id === retestId) : null;
      if (retest) return retest;
    }

    const level = skill.level;
    const prefer = level <= 1 ? ['recall', 'challenge', 'produce']
      : level <= 3 ? ['challenge', 'recall', 'produce']
        : ['produce', 'challenge', 'recall'];
    for (const type of prefer) {
      const found = pool.find((question) => question.type === type);
      if (found) return found;
    }
    return pool[0];
  }

  /**
   * 复习时挑「最久没做过」的题目：按 checks 里最后一次出现的时间排序，
   * 从没考过的排最前。这样同一子技能的复习题会轮换，
   * 而不是每次都回到第一道——间隔复习要重测，不能只重测同一句。
   */
  function stalestQuestion(skill, skillId) {
    const pool = T.questionsOf(skillId);
    if (!pool.length) return null;
    const lastSeen = new Map();
    for (const check of (skill && skill.checks) || []) {
      lastSeen.set(check.q, Math.max(lastSeen.get(check.q) || 0, check.at || 0));
    }
    let best = pool[0];
    let bestAt = Infinity;
    for (const question of pool) {
      const at = lastSeen.has(question.id) ? lastSeen.get(question.id) : -1;
      if (at < bestAt) { bestAt = at; best = question; }
    }
    return best;
  }

  /* ------------------------------------------------------------------------
     渲染
     ------------------------------------------------------------------------ */

  function levelBar(level) {
    const filled = Math.max(0, Math.min(T.LEVEL_MAX, level));
    let out = '';
    for (let i = 1; i <= T.LEVEL_MAX; i += 1) out += i <= filled ? '█' : '░';
    return out;
  }

  /** 已经有题目的子技能。还没出题的（阶段 2 才补）不进分母、不上地图。 */
  function coveredSkills() {
    return T.skills.filter((skill) => T.questionsOf(skill.id).length > 0);
  }

  /* ------------------------------------------------------------------------
     终评：全部子技能达标后才开放。
     按 skill 的要求做「混合评估」：每个子技能抽一题（优先未考过的），外加一道整合题。
     ------------------------------------------------------------------------ */

  const FINAL_KEY = 'fm-tutor-final-v1';

  function loadFinal() {
    try {
      const raw = window.localStorage.getItem(FINAL_KEY);
      if (!raw) return { answers: {}, integrative: '', graded: {} };
      const parsed = JSON.parse(raw);
      return {
        answers: parsed && parsed.answers && typeof parsed.answers === 'object' ? parsed.answers : {},
        integrative: parsed && typeof parsed.integrative === 'string' ? parsed.integrative : '',
        graded: parsed && parsed.graded && typeof parsed.graded === 'object' ? parsed.graded : {}
      };
    } catch (error) {
      return { answers: {}, integrative: '', graded: {} };
    }
  }

  function saveFinal(final) {
    try { window.localStorage.setItem(FINAL_KEY, JSON.stringify(final)); } catch (error) { /* file:// */ }
  }

  /**
   * 终评抽题：每个子技能一道可判分的题，优先选 recall（覆盖基础），
   * 这样 33 个技能各有一题，符合「每子技能至少一问」。
   */
  function finalQuestions() {
    const out = [];
    for (const skill of T.skills) {
      const pool = T.questionsOf(skill.id);
      const pick = pool.find((q) => q.type === 'recall') || pool.find((q) => q.type !== 'produce');
      if (pick) out.push(pick);
    }
    return out;
  }

  /** 整合题：把三个案例拉到同一张证据卡上，检查能否横向比较。 */
  const INTEGRATIVE = {
    id: 'q-final-integrative',
    prompt: '拿你最近参与的一个系统，回答三件事：① 最该先验证的一条性质是什么，为什么是它；② 你会用哪种方法，它给出的证据止于哪里；③ 这样做完，哪一块风险仍然没被覆盖。三段话以内说清。',
    rubric: [
      '① 写出了具体性质，并给了排序理由（后果 × 概率 × 现有盲区）。',
      '② 方法与其证据范围对应（例如有限模型内全部可达状态、已采样输入空间、已执行轨迹）。',
      '③ 明确写出未覆盖风险，且没有把「方法跑通」当成「系统正确」。',
      '三部分之间能互相印证：性质决定了方法，方法决定了未覆盖范围。',
      '没有使用「已证明，所以没问题」这类表述。',
      '结论包含可复现信息或可执行动作。'
    ],
    why: '这是整门课的落点：选定性质、选对方法、说清证据边界。它能同时检验三条轴的判断与证据纪律，而不是任何单一工具的知识。'
  };

  function finalAssessmentHTML(state) {
    const final = loadFinal();
    const questions = finalQuestions();
    const answered = questions.filter((q) => isAnswered(final.answers[q.id]));
    const correct = questions.filter((q) => T.checkResponse(q, final.answers[q.id]).ok);
    const integrativePassed = final.graded[INTEGRATIVE.id] === true;

    // 33 题 × 4 选项一次性摊开会很长，所以只展开「第一道未作答的题」，
    // 答完自动推进到下一道；已答的收成一行摘要，仍可点开复查。
    const nextIndex = questions.findIndex((q) => !isAnswered(final.answers[q.id]));
    const rows = questions.map((question, index) => {
      const chosen = final.answers[question.id];
      const done = isAnswered(chosen);
      const ok = done && T.checkResponse(question, chosen).ok;
      const skillTitle = (T.skillById(question.skill) || {}).title || question.skill;

      if (done) {
        return `<details class="tutor-final-item is-done">
          <summary><span class="${ok ? 'tutor-mark-ok' : 'tutor-mark-no'}">${ok ? '✓' : '✗'}</span> ${esc(skillTitle)}</summary>
          <p class="tutor-small">${esc(question.why)}</p>
        </details>`;
      }
      if (index !== nextIndex) {
        return `<div class="tutor-final-item is-pending"><span class="tutor-mark-wait">·</span> ${esc(skillTitle)}</div>`;
      }
      return `<div class="tutor-final-item is-current">
        <p class="tutor-final-skill">第 ${index + 1} / ${questions.length} 题 · ${esc(skillTitle)}</p>
        <p class="tutor-prompt">${esc(question.prompt)}</p>
        ${answerAreaHTML(question, { dataPick: 'data-tutor-final-pick', dataBlank: 'data-tutor-final-blank' })}
      </div>`;
    }).join('');

    return `<section class="tutor-panel tutor-final" aria-labelledby="tutor-final-heading">
      <h2 id="tutor-final-heading">终评：混合评估</h2>
      <p class="tutor-note">所有子技能都已达到 M${state.target}，所以终评开放。${questions.length} 道题覆盖每一个子技能，最后一题是整合题。答对 ${correct.length} / ${questions.length}。</p>

      <details class="tutor-final-list">
        <summary>展开终评题目（${answered.length} / ${questions.length} 已作答）</summary>
        ${rows}
      </details>

      <div class="tutor-final-integrative">
        <h3>整合题</h3>
        <p class="tutor-prompt">${esc(INTEGRATIVE.prompt)}</p>
        <textarea data-tutor-integrative rows="6" placeholder="三段以内。写完自己对照要点，或交给导师判定。">${esc(final.integrative)}</textarea>
        <details class="tutor-rubric"><summary>要点清单</summary>
          <ul>${INTEGRATIVE.rubric.map((item) => `<li>${esc(item)}</li>`).join('')}</ul>
        </details>
        <div class="tutor-actions">
          <button type="button" class="btn" data-tutor-final-grade="pass">导师已判定：通过</button>
          <button type="button" class="btn secondary" data-tutor-final-grade="fail">导师已判定：未通过</button>
        </div>
        ${integrativePassed ? '<p class="tutor-small">整合题已通过。</p>' : ''}
      </div>

      <div class="tutor-final-verdict">
        ${correct.length === questions.length && integrativePassed
          ? '<p class="tutor-pass"><strong>终评通过。</strong>这门课的目标是：面对一个具体的正确性问题，能说清验证什么、用什么方法、拿到什么证据、哪些风险仍在。你已经做到了一次——接下来靠复习队列维持。</p>'
          : `<p class="tutor-small">通过条件：${questions.length} 道题全部答对，且整合题由导师判定通过。当前：答对 ${correct.length}/${questions.length}，整合题 ${integrativePassed ? '已通过' : '未判定'}。</p>`}
      </div>

      <div class="tutor-actions"><button type="button" class="link-btn" data-tutor-final-reset>重做终评</button></div>
    </section>`;
  }

  /**
   * 阶段整合：每个阶段一道横向题。
   *
   * 它和终评是两件事——终评是「33 个点各问一次 + 一道开放题」，
   * 整合题是在阶段内部问「这一阶段的方法之间怎么串」。
   * 答错说明这个阶段还没成形，不必等到终点才发现。
   */
  function integrativeHTML(state) {
    const phase = phaseOfFocus(state);
    const skillId = 'integrative.' + phase;
    const skill = T.skillById(skillId);
    if (!skill) return '';
    const pool = T.questionsOf(skillId);
    if (!pool.length) return '';
    const done = pool.filter((q) => T.passedSet(skillState(state, skillId)).has(q.id));
    const next = pool.find((q) => !T.passedSet(skillState(state, skillId)).has(q.id));

    return `<section class="tutor-panel tutor-integrative" aria-labelledby="tutor-integ-heading">
      <h2 id="tutor-integ-heading">阶段 ${phase} 整合</h2>
      <p class="tutor-note">${esc(skill.title)}。${esc(skill.ask)}</p>
      <p class="tutor-small">已通过 ${done.length} / ${pool.length}。整合题不计入 33 个子技能的掌握级——它检查的是阶段内部的方法关系。</p>
      <div class="tutor-actions">${next
        ? `<button type="button" class="btn secondary" data-tutor-integ="${esc(skillId)}">出整合题</button>`
        : '<span class="tutor-small">这一阶段的整合题都过了。</span>'}</div>
    </section>`;
  }

  /** 当前焦点所在的阶段；没有焦点就用目标级最低的那个技能所在阶段。 */
  function phaseOfFocus(state) {
    const id = state.focus || pickFocus(state);
    const skill = id ? T.skillById(id) : null;
    if (skill && !T.isIntegrative(skill.id)) return skill.phase;
    const fallback = T.skills.find((item) => skillState(state, item.id).level < state.target);
    return fallback ? fallback.phase : 1;
  }

  function skillMapHTML(state) {
    const progress = T.progress(state, coveredSkills());
    const rows = coveredSkills()
      .map((skill) => {
        const current = skillState(state, skill.id);
        const isFocus = state.focus === skill.id;
        const reached = current.level >= state.target;
        const chapter = FM.byId ? FM.byId.get(skill.chapter) : null;
        const chapterLink = chapter
          ? `<a href="#${esc(skill.chapter)}" class="tutor-chapter-link">${String(chapter.order).padStart(2, '0')} · ${esc(chapter.nav)}</a>`
          : '';
        return `<tr class="${reached ? 'is-reached' : ''}${isFocus ? ' is-focus' : ''}">
          <td class="tutor-skill-name">${esc(skill.title)}${isFocus ? '<span class="tutor-focus-tag">当前</span>' : ''}
            <span class="tutor-skill-ask">${esc(skill.ask)}</span></td>
          <td class="tutor-bar" aria-label="M${current.level}">${levelBar(current.level)}</td>
          <td class="tutor-level">M${current.level}${reached ? ' ✓' : ''}</td>
          <td class="tutor-chapter">${chapterLink}</td>
        </tr>`;
      }).join('');

    return `<section class="tutor-panel" aria-labelledby="tutor-map-heading">
      <h2 id="tutor-map-heading">技能地图</h2>
      <p class="tutor-note">目标级 M${progress.target}。等级只能靠已判定的检查提升，且需要两次独立检查、其中至少一次无提示。自评不计级。</p>
      <div class="tablewrap">
        <table class="tutor-table">
          <thead><tr><th scope="col">子技能</th><th scope="col">等级</th><th scope="col">当前</th><th scope="col">原章节</th></tr></thead>
          <tbody>${rows || '<tr><td colspan="4">题库为空。</td></tr>'}</tbody>
        </table>
      </div>
      <p class="tutor-note">达标 ${progress.reached} / ${progress.total}。总进度按全部子技能的等级之和算：${progress.percent}%。</p>
    </section>`;
  }

  function questionHTML(question, state) {
    const skill = T.skillById(question.skill);
    if (!skill) return '<p>题目数据有问题：找不到所属子技能。</p>';
    const revealed = state.revealed || 0;
    // 提示是可选字段：produce 类题只有要点清单，没有提示阶梯。
    // 直接读 question.hints.length 会在渲染时抛错，而那时 activeQuestion
    // 已经存进 localStorage，刷新只会再崩一次——视图就此永久空白。
    const hints = Array.isArray(question.hints) ? question.hints : [];

    const hintHTML = revealed > 0 && hints.length
      ? `<div class="tutor-hints">
          ${Array.from({ length: Math.min(revealed, hints.length) }, (unused, index) => `<div class="tutor-hint"><span class="tutor-hint-n">提示 ${index + 1}</span><p>${esc(hints[index])}</p></div>`).join('')}
        </div>`
      : '';

    const canHint = revealed < hints.length;
    const hintButton = canHint
      ? `<button type="button" class="link-btn" data-tutor-hint>${revealed ? '再给一条提示' : '卡住了，要一条提示'}</button>`
      : `<span class="tutor-small">${hints.length ? '提示已用完。展开过提示的这一次不计入无提示回忆。' : '这一类题不给提示：产出题要看的是你自己怎么想。'}</span>`;

    let body = '';
    if (question.type === 'produce') {
      body = `<div class="tutor-produce">
        <label class="tutor-label" for="tutor-answer">你的回答</label>
        <textarea id="tutor-answer" data-tutor-answer rows="7" placeholder="写清你的判断与理由。站内不判分：写完后自己对照要点，或把这段发给导师判定。"></textarea>
        <details class="tutor-rubric" open>
          <summary>要点清单（自己对照用，勾选不计级）</summary>
          <ul>${(Array.isArray(question.rubric) ? question.rubric : []).map((item, index) => `<li><label><input type="checkbox" data-tutor-rubric="${index}"> <span>${esc(item)}</span></label></li>`).join('')}</ul>
        </details>
        <div class="tutor-actions">
          <button type="button" class="btn" data-tutor-grade="pass">导师已判定：通过</button>
          <button type="button" class="btn secondary" data-tutor-grade="fail">导师已判定：未通过</button>
        </div>
        <p class="tutor-small">只有「导师已判定」才计入等级。自己勾满要点不会升级——这是这套规则里唯一靠自觉的地方，所以刻意不给捷径。</p>
      </div>`;
    } else {
      body = answerAreaHTML(question, { dataPick: 'data-tutor-pick', dataBlank: 'data-tutor-blank' });
    }

    return `<section class="tutor-panel tutor-question" aria-labelledby="tutor-q-heading">
      <div class="tutor-qhead">
        <span class="tutor-tag">${esc(skill.title)}</span>
        <span class="tutor-tag ghost">${question.type === 'recall' ? '取回' : question.type === 'challenge' ? '找茬' : '产出'}</span>
        ${question.adversarial ? '<span class="tutor-tag warm">对抗题</span>' : ''}
        <span class="tutor-small">${esc(skill.ask)}</span>
      </div>
      <h2 id="tutor-q-heading" class="tutor-prompt">${esc(question.prompt)}</h2>
      ${hintHTML}
      <div class="tutor-hintbar">${hintButton}</div>
      ${body}
      ${skill.anchor
        ? `<p class="tutor-small tutor-anchor">回到正文：<a href="#${esc(skill.anchor.chapter)}">${esc(skill.anchor.chapter)}</a> · 这一条要能自己讲出来，才算真的到 M4。</p>`
        : '<p class="tutor-small tutor-anchor">这是阶段整合题：它不属于某一节正文，考的是这一阶段几种方法之间的关系。</p>'}
    </section>`;
  }

  /**
   * 这个作答算不算「已经答过」。
   * 四选一与二选一是数字；填空是字符串数组；排序是下标数组。
   * 空数组与全空字符串都不算答过。
   */
  function isAnswered(value) {
    if (value == null) return false;
    if (typeof value === 'number') return Number.isFinite(value);
    if (Array.isArray(value)) return value.length > 0 && value.some((item) => String(item).trim() !== '');
    return String(value).trim() !== '';
  }

  /** 终评是否正处于可作答状态（全部达标且当前没有在做的练习题）。 */
  function isFinalOpen() {
    if (!state || !state.diagDone || state.activeQuestion) return false;
    const progress = T.progress(state, coveredSkills());
    return progress.complete;
  }

  /** 从界面读取当前题的作答（按题型）。 */
  function readAnswer(question, blankAttr, orderAttr) {
    const mode = T.modeOf(question);
    if (mode === 'fill') {
      const blanks = Array.isArray(question.blanks) ? question.blanks : [];
      return blanks.map((blank, index) => {
        const input = root.querySelector('[' + blankAttr + '="' + index + '"]');
        return input ? input.value : '';
      });
    }
    if (mode === 'order') {
      return Array.from(root.querySelectorAll((orderAttr || '[data-tutor-order-picked]') + ' [data-tutor-order-item]'))
        .map((node) => Number(node.dataset.tutorOrderItem));
    }
    return null;
  }

  /** 诊断路径的填空/排序提交。 */
  function submitDiagAnswer() {
    const sequence = diagnosticSequence();
    const question = sequence[state.diagIndex];
    if (!question) return;
    const answer = readAnswer(question, 'data-tutor-diag-blank');
    if (answer && Array.isArray(answer) && !isAnswered(answer)) {
      setDiagFeedback('<strong>还没作答。</strong>填完或排完再提交。', 'warm');
      return;
    }
    onDiagPick(answer);
  }

  /** 终评路径的填空/排序提交。 */
  function submitFinalAnswer() {
    const final = loadFinal();
    const questions = finalQuestions();
    const current = questions.find((q) => !isAnswered(final.answers[q.id]));
    if (!current) return;
    const answer = readAnswer(current, 'data-tutor-final-blank');
    if (answer && Array.isArray(answer) && !isAnswered(answer)) {
      setFeedback('<strong>还没作答。</strong>填完或排完再提交。', 'warm');
      return;
    }
    final.answers[current.id] = answer;
    saveFinal(final);
    render();
  }

  /* ------------------------------------------------------------------------
     作答区的统一入口
     ------------------------------------------------------------------------ */

  /**
   * 按题型渲染作答区。练习 / 诊断 / 终评三条路径都走这里。
   *
   * 之前三处各写一份 choices.map，改造题型时只改了一处，
   * 另外两处就在浏览器里抛 TypeError —— 集中到一处就不会再漏。
   *
   * opts.dataPick  选项按钮的数据属性名（练习是 data-tutor-pick，终评是 data-tutor-final-pick）
   * opts.dataBlank 填空输入框的数据属性名
   * opts.orderScoped 是否给排序区加独立作用域（终评与练习同页时避免串）
   */
  function answerAreaHTML(question, opts) {
    const options = opts || {};
    const pickAttr = options.dataPick || 'data-tutor-pick';
    const blankAttr = options.dataBlank || 'data-tutor-blank';
    const mode = T.modeOf(question);

    if (mode === 'fill') {
      const blanks = Array.isArray(question.blanks) ? question.blanks : [];
      const inputs = blanks.map((blank, index) => `<div class="tutor-blank">
        <label class="tutor-label" for="${blankAttr}-${index}">${esc(blank.label || ('空 ' + (index + 1)))}</label>
        <input type="text" id="${blankAttr}-${index}" ${blankAttr}="${index}"
               autocomplete="off" spellcheck="false" placeholder="${esc(blank.placeholder || '')}">
      </div>`).join('');
      return `<div class="tutor-fill">
        <p class="tutor-small">${esc(question.fillHint || '按空填写；只写数字或关键词即可，不必带单位。')}</p>
        ${inputs}
        <div class="tutor-actions"><button type="button" class="btn" data-tutor-submit-fill>提交</button></div>
      </div>`;
    }

    if (mode === 'order') {
      const items = Array.isArray(question.items) ? question.items : [];
      const pool = items.map((item, index) => `<button type="button" class="tutor-order-item" data-tutor-order-add="${index}">
        <span class="tutor-order-text">${esc(item)}</span></button>`).join('');
      return `<div class="tutor-order">
        <p class="tutor-small">${esc(question.orderHint || '按正确顺序依次点选；点已选项目可移回。')}</p>
        <div class="tutor-order-cols">
          <div class="tutor-order-col">
            <p class="tutor-label">待排项</p>
            <div class="tutor-order-pool" data-tutor-order-pool>${pool}</div>
          </div>
          <div class="tutor-order-col">
            <p class="tutor-label">你的顺序</p>
            <div class="tutor-order-picked" data-tutor-order-picked></div>
          </div>
        </div>
        <div class="tutor-actions"><button type="button" class="btn" data-tutor-submit-order>提交</button></div>
      </div>`;
    }

    if (mode === 'pick') {
      const list = (question.options || []).map((option, index) => `<button type="button" class="tutor-choice" ${pickAttr}="${index}">
        <span class="tutor-letter">${index === 0 ? '①' : '②'}</span><span>${esc(option)}</span></button>`).join('');
      return `<div class="tutor-pick">
        <div class="tutor-choices" role="group">${list}</div>
        ${question.askReason
          ? `<label class="tutor-label" for="${blankAttr}-reason">用一句话说明理由（不判分）</label>
             <input type="text" id="${blankAttr}-reason" data-tutor-reason autocomplete="off" placeholder="${esc(question.reasonPlaceholder || '因为……')}">`
          : ''}
      </div>`;
    }

    // 四选一（旧题与 challenge）
    const choices = Array.isArray(question.choices) ? question.choices : [];
    return `<div class="tutor-choices" role="group">
      ${choices.map((choice, index) => `<button type="button" class="tutor-choice" ${pickAttr}="${index}">
        <span class="tutor-letter">${'ABCD'[index]}</span><span>${esc(choice)}</span></button>`).join('')}
    </div>`;
  }

  /* ------------------------------------------------------------------------
     三种「真回忆」题型的渲染
     ------------------------------------------------------------------------ */

  function reviewHTML(state) {
    const due = T.dueList(state, now());
    if (!due.length) {
      return `<section class="tutor-panel"><h2>复习队列</h2>
        <p class="tutor-note">现在没有到期的子技能。等级越高，下次复习间隔越长（M1 一天，M4 七天，M5 三周）。</p></section>`;
    }
    const rows = due.map((entry) => {
      const skill = T.skillById(entry.id);
      const days = T.overdueDays(entry);
      const skillData = skillState(state, entry.id);
      const lastFail = (skillData.checks || []).filter((c) => !c.ok).pop();
      const note = lastFail
        ? `<span class="tutor-small">上次没通过（${esc((T.questionById(lastFail.q) || {}).type || '检查')}）后退回到 M${entry.level}</span>`
        : '';
      return `<tr>
        <td>${esc(skill ? skill.title : entry.id)}${note}</td>
        <td>M${entry.level}</td>
        <td>${days > 0 ? '逾期 ' + days + ' 天' : '今天到期'}</td>
        <td><button type="button" class="link-btn" data-tutor-review="${esc(entry.id)}">现在复习</button></td>
      </tr>`;
    }).join('');
    return `<section class="tutor-panel"><h2>复习队列</h2>
      <p class="tutor-note">这些子技能按间隔到期了，逾期最久的排前面。复习题会随机抽，不会按章节顺序来——所以是「无预警」。失败一次降一级，连续两次降两级。</p>
      <div class="tablewrap"><table class="tutor-table">
        <thead><tr><th scope="col">子技能</th><th scope="col">等级</th><th scope="col">到期</th><th scope="col">操作</th></tr></thead>
        <tbody>${rows}</tbody>
      </table></div></section>`;
  }

  function stateBlockHTML(state) {
    const due = T.dueList(state, now());
    const encoded = T.encodeState(state, {
      date: new Date(now()).toISOString().slice(0, 10),
      due
    });
    return `<section class="tutor-panel" aria-labelledby="tutor-state-heading">
      <h2 id="tutor-state-heading">保存与恢复</h2>
      <p class="tutor-note">这段文本就是你的全部导师进度。换设备、换浏览器或者换一次对话，把它贴回来就能接着走。</p>
      <label class="tutor-label" for="tutor-state-out">导出（可直接复制）</label>
      <textarea id="tutor-state-out" data-tutor-state-out rows="9" readonly>${esc(encoded)}</textarea>
      <div class="tutor-actions"><button type="button" class="btn secondary" data-tutor-copy-state>复制这段</button></div>
      <label class="tutor-label" for="tutor-state-in">粘贴一段状态块，恢复进度</label>
      <textarea id="tutor-state-in" data-tutor-state-in rows="6" placeholder="${esc(T.STATE_HEADER)}"></textarea>
      <div class="tutor-actions">
        <button type="button" class="btn" data-tutor-import>导入并覆盖当前进度</button>
        <button type="button" class="btn ghost" data-tutor-reset>清除导师进度</button>
      </div>
      <div class="tutor-feedback" data-tutor-state-feedback role="status" aria-live="polite"></div>
    </section>`;
  }

  function diagnosticHTML(state) {
    const sequence = diagnosticSequence();
    const index = Math.min(state.diagIndex, sequence.length);
    if (index >= sequence.length) {
      const placed = T.progress(state, coveredSkills());
      return `<section class="tutor-panel"><h2>诊断完成</h2>
        <p class="tutor-note">已经按诊断结果排了起始位置：达标 ${placed.reached} / ${placed.total}。诊断只回答「从哪里开始」，不给出等级上限——后面每升一级都要靠两次独立检查。</p>
        <div class="tutor-actions"><button type="button" class="btn" data-tutor-start>开始练习</button></div>
      </section>`;
    }
    const question = sequence[index];
    const skill = T.skillById(question.skill);
    return `<section class="tutor-panel" aria-labelledby="tutor-diag-heading">
      <div class="tutor-qhead"><span class="tutor-tag">诊断 ${index + 1} / ${sequence.length}</span>
        <span class="tutor-tag ghost">${esc(skill ? skill.title : question.skill)}</span></div>
      <h2 id="tutor-diag-heading">先问几道，看看你从哪儿开始</h2>
      <p class="tutor-note">诊断期间不讲任何内容。答错也没关系：它只决定起点，不决定结论。</p>
      <p class="tutor-prompt">${esc(question.prompt)}</p>
      ${answerAreaHTML(question, { dataPick: 'data-tutor-diag-pick', dataBlank: 'data-tutor-diag-blank' })}
      <div class="tutor-feedback" data-tutor-diag-feedback role="status" aria-live="polite"></div>
    </section>`;
  }

  /* ------------------------------------------------------------------------
     组装与交互
     ------------------------------------------------------------------------ */

  let state = null;
  let root = null;

  /** 页面级反馈：放在题目卡片之外，所以重渲染之后仍然在。 */
  function setFeedback(message, tone) {
    const node = root && root.querySelector('[data-tutor-feedback]');
    if (!node) return;
    node.className = 'tutor-feedback tutor-feedback-page' + (tone ? ' is-' + tone : '');
    node.innerHTML = message;
  }

  /** 诊断面板自己的反馈：诊断期间页面级反馈区还没渲染出内容，就近显示更有用。 */
  function setDiagFeedback(message, tone) {
    const node = root && root.querySelector('[data-tutor-diag-feedback]');
    if (!node) { setFeedback(message, tone); return; }
    node.className = 'tutor-feedback' + (tone ? ' is-' + tone : '');
    node.innerHTML = message;
  }

  /**
   * 主面板：正在做的题 > 终评 > 下一个待练技能。
   *
   * 终评的判据是「全部达标」，不能写成「pickFocus 返回 null」——
   * 达标之后复习队列往往同时到期，pickFocus 会一直返回复习项，
   * 终评就永远轮不到显示。
   */
  function mainPanelHTML(state, question, focusSkill, progress) {
    if (question) return questionHTML(question, state);
    if (progress.complete) return finalAssessmentHTML(state);
    if (focusSkill) {
      return `<section class="tutor-panel"><h2>下一个：${esc(focusSkill.title)}</h2>
        <p class="tutor-note">${esc(focusSkill.ask)}</p>
        <div class="tutor-actions"><button type="button" class="btn" data-tutor-next="${esc(focusSkill.id)}">出题</button></div></section>`;
    }
    return finalAssessmentHTML(state);
  }

  function render() {
    if (!root) return;
    const due = T.dueList(state, now());
    // 分母只算「已经出题」的子技能：阶段 2 铺满之后这里会自动变成全部 33 个，
    // 而不是提前把还没题目的子技能算成「未达标」。
    const progress = T.progress(state, coveredSkills());
    const focusSkill = state.focus ? T.skillById(state.focus) : null;
    const question = state.activeQuestion ? T.questionById(state.activeQuestion) : null;
    // activeQuestion 指向一道不存在的题（改过题库、导入过旧状态）时清掉它，
    // 否则视图会停在「有一道题」却渲染不出东西的状态，且每次刷新都一样。
    if (state.activeQuestion && !question) {
      state.activeQuestion = null;
      state.revealed = 0;
      saveState(state);
    }

    root.innerHTML = `<div class="tutor-page">
      <p class="eyebrow">TUTOR MODE · 导师工具包</p>
      <h1 class="chapter-title">先诊断，再追问，最后看证据。</h1>
      <p class="sources-intro">这一页不讲课。它记录你会什么、什么时候该复习、哪些还站不住。追问与判卷由你的导师（人或 agent）负责；站内只做题库、排位与调度，所以它不会假装自己能判分。</p>

      <div class="tutor-statusbar">
        <span><strong>${progress.reached}</strong> / ${progress.total} 达到 M${progress.target}</span>
        <span>复习到期 <strong>${due.length}</strong></span>
        <span>目标 <strong>M${state.target}</strong></span>
        <button type="button" class="link-btn" data-tutor-target="${state.target === 4 ? 5 : 4}">${state.target === 4 ? '改为全部掌握（M5）' : '改回默认目标（M4）'}</button>
      </div>

      ${state.diagDone ? mainPanelHTML(state, question, focusSkill, progress) : diagnosticHTML(state)}

      <div class="tutor-feedback tutor-feedback-page" data-tutor-feedback role="status" aria-live="polite"></div>

      ${reviewHTML(state)}
      ${integrativeHTML(state)}
      ${skillMapHTML(state)}
      ${stateBlockHTML(state)}
    </div>`;

    // 让 A11y 焦点落到新内容上，但不要滚动跳跃。
    const heading = root.querySelector('.chapter-title');
    if (heading) heading.setAttribute('tabindex', '-1');
  }

  /**
   * 题目在等级判定里算哪种类型。
   *
   * 题库用 `adversarial: true` 标记对抗题（它的展示形态仍是 challenge），
   * 而 M5 的判定要求一条独立的 adversarial 记录。这里做映射：
   * 不映射的话，真实题库永远产生不出 type === 'adversarial' 的证据，
   * M5 就成了一个代码里存在、数据上不可达的分支。
   */
  function checkTypeOf(question) {
    return question && question.adversarial === true && question.type !== 'produce'
      ? 'adversarial'
      : (question ? question.type : 'recall');
  }

  /** 记录一次作答（非诊断），更新等级与复习时间。 */
  function grade(question, ok, hint, verdict) {
    const at = now();
    const next = T.applyCheck(skillState(state, question.skill), {
      q: question.id, type: checkTypeOf(question), ok, hint: Boolean(hint), at
    });
    state.skills[question.skill] = next;
    state.activeQuestion = null;
    state.revealed = 0;
    state.focus = pickFocus(state);
    saveState(state);

    const skillLabel = (T.skillById(question.skill) || {}).title || question.skill;
    const level = next.level;
    if (ok) {
      // 「→ M0」在只答对一道时会出现，读起来像「答对却没升级」。
      // 明明规则如此，但文案得说清还差什么，否则看起来像 Bug。
      const passed = T.passedSet(next);
      const unprompted = T.unpromptedSet(next);
      const hintNote = (!hint && unprompted.size === 0)
        ? '这次展开过提示，所以还不算无提示回忆。'
        : '';
      const progressNote = passed.size < 2
        ? `这是第 ${passed.size} 次独立通过，还差 ${2 - passed.size} 次才能升级。`
        : (unprompted.size < 1
          ? '两次都靠提示，先升到 M2；再不看提示通过一次可到 M3。'
          : `已通过 ${passed.size} 道不同的题。`);
      const levelNote = level > 0 ? ` → M${level}` : '（本次未升级）';
      return {
        tone: 'good',
        html: `<strong>记下了：${esc(skillLabel)}${levelNote}。</strong>`
          + `<span class="why">${esc(progressNote)}${esc(hintNote)}</span>`
          + `<span class="why">${esc(question.why)}</span>`
      };
    }
    // 降级必须说清两件事：退回到哪一级、以及为什么。
    // 只报「降到 M2」而不说原因，学习者无法判断是知识缺口还是粗心。
    const previous = T.questionById(question.id);
    const reason = previous && previous.why ? esc(previous.why) : '这道题没答对。';
    // 填空错在哪一空要说出来，否则「两个空错了一个」无法定位。
    const wrongBlank = verdict && Array.isArray(verdict.parts)
      ? verdict.parts.findIndex((part) => !part.ok)
      : -1;
    const blankNote = wrongBlank >= 0
      ? `第 ${wrongBlank + 1} 个空不对。`
      : '';
    const reearn = next.fails >= 2
      ? '连续两次没通过，这次降了两级。之前的升级证据已作废，要重新挣回来。'
      : '这次降了一级。上一次失败之前的升级证据已作废，要重新挣回来。';
    return {
      tone: 'warm',
      html: `<strong>没通过，${esc(skillLabel)} 退回到 M${level}。</strong>`
        + `<span class="why">${esc(blankNote)}${reason}</span>`
        + `<span class="why">${esc(reearn)}再答对两道不同的题、其中至少一道不看提示，才能升回去。</span>`
    };
  }

  function onPick(index) {
    const question = T.questionById(state.activeQuestion);
    if (!question || question.type === 'produce') return;
    const verdict = T.checkResponse(question, index);
    const hint = state.revealed > 0;
    const result = grade(question, verdict.ok, hint);
    render();
    setFeedback(result.html, result.tone);
  }

  /** 收集填空区的作答，保持与 blanks 同序；空着的填空返回空串。 */
  function readFillAnswers(question) {
    const blanks = Array.isArray(question.blanks) ? question.blanks : [];
    return blanks.map((blank, index) => {
      const input = root.querySelector('[data-tutor-blank="' + index + '"]');
      return input ? input.value : '';
    });
  }

  /** 提交填空。未填满时不判分，避免「三个空只填一个」被判成错。 */
  function onSubmitFill() {
    const question = T.questionById(state.activeQuestion);
    if (!question) return;
    const answers = readFillAnswers(question);
    if (answers.every((value) => !String(value).trim())) {
      setFeedback('<strong>还没填。</strong>先写下你的判断，再提交。', 'warm');
      return;
    }
    const verdict = T.checkResponse(question, answers);
    const hint = state.revealed > 0;
    const result = grade(question, verdict.ok, hint, verdict);
    render();
    setFeedback(result.html, result.tone);
  }

  /** 读排序区当前顺序（存的是原始项目下标）。 */
  function readOrderAnswers() {
    return Array.from(root.querySelectorAll('[data-tutor-order-picked] [data-tutor-order-item]'))
      .map((node) => Number(node.dataset.tutorOrderItem));
  }

  function onSubmitOrder() {
    const question = T.questionById(state.activeQuestion);
    if (!question) return;
    const order = readOrderAnswers();
    const total = Array.isArray(question.items) ? question.items.length : 0;
    if (order.length < total) {
      setFeedback('<strong>还没排完。</strong>把 ' + total + ' 项都点上再提交。', 'warm');
      return;
    }
    const verdict = T.checkResponse(question, order);
    const hint = state.revealed > 0;
    const result = grade(question, verdict.ok, hint, verdict);
    render();
    setFeedback(result.html, result.tone);
  }

  /* 排序的点击排序：待排区 ↔ 已选区之间移动。 */
  function onOrderAdd(index) {
    const pool = root.querySelector('[data-tutor-order-pool]');
    const picked = root.querySelector('[data-tutor-order-picked]');
    if (!pool || !picked) return;
    const node = pool.querySelector('[data-tutor-order-add="' + index + '"]');
    if (!node) return;
    node.dataset.tutorOrderItem = String(index);
    node.removeAttribute('data-tutor-order-add');
    node.classList.add('is-picked');
    picked.appendChild(node);
  }

  function onOrderRemove(index) {
    const pool = root.querySelector('[data-tutor-order-pool]');
    const picked = root.querySelector('[data-tutor-order-picked]');
    if (!pool || !picked) return;
    const node = picked.querySelector('[data-tutor-order-item="' + index + '"]');
    if (!node) return;
    node.dataset.tutorOrderAdd = String(index);
    node.removeAttribute('data-tutor-order-item');
    node.classList.remove('is-picked');
    pool.appendChild(node);
  }

  function onProduceGrade(pass) {
    const question = T.questionById(state.activeQuestion);
    if (!question) return;
    const result = grade(question, pass, state.revealed > 0);
    render();
    setFeedback(result.html, result.tone);
  }

  function onDiagPick(response) {
    const sequence = diagnosticSequence();
    const question = sequence[state.diagIndex];
    if (!question) return;
    const ok = T.checkResponse(question, response).ok;
    const answers = (state.diagAnswers || []).concat([{
      q: question.id, skill: question.skill, weight: question.weight, ok
    }]);
    state.diagAnswers = answers;
    state.diagIndex += 1;

    if (state.diagIndex >= sequence.length) {
      const placed = T.applyPlacement({ skills: state.skills }, answers, now());
      state.skills = placed.skills;
      state.placedAt = placed.placedAt;
      state.diagDone = true;
      state.focus = pickFocus(state);
      state.diagAnswers = [];
      saveState(state);
      render();
      setDiagFeedback(`<strong>诊断完成。</strong><span class="why">${esc(question.why)}</span>`, ok ? 'good' : 'warm');
      return;
    }
    saveState(state);
    render();
    setDiagFeedback(ok ? '<strong>对。</strong>下一道。' : '<strong>这道不对。</strong>下一道——诊断期间先不解释，等你自己发现矛盾。', ok ? 'good' : 'warm');
  }

  function copyToClipboard(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(text).then(() => setFeedback('<strong>已复制。</strong>粘贴到新会话即可续上。', 'good'),
          () => setFeedback('<strong>复制失败。</strong>请手动选中文本复制。', 'warm'));
        return;
      }
    } catch (error) { /* 落到手动复制 */ }
    setFeedback('<strong>当前环境不允许自动复制。</strong>请手动选中上面那段文本。', 'warm');
  }

  function onClick(event) {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;

    const hint = target.closest('[data-tutor-hint]');
    if (hint) {
      state.revealed = Math.min((state.revealed || 0) + 1, 3);
      saveState(state);
      render();
      setFeedback('<strong>看了提示。</strong>这一次答对不计入「无提示回忆」。', 'warm');
      return;
    }

    const pick = target.closest('[data-tutor-pick]');
    if (pick) { onPick(Number(pick.dataset.tutorPick)); return; }

    const orderAdd = target.closest('[data-tutor-order-add]');
    if (orderAdd) { onOrderAdd(Number(orderAdd.dataset.tutorOrderAdd)); return; }

    const orderRemove = target.closest('[data-tutor-order-item]');
    if (orderRemove && orderRemove.closest('[data-tutor-order-picked]')) {
      onOrderRemove(Number(orderRemove.dataset.tutorOrderItem));
      return;
    }

    const gradeButton = target.closest('[data-tutor-grade]');
    if (gradeButton) { onProduceGrade(gradeButton.dataset.tutorGrade === 'pass'); return; }

    const diagPick = target.closest('[data-tutor-diag-pick]');
    if (diagPick) { onDiagPick(Number(diagPick.dataset.tutorDiagPick)); return; }

    // 诊断 / 终评 / 练习共用同一套「提交」按钮，按当前所处路径分派。
    // 三条路径的按钮长得一样，但作答的去处不同，所以只能在点击时判断。
    if (target.closest('[data-tutor-submit-fill]') || target.closest('[data-tutor-submit-order]')) {
      if (!state.diagDone) { submitDiagAnswer(); return; }
      if (isFinalOpen()) { submitFinalAnswer(); return; }
      if (target.closest('[data-tutor-submit-fill]')) onSubmitFill();
      else onSubmitOrder();
      return;
    }

    const nextButton = target.closest('[data-tutor-next]');
    if (nextButton) {
      const skillId = nextButton.dataset.tutorNext;
      const question = pickQuestion(state, skillId);
      state.focus = skillId;
      state.activeQuestion = question ? question.id : null;
      state.revealed = 0;
      saveState(state);
      render();
      return;
    }

    const start = target.closest('[data-tutor-start]');
    if (start) {
      state.focus = pickFocus(state);
      state.activeQuestion = null;
      saveState(state);
      render();
      setFeedback('<strong>开始练习。</strong>先出最没把握的那一个。', 'good');
      return;
    }

    const integ = target.closest('[data-tutor-integ]');
    if (integ) {
      const skillId = integ.dataset.tutorInteg;
      const passed = T.passedSet(skillState(state, skillId));
      const question = T.questionsOf(skillId).find((q) => !passed.has(q.id));
      if (question) {
        state.activeQuestion = question.id;
        state.revealed = 0;
        saveState(state);
        render();
      }
      return;
    }

    const review = target.closest('[data-tutor-review]');
    if (review) {
      const skillId = review.dataset.tutorReview;
      const question = pickQuestion(state, skillId);
      state.focus = skillId;
      state.activeQuestion = question ? question.id : null;
      state.revealed = 0;
      saveState(state);
      render();
      return;
    }

    const target2 = target.closest('[data-tutor-target]');
    if (target2) {
      state.target = Number(target2.dataset.tutorTarget) === 5 ? 5 : 4;
      saveState(state);
      render();
      return;
    }

    if (target.closest('[data-tutor-copy-state]')) {
      const out = root.querySelector('[data-tutor-state-out]');
      copyToClipboard(out ? out.value : '');
      return;
    }

    if (target.closest('[data-tutor-import]')) {
      const input = root.querySelector('[data-tutor-state-in]');
      const parsed = T.decodeState(input ? input.value : '');
      if (!parsed.ok || !parsed.state) {
        setStateFeedback('<strong>导入失败。</strong>' + esc((parsed.warnings || []).join(' ')), 'bad');
        return;
      }
      // decodeState 不认识题库，证据的类型统一记成 recall。
      // 这里按题目 id 补回真实类型，否则导入后 produce / 对抗题的证据会丢，
      // M5 就重建不出来了（等级虽然还在，但那只是 M 行的数字）。
      for (const id of Object.keys(parsed.state.skills)) {
        const skill = parsed.state.skills[id];
        for (const check of skill.checks) {
          const original = T.questionById(check.q);
          if (original) check.type = checkTypeOf(original);
        }
      }
      state.skills = parsed.state.skills;
      state.target = parsed.state.target;
      state.misconceptions = parsed.state.misconceptions;
      state.diagDone = Object.keys(state.skills).length > 0;
      state.activeQuestion = null;
      state.revealed = 0;
      state.focus = pickFocus(state);
      saveState(state);
      render();
      const warn = (parsed.warnings || []).length
        ? '<span class="why">' + esc(parsed.warnings.join(' ')) + '</span>' : '';
      setStateFeedback('<strong>已导入。</strong>等级与误区都覆盖成文件里的值。' + warn, 'good');
      return;
    }

    // ---- 终评交互 ----
    const finalPick = target.closest('[data-tutor-final-pick]');
    if (finalPick) {
      const final = loadFinal();
      const qid = finalPick.dataset.tutorFinalPick;
      // 选中的下标就是这一题的作答：四选一与二选一都是标量，
      // 填空与排序走下面的提交按钮（它们是数组）。
      final.answers[qid] = Number(finalPick.dataset.index);
      saveFinal(final);
      render();
      return;
    }

    const finalGrade = target.closest('[data-tutor-final-grade]');
    if (finalGrade) {
      const final = loadFinal();
      const area = root.querySelector('[data-tutor-integrative]');
      if (area) final.integrative = area.value;
      final.graded[INTEGRATIVE.id] = finalGrade.dataset.tutorFinalGrade === 'pass';
      saveFinal(final);
      render();
      setFeedback(final.graded[INTEGRATIVE.id]
        ? '<strong>整合题已记为通过。</strong>'
        : '<strong>整合题记为未通过。</strong>看清要点清单里哪一条没过，再写一次。', final.graded[INTEGRATIVE.id] ? 'good' : 'warm');
      return;
    }

    if (target.closest('[data-tutor-final-reset]')) {
      if (!window.confirm('重做终评？只清除终评答案，子技能等级与复习队列不受影响。')) return;
      try { window.localStorage.removeItem(FINAL_KEY); } catch (error) { /* file:// */ }
      render();
      return;
    }

    if (target.closest('[data-tutor-reset]')) {
      if (!window.confirm('清除导师模式的全部进度（等级、复习队列、误区）？阅读模式的进度不受影响。')) return;
      state = defaultState();
      saveState(state);
      render();
      return;
    }
  }

  function setStateFeedback(message, tone) {
    const node = root && root.querySelector('[data-tutor-state-feedback]');
    if (!node) return;
    node.className = 'tutor-feedback' + (tone ? ' is-' + tone : '');
    node.innerHTML = message;
  }

  /** 供 app.js 调用的入口：挂载视图并绑定一次性委托。 */
  function mount(container) {
    root = container;
    state = loadState();
    if (state.diagDone && !state.focus) state.focus = pickFocus(state);
    render();
    container.addEventListener('click', onClick);
    return () => { container.removeEventListener('click', onClick); root = null; };
  }

  FM.tutor.view = { mount, STORE_KEY, defaultState, pickFocus, pickQuestion, diagnosticSequence };
})();
