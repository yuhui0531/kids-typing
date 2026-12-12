// 新题面的教学范围、难度和家庭接力重放。by AI.Coding
import { describe, expect, it } from 'vitest';
import { fingerFor, keyFor } from '../../engine/fingers';
import { rows } from '../../engine/layout';
import { checkActivityEvidence } from '../index';
import { challengeTracks } from './challenges';
import { islandNames, tracks } from './content';
import { activity, ISLAND_KEY, ISLAND_MAX_MS, MAX_ISLAND_KEYS } from './logic';

describe('海岛长关题库', () => {
  it('保留两条航线的关名和教学片段，题面互不重复，两个平台都能按指法输入', () => {
    const unique = new Set<string>();
    const alphabet = new Set<string>();
    expect(challengeTracks).toHaveLength(2);
    for (const [difficulty, track] of challengeTracks.entries()) {
      expect(track).toHaveLength(islandNames.length);
      for (const [island, course] of track.entries()) {
        const original = tracks[difficulty]![island]!;
        expect(course.skill).toBe(original.skill);
        expect(course.levels).toHaveLength(12);
        for (const [level, [title, text, tip]] of course.levels.entries()) {
          const [name, example, hint] = original.levels[level]!;
          expect([title, tip]).toEqual([name, hint]);
          expect(text, title).toContain(example);
          expect(text, title).not.toMatch(/^ | {2}| $/);
          expect(unique.has(text), title).toBe(false);
          unique.add(text);
          // 拼接同一个短串多次得到的题面，错开一个周期后仍能在两个副本中找到。
          expect((text + text).slice(1, -1), title).not.toContain(text);
          for (const key of text) alphabet.add(key);
        }
      }
    }
    const keyboards = [rows('win'), rows('mac')].map((layout) => layout.flat());
    for (const key of alphabet) {
      const target = keyFor(key)!;
      expect(key).toMatch(ISLAND_KEY);
      expect(target.shift).toBeUndefined();
      expect(fingerFor(target.code)).toBeDefined();
      for (const keyboard of keyboards) {
        const label = keyboard.find((item) => item.code === target.code)?.label;
        expect(label).toBe(key === ' ' ? '空格' : key.toUpperCase());
      }
    }
  });

  it('每组四关逐渐加长，三个综合关依次加长，同一关的进阶题比轻松题更长', () => {
    for (const [difficulty, track] of challengeTracks.entries()) {
      for (const [island, { levels }] of track.entries()) {
        for (const [level, [title, text]] of levels.entries()) {
          expect(text.replaceAll(' ', '').length, title).toBeGreaterThanOrEqual(100);
          expect(text.length, title).toBeGreaterThanOrEqual(difficulty ? 140 : 100);
          expect(text.length, title).toBeLessThanOrEqual(difficulty ? 230 : 155);
          if (level % 4) expect(text.length, title).toBeGreaterThan(levels[level - 1]![1].length);
          if (level >= 4 && level % 4 === 3)
            expect(text.length, title).toBeGreaterThan(levels[level - 4]![1].length);
          if (difficulty)
            expect(text.length, title).toBeGreaterThan(
              challengeTracks[0][island]!.levels[level]![1].length,
            );
        }
      }
    }
  });

  it('起步只按已引入的指法键，回程不越排，星灯礁每一拍都要换手', () => {
    const beginner = challengeTracks[0];
    const allowed = new Set<string>();
    for (const island of [0, 1, 2, 3]) {
      for (const [level, [title, text]] of beginner[island]!.levels.entries()) {
        for (const key of tracks[0][island]!.levels[level]![1]) allowed.add(key);
        expect(
          [...text].every((key) => allowed.has(key)),
          title,
        ).toBe(true);
        if (island === 3) {
          const hands = [...text].map((ch) => fingerFor(keyFor(ch)!.code)!.hand).join('');
          expect(hands, title).not.toMatch(/LL|RR/);
        }
      }
    }
  });

  it('恐龙岛规律题保持数字分组，单脚跳只走奇数，双脚跳只走偶数', () => {
    const { levels } = challengeTracks[0][5]!;
    for (const [, text] of levels) expect(text).toMatch(/^[0-9 ]+$/);
    expect(levels[8]![1]).toMatch(/^[13579 ]+$/);
    expect(levels[9]![1]).toMatch(/^[02468 ]+$/);
  });

  it('每关都能用家庭接力的成员身份慢速完成，且有足够的纠错余量', () => {
    const relay = { id: crypto.randomUUID(), members: ['alpha', 'bravo'], leg: 1 };
    const ctx = {
      learnedKeys: ['f', 'j'],
      cleared: (id: string) => id === '1-1',
      familyItem: () => undefined,
      identity: { memberId: 'bravo', runId: 'run' },
    };
    for (const [difficulty, track] of challengeTracks.entries()) {
      // 以轻松每键 3 秒、进阶每键 2 秒构造可重放的接力，不给孩子另设速度门槛。
      const interval = difficulty ? 2000 : 3000;
      for (const [island, { levels }] of track.entries()) {
        for (const [level, [title, text]] of levels.entries()) {
          const params = { difficulty, island, level, relay };
          const elapsed = interval * text.length;
          expect(elapsed, title).toBeLessThan(ISLAND_MAX_MS);
          expect(text.length * 2, title).toBeLessThan(MAX_ISLAND_KEYS);
          const evidence = {
            params,
            activityVer: 2,
            seed: 1,
            payload: [...text].map((ch, i) => [interval * (i + 1), ch]),
          };
          expect(activity.uploadParams!(params, ctx), title).toBe(true);
          expect(checkActivityEvidence(activity, evidence, elapsed, ctx), title).toMatchObject({
            suspicious: false,
            result: { passed: true, chars: text.length, score: 100 },
          });
        }
      }
    }
  });
});
