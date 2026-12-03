import { expect, it } from 'vitest';
import { LESSONS, seeded } from '../src/content/lessons';
import { checkContent } from './check-content';

it('check-content：每节课素材合格', () => {
  expect(checkContent()).toEqual([]);
});

it('基础键位、大小写、数字、标点和句段课都能抽出不同题目', () => {
  for (const lesson of LESSONS.filter((l) => l.unit >= 1 && l.unit <= 7)) {
    expect(lesson.gen, lesson.id).toBeDefined();
    const texts = Array.from({ length: 10 }, (_, i) => lesson.gen!(seeded(i)).text);
    expect(new Set(texts).size, lesson.id).toBeGreaterThan(1);
  }
});
