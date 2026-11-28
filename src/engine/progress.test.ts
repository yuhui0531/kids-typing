import { describe, expect, it } from 'vitest';
import {
  applyAttempt,
  applyRescueDone,
  isUnlocked,
  type LessonProgress,
  type LessonRef,
} from './progress';

const L = (id: string, unit: number, kind: LessonRef['kind'] = 'lesson'): LessonRef => ({
  id,
  unit,
  kind,
});
const lessons = [L('0-1', 0, 'guide'), L('1-1', 1), L('1-2', 1), L('1-q', 1, 'quiz'), L('2-1', 2)];
const fail = { stars: 0, accuracy: 0.5, wpm: 5 };

describe('progress', () => {
  it('引导课不计分，完成即通过', () => {
    const { next } = applyAttempt(lessons[0]!, undefined, fail, 1);
    expect(next.firstPassedAt).toBe(1);
  });

  it('重练保留最佳成绩', () => {
    let p = applyAttempt(lessons[1]!, undefined, { stars: 3, accuracy: 0.99, wpm: 10 }, 1).next;
    p = applyAttempt(lessons[1]!, p, { stars: 1, accuracy: 0.86, wpm: 12 }, 2).next;
    expect(p).toMatchObject({
      stars: 3,
      bestAccuracy: 0.99,
      bestWpm: 12,
      attempts: 2,
      firstPassedAt: 1,
    });
  });

  it('连续失败 3 次推送加练；加练后以待回炉解锁下一课；之后通过清除待回炉', () => {
    let p: LessonProgress | undefined;
    const flags: boolean[] = [];
    for (let i = 0; i < 3; i++) {
      const r = applyAttempt(lessons[1]!, p, fail, i);
      p = r.next;
      flags.push(r.needRescue);
    }
    expect(flags).toEqual([false, false, true]);
    expect(isUnlocked('1-2', lessons, { '1-1': p })).toBe(false);
    p = applyRescueDone(p);
    expect(p.provisional).toBe(true);
    expect(isUnlocked('1-2', lessons, { '1-1': p })).toBe(true);
    // 待回炉后再失败不再重复推送加练
    expect(applyAttempt(lessons[1]!, p, fail, 9).needRescue).toBe(false);
    p = applyAttempt(lessons[1]!, p, { stars: 1, accuracy: 0.9, wpm: 5 }, 10).next;
    expect(p.provisional).toBe(false);
  });

  it('已通过的课重练失败，不推加练', () => {
    let p = applyAttempt(lessons[1]!, undefined, { stars: 1, accuracy: 0.9, wpm: 5 }, 0).next;
    for (let i = 0; i < 3; i++) {
      const r = applyAttempt(lessons[1]!, p, fail, i);
      p = r.next;
      expect(r.needRescue).toBe(false);
    }
  });

  it('解锁：第一课总是开；小考没过不挡下一单元', () => {
    const passed = applyAttempt(
      lessons[2]!,
      undefined,
      { stars: 1, accuracy: 0.9, wpm: 5 },
      0,
    ).next;
    expect(isUnlocked('0-1', lessons, {})).toBe(true);
    expect(isUnlocked('1-1', lessons, {})).toBe(false);
    expect(isUnlocked('1-q', lessons, { '1-2': passed })).toBe(true);
    expect(isUnlocked('2-1', lessons, { '1-2': passed })).toBe(true);
    expect(isUnlocked('2-1', lessons, {})).toBe(false);
    expect(isUnlocked('nope', lessons, {})).toBe(false);
  });

  it('小考失败不推加练', () => {
    let p: LessonProgress | undefined;
    for (let i = 0; i < 5; i++) {
      const r = applyAttempt(lessons[3]!, p, fail, i);
      p = r.next;
      expect(r.needRescue).toBe(false);
    }
  });
});
