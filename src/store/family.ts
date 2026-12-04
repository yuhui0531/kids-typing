// 家庭平台：/api 接口调用，以及"上传队列 → 下载增量"的同步（family-design 3.2、4.1）。

import { MAX_UPLOADED_CONFUSIONS } from '../engine/combo';
import type { KeyStatRec, Profile, ProgressRec, SessionRec } from './db';
import type { Repo } from './repo';

export interface FamilyInfo {
  id: string;
  name: string;
  account: string;
}

/** 接口地址：孩子端在 GitHub Pages 上，接口在另一台服务器；开发时走 Vite 代理 */
const API_BASE: string = import.meta.env.DEV
  ? ''
  : (import.meta.env.VITE_SYNC_URL ?? 'https://8.137.110.203');

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly body: Record<string, unknown> = {},
  ) {
    super(code);
  }
}

/** 当前家庭 id：带在请求头里，另一个标签页换了家庭时服务端返回 409 */
let familyHeader: string | undefined;
export const setFamilyHeader = (id: string | undefined) => (familyHeader = id);
/** 家庭登录令牌：放在请求头里 */
let token: string | undefined;
export const setToken = (t: string | undefined) => (token = t);

export async function api<T = Record<string, unknown>>(
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const res = await fetch(API_BASE + path, {
    method,
    credentials: 'omit',
    cache: 'no-store',
    signal,
    headers: {
      ...(method !== 'GET' && { 'content-type': 'application/json' }),
      ...(familyHeader && { 'x-family-id': familyHeader }),
      ...(token && { authorization: `Bearer ${token}` }),
    },
    body: method === 'GET' ? undefined : JSON.stringify(body ?? {}),
  });
  const text = await res.text();
  let data: Record<string, unknown>;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    throw new ApiError(res.status, 'bad response');
  }
  if (!res.ok) throw new ApiError(res.status, String(data.error ?? res.status), data);
  return data as T;
}

/** 给孩子和家长看的一句话 */
export function errorText(e: unknown): string {
  if (!(e instanceof ApiError))
    return navigator.onLine ? '出错了，请稍后再试' : '没有网络，联网后再试';
  const map: Record<string, string> = {
    'wrong account or password': '账号或密码不对',
    'wrong account or code': '账号或恢复码不对',
    'wrong password': '密码不对',
    'wrong pin': 'PIN 不对',
    'pin required': '请输入家长 PIN（10 分钟后要重新输入）',
    locked: '输错太多次，过一会儿再试',
    'account taken': '这个账号已经有人用了',
    'too many members': '一个家庭最多 8 个人',
    'too many registrations': '今天注册太多次了，明天再试',
    'name mismatch': '家庭名称不对',
    disabled: '这个家庭已被停用，请联系管理员',
    'bad input': '填写的内容不对',
    'must change password': '请先改密码',
    'pin not set': '还没设家长 PIN',
    'too many records': '这一小时练得太多了，过会儿再同步',
  };
  return map[e.code] ?? (e.status >= 500 ? '服务器出错了，请稍后再试' : '出错了：' + e.code);
}

interface PullResult {
  cursor: number;
  members: Profile[];
  progress: ProgressRec[];
  keyStats: KeyStatRec[];
  records: (Omit<SessionRec, 'profileId' | 'perKey'> & { memberId: string })[];
  deleted: string[];
}

const BATCH = 20;

/**
 * 只上传：队列里的练习记录（每批 20 条）和要上传状态的成员。练习中也可以调（只发请求、删已确认的队列项）。
 * 返回服务端说已删除的成员（本机已清掉）。
 */
export async function pushOutbox(repo: Repo, signal?: AbortSignal): Promise<{ gone: string[] }> {
  const gone = new Set<string>();
  const queue = await repo.listOutbox();
  for (let i = 0; i < queue.length; i += BATCH) {
    const batch = queue.slice(i, i + BATCH);
    const r = await api<{
      accepted: { clientId: string; ver: number }[];
      dropped: { clientId: string; reason: string }[];
      gone: string[];
    }>('POST', '/api/sync', { records: batch.map((o) => o.rec) }, signal).catch((e) => {
      // 某个成员这小时传太多：剩下的下次再传
      if (e instanceof ApiError && e.status === 429) return null;
      throw e;
    });
    if (!r) break;
    // 被服务端拒绝的记录不会再被接受：清掉，免得一直重传
    const verOf = new Map(batch.map((o) => [o.clientId, o.ver]));
    await repo.ackOutbox([
      ...r.accepted,
      ...r.dropped.map((d) => ({ clientId: d.clientId, ver: verOf.get(d.clientId) ?? 0 })),
    ]);
    for (const id of r.gone) gone.add(id);
  }
  const dirty = (await repo.getMeta('dirtyMembers')) ?? [];
  if (dirty.length) {
    // 先清标记再上传：上传期间又变脏的成员会重新标上，不会被误清；失败时补回
    await repo.setMeta('dirtyMembers', []);
    const profiles = await repo.listProfiles();
    const members = profiles
      .filter((p) => dirty.includes(p.id))
      .map((p) => ({
        id: p.id,
        games: p.games ?? {},
        badges: p.badges ?? {},
        sound: p.settings.sound,
        soundAt: p.soundAt ?? 0,
      }));
    try {
      const r = await api<{ gone: string[] }>('POST', '/api/sync', { members }, signal);
      for (const id of r.gone) gone.add(id);
    } catch (e) {
      const now = (await repo.getMeta('dirtyMembers')) ?? [];
      await repo.setMeta('dirtyMembers', [...new Set([...now, ...dirty])]);
      throw e;
    }
  }
  for (const id of gone) await repo.dropProfile(id);
  return { gone: [...gone] };
}

/**
 * 一次完整同步：先上传，再按游标下载增量写进本家庭的库。
 * fresh：别的设备上新练完的记录条数（按成员）；第一次下载（换了新设备）不算。
 */
export async function syncFamily(
  repo: Repo,
  signal?: AbortSignal,
): Promise<{ gone: string[]; fresh: Record<string, number> }> {
  const { gone } = await pushOutbox(repo, signal);
  const since = (await repo.getMeta('pullCursor')) ?? 0;
  const p = await api<PullResult>('GET', `/api/pull?since=${since}`, undefined, signal);
  const fresh = await repo.applyPull(p);
  return { gone: [...gone, ...p.deleted], fresh: since ? fresh : {} };
}

/** 记录要上传的形状（观测压成数组） */
export function uploadShape(
  rec: SessionRec & { clientId: string; ver: number },
  obs: readonly {
    key: string;
    err: boolean;
    ms?: number;
    confusions: readonly string[];
    wordEnd?: true;
  }[],
) {
  const { id: _id, profileId, suspicious: _s, ...rest } = rec;
  return {
    ...rest,
    memberId: profileId,
    medianMs: rec.medianMs ?? null,
    // 中文词尾追加标记；普通字符沿用原有四项。
    obs: obs.map((o) => [
      o.key,
      o.err ? 1 : 0,
      o.ms ?? null,
      o.confusions.slice(0, MAX_UPLOADED_CONFUSIONS),
      ...(o.wordEnd ? [1] : []),
    ]),
  };
}
