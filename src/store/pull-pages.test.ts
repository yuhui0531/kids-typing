// 断线或换标签不丢续页，完整对账在末页才生效。by AI.Coding
import 'fake-indexeddb/auto';
import { afterEach, expect, it, vi } from 'vitest';
import { openDb } from './db';
import { pullFamily, pushOutbox } from './family';
import type { PullPageMeta, PullResult } from './pull-protocol';
import { Repo } from './repo';

const profile = {
  id: 'pull-child',
  avatar: 'bear',
  name: '本机档案',
  createdAt: 1,
  settings: { sound: true, voice: false, animations: true },
};
const stats = { emaErr: 0.25, emaMs: 180, n: 4, confusions: { d: 1 }, updatedAt: 1 };
const oldProgress = {
  stars: 3,
  bestAccuracy: 1,
  bestWpm: 35,
  attempts: 1,
  failStreak: 0,
  provisional: false,
  firstPassedAt: 1,
};

/** 构造会带入真实 IndexedDB 写事务的最小会话。 */
function record(clientId: string, memberId = profile.id): PullResult['records'][number] {
  return {
    clientId,
    memberId,
    ver: 1,
    startedAt: 1,
    refId: '1-1',
    kind: 'lesson',
    complete: true,
    durationMs: 4000,
    targetChars: 3,
    firstTryCorrect: 3,
    extraErrors: 0,
    accuracy: 1,
    wpm: 9,
    cpm: 45,
    maxCombo: 1,
  };
}

/** 保持新旧服务的业务响应形状相同。 */
function payload(cursor: number, fields: Partial<PullResult> = {}): PullResult {
  return { cursor, deleted: [], members: [], records: [], progress: [], keyStats: [], ...fields };
}

/** 加入从哪个页标记返回、后面还有哪一页的响应凭据。 */
function page(
  cursor: number,
  from: string | null,
  next: string | null,
  fields: Partial<PullResult> = {},
  extra: Partial<PullPageMeta> = {},
) {
  return { ...payload(cursor, fields), page: { from, next, head: cursor, ...extra } };
}

afterEach(() => vi.unstubAllGlobals());

it.each([false, true])(
  '先上传才发现快照回退时，缺档成员保留本机成绩和队列，恢复期间变更名单 %s',
  async (changed) => {
    const repo = new Repo(await openDb({}, 'pull-orphan-' + changed));
    const fresh = { ...profile, id: 'restored-sibling' };
    try {
      await repo.applyPull(payload(90, { members: [profile, fresh] }));
      await repo.saveResult(profile.id, {
        session: { ...record('unseen'), profileId: profile.id, perKey: {} },
        lesson: { id: '1-1', progress: oldProgress },
        outbox: {
          clientId: 'unseen',
          memberId: profile.id,
          ver: 1,
          rec: { memberId: profile.id, clientId: 'unseen' },
        },
      });
      const generation = 'recover';
      const fetcher = vi
        .fn()
        .mockImplementationOnce(async () =>
          Response.json({ error: 'pull generation changed', generation }, { status: 409 }),
        );
      if (changed)
        fetcher.mockImplementationOnce(async () =>
          Response.json(
            page(
              59,
              null,
              null,
              { generation, members: [fresh] },
              { membersChanged: true, head: 60 },
            ),
          ),
        );
      fetcher
        .mockImplementationOnce(async () =>
          Response.json(
            page(60, null, null, {
              generation,
              ...(changed ? { deleted: [fresh.id] } : { members: [fresh] }),
            }),
          ),
        )
        .mockImplementationOnce(async () =>
          Response.json(page(61, null, null, { generation, members: [profile] })),
        );
      vi.stubGlobal('fetch', fetcher);
      await pushOutbox(repo);
      expect(JSON.parse(fetcher.mock.calls[0]![1].body).generation).toBe('base');
      await pullFamily(repo);
      expect(await repo.db.get('profiles', profile.id)).toMatchObject({ recoveryLocalOnly: true });
      expect(await repo.getProgress(profile.id)).toHaveProperty('1-1');
      expect(await repo.getMeta('restoreRoster')).toEqual([profile.id]);
      await pushOutbox(repo);
      expect(fetcher).toHaveBeenCalledTimes(changed ? 3 : 2);
      if (changed)
        expect(fetcher.mock.calls[2]?.[0]).toBe('/api/pull?since=0&paged=1&generation=recover');
      expect(await repo.countOutbox()).toBe(1);
      await pullFamily(repo);
      expect(await repo.getMeta('restoreRoster')).toBeUndefined();
      expect((await repo.db.get('profiles', profile.id))?.recoveryLocalOnly).toBeUndefined();
      expect(await repo.countOutbox()).toBe(1);
    } finally {
      repo.db.close();
    }
  },
);

it('恢复较早快照后跨世代从头对账，保留待传、重放删除并拒绝旧窗口迟到的页', async () => {
  const repo = new Repo(await openDb({}, 'pull-restore'));
  const saved = { ...profile, id: 'pending' };
  const removed = { ...profile, id: 'removed' };
  try {
    await repo.applyPull(
      payload(99, {
        members: [{ ...profile, memberVersion: 99, name: '恢复前' }, saved, removed],
        progress: [{ ...oldProgress, profileId: profile.id, lessonId: '1-1' }],
      }),
    );
    await repo.saveResult(saved.id, {
      session: { ...record('out', saved.id), profileId: saved.id, perKey: {} },
      lesson: { id: '1-1', progress: oldProgress },
      outbox: { clientId: 'out', memberId: saved.id, ver: 1, rec: {} },
    });
    const pending = await repo.listOutbox();
    const partial = page(102, null, 'old-next');
    await repo.applyPullPage(partial, { base: 99, since: 99, page: partial.page }, {});
    const generation = 'restored';
    const fetcher = vi
      .fn()
      .mockImplementationOnce(async () =>
        Response.json({ error: 'pull generation changed', generation }, { status: 409 }),
      )
      .mockImplementationOnce(async () =>
        Response.json(
          page(48, null, 'after-restore', {
            generation,
            deleted: [removed.id],
            members: [{ ...profile, memberVersion: 12 }, saved],
          }),
        ),
      )
      .mockRejectedValueOnce(new TypeError('offline'))
      .mockImplementationOnce(async () =>
        Response.json(page(48, 'after-restore', null, { generation })),
      );
    vi.stubGlobal('fetch', fetcher);
    await expect(pullFamily(repo)).rejects.toThrow('offline');
    expect(await repo.pullStart()).toMatchObject({
      generation,
      base: 0,
      checkpoint: { next: 'after-restore' },
    });
    expect(await repo.getProgress(profile.id)).toHaveProperty('1-1');
    await pullFamily(repo);
    expect(fetcher.mock.calls.map(([url]) => url)).toEqual([
      '/api/pull?since=99&paged=1&generation=base&after=old-next',
      '/api/pull?since=0&paged=1&generation=restored',
      '/api/pull?since=0&paged=1&generation=restored&after=after-restore',
      '/api/pull?since=0&paged=1&generation=restored&after=after-restore',
    ]);
    expect(await repo.getProgress(profile.id)).toEqual({});
    expect(await repo.getProgress(saved.id)).toHaveProperty('1-1');
    expect(await repo.db.get('profiles', removed.id)).toBeUndefined();
    expect(await repo.db.get('profiles', profile.id)).toMatchObject({
      name: profile.name,
      memberVersion: 12,
    });
    expect(await repo.listOutbox()).toEqual(pending);
    const old = page(110, null, null, { deleted: [saved.id] });
    expect(await repo.applyPullPage(old, { base: 48, since: 48, page: old.page }, {})).toEqual({
      accepted: false,
    });
    await repo.restartPull({ base: 48, generation: 'base' }, 'other');
    expect(await repo.pullStart()).toMatchObject({ base: 48, generation });
    expect(await repo.listOutbox()).toEqual(pending);
  } finally {
    repo.db.close();
  }
});

it('v6 已消费游标的拒收记录首次升级补拉分母并校准星级，重开只走增量', async () => {
  const { openDB } = await import('idb');
  const name = 'kids-typing-f-pull-old-rejection';
  const db = await openDB(name, 6, {
    upgrade(db) {
      db.createObjectStore('profiles', { keyPath: 'id' });
      db.createObjectStore('progress', { keyPath: ['profileId', 'lessonId'] });
      db.createObjectStore('keyStats', { keyPath: ['profileId', 'key'] });
      const sessions = db.createObjectStore('sessions', { keyPath: 'id', autoIncrement: true });
      sessions.createIndex('byClient', 'clientId');
      sessions.createIndex('byProfile', ['profileId', 'startedAt']);
      db.createObjectStore('coinRecords', { keyPath: 'id' });
      db.createObjectStore('familyItems', { keyPath: 'id' });
      db.createObjectStore('outbox', { keyPath: 'clientId' });
      db.createObjectStore('meta');
    },
  });
  await db.put('profiles', profile);
  await db.put('progress', { ...oldProgress, profileId: profile.id, lessonId: '1-1' });
  await db.put('sessions', {
    ...record('local'),
    profileId: profile.id,
    perKey: {},
    syncRejection: 'bad record',
  });
  await db.put('sessions', { ...record('remote'), profileId: profile.id, perKey: {} });
  await db.put('meta', 91, 'pullCursor');
  db.close();
  const repo = new Repo(await openDb({}, name));
  const perKey = { f: { n: 3, err: 0 } };
  const fetcher = vi.fn(async () =>
    Response.json(
      page(91, null, null, {
        members: [profile],
        records: [{ ...record('remote'), perKey }],
      }),
    ),
  );
  vi.stubGlobal('fetch', fetcher);
  try {
    await pullFamily(repo);
    expect(fetcher).toHaveBeenCalledWith('/api/pull?since=0&paged=1', expect.anything());
    expect(await repo.getProgress(profile.id)).toEqual({});
    expect(await repo.db.getFromIndex('sessions', 'byClient', 'local')).toMatchObject({
      syncRejection: 'bad record',
    });
    expect(await repo.db.getFromIndex('sessions', 'byClient', 'remote')).toMatchObject({ perKey });
    expect(await repo.listOutbox()).toEqual([]);
  } finally {
    repo.db.close();
  }
  const again = new Repo(await openDb({}, name));
  try {
    expect(await again.reconciliationTargets()).toEqual({});
    await pullFamily(again);
    expect(fetcher).toHaveBeenLastCalledWith(
      '/api/pull?since=91&paged=1&generation=base',
      expect.anything(),
    );
  } finally {
    again.db.close();
  }
});

it('分页中断后另一连接从原续页恢复，末页前不提交最终游标', async () => {
  const repo = new Repo(await openDb({}, 'pull-resume'));
  const sibling = { ...profile, id: 'sibling' };
  const reuse = new Repo(await openDb({}, 'pull-resume'));
  const fetcher = vi
    .fn()
    .mockImplementationOnce(async () =>
      Response.json(
        page(50, null, 'two', {
          members: [profile, sibling],
          records: [record('shared-session-id')],
        }),
      ),
    )
    .mockRejectedValueOnce(new TypeError('offline'))
    .mockImplementationOnce(async () =>
      Response.json(
        page(50, 'two', null, {
          records: [record('shared-session-id', sibling.id)],
        }),
      ),
    );
  vi.stubGlobal('fetch', fetcher);
  try {
    await expect(pullFamily(repo)).rejects.toThrow('offline');
    expect((await repo.pullStart()).checkpoint?.next).toBe('two');
    expect(await repo.getMeta('pullCursor')).toBeUndefined();
    expect(await repo.listSessions(profile.id)).toHaveLength(1);
    expect(await repo.listSessions(sibling.id)).toHaveLength(0);
    expect(await pullFamily(reuse)).toEqual({});
    expect(fetcher.mock.calls.map(([path]) => path)).toEqual([
      '/api/pull?since=0&paged=1',
      '/api/pull?since=0&paged=1&after=two',
      '/api/pull?since=0&paged=1&after=two',
    ]);
    expect(await repo.getMeta('pullCursor')).toBe(50);
    expect((await repo.pullStart()).checkpoint).toBeUndefined();
    expect(await repo.listSessions(profile.id)).toHaveLength(1);
    expect(await repo.listSessions(sibling.id)).toHaveLength(1);
  } finally {
    repo.db.close();
    reuse.db.close();
  }
});

it('跳过首批和迟到续页不能写入或推进游标，共享旧版完整拉取可正常接手', async () => {
  const repo = new Repo(await openDb({}, 'pull-contiguous'));
  const missing = page(50, 'two', null, { records: [record('should-not-write')] });
  const first = page(50, null, 'two', { records: [record('first-record')] });
  try {
    expect(
      await repo.applyPullPage(missing, { base: 0, since: 0, page: missing.page }, {}),
    ).toEqual({ accepted: false });
    expect(await repo.listSessions(profile.id)).toEqual([]);
    expect(await repo.applyPullPage(first, { base: 0, since: 0, page: first.page }, {})).toEqual({
      accepted: true,
    });
    expect(await repo.getMeta('pullCursor')).toBeUndefined();
    await repo.applyPull(
      payload(51, { members: [{ ...profile, memberVersion: 51, name: '最新版' }] }),
    );
    expect(
      await repo.applyPullPage(missing, { base: 0, since: 0, page: missing.page }, {}),
    ).toEqual({ accepted: false });
    expect(await repo.getMeta('pullCursor')).toBe(51);
    expect(await repo.listSessions(profile.id)).toMatchObject([{ clientId: 'first-record' }]);
    expect(await repo.listProfiles()).toMatchObject([{ name: '最新版' }]);
  } finally {
    repo.db.close();
  }
});

it('练习开始时在途页不写本机，退出练习后从同一标记继续', async () => {
  const repo = new Repo(await openDb({}, 'pull-playing'));
  const first = page(55, null, 'continue', { records: [record('first')] });
  const second = page(55, 'continue', null, { records: [record('second')] });
  const response = Promise.withResolvers<Response>();
  const fetcher = vi
    .fn()
    .mockImplementationOnce(async () => Response.json(first))
    .mockReturnValueOnce(response.promise)
    .mockImplementationOnce(async () => Response.json(second));
  vi.stubGlobal('fetch', fetcher);
  const active = new AbortController();
  try {
    const downloading = pullFamily(repo, active.signal);
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    active.abort();
    response.resolve(Response.json(second));
    await expect(downloading).rejects.toMatchObject({ name: 'AbortError' });
    expect(await repo.getMeta('pullCursor')).toBeUndefined();
    expect(await repo.listSessions(profile.id)).toMatchObject([{ clientId: 'first' }]);
    await pullFamily(repo);
    expect(await repo.getMeta('pullCursor')).toBe(55);
    expect(await repo.listSessions(profile.id)).toHaveLength(2);
  } finally {
    repo.db.close();
  }
});

it('拒收对账等待末页，窗口内学习状态变化时不误清旧数据', async () => {
  const repo = new Repo(await openDb({}, 'pull-learning'));
  await repo.updateProfile(profile);
  await repo.saveResult(profile.id, {
    session: { ...record('rejected'), profileId: profile.id, perKey: {} },
    lesson: { id: '1-1', progress: oldProgress },
    keyStats: { f: stats },
    outbox: { clientId: 'rejected', memberId: profile.id, ver: 1, rec: {} },
  });
  await repo.ackOutbox([{ clientId: 'rejected', ver: 1, reason: 'bad record' }]);
  const end = Promise.withResolvers<Response>();
  const fetcher = vi
    .fn()
    .mockImplementationOnce(async () => Response.json(page(28, null, 'end')))
    .mockReturnValueOnce(end.promise)
    .mockImplementationOnce(async () => Response.json(page(29, null, null)))
    .mockImplementationOnce(async () =>
      Response.json(
        page(29, null, null, {
          keyStats: [{ ...stats, n: 12, key: 'j', profileId: profile.id }],
        }),
      ),
    );
  vi.stubGlobal('fetch', fetcher);
  try {
    const active = pullFamily(repo);
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    expect(await repo.getProgress(profile.id)).toMatchObject({ '1-1': { stars: 3 } });
    end.resolve(
      Response.json(
        page(
          28,
          'end',
          null,
          {},
          {
            head: 29,
            learningChanged: [profile.id],
          },
        ),
      ),
    );
    await active;
    expect(await repo.getMeta('pullCursor')).toBe(29);
    expect(await repo.getProgress(profile.id)).toMatchObject({ '1-1': { stars: 3 } });
    expect(fetcher.mock.calls[2]?.[0]).toBe('/api/pull?since=28&paged=1&generation=base');
    await pullFamily(repo);
    expect(await repo.getProgress(profile.id)).toEqual({});
    expect(await repo.getKeyStats(profile.id)).toMatchObject({ j: { n: 12 } });
    expect(await repo.reconciliationTargets()).toEqual({});
  } finally {
    repo.db.close();
  }
});

it('中途服务降级时只从已完成的游标重走整包，不采纳缺标记的续页', async () => {
  const repo = new Repo(await openDb({}, 'pull-old-service'));
  const fetcher = vi
    .fn()
    .mockImplementationOnce(async () =>
      Response.json(
        page(40, null, 'modern-two', {
          records: [record('first')],
        }),
      ),
    )
    .mockImplementationOnce(async () =>
      Response.json(
        payload(45, {
          records: [record('unexpected-partial')],
        }),
      ),
    )
    .mockImplementationOnce(async () =>
      Response.json(
        payload(45, {
          records: [record('first'), record('confirmed')],
        }),
      ),
    );
  vi.stubGlobal('fetch', fetcher);
  try {
    await pullFamily(repo);
    expect(fetcher.mock.calls[2]?.[0]).toBe('/api/pull?since=0&paged=1');
    expect(await repo.getMeta('pullCursor')).toBe(45);
    expect((await repo.listSessions(profile.id)).map(({ clientId }) => clientId).sort()).toEqual([
      'confirmed',
      'first',
    ]);
  } finally {
    repo.db.close();
  }
});

it('成功页的预算到期不取消下一页，本页超时后用更长预算原地续页', async () => {
  const repo = new Repo(await openDb({}, 'pull-page-time-budget'));
  const controls: AbortController[] = [];
  const timeout = vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => {
    const control = new AbortController();
    controls.push(control);
    return control.signal;
  });
  const slow = Promise.withResolvers<Response>();
  const second = page(60, 'slow-page', null, { records: [record('slow-record')] });
  const fetcher = vi
    .fn()
    .mockImplementationOnce(async () =>
      Response.json(
        page(60, null, 'slow-page', {
          records: [record('fast-record')],
        }),
      ),
    )
    .mockReturnValueOnce(slow.promise)
    .mockImplementationOnce(async () => Response.json(second));
  vi.stubGlobal('fetch', fetcher);
  try {
    const task = pullFamily(repo, new AbortController().signal, () => true, 15000);
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    controls[0]?.abort(new DOMException('上页截止', 'TimeoutError'));
    expect(fetcher.mock.calls[1]?.[1].signal.aborted).toBe(false);
    controls[1]?.abort(new DOMException('当前页截止', 'TimeoutError'));
    slow.resolve(Response.json(second));
    await expect(task).rejects.toMatchObject({ name: 'TimeoutError' });
    expect((await repo.pullStart()).checkpoint?.next).toBe('slow-page');
    await pullFamily(repo, new AbortController().signal, () => true, 30000);
    expect(timeout.mock.calls.map(([budget]) => budget)).toEqual([15000, 15000, 30000]);
    expect(fetcher.mock.calls[2]?.[0]).toContain('&after=slow-page');
    expect(await repo.getMeta('pullCursor')).toBe(60);
  } finally {
    timeout.mockRestore();
    repo.db.close();
  }
});

it.each([1, 1000, 15000])('开课发生在 %i 条响应的落盘事务中，整页回滚且游标不动', async (count) => {
  const repo = new Repo(await openDb({}, `pull-abort-transaction-${count}`));
  const active = new AbortController();
  const records = Array.from({ length: count }, (_, i) => record(`before-abort-${i}`));
  const rows = { members: [profile], records };
  // 新服务页有行数上限；旧服务一次返回整个档案，也不能在练习中写完整包。
  const response = count > 1024 ? payload(70, rows) : page(70, null, null, rows);
  vi.stubGlobal('fetch', async () => Response.json(response));
  const nativePut = IDBObjectStore.prototype.put;
  let sessionWrites = 0;
  const put = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
    this: IDBObjectStore,
    value: unknown,
    key?: IDBValidKey,
  ) {
    const request =
      key === undefined ? nativePut.call(this, value) : nativePut.call(this, value, key);
    if (this.name === 'sessions' && ++sessionWrites === 1) queueMicrotask(() => active.abort());
    return request;
  });
  try {
    await expect(pullFamily(repo, active.signal)).rejects.toMatchObject({ name: 'AbortError' });
    expect(sessionWrites).toBe(1);
    expect(await repo.db.count('sessions')).toBe(0);
    expect(await repo.listProfiles()).toEqual([]);
    expect(await repo.getMeta('pullCursor')).toBeUndefined();
    expect((await repo.pullStart()).checkpoint).toBeUndefined();
  } finally {
    put.mockRestore();
    repo.db.close();
  }
});
