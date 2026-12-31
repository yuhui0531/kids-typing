// 家庭平台：/api 接口调用，以及"上传队列 → 下载增量"的同步（family-design 3.2、4.1）。by AI.Coding

import type { FamilyItem } from '../activities/types';
import { CHALLENGE_ID } from '../content/lessons';
import { MAX_UPLOADED_CONFUSIONS } from '../engine/combo';
import type { OutboxRec, SessionRec } from './db';
import type { PullPageMeta, PullResult } from './pull-protocol';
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
    readonly requestFamilyId?: string,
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
  const requestFamilyId = familyHeader;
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
  if (!res.ok)
    throw new ApiError(res.status, String(data.error ?? res.status), data, requestFamilyId);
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
    'deletion pending': '删除结果待确认，请稍后同步查看。请勿重复提交。',
    'deletion cancelled': '这次删除已撤销，请重新下载并核对档案。',
    'deletion protocol required': '当前家庭服务需升级后才能删除档案。已下载的文件可以保留。',
    'deletion busy': '还有一笔删除正在确认，请稍后再操作。',
    'deletion journal unavailable': '删除记录暂不可用，请联系管理员。',
    disabled: '这个家庭已被停用，请联系管理员',
    'bad input': '填写的内容不对',
    'must change password': '请先改密码',
    'pin not set': '还没设家长 PIN',
    'too many records': '这一小时练得太多了，过会儿再同步',
  };
  return map[e.code] ?? (e.status >= 500 ? '服务器出错了，请稍后再试' : '出错了：' + e.code);
}

const BATCH = 20;
export const PULL_DEFERRED = Symbol('pull deferred');

/** 路书回执和家庭纸条回复都要等原件确认，再提交引用该原件的内容。 */
function itemSource(item: FamilyItem) {
  const json = item.json;
  if (item.deleted || !json || typeof json !== 'object' || Array.isArray(json)) return;
  if (item.type === 'routebook-receipt' && typeof json.routeItemId === 'string')
    return {
      id: json.routeItemId,
      type: 'routebook',
      rev: json.routeRev,
      owner: typeof json.authorId === 'string' ? json.authorId : undefined,
    };
  if (item.type === 'note' && typeof json.replyTo === 'string' && json.replyTo)
    return {
      id: json.replyTo,
      type: 'note',
      owner: typeof json.to === 'string' ? json.to : undefined,
    };
}

type RouteBookRejection =
  'route book item removed' | 'route book item rejected' | 'route book item unavailable';

/** 活动结算展示这局持久化的拒绝原因，不把本机成绩当作整局丢失。 */
export function routeBookGradeRejectionText(reason: string | undefined) {
  if (reason === 'route book item removed') return '关联的路书或回执已清理，本局成绩保留在本机。';
  if (reason === 'route book item rejected')
    return '关联的路书或回执未获确认，本局成绩保留在本机。';
  if (reason === 'route book item unavailable')
    return '云端无法核对关联的路书或回执，本局成绩保留在本机。';
}

/** 真正仍可等作品的局继续待传；终局由服务端判定，兼容已保存但丢回执的记录。 */
async function routeBookGradeState(
  repo: Repo,
  row: OutboxRec,
  removedMembers: ReadonlySet<string>,
): Promise<'ready' | 'waiting' | RouteBookRejection> {
  const local = await repo.getFamilyItem(row.clientId);
  const work = local?.memberId === row.memberId ? local : undefined;
  if (work?.remote?.deleted || (work?.deleted && !work.pending)) return 'route book item removed';
  if (work?.pending) return 'waiting';
  const draft = work
    ? undefined
    : (await repo.listRejectedFamilyItems(row.memberId)).find(
        ({ item }) => item.id === row.clientId,
      );
  const saved = work ?? draft?.item;
  const source = saved && itemSource(saved);
  if (source) {
    const origin = await repo.getFamilyItem(source.id);
    if (
      origin?.remote?.deleted ||
      (origin?.deleted && !origin.pending) ||
      (!origin && source.owner !== undefined && removedMembers.has(source.owner))
    )
      return 'route book item removed';
    if (origin?.deleted && origin.pending) return 'waiting';
  }
  if (work) return 'ready';
  if (!draft) return 'route book item unavailable';
  if (draft.reason === 'family item removed') return 'route book item removed';
  return 'route book item rejected';
}

/**
 * 只上传：队列里的练习记录（每批 20 条）和要上传状态的成员。练习中也可以调（只发请求、删已确认的队列项）。
 * 返回服务端说已删除的成员（本机已清掉）。
 */
export async function pushOutbox(
  repo: Repo,
  signal?: AbortSignal,
  onRejected?: (reasons: readonly string[]) => void,
): Promise<{ gone: string[]; confirmed?: boolean; retryAt?: number }> {
  const start = await repo.pullStart();
  try {
    return await pushGeneration(repo, start.generation, signal, onRejected);
  } catch (error) {
    if (
      !(error instanceof ApiError) ||
      error.status !== 409 ||
      error.code !== 'pull generation changed'
    )
      throw error;
    const next = error.body.generation;
    if (typeof next !== 'string' || !next || next === start.generation) throw error;
    signal?.throwIfAborted();
    // 同步先上传再下载。遇到快照回退，须先核对成员和墓碑，不能把待传误记为永久拒绝。
    await repo.restartPull(start, next);
    return { gone: [] };
  }
}

async function pushGeneration(
  repo: Repo,
  generation: string,
  signal?: AbortSignal,
  onRejected?: (reasons: readonly string[]) => void,
) {
  const held = await repo.membersHeldFromUpload();
  const gone = new Set<string>();
  let confirmed = false;
  // 离线连练时，先上传解锁课程，再上传用到这些键的挑战。
  const sortedQueue = (await repo.listOutbox())
    .filter((row) => !held.has(row.memberId))
    .sort(
      (a, b) =>
        Number(a.rec.startedAt) - Number(b.rec.startedAt) ||
        Number(a.rec.kind !== 'lesson') - Number(b.rec.kind !== 'lesson') ||
        Number(a.rec.refId === CHALLENGE_ID) - Number(b.rec.refId === CHALLENGE_ID),
    );
  // 先截取记录，再读并提交它们引用的家庭条目；同步期间完成的新局留到下一批。
  const items = (await repo.listPendingFamilyItems()).filter((item) => !held.has(item.memberId));
  // 先提交普通清理；离线创建又删除的卡包要先归档其题目版本。
  items.sort((a, b) => Number(b.deleted) - Number(a.deleted));
  const blocked = new Set<string>();
  /** 缺少回执、服务器拒绝或内容冲突时，依赖项都继续留在队列。 */
  const pushItems = async (itemsToSend: readonly FamilyItem[]) => {
    for (let i = 0; i < itemsToSend.length; i += BATCH) {
      const batch = itemsToSend.slice(i, i + BATCH);
      const r = await api<{ familyItems?: FamilyItemAck[] }>(
        'POST',
        '/api/sync',
        { familyItems: batch, generation },
        signal,
      );
      signal?.throwIfAborted();
      const replies = new Map((r.familyItems ?? []).map((ack) => [ack.id, ack]));
      for (const item of batch) {
        const reply = replies.get(item.id);
        if (
          !reply?.item ||
          reply.reason ||
          reply.item.deleted !== item.deleted ||
          JSON.stringify(reply.item.json) !== JSON.stringify(item.json)
        )
          blocked.add(item.id);
      }
      if (!r.familyItems?.length) continue;
      onRejected?.(r.familyItems.flatMap((ack) => (ack.reason ? [ack.reason] : [])));
      await repo.ackFamilyItems(r.familyItems);
      confirmed = true;
    }
  };
  const plain = ({
    pending: _pending,
    remote: _remote,
    syncBlock: _syncBlock,
    packBeforeDelete: _snapshot,
    ...item
  }: (typeof items)[number]) => item;
  const plainItems = items.filter((item) => !item.packBeforeDelete).map(plain);
  await pushItems(plainItems.filter((item) => !itemSource(item)));
  await pushItems(items.flatMap((item) => (item.packBeforeDelete ? [item.packBeforeDelete] : [])));
  await pushItems(
    items.filter((item) => item.packBeforeDelete && !blocked.has(item.id)).map(plain),
  );

  // 原件经确认后才交付回执。路书已经更新时，由服务端核对不可变的旧版本快照。
  const removedMembers = new Set(
    Object.entries((await repo.getMeta('memberDeletions')) ?? {})
      .filter(([, status]) => status === 'removed')
      .map(([id]) => id),
  );
  const dependent: FamilyItem[] = [];
  for (const item of plainItems) {
    const source = itemSource(item);
    if (!source) continue;
    const local = await repo.getFamilyItem(source.id);
    const sourceItem = local?.pending ? local.remote : local;
    const json = sourceItem?.json;
    const matchesSource =
      sourceItem &&
      !sourceItem.deleted &&
      sourceItem.familyId === item.familyId &&
      sourceItem.type === source.type;
    const rev = json && typeof json === 'object' && !Array.isArray(json) ? json.rev : undefined;
    const requestedRev = source.rev;
    const versionKnown = typeof rev === 'number' && typeof requestedRev === 'number';
    if (matchesSource && versionKnown && rev < requestedRev) continue;
    if (matchesSource && (requestedRev === undefined || versionKnown)) {
      dependent.push(item);
    } else {
      blocked.add(item.id);
      // 删除成员会一并清掉原件和拒稿。普通缺件仍可等下一轮下载。
      const sourceRemoved =
        sourceItem?.deleted ||
        (!local && source.owner !== undefined && removedMembers.has(source.owner));
      const sourceRejected =
        !sourceRemoved &&
        !sourceItem &&
        !local &&
        source.owner &&
        (await repo.hasRejectedFamilyItem(item.familyId, source.owner, source.id));
      if (!sourceItem && !sourceRemoved && !sourceRejected) continue;
      const reason = sourceRemoved
        ? 'family item removed'
        : sourceRejected
          ? 'family item source rejected'
          : 'family item source changed';
      await repo.ackFamilyItems([{ id: item.id, ver: item.ver, reason }]);
      onRejected?.([reason]);
      confirmed = true;
    }
  }
  await pushItems(dependent);

  const queue: typeof sortedQueue = [];
  const routeBookRejections = new Map<string, RouteBookRejection>();
  for (const row of sortedQueue) {
    const { clientId, rec } = row;
    if (rec.kind !== 'activity') {
      queue.push(row);
      continue;
    }
    // 墓碑或终局拒绝不再永久挡住成果和成员状态，也不能误丢服务端已收到的成绩。
    if (rec.refId === 'route-book') {
      const state = await routeBookGradeState(repo, row, removedMembers);
      if (state === 'waiting') continue;
      if (state !== 'ready') routeBookRejections.set(clientId, state);
    }
    const params = rec.params as { kind?: string; packId?: string } | undefined;
    if (
      (!blocked.has(clientId) || routeBookRejections.has(clientId)) &&
      !(
        rec.refId === 'cards' &&
        params?.kind === 'custom' &&
        params.packId &&
        blocked.has(params.packId)
      )
    )
      queue.push(row);
  }
  const delays = (await repo.getMeta('uploadRetryUntil')) ?? {};
  let retryAt: number | undefined;
  const grouped = new Map<string, typeof queue>();
  // 让同成员整批在同一个时点判断额度，避免到期恰好发生在分组中而越过前置课程。
  const now = Date.now();
  for (const row of queue) {
    const until = delays[row.memberId];
    if (until !== undefined && until > now) {
      retryAt = Math.min(retryAt ?? until, until);
      continue;
    }
    const group = grouped.get(row.memberId);
    if (group) group.push(row);
    else grouped.set(row.memberId, [row]);
  }
  // 在上传练习记录前先同步成员变式曝光证据，保证服务端授章与本机使用同一份提示曝光记录。
  const exposureMembers = await Promise.all(
    [...grouped.keys()].map(async (id) => {
      const variantExposure = await repo.getVariantExposure(id);
      return Object.keys(variantExposure).length > 0 ? { id, variantExposure } : null;
    }),
  );
  const preExposure = exposureMembers.filter((m): m is NonNullable<typeof m> => m !== null);
  if (preExposure.length) {
    await api('POST', '/api/sync', { members: preExposure, generation }, signal);
    signal?.throwIfAborted();
  }
  // 每轮各发送一批，再回到有积压的成员。单个请求慢时也避免其他成员排在整段积压之后。
  for (let i = 0; grouped.size; i += BATCH) {
    for (const [id, rows] of grouped) {
      const batch = rows.slice(i, i + BATCH);
      if (i + BATCH >= rows.length) grouped.delete(id);
      const r = await api<{
        accepted: { memberId?: string; clientId: string; ver: number; suspicious?: boolean }[];
        dropped: { memberId?: string; clientId: string; reason: string; retryable?: boolean }[];
        gone: string[];
      }>('POST', '/api/sync', { records: batch.map((o) => o.rec), generation }, signal).catch(
        (e) => {
          // 此成员限额独立，下次按服务端时间再试，其他成员继续提交。
          if (e instanceof ApiError && e.status === 429) {
            const wait = e.body.retryAfterMs;
            const until =
              Date.now() +
              (typeof wait === 'number' && Number.isFinite(wait) ? Math.max(1000, wait) : 60000);
            retryAt = Math.min(retryAt ?? until, until);
            signal?.throwIfAborted();
            return repo.deferMemberUpload(id, until).then(() => null);
          }
          throw e;
        },
      );
      if (!r) {
        grouped.delete(id);
        continue;
      }
      signal?.throwIfAborted();
      // 时钟超前或超出挑战重放上限的记录保留到下次同步。
      const verOf = new Map(batch.map((o) => [o.clientId, o.ver]));
      // 回执只对应本批已发的成员和数据版本，保留上传过程中生成的新任务。
      const belongsToBatch = (ack: { memberId?: string; clientId: string }) =>
        (ack.memberId === undefined || ack.memberId === id) && verOf.has(ack.clientId);
      const accepted = r.accepted.filter(
        (ack) => belongsToBatch(ack) && ack.ver >= verOf.get(ack.clientId)!,
      );
      const rejections = await repo.ackOutbox([
        ...accepted.map((ack) => ({ ...ack, memberId: id, ver: verOf.get(ack.clientId)! })),
        ...r.dropped
          .filter((d) => !d.retryable && belongsToBatch(d))
          .map((d) => ({
            memberId: id,
            clientId: d.clientId,
            ver: verOf.get(d.clientId)!,
            reason:
              d.reason === 'bad activity evidence'
                ? (routeBookRejections.get(d.clientId) ?? d.reason)
                : d.reason,
          })),
      ]);
      signal?.throwIfAborted();
      if (rejections.length || accepted.some((ack) => ack.suspicious)) {
        confirmed = true;
        if (rejections.length) onRejected?.(rejections);
      }
      for (const removed of r.gone) {
        gone.add(removed);
        grouped.delete(removed);
      }
    }
  }
  signal?.throwIfAborted();
  const profiles = (await repo.listDirtyMembers()).filter((row) => !held.has(row.profile.id));
  if (profiles.length) {
    const members = profiles.map(({ profile: p, fittingOrders }) => {
      // 原协议只收到已确认的拥有标记，旧服务不会把新订单拆开扣币。
      const ordered = new Set(
        fittingOrders.flatMap((order) => order.items.map((id) => `own:${id}`)),
      );
      const badges = Object.fromEntries(
        Object.entries(p.badges ?? {}).filter(([id]) => !ordered.has(id)),
      );
      return {
        id: p.id,
        games: p.games ?? {},
        badges,
        ...(fittingOrders.length && { fittingOrders }),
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
      };
    });
    const r = await api<{ gone: string[]; members?: MemberStateAck[] }>(
      'POST',
      '/api/sync',
      { members, generation },
      signal,
    );
    if (r.members?.length) {
      await repo.confirmMemberState(profiles, r.members);
      confirmed = true;
    }
    for (const id of r.gone) gone.add(id);
  }
  for (const id of gone) await repo.dropProfile(id);
  return { gone: [...gone], confirmed, retryAt };
}

/**
 * 下载增量写进本家庭的库，调用方先上传队列并刷新上传状态。
 * 返回别的设备上新练完的记录条数（按成员），第一次下载不算。空增量只推进游标。
 */
export function pullFamily(
  repo: Repo,
  signal?: AbortSignal,
): Promise<Record<string, number> | undefined>;
export function pullFamily(
  repo: Repo,
  signal: AbortSignal,
  canApply: () => boolean,
  pageBudget?: number,
): Promise<Record<string, number> | undefined | typeof PULL_DEFERRED>;
export async function pullFamily(
  repo: Repo,
  signal?: AbortSignal,
  canApply?: () => boolean,
  pageBudget?: number,
): Promise<Record<string, number> | undefined | typeof PULL_DEFERRED> {
  let catchup = false;
  let staleAttempts = 0;
  let fresh: Record<string, number> | undefined;
  while (true) {
    signal?.throwIfAborted();
    if (canApply && !canApply()) return PULL_DEFERRED;
    const { base, checkpoint, generation } = await repo.pullStart();
    const reconciliation =
      checkpoint?.targets ?? (catchup ? {} : await repo.reconciliationTargets());
    const since = checkpoint?.since ?? (Object.keys(reconciliation).length ? 0 : base);
    const after = checkpoint?.next ?? null;
    const epoch =
      since || generation !== 'base' ? `&generation=${encodeURIComponent(generation)}` : '';
    const path = `/api/pull?since=${since}&paged=1${epoch}${after ? `&after=${encodeURIComponent(after)}` : ''}`;
    // 下载持续取得进展时，每页都有独立的网络和落盘预算。
    const pageSignal =
      pageBudget === undefined
        ? signal
        : AbortSignal.any([...(signal ? [signal] : []), AbortSignal.timeout(pageBudget)]);
    const restart = async (next: unknown) => {
      pageSignal?.throwIfAborted();
      if (typeof next !== 'string' || !next || next === generation || staleAttempts++ >= 4)
        throw new ApiError(502, 'bad pull page');
      await repo.restartPull({ base, generation }, next);
      catchup = false;
      fresh = undefined;
    };
    let result: PullResult & { page?: PullPageMeta };
    try {
      result = await api('GET', path, undefined, pageSignal);
    } catch (error) {
      if (
        error instanceof ApiError &&
        error.status === 409 &&
        error.code === 'pull generation changed'
      ) {
        if (canApply && !canApply()) return PULL_DEFERRED;
        await restart(error.body.generation);
        continue;
      }
      if (!checkpoint || !(error instanceof ApiError) || error.code !== 'pull page expired')
        throw error;
      if (staleAttempts++ >= 4) throw error;
      if (canApply && !canApply()) return PULL_DEFERRED;
      await repo.discardPullCheckpoint(checkpoint);
      continue;
    }
    // 每页都重新检查练习和家庭权限，页面没落盘时也不会推进下一页。
    pageSignal?.throwIfAborted();
    if (canApply && !canApply()) return PULL_DEFERRED;
    if ((result.generation ?? 'base') !== generation) {
      // 全量对账第一请求（since=0）也可能跨越恢复或切回旧服务。
      await restart(result.generation ?? 'base');
      continue;
    }
    if (result.page === undefined) {
      // 旧服务只在首请求使用无分页响应，从中途退回时先重置再完整请求。
      if (checkpoint) {
        if (staleAttempts++ >= 4) throw new ApiError(502, 'bad pull page');
        await repo.discardPullCheckpoint(checkpoint);
        continue;
      }
      let committed = false;
      const records = await repo.applyPull(result, reconciliation, pageSignal, (accepted) => {
        committed = accepted;
      });
      if (!committed) return PULL_DEFERRED;
      return records && !base ? {} : records;
    }
    const page = result.page;
    if (
      !page ||
      page.from !== after ||
      (page.next !== null &&
        (typeof page.next !== 'string' || !page.next || page.next === after)) ||
      !Number.isSafeInteger(result.cursor) ||
      result.cursor < since ||
      !Number.isSafeInteger(page.head) ||
      page.head < result.cursor
    )
      throw new ApiError(502, 'bad pull page');
    const applied = await repo.applyPullPage(
      result,
      { base, since, page, generation },
      reconciliation,
      pageSignal,
    );
    if (!applied.accepted) {
      // 另一标签可能刚处理同一页，从共享数据库重新读取其检查点。
      if (staleAttempts++ >= 4) return PULL_DEFERRED;
      continue;
    }
    staleAttempts = 0;
    if (page.next) continue;
    if (applied.fresh) {
      fresh ??= {};
      if (base)
        for (const [id, count] of Object.entries(applied.fresh))
          fresh[id] = (fresh[id] ?? 0) + count;
    }
    if (catchup || page.head <= result.cursor) return fresh;
    // 读取分页期间已出现的写入和删除，最多立即补拉一个水位。
    catchup = true;
  }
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
    keyStatsReset: _keyStatsReset,
    keyStatsBase: _keyStatsBase,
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
