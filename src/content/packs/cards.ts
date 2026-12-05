// 知识卡包内置包目录与图鉴标签。
import { ENGLISH_G12, ENGLISH_G34, ENGLISH_G56 } from './cards-english';
import { IDIOM_CARDS } from './cards-idioms';
import { POETRY_CARDS } from './cards-poetry';
import { SCIENCE_CARDS } from './cards-science';

export type CardMode = 'en' | 'zh' | 'tf';

export interface CardItem {
  readonly id: string;
  readonly prompt: string;
  readonly answer: string;
  readonly sub?: string;
  readonly hint?: string;
  readonly explain?: string;
  readonly truth?: boolean;
  readonly badge?: string;
}

export interface BuiltinPack {
  readonly id: 'en-g12' | 'en-g34' | 'en-g56' | 'science' | 'poetry' | 'idioms';
  readonly title: string;
  readonly subtitle: string;
  readonly icon: string;
  readonly mode: CardMode;
  readonly requiresIme: boolean;
  readonly cards: readonly CardItem[];
}

export const CARD_BADGE_LABELS: Readonly<Record<string, string>> = {
  poetry_moon: '古诗·明月清风卡',
  poetry_spring: '古诗·春光花鸟卡',
  poetry_mountain: '古诗·山河壮丽卡',
  poetry_heart: '古诗·童趣情思卡',
  idiom_study: '成语·勤学励志卡',
  idiom_nature: '成语·山水风物卡',
  idiom_animal: '成语·趣味动物卡',
  idiom_story: '成语·寓言典故卡',
  idiom_life: '成语·礼仪生活卡',
  idiom_hero: '成语·勇敢团结卡',
  en_g12_home: '英语1-2·家庭物品卡',
  en_g12_nature: '英语1-2·自然色彩卡',
  en_g12_action: '英语1-2·动作形容卡',
  en_g34_school: '英语3-4·校园生活卡',
  en_g34_daily: '英语3-4·美食日常卡',
  en_g34_world: '英语3-4·四季世界卡',
  en_g56_science: '英语5-6·科学探索卡',
  en_g56_life: '英语5-6·城市职业卡',
  en_g56_mind: '英语5-6·成长梦想卡',
  sci_space: '百科·星空太空卡',
  sci_animal: '百科·动物世界卡',
  sci_plant: '百科·奇妙植物卡',
  sci_earth: '百科·地球地理卡',
  sci_life: '百科·生活科学卡',
  custom_pack: '家庭自制卡包徽章',
};

export const BUILTIN_PACKS: readonly BuiltinPack[] = [
  {
    id: 'en-g12',
    title: '小学英语 · 1–2 年级',
    subtitle: `${ENGLISH_G12.length} 个启蒙单词`,
    icon: '🔤',
    mode: 'en',
    requiresIme: false,
    cards: ENGLISH_G12.map((e) => ({
      id: e.id,
      prompt: e.zh,
      answer: e.word,
      hint: `${e.word.length} 个字母，首字母 ${e.word[0]}`,
      badge: e.badge,
    })),
  },
  {
    id: 'en-g34',
    title: '小学英语 · 3–4 年级',
    subtitle: `${ENGLISH_G34.length} 个进阶单词`,
    icon: '📘',
    mode: 'en',
    requiresIme: false,
    cards: ENGLISH_G34.map((e) => ({
      id: e.id,
      prompt: e.zh,
      answer: e.word,
      hint: `${e.word.length} 个字母，首字母 ${e.word[0]}`,
      badge: e.badge,
    })),
  },
  {
    id: 'en-g56',
    title: '小学英语 · 5–6 年级',
    subtitle: `${ENGLISH_G56.length} 个拓展单词`,
    icon: '🧭',
    mode: 'en',
    requiresIme: false,
    cards: ENGLISH_G56.map((e) => ({
      id: e.id,
      prompt: e.zh,
      answer: e.word,
      hint: `${e.word.length} 个字母，首字母 ${e.word[0]}`,
      badge: e.badge,
    })),
  },
  {
    id: 'science',
    title: '简单百科判断',
    subtitle: `${SCIENCE_CARDS.length} 道科普小问答`,
    icon: '🔬',
    mode: 'tf',
    requiresIme: false,
    cards: SCIENCE_CARDS.map((e) => ({
      id: e.id,
      prompt: e.statement,
      answer: e.truth ? 'y' : 'n',
      truth: e.truth,
      explain: e.explain,
      badge: e.badge,
    })),
  },
  {
    id: 'poetry',
    title: '小学古诗下一句',
    subtitle: `${POETRY_CARDS.length} 首必背名句（需中文课）`,
    icon: '📜',
    mode: 'zh',
    requiresIme: true,
    cards: POETRY_CARDS.map((e) => ({
      id: e.id,
      prompt: e.prompt,
      sub: `《${e.title}》 · ${e.author}`,
      answer: e.answer,
      hint: `共 ${e.answer.length} 个字，首字「${e.answer[0]}」`,
      badge: e.badge,
    })),
  },
  {
    id: 'idioms',
    title: '常见成语闯关',
    subtitle: `${IDIOM_CARDS.length} 个常用成语（需中文课）`,
    icon: '🏮',
    mode: 'zh',
    requiresIme: true,
    cards: IDIOM_CARDS.map((e) => ({
      id: e.id,
      prompt: e.clue,
      sub: `${e.answer[0]} _ _ ${e.answer[3]}`,
      answer: e.answer,
      hint: `提示：${e.answer[0]}${e.answer[1]}__`,
      badge: e.badge,
    })),
  },
];

export const BUILTIN_PACK_MAP = new Map<string, BuiltinPack>(BUILTIN_PACKS.map((p) => [p.id, p]));
