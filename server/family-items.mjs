// 家庭共享数据校验与增量读写。by AI.Coding
import { FAMILY_ITEM_RULES } from '../src/activities/index';
import { limitedJson } from '../src/engine/bounded-json';
import { recordOut } from './records.mjs';

const ID = /^[a-z0-9][a-z0-9_-]{0,79}$/i;
const MAX_BYTES = 8192;
const MAX_VER = 1_000_000;

/** 数据库字段在同步接口统一为 camelCase。 */
export function familyItemOut(row) {
  return {
    id: row.id,
    familyId: row.family_id,
    memberId: row.member_id,
    type: row.type,
    json: JSON.parse(row.json),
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
    'SELECT * FROM records WHERE family_id=? AND started_at>=? AND started_at<? AND suspicious=0',
  );
  const get = (familyId, id) => {
    const row = find.get(id);
    return row?.family_id === familyId && !row.deleted ? familyItemOut(row) : undefined;
  };
  return {
    list(familyId, type) {
      return list.all(familyId, type).map(familyItemOut);
    },
    get,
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
          previous.member_id !== raw.memberId)
      )
        return fail('family item owner mismatch');
      const oldItem = previous && familyItemOut(previous);
      // 离线寄出的新纸条也用 PIN 拒绝码保留待同步队列。
      const parentNote =
        raw.type === 'note' &&
        ((!oldItem && (raw.deleted || !raw.json?.replyTo)) ||
          (oldItem && !oldItem.deleted && !oldItem.json?.replyTo));
      if ((raw.type === 'pack' || rule.access === 'parent' || parentNote) && !pin)
        return fail('pin required');
      if (previous?.deleted || (previous && raw.ver <= previous.ver)) {
        return { id: raw.id, ver: raw.ver, item: familyItemOut(previous) };
      }
      // 删除可以先于首次创建到达；墓碑也占用同一个 ID。
      const json = raw.deleted
        ? 'null'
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
            records: (from, to) => records.all(familyId, from, to).map(recordOut),
          }))
      )
        return fail('bad family item content', previous);
      if (!raw.deleted && !previous && count.get(familyId, raw.type).n >= rule.maxItems)
        return fail('family item limit');
      const t = clock();
      put.run(
        raw.id,
        familyId,
        raw.memberId,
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
