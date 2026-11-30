// IndexedDB 封装（design.md 3.5）：本机模式库名 kids-typing；登录的家庭各用一个 kids-typing-f-<familyId>（family-design 1.5）。

import { deleteDB, openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { KeyStat } from '../engine/adaptive';
import type { LessonProgress } from '../engine/progress';

export const DB_NAME = 'kids-typing';
export const DB_VERSION = 2;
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
    /** 家长区开关：每个键都马上提示，不按熟练度减弱 */
    alwaysHint?: boolean;
    /** 家长区：练习时双手自动演示指法（默认开） */
    handDemo?: boolean;
    /** 演示速度（默认 slow） */
    demoSpeed?: 'slow' | 'mid' | 'fast';
    /** 双手不透明度 0.4~1（默认 0.75） */
    handOpacity?: number;
  };
  /** 各种游戏的最好成绩（按玩法 id） */
  games?: Record<string, { level: number; score: number }>;
  /** 得到的勋章：id → 得到的时间 */
  badges?: Record<string, number>;
  /** 家庭模式：参加家庭排行、加入平台的时间、孩子改音效的时间 */
  inBoard?: boolean;
  joinedAt?: number;
  soundAt?: number;
}

export interface ProgressRec extends LessonProgress {
  profileId: string;
  lessonId: string;
}

export interface SessionRec {
  id?: number;
  profileId: string;
  kind: 'lesson' | 'drill' | 'game';
  refId: string;
  startedAt: number;
  durationMs: number;
  complete: boolean;
  targetChars: number;
  firstTryCorrect: number;
  extraErrors: number;
  accuracy: number;
  cpm: number;
  wpm: number;
  maxCombo: number;
  perKey: Record<string, { n: number; err: number; medianMs?: number }>;
  /** 家庭模式：练习的唯一 id 和版本号（每次覆盖 +1） */
  clientId?: string;
  ver?: number;
  /** 整节课的中位反应时间（小考星级要用） */
  medianMs?: number | null;
  /** 服务端标的可疑记录 */
  suspicious?: boolean;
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

export interface Meta {
  parentPinHash?: string;
  lastExportAt?: number;
  lastSnapshotAt?: number;
  persistGranted?: boolean;
  snapshots?: Snapshot[];
  schemaVersion?: number;
  /** 云同步：家庭同步码（只存在本机） */
  syncCode?: string;
  /** 关闭同步前用的同步码：再开启时沿用 */
  oldSyncCode?: string;
  lastSyncAt?: number;
  /** 删除过的档案 id，同步时告诉别的设备也删掉 */
  deletedProfiles?: string[];
  /** 本机 PIN 输错计数：5 次锁 15 分钟 */
  pinFails?: { n: number; until: number };
  /** 本机模式库：当前登录的家庭（离线打开时用） */
  currentFamily?: { id: string; name: string; account: string };
  /** 家庭登录令牌（接口在另一台服务器上，不能用 Cookie） */
  familyToken?: string;
  /** 家庭库：增量下载游标、上次选的成员、要上传状态（勋章、游戏、音效）的成员 */
  pullCursor?: number;
  lastMemberId?: string;
  dirtyMembers?: string[];
}

interface Schema extends DBSchema {
  profiles: { key: string; value: Profile };
  progress: { key: [string, string]; value: ProgressRec };
  sessions: {
    key: number;
    value: SessionRec;
    indexes: { byProfile: [string, number]; byClient: string };
  };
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
