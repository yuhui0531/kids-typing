// 云同步：一个"家庭同步码"对应服务器上的一份数据。服务器只存取，合并在这里做。
// 只在结算点同步（打字过程中不做网络请求）。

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

const sessionKey = (s: SessionRec) => `${s.profileId}|${s.startedAt}|${s.kind}|${s.refId}`;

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

/**
 * 压缩旧记录，免得同步数据越长越大：
 * - 30 天前的游戏记录删掉（统计只看最近两周，游戏成绩存在档案里）
 * - 30 天前的练习记录去掉逐键明细 perKey（没有地方读它，逐键情况在 keyStats 里）
 * 勋章和进步页要用的字段（类型、时长、是否完成、速度、连击）都留着。
 */
export function compactSessions(sessions: SessionRec[], now: number): SessionRec[] {
  const old = now - COMPACT_AFTER_MS;
  return sessions
    .filter((x) => !(x.kind === 'game' && x.startedAt < old))
    .map((x) => (x.startedAt < old && Object.keys(x.perKey).length ? { ...x, perKey: {} } : x));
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

  const progress = new Map(remote.progress.map((p) => [`${p.profileId}|${p.lessonId}`, p]));
  for (const p of local.progress) {
    const k = `${p.profileId}|${p.lessonId}`;
    const r = progress.get(k);
    progress.set(k, r ? mergeProgress(p, r) : p);
  }

  const sessions = new Map(local.sessions.map((s) => [sessionKey(s), s]));
  let nextId = Math.max(0, ...local.sessions.map((s) => s.id ?? 0)) + 1;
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
      sessions.set(k, { ...w, id: l.id });
    }
  }

  const keyStats = new Map(remote.keyStats.map((s) => [`${s.profileId}|${s.key}`, s]));
  for (const s of local.keyStats) {
    const k = `${s.profileId}|${s.key}`;
    const r = keyStats.get(k);
    keyStats.set(k, r ? pick(s, r, (x, y) => x.n - y.n || x.updatedAt - y.updatedAt) : s);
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

async function api(code: string, method: 'GET' | 'PUT', body?: unknown) {
  const res = await fetch(`${SYNC_URL}/v1/data`, {
    method,
    headers: { authorization: `Bearer ${code}`, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(20000),
  });
  const json = (await res.json().catch(() => ({}))) as {
    rev?: number;
    data?: unknown;
    error?: string;
  };
  return { status: res.status, json };
}

/** 拉到服务器数据时发现孩子已经开始打字了：这次先不写本机，稍后再同步 */
export class SyncDeferred extends Error {}

/**
 * 同步一次：拉服务器数据 → 在一个事务里和本机合并并写回 → 服务器缺东西就上传（冲突时重来，最多 3 次）。
 * canWrite() 为假时不写本机（抛 SyncDeferred）；本机变了马上调用 onChanged 刷新界面。
 */
export async function syncOnce(
  repo: Repo,
  code: string,
  hooks: { canWrite: () => boolean; onChanged: () => Promise<void> },
): Promise<void> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const got = await api(code, 'GET');
    if (got.status === 429) throw new Error('请求太频繁，过一会儿再试');
    if (got.status !== 200) throw new Error(got.json.error ?? `服务器出错（${got.status}）`);
    const rev = got.json.rev ?? 0;
    const remote = validateRemote(got.json.data ?? null);
    if (!hooks.canWrite()) throw new SyncDeferred();

    let merged!: SyncDoc;
    const changed = await repo.mergeLocal<SyncDoc>((local) => {
      merged = merge(local, remote);
      return sameData(merged, local) ? null : merged;
    });
    if (changed) await hooks.onChanged();
    if (sameData(merged, remote)) return;

    const put = await api(code, 'PUT', { baseRev: rev, data: merged });
    if (put.status === 200) return;
    if (put.status === 413) throw new Error('云端数据太大了，请先导出备份');
    if (put.status === 429) throw new Error('今天新开的同步太多了，明天再试');
    if (put.status !== 409) throw new Error(put.json.error ?? `服务器出错（${put.status}）`);
    // 409：别的设备刚传过，重新拉一遍再合并
  }
  throw new Error('同步冲突太多，稍后再试');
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
