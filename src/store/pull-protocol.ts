// 家庭拉取协议和同一事务写入的续页检查点。by AI.Coding
import type { FamilyItem } from '../activities/types';
import type { KeyStatRec, Profile, ProgressRec, SessionRec } from './db';

export interface PullResult {
  /** 正常备份不改变世代。完整恢复会产生新的增量时间线。 */
  generation?: string;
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

export interface PullPageMeta {
  from: string | null;
  next: string | null;
  head: number;
  learningChanged?: string[];
  membersChanged?: boolean;
  oversized?: true;
}

export interface PullPageRequest {
  generation?: string;
  /** 发出请求时的最终游标，可能和异常对账实际传给服务端的 0 不同。 */
  base: number;
  since: number;
  page: PullPageMeta;
}

export interface PullCheckpoint {
  base: number;
  since: number;
  cursor: number;
  next: string;
  skipped: boolean;
  changed: boolean;
  fresh: Record<string, number>;
  targets: Record<string, string>;
  /** 仅暂存待对账成员的小表，不缓存已落盘的记录页。 */
  progress: ProgressRec[];
  keyStats: KeyStatRec[];
  remoteComplete: Record<string, Record<string, number>>;
}

/** 显式删档连同未完成下载中的学习投影和提示计数一起清理。 */
export function withoutPullMembers(checkpoint: PullCheckpoint, deleted: ReadonlySet<string>) {
  const keep = <T>(rows: Record<string, T>) =>
    Object.fromEntries(Object.entries(rows).filter(([id]) => !deleted.has(id)));
  return {
    ...checkpoint,
    fresh: keep(checkpoint.fresh),
    targets: keep(checkpoint.targets),
    progress: checkpoint.progress.filter((row) => !deleted.has(row.profileId)),
    keyStats: checkpoint.keyStats.filter((row) => !deleted.has(row.profileId)),
    remoteComplete: keep(checkpoint.remoteComplete),
  };
}
