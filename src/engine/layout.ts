// 虚拟键盘的键位（美式布局），w 为相对键宽。键盘组件和指法测试共用。
import { bottomRow, shiftedSymbol, type Platform } from './fingers';

export interface KeyDef {
  code: string;
  label: string;
  shifted?: string;
  w: number;
  mod?: boolean;
}
const ch = (chars: string, codes: string[]): KeyDef[] =>
  [...chars].map((c, i) => ({
    code: codes[i]!,
    label: c.toUpperCase(),
    shifted: shiftedSymbol(c),
    w: 1,
  }));
const L = (s: string) => [...s].map((c) => 'Key' + c.toUpperCase());

export function rows(platform: Platform): KeyDef[][] {
  return [
    [
      ...ch('`1234567890-=', [
        'Backquote',
        ...[...'1234567890'].map((d) => 'Digit' + d),
        'Minus',
        'Equal',
      ]),
      { code: 'Backspace', label: '⌫', w: 2, mod: true },
    ],
    [
      { code: 'Tab', label: 'Tab', w: 1.5, mod: true },
      ...ch('qwertyuiop[]', [...L('qwertyuiop'), 'BracketLeft', 'BracketRight']),
      { code: 'Backslash', label: '\\', shifted: shiftedSymbol('\\'), w: 1.5 },
    ],
    [
      { code: 'CapsLock', label: 'Caps', w: 1.8, mod: true },
      ...ch("asdfghjkl;'", [...L('asdfghjkl'), 'Semicolon', 'Quote']),
      { code: 'Enter', label: '回车', w: 2.2, mod: true },
    ],
    [
      { code: 'ShiftLeft', label: 'Shift', w: 2.4, mod: true },
      ...ch('zxcvbnm,./', [...L('zxcvbnm'), 'Comma', 'Period', 'Slash']),
      { code: 'ShiftRight', label: 'Shift', w: 2.6, mod: true },
    ],
    bottomRow(platform).map((k) =>
      k.code === 'Space'
        ? { code: 'Space', label: '空格', w: 6.4 }
        : { ...k, w: k.label.length > 1 ? 1.3 : 1.1, mod: true },
    ),
  ];
}

/** 按美式键盘键宽预计算键中心，观察时无需读取 DOM。 */
export const KEY_CENTERS = new Map(
  rows('win').flatMap((row, y) => {
    let x = 0;
    return row.map(({ code, w }) => {
      const center = { x: x + w / 2, y };
      x += w;
      return [code, center] as const;
    });
  }),
);
