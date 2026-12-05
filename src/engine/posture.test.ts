// 用物理键时间戳复现不同节奏与采样边界。by AI.Coding
import { expect, it } from 'vitest';
import { LESSONS } from '../content/lessons';
import { keyFor } from './fingers';
import { PostureTracker } from './posture';

function rhythm({
  near,
  far,
  middle,
  start,
  rolls = false,
  farFrom = 'KeyR',
  newKeys,
}: {
  near: number;
  far: number;
  middle: number;
  start: number;
  rolls?: boolean;
  farFrom?: string;
  newKeys?: readonly string[];
}) {
  const track = new PostureTracker(newKeys);
  let t = 0;
  for (let i = 0; i < 20; i++) {
    for (const [a, b, ms] of [
      [farFrom, 'KeyO', far],
      ['KeyG', 'KeyO', near],
      ['KeyW', 'KeyE', near],
      ['KeyF', 'KeyJ', middle],
      ['Space', 'KeyJ', start],
    ] as const) {
      track.down(a, t);
      const overlap = rolls && i < 4;
      if (!overlap) track.up(a, t + 30);
      track.down(b, t + ms);
      if (overlap) track.up(a, t + ms + 20);
      track.up(b, t + ms + 30);
      track.reset();
      t += 5000;
    }
  }
  return track.summary();
}

it('十指节奏有足够交叠时，即使距离差较大也判稳定', () => {
  const result = rhythm({ near: 200, far: 520, middle: 450, start: 520, rolls: true });
  expect(result).toMatchObject({ pairs: 100, rollover: 0.2, flag: 'ok' });
  expect(result.altRatio).toBeGreaterThan(1.08);
});

it('一指找键需要同时满足换手、远近比例和远近绝对差', () => {
  const result = rhythm({ near: 200, far: 520, middle: 450, start: 430 });
  expect(result).toMatchObject({ pairs: 100, distRatio: 2.6, rollover: 0, flag: 'hunt' });
  expect(rhythm({ near: 100, far: 210, middle: 180, start: 180 }).flag).toBe('ok');
});

it('词首明显停顿提示看屏幕，零交叠本身不作为证据', () => {
  expect(rhythm({ near: 250, far: 260, middle: 255, start: 750 })).toMatchObject({
    rollover: 0,
    flag: 'peek',
  });
  expect(rhythm({ near: 500, far: 500, middle: 500, start: 600 }).flag).toBe('ok');
});

it('慢速初学者仍能判稳定，速度慢本身不会被判一指找键', () => {
  expect(rhythm({ near: 1150, far: 1350, middle: 1300, start: 1450 })).toMatchObject({
    rollover: 0,
    flag: 'ok',
  });
});

it('远近只对照异手、同起手手指和同目标键，排除本课新键', () => {
  const timing = { near: 300, far: 850, middle: 500, start: 400 };
  expect(rhythm(timing).flag).toBe('hunt');
  for (const options of [{ farFrom: 'KeyW' }, { newKeys: ['R'] }, { newKeys: ['o'] }]) {
    expect(rhythm({ ...timing, ...options })).toMatchObject({ distRatio: 1, flag: 'ok' });
  }
});

it('真实新键课中，十指初学者敲外侧新键慢 1.8 倍、空格后停得久也不判一指找键', () => {
  const lesson = LESSONS.find((l) => l.id === '2-5')!;
  const slowTyping = (text: string) => {
    const track = new PostureTracker(lesson.newKeys);
    let t = 0;
    let previous = '';
    for (const key of text) {
      t += previous === ' ' ? 1700 : lesson.newKeys.includes(key) ? 600 * 1.8 : 600;
      const { code } = keyFor(key)!;
      track.down(code, t);
      track.up(code, t + 85);
      previous = key;
    }
    return track.summary();
  };
  const natural = slowTyping(lesson.text);
  expect(natural.pairs).toBeGreaterThanOrEqual(35);
  expect(natural.wordStartRatio).toBeGreaterThan(1.6);
  expect(natural.flag).not.toBe('hunt');
  // 集中练 q/p 并插入熟键，确保即使换手变慢且样本充足也不会误判。
  const focused = slowTyping('qpqpq fdfd jkjk '.repeat(8).trimEnd());
  expect(focused).toMatchObject({ altRatio: 1.8, distRatio: 1, rollover: 0, flag: 'peek' });
});

it('只延长空格后的停顿，不改变换手、远近和交叠指标', () => {
  const timing = { near: 350, far: 380, middle: 400 };
  const normal = rhythm({ ...timing, start: 400 });
  const slow = rhythm({ ...timing, start: 1800 });
  expect(slow).toMatchObject({
    altRatio: normal.altRatio,
    distRatio: normal.distRatio,
    rollover: normal.rollover,
    flag: 'peek',
  });
  expect(slow.wordStartRatio).toBeGreaterThan(normal.wordStartRatio);
});

it('少样本、失焦、订正、同键、间隔过长和丢 keyup 不会构成有效键对', () => {
  const track = new PostureTracker();
  track.down('KeyF', 100);
  track.up('KeyF', 150);
  track.down('KeyJ', 320); // 有效，末键只需按下
  track.up('KeyJ', 360);
  track.down('KeyJ', 500); // 同键
  track.up('KeyJ', 550);
  track.down('KeyK', 3500); // 正好 3000ms
  track.up('KeyK', 3550);
  track.breakPair(); // 订正
  track.down('KeyD', 3700);
  track.reset(); // 暂停或失焦
  track.up('KeyD', 3720);
  track.down('KeyF', 4000);
  track.down('KeyJ', 6100); // 上一键仍未松开
  track.up('KeyF', 6110); // 超过 2 秒的迟到松键
  track.shiftWrongSide++;
  expect(track.summary()).toMatchObject({ pairs: 1, flag: 'unknown', shiftWrongSide: 1 });
});

it('异手和同手异指都须达到最低样本数', () => {
  const track = new PostureTracker();
  for (let i = 0; i < 80; i++) {
    const code = i % 2 ? 'KeyD' : 'KeyF';
    track.down(code, i * 270);
    track.up(code, i * 270 + 50);
  }
  expect(track.summary()).toMatchObject({ pairs: 79, flag: 'unknown' });
});

it('慢手指至少 8 个到达样本，并与同手食指比较', () => {
  const track = new PostureTracker();
  for (let i = 0; i < 8; i++) {
    const t = 1000 * i;
    track.down('KeyP', t);
    track.up('KeyP', t + 20);
    track.down('KeyJ', t + 100);
    track.up('KeyJ', t + 130);
    track.down('KeyL', t + 340);
    track.up('KeyL', t + 380);
    track.reset();
    expect(track.summary().slowFinger).toBe(i === 7 ? 'R:ring' : undefined);
  }
});

it('同手食指只出现两次时，单指样本再多也不推断偏慢', () => {
  const track = new PostureTracker();
  for (let i = 0; i < 8; i++) {
    const t = i * 1000;
    track.down('KeyP', t);
    track.up('KeyP', t + 20);
    if (i < 2) {
      track.down('KeyJ', t + 100);
      track.up('KeyJ', t + 120);
    }
    track.down('KeyL', t + 450);
    track.up('KeyL', t + 490);
    track.reset();
  }
  expect(track.summary().slowFinger).toBeUndefined();
});
