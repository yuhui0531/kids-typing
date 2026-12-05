// 出海玩法首轮审查的共享接口、数据兼容与视图约定。by AI.Coding
import { expect, it } from 'vitest';
import { activityContext, checkActivityEvidence, replayActivity, uniqueRegistry } from './index';
import { activityTime, shouldSaveActivityDraft } from './session-rules';
import { activity as story, buildStory, STORY_MS, verifyStory } from './story/logic';
import {
  activity as cards,
  buildCards,
  compactCardAttempt,
  normalizeText,
  verifyCards,
} from './cards/logic';
import { parsePastedCards } from './cards/parse';
import { SCIENCE_CARDS } from '../content/packs/cards-science';
import { ENGLISH_G34 } from '../content/packs/cards-english';
import { DAY, ymd } from '../engine/time';
import { coinsFor, coinsForRun, REPLAY_DAILY_COINS, type CoinRecord } from '../engine/combo';
import { ACTIVITY_MAX_BYTES } from './types';
import { limitedJson } from '../engine/bounded-json';
import { parseProgram } from './maze/commands';
import { activity as maze } from './maze/logic';
import { activity as drawing } from './maze-draw/logic';
import { activity as dive, buildDive, DIVE_MAX_KEYS } from './dive/logic';
import { activity as beat, BEAT_MAX_KEYS, BEAT_MS, buildBeat, readBeat } from './beat/logic';
import { activity as repair, repairParamsFor, replayRepair } from './repair/logic';
import { activity as grocery, groceryParamsFor } from './grocery/logic';
import {
  activity as paper,
  parsePaperCreation,
  toPaperCreation,
  validatePaperPayload,
  validPaperCreation,
} from './paper/logic';
import { emptyProgress } from '../engine/progress';

const progression = (...ids: string[]) =>
  activityContext(
    Object.fromEntries(ids.map((id) => [id, { ...emptyProgress(), stars: 1, firstPassedAt: 1 }])),
  );

it('新局共用每日 60 币上限，失败局不占满额名额，历史发币仍可重算', () => {
  const origin: CoinRecord = {
    profileId: 'm',
    clientId: '0',
    refId: 'maze',
    kind: 'activity',
    activityPassed: false,
    complete: true,
    startedAt: 1000,
    targetChars: 100,
    firstTryCorrect: 100,
    wpm: 20,
    cpm: 100,
    score: 1000,
  };
  const records = Array.from({ length: 50 }, (_, index): CoinRecord => ({
    ...origin,
    clientId: String(index),
    activityRewardVer: 2,
    startedAt: origin.startedAt + index,
    activityPassed: index >= 2,
  }));
  expect(coinsForRun(records, 'm', '2')).toBe(12);
  expect(coinsFor(records, 'm')).toBe(REPLAY_DAILY_COINS);
  const legacy = records.map((record) => ({ ...record, activityRewardVer: undefined }));
  expect(coinsForRun(legacy, 'm', '2')).toBe(2);
  expect(coinsFor(legacy, 'm')).toBe(96);
  expect(coinsFor([...records, { ...records[2]!, startedAt: DAY + 1000 }], 'm')).toBe(72);
});

it('短故事超时可失败结算，结束后阅读不会掉分，旧版仍沿用原分数', () => {
  const seed = 77;
  const task = buildStory(seed, 'lighthouse')!;
  const first = task.scripts.lighthouse.nodes[task.scripts.lighthouse.start]!.choices[0]!;
  expect(
    verifyStory(task, { scriptId: 'lighthouse', steps: [[1000, first.en]] }, STORY_MS),
  ).toEqual({ chars: first.en.length, score: 0, passed: false });
  const finish = (legacy: boolean, scriptId: 'lighthouse' | 'cloud') => {
    const task = buildStory(seed, scriptId, legacy)!;
    const script = task.scripts[scriptId];
    const steps: [number, string][] = [];
    let node = script.nodes[script.start]!;
    while (!node.ending) {
      const choice = node.choices[0]!;
      steps.push([1000 * (steps.length + 1), choice.en]);
      node = script.nodes[choice.to]!;
    }
    return {
      activityVer: legacy ? 1 : 2,
      seed,
      params: scriptId,
      payload: { scriptId, steps },
    } as const;
  };
  const ctx = progression('6-4');
  const played = finish(false, 'lighthouse');
  const score = replayActivity(story, played, 10_000, ctx)!.score;
  expect(replayActivity(story, played, 40_000, ctx)!.score).toBe(score);
  expect(
    Math.abs(replayActivity(story, finish(false, 'cloud'), 10_000, ctx)!.score - score),
  ).toBeLessThan(3);
  const legacy = finish(true, 'lighthouse');
  expect(
    replayActivity(story, legacy, 10_000, ctx)!.score -
      replayActivity(story, legacy, 40_000, ctx)!.score,
  ).toBe(10);
  const fast = {
    ...played,
    payload: {
      ...played.payload,
      steps: played.payload.steps.map(([, command], i) => [120 * i, command]),
    },
  };
  expect(checkActivityEvidence(story, fast, STORY_MS, ctx)?.suspicious).toBe(true);
});

it('两个迷宫活动都在 5-5 解锁，简短指令保留旧花括号历史玩法', () => {
  for (const activity of [maze, drawing]) {
    expect(activity.unlock(progression('4-1'))).toBe(false);
    expect(activity.unlock(progression('5-5'))).toBe(true);
    expect(activity.legacyUnlock?.(progression('4-1'))).toBe(true);
  }
  expect(parseProgram('go turn back repeat 2 turn right')).toMatchObject({
    commands: [
      { kind: 'go', steps: 1 },
      { kind: 'turn', by: 2 },
      { kind: 'turn', by: 1 },
      { kind: 'turn', by: 1 },
    ],
  });
  expect(parseProgram('repeat 2 { go 2 turn left }', false, true)).toMatchObject({
    commands: [
      { kind: 'go', steps: 2 },
      { kind: 'turn', by: -1 },
      { kind: 'go', steps: 2 },
      { kind: 'turn', by: -1 },
    ],
  });
});

it('错答证据可压缩至 8 KiB 内，事件上限直接结算，中文句末标点可省略', () => {
  const params = { kind: 'builtin', packId: 'poetry' };
  const ctx = progression('3-6', '10-1');
  const task = buildCards(47, params, ctx)!;
  const long = '这'.repeat(40);
  const attempts = Array.from({ length: 120 }, (_, i) =>
    compactCardAttempt(task, [i * 200, 0, long]),
  );
  const evidence = { activityVer: 2, seed: 47, params, payload: attempts };
  expect(limitedJson(evidence, ACTIVITY_MAX_BYTES)).toBeTruthy();
  expect(verifyCards(task, attempts, 25_000)).toMatchObject({ passed: false, chars: 0 });
  expect(normalizeText('疑是地上霜。', 'zh')).toBe(normalizeText('疑是地上霜', 'zh'));
  expect(normalizeText('疑是地上霜。', 'zh', true)).toBe('疑是地上霜。');
  expect(
    cards.rankEvidence?.({ ...evidence, params: { kind: 'custom', packId: 'p', ver: 1 } }),
  ).toBe(false);
});

it('新版科学题接近对错各半，同时保存 v1 题序和原答案', () => {
  const trueRatio = SCIENCE_CARDS.filter((entry) => entry.truth).length / SCIENCE_CARDS.length;
  expect(trueRatio).toBeGreaterThanOrEqual(0.45);
  expect(trueRatio).toBeLessThanOrEqual(0.55);
  expect(ENGLISH_G34.some(({ word }) => word === 'noodles')).toBe(true);
  const ctx = progression('3-6');
  const params = { kind: 'builtin', packId: 'science' };
  const seeds = Array.from({ length: 30 }, (_, seed) => seed);
  expect(
    seeds.some((seed) => {
      const old = buildCards(seed, params, ctx, true)!;
      const current = buildCards(seed, params, ctx)!;
      expect(old.cards.map((c) => c.id)).toEqual(current.cards.map((c) => c.id));
      return old.cards.some((c, i) => c.answer !== current.cards[i]?.answer);
    }),
  ).toBe(true);
});

it('漏拍后精准按下一拍有加分，过早连打无法耗尽正拍，证据到顶可结算', () => {
  const ctx = progression('1-7');
  const chart = buildBeat(47, null, ctx.learnedKeys)!;
  const first = chart.notes[0]!;
  const next = chart.notes[1]!;
  expect(readBeat(chart, { tempo: 'slow', start: 0, hits: [[2000, first]] }, 2000)).toMatchObject({
    score: 8,
    next: 3000,
    chars: 1,
  });
  expect(
    readBeat(
      chart,
      {
        tempo: 'slow',
        start: 0,
        hits: [
          [950, first],
          [1000, next],
        ],
      },
      1000,
    ),
  ).toMatchObject({ score: 8, next: 2000, chars: 1 });
  const rushed = {
    tempo: 'fast',
    start: 0,
    hits: Array.from({ length: BEAT_MAX_KEYS }, (_, i) => [45 * i, first]),
  };
  expect(beat.replay?.verify(chart, rushed, 25_000)?.chars).toBeLessThanOrEqual(
    Math.floor(BEAT_MS / 550),
  );
  expect(beat.replay?.verify(chart, rushed, 25_000)).not.toBeNull();
});

it('下潜按键到顶后可结算，密集脚本输入不会取得奖励资格', () => {
  const ctx = progression('2-7');
  const task = buildDive(47, 'p', ctx.learnedKeys)!;
  const keys = [...task.prompts.map(({ word }) => word).join('')].slice(0, DIVE_MAX_KEYS);
  const payload = keys.map((key, i) => [i * 41, key]);
  const checked = checkActivityEvidence(
    dive,
    { activityVer: 2, seed: 47, params: 'p', payload },
    20_000,
    ctx,
  );
  expect(checked?.result).toMatchObject({ passed: true, chars: DIVE_MAX_KEYS });
  expect(checked?.suspicious).toBe(true);
});

it('学键快照不能挑选有利的子集，刷新间隔内的两键保留各自毫秒', () => {
  const repairCtx = progression('5-1', '6-4');
  const repairParams = repairParamsFor(repairCtx.learnedKeys);
  const task = repair.replay!.build(1, repairParams, repairCtx)!;
  const code = task.tickets[0]!.code;
  const a = activityTime(100, 300, 311, 120_000);
  const b = activityTime(100, 300, 329, 120_000);
  expect([a, b]).toEqual([111, 129]);
  expect(activityTime(119_999, 300, 329, 120_000)).toBe(120_000);
  expect(
    replayRepair(
      task,
      [
        [a, code[0], 0],
        [b, code[1], 0],
      ],
      b,
    )?.chars,
  ).toBe(2);
  expect(
    replayRepair(
      task,
      [
        [a, code[0], 0],
        [b, code[1], 0],
      ],
      b,
      true,
    ),
  ).toBeNull();
  expect(repair.uploadParams?.(repairParams as unknown as { digits: string }, repairCtx)).toBe(
    true,
  );
  expect(repair.uploadParams?.({ ...repairParams, digits: '4567' }, repairCtx)).toBe(false);
  const groceryCtx = progression('4-1', '9-1');
  expect(grocery.uploadParams?.({ ...groceryParamsFor(groceryCtx) }, groceryCtx)).toBe(true);
  expect(grocery.uploadParams?.({ lang: 'en', digits: '' }, groceryCtx)).toBe(false);
});

it('小报卡片保留换行，新局领币需要同一局的存书记录', () => {
  const startedAt = Date.UTC(2026, 11, 6, 2);
  const draft = {
    date: ymd(startedAt),
    title: '海边日记',
    text: '小八在彩虹码头捡到了会发光的漂流瓶。\n今晚海豚朋友邀请大家到珊瑚湾听音乐。',
    frame: 'wave',
    stamp: 'harbor',
    stickers: [],
  } as const;
  expect(validatePaperPayload({ ...draft, text: 'a b c d '.repeat(9) })).toBeNull();
  const json = toPaperCreation({ ...draft, stickers: [] }, true, '小八');
  const saved = {
    id: 'r',
    familyId: 'f',
    memberId: 'm',
    ver: 1,
    createdAt: startedAt,
    updatedAt: startedAt,
    deleted: false,
    type: 'creation',
    json,
  };
  expect(validPaperCreation(json)).toBe(true);
  expect(validPaperCreation({ ...json, words: ['海', '海', 3] })).toBe(false);
  expect(parsePaperCreation(saved)?.data.text).toEqual(draft.text);
  const ctx = { ...progression('6-4'), startedAt, identity: { memberId: 'm', runId: 'r' } };
  expect(paper.validateCreation?.(draft, ctx)).toBeNull();
  expect(paper.validateCreation?.(draft, { ...ctx, familyItem: () => saved })?.passed).toBe(true);
});

it('浏览信箱与接力书不留草稿，重复注册报出具体名称', () => {
  expect(shouldSaveActivityDraft('notes', { mode: 'read', id: 'n' })).toBe(false);
  expect(shouldSaveActivityDraft('notes', { mode: 'write', text: '你好' })).toBe(true);
  expect(shouldSaveActivityDraft('relay', { writing: false, pageId: 'n' })).toBe(false);
  expect(shouldSaveActivityDraft('relay', { writing: true, text: '我的故事' })).toBe(true);
  expect(() =>
    uniqueRegistry(
      [
        ['pack', 1],
        ['pack', 2],
      ],
      'family item type',
    ),
  ).toThrow('Duplicate family item type: pack');
});

it('家长粘贴保留英文短语、小数点和第一项正文', () => {
  expect(parsePastedCards('ice cream 冰淇淋')).toEqual([{ q: '冰淇淋', a: 'ice cream' }]);
  expect(parsePastedCards('3.14 | 圆周率')).toEqual([{ q: '3.14', a: '圆周率' }]);
  expect(parsePastedCards('1. 苹果、香蕉、西瓜').map(({ a }) => a)).toEqual([
    '苹果',
    '香蕉',
    '西瓜',
  ]);
});
