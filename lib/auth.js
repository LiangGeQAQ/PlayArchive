'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const DATA_DIR = process.env.CV_DATA_DIR || path.join(__dirname, '..', 'data');
const SECRET_FILE = path.join(DATA_DIR, 'secret.key');
const PASSWORD_FILE = path.join(DATA_DIR, 'password.hash');
const COOKIE = 'cv_session';
const TTL_MS = 1000 * 60 * 60 * 24 * 30; // 30 天

function secret() {
  try {
    return fs.readFileSync(SECRET_FILE, 'utf8').trim();
  } catch {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const s = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(SECRET_FILE, s, { mode: 0o600 });
    return s;
  }
}

const ENV_PASSWORD = process.env.CV_PASSWORD || '';

// 持久化密码：data/password.hash（scrypt），优先于 CV_PASSWORD
function readStoredPassword() {
  try {
    const [salt, hash] = fs.readFileSync(PASSWORD_FILE, 'utf8').trim().split(':');
    if (salt && hash) return { salt, hash };
  } catch {}
  return null;
}

function enabled() {
  return Boolean(readStoredPassword()) || ENV_PASSWORD.length > 0;
}

function setPassword(pw) {
  const password = String(pw || '');
  if (!password || password.length > 128) throw new Error('invalid password');
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = PASSWORD_FILE + '.tmp';
  fs.writeFileSync(tmp, `${salt}:${hash}`, { mode: 0o600 });
  fs.renameSync(tmp, PASSWORD_FILE);
}

function sign(payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const mac = crypto.createHmac('sha256', secret()).update(body).digest('base64url');
  return `${body}.${mac}`;
}

function verify(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [body, mac] = token.split('.');
  const expect = crypto.createHmac('sha256', secret()).update(body).digest('base64url');
  const a = Buffer.from(mac || '');
  const b = Buffer.from(expect);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!payload.exp || payload.exp < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

function parseCookies(header) {
  const out = {};
  for (const part of String(header || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

function sessionFromReq(req) {
  if (!enabled()) return { sub: 'owner' };
  return verify(parseCookies(req.headers.cookie)[COOKIE]);
}

// 登录限流：每个 IP 10 分钟内最多 8 次失败
const attempts = new Map();
function tooManyAttempts(ip) {
  const rec = attempts.get(ip);
  if (!rec) return false;
  if (Date.now() - rec.start > 10 * 60 * 1000) {
    attempts.delete(ip);
    return false;
  }
  return rec.count >= 8;
}
function noteFailure(ip) {
  const rec = attempts.get(ip);
  if (!rec || Date.now() - rec.start > 10 * 60 * 1000) attempts.set(ip, { start: Date.now(), count: 1 });
  else rec.count += 1;
}
function clearFailures(ip) {
  attempts.delete(ip);
}

function checkPassword(input) {
  const stored = readStoredPassword();
  if (stored) {
    const a = crypto.scryptSync(String(input || ''), stored.salt, 64);
    const b = Buffer.from(stored.hash, 'hex');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
  const a = Buffer.from(String(input || ''));
  const b = Buffer.from(ENV_PASSWORD);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function cookieHeader(token, secure = false) {
  return `${COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.floor(TTL_MS / 1000)}${secure ? '; Secure' : ''}`;
}

function clearCookieHeader() {
  return `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}

module.exports = {
  enabled, setPassword, sign, verify, sessionFromReq,
  tooManyAttempts, noteFailure, clearFailures,
  checkPassword, cookieHeader, clearCookieHeader, TTL_MS,
};
