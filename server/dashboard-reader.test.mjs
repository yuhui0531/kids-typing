import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'vite';
import { expect, it } from 'vitest';
import { openDb } from './db.mjs';

it('文件库概览工作线程支持故障后重试、合并、取消排队和关闭', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'kt-dashboard-'));
  let reader, writer;
  try {
    // 与上线时相同，把 TypeScript 依赖打入一个可由 Node Worker 直接运行的模块。
    await build({
      configFile: 'vite.server.config.ts',
      logLevel: 'silent',
      build: { ssr: 'server/dashboard-reader.mjs', outDir: join(dir, 'dist') },
    });
    const { createDashboardReader } = await import(
      /* @vite-ignore */ pathToFileURL(join(dir, 'dist/server.mjs')).href
    );
    const file = join(dir, 'data.db');
    reader = createDashboardReader(file);
    const range = { from: 0, end: 86400000, asOf: 86400000 };
    await expect(reader.read(range)).rejects.toThrow();
    openDb(file).close();
    const [one, same] = await Promise.all([reader.read(range), reader.read(range)]);
    expect(one).toBe(same);
    expect(one.cards.families.value).toBe(0);

    // 同一工作线程处理目录，过期修订不返回旧行。
    const directory = {
      kind: 'directory',
      section: 'records',
      where: '1 = 1',
      params: {},
      page: 1,
      revision: one.revision,
    };
    const [records, again] = await Promise.all([reader.read(directory), reader.read(directory)]);
    expect(records).toBe(again);
    expect(records).toMatchObject({ revision: one.revision, page: 1, total: 0, rows: [] });
    expect(await reader.read({ ...directory, revision: 'expired' })).toEqual({
      revision: one.revision,
      expired: true,
    });

    const active = reader.read(range);
    const controller = new AbortController();
    const waiting = reader.read({ ...range, end: 2 * range.end }, controller.signal);
    controller.abort();
    expect(await waiting).toBeUndefined();
    expect((await active).cards.members.value).toBe(0);

    writer = openDb(file);
    writer.exec(`INSERT INTO families(id,name,account,pw_hash,created_at,updated_at)
      VALUES ('family','家庭','demo','placeholder',1,1);
      INSERT INTO members(id,family_id,nickname,avatar,settings_json,created_at,joined_at,edited_at,updated_at)
      VALUES ('child','family','小八','cat','{}',2,2,2,2);`);
    const record = writer.prepare(`INSERT INTO records(
      member_id, client_id, family_id, ver, kind, ref_id, started_at, duration_ms, complete,
      target_chars, first_try_correct, extra_errors, accuracy, cpm, wpm, max_combo, received_at, updated_at
    ) VALUES ('child', ?, 'family', 1, 'lesson', '1-1', ?, 60000, 1, 20, 20, 0, 1, 20, 4, 20, 3, 3)`);
    record.run('first', 3);
    const original = await reader.read({ ...range, pin: true });
    expect(original.cards.practice.n).toBe(1);
    expect(original.lease).toEqual(expect.any(String));
    const anchored = { ...directory, lease: original.lease, revision: original.revision };
    const duringWrite = reader.read(anchored);
    // 实际写连接与读事务并行；迟到记录的开始时间也落在原范围内。
    record.run('late', 4);
    writer.prepare('UPDATE members SET nickname=nickname, updated_at=5 WHERE id=?').run('child');
    const oldPage = await duringWrite;
    expect(oldPage.rows.map((row) => row.clientId)).toEqual(['first']);
    expect(await reader.read(anchored)).toEqual(oldPage);
    expect((await reader.read(range)).cards.practice.n).toBe(2);

    // 旧家长名及其对应记录不可由仍在 TTL 内的旧快照返回。
    writer.prepare('UPDATE members SET nickname=? WHERE id=?').run('脱敏', 'child');
    expect(await reader.read(anchored)).toMatchObject({ expired: true });

    const leases = [];
    for (let i = 0; i < 5; i++) leases.push(await reader.read({ ...range, pin: true }));
    const readLease = (view) =>
      reader.read({ ...directory, lease: view.lease, revision: view.revision });
    expect(await readLease(leases[0])).toMatchObject({ expired: true });
    expect((await readLease(leases.at(-1))).total).toBe(2);
    writer.prepare('DELETE FROM members WHERE id=?').run('child');
    expect(await readLease(leases.at(-1))).toMatchObject({ expired: true });

    const pending = Promise.allSettled([
      reader.read(range),
      reader.read({ ...range, end: 3 * range.end }),
    ]);
    await reader.close();
    expect((await pending).map((r) => r.status)).toEqual(['rejected', 'rejected']);
    await expect(reader.read(range)).rejects.toMatchObject({ status: 503 });
  } finally {
    writer?.close();
    await reader?.close();
    await rm(dir, { recursive: true, force: true });
  }
});

it('迁移过程中建立覆盖索引失败时，旧索引及原记录都保留', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'kt-index-'));
  const file = join(dir, 'data.db');
  const db = new DatabaseSync(file);
  try {
    db.exec(`CREATE TABLE records(member_id TEXT, started_at INTEGER);
      CREATE INDEX records_member_time ON records(member_id, started_at);
      INSERT INTO records VALUES ('kept', 123);`);
    expect(() => openDb(file)).toThrow();
    expect(
      db.prepare("SELECT name FROM sqlite_schema WHERE name = 'records_member_time'").get(),
    ).toBeDefined();
    expect(db.prepare('SELECT member_id FROM records').get().member_id).toBe('kept');
  } finally {
    db.close();
    await rm(dir, { recursive: true, force: true });
  }
});
