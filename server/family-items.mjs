// 家庭共享数据校验与增量读写。by AI.Coding
import { decodePattern, patternKey } from '../src/activities/maze-draw/logic';
import { correctChars } from '../src/activities/lighthouse/logic';
import { FAMILY_ITEM_RULES } from '../src/activities/index';
import { limitedJson } from '../src/engine/bounded-json';
import { recordOut } from './records.mjs';

const ID = /^[a-z0-9][a-z0-9_-]{0,79}$/i;
const MAX_BYTES = 8192;
const MAX_VER = 1_000_000;
const PARENT_CLEANUP = new Set([
  'creation',
  'maze-pattern',
  'note',
  'relay',
  'memory',
  'routebook',
  'routebook-receipt',
]);

/** 数据库字段在同步接口统一为 camelCase。 */
export function familyItemOut(row) {
  return {
    id: row.id,
    familyId: row.family_id,
    memberId: row.member_id,
    type: row.type,
    json: row.deleted ? null : JSON.parse(row.json),
    ver: row.ver,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deleted: !!row.deleted,
  };
}

/** 并发写入同一版本时先到者胜出；需要保留多份的玩法用不同 ID。 */
export function familyItemStore(db, clock, now) {
  const find = db.prepare('SELECT * FROM family_items WHERE id=?');
  const count = db.prepare(
    'SELECT count(*) n FROM family_items WHERE family_id=? AND type=? AND deleted=0',
  );
  const put =
    db.prepare(`INSERT INTO family_items (id,family_id,member_id,type,json,ver,created_at,updated_at,deleted)
    VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET json=excluded.json, ver=excluded.ver,
    updated_at=excluded.updated_at, deleted=excluded.deleted`);
  const delta = db.prepare(
    'SELECT * FROM family_items WHERE family_id=? AND updated_at>? ORDER BY updated_at',
  );
  const list = db.prepare('SELECT * FROM family_items WHERE family_id=? AND type=? AND deleted=0');
  const records = db.prepare(
    'SELECT * FROM records WHERE family_id=? AND started_at>=? AND started_at<? AND complete=1 AND suspicious=0',
  );
  // 老雨局没有持久化正确字符数，按不可变记录缓存首次重放结果。
  const rainCache = new Map();
  const lighthouseRecords = (familyId, from, to) =>
    records.all(familyId, from, to).map((row) => {
      const record = recordOut(row);
      if (!record.rain || record.rainCorrectChars !== undefined) return record;
      const key = `${row.member_id}:${row.client_id}:${row.updated_at}`;
      if (!rainCache.has(key)) {
        if (rainCache.size >= 2048) rainCache.delete(rainCache.keys().next().value);
        rainCache.set(key, correctChars(record));
      }
      return { ...record, rainCorrectChars: rainCache.get(key) };
    });
  const drawings = db.prepare(`SELECT json FROM family_items
    WHERE family_id=? AND type='maze-pattern' AND deleted=0 AND member_id=? AND id<>?`);
  const archivePack = db.prepare('INSERT OR IGNORE INTO family_pack_versions VALUES (?,?,?)');
  const packVersion = db.prepare('SELECT json FROM family_pack_versions WHERE id=? AND ver=?');
  const replyExists = db.prepare(`SELECT 1 FROM family_items WHERE family_id=? AND member_id=?
    AND type='note' AND json_extract(json, '$.replyTo')=? AND id<>? LIMIT 1`);
  const routeReceiptExists =
    db.prepare(`SELECT 1 FROM family_items WHERE family_id=? AND member_id=?
    AND type='routebook-receipt' AND deleted=0 AND json_extract(json, '$.routeItemId')=? AND id<>? LIMIT 1`);
  const get = (familyId, id) => {
    const row = find.get(id);
    return row?.family_id === familyId && !row.deleted ? familyItemOut(row) : undefined;
  };
  return {
    list(familyId, type) {
      return list.all(familyId, type).map(familyItemOut);
    },
    get,
    // 已删卡包的版本快照只给同家庭的成绩校验使用。
    forRecord(familyId, id, ver) {
      const row = find.get(id);
      if (row?.family_id !== familyId) return;
      if (row.type === 'pack' && ver !== undefined) {
        if (!row.deleted && row.ver === ver) return familyItemOut(row);
        const archived = packVersion.get(id, ver);
        if (archived) return familyItemOut({ ...row, ...archived, ver, deleted: 0 });
        return;
      }
      if (!row.deleted) return familyItemOut(row);
    },
    changes(familyId, since) {
      return delta.all(familyId, since).map(familyItemOut);
    },
    write(familyId, members, pin, raw) {
      const fail = (reason, row) => ({
        id: typeof raw?.id === 'string' ? raw.id : undefined,
        ver: Number.isInteger(raw?.ver) ? raw.ver : undefined,
        reason,
        ...(row && { item: familyItemOut(row) }),
      });
      if (
        typeof raw?.id !== 'string' ||
        !ID.test(raw.id) ||
        !Number.isInteger(raw.ver) ||
        raw.ver < 1 ||
        raw.ver > MAX_VER ||
        typeof raw.deleted !== 'boolean' ||
        !members.has(raw.memberId) ||
        raw.familyId !== familyId
      )
        return fail('bad family item');
      const rule = FAMILY_ITEM_RULES.get(raw.type);
      if (!rule) return fail('unknown family item type');
      const previous = find.get(raw.id);
      if (
        previous &&
        (previous.family_id !== familyId ||
          previous.type !== raw.type ||
          (previous.member_id !== raw.memberId &&
            rule.access !== 'parent' &&
            !(pin && raw.deleted && PARENT_CLEANUP.has(raw.type))))
      )
        return fail('family item owner mismatch');
      const oldItem = previous && familyItemOut(previous);
      // 离线寄出的新纸条也用 PIN 拒绝码保留待同步队列。
      const parentNote =
        raw.type === 'note' &&
        ((!oldItem && (raw.deleted || !raw.json?.replyTo)) ||
          (oldItem && !oldItem.deleted && !oldItem.json?.replyTo));
      if (
        (rule.access === 'parent' || parentNote || (raw.deleted && raw.type === 'memory')) &&
        !pin
      )
        return fail('pin required');
      if (previous?.deleted || (previous && raw.ver <= previous.ver)) {
        return { id: raw.id, ver: raw.ver, item: familyItemOut(previous) };
      }
      // 删除可以先于首次创建到达；墓碑也占用同一个 ID。
      const json = raw.deleted
        ? raw.type === 'note'
          ? (previous?.json ?? 'null')
          : 'null'
        : limitedJson(raw.json, Math.min(rule.maxBytes ?? MAX_BYTES, MAX_BYTES));
      if (
        !raw.deleted &&
        (!json ||
          !rule.validate(raw.json, {
            id: raw.id,
            familyId,
            pin,
            now: now(),
            memberId: raw.memberId,
            previous: oldItem,
            familyItem: (id) => get(familyId, id),
            hasMember: (id) => members.has(id),
            records: (from, to) => lighthouseRecords(familyId, from, to),
          }))
      )
        return fail('bad family item content', previous);
      if (
        !raw.deleted &&
        raw.type === 'note' &&
        raw.json?.replyTo &&
        replyExists.get(familyId, raw.memberId, raw.json.replyTo, raw.id)
      )
        return fail('note already answered');
      if (
        !raw.deleted &&
        raw.type === 'routebook-receipt' &&
        raw.json?.routeItemId &&
        routeReceiptExists.get(familyId, raw.memberId, raw.json.routeItemId, raw.id)
      )
        return fail('routebook receipt already exists');
      if (!raw.deleted && raw.type === 'maze-pattern') {
        const artwork = decodePattern(raw.json);
        if (artwork) {
          const key = patternKey(artwork);
          for (const row of drawings.iterate(familyId, raw.memberId, raw.id)) {
            const earlier = decodePattern(JSON.parse(row.json));
            if (earlier && patternKey(earlier) === key) return fail('drawing already exists');
          }
        }
      }
      if (!raw.deleted && !previous && count.get(familyId, raw.type).n >= rule.maxItems)
        return fail('family item limit');
      if (raw.type === 'pack' && previous)
        archivePack.run(previous.id, previous.ver, previous.json);
      const t = clock();
      put.run(
        raw.id,
        familyId,
        previous?.member_id ?? raw.memberId,
        raw.type,
        json,
        raw.ver,
        previous?.created_at ?? t,
        t,
        +raw.deleted,
      );
      return { id: raw.id, ver: raw.ver, item: familyItemOut(find.get(raw.id)) };
    },
  };
}
