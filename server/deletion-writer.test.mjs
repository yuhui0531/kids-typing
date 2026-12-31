// 使用真实 Node 工作线程和隔离日志文件验证落盘回执。by AI.Coding
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { bindJournal, readJournalPair } from '../deploy/deletion-journal.mjs';
import { createDeletionWriter } from './deletion-writer.mjs';
import { openDb } from './db.mjs';

it('实际工作线程在双份日志确认后回执，并报告缺失副本', async () => {
  const root = mkdtempSync(join(tmpdir(), 'kt-journal-worker-'));
  mkdirSync(join(root, 'replica'));
  const db = openDb(':memory:');
  try {
    const primary = join(root, 'tombstones.log');
    const replica = join(root, 'replica', 'tombstones.log');
    const { id } = bindJournal(db, primary, join(root, 'legacy.log'), replica);
    const del = { t: 'family', familyId: 'test', at: 10 };
    await createDeletionWriter({ path: primary, id, replica })(del);
    expect(readJournalPair(primary, replica).entries).toEqual([del]);
    const absent = join(root, 'replica', 'missing.log');
    await expect(
      createDeletionWriter({ path: primary, id, replica: absent })(del),
    ).rejects.toMatchObject({
      message: '缺少独立删除日志副本',
      deletionMayHaveStarted: false,
    });
    expect(readJournalPair(primary, replica).entries).toEqual([del]);
  } finally {
    db.close();
    rmSync(root, { recursive: true, force: true });
  }
});
