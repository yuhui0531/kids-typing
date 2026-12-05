import { describe, expect, it } from 'vitest';
import { Session } from './session';
import { shouldHighlight } from './mastery';
import { scoreRun, shouldCelebrateCombo } from './combo';

const type = (s: Session, keys: string, t0 = 0, step = 100) =>
  [...keys].map((k, i) => s.press(k, t0 + i * step));

describe('Session', () => {
  it('按对推进，打完结束', () => {
    const s = new Session('fj');
    expect(s.press('f', 0)).toMatchObject({ type: 'correct', index: 0, done: false });
    expect(s.press('j', 500)).toMatchObject({ type: 'correct', index: 1, done: true });
    expect(s.done).toBe(true);
    expect(s.press('f', 600)).toEqual({ type: 'ignored' });
    const sum = s.summary(9999);
    expect(sum).toMatchObject({ complete: true, firstTryCorrect: 2, accuracy: 1, activeMs: 500 });
  });

  it('按错就停：光标不动，同一字符反复按错只记一次失误，其余记乱按', () => {
    const s = new Session('fj');
    expect(s.press('d', 0)).toMatchObject({ type: 'wrong', firstMiss: true, expected: 'f' });
    expect(s.press('d', 10)).toMatchObject({ type: 'wrong', firstMiss: false });
    expect(s.press('k', 20)).toMatchObject({ type: 'wrong', firstMiss: false });
    expect(s.cursor).toBe(0);
    expect(s.wrongsOnCurrent).toBe(3);
    s.press('f', 30);
    expect(s.wrongsOnCurrent).toBe(0);
    expect(s.expected).toBe('j');
    s.press('j', 40);
    const sum = s.summary(40);
    expect(sum.firstTryCorrect).toBe(1);
    expect(sum.extraErrors).toBe(2);
    expect(sum.accuracy).toBe(0.5);
    expect(sum.observations[0]).toMatchObject({ key: 'f', err: true, confusions: ['d', 'd', 'k'] });
  });

  it('首键提示扣除暂停，等待时间不进入计分计时', () => {
    const s = new Session('fj');
    s.beginWaiting(100);
    s.pause(500);
    expect(s.waitingMs(5000)).toBe(400);
    expect(s.activeMs(5000)).toBe(0);
    s.resume(5000);
    expect(shouldHighlight('medium', s.waitingMs(5399), 0)).toBe(false);
    expect(shouldHighlight('medium', s.waitingMs(5400), 0)).toBe(true);
    s.press('f', 5500);
    expect(s.waitingMs(5500)).toBe(0);
    s.press('j', 5750);
    expect(s.summary(9000)).toMatchObject({ activeMs: 250 });
    expect(s.summary(9000).firstMs).toBeUndefined();
  });

  it('实时准确率只计算已通过的字符', () => {
    const s = new Session('fja');
    expect(s.liveAccuracy).toBeNull();
    type(s, 'xfz');
    expect(s.liveAccuracy).toBe(0);
    type(s, 'ja', 500);
    expect(s.liveAccuracy).toBe(s.summary(600).accuracy);
  });

  it('实时分只含字分和已获得的里程碑，乱敲即时扣分且最低为零', () => {
    expect(new Session('f', { scored: false }).liveScore).toBeUndefined();
    const s = new Session('f'.repeat(11), { bounty: [[0, 11]] });
    expect(s.liveScore).toBe(0);
    type(s, 'f'.repeat(9));
    expect(s.liveScore).toBe(90);
    s.press('f', 900);
    expect(s.liveScore).toBe(152);
    s.press('x', 1000);
    expect(s.liveScore).toBe(152);
    s.press('x', 1100);
    expect(s.liveScore).toBe(142);
    type(s, 'x'.repeat(20), 1200);
    expect(s.liveScore).toBe(0);
    s.press('f', 3500);
    expect(s.summary(3500).score).toBeGreaterThan(s.liveScore!);
  });

  it('首次按对才开实时宝箱，超时离开不发赏金', () => {
    const s = new Session('fj fj', {
      unit: 2,
      bounty: [
        [0, 2],
        [3, 5],
      ],
    });
    s.press('f', 0);
    expect(s.earnedBountyStarts.size).toBe(0);
    s.press('j', 200);
    expect(s.earnedBountyStarts).toEqual(new Set([0]));
    expect(s.liveScore).toBe(170);
    s.press(' ', 300);
    s.press('f', 3301);
    s.press('j', 3501);
    expect(s.earnedBountyStarts).toEqual(new Set([0]));
    expect(s.summary(3501).breakdown?.bounty).toBe(150);
  });

  it('连击：按错清零，记录最佳', () => {
    const s = new Session('aaaa');
    type(s, 'aa');
    s.press('x', 300);
    const r = s.press('a', 400);
    expect(r).toMatchObject({ combo: 0, charScore: 0 });
    expect(s.maxCombo).toBe(2);
  });

  it('Shift 字符：单独的 Shift 忽略，大小写必须匹配', () => {
    const s = new Session('Aa');
    expect(s.press('Shift', 0)).toEqual({ type: 'ignored' });
    expect(s.press('a', 0)).toMatchObject({ type: 'wrong' });
    expect(s.press('A', 10)).toMatchObject({ type: 'correct' });
    expect(s.press('a', 20)).toMatchObject({ type: 'correct', done: true });
  });

  it('空格是普通目标字符', () => {
    const s = new Session('a s');
    type(s, 'a s');
    expect(s.done).toBe(true);
  });

  it('第一次按 Backspace 给提示事件，之后忽略，都不算错', () => {
    const s = new Session('f');
    expect(s.press('Backspace', 0)).toEqual({ type: 'backspaceHint' });
    expect(s.press('Backspace', 0)).toEqual({ type: 'ignored' });
    s.press('f', 0);
    expect(s.summary(0).accuracy).toBe(1);
  });

  it('计时从第一次按键开始，扣除暂停时间', () => {
    const s = new Session('abc');
    s.press('a', 1000);
    s.pause(2000);
    expect(s.press('b', 2500)).toEqual({ type: 'ignored' });
    s.resume(5000);
    s.press('b', 5500);
    s.press('c', 6000);
    // 有效时间 = (2000-1000) + (6000-5000) = 2000ms
    expect(s.activeMs(99999)).toBe(2000);
    const sum = s.summary(99999);
    expect(sum.cpm).toBe(90);
    expect(sum.wpm).toBe(18);
    // 反应时间也扣除暂停：b 从 1000 等到 5500，暂停 3000 → 1500
    expect(sum.observations.map((o) => o.ms)).toEqual([undefined, 1500, 500]);
  });

  it('开始前暂停不影响计时', () => {
    const s = new Session('ab');
    s.pause(0);
    s.resume(5000);
    s.press('a', 6000);
    s.press('b', 7000);
    expect(s.activeMs(7000)).toBe(1000);
  });

  it('没按任何键：各项为 0，不报错', () => {
    const sum = new Session('abc').summary(1000);
    expect(sum).toMatchObject({ activeMs: 0, accuracy: 0, wpm: 0, cpm: 0, complete: false });
  });

  it('引导课保留练习数据但没有实时或结算分数', () => {
    const s = new Session('a', { scored: false });
    expect(s.press('a', 0)).toMatchObject({ combo: 1, charScore: 0 });
    expect(s.summary(0)).toMatchObject({ complete: true, accuracy: 1 });
    expect(s.summary(0).score).toBeUndefined();
  });

  it('非计分练习的正确和错误事件都隐藏游戏化反馈', () => {
    const s = new Session('a'.repeat(23), { unit: 2, scored: false });
    const hidden = {
      charScore: 0,
      milestoneBonus: 0,
      shieldChange: 0,
      timedOut: false,
      broken: false,
    };
    const hits = type(s, 'a'.repeat(20));
    expect(hits[9]).toMatchObject({ ...hidden, combo: 10 });
    expect(hits[9]).not.toHaveProperty('milestone');
    expect(hits[19]).toMatchObject({ ...hidden, combo: 20 });
    expect(s.press('x', 2000)).toMatchObject({ ...hidden, type: 'wrong' }); // 耗盾。
    s.press('a', 2100);
    expect(s.press('a', 5201)).toMatchObject({ ...hidden, combo: 11 }); // 超时。
    expect(s.press('x', 5300)).toMatchObject({ ...hidden, combo: 0 }); // 断连。
    const tenth = hits[9]!;
    expect(tenth.type === 'correct' && shouldCelebrateCombo(tenth)).toBe(false);
  });

  it('到整十连才庆祝，零连、盾后订正和中文词中间均不触发', () => {
    const celebrated = (event: ReturnType<Session['press']>) =>
      event.type === 'correct' && shouldCelebrateCombo(event);
    const english = new Session('a'.repeat(22));
    english.press('x', 0);
    expect(celebrated(english.press('a', 100))).toBe(false);
    const hits = type(english, 'a'.repeat(20), 200);
    expect(hits.filter(celebrated)).toEqual([hits[9], hits[19]]);
    english.press('x', 2200);
    expect(celebrated(english.press('a', 2300))).toBe(false);

    const chinese = new Session('你好'.repeat(11), { ime: Array<number>(11).fill(2) });
    const words = type(chinese, '你好'.repeat(11));
    expect(words.filter(celebrated)).toEqual([words[19]]);
  });

  it('perKey 汇总', () => {
    const s = new Session('ff');
    s.press('f', 0);
    s.press('j', 100);
    s.press('f', 300);
    expect(s.summary(300).perKey).toEqual({ f: { n: 2, err: 1, medianMs: 300 } });
  });

  it('首错用盾、多错不重复耗盾，超时减半后再加一，与重放一致', () => {
    const s = new Session('a'.repeat(22), { unit: 2 });
    const hits = type(s, 'a'.repeat(20));
    expect(hits[9]).toMatchObject({ combo: 10, charScore: 12, milestone: 10, milestoneBonus: 50 });
    expect(hits[19]).toMatchObject({ shields: 1, shieldChange: 1 });
    expect(s.press('x', 2000)).toMatchObject({
      combo: 20,
      shields: 0,
      shieldChange: -1,
      broken: false,
    });
    expect(s.press('x', 2100)).toMatchObject({ combo: 20, shields: 0, shieldChange: 0 });
    expect(s.press('a', 2200)).toMatchObject({ combo: 20, charScore: 0 });
    expect(s.summary(2200).score).toBeUndefined();
    expect(s.press('a', 5201)).toMatchObject({
      combo: 11,
      timedOut: true,
      charScore: 12,
      done: true,
    });
    const sum = s.summary(5201);
    expect(sum.breakdown).toEqual(
      scoreRun({ unit: 2, observations: sum.observations, complete: true }),
    );
    expect(sum).toMatchObject({
      maxCombo: 20,
      firstTryCorrect: 21,
      extraErrors: 1,
      score: sum.breakdown!.total,
    });
  });

  it('中文词尾才增加连击，错在词中间只断一次，仍逐字统计准确率', () => {
    const s = new Session('你好小猫妈妈', { unit: 10, ime: [2, 2, 2] });
    expect(s.press('你', 0)).toMatchObject({ combo: 0, charScore: 0 });
    expect(s.press('好', 0)).toMatchObject({ combo: 1, charScore: 20 });
    expect(s.press('小', 1000)).toMatchObject({ combo: 1, charScore: 0 });
    expect(s.press('狗', 1100)).toMatchObject({ combo: 0, broken: true });
    expect(s.press('猫', 1200)).toMatchObject({ combo: 0, charScore: 0 });
    type(s, '妈妈', 3000);
    const sum = s.summary(3100);
    expect(sum.observations.map((o) => o.wordEnd)).toEqual([
      undefined,
      true,
      undefined,
      true,
      undefined,
      true,
    ]);
    expect(sum).toMatchObject({ maxCombo: 1, firstTryCorrect: 5, breakdown: { chars: 40 } });
    expect(sum.breakdown).toEqual(
      scoreRun({ unit: 10, ime: true, observations: sum.observations, complete: true }),
    );
  });
});
