// 每日挑战弱键选择与可重放出题。by AI.Coding
import { expect, it } from 'vitest';
import { handCounts, inHandRange, leftTarget } from '../engine/hand-balance';
import { emptyProgress } from '../engine/progress';
import { challengeKeys, challengeText, selectChallengeWeak } from './challenge';
import { LESSONS } from './lessons';

it('新孩子回退最近学的键，熟练度排序考虑错误率、速度和样本量', () => {
  const learned = [...'fjdk asgheirutywopq;.'];
  const stat = (n: number, emaErr = 0, emaMs = 350) => ({
    n,
    emaErr,
    emaMs,
    confusions: {},
    updatedAt: 0,
  });
  const keys = learned.filter((key) => key !== ' ');
  expect(selectChallengeWeak({ f: stat(1, 1) }, keys)).toEqual(keys.slice(-8).reverse());
  const stats = {
    ...Object.fromEntries(keys.map((key) => [key, stat(60)])),
    f: stat(60, 0.3),
    d: stat(60, 0, 1000),
    j: stat(2),
  };
  expect(selectChallengeWeak(stats, keys).slice(0, 3)).toEqual(['f', 'j', 'd']);
});

it('本地按已打通课程选弱键，服务端可接受当前已解锁课程的键', () => {
  const progress = { '2-6': { ...emptyProgress(), firstPassedAt: 1 } };
  expect(challengeKeys(progress)).not.toContain('c');
  expect(challengeKeys(progress, true)).toEqual(expect.arrayContaining(['c', ',']));
  expect(challengeKeys(progress, true)).not.toContain('x');
});

it.each([
  { id: '2-6', weak: [...'ftegrq'] },
  { id: '2-6', weak: [...';jklhyu'] },
  { id: '3-2', weak: [...'qgrsedcv'] },
  { id: '4-1', weak: [...'QvBtxgRV'] },
  { id: '6-3', weak: [...'xV38?:-"'] },
])('$id 完整词、弱键至少三次、两手配比可重放', ({ id, weak }) => {
  const learned = LESSONS.find((lesson) => lesson.id === id)!.learned;
  for (const hand of [undefined, 'L', 'R'] as const) {
    const variants = new Set<string>();
    for (const seed of [0, 0xffffffff, ...Array.from({ length: 18 }, (_, i) => i + 1)]) {
      const text = challengeText(seed, weak, hand);
      expect(text).toBe(challengeText(seed, weak, hand));
      expect(text.length).toBeGreaterThanOrEqual(60);
      expect(text.length).toBeLessThanOrEqual(80);
      expect(text).toMatch(/^\S+( \S+)+$/);
      expect([...text].every((key) => learned.includes(key))).toBe(true);
      for (const key of weak) expect(text.split(key).length - 1).toBeGreaterThanOrEqual(3);
      const { L, R } = handCounts(text);
      expect(inHandRange(L / (L + R), leftTarget(hand)), text).toBe(true);
      variants.add(text);
    }
    expect(variants.size).toBe(20);
  }
});
