// IndexedDB 封装（design.md 3.5）：本机小库 kids-typing 只记当前家庭和令牌；登录的家庭各用一个 kids-typing-f-<familyId>（family-design 1.5）。by AI.Coding

import type {
  ActivityEvidence,
  ActivityRun,
  FamilyItem,
  Json,
  VariantExposure,
} from '../activities/types';
import type { ActiveInterval } from '../engine/active-intervals';
import type { RainEvidence } from '../engine/rain';
import { deleteDB, openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { KeyStat } from '../engine/adaptive';
import type { IslandStyle } from '../engine/island-style';
import type { AvatarFrame, NicknameColor } from '../engine/member-appearance';
import type { KeycapStates } from '../engine/individual-keycaps';
import type { LessonProgress } from '../engine/progress';
import type { Posture, PostureCheck } from '../engine/posture';
import { isCoinCandidate, islandCoinStage, type CoinRecord, type Wear } from '../engine/combo';
import type { HistoryDay, HistoryRow, HistoryUse } from './history';

export const DB_NAME = 'kids-typing';
export const DB_VERSION = 7;
export const DEFERRED_RECONCILE = 'deferred:';
export const familyDbName = (familyId: string) => `${DB_NAME}-f-${familyId}`;

/** 家庭模式试衣间确认单，主题和单件以同一订单重传。 */
export interface FittingOrder {
  id: string;
  at: number;
  items: string[];
  /** 保留待确认搭配，旧窗口只会看到公共档案内已经确认的拥有标记。 */
  wear?: Wear;
  wearAt?: number;
  islandStyle?: IslandStyle;
  islandStyleAt?: number;
}

/** 回执记录实付金额，服务端确认前显示待确认。 */
export interface FittingOrderReceipt {
  id: string;
  status: 'accepted' | 'insufficient-balance' | 'item-unavailable' | 'invalid-order';
  spent: number;
}

/** 本轮待确认订单已返回的结果。只保留汇总，避免重复回执扩大本机记录。 */
export interface FittingOrderSummary {
  accepted: number;
  rejected: number;
  spent: number;
  reasons: Partial<Record<Exclude<FittingOrderReceipt['status'], 'accepted'>, number>>;
}

export interface Profile {
  id: string;
  /** 还原的快照中未找到此成员，也没有删除记录。保留本机数据供家长核对。 */
  recoveryLocalOnly?: true;
  name?: string;
  avatar: string;
  createdAt: number;
  /** 最近一次改名字、头像或设置的时间（云同步时以最近改过的为准） */
  editedAt?: number;
  /** 服务端成员行的单调版本，防止迟到的编辑回执覆盖已下载的资料。 */
  memberVersion?: number;
  /** 旧协议的最后一次服务端编辑时间，独立于本机改音效的时间。 */
  memberServerEditedAt?: number;
  settings: {
    sound: boolean;
    voice: boolean;
    animations: boolean;
    nicknameColor?: NicknameColor;
    avatarFrame?: AvatarFrame;
    /** 家长区开关：每个键都马上提示，不按熟练度减弱 */
    alwaysHint?: boolean;
    /** 家长区：练习时双手自动演示指法（默认开） */
    handDemo?: boolean;
    /** 演示速度（默认 slow） */
    demoSpeed?: 'slow' | 'mid' | 'fast';
    /** 双手不透明度 0.4~1（默认 0.75） */
    handOpacity?: number;
    wear?: Wear;
    individualKeycaps?: KeycapStates;
    /** 默认开启，用于英文练习。 */
    startChord?: boolean;
    checkShiftSide?: boolean;
    postureChecks?: PostureCheck[];
    readingMode?: 'visual' | 'short';
  };
  /** 各种游戏的最好成绩（按玩法 id） */
  games?: Record<string, { level: number; score: number }>;
  /** 得到的勋章：id → 得到的时间 */
  badges?: Record<string, number>;
  /** 家庭模式：加入平台的时间、孩子改音效的时间 */
  joinedAt?: number;
  soundAt?: number;
  /** 装扮独立合并，离线换装时保留家长设置。 */
  wearAt?: number;
  /** 试装间与已购装扮分开保存，空对象代表主动还原。 */
  islandStyle?: IslandStyle;
  islandStyleAt?: number;
  wish?: string | null;
  wishAt?: number;
  readingModeAt?: number;
  errands?: { done?: Record<string, number>; dismissedDay?: Record<string, string> };
  errandsAt?: number;
  showcase?: string[];
  showcaseAt?: number;
  variantExposure?: Record<string, VariantExposure>;
}

export interface ProgressRec extends LessonProgress {
  profileId: string;
  lessonId: string;
}

export interface SessionRec extends Partial<import('../content/challenge').ChallengeSnapshot> {
  activity?: ActivityEvidence;
  activityPassed?: boolean;
  activityRewardVer?: number;
  activeIntervals?: ActiveInterval[];
  rain?: RainEvidence;
  rainLevel?: number;
  rainCorrectChars?: number;
  coralCorrect?: number;
  postcard?: import('../engine/postcard').Postcard;
  postcardVerified?: boolean;
  runId?: string;
  id?: number;
  profileId: string;
  kind: 'lesson' | 'drill' | 'game' | 'activity';
  refId: string;
  startedAt: number;
  durationMs: number;
  /** 首次按键到首字订正的有效用时，用于上传时核对总时长。 */
  firstMs?: number;
  complete: boolean;
  targetChars: number;
  firstTryCorrect: number;
  extraErrors: number;
  accuracy: number;
  cpm: number;
  wpm: number;
  maxCombo: number;
  /** 旧记录或未结算时没有可用分数。 */
  score?: number | null;
  scoreVer?: number;
  posture?: Posture;
  /** 使用课号记录修补珊瑚，区别于触发待回炉的兜底加练。 */
  coral?: true;
  bounty?: readonly import('../engine/combo').BountyRange[];
  bountySeed?: number;
  bountyWeak?: readonly string[];
  perKey: Record<string, { n: number; err: number; medianMs?: number }>;
  /** 家庭模式：练习的唯一 id 和版本号（每次覆盖 +1） */
  clientId?: string;
  ver?: number;
  /** 整节课的中位反应时间（小考星级要用） */
  medianMs?: number | null;
  /** 服务端标的可疑记录 */
  suspicious?: boolean;
  /** 服务端终止重试的原因，保留在本机记录上。 */
  syncRejection?: string;
  /** 完整对账已清除该草稿的早期按键，续练时把它们重新应用到本机。 */
  keyStatsReset?: true;
  /** 上一次写入该未完局观测时，本机熟练度的对账版本。 */
  keyStatsBase?: string;
  unhintedKeys?: Record<string, number>;
  alwaysHint?: boolean;
  sessionConfusions?: Record<string, Record<string, number>>;
}

export type CoinRow = CoinRecord & { id: number; profileId: string };

/** 奖励索引只存结算字段，不复制逐键观测或活动证据。 */
export function projectCoinRecord(r: SessionRec, id: number): CoinRow | undefined {
  if (!isCoinCandidate(r)) return;
  const {
    profileId,
    clientId,
    kind,
    refId,
    startedAt,
    durationMs,
    complete,
    targetChars,
    firstTryCorrect,
    wpm,
    cpm,
    medianMs,
    score,
    activityPassed,
    postcard,
    postcardVerified,
    rainLevel,
    coral,
    coralCorrect,
  } = r;
  return {
    id,
    profileId,
    clientId,
    kind,
    refId,
    startedAt,
    durationMs,
    complete,
    targetChars,
    firstTryCorrect,
    wpm,
    cpm,
    medianMs,
    score,
    activityPassed,
    activityVer: r.activity?.activityVer,
    ...(r.refId === 'islands' && { islandStage: islandCoinStage(r) }),
    activityRewardVer: r.activityRewardVer,
    postcard,
    postcardVerified,
    rainLevel,
    coral,
    coralCorrect,
  };
}

/** 待上传：一条练习记录的最新版本（含逐字符观测，服务端用它算熟练度） */
export interface OutboxRec {
  clientId: string;
  memberId: string;
  ver: number;
  rec: Record<string, unknown>;
  /** 仅本机使用，权威对账后可原样重放这局尚未确认的课程进度。 */
  learning?: {
    lesson?: { id: string; attempt: import('../engine/progress').Attempt } | { rescueFor: string };
    trackKeys: boolean;
  };
}

export interface KeyStatRec extends KeyStat {
  profileId: string;
  key: string;
}

export interface Snapshot {
  at: number;
  json: string;
}

type FullBoard = ReturnType<typeof import('../engine/metrics').leaderboard>;
export type CachedBoard = Pick<FullBoard, 'weekStart' | 'speed' | 'accuracy'> & Partial<FullBoard>;

export interface RainDraft {
  evidence: RainEvidence;
  elapsed: number;
  startedAt: number;
  runId: string;
  activeIntervals?: ActiveInterval[];
}

export interface Meta {
  /** 核对前的占用可到期。已发出的删除保持待核对，已删仅留成员 ID。 */
  memberDeletions?: Record<
    string,
    | 'removed'
    | { owner: string; until: number; pending?: { deletionId?: string; checkAfter: number } }
  >;
  /** 离线交还孩子时先锁本机，恢复联网后撤销当前会话的家长授权。 */
  pendingPinLock?: boolean;
  /** 练习历史的任意增删改都在原事务中刷新，供其他标签页校验只读快照。 */
  historyRevision?: string;
  historyCount?: number;
  [historyMember: `history-member:${string}`]:
    | {
        count: number;
        revision: string;
        /** 配额受限时可以只写原成绩。token 防止补建期间把较新的原始写入标成已完成。 */
        deferred?: string;
        dirty?: true;
      }
    | undefined;
  [coinRevision: `coin-revision:${string}`]: string | undefined;
  [rain: `rain:${string}`]: RainDraft | undefined;
  [activity: `activity:${string}`]: ActivityRun | undefined;
  [board: `board:${string}`]: { at: number; data: CachedBoard } | undefined;
  [mail: `postcard:${string}`]: import('../engine/postcard').MailDraft | undefined;
  [mailConflict: `postcard-conflict:${string}`]: import('../engine/postcard').MailDraft | undefined;
  [practice: `pending-practice:${string}`]: import('./repo').PracticeWrite | undefined;
  [tip: `posture-tip:${string}`]: { day: number; hunt: string[]; peek: string[] } | undefined;
  [exposure: `variant-exposure:${string}`]: Record<string, VariantExposure> | undefined;
  [fitting: `fitting-orders:${string}`]:
    | { pending: FittingOrder[]; receipt?: FittingOrderReceipt; summary?: FittingOrderSummary }
    | undefined;
  [stash: `activity-stash:${string}`]: Record<string, ActivityRun | ActivityRun[]> | undefined;
  [drafts: `creative-drafts:${string}`]:
    Array<{ id: string; savedAt: number; title?: string; payload: Json }> | undefined;
  lastExportAt?: number;
  lastSnapshotAt?: number;
  /** 成绩已落盘，整家快照还未成功写入。 */
  snapshotPending?: boolean;
  persistGranted?: boolean;
  snapshots?: Snapshot[];
  schemaVersion?: number;
  lastSyncAt?: number;
  /** 本机小库：当前登录的家庭（离线打开时用） */
  currentFamily?: { id: string; name: string; account: string };
  /** 当前登录的本机会话版本。明示退出与新登录会换版。 */
  familySessionVersion?: string;
  /** 家庭登录令牌（接口在另一台服务器上，不能用 Cookie） */
  familyToken?: string;
  /** 家庭库：增量下载游标、上次选的成员、要上传状态（勋章、游戏、音效）的成员 */
  pullCursor?: number;
  /** 只有同一恢复世代的游标和分页检查点才可比较。 */
  pullGeneration?: string;
  restoreRoster?: string[];
  pullSchema?: number;
  /** 续页和本页的实际写入原子保存，末页前仍保留原始全局游标。 */
  pullCheckpoint?: import('./pull-protocol').PullCheckpoint;
  [keyStatsBase: `key-stats-base:${string}`]: string | undefined;
  /** 异常成绩的成员待拉完整进度，值用于保护对账期间生成的新请求。 */
  reconcileMembers?: Record<string, string>;
  /** 服务端按成员约束的下一次上传时间。 */
  uploadRetryUntil?: Record<string, number>;
  /** 服务器无法接收的原文，作者可从草稿中查看、复制和重新排队。 */
  [rejectedItems: `family-item-rejections:${string}`]: RejectedFamilyItem[] | undefined;
  /** 有待上传或待核对的档案时，暂不推进 pullCursor，仍要拦截更旧的响应。 */
  pendingPullCursor?: number;
  /** 已把服务端没确认过的旧格式课程记录重新排队（见 Repo.requeueUnconfirmedLessons） */
  lessonRequeue?: boolean;
  lastMemberId?: string;
  /** 仅当前设备的家庭库记住是否先选人，不参与家庭同步。 */
  chooseMemberOnStart?: boolean;
  dirtyMembers?: string[] | Record<string, string>;
}

/** 待上传版本仍用于本地显示，远端版本随游标一起保存。 */
export type LocalFamilyItem = FamilyItem & {
  pending?: boolean;
  remote?: FamilyItem;
  /** 上次服务端要求家长重新验证，直到同版本获得确认。 */
  syncBlock?: 'pin required';
  /** 删除尚未同步的卡包时，先送出其初版供已完成的成绩重放。 */
  packBeforeDelete?: FamilyItem;
};

export interface RejectedFamilyItem {
  item: FamilyItem;
  reason: string;
  /** 正文已处理，仅留下原件拒绝状态供尚未确认的回执判断。 */
  resolved?: true;
}

export interface Schema extends DBSchema {
  profiles: { key: string; value: Profile };
  progress: { key: [string, string]; value: ProgressRec };
  sessions: {
    key: number;
    value: SessionRec;
    indexes: {
      byProfile: [string, number];
      byClient: string;
      byProfileScore: [string, SessionRec['kind'], string, number];
    };
  };
  historyRows: {
    key: number;
    value: HistoryRow;
    indexes: { byProfile: [string, number]; byUse: [string, HistoryUse, number] };
  };
  historyDays: { key: [string, number]; value: HistoryDay };
  coinRecords: {
    key: number;
    value: CoinRow;
    indexes: { byProfile: string; byProfileDate: [string, number] };
  };
  familyItems: { key: string; value: LocalFamilyItem; indexes: { byType: string } };
  outbox: { key: string; value: OutboxRec };
  keyStats: { key: [string, string]; value: KeyStatRec };
  meta: { key: string; value: Meta[keyof Meta] };
}

export type DB = IDBPDatabase<Schema>;

export interface DbEvents {
  /** 升级被其他标签页挡住：提示"关掉其他窗口" */
  onBlocked?: () => void;
  /** 别的标签页要升级：本连接已关闭，需要刷新页面 */
  onStale?: () => void;
}

export async function openDb(ev: DbEvents = {}, name = DB_NAME): Promise<DB> {
  const db = await openDB<Schema>(name, DB_VERSION, {
    upgrade(db, oldVersion, _v, tx) {
      if (oldVersion < 1) {
        db.createObjectStore('profiles', { keyPath: 'id' });
        db.createObjectStore('progress', { keyPath: ['profileId', 'lessonId'] });
        db.createObjectStore('sessions', { keyPath: 'id', autoIncrement: true }).createIndex(
          'byProfile',
          ['profileId', 'startedAt'],
        );
        db.createObjectStore('keyStats', { keyPath: ['profileId', 'key'] });
        db.createObjectStore('meta');
      }
      if (oldVersion < 2) {
        db.createObjectStore('outbox', { keyPath: 'clientId' });
        tx.objectStore('sessions').createIndex('byClient', 'clientId');
      }
      if (oldVersion < 4) db.createObjectStore('familyItems', { keyPath: 'id' });
      if (oldVersion < 6) tx.objectStore('familyItems').createIndex('byType', 'type');
      // v3 前端可能已消费包含家庭条目的游标，v4 安装也需要补拉一次。
      if (oldVersion > 0 && oldVersion < 5) void tx.objectStore('meta').delete('pullCursor');
      if (oldVersion < 5) {
        const coins = db.createObjectStore('coinRecords', { keyPath: 'id' });
        coins.createIndex('byProfile', 'profileId');
        // 升级只扫描一次历史，之后每笔写入增量维护。
        void (async () => {
          for (
            let cursor = await tx.objectStore('sessions').openCursor();
            cursor;
            cursor = await cursor.continue()
          ) {
            const row = projectCoinRecord(cursor.value, cursor.primaryKey);
            if (row) await coins.put(row);
          }
        })().catch(() => tx.abort());
      }
      if (oldVersion < 6)
        tx.objectStore('coinRecords').createIndex('byProfileDate', ['profileId', 'startedAt']);
      if (oldVersion < 3) {
        // 复合键含 score，缺分或 null 的旧记录不会出现在索引中。
        tx.objectStore('sessions').createIndex('byProfileScore', [
          'profileId',
          'kind',
          'refId',
          'score',
        ]);
      }
      if (oldVersion < 7) {
        // 先完成版本升级，旧练习按成员分批补建。打开家庭库时不读取整份历史。
        const history = db.createObjectStore('historyRows', { keyPath: 'id' });
        history.createIndex('byProfile', ['profileId', 'startedAt']);
        history.createIndex('byUse', 'uses', { multiEntry: true });
        db.createObjectStore('historyDays', { keyPath: ['profileId', 'day'] });
      }
    },
    blocked: () => ev.onBlocked?.(),
    blocking: () => {
      db.close();
      ev.onStale?.();
    },
  });
  const hasProfiles = db.objectStoreNames.contains('profiles');
  const markers = db.transaction(
    hasProfiles ? ['meta', 'historyRows', 'profiles'] : ['meta', 'historyRows'],
    'readwrite',
  );
  const meta = markers.objectStore('meta');
  if ((await meta.get('historyCount')) === undefined) {
    const rows = markers.objectStore('historyRows');
    const count = await rows.count();
    // 兼容已经生成投影、但还未写总量与成员计数的早期 v7 窗口。
    if (count && hasProfiles) {
      for (const id of await markers.objectStore('profiles').getAllKeys()) {
        const key = `history-member:${id}` as const;
        if (!(await meta.get(key))) {
          const memberCount = await rows
            .index('byProfile')
            .count(IDBKeyRange.bound([id, -Infinity], [id, Infinity]));
          await meta.put({ count: memberCount, revision: crypto.randomUUID() }, key);
        }
      }
    }
    await meta.put(count, 'historyCount');
  }
  // 旧版已消费的记录不会再走增量。按成员补拉本周按键分母，纠正旧拒收遗留的星级。
  // 不扫描原始历史，也不在旧格式待传成绩取得回执前覆盖它们的练习进度。
  if (hasProfiles && name.startsWith(`${DB_NAME}-f-`) && !(await meta.get('pullSchema'))) {
    const targets = ((await meta.get('reconcileMembers')) as Meta['reconcileMembers']) ?? {};
    for (const id of await markers.objectStore('profiles').getAllKeys())
      targets[id] ??= DEFERRED_RECONCILE + crypto.randomUUID();
    if (Object.keys(targets).length) await meta.put(targets, 'reconcileMembers');
    await meta.put(1, 'pullSchema');
  }
  await meta.put(DB_VERSION, 'schemaVersion');
  await markers.done;
  return db;
}

/** 删除一个家庭的本机库（家庭被删除时） */
export const dropFamilyDb = (familyId: string) => deleteDB(familyDbName(familyId));

/** 申请持久存储；返回是否获准 */
export async function requestPersist(db: DB): Promise<boolean> {
  const granted = (await navigator.storage?.persist?.()) ?? false;
  await db.put('meta', granted, 'persistGranted');
  return granted;
}
