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
  let reader;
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

    const active = reader.read(range);
    const controller = new AbortController();
    const waiting = reader.read({ ...range, end: 2 * range.end }, controller.signal);
    controller.abort();
    expect(await waiting).toBeUndefined();
    expect((await active).cards.members.value).toBe(0);

    const pending = Promise.allSettled([
      reader.read(range),
      reader.read({ ...range, end: 3 * range.end }),
    ]);
    await reader.close();
    expect((await pending).map((r) => r.status)).toEqual(['rejected', 'rejected']);
    await expect(reader.read(range)).rejects.toMatchObject({ status: 503 });
  } finally {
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
