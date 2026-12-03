// 档案 / 进度 / 会话 / 逐键统计的读写；导出导入；自动快照；家长 PIN。

import { applyObservations, type KeyStat } from '../engine/adaptive';
import type { KeyObservation } from '../engine/session';
import {
  applyAttempt,
  applyRescueDone,
  isCleared,
  type Attempt,
  type LessonProgress,
  type LessonRef,
} from '../engine/progress';
import type { DB, Meta, Profile, ProgressRec, SessionRec, KeyStatRec } from './db';

/** A checkpoint carries every observation so a failed write can be replayed without losing keys. */
export interface PracticeWrite {
  session: SessionRec;
  observations: readonly KeyObservation[];
  lesson?: { ref: LessonRef; attempt: Attempt } | { rescueFor: string };
  game?: { mode: string; level: number; score: number };
}

export class MissingProfileError extends Error {
  constructor() {
    super('这个档案已经移除，请重新选择档案');
  }
}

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
  constructor(
    private db: DB,
    private readonly onLocalChange?: () => void,
  ) {}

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
    await this.updateProfile(p);
    return p;
  }

  async updateProfile(p: Profile): Promise<void> {
    const tx = this.db.transaction(['profiles', 'meta'], 'readwrite');
    await Promise.all([
      tx.objectStore('profiles').put(p),
      tx.objectStore('meta').put(crypto.randomUUID(), 'syncRevision'),
      tx.done,
    ]);
    this.onLocalChange?.();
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
      meta.put(crypto.randomUUID(), 'syncRevision'),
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
    this.onLocalChange?.();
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
    },
  ): Promise<number | undefined> {
    const tx = this.db.transaction(['sessions', 'progress', 'keyStats', 'meta'], 'readwrite');
    const ops: Promise<unknown>[] = [
      tx.objectStore('meta').put(crypto.randomUUID(), 'syncRevision'),
    ];
    const sid = r.session ? tx.objectStore('sessions').put(r.session) : undefined;
    if (sid) ops.push(sid);
    if (r.lesson)
      ops.push(
        tx.objectStore('progress').put({ ...r.lesson.progress, profileId, lessonId: r.lesson.id }),
      );
    for (const [key, s] of Object.entries(r.keyStats ?? {}))
      ops.push(tx.objectStore('keyStats').put({ ...s, profileId, key }));
    await Promise.all([...ops, tx.done]);
    this.onLocalChange?.();
    return sid && (await sid);
  }

  /** Read and update mutable learning state in the same transaction across all tabs. */
  async commitPractice(write: PracticeWrite) {
    const { session, observations, lesson, game } = write;
    const { profileId, startedAt } = session;
    const tx = this.db.transaction(
      ['profiles', 'sessions', 'progress', 'keyStats', 'meta'],
      'readwrite',
    );
    // A synchronous clone/quota failure must abort writes already queued in this transaction.
    try {
      const profiles = tx.objectStore('profiles');
      const profile = await profiles.get(profileId);
      if (!profile) throw new MissingProfileError();
      const sessions = tx.objectStore('sessions');
      const sameStart = await sessions.index('byProfile').getAll([profileId, startedAt]);
      const previous = sameStart.find(
        (s) => s.kind === session.kind && s.refId === session.refId && s.runId === session.runId,
      );
      const progressStore = tx.objectStore('progress');
      const lessonId = lesson && ('ref' in lesson ? lesson.ref.id : lesson.rescueFor);
      let progress = lessonId ? await progressStore.get([profileId, lessonId]) : undefined;
      const previouslyCleared = isCleared(progress);
      let record = false;
      let needRescue = false;
      let stats: Record<string, KeyStat> = {};
      const seen = Object.values(previous?.perKey ?? {}).reduce((n, v) => n + v.n, 0);
      const count = Object.values(session.perKey).reduce((n, v) => n + v.n, 0);
      if (previous?.complete || (previous && count < seen)) {
        await tx.done;
        return {
          session: previous,
          progress,
          stats,
          profile,
          record,
          needRescue,
          newlyCleared: false,
        };
      }
      const updated = { ...session, ...(previous && { id: previous.id }) };
      updated.id = await sessions.put(updated);
      if (lesson && lessonId) {
        let next: LessonProgress;
        if ('ref' in lesson) {
          const result = applyAttempt(lesson.ref, progress, lesson.attempt, Date.now());
          next = result.next;
          needRescue = result.needRescue;
        } else next = applyRescueDone(progress);
        progress = { ...next, profileId, lessonId };
        await progressStore.put(progress);
      }
      const fresh = observations.slice(seen);
      const statStore = tx.objectStore('keyStats');
      const keys = [...new Set(fresh.map((o) => o.key))];
      for (const key of keys) {
        const old = await statStore.get([profileId, key]);
        if (old) stats[key] = old;
      }
      stats = applyObservations(stats, fresh, Date.now());
      for (const key of keys) await statStore.put({ ...stats[key]!, profileId, key });
      if (game && game.score > (profile.games?.[game.mode]?.score ?? 0)) {
        record = true;
        profile.games = { ...profile.games, [game.mode]: { level: game.level, score: game.score } };
        await profiles.put(profile);
      }
      await tx.objectStore('meta').put(crypto.randomUUID(), 'syncRevision');
      await tx.done;
      this.onLocalChange?.();
      return {
        session: updated,
        progress,
        stats,
        profile,
        record,
        needRescue,
        newlyCleared: !previouslyCleared && isCleared(progress),
      };
    } catch (error) {
      try {
        tx.abort();
      } catch {
        /* already finished */
      }
      await tx.done.catch(() => {});
      throw error;
    }
  }

  /** 家长设置和声音开关只修改对应字段，保留其他标签页刚写入的成绩。 */
  async patchSettings(id: string, patch: Partial<Profile['settings']>) {
    const tx = this.db.transaction(['profiles', 'meta'], 'readwrite');
    const store = tx.objectStore('profiles');
    const profile = await store.get(id);
    if (!profile) throw new MissingProfileError();
    profile.settings = { ...profile.settings, ...patch };
    profile.editedAt = Date.now();
    await store.put(profile);
    await tx.objectStore('meta').put(crypto.randomUUID(), 'syncRevision');
    await tx.done;
    this.onLocalChange?.();
    return profile;
  }

  /** Merge only the newly earned badges, preserving edits and records from other tabs. */
  async awardBadges(id: string, ids: string[]) {
    const tx = this.db.transaction(['profiles', 'meta'], 'readwrite');
    const store = tx.objectStore('profiles');
    const p = await store.get(id);
    if (!p) throw new MissingProfileError();
    const fresh = ids.filter((key) => p.badges?.[key] === undefined);
    if (fresh.length) {
      p.badges = { ...p.badges, ...Object.fromEntries(fresh.map((key) => [key, Date.now()])) };
      await store.put(p);
      await tx.objectStore('meta').put(crypto.randomUUID(), 'syncRevision');
    }
    await tx.done;
    if (fresh.length) this.onLocalChange?.();
    return { profile: p, fresh };
  }

  // ---- meta ----
  async getMeta<K extends keyof Meta>(k: K): Promise<Meta[K]> {
    return (await this.db.get('meta', k)) as Meta[K];
  }

  async setMeta<K extends keyof Meta>(k: K, v: Meta[K]): Promise<void> {
    await this.db.put('meta', v, k);
  }

  countSessions() {
    return this.db.count('sessions');
  }

  async syncStatus() {
    const tx = this.db.transaction('meta');
    const get = <K extends keyof Meta>(key: K) => tx.store.get(key) as Promise<Meta[K]>;
    const [code, binding, create, revision, acknowledged, lastSyncAt] = await Promise.all([
      get('syncCode'),
      get('syncBinding'),
      get('syncCreate'),
      get('syncRevision'),
      get('syncAckRevision'),
      get('lastSyncAt'),
    ]);
    return { code, binding, create, revision, acknowledged, lastSyncAt };
  }

  async bindSync(
    code: string | undefined,
    create: boolean,
    previous?: { code?: string; binding?: string },
  ) {
    const tx = this.db.transaction('meta', 'readwrite');
    const [old, oldBinding] = await Promise.all([
      tx.store.get('syncCode'),
      tx.store.get('syncBinding'),
    ]);
    if (previous && (old !== previous.code || oldBinding !== previous.binding))
      throw new DOMException('同步绑定已经更换', 'AbortError');
    if (old && !code) await tx.store.put(old, 'oldSyncCode');
    const binding = crypto.randomUUID();
    await Promise.all([
      code ? tx.store.put(code, 'syncCode') : tx.store.delete('syncCode'),
      tx.store.put(binding, 'syncBinding'),
      tx.store.put(create, 'syncCreate'),
      tx.store.delete('lastSyncAt'),
      tx.store.delete('syncAckRevision'),
      tx.done,
    ]);
    return binding;
  }

  /** 只确认上传时读到的版本，期间提交的新成绩仍然待传。 */
  async acknowledgeSync(
    code: string,
    binding: string | undefined,
    revision: string | undefined,
    at: number,
  ) {
    const tx = this.db.transaction('meta', 'readwrite');
    const [storedCode, storedBinding, latest, acknowledged] = await Promise.all([
      tx.store.get('syncCode'),
      tx.store.get('syncBinding'),
      tx.store.get('syncRevision'),
      tx.store.get('syncAckRevision'),
    ]);
    if (storedCode !== code || storedBinding !== binding)
      throw new DOMException('同步绑定已经更换', 'AbortError');
    if (latest !== revision) return latest === acknowledged;
    await Promise.all([
      revision ? tx.store.put(revision, 'syncAckRevision') : tx.store.delete('syncAckRevision'),
      tx.store.put(at, 'lastSyncAt'),
      tx.store.put(false, 'syncCreate'),
      tx.done,
    ]);
    return true;
  }

  // ---- 导出 / 导入 ----
  async exportAll(): Promise<ExportData> {
    const tx = this.db.transaction(['profiles', 'progress', 'sessions', 'keyStats'], 'readonly');
    const [profiles, progress, sessions, keyStats] = await Promise.all([
      tx.objectStore('profiles').getAll(),
      tx.objectStore('progress').getAll(),
      tx.objectStore('sessions').getAll(),
      tx.objectStore('keyStats').getAll(),
      tx.done,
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

  /** 导入时锁住当前数据，允许调用方用同一事务内的本机版本合并待传记录。 */
  async importAll(
    raw: unknown,
    restore?: (
      local: ExportData & { deleted?: string[] },
      backup: ExportData,
      code?: string,
    ) => ExportData,
  ): Promise<void> {
    const backup = structuredClone(validateExport(raw));
    await this.mergeLocal(
      (local, _revision, _binding, code) => ({
        ...(restore ? restore(local, backup, code) : backup),
        deleted: local.deleted,
      }),
      undefined,
      true,
    );
  }

  /** 在一个可撤销的事务内读取、合并、替换。网络等待始终在事务外。 */
  async mergeLocal<T extends ExportData & { deleted?: string[] }>(
    fn: (local: T, revision?: string, binding?: string, code?: string) => T | null,
    signal?: AbortSignal,
    markDirty = false,
  ): Promise<T | null> {
    signal?.throwIfAborted();
    const stores = ['profiles', 'progress', 'sessions', 'keyStats', 'meta'] as const;
    const tx = this.db.transaction(stores, 'readwrite');
    const meta = tx.objectStore('meta');
    const writes: Promise<unknown>[] = [];
    const abort = () => {
      // 请求错误可能已经使事务自动中止。
      try {
        tx.abort();
      } catch {
        /* 事务已结束 */
      }
    };
    signal?.addEventListener('abort', abort, { once: true });
    let next: T | null;
    try {
      const [profiles, progress, sessions, keyStats, deleted, revision, binding, code] =
        await Promise.all([
          tx.objectStore('profiles').getAll(),
          tx.objectStore('progress').getAll(),
          tx.objectStore('sessions').getAll(),
          tx.objectStore('keyStats').getAll(),
          meta.get('deletedProfiles') as Promise<string[] | undefined>,
          meta.get('syncRevision') as Promise<string | undefined>,
          meta.get('syncBinding') as Promise<string | undefined>,
          meta.get('syncCode') as Promise<string | undefined>,
        ]);
      signal?.throwIfAborted();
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
      next = fn(local, revision, binding, code);
      if (next) {
        const data = validateExport(next);
        for (const st of ['profiles', 'progress', 'sessions', 'keyStats'] as const)
          writes.push(tx.objectStore(st).clear());
        for (const p of data.profiles) writes.push(tx.objectStore('profiles').put(p));
        for (const p of data.progress) writes.push(tx.objectStore('progress').put(p));
        // 恢复带原始主键的记录后，才给没有主键的旧记录分配自增值。
        const sessionsStore = tx.objectStore('sessions');
        for (const s of data.sessions) if (s.id !== undefined) writes.push(sessionsStore.add(s));
        for (const s of data.sessions) if (s.id === undefined) writes.push(sessionsStore.add(s));
        for (const k of data.keyStats) writes.push(tx.objectStore('keyStats').put(k));
        writes.push(meta.put(next.deleted ?? [], 'deletedProfiles'));
        if (markDirty) writes.push(meta.put(crypto.randomUUID(), 'syncRevision'));
      }
      await Promise.all([...writes, tx.done]);
    } catch (error) {
      // 同步 DataError/DataCloneError 不会自动回滚已经排队的 clear。
      abort();
      await Promise.allSettled([...writes, tx.done]);
      throw error;
    } finally {
      signal?.removeEventListener('abort', abort);
    }
    if (markDirty && next) this.onLocalChange?.();
    return next;
  }

  /** 自动快照：保留最近 SNAPSHOT_KEEP 份 */
  async snapshot(): Promise<void> {
    const json = JSON.stringify(await this.exportAll());
    const at = Date.now();
    const tx = this.db.transaction('meta', 'readwrite');
    try {
      const previous = (await tx.store.get('snapshots')) as Meta['snapshots'];
      await tx.store.put([{ at, json }, ...(previous ?? [])].slice(0, SNAPSHOT_KEEP), 'snapshots');
      await tx.store.put(at, 'lastSnapshotAt');
      await tx.done;
    } catch (error) {
      try {
        tx.abort();
      } catch {
        /* 写入错误可能已中止事务 */
      }
      await tx.done.catch(() => {});
      throw error;
    }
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
const isStr = (x: unknown): x is string => typeof x === 'string';
const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const count = (x: unknown): x is number => isNum(x) && Number.isSafeInteger(x) && x >= 0;
const nonnegative = (x: unknown) => isNum(x) && x >= 0;
const fraction = (x: unknown) => isNum(x) && x >= 0 && x <= 1;

function validKeyCounts(groups: unknown) {
  if (!Array.isArray(groups)) return false;
  const seen = new Set<string>();
  for (const group of groups) {
    if (!Array.isArray(group) || group.length !== 2) return false;
    const [keys, n] = group;
    if (!isStr(keys) || !keys || !count(n)) return false;
    for (const key of keys) {
      if (seen.has(key)) return false;
      seen.add(key);
    }
  }
  return true;
}

const flags = ['sound', 'voice', 'animations', 'alwaysHint', 'handDemo'] as const;
function validProfile(p: Record<string, unknown>) {
  const settings = p.settings;
  return (
    isStr(p.avatar) &&
    isNum(p.createdAt) &&
    (p.name === undefined || isStr(p.name)) &&
    (p.editedAt === undefined || isNum(p.editedAt)) &&
    isObj(settings) &&
    flags.every((key) => settings[key] === undefined || typeof settings[key] === 'boolean') &&
    (settings.handOpacity === undefined || fraction(settings.handOpacity)) &&
    (settings.demoSpeed === undefined ||
      ['slow', 'mid', 'fast'].some((speed) => speed === settings.demoSpeed)) &&
    (p.games === undefined ||
      (isObj(p.games) &&
        Object.values(p.games).every(
          (game) => isObj(game) && count(game.score) && count(game.level),
        ))) &&
    (p.badges === undefined || (isObj(p.badges) && Object.values(p.badges).every(isNum)))
  );
}

function validSession(r: Record<string, unknown>) {
  return (
    (r.id === undefined || (count(r.id) && r.id > 0)) &&
    (r.runId === undefined || (isStr(r.runId) && !!r.runId)) &&
    (r.kind === 'lesson' || r.kind === 'drill' || r.kind === 'game') &&
    isStr(r.refId) &&
    isNum(r.startedAt) &&
    typeof r.complete === 'boolean' &&
    nonnegative(r.durationMs) &&
    fraction(r.accuracy) &&
    nonnegative(r.cpm) &&
    nonnegative(r.wpm) &&
    [r.targetChars, r.firstTryCorrect, r.extraErrors, r.maxCombo].every(count) &&
    isObj(r.perKey) &&
    Object.values(r.perKey).every(
      (k) =>
        isObj(k) &&
        count(k.n) &&
        count(k.err) &&
        k.err <= k.n &&
        (k.medianMs == null || nonnegative(k.medianMs)),
    ) &&
    (r.keyCounts === undefined || validKeyCounts(r.keyCounts))
  );
}

function invalid(why: string): never {
  throw new Error(`导入文件无效：${why}`);
}

export function validateExport(raw: unknown): ExportData {
  if (!isObj(raw)) invalid('不是 JSON 对象');
  if (raw.app !== EXPORT_APP) invalid('不是本应用的备份');
  if (typeof raw.version === 'number' && raw.version > EXPORT_VERSION) throw new TooNewError();
  if (raw.version !== EXPORT_VERSION) invalid(`不支持的版本 ${String(raw.version)}`);
  for (const k of ['profiles', 'progress', 'sessions', 'keyStats'])
    if (!Array.isArray(raw[k])) invalid(`缺少 ${k}`);

  if (raw.deleted !== undefined && (!Array.isArray(raw.deleted) || !raw.deleted.every(isStr)))
    invalid('已删除档案列表格式不对');
  const profileIds = new Set<string>();
  for (const p of raw.profiles as unknown[]) {
    if (!isObj(p) || !isStr(p.id) || !validProfile(p)) invalid('档案格式不对');
    if (profileIds.has(p.id)) invalid('档案 ID 重复');
    profileIds.add(p.id);
  }
  const owned = (r: unknown): r is Record<string, unknown> =>
    isObj(r) && isStr(r.profileId) && profileIds.has(r.profileId);

  const progressKeys = new Set<string>();
  for (const r of raw.progress as unknown[]) {
    if (
      !owned(r) ||
      !isStr(r.lessonId) ||
      !count(r.stars) ||
      r.stars > 3 ||
      !fraction(r.bestAccuracy) ||
      !nonnegative(r.bestWpm) ||
      !count(r.attempts) ||
      !count(r.failStreak) ||
      typeof r.provisional !== 'boolean' ||
      (r.firstPassedAt !== undefined && !isNum(r.firstPassedAt))
    )
      invalid('进度格式不对');
    const key = JSON.stringify([r.profileId, r.lessonId]);
    if (progressKeys.has(key)) invalid('课程进度重复');
    progressKeys.add(key);
  }

  const sessionIds = new Set<unknown>();
  const runs = new Set<string>();
  for (const r of raw.sessions as unknown[]) {
    if (!owned(r) || !validSession(r)) invalid('练习记录格式不对');
    if (r.id !== undefined) {
      if (sessionIds.has(r.id)) invalid('练习记录 ID 重复');
      sessionIds.add(r.id);
    }
    const key = JSON.stringify([r.profileId, r.startedAt, r.kind, r.refId, r.runId]);
    if (runs.has(key)) invalid('练习记录重复');
    runs.add(key);
  }

  const statKeys = new Set<string>();
  for (const r of raw.keyStats as unknown[]) {
    if (
      !owned(r) ||
      !isStr(r.key) ||
      !fraction(r.emaErr) ||
      !nonnegative(r.emaMs) ||
      !count(r.n) ||
      !isNum(r.updatedAt) ||
      !isObj(r.confusions) ||
      !Object.values(r.confusions).every(count)
    )
      invalid('按键统计格式不对');
    const key = JSON.stringify([r.profileId, r.key]);
    if (statKeys.has(key)) invalid('按键统计重复');
    statKeys.add(key);
  }
  return raw as unknown as ExportData;
}
