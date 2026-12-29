// 练习按键、焦点交接和页面快捷键的边界。by AI.Coding
import { describe, expect, it, vi } from 'vitest';
import {
  attachKeyboard,
  canUseShortcut,
  classify,
  editableKey,
  shouldPreventDefault,
  type KeyEventLike,
} from './keyboard';

const ev = (o: Partial<KeyEventLike> & { caps?: boolean }): KeyEventLike => ({
  key: 'a',
  code: 'KeyA',
  isComposing: false,
  keyCode: 65,
  repeat: false,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  timeStamp: 123,
  getModifierState: (k: string) => k === 'CapsLock' && !!o.caps,
  ...o,
});

describe('classify', () => {
  it('普通按键', () => {
    expect(classify(ev({}))).toEqual({
      type: 'key',
      key: 'a',
      code: 'KeyA',
      t: 123,
      shiftKey: false,
    });
  });
  it('长按忽略', () => expect(classify(ev({ repeat: true }))).toBeNull());
  it('Ctrl/Meta/Alt 组合键忽略，Shift 正常', () => {
    expect(classify(ev({ ctrlKey: true }))).toBeNull();
    expect(classify(ev({ metaKey: true }))).toBeNull();
    expect(classify(ev({ altKey: true }))).toBeNull();
    expect(classify(ev({ key: 'Shift', code: 'ShiftLeft' }))).toBeNull();
    expect(classify(ev({ key: 'A', shiftKey: true }))).toMatchObject({
      type: 'key',
      key: 'A',
      shiftKey: true,
    });
  });
  it('输入法拦截：Process / 229 / isComposing', () => {
    expect(classify(ev({ key: 'Process' }))).toEqual({ type: 'ime' });
    expect(classify(ev({ keyCode: 229 }))).toEqual({ type: 'ime' });
    expect(classify(ev({ isComposing: true }))).toEqual({ type: 'ime' });
  });
  it('死键 / 无法识别', () => {
    expect(classify(ev({ key: 'Dead' }))).toEqual({ type: 'layout' });
    expect(classify(ev({ key: 'Unidentified' }))).toEqual({ type: 'layout' });
  });
  it('Caps Lock 开着：提示，不判定', () => {
    expect(classify(ev({ key: 'A', caps: true }))).toEqual({ type: 'caps' });
    expect(classify(ev({ key: 'CapsLock', code: 'CapsLock', caps: true }))).toEqual({
      type: 'caps',
    });
    expect(classify(ev({ key: 'CapsLock', code: 'CapsLock', caps: false }))).toBeNull();
    expect(classify(ev({ key: 'A', caps: true }), false)).toMatchObject({
      type: 'key',
      shiftKey: false,
    });
  });
  it('Caps Lock 开着时 Escape 依然可以暂停或退出', () => {
    expect(classify(ev({ key: 'Escape', code: 'Escape', caps: true }))).toMatchObject({
      type: 'key',
      key: 'Escape',
    });
  });
});

describe('shouldPreventDefault', () => {
  it('保留 Tab 焦点导航，拦截打字时的滚动和快速查找', () => {
    expect(shouldPreventDefault({ key: 'Tab', ctrlKey: false, metaKey: false })).toBe(false);
    for (const key of ['Tab', 'ArrowLeft', 'F2']) expect(classify(ev({ key }))).toBeNull();
    for (const key of [' ', 'Backspace', "'", '/'])
      expect(shouldPreventDefault({ key, ctrlKey: false, metaKey: false })).toBe(true);
    expect(shouldPreventDefault({ key: 'a', ctrlKey: false, metaKey: false })).toBe(false);
    expect(shouldPreventDefault({ key: '/', ctrlKey: false, metaKey: true })).toBe(false);
  });
});

it('全局监听保留编辑控件和组合输入的默认行为', () => {
  class Editable extends EventTarget {
    constructor(
      readonly kind: string,
      readonly isContentEditable = false,
    ) {
      super();
    }
    matches(selector: string) {
      return selector.split(', ').includes(this.kind);
    }
  }
  vi.stubGlobal('Element', Editable);
  vi.stubGlobal('HTMLElement', Editable);
  try {
    expect(editableKey({ isComposing: true, target: null })).toBe(true);
    expect(editableKey({ isComposing: false, target: new Editable('input') })).toBe(true);
    expect(
      editableKey(
        { isComposing: false, target: null },
        new Editable('textarea') as unknown as Element,
      ),
    ).toBe(true);
    expect(editableKey({ isComposing: false, target: new Editable('span', true) })).toBe(true);
    expect(editableKey({ isComposing: false, target: new Editable('button') })).toBe(false);
  } finally {
    vi.unstubAllGlobals();
  }
});

it.each([
  { key: ' ', isComposing: true },
  { key: 'Process' },
  { key: '/', keyCode: 229 },
  { key: 'Process', keyCode: 229, isComposing: true },
])('英文正文收到 $key 输入法事件只提示一次，原生候选操作不被拦截', (patch) => {
  // 通过实际挂载的监听器分派事件，覆盖 classify 之前的焦点检查。
  class Control extends EventTarget {
    constructor(
      readonly kind: string,
      readonly isContentEditable = false,
    ) {
      super();
    }
    matches(selector: string) {
      return selector.split(', ').includes(this.kind);
    }
  }
  class Button extends Control {}
  const win = new EventTarget();
  const target = new Control('section');
  const doc = Object.assign(new EventTarget(), { activeElement: target });
  vi.stubGlobal('window', win);
  vi.stubGlobal('document', doc);
  vi.stubGlobal('Element', Control);
  vi.stubGlobal('HTMLElement', Control);
  vi.stubGlobal('HTMLButtonElement', Button);
  const receive = vi.fn();
  const down = vi.fn();
  const detach = attachKeyboard(receive, {
    answerTarget: () => target as unknown as HTMLElement,
    onPhysicalKey: down,
  });
  /** 每次用新的事件，防止先前的 preventDefault 影响后续断言。 */
  const send = (repeat = false) => {
    const { timeStamp: _, ...data } = ev({ ...patch, repeat });
    const event = Object.assign(new Event('keydown', { cancelable: true }), data);
    expect(win.dispatchEvent(event)).toBe(true);
    expect(event.defaultPrevented).toBe(false);
  };
  try {
    for (const field of [
      new Control('input'),
      new Control('textarea'),
      new Control('span', true),
    ]) {
      doc.activeElement = field;
      send();
    }
    expect(receive).not.toHaveBeenCalled();
    doc.activeElement = target;
    send();
    send(true);
    expect(receive).toHaveBeenCalledExactlyOnceWith({ type: 'ime' });
    expect(down).not.toHaveBeenCalled();
  } finally {
    detach();
    vi.unstubAllGlobals();
  }
});

it('页面快捷键让位给编辑、组合、修饰键、自动重复和弹层', () => {
  // 模拟非浏览器环境的焦点和弹层，快捷键不需要加载页面组件。
  class Field extends EventTarget {
    matches() {
      return true;
    }
  }
  const doc = { activeElement: null as Field | null, querySelector: vi.fn() };
  vi.stubGlobal('Element', Field);
  vi.stubGlobal('document', doc);
  const key = (patch: Partial<KeyboardEvent> = {}) =>
    canUseShortcut({ ...ev({}), ...patch } as KeyboardEvent);
  try {
    expect(key()).toBe(true);
    for (const change of [
      { metaKey: true },
      { ctrlKey: true },
      { altKey: true },
      { repeat: true },
      { defaultPrevented: true },
      { isComposing: true },
      { keyCode: 229 },
      { key: 'Process' },
      { target: new Field() },
    ])
      expect(key(change)).toBe(false);
    doc.activeElement = new Field();
    expect(key()).toBe(false);
    doc.activeElement = null;
    doc.querySelector.mockReturnValue({});
    expect(key()).toBe(false);
  } finally {
    vi.unstubAllGlobals();
  }
});

it('Tab 到地图后，直接空格仍激活按钮，敲字后空格随练习计分且只回焦一次', () => {
  class Control extends EventTarget {
    matches() {
      return false;
    }
    readonly isContentEditable = false;
  }
  class Button extends Control {}
  const win = new EventTarget();
  const button = new Button();
  const doc = Object.assign(new EventTarget(), { activeElement: button as Control });
  const screen = Object.assign(new Control(), { focus: vi.fn(), contains: vi.fn() });
  screen.focus.mockImplementation(() => {
    doc.activeElement = screen;
  });
  screen.contains.mockImplementation((node) => node === button || node === screen);
  vi.stubGlobal('window', win);
  vi.stubGlobal('document', doc);
  vi.stubGlobal('Element', Control);
  vi.stubGlobal('HTMLElement', Control);
  vi.stubGlobal('HTMLButtonElement', Button);
  const events: string[] = [];
  const down = vi.fn();
  const up = vi.fn();
  // 在计分回调中也检查已回焦，防止按空格时仍误点导航。
  const detach = attachKeyboard(
    (event) => {
      if (event.type === 'key') {
        expect(doc.activeElement).toBe(screen);
        events.push(event.key);
      }
    },
    {
      answerTarget: () => screen as unknown as HTMLElement,
      onPhysicalKey: down,
      onPhysicalKeyUp: up,
    },
  );
  const press = (key: string, patch: Partial<KeyEventLike> = {}) => {
    const { timeStamp: _, ...data } = ev({ key, code: key === ' ' ? 'Space' : 'KeyK', ...patch });
    const event = Object.assign(new Event('keydown', { cancelable: true }), data);
    win.dispatchEvent(event);
    return event.defaultPrevented;
  };
  try {
    for (const k of [' ', 'Enter', 'Tab']) expect(press(k)).toBe(false);
    expect(press('k', { repeat: true })).toBe(false);
    expect(press('k', { isComposing: true })).toBe(false);
    expect(press('/', { altKey: true })).toBe(false);
    expect(doc.activeElement).toBe(button);
    down.mockClear();
    for (const key of 'kkk ') {
      expect(press(key)).toBe(true);
      win.dispatchEvent(
        Object.assign(new Event('keyup'), { code: key === ' ' ? 'Space' : 'KeyK' }),
      );
    }
    expect(events.join('')).toBe('kkk ');
    expect(down).toHaveBeenCalledTimes(4);
    expect(up).toHaveBeenCalledTimes(4);
    expect(screen.focus).toHaveBeenCalledExactlyOnceWith({ preventScroll: true });
    expect(press('Escape', { code: 'Escape' })).toBe(true);
    expect(events.at(-1)).toBe('Escape');
    doc.activeElement = button;
    expect(press(' ')).toBe(false);
  } finally {
    detach();
    vi.unstubAllGlobals();
  }
});
