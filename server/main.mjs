// 服务入口。环境变量：PORT（8787）、DATA_DIR（./data）、LEGACY_SYNC_DIR（旧同步数据目录，可选）、
// ALLOW_ORIGINS（旧 /v1 接口的 CORS 来源）、MAX_FAMILIES、ADMIN_USER / ADMIN_INITIAL_PASSWORD（只在首次启动用）。
import { createServer } from 'node:http';
import { isMainThread } from 'node:worker_threads';
import { createDashboardReader } from './dashboard-reader.mjs';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { openDb } from './db.mjs';
import { createApp } from './app.mjs';
import { initAdmin } from './admin.mjs';
import { createHandler as legacyHandler } from './sync.mjs';
import { sha256 } from './security.mjs';

/** 从备份恢复后，重放墓碑日志：删掉的成员和家庭不能复活 */
export function replayTombstones(db, dataDir) {
  const f = join(dataDir, 'tombstones.log');
  if (!existsSync(f)) return 0;
  let n = 0;
  for (const line of readFileSync(f, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    const e = JSON.parse(line);
    if (e.t === 'member') {
      for (const t of ['records', 'record_keys', 'progress', 'key_stats'])
        n += Number(db.prepare(`DELETE FROM ${t} WHERE member_id = ?`).run(e.memberId).changes);
      n += Number(db.prepare('DELETE FROM members WHERE id = ?').run(e.memberId).changes);
      db.prepare(
        'INSERT OR IGNORE INTO deleted_members (family_id, member_id, deleted_at) VALUES (?,?,?)',
      ).run(e.familyId, e.memberId, e.at);
    } else if (e.t === 'family') {
      const ids = db.prepare('SELECT id FROM members WHERE family_id = ?').all(e.familyId);
      for (const { id } of ids)
        for (const t of ['records', 'record_keys', 'progress', 'key_stats'])
          db.prepare(`DELETE FROM ${t} WHERE member_id = ?`).run(id);
      db.prepare('DELETE FROM members WHERE family_id = ?').run(e.familyId);
      n += Number(db.prepare('DELETE FROM families WHERE id = ?').run(e.familyId).changes);
      db.prepare('INSERT OR IGNORE INTO deleted_families (family_id, deleted_at) VALUES (?,?)').run(
        e.familyId,
        e.at,
      );
    }
  }
  return n;
}

export async function start(env = process.env) {
  const dataDir = env.DATA_DIR ?? './data';
  mkdirSync(dataDir, { recursive: true });
  const dbPath = join(dataDir, 'kids-typing.db');
  const db = openDb(dbPath);
  const fixed = replayTombstones(db, dataDir);
  if (fixed) console.log(`重放墓碑：清掉 ${fixed} 行`);
  await initAdmin(db, env);
  const claimed = db.prepare('SELECT 1 FROM legacy_claims WHERE code_hash = ?');
  const legacy = env.LEGACY_SYNC_DIR
    ? (() => {
        const handler = legacyHandler({
          dataDir: env.LEGACY_SYNC_DIR,
          origins: env.ALLOW_ORIGINS?.split(',').map((s) => s.trim()),
          isClaimed: (code) => !!claimed.get(sha256(code)),
        });
        return { dir: env.LEGACY_SYNC_DIR, handler, serial: handler.serial };
      })()
    : null;
  const dashboard = createDashboardReader(dbPath);
  const app = createApp({
    db,
    dataDir,
    legacy,
    readDashboard: dashboard.read,
    maxFamilies: Number(env.MAX_FAMILIES ?? 10000),
  });
  // 每小时清理过期会话和限流计数
  const cleanup = setInterval(() => {
    db.prepare('DELETE FROM logins WHERE expires_at < ?').run(Date.now());
    db.prepare('DELETE FROM admin_logins WHERE expires_at < ?').run(Date.now());
    db.prepare('DELETE FROM limits WHERE window_start < ? AND locked_until < ?').run(
      Date.now() - 2 * 86400000,
      Date.now(),
    );
  }, 3600000).unref();
  const port = Number(env.PORT ?? 8787);
  const server = createServer(app);
  server.once('close', () => {
    clearInterval(cleanup);
    void dashboard.close();
  });
  await new Promise((r) => server.listen(port, r));
  console.log(`kids-typing server on :${port}, data in ${dataDir}`);
  return { server, db };
}

if (isMainThread && import.meta.url === `file://${process.argv[1]}`) await start();
