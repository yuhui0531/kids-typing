// 管理目录的排序、摘要和分页在一个只读快照中读取。by AI.Coding
import { LESSONS } from '../src/content/lessons';
import { computeDashboard, EFF, FAMSET, NOT_IME } from './dashboard.mjs';
import { metricsPrivacyRevision, metricsRevision, prepareNamed } from './db.mjs';
import { recordOut } from './records.mjs';

export const PAGE = 20;
const COUNTED_LESSONS = JSON.stringify(LESSONS.filter((l) => l.kind !== 'guide').map((l) => l.id));
const FAMILY_SORT = new Map([
  ['created', 'f.created_at'],
  ['name', 'f.name'],
  ['members', 'members'],
  ['active', 'last_active'],
  ['suspicious', 'suspicious'],
]);
const MEMBER_SORT = new Map([
  ['created', 'm.created_at'],
  ['name', 'm.nickname'],
  ['active', 'last_active'],
]);
const cumulativeFilter = `${EFF} AND r.started_at >= 0 AND r.started_at < $end`;
const cumulativeScope = `${FAMSET} AND ${cumulativeFilter}`;

/** 已鉴权的请求只传服务端固定条件；筛选值和偏移量始终绑定。 */
function directoryRows(db, { section, where, params, sort, dir, page, includeSummary }) {
  const q = (sql) => prepareNamed(db, sql);
  const order = dir === 'asc' ? 'ASC' : 'DESC';
  const offset = (page - 1) * PAGE;
  const p = { ...params, $offset: offset };
  const result = { page, pageSize: PAGE };
  if (section === 'families') {
    const base = `FROM families f WHERE ${where}`;
    const total = q(`SELECT COUNT(*) n ${base}`).get(params).n;
    const rows = q(
      `SELECT f.id, f.name, f.account, f.status, f.created_at createdAt,
        (SELECT COUNT(*) FROM members m WHERE m.family_id = f.id) members,
        (SELECT MAX(r.started_at) FROM records r WHERE r.family_id = f.id AND ${EFF}) last_active,
        (SELECT COUNT(*) FROM records r WHERE r.family_id = f.id AND r.suspicious = 1) suspicious
       ${base} ORDER BY ${FAMILY_SORT.get(sort) ?? 'f.created_at'} ${order}, f.id
       LIMIT ${PAGE} OFFSET $offset`,
    )
      .all(p)
      .map(({ last_active, ...row }) => ({ ...row, lastActiveAt: last_active }));
    return { ...result, total, rows };
  }
  if (section === 'members') {
    const base = `FROM members m JOIN families f ON f.id = m.family_id WHERE ${where}`;
    const total = q(`SELECT COUNT(*) n ${base}`).get(params).n;
    const rows = q(
      `SELECT m.*, f.name family_name,
        (SELECT MAX(r.started_at) FROM records r WHERE r.member_id = m.id AND ${EFF}) last_active,
        (SELECT COUNT(*) FROM progress p WHERE p.member_id = m.id
         AND p.lesson_id IN (SELECT value FROM json_each($countedLessons))
         AND (json_extract(p.data_json, '$.firstPassedAt') IS NOT NULL OR json_extract(p.data_json, '$.provisional') = 1)) passed
       ${base} ORDER BY ${MEMBER_SORT.get(sort) ?? 'm.joined_at'} ${order}, m.id
       LIMIT ${PAGE} OFFSET $offset`,
    ).all({ ...p, $countedLessons: COUNTED_LESSONS });
    return { ...result, total, rows };
  }

  const base = `FROM records r JOIN families f ON f.id = r.family_id JOIN members m ON m.id = r.member_id WHERE ${where}`;
  const cumulative = includeSummary && where === cumulativeScope;
  // 两个集合各自保留记录原来的外键过滤，避免扫描全史时对每行重复回表连接。
  const summaryBase = cumulative
    ? `FROM records r NOT INDEXED WHERE ${cumulativeFilter}
       AND +r.family_id IN (SELECT f.id FROM families f WHERE ${FAMSET})
       AND +r.member_id IN (SELECT id FROM members)`
    : base;
  const sum = includeSummary
    ? q(
        `SELECT COUNT(*) n, COALESCE(SUM(r.duration_ms), 0) ms,
         SUM(r.first_try_correct) ftc, SUM(r.target_chars) tc,
         SUM(CASE WHEN ${NOT_IME} THEN r.wpm * r.target_chars END) wn,
         SUM(CASE WHEN ${NOT_IME} THEN r.target_chars END) wd ${summaryBase}`,
      ).get(params)
    : null;
  const total = sum?.n ?? q(`SELECT COUNT(*) n FROM records r WHERE ${where}`).get(params).n;
  const rows = q(
    `SELECT r.*, f.name family_name, m.nickname, m.avatar ${base}
     ORDER BY r.started_at ${order}, r.client_id, r.member_id LIMIT ${PAGE} OFFSET $offset`,
  )
    .all(p)
    .map((r) => ({
      ...recordOut(r),
      familyId: r.family_id,
      familyName: r.family_name,
      nickname: r.nickname,
      avatar: r.avatar,
    }));
  return {
    ...result,
    total,
    ...(sum && {
      sum: {
        ms: sum.ms,
        accuracy: sum.tc ? sum.ftc / sum.tc : null,
        wpm: sum.wd ? sum.wn / sum.wd : null,
      },
    }),
    rows,
  };
}

/** 先读取修订号固定 WAL 视图。过期下钻不查询明细。 */
export function readAdminQuery(db, query, pinned = false) {
  if (!pinned) db.exec('BEGIN');
  try {
    const privacyRevision = metricsPrivacyRevision(db);
    if (query.kind !== 'directory') return { ...computeDashboard(db, query), privacyRevision };
    const revision = metricsRevision(db);
    if (query.revision !== undefined && query.revision !== revision)
      return { revision, expired: true };
    return { revision, privacyRevision, ...directoryRows(db, query) };
  } finally {
    if (!pinned) db.exec('ROLLBACK');
  }
}
