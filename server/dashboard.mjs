import { DAY, dayStart, monthStart, nextMonthStart, weekStart } from '../src/engine/time';
import { LESSONS } from '../src/content/lessons';
import { POSTCARD } from '../src/engine/postcard';
import { IME_DRILL_PREFIX } from '../src/engine/metrics';
import { recordOut } from './records.mjs';
import { prepareNamed } from './db.mjs';

const H8 = 8 * 3600000;

// ---------- 口径的 SQL 版本（与 src/engine/metrics.ts 同义，测试里用同一组数据核对） ----------
export const EFF = `r.kind IN ('lesson','drill') AND NOT (r.kind = 'lesson' AND r.ref_id LIKE '0-%')
  AND r.target_chars > 0 AND (r.complete = 1 OR r.duration_ms >= 30000)`;
export const SAMPLE = `${EFF} AND r.complete = 1 AND r.suspicious = 0`;
export const NOT_IME = `(r.ref_id != '${POSTCARD}' AND NOT ((r.kind = 'lesson' AND r.ref_id LIKE '10-%') OR (r.kind = 'drill' AND r.ref_id LIKE '${IME_DRILL_PREFIX}%')))`;
const dayOf = (col) => `CAST((${col} + ${H8}) / ${DAY} AS INTEGER)`;
/** 家庭集合：截至期末已注册、当前没有禁用 */
export const FAMSET = `f.status = 'active' AND f.created_at < $end`;

const UNITS = [
  ...new Set(LESSONS.filter((l) => l.kind === 'lesson' && l.unit > 0).map((l) => l.unit)),
];
const UNIT_LESSONS = new Map(
  UNITS.map((u) => [
    u,
    LESSONS.filter((l) => l.unit === u && l.kind === 'lesson').map((l) => l.id),
  ]),
);

export function computeDashboard(db, { from, end, asOf }) {
  const q = (sql) => prepareNamed(db, sql);
  const p = { $from: from, $end: end };
  const one = (sql, params = p) => q(sql).get(params);
  const all = (sql, params = p) => q(sql).all(params);
  const famTotal = one(
    `SELECT COUNT(*) n, SUM(status != 'active') disabled FROM families WHERE created_at < $end`,
  );
  const famSet = one(`SELECT COUNT(*) n FROM families f WHERE ${FAMSET}`).n;
  const famNew = one(
    `SELECT COUNT(*) n FROM families f WHERE ${FAMSET} AND f.created_at >= $from`,
  ).n;
  const MEMSET = `m.joined_at < $end AND m.family_id IN (SELECT f.id FROM families f WHERE ${FAMSET})`;
  const memTotal = one(`SELECT COUNT(*) n FROM members m WHERE ${MEMSET}`).n;
  const memNew = one(`SELECT COUNT(*) n FROM members m WHERE ${MEMSET} AND m.joined_at >= $from`).n;
  const last = asOf - 1;
  const day = dayStart(last);
  const week = weekStart(last);
  const month = monthStart(last);
  // 按成员限界探测，命中第一条有效练习便可确定窗口内是否活跃。
  const practicedIn = (begin, until) =>
    `EXISTS (SELECT 1 FROM records r WHERE r.member_id = m.id
       AND r.started_at >= ${begin} AND r.started_at < ${until} AND ${EFF})`;
  const activity = one(
    `WITH visits AS MATERIALIZED (
       SELECT m.family_id, m.joined_at, ${practicedIn('$from', '$end')} period,
         ${practicedIn('$day', '$dayEnd')} day, ${practicedIn('$week', '$weekEnd')} week,
         ${practicedIn('$month', '$monthEnd')} month
       FROM members m JOIN families f ON f.id = m.family_id WHERE ${FAMSET}
     )
     SELECT COUNT(DISTINCT family_id) FILTER (WHERE period) families,
       COUNT(*) FILTER (WHERE period AND joined_at < $end) members,
       COUNT(*) FILTER (WHERE day AND joined_at < $dayEnd) dau,
       COUNT(*) FILTER (WHERE week AND joined_at < $weekEnd) wau,
       COUNT(*) FILTER (WHERE month AND joined_at < $monthEnd) mau FROM visits`,
    {
      ...p,
      $day: day,
      $week: week,
      $month: month,
      $dayEnd: Math.min(day + DAY, end),
      $weekEnd: Math.min(week + 7 * DAY, end),
      $monthEnd: Math.min(nextMonthStart(last), end),
    },
  );
  // 三张趋势图和期间练习卡共享每天的原始分子、分母。游戏只计局数和时长。
  const sample = `r.kind != 'game' AND r.complete = 1 AND r.suspicious = 0`;
  const daily = all(
    `WITH member_days AS (
       SELECT ${dayOf('r.started_at')} d, m.family_id family, m.joined_at joined,
       COUNT(*) FILTER (WHERE r.kind != 'game') n,
       COALESCE(SUM(r.duration_ms) FILTER (WHERE r.kind != 'game'), 0) ms,
       COUNT(*) FILTER (WHERE r.kind = 'game') games,
       COALESCE(SUM(r.duration_ms) FILTER (WHERE r.kind = 'game'), 0) gameMs,
       SUM(r.first_try_correct) FILTER (WHERE ${sample}) ftc,
       SUM(r.target_chars) FILTER (WHERE ${sample}) tc,
       SUM(r.wpm * r.target_chars) FILTER (WHERE ${sample} AND ${NOT_IME}) wn,
       SUM(r.target_chars) FILTER (WHERE ${sample} AND ${NOT_IME}) wd
       FROM members m JOIN families f ON f.id = m.family_id
       CROSS JOIN records r ON r.member_id = m.id
       WHERE ${FAMSET} AND (r.kind = 'game' OR (${EFF}))
         AND r.started_at >= $from AND r.started_at < $end GROUP BY m.id, d
     )
     SELECT d, SUM(n) n, SUM(ms) ms, SUM(games) games, SUM(gameMs) gameMs,
       COUNT(DISTINCT family) FILTER (WHERE n > 0) families,
       COUNT(*) FILTER (WHERE n > 0 AND joined < $end) members,
       COUNT(*) FILTER (WHERE n > 0) practiceMembers,
       SUM(ftc) ftc, SUM(tc) tc, SUM(wn) wn, SUM(wd) wd FROM member_days GROUP BY d`,
  );
  const total = (field) => daily.reduce((sum, row) => sum + (row[field] ?? 0), 0);
  // 固定从成员进入记录，成员、时间和聚合列在同一索引中，累计统计也不需要逐行回表。
  const cumulative = one(
    `SELECT COUNT(*) n, COALESCE(SUM(duration_ms), 0) ms FROM members m JOIN families f ON f.id = m.family_id
     CROSS JOIN records r ON r.member_id = m.id WHERE ${FAMSET} AND ${EFF} AND r.started_at >= 0 AND r.started_at < $end`,
  );
  // 单元达标：截至期末，该单元全部正课的 firstPassedAt 都早于期末
  const passed = all(
    `SELECT pr.member_id, pr.lesson_id FROM progress pr JOIN members m ON m.id = pr.member_id
       WHERE ${MEMSET} AND json_extract(pr.data_json, '$.firstPassedAt') < $end`,
  );
  const byMember = new Map();
  for (const r of passed)
    (byMember.get(r.member_id) ?? byMember.set(r.member_id, new Set()).get(r.member_id)).add(
      r.lesson_id,
    );
  const unitCleared = UNITS.map((u) => ({
    unit: u,
    members: [...byMember.values()].filter((s) => UNIT_LESSONS.get(u).every((id) => s.has(id)))
      .length,
  }));
  const cards = {
    families: { value: famTotal.n, disabled: famTotal.disabled ?? 0, kind: 'cumulative' },
    newFamilies: { value: famNew, kind: 'period' },
    activeFamilies: { value: activity.families, kind: 'period' },
    inactiveFamilies: { value: famSet - activity.families, kind: 'period' },
    avgMembers: { value: famSet ? memTotal / famSet : null, kind: 'cumulative' },
    members: { value: memTotal, kind: 'cumulative' },
    newMembers: { value: memNew, kind: 'period' },
    activeMembers: { value: activity.members, kind: 'period' },
    inactiveMembers: { value: memTotal - activity.members, kind: 'period' },
    practice: { n: total('n'), ms: total('ms'), kind: 'period' },
    cumPractice: { ...cumulative, kind: 'cumulative' },
    games: { n: total('games'), ms: total('gameMs'), kind: 'period' },
    accuracy: { value: total('tc') ? total('ftc') / total('tc') : null, kind: 'period' },
    wpm: { value: total('wd') ? total('wn') / total('wd') : null, kind: 'period' },
    dau: { value: activity.dau, kind: 'period' },
    wau: { value: activity.wau, kind: 'period' },
    mau: { value: activity.mau, kind: 'period' },
  };
  // 图表：按天（UTC+8）
  const d0 = Math.floor((from + H8) / DAY);
  const days = Math.round((end - from) / DAY);
  const series = (rows, keys, missing = 0) => {
    const m = new Map(rows.map((r) => [r.d, r]));
    return Array.from({ length: days }, (_, i) => {
      const r = m.get(d0 + i) ?? {};
      return Object.fromEntries([
        ['day', from + i * DAY],
        ...keys.map((k) => [k, r[k] ?? missing]),
      ]);
    });
  };
  const cumBefore = (sql) => one(sql).n;
  // 新增排除禁用家庭，累计包含禁用家庭，与两个注册指标各自一致。
  const registrations = series(
    all(
      `SELECT ${dayOf('f.created_at')} d, SUM(f.status = 'active') n, COUNT(*) registered
         FROM families f WHERE f.created_at >= $from AND f.created_at < $end GROUP BY d`,
    ),
    ['n', 'registered'],
  );
  let acc = cumBefore('SELECT COUNT(*) n FROM families WHERE created_at < $from');
  const famDaily = registrations.map(({ day, n, registered }) => {
    acc += registered;
    return { day, n, total: acc };
  });
  const memDaily = series(
    all(
      `SELECT ${dayOf('m.joined_at')} d, COUNT(*) n FROM members m WHERE ${MEMSET} AND m.joined_at >= $from GROUP BY d`,
    ),
    ['n'],
  );
  acc = cumBefore(
    `SELECT COUNT(*) n FROM members m WHERE m.joined_at < $from AND m.family_id IN (SELECT f.id FROM families f WHERE ${FAMSET})`,
  );
  for (const r of memDaily) r.total = acc += r.n;
  const sizes = all(
    `SELECT MIN(c, 5) size, COUNT(*) n FROM (SELECT f.id, (SELECT COUNT(*) FROM members m WHERE m.family_id = f.id AND m.joined_at < $end) c
       FROM families f WHERE ${FAMSET}) GROUP BY size`,
  );
  const charts = {
    families: famDaily,
    members: memDaily,
    sizes: [0, 1, 2, 3, 4, 5].map((s) => ({
      size: s,
      n: sizes.find((x) => x.size === s)?.n ?? 0,
    })),
    active: series(daily, ['families', 'members']),
    practice: series(
      daily.map((r) => ({ ...r, members: r.practiceMembers })),
      ['n', 'members', 'ms'],
    ),
    learning: series(
      daily.map((r) => ({
        d: r.d,
        accuracy: r.tc ? r.ftc / r.tc : null,
        wpm: r.wd ? r.wn / r.wd : null,
      })),
      ['accuracy', 'wpm'],
      null,
    ),
  };
  const recentFamilies = all(
    `SELECT f.id, f.name, f.account, f.created_at createdAt, f.status,
        (SELECT COUNT(*) FROM members m WHERE m.family_id = f.id) members
       FROM families f WHERE f.created_at < $end ORDER BY f.created_at DESC LIMIT 10`,
    { $end: end },
  );
  const recentRecords = all(
    `SELECT r.*, f.name family_name, m.nickname, m.avatar FROM records r
       JOIN families f ON f.id = r.family_id JOIN members m ON m.id = r.member_id
       WHERE r.started_at < $end ORDER BY r.started_at DESC LIMIT 20`,
    { $end: end },
  ).map((r) => ({
    ...recordOut(r),
    familyName: r.family_name,
    nickname: r.nickname,
    avatar: r.avatar,
  }));
  return { from, end, asOf, cards, unitCleared, charts, recentFamilies, recentRecords };
}
