// 中文输入框的上屏、提示与快捷键交接。by AI.Coding
import { expect, it } from 'vitest';
import { ImeField, imeLessonCommand, imeWordHint, preventTextTransfer } from './ime-field';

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

it('只给还没打出的部分提示，不可靠的拼音不猜音节', () => {
  const word = { hanzi: '你好', pinyin: 'ni hao' };
  expect(imeWordHint(word, 0)).toMatchObject({ next: '你', pinyin: 'nihao' });
  expect(imeWordHint(word, 1)).toMatchObject({
    next: '好',
    remaining: '好',
    pinyin: 'hao',
    correction: '「你」已经打对了，现在选「好」',
  });
  expect(imeWordHint({ hanzi: '图书馆', pinyin: 'tu shu guan' }, 1)).toMatchObject({
    next: '书',
    remaining: '书馆',
    pinyin: 'shuguan',
  });
  expect(imeWordHint({ hanzi: '图书馆', pinyin: 'tushuguan' }, 1)).toMatchObject({
    next: '书',
    pinyin: '',
  });
  expect(imeWordHint({ hanzi: '。', pinyin: '' }, 0)).toMatchObject({ next: '。', pinyin: '' });
  expect(imeWordHint(word, 2)).toBeUndefined();
});

it('组合状态下按 Esc、空格和数字留给候选，结束后 Esc 按阶段返回或暂停', () => {
  const key = {
    key: 'Escape',
    keyCode: 27,
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    defaultPrevented: false,
    repeat: false,
    isComposing: false,
  };
  expect(imeLessonCommand(key, 'ready', false)).toBe('back');
  expect(imeLessonCommand(key, 'run', false)).toBe('pause');
  expect(imeLessonCommand(key, 'paused', false)).toBeUndefined();
  expect(imeLessonCommand({ ...key, key: 'Enter' }, 'ready', false)).toBe('start');
  expect(imeLessonCommand({ ...key, key: ' ' }, 'paused', false)).toBe('start');
  for (const k of ['Escape', ' ', '1', 'Enter']) {
    expect(imeLessonCommand({ ...key, key: k }, 'run', true)).toBeUndefined();
    for (const patch of [
      { defaultPrevented: true },
      { isComposing: true },
      { keyCode: 229 },
      { altKey: true },
      { metaKey: true },
      { ctrlKey: true },
      { repeat: true },
    ]) {
      expect(
        imeLessonCommand({ ...key, key: k, ...patch }, k === 'Escape' ? 'run' : 'ready', false),
      ).toBeUndefined();
    }
  }
});
