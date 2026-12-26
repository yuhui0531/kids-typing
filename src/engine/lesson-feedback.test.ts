// 结算与短练边界，使用真实按键序列生成错题。by AI.Coding
import { expect, it } from 'vitest';
import { LESSONS } from '../content/lessons';
import { imeWords } from '../content/words';
import { buildQuickReview, displayedSpeed, lessonAdvice } from './lesson-feedback';
import { lessonStars } from './scoring';
import { Session } from './session';

/** 百键样本默认让速度达标，便于分别验证每条门槛。 */
function outcome(first: number, target = 100) {
  return {
    firstTryCorrect: first,
    targetChars: target,
    accuracy: first / target,
    wpm: 30,
    cpm: 150,
  };
}
const basic = LESSONS.find((l) => l.id === '1-2')!;
const quiz = LESSONS.find((l) => l.id === '1-7')!;
const high = LESSONS.find((l) => l.id === '4-1')!;
const chinese = LESSONS.find((l) => l.id === '10-2')!;

it('用本轮目标数算首对差距，通关和星级提示在相同边界切换', () => {
  expect(lessonAdvice(basic, outcome(81, 103))).toMatch(/81\/103.*7 个.*85%/);
  for (const [lesson, first, stars, next] of [
    [basic, 84, 0, '85%'],
    [basic, 85, 1, '95%'],
    [high, 89, 0, '90%'],
    [high, 90, 1, '95%'],
    [high, 95, 2, '98%'],
    [high, 98, 3, ''],
  ] as const) {
    const run = outcome(first);
    expect(lessonStars(lesson, run)).toBe(stars);
    if (next) expect(lessonAdvice(lesson, run)).toContain(next);
    else expect(lessonAdvice(lesson, run)).toBeUndefined();
  }
});

it('英文小考只在准确率达标但中位反应慢时提示速度，中文和普通课不套用', () => {
  const slow = { ...outcome(100), medianMs: 1200.1 };
  expect(lessonAdvice(quiz, { ...slow, medianMs: 1200 })).toBeUndefined();
  expect(lessonAdvice(quiz, slow)).toMatch(/1.201 秒.*1.2 秒/);
  expect(lessonAdvice(quiz, { ...slow, ...outcome(78) })).toContain('85%');
  expect(lessonAdvice(basic, slow)).toBeUndefined();
  expect(lessonAdvice({ ...chinese, kind: 'quiz' }, slow)).toBeUndefined();
});

it('三星速度用词或字分别提示，不把 9.99 显示成已到 10', () => {
  expect(displayedSpeed(9.99)).toBe(9.9);
  expect(lessonAdvice(high, { ...outcome(98), wpm: 9.99 })).toMatch(/0.1 词.*10 词/);
  expect(lessonAdvice(chinese, { ...outcome(99), cpm: 14 })).toMatch(/1 字.*15 字/);
  expect(lessonAdvice(chinese, { ...outcome(99), cpm: 15 })).toBeUndefined();
});

it('按本局目标错键取前三，保留大小写，空格有基准键承接', () => {
  const target = 'K dfdd';
  const session = new Session(target);
  for (const [i, key] of [...target].entries()) {
    session.press('x', i * 200);
    session.press(key, i * 200 + 100);
  }
  const review = buildQuickReview(high, session.summary(1500));
  expect(review?.weak).toEqual(['d', 'K', ' ']);
  expect(review?.text).toBe('dfd KjK f j f');
  expect(buildQuickReview(basic, new Session('k').summary(0))).toBeUndefined();
});

it('全对的超时小考仍能短练慢键，正常通过的样本没有错键目标', () => {
  const session = new Session('fjdf');
  for (const [i, key] of [...session.target].entries()) session.press(key, i * 1300);
  const run = session.summary(4000);
  expect(buildQuickReview(quiz, run)).toMatchObject({ slow: true, weak: ['f', 'j', 'd'] });
  expect(buildQuickReview(basic, run)).toBeUndefined();
});

it('中文按本局实际词边界重练，合并重复全词并保留拼音', () => {
  const words = imeWords('你好 ni hao|妈妈 ma ma|你好 ni hao|老师 lao shi');
  const session = new Session('你好妈妈你好老师', { ime: [2, 2, 2, 2] });
  for (const [i, key] of [...session.target].entries()) {
    if (i === 1 || i === 4 || i === 7) session.press('错', i * 400);
    session.press(key, i * 400 + 200);
  }
  const review = buildQuickReview(chinese, session.summary(4000), words);
  expect(review?.text).toBe('你好老师你好老师');
  expect(review?.ime).toEqual([words[0], words[3], words[0], words[3]]);
});
