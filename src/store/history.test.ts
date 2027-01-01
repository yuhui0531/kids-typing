import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, expect, it, vi } from 'vitest';
import { DAY, dayStart } from '../engine/time';
import { openDb, type SessionRec } from './db';
import { Repo } from './repo';

const now = Date.UTC(2026, 11, 30, 11);
const profile = {
  id: 'child',
  avatar: 'cat',
  createdAt: 1,
  settings: { sound: false, voice: false, animations: true },
};
const sample = (at: number, patch: Partial<SessionRec> = {}): SessionRec => ({
  profileId: profile.id,
  clientId: crypto.randomUUID(),
  kind: 'lesson',
  refId: '1-1',
  startedAt: at,
  durationMs: 60_000,
  complete: true,
  targetChars: 100,
  firstTryCorrect: 95,
  maxCombo: 15,
  extraErrors: 2,
  accuracy: 0.95,
  cpm: 100,
  wpm: 20,
  perKey: {},
  ...patch,
});

beforeEach(() => {
  vi.stubGlobal('indexedDB', new IDBFactory());
});

it('旧库概要先读真实记录，不等待完整写出历史投影', async () => {
  const repo = new Repo(await openDb());
  const sibling = { ...profile, id: 'sibling' };
  await repo.updateProfile(profile);
  await repo.updateProfile(sibling);
  const records = repo.db.transaction('sessions', 'readwrite');
  for (let i = 0; i < 1140; i++) {
    // 交错成员、同一毫秒、大原始载荷。分批读不能漏掉同时间戳或从另一档拿样本。
    await records.store.add(
      sample(now - DAY, {
        profileId: i % 3 === 0 ? sibling.id : profile.id,
        rain: { padding: '字'.repeat(4096) } as unknown as SessionRec['rain'],
      }),
    );
  }
  await records.done;
  const originalPut = IDBObjectStore.prototype.put;
  const writes = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
    this: IDBObjectStore,
    ...args
  ) {
    if (this.name === 'historyRows') throw new DOMException('满了', 'QuotaExceededError');
    return originalPut.apply(this, args);
  });
  try {
    const first = await repo.progressOverview(profile.id, now);
    expect(first.kinds.lesson).toBe(760);
    expect(first.recent).toHaveLength(760);
    expect(
      first.recent.every((row) => row.profileId === profile.id && row.rain === undefined),
    ).toBe(true);
    expect(first.trend).toHaveLength(20);
    expect(await repo.settlementSessions(profile.id)).toHaveLength(760);
    expect((await repo.progressOverview(sibling.id, now)).kinds.lesson).toBe(380);
    expect(await repo.db.count('sessions')).toBe(1140);
    expect(await repo.db.count('historyRows')).toBe(0);
    const newer = await repo.commitPractice({ session: sample(now), observations: [] });
    expect(newer.session.complete).toBe(true);
    expect(await repo.countOutbox()).toBe(1);
    expect((await repo.progressOverview(profile.id, now)).kinds.lesson).toBe(761);
  } finally {
    writes.mockRestore();
    repo.db.close();
  }
});

it('单局只因摘要配额失败时重试原始成绩事务且不重复记奖励和待传', async () => {
  const repo = new Repo(await openDb());
  await repo.updateProfile(profile);
  const original = IDBObjectStore.prototype.put;
  const failure = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
    this: IDBObjectStore,
    ...args
  ) {
    if (this.name === 'historyRows') throw new DOMException('满了', 'QuotaExceededError');
    return original.apply(this, args);
  });
  try {
    const session = sample(now);
    const write = { session, observations: [], badgeIds: ['shell:f'] };
    expect((await repo.commitPractice(write)).freshBadgeIds).toEqual(['shell:f']);
    expect((await repo.commitPractice(write)).freshBadgeIds).toEqual([]);
    expect(await repo.db.count('sessions')).toBe(1);
    expect(await repo.countOutbox()).toBe(1);
    expect((await repo.progressOverview(profile.id, now)).kinds.lesson).toBe(1);
  } finally {
    failure.mockRestore();
    repo.db.close();
  }
});

it('补建中断后重开可续，同条数替换和删成员不留下旧天汇总', async () => {
  const name = 'history-resume';
  const writer = new Repo(await openDb({}, name));
  await writer.updateProfile(profile);
  const records = writer.db.transaction('sessions', 'readwrite');
  const ids: number[] = [];
  for (let i = 0; i < 270; i++) ids.push(await records.store.add(sample(now - DAY)));
  await records.done;
  const sourcePut = IDBObjectStore.prototype.put;
  let count = 0;
  const failure = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
    this: IDBObjectStore,
    ...args
  ) {
    if (this.name === 'historyRows' && ++count === 260)
      throw new DOMException('满了', 'QuotaExceededError');
    return sourcePut.apply(this, args);
  });
  try {
    expect((await writer.progressOverview(profile.id, now)).kinds.lesson).toBe(270);
    expect(await writer.settlementSessions(profile.id)).toHaveLength(270);
    expect(await writer.db.count('historyRows')).toBe(256);
  } finally {
    failure.mockRestore();
    writer.db.close();
  }
  const reader = new Repo(await openDb({}, name));
  const existing = (await reader.db.get('sessions', ids.at(-1)!))!;
  await reader.saveResult(profile.id, {
    session: { ...existing, startedAt: now, durationMs: 120_000 },
  });
  expect((await reader.progressOverview(profile.id, now)).kinds.lesson).toBe(271);
  expect(await reader.settlementSessions(profile.id)).toHaveLength(270);
  expect(await reader.db.count('historyRows')).toBe(270);
  await reader.dropProfile(profile.id);
  expect((await reader.progressOverview(profile.id, now)).kinds.lesson).toBe(0);
  expect(await reader.db.count('historyRows')).toBe(0);
  expect(await reader.db.count('historyDays')).toBe(0);
  reader.db.close();
});

it('进步首开由天汇总、时间窗和有限历史组成，不批量克隆原始答卷', async () => {
  const repo = new Repo(await openDb());
  await repo.updateProfile(profile);
  for (let i = 0; i < 25; i++)
    await repo.saveResult(profile.id, {
      session: sample(now - 90 * DAY + i, {
        rain: { events: [] } as unknown as SessionRec['rain'],
      }),
    });
  await repo.saveResult(profile.id, { session: sample(now - 1000) });
  const rawScan = vi.spyOn(IDBIndex.prototype, 'getAll');
  const read = await repo.progressOverview(profile.id, now);
  expect(read.recent).toHaveLength(1);
  expect(read.trend).toHaveLength(20);
  expect(read.kinds.lesson).toBe(26);
  expect([...read.days]).toEqual([dayStart(now - 90 * DAY), dayStart(now)]);
  expect(
    rawScan.mock.contexts.some(
      (index) => index instanceof IDBIndex && index.objectStore.name === 'sessions',
    ),
  ).toBe(false);
  expect(await repo.settlementSessions(profile.id)).toHaveLength(26);
  expect(
    rawScan.mock.contexts.some(
      (index) => index instanceof IDBIndex && index.objectStore.name === 'sessions',
    ),
  ).toBe(false);
  rawScan.mockRestore();
  repo.db.close();
});

it('跨标签同数覆盖、拒收和删除在同一事务更新天统计，兼容旧客户端直接追加', async () => {
  const writer = new Repo(await openDb());
  const reader = new Repo(await openDb());
  await writer.updateProfile(profile);
  const activity = sample(now - DAY, { kind: 'activity', refId: 'shells', ver: 1 });
  const id = await writer.saveResult(profile.id, {
    session: activity,
    outbox: { clientId: activity.clientId!, memberId: profile.id, ver: 1, rec: {} },
  });
  expect((await reader.progressOverview(profile.id, now)).kinds.activity).toBe(1);
  await writer.applyPull({
    members: [],
    progress: [],
    keyStats: [],
    deleted: [],
    cursor: 1,
    records: [{ ...activity, memberId: profile.id, durationMs: 120_000 }],
  });
  expect((await reader.progressOverview(profile.id, now)).kinds.activity).toBe(2);
  await writer.ackOutbox([{ clientId: activity.clientId!, ver: 1, reason: 'unavailable' }]);
  expect((await reader.progressOverview(profile.id, now)).kinds.activity).toBe(0);
  await writer.db.add('sessions', sample(now));
  const afterOldWrite = await reader.progressOverview(profile.id, now);
  expect(afterOldWrite.kinds.lesson).toBe(1);
  expect(afterOldWrite.recent.find((row) => row.id === id)?.syncRejection).toBe('unavailable');
  await writer.dropProfile(profile.id);
  const empty = await reader.progressOverview(profile.id, now);
  expect(empty.recent).toEqual([]);
  expect([...empty.days]).toEqual([]);
  expect(empty.kinds.lesson).toBe(0);
  writer.db.close();
  reader.db.close();
});

it('混合成员只补当前成员摘要，投影元数据缺失时重开可兼容早期 v7', async () => {
  const writer = new Repo(await openDb());
  const sibling = { ...profile, id: 'sibling' };
  await writer.updateProfile(profile);
  await writer.updateProfile(sibling);
  await writer.db.add('sessions', sample(now));
  await writer.db.add('sessions', sample(now - DAY, { profileId: sibling.id }));
  expect((await writer.progressOverview(profile.id, now)).kinds.lesson).toBe(1);
  await writer.settlementSessions(profile.id);
  expect(await writer.db.count('historyRows')).toBe(1);
  expect((await writer.progressOverview(sibling.id, now)).kinds.lesson).toBe(1);
  await writer.settlementSessions(sibling.id);
  expect(await writer.db.count('historyRows')).toBe(2);
  await writer.db.delete('meta', 'historyCount');
  await writer.db.delete('meta', `history-member:${profile.id}`);
  writer.db.close();
  const reader = new Repo(await openDb());
  expect(await reader.db.get('meta', 'historyCount')).toBe(2);
  expect((await reader.progressOverview(profile.id, now)).kinds.lesson).toBe(1);
  expect((await reader.progressOverview(sibling.id, now)).kinds.lesson).toBe(1);
  const rangeCounts = vi.spyOn(IDBIndex.prototype, 'count');
  const storeCounts = vi.spyOn(IDBObjectStore.prototype, 'count');
  try {
    await reader.progressOverview(profile.id, now);
    expect(
      storeCounts.mock.contexts.some(
        (store) => store instanceof IDBObjectStore && store.name === 'sessions',
      ),
    ).toBe(false);
    expect(
      rangeCounts.mock.contexts.some(
        (index) => index instanceof IDBIndex && index.objectStore.name === 'sessions',
      ),
    ).toBe(false);
  } finally {
    rangeCounts.mockRestore();
    storeCounts.mockRestore();
    reader.db.close();
  }
});

it('出海证据按需读取，概览和已有勋章的结算不读取重放字段', async () => {
  const repo = new Repo(await openDb());
  await repo.updateProfile(profile);
  const activity = { activityVer: 1, seed: 5, params: {}, payload: { large: 'a'.repeat(8192) } };
  await repo.saveResult(profile.id, {
    session: sample(now, { kind: 'activity', refId: 'shadow-lab', activity }),
  });
  const raw = vi.spyOn(IDBObjectStore.prototype, 'get');
  const rawReads = () =>
    raw.mock.contexts.filter(
      (store) => store instanceof IDBObjectStore && store.name === 'sessions',
    ).length;
  try {
    expect((await repo.progressOverview(profile.id, now)).growthCount).toBe(1);
    const awarded = { 'island-light-observer': 1, 'island-shadow-transfer': 1 };
    expect((await repo.settlementSessions(profile.id, awarded))[0]?.activity).toBeUndefined();
    expect(rawReads()).toBe(0);
    expect(await repo.progressGrowth(profile.id)).toMatchObject([{ activity }]);
    expect(rawReads()).toBe(1);
  } finally {
    raw.mockRestore();
    repo.db.close();
  }
});

it('旧库从概要打开成长记录，只克隆本成员需要的活动原件', async () => {
  const repo = new Repo(await openDb());
  const sibling = { ...profile, id: 'sibling' };
  await repo.updateProfile(profile);
  await repo.updateProfile(sibling);
  const activity = { activityVer: 1, seed: 5, params: {}, payload: { large: '字'.repeat(4096) } };
  const source = repo.db.transaction('sessions', 'readwrite');
  for (let i = 0; i < 20; i++) await source.store.add(sample(now - 90 * DAY + i, { activity }));
  const first = await source.store.add(
    sample(now, { kind: 'activity', refId: 'shadow-lab', activity }),
  );
  await source.store.add(
    sample(now, { profileId: sibling.id, kind: 'activity', refId: 'proofread', activity }),
  );
  const second = await source.store.add(
    sample(now, { kind: 'activity', refId: 'route-book', activity }),
  );
  await source.done;
  const put = IDBObjectStore.prototype.put;
  const failure = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
    this: IDBObjectStore,
    ...args
  ) {
    if (this.name === 'historyRows') throw new DOMException('满了', 'QuotaExceededError');
    return put.apply(this, args);
  });
  const scans = vi.spyOn(IDBIndex.prototype, 'getAllKeys');
  const requests = vi.spyOn(IDBObjectStore.prototype, 'getAll');
  try {
    const overview = await repo.progressOverview(profile.id, now);
    expect(overview.growthCount).toBe(2);
    expect(overview.recent.every((row) => !row.activity)).toBe(true);
    await repo.settlementSessions(profile.id);
    expect(await repo.db.count('historyRows')).toBe(0);
    scans.mockClear();
    requests.mockClear();
    const growth = await repo.progressGrowth(profile.id);
    expect(growth.map((row) => [row.id, row.profileId, row.activity])).toEqual([
      [first, profile.id, activity],
      [second, profile.id, undefined],
    ]);
    expect(
      scans.mock.contexts.some(
        (index) => index instanceof IDBIndex && index.objectStore.name === 'sessions',
      ),
    ).toBe(false);
    const ranges = requests.mock.calls.flatMap(([query], index) => {
      const store = requests.mock.contexts[index];
      return store instanceof IDBObjectStore &&
        store.name === 'sessions' &&
        query instanceof IDBKeyRange
        ? [[query.lower, query.upper]]
        : [];
    });
    expect(ranges).toEqual([
      [first, first],
      [second, second],
    ]);
  } finally {
    scans.mockRestore();
    requests.mockRestore();
    failure.mockRestore();
    repo.db.close();
  }
});

it('成长记录不复用其他连接同条数替换前的成长编号', async () => {
  const name = 'history-growth-replacement';
  const reader = new Repo(await openDb({}, name));
  await reader.updateProfile(profile);
  const activity = { activityVer: 1, seed: 5, params: {}, payload: {} };
  const old = sample(now, { kind: 'activity', refId: 'shadow-lab', activity });
  const added = sample(now + 1);
  const first = await reader.db.add('sessions', old);
  const second = await reader.db.add('sessions', added);
  const writer = new Repo(await openDb({}, name));
  const put = IDBObjectStore.prototype.put;
  const failure = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
    this: IDBObjectStore,
    ...args
  ) {
    if (this.name === 'historyRows') throw new DOMException('满了', 'QuotaExceededError');
    return put.apply(this, args);
  });
  try {
    expect((await reader.progressOverview(profile.id, now)).growthCount).toBe(1);
    await reader.settlementSessions(profile.id);
    await writer.saveResult(profile.id, {
      session: sample(now, { id: first, clientId: old.clientId }),
    });
    await writer.saveResult(profile.id, {
      session: { ...added, id: second, kind: 'activity', refId: 'proofread', activity },
    });
    expect(await reader.db.count('sessions')).toBe(2);
    expect(await reader.db.count('historyRows')).toBe(0);
    expect(await reader.progressGrowth(profile.id)).toMatchObject([{ id: second, activity }]);
  } finally {
    failure.mockRestore();
    writer.db.close();
    reader.db.close();
  }
});

it('旧档选人时的一次原件读取同时供应进步首开和分批补建，历史大字段不进入投影', async () => {
  const repo = new Repo(await openDb());
  await repo.updateProfile(profile);
  const tx = repo.db.transaction('sessions', 'readwrite');
  for (let i = 0; i < 800; i++)
    void tx.store.add(
      sample(now - i * 1000, {
        rain: { padding: 'a'.repeat(8192) } as unknown as SessionRec['rain'],
      }),
    );
  await tx.done;
  const reads = vi.spyOn(IDBObjectStore.prototype, 'getAll');
  try {
    await repo.prepareHistoryMigration(profile.id, now);
    const first = await repo.progressOverview(profile.id, now);
    expect(first.kinds.lesson).toBe(800);
    expect(first.recent.some((r) => r.rain)).toBe(false);
    expect(await repo.settlementSessions(profile.id)).toHaveLength(800);
    expect(await repo.progressOverview(profile.id, now)).toEqual(first);
    expect(
      reads.mock.contexts.filter(
        (store) => store instanceof IDBObjectStore && store.name === 'sessions',
      ),
    ).toHaveLength(2);
    expect(await repo.historyIsReady(profile.id)).toEqual({ ready: true, count: 800 });
  } finally {
    reads.mockRestore();
    repo.db.close();
  }
});

it('旧档预读后另一窗口等量改写，分批补建及跨周概览不沿用旧答卷', async () => {
  const repo = new Repo(await openDb());
  const other = new Repo(await openDb());
  await repo.updateProfile(profile);
  const tx = repo.db.transaction('sessions', 'readwrite');
  for (let i = 0; i < 600; i++) void tx.store.add(sample(now));
  await tx.done;
  const changed = await repo.db.get('sessions', 600);
  await repo.prepareHistoryMigration(profile.id, now);
  await other.saveResult(profile.id, { session: { ...changed!, durationMs: 120000 } });
  const after = await repo.progressOverview(profile.id, now + 50 * DAY);
  expect(after.kinds.lesson).toBe(601);
  expect(after.recent).toHaveLength(0);
  await repo.settlementSessions(profile.id);
  expect((await repo.progressOverview(profile.id, now)).kinds.lesson).toBe(601);
  expect((await repo.db.get('historyRows', 600))?.durationMs).toBe(120000);
  repo.db.close();
  other.db.close();
});

it('长练在已提交的版本上增量结算，保持同毫秒顺序并能识别另一连接的覆盖', async () => {
  const repo = new Repo(await openDb());
  const other = new Repo(await openDb());
  await repo.updateProfile(profile);
  const records = repo.db.transaction('sessions', 'readwrite');
  for (let i = 0; i < 300; i++) await records.store.add(sample(now + i));
  await records.done;
  const old = await repo.settlementSessions(profile.id);
  expect(old).toHaveLength(300);
  const scans = vi.spyOn(IDBIndex.prototype, 'getAll');
  const reads = () =>
    scans.mock.contexts.filter(
      (index) =>
        index instanceof IDBIndex &&
        index.objectStore.name === 'historyRows' &&
        index.name === 'byProfile',
    ).length;
  try {
    const session = sample(now + 1, { runId: 'practice-mid' });
    const submit = (complete: boolean) =>
      repo.commitPractice({ session: { ...session, complete }, observations: [] });
    await submit(false);
    const draft = await repo.settlementSessions(profile.id);
    expect(draft[2]).toMatchObject({ complete: false, startedAt: now + 1 });
    await submit(true);
    const after = await repo.settlementSessions(profile.id);
    expect(after).toHaveLength(301);
    expect(old).toHaveLength(300);
    expect(after[2]).toMatchObject({ complete: true, startedAt: now + 1 });
    expect(draft[2]?.complete).toBe(false);
    expect(reads()).toBe(0);
    await other.saveResult(profile.id, { session: sample(now, { id: old[0]!.id, wpm: 42 }) });
    await repo.commitPractice({
      session: sample(now + 500, { runId: 'after-change' }),
      observations: [],
    });
    const fresh = await repo.settlementSessions(profile.id);
    expect(fresh).toHaveLength(302);
    expect(fresh[0]?.wpm).toBe(42);
    expect(reads()).toBe(1);
  } finally {
    scans.mockRestore();
    other.db.close();
    repo.db.close();
  }
});

it('同一份历史摘要按当前授章需要补读活动，结算后不保留大重放', async () => {
  const repo = new Repo(await openDb());
  await repo.updateProfile(profile);
  const activity = { activityVer: 1, seed: 5, params: {}, payload: { large: 'a'.repeat(8192) } };
  await repo.saveResult(profile.id, {
    session: sample(now, { kind: 'activity', refId: 'shadow-lab', activity }),
  });
  const awarded = { 'island-light-observer': 1, 'island-shadow-transfer': 1 };
  const first = await repo.settlementSessions(profile.id, awarded);
  expect((await repo.settlementSessions(profile.id, {}))[0]?.activity).toEqual(activity);
  expect(first[0]?.activity).toBeUndefined();
  expect((await repo.settlementSessions(profile.id, awarded))[0]?.activity).toBeUndefined();
  repo.db.close();
});

it('联网单局回传使用服务端重算结果，刷新地图与下局结算都不重复扫表', async () => {
  const repo = new Repo(await openDb());
  await repo.updateProfile(profile);
  const local = sample(now, { score: 990, ver: 1, perKey: { f: { n: 8, err: 2, medianMs: 234 } } });
  const sessionId = await repo.saveResult(profile.id, { session: local });
  const previous = await repo.settlementSessions(profile.id);
  const scans = vi.spyOn(IDBIndex.prototype, 'getAll');
  const historyReads = () =>
    scans.mock.contexts.filter(
      (index) =>
        index instanceof IDBIndex &&
        ['sessions', 'historyRows'].includes(index.objectStore.name) &&
        index.name !== 'byClient',
    ).length;
  try {
    await repo.applyPull({
      members: [],
      progress: [],
      keyStats: [],
      deleted: [],
      cursor: 1,
      records: [{ ...local, memberId: profile.id, score: 888, perKey: { f: { n: 8, err: 2 } } }],
    });
    repo.invalidateProgressSessions(false, 'refresh');
    const { sessions, scoredLessons } = await repo.practiceHistory(profile.id, now - DAY);
    expect(sessions).toMatchObject([
      { id: sessionId, score: 888, perKey: { f: { n: 8, err: 2 } } },
    ]);
    expect(scoredLessons).toMatchObject([{ id: sessionId, score: 888 }]);
    expect(previous[0]?.score).toBe(990);
    expect((await repo.settlementSessions(profile.id))[0]?.score).toBe(888);
    expect(historyReads()).toBe(0);
    repo.invalidateProgressSessions();
    expect(
      (await repo.practiceHistory(profile.id, now - DAY)).sessions[0]?.perKey.f?.medianMs,
    ).toBe(234);
    expect(historyReads()).toBe(2);
    await repo.settlementSessions(profile.id);
    repo.invalidateProgressSessions(true, 'refresh');
    await repo.practiceHistory(profile.id, now - DAY);
    expect(historyReads()).toBe(5);
  } finally {
    scans.mockRestore();
    repo.db.close();
  }
});

it('逐键明细超出缓存预算时完整读取投影，界面仍可读到原件', async () => {
  const repo = new Repo(await openDb());
  await repo.updateProfile(profile);
  const perKey = Object.fromEntries(
    Array.from({ length: 128 }, (_, i) => [String.fromCodePoint(0x4e00 + i), { n: 1, err: 0 }]),
  );
  const records = repo.db.transaction('sessions', 'readwrite');
  for (let i = 0; i < 256; i++) await records.store.add(sample(now + i, { perKey }));
  await records.done;
  expect(await repo.settlementSessions(profile.id)).toHaveLength(256);
  const source = vi.spyOn(repo, 'listSessions');
  try {
    expect((await repo.practiceHistory(profile.id, now)).sessions).toHaveLength(256);
    expect(source).not.toHaveBeenCalled();
    await repo.commitPractice({
      session: sample(now + 300, { runId: 'over-limit', perKey: { f: { n: 1, err: 0 } } }),
      observations: [],
    });
    expect(await repo.settlementSessions(profile.id)).toHaveLength(257);
    expect((await repo.practiceHistory(profile.id, now)).sessions).toHaveLength(257);
    expect(source).toHaveBeenCalledTimes(1);
  } finally {
    source.mockRestore();
    repo.db.close();
  }
});
