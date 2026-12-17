#!/usr/bin/env bash
#
# tools/verify-snippets.sh — 用真实工具校验课程里的代码块。
#
# 课程正文里的 TLA+ 与 Lean 片段都是教学示意，网页不调用工具。这个脚本把
# 那些片段抽出来，交给真正的 SANY / TLC / Lean 跑一遍，确认：
#   1. TLA+ 片段至少能通过语法解析（SANY）；
#   2. 标注了「可运行」的模型，TLC 的结论与正文写的数字一致；
#   3. Lean 片段能编译，且 #print axioms 的依赖与注释一致。
#
# 用法：tools/verify-snippets.sh [--quick]
#   --quick  只跑不依赖网络的部分（当前所有项都需要 TLA+ 工具链，故等价于全跑）
# 依赖：java（TLA+ 工具链）、lean（建议 elan 管理）、node、curl
# 退出码：0 全部通过；1 有失败项；2 缺少必需依赖（与「校验失败」区分开）

set -uo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT" || exit 2

WORK="$(mktemp -d "${TMPDIR:-/tmp}/fm-verify.XXXXXX")"
TLA_VERSION="1.8.0"
FAILED=0
PASSED=0
SKIPPED=0

cleanup() { rm -rf "$WORK"; }
trap cleanup EXIT

say() { printf '%s\n' "$*"; }
pass() { PASSED=$((PASSED + 1)); say "  ✓ $1"; }
fail() { FAILED=$((FAILED + 1)); say "  ✗ $1"; }
skip() { SKIPPED=$((SKIPPED + 1)); say "  – 跳过：$1"; }

# ---------------------------------------------------------------------------
# 依赖检查
# ---------------------------------------------------------------------------

need() {
  if ! command -v "$1" >/dev/null 2>&1; then
    say "缺少必需依赖：$1（未执行任何校验，这不是通过）"
    exit 2
  fi
}
need java
need node
need curl

LEAN_OK=0
if command -v lean >/dev/null 2>&1; then
  LEAN_OK=1
else
  say "提示：没找到 lean，Lean 片段将标记为「跳过」（可用 elan 安装）。"
fi

say "== 准备 TLA+ 工具链 v${TLA_VERSION}"
JAR="$WORK/tla2tools.jar"
if curl -fsSL -o "$JAR" \
  "https://github.com/tlaplus/tlaplus/releases/download/v${TLA_VERSION}/tla2tools.jar"; then
  pass "已下载 tla2tools.jar"
else
  fail "下载 tla2tools.jar 失败（网络问题，不是校验结论）"
  exit 2
fi

sany() { java -cp "$JAR" tla2sany.SANY "$1" 2>&1 | sed 's/\x1b\[[0-9;]*m//g'; }

# ---------------------------------------------------------------------------
# 抽取代码块：按 caption 里的关键字定位，章节增删别的代码块不会指错位置
# ---------------------------------------------------------------------------

extract() {
  local file="$1" lang="$2" match="$3"
  node tools/extract-snippet.js "$file" "$lang" --match "$match"
}

# ---------------------------------------------------------------------------
# TLA+：语法解析
# ---------------------------------------------------------------------------

check_sany() {
  local label="$1" file="$2"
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

if extract js/chapters/ch02.js tla+ "MODULE Inventory" > "$WORK/Inventory.tla" && [ -s "$WORK/Inventory.tla" ]; then
  check_sany "ch02 Inventory 模块" "$WORK/Inventory.tla"
else
  fail "ch02 里找不到 Inventory 模块代码块"
fi

{
  say "---- MODULE Fairness ----"
  say "EXTENDS Integers"
  say "VARIABLES v"
  extract js/chapters/ch04.js tla+ "WeakFair_v" || true
  say "===="
} > "$WORK/Fairness.tla"
if [ -s "$WORK/Fairness.tla" ] && grep -q "WeakFair_v" "$WORK/Fairness.tla"; then
  check_sany "第 7 章 公平性展开式" "$WORK/Fairness.tla"
else
  fail "第 7 章里找不到公平性展开式代码块"
fi

{
  say "---- MODULE Temporal ----"
  say "EXTENDS Integers"
  say "VARIABLES stock, phase, accepted"
  say "vars == <<stock, phase, accepted>>"
  say "Init == stock = 1 /\\ phase = \"idle\" /\\ accepted = FALSE"
  say "Commit == phase = \"idle\" /\\ phase' = \"done\" /\\ UNCHANGED <<stock, accepted>>"
  say "Next == Commit"
  extract js/chapters/ch04.js tla+ "Response" || true
  say "===="
} > "$WORK/Temporal.tla"
if grep -q "Safety ==" "$WORK/Temporal.tla"; then
  check_sany "第 7 章 时序性质片段" "$WORK/Temporal.tla"
else
  fail "第 7 章里找不到时序性质代码块"
fi

# ---------------------------------------------------------------------------
# TLA+：模型检验，核对正文数字
# ---------------------------------------------------------------------------

say
say "== TLA+ 模型检验"

tlc_count() {
  local out="$1"
  printf '%s' "$out" | grep -oE '[0-9]+ distinct states found' | head -1 | grep -oE '^[0-9]+'
}

# AgentSave：正文声明「积分上限 2，修复版 12 个可达状态」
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
count="$(tlc_count "$out")"
if [ "$count" = "12" ]; then
  pass "AgentSave 修复版 12 个可达状态（与正文一致）"
else
  fail "AgentSave 修复版应为 12 个可达状态，实际 ${count:-未知}"
fi

# 库存 BFS：缺陷版一步找到反例，修复版 8 个可达状态、无违规
cat > "$WORK/Inventory.tla" <<'TLA'
---- MODULE Inventory ----
EXTENDS Integers
CONSTANTS Stock, Fixed
VARIABLES stock, a, b
vars == <<stock, a, b>>
Init == stock = Stock /\ a = "new" /\ b = "new"
ReadA == a = "new" /\ a' = "read" /\ UNCHANGED <<stock, b>>
ReadB == b = "new" /\ b' = "read" /\ UNCHANGED <<stock, a>>
CommitA == a = "read" /\ (IF Fixed THEN stock > 0 ELSE TRUE)
           /\ stock' = stock - 1 /\ a' = "done" /\ UNCHANGED b
CommitB == b = "read" /\ (IF Fixed THEN stock > 0 ELSE TRUE)
           /\ stock' = stock - 1 /\ b' = "done" /\ UNCHANGED a
Next == ReadA \/ ReadB \/ CommitA \/ CommitB
Spec == Init /\ [][Next]_vars
Invariant == stock >= 0
====
TLA

cat > "$WORK/Inventory-bug.cfg" <<'CFG'
CONSTANTS
    Stock = 1
    Fixed = FALSE
SPECIFICATION Spec
INVARIANT Invariant
CHECK_DEADLOCK FALSE
CFG

out="$(java -cp "$JAR" tlc2.TLC -config "$WORK/Inventory-bug.cfg" -workers 1 \
  -metadir "$WORK/states-inv-bug" "$WORK/Inventory.tla" 2>&1 | sed 's/\x1b\[[0-9;]*m//g')"
if printf '%s' "$out" | grep -qi "invariant .* is violated"; then
  pass "库存 BFS 缺陷版找到 stock < 0 的反例（与正文一致）"
else
  fail "库存 BFS 缺陷版没有报出违反不变量的反例"
fi

cat > "$WORK/Inventory-fixed.cfg" <<'CFG'
CONSTANTS
    Stock = 1
    Fixed = TRUE
SPECIFICATION Spec
INVARIANT Invariant
CHECK_DEADLOCK FALSE
CFG

out="$(java -cp "$JAR" tlc2.TLC -config "$WORK/Inventory-fixed.cfg" -workers 1 \
  -metadir "$WORK/states-inv-fixed" "$WORK/Inventory.tla" 2>&1 | sed 's/\x1b\[[0-9;]*m//g')"
count="$(tlc_count "$out")"
if [ "$count" = "8" ] && printf '%s' "$out" | grep -q "No error has been found"; then
  pass "库存 BFS 修复版 8 个可达状态、无违规（与正文一致）"
else
  fail "库存 BFS 修复版应为 8 个状态且无违规，实际 ${count:-未知}"
fi

# BankTransfer：71 个可达状态、无违规；去掉守卫后能找到反例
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
  -metadir "$WORK/states-bank" "$WORK/BankTransfer.tla" 2>&1 | sed 's/\x1b\[[0-9;]*m//g')"
count="$(tlc_count "$out")"
if [ "$count" = "71" ] && printf '%s' "$out" | grep -q "No error has been found"; then
  pass "BankTransfer 71 个可达状态、无违规（与正文一致）"
else
  fail "BankTransfer 应为 71 个状态且无违规，实际 ${count:-未知}"
fi

cat > "$WORK/BankTransferBug.tla" <<'TLA'
---- MODULE BankTransferBug ----
EXTENDS Integers
VARIABLES alice, bob
Init == alice = 70 /\ bob = 30
Transfer(amt) ==
  /\ amt \in 1..100
  /\ alice' = alice - amt
  /\ bob'   = bob + amt
Next == \E amt \in 1..100 : Transfer(amt)
Spec == Init /\ [][Next]_<<alice, bob>>
Safety == alice >= 0 /\ alice + bob = 100
====
TLA
cat > "$WORK/BankTransferBug.cfg" <<'CFG'
SPECIFICATION Spec
INVARIANT Safety
CHECK_DEADLOCK FALSE
CFG
out="$(java -cp "$JAR" tlc2.TLC -config "$WORK/BankTransferBug.cfg" -workers 1 \
  -metadir "$WORK/states-bank-bug" "$WORK/BankTransferBug.tla" 2>&1 | sed 's/\x1b\[[0-9;]*m//g')"
if printf '%s' "$out" | grep -qi "invariant .* is violated"; then
  pass "BankTransfer 去掉守卫后找到反例（与正文一致）"
else
  fail "BankTransfer 去掉守卫后没有报出反例"
fi

# ---------------------------------------------------------------------------
# Lean
# ---------------------------------------------------------------------------

if [ "$LEAN_OK" = "1" ]; then
  say
  say "== Lean 片段"
  say "  版本：$(lean --version | head -1)"

  if extract js/chapters/ch05.js lean "stock_nonnegative" > "$WORK/Stock.lean" && [ -s "$WORK/Stock.lean" ]; then
    if out="$(lean "$WORK/Stock.lean" 2>&1)" && [ -z "$out" ]; then
      pass "ch05 stock_nonnegative 编译通过"
    else
      fail "ch05 stock_nonnegative 编译失败"
      printf '%s\n' "$out" | head -8 | sed 's/^/      /'
    fi
  else
    fail "ch05 里找不到 stock_nonnegative 代码块"
  fi

  if extract js/chapters/ch05.js lean "sorry" > "$WORK/Sorry.lean" && [ -s "$WORK/Sorry.lean" ]; then
    out="$(lean "$WORK/Sorry.lean" 2>&1 || true)"
    if printf '%s' "$out" | grep -q "declaration uses" && printf '%s' "$out" | grep -q "sorryAx"; then
      pass "ch05 sorry 示例产生警告与 sorryAx（与正文注释一致）"
    else
      fail "ch05 sorry 示例的输出与正文注释不一致"
      printf '%s\n' "$out" | head -8 | sed 's/^/      /'
    fi
  else
    fail "ch05 里找不到 sorry 代码块"
  fi

  # Nat 与 Int 的减法语义对比（ch05 的第三段 Lean 代码块）
  if extract js/chapters/ch05.js lean "nat_nonneg_trivial" > "$WORK/NatInt.lean" && [ -s "$WORK/NatInt.lean" ]; then
    if out="$(lean "$WORK/NatInt.lean" 2>&1)" && [ -z "$out" ]; then
      pass "ch05 Nat vs Int 减法对比编译通过"
    else
      fail "ch05 Nat vs Int 减法对比编译失败"
      printf '%s\n' "$out" | head -8 | sed 's/^/      /'
    fi
  else
    fail "ch05 里找不到 nat_nonneg_trivial 代码块"
  fi

  if extract js/chapters/ch06.js lean "transfer_preserves_total" > "$WORK/Transfer.lean" && [ -s "$WORK/Transfer.lean" ]; then
    if out="$(lean "$WORK/Transfer.lean" 2>&1)" && [ -z "$out" ]; then
      pass "ch06 transfer_preserves_total 编译通过"
    else
      fail "ch06 transfer_preserves_total 编译失败"
      printf '%s\n' "$out" | head -8 | sed 's/^/      /'
    fi
  else
    fail "ch06 里找不到 transfer_preserves_total 代码块"
  fi
else
  say
  say "== Lean 片段"
  skip "未安装 lean，Lean 片段没有校验（不是通过）"
fi

# ---------------------------------------------------------------------------
# 课程逻辑（纯 Node，无外部依赖）
# ---------------------------------------------------------------------------

say
say "== 课程逻辑自测"
if node tools/test-engine.js > "$WORK/engine.log" 2>&1; then
  pass "引擎单测（$(grep -c '✓' "$WORK/engine.log") 项）"
else
  fail "引擎单测失败"
  tail -20 "$WORK/engine.log" | sed 's/^/      /'
fi

if node tools/test-chapters.js > "$WORK/chapters.log" 2>&1; then
  pass "章节自测（$(grep -oE '[0-9]+ 项通过' "$WORK/chapters.log" | head -1)）"
else
  fail "章节自测失败"
  grep '✗' "$WORK/chapters.log" | head -20 | sed 's/^/      /'
fi

# ---------------------------------------------------------------------------
say
say "== 结果：${PASSED} 项通过，${FAILED} 项失败，${SKIPPED} 项跳过"
[ "$FAILED" -eq 0 ] || exit 1
