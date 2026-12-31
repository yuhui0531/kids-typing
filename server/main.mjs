// 服务入口。环境变量：PORT（8787）、DATA_DIR（./data）、ALLOW_ORIGINS（允许跨站调用家庭接口的网站，逗号分隔）、
// DELETION_JOURNAL、DELETION_JOURNAL_REPLICA、DEPLOY_RELEASE、MAX_FAMILIES、ADMIN_USER / ADMIN_INITIAL_PASSWORD（只在首次启动用）。
import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { isMainThread } from 'node:worker_threads';
import { createDashboardReader } from './dashboard-reader.mjs';
import { createDeletionWriter } from './deletion-writer.mjs';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  bindJournal,
  hasBoundJournalFiles,
  readJournal,
  replayDeletions,
} from '../deploy/deletion-journal.mjs';
import { openDb } from './db.mjs';
import { createApp } from './app.mjs';
import { initAdmin } from './admin.mjs';

/** 孩子端所在的网站 */
const DEFAULT_ORIGINS = ['https://yuhui0531.github.io'];

/** 从备份恢复后，重放墓碑日志：删掉的成员和家庭不能复活 */
export function replayTombstones(db, dataDir) {
  const f = join(dataDir, 'tombstones.log');
  if (!existsSync(f)) return 0;
  return replayDeletions(db, readJournal(f, false).entries);
}

/** 在打开可写连接之前阻止丢失或挂错数据卷后接管现有日志。 */
function checkStartupDatabase(dbPath, primary, replica) {
  const logsExist = hasBoundJournalFiles(primary, replica);
  if (!existsSync(dbPath)) {
    if (logsExist) throw new Error('在用的家庭库缺失，不能绑定现有独立删除日志');
    return;
  }
  // 错把备份复制到数据卷时，连 schema 迁移也不能改动这份备份。
  const source = new DatabaseSync(dbPath, { readOnly: true });
  try {
    const table = source.prepare("SELECT 1 FROM sqlite_schema WHERE name=? AND type='table'");
    if (table.get('backup_manifest'))
      throw new Error('此库是待恢复的备份，请先校验并重放独立删除日志');
    if (
      logsExist &&
      (!table.get('deletion_journal') || !source.prepare('SELECT id FROM deletion_journal').get())
    )
      throw new Error('现有独立删除日志未绑定到当前家庭库，请先恢复正确的数据卷');
  } finally {
    source.close();
  }
}

/** 启动前校验数据卷和删除水位，恢复文件必须先走显式恢复流程。 */
export async function start(env = process.env) {
  const dataDir = env.DATA_DIR ?? './data';
  mkdirSync(dataDir, { recursive: true });
  const dbPath = join(dataDir, 'kids-typing.db');
  checkStartupDatabase(dbPath, env.DELETION_JOURNAL, env.DELETION_JOURNAL_REPLICA);
  const db = openDb(dbPath);
  let deletionJournal;
  let fixed;
  try {
    if (env.DELETION_JOURNAL) {
      const replica = env.DELETION_JOURNAL_REPLICA;
      const journal = bindJournal(
        db,
        env.DELETION_JOURNAL,
        join(dataDir, 'tombstones.log'),
        replica,
      );
      deletionJournal = { path: env.DELETION_JOURNAL, id: journal.id, replica };
      fixed = replayDeletions(db, journal.entries);
    } else {
      if (env.DELETION_JOURNAL_REPLICA) throw new Error('缺少主删除日志 DELETION_JOURNAL');
      const bound = db
        .prepare("SELECT 1 FROM sqlite_schema WHERE name='deletion_journal' AND type='table'")
        .get();
      if (bound && db.prepare('SELECT 1 FROM deletion_journal').get())
        throw new Error('该业务库需要配置独立删除日志 DELETION_JOURNAL');
      fixed = replayTombstones(db, dataDir);
    }
  } catch (error) {
    db.close();
    throw error;
  }
  if (fixed) console.log(`重放墓碑：清掉 ${fixed} 行`);
  await initAdmin(db, env);
  const origins = env.ALLOW_ORIGINS?.split(',').map((s) => s.trim()) ?? DEFAULT_ORIGINS;
  const dashboard = createDashboardReader(dbPath);
  const app = createApp({
    db,
    dataDir,
    deletionJournal,
    writeDeletion: deletionJournal ? createDeletionWriter(deletionJournal) : undefined,
    release: env.DEPLOY_RELEASE,
    origins,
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
