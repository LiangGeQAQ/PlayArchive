// .agent/run-task.mjs — 单次任务编排：git 准备 → deveco 无头执行 → 提交/推送/建 MR → result.md → POST 汇报
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(DIR);
const TASK = path.join(ROOT, 'task.md');
const RESULT = path.join(ROOT, 'result.md');
const WATCH_LOG = path.join(DIR, 'watch.log');

// ---- config ----
const cfg = {};
for (const line of fs.readFileSync(path.join(DIR, 'config.env'), 'utf8').split(/\r?\n/)) {
  const m = line.match(/^([A-Z_]+)=(.*)$/);
  if (m) cfg[m[1]] = m[2].trim();
}
const GITEA = `${cfg.GITEA_URL}/api/v1/repos/${cfg.GITEA_OWNER}/${cfg.GITEA_REPO}`;
const GIT_URL = `${cfg.GITEA_URL}/${cfg.GITEA_OWNER}/${cfg.GITEA_REPO}.git`;
const PUSH_URL = `${cfg.GITEA_URL.replace(/^https?:\/\//, (p) => p + cfg.GITEA_OWNER + ':' + cfg.GITEA_TOKEN + '@')}/${cfg.GITEA_OWNER}/${cfg.GITEA_REPO}.git`;
const NODE_EXE = cfg.NODE_EXE || process.execPath;
const DEVECO_JS = cfg.DEVECO_JS || 'C:\\Program Files\\Huawei\\DevEco Studio\\tools\\node\\node_modules\\@deveco\\deveco-code\\bin\\deveco';

function log(msg) { try { fs.appendFileSync(WATCH_LOG, `[run-task ${new Date().toISOString()}] ${msg}\n`); } catch { /* ignore */ } }
function git(...args) {
  const r = spawnSync('git', args, { cwd: ROOT, encoding: 'utf8', shell: false });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${(r.stderr || r.stdout || '').trim()}`);
  return (r.stdout || '').trim();
}
function gitOk(...args) {
  const r = spawnSync('git', args, { cwd: ROOT, encoding: 'utf8', shell: false });
  return r.status === 0 ? (r.stdout || '').trim() : null;
}
function post(url, headers, body) {
  return spawnSync('curl.exe', ['-s', '-X', 'POST', url, ...headers, '-d', body],
    { encoding: 'utf8', shell: false, timeout: 60_000 });
}

// ---- 状态（崩溃清理用） ----
let stashed = false;
let taskTitle = '';
let branch = '';
let startBranch = '';
let t0 = Date.now();

function report(status, summary, mrUrl, blockers) {
  try {
    const payload = { task: taskTitle, status, summary: (summary || '').slice(-2000), branch, mr: mrUrl || '', tests: '', blockers: blockers || '' };
    post(cfg.REPORT_URL, ['-H', `Authorization: Bearer ${cfg.REPORT_TOKEN}`, '-H', 'Content-Type: application/json'], JSON.stringify(payload));
    log('report posted');
  } catch (e) { log(`report failed: ${e.message}`); }
}

function cleanup() {
  const back = startBranch || 'master';
  try { gitOk('checkout', back); } catch { /* ignore */ }
  if (stashed) { try { git('stash', 'pop'); log(`stash restored on ${back}`); } catch (e) { log(`stash pop failed: ${e.message}`); } }
}

function crash(err) {
  log(`CRASH: ${err && err.stack ? err.stack : err}`);
  try {
    fs.writeFileSync(RESULT, `# ${taskTitle || 'task'}\n\n- 状态: failed\n- 分支: ${branch || '（未创建）'}\n\n## 错误\n\n${err && err.message ? err.message : String(err)}\n`);
  } catch { /* ignore */ }
  report('failed', '', '', `crash: ${err && err.message ? err.message : String(err)}`);
  cleanup();
}
process.on('uncaughtException', (e) => { crash(e); process.exit(1); });
process.on('unhandledRejection', (e) => { crash(e); process.exit(1); });

// ---- 主流程 ----
log('=== task run start ===');
if (!fs.existsSync(TASK) || !fs.readFileSync(TASK, 'utf8').trim()) {
  log('task.md missing/empty, exit'); process.exit(0);
}
const taskText = fs.readFileSync(TASK, 'utf8');
taskTitle = (taskText.split(/\r?\n/).find((l) => l.trim()) || 'task').replace(/^#+\s*/, '').trim().slice(0, 60);
const ts = new Date();
const stamp = `${ts.getFullYear()}${String(ts.getMonth() + 1).padStart(2, '0')}${String(ts.getDate()).padStart(2, '0')}-${String(ts.getHours()).padStart(2, '0')}${String(ts.getMinutes()).padStart(2, '0')}`;
const slugSrc = taskTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'task'; // 分支名仅 ASCII，避免编码问题
const slug = `${slugSrc.slice(0, 30)}-${createHash('md5').update(taskText).digest('hex').slice(0, 5)}`;
branch = `agent/${stamp}-${slug}`;
// 快照必须放在 --dir 内（deveco -f 不支持目录外文件），且需被 git 忽略
const taskSnap = path.join(DIR, 'task-snapshot.md');
fs.writeFileSync(taskSnap, taskText);
log(`task: ${taskTitle} -> ${branch}`);

// ---- git prepare ----
startBranch = gitOk('rev-parse', '--abbrev-ref', 'HEAD') || 'master';
if (!gitOk('remote', 'get-url', 'gitea')) git('remote', 'add', 'gitea', GIT_URL);
git('fetch', 'gitea');
if (git('status', '--porcelain')) { git('stash', 'push', '-u', '-m', `auto-stash before ${branch}`); stashed = true; log('stashed dirty tree'); }
git('checkout', 'master');
if (gitOk('rev-parse', '--verify', 'gitea/master')) git('reset', '--hard', 'gitea/master');
git('checkout', '-B', branch);
log(`on branch ${branch}`);

// ---- safety: config.env must be ignored ----
if (!gitOk('check-ignore', path.join(DIR, 'config.env'))) {
  throw new Error('SAFETY: .agent/config.env is NOT gitignored — refusing to continue');
}
if (!fs.existsSync(path.join(DIR, 'prompt.md'))) {
  throw new Error('SAFETY: .agent/prompt.md missing on this branch — infra commit not on master?');
}

// ---- run deveco headless（node 直调 JS 入口，绕开 cmd 引号） ----
const msg = [
  '你是自动化任务 agent。严格按以下步骤执行：',
  '1. 先读 .agent/prompt.md（开发规则与安全规则），必须遵守其中"硬性安全规则"。',
  '2. 再读附上的任务文件（本次任务需求，只读，不许改；仓库内 task.md 不要动）。',
  '3. 在当前分支完成开发、自测（按 prompt.md 的验证要求），并 git add -A && git commit（提交信息中文简短）。不要 push，不要合并，不要动 master。',
  '4. 完成后输出一段简洁总结：做了什么、测试结果、有无阻塞。',
].join('\n');
const devArgs = [DEVECO_JS, 'run', '--auto', '--dir', ROOT, msg, '--title', `agent: ${taskTitle}`,
  '-f', path.join(DIR, 'prompt.md'), '-f', taskSnap];
log(`spawning deveco: node "${DEVECO_JS}" run --auto --dir <repo> ...`);
const dev = spawnSync(NODE_EXE, devArgs, { cwd: ROOT, encoding: 'utf8', shell: false, maxBuffer: 64 * 1024 * 1024, timeout: 90 * 60 * 1000 });
const devCode = dev.status;
log(`deveco exited code=${devCode} in ${Math.round((Date.now() - t0) / 1000)}s err=${dev.error ? dev.error.message : 'none'}`);
if (devCode !== 0) log(`deveco stderr tail: ${(dev.stderr || '').slice(-800)}`);
const summaryTail = (dev.stdout || '').trim().split(/\r?\n/).slice(-40).join('\n');

// ---- commit leftovers (agent may forget) ----
if (gitOk('status', '--porcelain')) {
  try { git('add', '-A'); git('commit', '-m', `agent: ${taskTitle}`); log('committed leftover changes'); }
  catch (e) { log(`commit leftover failed: ${e.message}`); }
}

// ---- rebase onto latest master（入主干前必须先 rebase；冲突则失败上报） ----
try {
  git('fetch', 'gitea');
  const rb = spawnSync('git', ['rebase', 'gitea/master'], { cwd: ROOT, encoding: 'utf8', shell: false });
  if (rb.status !== 0) {
    gitOk('rebase', '--abort');
    throw new Error(`rebase onto gitea/master failed: ${(rb.stderr || rb.stdout || '').trim().slice(-500)}`);
  }
  log('rebased onto gitea/master');
} catch (e) {
  throw new Error('入主干前 rebase 失败：' + (e && e.message ? e.message : e));
}

// ---- push + MR ----
let mrUrl = '';
const pushOut = gitOk('push', PUSH_URL, `HEAD:refs/heads/${branch}`);
if (pushOut !== null) {
  log('pushed');
  const r = post(`${GITEA}/pulls`, ['-H', `Authorization: token ${cfg.GITEA_TOKEN}`, '-H', 'Content-Type: application/json'],
    JSON.stringify({ title: `[agent] ${taskTitle}`, head: branch, base: 'master' }));
  try { mrUrl = (JSON.parse(r.stdout || '{}').html_url) || ''; } catch { /* ignore */ }
  log(`MR: ${mrUrl || (r.stdout || '').slice(0, 200)}`);
} else {
  log('push failed');
}

// ---- result.md ----
const status = (devCode === 0 && pushOut !== null) ? 'done' : 'failed';
fs.writeFileSync(RESULT, [
  `# ${taskTitle}`, '',
  `- 状态: ${status}`,
  `- 分支: ${branch}`,
  `- MR: ${mrUrl || '（未创建）'}`,
  `- 耗时: ${Math.round((Date.now() - t0) / 1000)}s`, '',
  '## 执行总结', '', summaryTail || '（无输出）', '',
].join('\n'));
log(`result.md written (${status})`);

// ---- report ----
report(status, summaryTail, mrUrl, status === 'failed' ? `deveco exit=${devCode}${pushOut === null ? '; push failed' : ''}` : '');

// ---- restore ----
cleanup();
try { fs.rmSync(taskSnap); } catch { /* ignore */ }
log('=== task run end ===');
process.exit(status === 'done' ? 0 : 1);
