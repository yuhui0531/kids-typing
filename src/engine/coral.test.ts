// 修补珊瑚出题和判定的全课程回归。by AI.Coding
import { expect, it } from 'vitest';
import { LESSONS, seeded, wordRanges } from '../content/lessons';
import { buildCoral, coralCorrect, CORAL_QUESTIONS } from './coral';
import { Session } from './session';

/** 通过真实状态机生成观测，同时保留中文词尾。 */
function type(text: string, ime?: number[], wrongAt = new Set<number>()) {
  const session = new Session(text, { ime });
  for (const [i, key] of [...text].entries()) {
    if (wrongAt.has(i)) session.press('!', i * 200);
    session.press(key, i * 200 + 100);
  }
  return session.observations;
}

it.each(LESSONS.filter((lesson) => lesson.kind !== 'guide'))(
  '$id 满分与错字局都出六题，每题首次打对时六题全对',
  (lesson) => {
    for (const seed of [1, 17, 20261205]) {
      const source = lesson.gen?.(seeded(seed)) ?? lesson;
      for (const wrongAt of [new Set<number>(), new Set([0, 2])]) {
        const played = type(
          source.text,
          source.ime?.map((w) => w.hanzi.length),
          wrongAt,
        );
        const drill = buildCoral(lesson, played, source.ime);
        const ranges = wordRanges(drill.text);
        expect(ranges).toHaveLength(CORAL_QUESTIONS);
        if (lesson.ime) {
          const words = drill.ime!;
          expect(words).toHaveLength(CORAL_QUESTIONS);
          expect(words.every((w) => w.pinyin && lesson.imeRules?.words.has(w.hanzi))).toBe(true);
          const play = type(
            words.map((w) => w.hanzi).join(''),
            words.map((w) => w.hanzi.length),
          );
          expect(coralCorrect(play, true)).toBe(CORAL_QUESTIONS);
        } else {
          expect(ranges.every(([start, end]) => end - start >= 2 && end - start <= 6)).toBe(true);
          expect(coralCorrect(type(drill.text))).toBe(CORAL_QUESTIONS);
        }
      }
    }
  },
);

it('中文优先练错词，整词有任意一个字首次出错就少算一题', () => {
  for (const lesson of LESSONS.filter((l) => l.ime)) {
    const source = lesson.ime!;
    const i = source.findLastIndex((w) => w.pinyin);
    const target = source.slice(0, i).reduce((len, w) => len + w.hanzi.length, 0);
    const obs = type(
      lesson.text,
      source.map((w) => w.hanzi.length),
      new Set([target]),
    );
    const { ime } = buildCoral(lesson, obs, source);
    expect(ime?.[0]).toEqual(source[i]);
    const words = ime!.map((w) => w.hanzi);
    const played = type(
      words.join(''),
      words.map((w) => w.length),
      new Set([words[0]!.length - 1]),
    );
    expect(coralCorrect(played, true)).toBe(5);
    expect(coralCorrect(played.slice(0, -1), true)).toBe(0);
  }
});

it('基准键缺素材时使用跨手往返，并补充不同的已学键组合', () => {
  const lesson = LESSONS.find((l) => l.id === '1-1')!;
  for (const key of ['f', 'j']) {
    const { text } = buildCoral(lesson, [{ key, err: true, confusions: ['x'] }]);
    const words = text.split(' ');
    expect(words).toContain(key === 'f' ? 'fjf' : 'jfj');
    expect(new Set(words).size).toBeGreaterThan(2);
    expect(words).not.toContain(key.repeat(3));
  }
});

it('弱手珊瑚加练保持六个完整词题和目标键覆盖', () => {
  const lesson = LESSONS.find((l) => l.id === '1-1')!;
  const { text } = buildCoral(lesson, [{ key: 'f', err: true, confusions: ['x'] }], undefined, 'R');
  expect(text.split(' ').every((word) => word.includes('f'))).toBe(true);
  expect(coralCorrect(type(text))).toBe(CORAL_QUESTIONS);
  const right = text.split('j').length - 1;
  const assigned = text.replaceAll(' ', '').length;
  expect(right / assigned).toBeGreaterThanOrEqual(0.55);
  expect(right / assigned).toBeLessThanOrEqual(0.65);
});

it('弱手配平时六个位置仍交替练各自对应的错键', () => {
  const lesson = LESSONS.find((l) => l.id === '1-2')!;
  const focus = ['k', 'j'];
  const errors = focus.map((key) => ({ key, err: true, confusions: [] }));
  const { text } = buildCoral(lesson, errors, undefined, 'L');
  expect(text.split(' ')).toHaveLength(CORAL_QUESTIONS);
  text.split(' ').forEach((word, i) => expect(word).toContain(focus[i % focus.length]));
  expect(coralCorrect(type(text))).toBe(CORAL_QUESTIONS);
});
