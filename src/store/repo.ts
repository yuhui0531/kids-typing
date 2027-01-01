// 本地家庭档案、练习进度与待同步记录的事务。by AI.Coding
import { normalizeProfileWear, readExport, writeSnapshot, type ExportData } from './snapshot';
import { backgroundSnapshot } from './snapshot-client';
import {
  HISTORY_STORES,
  historyIsReady,
  PracticeHistory,
  removeHistory,
  removeMemberHistory,
  replaceHistory,
  replaceHistoryBatch,
} from './history';
export { SNAPSHOT_KEEP, type ExportData } from './snapshot';
import { COLLECTIONS, FAMILY_ITEM_RULES } from '../activities/index';
import { readNote } from '../activities/notes/logic';
import { mergeVariantExposureMaps } from '../content/island-badges';
import {
  readStashedList,
  removeStashedDraft,
  upsertStashedDraft,
  type ActivityStashMap,
} from '../engine/stash';
import type { ActivityRun, FamilyItem, Json, VariantExposure } from '../activities/types';
import { paramsEqual } from '../engine/restart';
import { ymd } from '../engine/time';
import type { IDBPObjectStore, IDBPTransaction } from 'idb';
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
import { uploadShape } from './family';
import { canCopyRejectedFamilyItem } from './family-item-recovery';
import {
  withoutPullMembers,
  type PullCheckpoint,
  type PullPageRequest,
  type PullResult,
} from './pull-protocol';
import {
  DB_NAME,
  DEFERRED_RECONCILE,
  projectCoinRecord,
  type CoinRow,
  type FittingOrder,
  type FittingOrderReceipt,
  type FittingOrderSummary,
} from './db';
import type {
  DB,
  Schema,
  Meta,
  CachedBoard,
  Snapshot,
  LocalFamilyItem,
  OutboxRec,
  Profile,
  ProgressRec,
  RainDraft,
  SessionRec,
  KeyStatRec,
} from './db';
import { CHALLENGE_ID, LESSONS } from '../content/lessons';
import { lessonStars } from '../engine/scoring';
import { imeDrillLessonId, isIme } from '../engine/metrics';
import {
  coinsFor,
  isGamificationPass,
  normalizeWear,
  ownsShopItem,
  SHOP,
  shopItemAvailable,
  type Wear,
} from '../engine/combo';
import { coralCorrect, CORAL_PASS } from '../engine/coral';
import {
  POSTCARD,
  sameMailDraftVersion,
  type MailDraft,
  type MailDraftVersion,
} from '../engine/postcard';
import { SHOWCASE_LIMIT } from '../engine/member-appearance';
import {
  isKeycapCode,
  keycapBadge,
  keycapItem,
  normalizeKeycaps,
  type KeycapId,
} from '../engine/individual-keycaps';
import {
  isIslandStyle,
  missingThemes,
  themeItems,
  themePrices,
  themeSlots,
  type IslandStyle,
} from '../engine/island-style';

/** A checkpoint carries every observation so a failed write can be replayed without losing keys. */
export interface PracticeWrite {
  session: SessionRec;
  observations: readonly KeyObservation[];
  /** 中文观测用于同步计分，沿用原样，不更新逐键熟练度。 */
  trackKeys?: boolean;
  lesson?: { ref: LessonRef; attempt: Attempt } | { rescueFor: string };
  badgeIds?: string[];
  draftKey?: string;
  mailEvidence?: import('../engine/postcard').MailEvidence;
  mailDelivery?: MailDraft;
  game?: { mode: string; level: number; score: number };
}

export type MemberStateAck = Pick<
  Profile,
  | 'id'
  | 'memberVersion'
  | 'badges'
  | 'wearAt'
  | 'islandStyle'
  | 'islandStyleAt'
  | 'wish'
  | 'wishAt'
  | 'errands'
  | 'errandsAt'
  | 'showcase'
  | 'showcaseAt'
  | 'readingModeAt'
  | 'variantExposure'
> & {
  settings: Pick<Profile['settings'], 'wear' | 'readingMode' | 'individualKeycaps'>;
  fittingOrders?: FittingOrderReceipt[];
};

export interface FamilyItemAck {
  id: string;
  ver: number;
  item?: FamilyItem;
  reason?: string;
}

export type RunSyncInfo =
  | { status: 'pending' | 'synced'; suspicious?: true; lessonCleared?: true }
  | { status: 'rejected'; reason: string; lessonCleared?: true };

/** 只提交在试衣间改过的单件。null 表示摘下，未提及的部位沿用最新档案。 */
export interface FittingChanges {
  wear: Partial<Record<keyof Wear, string | null>>;
  purchase: readonly string[];
  clearKeycaps?: boolean;
}

/** 在等待数据库期间，确认清单和孩子刚选中的部位都不能被界面继续改写。 */
function fittingPicks(fitting: FittingChanges) {
  if (
    !fitting.wear ||
    typeof fitting.wear !== 'object' ||
    Array.isArray(fitting.wear) ||
    !Array.isArray(fitting.purchase)
  )
    throw new Error('装扮清单无效，请重新选择');
  const picks = Object.entries(fitting.wear).map(([slot, id]) => {
    const item = SHOP.find((it) => it.slot === slot && (id === null || it.id === id));
    if (!item) throw new Error('装扮部位无效，请重新选择');
    return { slot: item.slot, item: id === null ? null : item };
  });
  return { picks, purchase: [...fitting.purchase], clearKeycaps: fitting.clearKeycaps === true };
}

/** 在新版视图中预留待确认的贝壳币，公共档案只持久化已确认的拥有标记。 */
function projectFitting(profile: Profile, pending: readonly FittingOrder[]): Profile {
  if (!pending.length) return profile;
  const view = { ...profile, badges: { ...profile.badges }, settings: { ...profile.settings } };
  for (const order of pending) {
    for (const item of order.items) view.badges[`own:${item}`] ??= order.at;
    if (order.wearAt !== undefined && order.wearAt > (view.wearAt ?? 0)) {
      view.settings.wear = order.wear;
      view.wearAt = order.wearAt;
    }
    if (order.islandStyleAt !== undefined && order.islandStyleAt > (view.islandStyleAt ?? 0)) {
      view.islandStyle = order.islandStyle;
      view.islandStyleAt = order.islandStyleAt;
    }
  }
  return view;
}

/** 从与档案相同的事务中读取待确认装扮，避免不同标签页共享乐观拥有标记。 */
async function pendingFitting(meta: Pick<MetaStore, 'get'>, id: string) {
  return (await meta.get(`fitting-orders:${id}`)) as Meta[`fitting-orders:${string}`];
}

export class MissingProfileError extends Error {
  constructor() {
    super('这个档案已经移除，请重新选择档案');
  }
}

/** 已发出的删档仍需向家庭核对，当前局不能进入交付队列。 */
export class PendingMemberDeletionError extends Error {
  constructor() {
    super('档案删除结果待确认，这次练习未保存');
  }
}

class HistoryProjectionQuotaError extends Error {
  constructor(readonly cause: Error) {
    super(cause.message, { cause });
  }
}

const pendingPracticePrefix = 'pending-practice:';
const pendingPracticeKey = (profileId: string, clientId: string) =>
  `${pendingPracticePrefix}${profileId}:${clientId}` as const;

function sameActivityEvidence(saved: SessionRec, submitted: SessionRec) {
  return (
    saved.profileId === submitted.profileId &&
    saved.refId === submitted.refId &&
    saved.startedAt === submitted.startedAt &&
    saved.durationMs === submitted.durationMs &&
    saved.activity?.activityVer === submitted.activity?.activityVer &&
    saved.activity?.seed === submitted.activity?.seed &&
    paramsEqual(saved.activity?.params, submitted.activity?.params) &&
    paramsEqual(saved.activity?.payload, submitted.activity?.payload)
  );
}

export class EarlierActivitySubmission extends Error {
  constructor(readonly draft: ActivityRun) {
    super('已有这局较早的交付记录');
  }
}

export class MailDraftConflict extends Error {
  constructor() {
    super('邮袋已在另一个窗口更新');
  }
}

function canDeliverMail(current: MailDraft | undefined, delivery: MailDraft) {
  if (!current) return delivery.revision === undefined && delivery.savedAt === undefined;
  return current.step === 'seal' && sameMailDraftVersion(current, delivery);
}

const FAMILY_STORES = [
  'meta',
  'profiles',
  'sessions',
  'progress',
  'keyStats',
  'outbox',
  'familyItems',
  'coinRecords',
  ...HISTORY_STORES,
] as const;
type StoreNames = (typeof FAMILY_STORES)[number][];
type MetaStore = IDBPObjectStore<Schema, StoreNames, 'meta', 'readwrite'>;
type CoinStore = IDBPObjectStore<Schema, StoreNames, 'coinRecords', 'readwrite'>;

type DirtyMember = { profile: Profile; revision: string; fittingOrders: FittingOrder[] };

/** 成员锁挂在当前家庭库。写入前与业务数据共用事务，不能先读后开写事务。 */
async function memberDeletions(meta: MetaStore) {
  return ((await meta.get('memberDeletions')) as Meta['memberDeletions']) ?? {};
}

/** 保护期内允许稍后重试；只有已确认删除的档案才让旧窗口放弃待写记录。 */
async function checkWritable(meta: MetaStore, id: string) {
  const guard = (await memberDeletions(meta))[id];
  if (guard === 'removed') throw new MissingProfileError();
  if (guard?.pending) throw new PendingMemberDeletionError();
  if (guard && guard.until > Date.now()) throw new Error('家长正在处理这个档案，请稍后重试');
}

/** 档案和写入许可并行读取，正常练习、换装等不额外等待其他窗口。 */
async function writableProfile(tx: IDBPTransaction<Schema, StoreNames, 'readwrite'>, id: string) {
  const [profile] = await Promise.all([
    tx.objectStore('profiles').get(id),
    checkWritable(tx.objectStore('meta'), id),
  ]);
  if (!profile) throw new MissingProfileError();
  return profile;
}

/** 成员草稿键统一为“类型:成员 ID[:活动 ID]”。 */
function draftOwner(key: string) {
  return /^(?:postcard|rain|activity|activity-stash|creative-drafts|variant-exposure|posture-tip):([^:]+)/.exec(
    key,
  )?.[1];
}

/** 旧草稿可能混有暂停以后才收到的按键。 */
function rainEventsAtPause(draft: RainDraft) {
  return draft.evidence.events.filter(([at]) => at <= draft.elapsed);
}

/** 兼容只有速度、准确率的旧周榜，其余榜单也可能单独包含成员。 */
function boardMembers(data: CachedBoard): Set<string> {
  const ids = new Set<string>();
  for (const rows of Object.values(data)) {
    if (Array.isArray(rows)) for (const row of rows) ids.add(row.memberId);
  }
  return ids;
}

/** 每份快照保留当时的其他成员和成绩，不用今天的进度覆盖历史备份。 */
function withoutMember(snapshots: Snapshot[], id: string): Snapshot[] {
  return snapshots.flatMap((snapshot) => {
    try {
      const data: ExportData = JSON.parse(snapshot.json);
      data.profiles = data.profiles.filter((p) => p.id !== id);
      data.progress = data.progress.filter((p) => p.profileId !== id);
      data.sessions = data.sessions.filter((s) => s.profileId !== id);
      data.keyStats = data.keyStats.filter((k) => k.profileId !== id);
      return [{ ...snapshot, json: JSON.stringify(data) }];
    } catch {
      // 损坏的自动快照无法安全分离成员，仅淘汰该份，继续处理其他备份。
      return [];
    }
  });
}

/** 老版本只存成员 ID，第一次确认时也能识别这批待上传状态。 */
function dirtyRevisions(value: Meta['dirtyMembers']): Record<string, string> {
  return Array.isArray(value)
    ? Object.fromEntries(value.map((id) => [id, 'legacy']))
    : (value ?? {});
}

async function markMember(meta: MetaStore, id: string) {
  const dirty = dirtyRevisions((await meta.get('dirtyMembers')) as Meta['dirtyMembers']);
  await meta.put({ ...dirty, [id]: crypto.randomUUID() }, 'dirtyMembers');
}

/** 复用现有计分索引，按练习种类和可选项目取记录。 */
function scoreRange(profileId: string, kind: SessionRec['kind'], refId?: string) {
  const prefix = refId === undefined ? [profileId, kind] : [profileId, kind, refId];
  return IDBKeyRange.bound(prefix, [...prefix, []]);
}

/** 同一写事务更新轻量记录和缓存版本，跨标签页也能识别余额变化。 */
async function updateCoinRecord(
  store: CoinStore,
  meta: MetaStore,
  session: SessionRec,
  id: number,
) {
  const next = projectCoinRecord(session, id);
  const previous = await store.get(id);
  if (JSON.stringify(previous) === JSON.stringify(next)) return;
  if (next) await store.put(next);
  else await store.delete(id);
  await meta.put(crypto.randomUUID(), `coin-revision:${session.profileId}`);
  if (previous && previous.profileId !== session.profileId)
    await meta.put(crypto.randomUUID(), `coin-revision:${previous.profileId}`);
}

/** 同 ID 的墓碑优先，乱序返回的旧快照不能覆盖已经见过的版本。 */
function newerFamilyItem(a?: FamilyItem, b?: FamilyItem): FamilyItem | undefined {
  if (!a || !b) return a ?? b;
  if (a.deleted !== b.deleted) return a.deleted ? a : b;
  return a.ver > b.ver || (a.ver === b.ver && a.updatedAt > b.updatedAt) ? a : b;
}

/** 服务端返回同 ID 的旧副本或墓碑时，比较内容以免把本机原文当成已确认。 */
function sameFamilyContent(a: FamilyItem, b: FamilyItem) {
  return a.deleted === b.deleted && JSON.stringify(a.json) === JSON.stringify(b.json);
}

/** 草稿和队列确认共用事务；保留拒绝版本的完整内容。 */
async function retainRejectedItem(meta: MetaStore, local: LocalFamilyItem, reason: string) {
  const {
    pending: _pending,
    remote: _remote,
    syncBlock: _block,
    packBeforeDelete: _snapshot,
    ...item
  } = local;
  const key = `family-item-rejections:${item.memberId}` as const;
  const saved = ((await meta.get(key)) as Meta[typeof key]) ?? [];
  const prior = saved.findIndex((copy) => copy.item.id === item.id && copy.item.ver === item.ver);
  if (prior !== -1 && !saved[prior]?.resolved) return;
  if (prior !== -1) saved.splice(prior, 1);
  await meta.put([{ item, reason }, ...saved], key);
}

/** 新协议比较单调序号；旧协议仅拦截明确早于已确认时间的资料。 */
function olderMember(
  local: Profile | undefined,
  remote: Pick<Profile, 'memberVersion' | 'editedAt'>,
) {
  if (!local) return false;
  if (local.memberVersion !== undefined) return (remote.memberVersion ?? 0) < local.memberVersion;
  if (remote.memberVersion !== undefined || remote.editedAt === undefined) return false;
  const editedAt = local.memberServerEditedAt ?? local.editedAt;
  return editedAt !== undefined && remote.editedAt < editedAt;
}

/** 解码本机上传队列中的旧版按键格式，继续使用既有逐键统计算法。 */
function queuedObservations(row: OutboxRec): KeyObservation[] {
  if (!Array.isArray(row.rec.obs)) return [];
  return row.rec.obs.flatMap((raw: unknown) => {
    if (!Array.isArray(raw) || typeof raw[0] !== 'string') return [];
    const [key, err, ms, rawConfusions] = raw;
    const confusions = Array.isArray(rawConfusions)
      ? rawConfusions.filter((c): c is string => typeof c === 'string')
      : [];
    return [{ key, err: err === 1, ...(typeof ms === 'number' && { ms }), confusions }];
  });
}

/** 全量对账替换权威状态后，只重放该成员仍未确认的本机进度和观察。 */
async function replayPendingLearning(
  tx: IDBPTransaction<Schema, typeof FAMILY_STORES, 'readwrite'>,
  row: OutboxRec,
  session: SessionRec,
) {
  const { profileId, kind, refId, complete, accuracy, wpm, startedAt, durationMs } = session;
  const progress = tx.objectStore('progress');
  const course = LESSONS.find((lesson) => lesson.id === (imeDrillLessonId(refId) ?? refId));
  const at = startedAt + durationMs;
  if (complete && course) {
    const previous = await progress.get([profileId, course.id]);
    const lesson = row.learning?.lesson;
    // 旧队列没有本机结算字段，沿用当时课次和加练规则。
    if (kind === 'lesson') {
      const attempt =
        lesson && 'attempt' in lesson
          ? lesson.attempt
          : { stars: lessonStars(course, session), accuracy, wpm };
      const { next } = applyAttempt(course, previous, attempt, at);
      await progress.put({ ...next, profileId, lessonId: course.id });
    } else if (
      kind === 'drill' &&
      !session.coral &&
      (!row.learning || (lesson && 'rescueFor' in lesson))
    ) {
      await progress.put({ ...applyRescueDone(previous, at), profileId, lessonId: course.id });
    }
  }
  if (!(row.learning?.trackKeys ?? !isIme(session))) return;
  const observations = queuedObservations(row);
  const statStore = tx.objectStore('keyStats');
  const stats: Record<string, KeyStat> = {};
  for (const key of new Set(observations.map((o) => o.key))) {
    const previous = await statStore.get([profileId, key]);
    if (previous) stats[key] = previous;
  }
  for (const [key, stat] of Object.entries(applyObservations(stats, observations, Date.now())))
    await statStore.put({ ...stat, profileId, key });
}

/** 连击分可以破纪录，同时保留以前到过的最高关数。 */
function gameBests(a: { level: number; score: number }, b?: { level: number; score: number }) {
  return { level: Math.max(a.level, b?.level ?? 0), score: Math.max(a.score, b?.score ?? 0) };
}

function mergeErrands(
  local: Profile | undefined,
  remote: Profile,
): { errands?: Profile['errands']; errandsAt?: number } {
  if (
    local?.errands === undefined &&
    remote.errands === undefined &&
    local?.errandsAt === undefined &&
    remote.errandsAt === undefined
  ) {
    return {};
  }
  const localDone = local?.errands?.done ?? {};
  const remoteDone = remote.errands?.done ?? {};
  const done: Record<string, number> = { ...localDone, ...remoteDone };
  for (const [k, t] of Object.entries(localDone)) {
    done[k] = Object.hasOwn(done, k) ? Math.min(t, done[k]!) : t;
  }
  const localNewer = (local?.errandsAt ?? 0) > (remote.errandsAt ?? 0);
  const dismissedDay = localNewer ? local?.errands?.dismissedDay : remote.errands?.dismissedDay;
  const maxAt = Math.max(local?.errandsAt ?? 0, remote.errandsAt ?? 0);
  const errands: NonNullable<Profile['errands']> = {
    ...(Object.keys(done).length > 0 && { done }),
    ...(dismissedDay && Object.keys(dismissedDay).length > 0 && { dismissedDay }),
  };
  return {
    ...(Object.keys(errands).length > 0 && { errands }),
    ...((local?.errandsAt !== undefined || remote.errandsAt !== undefined) && {
      errandsAt: maxAt,
    }),
  };
}

/** 拉取与家长编辑共用合并规则，保留尚未上传的成绩、勋章和设置。 */
function mergeMember(local: Profile | undefined, remote: Profile): Profile {
  if (local && olderMember(local, remote)) return local;
  const games = { ...local?.games, ...remote.games };
  for (const [k, g] of Object.entries(local?.games ?? {})) games[k] = gameBests(g, games[k]);
  const badges = { ...local?.badges, ...remote.badges };
  for (const [k, t] of Object.entries(local?.badges ?? {}))
    badges[k] = Object.hasOwn(badges, k) ? Math.min(t, badges[k]!) : t;
  const localSound = local && (local.soundAt ?? 0) > (remote.soundAt ?? 0);
  const localWish = local && (local.wishAt ?? 0) > (remote.wishAt ?? 0);
  const localWear = local && (local.wearAt ?? 0) > (remote.wearAt ?? 0);
  const localStyle =
    local?.islandStyle !== undefined &&
    (remote.islandStyle === undefined || (local.islandStyleAt ?? 0) > (remote.islandStyleAt ?? 0));
  const localShowcase = local && (local.showcaseAt ?? 0) > (remote.showcaseAt ?? 0);
  const localReadingMode =
    local &&
    ((local.readingModeAt ?? 0) > (remote.readingModeAt ?? 0) ||
      (local.settings.readingMode !== undefined &&
        remote.settings.readingMode === undefined &&
        remote.readingModeAt === undefined));
  const mergedErrands = mergeErrands(local, remote);
  const individualKeycaps = normalizeKeycaps(remote.settings.individualKeycaps);
  for (const [code, state] of Object.entries(normalizeKeycaps(local?.settings.individualKeycaps))) {
    if (state.at > (individualKeycaps[code]?.at ?? 0)) individualKeycaps[code] = state;
  }
  const memberServerEditedAt = remote.editedAt ?? local?.memberServerEditedAt;
  const base: Profile = {
    ...remote,
    ...(memberServerEditedAt !== undefined && { memberServerEditedAt }),
    games,
    badges,
    settings: {
      ...remote.settings,
      ...(localSound && { sound: local.settings.sound }),
      ...(localWear && { wear: local.settings.wear }),
      ...(Object.keys(individualKeycaps).length && { individualKeycaps }),
      ...(localReadingMode &&
        local.settings.readingMode !== undefined && { readingMode: local.settings.readingMode }),
    },
    ...(localSound && { soundAt: local.soundAt }),
    ...(localWear && { wearAt: local.wearAt }),
    ...(localStyle && { islandStyle: local.islandStyle, islandStyleAt: local.islandStyleAt }),
    ...(localWish && { wish: local.wish, wishAt: local.wishAt }),
    ...(localReadingMode &&
      local.readingModeAt !== undefined && { readingModeAt: local.readingModeAt }),
    ...(localShowcase && {
      showcase: local.showcase,
      showcaseAt: local.showcaseAt,
    }),
  };
  if (mergedErrands.errands !== undefined) base.errands = mergedErrands.errands;
  else delete base.errands;
  if (mergedErrands.errandsAt !== undefined) base.errandsAt = mergedErrands.errandsAt;
  else delete base.errandsAt;
  return normalizeProfileWear(base);
}

export class Repo {
  private history: PracticeHistory;

  constructor(readonly db: DB) {
    this.history = new PracticeHistory(db);
  }

  // ---- 档案 ----
  /** 读取公共档案与新版订单的试装视图。 */
  async listProfiles(): Promise<Profile[]> {
    return (await this.profileRoster()).profiles;
  }

  /** 一次读取档案名单与完整同步时间，多标签不会把两版数据拼成空名单。 */
  async profileRoster() {
    const tx = this.db.transaction(['profiles', 'meta']);
    const meta = tx.objectStore('meta');
    const [profiles, lastSyncAt] = await Promise.all([
      tx.objectStore('profiles').getAll(),
      meta.get('lastSyncAt') as Promise<Meta['lastSyncAt']>,
    ]);
    const views = await Promise.all(
      profiles.map(async (profile) => {
        const orders = await pendingFitting(meta, profile.id);
        return normalizeProfileWear(projectFitting(profile, orders?.pending ?? []));
      }),
    );
    await tx.done;
    return { profiles: views, lastSyncAt };
  }

  async updateProfile(p: Profile): Promise<void> {
    const tx = this.db.transaction(['profiles', 'meta'], 'readwrite');
    await checkWritable(tx.objectStore('meta'), p.id);
    await tx.objectStore('profiles').put(normalizeProfileWear(p));
    await tx.done;
  }

  /** 家长区的 PATCH 只更新服务端档案字段，本机进度仍按拉取规则合并。 */
  async mergeProfile(remote: Profile) {
    const tx = this.db.transaction(['profiles', 'meta'], 'readwrite');
    const store = tx.objectStore('profiles');
    const local = await store.get(remote.id);
    const merged = local && mergeMember(local, remote);
    if (merged) {
      await checkWritable(tx.objectStore('meta'), remote.id);
      await store.put(merged);
    }
    await tx.done;
    return merged;
  }

  /** 依赖练习记录校验的成员状态，在该成员的待上传记录清空后再发送。 */
  async listDirtyMembers() {
    const tx = this.db.transaction(['meta', 'outbox', 'profiles']);
    const meta = tx.objectStore('meta');
    const dirty = dirtyRevisions((await meta.get('dirtyMembers')) as Meta['dirtyMembers']);
    const pending = new Set((await tx.objectStore('outbox').getAll()).map((o) => o.memberId));
    const profiles = tx.objectStore('profiles');
    const ready: DirtyMember[] = [];
    for (const profile of await profiles.getAll()) {
      const { id } = profile;
      if (pending.has(id)) continue;
      const fittingOrders = (await pendingFitting(meta, id))?.pending ?? [];
      // 旧标签可确认普通成员偏好，订单依然由独立待办保留。
      const revision = dirty[id] ?? fittingOrders.at(-1)?.id;
      if (!revision) continue;
      const exp = (await meta.get(`variant-exposure:${id}`)) as
        Record<string, VariantExposure> | undefined;
      ready.push({
        profile: {
          ...normalizeProfileWear(projectFitting(profile, fittingOrders)),
          ...(exp && Object.keys(exp).length > 0 && { variantExposure: exp }),
        },
        revision,
        fittingOrders,
      });
    }
    await tx.done;
    return ready;
  }

  /** 确认本次提交的衣橱和珊瑚，上传期间新增的本机操作继续排队。 */
  async confirmMemberState(
    submitted: readonly DirtyMember[],
    confirmed: readonly MemberStateAck[],
  ) {
    const tx = this.db.transaction(['profiles', 'meta'], 'readwrite');
    const profiles = tx.objectStore('profiles');
    const meta = tx.objectStore('meta');
    const dirty = dirtyRevisions((await meta.get('dirtyMembers')) as Meta['dirtyMembers']);
    for (const remote of confirmed) {
      const entry = submitted.find(({ profile }) => profile.id === remote.id);
      const stored = await profiles.get(remote.id);
      if (!entry || !stored || olderMember(stored, remote)) continue;
      const { profile: sent, revision } = entry;
      const current = await pendingFitting(meta, remote.id);
      const sentOrderIds = new Set(entry.fittingOrders.map((order) => order.id));
      const activeOrders = current?.pending.filter((order) => sentOrderIds.has(order.id)) ?? [];
      if (dirty[remote.id] === undefined && !activeOrders.length) continue;
      const local = projectFitting(stored, activeOrders);
      // 旧服务会忽略新版确认单。保留本机待办，等服务升级后重传，不能按旧协议补扣。
      const receipts = new Map(
        (remote.fittingOrders ?? []).map((receipt) => [receipt.id, receipt]),
      );
      if (entry.fittingOrders.some((order) => !receipts.has(order.id))) continue;
      const deniedOrders = entry.fittingOrders.filter(
        (order) => receipts.get(order.id)?.status !== 'accepted',
      );
      // 同一请求中较晚的独立换装可能仍带着前一笔拒购配件。清掉拒购部位后重传有效选择。
      const wearAfterDenial =
        (local.wearAt ?? 0) > (remote.wearAt ?? 0) &&
        deniedOrders.some(
          (order) => order.wearAt !== undefined && (local.wearAt ?? 0) > order.wearAt,
        );
      const styleAfterDenial =
        (local.islandStyleAt ?? 0) > (remote.islandStyleAt ?? 0) &&
        deniedOrders.some(
          (order) =>
            order.islandStyleAt !== undefined && (local.islandStyleAt ?? 0) > order.islandStyleAt,
        );
      if (current && activeOrders.length) {
        const orderKey = `fitting-orders:${remote.id}` as const;
        // 只统计仍在队列的订单。迟到或重放的回执不会重复累计。
        const summary: FittingOrderSummary = current.summary ?? {
          accepted: 0,
          rejected: 0,
          spent: 0,
          reasons: {},
        };
        const settled = activeOrders.map(({ id }) => receipts.get(id)!);
        if (!current.summary && current.receipt) settled.unshift(current.receipt);
        for (const { status, spent } of settled) {
          if (status === 'accepted') {
            summary.accepted++;
            summary.spent += spent;
          } else {
            summary.rejected++;
            summary.reasons[status] = (summary.reasons[status] ?? 0) + 1;
          }
        }
        await meta.put(
          {
            pending: current.pending.filter((order) => !sentOrderIds.has(order.id)),
            receipt: settled.at(-1),
            summary,
          },
          orderKey,
        );
      }
      for (const [key, time] of Object.entries(sent.badges ?? {})) {
        if (
          (key.startsWith('own:') ||
            key.startsWith('coral:') ||
            COLLECTIONS.has(key.split(':')[0]!)) &&
          local.badges?.[key] === time &&
          !Object.hasOwn(remote.badges ?? {}, key)
        )
          delete local.badges[key];
      }
      for (const [key, at] of Object.entries(remote.badges ?? {})) {
        (local.badges ??= {})[key] = Math.min(local.badges[key] ?? at, at);
      }
      if (remote.settings.individualKeycaps !== undefined) {
        const keycaps = normalizeKeycaps(remote.settings.individualKeycaps);
        for (const [code, current] of Object.entries(
          normalizeKeycaps(local.settings.individualKeycaps),
        )) {
          const previous = sent.settings.individualKeycaps?.[code];
          const changed = current.at !== previous?.at || current.design !== previous.design;
          if (!changed || current.at <= (keycaps[code]?.at ?? 0)) continue;
          if (
            current.design &&
            !Object.hasOwn(local.badges ?? {}, keycapBadge(code, current.design))
          )
            continue;
          keycaps[code] = current;
        }
        local.settings.individualKeycaps = keycaps;
      }
      if (!wearAfterDenial && local.wearAt === sent.wearAt) {
        local.settings.wear = remote.settings.wear;
        local.wearAt = remote.wearAt;
      } else if (local.settings.wear) {
        // 等回执时可能搭配了另一件物品。只还原被拒的单件，不覆盖后续选择。
        const wear = normalizeWear(local.settings.wear);
        const previous = normalizeWear(remote.settings.wear);
        for (const slot of Object.keys(wear) as (keyof Wear)[]) {
          const id = wear[slot];
          if (!id || !ownsShopItem(id, sent.badges) || ownsShopItem(id, local.badges)) continue;
          if (previous[slot]) Object.assign(wear, { [slot]: previous[slot] });
          else delete wear[slot];
        }
        local.settings.wear = wear;
      }
      // 首次购买被拒时，服务端用时间 0 表示从未设置过。旧服务缺少此字段，继续等待同步。
      const styleConfirmed =
        Number.isSafeInteger(remote.islandStyleAt) && isIslandStyle(remote.islandStyle);
      if (styleConfirmed && !styleAfterDenial && local.islandStyleAt === sent.islandStyleAt) {
        if (remote.islandStyleAt === 0) {
          delete local.islandStyle;
          delete local.islandStyleAt;
        } else {
          local.islandStyle = remote.islandStyle;
          local.islandStyleAt = remote.islandStyleAt;
        }
      } else if (styleConfirmed && local.islandStyle) {
        // 回执迟到时只撤回被拒的主题。其间更换的部位、新购主题和新难度继续排队。
        for (const slot of themeSlots) {
          const index: number | undefined = local.islandStyle[slot];
          if (index === undefined) continue;
          const key = `own:theme-${index}`;
          if (sent.badges?.[key] === undefined || local.badges?.[key] !== undefined) continue;
          const previous = remote.islandStyleAt === 0 ? 0 : remote.islandStyle?.[slot];
          if (previous === undefined) delete local.islandStyle[slot];
          else local.islandStyle[slot] = previous;
        }
      }
      if (local.wishAt === sent.wishAt && remote.wishAt !== undefined) {
        local.wish = remote.wish;
        local.wishAt = remote.wishAt;
      }
      if (local.readingModeAt === sent.readingModeAt && remote.readingModeAt !== undefined) {
        if (
          remote.settings?.readingMode === 'visual' ||
          remote.settings?.readingMode === 'short' ||
          remote.settings?.readingMode === undefined
        ) {
          local.settings.readingMode = remote.settings?.readingMode;
        }
        local.readingModeAt = remote.readingModeAt;
      }
      if (
        local.showcaseAt === sent.showcaseAt &&
        (remote.showcase !== undefined || remote.showcaseAt !== undefined)
      ) {
        if (Array.isArray(remote.showcase)) {
          local.showcase = [
            ...new Set(
              remote.showcase.filter((x): x is string => typeof x === 'string' && x.length > 0),
            ),
          ].slice(0, SHOWCASE_LIMIT);
        }
        if (remote.showcaseAt !== undefined) local.showcaseAt = remote.showcaseAt;
      }
      if (remote.errands !== undefined || remote.errandsAt !== undefined) {
        const validDone = Object.fromEntries(
          Object.entries(remote.errands?.done ?? {}).filter(
            ([, v]) => typeof v === 'number' && Number.isFinite(v),
          ),
        );
        const validDismissed = Object.fromEntries(
          Object.entries(remote.errands?.dismissedDay ?? {}).filter(
            ([, v]) => typeof v === 'string',
          ),
        );
        if (local.errandsAt === sent.errandsAt) {
          local.errands = {
            ...(Object.keys(validDone).length > 0 && { done: validDone }),
            ...(Object.keys(validDismissed).length > 0 && { dismissedDay: validDismissed }),
          };
          if (remote.errandsAt !== undefined) local.errandsAt = remote.errandsAt;
        } else {
          const mergedDone = { ...validDone, ...local.errands?.done };
          for (const [k, t] of Object.entries(validDone)) {
            mergedDone[k] = Object.hasOwn(mergedDone, k) ? Math.min(t, mergedDone[k]!) : t;
          }
          local.errands = {
            ...(Object.keys(mergedDone).length > 0 && { done: mergedDone }),
            ...(local.errands?.dismissedDay && { dismissedDay: local.errands.dismissedDay }),
          };
        }
      }
      if (remote.variantExposure && typeof remote.variantExposure === 'object') {
        const expKey = `variant-exposure:${remote.id}` as const;
        const prevExp = (await meta.get(expKey)) as Record<string, VariantExposure> | undefined;
        const mergedExp = mergeVariantExposureMaps(prevExp, remote.variantExposure);
        if (Object.keys(mergedExp).length > 0) await meta.put(mergedExp, expKey);
      }
      if (remote.memberVersion !== undefined) local.memberVersion = remote.memberVersion;
      await profiles.put(normalizeProfileWear(local));
      if (wearAfterDenial || styleAfterDenial) dirty[remote.id] = crypto.randomUUID();
      else if (dirty[remote.id] === revision && (sent.islandStyle === undefined || styleConfirmed))
        delete dirty[remote.id];
    }
    await meta.put(dirty, 'dirtyMembers');
    await tx.done;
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

  invalidateProgressSessions(legacy = false, reason: 'release' | 'refresh' = 'release') {
    this.history.invalidate(legacy, reason);
  }

  /** 界面只需要近期练习和课程榜。缓存命中时无需反序列化大重放或两次加载同一局。 */
  async practiceHistory(profileId: string, since: number) {
    const rows = await this.history.cachedRows(profileId);
    if (rows)
      return {
        sessions: rows.filter((row) => row.startedAt >= since),
        scoredLessons: rows.filter((row) => row.kind === 'lesson' && row.score != null),
      };
    const [sessions, scoredLessons] = await Promise.all([
      this.listSessions(profileId, since),
      this.listScoredLessons(profileId),
    ]);
    return { sessions, scoredLessons };
  }

  progressSessions(profileId: string) {
    return this.history.all(profileId);
  }

  progressOverview(profileId: string, now: number) {
    return this.history.overview(profileId, now);
  }

  progressGrowth(profileId: string) {
    return this.history.growth(profileId);
  }

  settlementSessions(profileId: string, badges?: Readonly<Record<string, number>>) {
    return this.history.all(profileId, badges);
  }

  historyIsReady(profileId: string) {
    return historyIsReady(this.db, profileId);
  }

  prepareHistoryMigration(profileId: string, now: number, expectedCount?: number) {
    return this.history.prepareMigration(profileId, now, expectedCount);
  }

  /** 按成员和本地练习日计数，同一局重试只占一次。 */
  async claimPostureTip(profileId: string, day: number, flag: 'hunt' | 'peek', runId: string) {
    const tx = this.db.transaction('meta', 'readwrite');
    await checkWritable(tx.store, profileId);
    const key = `posture-tip:${profileId}` as const;
    const previous = (await tx.store.get(key)) as Meta[typeof key];
    const entry = previous?.day === day ? previous : { day, hunt: [], peek: [] };
    const shown = entry[flag];
    const allowed = shown.includes(runId) || shown.length < 2;
    if (allowed && !shown.includes(runId)) {
      shown.push(runId);
      await tx.store.put(entry, key);
    }
    await tx.done;
    return allowed;
  }

  /** 按成员读取有分数的历史课程，每关榜还能把查询缩到一课。 */
  listScoredLessons(profileId: string, lessonId?: string): Promise<SessionRec[]> {
    return this.db.getAllFromIndex(
      'sessions',
      'byProfileScore',
      scoreRange(profileId, 'lesson', lessonId),
    );
  }

  /** 挑战榜和衣橱只读有分数的挑战记录。 */
  listScoredChallenges(profileId: string): Promise<SessionRec[]> {
    return this.db.getAllFromIndex(
      'sessions',
      'byProfileScore',
      scoreRange(profileId, 'drill', CHALLENGE_ID),
    );
  }

  private coinCache = new Map<string, { revision: string | undefined; rows: readonly CoinRow[] }>();

  /** 只读成员的奖励索引；无关同步或装扮变更复用同一快照。 */
  async listCoinRecords(profileId: string): Promise<readonly CoinRow[]> {
    const tx = this.db.transaction(['coinRecords', 'meta']);
    const revision = (await tx.objectStore('meta').get(`coin-revision:${profileId}`)) as
      string | undefined;
    const cached = this.coinCache.get(profileId);
    if (cached && cached.revision === revision) {
      await tx.done;
      return cached.rows;
    }
    const rows = await tx.objectStore('coinRecords').index('byProfile').getAll(profileId);
    await tx.done;
    this.coinCache.set(profileId, { revision, rows });
    return rows;
  }

  /** 同步按成员和活动读取全部已计分记录。 */
  listScoredActivities(profileId: string, refId: string) {
    return this.db.getAllFromIndex(
      'sessions',
      'byProfileScore',
      scoreRange(profileId, 'activity', refId),
    );
  }

  /** 升级前遗留的已结算草稿也在同一事务清理。 */
  async loadRainDraft(key: `rain:${string}`) {
    const tx = this.db.transaction(['meta', 'sessions'], 'readwrite');
    const meta = tx.objectStore('meta');
    const draft = (await meta.get(key)) as RainDraft | undefined;
    const complete =
      draft && (await tx.objectStore('sessions').index('byClient').get(draft.runId))?.complete;
    if (complete) await meta.delete(key);
    await tx.done;
    if (!draft || complete) return undefined;
    return { ...draft, evidence: { ...draft.evidence, events: rainEventsAtPause(draft) } };
  }

  /** 同一局只前进，另一局以开局时间为准；已结算的草稿不复活。 */
  async saveRainDraft(key: `rain:${string}`, paused: RainDraft) {
    // 事务读库期间可以继续玩，先固定暂停时的按键证据和计时。
    const draft = structuredClone(paused);
    const tx = this.db.transaction(['meta', 'sessions'], 'readwrite');
    const meta = tx.objectStore('meta');
    await checkWritable(meta, draftOwner(key)!);
    const previous = (await meta.get(key)) as RainDraft | undefined;
    const session = await tx.objectStore('sessions').index('byClient').get(draft.runId);
    const newer =
      previous?.runId === draft.runId
        ? draft.elapsed > previous.elapsed ||
          (draft.elapsed === previous.elapsed &&
            draft.evidence.events.length > rainEventsAtPause(previous).length)
        : !previous || draft.startedAt > previous.startedAt;
    if (!session?.complete && newer) await meta.put(draft, key);
    await tx.done;
  }

  /** 较老的标签页不能覆盖更新或已完成的活动存档。 */
  async saveActivityDraft(key: `activity:${string}`, run: ActivityRun) {
    const tx = this.db.transaction(['meta', 'sessions'], 'readwrite');
    const meta = tx.objectStore('meta');
    await checkWritable(meta, run.profileId);
    const previous = (await meta.get(key)) as ActivityRun | undefined;
    const session = await tx.objectStore('sessions').index('byClient').get(run.runId);
    const activeMs = (draft: ActivityRun) =>
      draft.activeIntervals?.reduce((n, [start, end]) => n + end - start, 0) ?? draft.elapsedMs;
    if (session?.complete) {
      await tx.done;
      return;
    }
    if (previous?.runId === run.runId) {
      if (
        previous.retryEvidence === undefined &&
        (run.retryEvidence !== undefined || activeMs(previous) <= activeMs(run))
      )
        await meta.put(run, key);
    } else {
      // 两个窗口可能先后交付不同的局。主槽按开局时间排序，落后的待结算局必须仍可从码头找回。
      const stashKey = `activity-stash:${run.profileId}` as const;
      const stash = (await meta.get(stashKey)) as ActivityStashMap | undefined;
      const pending = readStashedList(stash, run.id).some(
        (item) => item.runId === run.runId && item.retryEvidence !== undefined,
      );
      if (!pending) {
        const newer = !previous || previous.startedAt < run.startedAt;
        const displaced = newer ? previous : run;
        if (displaced?.retryEvidence !== undefined)
          await meta.put(upsertStashedDraft(stash, run.id, displaced), stashKey);
        if (newer) await meta.put(run, key);
      }
    }
    await tx.done;
  }

  /** 主动将待续局切换为主存档：单事务内先保留当前不同局到暂存区，再写入目标局并移除其暂存副本。 */
  async activateStashedDraft(
    key: `activity:${string}`,
    stashKey: `activity-stash:${string}`,
    activityId: string,
    targetRun: ActivityRun,
  ): Promise<{ ok: boolean; draft?: ActivityRun; stashedList: ActivityRun[] }> {
    const tx = this.db.transaction(['meta', 'sessions'], 'readwrite');
    const meta = tx.objectStore('meta');
    await checkWritable(meta, targetRun.profileId);
    const session = await tx.objectStore('sessions').index('byClient').get(targetRun.runId);
    if (session?.complete) {
      await tx.done;
      const stashMap = (await this.getMeta(stashKey)) as ActivityStashMap | undefined;
      return { ok: false, stashedList: readStashedList(stashMap, activityId) };
    }
    const current = (await meta.get(key)) as ActivityRun | undefined;
    let stashMap = (await meta.get(stashKey)) as ActivityStashMap | undefined;
    // 另一页可能刚交付了这一局。旧标签页的普通草稿不得覆盖待结算证据。
    const submitted = [current, ...readStashedList(stashMap, activityId)].find(
      (item) => item?.runId === targetRun.runId && item.retryEvidence !== undefined,
    );
    if (submitted) targetRun = submitted;
    if (current && current.runId !== targetRun.runId) {
      stashMap = upsertStashedDraft(stashMap, activityId, current);
    }
    await meta.put(targetRun, key);
    const nextStash = removeStashedDraft(stashMap, activityId, targetRun.runId);
    if (nextStash) await meta.put(nextStash, stashKey);
    else await meta.delete(stashKey);
    await tx.done;
    return {
      ok: true,
      draft: targetRun,
      stashedList: readStashedList(nextStash, activityId),
    };
  }

  /** 主动将当前主存档移入暂存区并清空主存档槽，用于接受不同参数的新邀请。 */
  async stashCurrentActivityDraft(
    key: `activity:${string}`,
    stashKey: `activity-stash:${string}`,
    activityId: string,
    expectedRunId: string,
  ): Promise<ActivityRun[]> {
    const tx = this.db.transaction('meta', 'readwrite');
    const meta = tx.objectStore('meta');
    await checkWritable(meta, draftOwner(key)!);
    const current = (await meta.get(key)) as ActivityRun | undefined;
    let stashMap = (await meta.get(stashKey)) as ActivityStashMap | undefined;
    if (current && current.runId === expectedRunId) {
      stashMap = upsertStashedDraft(stashMap, activityId, current);
      await meta.put(stashMap, stashKey);
      await meta.delete(key);
    }
    await tx.done;
    return readStashedList(stashMap, activityId);
  }

  /** 只删除同一局，保留另一标签页已经开启的玩法。 */
  async clearActivityDraft(key: `activity:${string}`, runId: string) {
    const tx = this.db.transaction('meta', 'readwrite');
    const profileId = draftOwner(key)!;
    await checkWritable(tx.store, profileId);
    const [current, pending] = await Promise.all([
      tx.store.get(key) as Promise<ActivityRun | undefined>,
      tx.store.get(pendingPracticeKey(profileId, runId)),
    ]);
    if (!pending && current?.runId === runId && current.retryEvidence === undefined)
      await tx.store.delete(key);
    await tx.done;
  }

  /** 仅当 meta[key]?.runId === runId 时删除雨滴草稿。 */
  async clearRainDraft(key: `rain:${string}`, runId: string): Promise<void> {
    const tx = this.db.transaction('meta', 'readwrite');
    await checkWritable(tx.store, draftOwner(key)!);
    const current = (await tx.store.get(key)) as RainDraft | undefined;
    if (current?.runId === runId) await tx.store.delete(key);
    await tx.done;
  }

  /** 局中重来时在单事务内仅删除未完成尝试、对应待上传条目及匹配草稿，绝不删已完成历史成绩。 */
  async discardIncompleteAttempt(clientId: string, draftKey?: string): Promise<void> {
    const tx = this.db.transaction(['sessions', 'outbox', 'meta', ...HISTORY_STORES], 'readwrite');
    const byClient = tx.objectStore('sessions').index('byClient');
    let hasComplete = false;
    let cursor = await byClient.openCursor(clientId);
    const owner = cursor?.value.profileId ?? (draftKey && draftOwner(draftKey));
    if (owner) await checkWritable(tx.objectStore('meta'), owner);
    const draft = draftKey
      ? ((await tx.objectStore('meta').get(draftKey)) as
          { runId?: string; retryEvidence?: Json } | undefined)
      : undefined;
    const stash =
      owner && draftKey?.startsWith('activity:')
        ? ((await tx.objectStore('meta').get(`activity-stash:${owner}`)) as
            ActivityStashMap | undefined)
        : undefined;
    const waiting =
      stash &&
      Object.keys(stash).some((activity) =>
        readStashedList(stash, activity).some(
          (d) => d.runId === clientId && d.retryEvidence !== undefined,
        ),
      );
    const pending =
      owner && (await tx.objectStore('meta').get(pendingPracticeKey(owner, clientId)));
    if (pending || waiting || (draft?.runId === clientId && draft.retryEvidence !== undefined)) {
      await tx.done;
      throw new Error('活动已经交付，请先重新结算。');
    }
    while (cursor) {
      if (cursor.value.complete) hasComplete = true;
      else {
        await removeHistory(tx, cursor.primaryKey);
        await cursor.delete();
        await tx.objectStore('meta').put(crypto.randomUUID(), 'historyRevision');
      }
      cursor = await cursor.continue();
    }
    if (!hasComplete) await tx.objectStore('outbox').delete(clientId);
    if (draftKey && draft?.runId === clientId) await tx.objectStore('meta').delete(draftKey);
    await tx.done;
  }

  async getVariantExposure(profileId: string): Promise<Record<string, VariantExposure>> {
    const key = `variant-exposure:${profileId}` as const;
    return ((await this.db.get('meta', key)) as Meta[typeof key]) ?? {};
  }

  /** 单调记录变式曝光，hintExposed/answerExposed/guidedDone 置 true 后不回退。 */
  async recordVariantExposure(
    profileId: string,
    variantId: string,
    patch: Partial<VariantExposure>,
  ): Promise<Record<string, VariantExposure>> {
    const key = `variant-exposure:${profileId}` as const;
    const tx = this.db.transaction('meta', 'readwrite');
    await checkWritable(tx.store, profileId);
    const current = ((await tx.store.get(key)) as Meta[typeof key]) ?? {};
    const prev = current[variantId];
    const nextEntry: VariantExposure = {
      concept: prev?.concept ?? patch.concept ?? '',
      firstSeenAt: prev?.firstSeenAt ?? patch.firstSeenAt ?? Date.now(),
      ...((prev?.hintExposed || patch.hintExposed) && { hintExposed: true }),
      ...((prev?.answerExposed || patch.answerExposed) && { answerExposed: true }),
      ...((prev?.guidedDone || patch.guidedDone) && { guidedDone: true }),
      ...(prev?.firstPredictionCorrect !== undefined
        ? { firstPredictionCorrect: prev.firstPredictionCorrect }
        : patch.firstPredictionCorrect !== undefined
          ? { firstPredictionCorrect: patch.firstPredictionCorrect }
          : {}),
    };
    const next = { ...current, [variantId]: nextEntry };
    await tx.store.put(next, key);
    await markMember(tx.store, profileId);
    await tx.done;
    return next;
  }

  /** 保留最近 20 份创作草稿副本，避免无限膨胀。 */
  async saveCreativeDraftCopy(
    profileId: string,
    activityId: string,
    entry: { id: string; savedAt: number; title?: string; payload: Json },
  ): Promise<void> {
    const key = `creative-drafts:${profileId}:${activityId}` as const;
    const tx = this.db.transaction('meta', 'readwrite');
    await checkWritable(tx.store, profileId);
    const prev = ((await tx.store.get(key)) as Meta[typeof key]) ?? [];
    const next = [entry, ...prev.filter((item) => item.id !== entry.id)]
      .sort((a, b) => b.savedAt - a.savedAt)
      .slice(0, 20);
    await tx.store.put(next, key);
    await tx.done;
  }

  async listCreativeDraftCopies(
    profileId: string,
    activityId: string,
  ): Promise<Array<{ id: string; savedAt: number; title?: string; payload: Json }>> {
    const key = `creative-drafts:${profileId}:${activityId}` as const;
    return ((await this.db.get('meta', key)) as Meta[typeof key]) ?? [];
  }

  async deleteCreativeDraftCopy(
    profileId: string,
    activityId: string,
    copyId: string,
  ): Promise<void> {
    const key = `creative-drafts:${profileId}:${activityId}` as const;
    const tx = this.db.transaction('meta', 'readwrite');
    await checkWritable(tx.store, profileId);
    const prev = ((await tx.store.get(key)) as Meta[typeof key]) ?? [];
    const next = prev.filter((item) => item.id !== copyId);
    if (next.length) await tx.store.put(next, key);
    else await tx.store.delete(key);
    await tx.done;
  }

  /** 每日状态只读当天的奖励索引区间。 */
  listCoinRecordsOnDay(profileId: string, from: number, to: number) {
    return this.db.getAllFromIndex(
      'coinRecords',
      'byProfileDate',
      IDBKeyRange.bound([profileId, from], [profileId, to], false, true),
    );
  }

  /** 读取家庭共享条目，墓碑不显示。 */
  async listFamilyItems(type?: string) {
    const items =
      type === undefined
        ? await this.db.getAll('familyItems')
        : await this.db.getAllFromIndex('familyItems', 'byType', type);
    return items.filter((row) => !row.deleted);
  }

  /** 本地改动使用同一个 ID 和递增版本；联网后由服务端按权限确认。 */
  async saveFamilyItem(
    item: Omit<FamilyItem, 'ver' | 'createdAt' | 'updatedAt'>,
    parent = false,
    expectedVersion?: number,
  ) {
    const tx = this.db.transaction(['familyItems', 'meta'], 'readwrite');
    const items = tx.objectStore('familyItems');
    const old = await items.get(item.id);
    // 家长代改时按原作者核验，不能将作品归属切换为当前选中的孩子。
    await checkWritable(tx.objectStore('meta'), old?.memberId ?? item.memberId);
    // 与写入共用事务，覆盖确认框打开期间其他窗口的改动和后台拉到的新版本。
    if (
      expectedVersion !== undefined &&
      (!old ||
        old.deleted ||
        old.ver !== expectedVersion ||
        old.remote?.deleted ||
        (old.remote?.ver ?? 0) > expectedVersion)
    ) {
      await tx.done;
      throw new Error('家庭内容有变化，请同步后重新选择。');
    }
    if (
      old?.deleted ||
      (old &&
        (old.type !== item.type ||
          old.familyId !== item.familyId ||
          (old.memberId !== item.memberId && !(parent && (item.type === 'pack' || item.deleted)))))
    ) {
      await tx.done;
      throw new Error('这条家庭内容不能修改');
    }
    const at = Date.now();
    const next = {
      ...item,
      memberId: old?.memberId ?? item.memberId,
      ver: Math.max(old?.ver ?? 0, old?.remote?.ver ?? 0) + 1,
      createdAt: old?.createdAt ?? at,
      updatedAt: at,
      pending: true,
      ...(old?.remote && { remote: old.remote }),
      ...(old?.pending &&
        !old.remote &&
        item.type === 'pack' &&
        item.deleted && {
          packBeforeDelete: {
            id: old.id,
            familyId: old.familyId,
            memberId: old.memberId,
            type: old.type,
            json: old.json,
            ver: old.ver,
            createdAt: old.createdAt,
            updatedAt: old.updatedAt,
            deleted: false,
          } satisfies FamilyItem,
        }),
    };
    await items.put(next);
    await tx.done;
    return next;
  }

  /** 同步只发送尚未获得服务器确认的条目。 */
  async listPendingFamilyItems() {
    return (await this.db.getAll('familyItems')).filter((item) => item.pending);
  }

  /** 读取指定家庭条目的完整本机状态，包括服务器确认的副本和墓碑。 */
  getFamilyItem(id: string) {
    return this.db.get('familyItems', id);
  }

  /** 被拒作者可读取完整原文，草稿不进入全家的收件箱。 */
  async listRejectedFamilyItems(memberId: string) {
    return ((await this.getMeta(`family-item-rejections:${memberId}`)) ?? []).filter(
      (entry) => !entry.resolved,
    );
  }

  async hasRejectedFamilyItem(familyId: string, memberId: string, id: string) {
    const saved = (await this.getMeta(`family-item-rejections:${memberId}`)) ?? [];
    return saved.some(
      ({ item }) => item.id === id && item.familyId === familyId && item.memberId === memberId,
    );
  }

  /** 明确处理同一份草稿，保留已获确认的条目和原成绩引用。 */
  async resolveRejectedFamilyItem(
    scope: { familyId: string; memberId: string; parent: boolean },
    expected: Pick<FamilyItem, 'id' | 'type' | 'ver'>,
    action: 'copy' | 'discard',
  ) {
    const rule = FAMILY_ITEM_RULES.get(expected.type);
    if (!rule || (rule.access === 'parent' && !scope.parent)) return false;
    const tx = this.db.transaction(['familyItems', 'meta', 'profiles'], 'readwrite');
    const meta = tx.objectStore('meta');
    const items = tx.objectStore('familyItems');
    const key = `family-item-rejections:${scope.memberId}` as const;
    const saved = ((await meta.get(key)) as Meta[typeof key]) ?? [];
    const index = saved.findIndex(
      ({ item, resolved }) =>
        !resolved &&
        item.id === expected.id &&
        item.type === expected.type &&
        item.ver === expected.ver &&
        item.familyId === scope.familyId &&
        item.memberId === scope.memberId,
    );
    const archived = saved[index];
    if (!archived || !(await tx.objectStore('profiles').get(scope.memberId))) {
      await tx.done;
      return false;
    }
    await checkWritable(meta, scope.memberId);
    const item = archived.item;
    const note = item.type === 'note' ? readNote(item.json) : undefined;
    if (action === 'copy') {
      if (!canCopyRejectedFamilyItem(item)) {
        await tx.done;
        return false;
      }
      const id = item.type === 'pack' ? `pack-${crypto.randomUUID()}` : crypto.randomUUID();
      const now = Date.now();
      const recipient = note && (await tx.objectStore('profiles').get(note.to));
      // 新纸条和普通信箱一样可以先存本机，投递仍由服务端验证 PIN。
      const valid = note
        ? !note.replyTo && recipient && note.to !== scope.memberId
        : rule.validate(item.json, {
            id,
            familyId: scope.familyId,
            pin: scope.parent,
            memberId: scope.memberId,
            previous: undefined,
            familyItem: () => undefined,
            hasMember: () => false,
            now,
            records: () => [],
          });
      if (!valid) {
        await tx.done;
        return false;
      }
      await items.add({ ...item, id, createdAt: now, updatedAt: now, ver: 1, pending: true });
    }
    // 已拒根纸条可能仍被待传回执引用；清掉正文后保留同家庭的拒绝标记。
    if (note && !note.replyTo && !(await items.get(item.id)))
      saved[index] = { ...archived, item: { ...item, json: null }, resolved: true };
    else saved.splice(index, 1);
    if (saved.length) await meta.put(saved, key);
    else await meta.delete(key);
    await tx.done;
    return true;
  }

  /** 作者明确重试时，先把原文原样移回上传队列，再移除草稿副本。 */
  async retryRejectedFamilyItem(memberId: string, id: string, rejectedVersion?: number) {
    const tx = this.db.transaction(['familyItems', 'meta'], 'readwrite');
    const meta = tx.objectStore('meta');
    const items = tx.objectStore('familyItems');
    const key = `family-item-rejections:${memberId}` as const;
    const saved = ((await meta.get(key)) as Meta[typeof key]) ?? [];
    const index = saved.findIndex(
      ({ item, resolved }) =>
        !resolved &&
        item.id === id &&
        (rejectedVersion === undefined || item.ver === rejectedVersion),
    );
    const archived = saved[index];
    const current = await items.get(id);
    if (
      !archived ||
      current?.pending ||
      current?.deleted ||
      (current && (current.memberId !== memberId || current.type !== archived.item.type))
    ) {
      await tx.done;
      return false;
    }
    await checkWritable(meta, memberId);
    await items.put({
      ...archived.item,
      ver: Math.max(archived.item.ver, current?.ver ?? 0) + 1,
      updatedAt: Date.now(),
      pending: true,
      ...(current && { remote: current }),
    });
    const remaining = saved.filter((_, i) => i !== index);
    if (remaining.length) await meta.put(remaining, key);
    else await meta.delete(key);
    await tx.done;
    return true;
  }

  /** 旧确认不能覆盖上传途中产生的新本地修改。 */
  async ackFamilyItems(acks: readonly FamilyItemAck[]) {
    const tx = this.db.transaction(['familyItems', 'meta'], 'readwrite');
    const items = tx.objectStore('familyItems');
    const meta = tx.objectStore('meta');
    for (const ack of acks) {
      const local = await items.get(ack.id);
      if (!local?.pending || ack.reason === 'family item limit') continue;
      if (ack.reason === 'pin required') {
        if (local.ver === ack.ver || local.packBeforeDelete?.ver === ack.ver)
          await items.put({ ...local, syncBlock: 'pin required' });
        continue;
      }
      if (local.packBeforeDelete?.ver === ack.ver && !ack.item) {
        // 卡包校验永久失败时仍可送出墓碑，避免快照堵塞其余队列。
        const { packBeforeDelete: _snapshot, ...rest } = local;
        await retainRejectedItem(
          meta,
          local.packBeforeDelete,
          ack.reason ?? 'bad family item content',
        );
        await items.put(rest);
        continue;
      }
      const remote = newerFamilyItem(local.remote, ack.item);
      if (remote?.deleted || local.ver === ack.ver) {
        if (!local.deleted && (!remote || !sameFamilyContent(local, remote)))
          await retainRejectedItem(
            meta,
            local,
            ack.reason ?? (remote?.deleted ? 'family item removed' : 'family item conflict'),
          );
        if (remote) await items.put(remote);
        else await items.delete(ack.id);
      } else if (remote && remote !== local.remote) {
        await items.put({ ...local, remote });
      }
    }
    await tx.done;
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
    const tx = this.db.transaction(
      ['sessions', 'progress', 'keyStats', 'outbox', 'coinRecords', 'meta', ...HISTORY_STORES],
      'readwrite',
    );
    await checkWritable(tx.objectStore('meta'), profileId);
    const ops: Promise<unknown>[] = [];
    if (r.outbox) ops.push(tx.objectStore('outbox').put(r.outbox));
    const sid = r.session ? tx.objectStore('sessions').put(r.session) : undefined;
    if (sid && r.session) {
      const session = r.session;
      ops.push(
        tx.objectStore('meta').put(crypto.randomUUID(), 'historyRevision'),
        sid.then(async (id) => {
          await replaceHistory(tx, session, id);
          await updateCoinRecord(
            tx.objectStore('coinRecords'),
            tx.objectStore('meta'),
            session,
            id,
          );
        }),
      );
    }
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

  /**
   * 12-03～12-04 服务端拒收过完成的课程记录，当时客户端清队列不留原因：本机有星、服务端没有，
   * 一次全量下载就把星盖回去了。一次性把从没被服务端确认过的旧格式完成课程重新排队
   * （下载来的记录都带 suspicious）；服务端已有的同 clientId 只回确认，不重复计。
   * 新格式（带 scoreVer）的记录本机不留逐字观测，重传会被判可疑，不碰。
   */
  async requeueUnconfirmedLessons(): Promise<number> {
    if (await this.getMeta('lessonRequeue')) return 0;
    const tx = this.db.transaction(['sessions', 'outbox', 'meta'], 'readwrite');
    const outbox = tx.objectStore('outbox');
    let n = 0;
    for (const s of await tx.objectStore('sessions').getAll()) {
      const { clientId } = s;
      if (
        s.kind !== 'lesson' ||
        !s.complete ||
        s.suspicious !== undefined ||
        s.syncRejection ||
        s.scoreVer !== undefined ||
        !clientId ||
        (await outbox.getKey(clientId)) !== undefined
      )
        continue;
      const ver = s.ver ?? 1;
      await outbox.put({
        clientId,
        ver,
        memberId: s.profileId,
        rec: uploadShape({ ...s, clientId, ver }, []),
      });
      n++;
    }
    await tx.objectStore('meta').put(true, 'lessonRequeue');
    await tx.done;
    return n;
  }

  /** 检查本局是否仍待上传。 */
  async hasOutbox(clientId: string): Promise<boolean> {
    return (await this.db.getKey('outbox', clientId)) !== undefined;
  }

  /** 同一局号可出现在不同成员名下，成绩状态和拒绝原因应跟随选中的成员。 */
  async runSyncInfo(clientId: string, memberId?: string): Promise<RunSyncInfo | undefined> {
    const tx = this.db.transaction(['outbox', 'sessions', 'progress', 'meta']);
    const [pending, sessions] = await Promise.all([
      tx.objectStore('outbox').get(clientId),
      tx.objectStore('sessions').index('byClient').getAll(clientId),
    ]);
    const queued = pending && (memberId === undefined || pending.memberId === memberId);
    const session = sessions.find((row) => memberId === undefined || row.profileId === memberId);
    let lessonCleared = false;
    if (session?.kind === 'lesson' && (session.suspicious || (!queued && session.syncRejection))) {
      const [progress, reconciling] = await Promise.all([
        tx.objectStore('progress').get([session.profileId, session.refId]),
        tx.objectStore('meta').get('reconcileMembers') as Promise<Meta['reconcileMembers']>,
      ]);
      // 已标记本局后，本机进度可能还在等全量对账。只信已核对的通关或独立救援进度。
      lessonCleared =
        !!progress?.provisional || (!reconciling?.[session.profileId] && isCleared(progress));
      if (!lessonCleared && reconciling?.[session.profileId]) {
        const previous = tx.objectStore('sessions').index('byProfileScore');
        let row = await previous.openCursor(scoreRange(session.profileId, 'lesson', session.refId));
        while (row) {
          const run = row.value;
          if (run.clientId !== clientId && !run.syncRejection && isGamificationPass(run)) {
            lessonCleared = true;
            break;
          }
          row = await row.continue();
        }
      }
    }
    await tx.done;
    const progress = lessonCleared ? { lessonCleared: true as const } : {};
    if (!queued && session?.syncRejection)
      return { status: 'rejected', reason: session.syncRejection, ...progress };
    if (queued || session) {
      const status = queued ? 'pending' : 'synced';
      if (session?.suspicious) return { status, suspicious: true, ...progress };
      return { status };
    }
  }

  /** 只读取本局待传、已确认或被拒这三种状态。 */
  async runSyncStatus(clientId: string, memberId?: string) {
    return (await this.runSyncInfo(clientId, memberId))?.status;
  }

  /** 还没上传的练习条数 */
  countOutbox(): Promise<number> {
    return this.db.count('outbox');
  }

  /** 限额时间按成员持久化，重复打开或切换标签页时继续遵守服务端窗口。 */
  async deferMemberUpload(id: string, until: number) {
    const tx = this.db.transaction('meta', 'readwrite');
    const delays = ((await tx.store.get('uploadRetryUntil')) as Meta['uploadRetryUntil']) ?? {};
    delays[id] = Math.max(delays[id] ?? 0, until);
    await tx.store.put(delays, 'uploadRetryUntil');
    await tx.done;
  }

  /** 一次读取全家尚未成功的同步类型，成员状态包含仍等练习先确认的条目。 */
  async countSyncItems() {
    const tx = this.db.transaction(['meta', 'familyItems']);
    const [items, dirty, keys, reconcile] = await Promise.all([
      tx.objectStore('familyItems').getAll(),
      tx.objectStore('meta').get('dirtyMembers') as Promise<Meta['dirtyMembers']>,
      tx.objectStore('meta').getAllKeys(),
      tx.objectStore('meta').get('reconcileMembers') as Promise<Meta['reconcileMembers']>,
    ]);
    const rejected = await Promise.all(
      keys
        .filter((key) => key.startsWith('family-item-rejections:'))
        .map(
          (key) =>
            tx.objectStore('meta').get(key) as Promise<Meta[`family-item-rejections:${string}`]>,
        ),
    );
    const dirtyMembers = new Set(Object.keys(dirtyRevisions(dirty)));
    for (const key of keys) {
      if (!key.startsWith('fitting-orders:')) continue;
      const id = key.slice('fitting-orders:'.length);
      if ((await pendingFitting(tx.objectStore('meta'), id))?.pending.length) dirtyMembers.add(id);
    }
    await tx.done;
    return {
      packs: items.filter((item) => item.pending && item.type === 'pack').length,
      pin: items.filter((item) => item.pending && item.syncBlock === 'pin required').length,
      pinPacks: items.filter(
        (item) => item.pending && item.type === 'pack' && item.syncBlock === 'pin required',
      ).length,
      works: items.filter((item) => item.pending && item.type !== 'pack').length,
      members: dirtyMembers.size,
      rejected: rejected.reduce(
        (count, items) => count + (items?.filter((item) => !item.resolved).length ?? 0),
        0,
      ),
      reconcile: Object.keys(reconcile ?? {}).length,
    };
  }

  /** 拒绝回执和对账标记同事务写入，拉取时取当前版本供并发核对。 */
  async reconciliationTargets() {
    const targets = (await this.getMeta('reconcileMembers')) ?? {};
    if (!Object.values(targets).some((value) => value.startsWith(DEFERRED_RECONCILE)))
      return targets;
    const queued = new Set((await this.db.getAll('outbox')).map((row) => row.memberId));
    return Object.fromEntries(
      Object.entries(targets).filter(
        ([id, value]) => !value.startsWith(DEFERRED_RECONCILE) || !queued.has(id),
      ),
    );
  }

  /** 只清理已确认的版本，返回实际处理的拒绝原因，供同步界面提示。 */
  async ackOutbox(
    acks: readonly {
      memberId?: string;
      clientId: string;
      ver: number;
      reason?: string;
      suspicious?: boolean;
    }[],
  ): Promise<string[]> {
    const tx = this.db.transaction(
      ['outbox', 'sessions', 'coinRecords', 'meta', ...HISTORY_STORES],
      'readwrite',
    );
    const outbox = tx.objectStore('outbox');
    const sessions = tx.objectStore('sessions');
    const meta = tx.objectStore('meta');
    const reconcile = ((await meta.get('reconcileMembers')) as Meta['reconcileMembers']) ?? {};
    let needsReconcile = false;
    const rejections: string[] = [];
    for (const a of acks) {
      const cur = await outbox.get(a.clientId);
      if (!cur || cur.ver > a.ver || (a.memberId !== undefined && a.memberId !== cur.memberId))
        continue;
      if (Object.hasOwn(reconcile, cur.memberId)) {
        // 上传和拉取各有网络往返；旧快照不得清理在它发出后才确认的练习。
        const delayed = reconcile[cur.memberId]?.startsWith(DEFERRED_RECONCILE);
        reconcile[cur.memberId] = (delayed ? DEFERRED_RECONCILE : '') + crypto.randomUUID();
        needsReconcile = true;
      }
      if (a.reason || a.suspicious) {
        const session = (await sessions.index('byClient').getAll(a.clientId)).find(
          (row) => row.profileId === cur.memberId && (row.ver ?? cur.ver) === cur.ver,
        );
        if (session) {
          const rejected = {
            ...session,
            ...(a.reason && { syncRejection: a.reason }),
            ...(a.suspicious && { suspicious: true }),
          };
          const id = await sessions.put(rejected);
          await replaceHistory(tx, rejected, id);
          await updateCoinRecord(tx.objectStore('coinRecords'), meta, rejected, id);
          reconcile[cur.memberId] = crypto.randomUUID();
          needsReconcile = true;
        }
        if (a.reason) rejections.push(a.reason);
      }
      await outbox.delete(a.clientId);
    }
    if (rejections.length || needsReconcile) await meta.put(crypto.randomUUID(), 'historyRevision');
    if (needsReconcile) await meta.put(reconcile, 'reconcileMembers');
    await tx.done;
    return rejections;
  }

  /** 取共享库的最终游标及与它对应的续页，旧版标签推进游标后自动忽略旧续页。 */
  async pullStart() {
    const tx = this.db.transaction('meta');
    const [cursor, checkpoint, generation] = await Promise.all([
      tx.store.get('pullCursor') as Promise<Meta['pullCursor']>,
      tx.store.get('pullCheckpoint') as Promise<Meta['pullCheckpoint']>,
      tx.store.get('pullGeneration') as Promise<Meta['pullGeneration']>,
    ]);
    const base = cursor ?? 0;
    return {
      base,
      generation: generation ?? 'base',
      checkpoint: checkpoint?.base === base ? checkpoint : undefined,
    };
  }

  /** 恢复快照后旧游标不再有意义。以世代和游标共同防止迟到的标签重置新进度。 */
  async restartPull(expected: { generation: string; base: number }, next: string) {
    const tx = this.db.transaction(['meta', 'profiles'], 'readwrite');
    const meta = tx.objectStore('meta');
    if (
      ((await meta.get('pullGeneration')) ?? 'base') === expected.generation &&
      ((await meta.get('pullCursor')) ?? 0) === expected.base &&
      next !== expected.generation
    ) {
      const targets = ((await meta.get('reconcileMembers')) as Meta['reconcileMembers']) ?? {};
      const profiles = tx.objectStore('profiles');
      const roster = await profiles.getAll();
      await meta.put(
        roster.map((profile) => profile.id),
        'restoreRoster',
      );
      for (const profile of roster) {
        targets[profile.id] ??= DEFERRED_RECONCILE + crypto.randomUUID();
        // 还原后的成员序号可能较小。只解除旧世代序号，设备独立字段仍按原合并策略处理。
        if (profile.memberVersion !== undefined) {
          delete profile.memberVersion;
          await profiles.put(profile);
        }
      }
      await meta.put(targets, 'reconcileMembers');
      await meta.delete('pullCheckpoint');
      await meta.delete('pendingPullCursor');
      await meta.delete('pullCursor');
      // 新世代先从零开始，页内容按通常的事务和检查点提交。保留删除保护和原始待传。
      await meta.put(next, 'pullGeneration');
    }
    await tx.done;
  }

  /** 协议降级或服务端重启时清除当前续页，保留已落盘数据和未推进的最终游标。 */
  async discardPullCheckpoint(expected: PullCheckpoint) {
    const tx = this.db.transaction('meta', 'readwrite');
    const current = (await tx.store.get('pullCheckpoint')) as Meta['pullCheckpoint'];
    if (current?.next === expected.next && current.base === expected.base) {
      await tx.store.delete('pullCheckpoint');
    }
    await tx.done;
  }

  /** 旧版服务端只返回一个完整响应，仍沿用单事务处理。 */
  async applyPull(
    p: PullResult,
    reconciliation: Readonly<Record<string, string>> = {},
    signal?: AbortSignal,
    onCommitted?: (accepted: boolean) => void,
  ): Promise<Record<string, number> | undefined> {
    const result = await this.writePull(p, reconciliation, signal);
    onCommitted?.(result.accepted);
    return result.fresh;
  }

  /** 页数据与下一页标记一起提交，迟到的页面无法改写共享库。 */
  applyPullPage(
    p: PullResult,
    request: PullPageRequest,
    reconciliation: Readonly<Record<string, string>>,
    signal?: AbortSignal,
  ) {
    return this.writePull(p, reconciliation, signal, request);
  }

  /** 当会话切换或开始练习时，中止当前还没提交的事务。 */
  private async writePull(
    p: PullResult,
    targets: Readonly<Record<string, string>>,
    signal?: AbortSignal,
    request?: PullPageRequest,
  ) {
    signal?.throwIfAborted();
    const tx = this.db.transaction(FAMILY_STORES, 'readwrite');
    const cancel = () => {
      try {
        tx.abort();
      } catch {
        // 上一页已提交，下一步从它的检查点继续。
      }
    };
    signal?.addEventListener('abort', cancel, { once: true });
    try {
      return await this.applyPullTransaction(tx, p, targets, request);
    } catch (error) {
      cancel();
      await tx.done.catch(() => {});
      signal?.throwIfAborted();
      throw error;
    } finally {
      signal?.removeEventListener('abort', cancel);
    }
  }

  /** 公共分页和旧整包都使用同一套业务合并和删除规则。 */
  private async applyPullTransaction(
    tx: IDBPTransaction<Schema, typeof FAMILY_STORES, 'readwrite'>,
    p: PullResult,
    targets: Readonly<Record<string, string>>,
    request?: PullPageRequest,
  ): Promise<{ accepted: boolean; fresh?: Record<string, number> }> {
    const meta = tx.objectStore('meta');
    // 多个标签页共享库，响应顺序可能与请求顺序不同。同游标允许重放上次跳过的档案。
    const [previous, incomplete, saved, generation] = await Promise.all([
      meta.get('pullCursor') as Promise<Meta['pullCursor']>,
      meta.get('pendingPullCursor') as Promise<Meta['pendingPullCursor']>,
      meta.get('pullCheckpoint') as Promise<Meta['pullCheckpoint']>,
      meta.get('pullGeneration') as Promise<Meta['pullGeneration']>,
    ]);
    const base = previous ?? 0;
    const checkpoint = saved?.base === base ? saved : undefined;
    if (
      (p.generation ?? 'base') !== (generation ?? 'base') ||
      (request?.generation !== undefined && request.generation !== (generation ?? 'base')) ||
      p.cursor < Math.max(base, incomplete ?? 0) ||
      (request &&
        (request.base !== base ||
          (checkpoint?.next ?? null) !== request.page.from ||
          (checkpoint && (checkpoint.since !== request.since || checkpoint.cursor !== p.cursor))))
    ) {
      await tx.done;
      return { accepted: false };
    }
    const reconciliation = request && checkpoint ? checkpoint.targets : targets;
    const finalPage = !request?.page.next;
    const readProgress = request && checkpoint ? checkpoint.progress : [];
    const readKeyStats = request && checkpoint ? checkpoint.keyStats : [];
    const queued = await tx.objectStore('outbox').getAll();
    const pending = new Set(queued.map((row) => row.memberId));
    const queuedByClient = new Map(queued.map((row) => [row.clientId, row]));
    const profiles = tx.objectStore('profiles');
    const guards = await memberDeletions(meta);
    const reconcile = ((await meta.get('reconcileMembers')) as Meta['reconcileMembers']) ?? {};
    const originalRoster = (await meta.get('restoreRoster')) as Meta['restoreRoster'];
    const restoring = new Set(originalRoster);
    let skipped = !!(request && checkpoint?.skipped);
    const deleted = new Set(p.deleted);
    // 旧窗口可能最后才收到删除前的增量。已删数据永久跳过，核对中的数据稍后重拉。
    const protectedMember = (id: string) => {
      const guard = guards[id];
      if (guard === 'removed' || deleted.has(id)) return true;
      if (!guard || guard.until <= Date.now()) return false;
      skipped = true;
      return true;
    };
    let reconcileChanged = false;
    // 分页确认记录可以前进；待传成员的学习投影在它完成上传后另行校准。
    const deferLearning = (id: string) => {
      if (!request) skipped = true;
      else if (!Object.hasOwn(reconcile, id)) {
        reconcile[id] = DEFERRED_RECONCILE + crypto.randomUUID();
        reconcileChanged = true;
      }
    };
    for (const m of p.members) {
      if (protectedMember(m.id)) continue;
      restoring.delete(m.id);
      await profiles.put(mergeMember(await profiles.get(m.id), m));
      if (m.variantExposure && typeof m.variantExposure === 'object') {
        const expKey = `variant-exposure:${m.id}` as const;
        const prevExp = (await meta.get(expKey)) as Record<string, VariantExposure> | undefined;
        const mergedExp = mergeVariantExposureMaps(prevExp, m.variantExposure);
        if (Object.keys(mergedExp).length > 0) await meta.put(mergedExp, expKey);
      }
    }
    // 跳过了的进度：游标不前进，下次还会再拉到
    let changed =
      !!(request && checkpoint?.changed) || p.members.length > 0 || p.deleted.length > 0;
    // 目标小表必须收齐后才能用缺行代表服务端没有这条学习状态。
    for (const x of p.progress) {
      if (protectedMember(x.profileId)) continue;
      if (reconciliation[x.profileId]) readProgress.push(x);
      else if (pending.has(x.profileId)) deferLearning(x.profileId);
      else {
        await tx.objectStore('progress').put(x);
        changed = true;
      }
    }
    for (const x of p.keyStats) {
      if (protectedMember(x.profileId)) continue;
      if (reconciliation[x.profileId]) readKeyStats.push(x);
      else if (pending.has(x.profileId)) deferLearning(x.profileId);
      else {
        await tx.objectStore('keyStats').put(x);
        changed = true;
      }
    }
    const byClient = tx.objectStore('sessions').index('byClient');
    const remoteComplete = request && checkpoint ? checkpoint.remoteComplete : {};
    const fresh = request && checkpoint ? checkpoint.fresh : {};
    const projected: { session: SessionRec; id: number }[] = [];
    if (p.records.length) await meta.put(crypto.randomUUID(), 'historyRevision');
    for (const { memberId, ...r } of p.records) {
      if (protectedMember(memberId)) continue;
      if (!r.clientId) throw new Error('下载记录缺少编号');
      if (
        reconciliation[memberId] &&
        r.complete &&
        queuedByClient.get(r.clientId)?.memberId === memberId
      )
        (remoteComplete[memberId] ??= {})[r.clientId] = r.ver ?? 0;
      const cur = (await byClient.getAll(r.clientId)).find((row) => row.profileId === memberId);
      if (cur && (cur.ver ?? 0) > (r.ver ?? 0)) continue;
      // 兼容未在上传回执标出可疑状态的服务端。
      if (cur && r.suspicious && !cur.suspicious && !reconciliation[memberId]) {
        reconcile[memberId] = crypto.randomUUID();
        reconcileChanged = true;
      }
      if (r.complete && !cur?.complete) fresh[memberId] = (fresh[memberId] ?? 0) + 1;
      // 下载的本周分母不携带反应时间，保留同一版本、同样本数的本机时间。
      const perKey =
        r.perKey && cur && r.ver === cur.ver
          ? Object.fromEntries(
              Object.entries(r.perKey).map(([key, value]) => {
                const previousKey = cur.perKey[key];
                return [
                  key,
                  value.medianMs === undefined &&
                  previousKey?.n === value.n &&
                  previousKey.err === value.err &&
                  previousKey.medianMs !== undefined
                    ? { ...value, medianMs: previousKey.medianMs }
                    : value,
                ];
              }),
            )
          : r.perKey;
      const session = {
        ...r,
        ...(cur?.id !== undefined && { id: cur.id }),
        profileId: memberId,
        perKey: perKey ?? cur?.perKey ?? {},
        ...(!r.complete && cur?.keyStatsReset && { keyStatsReset: true as const }),
        ...(!r.complete && cur?.keyStatsBase && { keyStatsBase: cur.keyStatsBase }),
      };
      const id = await tx.objectStore('sessions').put(session);
      projected.push({ session, id });
      await updateCoinRecord(tx.objectStore('coinRecords'), tx.objectStore('meta'), session, id);
      changed = true;
    }
    // 正常联网连练常拉回刚上传的一局，必须使用服务端重算结果，也要保留增量读取。
    const single = projected.length === 1 ? projected[0] : undefined;
    const historyChange = single ? await replaceHistory(tx, single.session, single.id) : undefined;
    if (projected.length > 1) await replaceHistoryBatch(tx, projected);
    for (const id of deleted) restoring.delete(id);
    if (originalRoster && restoring.size !== originalRoster.length) {
      if (restoring.size) await meta.put([...restoring], 'restoreRoster');
      else await meta.delete('restoreRoster');
    }
    // 还原首轮若名单在分页间变化，仍须从零核对。待传成员的常规对账可能被延迟，
    // 不能先推进游标，否则本地缺档和等待上传会互相阻塞。
    if (finalPage && restoring.size && request?.since === 0 && request.page.membersChanged)
      skipped = true;
    if (finalPage && !request?.page.membersChanged) {
      // 恢复点之后新建的成员没有墓碑。不能把“云端无此人”解释成进度为零。
      if (!skipped && (request ? request.since === 0 : base === 0)) {
        for (const id of restoring) {
          const profile = await profiles.get(id);
          if (!profile || protectedMember(id)) continue;
          await profiles.put({ ...profile, recoveryLocalOnly: true });
          delete reconcile[id];
          reconcileChanged = changed = true;
        }
      }
      const changedLearning = new Set(request?.page.learningChanged ?? []);
      for (const [id, revision] of Object.entries(reconciliation)) {
        if (
          restoring.has(id) ||
          reconcile[id] !== revision ||
          changedLearning.has(id) ||
          protectedMember(id) ||
          p.deleted.includes(id)
        )
          continue;
        await this.reconcileLearning(
          tx,
          id,
          readProgress,
          readKeyStats,
          queued,
          remoteComplete[id] ?? {},
        );
        delete reconcile[id];
        reconcileChanged = changed = true;
      }
    }
    const items = tx.objectStore('familyItems');
    for (const item of p.familyItems ?? []) {
      if (protectedMember(item.memberId)) continue;
      const local = await items.get(item.id);
      if (item.deleted && local?.pending && !local.deleted)
        await retainRejectedItem(meta, local, 'family item removed');
      const next: LocalFamilyItem | undefined =
        local?.pending && !item.deleted
          ? { ...local, remote: newerFamilyItem(local.remote, item) }
          : newerFamilyItem(local, item);
      if (next && next !== local) {
        await items.put(next);
        changed = true;
      }
    }
    // 删除和游标也在本事务中提交，避免其他标签页推进游标后才执行过期的删除。
    if (reconcileChanged) await meta.put(reconcile, 'reconcileMembers');
    for (const id of p.deleted) {
      await this.removeMember(tx, id);
      delete fresh[id];
    }
    if (!finalPage && request?.page.next) {
      const next: PullCheckpoint = {
        base,
        since: request.since,
        cursor: p.cursor,
        next: request.page.next,
        skipped,
        changed,
        fresh,
        targets: reconciliation,
        progress: readProgress,
        keyStats: readKeyStats,
        remoteComplete,
      };
      const removed = new Set([
        ...deleted,
        ...Object.entries(guards)
          .filter(([, value]) => value === 'removed')
          .map(([id]) => id),
      ]);
      await meta.put(removed.size ? withoutPullMembers(next, removed) : next, 'pullCheckpoint');
      // 老标签也能用这个只读水位拒绝比部分页面更旧的全量响应。
      await meta.put(p.cursor, 'pendingPullCursor');
    } else if (skipped) {
      if (saved) await meta.delete('pullCheckpoint');
      await meta.put(p.cursor, 'pendingPullCursor');
    } else {
      if (saved) await meta.delete('pullCheckpoint');
      if (p.cursor > (previous ?? 0)) await meta.put(p.cursor, 'pullCursor');
      if (incomplete !== undefined) await meta.delete('pendingPullCursor');
    }
    await tx.done;
    this.history.committed(historyChange);
    return { accepted: true, ...(finalPage && changed && { fresh }) };
  }

  /** 用已经收齐的学习数据重建该成员，再叠加仍未获服务端确认的本机记录。 */
  private async reconcileLearning(
    tx: IDBPTransaction<Schema, typeof FAMILY_STORES, 'readwrite'>,
    id: string,
    progress: readonly ProgressRec[],
    stats: readonly KeyStatRec[],
    queued: readonly OutboxRec[],
    remoteComplete: Readonly<Record<string, number>>,
  ) {
    const range = IDBKeyRange.bound([id, ''], [id, '\uffff']);
    const progressStore = tx.objectStore('progress');
    const statStore = tx.objectStore('keyStats');
    await progressStore.delete(range);
    await statStore.delete(range);
    for (const row of progress) if (row.profileId === id) await progressStore.put(row);
    for (const row of stats) if (row.profileId === id) await statStore.put(row);
    const keyStatsBase = crypto.randomUUID();
    await tx.objectStore('meta').put(keyStatsBase, `key-stats-base:${id}`);
    // 不扫描历史草稿。下一次存档通过版本判断哪些观察已被对账清掉。
    const retained = queued
      .filter((row) => row.memberId === id && (remoteComplete[row.clientId] ?? 0) < row.ver)
      .sort((a, b) => Number(a.rec.startedAt) - Number(b.rec.startedAt));
    const sessions = tx.objectStore('sessions');
    const byClient = sessions.index('byClient');
    for (const row of retained) {
      const session = (await byClient.getAll(row.clientId)).find((value) => value.profileId === id);
      if (!session || session.ver !== row.ver) continue;
      await replayPendingLearning(tx, row, session);
      if (!session.complete) {
        delete session.keyStatsReset;
        await sessions.put({ ...session, keyStatsBase });
      }
    }
  }

  /** 最终复核期间限时占用，发送前转为需权威核对才能解除的保护。 */
  async deleteAfterConfirmation(
    id: string,
    confirm: (
      until: number,
      protectPending: (deletionId: string) => Promise<void>,
      markDispatched: () => void,
    ) => Promise<boolean>,
  ) {
    const tx = this.db.transaction('meta', 'readwrite');
    const guards = await memberDeletions(tx.store);
    const previous = guards[id];
    if (previous === 'removed') throw new MissingProfileError();
    if (previous && previous.until > Date.now()) throw new Error('其他窗口正在处理这个档案');
    const owner = crypto.randomUUID();
    const until = Date.now() + 60000;
    await tx.store.put({ ...guards, [id]: { owner, until } }, 'memberDeletions');
    await tx.done;
    /** 标记待核对与成员写入共用事务，旧标签也通过期限判断保留保护。 */
    const protectPending = async (deletionId: string) => {
      const sending = this.db.transaction('meta', 'readwrite');
      const current = await memberDeletions(sending.store);
      const guard = current[id];
      if (!guard || guard === 'removed' || guard.owner !== owner || guard.until <= Date.now())
        throw new Error('删除确认已过期，请同步确认档案状态');
      // 其他窗口在正常网络等待期内只保留保护，避免核对请求主动撤销尚在途中送达的删除。
      current[id] = {
        owner,
        until: Number.MAX_SAFE_INTEGER,
        pending: { deletionId, checkAfter: until },
      };
      await sending.store.put(current, 'memberDeletions');
      await sending.done;
    };
    let removed = false;
    let dispatched = false;
    try {
      if (
        !(await confirm(until, protectPending, () => {
          dispatched = true;
        }))
      )
        return false;
      await this.dropProfile(id, owner);
      removed = true;
      return true;
    } finally {
      if (!removed) {
        // 只释放还没有发出的请求，断网后已发出的删除必须向服务端确认。
        const release = this.db.transaction('meta', 'readwrite');
        const current = await memberDeletions(release.store);
        const guard = current[id];
        if (guard && guard !== 'removed' && guard.owner === owner) {
          if (guard.pending && dispatched) guard.pending.checkAfter = 0;
          else delete current[id];
          await release.store.put(current, 'memberDeletions');
        }
        await release.done;
      }
    }
  }

  /** 只读待核对的请求，供后台自动确认或家长手工核对。 */
  async pendingMemberDeletions() {
    const guards = (await this.getMeta('memberDeletions')) ?? {};
    return Object.entries(guards).flatMap(([id, guard]) =>
      guard !== 'removed' && guard.pending ? [{ id, owner: guard.owner, ...guard.pending }] : [],
    );
  }

  /** 同一快照内读出暂停上传的成员，覆盖删除保护转为恢复名单的交接。 */
  async membersHeldFromUpload() {
    const tx = this.db.transaction('meta');
    const [roster, guards] = await Promise.all([
      tx.store.get('restoreRoster') as Promise<Meta['restoreRoster']>,
      tx.store.get('memberDeletions') as Promise<Meta['memberDeletions']>,
    ]);
    const held = new Set(roster);
    for (const [id, guard] of Object.entries(guards ?? {})) {
      if (guard !== 'removed' && guard.pending) held.add(id);
    }
    await tx.done;
    return held;
  }

  /** 只允许同一保护拥有者的权威结果改变本机状态。 */
  async settlePendingMemberDeletion(
    id: string,
    owner: string,
    state: 'removed' | 'cancelled' | 'absent',
  ) {
    const tx = this.db.transaction(FAMILY_STORES, 'readwrite');
    const meta = tx.objectStore('meta');
    const guards = await memberDeletions(meta);
    const guard = guards[id];
    if (!guard || guard === 'removed' || !guard.pending || guard.owner !== owner) {
      await tx.done;
      return false;
    }
    if (state === 'removed') await this.removeMember(tx, id, owner);
    else {
      if (state === 'absent') {
        // 恢复较早备份时可能没有这个成员的云端资料。保留本机记录和待传，只标记其归属待核对。
        const profiles = tx.objectStore('profiles');
        const profile = await profiles.get(id);
        if (profile) {
          await profiles.put({ ...profile, recoveryLocalOnly: true });
          const roster = new Set((await meta.get('restoreRoster')) as Meta['restoreRoster']);
          roster.add(id);
          await meta.put([...roster], 'restoreRoster');
        }
      }
      delete guards[id];
      await meta.put(guards, 'memberDeletions');
    }
    await tx.done;
    return true;
  }

  /** 删掉一个成员在本机的全部数据（家庭模式：服务端已删除） */
  async dropProfile(id: string, owner?: string): Promise<void> {
    const tx = this.db.transaction(FAMILY_STORES, 'readwrite');
    await this.removeMember(tx, id, owner);
    await tx.done;
  }

  private async removeMember(
    tx: IDBPTransaction<Schema, typeof FAMILY_STORES, 'readwrite'>,
    id: string,
    owner?: string,
  ) {
    const range = IDBKeyRange.bound([id, ''], [id, '￿']);
    const meta = tx.objectStore('meta');
    const guards = await memberDeletions(meta);
    const guard = guards[id];
    if (
      owner &&
      guard !== 'removed' &&
      (!guard || guard.owner !== owner || guard.until <= Date.now())
    )
      throw new Error('删除确认已过期，请同步确认档案状态');
    await meta.put({ ...guards, [id]: 'removed' }, 'memberDeletions');
    await tx.objectStore('profiles').delete(id);
    const coins = tx.objectStore('coinRecords');
    for (const key of await coins.index('byProfile').getAllKeys(id)) await coins.delete(key);
    await meta.put(crypto.randomUUID(), `coin-revision:${id}`);
    await meta.put(crypto.randomUUID(), 'historyRevision');
    this.coinCache.delete(id);
    await meta.delete(`postcard:${id}`);
    await meta.delete(`variant-exposure:${id}`);
    await meta.delete(`fitting-orders:${id}`);
    if ((await meta.get('lastMemberId')) === id) await meta.delete('lastMemberId');
    const snapshots = (await meta.get('snapshots')) as Meta['snapshots'];
    if (snapshots?.length) {
      const kept = withoutMember(snapshots, id);
      await meta.put(kept, 'snapshots');
      if (kept[0]) await meta.put(kept[0].at, 'lastSnapshotAt');
      else await meta.delete('lastSnapshotAt');
    }
    for (const key of await meta.getAllKeys()) {
      if (key.startsWith('board:')) {
        // 删除一个名次会改变整周排名，相关周榜需要联网重算。
        const board = (await meta.get(key)) as Meta[`board:${string}`];
        if (board && boardMembers(board.data).has(id)) await meta.delete(key);
        continue;
      }
      if (
        key.startsWith(`activity:${id}:`) ||
        key.startsWith(pendingPracticeKey(id, '')) ||
        key.startsWith(`postcard-conflict:${id}:`) ||
        key.startsWith(`rain:${id}:`) ||
        key === `variant-exposure:${id}` ||
        key.startsWith(`variant-exposure:${id}:`) ||
        key === `activity-stash:${id}` ||
        key.startsWith(`activity-stash:${id}:`) ||
        key === `creative-drafts:${id}` ||
        key === `family-item-rejections:${id}` ||
        key.startsWith(`creative-drafts:${id}:`)
      )
        await meta.delete(key);
    }
    const items = tx.objectStore('familyItems');
    for (const item of await items.getAll()) if (item.memberId === id) await items.delete(item.id);
    await meta.delete(`posture-tip:${id}`);
    await meta.delete(`key-stats-base:${id}`);
    const checkpoint = (await meta.get('pullCheckpoint')) as Meta['pullCheckpoint'];
    if (checkpoint) await meta.put(withoutPullMembers(checkpoint, new Set([id])), 'pullCheckpoint');
    const dirty = dirtyRevisions((await meta.get('dirtyMembers')) as Meta['dirtyMembers']);
    if (Object.hasOwn(dirty, id)) {
      delete dirty[id];
      await meta.put(dirty, 'dirtyMembers');
    }
    for (const key of ['reconcileMembers', 'uploadRetryUntil'] as const) {
      const values = (await meta.get(key)) as Meta[typeof key];
      if (values && Object.hasOwn(values, id)) {
        delete values[id];
        await meta.put(values, key);
      }
    }
    await tx.objectStore('progress').delete(range);
    await tx.objectStore('keyStats').delete(range);
    await removeMemberHistory(tx, id);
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
  }

  /** 正常写入失败时，尽可能先把完整交付凭证放进家庭库供其他窗口恢复。 */
  async stagePractice(write: PracticeWrite) {
    const { session } = write;
    const clientId = session.clientId ?? session.runId;
    if (!clientId) throw new Error('缺少练习编号');
    const key = pendingPracticeKey(session.profileId, clientId);
    const tx = this.db.transaction(['meta', 'profiles', 'sessions'], 'readwrite');
    await writableProfile(tx, session.profileId);
    const meta = tx.objectStore('meta');
    const [existing, saved] = await Promise.all([
      meta.get(key),
      tx.objectStore('sessions').index('byClient').get(clientId),
    ]);
    if (!existing && !saved?.complete) {
      if (write.mailDelivery) {
        const draft = (await meta.get(`postcard:${session.profileId}`)) as MailDraft | undefined;
        if (!canDeliverMail(draft, write.mailDelivery)) throw new MailDraftConflict();
      }
      await meta.put(write, key);
    }
    await tx.done;
  }

  pendingPractice(): Promise<PracticeWrite[]> {
    return this.db.getAll(
      'meta',
      IDBKeyRange.bound(pendingPracticePrefix, `${pendingPracticePrefix}\uffff`),
    ) as Promise<PracticeWrite[]>;
  }

  pendingActivityPractice(profileId: string, runId: string): Promise<PracticeWrite | undefined> {
    return this.db.get('meta', pendingPracticeKey(profileId, runId)) as Promise<
      PracticeWrite | undefined
    >;
  }

  async loadMailDraft(key: `postcard:${string}`) {
    const tx = this.db.transaction(['meta', 'sessions']);
    const draft = (await tx.objectStore('meta').get(key)) as MailDraft | undefined;
    const saved =
      draft && (await tx.objectStore('sessions').index('byClient').get(draft.run.runId));
    await tx.done;
    // 兼容旧窗口在成绩写入后、邮袋更新前就关闭的情况。
    if (
      draft &&
      saved?.complete &&
      saved.profileId === draft.run.profileId &&
      saved.refId === POSTCARD
    )
      return { ...draft, step: 'delivered' as const, inputs: undefined };
    return draft;
  }

  async saveMailDraft(
    key: `postcard:${string}`,
    draft: MailDraft,
    expected: MailDraftVersion | undefined,
    writer: string,
  ) {
    const profileId = draftOwner(key)!;
    if (draft.run.profileId !== profileId || draft.step === 'delivered')
      throw new MailDraftConflict();
    const tx = this.db.transaction(['meta', 'profiles', 'sessions'], 'readwrite');
    await writableProfile(tx, profileId);
    const meta = tx.objectStore('meta');
    const [previous, delivered, pending] = await Promise.all([
      meta.get(key) as Promise<MailDraft | undefined>,
      tx.objectStore('sessions').index('byClient').get(draft.run.runId),
      meta.get(pendingPracticeKey(profileId, draft.run.runId)),
    ]);
    const saved = { ...draft, revision: crypto.randomUUID(), savedAt: Date.now() };
    const settlingPrevious =
      previous &&
      previous.run.runId !== draft.run.runId &&
      (await meta.get(pendingPracticeKey(profileId, previous.run.runId)));
    if (
      !sameMailDraftVersion(previous, expected) ||
      delivered?.complete ||
      pending ||
      settlingPrevious
    ) {
      if (draft.inputs && Object.values(draft.inputs).some((inputs) => inputs.length))
        await meta.put(saved, `postcard-conflict:${profileId}:${draft.run.runId}:${writer}`);
      await tx.done;
      return;
    }
    await meta.put(saved, key);
    await tx.done;
    return saved;
  }

  async mailConflicts(profileId: string): Promise<MailDraft[]> {
    const prefix = `postcard-conflict:${profileId}:`;
    const rows = (await this.db.getAll(
      'meta',
      IDBKeyRange.bound(prefix, `${prefix}\uffff`),
    )) as MailDraft[];
    return rows.sort((a, b) => (b.savedAt ?? 0) - (a.savedAt ?? 0));
  }

  /** 投递因旧编辑版本失效时，原子移出待结算队列并保留未确认输入。 */
  async retainMailConflict(draft: MailDraft) {
    const { profileId, runId } = draft.run;
    const tx = this.db.transaction(['meta', 'profiles'], 'readwrite');
    await writableProfile(tx, profileId);
    const meta = tx.objectStore('meta');
    const key = pendingPracticeKey(profileId, runId);
    const staged = (await meta.get(key)) as PracticeWrite | undefined;
    for (const [suffix, copy] of [
      ['delivery', draft],
      ['staged-delivery', staged?.mailDelivery],
    ] as const) {
      if (copy?.inputs && Object.values(copy.inputs).some((inputs) => inputs.length))
        await meta.put(
          { ...copy, revision: crypto.randomUUID(), savedAt: Date.now() },
          `postcard-conflict:${profileId}:${runId}:${suffix}`,
        );
    }
    if (staged?.mailDelivery) await meta.delete(key);
    await tx.done;
  }

  /** 交付、进度、奖励和上传队列共用事务。重试返回同一局实际存入的记录。 */
  async commitPractice(write: PracticeWrite) {
    try {
      return await this.commitPracticeOnce(write);
    } catch (error) {
      if (!(error instanceof HistoryProjectionQuotaError)) throw error;
      if (!(await this.history.defer(write.session.profileId))) throw error.cause;
      return this.commitPracticeOnce(write);
    }
  }

  private async commitPracticeOnce(write: PracticeWrite) {
    const submitted = write.session;
    const { profileId } = submitted;
    const tx = this.db.transaction(
      [
        'profiles',
        'sessions',
        'progress',
        'keyStats',
        'outbox',
        'meta',
        'coinRecords',
        ...HISTORY_STORES,
      ],
      'readwrite',
    );
    // A synchronous clone/quota failure must abort writes already queued in this transaction.
    try {
      const profiles = tx.objectStore('profiles');
      const profile = await writableProfile(tx, profileId);
      normalizeProfileWear(profile);
      const sessions = tx.objectStore('sessions');
      const meta = tx.objectStore('meta');
      const clientId = submitted.clientId ?? submitted.runId ?? crypto.randomUUID();
      const pendingKey = pendingPracticeKey(profileId, clientId);
      const [previous, earlier] = await Promise.all([
        sessions.index('byClient').get(clientId),
        submitted.complete
          ? (meta.get(pendingKey) as Promise<PracticeWrite | undefined>)
          : undefined,
      ]);
      if (previous && previous.profileId !== profileId) throw new MissingProfileError();
      const {
        session,
        observations,
        lesson,
        game,
        badgeIds,
        draftKey,
        mailEvidence,
        mailDelivery,
        trackKeys = true,
      } = !previous?.complete && earlier ? earlier : write;
      const mailKey = `postcard:${profileId}` as const;
      if (!previous?.complete && mailDelivery) {
        const draft = (await meta.get(mailKey)) as MailDraft | undefined;
        if (
          mailDelivery.run.profileId !== profileId ||
          mailDelivery.run.runId !== clientId ||
          !canDeliverMail(draft, mailDelivery)
        )
          throw new MailDraftConflict();
      }
      const authoritative = previous?.complete ? previous : earlier?.session;
      const conflict =
        submitted.kind === 'activity' &&
        authoritative !== undefined &&
        !sameActivityEvidence(authoritative, submitted);
      if (!previous?.complete && !earlier && draftKey && session.kind === 'activity') {
        const [main, stash] = await Promise.all([
          meta.get(draftKey) as Promise<ActivityRun | undefined>,
          meta.get(`activity-stash:${profileId}`) as Promise<ActivityStashMap | undefined>,
        ]);
        const submittedDraft = [main, ...readStashedList(stash, session.refId)].find(
          (draft) => draft?.runId === clientId && draft.retryEvidence !== undefined,
        );
        if (
          submittedDraft &&
          !sameActivityEvidence(
            {
              ...session,
              startedAt: submittedDraft.startedAt,
              durationMs: submittedDraft.elapsedMs,
              activity: {
                activityVer: submittedDraft.activityVer,
                seed: submittedDraft.seed,
                params: submittedDraft.params,
                payload: submittedDraft.retryEvidence!,
              },
            },
            session,
          )
        )
          throw new EarlierActivitySubmission(submittedDraft);
      }
      const progressStore = tx.objectStore('progress');
      const lessonId = lesson && ('ref' in lesson ? lesson.ref.id : lesson.rescueFor);
      let progress = lessonId ? await progressStore.get([profileId, lessonId]) : undefined;
      const previouslyCleared = isCleared(progress);
      let record = false;
      let needRescue = false;
      // 只报告本事务实际追加的收藏，不能用开局时的内存档案推断。
      const freshBadgeIds: string[] = [];
      let stats: Record<string, KeyStat> = {};
      const seen = Object.values(previous?.perKey ?? {}).reduce((n, v) => n + v.n, 0);
      const count = Object.values(session.perKey).reduce((n, v) => n + v.n, 0);
      if (previous?.complete || (previous && count < seen)) {
        if (previous.complete && earlier) await meta.delete(pendingKey);
        await tx.done;
        return {
          session: previous,
          progress,
          stats,
          profile,
          freshBadgeIds,
          record,
          needRescue,
          newlyCleared: false,
          conflict,
        };
      }
      const ver = (previous?.ver ?? 0) + 1;
      const keyStatsBase = trackKeys
        ? ((await tx.objectStore('meta').get(`key-stats-base:${profileId}`)) as string | undefined)
        : undefined;
      const updated = {
        ...session,
        clientId,
        ver,
        ...(keyStatsBase && { keyStatsBase }),
        ...(previous && { id: previous.id }),
        ...(session.coral &&
          session.complete && { coralCorrect: coralCorrect(observations, isIme(session)) }),
      };
      updated.id = await sessions.put(updated);
      let historyChange;
      try {
        historyChange = await replaceHistory(tx, updated, updated.id);
      } catch (error) {
        if (error instanceof Error && error.name === 'QuotaExceededError')
          throw new HistoryProjectionQuotaError(error);
        throw error;
      }
      await tx.objectStore('meta').put(crypto.randomUUID(), 'historyRevision');
      await updateCoinRecord(
        tx.objectStore('coinRecords'),
        tx.objectStore('meta'),
        updated,
        updated.id,
      );
      await tx.objectStore('outbox').put({
        clientId,
        ver,
        memberId: profileId,
        rec: { ...uploadShape(updated, observations), ...(mailEvidence && { mailEvidence }) },
        learning: {
          trackKeys,
          ...(lesson && {
            lesson: 'ref' in lesson ? { id: lesson.ref.id, attempt: lesson.attempt } : lesson,
          }),
        },
      });
      if (lesson && lessonId) {
        let next: LessonProgress;
        if ('ref' in lesson) {
          const result = applyAttempt(lesson.ref, progress, lesson.attempt, Date.now());
          next = result.next;
          needRescue = result.needRescue;
        } else next = applyRescueDone(progress, Date.now());
        progress = { ...next, profileId, lessonId };
        await progressStore.put(progress);
      }
      // 权威对账清除未完成草稿的早期按键，下一次存档补回这些观测。
      const resetKeys =
        previous && (previous.keyStatsReset || previous.keyStatsBase !== keyStatsBase);
      const fresh = trackKeys ? observations.slice(resetKeys ? 0 : seen) : [];
      const statStore = tx.objectStore('keyStats');
      const keys = [...new Set(fresh.map((o) => o.key))];
      for (const key of keys) {
        const old = await statStore.get([profileId, key]);
        if (old) stats[key] = old;
      }
      stats = applyObservations(stats, fresh, Date.now());
      for (const key of keys) await statStore.put({ ...stats[key]!, profileId, key });
      let profileChanged = false;
      const coralId = `coral:${session.refId}`;
      if (
        session.coral &&
        session.complete &&
        profile.badges?.[coralId] === undefined &&
        coralCorrect(observations, isIme(session)) >= CORAL_PASS
      ) {
        profile.badges = { ...profile.badges, [coralId]: Date.now() };
        profileChanged = true;
      }
      for (const id of badgeIds ?? []) {
        if (profile.badges?.[id] !== undefined) continue;
        (profile.badges ??= {})[id] = Date.now();
        freshBadgeIds.push(id);
        profileChanged = true;
      }
      if (draftKey) {
        const draft = (await tx.objectStore('meta').get(draftKey)) as
          { runId?: string } | undefined;
        if (draft?.runId === clientId) await tx.objectStore('meta').delete(draftKey);
        // 另一页接手主槽后，原标签页仍可能凭本地回执成功重试。
        if (session.kind === 'activity' && updated.complete) {
          const meta = tx.objectStore('meta');
          const stashKey = `activity-stash:${profileId}` as const;
          const stash = (await meta.get(stashKey)) as ActivityStashMap | undefined;
          if (readStashedList(stash, session.refId).some((d) => d.runId === clientId)) {
            const remaining = removeStashedDraft(stash, session.refId, clientId);
            if (remaining) await meta.put(remaining, stashKey);
            else await meta.delete(stashKey);
          }
        }
      }
      if (game) {
        const best = profile.games?.[game.mode];
        record = game.score > (best?.score ?? 0);
        if (record || (best && game.level > best.level)) {
          profile.games = { ...profile.games, [game.mode]: gameBests(game, best) };
          profileChanged = true;
        }
      }
      if (profileChanged) {
        await profiles.put(profile);
        await markMember(tx.objectStore('meta'), profileId);
      }
      // 结算不必等待整家备份。若页面提前关闭，下次打开家庭库时仍能发现待办。
      if (updated.complete && updated.kind !== 'game')
        await tx.objectStore('meta').put(true, 'snapshotPending');
      if (mailDelivery)
        await meta.put(
          {
            ...mailDelivery,
            step: 'delivered',
            inputs: undefined,
            revision: crypto.randomUUID(),
            savedAt: Date.now(),
          },
          mailKey,
        );
      if (updated.complete && earlier) await meta.delete(pendingKey);
      await tx.done;
      this.history.committed(historyChange);

      return {
        session: updated,
        progress,
        stats,
        profile,
        freshBadgeIds,
        record,
        needRescue,
        newlyCleared: !previouslyCleared && isCleared(progress),
        conflict,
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
    const profile = await writableProfile(tx, id);
    profile.settings = { ...profile.settings, ...patch };
    // 旧档案第一次离线编辑时，先留存最近已下载的资料时间。
    if (profile.memberServerEditedAt === undefined && profile.editedAt !== undefined)
      profile.memberServerEditedAt = profile.editedAt;
    profile.editedAt = Date.now();
    if (patch.sound !== undefined) profile.soundAt = profile.editedAt;
    if (patch.wear !== undefined) profile.wearAt = Math.max(Date.now(), (profile.wearAt ?? 0) + 1);
    if (patch.readingMode !== undefined)
      profile.readingModeAt = Math.max(Date.now(), (profile.readingModeAt ?? 0) + 1);
    await store.put(normalizeProfileWear(profile));
    await markMember(tx.objectStore('meta'), id);
    await tx.done;

    return profile;
  }

  /** 用同一读写事务核对套装和单件，任何一项失效都不写入本机。 */
  async setIslandStyle(
    id: string,
    style: IslandStyle | ((saved?: IslandStyle) => IslandStyle) | undefined,
    purchase?: readonly number[],
    fitting?: FittingChanges,
  ): Promise<Profile> {
    if (purchase !== undefined && !Array.isArray(purchase))
      throw new Error('购买清单无效，请重新选择');
    const confirmed = purchase ? [...purchase] : undefined;
    const singles = fitting && fittingPicks(fitting);
    const tx = this.db.transaction(['profiles', 'coinRecords', 'meta', 'progress'], 'readwrite');
    const store = tx.objectStore('profiles');
    const stored = await writableProfile(tx, id);
    const meta = tx.objectStore('meta');
    const currentOrders = await pendingFitting(meta, id);
    const queued = currentOrders?.pending ?? [];
    const profile = projectFitting(stored, queued);
    const previous = profile.islandStyle;
    const next = typeof style === 'function' ? style(previous && { ...previous }) : style;
    // 只换单件时跳过主题写入，未设置主题与主动还原为 {} 的档案应保持区别。
    if (style === undefined ? !singles : !isIslandStyle(next))
      throw new Error('试装选项无效，请重新选择');
    const needed = next ? missingThemes(next, profile.badges, previous) : [];
    if (needed.length && !confirmed) throw new Error('请先确认购买所选主题');
    // 其他标签页可能已经买过或改穿了旧款。不要用过期确认单替孩子增减购买项目。
    if (
      confirmed &&
      (confirmed.length !== needed.length || needed.some((i) => !confirmed.includes(i)))
    )
      throw new Error('购买清单已变化，请重新确认');
    const now = Date.now();
    const items: (typeof SHOP)[number][] = [];
    if (singles) {
      const wear = normalizeWear(profile.settings.wear);
      for (const { slot, item } of singles.picks) {
        if (!item) {
          delete wear[slot];
          continue;
        }
        Object.assign(wear, { [slot]: item.id });
        if (!ownsShopItem(item.id, profile.badges, needed)) items.push(item);
      }
      if (
        items.length !== singles.purchase.length ||
        items.some((item) => !singles.purchase.includes(item.id))
      )
        throw new Error('购买清单已变化，请重新确认');
      if (items.some((item) => !shopItemAvailable(item, now)))
        throw new Error('装扮已下架，请重新选择');
      if (items.some((item) => 'season' in item)) {
        const harbor = await tx.objectStore('progress').get([id, '3-6']);
        if (harbor?.firstPassedAt === undefined || harbor.firstPassedAt > now)
          throw new Error('通过 3-6 后才能购买季节装扮');
      }
      if (singles.picks.length) {
        profile.settings.wear = wear;
        profile.wearAt = Math.max(now, (profile.wearAt ?? 0) + 1);
      }
      if (singles.clearKeycaps && profile.settings.individualKeycaps) {
        const keycaps = normalizeKeycaps(profile.settings.individualKeycaps);
        for (const [code, state] of Object.entries(keycaps)) {
          if (state.design) keycaps[code] = { design: null, at: Math.max(now, state.at + 1) };
        }
        profile.settings.individualKeycaps = keycaps;
      }
    }
    const hasPurchase = needed.length > 0 || items.length > 0;
    const cloudOrder = hasPurchase && this.db.name.startsWith(`${DB_NAME}-f-`);
    if (hasPurchase) {
      const records = await tx.objectStore('coinRecords').index('byProfile').getAll(id);
      const balance = coinsFor(records, id, profile.badges);
      const price =
        needed.reduce((total, i) => total + themePrices[i]!, 0) +
        items.reduce((total, item) => total + item.price, 0);
      if (balance < price) throw new Error(`还差 ${price - balance} 枚贝壳币，先去练习吧`);
      if (!cloudOrder) {
        const at = Math.max(
          now,
          ...themeItems.map((item) => (profile.badges?.[`own:${item.id}`] ?? 0) + 1),
        );
        for (const i of needed) (profile.badges ??= {})[`own:theme-${i}`] = at;
        for (const item of items) (profile.badges ??= {})[`own:${item.id}`] = now;
      }
    }
    if (next) {
      profile.islandStyle = { ...next };
      profile.islandStyleAt = Math.max(now, (profile.islandStyleAt ?? 0) + 1);
    }
    let pending = queued;
    // 家庭版等待整单回执，本机模式仍在当前事务内直接成交。
    if (cloudOrder) {
      const orderKey = `fitting-orders:${id}` as const;
      if (queued.length >= 20) throw new Error('还有装扮待家庭确认，请联网同步后再购买');
      const order: FittingOrder = {
        id: crypto.randomUUID(),
        at: now,
        items: [...needed.map((i) => `theme-${i}`), ...items.map(({ id }) => id)],
        ...(singles?.picks.length && { wearAt: profile.wearAt, wear: profile.settings.wear }),
        ...(next && { islandStyleAt: profile.islandStyleAt, islandStyle: profile.islandStyle }),
      };
      pending = [...queued, order];
      await meta.put(queued.length ? { ...currentOrders, pending } : { pending }, orderKey);
    }
    // 旧窗口读取同一库时，只能上传已经确认的购买拥有标记。
    const durable = pending.length ? { ...profile, badges: stored.badges } : profile;
    await store.put(normalizeProfileWear(durable));
    await markMember(meta, id);
    await tx.done;
    return projectFitting(durable, pending);
  }

  /** Buy and apply exactly one design to one physical key, or remove that key's decoration. */
  async applyIndividualKeycap(id: string, code: string, design: KeycapId | null) {
    const item = keycapItem(design);
    if (!isKeycapCode(code) || (design !== null && !item)) throw new Error('键帽选项无效');
    const tx = this.db.transaction(['profiles', 'coinRecords', 'meta'], 'readwrite');
    const store = tx.objectStore('profiles');
    const profile = await writableProfile(tx, id);
    const held = (await pendingFitting(tx.objectStore('meta'), id))?.pending ?? [];
    const keycaps = normalizeKeycaps(profile.settings.individualKeycaps);
    const previous = keycaps[code];
    if ((previous?.design ?? null) === design) {
      await tx.done;
      return { profile: projectFitting(profile, held), spent: 0 };
    }

    const now = Date.now();
    let spent = 0;
    if (item) {
      const badge = keycapBadge(code, item.id);
      if (!Object.hasOwn(profile.badges ?? {}, badge)) {
        const records = await tx.objectStore('coinRecords').index('byProfile').getAll(id);
        const balance = coinsFor(records, id, projectFitting(profile, held).badges);
        if (balance < item.price) throw new Error(`还差 ${item.price - balance} 枚贝壳币`);
        (profile.badges ??= {})[badge] = now;
        spent = item.price;
      }
    }
    keycaps[code] = { design, at: Math.max(now, (previous?.at ?? 0) + 1) };
    profile.settings.individualKeycaps = keycaps;
    await store.put(profile);
    await markMember(tx.objectStore('meta'), id);
    await tx.done;
    return { profile: projectFitting(profile, held), spent };
  }

  /** 同一成员只保留一件心愿。 */
  async setWish(id: string, wish: string | undefined) {
    const tx = this.db.transaction(['profiles', 'meta'], 'readwrite');
    const store = tx.objectStore('profiles');
    const profile = await writableProfile(tx, id);
    profile.wish = wish;
    profile.wishAt = Math.max(Date.now(), (profile.wishAt ?? 0) + 1);
    await store.put(profile);
    await markMember(tx.objectStore('meta'), id);
    await tx.done;
    return profile;
  }

  /** 保存去重后的展示板，使用独立时间戳同步。 */
  async saveShowcase(profileId: string, showcase: readonly string[]): Promise<Profile> {
    const tx = this.db.transaction(['profiles', 'meta'], 'readwrite');
    const store = tx.objectStore('profiles');
    const profile = await writableProfile(tx, profileId);
    profile.showcase = [
      ...new Set(showcase.filter((item) => typeof item === 'string' && item.length > 0)),
    ].slice(0, SHOWCASE_LIMIT);
    profile.showcaseAt = Math.max(Date.now(), (profile.showcaseAt ?? 0) + 1);
    await store.put(normalizeProfileWear(profile));
    await markMember(tx.objectStore('meta'), profileId);
    await tx.done;
    return profile;
  }

  /** 更新差事完成记录与今日跳过标记，done 取最早时间戳。 */
  async updateErrands(
    profileId: string,
    patch: { doneId?: string; doneAt?: number; dismissKey?: string; dismissYmd?: string },
  ): Promise<Profile> {
    const tx = this.db.transaction(['profiles', 'meta'], 'readwrite');
    const store = tx.objectStore('profiles');
    const profile = await writableProfile(tx, profileId);
    const prev = profile.errands ?? {};
    const done = { ...prev.done };
    const dismissedDay = { ...prev.dismissedDay };
    let changed = false;
    if (patch.doneId) {
      const at = patch.doneAt ?? Date.now();
      const existing = done[patch.doneId];
      if (existing === undefined || at < existing) {
        done[patch.doneId] = at;
        changed = true;
      }
    }
    if (patch.dismissKey) {
      const day = patch.dismissYmd ?? ymd(Date.now());
      if (dismissedDay[patch.dismissKey] !== day) {
        dismissedDay[patch.dismissKey] = day;
        changed = true;
      }
    }
    if (changed) {
      profile.errands = {
        ...(Object.keys(done).length > 0 && { done }),
        ...(Object.keys(dismissedDay).length > 0 && { dismissedDay }),
      };
      profile.errandsAt = Math.max(Date.now(), (profile.errandsAt ?? 0) + 1);
      await store.put(normalizeProfileWear(profile));
      await markMember(tx.objectStore('meta'), profileId);
      if (patch.doneId) await tx.objectStore('meta').put(true, 'snapshotPending');
    }
    await tx.done;
    return normalizeProfileWear(profile);
  }

  /** 同一事务读取历史和购买标记，防止多个标签页同时用掉同一笔币。 */
  async buyItem(id: string, item: (typeof SHOP)[number]) {
    const tx = this.db.transaction(['profiles', 'coinRecords', 'meta', 'progress'], 'readwrite');
    const profiles = tx.objectStore('profiles');
    const profile = await writableProfile(tx, id);
    normalizeProfileWear(profile);
    const key = `own:${item.id}`;
    const held = (await pendingFitting(tx.objectStore('meta'), id))?.pending ?? [];
    const budget = projectFitting(profile, held);
    if (!ownsShopItem(item.id, budget.badges)) {
      const records = await tx.objectStore('coinRecords').index('byProfile').getAll(id);
      const at = Date.now();
      const unlocked =
        !('season' in item) ||
        (await tx.objectStore('progress').get([id, '3-6']))?.firstPassedAt !== undefined;
      if (
        !unlocked ||
        !shopItemAvailable(item, at) ||
        coinsFor(records, id, budget.badges) < item.price
      ) {
        await tx.done;
        return undefined;
      }
      profile.badges = { ...profile.badges, [key]: at };
      await profiles.put(profile);
      await markMember(tx.objectStore('meta'), id);
    }
    await tx.done;
    return projectFitting(profile, held);
  }

  /** 在最新档案上切换单件已拥有的物品，省略物品则摘下整套。 */
  async toggleWear(id: string, item?: (typeof SHOP)[number]) {
    const tx = this.db.transaction(['profiles', 'meta'], 'readwrite');
    const profiles = tx.objectStore('profiles');
    const profile = await writableProfile(tx, id);
    if (item && !ownsShopItem(item.id, profile.badges)) {
      await tx.done;
      return undefined;
    }
    const wear = item ? normalizeWear(profile.settings.wear) : {};
    if (item) {
      if (wear[item.slot] === item.id) delete wear[item.slot];
      else Object.assign(wear, { [item.slot]: item.id });
    }
    profile.settings.wear = wear;
    profile.wearAt = Math.max(Date.now(), (profile.wearAt ?? 0) + 1);
    await profiles.put(profile);
    await markMember(tx.objectStore('meta'), id);
    await tx.done;
    return profile;
  }

  /** Merge only the newly earned badges, preserving edits and records from other tabs. */
  async awardBadges(id: string, ids: string[]) {
    const tx = this.db.transaction(['profiles', 'meta'], 'readwrite');
    const store = tx.objectStore('profiles');
    const p = await writableProfile(tx, id);
    normalizeProfileWear(p);
    const fresh = ids.filter((key) => p.badges?.[key] === undefined);
    if (fresh.length) {
      p.badges = { ...p.badges, ...Object.fromEntries(fresh.map((key) => [key, Date.now()])) };
      await store.put(p);
      await markMember(tx.objectStore('meta'), id);
      // 其他窗口可能已备份成绩并销标；最新备份还需包含结算后追加的勋章。
      await tx.objectStore('meta').put(true, 'snapshotPending');
    }
    await tx.done;

    return { profile: p, fresh };
  }

  /** 每个家庭库保留最近八周，断线后仍能翻看。 */
  async cacheBoard(key: `board:${string}`, value: NonNullable<Meta[typeof key]>) {
    const tx = this.db.transaction(['meta', 'profiles'], 'readwrite');
    const meta = tx.objectStore('meta');
    // 删除前发出的排行请求可能更晚返回，不让已删成员再次进入离线缓存。
    const members = new Set(await tx.objectStore('profiles').getAllKeys());
    if ([...boardMembers(value.data)].some((id) => !members.has(id))) return tx.done;
    const old = (await meta.get(key)) as Meta[typeof key];
    if (!old || old.at <= value.at) await meta.put(value, key);
    const keys = (await meta.getAllKeys()).filter((entry) => entry.startsWith('board:')).sort();
    for (const entry of keys.slice(0, -8)) await meta.delete(entry);
    await tx.done;
  }

  // ---- meta ----
  async getMeta<K extends keyof Meta>(k: K): Promise<Meta[K]> {
    return (await this.db.get('meta', k)) as Meta[K];
  }

  async setMeta<K extends keyof Meta>(k: K, v: Meta[K]): Promise<void> {
    const id = k === 'lastMemberId' && typeof v === 'string' ? v : draftOwner(k);
    if (!id) {
      await this.db.put('meta', v, k);
      return;
    }
    const tx = this.db.transaction('meta', 'readwrite');
    await checkWritable(tx.store, id);
    await tx.store.put(v, k);
    await tx.done;
  }

  /** 家长主动导出只读当前家庭库。 */
  async exportAll(): Promise<ExportData> {
    const tx = this.db.transaction(['profiles', 'progress', 'sessions', 'keyStats'], 'readonly');
    const [data] = await Promise.all([readExport(tx), tx.done]);
    return data;
  }

  /** 局数无法反映重放证据和旧快照的大小。自动备份只向线程传库名和版本。 */
  async snapshot(onlyIfPending = false): Promise<void> {
    if (onlyIfPending && typeof Worker !== 'undefined' && (await backgroundSnapshot(this.db)))
      return;
    await writeSnapshot(this.db, onlyIfPending);
  }
}
