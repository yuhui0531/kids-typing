// 小八打字岛 云同步服务：只用 Node 自带模块。
// 一个"家庭同步码"对应一份数据（整份导出 JSON）。服务器不合并数据，只做带版本号的存取：
//   GET  /v1/data   → { rev, data }（没有数据时 rev = 0, data = null）
//   PUT  /v1/data   { baseRev, data } → { rev }；baseRev 不是最新时返回 409 + 最新的 { rev, data }，
//                   由前端合并后重试。
// 同步码放在 Authorization: Bearer <code>；磁盘上只用它的 SHA-256 当文件名，不存同步码本身。
//
// 环境变量：PORT（默认 8787）、DATA_DIR（默认 ./data）、ALLOW_ORIGINS（逗号分隔，默认见下）

import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const MAX_BODY = 5 * 1024 * 1024;
const MAX_FAMILIES = 2000;
/** 每个 IP 每分钟最多请求数 */
const RATE_PER_MIN = 60;
/** 每个 IP 每天最多新建几个家庭（防止有人刷满磁盘） */
const NEW_PER_DAY = 5;
/** 同时处理的上传数（每个最大 5 MB，解析时内存会翻好几倍） */
const MAX_INFLIGHT = 2;
const CODE_RE = /^[A-Z2-9]{20,64}$/;

export const DEFAULT_ORIGINS = ['https://yuhui0531.github.io'];

/**
 * isClaimed(code)：这个码已被新平台的某个家庭认领（搬家后旧接口对它返回 410）。
 * 返回的 handler 带 serial(code, fn)：新平台认领同步码时和这里的写入用同一把锁。
 * @param {{ dataDir: string, origins?: string[], now?: () => number, isClaimed?: (code: string) => boolean }} opts
 */
export function createHandler({
  dataDir,
  origins = DEFAULT_ORIGINS,
  now = Date.now,
  isClaimed = () => false,
}) {
  const hits = new Map(); // ip → { t, n }
  const created = new Map(); // ip → { day, n }
  let inflight = 0;
  const allowed = (o) => !!o && (origins.includes(o) || /^http:\/\/localhost(:\d+)?$/.test(o));

  const limited = (ip) => {
    const t = Math.floor(now() / 60000);
    const h = hits.get(ip);
    if (!h || h.t !== t) {
      // 只清掉过期的计数，不能整个清空（否则换着 IP 刷就能重置所有人的限额）
      if (hits.size > 10000) for (const [k, v] of hits) if (v.t !== t) hits.delete(k);
      hits.set(ip, { t, n: 1 });
      return false;
    }
    return ++h.n > RATE_PER_MIN;
  };

  const fileOf = (code) => join(dataDir, createHash('sha256').update(code).digest('hex') + '.json');

  async function load(code) {
    try {
      return JSON.parse(await readFile(fileOf(code), 'utf8'));
    } catch (e) {
      if (e.code === 'ENOENT') return { rev: 0, data: null };
      throw e;
    }
  }

  // ponytail: 单进程里按同步码串行写；多进程部署要换成文件锁
  const queues = new Map();
  const serial = (key, fn) => {
    const p = (queues.get(key) ?? Promise.resolve()).then(fn, fn);
    const tail = p.catch(() => {});
    queues.set(key, tail);
    // 队尾跑完就删掉，免得 Map 一直变大
    void tail.then(() => queues.get(key) === tail && queues.delete(key));
    return p;
  };

  const canCreate = (ip) => {
    const day = Math.floor(now() / 86400000);
    const c = created.get(ip);
    if (!c || c.day !== day) {
      if (created.size > 10000) for (const [k, v] of created) if (v.day !== day) created.delete(k);
      created.set(ip, { day, n: 0 });
    }
    return created.get(ip).n < NEW_PER_DAY;
  };

  function readBody(req) {
    return new Promise((resolve, reject) => {
      const chunks = [];
      let size = 0;
      req.on('data', (c) => {
        size += c.length;
        if (size > MAX_BODY) {
          reject(Object.assign(new Error('too large'), { status: 413 }));
          req.destroy();
        } else chunks.push(c);
      });
      req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
      req.on('error', reject);
    });
  }

  const handler = async (req, res) => {
    const origin = req.headers.origin;
    const send = (status, body) => {
      const h = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' };
      if (allowed(origin)) {
        h['access-control-allow-origin'] = origin;
        h['vary'] = 'Origin';
      }
      res.writeHead(status, h);
      res.end(body === undefined ? '' : JSON.stringify(body));
    };

    try {
      const url = new URL(req.url ?? '/', 'http://x');
      if (req.method === 'OPTIONS') {
        res.writeHead(allowed(origin) ? 204 : 403, {
          'access-control-allow-origin': allowed(origin) ? origin : '',
          'access-control-allow-methods': 'GET, PUT, OPTIONS',
          'access-control-allow-headers': 'authorization, content-type',
          'access-control-max-age': '86400',
          vary: 'Origin',
        });
        return res.end();
      }
      if (url.pathname === '/v1/health') return send(200, { ok: true });
      if (url.pathname !== '/v1/data') return send(404, { error: 'not found' });

      const ip = String(req.headers['x-forwarded-for'] ?? req.socket.remoteAddress ?? '')
        .split(',')[0]
        .trim();
      if (limited(ip)) return send(429, { error: 'too many requests' });

      const code = String(req.headers.authorization ?? '').replace(/^Bearer\s+/i, '');
      if (!CODE_RE.test(code)) return send(401, { error: 'bad code' });
      if (isClaimed(code)) return send(410, { error: 'moved', message: '已经搬家到新网址' });

      if (req.method === 'GET') return send(200, await load(code));

      if (req.method === 'PUT') {
        if (inflight >= MAX_INFLIGHT) return send(503, { error: 'busy, retry later' });
        inflight++;
        let raw;
        try {
          raw = await readBody(req);
        } finally {
          inflight--;
        }
        const body = JSON.parse(raw);
        if (!Number.isInteger(body?.baseRev) || typeof body?.data !== 'object' || !body.data)
          return send(400, { error: 'bad body' });
        if (body.data.app !== 'kids-typing') return send(400, { error: 'not kids-typing data' });
        return await serial(code, async () => {
          if (isClaimed(code)) return send(410, { error: 'moved', message: '已经搬家到新网址' });
          const cur = await load(code);
          if (cur.rev !== body.baseRev) return send(409, cur);
          if (cur.rev === 0) {
            if (!canCreate(ip)) return send(429, { error: 'too many new families' });
            if ((await readdir(dataDir)).length >= MAX_FAMILIES)
              return send(507, { error: 'server full' });
            created.get(ip).n++;
          }
          const next = { rev: cur.rev + 1, updatedAt: now(), data: body.data };
          const file = fileOf(code);
          await writeFile(file + '.tmp', JSON.stringify(next));
          await rename(file + '.tmp', file);
          return send(200, { rev: next.rev });
        });
      }
      return send(405, { error: 'method not allowed' });
    } catch (e) {
      if (e instanceof SyntaxError) return send(400, { error: 'bad json' });
      if (e.status) return send(e.status, { error: e.message });
      console.error(e);
      return send(500, { error: 'server error' });
    }
  };
  handler.serial = serial;
  return handler;
}

// 直接运行时启动服务
// 打包进新服务后 import.meta.url 会等于入口，所以按文件名判断
if (process.argv[1]?.endsWith('/sync.mjs')) {
  const dataDir = process.env.DATA_DIR ?? './data';
  await mkdir(dataDir, { recursive: true });
  const origins = process.env.ALLOW_ORIGINS?.split(',').map((s) => s.trim());
  const port = Number(process.env.PORT ?? 8787);
  createServer(createHandler({ dataDir, origins })).listen(port, () =>
    console.log(`kids-typing sync on :${port}, data in ${dataDir}`),
  );
}
