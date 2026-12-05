import type { Bottle, BottleEdition } from '../content/bottle';

export const MAIL_TIERS = [
  { edition: 4, lesson: '3-6', label: '短瓶' },
  { edition: 5, lesson: '6-4', label: '中瓶' },
  { edition: 6, lesson: '10-4', label: '长程瓶' },
] as const;

/** 旧瓶有回信；短瓶和中瓶练完英文与拼音即可投递。 */
export const mailHasReply = (edition: BottleEdition | undefined) => edition !== 4 && edition !== 5;

/** 历史长程瓶保留原档位，发币时和新版合并计算。 */
export const mailTier = (edition: BottleEdition | undefined) =>
  edition === 3 || edition === 6 ? 3 : edition === 2 || edition === 5 ? 2 : 1;

export const POSTCARD = 'postcard-v1';
export type Part = 'english' | 'pinyin' | 'reply';
export const PARTS: readonly Part[] = ['english', 'pinyin', 'reply'];
export const PART_NAMES = { english: '英文地址', pinyin: '拼音便签', reply: '中文回信' };
export interface PostPart {
  chars: number;
  first: number;
  extra: number;
  ms: number;
  missed: string;
}
export interface Postcard {
  edition?: Bottle['edition'];
  seed: number;
  choice: 0 | 1;
  parts: Record<Part, PostPart>;
}
export interface MailDraft extends Postcard {
  savedAt?: number;
  gate?: boolean;
  run: { runId: string; startedAt: number; profileId: string };
  step: 'cover' | Part | 'neighbors' | 'choose' | 'seal' | 'delivered';
  recent: string[];
  wrong: boolean;
  combo: number;
  best: number;
}
export function blankPart(): PostPart {
  return { chars: 0, first: 0, extra: 0, ms: 0, missed: '' };
}
export function newMail(b: Bottle, run: MailDraft['run'], recent: string[]): MailDraft {
  return {
    edition: b.edition,
    seed: b.seed,
    choice: 0,
    run,
    recent: [b.key, ...recent].slice(0, 6),
    step: 'cover',
    wrong: false,
    combo: 0,
    best: 0,
    parts: { english: blankPart(), pinyin: blankPart(), reply: blankPart() },
  };
}
export function totals(card: Postcard) {
  const parts = Object.values(card.parts);
  const sum = (key: 'chars' | 'first' | 'extra' | 'ms') => parts.reduce((n, p) => n + p[key], 0);
  const chars = sum('chars'),
    first = sum('first');
  const accuracy = chars ? first / chars : 0;
  const advanced = mailTier(card.edition) >= 2;
  const threeStars = advanced
    ? accuracy >= 0.98 &&
      parts
        .filter((p) => mailHasReply(card.edition) || p !== card.parts.reply)
        .every((p) => p.chars > 0 && p.first / p.chars >= 0.95)
    : accuracy >= 0.95;
  return {
    chars,
    first,
    accuracy,
    extra: sum('extra'),
    ms: sum('ms'),
    stars: threeStars ? 3 : accuracy >= (advanced ? 0.9 : 0.85) ? 2 : 1,
  };
}
// 过短的采样不足以估算每分钟速度；只影响展示，保留原始计时和星级。
export function partSpeed(p: PostPart, part: Part): number | null {
  if (!p.chars || p.ms < p.chars * 40) return null;
  return Math.round((60000 * p.chars) / p.ms / (part === 'reply' ? 1 : 5));
}
export function mailAccuracyLabel(accuracy: number): string {
  if (accuracy < 1 && accuracy >= 0.9995) return '>99.9%';
  return Math.round(accuracy * 1000) / 10 + '%';
}
/** 选字上屏后，把匹配的汉字换成尚未完成的音节（含分隔空格），沿用同一练习进度。 */
export function pinyinForSelection(
  input: string,
  characters: readonly string[],
  index: number,
  target: string,
  cursor: number,
): string {
  let end = cursor;
  for (const ch of input) {
    if (end === target.length) break;
    if (/[\s\p{P}]/u.test(ch)) continue;
    if (ch !== characters[index]) return target.slice(cursor, end) + ch;
    const space = target.indexOf(' ', end);
    end = space < 0 ? target.length : space + 1;
    index++;
  }
  return target.slice(cursor, end);
}

/** 输入法只交付已经上屏的文字。一次提交中在首个错字处停下。 */
export function typeMail(
  d: MailDraft,
  part: Part,
  target: string,
  input: string,
  ms: number,
): boolean {
  const p = d.parts[part];
  p.ms += Math.max(0, Math.min(15000, Math.round(ms)));
  for (const ch of input) {
    if (p.chars === target.length) break;
    const expected = target[p.chars]!;
    if (ch !== expected) {
      if (d.wrong) p.extra++;
      if (!p.missed.includes(expected)) p.missed += expected;
      d.wrong = true;
      d.combo = 0;
      return false;
    }
    if (!d.wrong) {
      p.first++;
      d.combo++;
      d.best = Math.max(d.best, d.combo);
    }
    d.wrong = false;
    p.chars++;
  }
  return true;
}

// 页边界用原文偏移；末尾的空格也要输入，分页不改变计分或续练位置。
export function readingPages(text: string, limit: number): number[] {
  const starts = [0];
  for (let start = 0; start + limit < text.length;) {
    const chunk = text.slice(start, start + limit);
    const boundary =
      Math.max(
        chunk.lastIndexOf(' '),
        ...['。', '！', '？', '，', '；'].map((c) => chunk.lastIndexOf(c)),
      ) + 1;
    start += boundary >= limit / 2 ? boundary : limit;
    starts.push(start);
  }
  return starts;
}
