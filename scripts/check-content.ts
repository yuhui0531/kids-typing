// 校验课程素材：只含已学键、长度 60–120、新键出现够多、素材库够用。
// 由 scripts/check-content.test.ts 接入 npm test。

import {
  LESSONS,
  TEXT_MAX,
  TEXT_MIN,
  materialFor,
  seeded,
  type ImeWord,
  type Lesson,
} from '../src/content/lessons';

/** 每节新课里每个新键至少出现的次数 */
const MIN_NEW_KEY_HITS = 6;
/** 学完基准键后，弱项加练需要的最少素材数 */
const MIN_MATERIAL_AFTER_U1 = 20;

export function checkContent(): string[] {
  const errors: string[] = [];
  const ids = new Set<string>();
  for (const l of LESSONS) {
    const where = `${l.id}「${l.title}」`;
    if (ids.has(l.id)) errors.push(`${where}：id 重复`);
    ids.add(l.id);
    if (l.kind === 'guide') continue;
    // 随机出题的课：抽 30 份都要合格
    const variants = l.gen
      ? Array.from({ length: 30 }, (_, i) => l.gen!(seeded(i + 1)))
      : [{ text: l.text, ime: l.ime }];
    for (const v of variants) errors.push(...checkOne(l, v.text, v.ime));
  }
  return [...new Set(errors)];
}

function checkOne(l: Lesson, text: string, ime: ImeWord[] | undefined): string[] {
  const errors: string[] = [];
  const where = `${l.id}「${l.title}」`;
  if (ime) {
    // 中文课：每个词都要有拼音（标点除外），总字数 8–40
    for (const w of ime)
      if (!w.pinyin && !/^[，。？！]$/.test(w.hanzi))
        errors.push(`${where}：「${w.hanzi}」没有拼音`);
    if (text.length < 8 || text.length > 40)
      errors.push(`${where}：${text.length} 个字，应在 8–40`);
    return errors;
  }
  const learned = new Set(l.learned);
  const bad = [...new Set(text)].filter((c) => !learned.has(c));
  if (bad.length) errors.push(`${where}：用了没学过的键 ${JSON.stringify(bad.join(''))}`);
  if (text.length < TEXT_MIN || text.length > TEXT_MAX)
    errors.push(`${where}：长度 ${text.length}，应在 ${TEXT_MIN}–${TEXT_MAX}`);
  for (const k of l.newKeys) {
    const hits = [...text].filter((c) => c === k).length;
    if (hits < MIN_NEW_KEY_HITS) errors.push(`${where}：新键 "${k}" 只出现 ${hits} 次`);
  }
  if (l.unit >= 2 || l.id === '1-6' || l.id === '1-7') {
    const n = materialFor(l.learned).length;
    if (n < MIN_MATERIAL_AFTER_U1) errors.push(`${where}：可用素材只有 ${n} 个`);
  }
  return errors;
}
