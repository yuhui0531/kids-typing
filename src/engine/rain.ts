// 雨类共享模拟，固定步长使键盘观测在客户端和服务端一致。by AI.Coding
import { GAMES, RAIN_COMBO_BONUS, seeded, type GameMode, type RainItem } from '../content/games';

import { limitedJson } from './bounded-json';

export const RAIN_STEP = 20;
export const RAIN_LIMIT = 180_000;
export const RAIN_LIVES = 5;
export const RAIN_HEIGHT = 500;
export type RainKey = [at: number, key: string];
export interface RainEvidence {
  v: 1;
  seed: number;
  keys: string[];
  events: RainKey[];
}

export interface RainDrop {
  id: number;
  item: RainItem;
  x: number;
  y: number;
  typed: number;
}

export class RainRun {
  drops: RainDrop[] = [];
  lockId?: number;
  elapsed = 0;
  score = 0;
  correctChars = 0;
  cleared = 0;
  combo = 0;
  maxCombo = 0;
  missed = 0;
  private nextId = 0;
  private nextSpawn = RAIN_STEP;
  private rng: ReturnType<typeof seeded>;

  /** 固定学键快照，布局宽高由显示层按比例投影。 */
  constructor(
    readonly mode: GameMode,
    readonly keys: readonly string[],
    seed: number,
  ) {
    this.rng = seeded(seed);
  }

  get level() {
    return Math.floor(this.cleared / this.mode.perLevel) + 1;
  }
  get ended() {
    return this.missed >= RAIN_LIVES || this.elapsed >= RAIN_LIMIT;
  }

  /** 错键断连；入门关只有落地扣心。 */
  private lose(miss: boolean) {
    if (miss || this.level > 2) this.missed = Math.min(RAIN_LIVES, this.missed + 1);
    this.combo = 0;
  }

  /** 以固定步长推进到指定活跃时间。 */
  advance(to: number) {
    while (!this.ended && this.elapsed + RAIN_STEP <= to) {
      this.elapsed += RAIN_STEP;
      if (this.elapsed >= this.nextSpawn) {
        const item = this.mode.next(this.level, this.keys, this.rng);
        const pad = Math.min(30, 6 + item.show.length * 3);
        this.drops.push({
          id: this.nextId++,
          item,
          x: pad + this.rng() * (100 - 2 * pad),
          y: -70,
          typed: 0,
        });
        this.nextSpawn = this.elapsed + this.mode.spawnEvery(this.level);
      }
      const dy = (this.mode.speed(this.level) * RAIN_STEP) / 1000;
      for (const drop of this.drops) drop.y += dy;
      this.drops = this.drops.filter((drop) => {
        if (drop.y <= RAIN_HEIGHT - 50) return true;
        if (drop.id === this.lockId) this.lockId = undefined;
        this.lose(true);
        return false;
      });
    }
  }

  /** 锁定整词，未锁定则优先接住最靠近地面的目标。 */
  press(key: string) {
    if (this.ended) return 'ended';
    const locked = this.drops.find((drop) => drop.id === this.lockId);
    const drop = locked ?? this.drops.find((d) => d.item.answer[0] === key);
    if (!drop || drop.item.answer[drop.typed] !== key) {
      this.lose(false);
      return 'wrong';
    }
    // 分数包含连击奖励，灯塔用实际打对的字符。
    this.correctChars++;
    if (++drop.typed < drop.item.answer.length) {
      this.lockId = drop.id;
      return 'part';
    }
    this.drops = this.drops.filter((d) => d !== drop);
    this.lockId = undefined;
    this.cleared++;
    this.maxCombo = Math.max(++this.combo, this.maxCombo);
    this.score += 1 + (RAIN_COMBO_BONUS[this.combo] ?? 0);
    return 'hit';
  }
}

/** 旧游戏记录沿用原校验；有 v1 证据的新成绩才可发币。 */
export function verifyRain(
  modeId: string,
  evidence: unknown,
  durationMs: number,
  learned: readonly string[],
) {
  const mode = GAMES.find((g) => g.id === modeId);
  if (!mode || !evidence || typeof evidence !== 'object' || Array.isArray(evidence)) return null;
  const { v, seed, keys, events } = evidence as RainEvidence;
  if (
    v !== 1 ||
    !Number.isInteger(seed) ||
    seed < 0 ||
    seed > 0xffffffff ||
    !Number.isInteger(durationMs) ||
    durationMs < 0 ||
    durationMs > RAIN_LIMIT ||
    durationMs % RAIN_STEP ||
    !Array.isArray(keys) ||
    keys.length < 2 ||
    keys.length > 100 ||
    new Set(keys).size !== keys.length ||
    !keys.every((key) => learned.includes(key)) ||
    !Array.isArray(events) ||
    events.length > 1500
  )
    return null;
  if (!keys.some((key) => /^[a-z]$/.test(key))) return null;
  if (modeId === 'words' && !mode.next(1, keys, () => 0).answer) return null;
  const run = new RainRun(mode, keys, seed);
  const clean: RainEvidence = { v, seed, keys: [...keys], events: [] };
  let last = -RAIN_STEP;
  for (const event of events) {
    if (!Array.isArray(event) || event.length !== 2) return null;
    const [at, key] = event;
    if (
      !Number.isInteger(at) ||
      at % RAIN_STEP ||
      at < last + RAIN_STEP ||
      at > durationMs ||
      typeof key !== 'string' ||
      !/^[!-~]$/.test(key)
    )
      return null;
    run.advance(at);
    if (run.ended) return null;
    run.press(key);
    last = at;
    clean.events.push([at, key]);
  }
  run.advance(durationMs);
  return run.elapsed === durationMs && limitedJson(clean, 24 * 1024)
    ? { run, evidence: clean }
    : null;
}

/** 草稿和单测可以直接读取重放后的模拟状态。 */
export function replayRain(
  modeId: string,
  evidence: unknown,
  durationMs: number,
  learned: readonly string[],
) {
  return verifyRain(modeId, evidence, durationMs, learned)?.run ?? null;
}
