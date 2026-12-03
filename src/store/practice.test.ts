import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, expect, it } from 'vitest';
import { openDb, type SessionRec } from './db';
import { Repo, type PracticeWrite } from './repo';

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
});

async function setup() {
  const first = new Repo(await openDb());
  const second = new Repo(await openDb());
  const profile = {
    id: 'child',
    avatar: 'cat',
    createdAt: 1,
    settings: { sound: true, voice: false, animations: true },
  };
  await first.updateProfile(profile);
  const session: SessionRec = {
    profileId: profile.id,
    runId: 'run-one',
    startedAt: 1,
    kind: 'lesson',
    refId: '1-1',
    complete: true,
    durationMs: 500,
    firstTryCorrect: 2,
    targetChars: 2,
    accuracy: 1,
    wpm: 48,
    cpm: 240,
    maxCombo: 2,
    extraErrors: 0,
    perKey: { f: { n: 2, err: 0 } },
  };
  const result: PracticeWrite = {
    session,
    observations: Array.from({ length: 2 }, () => ({ key: 'f', err: false, confusions: [] })),
    lesson: {
      ref: { id: '1-1', unit: 1, kind: 'lesson' },
      attempt: { stars: 3, accuracy: 1, wpm: 48 },
    },
  };
  return { first, second, profile, result };
}

it('两个标签评分及逐键观测在最新进度上累积，重复提交同一局不会重复计数', async () => {
  const { first, second, profile, result } = await setup();
  await first.commitPractice({
    ...result,
    lesson: undefined,
    session: { ...result.session, complete: false, perKey: { f: { n: 1, err: 0 } } },
    observations: result.observations.slice(0, 1),
  });
  await first.commitPractice(result);
  await second.commitPractice({
    ...result,
    session: { ...result.session, runId: 'run-two', accuracy: 0.5 },
    lesson: {
      ref: { id: '1-1', unit: 1, kind: 'lesson' },
      attempt: { stars: 0, accuracy: 0.5, wpm: 33 },
    },
  });
  await first.commitPractice(result);
  expect(await first.listSessions(profile.id)).toHaveLength(2);
  expect((await first.getProgress(profile.id))['1-1']).toMatchObject({
    attempts: 2,
    stars: 3,
    bestAccuracy: 1,
  });
  expect((await first.getKeyStats(profile.id)).f?.n).toBe(4);
  const outbox = await first.listOutbox();
  expect(outbox).toHaveLength(2);
  expect(outbox.find((r) => r.clientId === 'run-one')).toMatchObject({
    ver: 2,
    memberId: profile.id,
    rec: { complete: true, ver: 2 },
  });
});

it('游戏会话和最好成绩一起提交，设置和勋章不会盖掉另一局成绩', async () => {
  const { first, second, profile, result } = await setup();
  const high: PracticeWrite = {
    session: { ...result.session, kind: 'game', refId: 'rain:letters', perKey: {} },
    game: { mode: 'letters', score: 30, level: 4 },
    observations: [],
  };
  await Promise.all([
    first.commitPractice(high),
    second.commitPractice({
      ...high,
      session: { ...high.session, runId: 'another-game' },
      game: { mode: 'letters', score: 4, level: 1 },
    }),
  ]);
  await Promise.all([
    first.patchSettings(profile.id, { voice: true }),
    second.awardBadges(profile.id, ['a']),
  ]);
  expect((await first.listProfiles())[0]).toMatchObject({
    settings: { voice: true },
    badges: { a: expect.any(Number) },
    games: { letters: { score: 30, level: 4 } },
  });
  await first.commitPractice(high);
  expect(await first.listSessions(profile.id)).toHaveLength(2);
});
