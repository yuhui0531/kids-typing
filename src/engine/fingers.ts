// 键 → 手指映射（美式布局）。手指映射和热力图用 event.code（物理位置）。

export type FingerKind = 'pinky' | 'ring' | 'middle' | 'index' | 'thumb';
export type Hand = 'L' | 'R';
export interface Finger {
  hand: Hand;
  kind: FingerKind;
}
export type Platform = 'win' | 'mac';

const F = (hand: Hand, kind: FingerKind): Finger => ({ hand, kind });

const COLUMNS: [Finger, string[]][] = [
  [
    F('L', 'pinky'),
    ['Backquote', 'Digit1', 'Tab', 'KeyQ', 'CapsLock', 'KeyA', 'ShiftLeft', 'KeyZ', 'ControlLeft'],
  ],
  [F('L', 'ring'), ['Digit2', 'KeyW', 'KeyS', 'KeyX']],
  [F('L', 'middle'), ['Digit3', 'KeyE', 'KeyD', 'KeyC']],
  [F('L', 'index'), ['Digit4', 'Digit5', 'KeyR', 'KeyT', 'KeyF', 'KeyG', 'KeyV', 'KeyB']],
  [F('R', 'index'), ['Digit6', 'Digit7', 'KeyY', 'KeyU', 'KeyH', 'KeyJ', 'KeyN', 'KeyM']],
  [F('R', 'middle'), ['Digit8', 'KeyI', 'KeyK', 'Comma']],
  [F('R', 'ring'), ['Digit9', 'KeyO', 'KeyL', 'Period']],
  [
    F('R', 'pinky'),
    [
      'Digit0',
      'Minus',
      'Equal',
      'Backspace',
      'KeyP',
      'BracketLeft',
      'BracketRight',
      'Backslash',
      'Semicolon',
      'Quote',
      'Enter',
      'Slash',
      'ShiftRight',
      'ControlRight',
    ],
  ],
];

const FINGER_BY_CODE = new Map<string, Finger>();
for (const [finger, codes] of COLUMNS) for (const c of codes) FINGER_BY_CODE.set(c, finger);
/** 空格统一由这只手的拇指演示和提示。 */
export const SPACE_THUMB: Hand = 'R';
// 底排的 Alt/Meta/空格都交给拇指
FINGER_BY_CODE.set('Space', F(SPACE_THUMB, 'thumb'));
for (const c of ['AltLeft', 'AltRight', 'MetaLeft', 'MetaRight'])
  FINGER_BY_CODE.set(c, F(c.endsWith('Right') ? 'R' : 'L', 'thumb'));

export function fingerFor(code: string): Finger | undefined {
  return FINGER_BY_CODE.get(code);
}

/** 底排（空格两侧）按平台不同：Win 是 Ctrl Win Alt，mac 是 Ctrl Option Command。 */
export function bottomRow(platform: Platform): { code: string; label: string }[] {
  return platform === 'mac'
    ? [
        { code: 'ControlLeft', label: '⌃' },
        { code: 'AltLeft', label: '⌥' },
        { code: 'MetaLeft', label: '⌘' },
        { code: 'Space', label: '' },
        { code: 'MetaRight', label: '⌘' },
        { code: 'AltRight', label: '⌥' },
      ]
    : [
        { code: 'ControlLeft', label: 'Ctrl' },
        { code: 'MetaLeft', label: 'Win' },
        { code: 'AltLeft', label: 'Alt' },
        { code: 'Space', label: '' },
        { code: 'AltRight', label: 'Alt' },
        { code: 'ControlRight', label: 'Ctrl' },
      ];
}

// 字符 → 物理键（美式布局），用于高亮"下一个要按的键"
const UNSHIFTED: Record<string, string> = {
  '`': 'Backquote',
  '-': 'Minus',
  '=': 'Equal',
  '[': 'BracketLeft',
  ']': 'BracketRight',
  '\\': 'Backslash',
  ';': 'Semicolon',
  "'": 'Quote',
  ',': 'Comma',
  '.': 'Period',
  '/': 'Slash',
  ' ': 'Space',
};
const SHIFTED = '~!@#$%^&*()_+{}|:"<>?';
const SHIFTED_BASE = "`1234567890-=[]\\;',./";

/** 同一套美式符号映射也用于键帽的上档标记。 */
export function shiftedSymbol(base: string): string | undefined {
  return base.length === 1 ? SHIFTED[SHIFTED_BASE.indexOf(base)] : undefined;
}

export interface KeyTarget {
  code: string;
  /** 需要按的 Shift（对侧手），不需要时为 undefined */
  shift?: 'ShiftLeft' | 'ShiftRight';
}

function codeForUnshifted(ch: string): string | undefined {
  if (ch >= 'a' && ch <= 'z') return 'Key' + ch.toUpperCase();
  if (ch >= '0' && ch <= '9') return 'Digit' + ch;
  return UNSHIFTED[ch];
}

export function keyFor(ch: string): KeyTarget | undefined {
  let code = codeForUnshifted(ch);
  if (code) return { code };
  if (ch >= 'A' && ch <= 'Z') code = codeForUnshifted(ch.toLowerCase());
  else {
    const i = SHIFTED.indexOf(ch);
    if (i >= 0) code = codeForUnshifted(SHIFTED_BASE[i]!);
  }
  if (!code) return undefined;
  // 用对侧手按 Shift
  return { code, shift: fingerFor(code)?.hand === 'L' ? 'ShiftRight' : 'ShiftLeft' };
}
