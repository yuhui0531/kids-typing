// 试衣间主题价格、购买凭证与偏好，由档案库和家庭服务共同校验。by AI.Coding
export interface IslandStyle {
  keyboard?: number;
  island?: number;
  mascot?: number;
  tone?: number;
  sound?: number;
  difficulty?: number;
}

// 编号同时用于穿戴、拥有标记和历史扣费。已发布的主题只追加，不按界面排序重新编号。
export const themePrices = [0, 0, 240, 280, 320, 360, 400, 440, 480, 540, 600, 680] as const;
export const themeItems = themePrices.flatMap((price, index) =>
  price ? [{ id: `theme-${index}`, price, index }] : [],
);
export const themeSlots = ['keyboard', 'island', 'mascot'] as const;

/** 一次购买解锁同编号的三个部位。旧搭配可原位沿用，但不能直接挪用到未购部位。 */
export function missingThemes(
  style: IslandStyle,
  badges: Readonly<Record<string, number>> | undefined,
  previous?: IslandStyle,
): number[] {
  const needed = new Set<number>();
  for (const slot of themeSlots) {
    const index = style[slot];
    if (
      index !== undefined &&
      themePrices[index] &&
      previous?.[slot] !== index &&
      badges?.[`own:theme-${index}`] === undefined
    )
      needed.add(index);
  }
  return [...needed];
}

const limits: Record<keyof IslandStyle, number> = {
  keyboard: themePrices.length,
  island: themePrices.length,
  mascot: themePrices.length,
  tone: 4,
  sound: 4,
  difficulty: 2,
};

/** 允许空对象恢复默认值。未知部位、越界编号及其他设置均整组拒绝。 */
export function isIslandStyle(value: unknown): value is IslandStyle {
  if (!value || Object.prototype.toString.call(value) !== '[object Object]') return false;
  return Object.entries(value).every(
    ([key, id]) =>
      Object.hasOwn(limits, key) &&
      Number.isInteger(id) &&
      id >= 0 &&
      id < limits[key as keyof IslandStyle],
  );
}
