// 海岛、正课与加练共用键帽渲染提示。by AI.Coding
import { keyFor } from '../engine/fingers';

/** 保留刚敲完的三键回弹，最多准备十二个物理键，海岛直接传入已截取的题面。 */
export function pressCodesFor(text: string, cursor = 0): ReadonlySet<string> {
  const limit = 12;
  const start = Math.max(0, cursor - 3);
  const end = Math.min(text.length, start + limit);
  const codes = new Set<string>();
  for (let i = start; i < end && codes.size < limit; i++) {
    const key = keyFor(text[i]!);
    if (!key) continue;
    codes.add(key.code);
    // 手影示范和实际输入都会压下对侧 Shift，共用同一数量上限。
    if (key.shift && codes.size < limit) codes.add(key.shift);
  }
  return codes;
}
