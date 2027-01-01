// 统计口径（family-design 第 5 节）：孩子端、家长区、排行榜、后台、Dashboard 共用这一份。

import { isGamificationPass } from './combo';
import { CHALLENGE_ID } from '../content/lessons';
import { POSTCARD } from './postcard';
import { isCleared, type LessonProgress, type LessonRef } from './progress';
import { DAY, dayIndex, weekStart, weekday } from './time';

export interface RecLite {
  kind: 'lesson' | 'drill' | 'game' | 'activity';
  refId: string;
  startedAt: number;
  durationMs: number;
  complete: boolean;
  targetChars: number;
  firstTryCorrect: number;
  extraErrors: number;
  wpm: number;
  cpm: number;
  score?: number | null;
  coral?: true;
  maxCombo?: number;
  medianMs?: number | null;
  /** 服务端防刷标记；本机记录没有 */
  suspicious?: boolean;
  syncRejection?: string;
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
export const isIme = (r: Pick<RecLite, 'kind' | 'refId' | 'coral'>) =>
  (r.kind === 'lesson' && unitOf(r.refId) === IME_UNIT) ||
  (r.kind === 'drill' &&
    (imeDrillLessonId(r.refId) !== null || (r.coral === true && unitOf(r.refId) === IME_UNIT)));

/** 判断有效练习只需要这几个字段 */
export type EffLite = Pick<
  RecLite,
  'kind' | 'refId' | 'durationMs' | 'complete' | 'targetChars' | 'suspicious' | 'syncRejection'
>;

/** 有效练习：上课或加练，不是引导课，有内容，完成了或练满 30 秒 */
export const isEffective = (r: EffLite) =>
  (r.kind === 'lesson' ||
    r.kind === 'drill' ||
    (r.kind === 'activity' && !r.suspicious && !r.syncRejection)) &&
  !isGuide(r) &&
  r.targetChars > 0 &&
  (r.complete || r.durationMs >= MIN_EFFECTIVE_MS);

/** 学习效果样本：已完成的有效练习，排除可疑记录 */
export const isSample = (r: RecLite) =>
  r.kind !== 'activity' && isEffective(r) && r.complete && !r.suspicious;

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
    rs.filter((r) => isSample(r) && r.durationMs > 0 && isIme(r)),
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
  /** 速度和准确率实际使用的已完成样本数。 */
  sampleCount?: number;
  /** 合格样本的目标字符总数，区别于有效练习首次按对的字数。 */
  sampleChars?: number;
  /** 达到样本门槛但没有英文速度时，说明练习了什么。 */
  speedSource?: 'ime' | 'postcard' | 'both';
  /** 本周有效练习的分钟数（四舍五入） */
  minutes?: number;
  /** 本周有效练习打对的字数 */
  chars?: number;
  /** 周一到周日每天的有效练习节数 */
  days?: number[];
}

function need(n: number, chars: number): number | null {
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

/** 每课只留最高分；加练和每日挑战有各自的结算。 */
function lessonHighs(rs: readonly { refId: string; score: number }[]): Map<string, number> {
  const highs = new Map<string, number>();
  for (const r of rs) highs.set(r.refId, Math.max(highs.get(r.refId) ?? 0, r.score));
  return highs;
}

/** 旧记录没有同一计分口径；没有重算分数的记录没有可比的连击。 */
function rankedLesson<T extends RecLite>(r: T): r is T & { score: number } {
  return r.kind === 'lesson' && rankedPractice(r);
}

/** 每课榜和挑战榜共用通关、有分且可信的成绩口径。 */
function rankedPractice<T extends RecLite>(r: T): r is T & { score: number } {
  return typeof r.score === 'number' && Number.isFinite(r.score) && isGamificationPass(r);
}

/** 按目标区分课程与挑战，普通加练和珊瑚题永远不参榜。 */
function rankedFor<T extends RecLite>(r: T, refId: string): r is T & { score: number } {
  return (
    r.refId === refId &&
    r.kind === (refId === CHALLENGE_ID ? 'drill' : 'lesson') &&
    rankedPractice(r)
  );
}

/** 进步榜可用服务端聚合的周前最高分，也可直接从 recs 推导。 */
export function leaderboard(
  members: readonly BoardMember[],
  recs: readonly (RecLite & { memberId: string })[],
  week: number,
  prevHighs?: readonly { memberId: string; refId: string; score: number }[],
) {
  const from = weekStart(week);
  const to = from + 7 * DAY;
  const mine = (id: string) => inRange(recs, from, to).filter((r) => r.memberId === id && !r.coral);
  const speed: BoardRow[] = [];
  const acc: BoardRow[] = [];
  const effort: BoardRow[] = [];
  const score: BoardRow[] = [];
  const combo: BoardRow[] = [];
  const progress: BoardRow[] = [];
  for (const m of members) {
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
    // 两个榜共用样本门槛；邮局和中文课的速度不计入 WPM。
    const sampleChars = samples.reduce((sum, r) => sum + r.targetChars, 0);
    const n = need(samples.length, sampleChars);
    const samplesRow = { ...base, count, sampleCount: samples.length, sampleChars, need: n };
    acc.push({ ...samplesRow, value: n === null ? accuracy(samples) : null });
    const speedRow: BoardRow = { ...samplesRow, value: n === null ? wpm(samples) : null };
    if (n === null && speedRow.value === null) {
      const hasIme = samples.some(isIme);
      const hasMail = samples.some((r) => r.refId === POSTCARD);
      speedRow.speedSource = hasIme && hasMail ? 'both' : hasIme ? 'ime' : 'postcard';
    }
    speed.push(speedRow);

    const scored = rs.filter(rankedLesson);
    const highs = lessonHighs(scored);
    const history = lessonHighs(
      prevHighs?.filter((r) => r.memberId === m.id) ??
        recs.filter((r) => r.memberId === m.id && r.startedAt < from).filter(rankedLesson),
    );
    let total = 0;
    let gain = 0;
    for (const [lesson, best] of highs) {
      total += best;
      const previous = history.get(lesson);
      if (previous !== undefined) gain += Math.max(0, best - previous);
    }
    const longest = scored.reduce<number | null>(
      (best, r) => (r.maxCombo === undefined ? best : Math.max(best ?? 0, r.maxCombo)),
      null,
    );
    const scoredRow = { ...base, count, need: null };
    score.push({ ...scoredRow, value: highs.size ? total : null });
    combo.push({ ...scoredRow, value: longest });
    progress.push({ ...scoredRow, value: gain || null });
  }
  return {
    weekStart: from,
    speed: rankRows(speed, Math.round),
    accuracy: rankRows(acc, (v) => Math.round(v * 100)),
    /** 勤奋榜：本周练了几节，不设门槛 */
    effort: rankRows(effort, (v) => v),
    score: rankRows(score, (v) => v),
    combo: rankRows(combo, (v) => v),
    progress: rankRows(progress, (v) => v),
  };
}

type LessonRecord = RecLite & ({ memberId: string } | { profileId: string });
type LessonBest = { score: number; maxCombo: number; activeMs: number; startedAt: number };

const recordMember = (r: LessonRecord) => ('memberId' in r ? r.memberId : r.profileId);

/** 分数取最高分那局（同分优先最早），最长连击取所有有效通关局。 */
function collectBest(
  bests: Map<string, LessonBest>,
  key: string,
  r: LessonRecord & { score: number },
) {
  const best = bests.get(key);
  const maxCombo = Math.max(r.maxCombo ?? 0, best?.maxCombo ?? 0);
  if (
    !best ||
    r.score > best.score ||
    (r.score === best.score &&
      (r.startedAt < best.startedAt ||
        (r.startedAt === best.startedAt && r.durationMs < best.activeMs)))
  ) {
    bests.set(key, { score: r.score, maxCombo, activeMs: r.durationMs, startedAt: r.startedAt });
  } else {
    best.maxCombo = maxCombo;
  }
}

/** 分数和用时取最高分那局（同分优先最早），最长连击取所有有效通关局。 */
export function lessonBests(records: readonly LessonRecord[], lessonId: string) {
  const bests = new Map<string, LessonBest>();
  for (const r of records) {
    if (rankedFor(r, lessonId)) collectBest(bests, recordMember(r), r);
  }
  return bests;
}

/** 地图一次聚合当前成员的各课最佳，节点按课程 ID 取值。 */
export function lessonBestsById(records: readonly LessonRecord[], memberId: string) {
  const bests = new Map<string, LessonBest>();
  for (const r of records) {
    if (recordMember(r) === memberId && rankedLesson(r)) collectBest(bests, r.refId, r);
  }
  return bests;
}

/** 每关按记录推导个人最佳分，同分并列，保留全家成员供计算名次差距。 */
export function lessonBoard(
  members: readonly BoardMember[],
  records: readonly LessonRecord[],
  lessonId: string,
): BoardRow[] {
  const best = lessonBests(records, lessonId);
  const rows = members.map((m) => ({
    memberId: m.id,
    nickname: m.nickname,
    avatar: m.avatar,
    count: 0,
    value: best.get(m.id)?.score ?? null,
    rank: null,
    need: null,
  }));
  return rankRows(rows, (v) => v);
}

type RankedRun = RecLite & { score: number };
const compareRuns = (a: RankedRun, b: RankedRun) => b.score - a.score || a.startedAt - b.startedAt;

/** 单个成员每课只保留前三、排除本局后的候补、最佳用时和最大连击。完全同分时保留来源顺序。 */
export function lessonHighlights<T extends LessonRecord>(records: readonly T[]): T[] {
  type Run = T & { score: number };
  const groups = new Map<string, { top: Run[]; best: Run; combo: Run }>();
  for (const r of records) {
    if (!rankedLesson(r)) continue;
    let group = groups.get(r.refId);
    if (!group) {
      group = { top: [], best: r, combo: r };
      groups.set(r.refId, group);
    }
    const order = compareRuns(r, group.best);
    if (order < 0 || (order === 0 && r.durationMs < group.best.durationMs)) group.best = r;
    if ((r.maxCombo ?? 0) > (group.combo.maxCombo ?? 0)) group.combo = r;
    const index = group.top.findIndex((old) => compareRuns(r, old) < 0);
    if (index >= 0) group.top.splice(index, 0, r);
    else group.top.push(r);
    if (group.top.length > 4) group.top.pop();
  }
  const keep = new Set<T>();
  for (const { top, best, combo } of groups.values()) {
    for (const r of top) keep.add(r);
    keep.add(best);
    keep.add(combo);
  }
  return records.filter((r) => keep.has(r));
}

/** 单人按局排，同一成员的多次通关可以同时上榜。 */
export function lessonTopRuns<T extends LessonRecord>(
  records: readonly T[],
  lessonId: string,
  memberId: string,
) {
  return records
    .filter(
      (r): r is T & { score: number } => recordMember(r) === memberId && rankedFor(r, lessonId),
    )
    .sort(compareRuns)
    .slice(0, 3);
}
