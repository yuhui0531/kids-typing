// SQLite（node:sqlite，Node 24+）。表结构见 docs/family-design.md 第 2 节。
import { DatabaseSync } from 'node:sqlite';
import { ensureMetricsEpoch, ensurePullGeneration } from '../deploy/sqlite-meta.mjs';
import { installDashboardDays } from './dashboard-days.mjs';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS families (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, account TEXT NOT NULL UNIQUE,
  pw_hash TEXT NOT NULL, pin_hash TEXT, recovery_hash TEXT,
  status TEXT NOT NULL DEFAULT 'active', must_change_pw INTEGER NOT NULL DEFAULT 0,
  temp_until INTEGER, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS families_created ON families(created_at);
CREATE TABLE IF NOT EXISTS logins (
  token_hash TEXT PRIMARY KEY, family_id TEXT NOT NULL, created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL, pin_until INTEGER NOT NULL DEFAULT 0, pin_epoch INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS logins_family ON logins(family_id);
CREATE TABLE IF NOT EXISTS members (
  id TEXT PRIMARY KEY, family_id TEXT NOT NULL, nickname TEXT, avatar TEXT NOT NULL,
  settings_json TEXT NOT NULL, games_json TEXT NOT NULL DEFAULT '{}', badges_json TEXT NOT NULL DEFAULT '{}',
  sound_at INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, joined_at INTEGER NOT NULL,
  edited_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, wear_at INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS members_family ON members(family_id, updated_at);
CREATE INDEX IF NOT EXISTS members_pull ON members(family_id, updated_at, id);
CREATE INDEX IF NOT EXISTS members_joined ON members(joined_at);
CREATE INDEX IF NOT EXISTS members_dashboard ON members(id, family_id, joined_at);
-- 删档确认凭据每个成员最多保留一份，成员移除时级联清理。
CREATE TABLE IF NOT EXISTS member_deletion_tokens (
  member_id TEXT PRIMARY KEY REFERENCES members(id) ON DELETE CASCADE, token TEXT NOT NULL
);
-- 家庭成员的试衣间确认单。通过成员外键一同删除，备份也包含订单回执。
CREATE TABLE IF NOT EXISTS fitting_orders (
  member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  id TEXT NOT NULL, request_json TEXT NOT NULL, status TEXT NOT NULL, spent INTEGER NOT NULL,
  PRIMARY KEY (member_id, id)
);
CREATE TABLE IF NOT EXISTS records (
  member_id TEXT NOT NULL, client_id TEXT NOT NULL, family_id TEXT NOT NULL, ver INTEGER NOT NULL,
  kind TEXT NOT NULL, ref_id TEXT NOT NULL, started_at INTEGER NOT NULL, duration_ms REAL NOT NULL,
  complete INTEGER NOT NULL, target_chars INTEGER NOT NULL, first_try_correct INTEGER NOT NULL,
  extra_errors INTEGER NOT NULL, accuracy REAL NOT NULL, cpm REAL NOT NULL, wpm REAL NOT NULL,
  median_ms REAL, max_combo INTEGER NOT NULL, suspicious INTEGER NOT NULL DEFAULT 0,
  applied INTEGER NOT NULL DEFAULT 0, legacy_key TEXT, received_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (member_id, client_id)
);
-- 旧成员时间索引的前缀保持不变。释放旧索引页供新索引复用，避免长期维护两个索引。
DROP INDEX IF EXISTS records_member_time;
DROP INDEX IF EXISTS records_stats;
CREATE INDEX IF NOT EXISTS records_family_time ON records(family_id, started_at);
CREATE INDEX IF NOT EXISTS records_family_updated ON records(family_id, updated_at);
CREATE INDEX IF NOT EXISTS records_pull ON records(family_id, updated_at, member_id, client_id);
CREATE INDEX IF NOT EXISTS records_member_received ON records(member_id, received_at);
CREATE INDEX IF NOT EXISTS records_suspicious ON records(family_id) WHERE suspicious = 1;
CREATE UNIQUE INDEX IF NOT EXISTS records_legacy ON records(member_id, legacy_key) WHERE legacy_key IS NOT NULL;
CREATE TABLE IF NOT EXISTS record_intervals (
  member_id TEXT NOT NULL, client_id TEXT NOT NULL, start INTEGER NOT NULL, end INTEGER NOT NULL,
  PRIMARY KEY (member_id, client_id, start),
  FOREIGN KEY (member_id, client_id) REFERENCES records(member_id, client_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS record_intervals_member_start ON record_intervals(member_id, start);
CREATE TABLE IF NOT EXISTS family_items (
  id TEXT PRIMARY KEY, family_id TEXT NOT NULL, member_id TEXT NOT NULL, type TEXT NOT NULL,
  json TEXT NOT NULL, ver INTEGER NOT NULL, created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL, deleted INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS family_items_updated ON family_items(family_id, updated_at);
CREATE INDEX IF NOT EXISTS family_items_pull ON family_items(family_id, updated_at, id);
CREATE INDEX IF NOT EXISTS family_items_type ON family_items(family_id, type, deleted);
CREATE INDEX IF NOT EXISTS family_items_member ON family_items(member_id);
CREATE INDEX IF NOT EXISTS family_note_reply ON family_items(family_id, member_id, json_extract(json, '$.replyTo'))
  WHERE type='note';
CREATE INDEX IF NOT EXISTS family_routebook_receipt ON family_items(family_id, member_id, json_extract(json, '$.routeItemId'))
  WHERE type='routebook-receipt' AND deleted=0;
CREATE TABLE IF NOT EXISTS family_pack_versions (
  id TEXT NOT NULL REFERENCES family_items(id) ON DELETE CASCADE, ver INTEGER NOT NULL, json TEXT NOT NULL,
  PRIMARY KEY (id, ver)
);
CREATE INDEX IF NOT EXISTS records_activity_valid ON records(member_id, ref_id, started_at)
  WHERE kind='activity' AND complete=1 AND suspicious=0;
CREATE TABLE IF NOT EXISTS record_keys (
  member_id TEXT NOT NULL, client_id TEXT NOT NULL, per_key_json TEXT NOT NULL,
  PRIMARY KEY (member_id, client_id)
);
CREATE TABLE IF NOT EXISTS progress (
  member_id TEXT NOT NULL, lesson_id TEXT NOT NULL, data_json TEXT NOT NULL, updated_at INTEGER NOT NULL,
  PRIMARY KEY (member_id, lesson_id)
);
CREATE TABLE IF NOT EXISTS key_stats (
  member_id TEXT NOT NULL, key TEXT NOT NULL, stat_json TEXT NOT NULL, updated_at INTEGER NOT NULL,
  PRIMARY KEY (member_id, key)
);
CREATE INDEX IF NOT EXISTS progress_pull ON progress(member_id, updated_at, lesson_id);
CREATE INDEX IF NOT EXISTS key_stats_pull ON key_stats(member_id, updated_at, key);
CREATE TABLE IF NOT EXISTS member_aliases (
  family_id TEXT NOT NULL, old_id TEXT NOT NULL, member_id TEXT NOT NULL,
  PRIMARY KEY (family_id, old_id)
);
CREATE TABLE IF NOT EXISTS legacy_claims (
  code_hash TEXT PRIMARY KEY, family_id TEXT NOT NULL, rev INTEGER NOT NULL,
  claimed_at INTEGER NOT NULL, result_json TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS admins (
  id TEXT PRIMARY KEY, user TEXT NOT NULL UNIQUE, pw_hash TEXT NOT NULL,
  must_change_pw INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS admin_logins (
  token_hash TEXT PRIMARY KEY, admin_id TEXT NOT NULL, expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS deleted_members (
  family_id TEXT NOT NULL, member_id TEXT NOT NULL, deleted_at INTEGER NOT NULL,
  PRIMARY KEY (family_id, member_id)
);
CREATE INDEX IF NOT EXISTS deleted_members_family ON deleted_members(family_id, deleted_at);
CREATE INDEX IF NOT EXISTS deleted_members_pull ON deleted_members(family_id, deleted_at, member_id);
CREATE TABLE IF NOT EXISTS deleted_families (family_id TEXT PRIMARY KEY, deleted_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS limits (
  scope TEXT NOT NULL, key TEXT NOT NULL, fails INTEGER NOT NULL, window_start INTEGER NOT NULL,
  locked_until INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (scope, key)
);
CREATE TABLE IF NOT EXISTS audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, actor_type TEXT NOT NULL,
  actor_id TEXT, action TEXT NOT NULL, target_type TEXT, target_id TEXT, reason TEXT
);
CREATE INDEX IF NOT EXISTS audit_at ON audit(at);
`;

/** 概览与下钻共用业务修订号，业务写入回滚时修订也回滚。 */
function installMetricsRevision(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS metrics_revision (
      singleton INTEGER PRIMARY KEY CHECK(singleton=1), revision INTEGER NOT NULL, epoch TEXT NOT NULL
    );
  `);
  ensureMetricsEpoch(db);
  db.exec(
    'INSERT OR IGNORE INTO metrics_revision (singleton,revision,epoch) VALUES (1,0,lower(hex(randomblob(8))))',
  );
  for (const table of ['families', 'members', 'records', 'progress']) {
    for (const action of ['INSERT', 'UPDATE', 'DELETE']) {
      const update = table === 'families' && action === 'UPDATE';
      // 登录续期、审计和密码轮换不改变统计表。
      const event = update ? 'UPDATE OF name, account, status, created_at' : action;
      db.exec(`
        CREATE TRIGGER IF NOT EXISTS metrics_${table}_${action.toLowerCase()}
        AFTER ${event} ON ${table} BEGIN
          UPDATE metrics_revision SET revision=revision+1 WHERE singleton=1;
        END
      `);
    }
  }
  db.exec(`
    CREATE TABLE IF NOT EXISTS metrics_privacy_revision (
      singleton INTEGER PRIMARY KEY CHECK(singleton=1), revision INTEGER NOT NULL
    );
    INSERT OR IGNORE INTO metrics_privacy_revision VALUES (1, 0);
  `);
  // 仅影响旧资料可见性的修改撤销已固定的概览。新记录和新通关不撤销既有只读快照。
  const protectedChanges = {
    families: ['id', 'name', 'account', 'status', 'created_at'],
    members: ['id', 'family_id', 'nickname', 'avatar', 'created_at', 'joined_at'],
  };
  const revoke = 'UPDATE metrics_privacy_revision SET revision=revision+1 WHERE singleton=1;';
  for (const table of ['families', 'members', 'records', 'progress']) {
    db.exec(`CREATE TRIGGER IF NOT EXISTS metrics_privacy_${table}_delete
      AFTER DELETE ON ${table} BEGIN ${revoke} END`);
    const fields = protectedChanges[table];
    if (fields) {
      const changed = fields.map((key) => `NEW.${key} IS NOT OLD.${key}`).join(' OR ');
      db.exec(`CREATE TRIGGER IF NOT EXISTS metrics_privacy_${table}_update
        AFTER UPDATE OF ${fields.join(', ')} ON ${table} WHEN ${changed} BEGIN ${revoke} END`);
    }
  }
  db.exec(`CREATE TRIGGER IF NOT EXISTS metrics_privacy_records_update
    AFTER UPDATE ON records BEGIN ${revoke} END`);
}

/** 与统计查询在同一个 SQLite 快照中读取。 */
export function metricsRevision(db) {
  return db
    .prepare("SELECT epoch || '.' || revision AS value FROM metrics_revision WHERE singleton=1")
    .get().value;
}

/** 删除、身份修改和恢复世代会改变旧快照的访问资格。by AI.Coding */
export function metricsPrivacyRevision(db) {
  return db
    .prepare(
      `SELECT m.epoch || '.' || p.revision AS value
    FROM metrics_revision m JOIN metrics_privacy_revision p USING(singleton) WHERE m.singleton=1`,
    )
    .get().value;
}

/** 保留成员统计覆盖索引和通用时间索引的原前缀。by AI.Coding */
function installDashboardIndices(db) {
  const metrics = [
    'kind',
    'ref_id',
    'complete',
    'suspicious',
    'target_chars',
    'first_try_correct',
    'wpm',
    'duration_ms',
    'coral',
  ];
  const definitions = [
    ['records_member_metrics', 'member_id', 'started_at'],
    ['records_time', 'started_at'],
  ];
  for (const [index, ...prefix] of definitions) {
    const fields = index === 'records_time' ? prefix : [...prefix, ...metrics];
    const prior = db.prepare(`PRAGMA index_info(${index})`).all();
    if (
      prior.length === fields.length &&
      prior.every(({ name }, position) => name === fields[position])
    )
      continue;
    db.exec(`DROP INDEX IF EXISTS ${index};
      CREATE INDEX ${index} ON records(${fields.join(', ')});`);
  }
}

/** 打开（或新建）数据库；path 为 ':memory:' 时用内存库（测试） */
export function openDb(path) {
  const db = new DatabaseSync(path);
  try {
    db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON;');
    tx(db, () => {
      db.exec(SCHEMA);
      // 已发布水位跨重启保留，旧备份恢复使用新的同步世代。
      ensurePullGeneration(db);
      if (
        !db
          .prepare('PRAGMA table_info(logins)')
          .all()
          .some((c) => c.name === 'pin_epoch')
      )
        db.exec('ALTER TABLE logins ADD COLUMN pin_epoch INTEGER NOT NULL DEFAULT 0');
      const columns = new Set(
        db
          .prepare('PRAGMA table_info(records)')
          .all()
          .map((c) => c.name),
      );
      if (!columns.has('payload_json')) db.exec('ALTER TABLE records ADD COLUMN payload_json TEXT');
      if (!columns.has('postcard_json'))
        db.exec('ALTER TABLE records ADD COLUMN postcard_json TEXT');
      if (!columns.has('score')) db.exec('ALTER TABLE records ADD COLUMN score INTEGER');
      // 升级前已经结算的分数均为 v1；空版本在下载时按 v1 读取。
      if (!columns.has('score_ver')) db.exec('ALTER TABLE records ADD COLUMN score_ver INTEGER');
      if (!columns.has('posture_json')) db.exec('ALTER TABLE records ADD COLUMN posture_json TEXT');
      if (!columns.has('challenge_json'))
        db.exec('ALTER TABLE records ADD COLUMN challenge_json TEXT');
      if (!columns.has('bounty_json')) db.exec('ALTER TABLE records ADD COLUMN bounty_json TEXT');
      if (!columns.has('coral'))
        db.exec('ALTER TABLE records ADD COLUMN coral INTEGER NOT NULL DEFAULT 0');
      if (!columns.has('coral_correct'))
        db.exec('ALTER TABLE records ADD COLUMN coral_correct INTEGER NOT NULL DEFAULT 0');
      installDashboardIndices(db);
      installDashboardDays(db);
      db.exec(`CREATE INDEX IF NOT EXISTS records_postcard_evidence ON records(member_id, started_at)
        WHERE complete=1 AND suspicious=0 AND kind!='activity'
          AND (ref_id='postcard-v1' OR postcard_json IS NOT NULL)`);
      if (
        !db
          .prepare('PRAGMA table_info(members)')
          .all()
          .some((c) => c.name === 'wear_at')
      )
        db.exec('ALTER TABLE members ADD COLUMN wear_at INTEGER NOT NULL DEFAULT 0');
      installMetricsRevision(db);
    });
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

/** 在一个事务里执行 fn；出错回滚并抛出 */
export function tx(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const out = fn();
    db.exec('COMMIT');
    return out;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

/** 同一组日期参数可供多个统计查询共用。 */
export function prepareNamed(db, sql) {
  const statement = db.prepare(sql);
  statement.setAllowUnknownNamedParameters(true);
  return statement;
}
