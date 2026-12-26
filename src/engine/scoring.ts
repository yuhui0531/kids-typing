// 指标定义见 design.md 2.2。by AI.Coding

/** 准确率 = 第一次就按对的目标字符数 ÷ 目标字符总数 */
export function accuracy(firstTryCorrect: number, targetChars: number): number {
  return targetChars > 0 ? firstTryCorrect / targetChars : 0;
}

/** 截到一位小数，低于过关或星级门槛的成绩不会显示成刚好达标。 */
export function accuracyPercent(value: number): number {
  return Math.floor(value * 1000) / 10;
}

/** CPM = 正确字符数 ÷ 有效分钟数（暂停时间已在 activeMs 中扣除） */
export function cpm(correctChars: number, activeMs: number): number {
  return activeMs > 0 ? correctChars / (activeMs / 60000) : 0;
}

/** WPM = (正确字符数 ÷ 5) ÷ 有效分钟数 */
export function wpm(correctChars: number, activeMs: number): number {
  return cpm(correctChars, activeMs) / 5;
}

/** 通关线：U0–U1 ≥ 85%，U2 起 ≥ 90% */
export function passLine(unit: number): number {
  return unit <= 1 ? 0.85 : 0.9;
}

/** 单元小考的盲打替代指标：本单元键中位反应时间上限（可调） */
export const QUIZ_MEDIAN_MS = 1200;
/** 星级判定和结算提示共用同一组门槛。 */
export const TWO_STAR_ACCURACY = 0.95;
export const THREE_STAR_ACCURACY = 0.98;

/**
 * 星级：0 = 没通关；1 = 通关；2 ≥ 95%；3 ≥ 98%。
 * 小考额外要求中位反应时间 ≤ QUIZ_MEDIAN_MS。
 * U4 起三星还要求速度够快（fast，见 threeStarWpm / IME_THREE_STAR_CPM），不够只给两星。
 */
export function stars(
  unit: number,
  acc: number,
  quizMedianMs?: number,
  fast = true,
): 0 | 1 | 2 | 3 {
  if (acc < passLine(unit)) return 0;
  if (quizMedianMs !== undefined && quizMedianMs > QUIZ_MEDIAN_MS) return 0;
  if (acc >= THREE_STAR_ACCURACY && fast) return 3;
  if (acc >= TWO_STAR_ACCURACY) return 2;
  return 1;
}

/** 三星速度门槛：U4 为 10 WPM，逐步提高到 U7 的 20 WPM；U3 及以前不要求 */
export function threeStarWpm(unit: number): number {
  if (unit < 4) return 0;
  return Math.round(10 + ((Math.min(unit, 7) - 4) * 10) / 3);
}

/** 中文课三星速度：每分钟 15 个字 */
export const IME_THREE_STAR_CPM = 15;

export function median(xs: readonly number[]): number | undefined {
  if (xs.length === 0) return undefined;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

/** 练习结算、同步和榜单用同一个课程星级口径。 */
export function lessonStars(
  lesson: { unit: number; kind: string; ime?: readonly unknown[] },
  run: { accuracy: number; wpm: number; cpm: number; medianMs?: number | null },
): 0 | 1 | 2 | 3 {
  return stars(
    lesson.unit,
    run.accuracy,
    lesson.kind === 'quiz' && !lesson.ime ? (run.medianMs ?? undefined) : undefined,
    lesson.ime ? run.cpm >= IME_THREE_STAR_CPM : run.wpm >= threeStarWpm(lesson.unit),
  );
}
