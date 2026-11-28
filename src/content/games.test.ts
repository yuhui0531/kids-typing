import { describe, expect, it } from 'vitest';
import { LESSONS } from './lessons';
import { GAMES, mathItem, seeded } from './games';

const learnedAfter = (id: string) => LESSONS.find((l) => l.id === id)!.learned;

describe('games', () => {
  it('算术题答案正确，前两关答案是一位数', () => {
    const rng = seeded(1);
    for (let level = 1; level <= 10; level++)
      for (let i = 0; i < 50; i++) {
        const { show, answer } = mathItem(level, rng);
        const [a, op, b] = show.split(/([+-])/);
        expect(op === '+' ? +a! + +b! : +a! - +b!).toBe(+answer);
        expect(+answer).toBeGreaterThan(0);
        if (level <= 2) expect(answer).toHaveLength(1);
      }
  });

  it('每种玩法解锁时，要打的字都是已经学过的键', () => {
    for (const g of GAMES) {
      const learned = new Set(learnedAfter(g.unlockAfter));
      const rng = seeded(7);
      for (let level = 1; level <= 12; level++)
        for (let i = 0; i < 30; i++) {
          const { answer } = g.next(level, [...learned], rng);
          expect(answer.length, g.id).toBeGreaterThan(0);
          for (const c of answer) expect(learned.has(c), `${g.id}: ${answer}`).toBe(true);
        }
    }
  });

  it('越往后越快、越密', () => {
    for (const g of GAMES) {
      expect(g.speed(5)).toBeGreaterThan(g.speed(1));
      expect(g.spawnEvery(5)).toBeLessThan(g.spawnEvery(1));
    }
  });
});
