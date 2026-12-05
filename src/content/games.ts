// 游戏（各种"雨"）：按学到的单元逐个解锁，每种玩法在局内按关数变难。纯逻辑，不碰 DOM。

import { materialFor, seeded, type Rng } from './lessons';
import { CN_CHARS, CN_WORDS, EN_DICT } from './words';

export { seeded };

/** 掉下来的一个东西：显示 show（可带小字 sub），要打 answer */
export interface RainItem {
  show: string;
  answer: string;
  sub?: string;
}

export interface GameMode {
  id: string;
  title: string;
  icon: string;
  desc: string;
  /** 打通这节课后解锁 */
  unlockAfter: string;
  /** 每消掉几个升一关 */
  perLevel: number;
  /** 下落速度 px/s */
  speed: (level: number) => number;
  /** 多久掉一个（毫秒） */
  spawnEvery: (level: number) => number;
  next: (level: number, learned: readonly string[], rng: Rng) => RainItem;
}

const pick = <T>(xs: readonly T[], rng: Rng): T => xs[Math.floor(rng() * xs.length)]!;
const int = (lo: number, hi: number, rng: Rng) => lo + Math.floor(rng() * (hi - lo + 1));
const lowers = (learned: readonly string[]) => learned.filter((k) => /^[a-z;,./]$/.test(k));

/** 奖牌：到第 3 / 6 / 10 关 */
export const MEDALS = [
  { level: 3, icon: '🥉' },
  { level: 6, icon: '🥈' },
  { level: 10, icon: '🥇' },
] as const;

/** 各种雨每段连击到达这些里程碑时额外加分。 */
export const RAIN_COMBO_BONUS: Readonly<Partial<Record<number, number>>> = {
  10: 5,
  25: 10,
  50: 20,
};

/** 数学题：第 1–2 关 10 以内加法，3–4 关 20 以内加法，5–6 关加上减法，7 关起两位数加减 */
export function mathItem(level: number, rng: Rng): RainItem {
  const minus = level >= 5 && rng() < 0.5;
  const max = level <= 2 ? 9 : level <= 6 ? 18 : 50;
  const a = int(1, max - 1, rng);
  const b = int(1, max - a, rng);
  return minus
    ? { show: `${a + b}-${b}`, answer: String(a), sub: '= ?' }
    : { show: `${a}+${b}`, answer: String(a + b), sub: '= ?' };
}

export const GAMES: readonly GameMode[] = [
  {
    id: 'letters',
    title: '字母雨',
    icon: '🔤',
    desc: '字母掉下来，按对就消掉',
    unlockAfter: '1-1',
    perLevel: 10,
    speed: (l) => 50 + 20 * (l - 1),
    spawnEvery: (l) => Math.max(400, 1500 - 130 * (l - 1)),
    next: (_, learned, rng) => {
      const ch = pick(lowers(learned), rng);
      return { show: ch.toUpperCase(), answer: ch };
    },
  },
  {
    id: 'words',
    title: '单词雨',
    icon: '🫧',
    desc: '打出整个词；越往后词越长',
    unlockAfter: '2-6',
    perLevel: 6,
    speed: (l) => 45 + 10 * (l - 1),
    spawnEvery: (l) => Math.max(1100, 2600 - 180 * (l - 1)),
    next: (level, learned, rng) => {
      const all = materialFor(learned).filter((w) => !w.includes(' '));
      const maxLen = Math.min(8, level + 2);
      const fit = all.filter((w) => w.length <= maxLen);
      const w = pick(fit.length ? fit : all, rng) ?? '';
      return { show: w, answer: w };
    },
  },
  {
    id: 'caps',
    title: '大小写雨',
    icon: '🅰️',
    desc: '大写字母要按 Shift；越往后大写越多',
    unlockAfter: '4-2',
    perLevel: 10,
    speed: (l) => 45 + 15 * (l - 1),
    spawnEvery: (l) => Math.max(500, 1600 - 120 * (l - 1)),
    next: (level, learned, rng) => {
      const ch = pick(
        lowers(learned).filter((k) => /[a-z]/.test(k)),
        rng,
      );
      const up = rng() < Math.min(0.7, 0.2 + 0.1 * level);
      const c = up ? ch.toUpperCase() : ch;
      return { show: c, answer: c };
    },
  },
  {
    id: 'math',
    title: '算术雨',
    icon: '➕',
    desc: '打出答案；先加法，后面有减法',
    unlockAfter: '5-4',
    perLevel: 8,
    speed: (l) => 40 + 7 * (l - 1),
    spawnEvery: (l) => Math.max(1400, 2800 - 160 * (l - 1)),
    next: (level, _, rng) => mathItem(level, rng),
  },
  {
    id: 'pinyin',
    title: '拼音雨',
    icon: '🀄',
    desc: '看汉字打拼音；后面拼音会藏起来',
    unlockAfter: '8-5',
    perLevel: 6,
    speed: (l) => 40 + 7 * (l - 1),
    spawnEvery: (l) => Math.max(1400, 2800 - 160 * (l - 1)),
    next: (level, _, rng) => {
      // 1–2 关单字带拼音，3–4 关单字不带，5–6 关词语带拼音，7 关起词语不带
      const w = pick(level <= 4 ? CN_CHARS : CN_WORDS, rng);
      const showPy = level <= 2 || (level >= 5 && level <= 6);
      return { show: w.hanzi, answer: w.pinyin.replaceAll(' ', ''), sub: showPy ? w.pinyin : '' };
    },
  },
  {
    id: 'english',
    title: '英语雨',
    icon: '🍎',
    desc: '打英文单词；后面只给中文意思',
    unlockAfter: '9-3',
    perLevel: 6,
    speed: (l) => 40 + 7 * (l - 1),
    spawnEvery: (l) => Math.max(1400, 2800 - 160 * (l - 1)),
    next: (level, _, rng) => {
      // 1–2 关英文 + 中文，3–4 关中文 + 首字母提示，5 关起只给中文
      const [en, zh] = pick(EN_DICT, rng);
      if (level <= 2) return { show: en, answer: en, sub: zh };
      if (level <= 4) return { show: zh, answer: en, sub: en[0] + ' _'.repeat(en.length - 1) };
      return { show: zh, answer: en };
    },
  },
];
