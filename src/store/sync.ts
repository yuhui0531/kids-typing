// 云同步：一个"家庭同步码"对应服务器上的一份数据。服务器只存取，合并在这里做。
// 只在结算点同步（打字过程中不做网络请求）。

import type { LessonProgress } from '../engine/progress';
import type { Profile, ProgressRec, SessionRec } from './db';
import { validateExport, type ExportData, type Repo } from './repo';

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

const sessionKey = (s: SessionRec) => `${s.profileId}|${s.startedAt}|${s.kind}|${s.refId}`;

function mergeProgress(a: ProgressRec, b: ProgressRec): ProgressRec {
  const firstPassedAt =
    a.firstPassedAt === undefined
      ? b.firstPassedAt
      : b.firstPassedAt === undefined
        ? a.firstPassedAt
        : Math.min(a.firstPassedAt, b.firstPassedAt);
  const more = b.attempts > a.attempts ? b : a;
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
    if (!games[k] || g.score > games[k].score) games[k] = g;
  const badges = { ...b.badges };
  for (const [k, t] of Object.entries(a.badges ?? {})) badges[k] = Math.min(t, badges[k] ?? t);
  // 名字、头像、设置以本机为准；没有的字段不凭空加上
  return {
    ...a,
    ...((a.games || b.games) && { games }),
    ...((a.badges || b.badges) && { badges }),
  };
}

/**
 * 本机数据和服务器数据合并：星星和最好成绩取高的，练习记录取并集，勋章取最早得到的。
 * 本机的练习记录 id 不变（正在写的会话还要用），只给服务器带来的新记录分配新 id。
 */
export function merge(local: SyncDoc, remote: SyncDoc | null): SyncDoc {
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
      sessions: keep(local.sessions),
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
    else if ((r.complete && !l.complete) || r.durationMs > l.durationMs)
      sessions.set(k, { ...r, id: l.id });
  }

  const keyStats = new Map(remote.keyStats.map((s) => [`${s.profileId}|${s.key}`, s]));
  for (const s of local.keyStats) {
    const k = `${s.profileId}|${s.key}`;
    const r = keyStats.get(k);
    if (!r || s.n >= r.n) keyStats.set(k, s);
  }

  return {
    ...local,
    deleted,
    profiles: [...profiles.values()].filter((p) => !gone.has(p.id)),
    progress: keep([...progress.values()]),
    sessions: keep([...sessions.values()]),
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
  const d = validateExport(raw) as SyncDoc;
  if (
    d.deleted !== undefined &&
    !(Array.isArray(d.deleted) && d.deleted.every((x) => typeof x === 'string'))
  )
    throw new Error('同步数据格式不对');
  return d;
}

// ---------- 网络 ----------

async function api(code: string, method: 'GET' | 'PUT', body?: unknown) {
  const res = await fetch(`${SYNC_URL}/v1/data`, {
    method,
    headers: { authorization: `Bearer ${code}`, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = (await res.json().catch(() => ({}))) as {
    rev?: number;
    data?: unknown;
    error?: string;
  };
  return { status: res.status, json };
}

/**
 * 同步一次：拉服务器数据 → 合并 → 本机有变化就整体导入 → 服务器缺东西就上传（冲突时重来，最多 3 次）。
 * 返回本机数据是否变了（变了要刷新界面）。
 */
export async function syncOnce(repo: Repo, code: string): Promise<{ localChanged: boolean }> {
  let localChanged = false;
  for (let attempt = 0; attempt < 3; attempt++) {
    const got = await api(code, 'GET');
    if (got.status !== 200) throw new Error(got.json.error ?? `服务器出错（${got.status}）`);
    const rev = got.json.rev ?? 0;
    const remote = validateRemote(got.json.data ?? null);

    const local: SyncDoc = {
      ...(await repo.exportAll()),
      deleted: (await repo.getMeta('deletedProfiles')) ?? [],
    };
    const merged = merge(local, remote);
    if (!sameData(merged, local)) {
      await repo.importAll(merged);
      await repo.setMeta('deletedProfiles', merged.deleted ?? []);
      localChanged = true;
    }
    if (sameData(merged, remote)) return { localChanged };

    const put = await api(code, 'PUT', { baseRev: rev, data: merged });
    if (put.status === 200) return { localChanged };
    if (put.status !== 409) throw new Error(put.json.error ?? `服务器出错（${put.status}）`);
    // 409：别的设备刚传过，重新拉一遍再合并
  }
  throw new Error('同步冲突太多，稍后再试');
}
