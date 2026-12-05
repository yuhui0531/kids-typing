import { expect, it } from 'vitest';
import { lessonPausePhase, lessonResumePhase, StartChord } from './lesson-phase';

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

it('暗号从两键同时按下开始计时，早松归零，满时等两键全部松开', () => {
  const chord = new StartChord();
  chord.down('KeyF', 0);
  chord.advance(800);
  expect(chord.armed).toBe(false);
  chord.down('KeyJ', 900);
  expect(chord.up('KeyF', 1499)).toBe(false);
  expect(chord.since).toBeUndefined();
  chord.down('KeyF', 1600);
  chord.down('KeyF', 2100);
  chord.advance(2200);
  expect(chord.armed).toBe(true);
  expect(chord.up('KeyJ', 2201)).toBe(false);
  expect(chord.up('KeyF', 2202)).toBe(true);
  expect(chord.armed).toBe(false);
});

it('按住期间失焦需重新开始，热身及开局前的输入法提示返回原阶段', () => {
  const chord = new StartChord();
  chord.down('KeyJ', 50);
  chord.down('KeyF', 100);
  chord.advance(700);
  chord.reset();
  expect(chord.up('KeyF', 800)).toBe(false);
  expect(chord.up('KeyJ', 801)).toBe(false);
  expect(lessonPausePhase('warmup', 'paused')).toBe('warmup');
  expect(lessonPausePhase('warmup', 'ime')).toBe('ime');
  expect(lessonResumePhase(false, 'warmup')).toBe('warmup');
  expect(lessonResumePhase(true, 'warmup')).toBe('run');
});

it('计时回调延迟时松键也能正确确认已到 600ms', () => {
  const chord = new StartChord();
  chord.down('KeyJ', 100);
  chord.down('KeyF', 200);
  expect(chord.up('KeyJ', 800)).toBe(false);
  expect(chord.armed).toBe(true);
  chord.down('KeyJ', 850);
  expect(chord.up('KeyF', 900)).toBe(false);
  expect(chord.up('KeyJ', 910)).toBe(true);
});
