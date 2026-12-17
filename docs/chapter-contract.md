# 章节文件契约（Curriculum V3）

所有章节文件都是 `js/chapters/<id>.js`，自执行，通过 `window.FM.chapters.push({...})` 注册。
不引入构建、模块系统或框架；文件必须能被 `file://` 直接加载，也必须能在 Node 的 `vm` 沙箱里加载（不依赖 DOM 求值）。

## 1. 顶层字段

```js
({
  id: 'property-based-testing',   // 必须与文件名一致；稳定，不得改已有 id
  order: 3,                       // 1..14，唯一
  phase: 2,                       // 1..6，见 js/core.js 的 PHASES
  stage: '自动探索',              // 侧栏副标题，4–8 字
  nav: '不再手写每个用例',        // 侧栏主标题，短
  title: '不再手写每一个测试用例',// 正文 H1
  lede: '……',                     // 标题下的一句话，可含 <code>
  conclusion: '……',               // 30 秒结论
  story: '……',                    // 「从一个问题开始」，可含 <code>
  frame: { object, property, exploration, oracle, evidence },   // 五问框架，各一句
  predict: { question, choices: ['…','…','…'], answer: 1, why: '……' },
  terms: [{ term: '性质（Property）', def: '……' }],             // 3–5 张术语卡
  l1: [block…], l2: [block…], l3: [block…],
  report: { checked, scope, assumptions, result, evidence, unchecked },  // 六字段证据卡，全部必填
  boundary: { checked: ['…'], unchecked: ['…'] },              // 可选：更细的清单
  sources: [{ label, url, note }],                             // 只用可核实的原始资料
  lab: { name, brief, kind: 'real' | 'sim', mount(root, api) }
})
```

`phase` 与 `order` 的现行分配（不得偏离）：

| order | id | phase |
|---|---|---|
| 1 | ch01 | 1 |
| 2 | testing-levels | 1 |
| 3 | property-based-testing | 2 |
| 4 | shrinking | 2 |
| 5 | ch02 | 3 |
| 6 | ch03 | 3 |
| 7 | ch04 | 3 |
| 8 | ch05 | 3 |
| 9 | ch06 | 3 |
| 10 | ch07 | 4 |
| 11 | model-based-testing | 4 |
| 12 | ch08 | 5 |
| 13 | ch09 | 5 |
| 14 | ch10 | 6 |

## 2. 内容块类型（components.js 已实现，不要新增类型）

| type | 字段 | 说明 |
|---|---|---|
| `p` | `text` | 段落，允行内 HTML（`<strong>` `<code>` `<em>`） |
| `lead` | `text` | 导语段落 |
| `h` | `text` | 小节标题 |
| `list` | `items`, `ordered?` | 列表，items 允行内 HTML |
| `table` | `head`, `rows`, `caption?` | 表格；caption 会渲染在表格下方 |
| `code` | `lang`, `code`, `caption?` | 代码块，`lang` 用 `js` / `tla+` / `lean` / `text` |
| `callout` | `tone`, `title?`, `text` | tone ∈ `fact` `research` `experience` `sim` `warn` `good` |
| `quote` | `text`, `cite?` | 引语 |
| `hr` | — | 分隔线 |

正文里不要写「本课程」「这一章将教你」这类元话语；直接给事实、机制与边界。

## 3. 每章必须回答的五个问题

`frame` 在正文结论下方以一条横条渲染，五个值都是一句完整的话：

- `object`：我们正在检查什么（函数 / 状态机 / 无限行为 / 数学命题 / 模型与实现的对应）。
- `property`：什么条件必须成立。
- `exploration`：如何选择输入、状态或执行路径。
- `oracle`：如何判断结果对不对。
- `evidence`：检查结果能支持什么结论。

同一章的五问必须与本章实验的实际行为一致；不许写成通用套话。

## 4. 证据卡（report）

六字段全填，每项一句到两句，写成别的工程师可以直接引用的句子：

- `checked`：检查了什么（对象 + 性质）。
- `scope`：范围（参数、规模、深度、预算、样本数）。
- `assumptions`：依赖的假设（模型抽象、测试替身、公平性、环境）。
- `result`：实际结果（通过 / 反例 / 不确定，以及关键数字）。
- `evidence`：可复查证据（页面内可复现的种子、轨迹、命令、版本）。
- `unchecked`：未检查范围。

`result` 只有三种合法形态：**发现反例**、**在写明的范围内未发现反例**、**检查未完成（预算或假设不成立）**。
不得把「学生没点到」写成通过，也不得把「模拟」写成真实工具运行。

## 5. 实验（lab）

```js
lab: {
  name: 'PBT 工作台',
  brief: '一句话说清操作目标。',
  kind: 'real',                    // real = 浏览器里真实执行；sim = 教学模拟
  mount(root, api) { /* 搭建 DOM 与事件 */ }
}
```

`api` 提供：`complete()`、`isDone()`、`announce(msg)`、`prefersReducedMotion()`、`onCleanup(fn)`。

硬性要求：

1. **逻辑与 DOM 分离**：所有可测逻辑放进 `FM.labKernels[id]`（纯函数，无 DOM），`mount` 只做渲染与事件绑定。
2. **真实执行标注**：`kind: 'real'` 的实验必须真的在浏览器里跑 JavaScript 计算；`sim` 必须在 `report` 与 `boundary` 里写明哪部分是模拟。
3. **可复现**：随机行为一律用 `FM.engine.rng(seed)`，界面必须能显示并重现种子。
4. **不用预设答案冒充搜索结果**：反例、覆盖率、状态数都必须由当次执行算出。
5. **可自动播放的实验**支持单步、暂停/继续、重置；`prefersReducedMotion()` 为真时不做定时动画。
6. **移动端**：不写死像素宽度，控件在 360px 宽度下仍可操作。

`FM.engine` 提供四个后端无关的原语（已在 `js/engine.js`，有单测）：

```js
FM.engine.rng(seed)        // → { next, int(min,max), pick(list), bool(p), snapshot, restore }
FM.engine.bfs({ start, expand, key, invariant, depthLimit, stateLimit })
FM.engine.createShrinker({ start, check, candidates, maxAttempts })
FM.engine.coverage(observed, universe)   // → { hit, total, rate, covered, missed }
```

`bfs` 的 `status` 只能是 `violation` / `complete` / `depth-limit` / `state-limit`；后两种一律不得显示成「通过」。

## 6. 章节自测（必须提供）

每章必须新增 `tools/tests/<id>.js`，CommonJS，导出：

```js
module.exports = function ({ FM, check }) {
  const K = FM.labKernels['<id>'];
  check('相同种子产生相同序列', JSON.stringify(K.sample('s1', 5)) === JSON.stringify(K.sample('s1', 5)));
};
```

`check(name, condition, detail)` 失败会让 `node tools/test-chapters.js` 非零退出。
测试要覆盖验收标准里属于本章的条款，例如：相同种子可复现、扩大生成器范围能发现指定缺陷、
缺陷版与正确版结果可区分、收缩候选仍触发同一失败、覆盖率分子分母正确、
BFS 的 `complete` 与预算耗尽可区分、MBT 的参考模型与被测实现互不共享状态转换函数。

## 7. 术语与测验

- 术语卡里的词必须在 `js/glossary.js` 有词条；没有的写法请改成本课程已有的规范词形。
- 术语表与综合测验由专人在 `js/glossary.js`、`js/quiz.js` 维护，章节作者不要改这两个文件。
- 需要新词条时，在交付说明里列出「中文名 / 英文名 / 一句话定义 / 出现章节」。

## 8. 样式

复用 `styles/labs.css` 已有组件类：`.panel .split .grid2 .metricrow .big .label .small .status .actions`
`.choices .choice .timeline .token .arr .log .graph .tablewrap .range .feedback .proofstep .concepts`
`.inventory .shelf .box .actor .avatar`。

确实需要新样式时，写入**本章专属**的 `styles/labs/<id>.css`（由 `index.html` 预先引入），
选择器必须以章节 id 为前缀（例如 `.pbt-*`）。不要改 `styles/labs.css` 等共享样式文件：
它们是多人并行编辑的，改动会互相覆盖。用不到新样式时，仍然创建该文件并留一行注释。

## 9. 技术表述的底线

- 不把测试通过写成证明；不把模型检验通过写成实现正确；不把 `sorry` 编译通过写成已证明。
- 不编造论文数据、工具版本或行业统计；引用必须能打开，并写清适用范围。
- 不把 PBT 说成随机 Fuzzing 的同义词，也不把 Fuzz 说成有性质检查。
- 不把状态覆盖 / 转换覆盖 / 路径覆盖混为一谈。
- 教学里用到的真实工具（TLC、Lean）必须给出可复现命令或明确的「未运行」标注。
