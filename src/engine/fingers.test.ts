import { describe, expect, it } from 'vitest';
import { bottomRow, fingerFor, keyFor } from './fingers';

describe('fingers', () => {
  it('基准键手指', () => {
    expect(fingerFor('KeyF')).toEqual({ hand: 'L', kind: 'index' });
    expect(fingerFor('KeyJ')).toEqual({ hand: 'R', kind: 'index' });
    expect(fingerFor('Semicolon')).toEqual({ hand: 'R', kind: 'pinky' });
    expect(fingerFor('Space')).toEqual({ hand: 'L', kind: 'thumb' });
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

  it('Win / mac 底排不同', () => {
    expect(bottomRow('win').map((k) => k.label)).toEqual(['Ctrl', 'Win', 'Alt', '', 'Alt', 'Ctrl']);
    expect(bottomRow('mac').map((k) => k.label)).toEqual(['⌃', '⌥', '⌘', '', '⌘', '⌥']);
  });
});
