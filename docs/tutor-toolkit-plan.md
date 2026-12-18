# 导师工具包改造计划（方案 A）

> 分支：`tutor-toolkit`，基线 `f6b48c5`。
> 本文件是实施依据；与 `docs/curriculum-v3-spec.md` 冲突时，此文件只管「新增的导师层」，
> 现有十四章的内容基线不变。

## 1. 定位

课程从「自学教科书」扩展成「可被外部导师驱动的题库与追踪器」：

- **站内负责**：子技能切分、诊断、题库、掌握级记录、间隔复习调度、状态块导出/导入。
- **站外负责**：追问、施压、判读自由文本、决定升级。
- **不做**：站内 LLM 调用、后端服务、账户系统。保持原生 HTML+CSS+JS、`file://` 双击可用、零依赖。

理由：Socratic 模式的实质是「有人在等你的答案」。静态页给不出这个，硬做只会得到
「假装在对话」的假交互，与课程自己反对的「用预设失败路径冒充自动搜索结果」同类。

**双入口并存**：现有章节阅读视图完全不动，导师模式是新增路由 `#tutor`。
这样 968 项现有测试零退化，改造风险限制在新增文件内。

## 2. 命名：掌握级用 M0–M5

课程已有 L1/L2/L3 表示深度层。两套都用 L 会立刻撞车，因此：

| 记号 | 含义 | 取值范围 |
|---|---|---|
| `L1 / L2 / L3` | 阅读深度层（既有，不改） | 每章三层 |
| `M0–M5` | 掌握级（新增，本文件） | 每个子技能 |

    M0 没听过 · M1 听过 · M2 能跟上 · M3 有提示能做 · M4 独立能做 · M5 能讲清并处理边界

默认目标 M4；用户要求「全部掌握」时目标 M5。

## 3. 子技能表（33 个）

粒度原则：一个子技能 = 一次可独立作答、可独立降级的能力。
标题只用课程已有的术语词形（术语卡与 `js/glossary.js` 已收录），不自造词。

| # | id | 子技能 | 承载章节 | 主要验证钩子 |
|---|---|---|---|---|
| 1 | `ch01.scope` | 样例覆盖的边界 | ch01 | `smallestCounterexample` / `sweep` |
| 2 | `ch01.oracle` | 判断依据的完整性 | ch01 | `inspectResult`(ordered vs multiset) |
| 3 | `ch01.quant` | 量化范围：样本多 ≠ 范围大 | ch01 | `sweep` 的池与长度 |
| 4 | `levels.boundary` | 层级的观察边界 | testing-levels | `runLevel` / `matrix` |
| 5 | `levels.double` | 测试替身与契约一致性 | testing-levels | `createSystem` 分叉 |
| 6 | `pbt.property` | 性质强度 | property-based-testing | `run` 的 property 切换 |
| 7 | `pbt.generator` | 生成器视野与盲区 | property-based-testing | 扩 `maxValue` 发现反例 |
| 8 | `pbt.seed` | 随机种子与可复现 | property-based-testing | 同种子同序列 |
| 9 | `shrink.accept` | 收缩的接受规则 | shrinking | `candidates` / `isSimpler` |
| 10 | `shrink.asset` | 反例资产化 | shrinking | `regressionSnippet` |
| 11 | `ch02.state` | 状态、动作、守卫 | ch02 | `legalActions` / `apply` |
| 12 | `ch02.interleave` | 交错与竞态 | ch02 | `randomSequences` |
| 13 | `ch02.invariant` | 不变量不能只看一个字段 | ch02 | `invariantsOf` 双不变量 |
| 14 | `ch03.result` | BFS 三种结果可区分 | ch03 | `explore` 的 status |
| 15 | `ch03.growth` | 状态空间增长 | ch03 | 顾客数/库存数调参 |
| 16 | `ch03.spec` | 规约与不变量的表达 | ch03 | `variants` 对照 |
| 17 | `ch04.safety` | 安全性与活性 | ch04 | `judge` 三问 |
| 18 | `ch04.fairness` | 公平性假设 | ch04 | WF / SF 对照 |
| 19 | `ch05.universal` | 全称命题与前提 | ch05 | `checkPair` / 删前提 |
| 20 | `ch05.kernel` | 证明内核、`sorry` 与公理 | ch05 | `leanSnippets` |
| 21 | `ch06.select` | 三轴选型 | ch06 | `axisCoverage` |
| 22 | `ch06.cost` | 方法组合与代价 | ch06 | `evaluate` 的 stretch/mismatch |
| 23 | `ch07.gap` | 模型–代码鸿沟 | ch07 | `replay` 双轨迹 |
| 24 | `ch07.insufficient` | 「证据不足」的判定 | ch07 | `validateTrace` 缺字段 |
| 25 | `mbt.independent` | 参考模型必须独立 | model-based-testing | `independenceProbe` |
| 26 | `mbt.strategy` | 生成策略与缺陷可发现性 | model-based-testing | `generateTraces` × defects |
| 27 | `mbt.denominator` | 覆盖率的分母 | model-based-testing | `computeCoverage` |
| 28 | `ch08.blindspot` | 实现者与验证者的共同盲区 | ch08 | `runAll` 矩阵 |
| 29 | `ch08.rewardhack` | 目标改写 | ch08 | `normalize` 前后对照 |
| 30 | `ch09.drift` | 验证资产漂移 | ch09 | `classify` / `matrix` |
| 31 | `ch09.verdict` | 四态判定（含 Blocked） | ch09 | `syncRow` / `rerunStale` |
| 32 | `ch10.priority` | 性质优先级 | ch10 | `buildPlan` |
| 33 | `ch10.plan` | 方法组合与未覆盖风险 | ch10 | `planText` |

## 4. 题型与升级规则

每个子技能备 3 类题：

| 类型 | 形式 | 谁判 | 能否升到 M4 |
|---|---|---|---|
| `recall` | 单问单答（非四选一：填空、排序、二选一并说明理由） | 机器 | 可以 |
| `challenge` | 给一个似是而非的结论，指出错在哪；干扰项必须像真的 | 机器 | 可以 |
| `produce` | 自由文本：写一条性质 / 一个不变量 / 一个反例 / 解释「为什么 X 推不出 Y」 | 外部导师，或站内 rubric 勾选 | 单独不能 |

升级规则（严格照 skill 原文落地）：

1. 等级只能靠**已判定的检查**提升，且需 **≥2 次独立检查**。
2. 其中至少 1 次是**无提示回忆**（该子技能上一次讲解已过去 ≥1 次会话，或从未讲解）。
3. 自评（rubric 勾选）**永不**单独构成升级证据，界面标为「自评，未计级」。
4. 失败一次 → 降到上一级并进复习队列；连续两次失败 → 降两级。
5. M5 需 `produce` 通过 **且** 通过一道对抗题（给出错误说法要求反驳）。

## 5. 题库规模与工作量

- 33 子技能 × 3 题 = **99 道**，另加 6 道阶段整合题 + 1 道终评 = **106 道**。
- 现有 14 道预测题可复用为 `recall`，但必须重排选项位置（见 §9 缺陷 1）。
- 现有 `js/quiz.js` 的 10 道题**保持 id 与答案不变**（存储兼容），仅作为「阅读模式确认」，
  不进入导师层。

## 6. 数据与状态

### 6.1 新增文件

```
js/tutor/skills.js       33 个子技能表（id / 标题 / 章节 / 钩子 / 目标级）
js/tutor/questions.js    题库（106 道）
js/tutor/rubric.js       每道 produce 题的要点清单
js/tutor/session.js      纯函数：诊断排位 / 升级判定 / 复习调度 / 状态块编解码
js/tutor/view.js         #tutor 视图渲染（诊断、当前题、技能地图、复习队列）
styles/tutor.css         导师层样式（前缀 .tutor-*）
tools/test-tutor.js      导师层单测
tools/tests/tutor.js     同上，供 test-chapters 风格复用
docs/tutor-toolkit-plan.md  本文件
```

`index.html` 在 `js/views.js` 前插入 `js/tutor/*.js`；`#tutor` 加入 `STATIC_VIEWS`（`js/app.js:23`）。

### 6.2 存储

- **不动** `fm-layered-v2`。旧记录原样保留、继续被阅读模式使用。
- 新增 `fm-tutor-v1`，独立键，互不影响：

```js
{
  v: 1,
  m: { 'ch01.oracle': { level: 3, checks: [{ type: 'recall', q: 'q-ch01-oracle-2', ok: true, at: 1766... }], next: 1766... } },
  queue: ['ch01.oracle', 'pbt.generator'],
  misconceptions: [{ id: 'ch04.fairness', note: '把有限时间未完成当成活性违反' }],
  target: 4
}
```

- 迁移：`fm-tutor-v1` 缺失时按 M0 初始化，**不**从 `fm-layered-v2` 推断等级
  （预测答对与掌握级不是同一件事，推断会把错误标成证据）。

### 6.3 `save state` / `resume from:`

对应 skill 的两个命令，做成页内按钮：导出/粘贴一段紧凑文本。

```
TUTOR-STATE v1
topic: 软件正确性：从测试到形式化验证
date: 2026-12-18
M: ch01.scope=4 ch01.oracle=2 ch01.quant=1 pbt.property=3 ...
MISS: pbt.property=把样本数当覆盖度 | ch04.fairness=把有限未完成当活性违反
DUE: ch01.oracle, pbt.generator
DONE: ch01.*, levels.*
```

## 7. 实施阶段

### 阶段 0 · 骨架与既有缺陷修复（0.5 天）

1. 建 `js/tutor/` 目录与空骨架，`index.html` 挂载，`#tutor` 路由可用但显示「尚未配置」。
2. `tools/test-tutor.js` 建起来，先跑通「文件存在 + 数据自洽」的空测试。
3. 修 `frame-strip` 缺 id（见 §9 缺陷 3）——一行。

**验收**：`node tools/test-chapters.js` 仍 968 项通过；`#tutor` 可访问无 console 错误；
`node tools/browser-check.js tutor` 退出码 0。

### 阶段 1 · Pilot：Phase 2 全流程（1.5 天）

范围只取 5 个子技能（`pbt.property` / `pbt.generator` / `pbt.seed` / `shrink.accept` / `shrink.asset`），
把这 5 个从诊断走到终评，跑通全部机制：

- 诊断：5 题跨易到难，输出初始 M 级。
- 答题：三种题型各跑一遍，含提示阶梯（S1 反问 → S2 缩范围 → S3 直说 + 换角度重测）。
- 升级：验证「2 次独立 + 1 次无提示」规则真的拦住了一次单题连答。
- 复习：人为把 `next` 调到过去，确认进入 DUE。
- 状态块：导出 → 清空 → 导入，等级与误区一致。

**验收**：`tools/test-tutor.js` 覆盖迁移幂等、升级规则、复习到期、导入导出往返；
`browser-check tutor --click ...` 能走完一轮并出图。

**这是唯一的决策关口**：Pilot 跑完再定 33 个是否过细，可能砍到 24–28 个。

### 阶段 2 · 铺满题库（2–3 天，可并行）

按阶段分给不同人，写同一份 `js/tutor/questions.js` 会冲突，因此：

- 每人一个 `js/tutor/questions/<phase>.js`，各自 `FM.tutor.questions.push(...)`。
- 共享的 `session.js` / `skills.js` / `view.js` 由一人持有，不开并行。

**验收**：106 道题全部通过结构测试（每子技能 ≥2 recall/challenge、`answer` 合法、
答案解析非空、无「以上都对」式选项）；正确答案位置分布每字母 ≤35%（见 §9 缺陷 2）。

### 阶段 3 · 复习与跨章整合（1 天）

- 复习队列：按 `next` 排序，逾期高亮；随机抽题而非按章顺序（skill 要求「无预警」）。
- 6 道阶段整合题 + 1 道终评（每子技能至少 1 问 + 1 道整合）。
- 降级：失败即降，连续两次降两级，界面明确写出「上次退回到 M2 的原因」。

**验收**：构造一次「逾期 30 天」的假状态，确认队列顺序正确且不会无限堆积；
终评未过时不允许标记完成。

### 阶段 4 · 收尾（0.5 天）

`README.md` 增一节「导师模式怎么用」；`docs/delivery-notes.md` 增一节改造记录；
`index.html` 的 meta description 补导师模式一句。

## 8. 不改动清单

- 14 章正文、`js/quiz.js` 的 q1–q10 的 id 与答案、`fm-layered-v2` 键、六个阶段与 order。
- `js/engine.js` 的四个原语不改，导师层只用它们。
- 现有 968 项测试不许改断言来迁就新代码。

## 9. 顺带要修的既有缺陷

1. **预测题答案位置偏差**：14 道里 12 道正确答案是 B（index 1）。永选 B 可得 86% 的「预测答对」。
   阅读模式不动（存储已绑定），导师题库重排并加位置均衡测试。
2. **终评题库单侧偏斜**：`js/quiz.js` 10 道里 D 位置从无正确答案（分布 `{A:2,B:5,C:3,D:0}`），
   且全为四选一识别题。作为「阅读确认」保留，不进入 M 级。
3. **目录锚点失效**：`js/components.js:242` 给「五问」生成 `data-scroll-to="frame-strip"`，
   但 `frameStrip()`（`js/components.js:103`）渲染的 `<section>` 没有 `id="frame-strip"`，
   点击无反应。一行修复。

## 10. 风险

| 风险 | 影响 | 应对 |
|---|---|---|
| 题库质量是瓶颈，不是代码 | 代码 3 天能完，106 道好题要更久 | Pilot 先验 5 个子技能，题不行就早停 |
| 33 子技能过细 | 学习者被切碎，做不动 | Pilot 后砍到 24–28 |
| 自评刷级 | 等级失去意义 | 自评永不计级，已在规则里封堵 |
| 双入口让人不知道从哪进 | 首页入口混乱 | 首页加一张「导师模式」卡，阅读模式保持不变 |
| 导师模式与阅读模式事实不一致 | 同一概念两处说法 | 题库解析只引用章节原文，改题时同步查 `report` 与 `boundary` |

## 11. 完成判据

沿用课程自己的纪律，把它从方法搬到学习者身上：

> 能对一个**没教过的场景**，独立说清该验证什么、用哪种方法、拿到什么证据，
> 以及哪些风险仍然没被覆盖。

机器可查的部分是 M 级记录与复习调度；「说清」那部分必须由外部导师判定后导入，
工具包不声称自己能判分。
