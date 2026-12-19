// 按键音效（Web Audio）。iOS 要求在用户点击时 resume 并播一段静音。by AI.Coding
import type { PremiumSoundTone } from '../engine/keyboard-sounds';

let ctx: AudioContext | undefined;
let enabled = true;
let nextNote = 0;
let nextChord = 0;
let previewSequence = 0;

// C5、D5、E5、G5、A5、C6；每 5 连升一档，封顶。
const PENTATONIC = [523.25, 587.33, 659.25, 783.99, 880, 1046.5];

/** 在点击事件里调用 */
export function unlockAudio(): void {
  try {
    ctx ??= new AudioContext();
    void ctx.resume().catch(() => undefined);
    const src = ctx.createBufferSource();
    src.buffer = ctx.createBuffer(1, 1, 22050);
    src.connect(ctx.destination);
    src.start();
  } catch {
    // 没有 Web Audio 就静音
  }
}

/** 乐队与页面提示共用已经解锁的音频设备。 */
export function audioContext() {
  return ctx;
}

export function setSound(on: boolean): void {
  if (!on) previewSequence++;
  enabled = on;
}

// 缓存的是合成短样本，具体音色由当前键盘传入。
const switches = new Map<number, AudioBuffer>();
const textures = {
  4: { seconds: 0.1, pitch: 258, bend: -20, decay: 82, partial: 2.7, noise: 0.62 },
  5: { seconds: 0.14, pitch: 690, bend: -420, decay: 52, partial: 1.9, noise: 0.12 },
  6: { seconds: 0.15, pitch: 830, bend: 0, decay: 51, partial: 2.36, noise: 0.42 },
  7: { seconds: 0.18, pitch: 148, bend: -48, decay: 39, partial: 1.48, noise: 0.31 },
  8: { seconds: 0.21, pitch: 1320, bend: 0, decay: 33, partial: 2.13, noise: 0.09 },
} satisfies Record<PremiumSoundTone, Record<string, number>>;

/** 用独立的频率、音高变化和包络合成不同材质的击键声。 */
function texturedBuffer(audio: AudioContext, texture: (typeof textures)[PremiumSoundTone]) {
  const buffer = audio.createBuffer(
    1,
    Math.ceil(audio.sampleRate * texture.seconds),
    audio.sampleRate,
  );
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) {
    const t = i / audio.sampleRate;
    const phase = 2 * Math.PI * t * (texture.pitch + (texture.bend * t) / (2 * texture.seconds));
    const body = Math.sin(phase) * Math.exp(-texture.decay * t);
    const ring = Math.sin(texture.partial * phase) * Math.exp(-1.32 * texture.decay * t);
    const tap = (2 * Math.random() - 1) * texture.noise * Math.exp(-270 * t);
    const edge = Math.min(1, t / 0.002, (texture.seconds - t) / 0.008);
    samples[i] = 0.098 * edge * (body + 0.46 * ring + tap);
  }
  return buffer;
}

/** 模拟触底的低频振动、外壳的高频瞬态和青轴的第二段咔嗒声。 */
function switchBuffer(audio: AudioContext, tone: number) {
  const cached = switches.get(tone);
  if (cached) return cached;
  if (Object.hasOwn(textures, tone)) {
    const sample = texturedBuffer(audio, textures[tone as PremiumSoundTone]);
    switches.set(tone, sample);
    return sample;
  }
  const buffer = audio.createBuffer(1, Math.ceil(audio.sampleRate * 0.09), audio.sampleRate);
  const samples = buffer.getChannelData(0);
  const clicky = tone === 2;
  const soft = tone === 3;
  const pitch = clicky ? 670 : soft ? 285 : 425;
  for (let i = 0; i < samples.length; i++) {
    const t = i / audio.sampleRate;
    const impact = Math.sin(2 * Math.PI * pitch * t) * Math.exp(-90 * t);
    const shell = Math.sin(2 * Math.PI * pitch * 2.17 * t) * Math.exp(-175 * t);
    const noise = 2 * Math.random() - 1;
    const click = clicky && t >= 0.012 ? noise * Math.exp(-290 * (t - 0.012)) : 0;
    samples[i] =
      (soft ? 0.052 : 0.09) * (impact + 0.32 * shell + 0.5 * noise * Math.exp(-200 * t) + click);
  }
  switches.set(tone, buffer);
  return buffer;
}

/** 只响应练习页确认的按键。没有音效设备、关闭声音、原音模式均不播放。 */
export function playSwitch(tone: number | undefined, code: string): void {
  // 设备暂停时不排队，避免恢复页面后集中播放旧按键。
  if (
    !enabled ||
    ctx?.state !== 'running' ||
    tone === undefined ||
    (!Object.hasOwn(textures, tone) && tone !== 1 && tone !== 2 && tone !== 3)
  )
    return;
  const source = ctx.createBufferSource();
  source.buffer = switchBuffer(ctx, tone);
  source.playbackRate.value = code === 'Space' ? 0.7 : 1;
  source.connect(ctx.destination);
  source.start();
}

/** 只在点击试装间的音效选项时试听，沿用同一个声音开关。 */
export function previewSwitch(tone: number): void {
  if (!enabled) return;
  unlockAudio();
  const sequence = ++previewSequence;
  const play = () => {
    if (!enabled || previewSequence !== sequence) return;
    if (tone === 0) beep('ok');
    else playSwitch(tone, 'KeyF');
  };
  // 首次打开设备时等恢复完成，快速连续点选时只播最后一款。
  if (ctx?.state === 'running') play();
  else
    void ctx
      ?.resume()
      .then(play)
      .catch(() => undefined);
}

/** 音符共用一个短包络；和弦分摊音量并单独限频，快打也不会叠出尖峰。 */
export function beep(kind: 'ok' | 'bad' | 'pop', combo = 0, mechanical = false): void {
  if (!enabled || !ctx || ctx.state !== 'running') return;
  const t = ctx.currentTime;
  const chord = kind === 'ok' && combo >= 25 && combo % 5 === 0;
  // 机械轴替代普通正确音，连击和弦、纠错提示仍是独立反馈。
  if (mechanical && kind === 'ok' && !chord) return;
  if (chord ? t < nextChord : t < nextNote) return;
  nextNote = t + 0.045;
  if (chord) nextChord = t + 0.09;

  const root =
    kind === 'bad'
      ? 180
      : kind === 'pop'
        ? 880
        : combo >= 10
          ? PENTATONIC[Math.min(5, Math.floor((combo - 10) / 5))]!
          : 440;
  const intervals = chord ? (combo >= 50 ? [0, 4, 7, 12] : [0, 4, 7]) : [0];
  const g = ctx.createGain();
  const len = chord ? 0.12 : 0.075;
  const peak = (kind === 'bad' ? 0.055 : 0.1) / intervals.length;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(peak, t + 0.006);
  g.gain.exponentialRampToValueAtTime(0.001, t + len - 0.008);
  g.gain.linearRampToValueAtTime(0, t + len);
  g.connect(ctx.destination);
  for (const semitones of intervals) {
    const o = ctx.createOscillator();
    o.type = kind === 'bad' ? 'sine' : 'triangle';
    o.frequency.value = root * 2 ** (semitones / 12);
    if (semitones === 0) o.onended = () => g.disconnect();
    o.connect(g);
    o.start(t);
    o.stop(t + len);
  }
}
