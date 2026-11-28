// U0–U10 课程定义。U0–U3 的练习文本由素材库按"已学过的键"自动生成，结果固定（不随机）；
// U4 起（大写、数字、标点、句段、拼音、英语）用手写的短句，读起来更自然。
// U8–U10 每次上课从素材库随机出题（gen）；U10 中文课用输入法打汉字，按词给出汉字和拼音。

import { fingerFor, keyFor } from '../engine/fingers';
import type { LessonRef } from '../engine/progress';
import {
  CN_CHARS,
  CN_LONG,
  CN_SENTENCES,
  CN_WORDS,
  EN_ANIMALS,
  EN_COLORS_NUMBERS,
  EN_PHRASES,
  EN_SENTENCES,
  EN_THINGS,
  ENGLISH_WORDS,
  PINYIN_SYLLABLES,
  PINYIN_WORDS,
  PY_NASAL,
  PY_SENTENCES,
  PY_V,
  PY_WORDS,
  PY_ZCS,
  type ImeWord,
} from './words';

export type { ImeWord };

export interface Lesson extends LessonRef {
  title: string;
  /** 本课新键 */
  newKeys: string[];
  /** 学完本课后已学过的全部键（含空格） */
  learned: string[];
  /** 练习文本；引导课 0-1 为空（只看说明） */
  text: string;
  /** 中文课：要用输入法打的词（汉字 + 拼音提示），text 是它们连起来 */
  ime?: ImeWord[];
  /** U8 起：每次上课随机出题；text / ime 只是一份固定样例 */
  gen?: (rng?: Rng) => Generated;
}

export type Rng = () => number;
export interface Generated {
  text: string;
  ime?: ImeWord[];
}

/** 可复现的随机数（样例、校验用） */
export function seeded(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 随机抽素材直到总长够 target，不超过 max；先不重复地抽，抽完一轮再洗牌 */
function fill<T>(
  pool: readonly T[],
  len: (t: T) => number,
  sep: number,
  target: number,
  max: number,
  rng: Rng,
) {
  const out: T[] = [];
  let bag: T[] = [];
  let n = -sep;
  for (let tries = 0; n < target && tries < 300; tries++) {
    if (bag.length === 0) bag = [...pool];
    const item = bag.splice(Math.floor(rng() * bag.length), 1)[0]!;
    const add = sep + len(item);
    if (n + add > max) continue;
    out.push(item);
    n += add;
  }
  return out;
}

/** 键盘课：空格隔开的随机素材 */
const keys =
  (pool: readonly string[]) =>
  (rng: Rng = Math.random): Generated => ({
    text: fill(pool, (w) => w.length, 1, TEXT_TARGET, TEXT_MAX, rng).join(' '),
  });

/** 中文课：随机抽词或句子，总字数约 target */
const cn =
  (pool: readonly ImeWord[][], target: number) =>
  (rng: Rng = Math.random): Generated => {
    const ime = fill(
      pool,
      (s) => s.reduce((n, w) => n + w.hanzi.length, 0),
      0,
      target,
      40,
      rng,
    ).flat();
    return { text: ime.map((w) => w.hanzi).join(''), ime };
  };

/** 地图上每个单元一座岛 */
export const ISLES = [
  { name: '入门岛', sub: '坐姿和手型' },
  { name: '基准键岛', sub: 'ASDF JKL;' },
  { name: '上排岛', sub: 'QWERTYUIOP' },
  { name: '下排岛', sub: 'ZXCVBNM,./' },
  { name: '大写岛', sub: 'Shift + 字母' },
  { name: '数字岛', sub: '1234567890' },
  { name: '标点岛', sub: `? ! ' " - :` },
  { name: '句子岛', sub: '短句和短段落' },
  { name: '拼音岛', sub: '连着打、难拼的音' },
  { name: '英语岛', sub: '单词和句子' },
  { name: '中文岛', sub: '用输入法打汉字' },
] as const;

export const TEXT_MIN = 60;
export const TEXT_MAX = 120;
const TEXT_TARGET = 100;

interface Def {
  id: string;
  title: string;
  newKeys?: string;
  /** 学完后也算学过、但不要求重点练的键（如 4-1 之后全部大写字母） */
  extra?: string;
  /** 手写练习文本 */
  text?: string;
  gen?: Lesson['gen'];
  kind?: Lesson['kind'];
}

const UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

const UNITS: Def[][] = [
  [
    { id: '0-1', title: '坐姿与手型', kind: 'guide' },
    { id: '0-2', title: '认识键盘', kind: 'guide' },
    { id: '0-3', title: '手放好，按空格', kind: 'guide', newKeys: ' ' },
  ],
  [
    { id: '1-1', title: 'F 和 J', newKeys: 'fj' },
    { id: '1-2', title: 'D 和 K', newKeys: 'dk' },
    { id: '1-3', title: 'S 和 L', newKeys: 'sl' },
    { id: '1-4', title: 'A 和 ;', newKeys: 'a;' },
    { id: '1-5', title: 'G 和 H', newKeys: 'gh' },
    { id: '1-6', title: '基准键复习' },
    { id: '1-7', title: '基准键小考', kind: 'quiz' },
  ],
  [
    { id: '2-1', title: 'E 和 I', newKeys: 'ei' },
    { id: '2-2', title: 'R 和 U', newKeys: 'ru' },
    { id: '2-3', title: 'T 和 Y', newKeys: 'ty' },
    { id: '2-4', title: 'W 和 O', newKeys: 'wo' },
    { id: '2-5', title: 'Q 和 P', newKeys: 'qp' },
    { id: '2-6', title: '上排复习' },
    { id: '2-7', title: '上排小考', kind: 'quiz' },
  ],
  [
    { id: '3-1', title: 'C 和 ,', newKeys: 'c,' },
    { id: '3-2', title: 'V 和 M', newKeys: 'vm' },
    { id: '3-3', title: 'B 和 N', newKeys: 'bn' },
    { id: '3-4', title: 'X 和 .', newKeys: 'x.' },
    { id: '3-5', title: 'Z 和 /', newKeys: 'z/' },
    { id: '3-6', title: '下排复习' },
    { id: '3-7', title: '下排小考', kind: 'quiz' },
  ],
  [
    {
      id: '4-1',
      title: 'Shift 规则',
      newKeys: 'FJ',
      extra: UPPER,
      text: 'FFF JJJ Fjf Jfj Fa Ja Fu Jia Fei Jie Fang Jing Fan Jun Fa Jia Fu Jie',
    },
    {
      id: '4-2',
      title: '首字母大写',
      text: 'Tom likes cats. Amy has a dog. Beijing is big. Mom and Dad go to Shanghai. I see Lily.',
    },
    {
      id: '4-3',
      title: '大写小考',
      kind: 'quiz',
      text: 'Jack and Rose ride bikes. Kate, Ben and Wu Ming play. I like Xi Hu in Hangzhou.',
    },
  ],
  [
    {
      id: '5-1',
      title: '4 5 6 7',
      newKeys: '4567',
      text: '444 555 666 777 4f4 5f5 6j6 7j7 45 67 456 567 74 65 4 cats 5 dogs 6 pigs 7 kites 47 56',
    },
    {
      id: '5-2',
      title: '3 和 8',
      newKeys: '38',
      text: '333 888 3d3 8k8 38 83 3 cats 8 dogs 34 48 35 86 73 38 kg 83 58 36 87',
    },
    {
      id: '5-3',
      title: '2 和 9',
      newKeys: '29',
      text: '222 999 2s2 9l9 29 92 2 cats 9 kites 23 89 42 97 25 96 29 kg 92 82',
    },
    {
      id: '5-4',
      title: '1 和 0',
      newKeys: '10',
      text: '111 000 1a1 0;0 10 100 101 1000 1 2 3 10 20 30 41 50 60 2026 11 10',
    },
    {
      id: '5-5',
      title: '数字小考',
      kind: 'quiz',
      text: 'I am 8. My dad is 36. We have 2 cats and 1 dog. 2026 is a good year. 1 2 3 4 5 6 7 8 9 10',
    },
  ],
  [
    {
      id: '6-1',
      title: '? 和 !',
      newKeys: '?!',
      text: 'Hi! Yes! Wow! Who is it? Is it Tom? No! Go, go, go! Can you see? Ni hao ma? Hao! Ok? Why?',
    },
    {
      id: '6-2',
      title: '\' 和 "',
      newKeys: `'"`,
      text: `I'm ok. It's fun. Don't run. Mom said "Hi". "Go!" said Dad. It's Tom's cat. "Yes," I said. Let's go.`,
    },
    {
      id: '6-3',
      title: '- 和 :',
      newKeys: '-:',
      text: 'Time: 7:30. Tel: 123-456. A-B-C. one-two. Go: up-down. 8:00 - 9:00. Mon-Fri. Day: 1-2.',
    },
    {
      id: '6-4',
      title: '标点小考',
      kind: 'quiz',
      text: `"Is it 8:00?" Mom said. "Yes!" I'm up. It's a sunny day - let's go! Can you run? Ok!`,
    },
  ],
  [
    {
      id: '7-1',
      title: '短句',
      text: 'I like to read. The sun is hot today. My cat can jump. We play in the park. Wo ai ma ma.',
    },
    {
      id: '7-2',
      title: '短段落',
      text: 'Tom has a red bike. He rides it to school. His friend Amy runs with him. They are happy!',
    },
    {
      id: '7-3',
      title: '句段小考',
      kind: 'quiz',
      text: `It's 7:30. Lily gets up and eats 2 eggs. "Let's go!" says Dad. She walks to school. Hi, Tom!`,
    },
  ],
  [
    { id: '8-1', title: '拼音音节', gen: keys(PINYIN_SYLLABLES) },
    { id: '8-2', title: 'zh ch sh', gen: keys(PY_ZCS) },
    { id: '8-3', title: '前鼻音和后鼻音', gen: keys(PY_NASAL) },
    { id: '8-4', title: 'ü 用 v 打', gen: keys(PY_V) },
    { id: '8-5', title: '拼音词语', gen: keys(PY_WORDS) },
    { id: '8-6', title: '拼音句子', gen: keys(PY_SENTENCES) },
    { id: '8-7', title: '拼音小考', kind: 'quiz', gen: keys([...PY_WORDS, ...PY_SENTENCES]) },
  ],
  [
    { id: '9-1', title: '动物单词', gen: keys(EN_ANIMALS) },
    { id: '9-2', title: '颜色和数字', gen: keys(EN_COLORS_NUMBERS) },
    { id: '9-3', title: '吃的和用的', gen: keys(EN_THINGS) },
    { id: '9-4', title: '英语短语', gen: keys(EN_PHRASES) },
    { id: '9-5', title: '英语句子', gen: keys(EN_SENTENCES) },
    { id: '9-6', title: '英语小考', kind: 'quiz', gen: keys([...EN_PHRASES, ...EN_SENTENCES]) },
  ],
  [
    {
      id: '10-1',
      title: '打单字',
      gen: cn(
        CN_CHARS.map((w) => [w]),
        12,
      ),
    },
    {
      id: '10-2',
      title: '打词语',
      gen: cn(
        CN_WORDS.map((w) => [w]),
        16,
      ),
    },
    {
      id: '10-3',
      title: '打长词语',
      gen: cn(
        CN_LONG.map((w) => [w]),
        18,
      ),
    },
    { id: '10-4', title: '打短句', gen: cn(CN_SENTENCES, 16) },
    { id: '10-5', title: '打一段话', gen: cn(CN_SENTENCES, 28) },
    {
      id: '10-6',
      title: '中文小考',
      kind: 'quiz',
      gen: cn(CN_SENTENCES, 24),
    },
  ],
];

const uniq = (xs: Iterable<string>) => [...new Set(xs)];

/** 同手食指的基准键：左手回 f，右手回 j */
export const homeOf = (k: string) => (fingerFor(keyFor(k)?.code ?? '')?.hand === 'L' ? 'f' : 'j');

/** 只用已学键能打出的素材：拼音词 → 拼音音节 → 英文词（拼音为主） */
export function materialFor(learned: Iterable<string>): string[] {
  const set = new Set(learned);
  const ok = (w: string) => [...w].every((c) => set.has(c));
  return uniq([...PINYIN_WORDS, ...PINYIN_SYLLABLES, ...ENGLISH_WORDS]).filter(ok);
}

/** 往返练习：新键 ↔ 同手基准键，如 dfd、kjk；f/j 自己就是 fjf、jfj */
function roundTrips(keys: string[]): string[] {
  return keys.map((k) => {
    const h = homeOf(k);
    return k === h ? `${k}${h === 'f' ? 'j' : 'f'}${k}` : `${k}${h}${k}`;
  });
}

/** 素材太少时的补充：新键与已学键的两三键组合 */
function combos(newKeys: string[], learned: string[]): string[] {
  const out: string[] = [];
  for (const n of newKeys)
    for (const k of learned) if (k !== ' ' && k !== n) out.push(`${n}${k}`, `${k}${n}${k}`);
  return uniq(out);
}

function buildText(def: Def, focus: string[], learned: string[], seed: number): string {
  // 引导课：0-1 只看说明；0-2 摸凸点按 F、J；0-3 用拇指按空格
  if (def.kind === 'guide')
    return def.newKeys === ' ' ? ' '.repeat(8) : def.id === '0-2' ? 'fjfjfj' : '';
  const letters = learned.filter((k) => k !== ' ');
  const has = (w: string) => focus.some((k) => w.includes(k));
  const pick = (list: readonly string[]) =>
    materialFor(learned).filter((w) => list.includes(w) && has(w));
  // 拼音为主：拼音词、音节、英文词按 词/音节/英文/音节 轮流出，缺哪类就跳过
  const pools = [pick(PINYIN_WORDS), pick(PINYIN_SYLLABLES), pick(ENGLISH_WORDS)];
  if (pools.flat().length < 4) pools.push(combos(focus, letters));
  const pattern = [0, 1, 2, 1, 3].filter((p) => pools[p]?.length);
  const cursors = pools.map(() => seed);
  let slot = 0;
  const next = (): string => {
    const p = pattern[slot++ % pattern.length]!;
    const pool = pools[p]!;
    // 跨步取词：同一课里不连着出相邻的素材
    const stride = [7, 5, 3, 1].find((k) => pool.length % k !== 0 || k === 1)!;
    return pool[(cursors[p]! += stride) % pool.length]!;
  };
  const focusPunct = focus.filter((k) => ',./'.includes(k));
  const punct = focusPunct.length ? focusPunct : letters.filter((k) => ',./'.includes(k));
  const trips = roundTrips(focus);

  const tokens: string[] = [];
  let len = -1;
  const add = (t: string) => {
    if (len + 1 + t.length > TEXT_MAX) return false;
    tokens.push(t);
    len += 1 + t.length;
    return true;
  };
  // 开头：新键单键 + 往返（小考不给）
  if (def.kind !== 'quiz' && def.newKeys)
    for (const k of focus) add(`${k.repeat(3)} ${roundTrips([k])[0]}`);
  // 主体：每两个词插一个往返练习；学过标点后偶尔带上
  for (let i = 0; len < TEXT_TARGET; i++) {
    let w = next();
    const p = punct[Math.floor(i / 3) % Math.max(1, punct.length)];
    if (p && i % 3 === 2) w = p === '/' ? `${w}/${next()}` : w + p;
    if (!add(w)) break;
    if (i % 2 === 1 && !add(trips[((i - 1) / 2) % trips.length]!)) break;
  }
  return tokens.join(' ');
}

function build(): Lesson[] {
  const lessons: Lesson[] = [];
  let learned: string[] = [];
  UNITS.forEach((defs, unit) => {
    const unitKeys = uniq(defs.flatMap((d) => [...(d.newKeys ?? '')])).filter((k) => k !== ' ');
    for (const def of defs) {
      const newKeys = [...(def.newKeys ?? '')];
      learned = uniq([...learned, ...newKeys, ...(def.extra ?? '')]);
      const focus = newKeys.length ? newKeys : unitKeys;
      lessons.push({
        id: def.id,
        unit,
        kind: def.kind ?? 'lesson',
        title: def.title,
        newKeys,
        learned: [...learned],
        text: def.text ?? (def.gen ? '' : buildText(def, focus, learned, lessons.length)),
        ...(def.gen && { gen: def.gen, ...def.gen(seeded(lessons.length)) }),
      });
    }
  });
  return lessons;
}

export const LESSONS: readonly Lesson[] = build();
