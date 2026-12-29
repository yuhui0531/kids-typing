// 本地家庭档案、练习进度与待同步记录的事务。by AI.Coding
import { normalizeProfileWear, readExport, writeSnapshot, type ExportData } from './snapshot';
import { backgroundSnapshot } from './snapshot-client';
export { SNAPSHOT_KEEP, type ExportData } from './snapshot';
import { COLLECTIONS } from '../activities/index';
import { mergeVariantExposureMaps } from '../content/island-badges';
import {
  readStashedList,
  removeStashedDraft,
  upsertStashedDraft,
  type ActivityStashMap,
} from '../engine/stash';
import type { ActivityRun, FamilyItem, Json, VariantExposure } from '../activities/types';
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
import { projectCoinRecord, type CoinRow } from './db';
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
import { CHALLENGE_ID } from '../content/lessons';
import {
  coinsFor,
  normalizeWear,
  ownsShopItem,
  SHOP,
  shopItemAvailable,
  type Wear,
} from '../engine/combo';
import { coralCorrect, CORAL_PASS } from '../engine/coral';
import { isIme } from '../engine/metrics';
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
  game?: { mode: string; level: number; score: number };
}

export type MemberStateAck = Pick<
  Profile,
  | 'id'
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
};

export interface FamilyItemAck {
  id: string;
  ver: number;
  item?: FamilyItem;
  reason?: string;
}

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

export class MissingProfileError extends Error {
  constructor() {
    super('这个档案已经移除，请重新选择档案');
  }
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
] as const;
type StoreNames = (typeof FAMILY_STORES)[number][];
type MetaStore = IDBPObjectStore<Schema, StoreNames, 'meta', 'readwrite'>;
type CoinStore = IDBPObjectStore<Schema, StoreNames, 'coinRecords', 'readwrite'>;

type DirtyMember = { profile: Profile; revision: string };

/** 成员锁挂在当前家庭库。写入前与业务数据共用事务，不能先读后开写事务。 */
async function memberDeletions(meta: MetaStore) {
  return ((await meta.get('memberDeletions')) as Meta['memberDeletions']) ?? {};
}

/** 保护期内允许稍后重试；只有已确认删除的档案才让旧窗口放弃待写记录。 */
async function checkWritable(meta: MetaStore, id: string) {
  const guard = (await memberDeletions(meta))[id];
  if (guard === 'removed') throw new MissingProfileError();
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
  const base: Profile = {
    ...remote,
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
  constructor(readonly db: DB) {}

  // ---- 档案 ----
  async listProfiles(): Promise<Profile[]> {
    return (await this.db.getAll('profiles')).map(normalizeProfileWear);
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
    for (const [id, revision] of Object.entries(dirty)) {
      if (pending.has(id)) continue;
      const profile = await profiles.get(id);
      if (profile) {
        const exp = (await meta.get(`variant-exposure:${id}`)) as
          Record<string, VariantExposure> | undefined;
        ready.push({
          profile: {
            ...normalizeProfileWear(profile),
            ...(exp && Object.keys(exp).length > 0 && { variantExposure: exp }),
          },
          revision,
        });
      }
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
      const local = await profiles.get(remote.id);
      if (!entry || !local) continue;
      const { profile: sent, revision } = entry;
      if (dirty[remote.id] === undefined) continue;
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
      if (local.wearAt === sent.wearAt) {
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
      if (styleConfirmed && local.islandStyleAt === sent.islandStyleAt) {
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
      await profiles.put(normalizeProfileWear(local));
      if (dirty[remote.id] === revision && (sent.islandStyle === undefined || styleConfirmed))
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

  private historyEpoch = 0;
  private historyCache?: {
    profileId: string;
    revision?: string;
    count: number;
    rows: WeakRef<readonly SessionRec[]>;
  };

  /** 旧版窗口原位覆盖记录不会写版本。收到数据变更通知后，连在途的读取也失效。 */
  invalidateProgressSessions() {
    this.historyEpoch++;
    this.historyCache = undefined;
  }

  /** 仅进步页往返复用。只弱引用最后一个成员的历史，不缓存随日期变化的统计结果。 */
  async progressSessions(profileId: string): Promise<readonly SessionRec[]> {
    if (typeof WeakRef === 'undefined') return this.listSessions(profileId);
    const epoch = this.historyEpoch;
    const tx = this.db.transaction(['meta', 'sessions']);
    const sessions = tx.objectStore('sessions');
    // 版本和明细在同一读事务中检验。总条数也能识别旧版窗口追加的记录。
    const [revision, count] = await Promise.all([
      tx.objectStore('meta').get('historyRevision') as Promise<Meta['historyRevision']>,
      sessions.count(),
    ]);
    const cached = this.historyCache;
    if (cached?.profileId === profileId && cached.revision === revision && cached.count === count) {
      const rows = cached.rows.deref();
      if (rows) {
        await tx.done;
        return rows;
      }
    }
    const rows = await sessions
      .index('byProfile')
      .getAll(IDBKeyRange.bound([profileId, 0], [profileId, Infinity]));
    await tx.done;
    if (epoch === this.historyEpoch)
      this.historyCache = { profileId, revision, count, rows: new WeakRef(rows) };
    return rows;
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
    return complete ? undefined : draft;
  }

  /** 同一局只前进，另一局以开局时间为准；已结算的草稿不复活。 */
  async saveRainDraft(key: `rain:${string}`, draft: RainDraft) {
    const tx = this.db.transaction(['meta', 'sessions'], 'readwrite');
    const meta = tx.objectStore('meta');
    await checkWritable(meta, draftOwner(key)!);
    const previous = (await meta.get(key)) as RainDraft | undefined;
    const session = await tx.objectStore('sessions').index('byClient').get(draft.runId);
    const newer =
      previous?.runId === draft.runId
        ? draft.elapsed > previous.elapsed ||
          (draft.elapsed === previous.elapsed &&
            draft.evidence.events.length > previous.evidence.events.length)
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
    await checkWritable(tx.store, draftOwner(key)!);
    const current = (await tx.store.get(key)) as ActivityRun | undefined;
    if (current?.runId === runId && current.retryEvidence === undefined) await tx.store.delete(key);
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
    const tx = this.db.transaction(['sessions', 'outbox', 'meta'], 'readwrite');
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
    if (waiting || (draft?.runId === clientId && draft.retryEvidence !== undefined)) {
      await tx.done;
      throw new Error('活动已经交付，请先重新结算。');
    }
    while (cursor) {
      if (cursor.value.complete) hasComplete = true;
      else {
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

  /** 旧确认不能覆盖上传途中产生的新本地修改。 */
  async ackFamilyItems(acks: readonly FamilyItemAck[]) {
    const tx = this.db.transaction('familyItems', 'readwrite');
    for (const ack of acks) {
      const local = await tx.store.get(ack.id);
      if (!local?.pending || ack.reason === 'pin required' || ack.reason === 'family item limit')
        continue;
      if (local.packBeforeDelete?.ver === ack.ver && !ack.item) {
        // 卡包校验永久失败时仍可送出墓碑，避免快照堵塞其余队列。
        const { packBeforeDelete: _snapshot, ...rest } = local;
        await tx.store.put(rest);
        continue;
      }
      const remote = newerFamilyItem(local.remote, ack.item);
      if (remote?.deleted || (remote && local.ver === ack.ver)) await tx.store.put(remote);
      else if (local.ver === ack.ver) await tx.store.delete(ack.id);
      else if (remote && remote !== local.remote) await tx.store.put({ ...local, remote });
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
      ['sessions', 'progress', 'keyStats', 'outbox', 'coinRecords', 'meta'],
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
        sid.then((id) =>
          updateCoinRecord(tx.objectStore('coinRecords'), tx.objectStore('meta'), session, id),
        ),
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

  async runSyncStatus(clientId: string): Promise<'pending' | 'rejected' | 'synced' | undefined> {
    const tx = this.db.transaction(['outbox', 'sessions']);
    const [pending, session] = await Promise.all([
      tx.objectStore('outbox').getKey(clientId),
      tx.objectStore('sessions').index('byClient').get(clientId),
    ]);
    await tx.done;
    if (pending !== undefined) return 'pending';
    if (session) return session.syncRejection ? 'rejected' : 'synced';
  }

  /** 还没上传的练习条数 */
  countOutbox(): Promise<number> {
    return this.db.count('outbox');
  }

  /** 只清理已确认的版本，返回实际处理的拒绝原因，供同步界面提示。 */
  async ackOutbox(
    acks: readonly { clientId: string; ver: number; reason?: string }[],
  ): Promise<string[]> {
    const tx = this.db.transaction(['outbox', 'sessions', 'coinRecords', 'meta'], 'readwrite');
    const outbox = tx.objectStore('outbox');
    const sessions = tx.objectStore('sessions');
    const rejections: string[] = [];
    for (const a of acks) {
      const cur = await outbox.get(a.clientId);
      if (!cur || cur.ver > a.ver) continue;
      if (a.reason) {
        const session = await sessions.index('byClient').get(a.clientId);
        if (session) {
          const rejected = { ...session, syncRejection: a.reason };
          const id = await sessions.put(rejected);
          await updateCoinRecord(
            tx.objectStore('coinRecords'),
            tx.objectStore('meta'),
            rejected,
            id,
          );
        }
        rejections.push(a.reason);
      }
      await outbox.delete(a.clientId);
    }
    if (rejections.length) await tx.objectStore('meta').put(crypto.randomUUID(), 'historyRevision');
    await tx.done;
    return rejections;
  }

  /**
   * 写入下载结果（一个事务）。服务端是唯一可信源：成员、进度、熟练度、记录都以它为准；
   * 但还有记录没上传完的成员，先不覆盖进度和熟练度（等上传后的下一次下载）。
   * 写入了业务数据才返回别的设备上新完成的记录条数（按成员）。
   */
  async applyPull(p: {
    members: Profile[];
    progress: ProgressRec[];
    keyStats: KeyStatRec[];
    records: (Omit<SessionRec, 'profileId' | 'perKey'> & {
      memberId: string;
      perKey?: SessionRec['perKey'];
    })[];
    deleted: string[];
    familyItems?: FamilyItem[];
    cursor: number;
  }): Promise<Record<string, number> | undefined> {
    const tx = this.db.transaction(FAMILY_STORES, 'readwrite');
    const meta = tx.objectStore('meta');
    // 多个标签页共享库，响应顺序可能与请求顺序不同。同游标允许重放上次跳过的档案。
    const [previous, incomplete] = await Promise.all([
      meta.get('pullCursor') as Promise<Meta['pullCursor']>,
      meta.get('pendingPullCursor') as Promise<Meta['pendingPullCursor']>,
    ]);
    if (p.cursor < Math.max(previous ?? 0, incomplete ?? 0)) {
      await tx.done;
      return;
    }
    const pending = new Set((await tx.objectStore('outbox').getAll()).map((o) => o.memberId));
    const profiles = tx.objectStore('profiles');
    const guards = await memberDeletions(meta);
    let skipped = false;
    // 旧窗口可能最后才收到删除前的增量。已删数据永久跳过，核对中的数据稍后重拉。
    const protectedMember = (id: string) => {
      const guard = guards[id];
      if (guard === 'removed') return true;
      if (!guard || guard.until <= Date.now()) return false;
      skipped = true;
      return true;
    };
    for (const m of p.members) {
      if (protectedMember(m.id)) continue;
      await profiles.put(mergeMember(await profiles.get(m.id), m));
      if (m.variantExposure && typeof m.variantExposure === 'object') {
        const expKey = `variant-exposure:${m.id}` as const;
        const prevExp = (await meta.get(expKey)) as Record<string, VariantExposure> | undefined;
        const mergedExp = mergeVariantExposureMaps(prevExp, m.variantExposure);
        if (Object.keys(mergedExp).length > 0) await meta.put(mergedExp, expKey);
      }
    }
    // 跳过了的进度：游标不前进，下次还会再拉到
    let changed = p.members.length > 0 || p.deleted.length > 0;
    for (const x of p.progress) {
      if (protectedMember(x.profileId)) continue;
      if (pending.has(x.profileId)) skipped = true;
      else {
        await tx.objectStore('progress').put(x);
        changed = true;
      }
    }
    for (const x of p.keyStats) {
      if (protectedMember(x.profileId)) continue;
      if (pending.has(x.profileId)) skipped = true;
      else {
        await tx.objectStore('keyStats').put(x);
        changed = true;
      }
    }
    const byClient = tx.objectStore('sessions').index('byClient');
    const fresh: Record<string, number> = {};
    if (p.records.length) await meta.put(crypto.randomUUID(), 'historyRevision');
    for (const { memberId, ...r } of p.records) {
      if (protectedMember(memberId)) continue;
      const cur = await byClient.get(r.clientId!);
      if (cur && (cur.ver ?? 0) > (r.ver ?? 0)) continue;
      if (r.complete && !cur?.complete) fresh[memberId] = (fresh[memberId] ?? 0) + 1;
      const session = {
        ...r,
        ...(cur?.id !== undefined && { id: cur.id }),
        profileId: memberId,
        perKey: r.perKey ?? cur?.perKey ?? {},
      };
      const id = await tx.objectStore('sessions').put(session);
      await updateCoinRecord(tx.objectStore('coinRecords'), tx.objectStore('meta'), session, id);
      changed = true;
    }
    const items = tx.objectStore('familyItems');
    for (const item of p.familyItems ?? []) {
      if (protectedMember(item.memberId)) continue;
      const local = await items.get(item.id);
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
    for (const id of p.deleted) {
      await this.removeMember(tx, id);
      delete fresh[id];
    }
    if (skipped) {
      await meta.put(p.cursor, 'pendingPullCursor');
    } else {
      if (p.cursor > (previous ?? 0)) await meta.put(p.cursor, 'pullCursor');
      if (incomplete !== undefined) await meta.delete('pendingPullCursor');
    }
    await tx.done;
    return changed ? fresh : undefined;
  }

  /** 最终复核到删除期间只占用当前成员。网络请求不持有数据库事务，崩溃后最长一分钟恢复。 */
  async deleteAfterConfirmation(id: string, confirm: (until: number) => Promise<boolean>) {
    const tx = this.db.transaction('meta', 'readwrite');
    const guards = await memberDeletions(tx.store);
    const previous = guards[id];
    if (previous === 'removed') throw new MissingProfileError();
    if (previous && previous.until > Date.now()) throw new Error('其他窗口正在处理这个档案');
    const owner = crypto.randomUUID();
    const until = Date.now() + 60000;
    await tx.store.put({ ...guards, [id]: { owner, until } }, 'memberDeletions');
    await tx.done;
    let removed = false;
    try {
      if (!(await confirm(until))) return false;
      await this.dropProfile(id, owner);
      removed = true;
      return true;
    } finally {
      if (!removed) {
        // 取消、复核失败和网络中断只释放本次占用，不影响接手的窗口或已确认的删除。
        const release = this.db.transaction('meta', 'readwrite');
        const current = await memberDeletions(release.store);
        const guard = current[id];
        if (guard && guard !== 'removed' && guard.owner === owner) {
          delete current[id];
          await release.store.put(current, 'memberDeletions');
        }
        await release.done;
      }
    }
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
        key.startsWith(`rain:${id}:`) ||
        key === `variant-exposure:${id}` ||
        key.startsWith(`variant-exposure:${id}:`) ||
        key === `activity-stash:${id}` ||
        key.startsWith(`activity-stash:${id}:`) ||
        key === `creative-drafts:${id}` ||
        key.startsWith(`creative-drafts:${id}:`)
      )
        await meta.delete(key);
    }
    const items = tx.objectStore('familyItems');
    for (const item of await items.getAll()) if (item.memberId === id) await items.delete(item.id);
    await meta.delete(`posture-tip:${id}`);
    const dirty = dirtyRevisions((await meta.get('dirtyMembers')) as Meta['dirtyMembers']);
    if (Object.hasOwn(dirty, id)) {
      delete dirty[id];
      await meta.put(dirty, 'dirtyMembers');
    }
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
  }

  /** Read and update mutable learning state in the same transaction across all tabs. */
  async commitPractice(write: PracticeWrite) {
    const {
      session,
      observations,
      lesson,
      game,
      badgeIds,
      draftKey,
      mailEvidence,
      trackKeys = true,
    } = write;
    const { profileId } = session;
    const tx = this.db.transaction(
      ['profiles', 'sessions', 'progress', 'keyStats', 'outbox', 'meta', 'coinRecords'],
      'readwrite',
    );
    // A synchronous clone/quota failure must abort writes already queued in this transaction.
    try {
      const profiles = tx.objectStore('profiles');
      const profile = await writableProfile(tx, profileId);
      normalizeProfileWear(profile);
      const sessions = tx.objectStore('sessions');
      const clientId = session.clientId ?? session.runId ?? crypto.randomUUID();
      const previous = await sessions.index('byClient').get(clientId);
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
        };
      }
      const ver = (previous?.ver ?? 0) + 1;
      const updated = {
        ...session,
        clientId,
        ver,
        ...(previous && { id: previous.id }),
        ...(session.coral &&
          session.complete && { coralCorrect: coralCorrect(observations, isIme(session)) }),
      };
      updated.id = await sessions.put(updated);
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
      const fresh = trackKeys ? observations.slice(seen) : [];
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
      await tx.done;

      return {
        session: updated,
        progress,
        stats,
        profile,
        freshBadgeIds,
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
    const profile = await writableProfile(tx, id);
    profile.settings = { ...profile.settings, ...patch };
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
    const profile = await writableProfile(tx, id);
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
    if (needed.length || items.length) {
      const records = await tx.objectStore('coinRecords').index('byProfile').getAll(id);
      const balance = coinsFor(records, id, profile.badges);
      const price =
        needed.reduce((total, i) => total + themePrices[i]!, 0) +
        items.reduce((total, item) => total + item.price, 0);
      if (balance < price) throw new Error(`还差 ${price - balance} 枚贝壳币，先去练习吧`);
      // 同一笔混搭中的主题共用时间，服务端据此整组确认。连续两笔即使同毫秒也分开。
      const at = Math.max(
        now,
        ...themeItems.map((item) => (profile.badges?.[`own:${item.id}`] ?? 0) + 1),
      );
      for (const i of needed) (profile.badges ??= {})[`own:theme-${i}`] = at;
      // 季节商品按实际购买时点校验。心愿沿用拥有标记隐藏，拒购后可自动恢复。
      for (const item of items) (profile.badges ??= {})[`own:${item.id}`] = now;
    }
    if (next) {
      profile.islandStyle = { ...next };
      profile.islandStyleAt = Math.max(now, (profile.islandStyleAt ?? 0) + 1);
    }
    await store.put(normalizeProfileWear(profile));
    await markMember(tx.objectStore('meta'), id);
    await tx.done;
    return profile;
  }

  /** Buy and apply exactly one design to one physical key, or remove that key's decoration. */
  async applyIndividualKeycap(id: string, code: string, design: KeycapId | null) {
    const item = keycapItem(design);
    if (!isKeycapCode(code) || (design !== null && !item)) throw new Error('键帽选项无效');
    const tx = this.db.transaction(['profiles', 'coinRecords', 'meta'], 'readwrite');
    const store = tx.objectStore('profiles');
    const profile = await writableProfile(tx, id);
    const keycaps = normalizeKeycaps(profile.settings.individualKeycaps);
    const previous = keycaps[code];
    if ((previous?.design ?? null) === design) {
      await tx.done;
      return { profile, spent: 0 };
    }

    const now = Date.now();
    let spent = 0;
    if (item) {
      const badge = keycapBadge(code, item.id);
      if (!Object.hasOwn(profile.badges ?? {}, badge)) {
        const records = await tx.objectStore('coinRecords').index('byProfile').getAll(id);
        const balance = coinsFor(records, id, profile.badges);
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
    return { profile, spent };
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
    if (!ownsShopItem(item.id, profile.badges)) {
      const records = await tx.objectStore('coinRecords').index('byProfile').getAll(id);
      const at = Date.now();
      const unlocked =
        !('season' in item) ||
        (await tx.objectStore('progress').get([id, '3-6']))?.firstPassedAt !== undefined;
      if (
        !unlocked ||
        !shopItemAvailable(item, at) ||
        coinsFor(records, id, profile.badges) < item.price
      ) {
        await tx.done;
        return undefined;
      }
      profile.badges = { ...profile.badges, [key]: at };
      await profiles.put(profile);
      await markMember(tx.objectStore('meta'), id);
    }
    await tx.done;
    return profile;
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

  /** 大档案自动备份由独立线程读写同一家庭库，不把历史和快照传回界面。 */
  async snapshot(onlyIfPending = false): Promise<void> {
    // 约五千条时，整家历史及三份旧快照的编解码已接近一帧。小档案省去启动线程的开销。
    if (
      onlyIfPending &&
      typeof Worker !== 'undefined' &&
      (await this.db.count('sessions')) >= 4000
    ) {
      if (await backgroundSnapshot(this.db)) return;
    }
    await writeSnapshot(this.db, onlyIfPending);
  }
}
