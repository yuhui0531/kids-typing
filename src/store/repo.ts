// 档案 / 进度 / 会话 / 逐键统计的读写；上传队列和下载结果；导出备份；自动快照。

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

export class Repo {
  constructor(readonly db: DB) {}

  // ---- 档案 ----
  listProfiles(): Promise<Profile[]> {
    return this.db.getAll('profiles');
  }

  async updateProfile(p: Profile): Promise<void> {
    await this.db.put('profiles', p);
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
      /** 记录和上传任务在同一个事务里写 */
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

  /** 还没上传的练习条数 */
  countOutbox(): Promise<number> {
    return this.db.count('outbox');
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
   * 返回本机原来没有的、已完成的记录条数（按成员）：别的设备上刚练的。
   */
  async applyPull(p: {
    members: Profile[];
    progress: ProgressRec[];
    keyStats: KeyStatRec[];
    records: (Omit<SessionRec, 'profileId' | 'perKey'> & { memberId: string })[];
    deleted: string[];
    cursor: number;
  }): Promise<Record<string, number>> {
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
    const fresh: Record<string, number> = {};
    for (const { memberId, ...r } of p.records) {
      const cur = await byClient.get(r.clientId!);
      if (cur && (cur.ver ?? 0) > (r.ver ?? 0)) continue;
      if (r.complete && !cur?.complete) fresh[memberId] = (fresh[memberId] ?? 0) + 1;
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
    for (const id of p.deleted) delete fresh[id];
    return fresh;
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

  // ---- 导出 ----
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
}
