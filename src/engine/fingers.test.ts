import { describe, expect, it } from 'vitest';
import { rows } from './layout';
import { bottomRow, fingerFor, fingerWarmup, keyFor, SPACE_THUMB, wrongShiftSide } from './fingers';

describe('fingers', () => {
  it('基准键手指', () => {
    expect(fingerFor('KeyF')).toEqual({ hand: 'L', kind: 'index' });
    expect(fingerFor('KeyJ')).toEqual({ hand: 'R', kind: 'index' });
    expect(fingerFor('Semicolon')).toEqual({ hand: 'R', kind: 'pinky' });
    expect(fingerFor('Space')).toEqual({ hand: SPACE_THUMB, kind: 'thumb' });
    expect(SPACE_THUMB).toBe('R');
    expect(fingerFor('KeyB')).toEqual({ hand: 'L', kind: 'index' });
    expect(fingerFor('Slash')).toEqual({ hand: 'R', kind: 'pinky' });
  });

  it('字符 → 键，大写用对侧 Shift', () => {
    expect(keyFor('a')).toEqual({ code: 'KeyA' });
    expect(keyFor(' ')).toEqual({ code: 'Space' });
    expect(keyFor(',')).toEqual({ code: 'Comma' });
    expect(keyFor('A')).toEqual({ code: 'KeyA', shift: 'ShiftRight' });
    expect(keyFor('J')).toEqual({ code: 'KeyJ', shift: 'ShiftLeft' });
    expect(keyFor('?')).toEqual({ code: 'Slash', shift: 'ShiftLeft' });
    expect(keyFor('中')).toBeUndefined();
  });

  it('U1–U3 用到的键都有手指', () => {
    for (const ch of 'abcdefghijklmnopqrstuvwxyz;,./ ')
      expect(fingerFor(keyFor(ch)!.code), ch).toBeDefined();
  });

  it.each(['win', 'mac'] as const)('%s 的 21 枚双符号键帽与实际 Shift 键位一致', (platform) => {
    const dual = rows(platform)
      .flat()
      .filter((key) => key.shifted);
    expect(dual).toHaveLength(21);
    for (const key of dual) {
      expect(keyFor(key.label)).toEqual({ code: key.code });
      expect(keyFor(key.shifted!)?.code).toBe(key.code);
      expect(keyFor(key.shifted!)?.shift).toBeDefined();
    }
  });

  it('Win / mac 底排不同', () => {
    expect(bottomRow('win').map((k) => k.label)).toEqual(['Ctrl', 'Win', 'Alt', '', 'Alt', 'Ctrl']);
    expect(bottomRow('mac').map((k) => k.label)).toEqual(['⌃', '⌥', '⌘', '', '⌘', '⌥']);
  });

  it.each(['win', 'mac'] as const)('%s 键盘上每个 data-code 都有手指', (platform) => {
    for (const code of rows(platform)
      .flat()
      .map((k) => k.code)) {
      const f = fingerFor(code);
      expect(f, code).toBeDefined();
      if (/^(Control|Shift)Left$|^(Tab|CapsLock|Backquote)$/.test(code))
        expect(f).toEqual({ hand: 'L', kind: 'pinky' });
      if (/^(Control|Shift)Right$|^(Enter|Backspace|Backslash|Minus|Equal)$/.test(code))
        expect(f).toEqual({ hand: 'R', kind: 'pinky' });
    }
  });

  it('每个可输入字符：Shift 由目标键的另一只手按', () => {
    const typeable = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i));
    for (const ch of typeable) {
      const t = keyFor(ch);
      expect(t, ch).toBeDefined();
      const hand = fingerFor(t!.code)!.hand;
      const needsShift = /[A-Z~!@#$%^&*()_+{}|:"<>?]/.test(ch);
      expect(!!t!.shift, ch).toBe(needsShift);
      if (t!.shift) {
        expect(fingerFor(t!.shift), ch).toEqual({ hand: hand === 'L' ? 'R' : 'L', kind: 'pinky' });
      }
    }
  });
});

it('只纠正明确的错侧 Shift，正确侧和没有证据时不提示', () => {
  expect(wrongShiftSide(keyFor('F'), new Set(['ShiftLeft']))).toBe('ShiftRight');
  expect(wrongShiftSide(keyFor('?'), new Set(['ShiftRight']))).toBe('ShiftLeft');
  expect(wrongShiftSide(keyFor('J'), new Set(['ShiftLeft']))).toBeUndefined();
  expect(wrongShiftSide(keyFor('J'), new Set(['ShiftLeft', 'ShiftRight']))).toBeUndefined();
  expect(wrongShiftSide(keyFor('J'), new Set())).toBeUndefined();
  expect(wrongShiftSide(keyFor('f'), new Set(['ShiftLeft']))).toBeUndefined();
});

it('去新键再回基准位，数字课的同手基准位可以共用', () => {
  expect(fingerWarmup(['f', 'j'])).toEqual([...'fj']);
  expect(fingerWarmup(['d', 'k'])).toEqual([...'fdfjkj']);
  expect(fingerWarmup(['a', ';'])).toEqual([...'fafj;j']);
  expect(fingerWarmup(['e', 'i'])).toEqual([...'dedkik']);
  expect(fingerWarmup(['4', '5', '6', '7'])).toEqual([...'f4f5fj6j7j']);
  expect(fingerWarmup(['F', 'J'])).toEqual([...'fFfjJj']);
});
