// 成员硬删除要覆盖本机历史快照、离线排行和并发写入。by AI.Coding
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { leaderboard } from '../engine/metrics';
import { emptyProgress } from '../engine/progress';
import { openDb, type SessionRec } from './db';
import { Repo, type ExportData } from './repo';
import { prepareMemberArchive } from './member-archive';

const members = [
  { id: 'child-a', avatar: 'bear', nickname: '小明' },
  { id: 'child-b', avatar: 'cat', nickname: '小明' },
];
let repo: Repo;

/** 两个同名孩子均有成绩，只能按 ID 识别归属。 */
function session(profileId: string, startedAt = 1): SessionRec {
  return {
    profileId,
    startedAt,
    kind: 'lesson',
    refId: '1-1',
    durationMs: 60000,
    complete: true,
    targetChars: 100,
    firstTryCorrect: 95,
    extraErrors: 2,
    accuracy: 0.95,
    cpm: 100,
    wpm: 20,
    maxCombo: 30,
    perKey: {},
  };
}

beforeEach(async () => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  repo = new Repo(await openDb());
  for (const { id, avatar, nickname } of members) {
    await repo.updateProfile({
      id,
      avatar,
      name: nickname,
      createdAt: 1,
      settings: { sound: true, voice: false, animations: true },
    });
    await repo.saveResult(id, {
      session: session(id),
      lesson: { id: '1-1', progress: { ...emptyProgress(), stars: 2 } },
      keyStats: { f: { emaErr: 0.1, emaMs: 400, n: 50, confusions: {}, updatedAt: 1 } },
    });
  }
});

afterEach(() => {
  repo.db.close();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('逐份清除已删孩子的四类快照记录，保留同名孩子每次备份时的原始成绩', async () => {
  await repo.snapshot();
  await repo.saveResult('child-b', { session: session('child-b', 2) });
  await repo.snapshot();
  const before = (await repo.getMeta('snapshots'))!;
  await repo.setMeta('lastMemberId', 'child-a');
  await repo.dropProfile('child-a');
  expect(await repo.getMeta('lastMemberId')).toBeUndefined();
  const snapshots = (await repo.getMeta('snapshots'))!;
  expect(snapshots.map((s) => s.at)).toEqual(before.map((s) => s.at));
  for (const [i, snap] of snapshots.entries()) {
    const old: ExportData = JSON.parse(before[i]!.json);
    expect(JSON.parse(snap.json)).toEqual({
      ...old,
      profiles: old.profiles.filter((p) => p.id === 'child-b'),
      progress: old.progress.filter((p) => p.profileId === 'child-b'),
      keyStats: old.keyStats.filter((p) => p.profileId === 'child-b'),
      sessions: old.sessions.filter((p) => p.profileId === 'child-b'),
    });
  }
});

it('只失效含该成员的周榜，保留其他周及上次选中的另一个孩子，拒绝迟到旧榜回写', async () => {
  const affected = { at: 1, data: leaderboard(members, [], 1) };
  const other = { at: 2, data: leaderboard(members.slice(1), [], 1) };
  await repo.cacheBoard('board:f:1', affected);
  await repo.cacheBoard('board:f:2', other);
  await repo.cacheBoard('board:f:3', {
    at: 3,
    data: { weekStart: 1, speed: [], accuracy: [], score: affected.data.score },
  });
  await repo.setMeta('lastMemberId', 'child-b');
  await repo.dropProfile('child-a');
  expect(await repo.getMeta('board:f:1')).toBeUndefined();
  expect(await repo.getMeta('board:f:3')).toBeUndefined();
  expect(await repo.getMeta('board:f:2')).toEqual(other);
  expect(await repo.getMeta('lastMemberId')).toBe('child-b');
  await repo.cacheBoard('board:f:1', affected);
  expect(await repo.getMeta('board:f:1')).toBeUndefined();
});

it('另一窗口在删除前启动自动备份，不会在删除后写回过期快照', async () => {
  const other = new Repo(await openDb());
  try {
    await Promise.all([other.snapshot(), repo.dropProfile('child-a')]);
    const snapshots = (await repo.getMeta('snapshots'))!;
    expect(snapshots).toHaveLength(1);
    expect(snapshots[0]!.json).not.toContain('child-a');
    expect(snapshots[0]!.json).toContain('child-b');
  } finally {
    other.db.close();
  }
});

it('过期增量不能删档，最新删除与游标一起生效，旧数据和快照均不能复活成员', async () => {
  const other = new Repo(await openDb());
  const before = await repo.exportAll();
  const empty = { members: [], progress: [], keyStats: [], records: [], deleted: [] };
  try {
    await repo.snapshot();
    await repo.applyPull({ ...empty, cursor: 102 });
    await other.applyPull({ ...empty, cursor: 101, deleted: ['child-a'] });
    expect(await repo.listProfiles()).toHaveLength(2);
    expect((await repo.getMeta('snapshots'))![0]!.json).toContain('child-a');
    await repo.applyPull({ ...empty, cursor: 103, deleted: ['child-a'] });
    await other.applyPull({
      ...empty,
      cursor: 102,
      members: before.profiles,
      progress: before.progress,
    });
    expect(await other.getMeta('pullCursor')).toBe(103);
    expect(await other.listProfiles()).toMatchObject([{ id: 'child-b' }]);
    expect(await other.listSessions('child-a')).toEqual([]);
    expect((await other.getMeta('snapshots'))![0]!.json).not.toContain('child-a');
  } finally {
    other.db.close();
  }
});

const draft = {
  id: 'shells',
  profileId: 'child-a',
  runId: 'run-a',
  startedAt: 3,
  elapsedMs: 100,
  activityVer: 1,
  params: [],
  payload: [],
  seed: 2,
};
const work = {
  familyId: 'family',
  memberId: 'child-a',
  id: 'work-a',
  type: 'creation',
  json: { text: '新作品' },
  deleted: false,
};

/** 模拟已下载并正确回读的本次文件，不请求真实服务器。 */
async function verifiedArchive(onDelete: (signal: AbortSignal) => Promise<Response>) {
  const profile = await repo.db.get('profiles', 'child-a');
  const data = {
    profile,
    familyId: 'family',
    sessions: [],
    familyItems: [],
    progress: [],
    keyStats: [],
  };
  vi.stubGlobal('fetch', async (_url: string, init: RequestInit) =>
    init.method === 'DELETE' ? onDelete(init.signal!) : Response.json({ revision: 'rev-1', data }),
  );
  const archive = await prepareMemberArchive(repo, 'family', 'child-a');
  expect(await archive.matches(archive.file)).toBe(true);
  return archive;
}

/** 验证来自旧窗口的不同写入路径都在写入事务内检查保护状态。 */
async function blockedWrites(other: Repo) {
  const id = 'child-a';
  const key = 'activity:child-a:shells';
  const writes = [
    other.commitPractice({ session: session(id, 4), observations: [] }),
    other.saveResult(id, { session: session(id, 5) }),
    other.saveActivityDraft(key, draft),
    other.activateStashedDraft(key, 'activity-stash:child-a', 'shells', draft),
    other.saveRainDraft('rain:child-a:letters', {
      runId: 'rain',
      startedAt: 3,
      elapsed: 10,
      evidence: { v: 1, seed: 1, keys: ['f'], events: [] },
    }),
    other.setMeta('postcard:child-a', undefined),
    other.saveCreativeDraftCopy(id, 'notes', { id: 'copy', savedAt: 3, payload: {} }),
    other.saveFamilyItem(work),
    other.patchSettings(id, { sound: false }),
  ];
  for (const result of await Promise.allSettled(writes)) {
    expect(result).toMatchObject({ status: 'rejected' });
  }
  expect(await other.countOutbox()).toBe(0);
  expect(await other.getMeta(key)).toBeUndefined();
  expect(await other.listFamilyItems()).toHaveLength(0);
}

it('最终核对到远端响应期间只拦被删成员，删除后拒绝另一窗口及过期增量复活其记录', async () => {
  const other = new Repo(await openDb());
  const old = await repo.exportAll();
  try {
    const archive = await verifiedArchive(async () => {
      await blockedWrites(other);
      await other.saveResult('child-b', { session: session('child-b', 8) });
      expect(await other.listSessions('child-a')).toHaveLength(1);
      return Response.json({});
    });
    await expect(archive.remove(new AbortController(), () => true)).resolves.toBe(true);
    await other.applyPull({
      members: old.profiles,
      progress: old.progress,
      keyStats: old.keyStats,
      records: [{ ...session('child-a', 6), memberId: 'child-a', clientId: 'late' }],
      deleted: [],
      cursor: 2,
      familyItems: [{ ...work, ver: 1, createdAt: 1, updatedAt: 1 }],
    });
    await blockedWrites(other);
    expect(JSON.stringify(await other.exportAll())).not.toContain('child-a');
    expect(await other.listSessions('child-b')).toHaveLength(2);
  } finally {
    other.db.close();
  }
});

it('核对前已经排队的草稿令备份失效，不发 DELETE 并恢复写入', async () => {
  const send = vi.fn();
  const archive = await verifiedArchive(send);
  const write = repo.saveActivityDraft('activity:child-a:shells', draft);
  await expect(archive.remove(new AbortController(), () => true)).rejects.toThrow(
    'archive changed',
  );
  await write;
  expect(send).not.toHaveBeenCalled();
  await repo.saveFamilyItem(work);
});

it('取消、网络中断与重复删除都不会误删或提前解除其他窗口的保护', async () => {
  const controller = new AbortController();
  const archive = await verifiedArchive(async (signal) => {
    await expect(archive.remove(new AbortController(), () => true)).rejects.toThrow();
    await expect(repo.saveFamilyItem(work)).rejects.toThrow();
    controller.abort();
    signal.throwIfAborted();
    return Response.json({});
  });
  expect(await archive.remove(new AbortController(), () => false)).toBe(false);
  await expect(archive.remove(controller, () => true)).rejects.toThrow();
  await repo.saveFamilyItem(work);
  expect(await repo.listProfiles()).toHaveLength(2);
});

it('窗口消失后超时恢复写入，过期删除不能再清理新成绩', async () => {
  const archive = await verifiedArchive(async () => {
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 120000);
    await repo.saveResult('child-a', { session: session('child-a', 9) });
    return Response.json({});
  });
  await expect(archive.remove(new AbortController(), () => true)).rejects.toThrow();
  expect(await repo.listSessions('child-a')).toHaveLength(2);
});
