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

it('家庭条目先存本机，旧确认不覆盖新改动，墓碑随游标落盘', async () => {
  const p = await mk('jelly');
  const item = {
    id: crypto.randomUUID(),
    familyId: 'family',
    memberId: p.id,
    type: 'creation',
    json: { text: '第一段' },
    deleted: false,
  };
  const first = await repo.saveFamilyItem(item);
  const second = await repo.saveFamilyItem({ ...item, json: { text: '第二段' } });
  expect(second.ver).toBe(first.ver + 1);
  const { pending: _firstPending, ...firstAck } = first;
  await repo.ackFamilyItems([{ id: item.id, ver: first.ver, item: firstAck }]);
  expect(await repo.listPendingFamilyItems()).toMatchObject([second]);
  const confirmed = { ...second, pending: false };
  await repo.ackFamilyItems([{ id: item.id, ver: second.ver, item: confirmed }]);
  expect(await repo.listPendingFamilyItems()).toEqual([]);
  expect(await repo.listFamilyItems('creation')).toMatchObject([confirmed]);
  await repo.applyPull({
    members: [],
    progress: [],
    keyStats: [],
    records: [],
    deleted: [],
    cursor: 99,
    familyItems: [{ ...confirmed, ver: second.ver + 1, deleted: true, json: null }],
  });
  expect(await repo.getMeta('pullCursor')).toBe(99);
  expect(await repo.listFamilyItems('creation')).toEqual([]);
});

it('活动存档保留较新的进度，周榜按家庭和 ISO 周读取', async () => {
  const p = await mk('jelly');
  const id = 'shells';
  const key = `activity:${p.id}:${id}` as const;
  const draft = {
    id,
    runId: crypto.randomUUID(),
    profileId: p.id,
    startedAt: 2,
    elapsedMs: 300,
    activityVer: 1,
    params: ['d', 's'],
    payload: [[200, 'd']],
    seed: 123,
  };
  await repo.saveActivityDraft(key, draft);
  await repo.saveActivityDraft(key, { ...draft, elapsedMs: 200 });
  expect(await repo.getMeta(key)).toEqual(draft);
  await repo.clearActivityDraft(key, 'another-run');
  expect(await repo.getMeta(key)).toEqual(draft);
  const board = { at: 900, data: { weekStart: 100, speed: [], accuracy: [] } };
  await repo.cacheBoard('board:family-a:2026-W50', board);
  await repo.cacheBoard('board:family-a:2026-W50', { ...board, at: 800 });
  expect(await repo.getMeta('board:family-a:2026-W50')).toEqual(board);
  expect(await repo.getMeta('board:family-b:2026-W50')).toBeUndefined();
  expect(await repo.getMeta('board:family-a:2026-W49')).toBeUndefined();
});
