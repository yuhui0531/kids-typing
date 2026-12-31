// 仅练习中的阶段需要周期性刷新时间。by AI.Coding

/** 返回阶段结束或卸载时使用的清理函数。 */
export function practiceTicks(active: boolean, intervalMs: number, sample: () => void) {
  if (!active) return;
  const timer = setInterval(sample, intervalMs);
  return () => clearInterval(timer);
}
