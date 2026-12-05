// 练习状态机："按错就停"。输入是已经过 input 层过滤的按键（event.key + 时间戳）。

import type { Posture } from './posture';
import { accuracy, cpm, median, wpm } from './scoring';
import {
  BOUNTY_BONUS,
  ComboTracker,
  earnedBounties,
  type BountyRange,
  type ComboEvent,
  type ScoreBreakdown,
  type ScoreVersion,
} from './combo';

export type PressResult =
  | ({ type: 'correct'; index: number; done: boolean } & ComboEvent)
  | ({
      type: 'wrong';
      index: number;
      expected: string;
      pressed: string;
      firstMiss: boolean;
    } & ComboEvent)
  | { type: 'backspaceHint' } // 第一次按 Backspace：提示"不用删，直接按对的键"
  | { type: 'ignored' };

/** 每个目标字符一次观测，供 keyStats（EMA）更新 */
export interface KeyObservation {
  key: string;
  err: boolean;
  /** 从轮到这个字符到按对它的毫秒数；第一个字符没有 */
  ms?: number;
  confusions: string[];
  /** 中文课词尾，用来重放整词的等待、失误和倍率。 */
  wordEnd?: true;
}

export interface SessionOptions {
  unit?: number;
  /** 中文词在目标字符串中的各段长度（UTF-16）。 */
  ime?: readonly number[];
  bounty?: readonly BountyRange[];
  bountySeed?: number;
  bountyWeak?: readonly string[];
  scored?: boolean;
  scoreVer?: ScoreVersion;
}

export interface SessionSummary {
  targetChars: number;
  firstTryCorrect: number;
  extraErrors: number;
  correctChars: number;
  complete: boolean;
  activeMs: number;
  /** 首次按键到首字订正的有效用时；首字一次按对时为零，可省略。 */
  firstMs?: number;
  accuracy: number;
  cpm: number;
  wpm: number;
  maxCombo: number;
  medianMs?: number;
  perKey: Record<string, { n: number; err: number; medianMs?: number }>;
  observations: KeyObservation[];
  score?: number;
  posture?: Posture;
  breakdown?: ScoreBreakdown;
  bounty?: readonly BountyRange[];
  bountySeed?: number;
  bountyWeak?: readonly string[];
}

const IGNORED_KEYS = new Set(['Shift', 'CapsLock', 'Control', 'Alt', 'Meta']);

export class Session {
  readonly target: string;
  cursor = 0;
  private readonly tracker: ComboTracker;
  private readonly wordEnds = new Set<number>();
  extraErrors = 0;
  /** 当前字符已按错次数（供 mastery 判断提示） */
  wrongsOnCurrent = 0;
  private firstTryCorrect = 0;
  private backspaceHinted = false;
  private startedAt?: number;
  private pausedAt?: number;
  private pausedMs = 0;
  private finishedAt?: number;
  private firstMs = 0;
  private currentSince?: number;
  private firstHintSince?: number;
  private missed = false;
  private confusions: string[] = [];
  readonly observations: KeyObservation[] = [];
  readonly earnedBountyStarts = new Set<number>();

  constructor(
    target: string,
    private readonly options: SessionOptions = {},
  ) {
    if (target.length === 0) throw new Error('empty target');
    this.target = target;
    this.tracker = new ComboTracker(options.unit, options.ime !== undefined, options.scoreVer);
    let end = 0;
    for (const length of options.ime ?? []) {
      if (!Number.isInteger(length) || length <= 0) throw new Error('invalid IME word length');
      end += length;
      this.wordEnds.add(end);
    }
    if (options.ime && end !== target.length) throw new Error('IME words must cover the target');
  }

  get combo(): number {
    return this.tracker.combo;
  }

  get maxCombo(): number {
    return this.tracker.maxCombo;
  }

  /** 引导课不显示实时分数。 */
  get liveScore(): number | undefined {
    return this.options.scored === false
      ? undefined
      : this.tracker.liveScore(this.earnedBountyStarts.size * BOUNTY_BONUS);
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

  /** 开始等待首键提示，计分计时仍从第一次有效按键开始。 */
  beginWaiting(now: number): void {
    this.firstHintSince ??= now;
  }

  /** 当前字符已经等了多久（暂停时间不计） */
  waitingMs(now: number): number {
    if (this.currentSince !== undefined) return this.activeAt(now) - this.currentSince;
    return this.firstHintSince === undefined
      ? 0
      : Math.max(0, (this.pausedAt ?? now) - this.firstHintSince - this.pausedMs);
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
      this.pausedMs = 0;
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
      return {
        type: 'wrong',
        index,
        expected,
        pressed: key,
        firstMiss,
        ...this.visibleEvent(this.tracker.miss(firstMiss)),
      };
    }

    if (!this.missed) this.firstTryCorrect++;
    if (index === 0) this.firstMs = t;
    const observation: KeyObservation = {
      key: expected,
      err: this.missed,
      ms: index === 0 ? undefined : t - this.currentSince!,
      confusions: this.confusions,
      ...(this.wordEnds.has(index + 1) && { wordEnd: true }),
    };
    this.observations.push(observation);
    this.missed = false;
    this.confusions = [];
    this.wrongsOnCurrent = 0;
    this.currentSince = t;
    this.cursor++;
    // 离开赏金词的一刻就结算，和服务端重放共用达成条件。
    const bounty = this.options.bounty?.find(([, end]) => end === this.cursor);
    if (
      bounty &&
      earnedBounties(this.observations, [bounty], this.options.unit ?? 0, this.options.scoreVer)
        .length
    )
      this.earnedBountyStarts.add(bounty[0]);
    const event = this.visibleEvent(this.tracker.correct(observation));
    if (this.done) this.finishedAt = now;
    return { type: 'correct', index, done: this.done, ...event };
  }

  /** 引导课保留连击统计，隐藏游戏化事件。 */
  private visibleEvent(event: ComboEvent): ComboEvent {
    if (this.options.scored !== false) return event;
    delete event.milestone;
    return {
      ...event,
      charScore: 0,
      milestoneBonus: 0,
      shieldChange: 0,
      timedOut: false,
      broken: false,
    };
  }

  pause(now: number): void {
    if (
      !this.paused &&
      !this.done &&
      (this.startedAt !== undefined || this.firstHintSince !== undefined)
    )
      this.pausedAt = now;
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
    const acc = accuracy(this.firstTryCorrect, this.target.length);
    const { bounty, bountySeed, bountyWeak, scored = true } = this.options;
    const breakdown =
      this.done && scored ? this.tracker.finish(this.observations, bounty) : undefined;
    return {
      targetChars: this.target.length,
      firstTryCorrect: this.firstTryCorrect,
      extraErrors: this.extraErrors,
      correctChars: this.cursor,
      complete: this.done,
      activeMs,
      ...(this.firstMs > 0 && { firstMs: this.firstMs }),
      accuracy: acc,
      cpm: cpm(this.cursor, activeMs),
      wpm: wpm(this.cursor, activeMs),
      maxCombo: this.maxCombo,
      medianMs: median(allMs),
      perKey,
      observations: this.observations,
      ...(breakdown && { score: breakdown.total, breakdown }),
      ...(bounty?.length && { bounty, bountySeed, bountyWeak }),
    };
  }
}
