import { describe, expect, it } from 'vitest';
import { Session } from './session';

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
    s.press('j', 40);
    const sum = s.summary(40);
    expect(sum.firstTryCorrect).toBe(1);
    expect(sum.extraErrors).toBe(2);
    expect(sum.accuracy).toBe(0.5);
    expect(sum.observations[0]).toMatchObject({ key: 'f', err: true, confusions: ['d', 'd', 'k'] });
  });

  it('实时准确率只计算已通过的字符', () => {
    const s = new Session('fja');
    expect(s.liveAccuracy).toBeNull();
    type(s, 'xfz');
    expect(s.liveAccuracy).toBe(0);
    type(s, 'ja', 500);
    expect(s.liveAccuracy).toBe(s.summary(600).accuracy);
  });

  it('连击：按错清零，记录最佳', () => {
    const s = new Session('aaaa');
    type(s, 'aa');
    s.press('x', 300);
    const r = s.press('a', 400);
    expect(r).toMatchObject({ combo: 1 });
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

  it('perKey 汇总', () => {
    const s = new Session('ff');
    s.press('f', 0);
    s.press('j', 100);
    s.press('f', 300);
    expect(s.summary(300).perKey).toEqual({ f: { n: 2, err: 1, medianMs: 300 } });
  });
});
