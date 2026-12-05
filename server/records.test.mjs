// 练习上传校验直接用真实 Session 和上传编码，不需要监听端口。
import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { legacyChallengeText, LESSONS, pickBounty, wordRanges } from '../src/content/lessons';
import { challengeText } from '../src/content/challenge';
import { emptyProgress } from '../src/engine/progress';
import { Session } from '../src/engine/session';
import { buildCoral } from '../src/engine/coral';
import { ymd } from '../src/engine/time';
import { uploadShape } from '../src/store/family';
import { applyRecord, checkRecord, recordOut } from './records.mjs';
import { GAMES, RAIN_COMBO_BONUS } from '../src/content/games';

const startedAt = Date.UTC(2026, 10, 30, 2);
const check = (record) => checkRecord(record, { now: startedAt, memberCreatedAt: startedAt });
const challengeProgress = Object.fromEntries(
  LESSONS.filter((lesson) => lesson.unit === 2 && lesson.kind === 'lesson').map(({ id }) => [
    id,
    { ...emptyProgress(), firstPassedAt: startedAt - 1 },
  ]),
);
const checkChallenge = (record, allowChallengeReplay) =>
  checkRecord(record, {
    now: startedAt,
    memberCreatedAt: startedAt,
    progress: challengeProgress,
    allowChallengeReplay,
  });
const suspicious = { suspicious: true, rec: { score: null } };
const posture = {
  v: 1,
  pairs: 10,
  altRatio: 1.09,
  distRatio: 1.36,
  wordStartRatio: 1.7,
  rollover: 0,
  slowFinger: 'R:ring',
  shiftWrongSide: 2,
  flag: 'unknown',
};

it('字母雨按消掉数升级，即使叠满连击奖励仍低于每分钟 200 分', () => {
  const letters = GAMES.find((g) => g.id === 'letters');
  const maxBonusRate = Math.max(
    ...Object.keys(RAIN_COMBO_BONUS).map((key) => {
      const n = Number(key);
      const sum = Object.entries(RAIN_COMBO_BONUS).reduce(
        (total, [at, bonus]) => total + (Number(at) <= n ? bonus : 0),
        0,
      );
      return sum / n;
    }),
  );
  // 以每个字母出现即消掉的速度计算上界，且每个字母都按最高连击收益估算。
  let ms = 0;
  for (let n = 1; ms <= 180000; n++) {
    if (n >= 10) expect(((n * (1 + maxBonusRate)) / ms) * 60000).toBeLessThan(200);
    ms += letters.spawnEvery(Math.floor((n - 1) / letters.perLevel) + 1);
  }
  const game = {
    ...run('fj').upload,
    kind: 'game',
    refId: 'rain:letters',
    obs: [],
    perKey: {},
    targetChars: 15,
    firstTryCorrect: 15,
    maxCombo: 10,
    accuracy: 1,
    durationMs: 13500,
  };
  expect(check(game)).toMatchObject({ suspicious: false, rec: { maxCombo: 10 } });
  expect(check({ ...game, posture })).toEqual(check(game));
  expect(check({ ...game, durationMs: 4000 })).toMatchObject({ suspicious: true });
  expect(check({ ...game, maxCombo: 16 })).toMatchObject({ suspicious: true });
  expect(check({ ...game, targetChars: 0, firstTryCorrect: 0 })).toMatchObject({
    suspicious: true,
  });
});

it('珊瑚题用课号保存为加练，上传后只更新熟练度', () => {
  const { upload } = run(
    'fj jf fj jf fj jf',
    { unit: 1 },
    {
      kind: 'drill',
      refId: '1-1',
      coral: true,
    },
  );
  const checked = check(upload);
  expect(checked).toMatchObject({
    suspicious: false,
    coralAnswers: 6,
    rec: { coral: true, score: upload.score },
  });
  expect(check({ ...upload, refId: '0-1' })).toEqual({ reason: 'bad coral' });
  const short = run('f j f j f j', { unit: 1 }, { kind: 'drill', refId: '1-1', coral: true });
  expect(check(short.upload)).toMatchObject({ coralAnswers: 0 });
  const result = applyRecord(
    checked.rec,
    checked.obs,
    () => undefined,
    () => undefined,
    startedAt,
  );
  expect(result.lesson).toBeUndefined();
  expect(result.keyStats.f.n).toBe(6);
});

it.each(LESSONS.filter((lesson) => lesson.ime))(
  '$id 中文珊瑚按本课词表和六个词尾重放，仍用原课号保存',
  (lesson) => {
    const words = buildCoral(lesson, []).ime.map((word) => word.hanzi);
    const { upload } = run(
      words.join(''),
      { unit: lesson.unit, ime: words.map((word) => word.length) },
      { kind: 'drill', refId: lesson.id, coral: true },
    );
    const checked = check(upload);
    expect(checked).toMatchObject({
      suspicious: false,
      coralAnswers: 6,
      rec: { coral: true, score: upload.score, maxCombo: 6 },
    });
    expect(check({ ...upload, posture })).toEqual(checked);
    expect(
      applyRecord(
        checked.rec,
        checked.obs,
        () => undefined,
        () => undefined,
        startedAt,
      ),
    ).toEqual({});
  },
);

/** 按真实练习时间生成观测；before 可模拟首字错误和暂停。 */
function run(text, options = {}, fields = {}, before = () => 0, timing = (i) => i * 250) {
  const session = new Session(text, options);
  const start = before(session);
  for (let i = 0; i < text.length; i++) session.press(text[i], start + timing(i));
  const { activeMs, correctChars: _, breakdown, observations, ...summary } = session.summary(0);
  return {
    breakdown,
    upload: uploadShape(
      {
        ...summary,
        profileId: 'child',
        clientId: randomUUID(),
        ver: 1,
        kind: 'lesson',
        refId: '1-1',
        startedAt,
        durationMs: activeMs,
        scoreVer: 1,
        ...fields,
      },
      observations,
    ),
  };
}

it('允许超过十分钟的单键等待，超前时钟仍能在服务器时间追上后上传', () => {
  const text = LESSONS.find((l) => l.id === '1-1').text;
  const wait = 11 * 60000;
  const { upload } = run(text, { unit: 1 }, {}, undefined, (i) => (i ? wait + i * 250 : 0));
  // 也独立覆盖两个汇总字段的校验上限。
  upload.medianMs = wait;
  upload.perKey[text[1]].medianMs = wait;
  const checked = check(upload);
  expect(checked).toMatchObject({
    suspicious: false,
    rec: { durationMs: upload.durationMs, score: upload.score },
  });
  expect(checked.obs[1][2]).toBeGreaterThan(wait);
  const { keyStats } = applyRecord(
    checked.rec,
    checked.obs,
    () => undefined,
    () => undefined,
    startedAt,
  );
  expect(keyStats[text[1]].emaMs).toBeLessThanOrEqual(10000);
  expect(check({ ...upload, startedAt: startedAt + 5 * 60000 }).reason).toBeUndefined();
  const future = { ...upload, startedAt: startedAt + 3600000 };
  expect(check(future)).toEqual({ reason: 'out of range', retryable: true });
  expect(checkRecord(future, { now: future.startedAt, memberCreatedAt: startedAt })).toMatchObject({
    suspicious: false,
  });
  expect(check({ ...future, startedAt: future.startedAt + 1 })).toEqual({
    reason: 'clock too far ahead',
  });
  expect(check({ ...upload, durationMs: 3 * 3600000 + 1 })).toEqual({ reason: 'out of range' });
});

it('有效用时含首字订正，逐字 ms 不含首字且必须扣除暂停', () => {
  const { upload } = run('f'.repeat(60), {}, {}, (session) => {
    session.press('x', 0);
    session.pause(25);
    session.resume(1025);
    return 1175;
  });
  expect(upload.firstMs).toBe(175);
  expect(upload.obs[0][2]).toBeNull();
  expect(upload.obs.slice(1).every((o) => o[2] === 250)).toBe(true);
  expect(check(upload)).toMatchObject({ suspicious: false, rec: { score: upload.score } });
  expect(check({ ...upload, firstMs: undefined })).toMatchObject(suspicious);
  expect(check({ ...upload, firstMs: 176, obs: [] })).toMatchObject(suspicious);
  for (const [index, ms] of [
    [0, 0],
    [2, null],
    [2, 249],
    [2, 311],
  ]) {
    const obs = upload.obs.map((o, i) => (i === index ? [o[0], o[1], ms, o[3]] : o));
    expect(check({ ...upload, obs })).toMatchObject(suspicious);
  }
  const within = upload.obs.map((o, i) => (i === 2 ? [o[0], o[1], 310, o[3]] : o));
  expect(check({ ...upload, obs: within }).suspicious).toBe(false);
});

it('旧客户端首字订正缺少用时仍可保存，但不重算分数或接受赏金', () => {
  const { upload } = run('f'.repeat(60), {}, {}, (session) => {
    session.press('x', 0);
    return 500;
  });
  const legacy = { ...upload, scoreVer: undefined, firstMs: undefined };
  expect(check(legacy)).toMatchObject({ suspicious: false, rec: { score: null } });
  const obs = legacy.obs.map((o, i) => (i ? [o[0], o[1], 1, o[3]] : o));
  expect(check({ ...legacy, obs })).toMatchObject({ suspicious: false, rec: { score: null } });
  expect(check({ ...legacy, obs, scoreVer: 1 })).toMatchObject(suspicious);
  expect(check({ ...legacy, obs, firstMs: 0 })).toMatchObject(suspicious);
  expect(check({ ...legacy, firstMs: upload.firstMs })).toMatchObject({
    suspicious: false,
    rec: { score: upload.score },
  });
});

it('中文课只接受其词表中的完整词，标点算一词，限制字数并核对 CPM', () => {
  const { upload, breakdown } = run('我爱妈妈。', { ime: [1, 1, 2, 1] }, { refId: '10-4' });
  expect(breakdown.chars).toBe(50);
  expect(check(upload)).toMatchObject({
    suspicious: false,
    rec: { score: upload.score, maxCombo: 4, cpm: upload.cpm },
  });
  const { upload: foreign } = run('我爱火星。', { ime: [1, 1, 2, 1] }, { refId: '10-4' });
  expect(check(foreign)).toMatchObject(suspicious);
  const merged = upload.obs.map((o, i) => (i === 0 ? o.slice(0, 4) : o));
  expect(check({ ...upload, obs: merged })).toMatchObject(suspicious);
  const missingEnd = [...upload.obs.slice(0, -1), upload.obs.at(-1).slice(0, 4)];
  expect(check({ ...upload, obs: missingEnd })).toMatchObject(suspicious);
  const { upload: overlong } = run('我'.repeat(13), { ime: Array(13).fill(1) }, { refId: '10-1' });
  expect(check(overlong)).toEqual({ reason: 'length mismatch' });
  expect(check({ ...upload, cpm: upload.cpm * 1.1 })).toMatchObject({
    suspicious: false,
    rec: { cpm: upload.cpm },
  });
  expect(check({ ...upload, cpm: upload.cpm * 1.101 })).toMatchObject(suspicious);
  expect(check({ ...upload, cpm: upload.cpm * 0.899 })).toMatchObject(suspicious);
});

it('完成的每日挑战拒收空观测或正确前缀，未完成允许正确前缀', () => {
  const text = legacyChallengeText(ymd(startedAt));
  const { upload } = run(text, { unit: 2 }, { kind: 'drill', refId: 'challenge' });
  expect(check(upload)).toEqual({ reason: 'challenge locked' });
  expect(checkChallenge(upload)).toMatchObject({ suspicious: false, rec: { score: upload.score } });
  const prefix = upload.obs.slice(0, -1);
  expect(checkChallenge({ ...upload, obs: prefix })).toEqual({ reason: 'challenge mismatch' });
  expect(checkChallenge({ ...upload, obs: [] })).toEqual({ reason: 'challenge mismatch' });
  expect(checkChallenge({ ...upload, obs: prefix, complete: false })).toMatchObject({
    suspicious: false,
    rec: { score: null },
  });
});

it('弱键挑战按种子、弱键和弱手快照重放，并校验成员的解锁进度', () => {
  const snapshot = {
    challengeSeed: 0,
    challengeWeak: [...'qwerty,'],
    challengeWeakHand: 'R',
  };
  const text = challengeText(
    snapshot.challengeSeed,
    snapshot.challengeWeak,
    snapshot.challengeWeakHand,
  );
  const { upload } = run(text, { unit: 2 }, { kind: 'drill', refId: 'challenge', ...snapshot });
  expect(checkChallenge(upload)).toMatchObject({
    suspicious: false,
    rec: { ...snapshot, score: upload.score },
  });
  expect(checkChallenge({ ...upload, challengeSeed: 1 })).toEqual({ reason: 'challenge mismatch' });
  expect(checkChallenge({ ...upload, challengeWeakHand: 'L' })).toEqual({
    reason: 'challenge mismatch',
  });
  const prefix = upload.obs.slice(0, -1);
  expect(checkChallenge({ ...upload, obs: prefix })).toEqual({ reason: 'challenge mismatch' });
  expect(checkChallenge({ ...upload, obs: prefix, complete: false })).toMatchObject({
    suspicious: false,
    rec: { ...snapshot, score: null },
  });
  for (const invalid of [
    { challengeSeed: undefined },
    { challengeSeed: -1 },
    { challengeSeed: 0x100000000 },
    { challengeWeakHand: null },
    { challengeWeakHand: 'both' },
    { challengeWeak: [...'qwertyX'] },
    { challengeWeak: [...'qwertyx'] },
    { challengeWeak: [...'qwertyy'] },
    { challengeWeak: [...'qwerty '] },
    { challengeWeak: [...'qwertyuio'] },
  ]) {
    expect(checkChallenge({ ...upload, ...invalid })).toEqual({ reason: 'bad challenge snapshot' });
  }
  expect(check(upload)).toEqual({ reason: 'challenge locked' });
  const pause = () => false;
  expect(checkChallenge({ ...upload, targetChars: 81 }, pause)).toEqual({
    reason: 'length mismatch',
  });
  expect(checkChallenge({ ...upload, obs: prefix }, pause)).toEqual({
    reason: 'challenge mismatch',
  });
  expect(
    checkChallenge({ ...upload, obs: [...upload.obs, upload.obs[0]], complete: false }, pause),
  ).toEqual({ reason: 'challenge mismatch' });
  expect(checkChallenge(upload, pause)).toEqual({
    reason: 'challenge replay limit',
    retryable: true,
  });
});

it('赏金词拒绝换成其他合法整词、调换顺序或使用无效开局参数', () => {
  const lesson = LESSONS.find((l) => l.id === '1-1');
  const { text } = lesson;
  const bountySeed = 17;
  const bountyWeak = ['f'];
  const bounty = pickBounty(text, lesson, bountySeed, bountyWeak);
  const { upload } = run(text, { unit: 1, bounty, bountySeed, bountyWeak });
  expect(check(upload)).toMatchObject({
    suspicious: false,
    rec: { bounty, bountySeed, bountyWeak },
  });
  const other = wordRanges(text).find(([start]) => bounty.every(([b]) => b !== start));
  const substituted = [...bounty.slice(1), other].sort(([a], [b]) => a - b);
  for (const changed of [
    { scoreVer: undefined },
    { bountySeed: undefined },
    { bountySeed: -1 },
    { bountyWeak: undefined },
    { bountyWeak: ['q'] },
    { bountyWeak: Array(6).fill('f') },
    { bountyWeak: ['f', 'f'] },
    { bounty: substituted },
    { bounty: bounty.toReversed() },
    { bounty: undefined },
  ])
    expect(check({ ...upload, ...changed })).toEqual({ reason: 'bad bounty' });
});

it('下载保留可疑标记和开局参数，并能读取旧的赏金位置数组', () => {
  const bounty = [[0, 2]];
  const newBounty = { bounty, bountySeed: 17, bountyWeak: ['f'] };
  expect(recordOut({ suspicious: 1, bounty_json: JSON.stringify(newBounty) })).toMatchObject({
    suspicious: true,
    ...newBounty,
  });
  expect(recordOut({ bounty_json: JSON.stringify(bounty), score: 1234 })).toMatchObject({
    bounty,
    score: 1234,
    scoreVer: 1,
  });
});

it('每字最多上传 1000 个错键，截断时按汇总完整扣除乱敲分', () => {
  const { upload, breakdown } = run(
    'a'.repeat(610),
    { unit: 2 },
    { kind: 'drill', refId: 'daily' },
    (session) => {
      for (let i = 0; i < 1005; i++) session.press('x', 0);
      return 0;
    },
  );
  expect(breakdown.total).toBeGreaterThan(0);
  expect(upload.obs[0][3]).toHaveLength(1000);
  expect(upload.extraErrors).toBe(1004);
  expect(check(upload)).toMatchObject({ suspicious: false, rec: { score: breakdown.total } });
  expect(check({ ...upload, extraErrors: 998 })).toMatchObject(suspicious);
  const oversized = [[...upload.obs[0].slice(0, 3), Array(1001).fill('x')], ...upload.obs.slice(1)];
  expect(check({ ...upload, obs: oversized })).toEqual({ reason: 'bad keys' });
  const notTruncated = [
    [...upload.obs[0].slice(0, 3), Array(999).fill('x')],
    ...upload.obs.slice(1),
  ];
  expect(check({ ...upload, obs: notTruncated })).toMatchObject(suspicious);
});

it('同一份 U2 赏金观测保持 v1 分数，并按 v2 放宽到 3000ms', () => {
  const lesson = LESSONS.find((l) => l.id === '2-1');
  const bountySeed = 17;
  const bountyWeak = [];
  const bounty = pickBounty(lesson.text, lesson, bountySeed, bountyWeak);
  expect(bounty.length).toBeGreaterThan(0);
  const common = { unit: 2, bounty, bountySeed, bountyWeak };
  const fields = { refId: lesson.id };
  const timing = (i) => i * 3000;
  const v1 = run(lesson.text, { ...common, scoreVer: 1 }, fields, undefined, timing);
  const v2 = run(lesson.text, common, { ...fields, scoreVer: 2 }, undefined, timing);
  expect(v1.breakdown.bounty).toBe(0);
  expect(v2.breakdown.bounty).toBe(150 * bounty.length);
  expect(check(v1.upload)).toMatchObject({
    suspicious: false,
    rec: { score: v1.breakdown.total, scoreVer: 1 },
  });
  expect(check(v2.upload)).toMatchObject({
    suspicious: false,
    rec: { score: v2.breakdown.total, scoreVer: 2 },
  });
  expect(check({ ...v2.upload, scoreVer: 3 })).toEqual({ reason: 'bad score version' });
});

it('忽略无效指法汇总，成绩、计分和防刷结果照常保留', () => {
  const { upload } = run('f'.repeat(60), { unit: 2 }, { refId: '2-1' });
  const base = check(upload);
  expect(base.suspicious).toBe(false);
  expect(base.rec).not.toHaveProperty('posture');
  expect(check({ ...upload, posture: { ...posture, raw: ['KeyF'] } })).toEqual({
    ...base,
    rec: { ...base.rec, posture },
  });
  for (const invalid of [
    null,
    [],
    { ...posture, v: 2 },
    { ...posture, pairs: 60 },
    { ...posture, pairs: -1 },
    { ...posture, altRatio: Infinity },
    { ...posture, distRatio: 3001 },
    { ...posture, wordStartRatio: NaN },
    { ...posture, rollover: 1.01 },
    { ...posture, shiftWrongSide: 61 },
    { ...posture, shiftWrongSide: 0.5 },
    { ...posture, slowFinger: 'L:other' },
    { ...posture, flag: 'bad' },
  ])
    expect(check({ ...upload, posture: invalid })).toEqual(base);
  const partial = { ...upload, complete: false };
  expect(check({ ...partial, posture })).toEqual(check(partial));
  const firstLesson = run('f'.repeat(60), { unit: 1 }).upload;
  expect(check({ ...firstLesson, posture })).toEqual(check(firstLesson));
});
