import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it } from 'vitest';
import { openDb, type SessionRec } from './db';
import { Repo, SNAPSHOT_KEEP, validateExport } from './repo';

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
beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  repo = new Repo(await openDb());
});

describe('Repo', () => {
  it('档案、进度、会话、逐键统计读写', async () => {
    const p = await repo.createProfile('octopus');
    const q = await repo.createProfile('cat', '小明');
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
    const p = await repo.createProfile('a');
    const q = await repo.createProfile('b');
    for (const id of [p.id, q.id])
      await repo.saveResult(id, {
        session: session(id, 1),
        lesson: { id: '1-1', progress },
        keyStats: { f: stat },
      });
    await repo.deleteProfile(p.id);
    expect((await repo.listProfiles()).map((x) => x.id)).toEqual([q.id]);
    expect(await repo.listSessions(p.id)).toEqual([]);
    expect(await repo.getKeyStats(p.id)).toEqual({});
    expect(await repo.getProgress(q.id)).toEqual({ '1-1': progress });
    expect(await repo.getMeta('deletedProfiles')).toEqual([p.id]);
  });

  it('mergeLocal：一个事务里读出、合并、写回；返回 null 时不动数据', async () => {
    const p = await repo.createProfile('a');
    await repo.saveResult(p.id, { session: session(p.id, 1) });
    expect(await repo.mergeLocal(() => null)).toBeNull();
    expect(await repo.listSessions(p.id)).toHaveLength(1);
    await repo.mergeLocal((local) => ({
      ...local,
      sessions: [...local.sessions, { ...session(p.id, 5), id: 99 }],
      deleted: ['gone'],
    }));
    expect(await repo.listSessions(p.id)).toHaveLength(2);
    expect(await repo.getMeta('deletedProfiles')).toEqual(['gone']);
    // 显式写入大 id 后，自增 id 不会撞上
    expect(await repo.saveResult(p.id, { session: session(p.id, 9) })).toBeGreaterThan(99);
  });

  it('导入中途遇到不可克隆的数据，回滚四张表及同步版本', async () => {
    const p = await repo.createProfile('fox');
    await repo.saveResult(p.id, {
      session: session(p.id, 1000),
      lesson: { id: '1-1', progress },
      keyStats: { f: stat },
    });
    const before = await repo.exportAll();
    const revision = await repo.getMeta('syncRevision');
    // 模拟合并后的记录在写入时抛 DataCloneError，此时 clear 已经入队。
    await expect(
      repo.importAll(before, (local) => ({
        ...local,
        sessions: local.sessions.map((s) => ({ ...s, extra: () => {} })),
      })),
    ).rejects.toThrow();
    expect(await repo.exportAll()).toEqual({ ...before, exportedAt: expect.any(Number) });
    expect(await repo.getMeta('syncRevision')).toBe(revision);
  });

  it('拒绝损坏或主键冲突的备份，保留原档和待同步版本', async () => {
    const p = await repo.createProfile('bear');
    await repo.saveResult(p.id, {
      session: session(p.id, 1),
      lesson: { id: '1-1', progress },
      keyStats: { f: stat },
    });
    const original = await repo.exportAll();
    const revision = await repo.getMeta('syncRevision');
    const [one] = original.sessions;
    for (const bad of [
      { sessions: [{ profileId: p.id, startedAt: 1 }] },
      { sessions: [one, { ...one, startedAt: 2, runId: 'second' }] },
      { sessions: [one, { ...one, id: 99 }] },
      {
        sessions: [
          {
            ...one,
            keyCounts: [
              ['f', 2],
              ['fj', 3],
            ],
          },
        ],
      },
      { sessions: [{ ...one, keyCounts: [['f', -1]] }] },
      { sessions: [{ ...one, keyCounts: { f: 4 } }] },
      { profiles: [p, p] },
      { progress: [...original.progress, ...original.progress] },
      { keyStats: [...original.keyStats, ...original.keyStats] },
    ]) {
      await expect(repo.importAll({ ...original, ...bad })).rejects.toThrow('导入文件无效');
      expect(await repo.exportAll()).toEqual({ ...original, exportedAt: expect.any(Number) });
      expect(await repo.getMeta('syncRevision')).toBe(revision);
    }
  });

  it('兼容无运行编号的旧会话、压缩会话和混合自增主键', async () => {
    const p = await repo.createProfile('cat');
    const backup = await repo.exportAll();
    const old = session(p.id, 1);
    await repo.importAll({
      ...backup,
      sessions: [old, { ...old, id: 1, startedAt: 2, perKey: {}, keyCounts: [['fj', 5]] }],
    });
    const restored = await repo.listSessions(p.id);
    expect(restored.map((r) => r.startedAt)).toEqual([1, 2]);
    expect(restored[0]!.id).not.toBe(1);
    expect(restored[1]).toMatchObject({ id: 1, keyCounts: [['fj', 5]] });
  });

  it('导出再导入，数据一致', async () => {
    const p = await repo.createProfile('a');
    await repo.saveResult(p.id, {
      session: session(p.id, 1),
      lesson: { id: '1-1', progress },
      keyStats: { f: stat },
    });
    const dump = JSON.parse(JSON.stringify(await repo.exportAll()));
    await repo.deleteProfile(p.id);
    await repo.createProfile('junk');
    await repo.importAll(dump);
    const again = await repo.exportAll();
    expect({ ...again, exportedAt: 0 }).toEqual({ ...dump, exportedAt: 0 });
  });

  it('导入前校验，坏文件不动现有数据', async () => {
    const p = await repo.createProfile('a');
    await expect(repo.importAll({ app: 'other' })).rejects.toThrow('不是本应用');
    await expect(repo.importAll({ ...(await repo.exportAll()), version: 2 })).rejects.toThrow(
      '新版本',
    );
    const bad = {
      ...(await repo.exportAll()),
      progress: [{ profileId: 'ghost', lessonId: 'x', stars: 1 }],
    };
    await expect(repo.importAll(bad)).rejects.toThrow('进度');
    expect((await repo.listProfiles()).map((x) => x.id)).toEqual([p.id]);
    expect(() => validateExport(null)).toThrow();
  });

  it('自动快照只保留 3 份', async () => {
    await repo.createProfile('a');
    for (let i = 0; i < 5; i++) await repo.snapshot();
    const snaps = await repo.getMeta('snapshots');
    expect(snaps).toHaveLength(SNAPSHOT_KEEP);
    expect(JSON.parse(snaps![0]!.json).profiles).toHaveLength(1);
    expect(await repo.getMeta('lastSnapshotAt')).toBe(snaps![0]!.at);
  });

  it('家长 PIN 只存哈希', async () => {
    expect(await repo.hasPin()).toBe(false);
    await repo.setPin('1234');
    expect(await repo.getMeta('parentPinHash')).not.toContain('1234');
    expect(await repo.checkPin('1234')).toBe(true);
    expect(await repo.checkPin('0000')).toBe(false);
  });

  it('schema：版本号写入 meta', async () => {
    expect(await repo.getMeta('schemaVersion')).toBe(1);
  });

  it('别的连接要升级时，本连接关闭并通知', async () => {
    let stale = false;
    await openDb({ onStale: () => (stale = true) });
    const { openDB } = await import('idb');
    const up = await openDB('kids-typing', 2);
    expect(stale).toBe(true);
    up.close();
  });
});
