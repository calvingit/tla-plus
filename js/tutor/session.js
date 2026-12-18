/*
 * tutor/session.js — 导师层的纯逻辑：排位、升级判定、复习调度、状态块编解码。
 *
 * 全部是纯函数，不碰 DOM、不读时钟。时间一律由调用方以毫秒时间戳传入，
 * 这样「逾期 30 天」这类情形可以在 Node 里直接构造出来测试。
 *
 * 规则（对应 docs/tutor-toolkit-plan.md §4，严格照 socratic-tutor 的评估纪律）：
 *   1. 等级只由「已判定的检查」提升，且需要 ≥2 次独立检查（不同题目的 id）。
 *   2. 其中至少 1 次必须是无提示回忆：作答时没有展开提示，且不是刚讲完就重测。
 *   3. 自评（type: 'self'）永不单独构成升级证据，也不改等级。
 *   4. 失败一次降一级；连续两次失败降两级。
 *   5. M5 需要 produce 类通过，且通过一道对抗题（adversarial）。
 */
(() => {
  'use strict';

  const FM = (window.FM = window.FM || {});
  const tutor = (FM.tutor = FM.tutor || {});

  const LEVEL_MAX = 5;
  const LEVEL_LABEL = ['没听过', '听过', '能跟上', '有提示能做', '能独立做', '能讲清并处理边界'];
  const GRADED = new Set(['recall', 'challenge', 'produce', 'adversarial']);

  /** 复习间隔（毫秒）。等级越高，间隔越长；M0/M1 第二天就回来。 */
  const INTERVAL_DAYS = [1, 1, 2, 4, 7, 21];
  const DAY = 24 * 60 * 60 * 1000;

  const clampLevel = (value) => Math.max(0, Math.min(LEVEL_MAX, Math.trunc(Number(value) || 0)));

  function emptySkill() {
    return { level: 0, checks: [], next: 0, fails: 0, placed: false, resetAt: 0 };
  }

  /** 从存储里读出的对象补齐字段，不改原对象。 */
  function normalizeSkill(raw) {
    const skill = emptySkill();
    if (!raw || typeof raw !== 'object') return skill;
    skill.level = clampLevel(raw.level);
    skill.fails = Math.max(0, Math.trunc(Number(raw.fails) || 0));
    skill.next = Number.isFinite(raw.next) ? raw.next : 0;
    skill.placed = raw.placed === true;
    // resetAt：最近一次失败的时刻。降级必须留下来，否则下一次答对旧题
    // 会把等级直接拉回历史最高，降级就只是「一道题的错觉」。
    skill.resetAt = Number.isFinite(raw.resetAt) ? raw.resetAt : 0;
    skill.checks = Array.isArray(raw.checks)
      ? raw.checks.filter((c) => c && typeof c.q === 'string').map((c) => {
          const entry = {
            q: c.q,
            type: GRADED.has(c.type) ? c.type : 'recall',
            ok: c.ok === true,
            hint: c.hint === true,
            at: Number.isFinite(c.at) ? c.at : 0
          };
          // 二选一题的「说明理由」不判分，但要留下来给导师看。
          // 不保存等于让人白写：提交之后那段文字凭空消失。
          if (typeof c.reason === 'string' && c.reason) entry.reason = c.reason;
          return entry;
        })
      : [];
    return skill;
  }

  /* ------------------------------------------------------------------------
     升级判定
     ------------------------------------------------------------------------ */

  /**
   * 通过过的不同题目 id。同一道题做对两次不算两次独立检查。
   *
   * 只算 resetAt 之后的证据：失败过一次就作废之前的旧证据，
   * 等级必须用新证据重新挣回来。否则「降级」会被下一次答对旧题瞬间撤销。
   */
  function passedSet(skill) {
    const set = new Set();
    const since = skill.resetAt || 0;
    for (const check of skill.checks) {
      if (check.ok && GRADED.has(check.type) && check.at >= since) set.add(check.q);
    }
    return set;
  }

  /** 无提示通过的题目 id。提示展开过的那次不算「无提示回忆」。 */
  function unpromptedSet(skill) {
    const set = new Set();
    const since = skill.resetAt || 0;
    for (const check of skill.checks) {
      if (check.ok && !check.hint && GRADED.has(check.type) && check.at >= since) set.add(check.q);
    }
    return set;
  }

  /**
   * 当前证据允许的最高等级。这是「该不该升」的唯一判据：
   * 两次独立通过给 M3；再加一次无提示的通过给 M4；M5 另需 produce + 对抗题。
   */
  function earnedLevel(skill) {
    const passed = passedSet(skill);
    const unprompted = unpromptedSet(skill);
    const since = skill.resetAt || 0;
    const hasProduce = skill.checks.some((c) => c.type === 'produce' && c.ok && c.at >= since);
    const hasAdversarial = skill.checks.some((c) => c.type === 'adversarial' && c.ok && c.at >= since);

    if (passed.size < 2) return 0;
    if (unprompted.size < 1) return 2;          // 两次都靠提示：只能算「有提示能做」
    if (passed.size < 3) return 3;
    if (hasProduce && hasAdversarial) return 5;
    return 4;
  }

  /**
   * 记录一次作答，返回新的子技能状态（不修改入参）。
   * record: { q, type, ok, hint, at }
   * type 为 'self' 时只记录，不改等级。
   */
  function applyCheck(skill, record) {
    const next = normalizeSkill(skill);
    const at = Number.isFinite(record && record.at) ? record.at : 0;
    const type = record && record.type === 'self' ? 'self' : (GRADED.has(record && record.type) ? record.type : 'recall');
    const ok = Boolean(record && record.ok);

    const check = { q: String(record && record.q || ''), type, ok, hint: Boolean(record && record.hint), at };
    // 理由只留痕，不参与判级（earnedLevel 不读它）。
    if (record && typeof record.reason === 'string' && record.reason) check.reason = record.reason;
    next.checks = next.checks.concat([check]);

    // 自评不改等级、不改进度，只留痕。
    if (type === 'self') return next;

    if (ok) {
      next.fails = 0;
      const earned = earnedLevel(next);
      if (earned > next.level) next.level = earned;
      next.next = at + INTERVAL_DAYS[clampLevel(next.level)] * DAY;
      return next;
    }

    next.fails += 1;
    const drop = next.fails >= 2 ? 2 : 1;
    next.level = clampLevel(next.level - drop);
    // 作废此前的升级证据：等级只能靠失败之后的新证据重新挣回来。
    // 不记这一笔，答对一道旧题就会把等级弹回历史最高，降级失去意义。
    next.resetAt = at;
    // 失败后立即回到队列：逾期时间设成「现在」，下一页就能看到。
    next.next = at;
    return next;
  }

  /* ------------------------------------------------------------------------
     诊断序列
     ------------------------------------------------------------------------ */

  const DIAG_PHASES = [1, 2, 3, 4, 5, 6];
  const DIAG_LEVELS = [1, 2, 3, 3, 3, 3];

  /**
   * 诊断序列：每个阶段一道，难度按题目的 weight 逐级上升，到 M3 封顶。
   *
   * 早期版本用「前四阶段出 recall、后两阶段出 challenge」来制造难度梯度。
   * 那等于把题型当难度的代理：一旦 weight 被逐题标定（recall 里也有 3，
   * challenge 里也有 1），按题型选题就会挑出比预期更容易或更难的题，
   * 「跨易到难」变成装饰。所以现在按 weight 选，题型不再是依据。
   *
   * 目标曲线 [1,2,3,3,3,3] 而非 [1,1,1,2,2,3] 的理由：
   * 诊断的用途是判断「从哪儿开始」，前两题筛掉完全没基础的，后面就一口气
   * 探到上限 M3。逐级只爬一档会让 6 道题里有 3 道在重复验证同一件事。
   *
   * 每个阶段内部：先找 weight 最接近目标档的题；同档内优先 recall（作答更省时），
   * 其次避开对抗题（对抗题留给 M5 判定，不该在诊断里消耗掉）。
   * 找不到该档就取不超过目标的最高档，再不行取该档最低的——总之不跳过这个阶段。
   */
  function diagnosticSequence() {
    const out = [];
    const used = new Set();
    for (let i = 0; i < DIAG_PHASES.length; i += 1) {
      const phase = DIAG_PHASES[i];
      const want = DIAG_LEVELS[i];
      const skills = tutor.skillsOfPhase(phase);
      const pool = [];
      for (const skill of skills) {
        for (const question of tutor.questionsOf(skill.id)) {
          if (question.type === 'produce') continue;   // 站内不能判分
          if (!tutor.isMachineGradable(question)) continue;
          if (used.has(question.id)) continue;
          pool.push(question);
        }
      }
      if (!pool.length) continue;

      // 排序键：与目标档的距离 → 是否对抗题 → 是否 recall → id（保证稳定）
      const score = (question) => [
        Math.abs(question.weight - want),
        question.adversarial === true ? 1 : 0,
        question.type === 'recall' ? 0 : 1,
        question.id
      ];
      pool.sort((a, b) => {
        const sa = score(a);
        const sb = score(b);
        for (let k = 0; k < sa.length; k += 1) {
          if (sa[k] < sb[k]) return -1;
          if (sa[k] > sb[k]) return 1;
        }
        return 0;
      });

      // 优先取 weight 恰好等于目标的；否则取最接近的（上面的排序已经保证）。
      const picked = pool[0];
      used.add(picked.id);
      out.push(picked);
    }
    return out;
  }

  /* ------------------------------------------------------------------------
     诊断排位
     ------------------------------------------------------------------------ */

  /**
   * 把诊断答案换算成初始等级。
   * answers: [{ q, skill, weight, ok }]，weight 是这道题能证明的等级（1..4）。
   * 每个子技能取「答对的最高 weight」；一题都没对就记 0，并标记 placed=false，
   * 表示这个位置没有依据，不能当成「已经会了」。
   */
  function placement(answers) {
    const result = {};
    for (const answer of (answers || [])) {
      if (!answer || typeof answer.skill !== 'string') continue;
      const weight = clampLevel(answer.weight);
      const slot = result[answer.skill] || (result[answer.skill] = { level: 0, placed: false, answered: 0 });
      slot.answered += 1;
      if (answer.ok === true) {
        slot.placed = true;
        if (weight > slot.level) slot.level = weight;
      }
    }
    return result;
  }

  /** 诊断结束后写进状态：只写有依据的那些，其余保持 M0 且 placed=false。 */
  function applyPlacement(state, answers, now) {
    const placed = placement(answers);
    const at = Number.isFinite(now) ? now : 0;
    const skills = Object.assign({}, state && state.skills);
    for (const id of Object.keys(placed)) {
      const skill = normalizeSkill(skills[id]);
      skill.level = placed[id].level;
      skill.placed = placed[id].placed;
      skill.next = at + INTERVAL_DAYS[skill.level] * DAY;
      skills[id] = skill;
    }
    return Object.assign({}, state, { skills, placedAt: at });
  }

  /* ------------------------------------------------------------------------
     复习队列
     ------------------------------------------------------------------------ */

  /** 到期待复习的子技能，逾期最久的排前面。 */
  function dueList(state, now) {
    const skills = (state && state.skills) || {};
    const at = Number.isFinite(now) ? now : 0;
    return Object.keys(skills)
      .map((id) => ({ id, skill: normalizeSkill(skills[id]) }))
      // 导入的状态块只有等级、没有逐题证据，也必须进复习队列——
      // 否则迁移过来之后那份进度永远不再被复习、也不再降级。
      .filter((item) => (item.skill.checks.length > 0 || item.skill.level > 0) && item.skill.next <= at)
      .sort((a, b) => a.skill.next - b.skill.next || a.id.localeCompare(b.id))
      .map((item) => ({
        id: item.id,
        level: item.skill.level,
        overdueMs: at - item.skill.next
      }));
  }

  function overdueDays(entry) {
    return Math.floor((entry.overdueMs || 0) / DAY);
  }

  /* ------------------------------------------------------------------------
     技能地图
     ------------------------------------------------------------------------ */

  function bar(level) {
    const filled = '█'.repeat(level) + '░'.repeat(LEVEL_MAX - level);
    return '[' + filled + ']';
  }

  /** 总体完成度：目标级达标数 / 全部子技能数。 */
  function progress(state, skills) {
    const list = skills || tutor.skills || [];
    const map = (state && state.skills) || {};
    const target = (state && state.target) || 4;
    let reached = 0;
    let sum = 0;
    for (const skill of list) {
      const level = normalizeSkill(map[skill.id]).level;
      sum += level;
      if (level >= target) reached += 1;
    }
    const total = list.length || 1;
    return {
      target,
      reached,
      total,
      percent: Math.round((sum / (total * LEVEL_MAX)) * 100),
      complete: reached === list.length
    };
  }

  /* ------------------------------------------------------------------------
     状态块编解码（对应 skill 的 save state / resume from:）
     ------------------------------------------------------------------------ */

  const STATE_HEADER = 'TUTOR-STATE v1';

  function oneLine(text) {
    return String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
  }

  /**
   * 导出成一段可粘贴文本。字段顺序固定，方便人读，也方便 diff。
   * 只导出有记录的项，避免把 33 行 M0 塞给人看。
   */
  function encodeState(state, options) {
    const opts = options || {};
    const skills = (state && state.skills) || {};
    const lines = [STATE_HEADER];
    lines.push('topic: ' + oneLine(opts.topic || '软件正确性：从测试到形式化验证'));
    if (opts.date) lines.push('date: ' + oneLine(opts.date));
    lines.push('target: M' + ((state && state.target) || 4));

    const levels = [];
    const done = [];
    const evidence = [];
    for (const id of Object.keys(skills).sort()) {
      const skill = normalizeSkill(skills[id]);
      // 只要有等级就要导出：诊断排位与导入恢复都可能只有等级、没有逐题证据。
      // 用 checks 是否为空当条件，会让「导入后再导出」把整块进度清空。
      if (!skill.checks.length && !(skill.level > 0)) continue;
      levels.push(id + '=M' + skill.level);
      if (skill.level >= ((state && state.target) || 4)) done.push(id);

      // E 行：通过的题目 id，末尾带 * 表示那次是无提示通过。
      // 有了它，导入后才能重算 passedSet / earnedLevel，而不是只剩一个孤立等级。
      const passed = [];
      for (const check of skill.checks) {
        if (!check.ok || !GRADED.has(check.type)) continue;
        const mark = check.hint ? '' : '*';
        const token = check.q + mark;
        if (passed.indexOf(token) < 0) passed.push(token);
      }
      if (passed.length) evidence.push(id + '=' + passed.join(','));
    }
    lines.push('M: ' + (levels.join(' ') || '—'));
    if (evidence.length) lines.push('E: ' + evidence.join(' '));

    // R 行：失败作废点（resetAt）。
    // 不导出它的话，往返之后 ReadLevel 会拿全部历史证据重算，
    // 降级当场被撤回——M 行写着 M2，重新算出来却是 M4。
    const resets = [];
    for (const id of Object.keys(skills).sort()) {
      const skill = normalizeSkill(skills[id]);
      if (skill.resetAt > 0) resets.push(id + '=' + skill.resetAt);
    }
    if (resets.length) lines.push('R: ' + resets.join(' '));
    lines.push('MISS: ' + (Object.keys((state && state.misconceptions) || {}).sort()
      .map((id) => id + '=' + oneLine(state.misconceptions[id])).join(' | ') || '—'));
    lines.push('DONE: ' + (done.join(' ') || '—'));
    if (Array.isArray(opts.due) && opts.due.length) {
      lines.push('DUE: ' + opts.due.map((entry) => entry.id).join(' '));
    }
    return lines.join('\n');
  }

  /**
   * 解析状态块。任何一行读不懂就跳过整行，并把原因放进 warnings ——
   * 不静默吞掉，也不因为一行坏了就丢弃整块（学习者手里只有这一份）。
   */
  function decodeState(text) {
    const warnings = [];
    const raw = String(text == null ? '' : text);
    const lines = raw.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    if (!lines.length) return { ok: false, warnings: ['内容是空的。'], state: null };
    if (lines[0] !== STATE_HEADER) {
      warnings.push('第一行不是 ' + STATE_HEADER + '，已忽略。');
    }

    const skills = {};
    const misconceptions = {};
    let target = 4;

    for (const line of lines.slice(1)) {
      const at = line.indexOf(':');
      if (at < 0) { warnings.push('读不懂这一行：' + line); continue; }
      const key = line.slice(0, at).trim();
      const value = line.slice(at + 1).trim();

      if (key === 'target') {
        const match = /^M?([0-5])$/.exec(value);
        if (match) target = Number(match[1]);
        else warnings.push('目标级读不懂：' + value);
        continue;
      }
      if (key === 'M') {
        if (value === '—' || value === '-') continue;
        for (const token of value.split(/\s+/)) {
          const match = /^([\w.-]+)=M?([0-5])$/.exec(token);
          if (!match) { warnings.push('等级读不懂：' + token); continue; }
          const skill = normalizeSkill(skills[match[1]]);
          skill.level = Number(match[2]);
          skill.placed = true;
          skills[match[1]] = skill;
        }
        continue;
      }
      if (key === 'E') {
        if (value === '—' || value === '-') continue;
        for (const entry of value.split(' ')) {
          const eq = entry.indexOf('=');
          if (eq < 0) { warnings.push('证据读不懂：' + entry); continue; }
          const skillId = entry.slice(0, eq).trim();
          const skill = normalizeSkill(skills[skillId]);
          for (const token of entry.slice(eq + 1).split(',')) {
            const raw2 = token.trim();
            if (!raw2) continue;
            const unprompted = raw2.endsWith('*');
            const qid = unprompted ? raw2.slice(0, -1) : raw2;
            if (!qid) { warnings.push('证据读不懂：' + raw2); continue; }
            skill.checks.push({
              q: qid,
              // 题目的真实题型由 view 层按 id 补全；这里先记 recall，
              // 花括号里的 ok 与 hint 才是决定等级的关键。
              type: 'recall',
              ok: true,
              hint: !unprompted,
              at: 0
            });
          }
          skills[skillId] = skill;
        }
        continue;
      }
      if (key === 'R') {
        if (value === '—' || value === '-') continue;
        for (const token of value.split(/\s+/)) {
          const eq = token.indexOf('=');
          if (eq < 0) { warnings.push('作废点读不懂：' + token); continue; }
          const skillId = token.slice(0, eq).trim();
          const at = Number(token.slice(eq + 1));
          if (!Number.isFinite(at)) { warnings.push('作废点读不懂：' + token); continue; }
          const skill = normalizeSkill(skills[skillId]);
          skill.resetAt = at;
          skills[skillId] = skill;
        }
        continue;
      }
      if (key === 'MISS') {
        if (value === '—' || value === '-') continue;
        for (const chunk of value.split('|')) {
          const at2 = chunk.indexOf('=');
          if (at2 < 0) { warnings.push('误区读不懂：' + chunk.trim()); continue; }
          misconceptions[chunk.slice(0, at2).trim()] = oneLine(chunk.slice(at2 + 1));
        }
        continue;
      }
      // DONE / DUE / date / topic 是给人读的摘要，导入时按 M 重建，不单独消费。
    }

    return {
      ok: true,
      warnings,
      state: { v: 1, target, skills, misconceptions, placedAt: 0, imported: true }
    };
  }

  /* ------------------------------------------------------------------------
     Prompt 阶梯：三道提示的默认文案由题型决定，题目可以覆盖。
     ------------------------------------------------------------------------ */

  const HINT_LADDER = [
    '先别看解析。回到问题本身：这个结论要成立，需要哪些前提？',
    '把范围收窄一步：如果只考虑最简单的那一种情形，结论还成立吗？',
    '直接说结论，然后换一个角度重新验证。'
  ];

  function hintAt(index) {
    return HINT_LADDER[Math.max(0, Math.min(HINT_LADDER.length - 1, Math.trunc(index) || 0))];
  }

  tutor.diagnosticSequence = diagnosticSequence;
  tutor.DIAG_LEVELS = DIAG_LEVELS;
  tutor.LEVEL_MAX = LEVEL_MAX;
  tutor.LEVEL_LABEL = LEVEL_LABEL;
  tutor.INTERVAL_DAYS = INTERVAL_DAYS;
  tutor.DAY = DAY;
  tutor.STATE_HEADER = STATE_HEADER;
  tutor.clampLevel = clampLevel;
  tutor.emptySkill = emptySkill;
  tutor.normalizeSkill = normalizeSkill;
  tutor.passedSet = passedSet;
  tutor.unpromptedSet = unpromptedSet;
  tutor.earnedLevel = earnedLevel;
  tutor.applyCheck = applyCheck;
  tutor.placement = placement;
  tutor.applyPlacement = applyPlacement;
  tutor.dueList = dueList;
  tutor.overdueDays = overdueDays;
  tutor.bar = bar;
  tutor.progress = progress;
  tutor.encodeState = encodeState;
  tutor.decodeState = decodeState;
  tutor.hintAt = hintAt;
  tutor.hintLadder = HINT_LADDER;
})();
