// 验证练习中的只上传如何衔接离开练习后的完整同步。by AI.Coding
import 'fake-indexeddb/auto';
import { expect, it, vi } from 'vitest';
import { CHALLENGE_UNIT, LESSONS } from '../content/lessons';
import { openDb } from '../store/db';
import { pullFamily, pushOutbox } from '../store/family';
import { Repo } from '../store/repo';
import { app } from './state.svelte';

vi.mock('../store/family', async (load) => ({
  ...(await load<typeof import('../store/family')>()),
  pullFamily: vi.fn(),
  pushOutbox: vi.fn(),
}));

it('回地图沿用刚打开的练习所在岛，跨岛下一课与各类加练更新锚点', () => {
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
  expect(app.mapUnit).toBe(app.currentLesson.unit);
  app.route = { name: 'drill', challenge: true };
  expect(app.mapUnit).toBe(CHALLENGE_UNIT);
  app.progress = {};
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
  } finally {
    vi.useRealTimers();
    app.repo = null;
    app.family = null;
    repo.db.close();
  }
});
