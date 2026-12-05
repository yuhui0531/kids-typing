// 三种回放玩法和自由画图走真实服务端活动记录入口。by AI.Coding
import { expect, it } from 'vitest';
import { checkActivityRecord } from './activity-records.mjs';
import { activityBadges, activityContext, ACTIVITIES } from '../src/activities/index';
import { buildDive, DIVE_MS } from '../src/activities/dive/logic';
import { buildBeat, BEAT_MS } from '../src/activities/beat/logic';
import {
  buildMaze,
  MAZE_MS,
  nextDirection,
  startWalk,
  walkProgram,
} from '../src/activities/maze/logic';
import { emptyProgress } from '../src/engine/progress';

const seed = 47;
const familyItem = () => undefined;

/** 构造已通关课程，使用服务端选择已学键的口径。 */
function progressAt(id) {
  return { [id]: { ...emptyProgress(), firstPassedAt: 1234, stars: 1 } };
}

/** 上传故意带虚假的统计值，记录只能采用重放结果。 */
function entry(refId, params, payload, durationMs) {
  return {
    refId,
    params,
    payload,
    durationMs,
    seed,
    activityVer: 1,
    complete: true,
    kind: 'activity',
    clientId: 'de305d54-75b4-431b-adb2-eb6b9e546013',
    ver: 1,
    startedAt: 9000,
    score: 99000,
    activityPassed: true,
    targetChars: 5000,
  };
}

it('服务端下潜重算珍珠和字数，只发实际宝箱中的鱼', () => {
  const progress = progressAt('2-7');
  const task = buildDive(seed, 'p', activityContext(progress).learnedKeys);
  const keys = [
    ...task.prompts
      .slice(0, 6)
      .map((prompt) => prompt.word)
      .join(''),
  ].map((key, i) => [250 * i, key]);
  const data = entry('dive', 'p', keys, DIVE_MS);
  expect(checkActivityRecord(data, { progress: {}, familyItem })).toEqual({
    reason: 'activity locked',
  });
  const checked = checkActivityRecord(data, { progress, familyItem });
  const multiplier = task.prompts[2].event.multiplier;
  expect(checked.rec).toMatchObject({
    targetChars: keys.length,
    score: keys.length + 25 * multiplier,
    activityPassed: true,
  });
  expect(activityBadges(checked.activity, checked.rec.activity, checked.result)).toEqual([
    `fish:${task.prompts[5].fish.id}`,
  ]);
  expect(checkActivityRecord({ ...data, params: 'z' }, { progress, familyItem })).toEqual({
    reason: 'bad activity evidence',
  });
  expect(
    checkActivityRecord({ ...data, payload: [[DIVE_MS, 'a']] }, { progress, familyItem }),
  ).toEqual({ reason: 'bad activity evidence' });
});

it('服务端乐队只按节拍输入结算并拒绝倒拨时钟或版本', () => {
  const progress = progressAt('1-7');
  const task = buildBeat(seed, null, activityContext(progress).learnedKeys);
  const hits = task.notes.slice(0, 24).map((key, i) => [1000 * (i + 1), key]);
  const data = entry('beat', null, { start: 0, tempo: 'slow', hits }, BEAT_MS);
  const checked = checkActivityRecord(data, { progress, familyItem });
  expect(checked.rec).toMatchObject({ targetChars: 24, score: 258, activityPassed: true });
  expect(activityBadges(checked.activity, checked.rec.activity, checked.result)).toEqual([
    'beat-tone:wood',
    'beat-tone:bass',
  ]);
  expect(checkActivityRecord({ ...data, activityVer: 3 }, { progress, familyItem })).toEqual({
    reason: 'bad activity evidence',
  });
  expect(
    checkActivityRecord({ ...data, durationMs: BEAT_MS - 1 }, { progress, familyItem }),
  ).toEqual({ reason: 'bad activity evidence' });
});

it('服务端迷宫按指令验证星星，拒绝穿墙和创作冒充通关', () => {
  const progress = progressAt('5-5');
  const island = buildMaze(seed, null).islands[0];
  const programs = [];
  let walk = startWalk(island);
  while (!walk.arrived) {
    const code = nextDirection(island, walk);
    walk = walkProgram(island, walk, code).walk;
    programs.push([2000 * (programs.length + 1), code]);
  }
  const data = { ...entry('maze', null, programs, MAZE_MS), activityVer: 2 };
  expect(checkActivityRecord(data, { progress, familyItem }).rec).toMatchObject({
    score: 150,
    activityPassed: true,
  });
  expect(
    checkActivityRecord({ ...data, payload: [[1000, 'go 9']] }, { progress, familyItem }),
  ).toEqual({ reason: 'bad activity evidence' });
  expect(
    checkActivityRecord({ ...data, payload: { code: 'paint' } }, { progress, familyItem }),
  ).toEqual({ reason: 'bad activity evidence' });
  const drawing = {
    ...entry('maze-draw', null, { code: 'paint go 3' }, 1000),
    activityVer: 2,
    memberId: 'm',
  };
  const lookup = (id) =>
    id === drawing.clientId
      ? { id, type: 'maze-pattern', memberId: 'm', json: drawing.payload }
      : undefined;
  expect(checkActivityRecord(drawing, { progress, familyItem, now: 9000 })).toMatchObject({
    reason: 'bad activity evidence',
  });
  expect(
    checkActivityRecord(drawing, { progress, familyItem: lookup, now: 9000 }).rec,
  ).toMatchObject({
    score: null,
    targetChars: 8,
    activityPassed: true,
  });
  expect(
    checkActivityRecord(
      { ...drawing, payload: { code: 'go 2' } },
      { progress, familyItem, now: 9000 },
    ),
  ).toEqual({ reason: 'bad activity evidence' });
  expect(ACTIVITIES.get('maze-draw')).toMatchObject({ dailyLimit: 1, ranked: false });
});
