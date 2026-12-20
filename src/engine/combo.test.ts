import { describe, expect, it } from 'vitest';
import { coinsFor, coinsForRun, ComboTracker, normalizeWear, scoreRun, SHOP } from './combo';
import type { KeyObservation } from './session';
import { keyboardSound } from './keyboard-sounds';

const key = (k = 'a', ms?: number, confusions: string[] = []): KeyObservation => ({
  key: k,
  ms,
  err: confusions.length > 0,
  confusions,
});
const run = (
  observations: KeyObservation[],
  options: Partial<Parameters<typeof scoreRun>[0]> = {},
) => scoreRun({ observations, complete: true, ...options });

describe('衣橱', () => {
  it('各分类商品 ID 唯一，姿势、音效和背景特效各自符合定价', () => {
    expect(new Set(SHOP.map((item) => item.id)).size).toBe(SHOP.length);
    const slots = [
      'head',
      'face',
      'neck',
      'hand',
      'color',
      'keycap',
      'keyboard',
      'pose',
      'sound',
      'effect',
    ];
    expect(new Set(SHOP.map((item) => item.slot))).toEqual(new Set(slots));
    for (const slot of slots) {
      expect(SHOP.filter((item) => item.slot === slot).length).toBeGreaterThanOrEqual(2);
    }
    expect(SHOP.filter((item) => item.slot === 'pose' && item.price === 0)).toHaveLength(2);
    expect(SHOP.filter((item) => item.slot === 'sound' && item.price === 0)).toHaveLength(4);
    for (const { id, price, slot } of SHOP) {
      expect(id).toMatch(/^[a-z]+(?:-[a-z]+)*$/);
      if ((slot === 'pose' || slot === 'sound') && price === 0) continue;
      const musicOrWeather = slot === 'sound' || slot === 'effect';
      expect(price).toBeGreaterThanOrEqual(musicOrWeather ? 100 : slot === 'pose' ? 50 : 30);
      expect(price).toBeLessThanOrEqual(musicOrWeather || slot === 'pose' ? 300 : 200);
    }
  });

  it('旧档案保留选中的轴音，单件音效包含可覆盖旧值的原音', () => {
    expect(keyboardSound(undefined, 2).id).toBe('sound-blue');
    expect(keyboardSound('sound-original', 2).tone).toBe(0);
    expect(keyboardSound('sound-crystal', 2).tone).toBe(8);
  });

  it('从旧部位搬到各自位置，保留原 ID 和键帽', () => {
    const old = Object.freeze({ head: 'goggles', prop: 'headphones', keycap: 'kelp-green' });
    expect(normalizeWear(old)).toEqual({
      face: 'goggles',
      head: 'headphones',
      keycap: 'kelp-green',
    });
    expect(normalizeWear({ head: 'goggles', prop: 'scarf' })).toEqual({
      face: 'goggles',
      neck: 'scarf',
    });
    expect(normalizeWear({ prop: 'swim-ring' })).toEqual({ neck: 'swim-ring' });
    expect(normalizeWear({ prop: 'star-wand' })).toEqual({ hand: 'star-wand' });
  });

  it('目标部位已穿时保留其装扮，兼容混合字段顺序和未知数据', () => {
    expect(normalizeWear({ head: 'straw-hat', prop: 'headphones' })).toEqual({ head: 'straw-hat' });
    expect(normalizeWear({ prop: 'headphones', head: 'crown' })).toEqual({ head: 'crown' });
    expect(normalizeWear({ head: 'goggles', face: 'round-glasses' })).toEqual({
      face: 'round-glasses',
    });
    for (const invalid of [null, [], '', { neck: 'balloon', color: 'unknown', extra: 'bow' }]) {
      expect(normalizeWear(invalid)).toEqual({});
    }
    const newWear = {
      head: 'crown',
      face: 'round-glasses',
      neck: 'bow-tie',
      hand: 'balloon',
      color: 'starry-purple',
      keycap: 'rainbow-candy',
    };
    expect(normalizeWear(newWear)).toEqual(newWear);
  });
});

describe('连击与分数', () => {
  it('倍率边界按首次按对后的连击取档', () => {
    const t = new ComboTracker();
    const results = Array.from({ length: 50 }, () => t.correct(key()));
    expect([9, 10, 24, 25, 49, 50].map((n) => results[n - 1]!.charScore)).toEqual([
      10, 12, 12, 15, 15, 20,
    ]);
  });

  it('一局内每个里程碑只奖励一次，达到 100 连也奖励', () => {
    const t = new ComboTracker();
    for (let i = 0; i < 10; i++) t.correct(key());
    expect(t.miss(true).broken).toBe(true);
    t.correct(key()); // 错字订正完成，仍是零连击
    let tenth;
    for (let i = 0; i < 10; i++) tenth = t.correct(key());
    expect(tenth).toMatchObject({ combo: 10, milestoneBonus: 0 });
    for (let i = 10; i < 100; i++) t.correct(key());
    expect(t.breakdown(1).milestone).toBe(750);
  });

  it.each([
    [0, 999999, 6],
    [1, 999999, 6],
    [2, 3000, 6],
    [3, 3001, 3],
    [4, 2001, 3],
  ])('U%i 等待 %i ms 后连击为 %i', (unit, ms, combo) => {
    const t = new ComboTracker(unit);
    for (let i = 0; i < 5; i++) t.correct(key());
    expect(t.correct(key('a', ms))).toMatchObject({ combo, timedOut: combo === 3 });
  });

  it('护盾每 20 连对获得、最多两面、首错消耗，真正断连清空充能', () => {
    const t = new ComboTracker();
    const hit = () => t.correct(key());
    const advance = (n: number) => Array.from({ length: n }, hit).at(-1);
    expect(advance(20)).toMatchObject({ shields: 1, shieldChange: 1 });
    expect(advance(20)).toMatchObject({ shields: 2, shieldChange: 1 });
    expect(advance(25)).toMatchObject({ shields: 2, shieldChange: 0 });
    expect(t.miss(true)).toMatchObject({ combo: 65, shields: 1, shieldChange: -1, broken: false });
    expect(t.miss(false)).toMatchObject({ combo: 65, shields: 1, shieldChange: 0 });
    expect(hit()).toMatchObject({ combo: 65, charScore: 0 });
    expect(t.miss(true)).toMatchObject({ shields: 0, shieldChange: -1, broken: false });
    hit();
    expect(t.miss(true)).toMatchObject({ combo: 0, broken: true });
    hit();
    expect(advance(19)).toMatchObject({ shields: 0 });
    expect(hit()).toMatchObject({ shields: 1, shieldChange: 1 });
  });

  it('满盾期间连对 19 次不充能，耗盾后重新累计 20 次', () => {
    const t = new ComboTracker();
    const hit = (n: number) => Array.from({ length: n }, () => t.correct(key())).at(-1);
    expect(hit(40)).toMatchObject({ shields: 2 });
    expect(hit(19)).toMatchObject({ shields: 2, shieldChange: 0 });
    expect(t.miss(true)).toMatchObject({ shields: 1, shieldChange: -1 });
    expect(hit(1)).toMatchObject({ shields: 1, charScore: 0 }); // 订正错字。
    expect(hit(19)).toMatchObject({ shields: 1, shieldChange: 0 });
    expect(hit(1)).toMatchObject({ shields: 2, shieldChange: 1 });
  });

  it('乱敲每次扣 10 分，总分最小为 0；未完成和引导没有分数', () => {
    expect(run([key('a', undefined, ['x', 'x', 'x']), key()])).toEqual({
      chars: 10,
      milestone: 0,
      accuracy: 150,
      perfect: 0,
      bounty: 0,
      mash: -20,
      total: 140,
    });
    expect(run([key('a', undefined, ['x', 'x'])])).toMatchObject({ total: 0, mash: -10 });
    expect(run([key()], { complete: false }).total).toBe(0);
    expect(run([key()], { enabled: false }).total).toBe(0);
  });

  it('首字没有等待时间，首次全对奖励 500 分', () => {
    expect(run([key(), key('a', 2000)], { unit: 4 })).toMatchObject({
      chars: 20,
      perfect: 500,
      accuracy: 300,
      total: 820,
    });
  });

  it('中文按词计连击，单词得分乘以汉字数，词窗累计逐字等待', () => {
    const word = (ms?: number): KeyObservation[] => [
      key('你', ms),
      { ...key('好', 0), wordEnd: true },
    ];
    const firstNine = [...word(), ...Array.from({ length: 8 }, () => word(5000)).flat()];
    expect(run([...firstNine, ...word(5000)], { ime: true })).toMatchObject({
      chars: 204,
      milestone: 50,
      total: 1054,
    });
    expect(run([...firstNine, ...word(5001)], { ime: true })).toMatchObject({
      chars: 200,
      milestone: 0,
    });
  });

  it('中文标点词在第十连按一个字计倍率和分数', () => {
    const t = new ComboTracker(10, true);
    for (let i = 0; i < 9; i++) t.correct({ ...key('爱', 100), wordEnd: true });
    expect(t.correct({ ...key('。', 100), wordEnd: true })).toMatchObject({
      combo: 10,
      charScore: 12,
      milestoneBonus: 50,
    });
    expect(t.breakdown(1).chars).toBe(102);
  });

  it('按分数版本重放 U2–U3 的赏金，U0–U1 不限时', () => {
    const words = [
      key(),
      key('b', 1800),
      key(' ', 0),
      key('c', 1801),
      key('d', 3000),
      key(' ', 0),
      key('e', 1, ['x']),
    ];
    const bounty = [
      [0, 2],
      [3, 5],
      [6, 7],
    ] as const;
    expect(run(words, { unit: 2, scoreVer: 1, bounty }).bounty).toBe(150);
    expect(run(words, { unit: 2, scoreVer: 2, bounty }).bounty).toBe(300);
    expect(run(words, { unit: 3, bounty }).bounty).toBe(300);
    expect(run(words, { unit: 4, bounty }).bounty).toBe(150);
    expect(run(words.with(4, key('d', 3001)), { unit: 2, bounty }).bounty).toBe(150);
    expect(run(words, { unit: 1, bounty }).bounty).toBe(300);
  });
});

describe('贝壳币', () => {
  const boundary = Date.UTC(2026, 11, 3, 16);
  const record = (startedAt: number, overrides = {}) => ({
    profileId: 'a',
    kind: 'lesson' as const,
    refId: '1-1',
    startedAt,
    complete: true,
    score: 1190,
    targetChars: 100,
    firstTryCorrect: 100,
    wpm: 20,
    cpm: 100,
    ...overrides,
  });

  it('按 UTC+8 衰减，首通加倍，扣掉已拥有的商品并忽略可疑与其他成员', () => {
    const rs = [
      record(boundary + 3),
      record(boundary - 1),
      record(boundary + 1),
      record(boundary + 2),
      record(boundary - 5, { suspicious: true }),
      record(boundary - 6, { profileId: 'b' }),
      record(boundary - 7, { firstTryCorrect: 40 }),
      record(boundary - 8, { complete: false }),
      record(boundary - 9, { kind: 'drill', refId: 'daily' }),
      record(boundary + 4, { kind: 'drill', refId: 'challenge' }),
    ];
    expect(coinsFor(rs, 'a')).toBe(68);
    expect(coinsFor(rs, 'a', { ['own:' + SHOP[0]!.id]: 0 })).toBe(68 - SHOP[0]!.price);
    expect(coinsFor([], 'a', { ['own:' + SHOP[0]!.id]: 0 })).toBe(0);
  });

  it('无分旧记录不占首通或全额次数，数字零分仍计次', () => {
    expect(
      coinsFor(
        [
          record(boundary, { score: null }),
          record(boundary + 1, { score: undefined }),
          record(boundary + 2),
          record(boundary + 3),
          record(boundary + 4),
        ],
        'a',
      ),
    ).toBe(35);
    expect(
      coinsFor([record(boundary, { score: 0 }), record(boundary + 1), record(boundary + 2)], 'a'),
    ).toBe(13);
  });

  it('旧课程和挑战的拒绝标记不改变首通和每日折扣顺序', () => {
    for (const mode of [
      { kind: 'lesson' as const, refId: '1-1' },
      { kind: 'drill' as const, refId: 'challenge' },
    ]) {
      const rows = ['first', 'second', 'third'].map((clientId, i) =>
        record(boundary + i, {
          ...mode,
          clientId,
          score: 500,
          ...(i < 2 && { syncRejection: 'rejected' }),
        }),
      );
      expect(['first', 'second', 'third'].map((id) => coinsForRun(rows, 'a', id))).toEqual([
        10, 5, 1,
      ]);
    }
  });

  it('单局按开始时间、同毫秒的分数和编号发币，跨日恢复全额', () => {
    const rows = [
      record(boundary - 1, { clientId: 'b' }),
      record(boundary - 1, { clientId: 'a' }),
      record(boundary - 1, { clientId: 'c', score: 1590 }),
      record(boundary, { clientId: 'next-day' }),
      record(boundary, { clientId: 'challenge', kind: 'drill', refId: 'challenge' }),
      record(boundary, { clientId: 'zero', score: 99 }),
      record(boundary, { clientId: 'suspect', suspicious: true }),
      record(boundary, { clientId: 'other', profileId: 'b' }),
      record(boundary, {
        clientId: 'failed',
        kind: 'drill',
        refId: 'challenge',
        firstTryCorrect: 89,
      }),
      record(boundary, { clientId: 'old', score: null }),
    ];
    expect(
      [
        'a',
        'b',
        'c',
        'next-day',
        'challenge',
        'zero',
        'suspect',
        'other',
        'failed',
        'old',
        'missing',
      ].map((id) => coinsForRun(rows, 'a', id)),
    ).toEqual([22, 11, 3, 11, 22, 0, 0, 0, 0, 0, 0]);
  });
});
