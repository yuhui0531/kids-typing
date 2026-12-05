// 所有雨模式共用连击、锁定和入门扣心规则。by AI.Coding
import { expect, it } from 'vitest';
import { GAMES } from '../content/games';
import { RainRun, replayRain, type RainEvidence } from './rain';

it.each(GAMES.map((mode) => [mode.id, mode] as const))('%s 的连击从同一证据重放', (_, mode) => {
  const keys = [...'abcdefghijklmnopqrstuvwxyz '];
  const evidence: RainEvidence = { v: 1, seed: 222, keys, events: [] };
  const run = new RainRun(mode, keys, evidence.seed);
  run.advance(20);
  evidence.events.push([20, '~']);
  expect(run.press('~')).toBe('wrong');
  expect(run.missed).toBe(0);
  let at = 20;
  while (run.cleared < 10) {
    at += 60;
    run.advance(at);
    const first = run.drops[0];
    const key = first?.item.answer[first.typed];
    if (!key) continue;
    evidence.events.push([at, key]);
    const action = run.press(key);
    if (action === 'part') expect(run.lockId).toBe(first.id);
  }
  expect(run.score).toBe(15);
  expect(replayRain(mode.id, evidence, at, keys)?.maxCombo).toBe(10);
  expect(
    replayRain(mode.id, { ...evidence, events: [...evidence.events, [0, 'q']] }, at, keys),
  ).toBeNull();
});

it('入门关只在落地时扣一颗心，超过第二关的错键扣心', () => {
  const run = new RainRun(GAMES[0]!, ['f', 'j'], 123);
  run.advance(11000);
  expect(run.missed).toBe(1);
  while (run.level < 3) {
    if (!run.drops.length) run.advance(run.elapsed + 500);
    const first = run.drops[0];
    if (first) run.press(first.item.answer);
  }
  run.press('x');
  expect(run.missed).toBe(2);
});
