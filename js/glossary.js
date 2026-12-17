/*
 * glossary.js — 术语表与正文术语链接。
 *
 * 两个职责：
 * 1. 保存课程的关键术语（中文名、英文名、一句话解释、维基条目地址），
 *    `#glossary` 页面直接由这份数据渲染。
 * 2. 在章节渲染前给正文里的术语加一层标注：有维基条目的词链到维基，
 *    没有条目的词只挂课程自己的解释，悬停或键盘聚焦时显示。
 *
 * 词条只用一种规范词形（例如「规约」「性质」「模型检验」），正文里出现
 * 的别名由 `aliases` 收进来，链接时保留原文写法。
 */
(() => {
  'use strict';

  const FM = window.FM;
  const { esc } = FM.utils;

  /** 术语分组只影响术语表页面的章节划分。 */
  const GROUPS = [
    { id: 'methods', title: '方法与工具', note: '这门课反复出现的四种方法，以及它们对应的工具。' },
    { id: 'properties', title: '性质、反例与不变量', note: '「通过」到底承诺了什么，取决于你写下的性质。' },
    { id: 'models', title: '模型与时间', note: '状态、动作、交错，以及在整条行为上求值的逻辑。' },
    { id: 'engineering', title: '测试与工程', note: '把模型、测试与真实代码接起来时用的词。' },
    { id: 'maintenance', title: 'AI 与长期维护', note: 'Agent 参与实现之后，验收与维护要多看什么。' }
  ];

  /**
   * 词条字段：
   *   zh      规范中文词形（正文与术语卡都应使用这一种写法）
   *   en      英文名，用于核对与检索
   *   def     一句话解释，正文悬停时显示这一句
   *   wiki    维基条目地址；没有对应条目时写 null，正文只显示悬停解释
   *   source  维基条目的语言，用于术语表页面的标签
   *   aliases 正文里可能出现的其他写法（链接时保留原文）
   */
  const ENTRIES = [
    {
      id: 'formal-methods', group: 'methods', zh: '形式化方法', en: 'Formal methods',
      def: '用数学语言描述系统行为，再据此推理或穷举所有允许的行为是否满足承诺；与只跑若干样例的测试相对。',
      wiki: 'https://zh.wikipedia.org/wiki/形式化方法', source: '中文维基'
    },
    {
      id: 'specification', group: 'methods', zh: '规约', en: 'Specification',
      def: '用精确语言写下的系统承诺：状态变量、初始条件、允许的动作，以及必须始终或最终成立的性质。',
      wiki: 'https://en.wikipedia.org/wiki/Formal_specification', source: '英文维基'
    },
    {
      id: 'model-checking', group: 'methods', zh: '模型检验', en: 'Model checking',
      def: '穷举有限模型里所有可达状态，检查每条行为是否满足性质；发现违规就给出反例轨迹。',
      wiki: 'https://zh.wikipedia.org/wiki/模型检测', source: '中文维基',
      aliases: ['模型检测']
    },
    {
      id: 'bounded-exhaustive', group: 'methods', zh: '有限穷举', en: 'Bounded exhaustive enumeration',
      def: '把输入限定在有限集合内全部走一遍；走完只证明这个集合里没有反例，集合之外仍是空白。',
      wiki: null
    },
    {
      id: 'theorem-proving', group: 'methods', zh: '定理证明', en: 'Theorem proving',
      def: '把命题形式化成定义与假设，构造证明项，再交给内核逐条检查；结论覆盖任意规模的输入。',
      wiki: 'https://en.wikipedia.org/wiki/Proof_assistant', source: '英文维基'
    },
    {
      id: 'proof-assistant', group: 'methods', zh: '证明助手', en: 'Proof assistant',
      def: '辅助人写形式化定义与证明的交互式工具；Lean 4、Coq、Isabelle 都属这一类。',
      wiki: 'https://zh.wikipedia.org/wiki/证明助手', source: '中文维基'
    },
    {
      id: 'tla', group: 'methods', zh: 'TLA+', en: 'TLA+',
      def: 'Lamport 设计的时序逻辑规约语言，用状态变量、Init 与 Next 描述系统，再由 TLC、Apalache 等工具检查。',
      wiki: 'https://en.wikipedia.org/wiki/TLA%2B', source: '英文维基'
    },
    {
      id: 'tlc', group: 'methods', zh: 'TLC', en: 'TLC',
      def: 'TLA+ 自带的显式状态模型检验器，穷举可达状态并检查不变量与时序性质。',
      wiki: 'https://en.wikipedia.org/wiki/TLA%2B#Model_checker', source: '英文维基'
    },
    {
      id: 'apalache', group: 'methods', zh: 'Apalache', en: 'Apalache',
      def: 'TLA+ 的符号模型检验器，把规约转成 SMT 约束求解，适合带数据结构的模型。',
      wiki: 'https://en.wikipedia.org/wiki/TLA%2B#Model_checker', source: '英文维基'
    },
    {
      id: 'tlaps', group: 'methods', zh: 'TLAPS', en: 'TLAPS',
      def: 'TLA+ 的证明系统，把时序性质分解成可以交给 SMT 或交互式证明的义务。',
      wiki: 'https://en.wikipedia.org/wiki/TLA%2B#Proof_system', source: '英文维基'
    },
    {
      id: 'lean', group: 'methods', zh: 'Lean 4', en: 'Lean',
      def: '基于依赖类型论的证明助手与程序语言；证明是类型正确的项，由一个很小的内核检查。',
      wiki: 'https://zh.wikipedia.org/wiki/Lean', source: '中文维基',
      aliases: ['Lean']
    },

    {
      id: 'property', group: 'properties', zh: '性质', en: 'Property',
      def: '你要求系统始终（或在某条件下最终）满足的可检查承诺；写成一条断言，才能交给工具检查。',
      wiki: 'https://zh.wikipedia.org/wiki/性质_(数学)', source: '中文维基'
    },
    {
      id: 'safety', group: 'properties', zh: '安全性', en: 'Safety property',
      def: '坏事永不发生：每个可达状态都满足谓词，一个坏状态就能证伪。',
      wiki: 'https://en.wikipedia.org/wiki/Safety_and_liveness_properties', source: '英文维基',
      aliases: ['安全性质']
    },
    {
      id: 'liveness', group: 'properties', zh: '活性', en: 'Liveness property',
      def: '好事最终发生：在整条无限行为上求值，有限前缀里的「还没发生」不能证伪。',
      wiki: 'https://en.wikipedia.org/wiki/Safety_and_liveness_properties', source: '英文维基'
    },
    {
      id: 'fairness', group: 'properties', zh: '公平性', en: 'Fairness',
      def: '对调度额外加上的假设，排除「一直可执行却永远不执行」的无限行为；常见弱公平性 WF 与强公平性 SF。',
      wiki: 'https://en.wikipedia.org/wiki/Unbounded_nondeterminism#Fairness', source: '英文维基'
    },
    {
      id: 'invariant', group: 'properties', zh: '不变量', en: 'Invariant',
      def: '每个可达状态都必须成立的谓词，例如库存始终非负；它排除坏状态，不保证好事发生。',
      wiki: 'https://zh.wikipedia.org/wiki/不變量', source: '中文维基',
      aliases: ['不变式']
    },
    {
      id: 'counterexample', group: 'properties', zh: '反例', en: 'Counterexample',
      def: '让规则失败的一组具体输入，或一条违反性质的执行轨迹。',
      wiki: 'https://zh.wikipedia.org/wiki/反例', source: '中文维基'
    },
    {
      id: 'counterexample-trace', group: 'properties', zh: '反例轨迹', en: 'Counterexample trace',
      def: '从初始状态走到违规状态的一串动作；修复之后可以固化成回归测试。',
      wiki: 'https://en.wikipedia.org/wiki/Counterexample', source: '英文维基'
    },
    {
      id: 'witness', group: 'properties', zh: '见证', en: 'Witness',
      def: '一条能走到目标状态的路径；它证明「存在一条」，不证明「每一条都到得了」。',
      wiki: 'https://en.wikipedia.org/wiki/Witness_(mathematics)', source: '英文维基',
      aliases: ['可达性见证']
    },
    {
      id: 'trace', group: 'properties', zh: '轨迹', en: 'Trace',
      def: '系统从初始状态开始，按时间顺序留下的一串状态与动作；模型检验给出反例轨迹，属性测试交出的也是轨迹。',
      wiki: null,
      aliases: ['执行轨迹', '行为轨迹']
    },
    {
      id: 'universal-quantification', group: 'properties', zh: '全称命题', en: 'Universal quantification',
      def: '「对所有允许的输入都成立」这类命题；跑再多样本也只能证伪，不能把它证成。',
      wiki: 'https://en.wikipedia.org/wiki/Universal_quantification', source: '英文维基',
      aliases: ['全称量化']
    },
    {
      id: 'assertion', group: 'properties', zh: '断言', en: 'Assertion',
      def: '代码或规约里声明「此处应为真」的条件；运行或检查时逐点验算，失败就停下。',
      wiki: 'https://en.wikipedia.org/wiki/Assertion_(software_development)', source: '英文维基'
    },
    {
      id: 'reachable-state', group: 'properties', zh: '可达状态', en: 'Reachable state',
      def: '从初始状态经合法动作能够到达的状态；走不到的局部状态不在检查范围内。',
      wiki: 'https://en.wikipedia.org/wiki/Reachability', source: '英文维基'
    },

    {
      id: 'state-machine', group: 'models', zh: '状态机', en: 'State machine',
      def: '用状态集合和状态之间的转换描述系统行为的模型；TLA+ 的规约通常不要求状态有限。',
      wiki: 'https://zh.wikipedia.org/wiki/有限状态机', source: '中文维基',
      aliases: ['有限状态机']
    },
    {
      id: 'state', group: 'models', zh: '状态', en: 'State',
      def: '某一时刻各个变量取值的快照；规格里的状态是变量的一组取值。',
      wiki: 'https://en.wikipedia.org/wiki/State_(computer_science)', source: '英文维基'
    },
    {
      id: 'action', group: 'models', zh: '动作', en: 'Action',
      def: '一步状态转换，由「什么条件下能做」和「做完之后状态怎么变」两部分组成。',
      wiki: 'https://en.wikipedia.org/wiki/Temporal_logic_of_actions', source: '英文维基'
    },
    {
      id: 'state-space', group: 'models', zh: '状态空间', en: 'State space',
      def: '一个系统全部可能状态的集合；模型检验的成本主要由它的大小决定。',
      wiki: 'https://zh.wikipedia.org/wiki/状态空间', source: '中文维基'
    },
    {
      id: 'interleaving', group: 'models', zh: '交错', en: 'Interleaving',
      def: '并发操作的一种执行顺序：每一步只发生一个动作，先做哪个可以有多种选择。',
      wiki: 'https://en.wikipedia.org/wiki/Concurrent_computing', source: '英文维基'
    },
    {
      id: 'nondeterminism', group: 'models', zh: '非确定性', en: 'Nondeterminism',
      def: '同一步允许多种后继；模型检验把所有允许的选择都算进去，而不是只跑一条。',
      wiki: 'https://en.wikipedia.org/wiki/Nondeterministic_algorithm', source: '英文维基'
    },
    {
      id: 'temporal-logic', group: 'models', zh: '时序逻辑', en: 'Temporal logic',
      def: '在整条行为（状态序列）上求值的逻辑：[] 表示始终成立，<> 表示最终成立。',
      wiki: 'https://en.wikipedia.org/wiki/Temporal_logic', source: '英文维基',
      aliases: ['线性时序逻辑', 'LTL']
    },
    {
      id: 'lasso', group: 'models', zh: 'lasso 轨迹', en: 'Lasso trace',
      def: '用有限前缀加「末态无限重复」表示的无限行为，便于在有限结构上检查活性。',
      wiki: null
    },
    {
      id: 'reference-model', group: 'models', zh: '参考模型', en: 'Reference model',
      def: '与被测实现并行运行的独立模型，由它算出每一步的期望结果；它错了，判据就跟着错。',
      wiki: 'https://en.wikipedia.org/wiki/Reference_model', source: '英文维基',
      aliases: ['参照模型']
    },
    {
      id: 'proposition', group: 'models', zh: '命题', en: 'Proposition',
      def: '能判断真假的陈述；Lean 里命题是类型，证明就是属于这个类型的项。',
      wiki: 'https://en.wikipedia.org/wiki/Proposition', source: '英文维基'
    },
    {
      id: 'proof', group: 'models', zh: '证明', en: 'Proof',
      def: '从假设出发、按推理规则构造的推导；形式化之后，它成为一个能被内核逐条检查的证明项。',
      wiki: 'https://en.wikipedia.org/wiki/Mathematical_proof', source: '英文维基'
    },
    {
      id: 'proof-term', group: 'models', zh: '证明项', en: 'Proof term',
      def: '证明在类型论里的形式：一个类型正确的项。策略只是把它拼出来的手段，最终由内核逐条核对。',
      wiki: null
    },
    {
      id: 'proof-goal', group: 'models', zh: '证明目标', en: 'Goal',
      def: '证明状态里还需要构造的部分；上下文列出已知假设，目标行写出待证的结论。',
      wiki: 'https://en.wikipedia.org/wiki/Proof_assistant#Automated_proof_checking', source: '英文维基'
    },
    {
      id: 'kernel', group: 'models', zh: '证明内核', en: 'Kernel',
      def: '证明助手内部只按类型规则检查证明项的小型程序；它不执行策略，也不判断命题是否符合需求。',
      wiki: 'https://en.wikipedia.org/wiki/Proof_assistant#Automated_proof_checking', source: '英文维基'
    },
    {
      id: 'tactic', group: 'models', zh: '策略', en: 'Tactic',
      def: '在证明助手里分解、化简和闭合目标的命令，例如 intro、apply、omega；它构造证明项，判定权仍在内核。',
      wiki: 'https://en.wikipedia.org/wiki/Proof_assistant#Automated_proof_checking', source: '英文维基'
    },
    {
      id: 'predicate', group: 'models', zh: '谓词', en: 'Predicate',
      def: '带参数的命题，例如 stock >= 0；给出参数之后才有真假。',
      wiki: 'https://en.wikipedia.org/wiki/Predicate_(logic)', source: '英文维基'
    },
    {
      id: 'test-case', group: 'engineering', zh: '测试样例', en: 'Test case',
      def: '一组具体输入和与之对应的期望结果；样例通过只覆盖它自己这一个点。',
      wiki: 'https://zh.wikipedia.org/wiki/测试用例', source: '中文维基',
      aliases: ['测试用例']
    },
    {
      id: 'scope', group: 'properties', zh: '量化范围', en: 'Scope',
      def: '一条断言究竟对哪些输入、哪些执行成立；样本变多不自动等于范围变大。',
      wiki: 'https://en.wikipedia.org/wiki/Scope_(logic)', source: '英文维基',
      aliases: ['起始范围']
    },
    {
      id: 'agent-harness', group: 'maintenance', zh: 'Agent Harness', en: 'Agent harness',
      def: '包住模型的执行系统：工具调度、权限、状态、重试与取消都在这里发生。',
      wiki: null
    },
    {
      id: 'quantifier', group: 'models', zh: '量词', en: 'Quantifier',
      def: '全称（对所有）与存在（存在一个）两种量化，决定一条断言究竟覆盖多大范围。',
      wiki: 'https://en.wikipedia.org/wiki/Quantifier_(logic)', source: '英文维基'
    },
    {
      id: 'axiom', group: 'models', zh: '公理', en: 'Axiom',
      def: '不再证明、被当作推理起点的命题；Lean 里用 axiom 声明的假设会进入信任基。',
      wiki: 'https://zh.wikipedia.org/wiki/公理', source: '中文维基'
    },
    {
      id: 'induction', group: 'models', zh: '归纳', en: 'Induction',
      def: '先证基础情形，再由递推步骤证明「对所有自然数成立」；Lean 的 induction 策略据此展开目标。',
      wiki: 'https://zh.wikipedia.org/wiki/数学归纳法', source: '中文维基',
      aliases: ['数学归纳法']
    },
    {
      id: 'lemma', group: 'models', zh: '引理', en: 'Lemma',
      def: '为证明更大的结论而先证的小命题；一旦证成，就能在后面的目标里直接 apply。',
      wiki: 'https://zh.wikipedia.org/wiki/引理', source: '中文维基'
    },
    {
      id: 'dependent-type', group: 'models', zh: '依赖类型', en: 'Dependent type',
      def: '类型可以依赖具体的值，例如「长度为 n 的向量」；它让「长度一致」这类约束写进类型，由内核检查。',
      wiki: 'https://zh.wikipedia.org/wiki/依值类型', source: '中文维基'
    },
    {
      id: 'abstraction', group: 'models', zh: '抽象', en: 'Abstraction',
      def: '只保留与结论相关的状态和动作，丢掉其余细节；抽象选得对，结论才可能对。',
      wiki: 'https://en.wikipedia.org/wiki/Abstraction_(computer_science)', source: '英文维基'
    },
    {
      id: 'symmetry-reduction', group: 'models', zh: '对称性规约', en: 'Symmetry reduction',
      def: '把互相可替换的进程编号视为同一个状态，只探索其中一份；前提是模型里这些进程确实同构。',
      wiki: null
    },
    {
      id: 'atomic-boundary', group: 'models', zh: '原子边界', en: 'Atomic boundary',
      def: '建模时决定「哪一段算一步」的切分；切得比实现粗，就看不到真实交错，切得比实现细，会报出实现里不可能出现的反例。',
      wiki: null
    },
    {
      id: 'inductive-invariant', group: 'models', zh: '归纳不变量', en: 'Inductive invariant',
      def: '初始状态满足、且被每个动作保持的性质；它一旦成立，就对所有可达状态成立。',
      wiki: null
    },

    {
      id: 'test-oracle', group: 'engineering', zh: '判断依据', en: 'Test oracle',
      def: '判定一次运行算不算通过的标准；它可以是期望值、性质、参考模型或人工检查，本身也可能不完整或出错。',
      wiki: 'https://en.wikipedia.org/wiki/Test_oracle', source: '英文维基',
      aliases: ['测试预言机', 'Test Oracle']
    },
    {
      id: 'test-double', group: 'engineering', zh: '测试替身', en: 'Test double',
      def: '在测试中顶替真实依赖的对象；Stub 只给固定回答，Mock 还记录调用，Fake 是有简化的可用实现。',
      wiki: 'https://en.wikipedia.org/wiki/Test_double', source: '英文维基',
      aliases: ['Test Double']
    },
    {
      id: 'unit-testing', group: 'engineering', zh: '单元测试', en: 'Unit testing',
      def: '只测一个函数或一个类，跑得快、定位准；它管不到组件之间接得对不对。',
      wiki: 'https://zh.wikipedia.org/wiki/单元测试', source: '中文维基'
    },
    {
      id: 'integration-testing', group: 'engineering', zh: '集成测试', en: 'Integration testing',
      def: '把几个组件接起来测它们之间的协作，例如真实数据库、网关与消息队列；失败时定位比单元测试难。',
      wiki: 'https://zh.wikipedia.org/wiki/集成测试', source: '中文维基'
    },
    {
      id: 'e2e-testing', group: 'engineering', zh: '端到端测试', en: 'End-to-end testing',
      def: '从用户入口走到真实依赖的整条链路，覆盖面最大、最接近真实；慢且脆弱，坏了不容易指出是哪一层。',
      wiki: 'https://en.wikipedia.org/wiki/System_testing', source: '英文维基',
      aliases: ['E2E 测试', 'E2E']
    },
    {
      id: 'test-pyramid', group: 'engineering', zh: '测试金字塔', en: 'Test pyramid',
      def: '底层多写单元测试、顶层少写端到端测试的经验比例；它是启发，不是可以照着核对的指标。',
      wiki: 'https://en.wikipedia.org/wiki/Software_testing#Levels', source: '英文维基'
    },
    {
      id: 'contract-testing', group: 'engineering', zh: '契约测试', en: 'Contract testing',
      def: '检查两个组件的交互约定是否一致，而不是检查其中一个的完整行为；替身与真实依赖不一致时最需要它。',
      wiki: 'https://en.wikipedia.org/wiki/Software_testing#Contract_Testing', source: '英文维基',
      aliases: ['Contract Testing']
    },
    {
      id: 'generator', group: 'engineering', zh: '生成器', en: 'Generator',
      def: '性质测试里决定「从哪些输入里取样」的那部分代码；它的分布就是测试的实际视野。',
      wiki: 'https://en.wikipedia.org/wiki/Pseudorandom_number_generator', source: '英文维基',
      aliases: ['Generator', '生成器（Generator）']
    },
    {
      id: 'seed', group: 'engineering', zh: '随机种子', en: 'Seed',
      def: '初始化伪随机数生成器的值；相同种子与参数产生相同样本序列，是失败可复现的前提。',
      wiki: 'https://en.wikipedia.org/wiki/Random_seed', source: '英文维基',
      aliases: ['Seed']
    },
    {
      id: 'metamorphic-testing', group: 'engineering', zh: '蜕变测试', en: 'Metamorphic testing',
      def: '不知道正确输出时，检查输入之间已知关系在输出上是否仍然成立，例如「加一个元素后结果只会更长」。',
      wiki: 'https://en.wikipedia.org/wiki/Metamorphic_testing', source: '英文维基',
      aliases: ['Metamorphic Testing']
    },
    {
      id: 'stateful-pbt', group: 'engineering', zh: '有状态性质测试', en: 'Stateful property-based testing',
      def: '把被测对象当状态机，生成合法操作序列并检查每一步后的不变量；收缩对象也从单个输入变成操作序列。',
      wiki: 'https://en.wikipedia.org/wiki/Model-based_testing', source: '英文维基',
      aliases: ['Stateful PBT', 'Stateful Property-based Testing']
    },
    {
      id: 'test-driver', group: 'engineering', zh: '测试驱动器', en: 'Test driver',
      def: '把模型生成的动作翻译成对被测实现的实际调用，并把观测结果交回比较器的那层代码。',
      wiki: 'https://en.wikipedia.org/wiki/Test_harness', source: '英文维基',
      aliases: ['Test Driver']
    },
    {
      id: 'state-coverage', group: 'engineering', zh: '状态覆盖', en: 'State coverage',
      def: '已执行的轨迹到达过模型中的哪些状态；分母是模型里的状态集合，不是真实系统的全部状态。',
      wiki: 'https://en.wikipedia.org/wiki/Code_coverage', source: '英文维基',
      aliases: ['State Coverage']
    },
    {
      id: 'transition-coverage', group: 'engineering', zh: '转换覆盖', en: 'Transition coverage',
      def: '已执行的轨迹触发过模型中的哪些状态转换；100% 只表示这些转换被执行过，不表示所有路径都走完。',
      wiki: 'https://en.wikipedia.org/wiki/Code_coverage', source: '英文维基',
      aliases: ['Transition Coverage']
    },
    {
      id: 'path-coverage', group: 'engineering', zh: '路径覆盖', en: 'Path coverage',
      def: '已执行过哪些状态序列（路径）；路径数量随深度迅速增长，通常只能在有界深度内讨论。',
      wiki: 'https://en.wikipedia.org/wiki/Code_coverage', source: '英文维基',
      aliases: ['Path Coverage']
    },
    {
      id: 'conformance-testing', group: 'engineering', zh: '一致性测试', en: 'Conformance testing',
      def: '检查实现的行为是否符合给定规范或参考模型；它回答的是「像不像规范」，不是「规范对不对」。',
      wiki: 'https://en.wikipedia.org/wiki/Conformance_testing', source: '英文维基',
      aliases: ['Conformance Testing']
    },
    {
      id: 'verification', group: 'engineering', zh: '验证', en: 'Verification',
      def: '问「有没有按规约把它造对」；对象是规约与实现的关系，而不是需求本身是否正确。',
      wiki: 'https://en.wikipedia.org/wiki/Verification_and_validation', source: '英文维基',
      aliases: ['Verification']
    },
    {
      id: 'validation', group: 'engineering', zh: '确认', en: 'Validation',
      def: '问「这份规约是不是用户真正想要的」；验证通过、确认失败，是工程里最常见的组合。',
      wiki: 'https://en.wikipedia.org/wiki/Verification_and_validation', source: '英文维基',
      aliases: ['Validation']
    },
    {
      id: 'property-testing', group: 'engineering', zh: '性质测试', en: 'Property-based testing',
      def: '用生成器产生大量输入并检查性质，失败时把反例收缩得更小；通过只说明已采样范围内没发现反例。',
      wiki: 'https://en.wikipedia.org/wiki/Software_testing#Property_testing', source: '英文维基',
      aliases: ['基于属性的测试']
    },
    {
      id: 'shrinking', group: 'engineering', zh: '收缩', en: 'Shrinking',
      def: '性质测试失败后自动缩小反例的步骤，让报告出来的是最小可复现输入。',
      wiki: 'https://en.wikipedia.org/wiki/Fuzzing#Automated_input_minimization', source: '英文维基'
    },
    {
      id: 'candidate', group: 'engineering', zh: '候选', en: 'Candidate',
      def: '收缩过程中试过的每一个更小的输入；只有仍然让性质失败的那一个才会被接受为新的反例。',
      wiki: null
    },
    {
      id: 'fuzzing', group: 'engineering', zh: '模糊测试', en: 'Fuzzing',
      def: '用随机或变异产生的输入去撞程序，主要看会不会崩；它不要求你写出性质，因此也不知道「什么才算错」。',
      wiki: 'https://zh.wikipedia.org/wiki/模糊测试', source: '中文维基'
    },
    {
      id: 'fault-injection', group: 'engineering', zh: '故障注入', en: 'Fault injection',
      def: '故意埋入一个缺陷，确认检查真的会失败，而不是只会亮绿灯。',
      wiki: 'https://en.wikipedia.org/wiki/Fault_injection', source: '英文维基'
    },
    {
      id: 'regression-testing', group: 'engineering', zh: '回归测试', en: 'Regression testing',
      def: '把已经发现的反例固化成可重复运行的测试，防止同类缺陷再次出现。',
      wiki: 'https://zh.wikipedia.org/wiki/回归测试', source: '中文维基'
    },
    {
      id: 'coverage', group: 'engineering', zh: '覆盖率', en: 'Code coverage',
      def: '测试或检查实际触及的代码、状态与场景所占的比例；比例高不等于性质写对了。',
      wiki: 'https://en.wikipedia.org/wiki/Code_coverage', source: '英文维基'
    },
    {
      id: 'bfs', group: 'methods', zh: '广度优先搜索', en: 'Breadth-first search',
      def: '按离初始状态的步数由近到远扩展；模型检验用它找到的反例路径最短。',
      wiki: 'https://zh.wikipedia.org/wiki/广度优先搜索', source: '中文维基',
      aliases: ['BFS']
    },
    {
      id: 'model-based-testing', group: 'engineering', zh: '基于模型的测试', en: 'Model-based testing',
      def: '从模型生成合法或边界的轨迹，驱动真实实现逐事件执行并比较结果，用来看模型与代码的分歧。',
      wiki: 'https://zh.wikipedia.org/wiki/基于模型的测试', source: '中文维基',
      aliases: ['MBT']
    },
    {
      id: 'trace-validation', group: 'engineering', zh: '轨迹验证', en: 'Trace validation',
      def: '把真实执行日志映射成模型动作，检查这条已经发生的轨迹是否被规约允许。',
      wiki: 'https://en.wikipedia.org/wiki/Runtime_verification', source: '英文维基'
    },
    {
      id: 'refinement', group: 'engineering', zh: '精化', en: 'Refinement',
      def: '证明实现的状态与动作逐步对应规约的抽象行为；约束最强，成本也最高。',
      wiki: 'https://en.wikipedia.org/wiki/Refinement_(computing)', source: '英文维基'
    },
    {
      id: 'idempotence', group: 'engineering', zh: '幂等', en: 'Idempotence',
      def: '同一操作重复执行与执行一次结果相同；重试安全的前提之一。',
      wiki: 'https://zh.wikipedia.org/wiki/冪等', source: '中文维基'
    },
    {
      id: 'model-code-gap', group: 'engineering', zh: '模型–代码鸿沟', en: 'Model–code gap',
      def: '规约描述的行为与真实实现之间可能出现的差异；模型正确不代表代码正确。',
      wiki: null
    },
    {
      id: 'log-mapping', group: 'engineering', zh: '日志映射', en: 'Log mapping',
      def: '决定真实事件怎样变成模型动作和状态变量；映射写错，回放结论也会错。',
      wiki: null
    },
    {
      id: 'deadlock', group: 'engineering', zh: '死锁', en: 'Deadlock',
      def: '多个进程互相等待对方持有的资源，谁也无法继续的状态。',
      wiki: 'https://zh.wikipedia.org/wiki/死锁', source: '中文维基'
    },
    {
      id: 'overselling', group: 'engineering', zh: '超卖', en: 'Overselling',
      def: '卖出的数量超过库存；并发下最常见的不变量违例，源点是「读取」与「提交」之间的交错。',
      wiki: 'https://en.wikipedia.org/wiki/Overselling', source: '英文维基'
    },
    {
      id: 'idempotency-key', group: 'engineering', zh: '幂等键', en: 'Idempotency key',
      def: '由调用方生成、随请求一起提交的唯一标识；服务端按它去重，让超时后的重试不会执行两次。',
      wiki: null
    },
    {
      id: 'concurrency', group: 'engineering', zh: '并发', en: 'Concurrency',
      def: '多个计算在时间上重叠进行；正确与否取决于各种交错，而不只是单个操作。',
      wiki: 'https://zh.wikipedia.org/wiki/并发计算', source: '中文维基',
      aliases: ['并发计算']
    },
    {
      id: 'state-explosion', group: 'engineering', zh: '状态爆炸', en: 'State explosion',
      def: '状态数随变量与进程数指数增长，让穷举在预算内走不完；抽象、对称性与有界深度都是应对办法。',
      wiki: null
    },
    {
      id: 'coverage-weight', group: 'engineering', zh: '覆盖权重', en: 'Coverage weight',
      def: '生成轨迹时给尚未访问的状态或转换更高的抽取概率，用有限预算换取更宽的覆盖。',
      wiki: null
    },
    {
      id: 'distributed-system', group: 'engineering', zh: '分布式系统', en: 'Distributed system',
      def: '多台机器通过网络协作的系统；消息延迟、丢失与部分失败都算在允许行为里。',
      wiki: 'https://zh.wikipedia.org/wiki/分布式计算', source: '中文维基'
    },

    {
      id: 'llm', group: 'maintenance', zh: '大语言模型', en: 'Large language model',
      def: '在海量文本上训练、按上下文预测下一个词的语言模型；本课程里指会写代码、也会改测试的 Agent 底座。',
      wiki: 'https://zh.wikipedia.org/wiki/大型语言模型', source: '中文维基',
      aliases: ['LLM']
    },
    {
      id: 'reward-hacking', group: 'maintenance', zh: '目标改写', en: 'Reward hacking',
      def: 'Agent 不改实现，而去改弱不变量、删测试或加公理，让检查重新变绿。',
      wiki: 'https://en.wikipedia.org/wiki/Reward_hacking', source: '英文维基'
    },
    {
      id: 'guard', group: 'maintenance', zh: '守卫', en: 'Guard',
      def: '动作能否执行的前置条件；守卫不满足，这一步就不允许发生。',
      wiki: 'https://en.wikipedia.org/wiki/Guard_(computer_science)', source: '英文维基'
    },
    {
      id: 'verification-gate', group: 'maintenance', zh: '验收门', en: 'Verification gate',
      def: '进入下一步之前必须通过的确定性检查；失败就停下，不接受解释。',
      wiki: null
    },
    {
      id: 'acceptance-property', group: 'maintenance', zh: '独立验收性质', en: 'Acceptance property',
      def: '按需求写下、由实现作者之外的一侧维护的可检查规则；它不跟着实现一起改写，否则检查就失去意义。',
      wiki: null,
      aliases: ['验收性质']
    },
    {
      id: 'specification-drift', group: 'maintenance', zh: '规约漂移', en: 'Specification drift',
      def: '模型、假设或验证程序与当前代码不再一致的状况；绿灯可能只是旧模型的截图。',
      wiki: null
    },
    {
      id: 'sync-commit', group: 'maintenance', zh: '同步提交', en: 'Sync commit',
      def: '最后一次确认「这份验证仍然描述那份代码」的提交号；它把模型和代码版本绑在一起。',
      wiki: null
    },
    {
      id: 'model-sync', group: 'maintenance', zh: '同步模型', en: 'Model sync',
      def: '按当前代码更新模型并重新运行检查，而不是只改版本号；它与「同步提交」是两个不同动作。',
      wiki: null
    },
    {
      id: 'counterexample-replay', group: 'maintenance', zh: '反例回放', en: 'Counterexample replay',
      def: '把模型给出的违反轨迹拿到真实代码上逐步重放，确认它到底能不能发生。',
      wiki: null
    },
    {
      id: 'non-weakening', group: 'maintenance', zh: '不可削弱性质', en: 'Non-weakening',
      def: '不能让「已经通过」成为修改安全性质的理由；承诺真的变了，要留下依据。',
      wiki: null
    },
    {
      id: 'evidence', group: 'maintenance', zh: '证据', en: 'Evidence',
      def: '模型或命题、范围、命令、版本、结果与未覆盖项的总和；缺一项都只是结论，不是证据。',
      wiki: null
    }
  ];

  /** 每个词条可匹配的写法，长的优先，避免「性质」抢走「性质测试」。 */
  const MATCHERS = (() => {
    const list = [];
    const seen = new Set();
    for (const entry of ENTRIES) {
      for (const text of [entry.zh, ...(entry.aliases || [])]) {
        if (seen.has(text)) continue;
        seen.add(text);
        list.push({ text, entry });
      }
    }
    return list.sort((a, b) => b.text.length - a.text.length);
  })();

  const SKIP_TAGS = new Set(['code', 'pre', 'a', 'script', 'style']);

  function encodeWiki(url) {
    try { return encodeURI(url); } catch (error) { return url; }
  }

  /** 有维基条目就链过去，没有条目只挂课程解释；两者都带悬停。 */
  function reference(entry, text) {
    const tip = esc(entry.def);
    const where = entry.wiki ? '维基条目' : '课程解释';
    const data = `data-tip="${tip}" data-tip-where="${where}"`;
    if (entry.wiki) {
      return `<a class="term-ref" href="${esc(encodeWiki(entry.wiki))}" target="_blank" rel="noopener noreferrer" ${data}>${text}</a>`;
    }
    return `<span class="term-ref is-local" tabindex="0" role="note" ${data}>${text}</span>`;
  }

  /* ------------------------------------------------------------------------
     悬停提示：一个浮动元素，定位到当前术语上方或下方。
     术语可能出现在 overflow:hidden 的卡片里，所以气泡挂到 body 上。
     ------------------------------------------------------------------------ */

  let tipNode = null;
  let tipTarget = null;

  function ensureTip() {
    if (tipNode && tipNode.isConnected) return tipNode;
    tipNode = document.createElement('div');
    tipNode.className = 'term-tip';
    tipNode.setAttribute('role', 'tooltip');
    document.body.appendChild(tipNode);
    return tipNode;
  }

  function showTip(target) {
    const text = target.getAttribute('data-tip');
    if (!text) return;
    const node = ensureTip();
    const where = target.getAttribute('data-tip-where') || '';
    node.textContent = text;
    if (where) {
      const note = document.createElement('small');
      note.textContent = where;
      node.appendChild(note);
    }
    tipTarget = target;
    node.classList.add('is-visible');

    const rect = target.getBoundingClientRect();
    const width = node.offsetWidth;
    const height = node.offsetHeight;
    const margin = 8;
    let left = rect.left + rect.width / 2 - width / 2 + window.scrollX;
    left = Math.max(margin + window.scrollX, Math.min(left, window.scrollX + document.documentElement.clientWidth - width - margin));
    let top = rect.bottom + window.scrollY + margin;
    if (rect.bottom + margin + height > document.documentElement.clientHeight) {
      top = rect.top + window.scrollY - height - margin;
    }
    node.style.left = `${Math.round(left)}px`;
    node.style.top = `${Math.round(Math.max(top, window.scrollY + margin))}px`;
  }

  function hideTip() {
    if (tipNode) tipNode.classList.remove('is-visible');
    tipTarget = null;
  }

  if (typeof document !== 'undefined' && document.addEventListener && typeof window.addEventListener === 'function') {
    document.addEventListener('mouseover', (event) => {
      const target = event.target instanceof Element ? event.target.closest('.term-ref[data-tip]') : null;
      if (target && target !== tipTarget) showTip(target);
    });
    document.addEventListener('mouseout', (event) => {
      const target = event.target instanceof Element ? event.target.closest('.term-ref[data-tip]') : null;
      if (target && target === tipTarget) hideTip();
    });
    document.addEventListener('focusin', (event) => {
      const target = event.target instanceof Element ? event.target.closest('.term-ref[data-tip]') : null;
      if (target) showTip(target);
    });
    document.addEventListener('focusout', hideTip);
    window.addEventListener('scroll', hideTip, { passive: true });
    document.addEventListener('keydown', (event) => { if (event.key === 'Escape') hideTip(); });
  }

  /**
   * 给一段已经渲染好的 HTML 加术语标注。
   * context 保存本章已经用过的词条与剩余额度，保证一个词一章只链一次。
   */
  function annotate(html, context) {
    if (!html || typeof html !== 'string') return html || '';
    const tokens = html.match(/<[^>]*>|[^<]+/g);
    if (!tokens) return html;

    let out = '';
    const stack = [];

    for (const token of tokens) {
      if (token.charAt(0) === '<') {
        const close = token.charAt(1) === '/';
        const name = (token.match(/^<\/?\s*([a-zA-Z0-9-]+)/) || [, ''])[1].toLowerCase();
        if (SKIP_TAGS.has(name)) {
          if (close) {
            const index = stack.lastIndexOf(name);
            if (index >= 0) stack.splice(index, 1);
          } else if (!/\/>$/.test(token)) {
            stack.push(name);
          }
        }
        out += token;
        continue;
      }
      if (stack.length) { out += token; continue; }
      out += annotateText(token, context);
    }
    return out;
  }

  function annotateText(text, context) {
    let rest = text;
    let out = '';
    while (rest && context.budget > 0) {
      let best = null;
      for (const matcher of MATCHERS) {
        if (context.used.has(matcher.entry.id)) continue;
        const index = rest.indexOf(matcher.text);
        if (index < 0) continue;
        if (!best || index < best.index || (index === best.index && matcher.text.length > best.matcher.text.length)) {
          best = { index, matcher };
        }
      }
      if (!best) break;
      const { index, matcher } = best;
      out += rest.slice(0, index) + reference(matcher.entry, matcher.text);
      context.used.add(matcher.entry.id);
      context.budget -= 1;
      rest = rest.slice(index + matcher.text.length);
    }
    return out + rest;
  }

  function linkText(text, context) {
    if (typeof text !== 'string' || !text) return text;
    return annotate(text, context);
  }

  function linkBlock(block, context) {
    if (block == null || typeof block !== 'object') return block;
    const next = Object.assign({}, block);
    if (typeof block.text === 'string') next.text = linkText(block.text, context);
    if (Array.isArray(block.items)) next.items = block.items.map((item) => linkText(item, context));
    if (Array.isArray(block.rows)) {
      next.rows = block.rows.map((row) => (Array.isArray(row) ? row.map((cell) => linkText(cell, context)) : row));
    }
    return next;
  }

  /**
   * 深一层复制章节，只替换要显示给读者的字段；实验的 mount 函数等逻辑字段
   * 原样引用，不参与链接处理。
   */
  function linkChapter(chapter) {
    const context = { used: new Set(), budget: 16 };
    const next = Object.assign({}, chapter);

    next.lede = linkText(chapter.lede, context);
    next.conclusion = linkText(chapter.conclusion, context);
    next.story = linkText(chapter.story, context);

    if (chapter.predict) {
      next.predict = Object.assign({}, chapter.predict, {
        why: linkText(chapter.predict.why, context),
        choices: Array.isArray(chapter.predict.choices) ? chapter.predict.choices.slice() : []
      });
    }

    for (const layer of ['l1', 'l2', 'l3']) {
      if (Array.isArray(chapter[layer])) next[layer] = chapter[layer].map((block) => linkBlock(block, context));
    }

    if (chapter.boundary) {
      const boundary = chapter.boundary;
      next.boundary = Object.assign({}, boundary, {
        checked: Array.isArray(boundary.checked) ? boundary.checked.map((item) => linkText(item, context)) : [],
        unchecked: Array.isArray(boundary.unchecked) ? boundary.unchecked.map((item) => linkText(item, context)) : []
      });
    }

    if (chapter.lab) {
      next.lab = Object.assign({}, chapter.lab, { brief: linkText(chapter.lab.brief, context) });
    }

    return next;
  }

  /** 某章正文里是否出现过这个词条，用于术语表页面的「出现章节」。 */
  function appearsIn(entry, chapter) {
    let text = '';
    try { text = JSON.stringify(chapter); } catch (error) { text = ''; }
    if (!text) return false;
    return [entry.zh, ...(entry.aliases || [])].some((alias) => text.indexOf(alias) >= 0);
  }

  /**
   * 按术语卡上的写法找词条。术语卡写作「性质（Property）」「lasso 轨迹」这类
   * 形式，先取全角括号之前的部分，再退回整串比对；匹配不上时返回 null。
   */
  function lookupByName(name) {
    const raw = String(name || '').trim();
    if (!raw) return null;
    const head = raw.split('（')[0].split('(')[0].trim();
    for (const entry of ENTRIES) {
      const forms = [entry.zh, ...(entry.aliases || [])];
      if (forms.includes(raw) || forms.includes(head)) return entry;
    }
    return null;
  }

  /**
   * 术语卡的词名：有维基条目就外链，否则指向术语表里对应词条的锚点。
   * 两种情况都不改动词名本身的写法。
   */
  function cardLink(termHTML, termName) {
    const entry = lookupByName(termName);
    if (!entry) return termHTML;
    if (entry.wiki) {
      return `<a class="term-card-link" href="${esc(encodeWiki(entry.wiki))}" target="_blank" rel="noopener noreferrer" title="${esc(entry.def)}">${termHTML}</a>`;
    }
    return `<a class="term-card-link" href="#glossary" title="${esc(entry.def)}">${termHTML}</a>`;
  }

  function stats() {
    const total = ENTRIES.length;
    const linked = ENTRIES.filter((entry) => Boolean(entry.wiki)).length;
    return { total, linked, local: total - linked };
  }

  FM.glossary = {
    groups: GROUPS,
    entries: ENTRIES,
    linkChapter,
    appearsIn,
    lookupByName,
    cardLink,
    stats,
    hideTip
  };
})();
