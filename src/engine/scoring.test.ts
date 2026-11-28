import { describe, expect, it } from 'vitest';
import { accuracy, cpm, median, stars, threeStarWpm, wpm } from './scoring';

describe('scoring', () => {
  it('0 次按键 / 0 时长不出 NaN', () => {
    expect(accuracy(0, 0)).toBe(0);
    expect(wpm(10, 0)).toBe(0);
    expect(cpm(0, 0)).toBe(0);
  });

  it('全部按错：准确率 0', () => {
    expect(accuracy(0, 60)).toBe(0);
  });

  it('WPM = 正确字符/5/分钟，CPM = 正确字符/分钟', () => {
    expect(cpm(100, 60000)).toBe(100);
    expect(wpm(100, 60000)).toBe(20);
    expect(wpm(50, 30000)).toBe(20);
  });

  it('星级阈值：U0–U1 85% 通关，U2 起 90%', () => {
    expect(stars(1, 0.849)).toBe(0);
    expect(stars(1, 0.85)).toBe(1);
    expect(stars(2, 0.89)).toBe(0);
    expect(stars(2, 0.9)).toBe(1);
    expect(stars(3, 0.95)).toBe(2);
    expect(stars(3, 0.98)).toBe(3);
  });

  it('小考：中位反应时间超过阈值不通关', () => {
    expect(stars(1, 1, 1200)).toBe(3);
    expect(stars(1, 1, 1201)).toBe(0);
  });

  it('U4 起三星要速度：U4 10 WPM，逐步到 U7 20 WPM', () => {
    expect([3, 4, 5, 6, 7].map(threeStarWpm)).toEqual([0, 10, 13, 17, 20]);
    expect(stars(3, 1, undefined, 1)).toBe(3);
    expect(stars(4, 1, undefined, 9.9)).toBe(2);
    expect(stars(4, 1, undefined, 10)).toBe(3);
    expect(stars(7, 0.99, undefined, 19)).toBe(2);
  });

  it('median', () => {
    expect(median([])).toBeUndefined();
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
  });
});
