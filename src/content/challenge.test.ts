// 每日挑战弱键选择与可重放出题。by AI.Coding
import { expect, it } from 'vitest';
import { handCounts, handOf, inHandRange, leftTarget } from '../engine/hand-balance';
import { emptyProgress } from '../engine/progress';
import { challengeKeys, challengeText, selectChallengeWeak } from './challenge';
import { CHALLENGE_UNIT, LESSONS, seeded } from './lessons';

type CpuUsage = { user: number; system: number };
declare const process: { threadCpuUsage(previous?: CpuUsage): CpuUsage };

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

it('旧种子快照的离线观测仍能逐字重放', () => {
  expect(challengeText(0, [...'qwerty,'], 'R')).toBe(
    'cou wu qi lull try te try ye pei i, pi qi lull a, i, qi re wow',
  );
});

it('原本抛错的种子使用确定性兜底，练齐每个弱键并保持配比', () => {
  const weak = [...'jUHpn"OJ'];
  const text = challengeText(2694671794, weak, 'L');
  expect(text).toBe(challengeText(2694671794, weak, 'L'));
  expect(text.length).toBeGreaterThanOrEqual(60);
  expect(text.length).toBeLessThanOrEqual(80);
  for (const key of weak) expect(text.split(key).length - 1).toBeGreaterThanOrEqual(3);
  const { L, R } = handCounts(text);
  expect(inHandRange(L / (L + R), leftTarget('L'))).toBe(true);
});

it('随机 200 个合法快照每局占用线程少于 20ms，字数和弱键覆盖均达标', () => {
  const rng = seeded(0x3a9eeb7);
  const u2 = LESSONS.findLastIndex((lesson) => lesson.unit === CHALLENGE_UNIT);
  const courses = LESSONS.slice(u2);
  const hands = [undefined, 'L', 'R'] as const;
  for (let i = 0; i < 200; i++) {
    const lesson = courses[Math.floor(rng() * courses.length)]!;
    const keys = lesson.learned.filter((key) => handOf(key));
    const weak = Array.from(
      { length: 6 + Math.floor(rng() * 3) },
      () => keys.splice(Math.floor(rng() * keys.length), 1)[0]!,
    );
    const seed = Math.floor(rng() * 0x100000000);
    const hand = hands[Math.floor(rng() * hands.length)];
    // 测量同步出题实际占用的线程时间，排除并行测试进程的调度等待。
    const start = process.threadCpuUsage();
    const text = challengeText(seed, weak, hand);
    const { user, system } = process.threadCpuUsage(start);
    const elapsed = (user + system) / 1000;
    expect(elapsed, `${lesson.id} / ${seed} / ${weak.join('')} / ${hand}`).toBeLessThan(20);
    expect(text.length).toBeGreaterThanOrEqual(60);
    expect(text.length).toBeLessThanOrEqual(80);
    expect([...text].every((key) => lesson.learned.includes(key))).toBe(true);
    for (const key of weak) expect(text.split(key).length - 1).toBeGreaterThanOrEqual(3);
    const { L, R } = handCounts(text);
    expect(inHandRange(L / (L + R), leftTarget(hand)), text).toBe(true);
  }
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
