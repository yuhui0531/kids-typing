// 练习状态机："按错就停"。输入是已经过 input 层过滤的按键（event.key + 时间戳）。

import { accuracy, cpm, median, wpm } from './scoring';

export type PressResult =
  | { type: 'correct'; index: number; combo: number; done: boolean }
  | { type: 'wrong'; index: number; expected: string; pressed: string; firstMiss: boolean }
  | { type: 'backspaceHint' } // 第一次按 Backspace：提示"不用删，直接按对的键"
  | { type: 'ignored' };

/** 每个目标字符一次观测，供 keyStats（EMA）更新 */
export interface KeyObservation {
  key: string;
  err: boolean;
  /** 从轮到这个字符到按对它的毫秒数；第一个字符没有 */
  ms?: number;
  confusions: string[];
}

export interface SessionSummary {
  targetChars: number;
  firstTryCorrect: number;
  extraErrors: number;
  correctChars: number;
  complete: boolean;
  activeMs: number;
  accuracy: number;
  cpm: number;
  wpm: number;
  maxCombo: number;
  medianMs?: number;
  perKey: Record<string, { n: number; err: number; medianMs?: number }>;
  observations: KeyObservation[];
}

const IGNORED_KEYS = new Set(['Shift', 'CapsLock', 'Control', 'Alt', 'Meta']);

export class Session {
  readonly target: string;
  cursor = 0;
  combo = 0;
  maxCombo = 0;
  extraErrors = 0;
  /** 当前字符已按错次数（供 mastery 判断提示） */
  wrongsOnCurrent = 0;
  private firstTryCorrect = 0;
  private backspaceHinted = false;
  private startedAt?: number;
  private pausedAt?: number;
  private pausedMs = 0;
  private finishedAt?: number;
  private currentSince?: number;
  private missed = false;
  private confusions: string[] = [];
  readonly observations: KeyObservation[] = [];

  constructor(target: string) {
    if (target.length === 0) throw new Error('empty target');
    this.target = target;
  }

  get done(): boolean {
    return this.cursor >= this.target.length;
  }

  /** 已经完成的字符中，第一次就按对的比例。当前未完成的字符不参与。 */
  get liveAccuracy(): number | null {
    return this.cursor ? accuracy(this.firstTryCorrect, this.cursor) : null;
  }

  get expected(): string | undefined {
    return this.target[this.cursor];
  }

  get paused(): boolean {
    return this.pausedAt !== undefined;
  }

  /** 当前字符已经等了多久（暂停时间不计） */
  waitingMs(now: number): number {
    return this.currentSince === undefined ? 0 : this.activeAt(now) - this.currentSince;
  }

  press(key: string, now: number): PressResult {
    if (this.done || this.paused || IGNORED_KEYS.has(key)) return { type: 'ignored' };
    if (key === 'Backspace') {
      if (this.backspaceHinted) return { type: 'ignored' };
      this.backspaceHinted = true;
      return { type: 'backspaceHint' };
    }
    // 从第一次有效按键开始计时
    if (this.startedAt === undefined) {
      this.startedAt = now;
      this.currentSince = 0;
    }
    const t = this.activeAt(now);
    const index = this.cursor;
    const expected = this.target[index]!;

    if (key !== expected) {
      const firstMiss = !this.missed;
      if (firstMiss) this.missed = true;
      else this.extraErrors++;
      this.confusions.push(key);
      this.wrongsOnCurrent++;
      this.combo = 0;
      return { type: 'wrong', index, expected, pressed: key, firstMiss };
    }

    if (!this.missed) this.firstTryCorrect++;
    this.observations.push({
      key: expected,
      err: this.missed,
      ms: index === 0 ? undefined : t - this.currentSince!,
      confusions: this.confusions,
    });
    this.missed = false;
    this.confusions = [];
    this.wrongsOnCurrent = 0;
    this.currentSince = t;
    this.cursor++;
    this.combo++;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    if (this.done) this.finishedAt = now;
    return { type: 'correct', index, combo: this.combo, done: this.done };
  }

  pause(now: number): void {
    // 还没开始计时就不用暂停
    if (!this.paused && !this.done && this.startedAt !== undefined) this.pausedAt = now;
  }

  resume(now: number): void {
    if (this.pausedAt === undefined) return;
    this.pausedMs += now - this.pausedAt;
    this.pausedAt = undefined;
  }

  /** 从第一次按键起的有效毫秒数，扣除暂停 */
  activeMs(now: number): number {
    return this.activeAt(this.finishedAt ?? now);
  }

  private activeAt(now: number): number {
    if (this.startedAt === undefined) return 0;
    const end = this.pausedAt ?? now;
    return Math.max(0, end - this.startedAt - this.pausedMs);
  }

  summary(now: number): SessionSummary {
    const activeMs = this.activeMs(now);
    const perKeyMs: Record<string, number[]> = {};
    const perKey: SessionSummary['perKey'] = {};
    for (const o of this.observations) {
      const p = (perKey[o.key] ??= { n: 0, err: 0 });
      p.n++;
      if (o.err) p.err++;
      if (o.ms !== undefined) (perKeyMs[o.key] ??= []).push(o.ms);
    }
    for (const k in perKey) perKey[k]!.medianMs = median(perKeyMs[k] ?? []);
    const allMs = this.observations.flatMap((o) => (o.ms === undefined ? [] : [o.ms]));
    return {
      targetChars: this.target.length,
      firstTryCorrect: this.firstTryCorrect,
      extraErrors: this.extraErrors,
      correctChars: this.cursor,
      complete: this.done,
      activeMs,
      accuracy: accuracy(this.firstTryCorrect, this.target.length),
      cpm: cpm(this.cursor, activeMs),
      wpm: wpm(this.cursor, activeMs),
      maxCombo: this.maxCombo,
      medianMs: median(allMs),
      perKey,
      observations: this.observations,
    };
  }
}
