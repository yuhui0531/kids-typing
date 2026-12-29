import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, expect, it, vi } from 'vitest';
import { openDb, type Profile, type SessionRec } from './db';
import { Repo, type PracticeWrite } from './repo';
import { lessonBests, lessonBoard } from '../engine/metrics';
import { SHOP } from '../engine/combo';
import { buildCoral } from '../engine/coral';
import { LESSONS } from '../content/lessons';
import { Session } from '../engine/session';
import { pullFamily, pushOutbox } from './family';

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
});

async function setup() {
  const first = new Repo(await openDb());
  const second = new Repo(await openDb());
  const profile = {
    id: 'child',
    avatar: 'cat',
    createdAt: 1,
    settings: { sound: true, voice: false, animations: true },
  };
  await first.updateProfile(profile);
  const session: SessionRec = {
    profileId: profile.id,
    runId: 'run-one',
    startedAt: 1,
    kind: 'lesson',
    refId: '1-1',
    complete: true,
    durationMs: 500,
    firstTryCorrect: 2,
    targetChars: 2,
    accuracy: 1,
    wpm: 48,
    cpm: 240,
    maxCombo: 2,
    extraErrors: 0,
    perKey: { f: { n: 2, err: 0 } },
  };
  const result: PracticeWrite = {
    session,
    observations: Array.from({ length: 2 }, () => ({ key: 'f', err: false, confusions: [] })),
    lesson: {
      ref: { id: '1-1', unit: 1, kind: 'lesson' },
      attempt: { stars: 3, accuracy: 1, wpm: 48 },
    },
  };
  return { first, second, profile, result };
}

it('两个标签评分及逐键观测在最新进度上累积，重复提交同一局不会重复计数', async () => {
  const { first, second, profile, result } = await setup();
  await first.commitPractice({
    ...result,
    lesson: undefined,
    session: { ...result.session, complete: false, perKey: { f: { n: 1, err: 0 } } },
    observations: result.observations.slice(0, 1),
  });
  expect(await second.progressSessions(profile.id)).toMatchObject([{ complete: false }]);
  await first.commitPractice(result);
  expect(await second.progressSessions(profile.id)).toMatchObject([{ complete: true }]);
  await second.commitPractice({
    ...result,
    session: { ...result.session, runId: 'run-two', accuracy: 0.5 },
    lesson: {
      ref: { id: '1-1', unit: 1, kind: 'lesson' },
      attempt: { stars: 0, accuracy: 0.5, wpm: 33 },
    },
  });
  await first.commitPractice(result);
  expect(await first.listSessions(profile.id)).toHaveLength(2);
  expect((await first.getProgress(profile.id))['1-1']).toMatchObject({
    attempts: 2,
    stars: 3,
    bestAccuracy: 1,
  });
  expect((await first.getKeyStats(profile.id)).f?.n).toBe(4);
  const outbox = await first.listOutbox();
  expect(outbox).toHaveLength(2);
  expect(outbox.find((r) => r.clientId === 'run-one')).toMatchObject({
    ver: 2,
    memberId: profile.id,
    rec: { complete: true, ver: 2 },
  });
});

it('两个标签同时收集同一枚贝壳，只有写入收藏的事务报告新增', async () => {
  const { first, second, result } = await setup();
  const activity = (runId: string): PracticeWrite => ({
    session: { ...result.session, kind: 'activity', refId: 'shells', runId },
    observations: [],
    badgeIds: ['shell:f'],
  });
  const saved = await Promise.all([
    first.commitPractice(activity('a')),
    second.commitPractice(activity('b')),
  ]);
  expect(saved.flatMap((row) => row.freshBadgeIds)).toEqual(['shell:f']);
  expect((await first.commitPractice(activity('a'))).freshBadgeIds).toEqual([]);
});

it('另一窗口先备份成绩，后续授章和差事仍能补入快照，重复授章不再占用快照名额', async () => {
  const { first, second, profile, result } = await setup();
  await first.commitPractice(result);
  await second.snapshot(true);
  expect(await first.getMeta('snapshotPending')).toBeUndefined();
  await first.awardBadges(profile.id, ['first-lesson']);
  expect(await second.getMeta('snapshotPending')).toBe(true);
  await second.snapshot(true);
  expect(JSON.parse((await second.getMeta('snapshots'))![0]!.json).profiles[0].badges).toEqual({
    'first-lesson': expect.any(Number),
  });
  await first.awardBadges(profile.id, ['first-lesson']);
  expect(await second.getMeta('snapshotPending')).toBeUndefined();
  await first.updateErrands(profile.id, { doneId: 'shells', doneAt: 5 });
  expect(await second.getMeta('snapshotPending')).toBe(true);
  await second.snapshot(true);
  expect(
    JSON.parse((await second.getMeta('snapshots'))![0]!.json).profiles[0].errands.done,
  ).toEqual({
    shells: 5,
  });
  await first.updateErrands(profile.id, { doneId: 'shells', doneAt: 10 });
  expect(await second.getMeta('snapshotPending')).toBeUndefined();
});

it('游戏会话和最好成绩一起提交，设置和勋章不会盖掉另一局成绩', async () => {
  const { first, second, profile, result } = await setup();
  const high: PracticeWrite = {
    session: { ...result.session, kind: 'game', refId: 'rain:letters', perKey: {} },
    game: { mode: 'letters', score: 30, level: 4 },
    observations: [],
  };
  await Promise.all([
    first.commitPractice(high),
    second.commitPractice({
      ...high,
      session: { ...high.session, runId: 'another-game' },
      game: { mode: 'letters', score: 25, level: 5 },
    }),
  ]);
  await Promise.all([
    first.patchSettings(profile.id, { voice: true }),
    second.awardBadges(profile.id, ['a']),
  ]);
  expect((await first.listProfiles())[0]).toMatchObject({
    settings: { voice: true },
    badges: { a: expect.any(Number) },
    games: { letters: { score: 30, level: 5 } },
  });
  await first.commitPractice(high);
  expect(await first.listSessions(profile.id)).toHaveLength(2);
});

it('珊瑚按首次全对的题目计数，失败不发，达到四题后只收集一次', async () => {
  const { first, profile, result } = await setup();
  const lesson = LESSONS.find((l) => l.id === '1-1')!;
  const { text, weak } = buildCoral(lesson, [{ key: 'j', err: true, confusions: ['f'] }]);
  expect(weak).toEqual(['j']);
  expect(text.split(' ')).toHaveLength(6);
  expect(text.split(' ').every((word) => word.includes('j'))).toBe(true);
  const finish = async (runId: string, misses: number) => {
    const s = new Session(text);
    let at = 0;
    for (const word of text.split(' ')) {
      if (at) s.press(' ', (at += 150));
      if (misses-- > 0) s.press('x', (at += 150));
      for (const char of word) s.press(char, (at += 150));
    }
    const { observations, perKey } = s.summary(at);
    return first.commitPractice({
      session: { ...result.session, kind: 'drill', coral: true, runId, perKey },
      observations,
    });
  };
  expect((await finish('three-ok', 3)).profile.badges).toBeUndefined();
  const saved = (await finish('four-ok', 2)).profile.badges?.['coral:1-1'];
  expect(saved).toBeTypeOf('number');
  expect((await finish('six-ok', 0)).profile.badges?.['coral:1-1']).toBe(saved);
  expect(await first.getProgress(profile.id)).toEqual({});
});

it('多个标签页购买共用余额，拉取时保留尚未上传的穿戴', async () => {
  const { first, second, profile, result } = await setup();
  await first.commitPractice({ ...result, session: { ...result.session, score: 2600 } });
  const hat = SHOP.find((item) => item.id === 'straw-hat')!;
  const scarf = SHOP.find((item) => item.id === 'scarf')!;
  const purchased = await Promise.all([
    first.buyItem(profile.id, hat),
    second.buyItem(profile.id, scarf),
  ]);
  expect(purchased.filter(Boolean)).toHaveLength(1);
  const item = purchased[0] ? hat : scarf;
  const dressed = (await first.toggleWear(profile.id, item))!;
  await second.applyPull({
    members: [{ ...profile, settings: { ...profile.settings, voice: true } }],
    records: [],
    progress: [],
    keyStats: [],
    deleted: [],
    cursor: 1,
  });
  expect((await first.listProfiles())[0]).toMatchObject({
    badges: { [`own:${item.id}`]: expect.any(Number) },
    wearAt: dressed.wearAt,
    settings: { voice: true, wear: { [item.slot]: item.id } },
  });
  expect((await second.toggleWear(profile.id, item))?.settings.wear).toEqual({});
});

it('读取旧档案后可以叠穿，并在保留拥有记录的情况下摘下整套', async () => {
  const { first, second, profile } = await setup();
  const hat = SHOP.find((item) => item.id === 'straw-hat')!;
  const badges = { 'own:straw-hat': 1, 'own:goggles': 1, 'own:scarf': 1 };
  // 直接写入旧槽位，模拟升级前已存在的 IndexedDB 档案。
  const wear = { head: 'goggles', prop: 'scarf' } as unknown as Profile['settings']['wear'];
  await first.db.put('profiles', { ...profile, badges, settings: { ...profile.settings, wear } });
  expect((await second.listProfiles())[0]?.settings.wear).toEqual({
    face: 'goggles',
    neck: 'scarf',
  });
  expect((await first.toggleWear(profile.id, hat))?.settings.wear).toEqual({
    head: 'straw-hat',
    face: 'goggles',
    neck: 'scarf',
  });
  const cleared = await second.toggleWear(profile.id);
  expect(cleared?.settings.wear).toEqual({});
  expect(cleared?.badges).toEqual(badges);
  expect((await first.listDirtyMembers())[0]?.profile.settings.wear).toEqual({});
});

it('家长保存服务端旧快照时保留本机衣橱、珊瑚、声音和游戏成绩', async () => {
  const { first, second, profile, result } = await setup();
  await first.commitPractice({ ...result, session: { ...result.session, score: 3000 } });
  const hat = SHOP[0];
  await first.buyItem(profile.id, hat);
  const dressed = await first.toggleWear(profile.id, hat);
  await first.awardBadges(profile.id, ['coral:1-1']);
  await first.patchSettings(profile.id, { sound: false });
  await first.commitPractice({
    session: { ...result.session, runId: 'rain', kind: 'game', refId: 'rain:letters' },
    observations: [],
    game: { mode: 'letters', level: 2, score: 15 },
  });
  await second.mergeProfile({
    ...profile,
    name: '新昵称',
    settings: { ...profile.settings, voice: true },
  });
  expect((await first.listProfiles())[0]).toMatchObject({
    name: '新昵称',
    badges: { 'own:straw-hat': expect.any(Number), 'coral:1-1': expect.any(Number) },
    games: { letters: { level: 2, score: 15 } },
    wearAt: dressed?.wearAt,
    settings: { voice: true, sound: false, wear: { head: 'straw-hat' } },
  });
  expect(await first.getMeta('dirtyMembers')).toHaveProperty(profile.id);
});

it('练习先上传；服务端确认旧穿戴与拒绝的商品不会盖掉上传期间的新操作', async () => {
  const { first, profile, result } = await setup();
  await first.commitPractice({ ...result, session: { ...result.session, score: 5000 } });
  const hat = SHOP[0];
  await first.buyItem(profile.id, hat);
  await first.toggleWear(profile.id, hat);
  expect(await first.listDirtyMembers()).toEqual([]);
  await first.ackOutbox([{ clientId: result.session.runId!, ver: 1 }]);
  const submitted = await first.listDirtyMembers();
  expect(submitted).toHaveLength(1);
  const newer = await first.toggleWear(profile.id, hat);
  const server = [{ id: profile.id, badges: {}, wearAt: 1, settings: {} }];
  await first.confirmMemberState(submitted, server);
  const [local] = await first.listProfiles();
  expect(local?.badges).toEqual({});
  expect(local).toMatchObject({ wearAt: newer?.wearAt, settings: { wear: {} } });
  const next = await first.listDirtyMembers();
  expect(next).toHaveLength(1);
  await first.confirmMemberState(next, server);
  expect((await first.listProfiles())[0]?.wearAt).toBe(1);
  expect(await first.listDirtyMembers()).toEqual([]);
});

it('旧脏标记可读取，并在请求中止及重新打开数据库后继续待传', async () => {
  const { first, second, profile } = await setup();
  await first.setMeta('dirtyMembers', [profile.id]);
  const abort = new AbortController();
  const sent = Promise.withResolvers<void>();
  vi.stubGlobal(
    'fetch',
    vi.fn((_path, init: RequestInit) => {
      sent.resolve();
      return new Promise((_resolve, reject) =>
        init.signal!.addEventListener('abort', () => reject(init.signal!.reason), { once: true }),
      );
    }),
  );
  try {
    const upload = pushOutbox(first, abort.signal);
    await sent.promise;
    abort.abort();
    first.db.close();
    await expect(upload).rejects.toMatchObject({ name: 'AbortError' });
    expect(await second.listDirtyMembers()).toMatchObject([{ profile: { id: profile.id } }]);
  } finally {
    vi.unstubAllGlobals();
  }
});

it('按开始时间上传，保留可重试记录，并把永久拒绝区别于上传成功', async () => {
  const { first, result } = await setup();
  for (const [runId, startedAt] of [
    ['a', 30],
    ['b', 20],
    ['c', 10],
  ] as const) {
    await first.commitPractice({ ...result, session: { ...result.session, runId, startedAt } });
  }
  const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(
    Response.json({
      accepted: [{ clientId: 'c', ver: 1 }],
      dropped: [
        { clientId: 'b', reason: 'bad keys' },
        { clientId: 'a', reason: 'out of range', retryable: true },
      ],
      gone: [],
    }),
  );
  vi.stubGlobal('fetch', fetcher);
  try {
    await pushOutbox(first);
    expect(
      JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body)).records.map(
        (r: { clientId: string }) => r.clientId,
      ),
    ).toEqual(['c', 'b', 'a']);
    expect(await first.runSyncStatus('a')).toBe('pending');
    expect(await first.runSyncStatus('b')).toBe('rejected');
    expect(await first.runSyncStatus('c')).toBe('synced');
    expect(await first.runSyncStatus('missing')).toBeUndefined();
  } finally {
    vi.unstubAllGlobals();
  }
});

it('永久拒绝超前记录后，同成员的正常记录、成员状态和拉取游标继续同步', async () => {
  const { first, profile, result } = await setup();
  await first.commitPractice(result);
  await first.commitPractice({
    ...result,
    session: { ...result.session, runId: 'future', startedAt: 86400001 },
  });
  await first.patchSettings(profile.id, { sound: false });
  expect(await first.listDirtyMembers()).toEqual([]);
  const progress = {
    ...(await first.getProgress(profile.id))['1-1']!,
    profileId: profile.id,
    lessonId: '1-1',
    attempts: 3,
  };
  const delta = { members: [], records: [], keyStats: [], deleted: [] };
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(
      Response.json({
        accepted: [{ clientId: result.session.runId, ver: 1 }],
        dropped: [{ clientId: 'future', reason: 'clock too far ahead' }],
        gone: [],
      }),
    )
    .mockResolvedValueOnce(
      Response.json({ gone: [], members: [{ id: profile.id, settings: { sound: false } }] }),
    )
    .mockResolvedValueOnce(Response.json({ ...delta, progress: [progress], cursor: 10 }))
    .mockResolvedValueOnce(Response.json({ ...delta, progress: [], cursor: 20 }));
  vi.stubGlobal('fetch', fetcher);
  try {
    const onRejected = vi.fn();
    await pushOutbox(first, undefined, onRejected);
    expect(onRejected).toHaveBeenCalledWith(['clock too far ahead']);
    expect(await first.countOutbox()).toBe(0);
    expect(await first.runSyncStatus('future')).toBe('rejected');
    expect(await first.runSyncStatus(result.session.runId!)).toBe('synced');
    expect(JSON.parse(String(fetcher.mock.calls[1]?.[1]?.body))).toMatchObject({
      members: [{ id: profile.id, sound: false }],
    });
    expect(await first.listDirtyMembers()).toEqual([]);
    expect(await pullFamily(first)).toEqual({});
    expect((await first.getProgress(profile.id))['1-1']?.attempts).toBe(3);
    expect(await first.getMeta('pullCursor')).toBe(10);
    expect(await pullFamily(first)).toBeUndefined();
    expect(await first.getMeta('pullCursor')).toBe(20);
  } finally {
    vi.unstubAllGlobals();
  }
});

it('分数版本、赏金区间和中文词尾进队列，拉取采用服务端重算分数', async () => {
  const { first, profile, result } = await setup();
  const bounty = [
    [0, 1],
    [2, 3],
    [4, 5],
  ] as const;
  const write = await first.commitPractice({
    ...result,
    session: {
      ...result.session,
      score: 1230,
      scoreVer: 1,
      bounty,
      bountySeed: 17,
      bountyWeak: ['f'],
    },
  });
  expect((await first.listOutbox())[0]?.rec).toMatchObject({
    score: 1230,
    scoreVer: 1,
    bounty,
    bountySeed: 17,
    bountyWeak: ['f'],
  });
  const { profileId, perKey, ...record } = write.session;
  await first.applyPull({
    members: [],
    records: [{ ...record, memberId: profileId, score: 1200 }],
    progress: [],
    keyStats: [],
    deleted: [],
    cursor: 1,
  });
  expect((await first.listSessions(profile.id))[0]).toMatchObject({
    score: 1200,
    scoreVer: 1,
    bounty,
    perKey,
  });
  await first.commitPractice({
    session: { ...result.session, runId: 'ime-run', refId: '10-2', score: 820, scoreVer: 1 },
    observations: [
      { key: '妈', err: false, confusions: [] },
      { key: '妈', err: false, ms: 0, confusions: [], wordEnd: true },
    ],
    trackKeys: false,
  });
  expect((await first.listOutbox()).find((x) => x.clientId === 'ime-run')?.rec.obs).toEqual([
    ['妈', 0, null, []],
    ['妈', 0, 0, [], 1],
  ]);
  expect((await first.getKeyStats(profile.id))['妈']).toBeUndefined();
});

it.each([3725, 4025, 4325])('本局 %i 分的同步回执与家庭榜各人最佳独立', async (score) => {
  const { first, profile, result } = await setup();
  const members = [profile, { ...profile, id: 'sibling' }];
  const run = async (runId: string, points: number, startedAt: number) =>
    first.commitPractice({
      ...result,
      session: { ...result.session, runId, score: points, startedAt },
    });
  await run('best', 4025, 1);
  await first.ackOutbox([{ clientId: 'best', ver: 1 }]);
  await run('current', score, 2);
  const check = async () => {
    const rows = await first.listScoredLessons(profile.id, '1-1');
    expect(lessonBoard(members, rows, '1-1')[0]).toMatchObject({
      memberId: profile.id,
      value: Math.max(score, 4025),
    });
    expect(lessonBests(rows, '1-1').get(profile.id)?.startedAt).toBe(score > 4025 ? 2 : 1);
    expect(await first.runSyncStatus('best')).toBe('synced');
  };
  expect(await first.runSyncStatus('current')).toBe('pending');
  await check();
  await first.ackOutbox([{ clientId: 'current', ver: 1 }]);
  expect(await first.runSyncStatus('current')).toBe('synced');
  await check();
  await run('refused', score, 3);
  await first.ackOutbox([{ clientId: 'refused', ver: 1, reason: 'clock too far ahead' }]);
  expect(await first.runSyncStatus('refused')).toBe('rejected');
  await check();
});

it('拉取覆盖本人同版本的可疑标记，家庭库保留各成员的历史供每关榜推导', async () => {
  const { first, profile, result } = await setup();
  const { session } = await first.commitPractice({
    ...result,
    session: { ...result.session, score: 1500 },
  });
  const sibling = { ...profile, id: 'sibling' };
  const { profileId, perKey: _, id: _id, ...record } = session;
  expect(await first.hasOutbox(session.clientId!)).toBe(true);
  expect(await first.hasOutbox('another-run')).toBe(false);
  expect(lessonBests(await first.listScoredLessons(profileId), '1-1').get(profileId)?.score).toBe(
    1500,
  );
  await first.applyPull({
    members: [profile, sibling],
    progress: [],
    keyStats: [],
    records: [
      { ...record, memberId: profileId, suspicious: true },
      { ...record, memberId: profileId, clientId: 'earlier', score: 900, startedAt: 0 },
      { ...record, memberId: sibling.id, clientId: 'sibling-run', score: 1000, startedAt: 0 },
    ],
    deleted: [],
    cursor: 1,
  });
  expect(await first.listSessions(profileId, 1)).toMatchObject([{ suspicious: true }]);
  const members = [profile, sibling];
  const records = await Promise.all(members.map((p) => first.listScoredLessons(p.id, '1-1')));
  expect(lessonBoard(members, records.flat(), '1-1')).toMatchObject([
    { memberId: sibling.id, value: 1000, rank: 1 },
    { memberId: profileId, value: 900, rank: 2 },
  ]);
  await first.ackOutbox([{ clientId: session.clientId!, ver: session.ver! }]);
  expect(await first.hasOutbox(session.clientId!)).toBe(false);
});
