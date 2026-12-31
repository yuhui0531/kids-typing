// 家庭增量下载按水位和主键分段读取，把每次序列化限制在一页内。by AI.Coding
import { NOT_IME } from './dashboard.mjs';
import { familyItemOut } from './family-items.mjs';
import { BASE_PULL_GENERATION } from '../deploy/sqlite-meta.mjs';

const PAGE_BYTES = 512 * 1024;
const PAGE_ROWS = 1024;
// 给顶层字段和续页标记留空间。旧数据如超过整页预算，单独交付并明确标记。
const PAGE_ENVELOPE = 4 * 1024;

/** 续页标记只是定位信息，每次请求仍使用本次鉴权所得的家庭 ID。 */
function readMarker(raw, familyId, since, head, generation, fail) {
  let marker;
  try {
    if (raw.length > 1500 || !/^[a-zA-Z0-9_-]+$/.test(raw)) throw new Error('format');
    marker = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
  } catch {
    fail(400, 'bad pull page');
  }
  if (
    !marker ||
    marker.familyId !== familyId ||
    marker.since !== since ||
    !Number.isSafeInteger(marker.until) ||
    marker.until < since ||
    !Number.isInteger(marker.section) ||
    marker.section < 0 ||
    marker.section >= 6 ||
    !Number.isSafeInteger(marker.week) ||
    !Array.isArray(marker.key) ||
    marker.key.length !== 3 ||
    !Number.isSafeInteger(marker.key[0]) ||
    marker.key[0] <= since ||
    marker.key[0] > marker.until ||
    !marker.key.slice(1).every((key) => typeof key === 'string' && key.length <= 160)
  )
    fail(400, 'bad pull page');
  if ((marker.generation ?? BASE_PULL_GENERATION) !== generation)
    fail(409, 'pull generation changed', { generation });
  if (marker.until > head) fail(409, 'pull page expired');
  return marker;
}

/** 同一时间可能写多行，排序始终附带能唯一定位该表记录的完整键。 */
export function createPullPager(db, { memberOut, recordOut, fail }) {
  const prepare = (sql) => {
    const query = db.prepare(sql);
    query.setAllowUnknownNamedParameters(true);
    return query;
  };
  const sources = [
    [
      'deleted',
      prepare(`SELECT member_id, deleted_at AS t, member_id AS a, '' AS b
      FROM deleted_members WHERE family_id=:familyId AND deleted_at>:since AND deleted_at<=:until
        AND (deleted_at, member_id)>(:at, :a)
      ORDER BY deleted_at, member_id LIMIT :limit`),
      (row) => row.member_id,
    ],
    [
      'members',
      prepare(`SELECT *, updated_at AS t, id AS a, '' AS b
      FROM members WHERE family_id=:familyId AND updated_at>:since AND updated_at<=:until
        AND (updated_at, id)>(:at, :a)
      ORDER BY updated_at, id LIMIT :limit`),
      memberOut,
    ],
    [
      'progress',
      prepare(`SELECT p.*, p.updated_at AS t, p.member_id AS a, p.lesson_id AS b
      FROM progress p JOIN members m ON m.id=p.member_id
      WHERE m.family_id=:familyId AND p.updated_at>:since AND p.updated_at<=:until
        AND (p.member_id, p.updated_at, p.lesson_id)>(:a, :at, :b)
      ORDER BY p.member_id, p.updated_at, p.lesson_id LIMIT :limit`),
      (row) => ({
        ...JSON.parse(row.data_json),
        profileId: row.member_id,
        lessonId: row.lesson_id,
      }),
    ],
    [
      'keyStats',
      prepare(`SELECT k.*, k.updated_at AS t, k.member_id AS a, k.key AS b
      FROM key_stats k JOIN members m ON m.id=k.member_id
      WHERE m.family_id=:familyId AND k.updated_at>:since AND k.updated_at<=:until
        AND (k.member_id, k.updated_at, k.key)>(:a, :at, :b)
      ORDER BY k.member_id, k.updated_at, k.key LIMIT :limit`),
      (row) => ({ ...JSON.parse(row.stat_json), profileId: row.member_id, key: row.key }),
    ],
    [
      'familyItems',
      prepare(`SELECT *, updated_at AS t, id AS a, '' AS b
      FROM family_items WHERE family_id=:familyId AND updated_at>:since AND updated_at<=:until
        AND (updated_at, id)>(:at, :a)
      ORDER BY updated_at, id LIMIT :limit`),
      familyItemOut,
    ],
    [
      'records',
      prepare(`SELECT r.*, r.updated_at AS t, r.member_id AS a, r.client_id AS b,
        k.per_key_json AS pull_keys_json FROM records r
      LEFT JOIN record_keys k ON k.member_id=r.member_id AND k.client_id=r.client_id
        AND (r.posture_json IS NOT NULL OR (
          r.kind IN ('lesson','drill') AND r.complete=1 AND r.suspicious=0 AND
          r.started_at>=:week AND ${NOT_IME}
        ))
      WHERE r.family_id=:familyId AND r.updated_at>:since AND r.updated_at<=:until
        AND (r.updated_at, r.member_id, r.client_id)>(:at, :a, :b)
      ORDER BY r.updated_at, r.member_id, r.client_id LIMIT :limit`),
      recordOut,
    ],
  ];
  // 跨页期间改写或清除学习投影的成员，不能用缺少旧行的快照对账。
  const changedLearning = db.prepare(`SELECT id AS member_id FROM members m WHERE family_id=?
    AND (EXISTS(SELECT 1 FROM progress p WHERE p.member_id=m.id AND p.updated_at>?)
      OR EXISTS(SELECT 1 FROM key_stats k WHERE k.member_id=m.id AND k.updated_at>?))`);
  const removedAfter = db.prepare(
    'SELECT 1 FROM deleted_members WHERE family_id=? AND deleted_at>? LIMIT 1',
  );

  /** 查询至多一页，水位之后发生的变化在完成后从普通增量继续读取。 */
  return function pullPage(
    familyId,
    since,
    head,
    startWeek,
    after,
    generation = BASE_PULL_GENERATION,
  ) {
    const marker =
      after === null
        ? {
            familyId,
            since,
            generation,
            until: Math.max(since, head),
            week: startWeek,
            section: 0,
            key: [since, '', ''],
          }
        : readMarker(after, familyId, since, head, generation, fail);
    const { until, week } = marker;
    const body = {
      cursor: until,
      generation,
      deleted: [],
      members: [],
      progress: [],
      keyStats: [],
      familyItems: [],
      records: [],
    };
    let size = PAGE_ENVELOPE;
    let count = 0;
    let oversized = false;
    let last;
    let hasMore = false;
    for (let section = marker.section; section < sources.length && !hasMore; section++) {
      const [name, query, convert] = sources[section];
      const [at, a, b] = section === marker.section ? marker.key : [since, '', ''];
      for (const row of query.iterate({
        familyId,
        since,
        until,
        week,
        at,
        a,
        b,
        limit: PAGE_ROWS + 1,
      })) {
        if (count >= PAGE_ROWS || oversized) {
          hasMore = true;
          break;
        }
        const entry = convert(row);
        const bytes = Buffer.byteLength(JSON.stringify(entry), 'utf8') + 1;
        if (count && size + bytes > PAGE_BYTES) {
          hasMore = true;
          break;
        }
        oversized = size + bytes > PAGE_BYTES;
        body[name].push(entry);
        size += bytes;
        count++;
        last = { ...marker, section, key: [row.t, row.a, row.b] };
      }
    }
    const next = hasMore ? Buffer.from(JSON.stringify(last)).toString('base64url') : null;
    return {
      ...body,
      page: {
        from: after,
        next,
        // 尚不认识恢复世代的旧端可保持原游标，不能让一页的 head 低于 cursor。
        head: Math.max(until, head),
        ...(oversized && { oversized: true }),
        ...(!next &&
          head > until && {
            learningChanged: changedLearning
              .all(familyId, until, until)
              .map((row) => row.member_id),
            ...(removedAfter.get(familyId, until) && { membersChanged: true }),
          }),
      },
    };
  };
}
