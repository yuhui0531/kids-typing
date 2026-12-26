// 管理台复用海岛题面及按键证据，防止显示合成的活动默认准确率。by AI.Coding
import { expect, it } from 'vitest';
import { islandRates } from '../../../admin/practice';
import { challengeTracks } from './challenges';
import { hitRate } from './logic';

it('同一目标错五次时分开显示首次正确和实际按键命中，证据缺失不猜测', () => {
  const text = challengeTracks[0]![0]!.levels[0]![1];
  const keys = (text[0] === 'j' ? 'f' : 'j').repeat(5) + text;
  const activity = {
    activityVer: 2,
    seed: 0,
    params: { island: 0, level: 0, difficulty: 0 },
    payload: [...keys].map((key, i) => [100 * (i + 1), key]),
  };
  const row = {
    kind: 'activity' as const,
    refId: 'islands',
    durationMs: keys.length * 100,
    activity,
  };
  expect(islandRates(row)).toEqual({
    hit: hitRate(text.length, 5),
    first: text.length - 1,
    targets: text.length,
    errors: 5,
  });
  expect(islandRates({ ...row, activity: undefined })).toBeNull();
  expect(islandRates({ ...row, refId: 'paper' })).toBeNull();
  expect(islandRates({ ...row, activity: { ...activity, activityVer: 999 } })).toBeNull();
  expect(islandRates({ ...row, activity: { ...activity, payload: [[1, 'invalid']] } })).toBeNull();
});
