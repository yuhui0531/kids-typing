// 校验课程素材：只含已学键、长度 60–120、新键出现够多、素材库够用。
// 由 scripts/check-content.test.ts 接入 npm test。

import { LESSONS, TEXT_MAX, TEXT_MIN, materialFor } from '../src/content/lessons';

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

    const learned = new Set(l.learned);
    const bad = [...new Set(l.text)].filter((c) => !learned.has(c));
    if (bad.length) errors.push(`${where}：用了没学过的键 ${JSON.stringify(bad.join(''))}`);
    if (l.text.length < TEXT_MIN || l.text.length > TEXT_MAX)
      errors.push(`${where}：长度 ${l.text.length}，应在 ${TEXT_MIN}–${TEXT_MAX}`);
    for (const k of l.newKeys) {
      const hits = [...l.text].filter((c) => c === k).length;
      if (hits < MIN_NEW_KEY_HITS) errors.push(`${where}：新键 "${k}" 只出现 ${hits} 次`);
    }
    if (l.unit >= 2 || l.id === '1-6' || l.id === '1-7') {
      const n = materialFor(l.learned).length;
      if (n < MIN_MATERIAL_AFTER_U1) errors.push(`${where}：可用素材只有 ${n} 个`);
    }
  }
  return errors;
}
