import { describe, expect, it } from 'vitest';
import { classify, shouldPreventDefault, type KeyEventLike } from './keyboard';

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
