#!/usr/bin/env node
/*
 * tools/browser-check.js — 用无头 Chrome 真实打开课程页并检查。
 *
 *   node tools/browser-check.js <view> [--shot out.png] [--width 1280] [--height 900]
 *   node tools/browser-check.js <view> --eval "document.title"
 *   node tools/browser-check.js <view> --click '[data-run]' --click '[data-sweep]'
 *   node tools/browser-check.js <view> --do "document.querySelector('[data-max]').value=100;..."
 *
 * <view> 是 hash 路由里的名字：home / map / quiz / glossary / sources / ch01 / ...
 * 默认会先点掉「先猜一猜」，让实验真正挂载。--click 可以在页面加载后依次点击
 * 若干选择器（用于驱动实验），--eval 用来读取页面里的值。
 * 收集 console 错误与页面异常；非零退出码表示有错误。
 */
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { connect } = require('./lib/ws.js');

const CHROME = process.platform === 'darwin'
  ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
  : '/usr/bin/google-chrome';

const args = process.argv.slice(2);
const flags = {};
const clicks = [];
const dos = [];
const positionals = [];
for (let i = 0; i < args.length; i += 1) {
  const arg = args[i];
  if (arg === '--click') { clicks.push(args[++i]); continue; }
  if (arg === '--do') { dos.push(args[++i]); continue; }
  if (arg.startsWith('--')) { flags[arg.slice(2)] = args[i + 1] && !args[i + 1].startsWith('--') ? args[++i] : true; continue; }
  positionals.push(arg);
}

const view = positionals[0] || 'home';
const shotPath = flags.shot || null;
const width = Number(flags.width || 1280);
const height = Number(flags.height || 900);
const evalExpr = flags.eval || null;
const skipPredict = Boolean(flags['no-predict']);
const waitMs = Number(flags.wait || 700);

const ROOT = path.resolve(__dirname, '..');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'fm-chrome-'));
const port = 9400 + Math.floor(Math.random() * 500);

function sleep(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }

async function waitForJson(url, attempts = 80) {
  for (let i = 0; i < attempts; i += 1) {
    try {
      const response = await fetch(url);
      if (response.ok) return await response.json();
    } catch (error) { /* not ready yet */ }
    await sleep(150);
  }
  throw new Error('Chrome 调试端口没有就绪：' + url);
}

(async () => {
  const chrome = spawn(CHROME, [
    '--headless=new',
    '--remote-debugging-port=' + port,
    '--user-data-dir=' + profile,
    '--no-first-run',
    '--no-default-browser-check',
    '--no-sandbox',
    '--disable-gpu',
    '--hide-scrollbars',
    '--allow-file-access-from-files',
    '--window-size=' + width + ',' + height,
    'about:blank'
  ], { stdio: 'ignore' });

  let exitCode = 0;
  let ws = null;
  try {
    await waitForJson('http://127.0.0.1:' + port + '/json/version');
    const targets = await waitForJson('http://127.0.0.1:' + port + '/json/list');
    const page = targets.find((item) => item.type === 'page');
    if (!page) throw new Error('没有找到可用的 page target');

    ws = await connect(page.webSocketDebuggerUrl);
    let nextId = 0;
    const pending = new Map();
    const problems = [];

    ws.onMessage((text) => {
      let message;
      try { message = JSON.parse(text); } catch (error) { return; }
      if (message.id && pending.has(message.id)) {
        const resolve = pending.get(message.id);
        pending.delete(message.id);
        resolve(message);
        return;
      }
      if (message.method === 'Runtime.exceptionThrown') {
        const details = message.params.exceptionDetails;
        problems.push('未捕获异常：' + ((details.exception && details.exception.description) || details.text));
      }
      if (message.method === 'Log.entryAdded' && message.params.entry.level === 'error') {
        problems.push('console.error：' + message.params.entry.text);
      }
      if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
        problems.push('console.error：' + message.params.args.map((a) => a.value || a.description).join(' '));
      }
    });

    function send(method, params = {}, timeoutMs = 15000) {
      const id = ++nextId;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => { pending.delete(id); reject(new Error('CDP 超时：' + method)); }, timeoutMs);
        pending.set(id, (message) => {
          clearTimeout(timer);
          if (message.error) reject(new Error(method + ' → ' + message.error.message));
          else resolve(message.result || {});
        });
        ws.send(JSON.stringify({ id, method, params }));
      });
    }

    async function evaluate(expression) {
      const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
      if (result.exceptionDetails) {
        const detail = result.exceptionDetails;
        throw new Error('页面内异常：' + ((detail.exception && detail.exception.description) || detail.text));
      }
      return result.result ? result.result.value : undefined;
    }

    await send('Runtime.enable');
    await send('Log.enable');
    await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 600 });

    const url = 'file://' + path.join(ROOT, 'index.html') + '#' + view;
    await send('Page.navigate', { url });
    await sleep(waitMs);

    if (!skipPredict) {
      const clicked = await evaluate(`(() => {
        const button = document.querySelector('[data-predict-choice="0"]');
        if (!button) return false;
        button.click();
        return true;
      })()`);
      if (clicked) await sleep(400);
    }

    for (const selector of clicks) {
      const outcome = await evaluate(`(() => {
        const node = document.querySelector(${JSON.stringify(selector)});
        if (!node) return 'missing';
        if (node.disabled) return 'disabled';
        node.click();
        return 'clicked';
      })()`);
      if (outcome !== 'clicked') problems.push('点击 ' + selector + ' 失败：' + outcome);
      await sleep(320);
    }

    // --do 用来驱动实验内部状态（例如拖动滑杆后派发 change 事件）。
    for (const script of dos) {
      await evaluate(script);
      await sleep(320);
    }

    const summary = await evaluate(`JSON.stringify({
      title: document.title,
      h1: ((document.querySelector('h1') || {}).textContent || '').trim().slice(0, 80),
      chapters: window.FM && window.FM.chapters ? window.FM.chapters.length : -1,
      labMounted: Boolean(document.querySelector('#labMount button, #labMount input, #labMount select')),
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      height: document.body.scrollHeight,
      text: document.body.innerText.length
    })`);

    const info = JSON.parse(summary);
    let evalValue;
    if (evalExpr) evalValue = await evaluate(evalExpr);

    if (shotPath) {
      const full = Math.min(Math.max(info.height + 40, height), 14000);
      await send('Emulation.setDeviceMetricsOverride', { width, height: full, deviceScaleFactor: 1, mobile: width < 600 });
      await sleep(350);
      const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true }, 30000);
      const target = path.resolve(shotPath);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, Buffer.from(shot.data, 'base64'));
      console.log('截图 → ' + target);
    }

    console.log('视图：' + view + ' | 标题：' + info.title + ' | H1：' + info.h1);
    console.log('章节数：' + info.chapters + ' | 实验已挂载：' + info.labMounted + ' | 横向溢出：' + info.overflow + 'px | 页面高度：' + info.height + 'px | 文字量：' + info.text);
    if (evalValue !== undefined) console.log('eval → ' + JSON.stringify(evalValue));

    if (info.overflow > 1) problems.push('横向溢出 ' + info.overflow + 'px');
    if (info.text < 200) problems.push('页面文字过少，可能渲染失败');
    if (info.chapters !== 14 && info.chapters !== -1) problems.push('章节数为 ' + info.chapters + '，应为 14');

    if (problems.length) {
      exitCode = 1;
      console.log('发现问题：');
      for (const problem of problems) console.log('  · ' + problem);
    } else {
      console.log('没有页面错误。');
    }
  } catch (error) {
    exitCode = 1;
    console.log('检查失败：' + error.message);
  } finally {
    if (ws) ws.close();
    chrome.kill('SIGKILL');
    fs.rmSync(profile, { recursive: true, force: true });
  }
  process.exitCode = exitCode;
})();
