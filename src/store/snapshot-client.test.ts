import 'fake-indexeddb/auto';
import { afterEach, expect, it, vi } from 'vitest';
import { openDb } from './db';
import { Repo } from './repo';
import { backgroundSnapshot } from './snapshot-client';
import { writeSnapshot } from './snapshot';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it.each([
  ['saved', 4000],
  ['saved', 3999],
  ['failed', 4000],
  ['unavailable', 4000],
  ['blocked', 0],
] as const)(
  '大档案自动备份 %s（已有 %i 条投影）只传连接信息，失败留待办，不重复备份',
  async (mode, projected) => {
    const db = await openDb({}, 'snapshot-' + mode + '-' + projected);
    const repo = new Repo(db);
    const terminate = vi.fn();
    const send = vi.fn();
    const count = vi.spyOn(db, 'count').mockResolvedValue(5000);
    await repo.setMeta('historyCount', projected);
    class TestWorker {
      terminate = terminate;
      onmessage!: (event: { data: string }) => void;
      constructor() {
        if (mode === 'blocked') throw new Error('not available');
      }
      async postMessage(data: { name: string; version: number }) {
        send(data);
        if (mode === 'saved') {
          const other = await openDb({}, data.name);
          try {
            await writeSnapshot(other, true);
          } finally {
            other.close();
          }
        }
        this.onmessage({ data: mode });
      }
    }
    vi.stubGlobal('Worker', TestWorker);
    try {
      await repo.setMeta('snapshotPending', true);
      if (mode === 'failed') await expect(repo.snapshot(true)).rejects.toThrow('自动备份未完成');
      else await repo.snapshot(true);
      expect(count).toHaveBeenCalledTimes(projected < 4000 ? 1 : 0);
      if (mode !== 'blocked') {
        expect(send).toHaveBeenCalledExactlyOnceWith({ name: db.name, version: db.version });
        expect(terminate).toHaveBeenCalledTimes(1);
      }
      expect(await repo.getMeta('snapshotPending')).toBe(mode === 'failed' ? true : undefined);
      expect((await repo.getMeta('snapshots'))?.length ?? 0).toBe(mode === 'failed' ? 0 : 1);
    } finally {
      db.close();
    }
  },
);

it('线程没有回复时释放线程，交还原备份路径', async () => {
  const db = await openDb({}, 'snapshot-hang');
  const terminate = vi.fn();
  vi.useFakeTimers();
  vi.stubGlobal(
    'Worker',
    class {
      terminate = terminate;
      postMessage = vi.fn();
    },
  );
  try {
    const backup = backgroundSnapshot(db);
    await vi.advanceTimersByTimeAsync(30000);
    expect(await backup).toBe(false);
    expect(terminate).toHaveBeenCalledTimes(1);
  } finally {
    db.close();
  }
});
