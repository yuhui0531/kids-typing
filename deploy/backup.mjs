// SQLite 一致性备份及异卷恢复。运行参数见 docs/family-deploy.md。by AI.Coding
import { DatabaseSync } from 'node:sqlite';
import {
  closeSync,
  constants,
  copyFileSync,
  fsyncSync,
  linkSync,
  lstatSync,
  mkdirSync,
  openSync,
  readSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
} from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { basename, dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import {
  ensureJournalBindingSchema,
  journalDigest,
  readJournal,
  readJournalPair,
  reconcileJournals,
  replayDeletions,
  verifyJournalSeed,
} from './deletion-journal.mjs';
import { ensureMetricsEpoch, ensurePullGeneration } from './sqlite-meta.mjs';

const required = [
  'families',
  'members',
  'records',
  'deleted_members',
  'deleted_families',
  'deletion_journal',
  'metrics_revision',
];

/** 也识别断开的符号链接，防止误把残留路径视为空位。 */
function pathExists(path) {
  try {
    lstatSync(path);
    return true;
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}

/** 核对将要接手的库和两处日志，生产切换停服之前只读执行。 */
export function preflightDatabase(source, primary, replica, requireExisting = false) {
  const primaryExists = pathExists(primary) || pathExists(primary + '.head');
  const replicaExists = pathExists(replica) || pathExists(replica + '.head');
  if (!pathExists(source)) {
    if (requireExisting || primaryExists || replicaExists) throw new Error('在用的家庭库缺失');
    return { mode: 'initial' };
  }
  const db = new DatabaseSync(source, { readOnly: true });
  try {
    db.exec('PRAGMA busy_timeout=3000');
    const table = db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?");
    if (table.get('backup_manifest')) throw new Error('现役位置是原始备份，须先重放删除日志');
    if (!table.get('families') || !table.get('members'))
      throw new Error('现役数据库缺少家庭业务表');
    const binding = table.get('deletion_journal')
      ? db.prepare('SELECT * FROM deletion_journal').get()
      : null;
    if (binding?.seed_digest) {
      const seed = verifyJournalSeed(
        binding,
        join(dirname(source), 'tombstones.log'),
        primary,
        replica,
      );
      return { mode: 'resume-initial', bytes: seed.bytes.length };
    }
    if (binding && !binding.replica_required && replicaExists && !pathExists(replica + '.head')) {
      const journal = readJournal(primary);
      if (
        journal.id !== binding.id ||
        !journal.sealed ||
        !readJournal(replica, false).bytes.equals(journal.bytes)
      )
        throw new Error('初始副本和主删除日志不一致');
      return { mode: 'seed-replica', bytes: journal.bytes.length };
    }
    if (binding?.replica_required || replicaExists) {
      const journal = readJournalPair(primary, replica);
      if (!binding || binding.id !== journal.id) throw new Error('主副日志未绑定到当前家庭库');
      return { mode: 'paired', bytes: journal.bytes.length };
    }
    if (primaryExists) {
      const journal = readJournal(primary);
      if (!binding || binding.id !== journal.id) throw new Error('主删除日志与当前家庭库不匹配');
      return { mode: 'seed-replica', bytes: journal.bytes.length };
    }
    if (binding) throw new Error('已绑定的主删除日志缺失');
    const legacy = join(dirname(source), 'tombstones.log');
    if (pathExists(legacy)) readJournal(legacy, false);
    else if (
      ['deleted_families', 'deleted_members'].some(
        (name) => table.get(name) && db.prepare(`SELECT 1 FROM ${name} LIMIT 1`).get(),
      )
    )
      throw new Error('已有删除记录，缺少可用于迁移的旧日志');
    return { mode: 'initial' };
  } finally {
    db.close();
  }
}

/** 拒绝空库、旧协议库或错误路径，源库始终以只读方式打开。 */
function checkSchema(db) {
  const table = db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?");
  if (required.some((name) => !table.get(name)))
    throw new Error('数据库缺少家庭业务表或删除日志绑定');
}

/** 校验成品完整性并同步文件，只有成功才发布。 */
function checkIntegrity(db) {
  const rows = db.prepare('PRAGMA integrity_check').all();
  if (rows.length !== 1 || Object.values(rows[0])[0] !== 'ok')
    throw new Error('SQLite 完整性检查失败');
}

/** 原子发布之前落盘成品，再落盘父目录中的新文件名。 */
function flush(path) {
  const fd = openSync(path, 'r');
  try {
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
}

/** 逐块核对异机副本，避免把大库载入进程内存。 */
function fileDigest(path) {
  const fd = openSync(path, 'r');
  const data = Buffer.alloc(64 * 1024);
  const hash = createHash('sha256');
  try {
    let size;
    while ((size = readSync(fd, data)) > 0) hash.update(data.subarray(0, size));
    return hash.digest('hex');
  } finally {
    closeSync(fd);
  }
}

/** 异机文件只有与已校验成品逐字节一致时才替换当天副本。 */
function mirrorBackup(source, target) {
  const temporary = join(dirname(target), `.${basename(target)}-${randomUUID()}.tmp`);
  try {
    copyFileSync(source, temporary, constants.COPYFILE_EXCL);
    if (fileDigest(source) !== fileDigest(temporary)) throw new Error('异机备份复制校验失败');
    flush(temporary);
    renameSync(temporary, target);
    flush(dirname(target));
  } finally {
    rmSync(temporary, { force: true });
  }
}

/** 临时文件与目标同卷，验证前保持现有备份可读。 */
function stage(source, out, modify, publish, validate = checkSchema) {
  if (resolve(source) === resolve(out)) throw new Error('源库与目标不能相同');
  const temporary = join(dirname(out), `.${basename(out)}-${randomUUID()}.tmp`);
  try {
    const conn = new DatabaseSync(source, { readOnly: true });
    try {
      validate(conn);
      conn.exec('PRAGMA busy_timeout=5000');
      conn.prepare('VACUUM INTO ?').run(temporary);
    } finally {
      conn.close();
    }
    const db = new DatabaseSync(temporary);
    try {
      db.exec('PRAGMA journal_mode=DELETE; PRAGMA foreign_keys=ON');
      validate(db);
      modify(db, temporary);
      checkIntegrity(db);
    } finally {
      db.close();
    }
    flush(temporary);
    publish(temporary, out);
    flush(dirname(out));
  } finally {
    rmSync(temporary, { force: true });
  }
}

/** 停机前另存 SQLite 和对应日志，独立于每日备份的命名和清理。 */
function preupgradeBackup(source, target, primary, replica, mirror) {
  if (
    realpathSync(target) === realpathSync(mirror) ||
    [target, mirror].some((dir) => readdirSync(dir).length)
  )
    throw new Error('升级前快照需要两个独立的空目录');
  // 部署脚本刚建好发布目录，先让目录项落盘，再在其中发布备份。
  for (const dir of [target, mirror]) {
    flush(dirname(dirname(dir)));
    flush(dirname(dir));
  }
  const { mode } = preflightDatabase(source, primary, replica, true);
  if (mode === 'paired') {
    return { mode, database: backupDatabase(source, target, primary, replica, Date.now(), mirror) };
  }
  // 旧版或首次绑定未完成时，保留旧磁盘布局，不伪造绑定清单。
  const layout = (root) => {
    for (const name of ['db', 'journal', 'journal-replica']) {
      mkdirSync(join(root, name), { mode: 0o700 });
      flush(root);
    }
    return {
      database: join(root, 'db', 'kids-typing.db'),
      legacy: join(root, 'db', 'tombstones.log'),
      primary: join(root, 'journal', 'tombstones.log'),
      replica: join(root, 'journal-replica', 'tombstones.log'),
    };
  };
  const local = layout(target);
  const copy = layout(mirror);
  const logs = [
    ['legacy', join(dirname(source), 'tombstones.log')],
    ['primary', primary],
    ['replica', replica],
  ];
  stage(
    source,
    local.database,
    (_db, snapshot) => {
      // SQLite 快照建立后再取日志，覆盖正在提交的旧版删除意图。
      for (const [name, log] of logs) {
        for (const suffix of ['', '.head']) {
          if (!pathExists(log + suffix)) continue;
          const destination = local[name] + suffix;
          copyFileSync(log + suffix, destination, constants.COPYFILE_EXCL);
          flush(destination);
          flush(dirname(destination));
        }
      }
      if (preflightDatabase(snapshot, local.primary, local.replica, true).mode !== mode)
        throw new Error('升级前快照的删除日志状态已改变，请核对后重新部署');
    },
    (temporary, destination) => {
      for (const [name] of logs) {
        for (const suffix of ['', '.head']) {
          if (pathExists(local[name] + suffix))
            mirrorBackup(local[name] + suffix, copy[name] + suffix);
        }
      }
      mirrorBackup(temporary, copy.database);
      renameSync(temporary, destination);
    },
    (db) => {
      const table = db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?");
      if (!table.get('families') || !table.get('members') || !table.get('records'))
        throw new Error('升级前快照缺少家庭业务表');
    },
  );
  return { mode, database: local.database };
}

/** 备份文件内保存删除日志的覆盖位置和摘要，避免数据库和清单独立替换。 */
export function backupDatabase(source, dir, journalPath, replicaPath, now = Date.now(), mirrorDir) {
  if (mirrorDir && realpathSync(dir) === realpathSync(mirrorDir))
    throw new Error('本机和异机备份目录须不同');
  // 锁随 SQLite 连接释放，崩溃时不会留下挡住后续任务的陈旧锁标记。
  const lock = new DatabaseSync(join(dir, '.backup-lock.sqlite'));
  try {
    lock.exec('PRAGMA busy_timeout=0');
    try {
      lock.exec('BEGIN IMMEDIATE');
    } catch (error) {
      if (
        error.errcode === 5 ||
        error.errcode === 6 ||
        /database (is )?(locked|busy)/i.test(error.message)
      )
        throw new Error('备份正在运行，请等待现有任务结束', { cause: error });
      throw error;
    }
    return backupUnderLock(source, dir, journalPath, replicaPath, now, mirrorDir);
  } finally {
    lock.close();
  }
}

/** 只允许持锁的任务替换成功件和执行保留期。 */
function backupUnderLock(source, dir, journalPath, replicaPath, now, mirrorDir) {
  const out = join(dir, `kids-typing-${new Date(now).toISOString().slice(0, 10)}.db`);
  stage(
    source,
    out,
    (db) => {
      const journal = readJournalPair(journalPath, replicaPath);
      const binding = db.prepare('SELECT * FROM deletion_journal').get();
      if (binding?.seed_digest || binding?.id !== journal.id)
        throw new Error('备份源库与删除日志不匹配');
      db.exec(
        'CREATE TABLE backup_manifest (at INTEGER NOT NULL, journal_id TEXT NOT NULL, bytes INTEGER NOT NULL, digest TEXT NOT NULL)',
      );
      db.prepare('INSERT INTO backup_manifest VALUES (?,?,?,?)').run(
        now,
        journal.id,
        journal.bytes.length,
        journalDigest(journal.bytes),
      );
    },
    (temporary, destination) => {
      if (mirrorDir) mirrorBackup(temporary, join(mirrorDir, basename(destination)));
      renameSync(temporary, destination);
    },
  );
  const old = now - 14 * 86400000;
  for (const folder of mirrorDir ? [dir, mirrorDir] : [dir]) {
    for (const name of readdirSync(folder)) {
      const file = join(folder, name);
      if (
        name !== basename(out) &&
        /^kids-typing-\d{4}-\d{2}-\d{2}\.db$/.test(name) &&
        statSync(file).mtimeMs < old
      )
        rmSync(file);
    }
  }
  return out;
}

/** 拒绝复用现有库、未清理的 WAL 或旧事务日志。 */
function checkRestoreTarget(path) {
  if (['', '-wal', '-shm', '-journal'].some((suffix) => pathExists(path + suffix)))
    throw new Error('恢复目标库或其日志已存在，请改用空目录中的新文件');
}

/** 先校验最新独立日志，再重放全部墓碑。目标必须是新文件。 */
export function restoreDatabase(backup, out, journalPath, replicaPath) {
  checkRestoreTarget(out);
  stage(
    backup,
    out,
    (db) => {
      const journal = readJournalPair(journalPath, replicaPath);
      const rows = db.prepare('SELECT at, journal_id, bytes, digest FROM backup_manifest').all();
      const manifest = rows[0];
      if (
        rows.length !== 1 ||
        db.prepare('SELECT id FROM deletion_journal').get()?.id !== journal.id ||
        manifest.journal_id !== journal.id ||
        !Number.isSafeInteger(manifest.at) ||
        manifest.at < 0 ||
        !Number.isSafeInteger(manifest.bytes) ||
        manifest.bytes < 1 ||
        manifest.bytes > journal.bytes.length ||
        journal.bytes[manifest.bytes - 1] !== 10 ||
        journalDigest(journal.bytes.subarray(0, manifest.bytes)) !== manifest.digest
      )
        throw new Error('恢复缺少能覆盖此备份的原始删除日志');
      replayDeletions(db, journal.entries);
      // 备份后的注销、改密和撤权不会出现在旧快照中。还原不能再次授予这些会话权限。
      db.exec('DELETE FROM logins; DELETE FROM admin_logins');
      if (
        db
          .prepare(
            "SELECT 1 FROM sqlite_schema WHERE type='table' AND name='member_deletion_tokens'",
          )
          .get()
      )
        db.exec('DELETE FROM member_deletion_tokens');
      // 只有校验并重放成功后，恢复库才允许服务启动。
      ensureMetricsEpoch(db);
      ensureJournalBindingSchema(db);
      ensurePullGeneration(db);
      // 墓碑或备份可能来自更晚的时钟。先抬高下载水位，再发布新的同步世代。
      const original =
        db.prepare('SELECT cursor FROM pull_watermark WHERE singleton=1').get()?.cursor ?? 0;
      const floor = journal.entries.reduce(
        (max, entry) => Math.max(max, entry.at),
        Math.max(Date.now(), manifest.at, original),
      );
      db.prepare(
        `INSERT INTO pull_watermark (singleton,cursor,generation) VALUES (1,?,?)
        ON CONFLICT(singleton) DO UPDATE SET cursor=excluded.cursor,generation=excluded.generation`,
      ).run(floor, randomUUID());
      db.exec(
        'UPDATE metrics_revision SET epoch=lower(hex(randomblob(8))); UPDATE deletion_journal SET replica_required=1; DROP TABLE backup_manifest',
      );
    },
    (temporary, target) => {
      checkRestoreTarget(target);
      linkSync(temporary, target);
    },
  );
  return out;
}

/** 提供部署前的只读探测和正常的备份、恢复命令。 */
function runCommand([mode, ...args]) {
  if (mode === 'backup' && (args.length === 4 || args.length === 5)) {
    const [source, target, journal, replica, mirror] = args;
    return backupDatabase(source, target, journal, replica, Date.now(), mirror);
  } else if (mode === 'preupgrade' && args.length === 5) {
    return preupgradeBackup(...args);
  } else if (mode === 'restore' && args.length === 4) {
    return restoreDatabase(...args);
  } else if (
    mode === 'preflight' &&
    (args.length === 3 || (args.length === 4 && args[3] === 'live'))
  ) {
    const [source, journal, replica, live] = args;
    return preflightDatabase(source, journal, replica, live === 'live');
  } else if (args.length === 2 && ['verify', 'reconcile'].includes(mode)) {
    const journal = (mode === 'verify' ? readJournalPair : reconcileJournals)(...args);
    return {
      id: journal.id,
      bytes: journal.bytes.length,
      sha256: journalDigest(journal.bytes),
    };
  } else {
    throw new Error(
      '用法：node backup.mjs backup <源库> <备份目录> <主删除日志> <独立副本> [镜像备份目录]，preupgrade <源库> <独立目录> <主删除日志> <独立副本> <镜像目录>，restore <备份> <目标库> <主删除日志> <独立副本>，preflight <源库> <主删除日志> <独立副本> [live]，或 verify|reconcile <主删除日志> <独立副本>',
    );
  }
}

/** 文件系统停顿时有界等待，超时不宣称备份、删除日志或恢复已经成功。 */
export function runOperationalCommand(args, maxWaitMs) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), {
      workerData: { task: 'kids-disaster-command', args },
    });
    const timer = setTimeout(() => {
      reject(new Error(`${args[0]} 等待超时，请核对仍在执行的磁盘操作及最终文件`));
    }, maxWaitMs);
    const failed = (error) => {
      clearTimeout(timer);
      reject(error);
    };
    worker.once('message', ({ value, error }) => {
      clearTimeout(timer);
      if (error) reject(new Error(error));
      else resolve(value);
    });
    worker.once('error', failed);
    worker.once('exit', () => failed(new Error('灾备工作线程提前退出')));
    worker.unref();
  });
}

if (workerData?.task === 'kids-disaster-command' && parentPort) {
  try {
    parentPort.postMessage({ value: runCommand(workerData.args) });
  } catch (error) {
    parentPort.postMessage({ error: error.message });
  }
} else if (
  isMainThread &&
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  const args = process.argv.slice(2);
  const mode = args[0];
  const configured = Number(process.env.KIDS_TYPING_DISASTER_WAIT_MS);
  const defaultWaitMs = mode === 'preflight' || mode === 'verify' ? 30000 : 15 * 60000;
  const waitMs =
    Number.isSafeInteger(configured) && configured > 0 && configured <= 2147483647
      ? configured
      : defaultWaitMs;
  try {
    console.log(mode, await runOperationalCommand(args, waitMs));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
