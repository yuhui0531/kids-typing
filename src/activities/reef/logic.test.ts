// 珊瑚礁画卷分区与生长阶段纯函数测试。
import { describe, expect, it } from 'vitest';
import { LESSONS } from '../../content/lessons';
import { buildReef, reefStage, reefStageLabel } from './logic';

describe('珊瑚礁画卷 logic', () => {
  it('按岛分区排除 U0 引导课，空收藏时全岛处于等待萌芽阶段', () => {
    const empty = buildReef({});
    expect(empty.zones.map((z) => z.unit)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(empty.repairedCorals).toBe(0);
    expect(empty.litZones).toBe(0);
    expect(empty.totalCorals).toBe(LESSONS.filter((l) => l.kind !== 'guide').length);
    expect(empty.zones.every((z) => z.stage === 0)).toBe(true);
  });

  it('修好一株珊瑚即可看到该岛礁区进入生长阶段并保留修好时间戳', () => {
    const t = Date.UTC(2026, 11, 6, 4, 0);
    const reef = buildReef({ 'coral:1-1': t });
    const u1 = reef.zones.find((z) => z.unit === 1)!;
    const u2 = reef.zones.find((z) => z.unit === 2)!;

    expect(reef.repairedCorals).toBe(1);
    expect(reef.litZones).toBe(1);
    expect(u1.repaired).toBe(1);
    expect(u1.stage).toBe(1);
    expect(u1.corals[0]?.repairedAt).toBe(t);
    expect(u1.corals[0]!.scale).toBeGreaterThan(u1.corals[1]!.scale);
    expect(u2.stage).toBe(0);
  });

  it('随着修好比例递增依次进入 1/2/3/4 阶段，全岛修满进入满礁盛放', () => {
    expect(reefStage(0, 7)).toBe(0);
    expect(reefStage(1, 7)).toBe(1);
    expect(reefStage(3, 7)).toBe(2);
    expect(reefStage(6, 7)).toBe(3);
    expect(reefStage(7, 7)).toBe(4);
    expect(reefStageLabel(4)).toBe('满礁盛放');

    const u4Lessons = LESSONS.filter((l) => l.unit === 4 && l.kind !== 'guide');
    const collected = Object.fromEntries(u4Lessons.map((l, i) => [`coral:${l.id}`, 1000 + i]));
    const reef = buildReef(collected);
    const u4 = reef.zones.find((z) => z.unit === 4)!;
    expect(u4.stage).toBe(4);
    expect(u4.repaired).toBe(u4.total);
    expect(reef.litZones).toBe(1);
  });
});
