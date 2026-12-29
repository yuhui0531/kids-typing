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

export const DB_NAME = 'kids-typing';
export const DB_VERSION = 6;
export const familyDbName = (familyId: string) => `${DB_NAME}-f-${familyId}`;

export interface Profile {
  id: string;
  name?: string;
  avatar: string;
  createdAt: number;
  /** 最近一次改名字、头像或设置的时间（云同步时以最近改过的为准） */
  editedAt?: number;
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
  /** 家庭库内按成员隔离。核对期间为有期限的占用，已删仅留 ID，防止迟到写入。 */
  memberDeletions?: Record<string, 'removed' | { owner: string; until: number }>;
  /** 离线交还孩子时先锁本机，恢复联网后撤销当前会话的家长授权。 */
  pendingPinLock?: boolean;
  /** 练习历史的任意增删改都在原事务中刷新，供其他标签页校验只读快照。 */
  historyRevision?: string;
  [coinRevision: `coin-revision:${string}`]: string | undefined;
  [rain: `rain:${string}`]: RainDraft | undefined;
  [activity: `activity:${string}`]: ActivityRun | undefined;
  [board: `board:${string}`]: { at: number; data: CachedBoard } | undefined;
  [mail: `postcard:${string}`]: import('../engine/postcard').MailDraft | undefined;
  [tip: `posture-tip:${string}`]: { day: number; hunt: string[]; peek: string[] } | undefined;
  [exposure: `variant-exposure:${string}`]: Record<string, VariantExposure> | undefined;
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
  /** 家庭登录令牌（接口在另一台服务器上，不能用 Cookie） */
  familyToken?: string;
  /** 家庭库：增量下载游标、上次选的成员、要上传状态（勋章、游戏、音效）的成员 */
  pullCursor?: number;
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
  /** 删除尚未同步的卡包时，先送出其初版供已完成的成绩重放。 */
  packBeforeDelete?: FamilyItem;
};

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
    },
    blocked: () => ev.onBlocked?.(),
    blocking: () => {
      db.close();
      ev.onStale?.();
    },
  });
  await db.put('meta', DB_VERSION, 'schemaVersion');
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
