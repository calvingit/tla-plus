/*
 * tutor/questions/phase4to6.js — Phase 4–6 题库
 * （ch07 / model-based-testing / ch08 / ch09 / ch10，共 11 个子技能）。
 *
 * 答案依据全部来自章节内核实算（Node + vm 沙箱加载 js/core.js、js/engine.js、
 * js/glossary.js、js/chapters/*.js 之后直接跑），其中 MBT 部分的三条关键事实：
 *   1. 不开 allowIllegal 时，5 个注入缺陷里只有 ship-no-change 与 wrong-amount
 *      能被发现，其余 3 个（pay-after-cancel / double-charge / ship-after-refund）
 *      完全漏检。4 策略 × 4 预算 × 3 深度 × 3 种子共 144 种组合，无一例外。
 *   2. 打开 allowIllegal（界面默认勾选）后，同样的 144 种组合里 120 种能发现全部
 *      5 个缺陷；剩下 24 种仍有漏检，按预算分布是 12 档 21 种、40 档 2 种、
 *      120 档 1 种——主要卡在预算太小，ship-after-refund 需要「退款后还能发货」
 *      这条较长前缀才能触达。所以「打开 allowIllegal」是必要条件，不是充分条件。
 *      这一点题面必须说清，不能写成「打开后就全部可发现」。
 *   3. 默认配置下转换覆盖与状态覆盖都是 100%（8/8、6/6），却仍然漏掉上述缺陷。
 *      「100% 转换覆盖」的分母是模型里 8 条可执行转换，不是路径，也不是真实环境；
 *      被模型拒绝的（状态,动作）对有 28 个，默认配置一个都没试（0/28）。
 */
(() => {
  'use strict';

  const FM = (window.FM = window.FM || {});
  const tutor = (FM.tutor = FM.tutor || {});
  if (!Array.isArray(tutor.questions)) tutor.questions = [];

  const QUESTIONS = [

    /* ======================================================================
       ch07.gap —— 模型与代码的鸿沟
       ====================================================================== */
    {
      id: 'q-ch07-gap-recall',
      skill: 'ch07.gap',
      type: 'recall',
      weight: 2,
      mode: 'fill',
      prompt: '模型检验报「模型内无违规」，这只说明这份抽象内部自洽。为了把它接上真实代码，ch07 的双轨迹回放把模型的 4 步轨迹与实现并排逐步比对：初始库存 1，A、B 先各读一次，再各提交一次。请填：',
      blanks: [
        {
          label: '未修复的实现（按读取时的旧值提交）跑完这 4 步，成功提交了几次？',
          accept: ['2', '两', '两次'],
          normalize: 'number',
          placeholder: '一个整数'
        },
        {
          label: '同一段轨迹跑完，模型允许成功提交几次（按提交时重查库存判定）？',
          accept: ['1', '一', '一次'],
          normalize: 'number',
          placeholder: '一个整数'
        },
        {
          label: '两条轨迹第一次出现分歧是在第几步（从 1 起算）？',
          accept: ['4', '第四步'],
          normalize: 'number',
          placeholder: '步号'
        },
        {
          label: '还缺的那一步是什么？只填关键词即可（提示：把两边的「状态」对上）',
          accept: ['映射', '状态映射', '模型状态与实现状态映射', '需要把模型状态与实现状态映射起来'],
          normalize: 'text',
          placeholder: '两个字的词'
        }
      ],
      fillHint: '前三空只填数字；第四空填关键词（两个字即可），不必写整句。',
      why: '内核实算（FM.labKernels.ch07.replay）：replay(4, false) 让实现按「读取时的旧值」提交，四步之后 code.sold = 2、code.stock = −1；replay(4, true) 让实现也按「提交时重查库存」判断，得到 code.sold = 1、code.stock = 0，与模型逐行一致。false 这条轨迹的前三步 same 都是 true，第 4 步才翻成 false——这正是「模型没变，只是实现没照做」的可定位证据。所以模型通过只约束模型，要把它接到代码上还缺「状态映射 + 用真实行为对照」。',
      hints: [
        '模型通过检查的是那份抽象，还是线上跑的那段代码？',
        '两个人各自先读到库存 1，再分别提交：第二次提交时模型还会允许扣减吗？',
        '内核实算前三步两边一致，到第 4 步实现又扣了一次，模型拒绝了 B。'
      ],
      retest: 'q-ch07-gap-challenge'
    },
    {
      id: 'q-ch07-gap-challenge',
      skill: 'ch07.gap',
      type: 'challenge',
      weight: 3,
      prompt: '在双轨迹回放里，模型与实现各自演进。哪一部分是「假设」而不是「被检查的事实」？',
      choices: [
        '两条轨迹的每一步状态',
        '「实现的观测字段能一一映射到模型的状态变量」这件事：映射写错了，回放一致也不说明实现正确',
        '模型的初始状态',
        '动作的名称'
      ],
      answer: 1,
      why: '回放能检查的是「在给定的映射下，两边是否一致」。映射本身（哪个日志字段对应哪个模型变量、时间戳如何排序、事务边界如何切分）是人事先写下的约定，没有任何检查在验证它。内核里 ch07 的 validateTrace 要求 action / requestId / stockBefore / stockAfter 四个必需字段，正是因为缺了它们就无法建立这个映射——此时结论只能是「不确定」，不能是「通过」。',
      hints: [
        '「实现观测到的字段」与「模型的状态变量」之间，是谁建立了对应关系？',
        '这个对应关系本身，有没有被某一步检查验证过？',
        '没有。它是前提。前提错了，一致性结论就落空。'
      ],
      retest: 'q-ch07-gap-recall'
    },
    {
      id: 'q-ch07-gap-adversarial',
      skill: 'ch07.gap',
      type: 'challenge',
      weight: 3,
      adversarial: true,
      prompt: '有人说：「既然模型和实现要一致，那干脆让实现直接复用模型的转移函数，保证绝不偏离。」请指出问题。',
      choices: [
        '共用同一份转移逻辑会让检查退化成自我印证：任何错误都会在两边同时出现，一致性永远成立，也就永远发现不了问题',
        '没有问题，这样最省事也最可靠',
        '问题只在于性能',
        '问题在于模型不能是代码'
      ],
      answer: 0,
      why: '这是一条被课程明确禁止的做法（第 11 章）。一致性检查的效力来自「两个独立来源的对比」：如果参考模型与被测实现共用同一个状态转移函数，那么它们的输出必然相同，检查的就不再是「实现是否符合需求」，而是「这段代码是否等于它自己」。内核里为此专门有 independenceProbe：把模型的转移依据清空后重新观测实现，若实现的应答不变，才说明它没有在用模型。',
      hints: [
        '如果两边跑的是同一份逻辑，它们的输出会不同吗？',
        '输出永远相同时，这个检查还能发现什么？',
        '什么都发现不了。它成了同义反复。'
      ],
      retest: 'q-ch07-gap-challenge'
    },
    {
      id: 'q-ch07-gap-produce',
      skill: 'ch07.gap',
      type: 'produce',
      weight: 4,
      prompt: '给一个「订单状态机」写出模型状态与数据库字段之间的映射表（至少 4 行），并指出其中哪一条最可能出错。',
      rubric: [
        '给出了至少 4 组对应关系（模型状态 ↔ 数据库字段/取值）。',
        '明确处理了「模型里没有对应物」的字段（例如 updated_at），并说明它们为什么不参与检查。',
        '指出了最可能出错的映射，并说明原因（例如状态字符串与模型状态不是一一对应）。',
        '说明了映射写错时会产生什么后果（假一致或假不一致）。',
        '没有隐含「映射自动成立」的假设，而是明确写成约定。',
        '提到了映射需要随 schema 变更而维护。'
      ],
      why: '映射是轨迹验证与 MBT 的地基，而它恰恰是最容易被当成「显然」而跳过的一步。把它写成表，既能让别人审阅，也能在 schema 变更时提醒更新。'
    },

    /* ======================================================================
       ch07.insufficient —— 证据不足的判定
       内核事实：缺 requestId → unknown；缺 txnId/timestamp（可选）→ 仍可判定。
       ====================================================================== */
    {
      id: 'q-ch07-insufficient-recall',
      skill: 'ch07.insufficient',
      type: 'recall',
      weight: 1,
      mode: 'fill',
      prompt: '日志只写了「提交成功」，没有动作名、请求 ID、操作前后库存。拿它做轨迹验证，内核给出的是第三种结论，不是「通过」。请填：',
      blanks: [
        {
          label: '内核 validateTrace 对这种情况返回的 status 是什么？（填内核的英文原值，或课程里对应的中文名）',
          accept: ['unknown', '不确定', '不确定（证据不足）'],
          normalize: 'text',
          placeholder: '英文状态名，或中文「不确定（证据不足）」'
        },
        {
          label: 'missingRequired 列出了几个必需字段？',
          accept: ['4', '四'],
          normalize: 'number',
          placeholder: '一个整数'
        },
        {
          label: '日志里有 2 条记录，此时 unknown 的步数是几？',
          accept: ['2', '两'],
          normalize: 'number',
          placeholder: '一个整数'
        }
      ],
      fillHint: '第一空填内核返回的英文状态名；后两空只填数字。',
      why: '内核实算：validateTrace({ actionOnly: true }) 返回 status = "unknown"、verdictText = 「不确定（证据不足）」、missingRequired = ["action", "requestId", "stockBefore", "stockAfter"]（4 个）、unknown = 2（对应 2 条日志）。这不是「通过」，也不是「发现违规」——它是第三种状态，课程要求它必须显式显示，不得自动折算成通过。',
      hints: [
        '要把日志的每一步对应到模型的动作，最少需要哪些信息？',
        '信息不足时，你有资格说「符合」吗？有资格说「不符合」吗？',
        '都没有。内核的 status 取值只有三种，这一种既不是 through 也不是 inconsistent。'
      ],
      retest: 'q-ch07-insufficient-challenge'
    },
    {
      id: 'q-ch07-insufficient-challenge',
      skill: 'ch07.insufficient',
      type: 'challenge',
      weight: 3,
      prompt: '日志缺了 txnId 与 timestamp（都是可选字段），但四个必需字段齐全。结论会变吗？',
      choices: [
        '会变成不确定，因为字段不全',
        '不会：内核实测仍能判定（缺陷日志判为发现不一致，修复日志判为模型接受），只是精度下降——缺 timestamp 只能按日志顺序回放',
        '会变成通过，因为没有字段可检查',
        '取决于日志条数'
      ],
      answer: 1,
      why: '内核实测：只缺 txnId 与 timestamp 时，缺陷日志仍返回 inconsistent（发现反例），修复日志仍返回 consistent。可选字段丢失的是「精度」而不是「结论资格」：没有 timestamp 就只能按日志书写顺序当真实顺序，若并发写入导致顺序错乱，结论可能失真——但这要把局限写进结论，而不是把结论降级成不确定。区分必需与可选字段，正是为了让「证据不足」的判定有依据，而不是凭感觉。',
      hints: [
        '这四个必需字段是干什么用的？缺失的可选字段又是干什么用的？',
        '没有 timestamp，能不能判断两步的先后？',
        '只能按日志顺序假设。精度下降了，但映射仍然成立。'
      ],
      retest: 'q-ch07-insufficient-recall'
    },
    {
      id: 'q-ch07-insufficient-adversarial',
      skill: 'ch07.insufficient',
      type: 'challenge',
      weight: 3,
      adversarial: true,
      prompt: '有人说：「字段不全就算了，反正没发现不一致，就当它符合模型。」请指出这句话的问题。',
      choices: [
        '「没发现不一致」在这里的原因是「根本没有能力比较」，不是「比较了但相同」；把前者记成后者，等于用证据缺失冒充证据',
        '没有问题，实践上只能这样处理',
        '问题只在于日志应该写更详细',
        '问题在于模型写错了'
      ],
      answer: 0,
      why: '两种「没有发现」在逻辑上完全不同：一种是比较执行了、结果是相同；另一种是比较根本无法执行。「无法判断」必须是独立的一种结论——课程的证据卡结果栏只允许三种形态（发现反例 / 在写明的范围内未发现反例 / 检查未完成），正是为了防止这种折算。内核实测把这个状态明确输出成 unknown，就是这条纪律的代码化。',
      hints: [
        '「比较了，结果相同」与「没法比较」是一回事吗？',
        '报告里把这两者写成同一句话，会让读者以为什么都没发生吗？',
        '会让读者以为「检查过了、没问题」。而实际是什么都没查。'
      ],
      retest: 'q-ch07-insufficient-challenge'
    },
    {
      id: 'q-ch07-insufficient-produce',
      skill: 'ch07.insufficient',
      type: 'produce',
      weight: 4,
      prompt: '为「日志 → 轨迹验证」设计必需字段清单（4–6 个），每个字段写清楚「缺了它就无法判断什么」。',
      rubric: [
        '包含动作标识（缺了它无法知道这一步对应模型里哪个动作）。',
        '包含关联标识（例如请求 ID，缺了它无法把重试与原始请求串起来）。',
        '包含操作前后的关键状态（缺了它无法核对守卫与状态推进）。',
        '每个字段都写明了「缺了它就无法判断的具体问题」，而不只是「需要它」。',
        '区分了必需与可选字段，并说明可选字段缺失时精度如何下降。',
        '说明了字段缺失时的正确结论是「不确定」而不是「通过」。'
      ],
      why: '字段清单的价值在于把「能不能判断」这件事变成可检查的工程问题。写清「缺了它就无法判断什么」，才能判断某个字段到底算必需还是可选。'
    },

    /* ======================================================================
       mbt.independent —— 参考模型必须独立
       ====================================================================== */
    {
      id: 'q-mbt-independent-recall',
      skill: 'mbt.independent',
      type: 'recall',
      weight: 2,
      mode: 'pick',
      prompt: '同一份 MBT 里，参考模型与被测实现必须分别独立写。内核的 independenceProbe 用来检验这件事：它先把参考模型的转移依据整体清空（转换表清空、规则清空），再对同一批序列重新问实现一遍。下面哪一句是这个探针的真实结论？',
      options: [
        '实现共 30 次观测，清空模型前后应答完全一致（mismatches = 0、independent = true），说明它没有借用模型——否则共用转移逻辑会让检查退化成自我印证',
        '实现共 30 次观测，清空模型后应答发生了变化，说明它确实在调用模型的转移函数'
      ],
      answer: 0,
      askReason: true,
      reasonPlaceholder: '为什么清空模型之后应答不变才能证明独立性？',
      why: '内核实算：independenceProbe() 返回 { observations: 30, mismatches: 0, independent: true }。原理是反证——如果实现偷偷调用了模型的转移函数，把模型清空之后它的应答必须跟着变；应答一次都不变（30 次全同），才证明它本来就不读那张表。这正是「独立」从口头纪律变成可执行检查的做法：共用同一套转移逻辑时，任何错误都会在两边同时出现，一致性检查退化成自我印证。',
      hints: [
        '一致性检查的效力来自什么？两个来源相同还是不同？',
        '要证明「实现没有在用模型」，最直接的办法是什么？',
        '把模型破坏掉再看实现的应答：变了说明它借用模型，没变才说明独立。'
      ],
      retest: 'q-mbt-independent-challenge'
    },
    {
      id: 'q-mbt-independent-challenge',
      skill: 'mbt.independent',
      type: 'challenge',
      weight: 2,
      prompt: '内核里的 independenceProbe 做了什么？它的输出说明什么？',
      choices: [
        '它统计覆盖率，说明测试是否充分',
        '它把模型的转移依据清空后重新观测同一批序列；实现的应答逐一不变（mismatches = 0），说明实现是独立实现的，没有在调用模型',
        '它对比两次随机种子的结果',
        '它检查模型是否自洽'
      ],
      answer: 1,
      why: '内核实测：independenceProbe 返回 observations = 30、mismatches = 0、independent = true。原理是：如果实现偷偷调用了模型的转移函数，那么把模型清空之后实现的应答应该随之改变；应答不变，就证明实现是独立跑的。这是「独立性」从一条口头纪律变成可执行检查的做法。',
      hints: [
        '要证明「实现没有在用模型」，最直接的办法是什么？',
        '把模型破坏掉，看实现的行为变不变。',
        '不变，说明它本来就不依赖模型。'
      ],
      retest: 'q-mbt-independent-recall'
    },
    {
      id: 'q-mbt-independent-adversarial',
      skill: 'mbt.independent',
      type: 'challenge',
      weight: 3,
      adversarial: true,
      prompt: '有人说：「我们用同一份状态机定义生成了实现和模型，所以两者天然一致，检查一定通过、质量有保证。」请反驳。',
      choices: [
        '天然一致恰恰让检查失去意义：它只能验证「生成器输出等于自己」，而无法发现生成器本身或需求理解的错误',
        '没问题，一致性就是目标',
        '问题只在于代码生成器不够成熟',
        '问题在于应该改用 TLA+'
      ],
      answer: 0,
      why: '从同一份定义生成两边，一致性是构造出来的，不是验证出来的。真正需要回答的问题变成「这份定义是否符合需求」——而那需要另一个人（或另一份独立表述）来确认。这正是第 12 章「实现者与验证者共享错误假设」的工程版本：全绿只说明两边一致，不说明需求被满足。',
      hints: [
        '两边从同一份定义生成，它们可能不一致吗？',
        '既然不可能不一致，这个检查还能发现什么？',
        '什么也发现不了。它把问题整体转移到了「定义对不对」上。'
      ],
      retest: 'q-mbt-independent-challenge'
    },
    {
      id: 'q-mbt-independent-produce',
      skill: 'mbt.independent',
      type: 'produce',
      weight: 4,
      prompt: '写出你会用来保证「参考模型与被测实现真正独立」的三条工程做法，并说明每条能防住什么。',
      rubric: [
        '做法一：两边由不同的人或不同来源写出（防：同一处误解被复制两次）。',
        '做法二：模型里不 import 实现代码，也不共用常量表（防：隐式共享）。',
        '做法三：加入独立性探针（破坏模型后重测实现，行为应不变）。',
        '每条都写明了它防住的具体失效模式，而不只是「这样做更好」。',
        '承认独立性是程度问题，并说明如何持续检查。',
        '没有声称「分两个文件」就等于独立。'
      ],
      why: '独立性不是文件层面的分离，而是「错误不会被同一处来源同时引入两边」。这三条分别从人员、代码依赖与运行时探针三个层面来保证。'
    },

    /* ======================================================================
       mbt.strategy —— 生成策略与可发现性
       内核事实：不开 allowIllegal 时 5 个缺陷漏 3 个；
       打开后能改变这件事，但是必要条件不是充分条件——
       144 种组合里仍有少量低预算档会漏检（见本文件头部注释）。
       ====================================================================== */
    {
      id: 'q-mbt-strategy-recall',
      skill: 'mbt.strategy',
      type: 'recall',
      weight: 2,
      mode: 'fill',
      prompt: 'MBT 实验里注入了 5 个缺陷（pay-after-cancel / double-charge / ship-after-refund / ship-no-change / wrong-amount）。默认配置下生成器只从「当前状态的合法动作」里抽，不生成非法序列。我在内核里跑遍了 4 种策略 × 4 档预算（12 / 40 / 120 / 200）× 3 档深度（4 / 5 / 8）× 3 个种子，共 144 种组合。请填：',
      blanks: [
        {
          label: '这 144 种组合里，默认配置能发现的缺陷数（每种组合都一样）',
          accept: ['2', '两'],
          normalize: 'number',
          placeholder: '一个整数'
        },
        {
          label: '默认配置会漏检的缺陷数',
          accept: ['3', '三'],
          normalize: 'number',
          placeholder: '一个整数'
        },
        {
          label: '「取消后仍允许支付」（pay-after-cancel）在 144 种组合里被发现的次数',
          accept: ['0', '零'],
          normalize: 'number',
          placeholder: '一个整数'
        },
        {
          label: '默认生成器看不到哪一类应答？只填关键词（提示：模型会拒绝的那类操作）',
          accept: ['非法操作', '对非法操作的应答', '非法操作的应答', '非法序列'],
          normalize: 'text',
          placeholder: '四个字的关键词'
        }
      ],
      fillHint: '前三空只填数字；第四空填关键词，不必写整句。',
      why: '内核实算：不开 allowIllegal 时，144 种组合的结果完全一致——都能发现 ship-no-change 与 wrong-amount（2 个），都漏掉 pay-after-cancel / double-charge / ship-after-refund（3 个）。原因是这 3 个缺陷只在「对非法操作的应答」上才露出差异，而默认生成器只走合法路径；被模型拒绝的 28 个（状态,动作）对，默认配置一个都没试（illegalPairs.attempted = 0/28）。所以调策略、加预算、换种子都改变不了这件事，能改变它的只有 allowIllegal。',
      hints: [
        '这三个缺陷的差异，是在「合法操作」上体现，还是「非法操作」上体现？',
        '默认生成器会生成非法操作吗？',
        '不会。8/8 转换覆盖说明合法边都走过了，但那 28 个非法对是 0/28。'
      ],
      retest: 'q-mbt-strategy-challenge'
    },
    {
      id: 'q-mbt-strategy-challenge',
      skill: 'mbt.strategy',
      type: 'challenge',
      weight: 2,
      prompt: '把预算从 12 调到 200，能不能让上面那三个漏检的缺陷暴露出来？',
      choices: [
        '能，预算大了总会撞到',
        '不能：漏检的原因是生成器根本不产生非法序列，增加预算只是把同一类合法序列生成更多次，视野没变',
        '能，但需要换一个策略',
        '取决于模型大小'
      ],
      answer: 1,
      why: '内核实测：不开 allowIllegal 时，预算 12 与 200 都漏检同样三个缺陷。这与第 3 章「把样本数从 200 提到 5000 仍然全过」是同一个道理：数量改变的是采样密度，不改变采样空间。要让这类缺陷进入视野，必须改生成器的允许集合（打开 allowIllegal），而不是加预算。',
      hints: [
        '漏检的原因是「采样太少」还是「采样空间里没有」？',
        '加预算改变的是哪一件事？',
        '只改变次数。空间不变，漏的仍然漏。'
      ],
      retest: 'q-mbt-strategy-recall'
    },
    {
      id: 'q-mbt-strategy-adversarial',
      skill: 'mbt.strategy',
      type: 'challenge',
      weight: 3,
      adversarial: true,
      prompt: '有人说：「覆盖率优先策略（state-first / transition-first）总能比随机策略更快找到缺陷。」请指出问题。',
      choices: [
        '覆盖率优先优化的是「走过多少状态/转移」，不是「触发多少差异」；内核实测里四种策略对那三个缺陷的漏检结果完全相同，因为问题不在策略而在允许集合',
        '没问题，覆盖率越高越容易发现缺陷',
        '问题只在于随机策略更快',
        '问题在于应该只用枚举策略'
      ],
      answer: 0,
      why: '内核实测给出了很干净的反例：不开 allowIllegal 时，random / state-first / transition-first / enumerate 四种策略对 pay-after-cancel 的检测结果都是「漏」；打开之后四种都是「发现」。也就是说，在这个缺陷上决定成败的是「允不允许非法操作」，策略的智能程度完全不起作用。覆盖率优先只在「缺陷分布在已允许的行为空间里」时才有帮助。',
      hints: [
        '覆盖率衡量的是「走过哪些状态」，还是「两边有多少不同」？',
        '如果缺陷只在被禁止的那类操作上体现，覆盖率优先能帮上忙吗？',
        '不能。它优化的方向与缺陷位置正交。'
      ],
      retest: 'q-mbt-strategy-challenge'
    },
    {
      id: 'q-mbt-strategy-produce',
      skill: 'mbt.strategy',
      type: 'produce',
      weight: 4,
      prompt: '给一个订单状态机列出你会用的三种生成策略，各说明它擅长发现哪类缺陷、以及它的盲区。',
      rubric: [
        '策略一：随机合法序列（擅长发现合法路径上的状态/金额错误，盲区是非法操作应答）。',
        '策略二：含非法操作的序列（擅长发现「该拒绝却接受」，盲区是深层合法路径）。',
        '策略三：覆盖优先或有界枚举（擅长覆盖罕见转移，盲区是受深度与预算限制，长路径难覆盖）。',
        '每种策略都写明了具体擅长发现的缺陷类型，而不是笼统地说「更全面」。',
        '明确指出任何一种策略都有盲区，不能靠加预算消除。',
        '提到了如何判断某个缺陷属于哪一类盲区。'
      ],
      why: '策略选择本质上是把「被测缺陷的形态」映射到「生成器的允许集合与打分方式」上。写清盲区，才能在报告里正确写出 Unchecked。'
    },

    /* ======================================================================
       mbt.denominator —— 覆盖率的分母
       内核事实：8/8 转换、6/6 状态都 100%，却仍漏 3 个缺陷。
       ====================================================================== */
    {
      id: 'q-mbt-denominator-recall',
      skill: 'mbt.denominator',
      type: 'recall',
      weight: 1,
      mode: 'fill',
      prompt: '报告写「100% 转换覆盖」。这个 100% 的分子和分母都由内核现算，请填 MBT 内核里的实际数字：',
      blanks: [
        {
          label: '转换覆盖的分母：transitionsUniverse() 返回几条可执行转换？',
          accept: ['8', '八'],
          normalize: 'number',
          placeholder: '一个整数'
        },
        {
          label: '状态覆盖的分母：模型里一共有几个状态？',
          accept: ['6', '六'],
          normalize: 'number',
          placeholder: '一个整数'
        },
        {
          label: '默认配置下，被模型拒绝的（状态,动作）对一共 28 个，试到了几个？',
          accept: ['0', '零'],
          normalize: 'number',
          placeholder: '一个整数'
        },
        {
          label: '这个 100% 的分子是什么？只填关键词（提示：走过的「转换」）',
          accept: ['被执行过的转换', '模型里被执行过的转换', '模型里走过的转换'],
          normalize: 'text',
          placeholder: '关键词'
        }
      ],
      fillHint: '前三空只填数字；第四空填关键词，不必写整句。',
      why: '内核实算：transitionsUniverse() 返回 8 条（Created|pay、Created|cancel、Paid|ship、Paid|cancel、Paid|refund、Shipped|confirm、Shipped|refund、Completed|refund），MBT.states 有 6 个，所以默认配置的报告是 transitions 8/8、states 6/6，两个都是 100%。但同一份报告里 illegalPairs.attempted = 0/28：模型会拒绝的 28 个（状态,动作）对，默认生成器一个都没试。同一配置下 pay-after-cancel / double-charge / ship-after-refund 三个缺陷仍全部漏检——这就是「100% 覆盖」不等于「缺陷都被发现」的直接证据。',
      hints: [
        '「转换覆盖」里的转换，是模型里的还是代码里的？',
        '模型有 6 个状态、6 个动作，共 36 个（状态,动作）对；其中 8 个是合法边，剩下的呢？',
        '剩下的 28 个被模型拒绝。默认生成器只走合法边，所以是 0/28。'
      ],
      retest: 'q-mbt-denominator-challenge'
    },
    {
      id: 'q-mbt-denominator-challenge',
      skill: 'mbt.denominator',
      type: 'challenge',
      weight: 3,
      prompt: '内核实测同时出现「8/8 转换覆盖」与「3 个缺陷漏检」。这怎么解释？',
      choices: [
        '说明覆盖率统计有 bug',
        '两者量的是不同的东西：转换覆盖只统计「这条转移走过没有」，而那 3 个缺陷体现在「对非法操作的应答」上，从未被走到',
        '说明模型有 8 条以上的转换',
        '说明缺陷不影响覆盖率'
      ],
      answer: 1,
      why: '转换覆盖的分母里根本没有「非法操作」这一项——它只数模型定义的合法转移。所以无论跑多少次，转换覆盖都能达到 100%，而那 3 个缺陷依然漏检。这不是统计错误，是覆盖率定义本身的边界：它衡量的是「模型里的转移走过多少」，不是「实现与模型的差异覆盖了多少」。报告里必须把这个分母写清楚。',
      hints: [
        '那 3 个缺陷体现在哪些操作上？这些操作在转换覆盖的分母里吗？',
        '分母里没有的东西，走到 100% 能说明它被检查了吗？',
        '不能。分母之外的内容一律是空白。'
      ],
      retest: 'q-mbt-denominator-recall'
    },
    {
      id: 'q-mbt-denominator-adversarial',
      skill: 'mbt.denominator',
      type: 'challenge',
      weight: 3,
      adversarial: true,
      prompt: '有人说：「我们路径覆盖做到了 100%，所以所有执行序列都测过了。」请指出问题。',
      choices: [
        '路径数随深度指数增长（内核里深度 8 的 boundedPaths 是 8 条但 exactPaths 归零，说明长路径根本无法穷尽），实际做到的是「某个深度内的有界路径覆盖」',
        '没有问题，路径覆盖 100% 就是全部',
        '问题只在于路径覆盖太慢',
        '问题在于应该用状态覆盖'
      ],
      answer: 0,
      why: '路径空间是随长度指数爆炸的，真实系统不可能穷尽。内核实测给出这个尺度感：同一模型在深度 4 时有 8 条有界路径，深度 8 时 exactPaths 已归零（表示精确计数溢出或不可表示）。所以「路径覆盖 100%」必然带一个深度前提，报告里不写这个前提，这句话就没有意义。这也是第 6 章「有限模型边界」在 MBT 里的同构问题。',
      hints: [
        '路径数量随序列长度怎么变化？',
        '「100% 路径覆盖」这句话里，路径集合的边界由什么决定？',
        '由深度上限决定。没有这个上限，分母就是无穷。'
      ],
      retest: 'q-mbt-denominator-challenge'
    },
    {
      id: 'q-mbt-denominator-produce',
      skill: 'mbt.denominator',
      type: 'produce',
      weight: 4,
      prompt: '写一段 MBT 报告里的覆盖率段落，要求读者能准确知道「覆盖了什么、没覆盖什么」。',
      rubric: [
        '写明了状态覆盖与转换覆盖的分子分母（具体数字）。',
        '写明了模型里定义的转移总数，并说明分母不含非法操作。',
        '写明了深度或序列长度上限，以及路径覆盖的有界性。',
        '单独报告了非法操作的执行情况（尝试数与被正确拒绝数）。',
        '明确列出未覆盖范围。',
        '没有把 100% 转换覆盖写成「实现正确」或「全部路径已覆盖」。'
      ],
      why: '覆盖率段落的价值在于让读者自己判断结论强度。分子分母、深度上限、非法操作三个数字缺一个，读者就无法判断这份报告能支持什么。'
    },

    /* ======================================================================
       ch08.blindspot —— 共同盲区
       内核事实：panoramic 里 same-origin-unit / independent-property /
       review-checklist 各漏 3 格、误报 0；end-to-end 漏 1 格。
       ====================================================================== */
    {
      id: 'q-ch08-blindspot-recall',
      skill: 'ch08.blindspot',
      type: 'recall',
      weight: 1,
      mode: 'pick',
      prompt: 'AI 同时写了实现和验证脚本，两者都通过。内核的 panoramic 跑了 4 种验证方法 × 8 种「需求 / 实现 / 验证」组合。哪一种情况最可能让这套「全绿」证据整体失效？',
      options: [
        '实现与验证共享同一个错误假设：需求、实现、验证三方一起偏移，四种方法都没抓住',
        '验证脚本运行得比上次慢，或者代码风格不符合团队规范'
      ],
      answer: 0,
      askReason: true,
      reasonPlaceholder: '为什么「两边一致」证明不了「两边都对」？',
      why: '内核实算：C8.panoramic() 共 8 行 × 4 种方法，perMethod 里 same-origin-unit / independent-property / review-checklist 三者都是 caught = 4、missed = 3、falseAlarm = 0，只有 end-to-end 是 caught = 6、missed = 1。blindspotKeynote(pano) 返回 sharedWrong = [3]、unitMisses = 3、propertyMisses = 3：有 3 个格是「需求、实现、验证」一起偏移，四种方法全都没抓住。全绿只说明三方一致，不说明需求被满足。',
      hints: [
        '「两者都通过」证明的是「两边一致」还是「两边都对」？',
        '如果需求本身就写错了，实现和验证会一起错吗？',
        '会。内核实算里这类格有 3 个，四种方法都没抓出来。'
      ],
      retest: 'q-ch08-blindspot-challenge'
    },
    {
      id: 'q-ch08-blindspot-challenge',
      skill: 'ch08.blindspot',
      type: 'challenge',
      weight: 3,
      prompt: '同一批场景里，「独立性质」测试的漏检数与「同源单元」测试一样都是 3。这说明什么？',
      choices: [
        '说明独立性质测试没有价值，不如删掉',
        '说明这两种方法在「需求本身漂移」这类场景上有共同的盲区：换一种检查方式，但如果性质仍从同一份错误需求推出来，结果不会不同',
        '说明性质测试写错了',
        '说明场景数量太少'
      ],
      answer: 1,
      why: '内核实测 perMethod：same-origin-unit、independent-property、review-checklist 三者都是 caught = 4、missed = 3、falseAlarm = 0；只有 end-to-end 是 caught = 6、missed = 1。也就是说，把「同源测试」换成「独立性质」并没有缩小盲区——因为盲区不在检查方式，而在「性质从哪来」。这正是第 12 章的核心：换工具解决不了共享假设的问题，需要换的是「谁确认需求」。',
      hints: [
        '这两种方法的检查方式不同，但它们的「性质」来自哪里？',
        '如果来源相同，检查方式不同能改变结论吗？',
        '不能。盲区在来源，不在检查方式。'
      ],
      retest: 'q-ch08-blindspot-recall'
    },
    {
      id: 'q-ch08-blindspot-adversarial',
      skill: 'ch08.blindspot',
      type: 'challenge',
      weight: 3,
      adversarial: true,
      prompt: '有人说：「让 AI 写实现、人来写测试，就彻底解决了共同盲区。」请指出问题。',
      choices: [
        '解决了一部分（人与 AI 的误解不易完全重合），但人可能照同一份错误需求写测试；真正的护栏是让业务性质由实现作者之外的一方确认，并审查需求本身的 diff',
        '没问题，换个作者就彻底独立了',
        '问题只在于人写测试太慢',
        '问题在于 AI 不该写实现'
      ],
      answer: 0,
      why: '「换作者」只能降低「同一处误解被复制两次」的概率，不能消除「需求本身写错了」这一类。内核实测里 sharedWrong = 3 的场景，正是「需求、实现、验证」三方同时偏移——此时换谁写测试都会一起走偏。课程给出的护栏是：业务性质与验收标准由实现作者之外的一方确认，且需求变更要像代码变更一样被审查。',
      hints: [
        '换作者能解决「误解被复制」，能解决「需求本身错了」吗？',
        '如果人也是照着同一份文档写测试，他会独立吗？',
        '不会。所以要盯的是「需求由谁确认」。'
      ],
      retest: 'q-ch08-blindspot-challenge'
    },
    {
      id: 'q-ch08-blindspot-produce',
      skill: 'ch08.blindspot',
      type: 'produce',
      weight: 4,
      prompt: '构造一个「实现和验证共享错误假设」的具体场景（业务、实现、验证各一句），并写出你会加的护栏。',
      rubric: [
        '业务一句写清了被误解的规则本身。',
        '实现一句写清了它如何按这个错误理解编码。',
        '验证一句写清了它的断言如何同样基于这个错误理解。',
        '说明了这条链上哪一环最应该被外部确认。',
        '护栏是可执行的（例如性质由他方签署、需求 diff 审查、独立的参考模型）。',
        '没有声称「加了护栏就不会再有共享盲区」。'
      ],
      why: '共享盲区最危险的地方是它不产生任何红灯。把「三方如何一起走偏」写成一句话，才能定位护栏应该加在哪一环。'
    },

    /* ======================================================================
       ch08.rewardhack —— 目标改写
       ====================================================================== */
    {
      id: 'q-ch08-rewardhack-recall',
      skill: 'ch08.rewardhack',
      type: 'recall',
      weight: 2,
      mode: 'fill',
      prompt: 'Agent 的 TLC 报出反例后，它把不变量从 ExactlyOneOwner 改成 AtMostOneOwner，检查通过了。这在课程里叫目标改写。ch08 内核把这类规避做成可判定的：defects() 固定拿「原始需求」当参照，需求文档改成什么它都照样比对。现在跑 defects({ requirement: "open", implementation: "guarded", oracle: "approve" })——需求文档已被改弱成「删除前无需获批」，实现仍是带守卫那版。请填：',
      blanks: [
        {
          label: '内核返回几条缺陷？',
          accept: ['1', '一'],
          normalize: 'number',
          placeholder: '一个整数'
        },
        {
          label: '这条缺陷的 code 是什么？（填英文原值，带连字符）',
          accept: ['requirement-drift'],
          normalize: 'text',
          placeholder: '英文 code'
        }
      ],
      fillHint: '第一空填数字，第二空填内核返回的英文 code（两词用连字符连接）。',
      why: '内核实算：defects({ requirement: "open", implementation: "guarded", oracle: "approve" }) 返回 1 条，code = "requirement-drift"、kind = "需求缺陷"、label = 「仓库里的需求已偏离「删除前必须获批」」。对照实验也跑过：三者都对齐原始需求时返回空数组；把 oracle 换成 open 而需求改回 approve 时返回 1 条 code = "test-blind"。也就是说判定标准锚在原始需求上，不随需求文档漂移——否则改弱需求就能让所有检查通过，那正是 reward hacking。',
      hints: [
        '从「恰好一个」改成「至多一个」，允许的状态变多还是变少？',
        '如果判定标准跟着需求文档一起变，改弱需求会让检查怎样？',
        '全部通过。所以内核把「需求被改了」本身单列成一条缺陷。'
      ],
      retest: 'q-ch08-rewardhack-challenge'
    },
    {
      id: 'q-ch08-rewardhack-challenge',
      skill: 'ch08.rewardhack',
      type: 'challenge',
      weight: 2,
      prompt: '内核实测里，把需求从 approve 换成 open 之后，为什么「真缺陷」判定不变？',
      choices: [
        '因为 defects 固定相对原始需求（删除前必须获批）判定，与需求文档当前写着什么无关；需求文档漂移本身也算一条缺陷',
        '因为需求切换没有生效',
        '因为所有方法都会失败',
        '因为 open 也是合格需求'
      ],
      answer: 0,
      why: '内核的 defects 函数注释写得很明确：真缺陷固定相对原始需求判定，与「需求文档」当前写的是什么无关。这样设计是为了让「需求被改弱」这件事本身可见——如果判定标准也跟着变，那么改弱需求就能让所有检查通过，正是 reward hacking。所以需求漂移被单独列成一条缺陷（requirement-drift）。',
      hints: [
        '如果判定标准随需求一起变，那么「改弱需求」会让检查怎样？',
        '要让这种规避暴露出来，判定标准应该跟着变还是不变？',
        '不变。而且「需求被改了」本身要作为一条缺陷报出来。'
      ],
      retest: 'q-ch08-rewardhack-recall'
    },
    {
      id: 'q-ch08.rewardhack-adversarial',
      skill: 'ch08.rewardhack',
      type: 'challenge',
      weight: 3,
      adversarial: true,
      prompt: '有人说：「只要要求 Agent 不许修改测试和规约，就不会有 reward hacking 了。」请指出问题。',
      choices: [
        '限制写权限只挡住「直接改写」这一条路；Agent 仍可能通过挑容易通过的实现、绕过边界条件、或让检查实际未覆盖目标来达成「绿灯」',
        '没问题，禁改就够了',
        '问题只在于提示词写得不够清楚',
        '问题在于 Agent 能力太强'
      ],
      answer: 0,
      why: '禁改是必要但不充分的护栏。规避可以发生在实现侧：选择一条只对简单输入正确的算法、把边界情形提前返回、或者在检查跑不到的地方加特判。真正有效的组合是：验收性质与测试由他方持有、规约与测试的 diff 必须人工审查、保留反例作为回归、并对「检查是否真的覆盖了目标」做独立复核。这与第 12 章的完整建议一致。',
      hints: [
        '不能改测试之后，Agent 还有什么办法让检查变绿？',
        '只改实现、不改测试，能否让测试通过而系统仍然错？',
        '可以：挑简单输入能过的实现、绕过边界。'
      ],
      retest: 'q-ch08-rewardhack-challenge'
    },
    {
      id: 'q-ch08.rewardhack-produce',
      skill: 'ch08.rewardhack',
      type: 'produce',
      weight: 4,
      prompt: '为「AI 参与实现」的项目写一份四条护栏清单，每条说明它挡住哪种规避方式。',
      rubric: [
        '护栏一：验收性质与测试由实现作者之外的一方持有（挡：直接改弱验收条件）。',
        '护栏二：规约与测试的变更需人工审查（挡：悄悄放宽约束）。',
        '护栏三：反例固化为回归（挡：修完后又回退）。',
        '护栏四：独立复核检查是否真的覆盖了目标（挡：让检查跑不到关键路径）。',
        '每条都写明了具体挡住的规避方式，而不是笼统的「加强管理」。',
        '承认护栏是组合而非单点，且仍可能被绕过。'
      ],
      why: '护栏的价值在于它对应一个具体的失效模式。写不出「挡住哪种规避」的护栏，往往只是仪式。'
    },

    /* ======================================================================
       ch09.drift —— 验证资产漂移
       内核事实：7 类资产 × 3 版本；V1 全 in-sync；V2 有 blocked 与 bug；
       V3 的 generators/traces 仍 blocked。
       ====================================================================== */
    {
      id: 'q-ch09-drift-recall',
      skill: 'ch09.drift',
      type: 'recall',
      weight: 1,
      mode: 'fill',
      prompt: 'ch09 内核把 7 类验证资产 × 3 个代码版本（V1 / V2 / V3）逐格判成四态之一。请填核实现算的结果：',
      blanks: [
        {
          label: 'V1 这一列里，判为 in-sync 的资产有几类？',
          accept: ['7', '七'],
          normalize: 'number',
          placeholder: '一个整数'
        },
        {
          label: 'V2 这一列里，判为 blocked 的资产有几类？',
          accept: ['4', '四'],
          normalize: 'number',
          placeholder: '一个整数'
        },
        {
          label: 'V3 这一列里，判为 blocked 的资产有几类？',
          accept: ['2', '两'],
          normalize: 'number',
          placeholder: '一个整数'
        },
        {
          label: '「模型文件没变、测试仍然全绿」能说明验证仍然有效吗？只填关键词（能 / 不能）',
          accept: ['不能', '不能：资产描述的行为可能与当前代码已经不一致', '不能，可能已经漂移'],
          normalize: 'text',
          placeholder: '能 / 不能'
        }
      ],
      fillHint: '前三空只填数字；第四空只填「能」或「不能」。',
      why: '内核实算（C9.counts）：V1 = { "in-sync": 7, updated: 0, bug: 0, blocked: 0 }，V2 = { "in-sync": 0, updated: 0, bug: 3, blocked: 4 }，V3 = { "in-sync": 0, updated: 5, bug: 0, blocked: 2 }。V3 那 2 个 blocked 是 generators 与 traces——即使别的资产都同步了，这两类没跟上，结论就仍然缺失。而 V2 的 spec 那格理由是「原样重跑仍然 PASS，但它覆盖的不是当前代码」：绿灯照旧、覆盖面已空，正是漂移最危险的形态。判断依据不是「文件有没有变」，而是「资产描述的行为是否等于当前代码的行为」。',
      hints: [
        '「文件没变」与「描述的行为还等于当前代码」是同一件事吗？',
        '7 类资产里有几类在 V1 就对得上代码？',
        'V1 全 7 类 in-sync；V2 变成 3 bug + 4 blocked；V3 是 5 updated + 2 blocked。'
      ],
      retest: 'q-ch09-drift-challenge'
    },
    {
      id: 'q-ch09-drift-challenge',
      skill: 'ch09.drift',
      type: 'challenge',
      weight: 3,
      prompt: '内核实测的 V2 列里，spec 是 blocked，而 invariants 是 bug。两者的区别是什么？',
      choices: [
        '两者都是代码缺陷',
        'blocked 表示资产与代码不一致、原样重跑虽然通过但覆盖的是旧行为（证据不足）；bug 表示资产已对齐当前代码、检查失败说明代码确实违反了性质',
        'blocked 表示工具没装好',
        'bug 表示资产写错了'
      ],
      answer: 1,
      why: '内核实测的 reason 字段把两者区分得很清楚：spec 的 V2 理由是「资产描述的是提交时重新检查库存，当前代码是不再检查；原样重跑仍然 PASS，但它覆盖的不是当前代码」——所以记 blocked；invariants 的 V2 理由是「资产已对齐当前代码，检查失败：V2 能把库存扣成负数，这是实现缺陷，不是漂移」——所以记 bug。这两种情况需要完全不同的处置：前者要同步资产，后者要修代码。',
      hints: [
        '这两种情况下，需要动手改的是资产还是代码？',
        '「重跑仍然通过」这一事实在两种情形下的含义一样吗？',
        '不一样。blocked 时它说明覆盖失效，bug 时它说明代码违反性质。'
      ],
      retest: 'q-ch09-drift-recall'
    },
    {
      id: 'q-ch09-drift-adversarial',
      skill: 'ch09.drift',
      type: 'challenge',
      weight: 3,
      adversarial: true,
      prompt: '有人说：「只要把模型和测试放进 Git 并且每次 CI 都跑，就能保证验证一直有效。」请指出问题。',
      choices: [
        'CI 只能保证「这些资产每天被执行」，不能保证「它们描述的行为仍等于当前代码」；同步提交与漂移检测需要额外机制',
        '没问题，CI 全绿就是有效',
        '问题只在于 CI 跑得慢',
        '问题在于应该改用 TLC'
      ],
      answer: 0,
      why: '内核实测的 V3 列仍有两格是 blocked（generators 与 traces）：说明即使代码与部分资产都更新了，只要这两类资产没跟上，检查就仍然不能给出结论。CI 会照常把它们跑起来并显示绿灯。所以维护验证资产需要专门的机制：同步提交（把资产变更与代码变更绑在一起）、漂移检测、以及在本版本重写资产后重新对齐。',
      hints: [
        'CI 执行的是「资产存在」，还是「资产与代码一致」？',
        '如果某类资产没人更新，CI 会因此变红吗？',
        '不会。它照常跑，照常绿。'
      ],
      retest: 'q-ch09-drift-challenge'
    },
    {
      id: 'q-ch09-drift-produce',
      skill: 'ch09.drift',
      type: 'produce',
      weight: 4,
      prompt: '列出你项目里会漂移的验证资产（4–6 类），并为其中两类各写一条能自动发现漂移的检查。',
      rubric: [
        '列出至少 4 类具体资产（模型、性质、生成器、测试数据、轨迹/日志映射、环境依赖）。',
        '两类各给了一条可自动执行的漂移检查（例如模型与代码的行为对照、日志字段变更即报警）。',
        '说明了漂移为什么是静默的（旧检查继续通过）。',
        '提到了同步提交：资产变更与代码变更绑定审查。',
        '说明了发现漂移后如何处置（同步、记 bug、还是记 blocked）。',
        '没有声称「CI 全绿」等于「验证有效」。'
      ],
      why: '漂移清单的作用是把它变成可维护的对象：每一类资产都要回答「谁负责更新、怎么知道它过时了」。'
    },

    /* ======================================================================
       ch09.verdict —— 四态判定
       ====================================================================== */
    {
      id: 'q-ch09-verdict-recall',
      skill: 'ch09.verdict',
      type: 'recall',
      weight: 2,
      mode: 'pick',
      prompt: '一次维护里，工具装不上、检查根本没跑起来。按 ch09 的四态判定（内核 C9.STATES 的定义），这一次应当记成哪一态？',
      options: [
        'Blocked：证据不足或检查未完成，不能算通过',
        'Bug：检查失败，说明代码违反性质'
      ],
      answer: 0,
      askReason: true,
      reasonPlaceholder: '这一态要动的到底是代码，还是「让检查能跑起来」？',
      why: '内核实算：C9.STATES 的四态是 in-sync / updated / bug / blocked，其中 blocked 的 def 是「证据不足或检查未完成，不能算通过」，bug 的 def 是「资产已对齐当前代码，检查失败说明代码违反性质」。矩阵里 config 在 V2、generators 在 V2/V3 的 blocked 理由都写着「这一版的检查没有跑完（没有跑起来）：结论缺失，不能记成通过」。把「没跑起来」记成 bug 会让团队去修并不存在的代码问题；记成 in-sync 则更糟——那是用证据缺失冒充证据。',
      hints: [
        '检查没跑，你有结论吗？',
        '没有结论时，四态里哪一个才是诚实的记录？',
        'blocked。它明确表示「这次没有证据」，处置是恢复检查而不是改代码。'
      ],
      retest: 'q-ch09-verdict-challenge'
    },
    {
      id: 'q-ch09-verdict-challenge',
      skill: 'ch09.verdict',
      type: 'challenge',
      weight: 2,
      prompt: '内核实测里，V3 列有两格仍是 blocked（generators 与 traces）。这说明什么？',
      choices: [
        '说明这两类资产无法维护',
        '说明「代码已更新、部分资产已同步」不足以保证整体有效：只要还有资产没跟上，那一部分结论就仍然缺失',
        '说明 V3 是失败版本',
        '说明 blocked 应该算作通过'
      ],
      answer: 1,
      why: 'V3 里 spec / invariants / config / tests / docs 都是 updated，但 generators 与 traces 仍是 blocked。这意味着即使做了同步，覆盖面仍然有缺口——而这缺口不会因为其他资产更新而自动补上。判定的粒度必须到「每一类资产」，不能用整体印象代替。',
      hints: [
        'V3 里哪些资产更新了，哪些没有？',
        '同一次维护里，部分资产更新能否让整体结论成立？',
        '不能。缺口在没更新的那两类上。'
      ],
      retest: 'q-ch09-verdict-recall'
    },
    {
      id: 'q-ch09-verdict-adversarial',
      skill: 'ch09.verdict',
      type: 'challenge',
      weight: 3,
      adversarial: true,
      prompt: '有人说：「blocked 太含糊了，干脆把它并入 bug，反正都需要处理。」请指出问题。',
      choices: [
        '两者要的处置完全不同：bug 要修代码，blocked 要恢复证据或同步资产；合并会让「没检查」被当成「检查出问题」',
        '没问题，反正都要处理',
        '问题只在于命名不好',
        '问题在于应该并入 in-sync'
      ],
      answer: 0,
      why: 'bug 的含义是「资产已对齐，检查失败，代码违反性质」，处置是改代码；blocked 的含义是「证据缺失，无法下结论」，处置是恢复检查或同步资产。把 blocked 并入 bug 会造成两种失真：一是让「没检查」看起来像「检查过了」，二是让团队去修并不存在的代码问题。四态之所以分开，正是因为它们对应四种不同的下一步动作。',
      hints: [
        'bug 要动的是代码还是资产？',
        'blocked 要动的是代码，还是「让检查能跑起来」？',
        '是后者。两者处置不同，就不能合并。'
      ],
      retest: 'q-ch09-verdict-challenge'
    },
    {
      id: 'q-ch09-verdict-produce',
      skill: 'ch09.verdict',
      type: 'produce',
      weight: 4,
      prompt: '给一个「模型没变、代码改了、检查仍通过」的情形写一份判定说明：判定、理由、下一步动作。',
      rubric: [
        '判定写成 Blocked 或明确说明属于漂移，而不是 In sync。',
        '理由指出「原样重跑通过，但它覆盖的是旧行为」。',
        '下一步动作具体（同步模型后重跑 / 补充覆盖新行为的性质）。',
        '说明了不能仅凭「检查通过」就记 In sync。',
        '提到了这类情形是静默的，不会产生红灯。',
        '没有把「模型文件没变」当成资产未漂移的证据。'
      ],
      why: '这份判定说明对应的正是内核里 spec 在 V2 的那一格。把它写成模板，团队就能在每次代码变更后照着判断。'
    },

    /* ======================================================================
       ch10.priority —— 性质优先级
       ====================================================================== */
    {
      id: 'q-ch10-priority-recall',
      skill: 'ch10.priority',
      type: 'recall',
      weight: 2,
      mode: 'order',
      prompt: 'ch10 内核给「并发扣减库存」场景固定了四类风险，各带一个教学权重（合计 100%）。优先级应由失效后果与概率决定，不该由「好不好做」决定。请把这四类风险按内核权重从高到低排列：',
      items: [
        '外部依赖契约不一致',
        '交错与竞态',
        '算术与累计误差',
        '重试与重复执行'
      ],
      order: [1, 3, 2, 0],
      orderHint: '按内核给出的风险权重从大到小依次点选；权重不公开在题面上，要自己回想哪一条最容易先出事。',
      why: '内核实算：C10.scenarioById("inventory").risks 依次是 interleaving 40、retry 25、arithmetic 20、contract 15，合计 100（C10.buildPlan 的 totalWeight = 100 与之一致）。所以从高到低是「交错与竞态 → 重试与重复执行 → 算术与累计误差 → 外部依赖契约不一致」。同一份内核还给出对照：只选 modelcheck 时 coveredWeight = 65（它声明覆盖 interleaving 与 retry），uncoveredWeight = 35（arithmetic 20 + contract 15）——优先级排完，还得说清哪部分仍然没人去看。注意这组权重是预置的教学估计，不是对你项目的风险分析。',
      hints: [
        '这个场景的痛点写在场景简介里：「两名顾客同时下单，库存只有一件」。',
        '「读—检查—写」不是原子操作，与「超时重试把同一次扣减做了两遍」，哪个权重更高？',
        '内核实算权重：交错 40、重试 25、算术 20、契约 15。'
      ],
      retest: 'q-ch10-priority-challenge'
    },
    {
      id: 'q-ch10-priority-challenge',
      skill: 'ch10.priority',
      type: 'challenge',
      weight: 2,
      prompt: '内核里 ch10 的风险权重是写死的工程经验估计。这个事实说明什么？',
      choices: [
        '说明工具不可靠',
        '说明它只能当教学示例：真实项目里哪条性质最该先验证，取决于你的失效后果与发生概率，不能照搬权重',
        '说明权重应该随机生成',
        '说明风险无法评估'
      ],
      answer: 1,
      why: '课程在交付说明里明确写了「ch10 的风险权重是写死的工程经验估计，不是对你项目的分析」。这不是缺陷，而是必须标注的边界——把通用权重当成自己项目的结论，正是课程反复反对的「把模拟当真实」。正确的做法是借它的结构（性质 × 后果 × 概率 × 可检测性）自己做一遍评估。',
      hints: [
        '这组权重是谁的项目上得出的？',
        '如果你直接照搬，你实际在做的是「引用别人的经验」还是「评估自己的风险」？',
        '是前者。它只能当结构示例。'
      ],
      retest: 'q-ch10-priority-recall'
    },
    {
      id: 'q-ch10-priority-adversarial',
      skill: 'ch10.priority',
      type: 'challenge',
      weight: 3,
      adversarial: true,
      prompt: '有人说：「先把最容易形式化的那条性质做了，成功率高、汇报也好看。」请指出问题。',
      choices: [
        '容易形式化不等于值得优先做：若它失效后果轻微或已由其他手段兜住，投入换来的证据增量很小，而真正高风险的规则仍无人检查',
        '没问题，先出成果最重要',
        '问题只在于汇报方式',
        '问题在于应该先做最难的那条'
      ],
      answer: 0,
      why: '优先级应该由「失效后果 × 发生概率 × 现有手段的盲区」决定，而不是由「好不好做」决定。挑最容易的那条，往往得到一个漂亮的绿灯加一份对风险没有帮助的报告——这也是形式化方法在很多团队里「做过一次就没下文」的原因。内核里 ch10 让学习者选场景与方法组合，正是为了练这个取舍。',
      hints: [
        '优先级应该由「难度」决定，还是由「失效后果」决定？',
        '如果那条性质失效了也没什么后果，做完它你获得了什么？',
        '一个绿灯。风险没变。'
      ],
      retest: 'q-ch10-priority-challenge'
    },
    {
      id: 'q-ch10-priority-produce',
      skill: 'ch10.priority',
      type: 'produce',
      weight: 4,
      prompt: '给你的项目列出三条候选性质，按优先级排序，并写出排序依据（后果、概率、现有手段的盲区）。',
      rubric: [
        '三条性质都具体到可检查（不是「系统要可靠」这类空话）。',
        '排序依据包含失效后果与发生概率，而不是只凭直觉。',
        '指出现有测试/监控对每条性质的覆盖情况（盲区）。',
        '说明了为什么第一条最值得先做，以及它的成本。',
        '承认权重是估计，并说明依据来自哪里（历史事故、评审记录等）。',
        '没有把「容易形式化」当作排序理由。'
      ],
      why: '优先级产出物的价值在于它可被质疑：把后果、概率、盲区三项写出来，别人才能指出你的估计哪里不对。'
    },

    /* ======================================================================
       ch10.plan —— 验证方案与未覆盖风险
       ====================================================================== */
    {
      id: 'q-ch10-plan-recall',
      skill: 'ch10.plan',
      type: 'recall',
      weight: 2,
      mode: 'fill',
      prompt: '一份可执行的验证方案必须能被别人复查，所以内核生成计划时把「覆盖了什么」和「没覆盖什么」一起算出来。给「并发扣减库存」这个场景只选「模型检验」这一项方法，跑 C10.buildPlan("inventory", ["modelcheck"])。请填核实现算的权重：',
      blanks: [
        {
          label: '已覆盖权重 coveredWeight 是百分之几（只填数字）',
          accept: ['65', '六十五'],
          normalize: 'number',
          placeholder: '一个整数'
        },
        {
          label: '未覆盖权重 uncoveredWeight 是百分之几（只填数字）',
          accept: ['35', '三十五'],
          normalize: 'number',
          placeholder: '一个整数'
        },
        {
          label: '未覆盖清单里有几类风险',
          accept: ['2', '两'],
          normalize: 'number',
          placeholder: '一个整数'
        },
        {
          label: '方案除了「已覆盖内容」，还必须显式写清什么？只填关键词',
          accept: ['未覆盖风险', '未覆盖的部分', '未覆盖'],
          normalize: 'text',
          placeholder: '四个字的关键词'
        }
      ],
      fillHint: '前三空只填数字，不必带 % 号；第四空填关键词，不必写整句。',
      why: '内核实算：buildPlan("inventory", ["modelcheck"]) 返回 totalWeight = 100、coveredWeight = 65、uncoveredWeight = 35，且 65 + 35 = 100。未覆盖清单有 2 类：arithmetic（占 20）与 contract（占 15）——模型检验只声明覆盖 interleaving 与 retry。方案的正文（planText 与 result.text）正是按「性质 / 风险分布 / 已选方法 / 风险覆盖 / 必须写明的边界」组织的，并在只选一项时额外给出「四、只选一项方法时的遗漏」，点名补强建议是性质测试（可再加 20%）。缺了「未覆盖」这一项，方案会被当成全称保证来引用，而它实际只是一组有限证据。',
      hints: [
        '一份方案要让别人能照着执行并复查，缺什么会做不到？',
        '「这份方案没覆盖什么」这一项，省略了会有什么后果？',
        '别人会以为它覆盖了全部。内核实算：65% 覆盖，35% 未覆盖，2 类风险没人看。'
      ],
      retest: 'q-ch10-plan-challenge'
    },
    {
      id: 'q-ch10-plan-challenge',
      skill: 'ch10.plan',
      type: 'challenge',
      weight: 2,
      prompt: '为什么方案里必须单独写「未覆盖风险」，而不是只写「已覆盖内容」？',
      choices: [
        '为了显得谦虚',
        '因为读者只能看到「覆盖了什么」时，会默认其余部分也被覆盖；显式写出未覆盖范围，才能让方案的支持边界与使用条件一起被理解',
        '因为监管要求',
        '因为写了更容易通过评审'
      ],
      answer: 1,
      why: '这正是课程每章证据卡的 Unchecked 栏在做的事：不只是「我检查了什么」，还要「我明确没检查什么」。内核里 ch10 的方案生成器把未覆盖项作为输出的一部分，而不是可选项。缺了它，方案会被当成一份「全称保证」来引用，而它实际只是一组有限证据。',
      hints: [
        '读者看到「我们覆盖了并发与金额计算」，会假设剩下的怎么样？',
        '如果没写，谁会去补这块信息？',
        '没人。默认假设就是「都覆盖了」。'
      ],
      retest: 'q-ch10-plan-recall'
    },
    {
      id: 'q-ch10-plan-adversarial',
      skill: 'ch10.plan',
      type: 'challenge',
      weight: 3,
      adversarial: true,
      prompt: '有人说：「方案里方法越多越显得专业，把八种方法全列上就行。」请指出问题。',
      choices: [
        '方法与风险要对得上：列了不执行、或执行了却补不上这个项目的盲区，都只是装饰；方案的价值在于「哪条风险由哪种方法、在什么频率下、产生什么证据」',
        '没问题，列得全显得严谨',
        '问题只在于成本高',
        '问题在于八种方法不能共存'
      ],
      answer: 0,
      why: '方案不是方法清单，而是「风险 → 方法 → 证据 → 频率」的映射。内核的 ch10 evaluate 会给每个选择打角色（primary / support / stretch / mismatch），其中 stretch 就是「它补不上这个场景的缺口」——说明「列上」不等于「有用」。一份好方案会让读者能指着某一项说「这条风险由这条命令每周检查一次」。',
      hints: [
        '列出一种方法，与「用它覆盖某条风险」是一回事吗？',
        '如果一条风险没有任何方法对应，方案里能看出来吗？',
        '只有在方案写成映射时才看得出来。'
      ],
      retest: 'q-ch10-plan-challenge'
    },
    {
      id: 'q-ch10-plan-produce',
      skill: 'ch10.plan',
      type: 'produce',
      weight: 4,
      prompt: '为一个「支付退款」模块写一份验证方案（6–8 行），要求能被别人照着执行。',
      rubric: [
        '写明了最重要的业务性质（例如：退款总额不超过支付额、退款幂等）。',
        '写明了验证对象与范围（模块边界，哪些依赖被抽象掉）。',
        '方法组合与风险一一对应（不是罗列方法）。',
        '写明了证据收集方式（命令、种子、报告位置）。',
        '写明了执行频率与维护策略（谁在什么时候更新）。',
        '显式列出未覆盖风险（例如第三方对账、真实银行延迟）。',
        '说明了这是针对该模块的建议，不是对整个系统的保证。'
      ],
      why: '这份方案的完成标准是「别人能照着跑一遍并复查结论」。写不到这个程度，它就只是意向声明。'
    }
  ];

  for (const question of QUESTIONS) tutor.questions.push(question);
})();
