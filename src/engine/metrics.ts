// 统计口径（family-design 第 5 节）：孩子端、家长区、排行榜、后台、Dashboard 共用这一份。

import { POSTCARD } from './postcard';
import { isCleared, type LessonProgress, type LessonRef } from './progress';
import { DAY, dayIndex, weekStart, weekday } from './time';

export interface RecLite {
  kind: 'lesson' | 'drill' | 'game';
  refId: string;
  startedAt: number;
  durationMs: number;
  complete: boolean;
  targetChars: number;
  firstTryCorrect: number;
  extraErrors: number;
  wpm: number;
  cpm: number;
  /** 服务端防刷标记；本机记录没有 */
  suspicious?: boolean;
}

export const MIN_EFFECTIVE_MS = 30000;

/** 课程 id 形如 "单元-序号"；加练的 refId 是 'daily' 或被兜底的课 id */
export const unitOf = (refId: string) => {
  const m = /^(\d+)-/.exec(refId);
  return m ? Number(m[1]) : null;
};
export const GUIDE_UNIT = 0;
export const IME_UNIT = 10;
const isGuide = (r: EffLite) => r.kind === 'lesson' && unitOf(r.refId) === GUIDE_UNIT;
// 旧加练用原课号（例如 10-1）记录英文按键。给中文错词加练单独的项目编号。
export const IME_DRILL_PREFIX = 'ime:';
export const imeDrillRef = (lessonId: string) => IME_DRILL_PREFIX + lessonId;
export const imeDrillLessonId = (refId: string) =>
  refId.startsWith(IME_DRILL_PREFIX) ? refId.slice(IME_DRILL_PREFIX.length) : null;
export const isIme = (r: Pick<RecLite, 'kind' | 'refId'>) =>
  (r.kind === 'lesson' && unitOf(r.refId) === IME_UNIT) ||
  (r.kind === 'drill' && imeDrillLessonId(r.refId) !== null);

/** 判断有效练习只需要这几个字段 */
export type EffLite = Pick<RecLite, 'kind' | 'refId' | 'durationMs' | 'complete' | 'targetChars'>;

/** 有效练习：上课或加练，不是引导课，有内容，完成了或练满 30 秒 */
export const isEffective = (r: EffLite) =>
  (r.kind === 'lesson' || r.kind === 'drill') &&
  !isGuide(r) &&
  r.targetChars > 0 &&
  (r.complete || r.durationMs >= MIN_EFFECTIVE_MS);

/** 学习效果样本：已完成的有效练习，排除可疑记录 */
export const isSample = (r: RecLite) => isEffective(r) && r.complete && !r.suspicious;

const weighted = (rs: readonly RecLite[], v: (r: RecLite) => number) => {
  let num = 0;
  let den = 0;
  for (const r of rs) {
    num += v(r) * r.targetChars;
    den += r.targetChars;
  }
  return den ? num / den : null;
};

/** 准确率 ΣfirstTryCorrect / ΣtargetChars（只算样本）；没有样本为 null */
export function accuracy(rs: readonly RecLite[]): number | null {
  const xs = rs.filter(isSample);
  const den = xs.reduce((a, r) => a + r.targetChars, 0);
  return den ? xs.reduce((a, r) => a + r.firstTryCorrect, 0) / den : null;
}

/** 速度 WPM：按字符加权，排除中文课 */
export const wpm = (rs: readonly RecLite[]) =>
  weighted(
    rs.filter((r) => isSample(r) && !isIme(r) && r.refId !== POSTCARD),
    (r) => r.wpm,
  );

/** 中文课速度（字/分钟） */
export const imeCpm = (rs: readonly RecLite[]) =>
  weighted(
    rs.filter((r) => isSample(r) && isIme(r)),
    (r) => r.cpm,
  );

/** 错键数（只算已完成的课） */
export const errorKeys = (r: RecLite) =>
  r.complete ? r.targetChars - r.firstTryCorrect + r.extraErrors : 0;

/** 有效练习的次数和时长 */
export function practiceTotals(rs: readonly RecLite[]) {
  const xs = rs.filter(isEffective);
  return { count: xs.length, ms: xs.reduce((a, r) => a + r.durationMs, 0) };
}

/** 游戏局数和时长（不算练习） */
export function gameTotals(rs: readonly RecLite[]) {
  const xs = rs.filter((r) => r.kind === 'game');
  return { count: xs.length, ms: xs.reduce((a, r) => a + r.durationMs, 0) };
}

/** 有有效练习的日子（dayIndex 集合），区间 [from, to) */
export function activeDays(
  rs: readonly (EffLite & { startedAt: number })[],
  from = -Infinity,
  to = Infinity,
) {
  return new Set(
    rs
      .filter((r) => isEffective(r) && r.startedAt >= from && r.startedAt < to)
      .map((r) => dayIndex(r.startedAt)),
  );
}

export const inRange = <T extends { startedAt: number }>(
  rs: readonly T[],
  from: number,
  to: number,
) => rs.filter((r) => r.startedAt >= from && r.startedAt < to);

/** 已打通（含待回炉）的非引导课数 */
export const openedCount = (
  lessons: readonly LessonRef[],
  progress: Readonly<Record<string, LessonProgress | undefined>>,
) => lessons.filter((l) => l.kind !== 'guide' && isCleared(progress[l.id])).length;

/**
 * 单元达标：该单元全部非引导、非小考课都至少一星（待回炉不算），截至 asOf。
 * 第一次得星的时间就是 firstPassedAt（待回炉不设它），所以"截至期末"看它。
 */
export function unitCleared(
  unit: number,
  lessons: readonly LessonRef[],
  progress: Readonly<Record<string, LessonProgress | undefined>>,
  asOf = Infinity,
): boolean {
  const xs = lessons.filter((l) => l.unit === unit && l.kind === 'lesson');
  return xs.length > 0 && xs.every((l) => (progress[l.id]?.firstPassedAt ?? Infinity) < asOf);
}

// ---------- 家庭排行榜（family-design 第 6 节） ----------

export const BOARD_MIN_SAMPLES = 3;
export const BOARD_MIN_CHARS = 300;

export interface BoardMember {
  id: string;
  nickname?: string;
  avatar: string;
  inBoard: boolean;
}
export interface BoardRow {
  memberId: string;
  nickname?: string;
  avatar: string;
  /** 本周有效练习次数 */
  count: number;
  value: number | null;
  rank: number | null;
  /** 还差几节课上榜；已上榜为 null */
  need: number | null;
  /** 本周有效练习的分钟数（四舍五入） */
  minutes?: number;
  /** 本周有效练习打对的字数 */
  chars?: number;
  /** 周一到周日每天的有效练习节数 */
  days?: number[];
}

function need(xs: readonly RecLite[]): number | null {
  const n = xs.length;
  const chars = xs.reduce((a, r) => a + r.targetChars, 0);
  if (n >= BOARD_MIN_SAMPLES && chars >= BOARD_MIN_CHARS) return null;
  const per = n ? chars / n : 100;
  return Math.max(BOARD_MIN_SAMPLES - n, Math.ceil((BOARD_MIN_CHARS - chars) / per), 1);
}

function rankRows(rows: BoardRow[], shown: (v: number) => number): BoardRow[] {
  const ranked = rows
    .filter((r) => r.value !== null)
    .sort((a, b) => shown(b.value!) - shown(a.value!));
  ranked.forEach((r, i) => {
    const prev = ranked[i - 1];
    r.rank = prev && shown(prev.value!) === shown(r.value!) ? prev.rank : i + 1;
  });
  return [...ranked, ...rows.filter((r) => r.value === null)];
}

/** 某一周的速度榜和准确率榜；recs 只需包含这些成员的记录 */
export function leaderboard(
  members: readonly BoardMember[],
  recs: readonly (RecLite & { memberId: string })[],
  week: number,
) {
  const from = weekStart(week);
  const to = from + 7 * DAY;
  const mine = (id: string) => inRange(recs, from, to).filter((r) => r.memberId === id);
  const speed: BoardRow[] = [];
  const acc: BoardRow[] = [];
  const effort: BoardRow[] = [];
  for (const m of members.filter((x) => x.inBoard)) {
    const rs = mine(m.id);
    const eff = rs.filter(isEffective);
    const days = [0, 0, 0, 0, 0, 0, 0];
    for (const r of eff) days[weekday(r.startedAt)]!++;
    const base = {
      memberId: m.id,
      nickname: m.nickname,
      avatar: m.avatar,
      rank: null,
      minutes: Math.round(eff.reduce((a, r) => a + r.durationMs, 0) / 60000),
      chars: eff.reduce((a, r) => a + r.firstTryCorrect, 0),
      days,
    };
    const count = eff.length;
    effort.push({ ...base, count, need: null, value: count || null });
    const samples = rs.filter(isSample);
    // 两个榜同一个门槛；只练中文课的人没有 WPM，在速度榜上不排名
    const n = need(samples);
    acc.push({ ...base, count, need: n, value: n === null ? accuracy(samples) : null });
    speed.push({ ...base, count, need: n, value: n === null ? wpm(samples) : null });
  }
  return {
    weekStart: from,
    speed: rankRows(speed, Math.round),
    accuracy: rankRows(acc, (v) => Math.round(v * 100)),
    /** 勤奋榜：本周练了几节，不设门槛 */
    effort: rankRows(effort, (v) => v),
  };
}
