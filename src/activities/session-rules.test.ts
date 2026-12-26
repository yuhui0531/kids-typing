// 码头只推荐确实操作过的存档，兼容旧局。by AI.Coding
import { expect, it } from 'vitest';
import { canRecommendDraft, lastMailAction, sortHarborDrafts } from './session-rules';
import type { ActivityRun, Json } from './types';
import { blankPart, blankMailInputs, type MailDraft } from '../engine/postcard';

/** 构造保存在本机的未完成练习。 */
function sample(id: string, payload: Json, at?: number): ActivityRun {
  return {
    id,
    payload,
    profileId: 'a',
    runId: id,
    startedAt: 7,
    elapsedMs: 200,
    lastActionAt: at,
    seed: 3,
    activityVer: 1,
    params: null,
  };
}

it('浏览过的活动、空输入、默认草稿都不挤掉真正的练习', () => {
  for (const id of [
    'cards',
    'seasons',
    'shadow-lab',
    'proofread',
    'beat',
    'notes',
    'repair',
    'paper',
    'story',
    'maze',
    'relay',
    'islands',
  ]) {
    expect(canRecommendDraft(sample(id, null)), id).toBe(false);
  }
  expect(canRecommendDraft(sample('story', { steps: [], scriptId: 'A' }))).toBe(false);
  expect(canRecommendDraft(sample('story', { steps: [], scriptId: 'cloud' }))).toBe(true);
  expect(canRecommendDraft(sample('beat', { hits: [], tempo: 'slow' }))).toBe(true);
  expect(canRecommendDraft(sample('maze', { code: '', programs: [] }))).toBe(false);
  expect(canRecommendDraft(sample('cards', []))).toBe(false);
  expect(canRecommendDraft(sample('unknown', { key: 1 }))).toBe(false);
  expect(canRecommendDraft(sample('cards', null, 98))).toBe(true);
});

it('旧存档按开局时间保底，已作答的练习按最后操作排序并隔离其他成员', () => {
  const old = sample('cards', [[80, 0, 'yes']]);
  const paper = sample('paper', { text: '一份小报' }, 44);
  const maze = sample('maze', { code: 'go 1' }, 36);
  const other = { ...old, profileId: 'b', lastActionAt: 70 };
  expect(sortHarborDrafts([old, sample('seasons', null), maze, other, paper], 'a')).toEqual([
    paper,
    maze,
    old,
  ]);
});

it('邮袋按实际输入时间参与排序，单纯翻阅和退出不更新推荐', () => {
  const mail: MailDraft = {
    seed: 1,
    choice: 0,
    run: { runId: 'r', profileId: 'a', startedAt: 11 },
    parts: { english: blankPart(), pinyin: blankPart(), reply: blankPart() },
    step: 'english',
    wrong: false,
    recent: [],
    combo: 0,
    best: 0,
    savedAt: 40,
    inputs: blankMailInputs(),
  };
  expect(lastMailAction(mail)).toBe(0);
  mail.inputs!.english.push([22, 0, 'a']);
  expect(lastMailAction(mail)).toBe(22);
  mail.savedAt = 100;
  expect(lastMailAction(mail)).toBe(22);
  mail.step = 'delivered';
  expect(lastMailAction(mail)).toBe(0);
});
