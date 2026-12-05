import { expect, it } from 'vitest';
import { ImeField, preventTextTransfer } from './ime-field';

it('暂停时清空组合残留，下次 InputEvent 可纠正丢失的组合结束状态', () => {
  const field = new ImeField();
  const box = { value: 'xiao' };
  expect(field.take(box, true)).toBe('');
  expect(box.value).toBe('xiao');
  field.clear(box);
  expect(box.value).toBe('');
  expect(field.composing).toBe(false);
  field.composing = true;
  box.value = '猫';
  expect(field.take(box, false)).toBe('猫');
  expect(field.composing).toBe(false);
  expect(box.value).toBe('');
});

it.each(['paste', 'drop'])('阻止 %s 写入中文课输入框', (type) => {
  const e = new Event(type, { cancelable: true });
  preventTextTransfer(e);
  expect(e.defaultPrevented).toBe(true);
});
