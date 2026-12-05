// 验证练习中的只上传如何衔接离开练习后的完整同步。by AI.Coding
import 'fake-indexeddb/auto';
import { expect, it, vi } from 'vitest';
import { makeBottle } from '../content/bottle';
import { LESSONS } from '../content/lessons';
import { newMail, POSTCARD } from '../engine/postcard';
import { emptyProgress } from '../engine/progress';
import { dayStart } from '../engine/time';
import { familyDbName, openDb } from '../store/db';
import { ApiError, pullFamily, pushOutbox, setToken } from '../store/family';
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

it('切换家庭先中止旧库上传，临时密码登进新家庭后可刷新恢复改密', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  const fetcher = vi.fn<typeof fetch>();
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
  const snapshot = vi.spyOn(repo, 'snapshot');
  try {
    const draft = newMail(makeBottle(123), { ...state.newRun(), startedAt: midnight - 60000 }, []);
    draft.parts.english = { chars: 10, first: 10, extra: 0, ms: 6000, missed: '' };
    await state.deliverMail(draft);
    expect(state.practiceMs).toBe(0); // 邮局页面已按前台时间报告，投递不重复累加。
    expect(snapshot).toHaveBeenCalledOnce();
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
