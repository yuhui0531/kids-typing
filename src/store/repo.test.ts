import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DB_VERSION, openDb, type Profile, type SessionRec } from './db';
import { Repo, SNAPSHOT_KEEP } from './repo';
import { coinsFor } from '../engine/combo';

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

it.each([3, 4])('从 v%s 升级时重置消费过的游标，并从完整下载恢复家庭条目', async (version) => {
  const { openDB } = await import('idb');
  const old = await openDB(`missed-items-v${version}`, version, {
    upgrade(db) {
      db.createObjectStore('meta');
      db.createObjectStore('sessions', { keyPath: 'id', autoIncrement: true }).createIndex(
        'byClient',
        'clientId',
      );
      db.createObjectStore('profiles', { keyPath: 'id' });
      db.createObjectStore('progress', { keyPath: ['profileId', 'lessonId'] });
      db.createObjectStore('keyStats', { keyPath: ['profileId', 'key'] });
      db.createObjectStore('outbox', { keyPath: 'clientId' });
      if (version === 4) db.createObjectStore('familyItems', { keyPath: 'id' });
    },
  });
  await old.put('meta', 99, 'pullCursor');
  old.close();
  const migrated = new Repo(await openDb({}, `missed-items-v${version}`));
  expect(await migrated.getMeta('pullCursor')).toBeUndefined();
  const item = {
    id: 'paper',
    familyId: 'family',
    memberId: 'child',
    type: 'creation',
    json: { text: '之前的群岛小报' },
    createdAt: 10,
    updatedAt: 20,
    ver: 1,
    deleted: false,
  };
  await migrated.applyPull({
    members: [],
    progress: [],
    keyStats: [],
    records: [],
    deleted: [],
    cursor: 100,
    familyItems: [item],
  });
  expect(await migrated.listFamilyItems()).toEqual([item]);
  expect(await migrated.getMeta('pullCursor')).toBe(100);
  migrated.db.close();
});

it('待输入 PIN 的卡包存下远端冲突，拉取游标照常前进', async () => {
  const member = await mk('bear');
  const local = await repo.saveFamilyItem({
    id: 'pack-conflict',
    familyId: 'family',
    memberId: member.id,
    type: 'pack',
    json: { cards: ['本机改动'] },
    deleted: false,
  });
  const { pending: _pending, ...item } = local;
  const remote = { ...item, ver: 3, json: { cards: ['其他设备的改动'] } };
  const pull = { members: [], progress: [], keyStats: [], records: [], deleted: [], cursor: 55 };
  await repo.applyPull({ ...pull, familyItems: [remote] });
  await repo.ackFamilyItems([{ id: local.id, ver: local.ver, reason: 'pin required' }]);
  expect(await repo.getMeta('pullCursor')).toBe(55);
  expect(await repo.listPendingFamilyItems()).toMatchObject([{ ...local, remote }]);
  expect(await repo.listFamilyItems()).toMatchObject([{ json: local.json }]);
  await repo.applyPull({ ...pull, cursor: 54, familyItems: [{ ...item, ver: 2 }] });
  expect(await repo.getMeta('pullCursor')).toBe(55);
  expect(await repo.listPendingFamilyItems()).toMatchObject([{ remote }]);
  await repo.ackFamilyItems([{ id: local.id, ver: local.ver, reason: 'bad family item content' }]);
  expect(await repo.listFamilyItems()).toEqual([remote]);
});

it('雨类双标签不能回滚草稿，也不能结算后覆盖或清除另一局', async () => {
  const member = await mk('bear');
  const other = new Repo(await openDb());
  const key = `rain:${member.id}:letters` as const;
  const draft = {
    runId: crypto.randomUUID(),
    startedAt: 1000,
    elapsed: 120,
    evidence: { v: 1 as const, seed: 1, keys: ['f', 'j'], events: [] },
  };
  const ahead = { ...draft, elapsed: 260 };
  await repo.saveRainDraft(key, ahead);
  await other.saveRainDraft(key, draft);
  expect(await other.loadRainDraft(key)).toEqual(ahead);

  const next = { ...draft, runId: crypto.randomUUID(), startedAt: 2000 };
  await other.saveRainDraft(key, next);
  await repo.commitPractice({
    session: {
      ...session(member.id, draft.startedAt),
      runId: draft.runId,
      kind: 'game',
      refId: 'rain:letters',
    },
    observations: [],
    draftKey: key,
  });
  await repo.saveRainDraft(key, { ...ahead, elapsed: 320 });
  expect(await other.loadRainDraft(key)).toEqual(next);
  await other.commitPractice({
    session: {
      ...session(member.id, next.startedAt),
      runId: next.runId,
      kind: 'game',
      refId: 'rain:letters',
    },
    observations: [],
    draftKey: key,
  });
  await repo.saveRainDraft(key, next);
  expect(await repo.loadRainDraft(key)).toBeUndefined();
  other.db.close();
});

it('奖励索引保留未同步的旧挑战余额，同步无关内容时复用快照', async () => {
  const member = await mk('bear');
  const other = new Repo(await openDb());
  const challenge = {
    ...session(member.id, 1000),
    kind: 'drill' as const,
    refId: 'challenge',
    clientId: 'challenge',
    ver: 1,
    score: 500,
    syncRejection: 'legacy rejection',
  };
  await repo.saveResult(member.id, { session: challenge });
  const before = await other.listCoinRecords(member.id);
  expect(coinsFor(before, member.id)).toBe(10);
  await repo.saveResult(member.id, {
    session: { ...challenge, clientId: 'drill', refId: 'daily', score: 9999 },
  });
  expect(await other.listCoinRecords(member.id)).toBe(before);
  const runId = crypto.randomUUID();
  await repo.commitPractice({
    session: {
      ...session(member.id, 2000),
      runId,
      kind: 'activity',
      refId: 'shells',
      score: 200,
      activityPassed: true,
      activity: { activityVer: 1, seed: 5, params: ['d', 's'], payload: [[200, 'd']] },
    },
    observations: [],
  });
  const withActivity = await other.listCoinRecords(member.id);
  expect(coinsFor(withActivity, member.id)).toBe(20);
  expect(withActivity.find((row) => row.clientId === runId)).not.toHaveProperty('activity');
  await repo.ackOutbox([{ clientId: runId, ver: 1, reason: 'activity locked' }]);
  expect(coinsFor(await other.listCoinRecords(member.id), member.id)).toBe(10);
  other.db.close();
});

it('配额用完时保留本地作品、同类型索引过滤其他条目和墓碑', async () => {
  const base = {
    familyId: 'f',
    memberId: 'm',
    type: 'creation',
    deleted: false,
    json: { text: '海边故事' },
  };
  const work = await repo.saveFamilyItem({ ...base, id: 'work' });
  await repo.saveFamilyItem({ ...base, id: 'another', type: 'memory' });
  await repo.saveFamilyItem({ ...base, id: 'old', deleted: true });
  await repo.ackFamilyItems([{ id: work.id, ver: work.ver, reason: 'family item limit' }]);
  expect(await repo.listFamilyItems('creation')).toEqual([work]);
  expect(await repo.listPendingFamilyItems()).toContainEqual(work);
  const { pending: _pending, ...confirmed } = work;
  await repo.ackFamilyItems([{ id: work.id, ver: work.ver, item: confirmed }]);
  expect(await repo.listFamilyItems('creation')).toEqual([confirmed]);
});

it('PIN 过期时卡包成绩留待下次同步，离线删包先上传历史快照', async () => {
  const { pushOutbox } = await import('./family');
  const pack = await repo.saveFamilyItem({
    id: 'pack-pending',
    familyId: 'f',
    memberId: 'child-a',
    type: 'pack',
    deleted: false,
    json: { title: '我的词语', cards: ['海边', '贝壳', '珊瑚', '灯塔'] },
  });
  await repo.saveFamilyItem(
    {
      id: pack.id,
      familyId: pack.familyId,
      memberId: 'child-b',
      type: pack.type,
      deleted: true,
      json: null,
    },
    true,
  );
  await repo.db.put('outbox', {
    memberId: 'child-b',
    clientId: 'round',
    ver: 1,
    rec: {
      startedAt: 1,
      clientId: 'round',
      kind: 'activity',
      refId: 'cards',
      params: { kind: 'custom', packId: pack.id, ver: pack.ver },
    },
  });
  let pin = false;
  const sent: string[] = [];
  const requests = vi.fn(async (_url: string, req: RequestInit) => {
    const body = JSON.parse(String(req.body));
    if (body.familyItems) {
      const item = body.familyItems[0];
      sent.push(item.deleted ? 'remove' : 'archive');
      return Response.json({
        familyItems: [
          {
            id: item.id,
            ver: item.ver,
            ...(pin ? { item } : { reason: 'pin required' }),
          },
        ],
      });
    }
    sent.push('result');
    return Response.json({ accepted: [{ clientId: 'round', ver: 1 }], dropped: [], gone: [] });
  });
  vi.stubGlobal('fetch', requests);
  try {
    const rejected = vi.fn();
    await pushOutbox(repo, undefined, rejected);
    expect(rejected).toHaveBeenCalledWith(['pin required']);
    expect(sent).toEqual(['archive']);
    expect(await repo.countOutbox()).toBe(1);
    pin = true;
    sent.length = 0;
    await pushOutbox(repo);
    expect(sent).toEqual(['archive', 'remove', 'result']);
    expect(await repo.countOutbox()).toBe(0);
    expect(await repo.listFamilyItems('pack')).toEqual([]);
  } finally {
    vi.unstubAllGlobals();
  }
});

it('一次性重排服务端没确认过的旧格式完成课程', async () => {
  const p = await mk('octopus');
  const base = { ...session(p.id, 1000), ver: 1 };
  const db = await openDb();
  for (const s of [
    { ...base, clientId: 'lost', refId: '1-6' },
    { ...base, clientId: 'pulled', suspicious: false },
    { ...base, clientId: 'rejected', syncRejection: 'bad' },
    { ...base, clientId: 'scored', scoreVer: 2 },
    { ...base, clientId: 'draft', complete: false },
  ])
    await db.add('sessions', s);
  expect(await repo.requeueUnconfirmedLessons()).toBe(1);
  const [o] = await repo.listOutbox();
  expect(o).toMatchObject({
    clientId: 'lost',
    ver: 1,
    memberId: p.id,
    rec: { refId: '1-6', obs: [] },
  });
  await repo.ackOutbox([{ clientId: 'lost', ver: 1 }]);
  expect(await repo.requeueUnconfirmedLessons()).toBe(0);
  expect(await repo.listOutbox()).toEqual([]);
});
