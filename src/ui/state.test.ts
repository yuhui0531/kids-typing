// 验证练习中的只上传如何衔接离开练习后的完整同步。by AI.Coding
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { expect, it, vi } from 'vitest';
import { makeBottle } from '../content/bottle';
import { LESSONS } from '../content/lessons';
import { newMail, POSTCARD } from '../engine/postcard';
import { emptyProgress } from '../engine/progress';
import { dayStart } from '../engine/time';
import { familyDbName, openDb } from '../store/db';
import { ApiError, pullFamily, pushOutbox, setToken, setFamilyHeader } from '../store/family';
import { Repo } from '../store/repo';
import { app, AppState } from './state.svelte';

vi.mock('../store/family', async (load) => ({
  ...(await load<typeof import('../store/family')>()),
  pullFamily: vi.fn(),
  pushOutbox: vi.fn(),
}));

it('回地图沿用刚打开的课程所在岛，普通加练和挑战保留该岛', () => {
  const app = new AppState();
  // 先用全通关模拟当前推荐课已走到最后一岛。
  const cleared = {
    stars: 1,
    bestAccuracy: 1,
    bestWpm: 20,
    attempts: 1,
    failStreak: 0,
    provisional: false,
    firstPassedAt: 1,
  };
  app.progress = Object.fromEntries(LESSONS.map(({ id }) => [id, cleared]));
  expect(app.mapUnit).toBe(app.currentLesson.unit);
  expect(app.mapUnit).toBeGreaterThan(4);
  app.route = { name: 'drill', challenge: true };
  app.route = { name: 'map' };
  expect(app.mapUnit).toBe(app.currentLesson.unit);
  app.route = { name: 'lesson', lessonId: '1-1' };
  app.route = { name: 'map' };
  expect(app.mapUnit).toBe(1);
  const next = LESSONS.find((lesson) => lesson.unit === 4)!;
  app.route = { name: 'lesson', lessonId: next.id };
  app.route = { name: 'map' };
  expect(app.mapUnit).toBe(4);
  app.route = { name: 'drill', text: 'fj', weak: [], coralFor: '1-1' };
  expect(app.mapUnit).toBe(1);
  app.route = { name: 'drill', text: 'fj', weak: [], rescueFor: next.id };
  expect(app.mapUnit).toBe(4);
  app.route = { name: 'drill', text: 'fj', weak: [] };
  app.route = { name: 'map' };
  expect(app.mapUnit).toBe(4);
  app.route = { name: 'drill', challenge: true };
  app.route = { name: 'map' };
  expect(app.mapUnit).toBe(4);
});

it('地图上传未结束时开始练习，暂缓下载直到离开练习，完整同步时间不提前', async () => {
  const state = new AppState();
  const repo = new Repo(await openDb({}, 'practice-during-sync'));
  state.repo = repo;
  state.family = { id: 'sample', name: '样例', account: 'sample' };
  state.route = { name: 'map' };
  const upload = Promise.withResolvers<{ gone: string[] }>();
  const push = vi
    .mocked(pushOutbox)
    .mockResolvedValue({ gone: [] })
    .mockReturnValueOnce(upload.promise);
  const pull = vi.mocked(pullFamily).mockResolvedValue(undefined);
  try {
    const pending = state.syncNow();
    expect(push).toHaveBeenCalledTimes(1);
    state.route = { name: 'lesson', lessonId: '1-1' };
    upload.resolve({ gone: [] });
    await pending;
    expect(pull).not.toHaveBeenCalled();
    expect(state.lastSyncAt).toBeUndefined();
    expect(await repo.getMeta('lastSyncAt')).toBeUndefined();
    state.route = { name: 'map' };
    state.onRouteChange('map');
    await vi.waitFor(() => expect(state.syncState).toBe('ok'));
    expect(pull).toHaveBeenCalledTimes(1);
    expect(state.lastSyncAt).toBeGreaterThan(0);
  } finally {
    push.mockClear();
    pull.mockClear();
    repo.db.close();
  }
});

it('下载发出后才进入练习，响应不写档案、不推进游标，离开练习后补拉', async () => {
  const state = new AppState();
  const repo = new Repo(await openDb({}, 'enter-practice-during-pull'));
  const local = {
    id: 'learner',
    avatar: 'bear',
    name: '本机资料',
    createdAt: 1,
    settings: { sound: true, voice: false, animations: true },
  };
  const family = { id: 'sample', name: '样例', account: 'sample' };
  state.repo = repo;
  state.family = family;
  state.route = { name: 'map' };
  await repo.updateProfile(local);
  const apply = vi.spyOn(repo, 'applyPull');
  const pending = Promise.withResolvers<Response>();
  const payload = () =>
    Response.json({
      cursor: 42,
      members: [{ ...local, memberVersion: 42, name: '云端资料' }],
      progress: [],
      keyStats: [],
      records: [],
      deleted: [],
    });
  const fetcher = vi
    .fn()
    .mockReturnValueOnce(pending.promise)
    .mockImplementation(async () => payload());
  vi.stubGlobal('fetch', fetcher);
  const real = await vi.importActual<typeof import('../store/family')>('../store/family');
  const mockedPull = vi.mocked(pullFamily).mockImplementation(real.pullFamily);
  const mockedPush = vi.mocked(pushOutbox).mockResolvedValue({ gone: [] });
  try {
    const sync = state.syncNow();
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
    state.route = { name: 'lesson', lessonId: '1-1' };
    pending.resolve(payload());
    await sync;
    expect(apply).not.toHaveBeenCalled();
    expect(await repo.getMeta('pullCursor')).toBeUndefined();
    expect(state.lastSyncAt).toBeUndefined();
    state.route = { name: 'map' };
    state.onRouteChange('map');
    await vi.waitFor(() => expect(state.lastSyncAt).toBeGreaterThan(0));
    expect(apply).toHaveBeenCalledTimes(1);
    expect(await repo.getMeta('pullCursor')).toBe(42);
  } finally {
    mockedPull.mockReset();
    mockedPush.mockClear();
    vi.unstubAllGlobals();
    repo.db.close();
  }
});

it('本机显式退出先遮蔽资料和 PIN，慢注销回执不能覆盖随后登录', async () => {
  const state = new AppState();
  const family = { id: 'out-old', name: '旧家庭', account: 'out-old' };
  const next = { id: 'out-new', name: '新家庭', account: 'out-new' };
  const logout = Promise.withResolvers<Response>();
  const fetcher = vi.fn().mockReturnValueOnce(logout.promise);
  vi.stubGlobal('fetch', fetcher);
  vi.stubGlobal('BroadcastChannel', undefined);
  state.localRepo = new Repo(await openDb({}, 'session-epoch-local'));
  vi.spyOn(state, 'checkSession').mockResolvedValue();
  try {
    await state.enterFamily(family, 0, 'old-fixture');
    state.pinUntil = Date.now() + 60_000;
    state.route = { name: 'progress' };
    const signout = state.logout();
    expect(state.family).toBeNull();
    expect(state.pinOk).toBe(false);
    expect(state.route.name).toBe('profiles');
    await state.enterFamily(next, 0, 'new-fixture');
    logout.resolve(new Response(null, { status: 204 }));
    await signout;
    expect(await state.localRepo.getMeta('currentFamily')).toEqual(next);
    expect(await state.localRepo.getMeta('familyToken')).toBe('new-fixture');
    expect(state.family).toEqual(next);
  } finally {
    vi.unstubAllGlobals();
    state.repo?.db.close();
    state.localRepo.db.close();
    setToken(undefined);
  }
});

it('没有广播通道时，离线退出仍经共享版本锁住另一个标签并保留待传', async () => {
  const family = { id: 'offline-signout', name: '离线家庭', account: 'offline-signout' };
  const sentinel = 'kids-typing:family-session-version';
  const memory = new Map<string, string>();
  const tabEvents = new EventTarget();
  vi.stubGlobal('window', tabEvents);
  vi.stubGlobal('document', new EventTarget());
  vi.stubGlobal('BroadcastChannel', undefined);
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => memory.get(key) ?? null,
    setItem: (key: string, value: string) => memory.set(key, value),
  });
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
  const first = new AppState();
  const second = new AppState();
  vi.spyOn(first, 'checkSession').mockResolvedValue();
  vi.spyOn(second, 'checkSession').mockResolvedValue();
  try {
    await first.init();
    await first.enterFamily(family, 0, 'offline-fixture');
    await first.repo?.db.put('outbox', {
      clientId: 'saved-run',
      memberId: 'child',
      ver: 1,
      rec: {},
    });
    await second.init();
    second.pinUntil = Date.now() + 60000;
    second.route = { name: 'progress' };
    expect(second.family).toEqual(family);
    const oldVersion = memory.get(sentinel);
    const signingOut = first.logout();
    expect(memory.get(sentinel)).not.toBe(oldVersion);
    tabEvents.dispatchEvent(Object.assign(new Event('storage'), { key: sentinel }));
    expect(second.family).toBeNull();
    expect(second.pinOk).toBe(false);
    expect(second.route.name).toBe('profiles');
    await signingOut;
    const repo = new Repo(await openDb({}, familyDbName(family.id)));
    expect(await repo.countOutbox()).toBe(1);
    repo.db.close();
  } finally {
    first.repo?.db.close();
    second.repo?.db.close();
    first.localRepo?.db.close();
    second.localRepo?.db.close();
    setToken(undefined);
    vi.unstubAllGlobals();
  }
});

it.each([false, true])(
  '全新标签的慢登录不能覆盖另一页已写入的会话（随后退出 %s）',
  async (logout) => {
    const first = new AppState();
    const second = new AppState();
    const late = { id: 'slow-a', name: '迟到家庭', account: 'slow-a' };
    const current = { id: 'first-b', name: '先登录家庭', account: 'first-b' };
    vi.stubGlobal('indexedDB', new IDBFactory());
    vi.stubGlobal('localStorage', undefined);
    vi.stubGlobal('BroadcastChannel', undefined);
    vi.stubGlobal('window', new EventTarget());
    vi.stubGlobal('document', new EventTarget());
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(null, { status: 204 })),
    );
    vi.spyOn(first, 'checkSession').mockResolvedValue();
    vi.spyOn(second, 'checkSession').mockResolvedValue();
    try {
      await first.init();
      await second.init();
      const request = first.accountRequest;
      await second.enterFamily(current, 0, 'current-token');
      if (logout) await second.logout();
      const before = await second.localRepo!.getMeta('familySessionVersion');
      await first.enterFamily(late, 0, 'late-token', false, request);
      expect(first.family).toBeNull();
      expect(first.repo).toBeNull();
      expect(await second.localRepo!.getMeta('familySessionVersion')).toBe(before);
      expect(await second.localRepo!.getMeta('currentFamily')).toEqual(
        logout ? undefined : current,
      );
      expect(await second.localRepo!.getMeta('familyToken')).toBe(
        logout ? undefined : 'current-token',
      );
      expect(request.signal.aborted).toBe(true);
    } finally {
      first.repo?.db.close();
      second.repo?.db.close();
      first.localRepo?.db.close();
      second.localRepo?.db.close();
      setToken(undefined);
      vi.unstubAllGlobals();
    }
  },
);

it('新标签尚无版本也会响应另一页的登录存储通知', async () => {
  const first = new AppState();
  const second = new AppState();
  const events = new EventTarget();
  const markers = new Map<string, string>();
  const family = { id: 'announced', name: '先登录家庭', account: 'announced' };
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('BroadcastChannel', undefined);
  vi.stubGlobal('window', events);
  vi.stubGlobal('document', new EventTarget());
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => markers.get(key) ?? null,
    setItem: (key: string, value: string) => markers.set(key, value),
  });
  vi.spyOn(first, 'checkSession').mockResolvedValue();
  vi.spyOn(second, 'checkSession').mockResolvedValue();
  try {
    await first.init();
    await second.init();
    const waiting = first.accountSignal;
    expect(waiting.aborted).toBe(false);
    await second.enterFamily(family, 0, 'announced-token');
    events.dispatchEvent(
      Object.assign(new Event('storage'), { key: 'kids-typing:family-session-version' }),
    );
    expect(waiting.aborted).toBe(true);
    expect(first.family).toBeNull();
  } finally {
    first.localRepo?.db.close();
    second.repo?.db.close();
    second.localRepo?.db.close();
    setToken(undefined);
    vi.unstubAllGlobals();
  }
});

it.each(['none', 'announced', 'unannounced'])(
  '退出落盘中断后可重新登录并保护更晚会话（%s）',
  async (later) => {
    const sentinel = 'kids-typing:family-session-version';
    const markers = new Map<string, string>([[sentinel, 'announced-logout']]);
    const old = { id: 'old-session', name: '已退出家庭', account: 'old-session' };
    const next = { id: 'new-session', name: '重新登录', account: 'new-session' };
    const other = { id: 'other-session', name: '更晚登录', account: 'other-session' };
    vi.stubGlobal('indexedDB', new IDBFactory());
    vi.stubGlobal('BroadcastChannel', undefined);
    vi.stubGlobal('window', new EventTarget());
    vi.stubGlobal('document', new EventTarget());
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => markers.get(key) ?? null,
      setItem: (key: string, value: string) => markers.set(key, value),
    });
    const repo = new Repo(await openDb());
    const reopened = new AppState();
    const otherTab = new AppState();
    const checkSession = vi.spyOn(reopened, 'checkSession').mockResolvedValue();
    vi.spyOn(otherTab, 'checkSession').mockResolvedValue();
    try {
      await repo.setMeta('currentFamily', old);
      await repo.setMeta('familyToken', 'old-token');
      await repo.setMeta('familySessionVersion', 'old-version');
      await reopened.init();
      expect(reopened.family).toBeNull();
      expect(reopened.repo).toBeNull();
      expect(checkSession).not.toHaveBeenCalled();

      const waiting = await reopened.beginAccountRequest();
      if (later !== 'none') {
        await otherTab.init();
        const current = await otherTab.beginAccountRequest();
        await otherTab.enterFamily(other, 0, 'other-token', false, current);
        if (later === 'unannounced') markers.set(sentinel, 'announced-logout');
      }
      const previousVersion = await repo.getMeta('familySessionVersion');
      await reopened.enterFamily(next, 0, 'new-token', false, waiting);
      expect(reopened.family).toEqual(later === 'none' ? next : null);
      expect(await repo.getMeta('currentFamily')).toEqual(later === 'none' ? next : other);
      expect(await repo.getMeta('familyToken')).toBe(
        later === 'none' ? 'new-token' : 'other-token',
      );
      expect(await repo.getMeta('familySessionVersion')).toBe(
        later === 'none' ? markers.get(sentinel) : previousVersion,
      );
    } finally {
      reopened.repo?.db.close();
      reopened.localRepo?.db.close();
      otherTab.repo?.db.close();
      otherTab.localRepo?.db.close();
      repo.db.close();
      setToken(undefined);
      vi.unstubAllGlobals();
    }
  },
);

it('慢档案首次超时后可按更长预算完成同步', async () => {
  const state = new AppState();
  const repo = new Repo(await openDb({}, 'sync-slower-retry'));
  state.repo = repo;
  state.family = { id: 'slow', name: '测试家庭', account: 'slow' };
  const deadline = new AbortController();
  const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValueOnce(deadline.signal);
  const push = vi.mocked(pushOutbox).mockReset().mockResolvedValue({ gone: [] });
  const delayed = Promise.withResolvers<{ gone: string[] }>();
  push.mockReturnValueOnce(delayed.promise);
  const pull = vi.mocked(pullFamily).mockResolvedValue(undefined);
  try {
    const pending = state.syncNow();
    deadline.abort(new DOMException('test deadline', 'TimeoutError'));
    delayed.resolve({ gone: [] });
    await pending;
    expect(state.syncState).toBe('error');
    expect(state.lastSyncAt).toBeUndefined();
    await state.syncNow();
    expect(timeout.mock.calls.map(([ms]) => ms)).toEqual([15000, 30000]);
    expect(state.syncState).toBe('ok');
    expect(pull).toHaveBeenCalled();
  } finally {
    timeout.mockRestore();
    push.mockClear();
    pull.mockClear();
    repo.db.close();
  }
});

it('被动刷新同在途同步合并，续页失败退避期间只允许手动重试抢先', async () => {
  const state = new AppState();
  const repo = new Repo(await openDb({}, 'passive-sync-backoff'));
  state.repo = repo;
  state.family = { id: 'fresh', name: '测试家庭', account: 'fresh' };
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  const held = Promise.withResolvers<undefined>();
  const push = vi.mocked(pushOutbox).mockReset().mockResolvedValue({ gone: [] });
  const pull = vi
    .mocked(pullFamily)
    .mockReset()
    .mockReturnValueOnce(held.promise)
    .mockResolvedValue({});
  try {
    const first = state.syncNow('full', 'passive');
    await vi.waitFor(() => expect(pull).toHaveBeenCalledTimes(1));
    state.syncIfStale();
    await vi.advanceTimersByTimeAsync(1);
    held.reject(new ApiError(503, 'temporarily unavailable'));
    await first;
    expect(state.syncState).toBe('error');
    expect(push).toHaveBeenCalledTimes(1);
    state.syncIfStale();
    await vi.advanceTimersByTimeAsync(1);
    expect(push).toHaveBeenCalledTimes(1);
    state.retrySync();
    await vi.waitFor(() => expect(state.syncState).toBe('ok'));
    expect(push).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(5000);
    expect(push).toHaveBeenCalledTimes(2);
  } finally {
    state.route = { name: 'account' };
    vi.useRealTimers();
    push.mockClear();
    pull.mockClear();
    repo.db.close();
  }
});

it('启动与选人页的被动请求加入同一轮，首轮成功后没有追加空拉', async () => {
  const state = new AppState();
  const repo = new Repo(await openDb({}, 'passive-sync-join'));
  state.repo = repo;
  state.family = { id: 'active', name: '测试家庭', account: 'active' };
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  const held = Promise.withResolvers<undefined>();
  const push = vi.mocked(pushOutbox).mockReset().mockResolvedValue({ gone: [] });
  const pull = vi
    .mocked(pullFamily)
    .mockReset()
    .mockReturnValueOnce(held.promise)
    .mockResolvedValue({});
  try {
    const first = state.syncNow('full', 'passive');
    await vi.waitFor(() => expect(pull).toHaveBeenCalledTimes(1));
    const joined = state.syncNow('full', 'passive');
    state.syncIfStale();
    await vi.advanceTimersByTimeAsync(1);
    held.resolve(undefined);
    await Promise.all([first, joined]);
    expect(push).toHaveBeenCalledTimes(1);
    expect(pull).toHaveBeenCalledTimes(1);
  } finally {
    state.route = { name: 'account' };
    vi.useRealTimers();
    push.mockClear();
    pull.mockClear();
    repo.db.close();
  }
});

it('拉取期间新增的真实待传练习会在成功后接续上传', async () => {
  const state = new AppState();
  const repo = new Repo(await openDb({}, 'changed-sync-followup'));
  state.repo = repo;
  state.family = { id: 'changed', name: '测试家庭', account: 'changed' };
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  const held = Promise.withResolvers<undefined>();
  const push = vi
    .mocked(pushOutbox)
    .mockReset()
    .mockResolvedValue({ gone: [] })
    .mockImplementationOnce(async () => ({ gone: [] }))
    .mockImplementationOnce(async () => {
      await repo.ackOutbox([{ clientId: 'new-practice', ver: 1 }]);
      return { gone: [] };
    });
  const pull = vi
    .mocked(pullFamily)
    .mockReset()
    .mockReturnValueOnce(held.promise)
    .mockResolvedValue({});
  try {
    const first = state.syncNow();
    await vi.waitFor(() => expect(pull).toHaveBeenCalledTimes(1));
    await repo.db.put('outbox', {
      clientId: 'new-practice',
      ver: 1,
      memberId: 'child',
      rec: {},
    });
    state.requestSync(0);
    await vi.advanceTimersByTimeAsync(1);
    held.resolve(undefined);
    await first;
    await vi.waitFor(() => expect(push).toHaveBeenCalledTimes(2));
    await vi.waitFor(() => expect(state.syncState).toBe('ok'));
    expect(await repo.countOutbox()).toBe(0);
  } finally {
    state.route = { name: 'account' };
    vi.useRealTimers();
    push.mockClear();
    pull.mockClear();
    repo.db.close();
  }
});

it('503 自动重试按五秒到期，回到选人页不会提前或推迟重试', async () => {
  const state = new AppState();
  const repo = new Repo(await openDb({}, 'passive-retry-deadline'));
  state.repo = repo;
  state.family = { id: 'deadline', name: '测试家庭', account: 'deadline' };
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  const push = vi.mocked(pushOutbox).mockReset().mockResolvedValue({ gone: [] });
  const pull = vi
    .mocked(pullFamily)
    .mockReset()
    .mockRejectedValueOnce(new ApiError(503, 'temporarily unavailable'))
    .mockResolvedValue({});
  try {
    await state.syncNow('full', 'passive');
    await vi.advanceTimersByTimeAsync(4900);
    state.syncIfStale();
    await vi.advanceTimersByTimeAsync(99);
    expect(push).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(push).toHaveBeenCalledTimes(2);
    await vi.waitFor(() => expect(state.syncState).toBe('ok'));
    expect(pull).toHaveBeenCalledTimes(2);
  } finally {
    state.route = { name: 'account' };
    vi.useRealTimers();
    push.mockClear();
    pull.mockClear();
    repo.db.close();
  }
});

it('在途拉取已因开课中止，快速回地图仍立即补拉一次', async () => {
  const state = new AppState();
  const repo = new Repo(await openDb({}, 'rapid-practice-return'));
  state.repo = repo;
  state.family = { id: 'rapid', name: '测试家庭', account: 'rapid' };
  state.route = { name: 'map' };
  const held = Promise.withResolvers<void>();
  const push = vi.mocked(pushOutbox).mockReset().mockResolvedValue({ gone: [] });
  const pull = vi
    .mocked(pullFamily)
    .mockReset()
    .mockImplementationOnce(async (_, signal) => {
      await held.promise;
      signal.throwIfAborted();
      return undefined;
    })
    .mockResolvedValue({});
  try {
    const first = state.syncNow('full', 'passive');
    await vi.waitFor(() => expect(pull).toHaveBeenCalledTimes(1));
    state.route = { name: 'lesson', lessonId: '1-1' };
    state.route = { name: 'map' };
    state.onRouteChange('map');
    held.resolve();
    await first;
    await vi.waitFor(() => expect(state.syncState).toBe('ok'));
    expect(pull).toHaveBeenCalledTimes(2);
  } finally {
    state.route = { name: 'account' };
    push.mockClear();
    pull.mockClear();
    repo.db.close();
  }
});

it('离线时取消旧请求，恢复联网即开启一轮新的补拉', async () => {
  vi.useFakeTimers({
    toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'],
  });
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('BroadcastChannel', undefined);
  vi.stubGlobal('localStorage', { getItem: () => null, setItem() {} });
  const windowEvents = new EventTarget();
  vi.stubGlobal('window', windowEvents);
  vi.stubGlobal('document', Object.assign(new EventTarget(), { visibilityState: 'visible' }));
  const state = new AppState();
  vi.spyOn(state, 'checkSession').mockResolvedValue();
  const lift = Promise.withResolvers<void>();
  let firstSignal: AbortSignal | undefined;
  let restartedAt = 0;
  const push = vi.mocked(pushOutbox).mockReset().mockResolvedValue({ gone: [] });
  const pull = vi
    .mocked(pullFamily)
    .mockReset()
    .mockImplementationOnce(async (_, signal) => {
      firstSignal = signal;
      await Promise.race([
        lift.promise,
        new Promise<never>((_, reject) =>
          signal.addEventListener('abort', () => reject(signal.reason), { once: true }),
        ),
      ]);
      return undefined;
    })
    .mockImplementationOnce(async () => {
      restartedAt = Date.now();
      return {};
    });
  try {
    await state.init();
    await state.enterFamily({ id: 'reconnect', name: '网络恢复测试家庭', account: 'test' });
    state.route = { name: 'map' };
    const initial = state.syncNow('full', 'passive');
    await vi.waitFor(() => expect(firstSignal).toBeDefined());
    windowEvents.dispatchEvent(new Event('offline'));
    const onlineAt = Date.now();
    windowEvents.dispatchEvent(new Event('online'));
    await vi.advanceTimersByTimeAsync(100);
    expect(firstSignal?.aborted).toBe(true);
    await initial;
    await vi.waitFor(() => expect(state.syncState).toBe('ok'));
    expect(pull).toHaveBeenCalledTimes(2);
    expect(restartedAt - onlineAt).toBeLessThanOrEqual(2000);
  } finally {
    lift.resolve();
    state.route = { name: 'account' };
    state.repo?.db.close();
    state.localRepo?.db.close();
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    push.mockClear();
    pull.mockClear();
  }
});

it('前台空闲的 100 个模拟提交相位均在一分钟内等到下一次拉取', async () => {
  vi.useFakeTimers({
    toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'],
  });
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('BroadcastChannel', undefined);
  vi.stubGlobal('localStorage', { getItem: () => null, setItem() {} });
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('document', Object.assign(new EventTarget(), { visibilityState: 'visible' }));
  const state = new AppState();
  vi.spyOn(state, 'checkSession').mockResolvedValue();
  const push = vi.mocked(pushOutbox).mockReset().mockResolvedValue({ gone: [] });
  const pull = vi.mocked(pullFamily).mockReset().mockResolvedValueOnce({});
  try {
    await state.init();
    await state.enterFamily({ id: 'schedule-phases', name: '轮询测试家庭', account: 'test' });
    state.route = { name: 'map' };
    const roundStart = Date.now();
    await state.syncNow('full', 'passive');
    const firstFinish = state.lastSyncAt;
    let received = 0;
    pull.mockImplementationOnce(async () => {
      await new Promise((resolve) => setTimeout(resolve, 300));
      received = Date.now();
      return {};
    });
    await vi.advanceTimersByTimeAsync(39999);
    expect(pull).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1001);
    await vi.waitFor(() => expect(state.lastSyncAt).toBeGreaterThan(firstFinish ?? 0));
    // 相位确定、可复现。此处测轮询和模拟响应，不代表真实联网渲染时延。
    const waits = Array.from(
      { length: 100 },
      (_, i) => received - (roundStart + 1 + ((i * 10427) % 39998)),
    ).sort((a, b) => a - b);
    expect(waits[0]).toBeGreaterThanOrEqual(0);
    expect(waits[94]).toBeLessThanOrEqual(45000);
    expect(waits[99]).toBeLessThanOrEqual(60000);
  } finally {
    state.route = { name: 'account' };
    state.repo?.db.close();
    state.localRepo?.db.close();
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    push.mockClear();
    pull.mockClear();
  }
});

it('慢页等待超过三十秒仍有反馈，手动重试取消当前请求再启动一轮', async () => {
  const state = new AppState();
  const repo = new Repo(await openDb({}, 'slow-pull-retry'));
  state.repo = repo;
  state.family = { id: 'slow', name: '测试家庭', account: 'slow' };
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
  const deadline = vi
    .spyOn(AbortSignal, 'timeout')
    .mockImplementation(() => new AbortController().signal);
  const lift = Promise.withResolvers<void>();
  let firstSignal: AbortSignal | undefined;
  const push = vi.mocked(pushOutbox).mockReset().mockResolvedValue({ gone: [] });
  const pull = vi
    .mocked(pullFamily)
    .mockReset()
    .mockImplementationOnce(async (_, signal) => {
      firstSignal = signal;
      await Promise.race([
        lift.promise,
        new Promise<never>((_, reject) =>
          signal.addEventListener('abort', () => reject(signal.reason), { once: true }),
        ),
      ]);
      return undefined;
    })
    .mockResolvedValueOnce({});
  try {
    const first = state.syncNow('full', 'passive');
    await vi.waitFor(() => expect(firstSignal).toBeDefined());
    await vi.advanceTimersByTimeAsync(30000);
    expect(state.syncWaiting).toBe(true);
    expect(pull).toHaveBeenCalledTimes(1);
    state.retrySync();
    await first;
    await vi.waitFor(() => expect(state.syncState).toBe('ok'));
    expect(firstSignal?.aborted).toBe(true);
    expect(pull).toHaveBeenCalledTimes(2);
    expect(state.syncWaiting).toBe(false);
  } finally {
    lift.resolve();
    state.route = { name: 'account' };
    vi.clearAllTimers();
    vi.useRealTimers();
    deadline.mockRestore();
    repo.db.close();
    push.mockClear();
    pull.mockClear();
  }
});

it('打字中只上传，离开练习立即排入完整同步，并在下载前刷新待传数', async () => {
  const repo = new Repo(await openDb());
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  app.repo = repo;
  app.family = { id: 'test', name: '测试家庭', account: 'test' };
  app.pending = 1;
  app.route = { name: 'lesson', lessonId: '1-1' };
  let finishPush = () => {};
  const uploading = new Promise<{ gone: string[] }>((resolve) => {
    finishPush = () => resolve({ gone: [] });
  });
  vi.mocked(pushOutbox).mockReturnValueOnce(uploading).mockResolvedValue({ gone: [] });
  vi.mocked(pullFamily).mockImplementation(async () => {
    expect(app.pending).toBe(0);
    return {};
  });
  try {
    const practiceSync = app.syncNow('full');
    expect(pushOutbox).toHaveBeenCalledTimes(1);
    expect(pullFamily).not.toHaveBeenCalled();
    app.route = { name: 'map' };
    app.onRouteChange('map');
    finishPush();
    await practiceSync;
    await vi.waitFor(() => expect(app.dataRev).toBe(1));
    expect(pullFamily).toHaveBeenCalledTimes(1);
    expect(app.syncState).toBe('ok');
    expect(vi.getTimerCount()).toBe(0);
    vi.mocked(pullFamily).mockResolvedValueOnce(undefined);
    await app.syncNow();
    expect(app.dataRev).toBe(1);
  } finally {
    vi.useRealTimers();
    app.repo = null;
    app.family = null;
    repo.db.close();
  }
});

it('同一家庭用临时密码登录后，同步入口可以重新打开改密页', async () => {
  const state = new AppState();
  const family = { id: 'same', name: '测试家庭', account: 'same' };
  state.family = family;
  state.localRepo = new Repo(await openDb({}, 'same-family-auth'));
  try {
    await state.onApiError(new ApiError(401, 'login required'));
    await state.rememberFamily(family, 'temporary-session', true);
    state.route = { name: 'profiles' };
    state.retrySync();
    expect(state.route).toMatchObject({ name: 'account', mode: 'change' });
  } finally {
    state.localRepo.db.close();
    setToken(undefined);
  }
});

const child = {
  id: 'child',
  avatar: 'bear',
  createdAt: 1,
  settings: { sound: true, voice: false, animations: true },
};

it('换人读取失败不能让下一位成员留在上一位的界面中', async () => {
  const state = new AppState();
  const repo = new Repo(await openDb({}, 'selection-failure'));
  state.repo = repo;
  state.route = { name: 'map' };
  state.profile = { ...child, id: 'old' };
  await repo.updateProfile(child);
  await repo.setMeta('lastMemberId', 'old');
  vi.spyOn(repo, 'getProgress').mockRejectedValueOnce(new Error('read failed'));
  await expect(state.selectProfile(child)).rejects.toThrow('read failed');
  expect(state.profile).toBeNull();
  expect(state.route.name).toBe('profiles');
  expect(await repo.getMeta('lastMemberId')).toBe('old');
  repo.db.close();
});

it('主动交还时本机立即锁定，离线重载先补发锁定，不采纳旧会话解锁状态', async () => {
  const state = new AppState();
  const repo = new Repo(await openDb({}, 'handoff-offline'));
  const fam = { id: 'f', name: '测试家庭', account: 'demo' };
  state.repo = state.localRepo = repo;
  state.family = fam;
  state.online = false;
  state.pinUntil = Date.now() + 60_000;
  await state.lockParent();
  expect(state.pinOk).toBe(false);
  expect(await repo.getMeta('pendingPinLock')).toBe(true);
  state.online = true;
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 204 }))
    .mockResolvedValueOnce(Response.json({ family: fam, pinUntil: 0, pinSet: true }));
  vi.stubGlobal('fetch', fetcher);
  vi.spyOn(state, 'syncNow').mockResolvedValue();
  try {
    await state.checkSession();
    expect(fetcher.mock.calls[0]![0]).toContain('/api/pin/lock');
    expect(state.pinOk).toBe(false);
    expect(await repo.getMeta('pendingPinLock')).toBe(false);
  } finally {
    vi.unstubAllGlobals();
    repo.db.close();
  }
});

it('服务器暂时无法锁定时，在线刷新也不能采用过时授权', async () => {
  const state = new AppState();
  const repo = new Repo(await openDb({}, 'handoff-unavailable'));
  const family = { id: 'test', name: '测试家庭', account: 'demo' };
  state.repo = state.localRepo = repo;
  state.family = family;
  state.online = true;
  const pinUntil = Date.now() + 30_000;
  state.pinUntil = pinUntil;
  const failed = () => Response.json({ error: 'temporarily unavailable' }, { status: 503 });
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(failed())
    .mockResolvedValueOnce(failed())
    .mockResolvedValueOnce(Response.json({ family, pinUntil, pinSet: true }))
    .mockResolvedValueOnce(new Response(null, { status: 204 }))
    .mockResolvedValueOnce(Response.json({ family, pinUntil: 0, pinSet: true }));
  vi.stubGlobal('fetch', fetcher);
  vi.spyOn(state, 'syncNow').mockResolvedValue();
  try {
    await state.lockParent();
    await state.checkSession();
    expect(state.pinLockPending).toBe(true);
    expect(state.pinOk).toBe(false);
    expect(await repo.getMeta('pendingPinLock')).toBe(true);
    await state.checkSession();
    expect(state.pinLockPending).toBe(false);
    expect(state.pinOk).toBe(false);
    expect(await repo.getMeta('pendingPinLock')).toBe(false);
  } finally {
    vi.unstubAllGlobals();
    repo.db.close();
  }
});

it('旧版窗口原位改写同一条记录，收到刷新后进步页读到新值', async () => {
  const state = new AppState();
  const repo = new Repo(await openDb({}, 'legacy-update'));
  const old = await openDb({}, 'legacy-update');
  state.repo = repo;
  try {
    await repo.updateProfile(child);
    const row = {
      profileId: child.id,
      startedAt: 100,
      refId: '1-1',
      kind: 'lesson' as const,
      complete: false,
      durationMs: 500,
      firstTryCorrect: 2,
      targetChars: 2,
      accuracy: 1,
      wpm: 48,
      cpm: 240,
      maxCombo: 2,
      extraErrors: 0,
      perKey: {},
    };
    const id = await old.add('sessions', row);
    const before = await repo.progressSessions(child.id);
    await old.put('sessions', { ...row, id, complete: true });
    await state.afterDataReplaced();
    expect(await repo.progressSessions(child.id)).toMatchObject([{ complete: true }]);
    expect(before[0]?.complete).toBe(false);
  } finally {
    repo.db.close();
    old.close();
  }
});

it('加载档案期间收到同步刷新或切走时，不沿用旧进度发勋章或拉回地图', async () => {
  const state = new AppState();
  const repo = new Repo(await openDb({}, 'selection-test'));
  state.repo = repo;
  await repo.updateProfile(child);
  const other = { ...child, id: 'other' };
  await repo.updateProfile(other);
  state.profile = { ...child, id: 'previous' };
  state.progress = { '1-1': { ...emptyProgress(), stars: 3, firstPassedAt: 1 } };
  const reading = Promise.withResolvers<Awaited<ReturnType<Repo['getProgress']>>>();
  const load = vi.spyOn(repo, 'getProgress').mockReturnValueOnce(reading.promise);

  const select = state.selectProfile(child);
  expect(state.progress).toEqual({});
  await vi.waitFor(() => expect(load).toHaveBeenCalledWith(child.id));
  await state.afterDataReplaced();
  const later = state.selectProfile(other);
  state.route = { name: 'parent' };
  const parent = state.route;
  reading.resolve({});
  await Promise.all([select, later]);
  expect(state.route).toBe(parent);
  expect((await repo.listProfiles()).every((p) => !p.badges?.['first-lesson'])).toBe(true);
  await state.selectProfile(child);
  expect(state.route.name).toBe('map');
  repo.db.close();
});

it.each([
  [401, 'login required', 'login'],
  [403, 'must change password', 'change'],
] as const)('同步遇到 %s 时不重挂账户页，返回选人也暂停自动同步', async (status, code, mode) => {
  const state = new AppState();
  state.family = { id: 'old', name: '旧家庭', account: 'old' };
  const repo = new Repo(await openDb({}, 'auth-error-' + mode));
  state.repo = repo;
  const push = vi.mocked(pushOutbox).mockClear().mockRejectedValueOnce(new ApiError(status, code));
  await state.syncNow();
  expect(state.syncState).toBe('idle');
  expect(state.route).toMatchObject({ name: 'account', mode });
  const route = state.route;
  await state.onApiError(new ApiError(status, code));
  await state.syncNow();
  expect(state.route).toBe(route);

  state.route = { name: 'profiles' };
  state.syncIfStale();
  await state.syncNow();
  expect(state.route.name).toBe('profiles');
  expect(push).toHaveBeenCalledTimes(1);
  state.retrySync();
  expect(state.route).toMatchObject({ name: 'account', mode });
  repo.db.close();
});

it.each([204, 410, 503])('家庭注销迟到回执 %s 不清掉已经换入的家庭及离线数据', async (status) => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  const req = Promise.withResolvers<Response>();
  vi.stubGlobal('fetch', vi.fn().mockReturnValueOnce(req.promise));
  const state = new AppState();
  const old = { id: 'delete-start', name: '已注销家庭', account: 'former' };
  const next = { id: 'delete-end', name: '在用家庭', account: 'current' };
  state.localRepo = new Repo(await openDb());
  const current = new Repo(await openDb({}, familyDbName(next.id)));
  try {
    state.family = old;
    const previous = new Repo(await openDb({}, familyDbName(old.id)));
    state.repo = previous;
    await previous.updateProfile(child);
    const pending = state.deleteFamily(old.name, 'test-only');
    previous.db.close();
    state.repo = current;
    state.family = next;
    await current.updateProfile(child);
    await current.patchSettings(child.id, { sound: false });
    await state.localRepo.setMeta('currentFamily', next);
    req.resolve(
      status === 204
        ? new Response(null, { status })
        : Response.json(
            { error: status === 410 ? 'family deleted' : 'deletion pending' },
            { status },
          ),
    );
    await pending;
    expect(state.family?.id).toBe(next.id);
    expect(await state.localRepo.getMeta('currentFamily')).toEqual(next);
    expect(await current.listDirtyMembers()).toHaveLength(1);
    expect((await indexedDB.databases()).some((db) => db.name === familyDbName(old.id))).toBe(
      status === 503,
    );
    expect(await state.onApiError(new ApiError(410, 'family deleted', {}, old.id))).toBe(true);
    expect(state.family?.id).toBe(next.id);
  } finally {
    current.db.close();
    state.localRepo.db.close();
    vi.unstubAllGlobals();
  }
});

it('切换家庭先中止旧库上传，临时密码登进新家庭后可刷新恢复改密', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  const fetcher = vi.fn<typeof fetch>();
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('fetch', fetcher);
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('document', new EventTarget());
  vi.stubGlobal('BroadcastChannel', undefined);
  const state = new AppState();
  const old = { id: 'previous', name: '旧家庭', account: 'previous' };
  const next = { id: 'new', name: '新家庭', account: 'new' };
  state.family = old;
  state.localRepo = new Repo(await openDb());
  state.repo = new Repo(await openDb({}, familyDbName(old.id)));
  const oldRepo = state.repo;
  await oldRepo.updateProfile(child);
  await oldRepo.patchSettings(child.id, { sound: false });
  const uploading = Promise.withResolvers<{ gone: string[] }>();
  const push = vi.mocked(pushOutbox).mockClear().mockReturnValueOnce(uploading.promise);
  const inFlight = state.syncNow();
  const signal = push.mock.calls[0]?.[1];
  await state.onApiError(new ApiError(401, 'login required'));
  await state.rememberFamily(next, 'temporary-session');
  uploading.resolve({ gone: [] });
  await inFlight;
  expect(signal?.aborted).toBe(true);
  expect(state.repo).toBeNull();
  await state.syncNow();
  expect(push).toHaveBeenCalledTimes(1);
  const reopen = new Repo(await openDb({}, familyDbName(old.id)));
  expect(await reopen.listDirtyMembers()).toHaveLength(1);
  reopen.db.close();

  const refreshed = new AppState();
  try {
    fetcher.mockResolvedValueOnce(
      Response.json({ family: next, pinSet: true, mustChangePassword: true }),
    );
    await refreshed.init();
    await vi.waitFor(() =>
      expect(refreshed.route).toMatchObject({ name: 'account', mode: 'change' }),
    );
    expect(fetcher.mock.calls[0]?.[1]?.headers).toMatchObject({
      'x-family-id': next.id,
      authorization: 'Bearer temporary-session',
    });
  } finally {
    refreshed.repo?.db.close();
    refreshed.localRepo?.db.close();
    state.localRepo.db.close();
    setToken(undefined);
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});

it('家长设置接口拒绝时保留本机值，PIN 过期要求重新验证', async () => {
  const state = new AppState();
  state.family = { id: 'settings', name: '设置家庭', account: 'settings' };
  setFamilyHeader(state.family.id);
  const repo = new Repo(await openDb({}, 'settings-test'));
  state.repo = repo;
  state.pinUntil = Date.now() + 60000;
  await repo.updateProfile(child);
  const fetcher = vi.fn<typeof fetch>();
  vi.stubGlobal('fetch', fetcher);
  try {
    fetcher.mockResolvedValueOnce(Response.json({ error: 'pin required' }, { status: 403 }));
    await expect(state.setSettings(child.id, { handDemo: false })).rejects.toMatchObject({
      status: 403,
    });
    expect(state.pinOk).toBe(false);
    fetcher.mockRejectedValueOnce(new TypeError('offline'));
    await expect(state.setSettings(child.id, { alwaysHint: true })).rejects.toThrow('offline');
    expect((await repo.listProfiles())[0]?.settings).toEqual(child.settings);
  } finally {
    setFamilyHeader(undefined);
    repo.db.close();
    vi.unstubAllGlobals();
  }
});

it('投递跨天草稿记到当天，立即备份、发加练勋章并累计用时', async () => {
  const state = new AppState();
  const repo = new Repo(await openDb({}, 'postcard-test'));
  state.repo = repo;
  state.family = { id: 'mail', name: '邮局家庭', account: 'mail' };
  state.profile = child;
  state.route = { name: 'postoffice' };
  await repo.updateProfile(child);
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
  const midnight = dayStart(Date.now());
  vi.setSystemTime(midnight + 1000);
  vi.stubGlobal('document', { visibilityState: 'visible' });
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('sessionStorage', { setItem() {}, removeItem() {} });
  const coins = vi.spyOn(repo, 'listCoinRecords');
  const snapshot = vi.spyOn(repo, 'snapshot');
  try {
    const draft = newMail(makeBottle(123), { ...state.newRun(), startedAt: midnight - 60000 }, []);
    draft.parts.english = { chars: 10, first: 10, extra: 0, ms: 6000, missed: '' };
    await state.deliverMail(draft);
    expect(state.practiceMs).toBe(0); // 邮局页面已按前台时间报告，投递不重复累加。
    expect(snapshot).toHaveBeenCalledOnce();
    expect(coins).toHaveBeenCalledBefore(snapshot);
    expect((await repo.listProfiles())[0]?.badges?.comeback).toBeDefined();
    expect(await repo.listSessions(child.id)).toMatchObject([
      { refId: POSTCARD, startedAt: midnight },
    ]);
  } finally {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    repo.db.close();
  }
});

it('护眼在存档前不会打开，保存失败后可在原安全点重试', async () => {
  const state = new AppState();
  state.route = { name: 'lesson', lessonId: '1-1' };
  state.activeTick(60 * 60_000);
  const resume = vi.fn();
  let finishSave: (saved: boolean) => void = () => {};
  const write = new Promise<boolean>((resolve) => (finishSave = resolve));
  expect(state.restAt(() => write, resume)).toBe(true);
  expect(state.rest?.ready).toBe(false);
  state.finishRest();
  expect(resume).not.toHaveBeenCalled();

  finishSave(false);
  await vi.waitFor(() => expect(state.rest).toBeNull());
  expect(state.restAt(() => true, resume)).toBe(true);
  await vi.waitFor(() => expect(state.rest?.ready).toBe(true));
  state.finishRest();
  expect(resume).toHaveBeenCalledOnce();
  expect(state.practiceMs).toBe(0);
});

it('checkBadges 传入 memberId、routebook 家庭条目与变式曝光，支持即时授章与防刷拦截', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  const state = new AppState();
  const repo = new Repo(await openDb({}, 'check-badges-integration'));
  try {
    state.repo = repo;
    state.family = { id: 'fam', name: '海岛家', account: 'fam' };
    const sibling = { ...child, id: 'sibling' };
    await repo.updateProfile(child);
    await repo.updateProfile(sibling);

    // sibling 写了成功路书，不能算到 child 头上
    await repo.saveFamilyItem({
      id: 'rb-sibling',
      familyId: 'fam',
      memberId: sibling.id,
      type: 'routebook',
      deleted: false,
      json: {
        kind: 'routebook',
        rootId: 'r-sib',
        rev: 1,
        mapSeed: 0,
        mapKind: 'starter',
        rulesVer: 1,
        title: '别人的路书',
        lines: ['go 4'],
        mode: 'author',
        outcome: { reachedGoal: true, reachedStep: 1, totalLines: 1 },
      },
    });
    // child 做过一次引导影子实验和一次新变式无提示挑战，但该变式在 exposure 里被标为已曝光提示
    await repo.recordVariantExposure(child.id, 'shadow:shell:s7:t3', {
      concept: 'shadow-size',
      firstSeenAt: 10,
      hintExposed: true,
    });
    await repo.saveResult(child.id, {
      session: {
        profileId: child.id,
        clientId: 'sh-1',
        ver: 1,
        kind: 'activity',
        refId: 'shadow-lab',
        startedAt: 1000,
        durationMs: 5000,
        complete: true,
        targetChars: 4,
        firstTryCorrect: 4,
        extraErrors: 0,
        accuracy: 1,
        cpm: 48,
        wpm: 0,
        maxCombo: 0,
        perKey: {},
        activityPassed: true,
        activity: {
          activityVer: 1,
          seed: 1,
          params: { guidedSilhouette: 'fish', challengeVariantId: 'shadow:shell:s7:t3' },
          payload: {
            predict: { question: 'nearer', firstChoice: 'bigger', resolved: true },
            explore: {
              startPos: 5,
              steps: [
                [100, 'f'],
                [200, 'j'],
                [300, 'j'],
              ],
            },
            challenge: {
              variantId: 'shadow:shell:s7:t3',
              startPos: 7,
              targetPos: 3,
              steps: [
                [400, 'f'],
                [500, 'f'],
                [600, 'f'],
                [700, 'f'],
              ],
              hintUsed: false,
              confirmedAt: 800,
            },
          },
        },
      },
    });

    state.profile = child;
    const firstAwarded = await state.checkBadges();
    expect(firstAwarded.map((b) => b.id)).toContain('island-light-observer');
    expect(firstAwarded.map((b) => b.id)).not.toContain('island-shadow-transfer');
    expect(firstAwarded.map((b) => b.id)).not.toContain('island-route-author');

    // child 自己保存路书后，checkBadges 应即时授予 island-route-author
    await repo.saveFamilyItem({
      id: 'rb-child',
      familyId: 'fam',
      memberId: child.id,
      type: 'routebook',
      deleted: false,
      json: {
        kind: 'routebook',
        rootId: 'r-child',
        rev: 1,
        mapSeed: 0,
        mapKind: 'starter',
        rulesVer: 1,
        title: '我的路书',
        lines: ['go 4'],
        mode: 'author',
        outcome: { reachedGoal: true, reachedStep: 1, totalLines: 1 },
      },
    });
    const secondAwarded = await state.checkBadges();
    expect(secondAwarded.map((b) => b.id)).toEqual(['island-route-author']);
  } finally {
    vi.clearAllTimers();
    vi.useRealTimers();
    state.repo = null;
    state.family = null;
    repo.db.close();
  }
});

it('addToShowcase、setReadingMode 与 dismissErrandToday 保持档案隔离且满 5 枚不顶掉已有项', async () => {
  const state = new AppState();
  const repo = new Repo(await openDb({}, 'showcase-isolation'));
  try {
    state.repo = repo;
    const childB = { ...child, id: 'child-b' };
    await repo.updateProfile(child);
    await repo.updateProfile(childB);
    state.profiles = [child, childB];
    state.profile = child;

    expect(await state.addToShowcase('first-lesson')).toBe(true);
    expect(await state.addToShowcase('comeback')).toBe(true);
    expect(await state.addToShowcase('stars-30')).toBe(true);
    expect(await state.addToShowcase('stars-100')).toBe(true);
    expect(await state.addToShowcase('first-3star')).toBe(true);
    expect(await state.addToShowcase('quiz-3star')).toBe(false);
    expect(state.profile?.showcase).toEqual([
      'first-lesson',
      'comeback',
      'stars-30',
      'stars-100',
      'first-3star',
    ]);

    await state.setReadingMode('visual');
    await state.dismissErrandToday('milestone:shells');
    expect(state.profile?.settings.readingMode).toBe('visual');
    expect(state.profile?.errands?.dismissedDay?.['milestone:shells']).toBeDefined();

    // 切换到 childB 不串展示板与差事状态
    await state.selectProfile(childB);
    expect(state.profile?.id).toBe('child-b');
    expect(state.profile?.showcase).toBeUndefined();
    expect(state.profile?.settings.readingMode).toBeUndefined();
    expect(state.profile?.errands).toBeUndefined();
  } finally {
    state.repo = null;
    repo.db.close();
  }
});
