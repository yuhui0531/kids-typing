// 自制卡包与码头捷径的边界回归。by AI.Coding
import { expect, it } from 'vitest';
import { copyPack, inspectCards, newPackDraft, SAMPLES } from './parse';
import {
  bestFamilyPack,
  buildCards,
  familyPackShelf,
  isValidPackJson,
  matchesFamilyPack,
} from './logic';
import type { ActivityContext, FamilyItem } from '../types';

it('三套模板都可直接保存，三张不行，四张可用', () => {
  for (const draft of Object.values(SAMPLES)) {
    const { rows, issues } = inspectCards({ ...newPackDraft(), ...draft });
    expect(issues).toEqual([]);
    const json = { title: draft.title, cards: rows.map((row) => row.card) };
    expect(isValidPackJson(json)).toBe(true);
    expect(isValidPackJson({ ...json, cards: json.cards.slice(0, 3) })).toBe(false);
    expect(isValidPackJson({ ...json, cards: json.cards.slice(0, 4) })).toBe(true);
  }
});

it('保留空行后的原始行号，重复、无答案、超长题目和答案均不静默截断', () => {
  const raw = ['a', '', 'a', '小八 | ', 'b'.repeat(41), 'x'.repeat(121) + '|海', 'c'].join('\n');
  const { rows, issues } = inspectCards({ ...newPackDraft(), raw });
  expect(rows.map((row) => row.line)).toEqual([1, 7]);
  expect(issues.map(({ line, type }) => [line, type])).toEqual([
    [3, 'duplicate'],
    [4, 'invalid'],
    [5, 'invalid'],
    [6, 'invalid'],
  ]);
});

it('第 13 张能定位，第 61 张有超限提示，移除一项后补入并可撤销', () => {
  const raw = Array.from({ length: 61 }, (_, i) => 'word' + i).join('\n');
  const draft = { ...newPackDraft(), raw };
  const { rows, issues } = inspectCards(draft);
  expect(rows).toHaveLength(60);
  expect(rows[12]?.line).toBe(13);
  expect(issues).toMatchObject([{ line: 61, type: 'overflow' }]);
  draft.removed[rows[11]!.key] = true;
  expect(inspectCards(draft).rows.at(-1)?.line).toBe(61);
  expect(inspectCards(draft).issues).toEqual([]);
  draft.removed = {};
  expect(inspectCards(draft).issues).toHaveLength(1);
});

it('复制保留原题方向、标点、模式和提示，不改动旧卡包', () => {
  const card = { q: '1. book: noun', a: '书', hint: '一个字' };
  const draft = copyPack({ title: '词汇', mode: 'zh', cards: [card, '单字'] });
  expect(draft.mode).toBe('zh');
  expect(inspectCards(draft).rows[0]?.card).toEqual(card);
  draft.raw = draft.raw.replace('书', '书本').replace('\t单字', '\t词语');
  expect(inspectCards(draft).rows.map((row) => row.card)).toEqual([
    { q: card.q, a: '书本' },
    { q: '请打出：单字', a: '词语' },
  ]);
  draft.raw = '';
  expect(card.a).toBe('书');
});

it('优先推荐最新可玩的本家庭卡包，检查解锁课、删除状态与版本', () => {
  const en: FamilyItem = {
    id: 'en',
    familyId: 'f',
    memberId: 'a',
    createdAt: 1,
    updatedAt: 1,
    ver: 2,
    deleted: false,
    type: 'pack',
    json: { title: '动物', mode: 'en', cards: ['cat', 'dog', 'fish', 'bird'] },
  };
  const zh = {
    ...en,
    id: 'zh',
    updatedAt: 2,
    json: { title: '中文', cards: ['风', '花', '雪', '月'] },
  };
  const items = [
    en,
    zh,
    { ...en, id: 'deleted', updatedAt: 10, deleted: true },
    { ...en, id: 'other', updatedAt: 11, familyId: 'other' },
  ];
  const done = new Set<string>();
  const ctx: ActivityContext = {
    cleared: (id) => done.has(id),
    learnedKeys: [],
    familyItem: (id) => items.find((item) => item.id === id),
  };
  expect(bestFamilyPack(familyPackShelf(items, 'f', ctx))?.locked).toContain('3-6');
  done.add('3-6');
  expect(bestFamilyPack(familyPackShelf([zh], 'f', ctx))?.locked).toContain('10-1');
  expect(bestFamilyPack(familyPackShelf(items, 'f', ctx))?.params.packId).toBe('en');
  done.add('10-1');
  const shelf = familyPackShelf(items, 'f', ctx);
  expect(shelf.map((info) => info.params.packId)).toEqual(['zh', 'en']);
  const pack = bestFamilyPack(shelf);
  expect(pack?.params).toEqual({ kind: 'custom', packId: 'zh', ver: 2 });
  expect(buildCards(1, pack?.params, ctx)?.title).toBe('中文');
  expect(buildCards(1, { ...pack?.params, ver: 1 }, ctx)).toBeNull();
  expect(matchesFamilyPack(pack!, { ...pack!.params, ver: 1 })).toBe(false);
  expect(matchesFamilyPack(pack!, pack!.params)).toBe(true);
});
