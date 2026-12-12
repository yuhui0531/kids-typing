// 试装间的免费主题偏好和难度，由档案库与家庭服务共同校验。by AI.Coding
export interface IslandStyle {
  keyboard?: number;
  island?: number;
  mascot?: number;
  tone?: number;
  sound?: number;
  difficulty?: number;
}

// 编号从零开始，已经发布的主题只追加，不能按界面排序重新编号。
const limits: Record<keyof IslandStyle, number> = {
  keyboard: 12,
  island: 12,
  mascot: 12,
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
