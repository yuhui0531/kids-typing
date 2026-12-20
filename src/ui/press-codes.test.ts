// 练习和海岛共用的键帽变换范围。by AI.Coding
import { expect, it } from 'vitest';
import { pressCodesFor } from './press-codes';

it('大小写和上档符号按物理键去重，包含对侧 Shift 和空格，未映射字符跳过', () => {
  expect(pressCodesFor('fFjJ ?/1!中')).toEqual(
    new Set(['KeyF', 'ShiftRight', 'KeyJ', 'ShiftLeft', 'Space', 'Slash', 'Digit1']),
  );
  expect(pressCodesFor('').size).toBe(0);
});

it('同时出现两侧 Shift 时也只预备十二个键，优先保留近期的组合键', () => {
  const codes = pressCodesFor('abcdeFghIJklmnop', 5);
  expect(codes.size).toBe(12);
  expect(codes.has('ShiftLeft')).toBe(true);
  expect(codes.has('ShiftRight')).toBe(true);
  expect(codes.has('KeyJ')).toBe(true);
  expect(codes.has('KeyN')).toBe(false);
});

it('长题只准备附近的键帽，保留前三键回弹，跨页和重来不会积累', () => {
  const text = 'abcdefghijklmnopqrstuvwxyz'.repeat(10);
  expect(pressCodesFor(text, 0).size).toBe(12);
  const afterPage = pressCodesFor(text, 30);
  expect(afterPage.size).toBe(12);
  expect(afterPage.has('KeyA')).toBe(false);
  expect(afterPage.has('KeyB')).toBe(true);
  expect(afterPage.has('KeyM')).toBe(true);
  expect(afterPage.has('KeyN')).toBe(false);
  expect([...pressCodesFor(text, text.length - 1)]).toEqual(['KeyW', 'KeyX', 'KeyY', 'KeyZ']);
  expect(pressCodesFor(text, 0).has('KeyZ')).toBe(false);
});
