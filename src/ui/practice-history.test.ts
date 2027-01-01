import { expect, it } from 'vitest';
import { lessonBests, lessonBestsById, lessonHighlights, lessonTopRuns } from '../engine/metrics';
import { today, weekPracticeDays } from '../engine/goal';
import { DAY } from '../engine/time';
import type { SessionRec } from '../store/db';
import { appendPractice, practiceRow, practiceSince, recentPractice } from './practice-history';

const now = Date.UTC(2026, 10, 30, 8);
const run = (id: number, changes: Partial<SessionRec> = {}): SessionRec => ({
  profileId: 'a',
  id,
  clientId: 'run-' + id,
  refId: '1-1',
  kind: 'lesson',
  startedAt: now,
  durationMs: 60000,
  complete: true,
  targetChars: 100,
  firstTryCorrect: 95,
  extraErrors: 0,
  accuracy: 0.95,
  wpm: 20,
  cpm: 100,
  maxCombo: 10,
  score: 800,
  perKey: { f: { n: 8, err: id % 4 } },
  ...changes,
});

it('连练只留每课榜单和极值，同分、未计入本局和最高连击与完整历史一致', () => {
  const rows = Array.from({ length: 2000 }, (_, i) =>
    run(i, {
      durationMs: 60000 - i,
      maxCombo: i === 100 ? 90 : 10,
      score: i === 100 ? 1 : 800,
    }),
  );
  rows.push(
    run(2000, { score: 2000, suspicious: true }),
    run(2001, { score: 3000, complete: false }),
    run(2002, { score: 4000, refId: '1-2' }),
    run(2003, { score: 5000, kind: 'drill' }),
  );
  let cached: SessionRec[] = [];
  for (const row of rows) cached = lessonHighlights([...cached, practiceRow(row)]);
  expect(cached.length).toBeLessThanOrEqual(7);
  expect(cached).toEqual(lessonHighlights(rows).map((row) => practiceRow(row)));
  expect(lessonBestsById(cached, 'a')).toEqual(lessonBestsById(rows, 'a'));
  expect(lessonBests(cached, '1-1').get('a')).toMatchObject({ maxCombo: 90, activeMs: 58001 });
  for (const id of [undefined, 0, 2, 1999, 2001]) {
    const exclude = (row: SessionRec) => row.id !== id;
    const top = (rs: SessionRec[]) =>
      lessonTopRuns(rs.filter(exclude), '1-1', 'a').map((r) => r.id);
    expect(top(cached)).toEqual(top(rows));
    const score = (rs: SessionRec[]) => lessonBests(rs.filter(exclude), '1-1').get('a')?.score;
    expect(score(cached)).toBe(score(rows));
  }
  const record = run(2004, { score: 900 });
  const after = lessonHighlights([...cached, record]);
  expect(lessonBests(after, '1-1').get('a')?.score).toBe(900);
  expect(
    lessonBests(
      after.filter((r) => r !== record),
      '1-1',
    ).get('a')?.score,
  ).toBe(800);
});

it('重开与连续练习保留同一份最新通关错键、续练标记和目标，重放及观测原件不受影响', () => {
  const rows = [
    run(1),
    run(2, { refId: '1-2' }),
    run(3),
    run(4, { complete: false }),
    run(5, {
      kind: 'game',
      rain: { v: 1, seed: 1, keys: ['f'], events: Array(500).fill([20, 'f']) },
    }),
    run(6, { suspicious: true, sessionConfusions: { f: { j: 4 } } }),
  ];
  const view = recentPractice(rows);
  expect(rows.reduce<SessionRec[]>((acc, r) => appendPractice(acc, r, now), [])).toEqual(view);
  expect(view.map((r) => r.perKey)).toEqual([{}, rows[1]!.perKey, rows[2]!.perKey, {}, {}, {}]);
  expect(view[3]!.complete).toBe(false);
  expect(view[4]!.rain).toBeUndefined();
  expect(view[5]!.sessionConfusions).toBeUndefined();
  expect(rows[4]!.rain?.events).toHaveLength(500);
  expect(rows[0]!.perKey.f).toBeDefined();
  expect(today(view, now)).toEqual(today(rows, now));
  expect(weekPracticeDays(view, now)).toEqual(weekPracticeDays(rows, now));
  expect(appendPractice(view, run(4), now)).toHaveLength(6);
  const later = now + 14 * DAY;
  expect(
    appendPractice(view, run(7, { startedAt: practiceSince(later) }), later).map((r) => r.id),
  ).toEqual([7]);
});
