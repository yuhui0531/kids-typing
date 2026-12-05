// 周年跨年边界和季节切换。by AI.Coding
import { expect, it } from 'vitest';
import { season, seasonEvent, weekKey, weeklyTheme } from './calendar';

it('UTC+8 从周一换周，跨年按 ISO 周年取周键', () => {
  expect(weekKey('2026-12-13')).toBe('2026-W50');
  expect(weekKey('2026-12-14')).toBe('2026-W51');
  expect(weekKey('2021-01-01')).toBe('2020-W53');
  expect(weekKey('2026-12-31')).toBe('2026-W53');
  expect(weekKey('2027-01-04')).toBe('2027-W01');
  expect(weekKey('2026-02-30')).toBe('');
  expect(weeklyTheme('2026-W01')).toBe(weeklyTheme('2026-W13'));
  expect(season('2026-02-28')).toBe('winter');
  expect(seasonEvent('2026-03-01').id).toBe('spring');
});
