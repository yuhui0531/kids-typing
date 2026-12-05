// 在序列化前限制结构深度，单条非法证据不影响整批同步。by AI.Coding
const MAX_DEPTH = 16;
const MAX_NODES = 32_768;

/** 输入是同步 JSON 或客户端快照，过深、过宽和非 JSON 值均拒绝。 */
export function boundedJson(value: unknown): boolean {
  let nodes = 0;
  function visit(value: unknown, depth: number): boolean {
    if (++nodes > MAX_NODES || depth > MAX_DEPTH) return false;
    if (value === null || typeof value === 'string' || typeof value === 'boolean') return true;
    if (typeof value === 'number') return Number.isFinite(value);
    if (!value || typeof value !== 'object') return false;
    return Object.values(value).every((child) => visit(child, depth + 1));
  }
  return visit(value, 0);
}

/** UTF-8 上限按最终写入的 JSON 计算，序列化异常视为非法条目。 */
export function limitedJson(value: unknown, maxBytes: number): string | undefined {
  try {
    if (!boundedJson(value)) return;
    const json = JSON.stringify(value);
    if (new TextEncoder().encode(json).byteLength <= maxBytes) return json;
  } catch {
    // 结构异常只拒绝本条记录。
  }
}
