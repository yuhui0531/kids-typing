// 短期概览缓存和会话绑定的下钻凭证。旧版本不保留明细。by AI.Coding
import { randomUUID } from 'node:crypto';
import { dayStart } from '../src/engine/time';

export const DASHBOARD_TTL_MS = 60000;
const MAX_BYTES = 1024 * 1024;
const MAX_ENTRIES = 20;
const MAX_TOKENS = 128;

/** 保存有限的概览响应和日期凭证，修订变更后立即停止复用任何旧行。 */
export function createDashboardSnapshots(now) {
  const cache = new Map();
  const tokens = new Map();
  let revision, privacyRevision;
  let bytes = 0;

  /** 过期、时钟回拨或跨日后不再使用原查询时间。 */
  function valid({ at, expiresAt }, time) {
    return time >= at && time < expiresAt && dayStart(time) === dayStart(at);
  }

  /** 消费缓存前统一清理已经无效的响应和凭证。 */
  function retain(liveRevision, livePrivacyRevision) {
    const privacyChanged = livePrivacyRevision !== privacyRevision;
    if (privacyChanged) {
      privacyRevision = livePrivacyRevision;
      tokens.clear();
    }
    if (liveRevision !== revision || privacyChanged) {
      revision = liveRevision;
      cache.clear();
      bytes = 0;
    }
    const time = now();
    for (const [key, entry] of cache) {
      if (valid(entry, time)) continue;
      cache.delete(key);
      bytes -= entry.size;
    }
    for (const [token, entry] of tokens) {
      if (!valid(entry, time) || (!entry.lease && entry.revision !== revision))
        tokens.delete(token);
    }
  }

  return {
    retain,
    /** 相同时间范围和自然日期读取同一次概览。 */
    get(key) {
      return cache.get(key);
    },
    /** Worker 已主动回收时让 UI 重新查询，也避免再次签发无效凭证。 */
    dropLease(lease) {
      if (!lease) return;
      for (const [token, entry] of tokens) if (entry.lease === lease) tokens.delete(token);
      for (const [key, entry] of cache) {
        if (entry.lease !== lease) continue;
        bytes -= entry.size;
        cache.delete(key);
      }
    },
    /** 明细只驻留在 Worker 当前请求内，概览缓存同时限制条数和字节数。 */
    save(key, entry) {
      const size = Buffer.byteLength(JSON.stringify(entry.body));
      if (size > MAX_BYTES) return;
      const old = cache.get(key);
      if (old) {
        bytes -= old.size;
        cache.delete(key);
      }
      while (cache.size >= MAX_ENTRIES || bytes + size > MAX_BYTES) {
        const first = cache.keys().next().value;
        bytes -= cache.get(first).size;
        cache.delete(first);
      }
      cache.set(key, { ...entry, size });
      bytes += size;
    },
    /** 同一概览和登录会话复用凭证，翻页不会延长其寿命。 */
    issue({ body, at, expiresAt, lease }, session) {
      const { from, end, asOf } = body;
      for (const [token, entry] of tokens) {
        if (
          entry.session === session &&
          entry.from === from &&
          entry.end === end &&
          entry.asOf === asOf &&
          entry.at === at &&
          entry.revision === body.revision &&
          entry.lease === lease
        )
          return token;
      }
      if (tokens.size >= MAX_TOKENS) tokens.delete(tokens.keys().next().value);
      const token = randomUUID();
      tokens.set(token, {
        session,
        from,
        end,
        asOf,
        at,
        expiresAt,
        lease,
        revision: body.revision,
        cards: body.cards,
      });
      return token;
    },
    /** 凭证仅在原登录会话和原日期范围内有效。 */
    read(token, session, { from, end }) {
      const entry = tokens.get(token);
      return entry?.session === session && entry.from === from && entry.end === end ? entry : null;
    },
  };
}
