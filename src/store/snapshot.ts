// 主线程导出和后台备份使用相同的快照格式、装扮迁移和事务边界。
import type { IDBPTransaction } from 'idb';
import type { DB, Schema, Profile, Meta, ProgressRec, SessionRec, KeyStatRec } from './db';
import { normalizeWear } from '../engine/shop';
import { normalizeKeycaps } from '../engine/individual-keycaps';
import { isIslandStyle } from '../engine/island-style';

export const SNAPSHOT_KEEP = 3;
const EXPORT_APP = 'kids-typing';
const EXPORT_VERSION = 1;

export interface ExportData {
  app: typeof EXPORT_APP;
  version: number;
  exportedAt: number;
  profiles: Profile[];
  progress: ProgressRec[];
  sessions: SessionRec[];
  keyStats: KeyStatRec[];
}

/** 读到旧档案时迁移装扮，保留从未选择过装扮的空缺状态和原时间戳。 */
export function normalizeProfileWear(profile: Profile): Profile {
  if (profile.settings.wear !== undefined) {
    profile.settings.wear = normalizeWear(profile.settings.wear);
  }
  if (profile.settings.individualKeycaps !== undefined) {
    profile.settings.individualKeycaps = normalizeKeycaps(profile.settings.individualKeycaps);
  }
  if (profile.islandStyle !== undefined && !isIslandStyle(profile.islandStyle)) {
    delete profile.islandStyle;
    delete profile.islandStyleAt;
  }
  return profile;
}

/** 导出和自动备份复用同一数据格式，由调用方决定事务何时结束。 */
export async function readExport(
  tx: IDBPTransaction<
    Schema,
    ('profiles' | 'progress' | 'sessions' | 'keyStats' | 'meta')[],
    'readonly' | 'readwrite'
  >,
): Promise<ExportData> {
  const [profiles, progress, sessions, keyStats] = await Promise.all([
    tx.objectStore('profiles').getAll(),
    tx.objectStore('progress').getAll(),
    tx.objectStore('sessions').getAll(),
    tx.objectStore('keyStats').getAll(),
  ]);
  return {
    app: EXPORT_APP,
    version: EXPORT_VERSION,
    exportedAt: Date.now(),
    profiles: profiles.map(normalizeProfileWear),
    progress,
    sessions,
    keyStats,
  };
}

/** 自动快照：保留最近 SNAPSHOT_KEEP 份 */
export async function writeSnapshot(db: DB, onlyIfPending: boolean): Promise<void> {
  // 读档与落盘必须在同一事务里，避免跨窗口删除后又写回旧快照。
  const tx = db.transaction(['profiles', 'progress', 'sessions', 'keyStats', 'meta'], 'readwrite');
  try {
    const meta = tx.objectStore('meta');
    // 另一窗口可能已经备份了这一批成绩。标记与快照共用事务，失败时保留标记。
    if (onlyIfPending && !(await meta.get('snapshotPending'))) {
      await tx.done;
      return;
    }
    const json = JSON.stringify(await readExport(tx));
    const at = Date.now();
    const previous = (await meta.get('snapshots')) as Meta['snapshots'];
    await meta.put([{ at, json }, ...(previous ?? [])].slice(0, SNAPSHOT_KEEP), 'snapshots');
    await meta.put(at, 'lastSnapshotAt');
    await meta.delete('snapshotPending');
    await tx.done;
  } catch (error) {
    try {
      tx.abort();
    } catch {
      /* 写入错误可能已中止事务 */
    }
    await tx.done.catch(() => {});
    throw error;
  }
}
