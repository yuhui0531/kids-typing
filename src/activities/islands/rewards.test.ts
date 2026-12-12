import { describe, expect, it } from 'vitest';
import { coinsFor, coinsForRun } from '../../engine/combo';
import { projectCoinRecord, type SessionRec } from '../../store/db';
import { earningTip } from '../../ui/earning-tip';
import type { IslandParams } from './logic';

const start = Date.UTC(2026, 11, 12, 15);
function session(
  id: number,
  params: Partial<IslandParams> = {},
  patch: Partial<SessionRec> = {},
): SessionRec {
  const chars = params.difficulty ? 140 : 100;
  return {
    profileId: 'a',
    clientId: 'run-' + id,
    kind: 'activity',
    refId: 'islands',
    startedAt: start + id * 60_000,
    durationMs: 40_000,
    complete: true,
    targetChars: chars,
    firstTryCorrect: chars,
    extraErrors: 0,
    accuracy: 100,
    cpm: 150,
    wpm: 30,
    maxCombo: chars,
    perKey: {},
    score: 100,
    activity: {
      activityVer: 2,
      seed: 1,
      params: { island: 0, level: 0, difficulty: 0, ...params },
      payload: [],
    },
    activityPassed: true,
    activityRewardVer: 2,
    ...patch,
  };
}

const project = (rows: SessionRec[]) => rows.flatMap((r, i) => projectCoinRecord(r, i + 1) ?? []);

describe('百键挑战的原始成绩与本机奖励索引', () => {
  it('试衣间可依据实际收益推荐闯关大厅，旧索引缺少时长仍保留余额', () => {
    const ctx = { cleared: (id: string) => id === '1-1', learnedKeys: [] };
    const rows = project([session(1)]);
    const now = start + 120_000;
    expect(earningTip(rows, 'a', ctx, '1-2', now)).toMatchObject({
      route: { name: 'islands', from: 'map' },
      rate: 9 / 40_000,
    });
    delete rows[0]!.durationMs;
    expect(earningTip(rows, 'a', ctx, '1-2', now).rate).toBe(0);
    expect(coinsFor(rows, 'a')).toBe(9);
  });

  it('按孩子、难度和北京时间每天首过发币，接力与单人共享', () => {
    const relay = { id: '0e32b676-4806-4117-84aa-bc7868157333', members: ['a', 'b'], leg: 0 };
    const rows = [
      session(1),
      session(2, { relay }),
      session(3, { difficulty: 1 }),
      session(4, { level: 1 }, { score: 95 }),
      session(5, {}, { profileId: 'b' }),
      session(60, { relay }),
    ];
    for (const records of [rows, project(rows)]) {
      expect(rows.map((r) => coinsForRun(records, 'a', r.clientId!))).toEqual([9, 0, 12, 6, 0, 9]);
      expect(coinsFor(records, 'a')).toBe(36);
      expect(coinsFor(records, 'b')).toBe(9);
    }
  });

  it('无效成绩、旧版和回练不占首过，满 60 币后只保留成绩', () => {
    const legacy = session(0);
    legacy.activity!.activityVer = 1;
    const rows = [
      legacy,
      session(1, { review: 'fj' }),
      session(2, {}, { activityPassed: false }),
      session(3, {}, { suspicious: true }),
      session(4, {}, { syncRejection: 'invalid' }),
      ...Array.from({ length: 8 }, (_, level) => session(5 + level, { level })),
    ];
    for (const records of [rows, project(rows)]) {
      expect(coinsForRun(records, 'a', 'run-5')).toBe(9);
      expect(coinsForRun(records, 'a', 'run-11')).toBe(6);
      expect(coinsForRun(records, 'a', 'run-12')).toBe(0);
      expect(coinsFor(records, 'a')).toBe(60);
    }
  });
});
