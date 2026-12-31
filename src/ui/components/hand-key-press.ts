// 键帽只在下压量或目标节点改变时更新样式。by AI.Coding
type KeyElement = { style: Pick<CSSStyleDeclaration, 'setProperty' | 'removeProperty'> };
export type HandKeyPress = { element: KeyElement; value: string };

/** 按原精度提交当前帧，已释放或换节点的旧样式同步清除。 */
export function syncHandKeyPress(
  rendered: Map<string, HandKeyPress>,
  elements: ReadonlyMap<string, KeyElement>,
  next: ReadonlyMap<string, number>,
) {
  for (const [code, previous] of rendered) {
    if ((next.get(code) ?? 0) > 0 && elements.get(code) === previous.element) continue;
    previous.element.style.removeProperty('--press');
    rendered.delete(code);
  }
  for (const [code, down] of next) {
    if (down <= 0) continue;
    const element = elements.get(code);
    if (!element) continue;
    const value = down.toFixed(3);
    if (rendered.get(code)?.value === value) continue;
    element.style.setProperty('--press', value);
    rendered.set(code, { element, value });
  }
}
