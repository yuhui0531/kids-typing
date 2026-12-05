// 珊瑚礁画卷的按岛分区与生长阶段计算纯函数（只读取现有 coral:<lessonId> 数据）。
import { ISLES, LESSONS, type Lesson } from '../../content/lessons';

export type CoralShape = 'staghorn' | 'fan' | 'brain' | 'tube' | 'anemone';
export type ReefStage = 0 | 1 | 2 | 3 | 4;

export interface ReefCoral {
  lessonId: string;
  title: string;
  repairedAt: number | undefined;
  shape: CoralShape;
  color: string;
  xRatio: number;
  scale: number;
}

export interface ReefZone {
  unit: number;
  isleName: string;
  reefName: string;
  tint: string;
  total: number;
  repaired: number;
  stage: ReefStage;
  corals: ReefCoral[];
}

export interface ReefSummary {
  totalCorals: number;
  repairedCorals: number;
  litZones: number;
  zones: ReefZone[];
}

const SHAPES: readonly CoralShape[] = ['staghorn', 'fan', 'brain', 'tube', 'anemone'];
const COLORS = ['#ff7b6b', '#ffbe2e', '#3fbf84', '#3a9bef', '#ae95f0'] as const;

const ZONE_META: Readonly<Record<number, { reefName: string; tint: string }>> = {
  1: { reefName: '基准键浅滩', tint: '#d8f3ec' },
  2: { reefName: '上排海草坡', tint: '#d4ecfa' },
  3: { reefName: '下排贝壳湾', tint: '#fde9d9' },
  4: { reefName: '大写巨石礁', tint: '#eee5ff' },
  5: { reefName: '数字珍珠谷', tint: '#fff2cc' },
  6: { reefName: '标点珊瑚拱', tint: '#ffe3e0' },
  7: { reefName: '句子沉船湾', tint: '#d6f0ff' },
  8: { reefName: '拼音海星台', tint: '#dff5df' },
  9: { reefName: '英语星光坡', tint: '#eae4ff' },
  10: { reefName: '中文深海殿', tint: '#ffe6ee' },
};

/** 计算某座岛礁区的生长阶段：只要修好 1 株即可看到生长变化。 */
export function reefStage(repaired: number, total: number): ReefStage {
  if (repaired <= 0 || total <= 0) return 0;
  if (repaired >= total) return 4;
  const ratio = repaired / total;
  if (ratio >= 0.75) return 3;
  if (ratio >= 0.4) return 2;
  return 1;
}

export function reefStageLabel(stage: ReefStage): string {
  switch (stage) {
    case 0:
      return '等待萌芽';
    case 1:
      return '珊瑚探头';
    case 2:
      return '枝叶舒展';
    case 3:
      return '鱼群来访';
    case 4:
      return '满礁盛放';
  }
}

/** 将所有非引导课按所属岛屿分组，生成可生长的珊瑚礁画卷数据。 */
export function buildReef(
  collected: Readonly<Record<string, number>>,
  lessons: readonly Lesson[] = LESSONS,
): ReefSummary {
  const byUnit = new Map<number, Lesson[]>();
  for (const lesson of lessons) {
    if (lesson.kind === 'guide') continue;
    const list = byUnit.get(lesson.unit) ?? [];
    list.push(lesson);
    byUnit.set(lesson.unit, list);
  }

  const zones: ReefZone[] = [];
  let totalCorals = 0;
  let repairedCorals = 0;
  let litZones = 0;

  for (const [unit, unitLessons] of [...byUnit.entries()].sort(([a], [b]) => a - b)) {
    const repairedCount = unitLessons.filter(
      (lesson) => collected[`coral:${lesson.id}`] !== undefined,
    ).length;
    const stage = reefStage(repairedCount, unitLessons.length);
    const meta = ZONE_META[unit] ?? { reefName: `第 ${unit} 礁区`, tint: '#d8f3ec' };
    const isleName = ISLES[unit]?.name ?? `第 ${unit} 岛`;
    const growthScale = 0.86 + stage * 0.06;

    const corals: ReefCoral[] = unitLessons.map((lesson, i) => {
      const repairedAt = collected[`coral:${lesson.id}`];
      const count = unitLessons.length;
      const xRatio = count === 1 ? 0.5 : 0.14 + (i / (count - 1)) * 0.72;
      return {
        lessonId: lesson.id,
        title: lesson.title,
        repairedAt,
        shape: SHAPES[(unit + i) % SHAPES.length]!,
        color: COLORS[(unit * 2 + i) % COLORS.length]!,
        xRatio,
        scale: repairedAt !== undefined ? growthScale : 0.72,
      };
    });

    totalCorals += unitLessons.length;
    repairedCorals += repairedCount;
    if (repairedCount > 0) litZones++;

    zones.push({
      unit,
      isleName,
      reefName: meta.reefName,
      tint: meta.tint,
      total: unitLessons.length,
      repaired: repairedCount,
      stage,
      corals,
    });
  }

  return { totalCorals, repairedCorals, litZones, zones };
}
