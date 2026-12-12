// 按家庭成员分离贴纸和接力记录。by AI.Coding
import { describe, expect, it } from 'vitest';
import type { SessionRec } from '../../store/db';
import {
  soloMasks,
  familyStars,
  nextStop,
  earned,
  memberLabel,
  voyageProgress,
  islandHome,
} from './history';

const base = { island: 2, level: 1, difficulty: 0 };
const relay = { id: '12345678-abcd-4321-a123-123456789012', members: ['a', 'b', 'c'], leg: 0 };
const step = (id: string, leg: number, team = relay) =>
  record(id, { ...base, difficulty: leg % 2, relay: { ...team, leg } });
function record(
  profileId: string,
  params: unknown = base,
  patch: Partial<SessionRec> = {},
): SessionRec {
  return {
    profileId,
    kind: 'activity',
    refId: 'islands',
    complete: true,
    activityPassed: true,
    activity: { params },
    ...patch,
  } as SessionRec;
}
describe('海岛家庭记录', () => {
  it('续玩后回到对应难度，接力返回不把最后一棒的难度带给首位成员', () => {
    const resumed = { ...base, difficulty: 1 };
    expect(islandHome(resumed, 'map')).toEqual({
      name: 'islands',
      from: 'map',
      island: 2,
      difficulty: 1,
    });
    expect(islandHome({ ...resumed, relay }, 'map').difficulty).toBeUndefined();
  });
  it('新版按成员、难度、最高星级逐关开放；老成绩保留贴纸，不能跳过百键练习', () => {
    const clear = (level: number, score = 100, patch: Partial<SessionRec> = {}, params = {}) =>
      record('a', null, {
        activity: {
          activityVer: 2,
          seed: 1,
          payload: [],
          params: { ...base, island: 0, level, ...params },
        },
        score,
        ...patch,
      });
    const rows = [
      record('a', { ...base, island: 0, level: 1 }),
      clear(0, 97),
      clear(0, 90),
      clear(1, 100, { suspicious: true }),
      clear(1, 100, { syncRejection: 'rejected' }),
      clear(1, 100, { activityPassed: false }),
      clear(1, 100, { profileId: 'b' }),
      clear(1, 100, {}, { relay }),
      clear(1, 100, {}, { difficulty: 1 }),
      clear(1, 100, {}, { review: 'f' }),
      clear(2),
    ];
    expect(soloMasks(rows, 'a', 0)[0]).toBe(7);
    expect(voyageProgress(rows, 'a', 0)).toMatchObject({
      frontier: 1,
      totalStars: 2,
      completed: 1,
    });
    expect(voyageProgress(rows, 'b', 0).completed).toBe(0);
    expect(voyageProgress(rows, 'a', 1).completed).toBe(0);
    expect(voyageProgress([...rows, clear(1)], 'a', 0)).toMatchObject({
      frontier: 3,
      totalStars: 8,
      completed: 3,
    });
    const all = Array.from({ length: 144 }, (_, i) =>
      clear(i % 12, 100, {}, { island: Math.floor(i / 12) }),
    );
    expect(voyageProgress(all.slice(0, 12), 'a', 0)).toMatchObject({
      frontier: 12,
      totalStars: 36,
    });
    expect(voyageProgress(all, 'a', 0)).toMatchObject({
      frontier: 143,
      totalStars: 432,
      completed: 144,
    });
  });
  it('个人按成员、难度去重，只计有效的单人通关', () => {
    const rows = [
      record('a'),
      record('a'),
      record('b', { ...base, level: 0 }),
      record('a', { ...base, difficulty: 1, level: 5 }),
      step('a', 0),
      record('a', { ...base, island: 0, level: 0, review: 'f' }),
      record('a', null),
      ...[
        { syncRejection: 'invalid' },
        { suspicious: true },
        { complete: false },
        { activityPassed: false },
        { refId: 'other' },
      ].map((p) => record('a', { ...base, level: 3 }, p)),
    ];
    expect(soloMasks(rows, 'a', 0)).toEqual([0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(soloMasks(rows, 'a', 1)[2]).toBe(32);
    expect(soloMasks(rows, 'b', 0)[2]).toBe(1);
  });
  it('只按连续四关一组发贴纸，未完成时优先补漏', () => {
    expect(earned(0xf7f, 0)).toBe(true);
    expect(earned(0xf7f, 1)).toBe(false);
    expect(earned(0xf7f, 2)).toBe(true);
    expect(nextStop(0xf7f)).toBe(7);
    expect(nextStop(4095)).toBe(0);
  });
  it('接力按同一队伍、关卡和顺序集齐每一棒；不合并不同家庭或已删除的人', () => {
    const a = step('a', 0),
      b = step('b', 1),
      c = step('c', 2);
    const team = ['d', 'c', 'b', 'a'];
    expect([...familyStars([a, b, c, a], team)]).toEqual([2]);
    for (const last of [
      b,
      { ...c, syncRejection: 'x' },
      step('c', 2, { ...relay, id: relay.id.replace('1', '2') }),
      step('a', 2),
      step('c', 2, { ...relay, members: ['b', 'a', 'c'] }),
    ]) {
      expect(familyStars([a, b, last], team).size).toBe(0);
    }
    expect(familyStars([a, b, c], team.slice(1, 3)).size).toBe(0);
  });
  it('同名、未命名用家庭内序号区分，单个昵称不受影响', () => {
    const people = [
      { id: 'a', name: '乐乐' },
      { id: 'b', name: '乐乐' },
      { id: 'c', name: '' },
      { id: 'd', name: '小山' },
    ];
    const names = people.map((p) => memberLabel(p, people));
    expect(new Set(names).size).toBe(4);
    expect(people.map((p) => memberLabel(p, [...people].reverse()))).toEqual(names);
    expect(names[2]).toBeTruthy();
    expect(names[3]).toBe('小山');
  });
});
