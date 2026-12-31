// 隔离文件库和独立卷的备份、恢复验收。by AI.Coding
import {
  mkdtempSync,
  readFileSync,
  appendFileSync,
  existsSync,
  rmSync,
  mkdirSync,
  writeFileSync,
  readdirSync,
  constants,
  closeSync,
  openSync,
  writeSync,
} from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { expect, it, vi } from 'vitest';
import { openDb } from './db.mjs';
import { start } from './main.mjs';
import { appendTombstone, bindJournal, reconcileJournals } from '../deploy/deletion-journal.mjs';
import {
  backupDatabase,
  preflightDatabase,
  restoreDatabase,
  runOperationalCommand,
} from '../deploy/backup.mjs';

const fault = vi.hoisted(() => ({ mirror: '', publish: '' }));
vi.mock('node:fs', async (load) => {
  const fs = await load();
  return {
    ...fs,
    copyFileSync(source, target, ...args) {
      if (fault.mirror && target.startsWith(fault.mirror + '/')) {
        fs.writeFileSync(target, '尚未复制完');
        throw Object.assign(new Error('注入异机 ENOSPC'), { code: 'ENOSPC' });
      }
      return fs.copyFileSync(source, target, ...args);
    },
    renameSync(source, target) {
      if (target === fault.publish) throw new Error('注入本地发布失败');
      return fs.renameSync(source, target);
    },
  };
});

it.each([false, true])(
  '服务直启拒绝把旧独立日志接入缺失或空的数据卷（空文件 %s）',
  async (empty) => {
    const root = mkdtempSync(join(tmpdir(), 'kt-start-safety-'));
    const original = join(root, 'original.db');
    const primary = join(root, 'primary.log');
    const replica = join(root, 'replica.log');
    const active = join(root, 'kids-typing.db');
    const db = openDb(original);
    try {
      const { id } = bindJournal(db, primary, join(root, 'legacy.log'), replica);
      appendTombstone(primary, { t: 'family', familyId: 'previous', at: 10 }, id, replica);
      const prior = readFileSync(primary);
      if (empty) writeFileSync(active, '');
      await expect(
        start({
          DATA_DIR: root,
          PORT: '0',
          DELETION_JOURNAL: primary,
          DELETION_JOURNAL_REPLICA: replica,
        }),
      ).rejects.toThrow(empty ? '未绑定到当前家庭库' : '在用的家庭库缺失');
      expect(existsSync(active)).toBe(empty);
      if (empty) expect(readFileSync(active)).toHaveLength(0);
      expect(readFileSync(primary)).toEqual(prior);
    } finally {
      db.close();
      rmSync(root, { recursive: true, force: true });
    }
  },
);

it('首次绑定在异机发布前中断只能用原库、原日志续装，投产后不允许自动重建副本', () => {
  const root = mkdtempSync(join(tmpdir(), 'kt-seed-retry-'));
  const source = join(root, 'active.db');
  const primary = join(root, 'primary');
  const replica = join(root, 'replica');
  const legacy = join(root, 'tombstones.log');
  const db = openDb(source);
  try {
    fault.publish = replica;
    expect(() => bindJournal(db, primary, legacy, replica)).toThrow('注入本地发布失败');
    fault.publish = undefined;
    const bytes = readFileSync(primary);
    expect(preflightDatabase(source, primary, replica, true).mode).toBe('resume-initial');
    writeFileSync(legacy, JSON.stringify({ t: 'family', familyId: 'missing', at: 1 }) + '\n');
    expect(() => bindJournal(db, primary, legacy, replica)).toThrow('旧日志已改变');
    writeFileSync(legacy, '');
    bindJournal(db, primary, legacy, replica);
    expect(readFileSync(primary)).toEqual(bytes);
    expect(readFileSync(replica)).toEqual(bytes);
    expect(preflightDatabase(source, primary, replica, true).mode).toBe('paired');
    expect(() => bindJournal(db, primary, legacy, join(root, 'other'))).toThrow(
      '缺少独立删除日志副本',
    );
  } finally {
    fault.publish = undefined;
    db.close();
    rmSync(root, { recursive: true, force: true });
  }
});

it('旧单卷启动首次副本时若未写完水位，仅核验完全相同的内容才可补齐', () => {
  const root = mkdtempSync(join(tmpdir(), 'kt-seed-legacy-'));
  const source = join(root, 'active.db');
  const primary = join(root, 'primary');
  const replica = join(root, 'replica');
  const legacy = join(root, 'tombstones.log');
  const db = openDb(source);
  try {
    bindJournal(db, primary, legacy);
    writeFileSync(replica, JSON.stringify({ t: 'journal', id: 'foreign' }) + '\n');
    expect(() => preflightDatabase(source, primary, replica, true)).toThrow('初始副本');
    expect(() => bindJournal(db, primary, legacy, replica)).toThrow('初始副本');
    writeFileSync(replica, readFileSync(primary));
    expect(preflightDatabase(source, primary, replica, true).mode).toBe('seed-replica');
    bindJournal(db, primary, legacy, replica);
    expect(preflightDatabase(source, primary, replica, true).mode).toBe('paired');
  } finally {
    db.close();
    rmSync(root, { recursive: true, force: true });
  }
});

it('同日失败保留成功备份，异卷恢复应用晚到的删除并验证日志尾部', () => {
  const root = mkdtempSync(join(tmpdir(), 'kt-backup-'));
  const journal = join(root, 'journal', 'tombstones.log');
  const replica = join(root, 'replica', 'tombstones.log');
  const backups = join(root, 'backups');
  const mirror = join(root, 'replica', 'backups');
  const active = join(root, 'active.db');
  mkdirSync(join(root, 'journal'));
  mkdirSync(join(root, 'replica'));
  mkdirSync(mirror);
  mkdirSync(backups);
  const db = openDb(active);
  try {
    const { id } = bindJournal(db, journal, join(root, 'legacy.log'), replica);
    const family = db.prepare(
      "INSERT INTO families (id, account, name, pw_hash, created_at, updated_at) VALUES (?, ?, 'test', 'unused', 1, 1)",
    );
    family.run('delete', 'delete');
    family.run('keep', 'keep');
    db.prepare(
      "INSERT INTO members (id, family_id, avatar, settings_json, created_at, joined_at, edited_at, updated_at) VALUES ('child', 'delete', 'bear', '{}', 1, 1, 1, 1)",
    ).run();
    db.prepare("INSERT INTO fitting_orders VALUES ('child', 'order', '{}', 'accepted', 30)").run();
    const at = Date.UTC(2026, 11, 31);
    const snapshot = backupDatabase(active, backups, journal, replica, at, mirror);
    const original = readFileSync(snapshot);
    expect(readFileSync(join(mirror, 'kids-typing-2026-12-31.db')).equals(original)).toBe(true);
    const missing = join(root, 'not-found.db');
    expect(() => backupDatabase(missing, backups, journal, replica, at)).toThrow();
    expect(existsSync(missing)).toBe(false);
    expect(() => backupDatabase(active, backups, missing, replica, at)).toThrow();
    expect(() =>
      backupDatabase(active, backups, journal, replica, at, join(root, 'unmounted')),
    ).toThrow();
    expect(readFileSync(snapshot).equals(original)).toBe(true);
    // 删除发生在旧快照之后。异卷恢复必须读最新独立日志。
    appendTombstone(journal, { t: 'family', familyId: 'delete', at: 2 }, id, replica);
    const out = join(root, 'restored.db');
    restoreDatabase(snapshot, out, journal, replica);
    const restored = new DatabaseSync(out, { readOnly: true });
    try {
      expect(
        restored
          .prepare('SELECT id FROM families')
          .all()
          .map((row) => row.id),
      ).toEqual(['keep']);
      expect(restored.prepare('SELECT * FROM fitting_orders').all()).toEqual([]);
      expect(
        restored.prepare("SELECT 1 FROM sqlite_schema WHERE name='backup_manifest'").get(),
      ).toBeUndefined();
    } finally {
      restored.close();
    }
    expect(() => restoreDatabase(snapshot, out, journal, replica)).toThrow();
    appendFileSync(journal, '{"t":');
    const failed = join(root, 'failed.db');
    expect(() => restoreDatabase(snapshot, failed, journal, replica)).toThrow('删除日志末行不完整');
    expect(existsSync(failed)).toBe(false);
    expect(readFileSync(snapshot).equals(original)).toBe(true);
  } finally {
    db.close();
    rmSync(root, { recursive: true, force: true });
  }
});

it('异机满盘与本机发布失败都保留成功件，同日并发备份不会覆盖较新结果', () => {
  const root = mkdtempSync(join(tmpdir(), 'kt-backup-fault-'));
  const journal = join(root, 'main.log');
  const replica = join(root, 'offsite', 'replica.log');
  const mirror = join(root, 'offsite', 'copies');
  const dir = join(root, 'backups');
  for (const folder of [join(root, 'offsite'), mirror, dir]) mkdirSync(folder);
  const active = join(root, 'active.db');
  const db = openDb(active);
  const at = Date.UTC(2026, 11, 31);
  try {
    bindJournal(db, journal, join(root, 'legacy.log'), replica);
    const run = (when = at) => backupDatabase(active, dir, journal, replica, when, mirror);
    const current = run();
    const offsite = join(mirror, 'kids-typing-2026-12-31.db');
    const original = readFileSync(current);
    db.exec(
      "INSERT INTO families (id,account,name,pw_hash,created_at,updated_at) VALUES ('new','new','test','test',1,1)",
    );
    fault.mirror = mirror;
    expect(() => run(at + 1)).toThrow('注入异机 ENOSPC');
    expect(readFileSync(current).equals(original)).toBe(true);
    expect(readFileSync(offsite).equals(original)).toBe(true);
    expect(readdirSync(mirror)).toEqual(['kids-typing-2026-12-31.db']);
    fault.mirror = '';

    const holder = new DatabaseSync(join(dir, '.backup-lock.sqlite'));
    try {
      holder.exec('BEGIN IMMEDIATE');
      expect(() => run(at + 2)).toThrow('备份正在运行');
      expect(readFileSync(current).equals(original)).toBe(true);
    } finally {
      holder.close();
    }
    const killed = spawnSync(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        `import { DatabaseSync } from 'node:sqlite';
      const held = new DatabaseSync(process.argv[1]);
      held.exec('BEGIN IMMEDIATE');
      process.kill(process.pid, 'SIGKILL');`,
        join(dir, '.backup-lock.sqlite'),
      ],
      { timeout: 5000 },
    );
    expect(killed.signal).toBe('SIGKILL');

    fault.publish = current;
    expect(() => run(at + 3)).toThrow('注入本地发布失败');
    expect(readFileSync(current).equals(original)).toBe(true);
    const mirrorDb = new DatabaseSync(offsite, { readOnly: true });
    try {
      expect(mirrorDb.prepare('SELECT id FROM families').get()?.id).toBe('new');
    } finally {
      mirrorDb.close();
    }
    fault.publish = '';
    run(at + 4);
    expect(readFileSync(current).equals(readFileSync(offsite))).toBe(true);
  } finally {
    fault.mirror = '';
    fault.publish = '';
    db.close();
    rmSync(root, { recursive: true, force: true });
  }
});

it('部署前识别已绑定但丢失的副本和现役库，恢复拒绝遗留 SQLite 日志', () => {
  const root = mkdtempSync(join(tmpdir(), 'kt-restore-preflight-'));
  const primary = join(root, 'primary.log');
  const replica = join(root, 'replica.log');
  const active = join(root, 'active.db');
  const db = openDb(active);
  try {
    bindJournal(db, primary, join(root, 'tombstones.log'), replica);
    expect(preflightDatabase(active, primary, replica, true).mode).toBe('paired');
    expect(() => preflightDatabase(active, primary, join(root, 'lost.log'), true)).toThrow(
      '缺少独立删除日志副本',
    );
    expect(() => preflightDatabase(join(root, 'missing.db'), primary, replica, true)).toThrow(
      '在用的家庭库缺失',
    );
    const snapshot = backupDatabase(active, root, primary, replica);
    const dest = join(root, 'restore.db');
    writeFileSync(dest + '-wal', '上次恢复遗留文件');
    expect(() => restoreDatabase(snapshot, dest, primary, replica)).toThrow('目标库或其日志已存在');
    expect(existsSync(dest)).toBe(false);
    expect(readFileSync(dest + '-wal', 'utf8')).toBe('上次恢复遗留文件');
    const invalid = join(root, 'invalid-manifest.db');
    writeFileSync(invalid, readFileSync(snapshot));
    const altered = new DatabaseSync(invalid);
    try {
      altered.exec("UPDATE deletion_journal SET id='另一个库'");
    } finally {
      altered.close();
    }
    const blocked = join(root, 'blocked.db');
    expect(() => restoreDatabase(invalid, blocked, primary, replica)).toThrow(
      '缺少能覆盖此备份的原始删除日志',
    );
    expect(existsSync(blocked)).toBe(false);
  } finally {
    db.close();
    rmSync(root, { recursive: true, force: true });
  }
});

it('异机文件一直未返回时部署预检可有界失败', async () => {
  const root = mkdtempSync(join(tmpdir(), 'kt-deadline-'));
  const primary = join(root, 'primary.log');
  const replica = join(root, 'replica.log');
  const slow = join(root, 'slow.log');
  const db = openDb(':memory:');
  let pipe;
  try {
    bindJournal(db, primary, join(root, 'legacy.log'), replica);
    execFileSync('mkfifo', [slow]);
    // 同时打开读写端，让 Worker 打开文件后阻塞在读操作，测试进程可以可靠放行。
    pipe = openSync(slow, constants.O_RDWR | constants.O_NONBLOCK);
    await expect(runOperationalCommand(['verify', slow, replica], 200)).rejects.toThrow(
      'verify 等待超时',
    );
    writeSync(pipe, Buffer.from('release'));
    closeSync(pipe);
    pipe = undefined;
    await expect(runOperationalCommand(['verify', primary, replica], 2000)).resolves.toMatchObject({
      bytes: expect.any(Number),
    });
  } finally {
    if (pipe !== undefined) closeSync(pipe);
    db.close();
    rmSync(root, { recursive: true, force: true });
  }
});

it.each([false, true])('升级前快照可由镜像恢复（已绑定双份日志：%s）', async (paired) => {
  const root = mkdtempSync(join(tmpdir(), 'kt-before-upgrade-'));
  const source = join(root, 'active', 'kids-typing.db');
  const legacy = join(root, 'active', 'tombstones.log');
  const primary = join(root, 'journal', 'tombstones.log');
  const replica = join(root, 'replica', 'tombstones.log');
  const before = join(root, 'backups', 'predeploy', 'test-release');
  const mirror = join(root, 'replica', 'backups', 'predeploy', 'test-release');
  for (const directory of [join(root, 'active'), join(root, 'journal'), before, mirror])
    mkdirSync(directory, { recursive: true });
  const db = openDb(source);
  try {
    db.exec(
      "INSERT INTO families (id,account,name,pw_hash,created_at,updated_at) VALUES ('kept','kept','kept','test',1,1), ('deleted','deleted','deleted','test',1,1)",
    );
    const tombstone = { t: 'family', familyId: 'deleted', at: 2 };
    const binding = paired ? bindJournal(db, primary, legacy, replica) : null;
    if (!paired) appendTombstone(legacy, tombstone);
    // 保留仍在 WAL 模式下运行的源库，确认升级前读取得到已提交数据。
    const result = await runOperationalCommand(
      ['preupgrade', source, before, primary, replica, mirror],
      3000,
    );
    const mirrorDb = result.database.replace(before, mirror);
    expect(readFileSync(result.database).equals(readFileSync(mirrorDb))).toBe(true);
    if (binding) {
      expect(result.mode).toBe('paired');
      appendTombstone(primary, tombstone, binding.id, replica);
      const recovered = join(root, 'restored.db');
      restoreDatabase(mirrorDb, recovered, primary, replica);
      const recoveredDb = new DatabaseSync(recovered, { readOnly: true });
      try {
        expect(recoveredDb.prepare('SELECT id FROM families ORDER BY id').all()).toEqual([
          { id: 'kept' },
        ]);
      } finally {
        recoveredDb.close();
      }
    } else {
      expect(result.mode).toBe('initial');
      const restoredData = join(mirror, 'db');
      expect(readFileSync(join(restoredData, 'tombstones.log'))).toEqual(readFileSync(legacy));
      const restored = await start({ DATA_DIR: restoredData, PORT: '0' });
      try {
        expect(restored.db.prepare('SELECT id FROM families ORDER BY id').all()).toEqual([
          { id: 'kept' },
        ]);
      } finally {
        await new Promise((resolve) => restored.server.close(resolve));
        restored.db.close();
      }
    }
  } finally {
    db.close();
    rmSync(root, { recursive: true, force: true });
  }
});

it.each([
  'missing-mount',
  'same-device',
  'ps-failed',
  'inspect-failed',
  'unexpected-volume',
  'unexpected-primary',
  'preflight',
  'preupgrade-failure',
  'local-reject-offsite',
  'local-existing-no-flag',
  'local-bound-missing-replica',
  'interrupted',
  'backup-failure',
  'probe-failure',
  'local-existing',
  'local-ok',
  'ok',
])('部署失败保护上版并按阶段启动容器（%s）', (scenario) => {
  const root = mkdtempSync(join(tmpdir(), 'kt-deploy-script-'));
  const server = join(root, 'remote');
  const remote = join(root, 'offsite');
  const bin = join(root, 'bin');
  const trace = join(root, 'trace.log');
  const cron = join(root, 'cron');
  for (const directory of [server, remote, bin, join(root, 'deploy')]) mkdirSync(directory);
  const original = readFileSync(new URL('../deploy/deploy.sh', import.meta.url), 'utf8');
  const script = original
    .replace('DIR=/opt/kids-typing-sync', 'DIR=' + server)
    .replace('/etc/cron.d/kids-typing-sync', cron);
  writeFileSync(join(root, 'deploy', 'deploy.sh'), script);
  /** 把每个有副作用的部署命令限制在本机临时夹具中。 */
  const command = (name, body) =>
    writeFileSync(join(bin, name), '#!/bin/sh\nset -eu\n' + body + '\n', { mode: 0o700 });
  command(
    'ssh',
    `
      [ "$1" = 'fixture@mock' ]
      shift
      if [ "$1" = sh ]; then exec /bin/sh -s; fi
      exec /bin/sh -c "$1"
    `,
  );
  command(
    'mountpoint',
    'printf "mountpoint %s\n" "$*" >> "$KT_TRACE"; [ "$KT_SCENARIO" != missing-mount ]',
  );
  command(
    'stat',
    `
      case "$*" in
        *journal-local-replica*) echo 10:2 ;;
        *"$KT_REPLICA"*) if [ "$KT_SCENARIO" = same-device ]; then echo 10:3; else echo 20:3; fi ;;
        *) echo 10:1 ;;
      esac
    `,
  );
  command('npm', 'printf "npm %s\\n" "$*" >> "$KT_TRACE"');
  command('scp', 'printf "scp %s\\n" "$*" >> "$KT_TRACE"');
  command(
    'node',
    `
      if [ "$1" = -e ]; then echo sample-release; exit 0; fi
      printf "probe %s\\n" "$*" >> "$KT_TRACE"
      [ "$KT_SCENARIO" != probe-failure ]
    `,
  );
  command(
    'docker',
    `
      printf "docker %s\\n" "$*" >> "$KT_TRACE"
      case "$*" in
        'ps -a '*)
          [ "$KT_SCENARIO" != ps-failed ]
          if [ "$KT_SCENARIO" != local-bound-missing-replica ]; then printf 'kt-sync\nkt-caddy\n'; fi ;;
        inspect*'"/journal-replica"'*)
          case "$KT_SCENARIO" in
            local-ok) ;;
            local-existing*) echo "$KT_SERVER/journal-local-replica" ;;
            *) echo "$KT_REPLICA" ;;
          esac ;;
        inspect*'"/journal"'*)
          case "$KT_SCENARIO" in
            local-ok) ;;
            unexpected-primary) echo "$KT_SERVER/wrong-journal" ;;
            *) echo "$KT_SERVER/journal" ;;
          esac ;;
        inspect*)
          [ "$KT_SCENARIO" != inspect-failed ]
          if [ "$KT_SCENARIO" = unexpected-volume ]; then echo "$KT_SERVER/other"; else echo "$KT_SERVER/db"; fi ;;
        run*" preflight "*)
          [ "$KT_SCENARIO" != preflight ]
          [ "$KT_SCENARIO" != local-bound-missing-replica ] ;;
        run*" preupgrade "*) [ "$KT_SCENARIO" != preupgrade-failure ] ;;
        run*'--name kt-sync'*) [ "$KT_SCENARIO" != interrupted ] ;;
        exec*" backup "*) [ "$KT_SCENARIO" != backup-failure ] ;;
      esac
    `,
  );
  try {
    const local = scenario.startsWith('local-') && scenario !== 'local-existing-no-flag';
    const args = ['deploy/deploy.sh', 'fixture@mock', 'example.invalid'];
    if (local) args.push('--local-replica');
    const result = spawnSync('/bin/sh', args, {
      cwd: root,
      encoding: 'utf8',
      timeout: 5000,
      env: {
        ...process.env,
        PATH: bin + ':' + process.env.PATH,
        KIDS_TYPING_REPLICA_DIR: '',
        KT_SCENARIO: scenario,
        KT_TRACE: trace,
        KT_SERVER: server,
        KT_REPLICA: remote,
      },
    });
    expect(result.error).toBeUndefined();
    const log = readFileSync(trace, 'utf8');
    if (
      [
        'missing-mount',
        'same-device',
        'ps-failed',
        'inspect-failed',
        'unexpected-volume',
        'unexpected-primary',
        'preflight',
        'preupgrade-failure',
        'local-reject-offsite',
        'local-existing-no-flag',
        'local-bound-missing-replica',
      ].includes(scenario)
    ) {
      expect(result.status).not.toBe(0);
      expect(log).not.toContain('docker stop');
      expect(existsSync(cron)).toBe(false);
      if (scenario === 'same-device') expect(result.stderr).toContain('位于同一文件系统');
      if (scenario === 'preflight') expect(log).toContain('tombstones.log live');
      if (scenario === 'preupgrade-failure') expect(log).toContain('/app/backup.mjs preupgrade ');
      if (scenario === 'unexpected-volume') expect(result.stderr).toContain('现役家庭库挂载');
      if (scenario === 'unexpected-primary') expect(result.stderr).toContain('现役主删除日志挂载');
      if (scenario === 'local-reject-offsite')
        expect(result.stderr).toContain('不能切换到同机副本');
      if (scenario === 'local-existing-no-flag') expect(result.stderr).toContain('显式启用');
    } else {
      const previousBackup = log.indexOf('/app/backup.mjs preupgrade ');
      expect(previousBackup, result.stderr).toBeGreaterThan(0);
      expect(log.indexOf('docker stop')).toBeGreaterThan(previousBackup);
      expect(log).toContain('/backups/predeploy/sample-release');
      if (local) {
        const localPath = join(server, 'journal-local-replica');
        expect(log).toContain(`--mount type=bind,source=${localPath},target=/journal-replica`);
        expect(log).not.toContain('mountpoint -q');
        expect(log).toContain('-e DELETION_JOURNAL_REPLICA=/journal-replica/tombstones.log');
        expect(existsSync(join(localPath, 'backups', 'predeploy', 'sample-release'))).toBe(true);
      }
      expect(log).toContain('docker rename kt-sync kt-sync-before-sample-release');
      expect(log).toContain('docker rename kt-caddy kt-caddy-before-sample-release');
      expect(log).not.toContain('docker rm');
      expect(log).not.toContain('docker pull');
      if (scenario === 'interrupted') {
        expect(result.status).not.toBe(0);
        expect(log).not.toContain('--name kt-caddy');
        expect(existsSync(cron)).toBe(false);
      } else {
        expect(result.status, result.stderr).toBe(
          ['ok', 'local-ok', 'local-existing'].includes(scenario) ? 0 : 1,
        );
        const backupIndex = log.indexOf('docker exec kt-sync node /app/backup.mjs backup ');
        expect(log).toContain('/backups/predeploy/sample-release/activated');
        expect(log).toContain('/journal-replica/backups/predeploy/sample-release/activated');
        expect(backupIndex).toBeGreaterThan(0);
        if (scenario === 'backup-failure') {
          expect(log).not.toContain('--name kt-caddy');
          expect(log).not.toContain('probe deploy/probe.mjs');
        } else {
          const proxyIndex = log.indexOf('--name kt-caddy');
          expect(proxyIndex).toBeGreaterThan(backupIndex);
          expect(
            log.indexOf('probe deploy/probe.mjs https://example.invalid dist-admin sample-release'),
          ).toBeGreaterThan(proxyIndex);
        }
        expect(readFileSync(cron, 'utf8')).toContain('/journal-replica/backups');
      }
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

it('旧日志和水位一起回退时阻止恢复，显式对账后使用较长的权威副本', () => {
  const root = mkdtempSync(join(tmpdir(), 'kt-replica-'));
  const journal = join(root, 'primary', 'tombstones.log');
  const replica = join(root, 'replica', 'tombstones.log');
  for (const folder of ['primary', 'replica', 'backups']) mkdirSync(join(root, folder));
  const active = join(root, 'active.db');
  const db = openDb(active);
  try {
    const legacy = join(root, 'legacy.log');
    const { id } = bindJournal(db, journal, legacy, replica);
    db.exec(
      "INSERT INTO families (id,account,name,pw_hash,created_at,updated_at) VALUES ('f','f','f','test',1,1)",
    );
    const snapshot = backupDatabase(active, join(root, 'backups'), journal, replica);
    const oldLog = readFileSync(journal);
    const oldHead = readFileSync(journal + '.head');
    appendTombstone(journal, { t: 'family', familyId: 'f', at: 2 }, id, replica);
    writeFileSync(journal, oldLog);
    writeFileSync(journal + '.head', oldHead);
    const target = join(root, 'must-not-appear.db');
    expect(() => bindJournal(db, journal, legacy, replica)).toThrow('副本不一致');
    expect(() => restoreDatabase(snapshot, target, journal, replica)).toThrow('副本不一致');
    expect(() => restoreDatabase(snapshot, target, journal)).toThrow('缺少独立删除日志副本');
    expect(() => reconcileJournals(journal, join(root, 'replica', 'absent.log'))).toThrow(
      '缺少权威独立删除日志',
    );
    expect(() => bindJournal(db, journal, legacy)).toThrow('缺少独立删除日志副本');
    expect(existsSync(target)).toBe(false);
    // 模拟主日志在写入末行时中断。异机文件与其完整水位可以证明残行后续内容。
    writeFileSync(journal, readFileSync(replica).subarray(0, -2));
    expect(() => restoreDatabase(snapshot, target, journal, replica)).toThrow('删除日志末行不完整');
    expect(reconcileJournals(journal, replica).entries).toHaveLength(1);
    restoreDatabase(snapshot, target, journal, replica);
    const restored = new DatabaseSync(target, { readOnly: true });
    try {
      expect(restored.prepare('SELECT COUNT(*) AS n FROM families').get().n).toBe(0);
    } finally {
      restored.close();
    }
  } finally {
    db.close();
    rmSync(root, { recursive: true, force: true });
  }
});
