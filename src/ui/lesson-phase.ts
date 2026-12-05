// 英文练习暂停和恢复的界面状态。by AI.Coding
export type LessonPhase = 'warmup' | 'ready' | 'run' | 'paused' | 'rest' | 'ime' | 'caps' | 'done';

export function lessonPausePhase(phase: LessonPhase, to: LessonPhase): LessonPhase {
  if (
    phase === 'run' ||
    ((phase === 'ready' || phase === 'warmup') && (to === 'ime' || to === 'caps'))
  )
    return to;
  if ((phase === 'ime' || phase === 'caps') && (to === 'ime' || to === 'caps')) return to;
  return phase;
}

/** 首键前的提示也应回到已经点击开始的练习。 */
export function lessonResumePhase(
  started: boolean,
  beforeStart: 'warmup' | 'ready' = 'ready',
): LessonPhase {
  return started ? 'run' : beforeStart;
}

export const START_HOLD_MS = 600;
export type StartKey = 'KeyF' | 'KeyJ';

/** 只允许实体 F、J 加入开局暗号。 */
export function isStartKey(code: string): code is StartKey {
  return code === 'KeyF' || code === 'KeyJ';
}

/** 双键保持满时后等待全部松开，失焦等中断取消已按住状态。 */
export class StartChord {
  private readonly held = new Set<StartKey>();
  since?: number;
  armed = false;

  /** 重复按下不重置计时，计时从后一颗键按下开始。 */
  down(code: StartKey, t: number) {
    if (this.held.has(code)) return;
    this.held.add(code);
    if (this.held.size === 2 && !this.armed) this.since = t;
  }

  /** 定时器与松键用同一规则确认保持时间。 */
  advance(t: number) {
    if (this.since !== undefined && t - this.since >= START_HOLD_MS) this.armed = true;
  }

  /** 早松则归零，满时则等剩余的键全松开。 */
  up(code: StartKey, t: number): boolean {
    if (!this.held.has(code)) return false;
    this.advance(t);
    this.held.delete(code);
    this.since = undefined;
    if (!this.armed || this.held.size) return false;
    this.reset();
    return true;
  }

  /** 可供键帽显示各键是否按住。 */
  has(code: StartKey): boolean {
    return this.held.has(code);
  }

  /** 中断后必须重新按暗号。 */
  reset() {
    this.held.clear();
    this.since = undefined;
    this.armed = false;
  }
}
