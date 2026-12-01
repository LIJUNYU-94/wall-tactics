#!/usr/bin/env node
/**
 * Builds a zero-dependency, double-click-playable single-file HTML release
 * plus a clean source snapshot for Wall Tactic.
 *
 * Usage: node scripts/build_release.mjs <version> <outputDir>
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..');

const version = process.argv[2] || '1.0';
const outputDir = path.resolve(
  process.argv[3] || path.resolve(projectRoot, `../wall-tactics-releases/WALL-TACTIC-${version}`)
);

function stripModuleSyntax(code) {
  return code
    // Remove multi-line or single-line import statements
    .replace(/^\s*import\s+[\s\S]*?from\s+['"][^'"]+['"];?\s*$/gm, '')
    // Convert `export const/let/var/function/class` -> `const/let/var/function/class`
    .replace(/^(\s*)export\s+(?=(const|let|var|function|class)\b)/gm, '$1');
}

function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDir(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

const htmlRaw = fs.readFileSync(path.join(projectRoot, 'index.html'), 'utf8');
const cssRaw = fs.readFileSync(path.join(projectRoot, 'style.css'), 'utf8');
const i18nRaw = fs.readFileSync(path.join(projectRoot, 'src/i18n.js'), 'utf8');
const soundRaw = fs.readFileSync(path.join(projectRoot, 'src/sound.js'), 'utf8');
const engineRaw = fs.readFileSync(path.join(projectRoot, 'src/engine.js'), 'utf8');
const replayRaw = fs.readFileSync(path.join(projectRoot, 'src/replay.js'), 'utf8');
const aiRaw = fs.readFileSync(path.join(projectRoot, 'src/ai.js'), 'utf8');
const mainRaw = fs.readFileSync(path.join(projectRoot, 'src/main.js'), 'utf8');

const bundledJs = [
  '(() => {',
  '  "use strict";',
  '  // ===== i18n.js =====',
  stripModuleSyntax(i18nRaw),
  '  // ===== sound.js =====',
  stripModuleSyntax(soundRaw),
  '  // ===== engine.js =====',
  stripModuleSyntax(engineRaw),
  '  // ===== replay.js =====',
  stripModuleSyntax(replayRaw),
  '  // ===== ai.js =====',
  stripModuleSyntax(aiRaw),
  '  // ===== main.js =====',
  stripModuleSyntax(mainRaw),
  '})();',
].join('\n');

let bundledHtml = htmlRaw
  .replace(/<title>.*?<\/title>/, `<title>WALL TACTIC ${version} · 围墙战棋</title>`)
  .replace(
    /<link\s+rel="stylesheet"\s+href="\.\/style\.css(?:\?[^"]*)?"\s*\/?>/,
    `<style>\n${cssRaw}\n  </style>`
  )
  .replace(
    /<script\s+type="module"\s+src="\.\/src\/main\.js(?:\?[^"]*)?"><\/script>/,
    `<script>\n${bundledJs}\n  </script>`
  );

// Prepare output directory
fs.mkdirSync(outputDir, { recursive: true });
const bundleFile = path.join(outputDir, `WALL-TACTIC-${version}.html`);
fs.writeFileSync(bundleFile, bundledHtml, 'utf8');

// Copy clean source snapshot
const sourceSnapshotDir = path.join(outputDir, 'source');
fs.mkdirSync(sourceSnapshotDir, { recursive: true });
for (const file of ['index.html', 'style.css', 'dev_server.py']) {
  fs.copyFileSync(path.join(projectRoot, file), path.join(sourceSnapshotDir, file));
}
copyDir(path.join(projectRoot, 'src'), path.join(sourceSnapshotDir, 'src'));
copyDir(path.join(projectRoot, 'tests'), path.join(sourceSnapshotDir, 'tests'));

// Write README
const readme = `WALL TACTIC ${version}
========================

1. 直接游玩（推荐）
   双击打开 WALL-TACTIC-${version}.html 即可在任意浏览器离线游玩（支持中/日双语切换与本地存档）。

2. 1.0 源码留存
   source/ 目录保存了 ${version} 版本的完整原始代码与单元测试，方便随时查阅或独立修改。
   如需本地服务运行源码：
     cd source && python3 dev_server.py 8765
   运行单元测试：
     node source/tests/engine.test.mjs
`;
fs.writeFileSync(path.join(outputDir, 'README.txt'), readme, 'utf8');

console.log(`Built release ${version} -> ${bundleFile}`);
console.log(`Saved source snapshot -> ${sourceSnapshotDir}`);

