// 哈希、令牌、限流、CSRF。family-design 7.1。
import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt);
const KEYLEN = 32;

/** scrypt 加随机盐：'s1$<salt>$<hash>'（base64url） */
export async function hashSecret(secret) {
  const salt = randomBytes(16);
  const h = await scryptAsync(String(secret), salt, KEYLEN);
  return `s1$${salt.toString('base64url')}$${h.toString('base64url')}`;
}

// 账号不存在时也跑一次 scrypt，让响应时间看不出差别
const DUMMY = await hashSecret('dummy-' + randomUUID());

/** stored 为空时比较一个假哈希，结果一定是 false */
export async function verifySecret(secret, stored) {
  const [, salt, hash] = (stored ?? DUMMY).split('$');
  if (!salt || !hash) return false;
  const want = Buffer.from(hash, 'base64url');
  const got = await scryptAsync(String(secret), Buffer.from(salt, 'base64url'), want.length);
  return timingSafeEqual(want, got) && !!stored;
}

export const newToken = () => randomBytes(32).toString('base64url');
export const sha256 = (s) => createHash('sha256').update(s).digest('hex');

/** 恢复码 / 临时密码：去掉易混字符，按 4 位分组 */
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function newCode(groups = 4) {
  const b = randomBytes(groups * 4);
  const s = [...b].map((x) => ALPHA[x % ALPHA.length]).join('');
  return s.match(/.{4}/g).join('-');
}
export const normCode = (s) =>
  String(s ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');

// ---------- 限流（落库，重启不清零） ----------

const MIN = 60000;
export const LIMITS = {
  family: { short: 5, long: 20 },
  admin: { short: 3, long: 10 },
};

/**
 * 失败计数器：1 小时窗口内每累计 short 次锁 15 分钟，累计 long 次锁 1 小时。
 * @param {import('node:sqlite').DatabaseSync} db
 */
export function limiter(db, now) {
  const get = db.prepare('SELECT * FROM limits WHERE scope = ? AND key = ?');
  const put = db.prepare(
    'INSERT OR REPLACE INTO limits (scope, key, fails, window_start, locked_until) VALUES (?, ?, ?, ?, ?)',
  );
  const del = db.prepare('DELETE FROM limits WHERE scope = ? AND key = ?');
  return {
    /** 被锁到什么时候；没锁返回 0 */
    lockedUntil(scope, keys) {
      const t = now();
      let until = 0;
      for (const k of keys) {
        const r = get.get(scope, k);
        if (r && r.locked_until > t) until = Math.max(until, r.locked_until);
      }
      return until;
    },
    fail(scope, keys, { short, long }) {
      const t = now();
      for (const k of keys) {
        const r = get.get(scope, k);
        const fresh = !r || t - r.window_start > 60 * MIN;
        const fails = fresh ? 1 : r.fails + 1;
        const lock = fails >= long ? 60 * MIN : fails % short === 0 ? 15 * MIN : 0;
        put.run(scope, k, fails, fresh ? t : r.window_start, lock ? t + lock : 0);
      }
    },
    reset(scope, keys) {
      for (const k of keys) del.run(scope, k);
    },
    /** 计数型配额（注册：每 IP 每天 n 个）。没超返回 true 并计一次 */
    take(scope, key, n, windowMs) {
      const t = now();
      const r = get.get(scope, key);
      const fresh = !r || t - r.window_start > windowMs;
      if (!fresh && r.fails >= n) return false;
      put.run(scope, key, fresh ? 1 : r.fails + 1, fresh ? t : r.window_start, 0);
      return true;
    },
    sweep() {
      db.prepare('DELETE FROM limits WHERE window_start < ? AND locked_until < ?').run(
        now() - 25 * 60 * MIN,
        now(),
      );
    },
  };
}

// ---------- CSRF：改状态的请求必须 JSON 且同源 ----------

export function csrfOk(req) {
  if (req.method === 'GET' || req.method === 'HEAD') return true;
  if (!/^application\/json\b/i.test(req.headers['content-type'] ?? '')) return false;
  const host = req.headers.host;
  const src = req.headers.origin ?? req.headers.referer;
  if (!src || src === 'null' || !host) return false;
  try {
    const u = new URL(src);
    // 线上必须 https；只有本机开发允许 http
    const local = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host);
    return u.host === host && (u.protocol === 'https:' || (local && u.protocol === 'http:'));
  } catch {
    return false;
  }
}

/** 可信 IP：Caddy 用 header_up X-Real-IP {remote_host} 覆盖；直连时用 socket 地址 */
export const clientIp = (req) =>
  String(req.headers['x-real-ip'] ?? req.socket.remoteAddress ?? '').trim();

export function parseCookies(header) {
  const out = {};
  for (const part of String(header ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

export const cookie = (name, value, path, maxAgeSec) =>
  `${name}=${value}; Path=${path}; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAgeSec}`;
