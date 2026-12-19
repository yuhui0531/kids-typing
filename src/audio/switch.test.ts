// 验证轴音的独立选择、缓存、限幅和静音，不依赖扬声器。by AI.Coding
import { afterEach, expect, it, vi } from 'vitest';
import { playSwitch, previewSwitch, setSound, unlockAudio } from './sound';

afterEach(() => {
  setSound(true);
  vi.unstubAllGlobals();
});

it('轴音按档案传入，静音时连试听也不解锁设备，空格使用相同音色的低音版本', () => {
  const clips: { samples: Float32Array; speed: number }[] = [];
  const resume = vi.fn(async () => undefined);
  const audio = {
    sampleRate: 44100,
    state: 'running',
    resume,
    createBuffer: (_channels: number, length: number) => {
      const samples = new Float32Array(length);
      return { getChannelData: () => samples };
    },
    createBufferSource: () => ({
      buffer: null as AudioBuffer | null,
      connect: vi.fn(),
      playbackRate: { value: 1 },
      start() {
        const samples = this.buffer!.getChannelData(0);
        if (samples.length > 1) clips.push({ samples, speed: this.playbackRate.value });
      },
    }),
  };
  vi.stubGlobal('AudioContext', function () {
    return audio;
  });
  setSound(false);
  previewSwitch(1);
  expect(resume).not.toHaveBeenCalled();
  setSound(true);
  unlockAudio();
  for (const tone of [0, undefined, -1, 9, 1.5]) playSwitch(tone, 'KeyF');
  expect(clips).toHaveLength(0);
  for (const tone of [1, 2, 3, 4, 5, 6, 7, 8]) previewSwitch(tone);
  expect(clips).toHaveLength(8);
  for (const { samples } of clips) {
    expect(Math.max(...samples.map(Math.abs))).toBeGreaterThan(0.02);
    expect(Math.max(...samples.map(Math.abs))).toBeLessThan(0.25);
    expect(Math.abs(samples.at(-1)!)).toBeLessThan(0.001);
  }
  expect(clips[1]!.samples).not.toEqual(clips[0]!.samples);
  expect(clips[2]!.samples).not.toEqual(clips[0]!.samples);
  expect(new Set(clips.slice(3).map(({ samples }) => samples.length)).size).toBe(5);
  playSwitch(8, 'Space');
  expect(clips[8]!.samples).toBe(clips[7]!.samples);
  expect(clips[8]!.speed).toBeLessThan(clips[7]!.speed);
  audio.state = 'suspended';
  playSwitch(3, 'KeyJ');
  audio.state = 'running';
  setSound(false);
  playSwitch(2, 'KeyJ');
  previewSwitch(8);
  expect(clips).toHaveLength(9);
});
