// 升级已采用两列指标修订号的 SQLite 文件。by AI.Coding
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { metricsRevision, openDb } from './db.mjs';

it('临时两列指标修订表可无损迁移到世代与修订号', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kt-metrics-'));
  const path = join(dir, 'store.db');
  let db = openDb(path);
  try {
    db.exec(
      'ALTER TABLE metrics_revision DROP COLUMN epoch; UPDATE metrics_revision SET revision=41',
    );
    db.close();
    db = openDb(path);
    const first = metricsRevision(db);
    expect(first).toMatch(/^[a-f0-9]{16}\.41$/);
    db.prepare(
      "INSERT INTO families (id,name,account,pw_hash,created_at,updated_at) VALUES ('f','f','f','test',1,1)",
    ).run();
    expect(metricsRevision(db)).toBe(first.replace(/\.41$/, '.42'));
    db.close();
    db = openDb(path);
    expect(metricsRevision(db)).toBe(first.replace(/\.41$/, '.42'));
  } finally {
    if (db.isOpen) db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
