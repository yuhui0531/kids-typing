// 按键音效（Web Audio）。iOS 要求在用户点击时 resume 并播一段静音。

let ctx: AudioContext | undefined;
let enabled = true;

/** 在点击事件里调用 */
export function unlockAudio(): void {
  try {
    ctx ??= new AudioContext();
    void ctx.resume();
    const src = ctx.createBufferSource();
    src.buffer = ctx.createBuffer(1, 1, 22050);
    src.connect(ctx.destination);
    src.start();
  } catch {
    // 没有 Web Audio 就静音
  }
}

export function setSound(on: boolean): void {
  enabled = on;
}

export function beep(kind: 'ok' | 'bad' | 'pop'): void {
  if (!enabled || !ctx || ctx.state !== 'running') return;
  const t = ctx.currentTime;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = kind === 'bad' ? 'square' : 'triangle';
  o.frequency.value = kind === 'bad' ? 180 : kind === 'pop' ? 880 : 660 + Math.random() * 80;
  const len = kind === 'bad' ? 0.16 : 0.09;
  g.gain.setValueAtTime(kind === 'bad' ? 0.07 : 0.12, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + len);
  o.connect(g).connect(ctx.destination);
  o.start(t);
  o.stop(t + len + 0.05);
}
