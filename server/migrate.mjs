// 旧数据合并导入（本机档案、旧同步码、导入文件共用）。family-design 第 9 节。
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { tx } from './db.mjs';
import { DEFAULT_SETTINGS, HttpError, memberOut } from './app.mjs';

const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const arr = (x) => (Array.isArray(x) ? x : []);
const BOOL_SETTINGS = ['sound', 'voice', 'animations', 'alwaysHint', 'handDemo'];

function settingsOf(s) {
  const out = { ...DEFAULT_SETTINGS };
  if (!isObj(s)) return out;
  for (const k of BOOL_SETTINGS) if (typeof s[k] === 'boolean') out[k] = s[k];
  if (['slow', 'mid', 'fast'].includes(s.demoSpeed)) out.demoSpeed = s.demoSpeed;
  if (typeof s.handOpacity === 'number' && s.handOpacity >= 0.4 && s.handOpacity <= 1)
    out.handOpacity = s.handOpacity;
  return out;
}
const cleanMap = (x, ok) =>
  isObj(x) ? Object.fromEntries(Object.entries(x).filter(([k, v]) => k.length <= 40 && ok(v))) : {};
const isProgress = (p) =>
  isObj(p) &&
  typeof p.lessonId === 'string' &&
  ['stars', 'bestAccuracy', 'bestWpm', 'attempts', 'failStreak'].every((k) =>
    Number.isFinite(p[k]),
  ) &&
  typeof p.provisional === 'boolean';
const isKeyStat = (k) =>
  isObj(k) &&
  typeof k.key === 'string' &&
  k.key.length <= 4 &&
  ['emaErr', 'emaMs', 'n', 'updatedAt'].every((f) => Number.isFinite(k[f])) &&
  isObj(k.confusions);

/** 读旧同步码的数据（只读挂载的目录）；没有返回 null */
export async function legacyDoc(dir, code) {
  try {
    const f = join(dir, createHash('sha256').update(code).digest('hex') + '.json');
    const j = JSON.parse(await readFile(f, 'utf8'));
    return j?.data ? { rev: j.rev, data: j.data } : null;
  } catch (e) {
    if (e.code === 'ENOENT') return null;
    throw e;
  }
}

/**
 * 把一份导出 JSON 的指定档案合并进家庭。整批一个事务，失败全部回滚。
 * claim：同步码认领 { codeHash, rev }，和导入在同一个事务里记下。
 */
/** 预览：列出可以导入的档案（不写库） */
export function previewDoc(doc) {
  if (!isObj(doc) || doc.app !== 'kids-typing' || !Array.isArray(doc.profiles))
    throw new HttpError(400, 'not kids-typing data');
  const gone = new Set(arr(doc.deleted));
  return doc.profiles
    .filter((p) => isObj(p) && typeof p.id === 'string' && !gone.has(p.id))
    .map((p) => ({
      id: p.id,
      ...(typeof p.name === 'string' && { name: p.name.slice(0, 20) }),
      avatar: String(p.avatar),
      sessions: arr(doc.sessions).filter((x) => x?.profileId === p.id).length,
    }));
}

export function importDoc(ctx, familyId, doc, pick, claim) {
  const { db, q, clock, now, storeRecord, checkRecord, maxMembers } = ctx;
  if (!isObj(doc) || doc.app !== 'kids-typing' || !Array.isArray(doc.profiles))
    throw new HttpError(400, 'not kids-typing data');
  const docDeleted = new Set(arr(doc.deleted).filter((x) => typeof x === 'string'));
  const serverDeleted = (id) =>
    !!q('SELECT 1 FROM deleted_members WHERE family_id = ? AND member_id = ?').get(familyId, id);
  const profiles = doc.profiles.filter(
    (p) =>
      isObj(p) &&
      typeof p.id === 'string' &&
      p.id.length <= 64 &&
      typeof p.avatar === 'string' &&
      !docDeleted.has(p.id) &&
      !serverDeleted(p.id) &&
      (!Array.isArray(pick) || pick.includes(p.id)),
  );
  const alias = (old) =>
    q('SELECT member_id FROM member_aliases WHERE family_id = ? AND old_id = ?').get(familyId, old)
      ?.member_id;

  return tx(db, () => {
    const existing = q('SELECT COUNT(*) n FROM members WHERE family_id = ?').get(familyId).n;
    const added = profiles.filter((p) => !alias(p.id)).length;
    if (existing + added > maxMembers)
      throw new HttpError(409, 'too many members', { room: maxMembers - existing });

    const remap = {};
    let records = 0;
    let skipped = 0;
    for (const p of profiles) {
      let mid = alias(p.id);
      const createdAt = Number.isInteger(p.createdAt) ? p.createdAt : now();
      if (!mid) {
        mid = randomUUID();
        const t = clock();
        q(
          `INSERT INTO members (id, family_id, nickname, avatar, settings_json, games_json, badges_json,
            created_at, joined_at, edited_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
        ).run(
          mid,
          familyId,
          typeof p.name === 'string' && p.name.trim() ? p.name.trim().slice(0, 20) : null,
          /^[a-z0-9_-]{1,32}$/i.test(p.avatar) ? p.avatar : 'bear',
          JSON.stringify(settingsOf(p.settings)),
          JSON.stringify(
            cleanMap(
              p.games,
              (g) => isObj(g) && Number.isInteger(g.score) && Number.isInteger(g.level),
            ),
          ),
          JSON.stringify(cleanMap(p.badges, Number.isInteger)),
          createdAt,
          now(),
          Number.isInteger(p.editedAt) ? p.editedAt : createdAt,
          t,
        );
        q('INSERT INTO member_aliases (family_id, old_id, member_id) VALUES (?,?,?)').run(
          familyId,
          p.id,
          mid,
        );
      }
      remap[p.id] = mid;
      const t = clock();
      // 迁移来的快照作为起点：只补服务端还没有的
      for (const pr of arr(doc.progress).filter((x) => x?.profileId === p.id && isProgress(x))) {
        const { profileId: _p, lessonId, ...data } = pr;
        q(
          'INSERT OR IGNORE INTO progress (member_id, lesson_id, data_json, updated_at) VALUES (?,?,?,?)',
        ).run(mid, lessonId, JSON.stringify(data), t);
      }
      for (const ks of arr(doc.keyStats).filter((x) => x?.profileId === p.id && isKeyStat(x))) {
        const { profileId: _p, key, ...stat } = ks;
        q(
          'INSERT OR IGNORE INTO key_stats (member_id, key, stat_json, updated_at) VALUES (?,?,?,?)',
        ).run(mid, key, JSON.stringify(stat), t);
      }
      for (const s of arr(doc.sessions).filter((x) => x?.profileId === p.id)) {
        const legacyKey = `${p.id}|${s.startedAt}|${s.kind}|${s.refId}`;
        if (q('SELECT 1 FROM records WHERE member_id = ? AND legacy_key = ?').get(mid, legacyKey))
          continue;
        const c = checkRecord(
          { ...s, clientId: randomUUID(), ver: 1, obs: [], medianMs: null },
          { now: now(), memberCreatedAt: createdAt },
        );
        if (c.reason) {
          skipped++;
          continue;
        }
        storeRecord(familyId, mid, c, { legacyKey, applied: true });
        records++;
      }
    }
    // 本机删过的档案：以后别的来源再带进来一律丢弃
    for (const id of docDeleted)
      q(
        'INSERT OR IGNORE INTO deleted_members (family_id, member_id, deleted_at) VALUES (?,?,?)',
      ).run(familyId, id, clock());
    const members = Object.values(remap).map((id) =>
      memberOut(q('SELECT * FROM members WHERE id = ?').get(id)),
    );
    const result = { members, remap, imported: { members: added, records, skipped } };
    if (claim)
      q(
        'INSERT INTO legacy_claims (code_hash, family_id, rev, claimed_at, result_json) VALUES (?,?,?,?,?)',
      ).run(
        claim.codeHash,
        familyId,
        claim.rev,
        now(),
        // 只记映射和计数，不存昵称头像；重试时按映射重新取成员
        JSON.stringify({ remap, imported: result.imported }),
      );
    return result;
  });
}
