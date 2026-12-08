#!/usr/bin/env node
// 卡带匣·网页资产同步到鸿蒙离线壳 rawfile（增量）
// 用法：node tools/sync-web-assets.mjs <publicDir> <rawfileOutDir> [--all] [--prune] [--full]
// 行为：
//   1. 默认增量：只复制新增/修改的文件，不再清空输出目录
//   2. 默认不新增 library/art|fan-art|thumbs 的大图（线上封面缓存已 500MB+）；
//      这些目录里**已存在**的文件仍会增量更新。--all 放开新增（体积超限会失败）
//   3. --full 先清空输出目录再全量复制（仍会先做体积检查）
//   4. --prune 删除输出目录里源目录已不存在的文件（默认保留，避免误删）
//   5. 对 .js/.html/.css/.webmanifest/.json/.svg 文本剥资源版本 query（?v=123）
//   6. 断言产物中无根绝对路径静态资源引用（resource://rawfile 下会 404）
//   7. 体积超 150MB 在写入前直接失败，输出目录保持原样
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const EXCLUDE = ['uploads'];
const HEAVY = ['library/art/', 'library/fan-art/', 'library/thumbs/'];
const SIZE_LIMIT = 150 * 1048576;
const TEXT_EXT = ['.js', '.html', '.css', '.webmanifest', '.json', '.svg'];
const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const flags = new Set(process.argv.slice(2).filter((a) => a.startsWith('--')));
const [publicDir, outDir] = args;
if (!publicDir || !outDir) {
  console.error('usage: node tools/sync-web-assets.mjs <publicDir> <rawfileOutDir> [--all] [--prune] [--full]');
  process.exit(2);
}

// 版本号唯一来源：harmony/AppScope/app.json5 的 versionName，生成 public/version.js 供页面显示
let appJson5 = null;
for (let dir = outDir, i = 0; i < 6 && !appJson5; i++) {
  dir = dirname(dir);
  const candidate = join(dir, 'AppScope', 'app.json5');
  if (existsSync(candidate)) appJson5 = candidate;
}
if (appJson5) {
  const version = (readFileSync(appJson5, 'utf8').match(/"versionName"\s*:\s*"([^"]+)"/) || [])[1];
  if (!version) {
    console.error('sync-web-assets: 无法从 ' + appJson5 + ' 读取 versionName');
    process.exit(1);
  }
  writeFileSync(join(publicDir, 'version.js'), '// 自动生成，来源 harmony/AppScope/app.json5，请勿手改\nwindow.CV_APP_VERSION = ' + JSON.stringify(version) + ';\n');
  console.log('version.js <- app.json5 versionName=' + version);
} else {
  console.log('version.js skipped: AppScope/app.json5 not found');
}
const ALL = flags.has('--all');
const PRUNE = flags.has('--prune');
const FULL = flags.has('--full');

const excluded = (rel) => EXCLUDE.some((p) => rel === p || rel.startsWith(p + '/'));
const isHeavy = (rel) => HEAVY.some((p) => rel.startsWith(p));
const isText = (rel) => TEXT_EXT.some((ext) => rel.toLowerCase().endsWith(ext));
const walk = (dir, base = '') => readdirSync(dir).flatMap((e) => {
  const full = join(dir, e);
  const rel = base ? base + '/' + e : e;
  return statSync(full).isDirectory() ? walk(full, rel) : [{ full, rel }];
});

const source = walk(publicDir).filter((f) => !excluded(f.rel));
const existing = existsSync(outDir) ? walk(outDir) : [];
const existingByRel = new Map(existing.map((f) => [f.rel, f]));
const existingSet = new Set(existing.map((f) => f.rel));

// 默认只同步文本/小资源的全量变更；大图目录只更新 rawfile 里已经存在的文件
const candidates = source.filter((f) => ALL || !isHeavy(f.rel) || existingSet.has(f.rel));
const candidateSet = new Set(candidates.map((f) => f.rel));

// 1) 写入前先估算最终体积（含保留下来的旧文件）
let planned = 0;
let added = 0, updated = 0, unchanged = 0;
const writes = [];
for (const f of candidates) {
  const dest = join(outDir, f.rel);
  const s = statSync(f.full);
  let d = null;
  try { d = statSync(dest); } catch { /* 新文件 */ }
  const text = isText(f.rel);
  const changed = !d || (text ? s.mtimeMs > d.mtimeMs : (s.size !== d.size || s.mtimeMs > d.mtimeMs));
  if (changed) {
    if (d) updated++; else added++;
    writes.push({ f, dest, text, size: s.size });
    planned += s.size;
  } else {
    unchanged++;
    planned += d.size;
  }
}
let stale = 0;
for (const d of existing) {
  if (candidateSet.has(d.rel)) continue;
  planned += statSync(d.full).size;
  stale++;
}
if (planned > SIZE_LIMIT) {
  console.error(`ASSERT FAIL: planned rawfile ${(planned / 1048576).toFixed(1)} MB exceeds ${SIZE_LIMIT / 1048576} MB budget (output untouched)`);
  console.error('  大图目录默认只做增量更新，不新增文件；可用 --all 强制新增，或先清理 public/library 缓存。');
  process.exit(1);
}

// 2) 执行写入（--full 才清空，且已在上面做过体积检查）
if (FULL && existsSync(outDir)) rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });
for (const w of writes) {
  mkdirSync(join(w.dest, '..'), { recursive: true });
  if (w.text) writeFileSync(w.dest, readFileSync(w.f.full, 'utf8').replace(/\?v=\d+/g, ''));
  else writeFileSync(w.dest, readFileSync(w.f.full));
}

// 3) 可选裁剪：删除输出目录里源目录已不存在的文件
let pruned = 0;
if (PRUNE) {
  for (const d of existing) {
    if (candidateSet.has(d.rel)) continue;
    if (!source.some((f) => f.rel === d.rel)) {
      unlinkSync(d.full);
      pruned++;
    }
  }
}

// 4) 断言：剥 query 与相对路径化后，不允许残留根绝对路径静态引用
const bad = [];
for (const f of candidates.filter((x) => isText(x.rel))) {
  const s = readFileSync(join(outDir, f.rel), 'utf8');
  if (/\?v=\d+/.test(s)) bad.push(f.rel + ': residual ?v= query');
  if (/(src|href)="\//.test(s)) bad.push(f.rel + ': (src|href)="/ absolute');
  if (/['"(]\/icons\//.test(s)) bad.push(f.rel + ": '/icons/' absolute");
  if (/url\((['"]?)\/(?!\/)/.test(s)) bad.push(f.rel + ': url(/ absolute');
}

const total = planned;
const staleKept = PRUNE ? Math.max(0, stale - pruned) : stale;
console.log(`incremental sync: ${added} added, ${updated} updated, ${unchanged} unchanged, ${staleKept} stale kept${PRUNE ? `, ${pruned} pruned` : ''}, ${(total / 1048576).toFixed(1)} MB -> ${outDir}`);
if (bad.length) {
  console.error('ASSERT FAIL:');
  bad.forEach((b) => console.error('  ' + b));
  process.exit(1);
}
console.log('asserts: no ?v=, no root-absolute asset refs. OK');
