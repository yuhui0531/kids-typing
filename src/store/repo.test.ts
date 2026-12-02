import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it } from 'vitest';
import { openDb, type Profile, type SessionRec } from './db';
import { Repo, SNAPSHOT_KEEP } from './repo';

const session = (profileId: string, startedAt: number): SessionRec => ({
  profileId,
  kind: 'lesson',
  refId: '1-1',
  startedAt,
  durationMs: 60000,
  complete: true,
  targetChars: 100,
  firstTryCorrect: 95,
  extraErrors: 2,
  accuracy: 0.95,
  cpm: 100,
  wpm: 20,
  maxCombo: 30,
  perKey: { f: { n: 50, err: 2, medianMs: 400 } },
});
const progress = {
  stars: 2,
  bestAccuracy: 0.95,
  bestWpm: 20,
  attempts: 1,
  failStreak: 0,
  provisional: false,
  firstPassedAt: 1,
};
const stat = { emaErr: 0.1, emaMs: 400, n: 50, confusions: { d: 2 }, updatedAt: 1 };

let repo: Repo;
async function mk(avatar: string, name?: string): Promise<Profile> {
  const p: Profile = {
    id: crypto.randomUUID(),
    avatar,
    createdAt: Date.now(),
    settings: { sound: true, voice: false, animations: true },
    ...(name ? { name } : {}),
  };
  await repo.updateProfile(p);
  return p;
}
beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  repo = new Repo(await openDb());
});

describe('Repo', () => {
  it('档案、进度、会话、逐键统计读写', async () => {
    const p = await mk('octopus');
    const q = await mk('cat', '小明');
    expect((await repo.listProfiles()).map((x) => x.id).sort()).toEqual([p.id, q.id].sort());
    await repo.saveResult(p.id, {
      session: session(p.id, 1000),
      lesson: { id: '1-1', progress },
      keyStats: { f: stat },
    });
    expect(await repo.getProgress(p.id)).toEqual({ '1-1': progress });
    expect(await repo.getProgress(q.id)).toEqual({});
    expect(await repo.getKeyStats(p.id)).toEqual({ f: stat });
    expect(await repo.listSessions(p.id)).toHaveLength(1);
    expect(await repo.listSessions(p.id, 2000)).toHaveLength(0);
  });

  it('删除档案连带删除其数据，不影响别人', async () => {
    const p = await mk('a');
    const q = await mk('b');
    for (const id of [p.id, q.id])
      await repo.saveResult(id, {
        session: session(id, 1),
        lesson: { id: '1-1', progress },
        keyStats: { f: stat },
      });
    await repo.dropProfile(p.id);
    expect((await repo.listProfiles()).map((x) => x.id)).toEqual([q.id]);
    expect(await repo.listSessions(p.id)).toEqual([]);
    expect(await repo.getKeyStats(p.id)).toEqual({});
    expect(await repo.getProgress(q.id)).toEqual({ '1-1': progress });
  });

  it('自动快照只保留 3 份', async () => {
    await mk('a');
    for (let i = 0; i < 5; i++) await repo.snapshot();
    const snaps = await repo.getMeta('snapshots');
    expect(snaps).toHaveLength(SNAPSHOT_KEEP);
    expect(JSON.parse(snaps![0]!.json).profiles).toHaveLength(1);
    expect(await repo.getMeta('lastSnapshotAt')).toBe(snaps![0]!.at);
  });

  it('schema：版本号写入 meta', async () => {
    expect(await repo.getMeta('schemaVersion')).toBe(2);
  });

  it('别的连接要升级时，本连接关闭并通知', async () => {
    let stale = false;
    await openDb({ onStale: () => (stale = true) });
    const { openDB } = await import('idb');
    const up = await openDB('kids-typing', 3);
    expect(stale).toBe(true);
    up.close();
  });
});
