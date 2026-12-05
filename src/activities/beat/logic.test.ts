// 曲谱、节奏容错以及乐器收藏凭证。by AI.Coding
import { expect, it } from 'vitest';
import { LESSONS } from '../../content/lessons';
import { activityBadges } from '../index';
import { activity, BEAT_MS, buildBeat, readBeat, type BeatTake } from './logic';

const learned = LESSONS.find((lesson) => lesson.id === '1-7')!.learned;
const seed = 85;
const task = buildBeat(seed, null, learned)!;

/** 用相同输入量构造匀速、抢拍和慢拍轨迹。 */
function play(interval: number, count = 24): BeatTake {
  return {
    tempo: 'slow',
    start: 0,
    hits: task.notes.slice(0, count).map((key, i) => [interval * (i + 1), key]),
  };
}

it('曲谱稳定并限制在基准键，不能改参数指定曲目', () => {
  expect(buildBeat(seed, null, [...learned, 'x'])).toEqual(task);
  expect(buildBeat(seed, ['f'], learned)).toBeNull();
  expect(buildBeat(seed, null, ['a'])).toBeNull();
});

it('±300ms 包边，慢拍不判错，持续稳定比抢拍得分高', () => {
  expect(readBeat(task, play(700, 1), 700)?.score).toBe(8);
  expect(readBeat(task, play(1300, 1), 1300)?.score).toBe(8);
  expect(readBeat(task, play(1301, 1), 1301)).toMatchObject({ score: 5, chars: 1, next: 2301 });
  const slow = readBeat(task, play(1450), BEAT_MS)!;
  const rushed = readBeat(task, play(90), BEAT_MS)!;
  const steady = readBeat(task, play(1000), BEAT_MS)!;
  expect(slow.chars).toBe(24);
  expect(slow.score).toBeGreaterThan(rushed.score);
  expect(steady.score).toBeGreaterThan(slow.score);
});

it('重放恢复到当前词，拒绝倒序和重叠输入，结束后才解锁音色', () => {
  const take = play(1000);
  expect(readBeat(task, { ...take, hits: take.hits.slice(0, 4) }, 4500)).toMatchObject({
    chars: 4,
  });
  expect(readBeat(task, { ...take, hits: [take.hits[1], take.hits[0]] }, 4000)).toBeNull();
  expect(
    readBeat(
      task,
      {
        ...take,
        hits: [
          [500, 'z'],
          [519, 'z'],
        ],
      },
      500,
    ),
  ).toBeNull();
  expect(readBeat(task, { ...take, hits: [[100, 'z']] }, 100)?.chars).toBe(0);
  expect(activity.replay!.verify(task, take, BEAT_MS - 1)).toBeNull();
  const settled = activity.replay!.verify(task, take, BEAT_MS)!;
  const { tempo, start, hits } = take;
  expect(
    activityBadges(
      activity,
      { activityVer: 1, seed, params: null, payload: { tempo, start, hits } },
      settled,
    ),
  ).toEqual(['beat-tone:wood', 'beat-tone:bass']);
});
