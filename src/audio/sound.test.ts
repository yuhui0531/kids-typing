// 用 Web Audio 替身记录实际启动的振荡器与频率。by AI.Coding
import { afterEach, expect, it, vi } from 'vitest';
import { beep, setSound, unlockAudio } from './sound';

afterEach(() => vi.unstubAllGlobals());

it('零连击不高于普通连击，五声音阶封顶，和弦限频并尊重静音', () => {
  const notes: number[] = [];
  const connect = vi.fn();
  const audio = {
    currentTime: 0,
    state: 'running',
    resume: vi.fn(),
    createBuffer: vi.fn(),
    createBufferSource: () => ({ connect, start: vi.fn() }),
    createGain: () => ({
      connect,
      gain: {
        setValueAtTime: vi.fn(),
        linearRampToValueAtTime: vi.fn(),
        exponentialRampToValueAtTime: vi.fn(),
      },
    }),
    createOscillator: () => {
      const frequency = { value: 0 };
      return { frequency, connect, start: () => notes.push(frequency.value), stop: vi.fn() };
    },
  };
  vi.stubGlobal('AudioContext', function () {
    return audio;
  });
  unlockAudio();
  beep('ok', 5, true);
  expect(notes).toHaveLength(0);
  for (const [time, combo] of [
    [0, 0],
    [0.05, 9],
    [0.1, 10],
    [0.11, 14],
    [0.2, 15],
    [0.3, 24],
  ]) {
    audio.currentTime = time!;
    beep('ok', combo);
  }
  expect(notes).toEqual([440, 440, 523.25, 587.33, 659.25]);
  audio.currentTime = 0.4;
  beep('ok', 25, true);
  expect(notes.slice(5)).toEqual([783.99, 783.99 * 2 ** (4 / 12), 783.99 * 2 ** (7 / 12)]);
  audio.currentTime = 0.45;
  beep('ok', 30);
  expect(notes).toHaveLength(8);
  audio.currentTime = 0.5;
  beep('ok', 50);
  expect(notes.slice(8)).toHaveLength(4);
  expect(notes.at(-1)).toBe(2093);
  audio.currentTime = 0.6;
  beep('ok', 99);
  expect(notes.at(-1)).toBe(1046.5);
  setSound(false);
  audio.currentTime = 0.7;
  beep('ok', 100);
  expect(notes).toHaveLength(13);
});
