// 贝壳任务和同一版本的凭证回放。by AI.Coding
import { describe, expect, it } from 'vitest';
import { buildShells, shells, SHELL_MS, sortShells, verifyShells } from './logic';
import { ACTIVITIES, activityBadges } from '../index';
import { nextPractice } from '../../ui/next-practice';

const learnedKeys = ['f', 'j', 'd', 's'];
const ctx = { learnedKeys, cleared: (id: string) => id === '1-3', familyItem: () => undefined };
const task = buildShells(42, ['d', 's'], learnedKeys)!;
const full = task.targets.map((key, i): [number, string] => [200 * i, key]);

describe('贝壳辨键', () => {
  it('注册的版本同种子确定混排，拒绝未学键和重复键', () => {
    expect(ACTIVITIES.get('shells')).toBe(shells);
    expect(buildShells(42, ['d', 's'], learnedKeys)).toEqual(task);
    expect(buildShells(42, ['d', 'x'], learnedKeys)).toBeNull();
    expect(buildShells(42, ['s', 's'], learnedKeys)).toBeNull();
    expect(task.targets.filter((key) => key === 'd')).toHaveLength(10);
  });

  it('错键不移动贝壳，超时不能多放，完成后能验证两盒收藏', () => {
    const payload = [
      [0, 'a'] as [number, string],
      ...full.map(([at, key]): [number, string] => [at + 200, key]),
    ];
    expect(sortShells(task, payload.slice(0, 1), 200)?.index).toBe(0);
    expect(verifyShells(task, payload.slice(0, 8), 2000)).toBeNull();
    expect(
      verifyShells(
        task,
        [
          [10, 's'],
          [11, 'd'],
        ],
        1000,
      ),
    ).toBeNull();
    expect(verifyShells(task, [[SHELL_MS + 1, 's']], SHELL_MS)).toBeNull();
    const result = verifyShells(task, payload, 4000)!;
    expect(result).toEqual({ score: 198, chars: 20, passed: true });
    expect(
      activityBadges(shells, { activityVer: 1, seed: 42, params: ['d', 's'], payload }, result),
    ).toEqual(expect.arrayContaining(['shell:d', 'shell:s']));
  });

  it('零样本用课程键，优先用反复混淆的两键', () => {
    expect(shells.params?.(ctx, {})).toEqual(['d', 's']);
    const stats = { f: { n: 30, emaErr: 0.5, emaMs: 100, updatedAt: 0, confusions: { j: 5 } } };
    expect(shells.params?.(ctx, stats)).toEqual(['f', 'j']);
    expect(nextPractice([], ctx, stats)).toBeUndefined();
    expect(nextPractice([{ key: 'd', pressed: 's', count: 3 }], ctx, stats)?.route).toEqual({
      name: 'activity',
      id: 'shells',
      params: ['d', 's'],
    });
    expect(
      nextPractice([{ key: 'd', pressed: 's', count: 3 }], { ...ctx, cleared: () => false }, stats)
        ?.route.name,
    ).toBe('drill');
  });
});

it('贝壳辨键的奖励按各自玩法和 UTC+8 自然日递减', async () => {
  const { coinsFor, coinsForRun } = await import('../../engine/combo');
  const t = Date.UTC(2026, 11, 6, 15, 58);
  const rec = {
    profileId: 'm',
    kind: 'activity' as const,
    refId: 'shells',
    startedAt: t,
    score: 200,
    complete: true,
    targetChars: 20,
    firstTryCorrect: 20,
    cpm: 40,
    wpm: 0,
    activityPassed: true,
  };
  const records = [
    { ...rec, clientId: '1' },
    { ...rec, clientId: '2', startedAt: t + 40_000 },
    { ...rec, clientId: '3', startedAt: t + 80_000 },
    { ...rec, clientId: '4', startedAt: t + 120_000 },
    { ...rec, clientId: 'failed', startedAt: t + 160_000, syncRejection: 'bad activity' },
  ];
  expect(coinsForRun(records, 'm', '3')).toBe(2);
  expect(coinsForRun(records, 'm', '4')).toBe(10);
  expect(coinsFor(records, 'm')).toBe(32);
});
