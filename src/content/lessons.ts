// U0 是指法引导；U1–U3 每次用已学键和本课重点键组合出题。
// U4–U10 从各课的词组、完整句子或故事素材中抽题，中文课带拼音提示。

import type { Hand } from '../engine/fingers';
import { balanceParts, handCounts, handOf, inHandRange, leftTarget } from '../engine/hand-balance';
import type { LessonRef } from '../engine/progress';
import type { BountyRange } from '../engine/combo';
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
  /** 中文课的实际出题词表和字数上限，供服务端校验。 */
  imeRules?: { words: ReadonlySet<string>; maxChars: number };
  /** 每次上课随机出题；text / ime 只是一份固定样例 */
  gen?: (rng?: Rng, weakHand?: Hand) => Generated;
  /** 显式复习课和单元末尾的小考可以按弱手调整。 */
  review: boolean;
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

/** 不放回抽取，用完一轮再重新抽。 */
function drawFrom<T>(pool: readonly T[], rng: Rng) {
  let bag: T[] = [];
  return () => {
    if (bag.length === 0) bag = [...pool];
    return bag.splice(Math.floor(rng() * bag.length), 1)[0]!;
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
  const draw = drawFrom(pool, rng);
  let n = -sep;
  for (let tries = 0; n < target && tries < 300; tries++) {
    const item = draw();
    const add = sep + len(item);
    if (n + add > max) continue;
    out.push(item);
    n += add;
  }
  return out;
}

/** 按整组素材抽题；需要示范新键的课先做指法热身。 */
const keys =
  (pool: readonly string[], warmup = '') =>
  (rng: Rng, options: TextOptions): Generated => {
    const prefix = warmup ? warmup + ' ' : '';
    const tokens = fill(
      pool,
      (w) => w.length,
      1,
      TEXT_TARGET - prefix.length,
      TEXT_MAX - prefix.length,
      rng,
    );
    return balanced(tokens, pool, options, warmup);
  };

/** 保持小故事的叙事顺序，每一处只替换意思衔接的完整片段。 */
function passage(...parts: string[][]): TextGenerator {
  const candidates = parts
    .reduce(
      (prefixes, choices) =>
        prefixes.flatMap((prefix) => choices.map((choice) => [...prefix, choice])),
      [[]] as string[][],
    )
    .map((sentences) => {
      const text = sentences.join(' ');
      const { L, R } = handCounts(text);
      return { text, ratio: L / (L + R) };
    });
  return (rng, { weakHand }) => {
    const target = leftTarget(weakHand);
    const fitting = candidates.filter(({ ratio }) => inHandRange(ratio, target));
    const pool = fitting.length ? fitting : candidates;
    const first = Math.floor(rng() * pool.length);
    if (fitting.length) return { text: pool[first]!.text };
    // 故事保留每段顺序，目标确实不可达时选最接近的完整组合。
    let best = pool[first]!;
    for (const candidate of pool)
      if (Math.abs(candidate.ratio - target) < Math.abs(best.ratio - target)) best = candidate;
    return { text: best.text };
  };
}

/** 中文课出题和校验共用素材；变长素材最多在达标前一字抽到最长组。 */
function cn(pool: readonly ImeWord[][], target: number) {
  const len = (s: readonly ImeWord[]) => s.reduce((n, w) => n + w.hanzi.length, 0);
  const lengths = pool.map(len);
  const longest = Math.max(...lengths);
  const maxChars = Math.min(
    40,
    lengths.every((n) => n === longest)
      ? Math.ceil(target / longest) * longest
      : target - 1 + longest,
  );
  const gen = (rng: Rng = Math.random): Generated => {
    const ime = fill(pool, len, 0, target, maxChars, rng).flat();
    return { text: ime.map((w) => w.hanzi).join(''), ime };
  };
  return { imeGen: gen, imeRules: { words: new Set(pool.flat().map((w) => w.hanzi)), maxChars } };
}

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

interface TextOptions {
  newKeys: readonly string[];
  weakHand?: Hand;
}

type TextGenerator = (rng: Rng, options: TextOptions) => Generated;

/** 从完整词组调整配比，原题已安排的新键次数作为下限。 */
function balanced(
  parts: string[],
  pool: readonly string[],
  { newKeys, weakHand }: TextOptions,
  warmup = '',
): Generated {
  const original = [warmup, ...parts].filter(Boolean).join(' ');
  const required = Object.fromEntries(newKeys.map((key) => [key, original.split(key).length - 1]));
  const adjusted = balanceParts(parts, pool, {
    weakHand,
    minLength: TEXT_MIN,
    maxLength: TEXT_MAX,
    required,
    warmup,
  });
  return { text: [warmup, ...adjusted].filter(Boolean).join(' ') };
}

interface Def {
  id: string;
  title: string;
  newKeys?: string;
  /** 学完后也算学过、但不要求重点练的键（如 4-1 之后全部大写字母） */
  extra?: string;
  /** 手写练习文本 */
  text?: string;
  gen?: TextGenerator;
  imeGen?: Lesson['gen'];
  imeRules?: Lesson['imeRules'];
  kind?: Lesson['kind'];
}

const UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

const UNITS: Def[][] = [
  [
    { id: '0-1', title: '坐姿与手型', kind: 'guide' },
    { id: '0-2', title: '认识键盘', kind: 'guide', text: 'fjfjfj' },
    { id: '0-3', title: '手放好，按空格', kind: 'guide', newKeys: ' ', text: ' '.repeat(8) },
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
      gen: keys(
        ['Fa Ja', 'Fu Jia', 'Fei Jie', 'Fang Jing', 'Fan Jun', 'Feng Jin', 'Fen Jian', 'Fu Jie'],
        'FFF JJJ Fjf Jfj',
      ),
    },
    {
      id: '4-2',
      title: '首字母大写',
      gen: keys([
        'Tom likes cats.',
        'Amy has a dog.',
        'Beijing is big.',
        'Mom and Dad go to Shanghai.',
        'I see Lily.',
        'May visits Jing.',
      ]),
    },
    {
      id: '4-3',
      title: '大写小考',
      kind: 'quiz',
      gen: keys([
        'Jack and Rose ride bikes.',
        'Kate, Ben and Wu Ming play.',
        'I like Xi Hu in Hangzhou.',
        'Lily and Jun go to Beijing.',
        'Mei lives in Nanjing.',
      ]),
    },
  ],
  [
    {
      id: '5-1',
      title: '4 5 6 7',
      newKeys: '4567',
      gen: keys(
        ['45', '67', '456', '567', '74', '65', '4 cats', '5 dogs', '6 pigs', '7 kites', '47', '56'],
        '444 555 666 777 4f4 5f5 6j6 7j7',
      ),
    },
    {
      id: '5-2',
      title: '3 和 8',
      newKeys: '38',
      gen: keys(
        [
          '38',
          '83',
          '3 cats',
          '8 dogs',
          '34',
          '48',
          '35',
          '86',
          '73',
          '38 kg',
          '83',
          '58',
          '36',
          '87',
        ],
        '333 888 3d3 8k8',
      ),
    },
    {
      id: '5-3',
      title: '2 和 9',
      newKeys: '29',
      gen: keys(
        ['29', '92', '2 cats', '9 kites', '23', '89', '42', '97', '25', '96', '29 kg', '92', '82'],
        '222 999 2s2 9l9',
      ),
    },
    {
      id: '5-4',
      title: '1 和 0',
      newKeys: '10',
      gen: keys(
        ['10', '100', '101', '1000', '1 2 3', '10 20 30', '41', '50', '60', '2026', '11', '10'],
        '111 000 1a1 0;0',
      ),
    },
    {
      id: '5-5',
      title: '数字小考',
      kind: 'quiz',
      gen: keys([
        'I am 8.',
        'My dad is 36.',
        'We have 2 cats and 1 dog.',
        '2026 is a good year.',
        '1 2 3 4 5 6 7 8 9 10',
        'Room 42 is on floor 7.',
      ]),
    },
  ],
  [
    {
      id: '6-1',
      title: '? 和 !',
      newKeys: '?!',
      gen: keys([
        'Hi!',
        'Yes!',
        'Wow!',
        'Who is it?',
        'Is it Tom?',
        'No!',
        'Go, go, go!',
        'Can you see?',
        'Ni hao ma?',
        'Hao!',
        'Ok?',
        'Why?',
      ]),
    },
    {
      id: '6-2',
      title: '\' 和 "',
      newKeys: `'"`,
      gen: keys([
        "I'm ok.",
        "It's fun.",
        "Don't run.",
        'Mom said "Hi".',
        '"Go!" said Dad.',
        "It's Tom's cat.",
        '"Yes," I said.',
        "Let's go.",
      ]),
    },
    {
      id: '6-3',
      title: '- 和 :',
      newKeys: '-:',
      gen: keys([
        'Time: 7:30.',
        'Tel: 123-456.',
        'A-B-C.',
        'one-two.',
        'Go: up-down.',
        '8:00 - 9:00.',
        'Mon-Fri.',
        'Day: 1-2.',
      ]),
    },
    {
      id: '6-4',
      title: '标点小考',
      kind: 'quiz',
      gen: keys([
        '"Is it 8:00?" Mom said.',
        '"Yes!" I\'m up.',
        "It's a sunny day - let's go!",
        'Can you run?',
        'Ok!',
        "Tom's bag is blue-black.",
        'Dad said: Get set, go!',
      ]),
    },
  ],
  [
    {
      id: '7-1',
      title: '短句',
      gen: keys([
        'I like to read.',
        'The sun is hot today.',
        'My cat can jump.',
        'We play in the park.',
        'Wo ai ma ma.',
        'A little bird can sing.',
      ]),
    },
    {
      id: '7-2',
      title: '短段落',
      gen: passage(
        ['Tom has a red bike.', 'Tom has a new bike.', 'Tom has a blue bike.'],
        ['He rides it to school.', 'He rides it to the park.', 'He rides it to the lake.'],
        ['His friend Amy runs with him.', 'His dad rides beside him.', 'His sister waves at him.'],
        ['They are happy!', 'What a sunny day!', 'Tom smiles.'],
      ),
    },
    {
      id: '7-3',
      title: '句段小考',
      kind: 'quiz',
      gen: passage(
        ["It's 7:30.", "It's 8:00.", "It's 7:15."],
        [
          'Lily gets up and eats 2 eggs.',
          'Lily has 2 buns and some milk.',
          'Lily puts 3 pens in her bag.',
        ],
        ['"Let\'s go!" says Dad.', '"Ready?" asks Mom.', '"Time to go!" says Dad.'],
        [
          'She walks to school. Hi, Tom!',
          'She runs to the bus. Hi, Ben!',
          'She gets on her bike. Bye, Mom!',
        ],
      ),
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
      ...cn(
        CN_CHARS.map((w) => [w]),
        12,
      ),
    },
    {
      id: '10-2',
      title: '打词语',
      ...cn(
        CN_WORDS.map((w) => [w]),
        16,
      ),
    },
    {
      id: '10-3',
      title: '打长词语',
      ...cn(
        CN_LONG.map((w) => [w]),
        18,
      ),
    },
    { id: '10-4', title: '打短句', ...cn(CN_SENTENCES, 16) },
    { id: '10-5', title: '打一段话', ...cn(CN_SENTENCES, 28) },
    {
      id: '10-6',
      title: '中文小考',
      kind: 'quiz',
      ...cn(CN_SENTENCES, 24),
    },
  ],
];

const uniq = (xs: Iterable<string>) => [...new Set(xs)];

/** 同手食指的基准键：左手回 f，右手回 j */
export const homeOf = (k: string) => (handOf(k) === 'L' ? 'f' : 'j');

/** 只用已学键能打出的素材：拼音词 → 拼音音节 → 英文词（拼音为主） */
export function materialFor(learned: Iterable<string>): string[] {
  const set = new Set(learned);
  const ok = (w: string) => [...w].every((c) => set.has(c));
  return uniq([...PINYIN_WORDS, ...PINYIN_SYLLABLES, ...ENGLISH_WORDS]).filter(ok);
}

/** 往返练习：新键 ↔ 同手基准键，如 dfd、kjk；f/j 自己就是 fjf、jfj */
export function roundTrip(k: string): string {
  const h = homeOf(k);
  return k === h ? `${k}${h === 'f' ? 'j' : 'f'}${k}` : `${k}${h}${k}`;
}

/** 素材太少时的补充：新键与已学键的两三键组合 */
export function combos(newKeys: string[], learned: string[]): string[] {
  const out: string[] = [];
  for (const n of newKeys)
    for (const k of learned) if (k !== ' ' && k !== n) out.push(`${n}${k}`, `${k}${n}${k}`);
  return uniq(out);
}

function basicKeys(def: Def, focus: string[], learned: string[]) {
  const letters = learned.filter((k) => k !== ' ');
  const has = (w: string) => focus.some((k) => w.includes(k));
  const material = materialFor(learned);
  const pick = (list: readonly string[]) => material.filter((w) => list.includes(w) && has(w));
  // 拼音为主：拼音词、音节、英文词按 词/音节/英文/音节 轮流出，缺哪类就跳过
  const pools = [pick(PINYIN_WORDS), pick(PINYIN_SYLLABLES), pick(ENGLISH_WORDS)];
  if (pools.flat().length < 4) pools.push(combos(focus, letters));
  const pattern = [0, 1, 2, 1, 3].filter((p) => pools[p]?.length);
  const focusPunct = focus.filter((k) => ',./'.includes(k));
  const punct = focusPunct.length ? focusPunct : letters.filter((k) => ',./'.includes(k));
  const trips = focus.map(roundTrip);

  const drawParts = (rng: Rng) => {
    const draws = pools.map((pool) => drawFrom(pool, rng));
    let slot = 0;
    const next = () => draws[pattern[slot++ % pattern.length]!]!();
    const drawTrip = drawFrom(trips, rng);
    const tokens: string[] = [];
    let len = -1;
    let warmup = '';
    const add = (t: string) => {
      if (len + 1 + t.length > TEXT_MAX) return false;
      tokens.push(t);
      len += 1 + t.length;
      return true;
    };
    // 开头：新键单键 + 往返（小考不给）
    if (def.kind !== 'quiz' && def.newKeys) {
      const drawKey = drawFrom(focus, rng);
      for (let i = 0; i < focus.length; i++) {
        const key = drawKey();
        add(`${key.repeat(3)} ${roundTrip(key)}`);
      }
      warmup = tokens.splice(0).join(' ');
    }
    // 主体：每两个词插一个往返练习；学过标点后偶尔带上
    for (let i = 0; len < TEXT_TARGET; i++) {
      let w = next();
      const p = punct[Math.floor(i / 3) % Math.max(1, punct.length)];
      if (p && i % 3 === 2) w = p === '/' ? `${w}/${next()}` : w + p;
      if (!add(w)) break;
      if (i % 2 === 1 && !add(drawTrip())) break;
    }
    return { tokens, warmup };
  };
  const preferred = uniq([...pools.flat(), ...trips]);
  return {
    drawParts,
    gen: (rng: Rng, options: TextOptions) => {
      const { tokens, warmup } = drawParts(rng);
      const first = balanced(tokens, preferred, options, warmup);
      const { L, R } = handCounts(first.text);
      if (inHandRange(L / (L + R), leftTarget(options.weakHand))) return first;
      // 偏科素材不足时补短键组，保留原题每个新键的练习量。
      return balanced(tokens, [...preferred, ...combos(focus, letters)], options, warmup);
    },
  };
}

function build(): Lesson[] {
  const lessons: Lesson[] = [];
  let learned: string[] = [];
  UNITS.forEach((defs, unit) => {
    const unitKeys = uniq(defs.flatMap((d) => [...(d.newKeys ?? '')])).filter((k) => k !== ' ');
    for (const [index, def] of defs.entries()) {
      const newKeys = [...(def.newKeys ?? '')];
      learned = uniq([...learned, ...newKeys, ...(def.extra ?? '')]);
      const focus = newKeys.length ? newKeys : unitKeys;
      const basic = unit >= 1 && unit <= 3 ? basicKeys(def, focus, learned) : undefined;
      const asciiGen = def.gen ?? basic?.gen;
      const review = !newKeys.length && (def.title.endsWith('复习') || index === defs.length - 1);
      const gen: Lesson['gen'] =
        def.imeGen ??
        (asciiGen &&
          ((rng = Math.random, weakHand) =>
            asciiGen(rng, { newKeys, weakHand: review ? weakHand : undefined })));
      lessons.push({
        id: def.id,
        unit,
        kind: def.kind ?? 'lesson',
        title: def.title,
        newKeys,
        review,
        learned: [...learned],
        text: def.text ?? '',
        ...(gen && { gen, ...gen(seeded(lessons.length)) }),
        ...(def.imeRules && { imeRules: def.imeRules }),
      });
    }
  });
  return lessons;
}

export const LESSONS: readonly Lesson[] = build();

export const BOUNTY_MIN_WORDS = 3;
export const BOUNTY_MAX_WORDS = 5;
export const BOUNTY_MAX_WEAK_KEYS = 5;
export const CHALLENGE_ID = 'challenge';
export const CHALLENGE_UNIT = 2;
const CHALLENGE_CHARS = 80;
const legacyChallengeDef = UNITS[CHALLENGE_UNIT]!.find((def) => def.id === '2-6')!;
const legacyChallengeKeys = LESSONS.find((l) => l.id === legacyChallengeDef.id)!.learned;
const legacyChallengeGenerator = basicKeys(
  legacyChallengeDef,
  UNITS[CHALLENGE_UNIT]!.flatMap((def) => [...(def.newKeys ?? '')]),
  legacyChallengeKeys,
).drawParts;

/** 与出题器一致，用空白划分练习词，保留词上一起练的标点。区间左闭右开。 */
export function wordRanges(text: string): BountyRange[] {
  return Array.from(text.matchAll(/\S+/g), (m) => [m.index, m.index + m[0].length]);
}

/** 优先挑包含新键、弱键的词，同等优先级用本局种子挑选。 */
export function pickBounty(
  text: string,
  lesson: Lesson,
  seed: number,
  weakKeys: readonly string[],
): BountyRange[] {
  if (lesson.kind !== 'lesson' || lesson.ime) return [];
  const ranges = wordRanges(text);
  if (ranges.length < BOUNTY_MIN_WORDS) return [];
  const rng = seeded(seed);
  const count = BOUNTY_MIN_WORDS + Math.floor(rng() * (BOUNTY_MAX_WORDS - BOUNTY_MIN_WORDS + 1));
  return ranges
    .map((range) => {
      const word = text.slice(...range);
      const priority =
        Number(lesson.newKeys.some((k) => word.includes(k))) +
        Number(weakKeys.some((k) => word.includes(k)));
      return { range, priority, tie: rng() };
    })
    .sort((a, b) => b.priority - a.priority || a.tie - b.tie)
    .slice(0, count)
    .map(({ range }) => range)
    .sort(([a], [b]) => a - b);
}

/** 日期按 UTC+8 传入；用 U2 复习题的完整词拼到 80 字以内。 */
export function legacyChallengeText(dateYmd: string): string {
  const { tokens } = legacyChallengeGenerator(seeded(Number(dateYmd.replaceAll('-', ''))));
  const text = tokens.join(' ');
  const end = wordRanges(text).findLast((range) => range[1] <= CHALLENGE_CHARS)?.[1];
  return text.slice(0, end ?? 0).trim();
}
