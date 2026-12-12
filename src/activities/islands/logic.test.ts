// 海岛闯关的关卡索引、草稿和接力证据。by AI.Coding
import { describe, expect, it } from 'vitest';
import { ACTIVITIES, checkActivityEvidence } from '../index';
import { ACTIVITY_MAX_MS } from '../types';
import { islandNames, tracks } from './content';
import { challengeTracks } from './challenges';
import {
  activity,
  MAX_ISLAND_KEYS,
  ISLAND_MAX_MS,
  readParams,
  replayKeys,
  passTarget,
  segmentTarget,
  islandSegments,
  starsFor,
} from './logic';

const ctx = {
  learnedKeys: ['f', 'j'],
  cleared: (id: string) => id === '1-1',
  familyItem: () => undefined,
};
const start = { island: 0, level: 0, difficulty: 0 };
const relay = { id: crypto.randomUUID(), members: ['alpha', 'bravo', 'charlie'], leg: 1 };
const keys = (text: string) => [...text].map((key, i): [number, string] => [100 * (i + 1), key]);
const evidence = { activityVer: 1, seed: 5, params: start, payload: keys('fjfj') };

describe('海岛闯关', () => {
  it('旧版从 1-1 后开放，默认练习 F/J，不上榜也不补发币', () => {
    expect(ACTIVITIES.get('islands')).toBe(activity);
    expect(activity).toMatchObject({ category: 'play', ranked: false, restartMode: 'round' });
    expect(activity.params?.(ctx, {})).toEqual(start);
    expect(
      checkActivityEvidence(activity, evidence, 1000, { ...ctx, cleared: () => false }),
    ).toBeNull();
    const result = checkActivityEvidence(activity, evidence, 1000, ctx)!.result;
    expect(result).toEqual({
      passed: true,
      score: 100,
      chars: 4,
      typing: { firstTryCorrect: 4, extraErrors: 0, accuracy: 1 },
    });
    expect(activity.coins.perRun(result)).toBe(0);
  });

  it('旧版两条航线的每关仍可以按原始题面重放', () => {
    expect(new Set(islandNames).size).toBe(12);
    expect(tracks).toHaveLength(2);
    tracks.forEach((track, difficulty) => {
      expect(track).toHaveLength(12);
      track.forEach(({ skill, levels }, island) => {
        expect(skill.length).toBeGreaterThan(0);
        expect(levels).toHaveLength(12);
        levels.forEach(([title, text, tip], level) => {
          const params = { island, level, difficulty };
          expect(activity.versions![1]!.build(0, params, ctx)).toEqual({
            ...params,
            title,
            text,
            tip,
          });
          expect(
            checkActivityEvidence(
              activity,
              { ...evidence, params, payload: keys(text) },
              text.length * 100,
              ctx,
            )?.result,
          ).toEqual({
            passed: true,
            chars: text.length,
            score: 100,
            typing: { firstTryCorrect: text.length, extraErrors: 0, accuracy: 1 },
          });
        });
      });
    });
  });

  it('草稿只按正确键推进，重练收集的是目标键且不会重复', () => {
    expect(replayKeys('fjfj', null, 0)).toEqual({ pos: 0, missed: '', errors: 0 });
    const payload = keys('xxfffjfj');
    const draft = replayKeys('fjfj', payload.slice(0, 5), 500)!;
    expect(draft).toEqual({ pos: 1, missed: 'fj', errors: 4 });
    expect(activity.versions![1]!.build(42, { ...start, review: draft.missed }, ctx)?.text).toBe(
      'fjfj',
    );
    expect(activity.versions![1]!.build(42, { ...start, review: 'j' }, ctx)?.text).toBe('jj');
    expect(checkActivityEvidence(activity, { ...evidence, payload }, 800, ctx)?.result).toEqual({
      passed: true,
      chars: 4,
      score: 50,
      typing: { firstTryCorrect: 2, extraErrors: 2, accuracy: 0.5 },
    });
  });

  it('同一目标键多次出现时按每个位置统计首次命中，回练仍用独立题面', () => {
    const normal = checkActivityEvidence(
      activity,
      { ...evidence, payload: keys('xfjxfj') },
      800,
      ctx,
    );
    expect(normal?.result.typing).toEqual({ firstTryCorrect: 2, extraErrors: 0, accuracy: 0.5 });
    const review = checkActivityEvidence(
      activity,
      {
        ...evidence,
        params: { ...start, review: 'f' },
        payload: keys('fxxf'),
      },
      800,
      ctx,
    );
    expect(review?.result.typing).toEqual({ firstTryCorrect: 1, extraErrors: 1, accuracy: 0.5 });
  });

  it('中途退出不能结算，超时或按键上限只记已完成字数', () => {
    const partial = { ...evidence, payload: keys('fj') };
    expect(checkActivityEvidence(activity, partial, 1000, ctx)).toBeNull();
    expect(checkActivityEvidence(activity, partial, ACTIVITY_MAX_MS, ctx)?.result).toMatchObject({
      passed: false,
      chars: 2,
    });
    expect(
      checkActivityEvidence(activity, { ...partial, payload: null }, ACTIVITY_MAX_MS, ctx)?.result,
    ).toEqual({
      passed: false,
      chars: 0,
      score: 0,
      typing: { firstTryCorrect: 0, extraErrors: 0, accuracy: 0 },
    });
    const members = Array.from({ length: 8 }, (_, i) => String(i).padEnd(80, 'x'));
    const params = { ...start, relay: { ...relay, members } };
    const payload = Array.from({ length: MAX_ISLAND_KEYS }, (_, i) => [100_000 + i, 'x']);
    expect(
      checkActivityEvidence(activity, { ...evidence, params, payload }, 120_000, ctx)?.result,
    ).toEqual({
      passed: false,
      chars: 0,
      score: 0,
      typing: { firstTryCorrect: 0, extraErrors: MAX_ISLAND_KEYS, accuracy: 0 },
    });
    expect(replayKeys('fjfj', [...payload, [120_000, 'f']], 120_000)).toBeNull();
  });

  it('拒绝伪造的时间、额外按键、粘贴和无效字符', () => {
    for (const payload of [
      undefined,
      {},
      [[-1, 'f']],
      [[1.5, 'f']],
      [[NaN, 'f']],
      [
        [12, 'f'],
        [11, 'j'],
      ],
      [[1001, 'f']],
      [[100, 'fjfj']],
      [[100, 'F']],
      [[100, '中']],
      [[100, '\n']],
      [[100, 2]],
      [[100, 'f', 1]],
      keys('fjfjf'),
    ])
      expect(replayKeys('fjfj', payload, 1000)).toBeNull();
    for (const elapsed of [Infinity, NaN, -1, ISLAND_MAX_MS + 1])
      expect(replayKeys('fjfj', [], elapsed)).toBeNull();
  });

  it('仅允许指定棒次的本人提交，复习不计接力', () => {
    const params = { ...start, relay };
    const upload = (memberId: string) =>
      activity.uploadParams!(params, { ...ctx, identity: { memberId, runId: 'run' } });
    expect(readParams(params)).toEqual(params);
    expect(activity.uploadParams!(params, ctx)).toBe(false);
    expect(upload('bravo')).toBe(true);
    expect(upload('alpha')).toBe(false);
    expect(upload('visitor')).toBe(false);
    expect(activity.uploadParams!({ ...start, review: 'j' }, ctx)).toBe(true);
    expect(readParams({ ...params, review: 'j' })).toBeNull();
  });

  it('拒绝越界关卡、非目标键和非法接力快照', () => {
    for (const value of [null, {}, [], { level: 1 }, '0']) expect(readParams(value)).toBeNull();
    for (const patch of [
      { difficulty: 2 },
      { island: 12 },
      { level: 12 },
      { level: -1 },
      { island: 1.5 },
      { difficulty: '1' },
      { level: NaN },
      { review: '' },
      { review: 'ff' },
      { review: 'fk' },
      { review: null },
      { relay: null },
      { relay: [] },
    ])
      expect(readParams({ ...start, ...patch })).toBeNull();
    for (const patch of [
      { id: 'invalid' },
      { leg: 1.5 },
      { leg: -1 },
      { leg: 3 },
      { members: ['bravo'] },
      { members: ['a', 'a'] },
      { members: [null, 'a'] },
      { members: ['', 'b'] },
      { members: ['a', ' x'] },
      { members: [...'123456789'] },
      { other: 'data' },
    ])
      expect(readParams({ ...start, relay: { ...relay, ...patch } })).toBeNull();
  });
});

describe('百键挑战', () => {
  const replay = (text: string, params = start, at = text.length * 100) =>
    checkActivityEvidence(
      activity,
      { ...evidence, activityVer: 2, params, payload: keys(text) },
      at,
      ctx,
    );
  it('两条航线每一关都需正确输入至少一百个非空格键，全部证据都能被服务端重放', () => {
    expect(activity.version).toBe(2);
    for (const [difficulty, track] of challengeTracks.entries()) {
      for (const [island, course] of track.entries()) {
        for (const [level, [, text]] of course.levels.entries()) {
          const params = { island, level, difficulty };
          expect(text.replaceAll(' ', '').length).toBeGreaterThanOrEqual(100);
          const checked = replay(text, params);
          expect(checked?.result).toMatchObject({ passed: true, score: 100, chars: text.length });
          expect(checked?.suspicious).toBe(false);
          expect(replay(text.slice(0, 99), params)).toBeNull();
          expect(replay(text.slice(0, 99), params, ISLAND_MAX_MS)?.result.passed).toBe(false);
        }
      }
    }
  });
  it('一段反复出错不能靠其它段平摊，同样错误分散且各段达标则可过关', () => {
    const text = challengeTracks[0]![0]!.levels[0]![1];
    const concentrated = 'x'.repeat(8) + text;
    const marked = replay(concentrated)!.result;
    expect(marked.score).toBeGreaterThanOrEqual(passTarget(start));
    expect(marked.passed).toBe(false);
    const parts = islandSegments(text, keys(concentrated));
    expect(parts[0]!.rate).toBeLessThan(segmentTarget(start));
    expect(parts.reduce((s, p) => s + p.correct, 0)).toBe(text.length);
    const scatter = (wrong: string) =>
      parts
        .map(
          (_, i) =>
            wrong +
            text.slice(Math.ceil((i * text.length) / 4), Math.ceil(((i + 1) * text.length) / 4)),
        )
        .join('');
    const balanced = scatter('xx');
    expect(replay(balanced)?.result).toMatchObject({ score: marked.score, passed: true });
    const belowTotal = scatter('xxx');
    expect(
      islandSegments(text, keys(belowTotal)).every((p) => p.rate >= segmentTarget(start)),
    ).toBe(true);
    expect(replay(belowTotal)?.result.passed).toBe(false);
    expect(replay(text, start, ISLAND_MAX_MS)?.result.passed).toBe(true);
    expect(replay(text, start, ISLAND_MAX_MS + 1)).toBeNull();
    expect(replay('fjfj')).toBeNull();
    expect(checkActivityEvidence(activity, evidence, ACTIVITY_MAX_MS + 1, ctx)).toBeNull();
  });
  it('正确率递进，综合关更严格，星级不计回练或接力，瞬发连击不记奖励', () => {
    const final = { island: 11, level: 11, difficulty: 1 };
    expect([passTarget(start), passTarget({ ...start, level: 3 }), passTarget(final)]).toEqual([
      90, 91, 97,
    ]);
    expect([89, 90, 95, 100].map((s) => starsFor(s, start))).toEqual([0, 1, 2, 3]);
    expect(starsFor(100, { ...start, relay })).toBe(0);
    expect(starsFor(100, { ...start, review: 'f' })).toBe(0);
    const text = challengeTracks[0]![0]!.levels[0]![1];
    expect(
      checkActivityEvidence(
        activity,
        { ...evidence, activityVer: 2, payload: [...text].map((k) => [200, k]) },
        60000,
        ctx,
      )?.suspicious,
    ).toBe(true);
  });
});
