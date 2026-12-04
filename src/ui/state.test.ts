// 验证练习中的只上传如何衔接离开练习后的完整同步。by AI.Coding
import 'fake-indexeddb/auto';
import { expect, it, vi } from 'vitest';
import { openDb } from '../store/db';
import { pullFamily, pushOutbox } from '../store/family';
import { Repo } from '../store/repo';
import { app } from './state.svelte';

vi.mock('../store/family', async (load) => ({
  ...(await load<typeof import('../store/family')>()),
  pullFamily: vi.fn(),
  pushOutbox: vi.fn(),
}));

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
