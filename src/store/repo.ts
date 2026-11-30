// 档案 / 进度 / 会话 / 逐键统计的读写；导出导入；自动快照；家长 PIN。

import type { KeyStat } from '../engine/adaptive';
import type { LessonProgress } from '../engine/progress';
import type { DB, Meta, OutboxRec, Profile, ProgressRec, SessionRec, KeyStatRec } from './db';

export const SNAPSHOT_KEEP = 3;
const EXPORT_APP = 'kids-typing';
const EXPORT_VERSION = 1;

export interface ExportData {
  app: typeof EXPORT_APP;
  version: number;
  exportedAt: number;
  profiles: Profile[];
  progress: ProgressRec[];
  sessions: SessionRec[];
  keyStats: KeyStatRec[];
}

/** 数据来自更新版本的应用：旧版本读不懂，要先更新 */
export class TooNewError extends Error {
  constructor() {
    super('这份数据来自新版本的小八打字岛，请刷新页面更新后再试');
  }
}

export class Repo {
  constructor(readonly db: DB) {}

  // ---- 档案 ----
  listProfiles(): Promise<Profile[]> {
    return this.db.getAll('profiles');
  }

  async createProfile(avatar: string, name?: string): Promise<Profile> {
    const p: Profile = {
      id: crypto.randomUUID(),
      avatar,
      createdAt: Date.now(),
      settings: { sound: true, voice: false, animations: true },
      ...(name ? { name } : {}),
    };
    await this.db.put('profiles', p);
    return p;
  }

  async updateProfile(p: Profile): Promise<void> {
    await this.db.put('profiles', p);
  }

  /** 删除档案及其全部数据（调用方应先自动导出备份） */
  async deleteProfile(id: string): Promise<void> {
    // meta 也在同一个事务里：删除和墓碑要么都成，要么都不成
    const tx = this.db.transaction(
      ['profiles', 'progress', 'sessions', 'keyStats', 'meta'],
      'readwrite',
    );
    const meta = tx.objectStore('meta');
    const range = IDBKeyRange.bound([id, ''], [id, '￿']);
    await Promise.all([
      tx.objectStore('profiles').delete(id),
      tx.objectStore('progress').delete(range),
      tx.objectStore('keyStats').delete(range),
      (async () => {
        let c = await tx
          .objectStore('sessions')
          .index('byProfile')
          .openCursor(IDBKeyRange.bound([id, -Infinity], [id, Infinity]));
        while (c) {
          await c.delete();
          c = await c.continue();
        }
      })(),
      // 记下来：云同步时让别的设备也删掉
      (async () => {
        const gone = ((await meta.get('deletedProfiles')) as string[] | undefined) ?? [];
        await meta.put([...new Set([...gone, id])], 'deletedProfiles');
      })(),
      tx.done,
    ]);
  }

  // ---- 进度 / 统计 ----
  async getProgress(profileId: string): Promise<Record<string, LessonProgress>> {
    const rows = await this.db.getAll(
      'progress',
      IDBKeyRange.bound([profileId, ''], [profileId, '￿']),
    );
    return Object.fromEntries(rows.map(({ profileId, lessonId, ...p }) => [lessonId, p]));
  }

  async getKeyStats(profileId: string): Promise<Record<string, KeyStat>> {
    const rows = await this.db.getAll(
      'keyStats',
      IDBKeyRange.bound([profileId, ''], [profileId, '￿']),
    );
    return Object.fromEntries(rows.map(({ profileId, key, ...s }) => [key, s]));
  }

  listSessions(profileId: string, since = 0): Promise<SessionRec[]> {
    return this.db.getAllFromIndex(
      'sessions',
      'byProfile',
      IDBKeyRange.bound([profileId, since], [profileId, Infinity]),
    );
  }

  /** 一次事务写入：会话 + 进度 + 改动过的逐键统计 */
  async saveResult(
    profileId: string,
    r: {
      session?: SessionRec;
      lesson?: { id: string; progress: LessonProgress };
      keyStats?: Record<string, KeyStat>;
      /** 家庭模式：记录和上传任务在同一个事务里写 */
      outbox?: OutboxRec;
    },
  ): Promise<number | undefined> {
    const tx = this.db.transaction(['sessions', 'progress', 'keyStats', 'outbox'], 'readwrite');
    const ops: Promise<unknown>[] = [];
    if (r.outbox) ops.push(tx.objectStore('outbox').put(r.outbox));
    const sid = r.session ? tx.objectStore('sessions').put(r.session) : undefined;
    if (sid) ops.push(sid);
    if (r.lesson)
      ops.push(
        tx.objectStore('progress').put({ ...r.lesson.progress, profileId, lessonId: r.lesson.id }),
      );
    for (const [key, s] of Object.entries(r.keyStats ?? {}))
      ops.push(tx.objectStore('keyStats').put({ ...s, profileId, key }));
    await Promise.all([...ops, tx.done]);
    return sid && (await sid);
  }

  // ---- 家庭模式：上传队列和下载结果 ----
  listOutbox(): Promise<OutboxRec[]> {
    return this.db.getAll('outbox');
  }

  /** 服务端确认了：只删版本不比确认的新的（上传途中又存了新版本就留着） */
  async ackOutbox(acks: readonly { clientId: string; ver: number }[]): Promise<void> {
    const tx = this.db.transaction('outbox', 'readwrite');
    for (const a of acks) {
      const cur = await tx.store.get(a.clientId);
      if (cur && cur.ver <= a.ver) await tx.store.delete(a.clientId);
    }
    await tx.done;
  }

  /**
   * 写入下载结果（一个事务）。服务端是唯一可信源：成员、进度、熟练度、记录都以它为准；
   * 但还有记录没上传完的成员，先不覆盖进度和熟练度（等上传后的下一次下载）。
   */
  async applyPull(p: {
    members: Profile[];
    progress: ProgressRec[];
    keyStats: KeyStatRec[];
    records: (Omit<SessionRec, 'profileId' | 'perKey'> & { memberId: string })[];
    deleted: string[];
    cursor: number;
  }): Promise<void> {
    const stores = ['profiles', 'progress', 'keyStats', 'sessions', 'outbox', 'meta'] as const;
    const tx = this.db.transaction(stores, 'readwrite');
    const pending = new Set((await tx.objectStore('outbox').getAll()).map((o) => o.memberId));
    for (const m of p.members) {
      const cur = await tx.objectStore('profiles').get(m.id);
      // 本机还没上传的勋章和游戏成绩：合在一起，不丢
      const games = { ...cur?.games, ...m.games };
      for (const [k, g] of Object.entries(cur?.games ?? {}))
        if (!m.games?.[k] || g.score > m.games[k]!.score) games[k] = g;
      const badges = { ...cur?.badges, ...m.badges };
      for (const [k, t] of Object.entries(cur?.badges ?? {}))
        badges[k] = Math.min(t, badges[k] ?? t);
      const localSound = (cur?.soundAt ?? 0) > (m.soundAt ?? 0);
      await tx.objectStore('profiles').put({
        ...m,
        games,
        badges,
        settings: { ...m.settings, ...(localSound && { sound: cur!.settings.sound }) },
        ...(localSound && { soundAt: cur!.soundAt }),
      });
    }
    // 跳过了的进度：游标不前进，下次还会再拉到
    let skipped = false;
    for (const x of p.progress)
      if (pending.has(x.profileId)) skipped = true;
      else await tx.objectStore('progress').put(x);
    for (const x of p.keyStats)
      if (pending.has(x.profileId)) skipped = true;
      else await tx.objectStore('keyStats').put(x);
    const byClient = tx.objectStore('sessions').index('byClient');
    for (const { memberId, ...r } of p.records) {
      const cur = await byClient.get(r.clientId!);
      if (cur && (cur.ver ?? 0) > (r.ver ?? 0)) continue;
      await tx.objectStore('sessions').put({
        ...r,
        ...(cur?.id !== undefined && { id: cur.id }),
        profileId: memberId,
        perKey: cur?.perKey ?? {},
      });
    }
    if (!skipped) await tx.objectStore('meta').put(p.cursor, 'pullCursor');
    await tx.done;
    for (const id of p.deleted) await this.dropProfile(id);
  }

  /** 删掉一个成员在本机的全部数据（家庭模式：服务端已删除） */
  async dropProfile(id: string): Promise<void> {
    const stores = ['profiles', 'progress', 'keyStats', 'sessions', 'outbox'] as const;
    const tx = this.db.transaction(stores, 'readwrite');
    const range = IDBKeyRange.bound([id, ''], [id, '￿']);
    await tx.objectStore('profiles').delete(id);
    await tx.objectStore('progress').delete(range);
    await tx.objectStore('keyStats').delete(range);
    let c = await tx
      .objectStore('sessions')
      .index('byProfile')
      .openCursor(IDBKeyRange.bound([id, -Infinity], [id, Infinity]));
    while (c) {
      await c.delete();
      c = await c.continue();
    }
    for (const o of await tx.objectStore('outbox').getAll())
      if (o.memberId === id) await tx.objectStore('outbox').delete(o.clientId);
    await tx.done;
  }

  // ---- meta ----
  async getMeta<K extends keyof Meta>(k: K): Promise<Meta[K]> {
    return (await this.db.get('meta', k)) as Meta[K];
  }

  async setMeta<K extends keyof Meta>(k: K, v: Meta[K]): Promise<void> {
    await this.db.put('meta', v, k);
  }

  // ---- 导出 / 导入 ----
  async exportAll(): Promise<ExportData> {
    const [profiles, progress, sessions, keyStats] = await Promise.all([
      this.db.getAll('profiles'),
      this.db.getAll('progress'),
      this.db.getAll('sessions'),
      this.db.getAll('keyStats'),
    ]);
    return {
      app: EXPORT_APP,
      version: EXPORT_VERSION,
      exportedAt: Date.now(),
      profiles,
      progress,
      sessions,
      keyStats,
    };
  }

  /** 导入前先校验；校验失败抛错且不改动任何数据。导入会整体替换现有数据。 */
  async importAll(raw: unknown): Promise<void> {
    const data = validateExport(raw);
    const stores = ['profiles', 'progress', 'sessions', 'keyStats'] as const;
    const tx = this.db.transaction(stores, 'readwrite');
    await Promise.all(stores.map((s) => tx.objectStore(s).clear()));
    const ops: Promise<unknown>[] = [];
    for (const p of data.profiles) ops.push(tx.objectStore('profiles').put(p));
    for (const p of data.progress) ops.push(tx.objectStore('progress').put(p));
    for (const s of data.sessions) ops.push(tx.objectStore('sessions').put(s));
    for (const k of data.keyStats) ops.push(tx.objectStore('keyStats').put(k));
    await Promise.all([...ops, tx.done]);
  }

  /**
   * 云同步用：在一个事务里读出本机数据（含删除墓碑）、交给 fn 合并、需要时整体写回。
   * fn 必须是同步函数（事务里不能等网络），这样中间不会插进别的写入。
   * fn 返回 null 表示本机不用改。
   */
  async mergeLocal<T extends ExportData & { deleted?: string[] }>(
    fn: (local: T) => T | null,
  ): Promise<T | null> {
    const stores = ['profiles', 'progress', 'sessions', 'keyStats', 'meta'] as const;
    const tx = this.db.transaction(stores, 'readwrite');
    const [profiles, progress, sessions, keyStats, deleted] = await Promise.all([
      tx.objectStore('profiles').getAll(),
      tx.objectStore('progress').getAll(),
      tx.objectStore('sessions').getAll(),
      tx.objectStore('keyStats').getAll(),
      tx.objectStore('meta').get('deletedProfiles') as Promise<string[] | undefined>,
    ]);
    const local = {
      app: EXPORT_APP,
      version: EXPORT_VERSION,
      exportedAt: Date.now(),
      profiles,
      progress,
      sessions,
      keyStats,
      deleted: deleted ?? [],
    } as T;
    const next = fn(local);
    if (next) {
      const data = validateExport(next);
      const ops: Promise<unknown>[] = [];
      for (const st of ['profiles', 'progress', 'sessions', 'keyStats'] as const)
        ops.push(tx.objectStore(st).clear());
      for (const p of data.profiles) ops.push(tx.objectStore('profiles').put(p));
      for (const p of data.progress) ops.push(tx.objectStore('progress').put(p));
      for (const x of data.sessions) ops.push(tx.objectStore('sessions').put(x));
      for (const k of data.keyStats) ops.push(tx.objectStore('keyStats').put(k));
      ops.push(tx.objectStore('meta').put(next.deleted ?? [], 'deletedProfiles'));
      await Promise.all(ops);
    }
    await tx.done;
    return next;
  }

  /** 自动快照：保留最近 SNAPSHOT_KEEP 份 */
  async snapshot(): Promise<void> {
    const json = JSON.stringify(await this.exportAll());
    const at = Date.now();
    const list = [{ at, json }, ...((await this.getMeta('snapshots')) ?? [])].slice(
      0,
      SNAPSHOT_KEEP,
    );
    await this.setMeta('snapshots', list);
    await this.setMeta('lastSnapshotAt', at);
  }

  // ---- 家长 PIN（只存哈希） ----
  async setPin(pin: string): Promise<void> {
    const salt = crypto.randomUUID();
    await this.setMeta('parentPinHash', `${salt}:${await sha256(salt + pin)}`);
  }

  async hasPin(): Promise<boolean> {
    return !!(await this.getMeta('parentPinHash'));
  }

  async checkPin(pin: string): Promise<boolean> {
    const stored = await this.getMeta('parentPinHash');
    if (!stored) return false;
    const [salt, hash] = stored.split(':');
    return (await sha256(salt + pin)) === hash;
  }
}

async function sha256(s: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const isObj = (x: unknown): x is Record<string, unknown> =>
  typeof x === 'object' && x !== null && !Array.isArray(x);
const isStr = (x: unknown) => typeof x === 'string';
const isNum = (x: unknown) => typeof x === 'number' && Number.isFinite(x);

export function validateExport(raw: unknown): ExportData {
  const fail = (why: string): never => {
    throw new Error(`导入文件无效：${why}`);
  };
  if (!isObj(raw)) fail('不是 JSON 对象');
  const d = raw as Record<string, unknown>;
  if (d.app !== EXPORT_APP) fail('不是本应用的备份');
  if (typeof d.version === 'number' && d.version > EXPORT_VERSION) throw new TooNewError();
  if (d.version !== EXPORT_VERSION) fail(`不支持的版本 ${String(d.version)}`);
  for (const k of ['profiles', 'progress', 'sessions', 'keyStats'])
    if (!Array.isArray(d[k])) fail(`缺少 ${k}`);
  const profiles = d.profiles as unknown[];
  const ids = new Set<string>();
  for (const p of profiles) {
    if (!isObj(p) || !isStr(p.id) || !isStr(p.avatar) || !isNum(p.createdAt) || !isObj(p.settings))
      fail('档案格式不对');
    ids.add((p as Profile).id);
  }
  const owned = (r: unknown) => isObj(r) && isStr(r.profileId) && ids.has(r.profileId as string);
  for (const r of d.progress as unknown[])
    if (!owned(r) || !isStr((r as ProgressRec).lessonId) || !isNum((r as ProgressRec).stars))
      fail('进度格式不对');
  for (const r of d.sessions as unknown[])
    if (!owned(r) || !isNum((r as SessionRec).startedAt)) fail('练习记录格式不对');
  for (const r of d.keyStats as unknown[])
    if (!owned(r) || !isStr((r as KeyStatRec).key) || !isNum((r as KeyStatRec).emaErr))
      fail('按键统计格式不对');
  return raw as unknown as ExportData;
}
