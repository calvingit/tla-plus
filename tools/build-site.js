/*
 * tools/build-site.js — 生成待部署的静态站点目录（node tools/build-site.js）。
 *
 * 站点是零构建的：`index.html` 直接引用 `js/` 与 `styles/`。但仓库里还混着
 * 开发资料（`docs/`、`tools/`、`README.md`），它们不该被当作站点资源公开。
 * 这个脚本把「浏览器真正需要的文件」抄到 `dist/`，供 Pages 部署。
 *
 * 为什么不用 wrangler 的 `.assetsignore` 或 `_routes.json` 排除：
 * 那些是过滤已上传资源的手段，`docs/*.md` 仍会被传到 CDN 上（只是不可路由）。
 * 这里在构建阶段就不放进去，省得以后有人误以为它们是站点的一部分。
 */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'dist');

// 站点自身的目录与文件。新增顶层资源时记得加到这里，
// 否则线上会 404——这是「构建白名单」刻意的取舍：宁可漏一个要报错，也不要多传一个。
const INCLUDE_DIRS = ['js', 'styles'];
const INCLUDE_FILES = ['index.html'];

function copyDir(from, to) {
  const entries = fs.readdirSync(from, { withFileTypes: true });
  for (const entry of entries) {
    const source = path.join(from, entry.name);
    const target = path.join(to, entry.name);
    if (entry.isDirectory()) {
      fs.mkdirSync(target, { recursive: true });
      copyDir(source, target);
    } else if (entry.isFile()) {
      fs.copyFileSync(source, target);
    }
  }
}

function main() {
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });

  let files = 0;
  for (const file of INCLUDE_FILES) {
    const source = path.join(ROOT, file);
    if (!fs.existsSync(source)) {
      console.error('缺少站点入口文件：' + file);
      process.exit(1);
    }
    fs.copyFileSync(source, path.join(OUT, file));
    files += 1;
  }
  for (const dir of INCLUDE_DIRS) {
    const source = path.join(ROOT, dir);
    if (!fs.existsSync(source)) {
      console.error('缺少站点资源目录：' + dir);
      process.exit(1);
    }
    fs.mkdirSync(path.join(OUT, dir), { recursive: true });
    copyDir(source, path.join(OUT, dir));
  }

  // 统计实际产物，并核对 index.html 引用的每个本地脚本确实存在。
  // 少一个脚本，线上会静默白屏——静态站点最容易出的事故。
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(full) : [full];
  });
  const produced = walk(OUT);
  files = produced.length;

  const html = fs.readFileSync(path.join(OUT, 'index.html'), 'utf8');
  const referenced = [];
  const re = /<script[^>]+src="([^"]+)"/g;
  let match;
  while ((match = re.exec(html)) !== null) referenced.push(match[1]);
  const missing = referenced.filter((ref) => {
    if (/^https?:/.test(ref)) return false;
    return !fs.existsSync(path.join(OUT, ref));
  });
  if (missing.length) {
    console.error('index.html 引用了不存在的脚本：' + missing.join(', '));
    process.exit(1);
  }

  console.log('站点已生成到 dist/');
  console.log('  文件 ' + files + ' 个');
  console.log('  脚本引用 ' + referenced.length + ' 个，全部存在');
}

main();
