// 解锁、失败兜底、待回炉。规则见 design.md 2.2。by AI.Coding

export type LessonKind = 'guide' | 'lesson' | 'quiz';

export interface LessonRef {
  id: string;
  unit: number;
  kind: LessonKind;
}

export interface LessonProgress {
  stars: number;
  bestAccuracy: number;
  bestWpm: number;
  attempts: number;
  failStreak: number;
  /** 待回炉：连续失败后靠加练解锁了下一课 */
  provisional: boolean;
  firstPassedAt?: number;
  provisionalAt?: number;
}

export interface Attempt {
  stars: number;
  accuracy: number;
  wpm: number;
}

export const FAILS_BEFORE_RESCUE = 3;

export const emptyProgress = (): LessonProgress => ({
  stars: 0,
  bestAccuracy: 0,
  bestWpm: 0,
  attempts: 0,
  failStreak: 0,
  provisional: false,
});

/**
 * 记录一次完成的练习。重练时保留最佳成绩。
 * needRescue：同一课连续失败 3 次，应推送这课弱键的加练（小考不阻塞，不需要）。
 * 引导课（U0）不计分，完成即通过。
 */
export function applyAttempt(
  lesson: LessonRef,
  prev: LessonProgress | undefined,
  a: Attempt,
  now: number,
): { next: LessonProgress; needRescue: boolean } {
  const p = { ...(prev ?? emptyProgress()) };
  p.attempts++;
  p.bestAccuracy = Math.max(p.bestAccuracy, a.accuracy);
  p.bestWpm = Math.max(p.bestWpm, a.wpm);
  const passed = lesson.kind === 'guide' || a.stars >= 1;
  if (passed) {
    p.stars = Math.max(p.stars, a.stars);
    p.failStreak = 0;
    p.provisional = false;
    p.firstPassedAt ??= now;
    return { next: p, needRescue: false };
  }
  p.failStreak++;
  const needRescue =
    lesson.kind === 'lesson' && !isCleared(p) && p.failStreak >= FAILS_BEFORE_RESCUE;
  return { next: p, needRescue };
}

/** 加练完成：以"待回炉"状态解锁下一课 */
export function applyRescueDone(prev: LessonProgress | undefined, at?: number): LessonProgress {
  const p = { ...(prev ?? emptyProgress()), failStreak: 0 };
  if (p.firstPassedAt === undefined) {
    p.provisional = true;
    if (at !== undefined) p.provisionalAt = Math.min(at, p.provisionalAt ?? at);
  }
  return p;
}

/** 通过过或待回炉，都算"已打通"，可以往后走 */
export function isCleared(p: LessonProgress | undefined): boolean {
  return !!p && (p.firstPassedAt !== undefined || p.provisional);
}

/** 历史奖励以开局前的通关或已完成的加练为准。 */
export function isClearedAt(p: LessonProgress | undefined, at: number): boolean {
  return (
    !!p &&
    ((p.firstPassedAt !== undefined && p.firstPassedAt <= at) ||
      (p.provisionalAt !== undefined && p.provisionalAt <= at))
  );
}

/** 先修课只沿必修主线回溯。指名某次小考时，小考仍然是目标。 */
export function prerequisite(lessonId: string, lessons: readonly LessonRef[]) {
  const index = lessons.findIndex((lesson) => lesson.id === lessonId);
  for (let i = index - 1; i >= 0; i--) {
    if (lessons[i]!.kind !== 'quiz') return lessons[i];
  }
  return undefined;
}

/** 游戏解锁进度。到达过的必修课可作为起点，不追补有缺项的历史记录。 */
export function requiredProgress(
  lessonId: string,
  lessons: readonly LessonRef[],
  progress: Readonly<Record<string, LessonProgress | undefined>>,
) {
  let total = 0;
  let left = 0;
  let reached = false;
  let current = lessons.find((lesson) => lesson.id === lessonId);
  while (current) {
    total++;
    reached ||= isCleared(progress[current.id]);
    if (!reached) left++;
    current = prerequisite(current.id, lessons);
  }
  return { total, left };
}

/** 第一课总是解锁；小考也需要前一课打通，但没过不挡下一单元。 */
export function isUnlocked(
  lessonId: string,
  lessons: readonly LessonRef[],
  progress: Readonly<Record<string, LessonProgress | undefined>>,
): boolean {
  const prev = prerequisite(lessonId, lessons);
  return prev ? isCleared(progress[prev.id]) : lessons.some((lesson) => lesson.id === lessonId);
}
