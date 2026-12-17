/*
 * verification-record.js — 开发期真实工具校验记录的单一数据源。
 *
 * 「边界、证据与来源」页面直接渲染这张表。表里的每一行都必须由
 * tools/verify-snippets.sh 真实运行得到；没有运行过的写「未运行」，
 * 不允许把跳过的检查描述成通过。
 *
 * 更新方式：跑一遍 tools/verify-snippets.sh，把输出里的项目与结果抄到 items；
 * 版本号取工具自己打印的版本（lean --version / TLC 启动行），不要凭记忆写。
 */
(() => {
  'use strict';

  window.FM = window.FM || {};

  window.FM.verificationRecord = {
    updated: '2026-12-17',
    tools: [
      { name: 'TLA+ 工具链（SANY / TLC）', version: 'v1.8.0（TLC 2 2026.12.16.022133）' },
      { name: 'Lean 4', version: '4.37.0' },
      { name: 'Node.js', version: 'v26.14.0' }
    ],
    note: '记录由 tools/verify-snippets.sh 在开发机上真实运行得到。缺少工具时该行标为「未运行」，并保留跳过原因；跳过的检查不算通过。这些记录只覆盖当时的教学片段与模型，不意味着生产实现或需求被自动证明。',
    items: [
      {
        chapter: '第 5 章',
        where: 'Inventory 模块（缺陷版，SANY 语法解析）',
        tool: 'SANY',
        command: 'java -cp tla2tools.jar tla2sany.SANY Inventory.tla',
        status: 'pass'
      },
      {
        chapter: '第 7 章',
        where: '弱公平性 / 强公平性展开式',
        tool: 'SANY',
        command: 'java -cp tla2tools.jar tla2sany.SANY Fairness.tla',
        status: 'pass'
      },
      {
        chapter: '第 7 章',
        where: '时序性质片段（Safety / Liveness / Response / Fairness）',
        tool: 'SANY',
        command: 'java -cp tla2tools.jar tla2sany.SANY Temporal.tla',
        status: 'pass'
      },
      {
        chapter: '第 6 章',
        where: 'AgentSave 修复版：MaxScore = 2',
        tool: 'TLC',
        command: 'tlc2.TLC -config AgentSave.cfg AgentSave.tla',
        status: 'pass',
        detail: '12 个可达状态，不变量 saved + score = earned 未被违反'
      },
      {
        chapter: '第 6 章',
        where: '库存 BFS 缺陷版：提交前不复查库存',
        tool: 'TLC',
        command: 'tlc2.TLC -config Inventory-bug.cfg Inventory.tla',
        status: 'pass',
        detail: '找到 stock = −1 的反例轨迹'
      },
      {
        chapter: '第 6 章',
        where: '库存 BFS 修复版：提交前要求 stock > 0',
        tool: 'TLC',
        command: 'tlc2.TLC -config Inventory-fixed.cfg Inventory.tla',
        status: 'pass',
        detail: '8 个可达状态，无违规'
      },
      {
        chapter: '第 9 章',
        where: 'BankTransfer（带守卫 amt ≤ alice）',
        tool: 'TLC',
        command: 'tlc2.TLC -config BankTransfer.cfg BankTransfer.tla',
        status: 'pass',
        detail: '71 个可达状态，无违规'
      },
      {
        chapter: '第 9 章',
        where: 'BankTransfer 去掉守卫',
        tool: 'TLC',
        command: 'tlc2.TLC -config BankTransferBug.cfg BankTransferBug.tla',
        status: 'pass',
        detail: '找到 alice < 0 的反例'
      },
      {
        chapter: '第 8 章',
        where: 'stock_nonnegative（含前提 h : y ≤ x）',
        tool: 'Lean 4',
        command: 'lean Stock.lean',
        status: 'pass'
      },
      {
        chapter: '第 8 章',
        where: 'sorry 示例',
        tool: 'Lean 4',
        command: 'lean Sorry.lean',
        status: 'pass',
        detail: '按预期产生 usesSorry 警告，并依赖 sorryAx'
      },
      {
        chapter: '第 8 章',
        where: 'Nat 与 Int 的减法语义对比（nat_nonneg_trivial 等三条）',
        tool: 'Lean 4',
        command: 'lean NatInt.lean',
        status: 'pass',
        detail: 'Nat 上 0 ≤ x - y 无需前提即可证，说明它证明不了扣减语义'
      },
      {
        chapter: '第 9 章',
        where: 'transfer_preserves_total',
        tool: 'Lean 4',
        command: 'lean Transfer.lean',
        status: 'pass'
      },
      {
        chapter: '全课程',
        where: '引擎纯函数与 14 章实验逻辑',
        tool: 'Node.js',
        command: 'node tools/test-engine.js && node tools/test-chapters.js',
        status: 'pass'
      }
    ]
  };
})();
