// 英文练习暂停和恢复的界面状态。by AI.Coding
export type LessonPhase = 'ready' | 'run' | 'paused' | 'rest' | 'ime' | 'caps' | 'done';

export function lessonPausePhase(phase: LessonPhase, to: LessonPhase): LessonPhase {
  if (phase === 'run' || (phase === 'ready' && to !== 'paused')) return to;
  if ((phase === 'ime' || phase === 'caps') && (to === 'ime' || to === 'caps')) return to;
  return phase;
}

/** 首键前的提示也应回到已经点击开始的练习。 */
export function lessonResumePhase(started: boolean): LessonPhase {
  return started ? 'run' : 'ready';
}
