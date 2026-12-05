import { expect, it } from 'vitest';
import { rainPauseHint, rainRemainingMs } from './rain-play';

it('雨类游戏延迟到达最后一帧也不会倒计时为负值', () => {
  expect(rainRemainingMs(179999)).toBe(1);
  expect(rainRemainingMs(180000)).toBe(0);
  expect(rainRemainingMs(180010)).toBe(0);
});

it('雨类游戏为输入法、大写锁定、失焦和 Escape 暂停', () => {
  expect(rainPauseHint({ type: 'ime' })).toContain('切回英文');
  expect(rainPauseHint({ type: 'caps' })).toContain('Caps Lock');
  expect(rainPauseHint({ type: 'pause', reason: 'blur' })).toBe('');
  expect(rainPauseHint({ type: 'key', key: 'Escape', code: 'Escape', t: 0, shiftKey: false })).toBe(
    '',
  );
  expect(
    rainPauseHint({ type: 'key', key: 'f', code: 'KeyF', t: 0, shiftKey: false }),
  ).toBeUndefined();
});
