import { expect, it } from 'vitest';
import { freshBottle, makeBottle, replySounds } from '../content/bottle';
import {
  newMail,
  openMailCover,
  replayMail,
  PARTS,
  typeMail,
  pinyinForSelection,
  totals,
  readingPages,
  blankPart,
  mailAccuracyLabel,
  partSpeed,
} from './postcard';

it('进阶瓶按种子复原，三条线索缺少任一条都会剩下两名候选', () => {
  for (let seed = 0; seed < 500; seed++) {
    const b = makeBottle(seed),
      n = b.neighbors[b.answer]!;
    expect(makeBottle(seed)).toEqual(b);
    expect(b.english.match(/[a-z]/gi)!.length).toBeGreaterThanOrEqual(400);
    expect(b.english).toMatch(/\d{2}:\d{2}/);
    expect(b.english).toContain(n.seal);
    expect(b.pinyin.replaceAll(' ', '').length).toBeGreaterThanOrEqual(290);
    expect(b.pinyin.split(' ').length).toBeGreaterThanOrEqual(100);
    expect(b.pinyinHint.match(/\p{Script=Han}/gu)).toHaveLength(b.pinyin.split(' ').length);
    expect(b.replies.every((r) => r.match(/\p{Script=Han}/gu)!.length >= 240)).toBe(true);
    expect(
      b.english.length + b.pinyin.length + Math.max(...b.replies.map((r) => r.length)),
    ).toBeLessThanOrEqual(2000);
    for (const [a, c] of [
      ['place', 'taste'],
      ['taste', 'seal'],
      ['place', 'seal'],
    ] as const) {
      expect(b.neighbors.filter((x) => x[a] === n[a] && x[c] === n[c])).toHaveLength(2);
    }
    expect(
      b.neighbors.filter((x) => x.place === n.place && x.taste === n.taste && x.seal === n.seal),
    ).toEqual([n]);
  }
  const recent: string[] = [];
  for (let i = 0; i < 20; i++) {
    const b = freshBottle(recent);
    expect(recent).not.toContain(b.key);
    recent.unshift(b.key);
    recent.splice(6);
  }
});

it('整词上屏在首个错字停住，改对仍可继续，每个位置只扣一次首次正确', () => {
  const d = newMail(makeBottle(1, 1), { runId: 'x', profileId: 'x', startedAt: 1 }, []);
  expect(typeMail(d, 'reply', '送信啦！', '送错啦', 800)).toBe(false);
  expect(d.parts.reply.chars).toBe(1);
  typeMail(d, 'reply', '送信啦！', '错', 500);
  expect(typeMail(d, 'reply', '送信啦！', '信啦！', 700)).toBe(true);
  expect(totals(d)).toMatchObject({ first: 3, chars: 4, extra: 1, ms: 2000, stars: 1 });
  d.parts.reply.chars = 20;
  d.parts.reply.first = 17;
  expect(totals(d).stars).toBe(2);
  d.parts.reply.first = 19;
  expect(totals(d).stars).toBe(3);
});

it('进阶三星要兼顾三段首次正确率', () => {
  const d = newMail(makeBottle(7), { runId: 'x', profileId: 'x', startedAt: 1 }, []);
  for (const p of Object.values(d.parts)) {
    p.chars = 100;
    p.first = 100;
  }
  d.parts.reply.first = 94;
  expect(totals(d).stars).toBe(2);
  d.parts.reply.first = 95;
  expect(totals(d).stars).toBe(3);
});

it('连续翻页保留每个分隔符和最后一个字符', () => {
  const b = makeBottle(19);
  for (const [text, limit] of [
    [b.english, 90],
    [b.replies[0], 42],
    [b.pinyinHint.replace(/[^\p{Script=Han}]/gu, ''), 24],
  ] as const) {
    const starts = readingPages(text, limit);
    const slices = starts.map((s, i) => text.slice(s, starts[i + 1]));
    expect(slices.length).toBeGreaterThan(3);
    expect(slices.join('')).toBe(text);
    expect(slices.every((s) => s.length > 0 && s.length <= limit)).toBe(true);
  }
});

it('整封信的准确率保留错字，过短的分段计时不给出虚高速度', () => {
  expect(mailAccuracyLabel(1473 / 1474)).toBe('99.9%');
  expect(mailAccuracyLabel(1)).toBe('100%');
  expect(partSpeed({ ...blankPart(), chars: 300, ms: 12 }, 'reply')).toBeNull();
  expect(partSpeed({ ...blankPart(), chars: 300, ms: 60000 }, 'reply')).toBe(300);
});

it('“热乎乎”按当前位置接受单字或整词；已经拼出的字母不重复计数', () => {
  const text = 're hu hu';
  const chars = [...'热乎乎'];
  expect(pinyinForSelection('热乎乎', chars, 0, text, 0)).toBe(text);
  expect(pinyinForSelection('乎', chars, 1, text, 3)).toBe('hu ');
  expect(pinyinForSelection('乎', chars, 1, text, 4)).toBe('u ');
  expect(pinyinForSelection('乎', chars, 1, text, 5)).toBe(' ');
  expect(pinyinForSelection('乎', chars, 2, text, 6)).toBe('hu');
  expect(pinyinForSelection('乎胡', chars, 1, text, 3)).toBe('hu 胡');
});

it('便签上屏忽略空格和标点，但仍判定错字；地址和地图的地读 di', () => {
  const target = 'kao an yi hou hai';
  const chars = [...'靠岸以后海'];
  expect(pinyinForSelection('靠岸 以后，', chars, 0, target, 0)).toBe('kao an yi hou ');
  expect(pinyinForSelection('靠岸，以前。', chars, 0, target, 0)).toBe('kao an yi 前');
  expect(replySounds.地).toBe('di');
});

it('旧长程瓶封面从首键补录证据，仍保留原来的瓶子和本局 ID', () => {
  const bottle = makeBottle(123, 3);
  const draft = newMail(bottle, { runId: 'saved-run', profileId: 'm', startedAt: 1000 }, []);
  delete draft.inputs;
  openMailCover(draft, 2000);
  expect(draft).toMatchObject({
    edition: 3,
    seed: 123,
    run: { runId: 'saved-run', startedAt: 2000 },
  });

  let at = 2000;
  for (const part of PARTS) {
    at += 10_000;
    const target = part === 'reply' ? bottle.replies[0] : bottle[part];
    for (const ch of target) typeMail(draft, part, target, ch, 120, (at += 120));
  }
  const raw = { v: 1, startedAt: 2000, inputs: draft.inputs };
  const checked = replayMail(draft, bottle, raw, 0, at);
  expect(checked?.intervals).toHaveLength(3);
  expect(checked?.intervals.reduce((sum, [from, to]) => sum + to - from, 0)).toBe(totals(draft).ms);
  expect(replayMail(draft, bottle, raw, 0, at - 1)).toBeNull();
});
