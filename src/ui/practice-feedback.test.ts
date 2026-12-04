// 用真实连击事件验证短提示，清理不依赖组件挂载。by AI.Coding
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ComboTracker } from '../engine/combo';
import { Session } from '../engine/session';
import { PracticeFeedback } from './practice-feedback.svelte';

let feedback: PracticeFeedback;

beforeEach(() => {
  vi.useFakeTimers();
  feedback = new PracticeFeedback(1000);
});

afterEach(() => {
  feedback.dispose();
  vi.useRealTimers();
});

/** 用普通按键推进指定个数的连击。 */
function hit(tracker: ComboTracker, count: number, ms = 100) {
  for (let i = 0; i < count; i++) feedback.update(tracker.correct({ key: 'a', ms }));
}

it('起跑领先不提示，曾落后或持平后才提示反超，每局只提示一次', () => {
  const session = new Session('aaaaaaaaaa');
  for (const t of [0, 100, 300]) {
    session.press('a', t);
    feedback.checkShadow(session, t);
    expect(feedback.note).toBeUndefined();
  }
  session.press('a', 350);
  feedback.checkShadow(session, 350);
  expect(feedback.mascotLine).toBe('超过影子啦！');
  vi.advanceTimersByTime(1400);
  for (const t of [520, 550]) {
    session.press('a', t);
    feedback.checkShadow(session, t);
  }
  expect(feedback.note).toBeUndefined();
});

it('只提示可见连击的断连和超时，继续连对即清掉减速提示', () => {
  const tracker = new ComboTracker(2);
  feedback.update(tracker.miss(true));
  expect(feedback.note).toBeUndefined();
  hit(tracker, 1); // 订正
  hit(tracker, 1, 3100); // 0 连超时
  hit(tracker, 1, 3100); // 1 连超时
  expect(feedback.slowFrom).toBeUndefined();
  hit(tracker, 2);
  feedback.update(tracker.miss(true)); // 4 连断连
  expect(feedback.note).toBeUndefined();
  hit(tracker, 6); // 订正，然后连对 5 个字
  feedback.update(tracker.miss(true));
  expect(feedback.mascotLine).toBe('差一点！');
  vi.advanceTimersByTime(1400);
  expect(feedback.note).toBeUndefined();
  hit(tracker, 6);
  hit(tracker, 1, 3100);
  expect(feedback.slowFrom).toBe(5);
  hit(tracker, 1);
  expect(feedback.slowFrom).toBeUndefined();
});

it('断连或超时后重回档位仍提示，里程碑分只发一次，100 连有专属文案', () => {
  const tracker = new ComboTracker(2);
  hit(tracker, 10);
  expect(feedback.award).toEqual({ name: '小火花！', bonus: 50 });
  feedback.update(tracker.miss(true));
  hit(tracker, 11);
  expect(feedback.award).toEqual({ name: '小火花！', bonus: 0 });
  hit(tracker, 15);
  expect(feedback.award).toEqual({ name: '星光闪闪！', bonus: 100 });
  hit(tracker, 1, 3100);
  hit(tracker, 12);
  expect(feedback.award).toEqual({ name: '星光闪闪！', bonus: 0 });
  hit(tracker, 25);
  expect(feedback.award).toEqual({ name: '狂热模式！', bonus: 200 });
  hit(tracker, 50);
  expect(feedback.award).toEqual({ name: '百连超级王！', bonus: 400 });
});

it('星轨从 25 连开始填充，49 到 50 不回退，超时短暂显示损失比例', () => {
  const tracker = new ComboTracker(2);
  hit(tracker, 24);
  expect(feedback.energy).toBeUndefined();
  hit(tracker, 1);
  expect(feedback.energy).toBe(0);
  hit(tracker, 10);
  expect(feedback.energy).toBe(0.4);
  hit(tracker, 14);
  expect(feedback.energy).toBe(0.96);
  hit(tracker, 3);
  expect(feedback.energy).toBe(1);
  hit(tracker, 1, 3100);
  expect(feedback.energy).toBeCloseTo(27 / 52);
  hit(tracker, 1);
  expect(feedback.energy).toBeCloseTo(3 / 25);
  feedback.dispose();
  expect(vi.getTimerCount()).toBe(0);
});
