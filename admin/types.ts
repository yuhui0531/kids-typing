// 管理接口返回给界面的字段，名称与 server/admin.mjs 保持一致。by AI.Coding
import type { RecLite } from '../src/engine/metrics';
import type { ActivityEvidence } from '../src/activities/types';
import type { KeyStat } from '../src/engine/adaptive';
import type { LessonProgress } from '../src/engine/progress';

export type Admin = { id: string; user: string; mustChangePassword: boolean };
export type Family = {
  id: string;
  name: string;
  account: string;
  status: 'active' | 'disabled';
  createdAt: number;
};
export type FamilyRow = Family & {
  members: number;
  lastActiveAt: number | null;
  suspicious: number;
};
export type Member = {
  id: string;
  name?: string;
  avatar: string;
  createdAt: number;
  joinedAt: number;
};
export type MemberRow = Member & {
  familyId: string;
  familyName: string;
  lastActiveAt: number | null;
  passedLessons: number;
};
export type Practice = RecLite & {
  /** 仅有活动证据的记录可以还原按键命中率。 */
  activity?: ActivityEvidence;
  clientId: string;
  memberId: string;
  accuracy: number;
  medianMs: number | null;
  maxCombo: number;
};
export type RecordRow = Practice & { nickname?: string; familyName: string; avatar: string };
export type Audit = {
  id: number;
  at: number;
  actorType: string;
  actorId: string | null;
  action: string;
  targetType: string | null;
  targetId: string | null;
  reason: string | null;
};
export type Page<T> = {
  rows: T[];
  total: number;
  page: number;
  pageSize: number;
  /** 仅指标下钻提供列表时间和修订比对结果。 */
  asOf?: number;
  queriedAt?: number;
  snapshotChanged?: boolean;
  expected?: number | null;
};
export type Summary = { ms: number; accuracy: number | null; wpm: number | null };
export type FamilyDetail = {
  family: Family;
  members: Member[];
  summary: { count: number; ms: number; lastActiveAt: number | null; suspicious: number };
};
export type MemberDetail = {
  member: Member & { familyId: string };
  progress: (LessonProgress & { lessonId: string })[];
  keyStats: (KeyStat & { key: string })[];
  records: Practice[];
};
export type RecordDetail = Practice & {
  perKey: Record<string, { n: number; err: number; medianMs?: number | null }> | null;
};

type CountCard = { kind: 'period' | 'cumulative'; value: number | null };
type PracticeCard = { kind: 'period' | 'cumulative'; n: number; ms: number };
type Cards = Record<
  | 'newFamilies'
  | 'activeFamilies'
  | 'inactiveFamilies'
  | 'avgMembers'
  | 'members'
  | 'newMembers'
  | 'activeMembers'
  | 'inactiveMembers'
  | 'accuracy'
  | 'wpm'
  | 'dau'
  | 'wau'
  | 'mau',
  CountCard
> & {
  families: CountCard & { disabled: number };
  practice: PracticeCard;
  cumPractice: PracticeCard;
  games: PracticeCard;
};
export type Dashboard = {
  asOf: number;
  queriedAt: number;
  revision: string;
  snapshot: string;
  cards: Cards;
  unitCleared: { unit: number; members: number }[];
  charts: {
    families: { day: number; n: number; total: number }[];
    members: { day: number; n: number; total: number }[];
    sizes: { size: number; n: number }[];
    active: { day: number; families: number; members: number }[];
    practice: { day: number; n: number; members: number; ms: number }[];
    learning: { day: number; accuracy: number | null; wpm: number | null }[];
  };
  recentFamilies: (Family & { members: number })[];
  recentRecords: RecordRow[];
};
