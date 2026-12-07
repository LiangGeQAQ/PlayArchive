// .agent/watch.mjs — task.md 60s sha1 轮询，变化即触发 run-task.mjs（互斥锁防并发）
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(DIR);
const TASK = path.join(ROOT, 'task.md');
const LOCK = path.join(DIR, 'watch.lock');
const LOG = path.join(DIR, 'watch.log');
const INTERVAL_MS = 60_000;
const STALE_MS = 3 * 60 * 60 * 1000; // 3h 无心跳视为死锁

function log(msg) {
  const line = `[${new Date().toISOString()}] ${msg}\n`;
  fs.appendFileSync(LOG, line);
}

function sha1(file) {
  try {
    return createHash('sha1').update(fs.readFileSync(file)).digest('hex');
  } catch {
    return null;
  }
}

function lockHeld() {
  try {
    const pid = Number(fs.readFileSync(LOCK, 'utf8').trim());
    if (!Number.isFinite(pid) || pid <= 0) return false;
    try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
  } catch {
    return false;
  }
}

let last = sha1(TASK);
log(`watch start, task.md sha1=${last}`);

function beat() {
  try { fs.writeFileSync(LOCK, String(process.pid)); } catch { /* ignore */ }
}

async function tick() {
  const cur = sha1(TASK);
  if (cur === null) return; // 文件消失属瞬时状态（stash 中），不更新 last 防止恢复时误触发
  if (cur === last) return;
  last = cur;
  log(`task.md changed -> ${cur}`);
  let txt = '';
  try { txt = fs.readFileSync(TASK, 'utf8'); } catch { /* gone */ }
  if (!txt.trim()) { log('task.md empty, skip'); return; }
  if (lockHeld()) { log('lock held, skip this round (will not retry)'); return; }
  beat();
  try {
    await new Promise((resolve) => {
      const child = spawn(process.execPath, [path.join(DIR, 'run-task.mjs')], {
        cwd: ROOT, stdio: ['ignore', 'inherit', 'inherit'], detached: false,
      });
      const t = setInterval(beat, 30_000);
      child.on('exit', (code) => { clearInterval(t); resolve(code); });
      child.on('error', (err) => { clearInterval(t); log(`spawn error: ${err.message}`); resolve(1); });
    });
  } finally {
    try { fs.rmSync(LOCK); } catch { /* ignore */ }
  }
}

setInterval(() => { tick().catch((e) => log(`tick error: ${e.message}`)); }, INTERVAL_MS);
tick().catch((e) => log(`tick error: ${e.message}`));
