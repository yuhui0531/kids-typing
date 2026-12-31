// 漂流瓶存档与投递共用输入重放。by AI.Coding
import type { Bottle, BottleEdition } from '../content/bottle';
import { appendActive, MAX_ACTIVE_INTERVALS, type ActiveInterval } from './active-intervals';
import { limitedJson } from './bounded-json';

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
type MailInput = [at: number, ms: number, input: string];
const MAX_MAIL_INPUTS = 5000;
const MAX_MAIL_BYTES = 160 * 1024;
export interface MailEvidence {
  v: 1;
  startedAt: number;
  inputs: Record<Part, MailInput[]>;
}
export interface MailDraft extends Postcard {
  inputs?: MailEvidence['inputs'];
  savedAt?: number;
  /** 本机邮袋写入版本，旧草稿用 savedAt 对照。 */
  revision?: string;
  gate?: boolean;
  run: { runId: string; startedAt: number; profileId: string };
  step: 'cover' | Part | 'neighbors' | 'choose' | 'seal' | 'delivered';
  recent: string[];
  wrong: boolean;
  combo: number;
  best: number;
}

export type MailDraftVersion = Pick<MailDraft, 'run' | 'revision' | 'savedAt'>;

export function sameMailDraftVersion(
  a: MailDraftVersion | undefined,
  b: MailDraftVersion | undefined,
) {
  if (!a || !b) return a === b;
  return a.run.runId === b.run.runId && (a.revision ?? a.savedAt) === (b.revision ?? b.savedAt);
}
/** 没有旧输入的封面可以从首键开始记录证据。 */
export function blankMailInputs(): MailEvidence['inputs'] {
  return { english: [], pinyin: [], reply: [] };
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
    inputs: blankMailInputs(),
    parts: { english: blankPart(), pinyin: blankPart(), reply: blankPart() },
  };
}
/** 原封面的种子、档位和身份都沿用，从第一段开始采集证据。 */
export function openMailCover(draft: MailDraft, at: number) {
  draft.run.startedAt = at;
  draft.inputs ??= blankMailInputs();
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
  at?: number,
): boolean {
  const p = d.parts[part];
  const usedMs = Math.max(0, Math.min(15000, Math.round(ms)));
  p.ms += usedMs;
  let consumed = 0;
  let ok = true;
  for (const ch of input) {
    if (p.chars === target.length) break;
    const expected = target[p.chars]!;
    consumed += ch.length;
    if (ch !== expected) {
      if (d.wrong) p.extra++;
      if (!p.missed.includes(expected)) p.missed += expected;
      d.wrong = true;
      d.combo = 0;
      ok = false;
      break;
    }
    if (!d.wrong) {
      p.first++;
      d.combo++;
      d.best = Math.max(d.best, d.combo);
    }
    d.wrong = false;
    p.chars++;
  }
  if (at !== undefined && consumed && d.inputs) {
    const n = PARTS.reduce((count, key) => count + d.inputs![key].length, 0);
    if (n >= MAX_MAIL_INPUTS) d.inputs = undefined;
    else {
      const previous = Math.max(
        d.run.startedAt,
        ...PARTS.map((key) => d.inputs![key].at(-1)?.[0] ?? 0),
      );
      d.inputs[part].push([Math.max(at, previous + usedMs), usedMs, input.slice(0, consumed)]);
    }
  }
  return ok;
}

/** 按真实输入重建三段统计，并用每次提交的活跃时间计算重叠。 */
export function replayMail(
  card: Postcard,
  bottle: Bottle,
  raw: unknown,
  earliest: number,
  latest: number,
) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const { v, startedAt, inputs } = raw as MailEvidence;
  if (
    v !== 1 ||
    !Number.isSafeInteger(startedAt) ||
    startedAt < earliest ||
    startedAt > latest ||
    !inputs ||
    typeof inputs !== 'object' ||
    Array.isArray(inputs)
  )
    return null;
  if (
    !limitedJson(
      {
        v,
        startedAt,
        inputs: { english: inputs.english, pinyin: inputs.pinyin, reply: inputs.reply },
      },
      MAX_MAIL_BYTES,
    )
  )
    return null;
  const draft = newMail(bottle, { startedAt, runId: '', profileId: '' }, []);
  let last = startedAt;
  let count = 0;
  let intervals: ActiveInterval[] = [];
  for (const part of PARTS) {
    const target = part === 'reply' ? bottle.replies[card.choice] : bottle[part];
    const events = inputs[part];
    if (!Array.isArray(events) || (count += events.length) > MAX_MAIL_INPUTS) return null;
    for (const event of events) {
      if (!Array.isArray(event) || event.length !== 3) return null;
      const [at, ms, input] = event;
      if (
        !Number.isSafeInteger(at) ||
        at > latest ||
        !Number.isInteger(ms) ||
        ms < 0 ||
        ms > 15000 ||
        at - ms < last ||
        typeof input !== 'string' ||
        !input ||
        draft.parts[part].chars >= target.length ||
        input.length > target.length - draft.parts[part].chars + 1 ||
        (part === 'english' && !/^[\x20-\x7e]+$/.test(input))
      )
        return null;
      const before = draft.parts[part].chars;
      const correct = typeMail(draft, part, target, input, ms);
      if (
        draft.parts[part].chars - before + (correct ? 0 : [...input].at(-1)!.length) !==
        input.length
      )
        return null;
      intervals = appendActive(intervals, at - ms, at);
      if (intervals.length > MAX_ACTIVE_INTERVALS) return null;
      last = at;
    }
    const result = draft.parts[part];
    const expected = card.parts[part];
    if (
      result.chars !== target.length ||
      result.chars !== expected.chars ||
      result.first !== expected.first ||
      result.extra !== expected.extra ||
      result.ms !== expected.ms ||
      result.missed !== expected.missed
    )
      return null;
  }
  return { startedAt, intervals, best: draft.best };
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

/** 克隆草稿并在单段重练时保留已完成段落与当前页之前已盖的章。 */
export function resetMailSegment(
  draft: MailDraft,
  part: Part,
  from: number,
  target: string,
): MailDraft {
  const safeFrom = Math.max(0, Math.min(from, target.length));
  const cloneParts: Record<Part, PostPart> = {
    english: { ...draft.parts.english },
    pinyin: { ...draft.parts.pinyin },
    reply: { ...draft.parts.reply },
  };
  const cloneInputs: MailEvidence['inputs'] | undefined = draft.inputs
    ? {
        english: draft.inputs.english.map((e) => [...e] as MailInput),
        pinyin: draft.inputs.pinyin.map((e) => [...e] as MailInput),
        reply: draft.inputs.reply.map((e) => [...e] as MailInput),
      }
    : undefined;

  // 用于同步恢复连击状态：先复原当前 part 之前已走完的段，再截断当前 part。
  const probe: MailDraft = {
    edition: draft.edition,
    seed: draft.seed,
    choice: draft.choice,
    run: { ...draft.run },
    recent: [...draft.recent],
    step: part,
    wrong: false,
    combo: 0,
    best: 0,
    parts: {
      english: { ...cloneParts.english },
      pinyin: { ...cloneParts.pinyin },
      reply: { ...cloneParts.reply },
    },
  };

  if (safeFrom === 0) {
    cloneParts[part] = blankPart();
    if (cloneInputs) cloneInputs[part] = [];
    // 若重练第一段，连击与最高连击归零；否则保留此前已完成段落的最大值并归零当前连击。
    const best =
      part === 'english'
        ? 0
        : Math.max(0, ...PARTS.slice(0, PARTS.indexOf(part)).map((p) => cloneParts[p].first));
    return {
      ...draft,
      run: { ...draft.run },
      recent: [...draft.recent],
      step: part,
      gate: false,
      wrong: false,
      combo: 0,
      best: Math.min(draft.best, best),
      parts: cloneParts,
      ...(cloneInputs && { inputs: cloneInputs }),
    };
  }

  if (cloneInputs) {
    probe.parts[part] = blankPart();
    const keptInputs: MailInput[] = [];
    for (const [at, ms, rawInput] of cloneInputs[part]) {
      const before = probe.parts[part].chars;
      if (before >= safeFrom) break;
      let matched = 0;
      while (
        matched < rawInput.length &&
        before + matched < target.length &&
        rawInput[matched] === target[before + matched]
      ) {
        matched++;
      }
      if (
        before + matched > safeFrom ||
        (before + matched === safeFrom && matched < rawInput.length)
      ) {
        const sliced = rawInput.slice(0, safeFrom - before);
        if (sliced.length > 0) {
          typeMail(probe, part, target, sliced, ms);
          keptInputs.push([at, ms, sliced]);
        }
        break;
      }
      typeMail(probe, part, target, rawInput, ms);
      keptInputs.push([at, ms, rawInput]);
    }
    cloneParts[part] = probe.parts[part];
    cloneInputs[part] = keptInputs;
  } else {
    const prev = cloneParts[part];
    cloneParts[part] = {
      ...prev,
      chars: Math.min(prev.chars, safeFrom),
      first: Math.min(prev.first, safeFrom),
    };
    probe.combo = 0;
    probe.wrong = false;
  }

  const priorBest = PARTS.slice(0, PARTS.indexOf(part)).reduce(
    (max, p) => Math.max(max, cloneParts[p].first),
    0,
  );
  return {
    ...draft,
    run: { ...draft.run },
    recent: [...draft.recent],
    step: part,
    gate: false,
    wrong: probe.wrong,
    combo: probe.combo,
    best: Math.max(probe.best, Math.min(draft.best, priorBest)),
    parts: cloneParts,
    ...(cloneInputs && { inputs: cloneInputs }),
  };
}
