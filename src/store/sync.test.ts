import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';
import type { Repo } from './repo';
import type { Profile, ProgressRec, SessionRec } from './db';
import {
  COMPACT_AFTER_MS,
  formatCode,
  merge,
  newCode,
  normalizeCode,
  reviveDeleted,
  sameData,
  syncOnce,
  type SyncDoc,
} from './sync';

const profile = (id: string, extra: Partial<Profile> = {}): Profile => ({
  id,
  avatar: 'bear',
  createdAt: 1,
  settings: { sound: true, voice: false, animations: true },
  ...extra,
});
const prog = (profileId: string, lessonId: string, p: Partial<ProgressRec> = {}): ProgressRec => ({
  profileId,
  lessonId,
  stars: 0,
  bestAccuracy: 0,
  bestWpm: 0,
  attempts: 1,
  failStreak: 1,
  provisional: false,
  ...p,
});
const sess = (id: number, startedAt: number, extra: Partial<SessionRec> = {}): SessionRec => ({
  id,
  profileId: 'p1',
  kind: 'lesson',
  refId: '1-1',
  startedAt,
  durationMs: 60000,
  complete: true,
  targetChars: 10,
  firstTryCorrect: 10,
  extraErrors: 0,
  accuracy: 1,
  cpm: 10,
  wpm: 2,
  maxCombo: 10,
  perKey: {},
  ...extra,
});
const doc = (d: Partial<SyncDoc>): SyncDoc => ({
  app: 'kids-typing',
  version: 1,
  exportedAt: 0,
  profiles: [],
  progress: [],
  sessions: [],
  keyStats: [],
  ...d,
});

describe('sync merge', () => {
  it('星星取高的，通关时间取早的，练习记录取并集且本机 id 不变', () => {
    const local = doc({
      profiles: [profile('p1')],
      progress: [prog('p1', '1-1', { stars: 2, firstPassedAt: 200, attempts: 3 })],
      sessions: [sess(1, 100), sess(2, 300)],
    });
    const remote = doc({
      profiles: [profile('p1')],
      progress: [prog('p1', '1-1', { stars: 3, firstPassedAt: 150, attempts: 2 })],
      sessions: [sess(1, 100), sess(2, 500)],
    });
    const m = merge(local, remote);
    expect(m.progress[0]).toMatchObject({
      stars: 3,
      firstPassedAt: 150,
      attempts: 4, // 本机累计的 3 次还包括一条没有明细的旧记录；再加云端独有的会话。
      failStreak: 0,
    });
    expect(m.sessions.map((s) => [s.id, s.startedAt])).toEqual([
      [1, 100],
      [2, 300],
      [3, 500],
    ]);
  });

  it('游戏成绩取高的，勋章取最早得到的；两边各自的档案都留下', () => {
    const local = doc({
      profiles: [profile('p1', { games: { letters: { level: 3, score: 25 } }, badges: { a: 50 } })],
    });
    const remote = doc({
      profiles: [
        profile('p1', { games: { letters: { level: 5, score: 41 } }, badges: { a: 10, b: 20 } }),
        profile('p2'),
      ],
    });
    const m = merge(local, remote);
    expect(m.profiles.find((p) => p.id === 'p1')).toMatchObject({
      games: { letters: { level: 5, score: 41 } },
      badges: { a: 10, b: 20 },
    });
    expect(m.profiles.map((p) => p.id).sort()).toEqual(['p1', 'p2']);
  });

  it('删掉的档案不会被另一台设备复活', () => {
    const local = doc({ profiles: [profile('p1')], deleted: ['p2'] });
    const remote = doc({
      profiles: [profile('p1'), profile('p2')],
      progress: [prog('p2', '1-1')],
      sessions: [sess(9, 1, { profileId: 'p2' })],
    });
    const m = merge(local, remote);
    expect(m.profiles.map((p) => p.id)).toEqual(['p1']);
    expect(m.progress).toEqual([]);
    expect(m.sessions).toEqual([]);
    expect(m.deleted).toEqual(['p2']);
  });

  it('合并后再合并不再变化（不会来回上传）', () => {
    const a = doc({ profiles: [profile('p1')], sessions: [sess(1, 100)] });
    const b = doc({ profiles: [profile('p1')], sessions: [sess(7, 100), sess(8, 200)] });
    const m = merge(a, b);
    expect(sameData(merge(m, m), m)).toBe(true);
    // 对方拿到 m 后合并：只是会话 id 不同，也算一样
    expect(sameData(merge(b, m), m)).toBe(true);
    expect(sameData(a, b)).toBe(false);
  });

  it('两台设备各自合并，结果一样（设置不同、次数打平也不会来回上传）', () => {
    const a = doc({
      profiles: [profile('p1', { settings: { sound: false, voice: false, animations: true } })],
      progress: [prog('p1', '1-1', { attempts: 3, failStreak: 0 })],
      keyStats: [
        { profileId: 'p1', key: 'f', n: 5, emaErr: 0.1, emaMs: 300, confusions: {}, updatedAt: 1 },
      ],
    });
    const b = doc({
      profiles: [profile('p1', { name: '小明', editedAt: 50 })],
      progress: [prog('p1', '1-1', { attempts: 3, failStreak: 2 })],
      keyStats: [
        { profileId: 'p1', key: 'f', n: 5, emaErr: 0.3, emaMs: 400, confusions: {}, updatedAt: 1 },
      ],
    });
    const ab = merge(a, b);
    expect(sameData(ab, merge(b, a))).toBe(true);
    expect(ab.profiles[0]!.name).toBe('小明'); // 最近改过的赢
    expect(ab.progress[0]!.failStreak).toBe(0);
  });

  it('两台设备离线各完成一课，计数兼容历史基线，重复、换序和压缩后仍然幂等', () => {
    const now = 100 * 86400000;
    const base = {
      profileId: 'p1',
      key: 'f',
      n: 41,
      emaErr: 0.1,
      emaMs: 410,
      updatedAt: 1,
      confusions: { d: 1 },
    };
    const side = (id: string) =>
      doc({
        profiles: [profile('p1')],
        progress: [prog('p1', '1-1')],
        sessions: [sess(1, 100, { runId: id, perKey: { f: { n: 38, err: 1 } } })],
        keyStats: [base],
      });
    const a = side('a'),
      b = side('b');
    for (const [x, y] of [
      [a, b],
      [b, a],
    ] as const) {
      for (const t of [1000, now]) {
        const merged = merge(x, y, t);
        expect(merged.sessions).toHaveLength(2);
        expect(merged.progress[0]?.attempts).toBe(2);
        expect(merged.keyStats[0]?.n).toBe(79);
        expect(sameData(merge(x, merged, t), merged)).toBe(true);
        expect(sameData(merge(merged, y, t), merged)).toBe(true);
        expect(sameData(merge(merge(x, null, t), merge(y, null, t), t), merged)).toBe(true);
      }
    }
    // 早期版本已丢弃逐键明细；已包含在汇总中的旧会话不能再加一遍。
    const legacy = doc({ ...a, sessions: [sess(1, 100, { runId: 'a', perKey: {} })] });
    const m = merge(legacy, a, now);
    expect(m.keyStats[0]?.n).toBe(41);
    expect(sameData(merge(legacy, m, now), m)).toBe(true);
  });

  it('导入备份时，被删过的档案换新 id 恢复', () => {
    const d = doc({
      profiles: [profile('p1'), profile('p2')],
      progress: [prog('p1', '1-1'), prog('p2', '1-1')],
    });
    const r = reviveDeleted(d, ['p1']);
    const id = r.profiles[0]!.id;
    expect(id).not.toBe('p1');
    expect(r.profiles[1]!.id).toBe('p2');
    expect(r.progress.map((p) => p.profileId)).toEqual([id, 'p2']);
    expect(reviveDeleted(d, [])).toBe(d);
  });

  it('30 天前的记录压缩：游戏时长保留，练习记录去掉逐键明细；最近的不动', () => {
    const now = 100 * 86400000;
    const old = now - COMPACT_AFTER_MS - 1;
    const perKey = { f: { n: 3, err: 0, medianMs: 300 } };
    const local = doc({
      profiles: [profile('p1')],
      sessions: [
        sess(1, old, { perKey }),
        sess(2, old - 1, { kind: 'game', refId: 'letters' }),
        sess(3, now - 1000, { perKey }),
      ],
    });
    const m = merge(local, null, now);
    expect(m.sessions.map((s) => [s.id, Object.keys(s.perKey).length])).toEqual([
      [1, 0],
      [2, 0],
      [3, 1],
    ]);
    // 另一台还没压缩：合并后取压缩过的，结果一样，不会来回上传
    expect(sameData(merge(local, m, now), m)).toBe(true);
    expect(sameData(merge(m, local, now), m)).toBe(true);
  });

  it('两个孩子每天 5 节课 + 3 局游戏，练 3 年，同步数据不到 5 MB', () => {
    const day = 86400000;
    const now = 3 * 365 * day;
    const perKey = Object.fromEntries(
      [...'asdfjkl;ghqweruiop'].map((k) => [k, { n: 12, err: 1, medianMs: 312 }]),
    );
    const sessions: SessionRec[] = [];
    let id = 1;
    for (const p of ['p1', 'p2'])
      for (let d = 0; d < 3 * 365; d++)
        for (let i = 0; i < 8; i++)
          sessions.push(
            sess(id++, d * day + i * 600000, {
              profileId: p,
              kind: i < 5 ? 'lesson' : 'game',
              refId: i < 5 ? '4-3' : 'words',
              perKey: i < 5 ? perKey : {},
              accuracy: 0.9731,
              cpm: 87.4,
              wpm: 17.48,
            }),
          );
    const m = merge(doc({ profiles: [profile('p1'), profile('p2')], sessions }), null, now);
    const mb = JSON.stringify(m).length / 1024 / 1024;
    expect(JSON.stringify(doc({ sessions })).length / 1024 / 1024).toBeGreaterThan(9);
    expect(mb).toBeLessThan(5);
  });

  it('同步码：24 位、去掉易混字符；抄写时的空格横线小写都能认', () => {
    const c = newCode();
    expect(c).toMatch(/^[A-HJ-NP-Z2-9]{24}$/);
    expect(normalizeCode(formatCode(c).toLowerCase())).toBe(c);
    expect(normalizeCode('ABC')).toBeNull();
    expect(normalizeCode('O'.repeat(24))).toBeNull();
  });
});

describe('syncOnce 报错', () => {
  const run = (data: unknown) => {
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ rev: 1, data })));
    const hooks = { canWrite: () => true, onChanged: async () => {} };
    return syncOnce({} as Repo, 'X', hooks).finally(() => vi.unstubAllGlobals());
  };
  it('云端数据来自新版本：提示刷新页面更新，不写本机', async () => {
    await expect(run({ ...doc({}), version: 2 })).rejects.toThrow('请刷新页面更新');
  });
  it('云端数据坏了：说清楚是云端的数据', async () => {
    await expect(run({ ...doc({}), profiles: 'x' })).rejects.toThrow(
      '云端数据格式不对：缺少 profiles',
    );
  });
});

describe('同步码、待上传版本与请求竞态', () => {
  async function initialized() {
    const { IDBFactory } = await import('fake-indexeddb');
    globalThis.indexedDB = new IDBFactory();
    const { openDb } = await import('./db');
    const { Repo } = await import('./repo');
    const repo = new Repo(await openDb());
    const binding = await repo.bindSync('A', true);
    await repo.createProfile('cat', '本机档案');
    return { repo, binding };
  }

  it('不存在的码、响应损坏和服务停用都有中文提示，不创建云档', async () => {
    const { readCloud } = await import('./sync');
    const request = vi.fn();
    vi.stubGlobal('fetch', request);
    try {
      request.mockResolvedValueOnce(Response.json({ rev: 0, data: null }));
      await expect(readCloud('错码')).rejects.toThrow('找不到这个同步码');
      request.mockResolvedValueOnce(Response.json({ ok: true }));
      await expect(readCloud('已输入')).rejects.toThrow('数据不完整');
      request.mockResolvedValueOnce(Response.json({ error: 'not found' }, { status: 404 }));
      await expect(readCloud('已输入')).rejects.toThrow('同步服务未开启');
      expect(request.mock.calls.map(([, opts]) => opts.method)).toEqual(['GET', 'GET', 'GET']);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('旧码 GET 应答晚于换码，即使由另一个标签发起也没有本机和远端写入', async () => {
    const { repo, binding } = await initialized();
    const held = Promise.withResolvers<Response>();
    const fetch = vi.fn(() => held.promise);
    vi.stubGlobal('fetch', fetch);
    try {
      const sync = syncOnce(repo, 'A', {
        binding,
        canWrite: () => true,
        onChanged: async () => {},
      });
      await repo.bindSync('B', false);
      held.resolve(Response.json({ rev: 1, data: doc({ profiles: [profile('旧码档案')] }) }));
      await expect(sync).rejects.toMatchObject({ name: 'AbortError' });
      expect(fetch).toHaveBeenCalledTimes(1);
      expect((await repo.listProfiles()).map((p) => p.name)).toEqual(['本机档案']);
      expect((await repo.syncStatus()).lastSyncAt).toBeUndefined();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('键入期间不解析大响应；小档案仍然正常走同步流程', async () => {
    const { SyncDeferred, readCloud } = await import('./sync');
    const wrongFormat = 'x'.repeat(256 * 1024);
    vi.stubGlobal('fetch', async () => new Response(wrongFormat));
    try {
      await expect(readCloud('已绑定', undefined, false, () => false)).rejects.toBeInstanceOf(
        SyncDeferred,
      );
      await expect(readCloud('已绑定', undefined, false, () => true)).rejects.toThrow('数据不完整');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('响应头到达后发生断流或超时，保留主动取消且其他异常对家长可读', async () => {
    const { readCloud } = await import('./sync');
    const broken = () =>
      new Response(
        new ReadableStream({
          start(controller) {
            controller.error(new TypeError('network body interrupted'));
          },
        }),
      );
    vi.stubGlobal('fetch', async () => broken());
    try {
      await expect(readCloud('已绑定')).rejects.toThrow('读取云端数据时连接中断');
      const canceled = new AbortController();
      canceled.abort();
      await expect(readCloud('已绑定', canceled.signal)).rejects.toMatchObject({
        name: 'AbortError',
      });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('另一个标签已经换码时，慢连接无法重新绑定旧选择', async () => {
    const { repo, binding } = await initialized();
    await repo.bindSync('B', false, { code: 'A', binding });
    await expect(repo.bindSync('C', false, { code: 'A', binding })).rejects.toMatchObject({
      name: 'AbortError',
    });
    expect((await repo.syncStatus()).code).toBe('B');
  });

  it('在途 PUT 期间新增的本机数据依然待传，旧码响应不能确认新绑定', async () => {
    const { repo, binding } = await initialized();
    const original = (await repo.syncStatus()).revision;
    const sent = Promise.withResolvers<void>();
    const done = Promise.withResolvers<Response>();
    vi.stubGlobal('fetch', async (_url: string, opts: RequestInit) => {
      if (opts.method === 'GET') return Response.json({ rev: 0, data: null });
      sent.resolve();
      return done.promise;
    });
    try {
      const upload = syncOnce(repo, 'A', {
        binding,
        allowCreate: true,
        canWrite: () => true,
        onChanged: async () => {},
      });
      await sent.promise;
      await repo.createProfile('cat', '下一次提交');
      done.resolve(Response.json({ rev: 1 }));
      const token = await upload;
      expect(token).toBe(original);
      expect(await repo.acknowledgeSync('A', binding, token, 100)).toBe(false);
      const status = await repo.syncStatus();
      expect(status.revision).not.toBe(status.acknowledged);
      expect(await repo.acknowledgeSync('A', binding, status.revision, 150)).toBe(true);
      expect(await repo.acknowledgeSync('A', binding, token, 170)).toBe(true);
      expect((await repo.syncStatus()).acknowledged).toBe(status.revision);
      expect((await repo.syncStatus()).lastSyncAt).toBe(150);
      await repo.bindSync('B', false);
      await expect(repo.acknowledgeSync('A', binding, token, 200)).rejects.toMatchObject({
        name: 'AbortError',
      });
      expect((await repo.syncStatus()).lastSyncAt).toBeUndefined();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
