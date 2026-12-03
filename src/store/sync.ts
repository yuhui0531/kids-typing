// 云同步：一个"家庭同步码"对应服务器上的一份数据。服务器只存取，合并在这里做。
// 使用带版本校验的本机快照上传；会改写本机的合并等到练习结束。

import { isIme } from '../engine/metrics';
import { keyFor } from '../engine/fingers';
import type { LessonProgress } from '../engine/progress';
import type { Profile, ProgressRec, SessionRec } from './db';
import { TooNewError, validateExport, type ExportData, type Repo } from './repo';

export const SYNC_URL: string = import.meta.env.VITE_SYNC_URL ?? 'https://8.137.110.203';

/** 同步用的整份数据：导出数据 + 已删除档案的墓碑（防止被别的设备"复活"） */
export type SyncDoc = ExportData & { deleted?: string[] };

// ---------- 同步码 ----------

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 去掉 0 O 1 I，免得抄错
export const CODE_LEN = 24; // 120 位随机

export function newCode(
  rand: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n)),
): string {
  return [...rand(CODE_LEN)].map((b) => ALPHABET[b % 32]).join('');
}

/** 用户输入的同步码：去掉空格和横线，转大写；不合法返回 null */
export function normalizeCode(s: string): string | null {
  const c = s.toUpperCase().replace(/[\s-]/g, '');
  return c.length === CODE_LEN && [...c].every((ch) => ALPHABET.includes(ch)) ? c : null;
}

/** 每 4 个字一组，方便抄写 */
export const formatCode = (c: string) => c.match(/.{1,4}/g)!.join('-');

// ---------- 合并 ----------

/** 两份记录选一份：先按 better 比，分不出来就按内容排序，保证两台设备选的一样 */
function pick<T>(a: T, b: T, better: (x: T, y: T) => number): T {
  const c = better(a, b);
  if (c) return c > 0 ? a : b;
  return stable(a) >= stable(b) ? a : b;
}

const sessionKey = (s: SessionRec) =>
  JSON.stringify([s.profileId, s.startedAt, s.kind, s.refId, s.runId]);

function mergeProgress(a: ProgressRec, b: ProgressRec): ProgressRec {
  const firstPassedAt =
    a.firstPassedAt === undefined
      ? b.firstPassedAt
      : b.firstPassedAt === undefined
        ? a.firstPassedAt
        : Math.min(a.firstPassedAt, b.firstPassedAt);
  // 次数多的那份更新；一样多时取连续失败少的
  const more = pick(a, b, (x, y) => x.attempts - y.attempts || y.failStreak - x.failStreak);
  const p: LessonProgress = {
    stars: Math.max(a.stars, b.stars),
    bestAccuracy: Math.max(a.bestAccuracy, b.bestAccuracy),
    bestWpm: Math.max(a.bestWpm, b.bestWpm),
    attempts: Math.max(a.attempts, b.attempts),
    failStreak: firstPassedAt === undefined ? more.failStreak : 0,
    provisional: firstPassedAt === undefined && (a.provisional || b.provisional),
    ...(firstPassedAt !== undefined && { firstPassedAt }),
  };
  return { ...a, ...p };
}

function mergeProfile(a: Profile, b: Profile): Profile {
  const games = { ...b.games };
  for (const [k, g] of Object.entries(a.games ?? {}))
    games[k] = games[k] ? pick(g, games[k], (x, y) => x.score - y.score || x.level - y.level) : g;
  const badges = { ...b.badges };
  for (const [k, t] of Object.entries(a.badges ?? {})) badges[k] = Math.min(t, badges[k] ?? t);
  // 名字、头像、设置以最近改过的为准；没有的字段不凭空加上
  const base = pick(a, b, (x, y) => (x.editedAt ?? x.createdAt) - (y.editedAt ?? y.createdAt));
  return {
    ...base,
    ...((a.games || b.games) && { games }),
    ...((a.badges || b.badges) && { badges }),
  };
}

/** 多久以前的练习记录要压缩 */
export const COMPACT_AFTER_MS = 30 * 86400000;

/** 把相同样本数的单字符键归组，旧会话仍可用于去重而不超出云端容量。 */
function compactKeyCounts(perKey: SessionRec['perKey']): SessionRec['keyCounts'] {
  const byCount = new Map<number, string>();
  for (const key of Object.keys(perKey).sort()) {
    if (!keyFor(key)) continue;
    const n = perKey[key]!.n;
    byCount.set(n, (byCount.get(n) ?? '') + key);
  }
  return byCount.size ? [...byCount].map(([n, keys]) => [keys, n]) : undefined;
}

function sampleCounts(row: SessionRec): Record<string, number> {
  if (row.keyCounts)
    return Object.fromEntries(
      row.keyCounts.flatMap(([keys, n]) => [...keys].map((key) => [key, n])),
    );
  return Object.fromEntries(Object.entries(row.perKey).map(([key, stat]) => [key, stat.n]));
}

/**
 * 压缩旧记录，免得同步数据越长越大：
 * - 保留游戏会话，用于累计时长和历史日历。
 * - 30 天前的练习记录去掉逐键明细 perKey（没有地方读它，逐键情况在 keyStats 里）
 * 勋章和进步页要用的字段（类型、时长、是否完成、速度、连击）都留着。
 */
export function compactSessions(sessions: SessionRec[], now: number): SessionRec[] {
  const old = now - COMPACT_AFTER_MS;
  return sessions.map((x) =>
    x.startedAt < old && Object.keys(x.perKey).length
      ? { ...x, keyCounts: compactKeyCounts(x.perKey), perKey: {} }
      : x,
  );
}

/** 从会话并集补上另一设备独有的练习；已有但早年压缩过的明细视为已经计入汇总。 */
function missingCounts(known: Map<string, SessionRec>, merged: Map<string, SessionRec>) {
  const attempts = new Map<string, number>();
  const samples = new Map<string, number>();
  for (const [identity, row] of merged) {
    const before = known.get(identity);
    if (row.kind === 'lesson' && row.complete && !before?.complete) {
      const k = JSON.stringify([row.profileId, row.refId]);
      attempts.set(k, (attempts.get(k) ?? 0) + 1);
    }
    if (
      row.kind === 'game' ||
      isIme(row) ||
      before === row ||
      (before?.complete && !before.keyCounts && !Object.keys(before.perKey).length)
    )
      continue;
    const counts = sampleCounts(row);
    const previous = before ? sampleCounts(before) : {};
    for (const [key, n] of Object.entries(counts)) {
      if (!keyFor(key)) continue;
      const delta = n - (previous[key] ?? 0);
      if (delta <= 0) continue;
      const k = JSON.stringify([row.profileId, key]);
      samples.set(k, (samples.get(k) ?? 0) + delta);
    }
  }
  return { attempts, samples };
}

/**
 * 本机数据和服务器数据合并：星星和最好成绩取高的，练习记录取并集，勋章取最早得到的。
 * 本机的练习记录 id 不变（正在写的会话还要用），只给服务器带来的新记录分配新 id。
 */
export function merge(local: SyncDoc, remote: SyncDoc | null, now = Date.now()): SyncDoc {
  const deleted = [...new Set([...(local.deleted ?? []), ...(remote?.deleted ?? [])])].sort();
  const gone = new Set(deleted);
  const keep = <T extends { profileId: string }>(xs: T[]) =>
    xs.filter((x) => !gone.has(x.profileId));
  if (!remote) {
    return {
      ...local,
      deleted,
      profiles: local.profiles.filter((p) => !gone.has(p.id)),
      progress: keep(local.progress),
      sessions: compactSessions(keep(local.sessions), now),
      keyStats: keep(local.keyStats),
    };
  }

  const profiles = new Map(remote.profiles.map((p) => [p.id, p]));
  for (const p of local.profiles) {
    const r = profiles.get(p.id);
    profiles.set(p.id, r ? mergeProfile(p, r) : p);
  }

  const left = new Map(local.sessions.map((s) => [sessionKey(s), s]));
  const right = new Map(remote.sessions.map((s) => [sessionKey(s), s]));
  const sessions = new Map(left);
  let nextId = local.sessions.reduce((high, s) => Math.max(high, s.id ?? 0), 0) + 1;
  for (const r of remote.sessions) {
    const k = sessionKey(r);
    const l = sessions.get(k);
    if (!l) sessions.set(k, { ...r, id: nextId++ });
    // 同一条记录：留写得更完整的那份，id 用本机的
    else {
      const w = pick(
        { ...l, id: 0 },
        { ...r, id: 0 },
        // 一样完整时取压缩过的那份：两台设备时钟差一点也能收敛
        (x, y) =>
          +x.complete - +y.complete ||
          x.durationMs - y.durationMs ||
          Object.keys(y.perKey).length - Object.keys(x.perKey).length,
      );
      const detailed = Object.keys(l.perKey).length ? l.perKey : r.perKey;
      const counts =
        w.keyCounts ??
        l.keyCounts ??
        r.keyCounts ??
        (!Object.keys(w.perKey).length && Object.keys(detailed).length
          ? compactKeyCounts(detailed)
          : undefined);
      sessions.set(k, { ...w, ...(counts && { keyCounts: counts }), id: l.id });
    }
  }

  const fromLeft = missingCounts(left, sessions);
  const fromRight = missingCounts(right, sessions);
  const progress = new Map<string, ProgressRec>();
  const keyStats = new Map<string, SyncDoc['keyStats'][number]>();
  for (const [doc, missing] of [
    [local, fromLeft],
    [remote, fromRight],
  ] as const) {
    for (const row of doc.progress) {
      const k = JSON.stringify([row.profileId, row.lessonId]);
      const next = { ...row, attempts: row.attempts + (missing.attempts.get(k) ?? 0) };
      const other = progress.get(k);
      progress.set(k, other ? mergeProgress(next, other) : next);
    }
    for (const row of doc.keyStats) {
      const k = JSON.stringify([row.profileId, row.key]);
      // EMA 与混淆累计没有逐次历史，保留最新可用的原始估计；n 单独按会话增量合并。
      const n = row.n + (missing.samples.get(k) ?? 0);
      const other = keyStats.get(k);
      if (!other) keyStats.set(k, { ...row, n });
      else {
        const best = pick(
          { ...row, n: 0 },
          { ...other, n: 0 },
          (a, b) => a.updatedAt - b.updatedAt,
        );
        keyStats.set(k, { ...best, n: Math.max(n, other.n) });
      }
    }
  }

  return {
    ...local,
    deleted,
    profiles: [...profiles.values()].filter((p) => !gone.has(p.id)),
    progress: keep([...progress.values()]),
    sessions: compactSessions(keep([...sessions.values()]), now),
    keyStats: keep([...keyStats.values()]),
  };
}

/** 键排好序的 JSON，字段顺序不同也算一样 */
const stable = (x: unknown): string =>
  Array.isArray(x)
    ? `[${x.map(stable).join(',')}]`
    : x && typeof x === 'object'
      ? `{${Object.keys(x)
          .filter((k) => (x as Record<string, unknown>)[k] !== undefined)
          .sort()
          .map((k) => `${JSON.stringify(k)}:${stable((x as Record<string, unknown>)[k])}`)
          .join(',')}}`
      : JSON.stringify(x);

/** 比较两份数据是否一样（不看导出时间和本机的会话 id） */
export function sameData(a: SyncDoc, b: SyncDoc | null): boolean {
  if (!b) return false;
  const canon = (d: SyncDoc) =>
    [
      stable(d.deleted ?? []),
      d.profiles.map(stable).sort().join(),
      d.progress.map(stable).sort().join(),
      d.sessions
        .map(({ id: _, ...s }) => stable(s))
        .sort()
        .join(),
      d.keyStats.map(stable).sort().join(),
    ].join('|');
  return canon(a) === canon(b);
}

function validateRemote(raw: unknown): SyncDoc | null {
  if (raw === null) return null;
  let d: SyncDoc;
  try {
    d = validateExport(raw) as SyncDoc;
  } catch (e) {
    if (e instanceof TooNewError) throw e;
    // 换掉"导入文件无效"的说法：这是云端的数据
    throw new Error(
      `云端数据格式不对：${String((e as Error).message).replace(/^导入文件无效：/, '')}`,
      { cause: e },
    );
  }
  if (
    d.deleted !== undefined &&
    !(Array.isArray(d.deleted) && d.deleted.every((x) => typeof x === 'string'))
  )
    throw new Error('云端数据格式不对');
  return d;
}

// ---------- 网络 ----------

async function api(code: string, method: 'GET' | 'PUT', signal?: AbortSignal, body?: unknown) {
  const payload = body === undefined ? undefined : JSON.stringify(body);
  // 旧接口会在超限时直接关闭连接，此处先给出准确且可处理的提示。
  if (payload && new Blob([payload]).size > 5 * 1024 * 1024) throw serviceError(413);
  const timeout = AbortSignal.timeout(20000);
  let res: Response;
  try {
    res = await fetch(`${SYNC_URL}/v1/data`, {
      method,
      headers: { authorization: `Bearer ${code}`, 'content-type': 'application/json' },
      body: payload,
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
  } catch (error) {
    signal?.throwIfAborted();
    throw new Error(
      timeout.aborted ? '等待同步超时，请稍后重试' : '连不上同步服务，请检查网络后重试',
      { cause: error },
    );
  }
  return res;
}

function serviceError(status: number): Error {
  const message: Record<number, string> = {
    401: '同步码无效，请核对同步码',
    404: '同步服务未开启，请家长检查服务设置',
    410: '这个同步码已迁移，请到新平台查看',
    413: '云端数据太大了，请先导出备份',
    429: '请求太频繁，请稍后重试',
    503: '同步服务正忙，请稍后重试',
    507: '云端空间已满，请先导出备份',
  };
  return new Error(message[status] ?? `同步服务暂时不可用（${status}），请稍后重试`);
}

/** 连接已有同步码必须先拿到有效的远端文档。 */
// 实测数千条历史的整份合并会阻塞按键反馈。达到门槛时留到休息页处理。
const BULK_SESSIONS = 300;
const BULK_BYTES = 192 * 1024;

export async function readCloud(
  code: string,
  signal?: AbortSignal,
  allowCreate = false,
  canProcessBulk?: () => boolean,
) {
  const response = await api(code, 'GET', signal);
  if (response.status !== 200) throw serviceError(response.status);
  const body = await response.blob().catch((cause) => {
    signal?.throwIfAborted();
    throw new Error('读取云端数据时连接中断，请稍后重试', { cause });
  });
  if (body.size >= BULK_BYTES && canProcessBulk?.() === false) throw new SyncDeferred();
  const text = await body.text();
  if (body.size >= BULK_BYTES && canProcessBulk?.() === false) throw new SyncDeferred();
  let json: { rev?: number; data?: unknown };
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error('同步服务返回的数据不完整，请稍后重试');
  }
  if (!json || typeof json !== 'object') throw new Error('同步服务返回的数据不完整，请稍后重试');
  if (!Number.isSafeInteger(json.rev) || (json.rev as number) < 0 || !('data' in json)) {
    throw new Error('同步服务返回的数据不完整，请稍后重试');
  }
  const remote = validateRemote(json.data);
  if (remote === null && (!allowCreate || json.rev !== 0))
    throw new Error('找不到这个同步码，请对照原设备重新输入');
  return { rev: json.rev!, remote };
}

export class SyncDeferred extends Error {}

/** 一次上传确认的是合并时读到的本地版本。练习中允许上传，但延后会改写本机的拉取。 */
export async function syncOnce(
  repo: Repo,
  code: string,
  hooks: {
    canWrite: () => boolean;
    onChanged: () => Promise<void>;
    canProcessBulk?: () => boolean;
    signal?: AbortSignal;
    binding?: string;
    allowCreate?: boolean;
    onUploading?: (uploading: boolean) => void;
  },
): Promise<string | undefined> {
  for (let attempt = 0; attempt < 3; attempt++) {
    if (hooks.canProcessBulk?.() === false && (await repo.countSessions()) >= BULK_SESSIONS)
      throw new SyncDeferred();
    const { rev, remote } = await readCloud(
      code,
      hooks.signal,
      hooks.allowCreate,
      hooks.canProcessBulk,
    );
    let merged!: SyncDoc;
    let revision: string | undefined;
    let deferred = false;
    const changed = await repo.mergeLocal<SyncDoc>((local, localRevision, binding) => {
      hooks.signal?.throwIfAborted();
      if (binding !== hooks.binding) throw new DOMException('同步码已更换', 'AbortError');
      if (
        hooks.canProcessBulk?.() === false &&
        (local.sessions.length >= BULK_SESSIONS || (remote?.sessions.length ?? 0) >= BULK_SESSIONS)
      )
        throw new SyncDeferred();
      revision = localRevision;
      merged = merge(local, remote);
      if (sameData(merged, local)) return null;
      if (!hooks.canWrite()) {
        deferred = true;
        return null;
      }
      return merged;
    }, hooks.signal);
    hooks.signal?.throwIfAborted();
    if (changed) await hooks.onChanged();
    if (merged.sessions.length >= BULK_SESSIONS && hooks.canProcessBulk?.() === false)
      throw new SyncDeferred();
    if (sameData(merged, remote)) {
      if (deferred) throw new SyncDeferred();
      return revision;
    }

    const current = await repo.syncStatus();
    hooks.signal?.throwIfAborted();
    if (current.binding !== hooks.binding || current.code !== code)
      throw new DOMException('同步码已更换', 'AbortError');
    if (merged.sessions.length >= BULK_SESSIONS && hooks.canProcessBulk?.() === false)
      throw new SyncDeferred();
    hooks.onUploading?.(true);
    try {
      const put = await api(code, 'PUT', hooks.signal, { baseRev: rev, data: merged });
      if (put.status === 200 && (await put.json().catch(() => ({}))).rev === rev + 1) {
        if (deferred) throw new SyncDeferred();
        return revision;
      }
      if (put.status === 200) throw new Error('云端未确认保存，请重新同步');
      if (put.status !== 409) throw serviceError(put.status);
    } finally {
      hooks.onUploading?.(false);
    }
  }
  throw new Error('多个设备正在同步，请稍后重试');
}

/**
 * 导入备份文件时：被删过的档案（有墓碑）换一个新 id，否则同步时会被墓碑再删一次。
 */
export function reviveDeleted<T extends ExportData>(data: T, deleted: string[]): T {
  const gone = new Set(deleted);
  const ids = new Map(
    data.profiles.filter((p) => gone.has(p.id)).map((p) => [p.id, crypto.randomUUID()]),
  );
  if (!ids.size) return data;
  const re = <X extends { profileId: string }>(x: X) =>
    ids.has(x.profileId) ? { ...x, profileId: ids.get(x.profileId)! } : x;
  return {
    ...data,
    profiles: data.profiles.map((p) => (ids.has(p.id) ? { ...p, id: ids.get(p.id)! } : p)),
    progress: data.progress.map(re),
    sessions: data.sessions.map(re),
    keyStats: data.keyStats.map(re),
  };
}
