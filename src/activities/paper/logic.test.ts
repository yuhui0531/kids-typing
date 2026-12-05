// 群岛小报的每日三词命题、创作校验与家庭墙条目解析测试。
import { describe, expect, it } from 'vitest';
import { replayActivity } from '../index';
import type { FamilyItem } from '../types';
import {
  PAPER_COINS,
  PAPER_MAX_CHARS,
  PAPER_MIN_CHARS,
  countPaperChars,
  dailyPrompts,
  emptyPaperDraft,
  matchPromptWords,
  paper,
  parsePaperCreation,
  restorePaperDraft,
  toPaperCreation,
  validatePaperPayload,
} from './logic';

const ctx = {
  cleared: (id: string) => id === '6-4',
  learnedKeys: [],
  familyItem: () => undefined,
};

const validDraft = {
  date: '2026-12-06',
  title: '雾夜里的发光贝壳',
  text: '小八带着会唱歌的发光贝壳来到彩虹码头，海风吹过灯塔，大家一起听见了远方海豚的晚安歌。',
  frame: 'wave' as const,
  stamp: 'harbor' as const,
  stickers: ['octo', 'shell'] as ('octo' | 'shell')[],
};

describe('群岛小报 logic', () => {
  it('按日期确定性生成每日三词命题，不同日期有变化', () => {
    const a1 = dailyPrompts('2026-12-06');
    const a2 = dailyPrompts('2026-12-06');
    const b = dailyPrompts('2026-12-07');
    expect(a1).toEqual(a2);
    expect(a1.map((w) => w.tag)).toEqual(['who', 'where', 'what']);
    expect(a1.map((w) => w.zh)).not.toEqual(b.map((w) => w.zh));
  });

  it('校验合法中文与英文作品，拒绝过短、过长、灌水与非法装扮', () => {
    const cn = validatePaperPayload(validDraft);
    expect(cn).toEqual({ score: 0, chars: countPaperChars(validDraft.text), passed: true });
    expect(cn!.chars).toBeGreaterThanOrEqual(PAPER_MIN_CHARS);

    const en = validatePaperPayload({
      ...validDraft,
      title: 'Sea Mail',
      text: 'The little octopus found a glowing shell on the sunny beach and sent a postcard home.',
    });
    expect(en?.passed).toBe(true);

    // 过短
    expect(validatePaperPayload({ ...validDraft, text: '太短啦只有九个字。' })).toBeNull();
    // 过长
    expect(validatePaperPayload({ ...validDraft, text: '海岛故事真有趣！'.repeat(30) })).toBeNull();
    expect(countPaperChars('海岛故事真有趣！'.repeat(30))).toBeGreaterThan(PAPER_MAX_CHARS);
    // 重复字符灌水
    expect(validatePaperPayload({ ...validDraft, text: '啊'.repeat(40) })).toBeNull();
    // 空标题或过长标题
    expect(validatePaperPayload({ ...validDraft, title: '   ' })).toBeNull();
    expect(validatePaperPayload({ ...validDraft, title: '很长的标题'.repeat(8) })).toBeNull();
    // 非法日期、边框、邮戳、贴纸
    expect(validatePaperPayload({ ...validDraft, date: '2026-99-99' })).toBeNull();
    expect(validatePaperPayload({ ...validDraft, frame: 'gold' })).toBeNull();
    expect(validatePaperPayload({ ...validDraft, stamp: 'royal' })).toBeNull();
    expect(validatePaperPayload({ ...validDraft, stickers: ['octo', 'octo'] })).toBeNull();
    expect(
      validatePaperPayload({
        ...validDraft,
        stickers: ['octo', 'shell', 'boat', 'crab', 'whale'],
      }),
    ).toBeNull();
  });

  it('支持通过 replayActivity 校验解锁与奖励', () => {
    const locked = replayActivity(
      paper,
      { activityVer: 1, seed: 1, params: '2026-12-06', payload: validDraft },
      12_000,
      { ...ctx, cleared: () => false },
    );
    expect(locked).toBeNull();

    const ok = replayActivity(
      paper,
      { activityVer: 1, seed: 1, params: '2026-12-06', payload: validDraft },
      45_000,
      ctx,
    );
    expect(ok).toEqual({ score: 0, chars: countPaperChars(validDraft.text), passed: true });
    expect(paper.coins.perRun(ok!)).toBe(PAPER_COINS);
    expect(paper.dailyLimit).toBe(1);
    expect(paper.ranked).toBe(false);
  });

  it('能点亮正文用到的灵感词，并安全恢复存档与解析 family_items', () => {
    const prompts = dailyPrompts('2026-12-06');
    const matched = matchPromptWords(
      prompts[0].zh,
      `今天在 ${prompts[1].en} 发现了一个惊喜`,
      prompts,
    );
    expect(matched).toEqual([true, true, false]);

    const restored = restorePaperDraft(
      { date: 'bad', title: '小故事', text: '内容', frame: 'nope', stickers: ['shell', 'bad'] },
      '2026-12-06',
    );
    expect(restored).toEqual({
      ...emptyPaperDraft('2026-12-06'),
      title: '小故事',
      text: '内容',
      stickers: ['shell'],
    });

    const creation = toPaperCreation(validDraft, true, '小明');
    const item: FamilyItem = {
      id: 'paper-1',
      familyId: 'fam-1',
      memberId: 'mem-1',
      type: 'creation',
      json: creation,
      ver: 1,
      createdAt: 1000,
      updatedAt: 2000,
      deleted: false,
    };
    const parsed = parsePaperCreation(item);
    expect(parsed?.data.shared).toBe(true);
    expect(parsed?.data.authorName).toBe('小明');
    expect(parsed?.data.words).toHaveLength(3);

    // 其他玩法存入的 creation 条目不会被误识别
    expect(parsePaperCreation({ ...item, json: { text: '迷宫画图' } })).toBeNull();
    expect(parsePaperCreation({ ...item, deleted: true })).toBeNull();
  });
});
