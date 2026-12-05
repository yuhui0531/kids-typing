// 知识卡包闯关：内置卡包规模与质量、家长粘贴解析、重放与图鉴测试。
import { describe, expect, it } from 'vitest';
import { ACTIVITIES, activityBadges, FAMILY_ITEM_RULES, replayActivity } from '../index';
import type { ActivityContext, FamilyItem } from '../types';
import { ENGLISH_G12, ENGLISH_G34, ENGLISH_G56 } from '../../content/packs/cards-english';
import { IDIOM_CARDS } from '../../content/packs/cards-idioms';
import { POETRY_CARDS } from '../../content/packs/cards-poetry';
import { SCIENCE_CARDS } from '../../content/packs/cards-science';
import {
  buildCards,
  CARD_MS,
  cardsActivity,
  isValidPackJson,
  replayCards,
  verifyCards,
  type CardAttempt,
} from './logic';
import { inferPackMode, parsePastedCards } from './parse';

function makeCtx(clearedIds: string[] = ['3-6'], items: FamilyItem[] = []): ActivityContext {
  const set = new Set(clearedIds);
  const byId = new Map(items.map((it) => [it.id, it]));
  return {
    cleared: (id) => set.has(id),
    learnedKeys: [...'abcdefghijklmnopqrstuvwxyz ,./'],
    familyItem: (id) => byId.get(id),
  };
}

describe('知识卡包内置题库', () => {
  it('数量满足硬性指标且无重复答案', () => {
    // 小学古诗下一句 ≥40 首不同篇目
    expect(POETRY_CARDS.length).toBeGreaterThanOrEqual(40);
    expect(new Set(POETRY_CARDS.map((p) => p.title)).size).toBeGreaterThanOrEqual(40);
    expect(POETRY_CARDS.every((p) => p.prompt.length >= 4 && p.answer.length >= 4)).toBe(true);

    // 常见成语 ≥150 个，全部 4 字且无重复
    expect(IDIOM_CARDS.length).toBeGreaterThanOrEqual(150);
    expect(new Set(IDIOM_CARDS.map((c) => c.answer)).size).toBe(IDIOM_CARDS.length);
    expect(IDIOM_CARDS.every((c) => [...c.answer].length === 4)).toBe(true);

    // 小学英语单词 ≥300 个，三档分级且全局无重复
    const allEn = [...ENGLISH_G12, ...ENGLISH_G34, ...ENGLISH_G56];
    expect(allEn.length).toBeGreaterThanOrEqual(300);
    expect(ENGLISH_G12.length).toBeGreaterThanOrEqual(100);
    expect(ENGLISH_G34.length).toBeGreaterThanOrEqual(100);
    expect(ENGLISH_G56.length).toBeGreaterThanOrEqual(100);
    expect(new Set(allEn.map((e) => e.word)).size).toBe(allEn.length);
    expect(allEn.every((e) => /^[a-z]+$/.test(e.word) && e.zh.length > 0)).toBe(true);

    // 简单百科判断 ≥80 题，真假均衡且均有科普解释
    expect(SCIENCE_CARDS.length).toBeGreaterThanOrEqual(80);
    expect(new Set(SCIENCE_CARDS.map((s) => s.statement)).size).toBe(SCIENCE_CARDS.length);
    expect(SCIENCE_CARDS.filter((s) => s.truth).length).toBeGreaterThan(20);
    expect(SCIENCE_CARDS.filter((s) => !s.truth).length).toBeGreaterThan(20);
    expect(SCIENCE_CARDS.every((s) => s.explain.length >= 5)).toBe(true);
  });
});

describe('家长粘贴文本解析与 pack 校验', () => {
  it('支持单词表、古诗句、竖线问答和顿号生词表', () => {
    const en = parsePastedCards('1. apple 苹果\n2. banana: 香蕉\n书本 book');
    expect(en).toEqual([
      { q: '苹果', a: 'apple' },
      { q: '香蕉', a: 'banana' },
      { q: '书本', a: 'book' },
    ]);
    expect(inferPackMode(en)).toBe('en');

    const poetry = parsePastedCards('床前明月光，疑是地上霜。\n白日依山尽，黄河入海流。');
    expect(poetry).toEqual([
      { q: '床前明月光', a: '疑是地上霜' },
      { q: '白日依山尽', a: '黄河入海流' },
    ]);
    expect(inferPackMode(poetry)).toBe('zh');

    const words = parsePastedCards('春暖花开、鸟语花香、山清水秀');
    expect(words).toHaveLength(3);
    expect(words[0]).toEqual({ q: '请打出：春暖花开', a: '春暖花开' });

    const tf = parsePastedCards('地球绕太阳转 | 对\n月亮自己发光 | 错');
    expect(inferPackMode(tf)).toBe('tf');
  });

  it('兼容字符串简写与对象格式，拒绝非法 pack', () => {
    expect(isValidPackJson({ title: '词语', cards: ['海岛'] })).toBe(false);
    expect(isValidPackJson({ title: '词语', cards: ['海岛', '小八', '鲸鱼', '珊瑚'] })).toBe(true);
    expect(
      isValidPackJson({
        title: '单词',
        mode: 'en',
        cards: [{ q: '猫', a: 'cat' }, 'dog', 'whale', 'sun'],
      }),
    ).toBe(true);
    expect(isValidPackJson({ title: '', cards: ['海岛'] })).toBe(false);
    expect(isValidPackJson({ title: '空包', cards: [] })).toBe(false);
    expect(isValidPackJson({ title: '超长', cards: ['海'.repeat(50)] })).toBe(false);
    expect(FAMILY_ITEM_RULES.get('pack')?.access).toBe('parent');
  });
});

describe('知识卡包重放与图鉴', () => {
  it('同种子确定抽题，中文卡包要求通关 10-1', () => {
    expect(ACTIVITIES.get('cards')).toBe(cardsActivity);
    const ctx36 = makeCtx(['3-6']);
    const ctx10 = makeCtx(['3-6', '10-1']);

    const en1 = buildCards(77, { kind: 'builtin', packId: 'en-g12' }, ctx36)!;
    const en2 = buildCards(77, { kind: 'builtin', packId: 'en-g12' }, ctx36)!;
    expect(en1).toEqual(en2);
    expect(en1.cards).toHaveLength(10);

    expect(buildCards(77, { kind: 'builtin', packId: 'poetry' }, ctx36)).toBeNull();
    expect(buildCards(77, { kind: 'builtin', packId: 'idioms' }, ctx36)).toBeNull();
    expect(buildCards(77, { kind: 'builtin', packId: 'poetry' }, ctx10)?.cards).toHaveLength(10);
    expect(buildCards(77, { kind: 'builtin', packId: 'unknown' }, ctx10)).toBeNull();
  });

  it('英语模式按序答对、暂停续玩、点亮 card 图鉴，并拒绝超速与未完成提前结算', () => {
    const ctx = makeCtx(['3-6']);
    const params = { kind: 'builtin', packId: 'en-g12' } as const;
    const task = buildCards(123, params, ctx)!;

    // 中途暂停检查点：只答前 3 张
    const mid: CardAttempt[] = [
      [1000, 0, 'wrong'],
      [2000, 0, task.cards[0]!.answer.toUpperCase()],
      [3500, 1, task.cards[1]!.answer],
      [5000, 2, ''], // 跳过第 3 张
    ];
    expect(replayCards(task, mid, 5500)).toMatchObject({
      index: 3,
      correct: 2,
      wrong: 1,
      skipped: 1,
    });
    // 未答完且时间未到不能结算
    expect(verifyCards(task, mid, 5500)).toBeNull();
    // 间隔小于 80ms 视为无效
    expect(
      verifyCards(
        task,
        [
          [100, 0, task.cards[0]!.answer],
          [120, 1, task.cards[1]!.answer],
        ],
        CARD_MS,
      ),
    ).toBeNull();

    // 续玩答完剩余卡片
    const full: CardAttempt[] = [
      ...mid,
      ...task.cards.slice(3).map((c, i): CardAttempt => [7000 + i * 1500, i + 3, c.answer]),
    ];
    const result = verifyCards(task, full, 25_000)!;
    expect(result.passed).toBe(true);
    expect(result.chars).toBeGreaterThan(20);
    expect(result.score).toBeGreaterThan(200);

    const badges = activityBadges(
      cardsActivity,
      { activityVer: 1, seed: 123, params, payload: full },
      result,
    );
    expect(badges.length).toBeGreaterThan(0);
    expect(badges.every((b) => b.startsWith('card:en_g12_'))).toBe(true);
  });

  it('百科判断支持 y/n 和 对/错，答错直接进入下一题', () => {
    const ctx = makeCtx(['3-6']);
    const task = buildCards(9, { kind: 'builtin', packId: 'science' }, ctx)!;
    const payload: CardAttempt[] = task.cards.map((c, i) => [
      500 + i * 1000,
      i,
      i === 0 ? (c.truth ? '错' : '对') : c.truth ? 'y' : 'n',
    ]);
    const res = verifyCards(task, payload, 15_000)!;
    expect(res.passed).toBe(true);
    expect(res.chars).toBe(9);
  });

  it('家长自定义卡包按 ID+ver 重放，已删除或版本不匹配时拒绝', () => {
    const packItem: FamilyItem = {
      id: 'pack-demo1',
      familyId: 'fam1',
      memberId: 'm1',
      type: 'pack',
      ver: 2,
      createdAt: 100,
      updatedAt: 200,
      deleted: false,
      json: {
        title: '单元词语',
        mode: 'zh',
        cards: [
          { q: '春天的花', a: '春暖花开' },
          { q: '认真学习', a: '专心致志' },
          { q: '坚持努力', a: '水滴石穿' },
          { q: '勤奋读书', a: '手不释卷' },
        ],
      },
    };
    // 中文自定义包需要 10-1
    expect(
      buildCards(5, { kind: 'custom', packId: 'pack-demo1', ver: 2 }, makeCtx(['3-6'], [packItem])),
    ).toBeNull();
    // 版本不匹配拒绝
    expect(
      buildCards(
        5,
        { kind: 'custom', packId: 'pack-demo1', ver: 1 },
        makeCtx(['3-6', '10-1'], [packItem]),
      ),
    ).toBeNull();
    // 删除墓碑拒绝
    expect(
      buildCards(
        5,
        { kind: 'custom', packId: 'pack-demo1', ver: 2 },
        makeCtx(['3-6', '10-1'], [{ ...packItem, deleted: true }]),
      ),
    ).toBeNull();

    const ctx = makeCtx(['3-6', '10-1'], [packItem]);
    const task = buildCards(5, { kind: 'custom', packId: 'pack-demo1', ver: 2 }, ctx)!;
    expect(task.cards).toHaveLength(4);
    const payload: CardAttempt[] = task.cards.map((c, i) => [1000 + i * 2000, i, c.answer]);
    const res = replayActivity(
      cardsActivity,
      {
        activityVer: 1,
        seed: 5,
        params: { kind: 'custom', packId: 'pack-demo1', ver: 2 },
        payload,
      },
      10_000,
      ctx,
    )!;
    expect(res).toMatchObject({ passed: true, chars: 16 });
    expect(
      activityBadges(
        cardsActivity,
        {
          activityVer: 1,
          seed: 5,
          params: { kind: 'custom', packId: 'pack-demo1', ver: 2 },
          payload,
        },
        res,
      ),
    ).toEqual(['card:custom_pack']);
  });
});
