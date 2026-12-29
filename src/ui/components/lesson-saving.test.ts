import { render } from 'svelte/server';
import { expect, it } from 'vitest';
import LessonSaving from './LessonSaving.svelte';

const initial = (finishing: boolean, saveError = '', leaveAfterSave = false) =>
  render(LessonSaving, {
    props: { finishing, saveError, leaveAfterSave, onBack() {}, onRetry() {} },
  }).body;

it('末键写入初始帧不盖住回弹，退出与护眼保存仍立即显示', () => {
  expect(initial(true)).not.toContain('veil');
  expect(initial(false)).toContain('正在保存到本机');
  expect(initial(false, '', true)).toContain('保存完成后将返回地图');
});

it('写入失败立即显示重新保存和回地图，不能把失败当作正在保存', () => {
  const error = initial(false, '成绩还没有保存，请再试一次。');
  expect(error).toContain('role="alert"');
  expect(error).toContain('重新保存');
  expect(error).toContain('先回地图');
  expect(error).not.toContain('正在保存到本机');
});
