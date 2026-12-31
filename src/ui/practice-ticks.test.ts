// 练习计时器只在活动阶段拥有定期回调。by AI.Coding
import { afterEach, expect, it, vi } from 'vitest';
import { practiceTicks } from './practice-ticks';

afterEach(() => vi.useRealTimers());

it('暂停、隐藏与退出间隔不分配计时器，恢复后维持原步长', () => {
  vi.useFakeTimers();
  const sample = vi.fn();
  expect(practiceTicks(false, 50, sample)).toBeUndefined();
  expect(vi.getTimerCount()).toBe(0);
  const stop = practiceTicks(true, 50, sample);
  vi.advanceTimersByTime(125);
  expect(sample).toHaveBeenCalledTimes(2);
  stop?.();
  vi.advanceTimersByTime(500);
  expect(sample).toHaveBeenCalledTimes(2);
  expect(vi.getTimerCount()).toBe(0);

  const resume = practiceTicks(true, 50, sample);
  vi.advanceTimersByTime(49);
  expect(sample).toHaveBeenCalledTimes(2);
  vi.advanceTimersByTime(1);
  expect(sample).toHaveBeenCalledTimes(3);
  resume?.();
  expect(vi.getTimerCount()).toBe(0);
});
