// .agent/run-task.mjs — 单次任务编排：git 准备 → deveco 无头执行 → 提交/推送/建 MR → result.md → POST 汇报
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(DIR);
const TASK = path.join(ROOT, 'task.md');
const RESULT = path.join(ROOT, 'result.md');

// ---- config ----
const cfg = {};
for (const line of fs.readFileSync(path.join(DIR, 'config.env'), 'utf8').split(/\r?\n/)) {
  const m = line.match(/^([A-Z_]+)=(.*)$/);
  if (m) cfg[m[1]] = m[2].trim();
}
const GITEA = `${cfg.GITEA_URL}/api/v1/repos/${cfg.GITEA_OWNER}/${cfg.GITEA_REPO}`;
const GIT_URL = `${cfg.GITEA_URL}/${cfg.GITEA_OWNER}/${cfg.GITEA_REPO}.git`;
const PUSH_URL = `${cfg.GITEA_URL.replace(/^https?:\/\//, (p) => p + cfg.GITEA_OWNER + ':' + cfg.GITEA_TOKEN + '@')}/${cfg.GITEA_OWNER}/${cfg.GITEA_REPO}.git`;

const WATCH_LOG = path.join(DIR, 'watch.log');
function log(msg) { fs.appendFileSync(WATCH_LOG, `[run-task ${new Date().toISOString()}] ${msg}\n`); }
function git(...args) {
  const r = spawnSync('git', args, { cwd: ROOT, encoding: 'utf8', shell: false });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${(r.stderr || r.stdout || '').trim()}`);
  return (r.stdout || '').trim();
}
function gitOk(...args) {
  const r = spawnSync('git', args, { cwd: ROOT, encoding: 'utf8', shell: false });
  return r.status === 0 ? (r.stdout || '').trim() : null;
}

// ---- task ----
if (!fs.existsSync(TASK) || !fs.readFileSync(TASK, 'utf8').trim()) {
  log('task.md missing/empty, exit'); process.exit(0);
}
const taskText = fs.readFileSync(TASK, 'utf8');
const taskTitle = (taskText.split(/\r?\n/).find((l) => l.trim()) || 'task').replace(/^#+\s*/, '').trim().slice(0, 60);
const ts = new Date();
const stamp = `${ts.getFullYear()}${String(ts.getMonth() + 1).padStart(2, '0')}${String(ts.getDate()).padStart(2, '0')}-${String(ts.getHours()).padStart(2, '0')}${String(ts.getMinutes()).padStart(2, '0')}`;
const slugSrc = taskTitle.toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]+/g, '-').replace(/^-|-$/g, '') || 'task';
const slug = `${slugSrc.slice(0, 20)}-${createHash('md5').update(taskText).digest('hex').slice(0, 5)}`;
const branch = `agent/${stamp}-${slug}`;
// 快照到仓库外，避免 stash -u 收走 task.md
const taskSnap = path.join(os.tmpdir(), `agent-task-${stamp}-${slug}.md`);
fs.writeFileSync(taskSnap, taskText);

// ---- git prepare ----
if (!gitOk('remote', 'get-url', 'gitea')) git('remote', 'add', 'gitea', GIT_URL);
git('fetch', 'gitea');
let stashed = false;
if (git('status', '--porcelain')) { git('stash', 'push', '-u', '-m', `auto-stash before ${branch}`); stashed = true; log('stashed dirty tree'); }
git('checkout', 'master');
if (gitOk('rev-parse', '--verify', 'gitea/master')) git('reset', '--hard', 'gitea/master');
git('checkout', '-B', branch);
log(`on branch ${branch}`);

// ---- safety: config.env must be ignored ----
if (!gitOk('check-ignore', path.join(DIR, 'config.env'))) {
  throw new Error('SAFETY: .agent/config.env is NOT gitignored — refusing to continue');
}

// ---- run deveco headless ----
const msg = [
  '你是自动化任务 agent。严格按以下步骤执行：',
  '1. 先读 .agent/prompt.md（开发规则与安全规则），必须遵守其中“硬性安全规则”。',
  '2. 再读附上的任务文件（本次任务需求，只读，不许改；仓库内 task.md 不要动）。',
  '3. 在当前分支完成开发、自测（按 prompt.md 的验证要求），并 git add -A && git commit（提交信息中文简短）。不要 push，不要合并，不要动 master。',
  '4. 完成后输出一段简洁总结：做了什么、测试结果、有无阻塞。',
].join('\n');
const args = ['run', '--auto', '--dir', ROOT, '--title', `agent: ${taskTitle}`, '-f', path.join(DIR, 'prompt.md'), '-f', taskSnap, msg];
log(`deveco ${args.slice(0, 3).join(' ')} ...`);
const t0 = Date.now();
const dev = spawnSync(cfg.DEVECO_BIN, args, { cwd: ROOT, encoding: 'utf8', shell: true, maxBuffer: 64 * 1024 * 1024, timeout: 90 * 60 * 1000 });
const devOut = `${dev.stdout || ''}\n${dev.stderr || ''}`;
const devCode = dev.status;
log(`deveco exited code=${devCode} in ${Math.round((Date.now() - t0) / 1000)}s`);
const summaryTail = (dev.stdout || '').trim().split(/\r?\n/).slice(-40).join('\n');

// ---- commit leftovers (agent may forget) ----
const committed = gitOk('status', '--porcelain');
if (committed) {
  try { git('add', '-A'); git('commit', '-m', `agent: ${taskTitle}`); log('committed leftover changes'); }
  catch (e) { log(`commit leftover failed: ${e.message}`); }
}

// ---- push + MR ----
let mrUrl = '';
const pushOk = gitOk('push', PUSH_URL, `HEAD:refs/heads/${branch}`);
if (pushOk !== null) {
  log('pushed');
  const r = spawnSync('curl', ['-s', '-X', 'POST', `${GITEA}/pulls`,
    '-H', `Authorization: token ${cfg.GITEA_TOKEN}`, '-H', 'Content-Type: application/json',
    '-d', JSON.stringify({ title: `[agent] ${taskTitle}`, head: branch, base: 'master' })],
    { encoding: 'utf8', shell: true, timeout: 60_000 });
  try { mrUrl = (JSON.parse(r.stdout || '{}').html_url) || ''; } catch { /* ignore */ }
  log(`MR: ${mrUrl || (r.stdout || '').slice(0, 200)}`);
} else {
  log('push failed (see above)');
}

// ---- result.md ----
const status = (devCode === 0 && pushOk !== null) ? 'done' : 'failed';
const resultMd = [
  `# ${taskTitle}`, '',
  `- 状态: ${status}`,
  `- 分支: ${branch}`,
  `- MR: ${mrUrl || '（未创建）'}`,
  `- 耗时: ${Math.round((Date.now() - t0) / 1000)}s`, '',
  '## 执行总结', '', summaryTail || '（无输出）', '',
].join('\n');
fs.writeFileSync(RESULT, resultMd);
log(`result.md written (${status})`);

// ---- report ----
const payload = {
  task: taskTitle, status,
  summary: summaryTail.slice(-2000),
  branch, mr: mrUrl,
  tests: '',
  blockers: status === 'failed' ? `deveco exit=${devCode}${pushOk === null ? '; push failed' : ''}` : '',
};
spawnSync('curl', ['-s', '-X', 'POST', cfg.REPORT_URL,
  '-H', `Authorization: Bearer ${cfg.REPORT_TOKEN}`, '-H', 'Content-Type: application/json',
  '-d', JSON.stringify(payload)],
  { encoding: 'utf8', shell: true, timeout: 30_000 });
log('report posted');

// ---- restore stash (back on master first) ----
try { git('checkout', 'master'); } catch (e) { log(`checkout master failed: ${e.message}`); }
if (stashed) { try { git('stash', 'pop'); log('stash restored'); } catch (e) { log(`stash pop failed: ${e.message}`); } }
try { fs.rmSync(taskSnap); } catch { /* ignore */ }
process.exit(status === 'done' ? 0 : 1);
