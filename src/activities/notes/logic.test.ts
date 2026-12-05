// 纸条收发、拆封证据和邮票。by AI.Coding
import { expect, it } from 'vitest';
import { ACTIVITIES, activityBadges, replayActivity } from '../index';
import type { FamilyItem, Json } from '../types';
import { activity, readNote, validAnswer } from './logic';

const note = (id: string, memberId: string, json: Json): FamilyItem => ({
  id,
  memberId,
  familyId: 'family',
  type: 'note',
  json,
  ver: 1,
  createdAt: 0,
  updatedAt: 0,
  deleted: false,
});
const original = note('original', 'adult', { to: 'child', text: '小八好！' });
const copied = { to: 'adult', text: ' 小八好! ', mode: 'copy' as const, replyTo: 'original' };
const answer = note('run', 'child', copied);
const items = new Map([
  ['original', original],
  ['run', answer],
]);
const ctx = {
  cleared: (id: string) => id === '3-6',
  learnedKeys: [],
  identity: { memberId: 'child', runId: 'run' },
  familyItem: (id: string) => items.get(id),
};

it('只有收件人能抄写或把回信寄回原作者', () => {
  const proof = readNote(copied)!;
  expect(validAnswer(proof, 'child', original)).toBe(true);
  expect(validAnswer(proof, 'other', original)).toBe(false);
  expect(validAnswer({ ...proof, text: '错字' }, 'child', original)).toBe(false);
  expect(validAnswer({ ...copied, mode: 'reply', text: '谢谢你' }, 'child', original)).toBe(true);
  expect(validAnswer({ ...proof, to: 'outsider' }, 'child', original)).toBe(false);
});

it('必须有该成员本局的回执才结算并发该纸条的邮票', () => {
  expect(ACTIVITIES.get('notes')).toBe(activity);
  const data = { activityVer: 1, seed: 7, params: null, payload: 'original' };
  const check = replayActivity(activity, data, 2000, ctx);
  expect(check).toEqual({ score: 0, chars: 4, passed: true });
  expect(activityBadges(activity, data, check!)).toEqual(['stamp:note-original']);
  expect(replayActivity(activity, data, 2000, { ...ctx, cleared: () => false })).toBeNull();
  expect(
    replayActivity(activity, data, 2000, {
      ...ctx,
      identity: { memberId: 'child', runId: 'other' },
    }),
  ).toBeNull();
  expect(replayActivity(activity, { ...data, payload: 'other' }, 2000, ctx)).toBeNull();
});

it('根纸条需要 PIN，回信与回执需要收件人和已有原件', () => {
  const write = activity.familyItems!.note!.validate;
  const ruleCtx = {
    id: 'id',
    familyId: 'family',
    memberId: 'child',
    pin: false,
    now: 0,
    previous: undefined,
    familyItem: ctx.familyItem,
    hasMember: (id: string) => ['adult', 'child'].includes(id),
    records: () => [],
  };
  expect(write(original.json, ruleCtx)).toBe(false);
  expect(write(original.json, { ...ruleCtx, pin: true })).toBe(false);
  expect(write(original.json, { ...ruleCtx, memberId: 'adult', pin: true })).toBe(true);
  expect(write({ to: 'outsider', text: '你好' }, { ...ruleCtx, pin: true })).toBe(false);
  expect(write(copied, ruleCtx)).toBe(true);
  expect(write(copied, { ...ruleCtx, familyItem: () => undefined })).toBe(false);
  expect(write(copied, { ...ruleCtx, previous: answer })).toBe(false);
});
