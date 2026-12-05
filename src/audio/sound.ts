// 按键音效（Web Audio）。iOS 要求在用户点击时 resume 并播一段静音。

let ctx: AudioContext | undefined;
let enabled = true;
let nextNote = 0;
let nextChord = 0;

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
  enabled = on;
}

/** 音符共用一个短包络；和弦分摊音量并单独限频，快打也不会叠出尖峰。 */
export function beep(kind: 'ok' | 'bad' | 'pop', combo = 0): void {
  if (!enabled || !ctx || ctx.state !== 'running') return;
  const t = ctx.currentTime;
  const chord = kind === 'ok' && combo >= 25 && combo % 5 === 0;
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
