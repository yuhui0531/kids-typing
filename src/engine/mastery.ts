// 按每个键的熟练度决定提示强弱（design.md 2.3）。

import type { KeyStat } from './adaptive';

/** strong：立即高亮；medium：犹豫 1.5 秒后高亮；weak：不高亮，连续按错 2 次才提示 */
export type HintLevel = 'strong' | 'medium' | 'weak';

// 阈值可调
export const MASTERY = {
  minSamplesMedium: 20,
  minSamplesHigh: 50,
  mediumErr: 0.15,
  highErr: 0.05,
  mediumMs: 1200,
  highMs: 700,
  hesitateMs: 1500,
  wrongsBeforeHint: 2,
};

export function hintLevel(s: KeyStat | undefined): HintLevel {
  if (!s || s.n < MASTERY.minSamplesMedium) return 'strong';
  if (s.n >= MASTERY.minSamplesHigh && s.emaErr <= MASTERY.highErr && s.emaMs <= MASTERY.highMs)
    return 'weak';
  if (s.emaErr <= MASTERY.mediumErr && s.emaMs <= MASTERY.mediumMs) return 'medium';
  return 'strong';
}

/** 现在要不要高亮当前键。medium 档按错 2 次也会提示（假设，避免干等）。 */
export function shouldHighlight(level: HintLevel, waitingMs: number, wrongs: number): boolean {
  if (level === 'strong') return true;
  if (wrongs >= MASTERY.wrongsBeforeHint) return true;
  return level === 'medium' && waitingMs >= MASTERY.hesitateMs;
}
