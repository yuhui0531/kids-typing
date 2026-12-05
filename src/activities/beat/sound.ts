// Web Audio 合成贝壳铃、珊瑚木琴、鲸鱼贝斯和领拍。by AI.Coding
import type { Tone } from './content';

const NOTES = [392, 440, 523.25, 587.33, 659.25, 587.33, 523.25, 440];

/** 在真实按键或点击里打开音频，静音和暂停时立即清掉余音。 */
export class BandSound {
  private context?: AudioContext;
  private voices = new Set<OscillatorNode>();

  /** Safari 和移动浏览器需要手势，无法合成时继续用灯光。 */
  unlock() {
    try {
      this.context ??= new AudioContext();
      if (this.context.state !== 'running') void this.context.resume().catch(() => undefined);
    } catch {
      // 没有 Web Audio 就只用视觉领拍。
    }
  }

  /** 每种乐器有自己的波形、音区和短包络。 */
  play(tone: Tone | 'click', index = 0) {
    const context = this.context;
    if (context?.state !== 'running') return;
    const root = NOTES[index % NOTES.length]!;
    const now = context.currentTime;
    const osc = context.createOscillator();
    const gain = context.createGain();
    const click = tone === 'click';
    const duration = click ? 0.055 : tone === 'bell' ? 0.26 : 0.17;
    osc.type = tone === 'wood' ? 'triangle' : tone === 'bass' ? 'triangle' : 'sine';
    osc.frequency.value = click
      ? 320
      : tone === 'bass'
        ? root / 4
        : tone === 'bell'
          ? root * 2
          : root;
    if (tone === 'wood') osc.frequency.exponentialRampToValueAtTime(root * 0.86, now + 0.03);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(click ? 0.11 : 0.085, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain).connect(context.destination);
    this.voices.add(osc);
    osc.onended = () => {
      this.voices.delete(osc);
      gain.disconnect();
    };
    osc.start(now);
    osc.stop(now + duration);
  }

  /** 休息或退出时不继续领拍。 */
  stop() {
    for (const voice of this.voices) voice.stop();
    this.voices.clear();
  }

  /** 退出乐队后释放本页音频设备。 */
  dispose() {
    this.stop();
    if (this.context) void this.context.close().catch(() => undefined);
  }
}
