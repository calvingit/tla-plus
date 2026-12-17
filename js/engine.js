/*
 * engine.js — 可独立测试的纯函数：种子随机数、有限状态 BFS、收缩器、覆盖率。
 *
 * 这些函数在浏览器和 Node 里都能用，不碰 DOM。课程里的实验共用它们，是为了
 * 让「同一随机种子复现同一序列」「探索预算耗尽与探索完成是两种结果」这类性质
 * 真的成立，而不是靠界面文案保证。这里不是通用实验框架：生成器、状态机、
 * 参考模型仍由各章自己实现。
 */
(function (root) {
  'use strict';

  const FM = (root.FM = root.FM || {});

  /** FNV-1a 32 位字符串散列：把 "paper-42" 这类种子变成稳定的整数。 */
  function hashSeed(text) {
    let h = 2166136261 >>> 0;
    const str = String(text == null ? '' : text);
    for (let i = 0; i < str.length; i += 1) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function normalizeSeed(seed) {
    if (typeof seed === 'number' && Number.isFinite(seed)) return Math.trunc(seed) >>> 0;
    return hashSeed(seed);
  }

  /**
   * rng(seed) —— mulberry32。相同种子与相同调用序列产生相同结果。
   * 接口：next() ∈ [0,1)、int(min,max) 闭区间整数、pick(list)、bool(p)、
   *      snapshot() / restore(n) 用于复现一段序列。
   */
  function rng(seed) {
    const seedNumber = normalizeSeed(seed);
    let state = seedNumber || 0x9e3779b9;

    function next() {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }

    function int(min, max) {
      const lo = Math.ceil(Math.min(min, max));
      const hi = Math.floor(Math.max(min, max));
      if (!Number.isFinite(lo) || !Number.isFinite(hi) || hi < lo) return lo;
      return lo + Math.floor(next() * (hi - lo + 1));
    }

    function pick(list) {
      if (!Array.isArray(list) || !list.length) return undefined;
      return list[int(0, list.length - 1)];
    }

    function bool(p) {
      return next() < (p == null ? 0.5 : p);
    }

    function snapshot() { return state >>> 0; }
    function restore(value) { state = value >>> 0; }

    return { seed: seedNumber, seedText: String(seed == null ? '' : seed), next, int, pick, bool, snapshot, restore };
  }

  /**
   * bfs({ start, expand, key, invariant, depthLimit, stateLimit })
   *
   *   start     初始状态
   *   expand    状态 → 后继边数组，边可以是 { state, label } 或裸状态
   *   key       状态 → 去重键，默认 JSON.stringify
   *   invariant 状态 → boolean；为 false 即违规，立刻返回反例路径
   *   depthLimit / stateLimit  探索预算
   *
   * 返回 status：
   *   'violation'   找到反例，violation.path 是初始状态到违规状态的完整路径
   *   'complete'    队列走空，给定范围内没有违规
   *   'depth-limit' 有后继因为深度上限没有展开
   *   'state-limit' 有后继因为状态预算没有入队
   * 后三种都不能写成「通过」。visited 只包含真正入队过的状态。
   */
  function bfs(options) {
    const opts = options || {};
    const expand = opts.expand;
    const key = opts.key || function (state) { return JSON.stringify(state); };
    const invariant = opts.invariant;
    const depthLimit = Number.isFinite(opts.depthLimit) ? opts.depthLimit : 12;
    const stateLimit = Number.isFinite(opts.stateLimit) ? opts.stateLimit : 2000;
    const start = opts.start;

    if (typeof expand !== 'function') throw new TypeError('bfs 需要 expand 函数');

    const visited = new Map();
    const order = [];
    const queue = [];
    let duplicates = 0;
    let edgeCount = 0;
    let maxDepth = 0;
    let cutByDepth = false;
    let cutByBudget = false;

    function buildPath(record) {
      const steps = [];
      let node = record;
      while (node) {
        steps.unshift({ state: node.state, label: node.via ? node.via.label : null, depth: node.depth });
        node = node.parent;
      }
      return steps;
    }

    function violationOf(record) {
      return {
        state: record.state,
        depth: record.depth,
        key: record.key,
        path: buildPath(record)
      };
    }

    function report(status, violation) {
      return {
        status: status,
        stateCount: visited.size,
        edgeCount: edgeCount,
        duplicateEdges: duplicates,
        maxDepth: maxDepth,
        frontier: queue.map(function (record) { return { state: record.state, depth: record.depth }; }),
        truncated: { depth: cutByDepth, budget: cutByBudget },
        visited: order.map(function (record) { return { state: record.state, depth: record.depth }; }),
        violation: violation || null
      };
    }

    const rootRecord = { key: key(start), state: start, depth: 0, parent: null, via: null };
    visited.set(rootRecord.key, rootRecord);
    order.push(rootRecord);
    if (typeof invariant === 'function' && !invariant(start)) {
      maxDepth = 0;
      return report('violation', violationOf(rootRecord));
    }
    queue.push(rootRecord);

    while (queue.length) {
      const record = queue.shift();
      const successors = expand(record.state) || [];
      edgeCount += successors.length;

      for (let i = 0; i < successors.length; i += 1) {
        const edge = successors[i];
        const state = edge && typeof edge === 'object' && 'state' in edge ? edge.state : edge;
        const label = edge && typeof edge === 'object' && 'label' in edge ? edge.label : null;
        const childKey = key(state);

        if (visited.has(childKey)) { duplicates += 1; continue; }

        if (record.depth >= depthLimit) { cutByDepth = true; continue; }

        if (visited.size >= stateLimit) {
          cutByBudget = true;
          return report('state-limit');
        }

        const child = { key: childKey, state: state, depth: record.depth + 1, parent: record, via: { label: label, from: record.state } };
        visited.set(childKey, child);
        order.push(child);
        maxDepth = Math.max(maxDepth, child.depth);

        if (typeof invariant === 'function' && !invariant(state)) {
          return report('violation', violationOf(child));
        }
        queue.push(child);
      }
    }

    return report(cutByDepth ? 'depth-limit' : 'complete');
  }

  /**
   * createShrinker({ start, check, candidates, maxAttempts })
   *
   *   check(candidate)      → true 表示该候选仍然触发同一个失败
   *   candidates(current)   → 候选数组，按「更简单」排序；必须保证候选严格比
   *                           current 简单，否则收缩可能不终止（这里另有硬上限）
   *   maxAttempts           硬上限，默认 300
   *
   * tick() 每次只评估一个候选，返回 { candidate, accepted, finished, current }。
   * 接受候选后重新从新的 current 生成候选；候选耗尽即达到不动点。
   * 结果取决于候选生成策略与缺陷，不保证全局最小。
   */
  function createShrinker(options) {
    const opts = options || {};
    const check = opts.check;
    const candidates = opts.candidates;
    const maxAttempts = Number.isFinite(opts.maxAttempts) ? opts.maxAttempts : 300;
    if (typeof check !== 'function') throw new TypeError('createShrinker 需要 check 函数');
    if (typeof candidates !== 'function') throw new TypeError('createShrinker 需要 candidates 函数');

    let current = opts.start;
    let pool = candidates(current) || [];
    let index = 0;
    let attempts = 0;
    let finished = false;
    const accepted = [];
    const rejected = [];
    const trace = [];

    function tick() {
      if (finished) return { candidate: null, accepted: false, finished: true, current: current };
      if (attempts >= maxAttempts) {
        finished = true;
        return { candidate: null, accepted: false, finished: true, current: current, stopped: 'attempts' };
      }
      if (index >= pool.length) {
        finished = true;
        return { candidate: null, accepted: false, finished: true, current: current, stopped: 'fixpoint' };
      }

      const candidate = pool[index];
      index += 1;
      attempts += 1;
      const stillFails = Boolean(check(candidate));
      trace.push({ candidate: candidate, accepted: stillFails, attempt: attempts });

      if (!stillFails) {
        rejected.push(candidate);
        return { candidate: candidate, accepted: false, finished: false, current: current };
      }

      accepted.push(candidate);
      const previous = current;
      current = candidate;
      pool = candidates(current) || [];
      index = 0;
      return { candidate: candidate, accepted: true, finished: false, current: current, previous: previous };
    }

    function run(maxSteps) {
      const limit = Number.isFinite(maxSteps) ? maxSteps : maxAttempts + 1;
      let steps = 0;
      let result = tick();
      while (!result.finished && steps < limit) {
        steps += 1;
        result = tick();
      }
      return { current: current, steps: steps, attempts: attempts, finished: finished || result.finished };
    }

    return {
      tick: tick,
      run: run,
      current: function () { return current; },
      attempts: function () { return attempts; },
      accepted: function () { return accepted.slice(); },
      rejected: function () { return rejected.slice(); },
      trace: function () { return trace.slice(); },
      finished: function () { return finished; }
    };
  }

  /**
   * coverage(observed, universe) —— 覆盖率必须同时给出分子和分母。
   * 返回 { hit, total, rate, covered, missed }；universe 为空时 rate 记 0。
   */
  function coverage(observed, universe) {
    const list = Array.isArray(universe) ? universe : [];
    const seen = new Set(Array.isArray(observed) ? observed : []);
    const covered = list.filter(function (item) { return seen.has(item); });
    const missed = list.filter(function (item) { return !seen.has(item); });
    return {
      hit: covered.length,
      total: list.length,
      rate: list.length ? covered.length / list.length : 0,
      covered: covered,
      missed: missed
    };
  }

  FM.engine = {
    version: 'v3',
    hashSeed: hashSeed,
    rng: rng,
    bfs: bfs,
    createShrinker: createShrinker,
    coverage: coverage
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
