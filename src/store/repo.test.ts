// 家庭档案读写及并发合并回归。by AI.Coding
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FamilyItem } from '../activities/types';
import {
  DB_VERSION,
  familyDbName,
  openDb,
  type Profile,
  type RainDraft,
  type SessionRec,
} from './db';
import { pushOutbox } from './family';
import { prepareMemberArchive } from './member-archive';
import { Repo, SNAPSHOT_KEEP } from './repo';
import { coinsFor, SHOP } from '../engine/combo';
import { missingThemes, themeItems, themePrices } from '../engine/island-style';
import { LESSONS } from '../content/lessons';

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

it.each(['云端已保存未计入', '云端永久拒收'] as const)(
  '%s后结果页只信独立的同成员通关',
  async (outcome) => {
    const child = await mk('bear');
    const sibling = await mk('cat');
    const current = { ...session(child.id, 2), clientId: 'new-run', ver: 1, score: 300 };
    await repo.saveResult(sibling.id, { session: { ...session(sibling.id, 1), score: 300 } });
    await repo.saveResult(child.id, {
      session: current,
      lesson: { id: current.refId, progress },
      outbox: { memberId: child.id, clientId: current.clientId, ver: 1, rec: {} },
    });
    expect(await repo.runSyncInfo(current.clientId, child.id)).toEqual({ status: 'pending' });
    const suspicious = outcome === '云端已保存未计入';
    const result = suspicious
      ? { status: 'synced', suspicious: true }
      : { status: 'rejected', reason: 'bad activity evidence' };
    await repo.ackOutbox([
      {
        memberId: child.id,
        clientId: current.clientId,
        ver: 1,
        ...(suspicious ? { suspicious: true } : { reason: 'bad activity evidence' }),
      },
    ]);
    expect(await repo.runSyncInfo(current.clientId, child.id)).toEqual(result);
    expect(await repo.runSyncStatus(current.clientId, child.id)).toBe(result.status);
    await repo.saveResult(child.id, {
      session: { ...session(child.id, 1), clientId: 'older-run', score: 300 },
    });
    expect(await repo.runSyncInfo(current.clientId, child.id)).toEqual({
      ...result,
      lessonCleared: true,
    });
  },
);

describe('删除前的文件回读', () => {
  it('只核对本次完整文件，隔离兄弟姐妹，待上传或草稿变化时中止', async () => {
    const p = await mk('bear');
    const sibling = await mk('cat');
    await repo.db.add('sessions', session(p.id, 1));
    await repo.db.add('sessions', session(sibling.id, 2));
    const data = {
      familyId: 'a',
      profile: p,
      progress: [],
      keyStats: [],
      sessions: [],
      familyItems: [],
    };
    vi.stubGlobal('fetch', async () => Response.json({ revision: 'test', data }));
    try {
      const archive = await prepareMemberArchive(repo, 'a', p.id);
      const text = await archive.file.text();
      expect(text).not.toContain(sibling.id);
      expect(archive.sessions).toBe(1);
      expect(await archive.matches(new Blob([text]))).toBe(true);
      expect(await archive.matches(new Blob([text.slice(0, -1)]))).toBe(false);
      expect(await archive.matches(new Blob(['X' + text.slice(1)]))).toBe(false);
      expect(await archive.revision()).toBe('test');
      await repo.setMeta(`creative-drafts:${p.id}`, [
        { id: 'a', title: '草稿', payload: {}, savedAt: 1 },
      ]);
      await expect(archive.revision()).rejects.toThrow('archive changed');
      await repo.db.put('outbox', { memberId: p.id, clientId: 'pending', rec: {}, ver: 1 });
      await expect(archive.revision()).rejects.toThrow('pending archive');
      await expect(prepareMemberArchive(repo, 'b', p.id)).rejects.toThrow('archive changed');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('Repo', () => {
  it('进步页只复用同一成员、同一版本，另一窗口改写、拒收、删除时全部重读', async () => {
    const p = await mk('bear');
    const q = await mk('cat');
    const writer = new Repo(await openDb());
    try {
      const row = { ...session(p.id, 1), clientId: 'test-run', ver: 1, complete: false };
      const id = await writer.saveResult(p.id, { session: row });
      const first = await repo.progressSessions(p.id);
      expect(await repo.progressSessions(p.id)).toBe(first);
      // 短时间返回沿用同一成员的快照，即使弱引用已被清理。
      const weak = vi.spyOn(WeakRef.prototype, 'deref').mockReturnValue(undefined);
      try {
        expect(await repo.progressSessions(p.id)).toBe(first);
      } finally {
        weak.mockRestore();
      }
      expect(await repo.progressSessions(q.id)).toEqual([]);
      expect(await repo.progressSessions(p.id)).toEqual(first);
      await writer.saveResult(p.id, {
        session: { ...row, id, wpm: 27 },
        outbox: { clientId: row.clientId, ver: 1, memberId: p.id, rec: {} },
      });
      expect(await repo.progressSessions(p.id)).toMatchObject([{ wpm: 27 }]);
      await writer.ackOutbox([{ clientId: row.clientId, ver: 1, reason: 'unavailable' }]);
      expect(await repo.progressSessions(p.id)).toMatchObject([{ syncRejection: 'unavailable' }]);
      await writer.discardIncompleteAttempt(row.clientId);
      expect(await repo.progressSessions(p.id)).toEqual([]);
      await writer.db.add('sessions', session(p.id, 2));
      expect(await repo.progressSessions(p.id)).toMatchObject([{ startedAt: 2 }]);
      await writer.dropProfile(p.id);
      expect(await repo.progressSessions(p.id)).toEqual([]);
      expect(first[0]?.wpm).toBe(20);
    } finally {
      writer.db.close();
    }
  });

  it('同一孩子在不同页面换装和切换难度，按事务读取最新偏好', async () => {
    const p = await mk('bear');
    const q = await mk('cat');
    await repo.updateProfile({ ...p, islandStyle: { keyboard: 7, island: 3 }, islandStyleAt: 1 });
    await Promise.all([
      repo.setIslandStyle(p.id, (saved) => ({ ...saved, difficulty: 1 })),
      repo.setIslandStyle(p.id, (saved) => ({ ...saved, mascot: 1 })),
    ]);
    const profiles = await repo.listProfiles();
    expect(profiles.find((it) => it.id === p.id)?.islandStyle).toEqual({
      keyboard: 7,
      island: 3,
      difficulty: 1,
      mascot: 1,
    });
    expect(profiles.find((it) => it.id === q.id)?.islandStyle).toBeUndefined();
    await expect(repo.setIslandStyle(p.id, () => ({ keyboard: 99 }))).rejects.toThrow('无效');
  });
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
    expect((await repo.progressSessions(p.id)).at(-1)?.complete).toBe(false);
    expect(await repo.applyPull(pull([{ ...half, ver: 2, complete: true }]))).toEqual({
      [p.id]: 1,
    });
    expect((await repo.progressSessions(p.id)).at(-1)?.complete).toBe(true);
    expect(await repo.countOutbox()).toBe(0);
  });

  it.each(['正序', '逆序'])(
    '两窗口%s收到增量，档案、星级和逐键统计都留在最新版本',
    async (order) => {
      const other = new Repo(await openDb());
      const p = await mk('cat');
      const delta = (cursor: number, stars: number, name: string) => ({
        cursor,
        members: [{ ...p, name }],
        progress: [{ ...progress, profileId: p.id, lessonId: '1-1', stars }],
        keyStats: [{ ...stat, profileId: p.id, key: 'f', n: stars * 10 }],
        records: [],
        deleted: [],
      });
      const before = delta(101, 1, '旧');
      const after = delta(102, 3, '新');
      try {
        const first = order === '正序' ? before : after;
        const second = order === '正序' ? after : before;
        await Promise.all([repo.applyPull(first), other.applyPull(second)]);
        await repo.applyPull({
          cursor: 102,
          members: [],
          progress: [],
          keyStats: [],
          records: [],
          deleted: [],
        });
        expect(await other.getMeta('pullCursor')).toBe(102);
        expect(await other.listProfiles()).toMatchObject([{ name: '新' }]);
        expect((await repo.getProgress(p.id))['1-1']?.stars).toBe(3);
        expect((await repo.getKeyStats(p.id)).f?.n).toBe(30);
      } finally {
        other.db.close();
      }
    },
  );

  it('待传期间仅记录已见版本，拒绝旧增量，清队后仍能补拉相同版本', async () => {
    const other = new Repo(await openDb());
    const p = await mk('bear');
    const q = await mk('cat');
    await repo.setMeta('pullCursor', 100);
    await repo.saveResult(p.id, {
      lesson: { id: '1-1', progress },
      keyStats: { f: stat },
      outbox: { memberId: p.id, clientId: 'pending', rec: {}, ver: 1 },
    });
    const next = {
      cursor: 102,
      members: [{ ...p, name: '新' }],
      progress: [p, q].map(({ id }) => ({ ...progress, profileId: id, lessonId: '1-1', stars: 3 })),
      keyStats: [{ ...stat, profileId: p.id, key: 'f', n: 70 }],
      records: [],
      deleted: [],
    };
    try {
      await repo.applyPull(next);
      expect(await other.getMeta('pullCursor')).toBe(100);
      expect((await other.getProgress(p.id))['1-1']?.stars).toBe(2);
      expect((await other.getKeyStats(p.id)).f?.n).toBe(50);
      await other.ackOutbox([{ clientId: 'pending', ver: 1 }]);
      expect(
        await other.applyPull({
          ...next,
          cursor: 101,
          members: [{ ...p, name: '旧' }],
          progress: next.progress.map((row) => ({ ...row, stars: 1 })),
        }),
      ).toBeUndefined();
      expect((await repo.getProgress(q.id))['1-1']?.stars).toBe(3);
      expect((await repo.db.get('profiles', p.id))?.name).toBe('新');
      expect(await repo.getMeta('pullCursor')).toBe(100);
      await other.applyPull(next);
      expect(await repo.getMeta('pullCursor')).toBe(102);
      expect(await repo.getMeta('pendingPullCursor')).toBeUndefined();
      expect((await repo.getProgress(p.id))['1-1']?.stars).toBe(3);
      expect((await repo.getKeyStats(p.id)).f?.n).toBe(70);
    } finally {
      other.db.close();
    }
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

it('雨类暂停写库期间继续按键，重新打开只恢复暂停时的按键和计时', async () => {
  const member = await mk('bear');
  const key = `rain:${member.id}:letters` as const;
  const draft: RainDraft = {
    runId: crypto.randomUUID(),
    startedAt: 1000,
    elapsed: 120,
    activeIntervals: [[1000, 1120]],
    evidence: { v: 1, seed: 1, keys: ['f', 'j'], events: [[120, 'x']] },
  };

  // 在写入事务的读请求返回前模拟立即续玩，复用页面仍在追加的按键数组。
  const saving = repo.saveRainDraft(key, draft);
  draft.evidence.events.push([140, 'f']);
  await saving;

  const reopened = new Repo(await openDb());
  const saved = await reopened.loadRainDraft(key);
  reopened.db.close();
  expect(saved).toEqual({
    ...draft,
    evidence: { ...draft.evidence, events: [[120, 'x']] },
  });
});

it('雨类旧草稿恢复时忽略暂停后的键，并允许保存暂停时刻的新键', async () => {
  const member = await mk('bear');
  const key = `rain:${member.id}:letters` as const;
  const draft: RainDraft = {
    runId: crypto.randomUUID(),
    startedAt: 1000,
    elapsed: 200,
    activeIntervals: [[1000, 1200]],
    evidence: {
      v: 1,
      seed: 1,
      keys: ['f', 'j'],
      events: [
        [180, 'x'],
        [340, 'f'],
      ],
    },
  };
  await repo.setMeta(key, draft);

  expect(await repo.loadRainDraft(key)).toEqual({
    ...draft,
    evidence: { ...draft.evidence, events: [[180, 'x']] },
  });

  const resumed: RainDraft = {
    ...draft,
    evidence: {
      ...draft.evidence,
      events: [
        [180, 'x'],
        [200, 'j'],
      ],
    },
  };
  await repo.saveRainDraft(key, resumed);
  expect(await repo.loadRainDraft(key)).toEqual(resumed);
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

it('先确认原件，再按作品和回执依赖上传；响应丢失时不发送依赖成绩', async () => {
  const { pushOutbox } = await import('./family');
  const root = await repo.saveFamilyItem({
    id: 'z-source',
    familyId: 'f',
    memberId: 'a',
    type: 'routebook',
    json: { title: '路书原件', rev: 1 },
    deleted: false,
  });
  const receipt = await repo.saveFamilyItem({
    id: 'a-receipt',
    familyId: 'f',
    memberId: 'b',
    type: 'routebook-receipt',
    json: { routeItemId: root.id, routeRev: 1, note: '船靠岸啦。' },
    deleted: false,
  });
  // 作者另存新版后，旧回执仍指向原有不可变版本。
  await repo.saveFamilyItem({ ...root, id: 'zz-source-v2', json: { title: '补充航线', rev: 2 } });
  await repo.db.put('outbox', {
    memberId: 'b',
    clientId: receipt.id,
    ver: 1,
    rec: { clientId: receipt.id, kind: 'activity', refId: 'route-book', startedAt: 1 },
  });
  for (let n = 0; n < 22; n++)
    await repo.saveFamilyItem({ ...root, id: `x-filler-${n}`, type: 'creation' });
  const stored = new Map<string, FamilyItem>();
  const sent: string[] = [];
  let responseLost = true;
  vi.stubGlobal('fetch', async (_url: string, req: RequestInit) => {
    const body = JSON.parse(String(req.body));
    if (body.familyItems) {
      const familyItems = (body.familyItems as FamilyItem[]).map((item) => {
        if (item.id === root.id || item.id === receipt.id) sent.push(item.id);
        if (item.id === receipt.id && !stored.has(root.id))
          return { id: item.id, ver: item.ver, reason: 'bad family item content' };
        stored.set(item.id, item);
        return { id: item.id, ver: item.ver, item };
      });
      if (responseLost && stored.has(root.id)) {
        responseLost = false;
        throw new TypeError('response lost');
      }
      return Response.json({ familyItems });
    }
    sent.push('result');
    return Response.json({ accepted: [{ clientId: receipt.id, ver: 1 }], dropped: [], gone: [] });
  });
  try {
    await expect(pushOutbox(repo)).rejects.toThrow('response lost');
    expect(sent).toEqual([root.id]);
    expect(await repo.countOutbox()).toBe(1);
    await pushOutbox(repo);
    expect(sent).toEqual([root.id, root.id, receipt.id, 'result']);
    expect(stored.get(receipt.id)?.json).toEqual(receipt.json);
    expect(await repo.listFamilyItems('routebook-receipt')).toMatchObject([{ json: receipt.json }]);
    expect(await repo.countOutbox()).toBe(0);
  } finally {
    vi.unstubAllGlobals();
  }
});

it('回执永久拒绝后保留作者原文，明确重试后才回上传队列', async () => {
  const p = await mk('bear');
  const draft = await repo.saveFamilyItem({
    id: 'receipt-invalid',
    familyId: 'f',
    memberId: p.id,
    type: 'routebook-receipt',
    json: { routeItemId: 'bad-origin', routeRev: 1, note: '原文  照样保留。' },
    deleted: false,
  });
  await repo.ackFamilyItems([{ id: draft.id, ver: draft.ver, reason: 'bad family item content' }]);
  expect(await repo.listPendingFamilyItems()).toEqual([]);
  expect(await repo.listFamilyItems('routebook-receipt')).toEqual([]);
  expect(await repo.listRejectedFamilyItems(p.id)).toMatchObject([
    { item: { json: draft.json }, reason: 'bad family item content' },
  ]);
  await expect(repo.retryRejectedFamilyItem('other-child', draft.id)).resolves.toBe(false);
  await expect(repo.retryRejectedFamilyItem(p.id, draft.id)).resolves.toBe(true);
  expect(await repo.listPendingFamilyItems()).toMatchObject([{ id: draft.id, json: draft.json }]);
});

it('确认原件永久拒绝时回执进入自己的草稿，纯缺原件仍等待下载', async () => {
  const { pushOutbox } = await import('./family');
  const source = await repo.saveFamilyItem({
    id: 'refused-source',
    familyId: 'f',
    memberId: 'author',
    type: 'routebook',
    json: { title: '没能发出的原件', rev: 1 },
    deleted: false,
  });
  for (const id of [source.id, 'still-missing'])
    await repo.saveFamilyItem({
      id: `reply-${id}`,
      familyId: 'f',
      memberId: 'child',
      type: 'routebook-receipt',
      json: { routeItemId: id, routeRev: 1, authorId: source.memberId, note: '留言原文' },
      deleted: false,
    });
  const fetcher = vi.fn(async () =>
    Response.json({
      familyItems: [{ id: source.id, ver: source.ver, reason: 'bad family item content' }],
    }),
  );
  vi.stubGlobal('fetch', fetcher);
  try {
    await pushOutbox(repo);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(await repo.listPendingFamilyItems()).toMatchObject([{ id: 'reply-still-missing' }]);
    expect(await repo.listRejectedFamilyItems('child')).toMatchObject([
      {
        item: { id: 'reply-refused-source', json: { note: '留言原文' } },
        reason: 'family item source rejected',
      },
    ]);
    expect(await repo.listRejectedFamilyItems('author')).toMatchObject([
      { item: { id: source.id } },
    ]);
  } finally {
    vi.unstubAllGlobals();
  }
});

it('成员 A 到达上传限额时继续确认 B 的记录，并遵守 A 的重试时间', async () => {
  const { pushOutbox } = await import('./family');
  for (const [memberId, clientId] of [
    ['a', 'a1'],
    ['b', 'b1'],
  ] as const) {
    await repo.db.put('outbox', {
      memberId,
      clientId,
      ver: 1,
      rec: { memberId, clientId, startedAt: 1, kind: 'lesson' },
    });
  }
  const sent: string[][] = [];
  const fetcher = vi.fn(async (_url: string, req: RequestInit) => {
    const { records } = JSON.parse(String(req.body)) as {
      records: { memberId: string; clientId: string }[];
    };
    const members = records.map((r) => r.memberId);
    sent.push(members);
    return members.includes('a')
      ? Response.json({ error: 'too many records', retryAfterMs: 60000 }, { status: 429 })
      : Response.json({ accepted: [{ clientId: 'b1', ver: 1 }], dropped: [], gone: [] });
  });
  vi.stubGlobal('fetch', fetcher);
  try {
    await pushOutbox(repo);
    await pushOutbox(repo);
    expect(sent).toEqual([['a'], ['b']]);
    expect(await repo.listOutbox()).toMatchObject([{ clientId: 'a1' }]);
  } finally {
    vi.unstubAllGlobals();
  }
});

it('拒收后用完整权威状态清理缺失星级和熟练度，保留本机历史和其他成员待传', async () => {
  const { pullFamily } = await import('./family');
  const member = await mk('bear');
  const sibling = await mk('cat');
  for (const p of [member, sibling]) {
    await repo.saveResult(p.id, {
      session: { ...session(p.id, 1), clientId: p.id, ver: 1 },
      lesson: { id: '1-1', progress },
      keyStats: { f: stat },
      outbox: { clientId: p.id, ver: 1, memberId: p.id, rec: {} },
    });
  }
  await repo.setMeta('pullCursor', 12);
  await repo.ackOutbox([{ clientId: member.id, ver: 1, reason: 'bad record' }]);
  const fetcher = vi.fn(async () =>
    Response.json({
      members: [],
      progress: [],
      keyStats: [],
      records: [],
      deleted: [],
      cursor: 13,
    }),
  );
  vi.stubGlobal('fetch', fetcher);
  try {
    await pullFamily(repo);
    expect(fetcher).toHaveBeenCalledWith('/api/pull?since=0&paged=1', expect.anything());
    expect(await repo.getProgress(member.id)).toEqual({});
    expect(await repo.getKeyStats(member.id)).toEqual({});
    expect(await repo.listSessions(member.id)).toMatchObject([{ syncRejection: 'bad record' }]);
    expect(await repo.getProgress(sibling.id)).toMatchObject({ '1-1': progress });
    expect(await repo.listOutbox()).toMatchObject([{ clientId: sibling.id }]);
    await pullFamily(repo);
    expect(fetcher).toHaveBeenLastCalledWith(
      '/api/pull?since=13&paged=1&generation=base',
      expect.anything(),
    );
    expect(await repo.getProgress(member.id)).toEqual({});
  } finally {
    vi.unstubAllGlobals();
  }
});

it('同成员还有待传局时也清除被拒首过，只叠加待传课程和未确认按键', async () => {
  const { pullFamily } = await import('./family');
  const member = await mk('bear');
  const first = LESSONS.find((lesson) => lesson.id === '1-1')!;
  const second = LESSONS.find((lesson) => lesson.id === '1-2')!;
  await repo.commitPractice({
    session: { ...session(member.id, 1), clientId: 'rejected-run' },
    observations: [{ key: 'f', err: false, confusions: [] }],
    lesson: { ref: first, attempt: { stars: 3, accuracy: 1, wpm: 30 } },
  });
  await repo.commitPractice({
    session: { ...session(member.id, 2), refId: second.id, clientId: 'pending-run' },
    observations: [{ key: 'j', err: false, confusions: [] }],
    lesson: { ref: second, attempt: { stars: 2, accuracy: 1, wpm: 20 } },
  });
  await repo.ackOutbox([{ clientId: 'rejected-run', ver: 1, reason: 'bad record' }]);
  vi.stubGlobal('fetch', async () =>
    Response.json({
      members: [],
      progress: [],
      keyStats: [],
      records: [],
      deleted: [],
      cursor: 13,
    }),
  );
  try {
    await pullFamily(repo);
    const currentProgress = await repo.getProgress(member.id);
    expect(currentProgress[first.id]).toBeUndefined();
    expect(currentProgress[second.id]?.stars).toBe(2);
    const currentKeys = await repo.getKeyStats(member.id);
    expect(currentKeys.f).toBeUndefined();
    expect(currentKeys.j?.n).toBe(1);
    expect(await repo.listOutbox()).toMatchObject([{ clientId: 'pending-run' }]);
  } finally {
    vi.unstubAllGlobals();
  }
});

it('迟到的家长回执不会倒退相同 editedAt 的档案，也不覆盖待传音效', async () => {
  const member = await mk('bear');
  const newer = { ...member, memberVersion: 122, editedAt: 121, name: '新的昵称' };
  await repo.applyPull({
    members: [newer],
    progress: [],
    keyStats: [],
    records: [],
    deleted: [],
    cursor: 122,
  });
  await repo.patchSettings(member.id, { sound: false });
  await repo.mergeProfile({ ...newer, name: '旧的昵称', memberVersion: 121 });
  expect(await repo.listProfiles()).toMatchObject([
    { name: '新的昵称', memberVersion: 122, settings: { sound: false } },
  ]);
});

it('旧成员协议拒绝更早的编辑回执，同一时间回执仍可合入并保留离线音效', async () => {
  const member = await mk('bear');
  const remote = { ...member, editedAt: 122, name: '新的昵称' };
  await repo.applyPull({
    members: [remote],
    progress: [],
    keyStats: [],
    records: [],
    deleted: [],
    cursor: 122,
  });
  await repo.patchSettings(member.id, { sound: false });
  await repo.mergeProfile({ ...remote, editedAt: 121, name: '旧的昵称' });
  expect((await repo.listProfiles())[0]).toMatchObject({
    name: '新的昵称',
    settings: { sound: false },
  });
  await repo.mergeProfile({ ...remote, name: '相同时刻的合法响应' });
  expect((await repo.listProfiles())[0]).toMatchObject({
    name: '相同时刻的合法响应',
    settings: { sound: false },
  });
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

it('discardIncompleteAttempt 仅删除未完成尝试与匹配草稿，绝不删已完成历史成绩', async () => {
  const p = await mk('bear');
  const finishedId = crypto.randomUUID();
  const draftRunId = crypto.randomUUID();
  const otherRunId = crypto.randomUUID();
  const draftKey = `activity:${p.id}:shells` as const;

  await repo.commitPractice({
    session: { ...session(p.id, 1000), runId: finishedId, complete: true },
    observations: [],
  });
  await repo.commitPractice({
    session: { ...session(p.id, 2000), runId: draftRunId, complete: false },
    observations: [],
  });
  await repo.saveActivityDraft(draftKey, {
    id: 'shells',
    runId: draftRunId,
    profileId: p.id,
    startedAt: 2000,
    elapsedMs: 400,
    activityVer: 1,
    params: ['s', 'l'],
    payload: [[200, 's']],
    seed: 1,
  });

  // 即使误传已完成尝试的 runId，也不得删除已完成成绩
  await repo.discardIncompleteAttempt(finishedId, draftKey);
  expect((await repo.listSessions(p.id)).some((s) => s.clientId === finishedId)).toBe(true);
  expect(await repo.getMeta(draftKey)).toBeDefined();

  // 删除未完成尝试会清除其 session、outbox 与同 runId 草稿，但保留其他草稿和已完成记录
  await repo.discardIncompleteAttempt(draftRunId, draftKey);
  const remaining = await repo.listSessions(p.id);
  expect(remaining.map((s) => s.clientId)).toEqual([finishedId]);
  expect(await repo.hasOutbox(draftRunId)).toBe(false);
  expect(await repo.hasOutbox(finishedId)).toBe(true);
  expect(await repo.getMeta(draftKey)).toBeUndefined();

  await repo.saveActivityDraft(draftKey, {
    id: 'shells',
    runId: otherRunId,
    profileId: p.id,
    startedAt: 3000,
    elapsedMs: 100,
    activityVer: 1,
    params: ['d', 's'],
    payload: [],
    seed: 2,
  });
  await repo.discardIncompleteAttempt(draftRunId, draftKey);
  expect((await repo.getMeta(draftKey))?.runId).toBe(otherRunId);
});

it('异键对 activity-stash 与变式曝光单调保留按成员隔离', async () => {
  const [a, b] = await Promise.all([mk('bear'), mk('cat')]);
  const stashedRun = {
    id: 'shells',
    runId: crypto.randomUUID(),
    profileId: a.id,
    startedAt: 1000,
    elapsedMs: 500,
    activityVer: 1,
    params: ['d', 's'],
    payload: [[100, 'd']],
    seed: 7,
  };
  await repo.setMeta(`activity-stash:${a.id}`, { shells: stashedRun });
  expect((await repo.getMeta(`activity-stash:${a.id}`))?.shells).toEqual(stashedRun);
  expect(await repo.getMeta(`activity-stash:${b.id}`)).toBeUndefined();

  await repo.recordVariantExposure(a.id, 'shadow:shell:s7:t3', {
    concept: 'shadow-size',
    firstSeenAt: 100,
    hintExposed: true,
    firstPredictionCorrect: false,
  });
  // 后续同一变式不能把 hintExposed/firstPredictionCorrect 洗白回退
  const nextExp = await repo.recordVariantExposure(a.id, 'shadow:shell:s7:t3', {
    concept: 'shadow-size',
    firstSeenAt: 999,
    hintExposed: false,
    guidedDone: true,
    firstPredictionCorrect: true,
  });
  expect(nextExp['shadow:shell:s7:t3']).toEqual({
    concept: 'shadow-size',
    firstSeenAt: 100,
    hintExposed: true,
    guidedDone: true,
    firstPredictionCorrect: false,
  });
  expect(await repo.getVariantExposure(b.id)).toEqual({});

  await repo.dropProfile(a.id);
  expect(await repo.getMeta(`activity-stash:${a.id}`)).toBeUndefined();
  expect(await repo.getVariantExposure(a.id)).toEqual({});
});

it('两份草稿连续换邀请后刷新可分别恢复，且创作草稿副本支持跨玩法存取与删除', async () => {
  const [a] = await Promise.all([mk('bear')]);
  const dsRun = {
    id: 'shells',
    runId: 'run-ds',
    profileId: a.id,
    startedAt: 1000,
    elapsedMs: 400,
    activityVer: 1,
    params: ['d', 's'],
    payload: [[100, 'd']],
    seed: 1,
  };
  const slRun = {
    id: 'shells',
    runId: 'run-sl',
    profileId: a.id,
    startedAt: 2000,
    elapsedMs: 600,
    activityVer: 1,
    params: ['s', 'l'],
    payload: [[150, 's']],
    seed: 2,
  };
  await repo.setMeta(`activity-stash:${a.id}`, { shells: [slRun, dsRun] });
  const reloadedStash = await repo.getMeta(`activity-stash:${a.id}`);
  expect(
    Array.isArray(reloadedStash?.shells) ? reloadedStash.shells.map((r) => r.runId) : [],
  ).toEqual(['run-sl', 'run-ds']);

  // 纸条、接力、路书共用 creative-drafts 存储与删除
  await repo.saveCreativeDraftCopy(a.id, 'notes', {
    id: 'note-1',
    savedAt: 100,
    title: '第一行纸条',
    payload: { mode: 'write', id: 'note-1', to: '', text: '第一行\n第二行' },
  });
  await repo.saveCreativeDraftCopy(a.id, 'relay', {
    id: 'relay-1',
    savedAt: 200,
    title: '接力开头',
    payload: { thread: 't-1', pageId: '', order: 1, text: '从前有座海岛', writing: true },
  });
  await repo.saveCreativeDraftCopy(a.id, 'route-book', {
    id: 'rb-1',
    savedAt: 300,
    title: '海湾航线',
    payload: { tab: 'author', draft: { title: '海湾航线', lines: ['go 2', 'turn left'] } },
  });

  expect((await repo.listCreativeDraftCopies(a.id, 'notes'))[0]?.id).toBe('note-1');
  expect((await repo.listCreativeDraftCopies(a.id, 'relay'))[0]?.id).toBe('relay-1');
  expect((await repo.listCreativeDraftCopies(a.id, 'route-book'))[0]?.id).toBe('rb-1');

  await repo.deleteCreativeDraftCopy(a.id, 'route-book', 'rb-1');
  expect(await repo.listCreativeDraftCopies(a.id, 'route-book')).toEqual([]);

  // 真实仓储重放：先存较早 D/S，再存较新 S/L，最后主动切回较早 D/S
  const key = `activity:${a.id}:shells` as const;
  const stashKey = `activity-stash:${a.id}` as const;
  await repo.saveActivityDraft(key, dsRun);
  await repo.stashCurrentActivityDraft(key, stashKey, 'shells', dsRun.runId);
  await repo.saveActivityDraft(key, slRun);

  // saveActivityDraft 原有防迟到保护不会用较早的 D/S 覆盖较新的 S/L
  await repo.saveActivityDraft(key, dsRun);
  expect((await repo.getMeta(key))?.runId).toBe(slRun.runId);

  // 主动切换使用 activateStashedDraft：D/S 原子成为主存档，S/L 安全留在暂存区
  const swapped = await repo.activateStashedDraft(key, stashKey, 'shells', dsRun);
  expect(swapped.ok).toBe(true);
  expect((await repo.getMeta(key))?.runId).toBe(dsRun.runId);
  const afterStash = await repo.getMeta(stashKey);
  expect(Array.isArray(afterStash?.shells) ? afterStash.shells.map((r) => r.runId) : []).toEqual([
    slRun.runId,
  ]);
});

it('showcase 与 errands 按成员隔离，合并不串板且取最早 done/最新 readingMode', async () => {
  const [a, b] = await Promise.all([mk('bear'), mk('cat')]);
  const aUpdated = await repo.saveShowcase(a.id, [
    'first-lesson',
    'first-lesson',
    'island-shell-postman',
    'comeback',
    'stars-30',
    'first-3star',
    'stars-100',
  ]);
  expect(aUpdated.showcase).toEqual([
    'first-lesson',
    'island-shell-postman',
    'comeback',
    'stars-30',
    'first-3star',
  ]);
  expect((await repo.listProfiles()).find((p) => p.id === b.id)?.showcase).toBeUndefined();

  await repo.updateErrands(a.id, {
    doneId: 'shells',
    doneAt: 2000,
    dismissKey: 'milestone:beat',
    dismissYmd: '2026-12-08',
  });
  const aDoneEarlier = await repo.updateErrands(a.id, { doneId: 'shells', doneAt: 1200 });
  expect(aDoneEarlier.errands?.done?.shells).toBe(1200);
  expect(aDoneEarlier.errands?.dismissedDay?.['milestone:beat']).toBe('2026-12-08');
  expect((await repo.listProfiles()).find((p) => p.id === b.id)?.errands).toBeUndefined();

  const remoteA: Profile = {
    ...aDoneEarlier,
    errands: {
      done: { shells: 900, beat: 3000 },
      dismissedDay: { 'milestone:dive': '2026-12-09' },
    },
    errandsAt: (aDoneEarlier.errandsAt ?? 0) + 10,
    settings: { ...aDoneEarlier.settings, readingMode: 'visual' },
    readingModeAt: 5000,
  };
  const merged = await repo.mergeProfile(remoteA);
  expect(merged?.errands?.done).toEqual({ shells: 900, beat: 3000 });
  expect(merged?.errands?.dismissedDay).toEqual({ 'milestone:dive': '2026-12-09' });
  expect(merged?.settings.readingMode).toBe('visual');
});

describe('试衣间主题购买', () => {
  /** 用首次通关的真实计币规则建立余额，不写虚拟余额字段。 */
  async function fund(balance: number) {
    const child = await mk('bear');
    await repo.saveResult(child.id, {
      session: { ...session(child.id, 1000), score: balance * 50 },
    });
    expect(coinsFor(await repo.listCoinRecords(child.id), child.id)).toBe(balance);
    return child;
  }

  it('家庭混合订单不回退旧扣币协议，拒购返还余额并保留其间的新选择', async () => {
    repo = new Repo(await openDb({}, familyDbName('fitting-fake')));
    const child = await fund(360);
    const pendingKey = `fitting-orders:${child.id}` as const;
    await repo.setIslandStyle(child.id, { keyboard: 2 }, [2], {
      wear: { head: 'straw-hat' },
      purchase: ['straw-hat'],
    });
    const [first] = (await repo.getMeta(pendingKey))!.pending;
    expect(first?.items).toEqual(['theme-2', 'straw-hat']);
    const reject = { id: first!.id, status: 'insufficient-balance', spent: 0 };
    const oldReply = {
      id: child.id,
      badges: {},
      settings: {},
      wearAt: 0,
      islandStyle: {},
      islandStyleAt: 0,
    };
    let legacy = true;
    const calls = vi.fn(async (_url: string, init: RequestInit) => {
      const { members } = JSON.parse(String(init.body));
      expect(members[0].badges).toEqual({});
      expect(members[0].fittingOrders).toEqual([first]);
      if (!legacy) {
        // 请求在途时，另一个窗口在同一个家庭库保存第二笔及新的搭配难度。
        const other = new Repo(await openDb({}, familyDbName('fitting-fake')));
        try {
          await other.setIslandStyle(child.id, { keyboard: 2, difficulty: 1 }, undefined, {
            wear: { neck: 'scarf' },
            purchase: ['scarf'],
          });
        } finally {
          other.db.close();
        }
      }
      return Response.json({
        gone: [],
        members: [legacy ? oldReply : { ...oldReply, memberVersion: 5, fittingOrders: [reject] }],
      });
    });
    vi.stubGlobal('fetch', calls);
    try {
      await pushOutbox(repo);
      expect((await repo.getMeta(pendingKey))?.pending).toEqual([first]);
      expect((await repo.listProfiles())[0]?.badges).toHaveProperty('own:straw-hat');
      // 旧标签页读取公共档案，收不到新订单的拟购标记。清理普通待办也不能清掉订单。
      const legacyProfile = (await repo.db.get('profiles', child.id))!;
      expect(legacyProfile.badges?.['own:straw-hat']).toBeUndefined();
      expect(legacyProfile.badges?.['own:theme-2']).toBeUndefined();
      await repo.db.put('profiles', {
        ...legacyProfile,
        settings: { ...legacyProfile.settings, wear: {} },
        wearAt: 0,
        islandStyle: undefined,
        islandStyleAt: 0,
      });
      await repo.setMeta('dirtyMembers', {});
      expect((await repo.countSyncItems()).members).toBe(1);
      legacy = false;
      await pushOutbox(repo);
      expect(calls).toHaveBeenCalledTimes(2);
      expect(await repo.getMeta(pendingKey)).toMatchObject({
        pending: [{ items: ['scarf'] }],
        receipt: reject,
      });
      const [saved] = await repo.listProfiles();
      expect(saved?.settings.wear).toEqual({ neck: 'scarf' });
      expect(saved?.islandStyle?.difficulty).toBe(1);
      expect(saved?.badges).toEqual({ 'own:scarf': expect.any(Number) });
      expect(coinsFor(await repo.listCoinRecords(child.id), child.id, saved?.badges)).toBe(320);
    } finally {
      vi.unstubAllGlobals();
      repo.db.close();
    }
  });

  it.each(['同批回包', '分两次回包'] as const)(
    '先拒绝高价套装再确认低价单件（%s），保留整轮回执摘要且重放不重复计数',
    async (delivery) => {
      repo = new Repo(await openDb({}, familyDbName(`mixed-fitting-receipts-${delivery}`)));
      try {
        const child = await fund(360);
        await repo.setIslandStyle(child.id, { keyboard: 2 }, [2]);
        const first = await repo.listDirtyMembers();
        await repo.setIslandStyle(child.id, undefined, undefined, {
          wear: { neck: 'scarf' },
          purchase: ['scarf'],
        });
        const key = `fitting-orders:${child.id}` as const;
        const [expensive, cheap] = (await repo.getMeta(key))!.pending;
        const denial = { id: expensive!.id, status: 'insufficient-balance', spent: 0 } as const;
        const purchase = { id: cheap!.id, status: 'accepted', spent: 40 } as const;
        if (delivery === '分两次回包') {
          await repo.confirmMemberState(first, [
            {
              id: child.id,
              memberVersion: 7,
              badges: {},
              settings: { wear: {} },
              wearAt: 0,
              islandStyle: {},
              islandStyleAt: 0,
              fittingOrders: [denial],
            },
          ]);
          expect(await repo.getMeta(key)).toMatchObject({
            pending: [{ id: cheap!.id }],
            summary: { accepted: 0, rejected: 1, spent: 0 },
          });
        }
        const submitted = await repo.listDirtyMembers();
        const acks = [
          {
            id: child.id,
            memberVersion: 8,
            badges: { 'own:scarf': 8 },
            settings: { wear: { neck: 'scarf' as const } },
            wearAt: cheap!.wearAt,
            islandStyle: {},
            islandStyleAt: 0,
            fittingOrders: delivery === '同批回包' ? [denial, purchase] : [purchase],
          },
        ];
        await repo.confirmMemberState(submitted, acks);
        await repo.confirmMemberState(submitted, acks);
        expect(await repo.getMeta(key)).toMatchObject({
          pending: [],
          receipt: { id: cheap!.id, status: 'accepted' },
          summary: { accepted: 1, rejected: 1, spent: 40, reasons: { 'insufficient-balance': 1 } },
        });
        expect((await repo.listProfiles())[0]?.badges).toEqual({ 'own:scarf': 8 });
        expect(await repo.listDirtyMembers()).toEqual([]);
      } finally {
        repo.db.close();
      }
    },
  );

  it('后续免费换装与拒购订单同批到达时，独立设置会补传', async () => {
    repo = new Repo(await openDb({}, familyDbName('fitting-coalesced')));
    const child = await fund(360);
    await repo.updateProfile({ ...child, badges: { 'own:scarf': 1 } });
    await repo.setIslandStyle(child.id, { keyboard: 2 }, [2], {
      wear: { head: 'straw-hat' },
      purchase: ['straw-hat'],
    });
    const initial = (await repo.getMeta(`fitting-orders:${child.id}`))!.pending[0]!;
    await repo.setIslandStyle(child.id, { keyboard: 2, difficulty: 1 }, undefined, {
      wear: { neck: 'scarf' },
      purchase: [],
    });
    const stored = {
      id: child.id,
      memberVersion: 5,
      badges: { 'own:scarf': 1 },
      settings: { wear: {} },
      wearAt: 0,
      islandStyle: {},
      islandStyleAt: 0,
    };
    const sync = vi.fn(async (_path: string, options: RequestInit) => {
      const [member] = JSON.parse(String(options.body)).members;
      if (member.fittingOrders)
        return Response.json({
          gone: [],
          members: [
            {
              ...stored,
              fittingOrders: [{ id: initial.id, status: 'insufficient-balance', spent: 0 }],
            },
          ],
        });
      expect(member.wear).toEqual({ neck: 'scarf' });
      expect(member.islandStyle).toEqual({ keyboard: 0, difficulty: 1 });
      return Response.json({
        gone: [],
        members: [
          {
            ...stored,
            memberVersion: 6,
            settings: { wear: member.wear },
            wearAt: member.wearAt,
            islandStyle: member.islandStyle,
            islandStyleAt: member.islandStyleAt,
          },
        ],
      });
    });
    vi.stubGlobal('fetch', sync);
    try {
      await pushOutbox(repo);
      const [retry] = await repo.listDirtyMembers();
      expect(retry?.fittingOrders).toEqual([]);
      expect(retry?.profile.settings.wear).toEqual({ neck: 'scarf' });
      expect(retry?.profile.islandStyle).toEqual({ keyboard: 0, difficulty: 1 });
      await pushOutbox(repo);
      expect(sync).toHaveBeenCalledTimes(2);
      expect(await repo.listDirtyMembers()).toEqual([]);
    } finally {
      vi.unstubAllGlobals();
      repo.db.close();
    }
  });

  it('同款个性键帽按键位收费，跨标签页重买原键不扣币，余额不足时不更改键盘', async () => {
    const child = await fund(100);
    const other = new Repo(await openDb());
    const attempts = await Promise.all([
      repo.applyIndividualKeycap(child.id, 'KeyF', 'pixel-heart'),
      other.applyIndividualKeycap(child.id, 'KeyF', 'pixel-heart'),
    ]);
    expect(attempts.map(({ spent }) => spent).sort()).toEqual([0, 50]);
    expect((await repo.applyIndividualKeycap(child.id, 'KeyJ', 'pixel-heart')).spent).toBe(50);
    await expect(repo.applyIndividualKeycap(child.id, 'KeyK', 'pixel-heart')).rejects.toThrow(
      '还差 50',
    );
    await expect(repo.applyIndividualKeycap(child.id, 'Escape', 'pixel-heart')).rejects.toThrow(
      '键帽选项无效',
    );
    await repo.applyIndividualKeycap(child.id, 'KeyF', null);
    expect((await repo.applyIndividualKeycap(child.id, 'KeyF', 'pixel-heart')).spent).toBe(0);
    const [profile] = await repo.listProfiles();
    expect(profile?.settings.individualKeycaps).toEqual({
      KeyF: { design: 'pixel-heart', at: expect.any(Number) },
      KeyJ: { design: 'pixel-heart', at: expect.any(Number) },
    });
    expect(coinsFor(await repo.listCoinRecords(child.id), child.id, profile?.badges)).toBe(0);
  });

  it('同步拒购时恢复那个键，保留等待回执时在另一个键位的购买', async () => {
    const child = await fund(100);
    await repo.applyIndividualKeycap(child.id, 'KeyF', 'pixel-heart');
    const sent = await repo.listDirtyMembers();
    await repo.applyIndividualKeycap(child.id, 'KeyJ', 'pixel-heart');
    await repo.confirmMemberState(sent, [
      {
        id: child.id,
        badges: {},
        settings: { individualKeycaps: {} },
      },
    ]);
    const [retry] = await repo.listDirtyMembers();
    expect(retry?.profile.settings.individualKeycaps).toEqual({
      KeyJ: { design: 'pixel-heart', at: expect.any(Number) },
    });
    expect(retry?.profile.badges).toEqual({ 'own:key-art:KeyJ:pixel-heart': expect.any(Number) });
    const reset = await repo.setIslandStyle(child.id, {}, undefined, {
      wear: {},
      purchase: [],
      clearKeycaps: true,
    });
    expect(reset.settings.individualKeycaps?.KeyJ?.design).toBeNull();
    expect(reset.badges).toEqual(retry?.profile.badges);
  });

  it('前两套免费，主题按编号去重，旧版已穿部位可以保留但不能挪用', async () => {
    expect(themeItems.map((item) => item.price)).toEqual(themePrices.slice(2));
    expect(
      missingThemes({ keyboard: 0, island: 1, mascot: 0, tone: 3, sound: 2 }, undefined),
    ).toEqual([]);
    const style = { keyboard: 2, island: 3, mascot: 2 };
    expect(missingThemes(style, {})).toEqual([2, 3]);
    expect(missingThemes(style, { 'own:theme-3': 0 }, { keyboard: 2 })).toEqual([2]);
    const p = await mk('bear');
    await repo.updateProfile({ ...p, islandStyle: { keyboard: 7 }, islandStyleAt: 1 });
    await repo.setIslandStyle(p.id, { keyboard: 7, difficulty: 1 });
    await expect(repo.setIslandStyle(p.id, { mascot: 7 })).rejects.toThrow('购买');
    await repo.setIslandStyle(p.id, {});
    await expect(repo.setIslandStyle(p.id, { keyboard: 7 })).rejects.toThrow('购买');
    expect((await repo.listProfiles())[0]?.badges).toBeUndefined();
  });

  it('只接受与当前缺少的主题完全相同的购买清单，无效和余额不足都整单不落库', async () => {
    const child = await fund(520);
    const mixed = { keyboard: 2, island: 3, mascot: 2 };
    for (const purchase of [
      undefined,
      [],
      [2],
      [3, 3],
      [2, 3, 4],
      [2, 1],
      [3, -1],
      [12, 3],
      [2, 3.5],
    ]) {
      await expect(repo.setIslandStyle(child.id, mixed, purchase)).rejects.toThrow();
    }
    await expect(repo.setIslandStyle(child.id, { keyboard: 2, island: 4 }, [2, 4])).rejects.toThrow(
      '贝壳币',
    );
    expect((await repo.listProfiles())[0]).toEqual(child);
    expect(await repo.listDirtyMembers()).toEqual([]);
    const updated = await repo.setIslandStyle(child.id, mixed, [3, 2]);
    expect(updated.islandStyle).toEqual(mixed);
    expect(updated.badges).toEqual({
      'own:theme-2': expect.any(Number),
      'own:theme-3': updated.badges!['own:theme-2'],
    });
    const rows = await repo.listCoinRecords(child.id);
    expect(coinsFor(rows, child.id, updated.badges)).toBe(0);
    await expect(repo.setIslandStyle(child.id, mixed, [2, 3])).rejects.toThrow();
    const worn = await repo.setIslandStyle(child.id, { keyboard: 3, mascot: 3, island: 2 });
    expect(worn.badges).toEqual(updated.badges);
    expect(await repo.buyItem(child.id, SHOP[0])).toBeUndefined();
  });

  it('免费姿势无需购买，付费姿势应用一次扣币，之后可免费换回', async () => {
    const child = await fund(50);
    const savePose = (pose: string, purchase: string[] = []) =>
      repo.setIslandStyle(child.id, undefined, undefined, { wear: { pose }, purchase });
    const hello = await savePose('pose-hello');
    expect(hello.settings.wear).toEqual({ pose: 'pose-hello' });
    expect(hello.badges ?? {}).toEqual({});
    await expect(savePose('pose-confident')).rejects.toThrow('购买清单');
    const confident = await savePose('pose-confident', ['pose-confident']);
    expect(confident.badges).toEqual({ 'own:pose-confident': expect.any(Number) });
    await savePose('pose-relaxed');
    const reapplied = await savePose('pose-confident');
    expect(reapplied.settings.wear).toEqual({ pose: 'pose-confident' });
    expect(reapplied.badges).toEqual(confident.badges);
    expect(coinsFor(await repo.listCoinRecords(child.id), child.id, reapplied.badges)).toBe(0);
  });

  it('套装单件可以独立购买，买套装时直接穿上随附单件', async () => {
    const child = await fund(336);
    const wear = { head: 'orchard-cap', neck: 'orchard-leaf-bow' } as const;
    const standalone = await repo.setIslandStyle(child.id, undefined, undefined, {
      wear: { head: wear.head },
      purchase: [wear.head],
    });
    expect(standalone.badges).toEqual({ 'own:orchard-cap': expect.any(Number) });
    const mixed = await repo.setIslandStyle(child.id, { keyboard: 2 }, [2], {
      wear,
      purchase: [],
    });
    expect(mixed.settings.wear).toEqual(wear);
    expect(mixed.badges).toEqual({ ...standalone.badges, 'own:theme-2': expect.any(Number) });
    expect(coinsFor(await repo.listCoinRecords(child.id), child.id, mixed.badges)).toBe(1);
  });

  it('套装与单件按合计余额确认，一次购入并穿戴，摘下再穿不重复扣币', async () => {
    const child = await fund(390);
    const next = { keyboard: 2, mascot: 2, island: 2, difficulty: 1 };
    const wear = { head: 'straw-hat', keycap: 'coral-pink' } as const;
    const fitting = { wear, purchase: ['coral-pink', 'straw-hat'] };
    const saved = await repo.setIslandStyle(child.id, next, [2], fitting);
    expect(saved.settings.wear).toEqual(wear);
    expect(saved.islandStyle).toEqual(next);
    expect(saved.badges).toEqual({
      'own:theme-2': expect.any(Number),
      'own:straw-hat': expect.any(Number),
      'own:coral-pink': expect.any(Number),
    });
    expect(coinsFor(await repo.listCoinRecords(child.id), child.id, saved.badges)).toBe(0);
    const removed = await repo.setIslandStyle(child.id, undefined, undefined, {
      wear: { head: null },
      purchase: [],
    });
    expect(removed.settings.wear).toEqual({ keycap: 'coral-pink' });
    expect(removed.wearAt).toBeGreaterThan(saved.wearAt!);
    expect(removed.islandStyle).toEqual(next);
    expect(removed.islandStyleAt).toBe(saved.islandStyleAt);
    const again = await repo.setIslandStyle(child.id, undefined, undefined, {
      wear,
      purchase: [],
    });
    expect(again.settings.wear).toEqual(wear);
    expect(again.badges).toEqual(saved.badges);
    await expect(repo.setIslandStyle(child.id, undefined, undefined, fitting)).rejects.toThrow(
      '重新确认',
    );
  });

  it('套装够买但整单超支、部位不符、漏确认或重复确认都不写入任何变化', async () => {
    const child = await fund(260);
    const buy = (head: string, ...purchase: string[]) =>
      repo.setIslandStyle(child.id, { island: 2 }, [2], { wear: { head }, purchase });
    await expect(buy('straw-hat', 'straw-hat')).rejects.toThrow('还差 10');
    await expect(buy('goggles', 'goggles')).rejects.toThrow('部位无效');
    await expect(buy('unknown')).rejects.toThrow('部位无效');
    await expect(buy('straw-hat')).rejects.toThrow('重新确认');
    await expect(buy('straw-hat', 'bow')).rejects.toThrow('重新确认');
    await expect(buy('straw-hat', 'straw-hat', 'straw-hat')).rejects.toThrow('重新确认');
    expect((await repo.listProfiles())[0]).toEqual(child);
    expect(await repo.listDirtyMembers()).toEqual([]);
  });

  it('只有单件时不创建主题偏好，在各标签页最新装扮上合并，未购买的其他成员不能借穿', async () => {
    const child = await fund(70);
    const sibling = await mk('bear');
    const other = new Repo(await openDb());
    try {
      await Promise.all([
        repo.setIslandStyle(child.id, undefined, undefined, {
          wear: { head: 'straw-hat' },
          purchase: ['straw-hat'],
        }),
        other.setIslandStyle(child.id, undefined, undefined, {
          wear: { neck: 'scarf' },
          purchase: ['scarf'],
        }),
      ]);
      const [saved] = await repo.listDirtyMembers();
      expect(saved!.profile.settings.wear).toEqual({ head: 'straw-hat', neck: 'scarf' });
      expect(saved!.profile.islandStyleAt).toBeUndefined();
      expect(saved!.profile.islandStyle).toBeUndefined();
      const fitting = { wear: { head: 'straw-hat' }, purchase: [] };
      await expect(other.setIslandStyle(sibling.id, undefined, undefined, fitting)).rejects.toThrow(
        '重新确认',
      );
      expect((await repo.listProfiles()).find((p) => p.id === sibling.id)).toEqual(sibling);
    } finally {
      other.db.close();
    }
  });

  it('季节单件校验上架时间及 3-6，入手后跨季仍可穿戴', async () => {
    const child = await fund(100);
    const now = vi.spyOn(Date, 'now').mockReturnValue(Date.UTC(2026, 11, 15));
    try {
      const buy = (hand: string) =>
        repo.setIslandStyle(child.id, undefined, undefined, { wear: { hand }, purchase: [hand] });
      await expect(buy('winter-star')).rejects.toThrow('3-6');
      await repo.saveResult(child.id, {
        session: session(child.id, 2000),
        lesson: { id: '3-6', progress },
      });
      await expect(buy('summer-shell')).rejects.toThrow('下架');
      const saved = await buy('winter-star');
      expect(saved.settings.wear).toEqual({ hand: 'winter-star' });
      now.mockReturnValue(Date.UTC(2027, 6, 15));
      await repo.setIslandStyle(child.id, undefined, undefined, {
        wear: { hand: null },
        purchase: [],
      });
      const again = await repo.setIslandStyle(child.id, undefined, undefined, {
        wear: { hand: 'winter-star' },
        purchase: [],
      });
      expect(again.settings.wear).toEqual(saved.settings.wear);
      expect(again.badges).toEqual(saved.badges);
    } finally {
      now.mockRestore();
    }
  });

  it('迟到的拒购回执恢复旧单件和心愿资格，保留其间选中的其他部位和新难度', async () => {
    const p = await fund(360);
    await repo.updateProfile({
      ...p,
      badges: { 'own:bow': 1 },
      settings: { ...p.settings, wear: { head: 'bow' } },
      wearAt: 1,
      wish: 'straw-hat',
      wishAt: 1,
    });
    await repo.setIslandStyle(p.id, { keyboard: 2 }, [2], {
      wear: { head: 'straw-hat' },
      purchase: ['straw-hat'],
    });
    const sent = await repo.listDirtyMembers();
    const newer = await repo.setIslandStyle(p.id, { keyboard: 2, difficulty: 1 }, undefined, {
      wear: { neck: 'scarf' },
      purchase: ['scarf'],
    });
    await repo.confirmMemberState(sent, [
      {
        id: p.id,
        settings: { wear: { head: 'bow' } },
        wearAt: 1,
        badges: { 'own:bow': 1 },
        islandStyleAt: 0,
        islandStyle: {},
        wish: 'straw-hat',
        wishAt: 1,
      },
    ]);
    const [retry] = await repo.listDirtyMembers();
    expect(retry!.profile.settings.wear).toEqual({ head: 'bow', neck: 'scarf' });
    expect(retry!.profile.wearAt).toBe(newer.wearAt);
    expect(retry!.profile.islandStyle).toEqual({ keyboard: 0, difficulty: 1 });
    expect(retry!.profile.wish).toBe('straw-hat');
    expect(retry!.profile.badges).toEqual({
      'own:bow': 1,
      'own:scarf': newer.badges!['own:scarf'],
    });
  });

  it('两个标签页只花一次，同名成员不能借用余额或已购标记', async () => {
    const child = await fund(300);
    const sibling = await mk('bear');
    const other = new Repo(await openDb());
    try {
      const result = await Promise.allSettled([
        repo.setIslandStyle(child.id, { island: 2 }, [2]),
        other.setIslandStyle(child.id, { keyboard: 3 }, [3]),
      ]);
      expect(result.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      const [submitted] = await repo.listDirtyMembers();
      expect(submitted!.profile.id).toBe(child.id);
      const badges = submitted!.profile.badges!;
      expect(Object.keys(badges)).toHaveLength(1);
      const index = badges['own:theme-2'] ? 2 : 3;
      expect(coinsFor(await other.listCoinRecords(child.id), child.id, badges)).toBe(
        300 - themePrices[index],
      );
      await expect(other.setIslandStyle(sibling.id, { island: index })).rejects.toThrow('购买');
      await expect(other.setIslandStyle(sibling.id, { island: index }, [index])).rejects.toThrow(
        '贝壳币',
      );
      expect((await repo.listProfiles()).find((p) => p.id === sibling.id)).toEqual(sibling);
    } finally {
      other.db.close();
    }
  });

  it('首次购买被云端拒绝时退回默认外观和余额，并合并别处的已购单件', async () => {
    const p = await fund(240);
    await repo.setIslandStyle(p.id, { island: 2 }, [2]);
    await repo.confirmMemberState(await repo.listDirtyMembers(), [
      {
        id: p.id,
        settings: {},
        badges: { 'own:straw-hat': 1 },
        islandStyle: {},
        islandStyleAt: 0,
      },
    ]);
    const [saved] = await repo.listProfiles();
    expect(saved).not.toHaveProperty('islandStyle');
    expect(saved).not.toHaveProperty('islandStyleAt');
    expect(saved?.badges).toEqual({ 'own:straw-hat': 1 });
    expect(coinsFor(await repo.listCoinRecords(p.id), p.id, saved?.badges)).toBe(210);
    expect(await repo.listDirtyMembers()).toEqual([]);
  });

  it('连续两笔购买时间不同，旧拒绝回执只撤回被拒部位，保留后续选择继续同步', async () => {
    const p = await fund(520);
    const now = vi.spyOn(Date, 'now').mockReturnValue(8000);
    try {
      await repo.setIslandStyle(p.id, { keyboard: 2 }, [2]);
      const pending = await repo.listDirtyMembers();
      const next = await repo.setIslandStyle(p.id, { keyboard: 2, island: 3, difficulty: 1 }, [3]);
      expect(next.badges!['own:theme-3']).toBeGreaterThan(next.badges!['own:theme-2']!);
      await repo.confirmMemberState(pending, [
        {
          id: p.id,
          settings: {},
          badges: {},
          islandStyle: { keyboard: 1 },
          islandStyleAt: 7000,
        },
      ]);
      const [retry] = await repo.listDirtyMembers();
      expect(retry!.profile.islandStyle).toEqual({ keyboard: 1, island: 3, difficulty: 1 });
      expect(retry!.profile.badges).toEqual({ 'own:theme-3': next.badges!['own:theme-3'] });
    } finally {
      now.mockRestore();
    }
  });
});
