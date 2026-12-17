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

## 复现

```bash
node tools/test-engine.js
node tools/test-chapters.js
bash tools/verify-snippets.sh          # 需要 java、node、curl；装了 lean 才校验 Lean
node tools/browser-check.js ch03 --click '[data-act="explore"]' --shot /tmp/ch03.png
```
