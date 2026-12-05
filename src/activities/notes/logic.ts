// 定向纸条、拆信凭证和邮票共用同一套规则。by AI.Coding
import { ACTIVITY_MAX_MS, type Activity, type FamilyItem } from '../types';

export const NOTE_MAX = 80;
export const TEMPLATES = [
  '谢谢你今天陪我练字！',
  '今天也要记得看看窗外呀。',
  '猜猜我最喜欢哪座小岛？',
];
const ID = /^[a-z0-9][a-z0-9_-]{0,79}$/i;
export type Note = { to: string; text: string } & (
  { replyTo?: never; mode?: never } | { replyTo: string; mode: 'copy' | 'reply' }
);

/** 统一首尾空白和全角标点，保留其余文字。 */
export function copyText(text: string) {
  return text.normalize('NFKC').trim();
}

/** 读取根纸条、抄写回执或回信。 */
export function readNote(value: unknown): Note | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return;
  const { to, text, replyTo, mode } = value as Record<string, unknown>;
  if (
    typeof to !== 'string' ||
    !ID.test(to) ||
    typeof text !== 'string' ||
    !text.trim() ||
    text.length > NOTE_MAX
  )
    return;
  if (replyTo === undefined && mode === undefined) return { to, text };
  if (typeof replyTo === 'string' && ID.test(replyTo) && (mode === 'copy' || mode === 'reply'))
    return { to, text, replyTo, mode };
}

/** 回执属于收信人，回信只能寄回原发件人。 */
export function validAnswer(note: Note, memberId: string, source: FamilyItem | undefined) {
  const original = source?.type === 'note' && !source.deleted ? readNote(source.json) : undefined;
  return (
    !!source &&
    !!original &&
    original.mode !== 'copy' &&
    original.to === memberId &&
    source.memberId === note.to &&
    (note.mode === 'reply' ||
      (note.mode === 'copy' && copyText(original.text) === copyText(note.text)))
  );
}

export const activity: Activity = {
  id: 'notes',
  version: 2,
  creativeVersions: { 1: validateNoteCreation },
  title: '家庭纸条',
  icon: '💌',
  desc: '打一遍纸条，或者给家人回一句。',
  category: 'family',
  unlock: (ctx) => ctx.cleared('3-6'),
  unlockHint: '通关 3-6 后开放',
  scoring: 'creative',
  durationMs: ACTIVITY_MAX_MS,
  dailyLimit: 8,
  ranked: false,
  coins: { perRun: ({ passed }) => (passed ? 2 : 0), dailyFullCap: 1 },
  familyItems: {
    note: {
      access: 'member',
      maxItems: 120,
      validate(value, ctx) {
        const note = readNote(value);
        if (!note || ctx.previous || note.to === ctx.memberId || !ctx.hasMember(note.to))
          return false;
        return note.replyTo
          ? validAnswer(note, ctx.memberId, ctx.familyItem(note.replyTo))
          : ctx.pin;
      },
    },
  },
  validateCreation: validateNoteCreation,
  collections: {
    stamp: {
      label: (id) => `家庭纸条邮票 · ${id.slice(-6)}`,
      earn: (evidence, result) => {
        const note = evidence.payload;
        return result.passed && typeof note === 'string' && note.length <= 75
          ? [`note-${note}`]
          : [];
      },
      accepts: (id) => id.startsWith('note-') && ID.test(id.slice(5)),
    },
  },
};

/** 回执和当局保存的纸条使用同一编号。 */
function validateNoteCreation(payload: unknown, ctx: import('../types').ActivityContext) {
  if (!ctx.identity || typeof payload !== 'string' || !ID.test(payload)) return null;
  const item = ctx.familyItem(ctx.identity.runId);
  if (!item || item.type !== 'note' || item.deleted || item.memberId !== ctx.identity.memberId)
    return null;
  const note = readNote(item.json);
  if (
    !note?.replyTo ||
    note.replyTo !== payload ||
    !validAnswer(note, item.memberId, ctx.familyItem(note.replyTo))
  )
    return null;
  return { score: 0, chars: [...note.text.trim()].length, passed: true };
}
