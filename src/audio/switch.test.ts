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
  for (const tone of [0, undefined, -1, 4, 1.5]) playSwitch(tone, 'KeyF');
  expect(clips).toHaveLength(0);
  for (const tone of [1, 2, 3]) previewSwitch(tone);
  expect(clips).toHaveLength(3);
  for (const { samples } of clips) {
    expect(Math.max(...samples.map(Math.abs))).toBeGreaterThan(0.02);
    expect(Math.max(...samples.map(Math.abs))).toBeLessThan(0.25);
    expect(Math.abs(samples.at(-1)!)).toBeLessThan(0.001);
  }
  expect(clips[1]!.samples).not.toEqual(clips[0]!.samples);
  expect(clips[2]!.samples).not.toEqual(clips[0]!.samples);
  playSwitch(1, 'Space');
  expect(clips[3]!.samples).toBe(clips[0]!.samples);
  expect(clips[3]!.speed).toBeLessThan(clips[0]!.speed);
  audio.state = 'suspended';
  playSwitch(3, 'KeyJ');
  audio.state = 'running';
  setSound(false);
  playSwitch(2, 'KeyJ');
  expect(clips).toHaveLength(4);
});
