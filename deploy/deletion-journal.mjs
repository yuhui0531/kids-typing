// 删除日志、独立卷初始化和恢复时墓碑重放。by AI.Coding
import {
  appendFileSync,
  closeSync,
  constants,
  existsSync,
  fsyncSync,
  openSync,
  readFileSync,
  realpathSync,
  renameSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { basename, dirname, join } from 'node:path';

/** 对恢复必需的日志水位计算摘要，检测缺失、截断和误用其他日志。 */
export function journalDigest(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

/** 校验边界、身份与墓碑。只有离线对账可以提取残行前的可证实前缀。 */
export function readJournal(path, requireIdentity = true, inspectTornTail = false) {
  const raw = readFileSync(path);
  const torn = raw.length > 0 && raw.at(-1) !== 10;
  if (torn && !inspectTornTail) throw new Error('删除日志末行不完整');
  const bytes = torn ? raw.subarray(0, raw.lastIndexOf(10) + 1) : raw;
  const lines = bytes.toString('utf8').split('\n').filter(Boolean);
  let id;
  const entries = lines
    .map((line, index) => {
      const entry = JSON.parse(line);
      if (entry?.t === 'journal' && index === 0 && typeof entry.id === 'string' && entry.id) {
        id = entry.id;
        return null;
      }
      if (
        !entry ||
        (entry.t !== 'member' && entry.t !== 'family') ||
        typeof entry.familyId !== 'string' ||
        !entry.familyId ||
        (entry.t === 'member' && (typeof entry.memberId !== 'string' || !entry.memberId)) ||
        !Number.isSafeInteger(entry.at) ||
        entry.at < 0
      )
        throw new Error('删除日志包含无效的墓碑');
      return entry;
    })
    .filter(Boolean);
  if (requireIdentity && !id) throw new Error('删除日志缺少身份记录');
  let sealed;
  if (requireIdentity) {
    const seal = JSON.parse(readFileSync(path + '.head', 'utf8'));
    if (
      seal.id !== id ||
      !Number.isSafeInteger(seal.bytes) ||
      seal.bytes < 1 ||
      seal.bytes > bytes.length
    )
      throw new Error('删除日志缺失已确认的末尾记录');
    if (torn && seal.digest === undefined) throw new Error('残行之前缺少可核对的完整水位');
    if (seal.digest !== undefined && seal.digest !== journalDigest(bytes.subarray(0, seal.bytes)))
      throw new Error('删除日志水位摘要不符');
    sealed = !torn && seal.bytes === bytes.length && seal.digest !== undefined;
  }
  return { id, bytes, entries, sealed, ...(torn && { torn: raw }) };
}

/** 原子替换完成后同步父目录，保证日志和水位的目录项也落盘。 */
function syncDirectory(path) {
  const fd = openSync(dirname(path), 'r');
  try {
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
}

/** 把已落盘的日志长度写入独立卷水位，防止误用较短的完整日志前缀。 */
function sealJournal(path, id, bytes) {
  const temporary = path + '.head-' + randomUUID();
  const seal = { id, bytes: bytes.length, digest: journalDigest(bytes) };
  writeFileSync(temporary, JSON.stringify(seal), { flag: 'wx', mode: 0o600, flush: true });
  renameSync(temporary, path + '.head');
  syncDirectory(path);
}

/** 拒绝同一路径或文件别名，独立副本需由部署环境提供。 */
function checkReplicaPath(primary, replica) {
  if (!replica) throw new Error('缺少独立删除日志副本');
  const canonical = (path) =>
    existsSync(path) ? realpathSync(path) : join(realpathSync(dirname(path)), basename(path));
  if (canonical(primary) === canonical(replica)) throw new Error('主删除日志和副本指向同一文件');
  if (existsSync(primary) && existsSync(replica)) {
    const a = statSync(primary);
    const b = statSync(replica);
    if (a.dev === b.dev && a.ino === b.ino) throw new Error('主删除日志和副本指向同一文件');
  }
}

/** 常规启动、备份和恢复都只使用具有相同身份与完整水位的两份日志。 */
export function readJournalPair(primary, replica) {
  checkReplicaPath(primary, replica);
  if (!existsSync(replica)) throw new Error('缺少独立删除日志副本');
  const a = readJournal(primary);
  const b = readJournal(replica);
  if (a.id !== b.id || !a.bytes.equals(b.bytes) || !a.sealed || !b.sealed)
    throw new Error('主删除日志与独立副本不一致，请停止服务后核对');
  return b;
}

/** 以同卷临时文件发布经核对的当前日志内容，再更新带摘要的水位。 */
function publishJournal(path, journal) {
  const temporary = path + '.' + randomUUID() + '.tmp';
  writeFileSync(temporary, journal.bytes, { flag: 'wx', mode: 0o600, flush: true });
  renameSync(temporary, path);
  sealJournal(path, journal.id, journal.bytes);
}

/** 显式灾备对账，采用同一身份下能证明包含较短副本全部字节的完整日志。 */
export function reconcileJournals(primary, replica) {
  checkReplicaPath(primary, replica);
  const candidate = (path) =>
    existsSync(path) || existsSync(path + '.head') ? readJournal(path, true, true) : null;
  const a = candidate(primary);
  const b = candidate(replica);
  if (!b) throw new Error('缺少权威独立删除日志，无法对账');
  const winner = !b.torn && (!a || a.torn || b.bytes.length > a.bytes.length) ? b : a;
  if (!winner || winner.torn || ((a?.torn || b.torn) && !winner.sealed))
    throw new Error('缺少完整的异机日志，无法修复残行');
  for (const current of [a, b]) {
    // 残行本身也要是完整副本的字节前缀，才能确认没有漏掉不同的删除事件。
    const evidence = current?.torn ?? current?.bytes;
    if (
      current &&
      (current.id !== winner.id || !evidence.equals(winner.bytes.subarray(0, evidence.length)))
    )
      throw new Error('删除日志分叉或身份不同，无法安全对账');
  }
  if (!a?.sealed || a.bytes.length !== winner.bytes.length) publishJournal(primary, winner);
  if (!b?.sealed || b.bytes.length !== winner.bytes.length) publishJournal(replica, winner);
  return readJournalPair(primary, replica);
}

/** 兼容原先只有日志身份的绑定表。 */
export function ensureJournalBindingSchema(db) {
  db.exec(
    'CREATE TABLE IF NOT EXISTS deletion_journal (id TEXT PRIMARY KEY, replica_required INTEGER NOT NULL DEFAULT 0)',
  );
  if (
    !db
      .prepare('PRAGMA table_info(deletion_journal)')
      .all()
      .some(({ name }) => name === 'replica_required')
  )
    db.exec('ALTER TABLE deletion_journal ADD COLUMN replica_required INTEGER NOT NULL DEFAULT 0');
  if (
    !db
      .prepare('PRAGMA table_info(deletion_journal)')
      .all()
      .some(({ name }) => name === 'seed_digest')
  )
    db.exec('ALTER TABLE deletion_journal ADD COLUMN seed_digest TEXT');
}

/** 首次启用的意图先写入业务库。只允许从相同旧日志继续，不能借此修复已投产的缺失副本。 */
export function verifyJournalSeed(binding, legacy, path, replica) {
  const prior = existsSync(legacy) ? readJournal(legacy, false).bytes : Buffer.alloc(0);
  const bytes = Buffer.concat([
    Buffer.from(JSON.stringify({ t: 'journal', id: binding.id }) + '\n'),
    prior,
  ]);
  if (journalDigest(bytes) !== binding.seed_digest)
    throw new Error('首次绑定的旧日志已改变，请核对数据卷');
  for (const file of [path, replica].filter(Boolean)) {
    if (existsSync(file + '.head')) {
      const journal = readJournal(file);
      if (!journal.sealed || !journal.bytes.equals(bytes))
        throw new Error('首次绑定的删除日志不符');
    } else if (existsSync(file) && !readFileSync(file).equals(bytes)) {
      throw new Error('首次绑定的删除日志不符');
    }
  }
  return { id: binding.id, bytes };
}

/** 显式绑定业务库和独立日志。升级时保留同卷的完整历史。 */
export function bindJournal(db, path, legacy, replica) {
  ensureJournalBindingSchema(db);
  let previous = db.prepare('SELECT * FROM deletion_journal').get();
  if (previous?.replica_required && !replica) throw new Error('缺少独立删除日志副本');
  if (replica) checkReplicaPath(path, replica);
  if (!previous && hasBoundJournalFiles(path, replica))
    throw new Error('现有独立删除日志未绑定到当前家庭库，请先恢复正确的数据卷');
  if (!previous) {
    const prior = existsSync(legacy) ? readJournal(legacy, false) : null;
    if (
      !prior &&
      db
        .prepare(
          'SELECT EXISTS(SELECT 1 FROM deleted_families UNION ALL SELECT 1 FROM deleted_members) AS has',
        )
        .get().has
    )
      throw new Error('已有删除记录，缺少可用于迁移的旧日志');
    const id = randomUUID();
    const header = Buffer.from(JSON.stringify({ t: 'journal', id }) + '\n');
    const contents = Buffer.concat([header, prior?.bytes ?? Buffer.alloc(0)]);
    const digest = journalDigest(contents);
    const inserted = db
      .prepare(
        `INSERT INTO deletion_journal (id,replica_required,seed_digest)
      SELECT ?,?,? WHERE NOT EXISTS(SELECT 1 FROM deletion_journal)`,
      )
      .run(id, Number(Boolean(replica)), digest);
    if (!inserted.changes) throw new Error('已有其他进程首次绑定删除日志');
    previous = { id, replica_required: Number(Boolean(replica)), seed_digest: digest };
  }
  if (previous.seed_digest) {
    const seed = verifyJournalSeed(previous, legacy, path, replica);
    for (const file of [path, replica].filter(Boolean)) {
      if (!existsSync(file)) publishJournal(file, seed);
      else if (!existsSync(file + '.head')) sealJournal(file, seed.id, seed.bytes);
    }
  }
  if (!existsSync(path)) throw new Error('已绑定的删除日志缺失');
  const journal = readJournal(path);
  if (journal.id !== previous.id) throw new Error('删除日志与业务库不匹配');
  // 仅首次启用复制时可从当前主日志初始化空副本。已绑定副本缺失走显式对账。
  if (replica && !previous.replica_required && !existsSync(replica + '.head')) {
    if (existsSync(replica)) {
      // 从单卷升级时，原子发布与落水位之间也可能中断。仅接受完全相同的主卷内容。
      if (!journal.sealed || !readFileSync(replica).equals(journal.bytes))
        throw new Error('初始副本和主删除日志不一致');
      sealJournal(replica, journal.id, journal.bytes);
    } else {
      if (!journal.sealed) sealJournal(path, journal.id, journal.bytes);
      publishJournal(replica, journal);
    }
  }
  const verified = replica ? readJournalPair(path, replica) : journal;
  if (previous.seed_digest || (replica && !previous.replica_required))
    db.prepare('UPDATE deletion_journal SET seed_digest=NULL,replica_required=? WHERE id=?').run(
      Number(Boolean(replica)),
      verified.id,
    );
  return verified;
}

/** 独立日志任一侧有文件或水位时，启动不得把它当成全新部署。 */
export function hasBoundJournalFiles(primary, replica) {
  return [primary, replica].some(
    (path) => path && (existsSync(path) || existsSync(path + '.head')),
  );
}

/** 数据库事务前先写并落盘，恢复时重放已记录的删除意图。 */
export function appendTombstone(path, entry, journalId, replica) {
  const line = JSON.stringify(entry) + '\n';
  if (!journalId) {
    appendFileSync(path, line, { flush: true, mode: 0o600 });
    return;
  }
  const before = replica ? readJournalPair(path, replica) : readJournal(path);
  if (before.id !== journalId) throw new Error('删除日志与业务库不匹配');
  const after = Buffer.concat([before.bytes, Buffer.from(line)]);
  // 只有主副本均落盘，调用方才会提交 SQLite 删除事务。
  try {
    for (const destination of replica ? [replica, path] : [path]) {
      const fd = openSync(destination, constants.O_APPEND | constants.O_WRONLY);
      try {
        appendFileSync(fd, line);
        fsyncSync(fd);
      } finally {
        closeSync(fd);
      }
      sealJournal(destination, journalId, after);
    }
  } catch (error) {
    // 任一落盘失败都可能是在上一份日志已经持久化之后。
    error.deletionMayHaveStarted = true;
    throw error;
  }
}

/** 删除兼容旧库的关联数据，成员的试衣间回执由外键级联回收。 */
export function replayDeletions(db, entries) {
  const tables = ['records', 'record_keys', 'progress', 'key_stats', 'family_items'];
  let cleaned = 0;
  const purgeMember = (id) => {
    for (const table of tables)
      cleaned += Number(db.prepare(`DELETE FROM ${table} WHERE member_id=?`).run(id).changes);
    cleaned += Number(db.prepare('DELETE FROM members WHERE id=?').run(id).changes);
  };
  db.exec('BEGIN IMMEDIATE');
  try {
    for (const entry of entries) {
      if (entry.t === 'member') {
        purgeMember(entry.memberId);
        const active = db.prepare('SELECT 1 FROM families WHERE id=?').get(entry.familyId);
        if (active)
          db.prepare('INSERT OR IGNORE INTO deleted_members VALUES (?,?,?)').run(
            entry.familyId,
            entry.memberId,
            entry.at,
          );
      } else {
        const members = db.prepare('SELECT id FROM members WHERE family_id=?').all(entry.familyId);
        for (const { id } of members) purgeMember(id);
        for (const table of ['family_items', 'deleted_members', 'member_aliases', 'legacy_claims'])
          db.prepare(`DELETE FROM ${table} WHERE family_id=?`).run(entry.familyId);
        cleaned += Number(
          db.prepare('DELETE FROM families WHERE id=?').run(entry.familyId).changes,
        );
        db.prepare('INSERT OR IGNORE INTO deleted_families VALUES (?,?)').run(
          entry.familyId,
          entry.at,
        );
      }
    }
    db.exec('COMMIT');
    return cleaned;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
