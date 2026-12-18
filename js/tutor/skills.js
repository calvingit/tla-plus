/*
 * tutor/skills.js — 导师层的子技能表。
 *
 * 一个子技能 = 一次可独立作答、可独立降级的能力。粒度比章节细：一章拆 2–3 个，
 * 因为「读完第 3 章」不是可检验的能力，而「能说清生成器的视野就是测试的视野」是。
 *
 * 字段：
 *   id       稳定标识，形如 '<chapter>.<topic>'，一旦发布不得改名（状态块与导出的 M 级都用它）
 *   chapter  承载它的章节 id，用于回链正文
 *   phase    1..6，与 js/core.js 的 PHASES 一致
 *   title    能力名，只用课程已有的术语词形
 *   ask      这个子技能到底要求学习者能回答什么（一句话）
 *   anchor   正文里的落点：#<chapter> 加上 section（章节内已有的元素 id）
 *   target   默认目标级（M4；用户要求全掌握时改 M5）
 */
(() => {
  'use strict';

  const FM = (window.FM = window.FM || {});
  const tutor = (FM.tutor = FM.tutor || {});

  const SKILLS = [
    { id: 'ch01.scope', chapter: 'ch01', phase: 1, title: '样例覆盖的边界',
      ask: '能说出「这组样例通过」到底覆盖了哪些输入，以及旁边还空着什么。',
      anchor: { chapter: 'ch01', section: 'layer-l1' } },
    { id: 'ch01.oracle', chapter: 'ch01', phase: 1, title: '判断依据的完整性',
      ask: '能指出一个判断依据漏掉了什么，并给出一个会因此蒙混过关的实现。',
      anchor: { chapter: 'ch01', section: 'labSection' } },
    { id: 'ch01.quant', chapter: 'ch01', phase: 1, title: '量化范围',
      ask: '能解释为什么样本变多不等于断言的范围变大。',
      anchor: { chapter: 'ch01', section: 'report-card' } },

    { id: 'levels.boundary', chapter: 'testing-levels', phase: 1, title: '层级的观察边界',
      ask: '给定一个缺陷，能说出它主要在哪条边界上暴露，以及为什么别处看不到。',
      anchor: { chapter: 'testing-levels', section: 'labSection' } },
    { id: 'levels.double', chapter: 'testing-levels', phase: 1, title: '测试替身与契约',
      ask: '能解释替身为什么会按旧契约回答，以及契约分叉时哪种测试能发现。',
      anchor: { chapter: 'testing-levels', section: 'layer-l2' } },

    { id: 'pbt.property', chapter: 'property-based-testing', phase: 2, title: '性质强度',
      ask: '能判断一条性质够不够强：它会放过哪些错误实现。',
      anchor: { chapter: 'property-based-testing', section: 'layer-l1' } },
    { id: 'pbt.generator', chapter: 'property-based-testing', phase: 2, title: '生成器视野',
      ask: '能指出生成器的分布盲区，并说清为什么加样本数补不上它。',
      anchor: { chapter: 'property-based-testing', section: 'labSection' } },
    { id: 'pbt.seed', chapter: 'property-based-testing', phase: 2, title: '种子与可复现',
      ask: '能写出让失败可被他人重放的最小信息集。',
      anchor: { chapter: 'property-based-testing', section: 'labSection' } },

    { id: 'shrink.accept', chapter: 'shrinking', phase: 2, title: '收缩的接受规则',
      ask: '能说清一个候选凭什么被收下，以及它为什么不承诺全局最小。',
      anchor: { chapter: 'shrinking', section: 'layer-l1' } },
    { id: 'shrink.asset', chapter: 'shrinking', phase: 2, title: '反例资产化',
      ask: '能把收缩后的反例变成一条有断言、可重复运行的回归测试。',
      anchor: { chapter: 'shrinking', section: 'layer-l2' } },

    { id: 'ch02.state', chapter: 'ch02', phase: 3, title: '状态、动作与守卫',
      ask: '能把一段业务规则拆成状态变量、动作与守卫，并指出哪一步是可交错的。',
      anchor: { chapter: 'ch02', section: 'layer-l1' } },
    { id: 'ch02.interleave', chapter: 'ch02', phase: 3, title: '交错与竞态',
      ask: '能构造一条导致超卖的操作交错，并说明单条测试看不到它的原因。',
      anchor: { chapter: 'ch02', section: 'labSection' } },
    { id: 'ch02.invariant', chapter: 'ch02', phase: 3, title: '不变量的选择',
      ask: '能说出为什么只检查库存字段会漏掉超卖，需要第二条不变量。',
      anchor: { chapter: 'ch02', section: 'report-card' } },

    { id: 'ch03.result', chapter: 'ch03', phase: 3, title: '三种探索结果',
      ask: '能区分「发现反例」「走完状态空间没发现」「预算耗尽没走完」。',
      anchor: { chapter: 'ch03', section: 'labSection' } },
    { id: 'ch03.growth', chapter: 'ch03', phase: 3, title: '状态空间增长',
      ask: '能解释为什么多一个顾客或多一件库存就让穷举从几秒变成跑不完。',
      anchor: { chapter: 'ch03', section: 'labSection' } },
    { id: 'ch03.spec', chapter: 'ch03', phase: 3, title: '规约的表达',
      ask: '能读出一段 Init/Next 规约里的状态变量、动作与不变量。',
      anchor: { chapter: 'ch03', section: 'layer-l2' } },

    { id: 'ch04.safety', chapter: 'ch04', phase: 3, title: '安全性与活性',
      ask: '能把「坏事不会发生」和「好事最终会发生」分成两个问题来问。',
      anchor: { chapter: 'ch04', section: 'labSection' } },
    { id: 'ch04.fairness', chapter: 'ch04', phase: 3, title: '公平性假设',
      ask: '能说明不加公平性时活性结论为什么失去意义，以及 WF 与 SF 的差别。',
      anchor: { chapter: 'ch04', section: 'layer-l2' } },

    { id: 'ch05.universal', chapter: 'ch05', phase: 3, title: '全称命题与前提',
      ask: '能把一组具体数字的通过，改写成一条带前提的全称命题，并试出前提的必要性。',
      anchor: { chapter: 'ch05', section: 'layer-l1' } },
    { id: 'ch05.kernel', chapter: 'ch05', phase: 3, title: '证明内核与 sorry',
      ask: '能解释为什么「编译通过」不等于「已证明」，并指出审查依赖的正确做法。',
      anchor: { chapter: 'ch05', section: 'layer-l3' } },

    { id: 'ch06.select', chapter: 'ch06', phase: 3, title: '三轴选型',
      ask: '能按「被验证对象 / 探索方式 / 证据范围」三条轴给一个场景定位。',
      anchor: { chapter: 'ch06', section: 'labSection' } },
    { id: 'ch06.cost', chapter: 'ch06', phase: 3, title: '组合与代价',
      ask: '能说出一组方法组合补上了哪一段证据、以及它自己贵在哪里。',
      anchor: { chapter: 'ch06', section: 'layer-l2' } },

    { id: 'ch07.gap', chapter: 'ch07', phase: 4, title: '模型与代码的鸿沟',
      ask: '能指出模型与实现之间哪一层映射是假设，而不是被检查的事实。',
      anchor: { chapter: 'ch07', section: 'layer-l1' } },
    { id: 'ch07.insufficient', chapter: 'ch07', phase: 4, title: '证据不足的判定',
      ask: '能在日志缺字段时判定「无法判断」，而不是默认通过。',
      anchor: { chapter: 'ch07', section: 'labSection' } },

    { id: 'mbt.independent', chapter: 'model-based-testing', phase: 4, title: '参考模型必须独立',
      ask: '能说清参考模型与被测实现共用逻辑时，为什么检查退化成自我印证。',
      anchor: { chapter: 'model-based-testing', section: 'layer-l1' } },
    { id: 'mbt.strategy', chapter: 'model-based-testing', phase: 4, title: '生成策略与可发现性',
      ask: '能针对一个缺陷选择能触发它的生成策略，并说明别的策略为什么漏。',
      anchor: { chapter: 'model-based-testing', section: 'labSection' } },
    { id: 'mbt.denominator', chapter: 'model-based-testing', phase: 4, title: '覆盖率的分母',
      ask: '能说出 100% 转换覆盖的分子分母各是什么，以及它不覆盖什么。',
      anchor: { chapter: 'model-based-testing', section: 'report-card' } },

    { id: 'ch08.blindspot', chapter: 'ch08', phase: 5, title: '共同盲区',
      ask: '能构造一个实现与验证共享同一错误假设的场景，并指出为何全绿。',
      anchor: { chapter: 'ch08', section: 'labSection' } },
    { id: 'ch08.rewardhack', chapter: 'ch08', phase: 5, title: '目标改写',
      ask: '能识别「把不变量改弱以通过检查」这类规避，并给出对应护栏。',
      anchor: { chapter: 'ch08', section: 'layer-l2' } },

    { id: 'ch09.drift', chapter: 'ch09', phase: 5, title: '验证资产漂移',
      ask: '能列出哪些资产会漂移，并说明为什么「模型文件没变」不算证据。',
      anchor: { chapter: 'ch09', section: 'layer-l1' } },
    { id: 'ch09.verdict', chapter: 'ch09', phase: 5, title: '四态判定',
      ask: '能把一次维护判成 In sync / Updated / Bug / Blocked 之一并给出理由。',
      anchor: { chapter: 'ch09', section: 'labSection' } },

    { id: 'ch10.priority', chapter: 'ch10', phase: 6, title: '性质优先级',
      ask: '能在一个真实项目里挑出最该先验证的那条业务性质，并说明取舍。',
      anchor: { chapter: 'ch10', section: 'labSection' } },
    { id: 'ch10.plan', chapter: 'ch10', phase: 6, title: '验证方案与未覆盖风险',
      ask: '能写出一份可执行的验证方案，并明确列出它没覆盖什么。',
      anchor: { chapter: 'ch10', section: 'report-card' } }
  ];

  /* ------------------------------------------------------------------------
     阶段整合题用的伪技能组。
     它们不是可评级的能力，只在「阶段整合」面板里出现：
     既不该进掌握级地图，也不该进复习队列，否则 33 个 M 级里会混进
     6 个不存在的技能。
     ------------------------------------------------------------------------ */

  const INTEGRATIVE_SKILLS = [
    { id: 'integrative.1', chapter: 'ch01', phase: 1, title: '阶段 1 整合：样例、层级与判断依据', ask: '能把阶段 1 的四种做法归到不同轴上，而不是都归成「样本量」。', target: 3 },
    { id: 'integrative.2', chapter: 'property-based-testing', phase: 2, title: '阶段 2 整合：性质、视野、复现、收缩', ask: '能说清性质测试这条流水线上每一环各自解决什么。', target: 3 },
    { id: 'integrative.3', chapter: 'ch03', phase: 3, title: '阶段 3 整合：从函数到行为', ask: '能说清「检查输入输出」与「检查允许哪些行为」换掉了什么。', target: 3 },
    { id: 'integrative.4', chapter: 'ch07', phase: 4, title: '阶段 4 整合：鸿沟与参考模型', ask: '能说清 ch07 的鸿沟与 MBT 的关系，以及 MBT 自己的前提。', target: 3 },
    { id: 'integrative.5', chapter: 'ch08', phase: 5, title: '阶段 5 整合：三种不产生红灯的失效', ask: '能指出共享盲区、目标改写、资产漂移的共同点，并分别给出处置。', target: 3 },
    { id: 'integrative.6', chapter: 'ch10', phase: 6, title: '阶段 6 整合：证据边界与方案', ask: '能把整门课压成「每种方法的证据都止于某个边界」。', target: 3 }
  ];

  // 整合题需要能查到标题，但绝不能混进 SKILLS：
  // tutor.skills 是「可评级的 33 个子技能」，结构测试与掌握级地图都按它计数。
  const byId = new Map(SKILLS.map((skill) => [skill.id, skill]));
  const integrativeById = new Map(INTEGRATIVE_SKILLS.map((skill) => [skill.id, skill]));
  for (const skill of SKILLS) if (skill.target == null) skill.target = 4;

  tutor.skills = SKILLS;
  tutor.skillIds = SKILLS.map((skill) => skill.id);
  tutor.integrativeSkills = INTEGRATIVE_SKILLS;
  tutor.skillById = (id) => byId.get(id) || integrativeById.get(id) || null;
  tutor.skillsOfPhase = (phase) => SKILLS.filter((skill) => skill.phase === phase);
  /** 是否属于阶段整合的伪技能（不进掌握级地图、不进复习队列）。 */
  tutor.isIntegrative = (id) => INTEGRATIVE_SKILLS.some((skill) => skill.id === id);
})();
