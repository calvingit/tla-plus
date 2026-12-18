# 交付说明（Curriculum V3）

## 这次改了什么

课程从 10 章扩为 **6 阶段 14 章**，改名「软件正确性：从测试到形式化验证」。
仓库名、域名、存储键 `fm-layered-v2` 都没有变；旧章节 id `ch01`–`ch10` 保持原样，
只调整 `order` 与新增 `phase`，所以 `#ch05` 这类旧链接与已有学习进度继续有效。

### 新增的四章

| id | order | phase | 主题 |
|---|---|---|---|
| `testing-levels` | 2 | 1 | 单元 / 集成 / E2E 的边界，替身与契约 |
| `property-based-testing` | 3 | 2 | 性质测试、生成器视野、PBT 与 Fuzzing 的区别 |
| `shrinking` | 4 | 2 | 反例收缩、终止性、把反例变成回归资产 |
| `model-based-testing` | 11 | 4 | 参考模型、生成策略、覆盖率的分母 |

### 十个旧章的新增内容（保留原有优质叙述）

| id | 新 order | 主要新增 |
|---|---|---|
| `ch01` | 1 | 判断依据（有序 / 有序+多重集）对照，5 种实现，27 组有限穷举 |
| `ch02` | 5 | 手动 / 随机 / BFS 三种探索方式，两条彼此独立的不变量 |
| `ch03` | 6 | 手写轨迹 / 随机轨迹 / BFS 三路对照，四态状态机 |
| `ch04` | 7 | 「订单已支付但发货永不执行」，三问分开，WF 与 SF 对照 |
| `ch05` | 8 | Nat vs Int 减法语义对比，删前提找反例，三步推导 |
| `ch06` | 9 | 三维选型框架，8 场景多选组合器 |
| `ch07` | 10 | 日志字段缺失实验，结论必须显示「证据不足」 |
| `ch08` | 12 | 需求 / 实现 / 验证机制三部分可独立修改的共同盲区矩阵 |
| `ch09` | 13 | 七类验证资产 × 三版本，四态（含 Blocked） |
| `ch10` | 14 | 六场景 + 八方法多选 + 可复制的验证计划 |

### 框架层

- `js/engine.js`（新）：`rng` / `bfs` / `createShrinker` / `coverage` 四个纯函数原语，有独立单测。
- `js/core.js`：`PHASES` 六阶段表；`stats()` 与 `catalog()` 的所有分母都从数据算，不写死。
- `js/components.js`：新增 `frameStrip`（五问）、`reportCard`（六字段证据卡）、`predictionCard`、`labSection`、`boundarySection`、`chapterToc`、`chapterPager`。
- `js/views.js`：侧栏按阶段分组，新增**方法地图页**（三条独立轴 + 八种方法同字段对比）。
- `js/map-data.js`（新）：方法地图数据；`js/verification-record.js`（新）：真实工具校验记录。
- `js/quiz.js`：6 题扩到 10 题。**q1–q6 的 id 与答案未变**，新增 q7–q10 覆盖收缩、MBT 覆盖率、分层验证、共同盲区。
- `js/glossary.js`：67 → 101 条。新增测试断言「章节术语卡的词名必须在术语表里」。
  术语卡的词名一律取规范词形；正文里的其他写法由 `aliases` 收进来，链接时保留原文。
  79 个词条有维基条目（71 个不同地址，锚点逐个用维基 API 与页面 `id` 核对过），
  22 个没有对应条目，只挂课程自己写的一句话解释。

## 验证结果

```
node tools/test-engine.js        全部通过
node tools/test-chapters.js      968 项通过，0 失败
tools/verify-snippets.sh         15 项通过，0 失败，0 跳过
tools/browser-check.js <19 个视图> 0 个页面错误，0px 横向溢出
```

真实工具校验覆盖：SANY 解析 3 段；TLC 5 项（AgentSave 12 状态、库存缺陷版反例、库存修复版 8 状态、
BankTransfer 71 状态、去掉守卫后反例）；Lean 4.37.0 编译 4 段（含 sorry 的 sorryAx 验证）。
浏览器验收在 1280×900 与 360×844 两档都跑过。

## 未覆盖与限制

- **网页不调用 TLC / Lean / Apalache**。14 个实验分两类：排序、PBT 生成与检查、收缩、BFS、MBT 轨迹、
  覆盖率统计是浏览器里的真实计算（`kind: 'real'`）；数据库事务、网络、并发调度、验证器内部机制是教学模拟
  （`kind: 'sim'`），在实验、证据卡与边界卡三处都标注了。
- **TLA+ / Lean 片段只校验到语法与指定模型**，不构成对生产实现的证明。
- 没有接入真实文件系统、权限隔离、Agent 运行环境；ch08 的删除只作用于内存文件表。
- ch09 的 V1/V2/V3 代码文本与资产快照是预置场景，只有判定、计数与抽检是真实计算。
- ch10 的风险权重是写死的工程经验估计，不是对你项目的分析。
- `tools/verify-snippets.sh` 只覆盖 TLA+ 与 Lean；各章 `js` 代码块不在其中（正文按契约不写伪代码调用）。
- 方法地图与术语表是静态数据，不随实验状态变化。

## 导师工具包（`tutor-toolkit` 分支新增）

课程从「自学教科书」扩成同时支持「被外部导师驱动」的题库与追踪器，采用方案 A：
站内负责题库、排位、复习调度与状态导出；追问与判卷由外部导师承担。

### 新增

| 文件 | 内容 |
|---|---|
| `js/tutor/skills.js` | 33 个子技能表（14 章拆成 2–3 个可独立检验的能力） |
| `js/tutor/answer.js` | 判分原语：填空/排序/二选一的判定与归一化（数字容错中文、全角、负数） |
| `js/tutor/session.js` | 纯函数：升级判定、诊断排位、复习调度、状态块编解码 |
| `js/tutor/questions.js` + `js/tutor/questions/phase*.js` | 132 道主技能题（33 子技能 × 4：recall 33 / challenge 66 / produce 33），分四个文件避免并行编辑冲突 |
| `js/tutor/questions/phase-integrative.js` | 12 道阶段整合题（6 阶段 × 2，含重测），挂在 `integrative.N` 伪技能下 |
| `js/tutor/view.js` | `#tutor` 视图：诊断、练习、复习队列、终评、保存与恢复 |
| `styles/tutor.css` | 导师层样式，选择器一律 `.tutor-*` 前缀 |
| `tools/test-tutor.js` | 2375 项，含「答案必须能被章节内核重算」与判分原语两组 |
| `tools/test-tutor-ui.js` | 13 个真实浏览器场景，补单测覆盖不到的渲染路径 |
| `docs/tutor-toolkit-plan.md` | 改造计划（实施依据） |

### 等级与存储

- 掌握级用 **M0–M5**，与阅读模式的 L1/L2/L3 深度层分开命名。
- 升级需要 **≥2 次独立检查**，其中 **≥1 次无提示回忆**；自评不计级；
  M5 另需 produce 通过 + 一道对抗题。
- 状态存在 `fm-tutor-v1`（终评另存 `fm-tutor-final-v1`），**不动** `fm-layered-v2`。
  两套进度互不影响；从旧记录不推断掌握级。

### 顺带修的既有缺陷

- `js/components.js`：`frameStrip()` 渲染的 `<section>` 缺 `id="frame-strip"`，
  导致章节目录里点「五问」没有反应。补上 id。
- 预测题答案位置偏差（14 道里 12 道在 B 位）记录了但**未改**：阅读模式的存储已绑定旧选项，
  改它会作废已有进度。导师题库从设计上就加了位置均衡测试（当前 25/25/25/25）。

### 与计划的偏离（有意保留）

- ~~**`recall` 题全部是四选一**~~ —— **已偿还**。33 道回忆题全部改成真回忆：
  填空 18 道、二选一 11 道、排序 4 道，四选一占比 0%。
  判分原语在 `js/tutor/answer.js`：填空按空接受多种写法（数字容错中文数字、
  全角、带单位；负数认真折算 U+2212 与「负」），排序比序列，二选一另外留一句
  「说明理由」给导师看但不判分。
  改造中修掉两个静默错判点：`−2` 曾被归一成 `2`（答错判对且无提示）；
  诊断与终评两条路径原本各写一份 `choices.map`，改造题型时会直接抛 `TypeError`，
  现已统一到 `answerAreaHTML`。
- ~~**`weight` 只在诊断路径生效，没有逐题难度标定**~~ —— **已偿还**。
  111 道可判分题逐题标定（w1=10 / w2=38 / w3=63），难度不再由题型决定：
  recall 里也有 3，challenge 里也有 2。诊断序列改为**按 weight 选题**
  （目标曲线 `[1,2,3,3,3,3]`），不再按题型选题——那等于把题型当难度的代理。
  标定标准见 `docs/tutor-weight-calibration.md`。

  同时确定的边界：**诊断最高只排到 M3**。6 道题分布 6 个阶段、每阶段 1 道，
  用它认定「能独立完成某个子技能」证据太薄，M4/M5 只能靠练习路径累积。
  所以可判分题的 weight 上限是 3，`produce` 的 4 只是语义标注（不参与诊断）。

  已知的结构性偏窄：阶段 6 只有 2 个技能、6 道可判分题，没有非对抗的 w3 题，
  诊断在该阶段只能借对抗题达到 M3。诊断不写 checks，所以借走不会消耗 M5 资格。

### 未覆盖与限制

- **站内不判分**：produce 类题需要导入外部导师的判定才计入等级；rubric 勾选明确标注不计级。
- 题库的 `why` 与 `rubric` 是课程作者的判断，测试只能校验「与内核一致」，
  不能校验「这道题本身出得好」。
- 终评是 33 道题（按子技能各抽一题，题型随题库）+ 1 道超自由文本；它检验的是判断力，不检验动手实现能力。
- 复习调度用 `Date.now()`，跨设备迁移靠状态块，没有服务端同步。

### 首轮 review 修掉的缺陷

初版测试全绿，但 `test-tutor.js` 只加载 `skills/session/questions`，从不加载 `view.js`，
于是以下几个缺陷一路穿过 1851 项测试：

| 缺陷 | 后果 | 修法 |
|---|---|---|
| 33 道 produce 题没有 `hints`，渲染时读 `undefined.length` | 视图崩溃；`activeQuestion` 已写入存储，每次刷新都再崩一次，**永久空白且无 UI 恢复路径** | 渲染端按 `Array.isArray` 判空；`render` 清掉指向不存在题目的 `activeQuestion` |
| 题库用 `adversarial: true` 标记，但 `GRADED` 要求 `type === 'adversarial'` | M5 分支数据上不可达，而界面提供「改为全部掌握（M5）」开关 → 用户被送进无法完成的循环 | `checkTypeOf()` 把标记映射成等级判定用的类型 |
| 状态块只导出有 `checks` 的技能，导入只恢复 `level` | 导出→导入一轮后进度变空；导入的进度因 `dueList` 过滤 `checks.length` 而永不复习 | 增 `E:` 证据行；`dueList` 同时认「有等级」的技能 |
| 诊断只存 `diagIndex` 不存 `diagAnswers` | 中途刷新保留题号却丢掉证据，只有刷新后答的算数 | `diagAnswers` 一并持久化 |
| 等级从全部历史 checks 重算 | 降级只在一道题内可见，答对旧题即弹回历史最高 | 引入 `resetAt`，只采信失败之后的证据 |
| 诊断全部抽 recall 题 | `weight` 恒为 2，排位永远只到 M2 | 前四阶段 recall、后两阶段 challenge |
| 各处 `retest` 字段从未被消费；另有 2 处指向不存在的 id | 「换角度重测」这条规则实际没生效 | 接上重测逻辑；修正断链 id |
| 终评只在 `pickFocus` 返回 null 时显示 | 全部达标后复习队列同时到期，终评永远轮不到 | 改用「全部达标」作判据 |
| `resetAt` 没进状态块 | 往返后 `earnedLevel` 拿全部历史证据重算，降级当场撤回 | 增 `R:` 作废点行 |
| 阶段整合题缺失 | 计划 §7 要求 6 道，实际一道没有 | 补 12 道，挂伪技能组，不进掌握级地图 |
| 反馈区在题目卡片内 | `render()` 换卡片后 `setFeedback` 找不到节点，降级原因被吞掉 | 反馈区移到页面级常驻位置 |
| 只答对一道时提示「→ M0」 | 读起来像「答对却没升级」，容易被当成 Bug | 改为「本次未升级，还差 1 次」 |

`tools/test-tutor-ui.js` 就是为这一整类问题建立的：它用无头 Chrome 真的点界面，
任何未捕获异常即失败。

## 复现

```bash
node tools/test-engine.js
node tools/test-chapters.js
node tools/test-tutor.js
node tools/test-tutor-ui.js
bash tools/verify-snippets.sh          # 需要 java、node、curl；装了 lean 才校验 Lean
node tools/browser-check.js ch03 --click '[data-act="explore"]' --shot /tmp/ch03.png
```

### 部署

站点是零构建静态页，但仓库里的 `docs/`、`tools/`、`README.md` 是开发资料，
不该作为站点资源公开（`docs/*.md` 在 Pages 上会被当成可下载文件）。
所以部署前先生成只含站点文件的目录：

```bash
node tools/build-site.js     # → dist/（index.html + js/ + styles/，共 53 个文件）
```

`tools/build-site.js` 是**白名单**：只放 `index.html`、`js/`、`styles/`。
新增顶层资源要记得加进去，否则线上 404——这是刻意的取舍，
宁可漏一个立刻报错，也不要多传一个开发文件。脚本还会核对 `index.html`
引用的每个本地脚本确实存在（少一个脚本，静态站会静默白屏）。

部署到 Cloudflare Pages：

```bash
cf login                                            # 交互式浏览器授权
cf pages deployments create tla-plus --branch tutor-toolkit --dir dist
```

用 `--branch` 部署到预览环境，不影响已有的生产版本。

Cloudflare Pages 项目 `tla-plus` 已配置：

| 项 | 值 |
|---|---|
| `build_command` | `node tools/build-site.js` |
| `destination_dir` | `dist` |

这两个值不写进仓库（Pages 的构建配置在服务端），配置文件里没有对应文件可改。
新克隆的仓库要部署时，需要重新设置，或用 `cf pages edit` 覆盖：

```bash
cf pages edit tla-plus \
  --build-config-build-command "node tools/build-site.js" \
  --build-config-destination-dir "dist"
```

**注意 Pages 的 SPA 回退行为**：访问不存在的路径（如 `/README.md`）会返回
`index.html` 而不是 404。所以「能不能下载开发资料」不能看状态码，
要看 `content-type`：真文件是 `application/javascript` / `text/css`，
回退是 `text/html`。验证构建配置是否生效时按这个判。
