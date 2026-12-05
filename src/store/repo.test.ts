import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it } from 'vitest';
import { DB_VERSION, openDb, type Profile, type SessionRec } from './db';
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

  it('applyPull 返回别的设备上新练完的条数，本机已有的不算', async () => {
    const p = await mk('a');
    const mine = { ...session(p.id, 1), clientId: 'mine', ver: 1 };
    await repo.saveResult(p.id, { session: mine });
    const pull = (recs: SessionRec[]) => ({
      members: [p],
      progress: [],
      keyStats: [],
      records: recs.map(({ profileId, perKey: _, ...r }) => ({ ...r, memberId: profileId })),
      deleted: [],
      cursor: 5,
    });
    const other = { ...session(p.id, 2), clientId: 'other', ver: 1 };
    const half = { ...session(p.id, 3), clientId: 'half', ver: 1, complete: false };
    expect(await repo.applyPull(pull([mine, other, half]))).toEqual({ [p.id]: 1 });
    // 再拉一次同样的：都有了
    expect(await repo.applyPull(pull([other]))).toEqual({});
    // 没练完的那条后来练完了：算一条
    expect(await repo.applyPull(pull([{ ...half, ver: 2, complete: true }]))).toEqual({
      [p.id]: 1,
    });
    expect(await repo.countOutbox()).toBe(0);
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
    expect(await repo.getMeta('schemaVersion')).toBe(DB_VERSION);
  });

  it('别的连接要升级时，本连接关闭并通知', async () => {
    let stale = false;
    await openDb({ onStale: () => (stale = true) });
    const { openDB } = await import('idb');
    const up = await openDB('kids-typing', DB_VERSION + 1);
    expect(stale).toBe(true);
    up.close();
  });

  it('升级时为旧库中已有分数的课程建索引，过滤其他成员、无分数和加练', async () => {
    const { openDB } = await import('idb');
    const old = await openDB('older-family', 2, {
      upgrade(db) {
        db.createObjectStore('meta');
        db.createObjectStore('sessions', { keyPath: 'id', autoIncrement: true });
      },
    });
    const original = session('child', 1000);
    const scores = [
      { ...original, score: 0 },
      { ...original, refId: '1-2', score: 900 },
    ];
    for (const row of [
      ...scores,
      original,
      { ...original, score: null },
      { ...original, kind: 'drill', score: 999 },
      { ...original, profileId: 'sibling', score: 999 },
    ])
      await old.add('sessions', row);
    old.close();
    const migrated = new Repo(await openDb({}, 'older-family'));
    expect(await migrated.listScoredLessons('child')).toMatchObject(scores);
    expect(await migrated.listScoredLessons('child', '1-1')).toMatchObject([scores[0]]);
    expect(await migrated.listScoredLessons('child', '1-3')).toEqual([]);
    migrated.db.close();
  });
});

it('按成员、日期和提醒类型限制次数，同一局重试沿用原来的额度', async () => {
  const [child, other] = await Promise.all([mk('bear'), mk('cat')]);
  expect(await repo.claimPostureTip(child.id, 1, 'hunt', 'a')).toBe(true);
  expect(await repo.claimPostureTip(child.id, 1, 'hunt', 'a')).toBe(true);
  expect(await repo.claimPostureTip(child.id, 1, 'hunt', 'b')).toBe(true);
  expect(await repo.claimPostureTip(child.id, 1, 'hunt', 'c')).toBe(false);
  expect(await repo.claimPostureTip(child.id, 1, 'peek', 'c')).toBe(true);
  expect(await repo.claimPostureTip(other.id, 1, 'hunt', 'a')).toBe(true);
  expect(await repo.claimPostureTip(child.id, 2, 'hunt', 'd')).toBe(true);
});
