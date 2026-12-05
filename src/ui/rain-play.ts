// 雨类游戏的局时钟和暂停提示。by AI.Coding
import type { KeyInput } from '../input/keyboard';

const MAX_MS = 3 * 60000;

export const rainRemainingMs = (elapsed: number) => Math.max(0, MAX_MS - elapsed);

export function rainPauseHint(input: KeyInput): string | undefined {
  if (input.type === 'ime') return '键盘变成中文啦，切回英文再玩';
  if (input.type === 'caps') return '大写锁定开着，按 Caps Lock 关掉';
  if (input.type === 'pause' || (input.type === 'key' && input.key === 'Escape')) return '';
}
