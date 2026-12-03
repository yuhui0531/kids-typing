// IndexedDB 封装（design.md 3.5）：库名 kids-typing，版本 1。

import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { KeyStat } from '../engine/adaptive';
import type { LessonProgress } from '../engine/progress';

export const DB_NAME = 'kids-typing';
export const DB_VERSION = 1;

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
}

export interface ProgressRec extends LessonProgress {
  profileId: string;
  lessonId: string;
}

export interface SessionRec {
  /** Stable across checkpoint writes, retries and a reload before final commit. */
  runId?: string;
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
  /** 压缩旧会话后仅保留每键样本数，仍可合并离线设备的新增次数。 */
  keyCounts?: [keys: string, count: number][];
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
  /** 当前绑定的代次，关闭再打开同一码也会产生新值。 */
  syncBinding?: string;
  /** 开启同步可以创建新码；加入现有码不可创建。 */
  syncCreate?: boolean;
  /** 本地业务写入和已得到服务器确认的版本令牌。 */
  syncRevision?: string;
  syncAckRevision?: string;
  /** 删除过的档案 id，同步时告诉别的设备也删掉 */
  deletedProfiles?: string[];
}

interface Schema extends DBSchema {
  profiles: { key: string; value: Profile };
  progress: { key: [string, string]; value: ProgressRec };
  sessions: { key: number; value: SessionRec; indexes: { byProfile: [string, number] } };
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

export async function openDb(ev: DbEvents = {}): Promise<DB> {
  const db = await openDB<Schema>(DB_NAME, DB_VERSION, {
    upgrade(db, oldVersion) {
      if (oldVersion < 1) {
        db.createObjectStore('profiles', { keyPath: 'id' });
        db.createObjectStore('progress', { keyPath: ['profileId', 'lessonId'] });
        db.createObjectStore('sessions', { keyPath: 'id', autoIncrement: true }).createIndex(
          'byProfile',
          ['profileId', 'startedAt'],
        );
        db.createObjectStore('keyStats', { keyPath: ['profileId', 'key'] });
        db.createObjectStore('meta').put(DB_VERSION, 'schemaVersion');
      }
    },
    blocked: () => ev.onBlocked?.(),
    blocking: () => {
      db.close();
      ev.onStale?.();
    },
  });
  return db;
}

/** 申请持久存储；返回是否获准 */
export async function requestPersist(db: DB): Promise<boolean> {
  const granted = (await navigator.storage?.persist?.()) ?? false;
  await db.put('meta', granted, 'persistGranted');
  return granted;
}
