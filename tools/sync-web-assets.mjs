#!/usr/bin/env node
// 卡带匣·网页资产同步到鸿蒙离线壳 rawfile
// 用法：node tools/sync-web-assets.mjs <publicDir> <rawfileOutDir>
// 行为：
//   1. 清空输出目录后全量复制 public/（--delete 语义）
//   2. 排除 uploads（用户上传内容不打包）；library/art|thumbs|models 现已打包（封面与 3D 模型离线可用）
//   3. 对 .js/.html/.css/.webmanifest/.json 文本剥资源版本 query（?v=123）
//   4. 断言产物中无根绝对路径静态资源引用（resource://rawfile 下会 404）
//   5. 总量超过 150MB 直接失败：防止误把全量 art 素材包打进离线壳
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const EXCLUDE = ['uploads'];
const SIZE_LIMIT = 150 * 1048576;
const TEXT_EXT = ['.js', '.html', '.css', '.webmanifest', '.json', '.svg'];
const [publicDir, outDir] = process.argv.slice(2);
if (!publicDir || !outDir) {
  console.error('usage: node tools/sync-web-assets.mjs <publicDir> <rawfileOutDir>');
  process.exit(2);
}

const excluded = (rel) => EXCLUDE.some((p) => rel === p || rel.startsWith(p + '/'));
const walk = (dir, base = '') => readdirSync(dir).flatMap((e) => {
  const full = join(dir, e);
  const rel = base ? base + '/' + e : e;
  return statSync(full).isDirectory() ? walk(full, rel) : [{ full, rel }];
});

const files = walk(publicDir).filter((f) => !excluded(f.rel));
// 先算总量再动输出目录：超限时直接退出，避免把已有 rawfile 清空后留下半成品
const total = files.reduce((n, f) => n + statSync(f.full).size, 0);
if (total > SIZE_LIMIT) {
  console.error(`ASSERT FAIL: source ${(total / 1048576).toFixed(1)} MB exceeds ${SIZE_LIMIT / 1048576} MB budget (output untouched)`);
  console.error('  离线壳无需全量素材包，请裁剪 public/library/art 等大目录后重试');
  process.exit(1);
}
if (existsSync(outDir)) rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

for (const f of files) {
  const dest = join(outDir, f.rel);
  mkdirSync(join(dest, '..'), { recursive: true });
  if (TEXT_EXT.some((ext) => f.rel.toLowerCase().endsWith(ext))) {
    const s = readFileSync(f.full, 'utf8');
    writeFileSync(dest, s.replace(/\?v=\d+/g, ''));
  } else {
    cpSync(f.full, dest);
  }
}

// 断言：剥 query 与相对路径化后，不允许残留根绝对路径静态引用
const bad = [];
for (const f of files.filter((x) => TEXT_EXT.some((e) => x.rel.toLowerCase().endsWith(e)))) {
  const s = readFileSync(join(outDir, f.rel), 'utf8');
  if (/\?v=\d+/.test(s)) bad.push(f.rel + ': residual ?v= query');
  if (/(src|href)="\//.test(s)) bad.push(f.rel + ': (src|href)="/ absolute');
  if (/['"(]\/icons\//.test(s)) bad.push(f.rel + ": '/icons/' absolute");
  if (/url\((['"]?)\/(?!\/)/.test(s)) bad.push(f.rel + ': url(/ absolute');
}
console.log(`synced ${files.length} files, ${(total / 1048576).toFixed(1)} MB -> ${outDir}`);
if (bad.length) {
  console.error('ASSERT FAIL:');
  bad.forEach((b) => console.error('  ' + b));
  process.exit(1);
}
console.log('asserts: no ?v=, no root-absolute asset refs. OK');
