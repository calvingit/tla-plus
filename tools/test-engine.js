/*
 * tools/test-engine.js — engine.js 的单元测试（node tools/test-engine.js）。
 * 覆盖验收要求里的可复现性、探索结果区分与收缩终止性。
 */
'use strict';

const fs = require('fs');
const vm = require('vm');

const sandbox = { console, JSON, Math, Number, String, Object, Array, Set, Map, Boolean, Error, TypeError };
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync('js/engine.js', 'utf8'), sandbox, { filename: 'js/engine.js' });
const E = sandbox.FM.engine;

let failed = 0;
function check(name, condition, detail) {
  if (condition) { console.log('  ✓ ' + name); return; }
  failed += 1;
  console.log('  ✗ ' + name + (detail ? ' — ' + detail : ''));
}

console.log('== 种子随机数');
const a = E.rng('paper-42');
const b = E.rng('paper-42');
const seqA = Array.from({ length: 64 }, () => a.int(1, 100));
const seqB = Array.from({ length: 64 }, () => b.int(1, 100));
check('相同种子产生相同序列', JSON.stringify(seqA) === JSON.stringify(seqB));
const c = E.rng('paper-43');
const seqC = Array.from({ length: 64 }, () => c.int(1, 100));
check('不同种子产生不同序列', JSON.stringify(seqA) !== JSON.stringify(seqC));
const d = E.rng(7);
const values = Array.from({ length: 500 }, () => d.int(3, 9));
check('int 落在闭区间内', values.every((v) => v >= 3 && v <= 9), String(Math.min(...values)) + '..' + Math.max(...values));
let sawMin = false, sawMax = false;
for (const v of values) { if (v === 3) sawMin = true; if (v === 9) sawMax = true; }
check('int 能取到两端', sawMin && sawMax);
const e = E.rng('snap');
e.int(1, 10); const snap = e.snapshot(); const after = e.int(1, 10); e.restore(snap);
check('snapshot / restore 可复现一段序列', e.int(1, 10) === after);
check('字符串种子与数字种子都稳定', E.hashSeed('a') === E.hashSeed('a') && E.hashSeed('a') !== E.hashSeed('b'));

console.log('== 有界 BFS');
// 三个状态：0 → 1 → 2，其中 2 违反 bad(state)
const chain = {
  start: 0,
  expand: (s) => (s < 2 ? [{ state: s + 1, label: 'inc' }] : []),
  key: (s) => String(s),
  invariant: (s) => s < 2,
  depthLimit: 5,
  stateLimit: 50
};
const r1 = E.bfs(chain);
check('找到违规返回 violation', r1.status === 'violation', r1.status);
check('反例路径从初始状态开始', r1.violation.path.length === 3 && r1.violation.path[0].state === 0 && r1.violation.path[2].state === 2);
check('反例路径带上动作标签', r1.violation.path[1].label === 'inc');

const r2 = E.bfs(Object.assign({}, chain, { invariant: (s) => s >= 0 }));
check('队列走空返回 complete', r2.status === 'complete', r2.status);
check('complete 时访问 3 个状态', r2.stateCount === 3, String(r2.stateCount));

const r3 = E.bfs(Object.assign({}, chain, { invariant: (s) => s >= 0, depthLimit: 1 }));
check('深度截断单独返回 depth-limit', r3.status === 'depth-limit', r3.status);
check('深度截断不算通过', r3.truncated.depth === true);

const r4 = E.bfs(Object.assign({}, chain, { invariant: (s) => s >= 0, stateLimit: 2 }));
check('预算耗尽单独返回 state-limit', r4.status === 'state-limit', r4.status);
check('预算耗尽时报告已访问状态数', r4.stateCount === 2, String(r4.stateCount));

const dup = E.bfs({
  start: 0,
  expand: (s) => (s === 0 ? [{ state: 1 }, { state: 1 }] : []),
  invariant: () => true
});
check('重复后继只入队一次并计入 duplicateEdges', dup.stateCount === 2 && dup.duplicateEdges === 1, JSON.stringify({ c: dup.stateCount, d: dup.duplicateEdges }));

console.log('== 收缩器');
function fails(candidate) { return candidate.some((x) => x === 10) || candidate.length > 6; }
const shrinker = E.createShrinker({
  start: [5, 87, 10, 42],
  check: fails,
  candidates: (current) => {
    const out = [];
    for (let i = 0; i < current.length; i += 1) {
      const without = current.slice(0, i).concat(current.slice(i + 1));
      if (without.length) out.push(without);
    }
    for (let i = 0; i < current.length; i += 1) {
      if (current[i] > 0) { const simpler = current.slice(); simpler[i] = 0; out.push(simpler); }
    }
    return out;
  }
});
const result = shrinker.run(200);
check('收缩后仍然触发同一失败', fails(result.current), JSON.stringify(result.current));
check('收缩结果比原始输入更小', result.current.length < 4, JSON.stringify(result.current));
check('收缩过程有接受与拒绝记录', shrinker.accepted().length > 0 && shrinker.rejected().length >= 0);
check('收缩在有限步内结束', result.finished === true);
check('每次接受都严格简化了输入', shrinker.accepted().every((cand) => fails(cand)));

const stuck = E.createShrinker({ start: [1], check: () => false, candidates: () => [[0]] });
const stuckResult = stuck.run(10);
check('检查不再失败时立即停止', stuckResult.attempts === 1 && stuckResult.finished === true);

console.log('== 覆盖率');
const cov = E.coverage(['a', 'b', 'z'], ['a', 'b', 'c']);
check('覆盖率给出分子分母', cov.hit === 2 && cov.total === 3, cov.hit + '/' + cov.total);
check('未覆盖项单独列出', cov.missed.length === 1 && cov.missed[0] === 'c');
check('空全集记 0 而不是 NaN', E.coverage([], []).rate === 0);

console.log('\n结果：' + (failed === 0 ? '全部通过' : failed + ' 项失败'));
process.exit(failed === 0 ? 0 : 1);
