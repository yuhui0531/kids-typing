// 雨类游戏的局时钟和暂停提示。by AI.Coding
import type { KeyInput } from '../input/keyboard';
import type { RainEvidence } from '../engine/rain';

const MAX_MS = 3 * 60000;

export const rainRemainingMs = (elapsed: number) => Math.max(0, MAX_MS - elapsed);

/** 只有实际按键才计入练习。自动落地会扣心，入门关错键则既不扣心也不得分。 */
export function rainHasInput(evidence: RainEvidence) {
  return evidence.events.length > 0;
}

export function rainPauseHint(input: KeyInput): string | undefined {
  if (input.type === 'ime') return '键盘变成中文啦，切回英文再玩';
  if (input.type === 'caps') return '大写锁定开着，按 Caps Lock 关掉';
  if (input.type === 'pause' || (input.type === 'key' && input.key === 'Escape')) return '';
}
