// 下潜任务、氧气时间线、开箱和鱼类凭证。by AI.Coding
import { describe, expect, it } from 'vitest';
import { LESSONS } from '../../content/lessons';
import { activityBadges } from '../index';
import { activity, buildDive, DIVE_MS, MAX_OXYGEN, readDive, type DiveKeys } from './logic';

const learned = LESSONS.find((lesson) => lesson.id === '2-7')!.learned;
const seed = 47;
const task = buildDive(seed, 'p', learned)!;

/** 用同一条输入轨迹整段或分段重放。 */
function input(count: number): DiveKeys {
  return [
    ...task.prompts
      .slice(0, count)
      .map((prompt) => prompt.word)
      .join(''),
  ].map((key, i) => [180 * (i + 1), key]);
}

describe('海底寻宝', () => {
  it('航线可重建，词只用已学键，礁石和墨水练弱键或最近的键', () => {
    expect(buildDive(seed, 'p', learned)).toEqual(task);
    expect(buildDive(seed + 1, 'p', learned)).not.toEqual(task);
    expect(buildDive(seed, 'z', learned)).toBeNull();
    expect(
      task.prompts.every((prompt) => [...prompt.word].every((key) => learned.includes(key))),
    ).toBe(true);
    expect(task.prompts[4]?.word).toContain('p');
    expect(task.prompts[10]?.word).toContain('q');
    expect(task.prompts[22]?.word).toContain('p');
    expect(
      activity.params?.(
        { learnedKeys: learned, cleared: () => true, familyItem: () => undefined },
        {
          a: { emaErr: 0.8, emaMs: 200, n: 15, confusions: {}, updatedAt: 0 },
          z: { emaErr: 1, emaMs: 200, n: 20, confusions: {}, updatedAt: 0 },
        },
      ),
    ).toBe('a');
  });

  it('错键只随时间漏氧，完成词会补氧，枯竭后不能补录输入', () => {
    const wrong = task.prompts[0]!.word[0] === 'z' ? 'b' : 'z';
    expect(readDive(task, [[200, wrong]], 200)).toMatchObject({
      chars: 0,
      oxygen: MAX_OXYGEN - 200,
    });
    const keys = input(1);
    const partial = keys.slice(0, -1);
    expect(readDive(task, partial, keys.at(-1)![0])?.index).toBe(0);
    expect(readDive(task, keys, keys.at(-1)![0])).toMatchObject({ index: 1, oxygen: MAX_OXYGEN });
    expect(readDive(task, [[MAX_OXYGEN, 'f']], MAX_OXYGEN)).toBeNull();
    expect(
      readDive(
        task,
        [
          [10, 'f'],
          [20, 'j'],
        ],
        200,
      ),
    ).toBeNull();
    expect(readDive(task, [[201, 'f']], 200)).toBeNull();
  });

  it('随机事件在开箱时生效，结束后才发放真实鱼类收藏', () => {
    const keys = input(6);
    const at = keys.at(-1)![0];
    const event = task.prompts[2]!;
    if (event.kind !== 'event') throw new Error('第三个提示应是随机事件');
    const caught = task.prompts[5]!;
    if (caught.kind !== 'chest') throw new Error('第六个提示应是宝箱');
    expect(readDive(task, keys, at)).toMatchObject({
      pearls: 5 * event.event.multiplier,
      fish: [caught.fish.id],
    });
    expect(activity.replay!.verify(task, keys, at)).toBeNull();
    const settled = activity.replay!.verify(task, keys, DIVE_MS)!;
    expect(settled).toMatchObject({ passed: true, chars: keys.length });
    expect(
      activityBadges(activity, { activityVer: 1, seed, params: 'p', payload: keys }, settled),
    ).toEqual([`fish:${caught.fish.id}`]);
    expect(activity.replay!.verify(task, [], MAX_OXYGEN + 0.5)).toEqual({
      score: 0,
      chars: 0,
      passed: false,
    });
  });
});
