// 海岛套装只作为显示默认值，旧档案无需迁移，也不产生同步记录。by AI.Coding
import type { IslandStyle } from '../engine/island-style';

/** 恢复原装会保存空对象，之后也可单独换一个部位，保留其余部位的原装外观。 */
export function islandAppearance(style: IslandStyle | undefined): IslandStyle {
  return style ?? { keyboard: 0, island: 0, mascot: 0 };
}
