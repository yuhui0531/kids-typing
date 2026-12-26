// 家庭平台：/api 接口调用，以及"上传队列 → 下载增量"的同步（family-design 3.2、4.1）。by AI.Coding

import type { FamilyItem } from '../activities/types';
import { CHALLENGE_ID } from '../content/lessons';
import { MAX_UPLOADED_CONFUSIONS } from '../engine/combo';
import type { KeyStatRec, Profile, ProgressRec, SessionRec } from './db';
import type { FamilyItemAck, MemberStateAck, Repo } from './repo';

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
  signal?.throwIfAborted();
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
  signal?.throwIfAborted();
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
  if (e.code === 'appearance in use') {
    const field = e.body.field;
    const label =
      field === 'avatarFrame' ? '头像框' : field === 'nicknameColor' ? '昵称颜色' : '头像';
    return `这个${label}正在被家人使用，请换一个。`;
  }
  const map: Record<string, string> = {
    'wrong account or password': '账号或密码不对',
    'wrong account or code': '账号或恢复码不对',
    'wrong password': '密码不对',
    'member missing': '此档案已变更，请先同步。',
    'pending archive': '还有内容没同步。请联网完成同步，确认没有待保存成绩后再试。',
    'archive changed': '孩子的数据刚刚有变化，保留了档案。请重新下载并核对文件。',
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
  records: (Omit<SessionRec, 'profileId' | 'perKey'> & {
    memberId: string;
    perKey?: SessionRec['perKey'];
  })[];
  deleted: string[];
  familyItems?: FamilyItem[];
}

const BATCH = 20;

/**
 * 只上传：队列里的练习记录（每批 20 条）和要上传状态的成员。练习中也可以调（只发请求、删已确认的队列项）。
 * 返回服务端说已删除的成员（本机已清掉）。
 */
export async function pushOutbox(
  repo: Repo,
  signal?: AbortSignal,
  onRejected?: (reasons: readonly string[]) => void,
): Promise<{ gone: string[]; confirmed?: boolean }> {
  const gone = new Set<string>();
  let confirmed = false;
  // 离线连练时，先上传解锁课程，再上传用到这些键的挑战。
  const sortedQueue = (await repo.listOutbox()).sort(
    (a, b) =>
      Number(a.rec.startedAt) - Number(b.rec.startedAt) ||
      Number(a.rec.kind !== 'lesson') - Number(b.rec.kind !== 'lesson') ||
      Number(a.rec.refId === CHALLENGE_ID) - Number(b.rec.refId === CHALLENGE_ID),
  );
  // 先截取记录，再读并提交它们引用的家庭条目；同步期间完成的新局留到下一批。
  const items = await repo.listPendingFamilyItems();
  // 先提交普通清理；离线创建又删除的卡包要先归档其题目版本。
  items.sort((a, b) => Number(b.deleted) - Number(a.deleted));
  const blocked = new Set<string>();
  const pushItems = async (batch: readonly FamilyItem[]) => {
    for (let i = 0; i < batch.length; i += BATCH) {
      const r = await api<{ familyItems?: FamilyItemAck[] }>(
        'POST',
        '/api/sync',
        { familyItems: batch.slice(i, i + BATCH) },
        signal,
      );
      signal?.throwIfAborted();
      if (!r.familyItems?.length) continue;
      for (const ack of r.familyItems) {
        if (ack.reason === 'pin required' || ack.reason === 'family item limit')
          blocked.add(ack.id);
      }
      onRejected?.(r.familyItems.flatMap((ack) => (ack.reason ? [ack.reason] : [])));
      await repo.ackFamilyItems(r.familyItems);
      confirmed = true;
    }
  };
  const plain = ({
    pending: _pending,
    remote: _remote,
    packBeforeDelete: _snapshot,
    ...item
  }: (typeof items)[number]) => item;
  await pushItems(items.filter((item) => !item.packBeforeDelete).map(plain));
  await pushItems(items.flatMap((item) => (item.packBeforeDelete ? [item.packBeforeDelete] : [])));
  await pushItems(
    items.filter((item) => item.packBeforeDelete && !blocked.has(item.id)).map(plain),
  );
  const queue = sortedQueue.filter(({ clientId, rec }) => {
    if (rec.kind !== 'activity') return true;
    const params = rec.params as { kind?: string; packId?: string } | undefined;
    return (
      !blocked.has(clientId) &&
      !(
        rec.refId === 'cards' &&
        params?.kind === 'custom' &&
        params.packId &&
        blocked.has(params.packId)
      )
    );
  });
  // 在上传练习记录前先同步成员变式曝光证据，保证服务端授章与本机使用同一份提示曝光记录。
  const exposureMembers = await Promise.all(
    [...new Set(queue.map((o) => o.memberId))].map(async (id) => {
      const variantExposure = await repo.getVariantExposure(id);
      return Object.keys(variantExposure).length > 0 ? { id, variantExposure } : null;
    }),
  );
  const preExposure = exposureMembers.filter((m): m is NonNullable<typeof m> => m !== null);
  if (preExposure.length) {
    await api('POST', '/api/sync', { members: preExposure }, signal);
    signal?.throwIfAborted();
  }
  for (let i = 0; i < queue.length; i += BATCH) {
    const batch = queue.slice(i, i + BATCH);
    const r = await api<{
      accepted: { clientId: string; ver: number }[];
      dropped: { clientId: string; reason: string; retryable?: boolean }[];
      gone: string[];
    }>('POST', '/api/sync', { records: batch.map((o) => o.rec) }, signal).catch((e) => {
      // 某个成员这小时传太多：剩下的下次再传
      if (e instanceof ApiError && e.status === 429) return null;
      throw e;
    });
    if (!r) break;
    // 时钟超前或超出挑战重放上限的记录保留到下次同步。
    const verOf = new Map(batch.map((o) => [o.clientId, o.ver]));
    const rejections = await repo.ackOutbox([
      ...r.accepted,
      ...r.dropped
        .filter((d) => !d.retryable)
        .map((d) => ({ clientId: d.clientId, ver: verOf.get(d.clientId) ?? 0, reason: d.reason })),
    ]);
    signal?.throwIfAborted();
    if (rejections.length) {
      confirmed = true;
      onRejected?.(rejections);
    }
    for (const id of r.gone) gone.add(id);
  }
  signal?.throwIfAborted();
  const profiles = await repo.listDirtyMembers();
  if (profiles.length) {
    const members = profiles.map(({ profile: p }) => ({
      id: p.id,
      games: p.games ?? {},
      badges: p.badges ?? {},
      sound: p.settings.sound,
      soundAt: p.soundAt ?? 0,
      wear: p.settings.wear,
      wearAt: p.wearAt,
      individualKeycaps: p.settings.individualKeycaps,
      // 旧档案不发送试装状态，只有显式还原才上传空对象。
      ...(p.islandStyle !== undefined && {
        islandStyle: p.islandStyle,
        islandStyleAt: p.islandStyleAt,
      }),
      wish: p.wish ?? null,
      wishAt: p.wishAt,
      ...(p.errands !== undefined && { errands: p.errands }),
      ...(p.errandsAt !== undefined && { errandsAt: p.errandsAt }),
      ...(p.showcase !== undefined && { showcase: p.showcase }),
      ...(p.showcaseAt !== undefined && { showcaseAt: p.showcaseAt }),
      ...(p.settings.readingMode !== undefined && { readingMode: p.settings.readingMode }),
      ...(p.readingModeAt !== undefined && { readingModeAt: p.readingModeAt }),
      ...(p.variantExposure !== undefined && { variantExposure: p.variantExposure }),
    }));
    const r = await api<{ gone: string[]; members?: MemberStateAck[] }>(
      'POST',
      '/api/sync',
      { members },
      signal,
    );
    if (r.members?.length) {
      await repo.confirmMemberState(profiles, r.members);
      confirmed = true;
    }
    for (const id of r.gone) gone.add(id);
  }
  for (const id of gone) await repo.dropProfile(id);
  return { gone: [...gone], confirmed };
}

/**
 * 下载增量写进本家庭的库，调用方先上传队列并刷新上传状态。
 * 返回别的设备上新练完的记录条数（按成员），第一次下载不算。空增量只推进游标。
 */
export async function pullFamily(
  repo: Repo,
  signal?: AbortSignal,
): Promise<Record<string, number> | undefined> {
  const since = (await repo.getMeta('pullCursor')) ?? 0;
  const p = await api<PullResult>('GET', `/api/pull?since=${since}`, undefined, signal);
  const fresh = await repo.applyPull(p);
  return fresh && !since ? {} : fresh;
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
  const {
    id: _id,
    profileId,
    activity,
    postcardVerified: _verified,
    suspicious: _s,
    rainCorrectChars: _rainChars,
    syncRejection: _rejection,
    unhintedKeys,
    alwaysHint,
    sessionConfusions,
    ...rest
  } = rec;
  return {
    ...rest,
    ...activity,
    ...(unhintedKeys !== undefined && { unhintedKeys }),
    ...(alwaysHint !== undefined && { alwaysHint }),
    ...(sessionConfusions !== undefined && { sessionConfusions }),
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
