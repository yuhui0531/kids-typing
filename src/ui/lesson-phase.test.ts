import { expect, it } from 'vitest';
import { lessonPausePhase, lessonResumePhase } from './lesson-phase';

it('准备时失焦不离开准备页，开练后首键前的暂停能继续', () => {
  expect(lessonPausePhase('ready', 'paused')).toBe('ready');
  expect(lessonPausePhase('run', 'paused')).toBe('paused');
  expect(lessonResumePhase(true)).toBe('run');
  expect(lessonResumePhase(false)).toBe('ready');
});

it('输入法和大写提示可互换，结束后不再暂停', () => {
  expect(lessonPausePhase('ime', 'caps')).toBe('caps');
  expect(lessonPausePhase('caps', 'ime')).toBe('ime');
  expect(lessonPausePhase('done', 'caps')).toBe('done');
});
