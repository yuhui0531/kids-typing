// 雨类局时钟、暂停和真实按键参与回归。by AI.Coding
import { expect, it } from 'vitest';
import { GAMES } from '../content/games';
import { RAIN_LIMIT, RainRun, type RainEvidence } from '../engine/rain';
import { hasRainAction } from '../engine/restart';
import { rainHasInput, rainPauseHint, rainRemainingMs } from './rain-play';

it('等待半秒后可重来，但没有按键的游戏即使自然耗尽爱心也不能存档或计局', () => {
  const evidence: RainEvidence = { v: 1, seed: 123, keys: ['f', 'j'], events: [] };
  const run = new RainRun(GAMES[0]!, evidence.keys, evidence.seed);
  run.advance(500);
  expect(hasRainAction({ ...run, eventCount: evidence.events.length })).toBe(true);
  expect(rainHasInput(evidence)).toBe(false);
  run.advance(RAIN_LIMIT);
  expect(run.ended).toBe(true);
  expect(run.missed).toBeGreaterThan(0);
  expect(rainHasInput(evidence)).toBe(false);
});

it('只敲错过一个键也可以暂停续玩和保存，清空回放后重新判定', () => {
  const evidence: RainEvidence = { v: 1, seed: 123, keys: ['f', 'j'], events: [] };
  const run = new RainRun(GAMES[0]!, evidence.keys, evidence.seed);
  run.advance(500);
  evidence.events.push([run.elapsed, 'x']);
  expect(run.press('x')).toBe('wrong');
  expect(run.score).toBe(0);
  expect(run.missed).toBe(0);
  expect(rainHasInput(structuredClone(evidence))).toBe(true);
  evidence.events = [];
  expect(rainHasInput(evidence)).toBe(false);
});

it('雨类游戏延迟到达最后一帧也不会倒计时为负值', () => {
  expect(rainRemainingMs(179999)).toBe(1);
  expect(rainRemainingMs(180000)).toBe(0);
  expect(rainRemainingMs(180010)).toBe(0);
});

it('雨类游戏为输入法、大写锁定、失焦和 Escape 暂停', () => {
  expect(rainPauseHint({ type: 'ime' })).toContain('切回英文');
  expect(rainPauseHint({ type: 'caps' })).toContain('Caps Lock');
  expect(rainPauseHint({ type: 'pause', reason: 'blur' })).toBe('');
  expect(rainPauseHint({ type: 'key', key: 'Escape', code: 'Escape', t: 0, shiftKey: false })).toBe(
    '',
  );
  expect(
    rainPauseHint({ type: 'key', key: 'f', code: 'KeyF', t: 0, shiftKey: false }),
  ).toBeUndefined();
});
