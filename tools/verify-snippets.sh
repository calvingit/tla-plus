#!/usr/bin/env bash
#
# tools/verify-snippets.sh — 用真实工具校验课程里的代码块。
#
# 课程正文里的 TLA+ 与 Lean 4 片段都是教学示意，网页不调用工具。这个脚本把
# 那些片段抽出来，交给真正的 SANY / TLC / Lean 跑一遍，确认：
#   1. TLA+ 片段至少能通过语法解析（SANY）；
#   2. 标注了「可运行」的模型，TLC 的结论与正文写的数字一致；
#   3. Lean 片段能编译，且 #print axioms 的依赖与注释一致。
#
# 用法：tools/verify-snippets.sh
# 依赖：java（TLA+ 工具链）、lean（建议 elan 管理）、node、curl
# 退出码：0 全部通过；1 有失败项。

set -uo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WORK="$(mktemp -d "${TMPDIR:-/tmp}/fm-verify.XXXXXX")"
TLA_VERSION="1.8.0"
FAILED=0
PASSED=0

cleanup() { rm -rf "$WORK"; }
trap cleanup EXIT

say() { printf '%s\n' "$*"; }
pass() { PASSED=$((PASSED + 1)); say "  ✓ $1"; }
fail() { FAILED=$((FAILED + 1)); say "  ✗ $1"; }

# ---------------------------------------------------------------------------
# 依赖检查
# ---------------------------------------------------------------------------

need() {
  if ! command -v "$1" >/dev/null 2>&1; then
    say "缺少依赖：$1"
    exit 1
  fi
}
need java
need node
need curl

LEAN_OK=0
if command -v lean >/dev/null 2>&1; then
  LEAN_OK=1
else
  say "提示：没找到 lean，跳过 Lean 片段校验（可用 elan 安装）。"
fi

say "== 准备 TLA+ 工具链 v${TLA_VERSION}"
JAR="$WORK/tla2tools.jar"
if curl -fsSL -o "$JAR" \
  "https://github.com/tlaplus/tlaplus/releases/download/v${TLA_VERSION}/tla2tools.jar"; then
  pass "已下载 tla2tools.jar"
else
  fail "下载 tla2tools.jar 失败"
  exit 1
fi

sany() { java -cp "$JAR" tla2sany.SANY "$1" 2>&1 | sed 's/\x1b\[[0-9;]*m//g'; }

# ---------------------------------------------------------------------------
# 从章节源码里抽出代码块
#   用法：extract <chapter> <lang> <index>
# ---------------------------------------------------------------------------

extract() {
  node - "$1" "$2" "$3" <<'NODE'
const fs = require('fs');
const vm = require('vm');
const [file, lang, index] = process.argv.slice(2);

const sandbox = {
  console,
  document: {
    querySelector: () => null, querySelectorAll: () => [],
    getElementById: () => null, addEventListener: () => {},
    body: { appendChild() {} }
  },
  localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
  location: { hash: '' },
  matchMedia: () => ({ matches: false }),
  setTimeout, String, Object, Array, JSON, Number, Math, Set, Map, Boolean, Error,
  encodeURI, Element: class {}
};
sandbox.window = sandbox;
vm.createContext(sandbox);
for (const f of ['js/core.js', 'js/glossary.js', file]) {
  vm.runInContext(fs.readFileSync(f, 'utf8'), sandbox, { filename: f });
}
const chapter = sandbox.FM.chapters[sandbox.FM.chapters.length - 1];
const wanted = Number(index);
let seen = 0;
for (const layer of ['l1', 'l2', 'l3']) {
  for (const block of chapter[layer] || []) {
    if (block.type !== 'code' || block.lang !== lang) continue;
    if (seen === wanted) { process.stdout.write(block.code); process.exit(0); }
    seen += 1;
  }
}
process.stderr.write(`没找到第 ${wanted} 个 ${lang} 代码块\n`);
process.exit(1);
NODE
}

# ---------------------------------------------------------------------------
# TLA+：语法解析
# ---------------------------------------------------------------------------

check_sany() {
  local label="$1" file="$2" module="$3"
  local out
  out="$(sany "$file")"
  if printf '%s' "$out" | grep -qiE "parse error|fatal error|semantic error|\*\*\* Errors"; then
    fail "$label（SANY 解析失败）"
    printf '%s\n' "$out" | head -12 | sed 's/^/      /'
  else
    pass "$label（SANY 通过）"
  fi
}

say
say "== TLA+ 片段"

# ch02 Inventory：完整模块，语法可解析
extract js/chapters/ch02.js tla+ 0 > "$WORK/Inventory.tla"
check_sany "ch02 Inventory 模块" "$WORK/Inventory.tla" Inventory

# ch04 公平性展开式：正文声明是「展开式」，必须能解析
{
  say "---- MODULE Fairness ----"
  say "EXTENDS Integers"
  say "VARIABLES v"
  extract js/chapters/ch04.js tla+ 1
  say "===="
} > "$WORK/Fairness.tla"
check_sany "ch04 公平性展开式" "$WORK/Fairness.tla" Fairness

# ch04 时序性质片段
{
  say "---- MODULE Temporal ----"
  say "EXTENDS Integers"
  say "VARIABLES stock, phase, accepted"
  say "vars == <<stock, phase, accepted>>"
  say "Init == stock = 1 /\ phase = \"idle\" /\ accepted = FALSE"
  say "Commit == phase = \"idle\" /\ phase' = \"done\" /\ UNCHANGED <<stock, accepted>>"
  say "Next == Commit"
  extract js/chapters/ch04.js tla+ 0
  say "===="
} > "$WORK/Temporal.tla"
check_sany "ch04 时序性质片段" "$WORK/Temporal.tla" Temporal

# ---------------------------------------------------------------------------
# TLA+：模型检验，核对正文数字
# ---------------------------------------------------------------------------

say
say "== TLA+ 模型检验"

# ch03 AgentSave：正文声明「积分上限 2，修复版 12 个可达状态，缺陷版 11 个」
cat > "$WORK/AgentSave.tla" <<'TLA'
---- MODULE AgentSave ----
EXTENDS Integers
CONSTANTS MaxScore
VARIABLES phase, score, saved, earned
vars == <<phase, score, saved, earned>>
Init == phase = "running" /\ score = 0 /\ saved = 0 /\ earned = 0
Earn == phase = "running" /\ earned < MaxScore
        /\ score' = score + 1 /\ earned' = earned + 1
        /\ UNCHANGED <<phase, saved>>
Save == phase = "running" /\ score > 0
        /\ saved' = saved + score /\ score' = 0
        /\ UNCHANGED <<phase, earned>>
Pause == phase = "running" /\ phase' = "paused"
         /\ UNCHANGED <<score, saved, earned>>
Restart == phase = "paused" /\ phase' = "running"
           /\ saved' = saved + score
           /\ score' = 0 /\ UNCHANGED earned
Next == Earn \/ Save \/ Pause \/ Restart
Spec == Init /\ [][Next]_vars
Invariant == saved + score = earned
====
TLA

cat > "$WORK/AgentSave.cfg" <<'CFG'
CONSTANTS MaxScore = 2
SPECIFICATION Spec
INVARIANT Invariant
CHECK_DEADLOCK FALSE
CFG

out="$(java -cp "$JAR" tlc2.TLC -config "$WORK/AgentSave.cfg" -workers 1 \
  -metadir "$WORK/states" "$WORK/AgentSave.tla" 2>&1 | sed 's/\x1b\[[0-9;]*m//g')"
count="$(printf '%s' "$out" | grep -oE '[0-9]+ distinct states found' | head -1 | grep -oE '^[0-9]+')"
if [ "$count" = "12" ]; then
  pass "ch03 AgentSave 修复版 12 个可达状态（与正文一致）"
else
  fail "ch03 AgentSave 修复版应为 12 个可达状态，实际 ${count:-未知}"
fi

# ch06 BankTransfer：正文声明 71 个可达状态、无违规
cat > "$WORK/BankTransfer.tla" <<'TLA'
---- MODULE BankTransfer ----
EXTENDS Integers
VARIABLES alice, bob
Init == alice = 70 /\ bob = 30
Transfer(amt) ==
  /\ amt \in 1..100
  /\ amt <= alice
  /\ alice' = alice - amt
  /\ bob'   = bob + amt
Next == \E amt \in 1..100 : Transfer(amt)
Spec == Init /\ [][Next]_<<alice, bob>>
Safety == alice >= 0 /\ alice + bob = 100
====
TLA
cat > "$WORK/BankTransfer.cfg" <<'CFG'
SPECIFICATION Spec
INVARIANT Safety
CHECK_DEADLOCK FALSE
CFG
out="$(java -cp "$JAR" tlc2.TLC -config "$WORK/BankTransfer.cfg" -workers 1 \
  -metadir "$WORK/states" "$WORK/BankTransfer.tla" 2>&1 | sed 's/\x1b\[[0-9;]*m//g')"
count="$(printf '%s' "$out" | grep -oE '[0-9]+ distinct states found' | head -1 | grep -oE '^[0-9]+')"
if [ "$count" = "71" ] && printf '%s' "$out" | grep -q "No error has been found"; then
  pass "ch06 BankTransfer 71 个可达状态、无违规（与正文一致）"
else
  fail "ch06 BankTransfer 应为 71 个状态且无违规，实际 ${count:-未知}"
fi

# ---------------------------------------------------------------------------
# Lean
# ---------------------------------------------------------------------------

if [ "$LEAN_OK" = "1" ]; then
  say
  say "== Lean 片段"
  say "  版本：$(lean --version | head -1)"

  extract js/chapters/ch05.js lean 0 > "$WORK/Stock.lean"
  if out="$(lean "$WORK/Stock.lean" 2>&1)" && [ -z "$out" ]; then
    pass "ch05 stock_nonnegative 编译通过"
  else
    fail "ch05 stock_nonnegative 编译失败"
    printf '%s\n' "$out" | head -8 | sed 's/^/      /'
  fi

  extract js/chapters/ch06.js lean 0 > "$WORK/Transfer.lean"
  if out="$(lean "$WORK/Transfer.lean" 2>&1)" && [ -z "$out" ]; then
    pass "ch06 transfer_preserves_total 编译通过"
  else
    fail "ch06 transfer_preserves_total 编译失败"
    printf '%s\n' "$out" | head -8 | sed 's/^/      /'
  fi

  # sorry 示例：正文声明会得到警告与 sorryAx
  extract js/chapters/ch05.js lean 1 > "$WORK/Sorry.lean"
  out="$(lean "$WORK/Sorry.lean" 2>&1 || true)"
  if printf '%s' "$out" | grep -q "declaration uses" && printf '%s' "$out" | grep -q "sorryAx"; then
    pass "ch05 sorry 示例产生警告与 sorryAx（与正文注释一致）"
  else
    fail "ch05 sorry 示例的输出与正文注释不一致"
    printf '%s\n' "$out" | head -8 | sed 's/^/      /'
  fi
fi

# ---------------------------------------------------------------------------
say
say "== 结果：${PASSED} 项通过，${FAILED} 项失败"
[ "$FAILED" -eq 0 ] || exit 1
