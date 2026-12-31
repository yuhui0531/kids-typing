// UTC+8 成员日汇总和原始记录共用写事务。by AI.Coding
const DAY = 86400000;
const H8 = 28800000;
const MAX_COMPACT_DAYS = 4;
const MAX_COMPACT_RECORDS = 128;
export const DAY_POSTCARD = 'postcard-v1';
export const DAY_IME_DRILL_PREFIX = 'ime:';
export const EFF = `r.kind IN ('lesson','drill') AND NOT (r.kind = 'lesson' AND r.ref_id LIKE '0-%')
  AND r.target_chars > 0 AND (r.complete = 1 OR r.duration_ms >= 30000)`;
export const SAMPLE = `${EFF} AND r.complete = 1 AND r.suspicious = 0`;
export const NOT_IME = `(r.ref_id != '${DAY_POSTCARD}' AND NOT (
  (r.kind = 'lesson' AND r.ref_id LIKE '10-%') OR
  (r.kind = 'drill' AND (r.ref_id LIKE '${DAY_IME_DRILL_PREFIX}%' OR (r.coral=1 AND r.ref_id LIKE '10-%')))
))`;
export const dashboardPractice = `r.kind = 'game' OR (${EFF})`;
export const dashboardDay = (column) => `CAST((${column} + ${H8}) / ${DAY} AS INTEGER)`;
const sample = `r.kind != 'game' AND r.complete = 1 AND r.suspicious = 0`;
export const dayMeasures = `COUNT(*) FILTER (WHERE r.kind != 'game') n,
  COALESCE(SUM(r.duration_ms) FILTER (WHERE r.kind != 'game'), 0) ms,
  COUNT(*) FILTER (WHERE r.kind = 'game') games,
  COALESCE(SUM(r.duration_ms) FILTER (WHERE r.kind = 'game'), 0) gameMs,
  SUM(r.first_try_correct) FILTER (WHERE ${sample}) ftc,
  SUM(r.target_chars) FILTER (WHERE ${sample}) tc,
  SUM(r.wpm * r.target_chars) FILTER (WHERE ${sample} AND ${NOT_IME}) wn,
  SUM(r.target_chars) FILTER (WHERE ${sample} AND ${NOT_IME}) wd`;
const fields = ['n', 'ms', 'games', 'gameMs', 'ftc', 'tc', 'wn', 'wd'];

/** 只在完整的非负自然日查询复用日桶，其他范围继续读取原记录。 */
export function isCompleteDayRange(from, end) {
  return from >= 0 && (from + H8) % DAY === 0 && (end + H8) % DAY === 0;
}

/** 同一个日桶始终用原始开始时间区间读取，并使用成员时间覆盖索引。 */
function recordsInDay(day) {
  return `r.started_at >= ${day} * ${DAY} - ${H8} AND r.started_at < (${day} + 1) * ${DAY} - ${H8}`;
}

/** 资料变动只标记对应桶，删除时若桶已空则同时移除其标记。 */
function invalidate(row, when) {
  const day = dashboardDay(`${row}.started_at`);
  const key = `member_id=${row}.member_id AND day=${day}`;
  const anyRemaining = `EXISTS (SELECT 1 FROM records r WHERE r.member_id=${row}.member_id AND ${recordsInDay(day)})`;
  return `
    DELETE FROM dashboard_member_days WHERE ${key} AND (${when});
    ${row === 'OLD' ? `DELETE FROM dashboard_dirty_days WHERE ${key} AND (${when}) AND NOT ${anyRemaining};` : ''}
    INSERT INTO dashboard_dirty_days(day, member_id)
      SELECT ${day}, ${row}.member_id WHERE (${when})
      AND EXISTS (SELECT 1 FROM members WHERE id=${row}.member_id)
      ${row === 'OLD' ? `AND ${anyRemaining}` : ''}
      ON CONFLICT(day, member_id) DO NOTHING;`;
}

/** 迁移一次按原成员日分组填充汇总，然后开启有界的脏桶维护。 */
export function installDashboardDays(db) {
  const prior = db.prepare(`SELECT 1 FROM sqlite_schema WHERE name='dashboard_member_days'`).get();
  db.exec(`
    CREATE TABLE IF NOT EXISTS dashboard_member_days (
      day INTEGER NOT NULL,
      member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE ON UPDATE CASCADE,
      n INTEGER NOT NULL, ms REAL NOT NULL, games INTEGER NOT NULL, gameMs REAL NOT NULL,
      ftc INTEGER, tc INTEGER, wn REAL, wd INTEGER,
      PRIMARY KEY (day, member_id)
    ) WITHOUT ROWID;
    CREATE INDEX IF NOT EXISTS dashboard_member_days_owner ON dashboard_member_days(member_id);
    CREATE TABLE IF NOT EXISTS dashboard_dirty_days (
      day INTEGER NOT NULL,
      member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE ON UPDATE CASCADE,
      large INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (day, member_id)
    ) WITHOUT ROWID;
    CREATE INDEX IF NOT EXISTS dashboard_dirty_days_owner ON dashboard_dirty_days(member_id);
    CREATE INDEX IF NOT EXISTS dashboard_small_days ON dashboard_dirty_days(day, member_id) WHERE large=0;
  `);
  if (!prior) {
    db.exec(`INSERT INTO dashboard_member_days (day, member_id, ${fields.join(', ')})
      SELECT ${dashboardDay('r.started_at')} d, r.member_id, ${dayMeasures}
      FROM members m CROSS JOIN records r INDEXED BY records_member_metrics ON r.member_id=m.id
      WHERE r.started_at>=0 AND (${dashboardPractice}) GROUP BY m.id, d`);
  }
  const oldEligible = `OLD.started_at >= 0 AND (${dashboardPractice.replaceAll('r.', 'OLD.')})`;
  const newEligible = `NEW.started_at >= 0 AND (${dashboardPractice.replaceAll('r.', 'NEW.')})`;
  const moved = `OLD.member_id IS NOT NEW.member_id OR ${dashboardDay('OLD.started_at')} IS NOT ${dashboardDay('NEW.started_at')}`;
  db.exec(`
    CREATE TRIGGER IF NOT EXISTS dashboard_day_insert AFTER INSERT ON records WHEN ${newEligible}
      BEGIN ${invalidate('NEW', '1')} END;
    CREATE TRIGGER IF NOT EXISTS dashboard_day_delete AFTER DELETE ON records WHEN ${oldEligible}
      BEGIN ${invalidate('OLD', '1')} END;
    CREATE TRIGGER IF NOT EXISTS dashboard_day_update AFTER UPDATE OF member_id, started_at, kind,
      ref_id, complete, suspicious, target_chars, first_try_correct, wpm, duration_ms, coral ON records
      WHEN (${oldEligible}) OR (${newEligible})
      BEGIN
        ${invalidate('OLD', `(${oldEligible}) AND (NOT (${newEligible}) OR ${moved})`)}
        ${invalidate('NEW', newEligible)}
      END;
    CREATE TRIGGER IF NOT EXISTS dashboard_day_member_insert AFTER INSERT ON members
      BEGIN
        INSERT INTO dashboard_dirty_days(day,member_id)
        SELECT DISTINCT ${dashboardDay('r.started_at')}, NEW.id FROM records r
        WHERE r.member_id=NEW.id AND r.started_at>=0 AND (${dashboardPractice})
        ON CONFLICT(day, member_id) DO NOTHING;
      END;
  `);
}

/** 合并两类日桶时按日输出，同日内保留成员顺序，并供外层直接按日聚合。 */
export function savedMemberDays(activeFamily) {
  // 一元 + 保留值，但不让 SQLite 把家庭集合展开为成员复合索引的查找条件。
  const belongsToActiveFamily = '+m.family_id IN (SELECT id FROM active_dashboard_families)';
  return `active_dashboard_families AS MATERIALIZED (
      SELECT f.id FROM families f WHERE ${activeFamily}
    ), member_days AS NOT MATERIALIZED (
      SELECT d.day d, d.member_id member, m.family_id family, m.joined_at joined,
         ${fields.map((field) => `d.${field}`).join(', ')}
      FROM dashboard_member_days d CROSS JOIN members m INDEXED BY members_dashboard ON m.id = d.member_id
      WHERE d.day >= $firstDay AND d.day < $endDay AND ${belongsToActiveFamily}
      UNION ALL
      SELECT d.day d, d.member_id member, m.family_id family, m.joined_at joined, ${dayMeasures}
      FROM dashboard_dirty_days d CROSS JOIN members m INDEXED BY members_dashboard ON m.id = d.member_id
      CROSS JOIN records r INDEXED BY records_member_metrics ON r.member_id=m.id
      WHERE d.day >= $firstDay AND d.day < $endDay AND ${belongsToActiveFamily}
         AND ${recordsInDay('d.day')} AND (${dashboardPractice})
      GROUP BY d.day, d.member_id
      ORDER BY d, member
    )`;
}

/** 随已有同步写事务小批清理旧日期。大桶保持脏态，且不阻挡后面的桶。 */
export function compactDashboardDays(db, time) {
  const today = Math.floor((time + H8) / DAY);
  const pending = db
    .prepare(
      `SELECT member_id, day FROM dashboard_dirty_days
    WHERE large=0 AND day<? ORDER BY day, member_id LIMIT ${MAX_COMPACT_DAYS}`,
    )
    .all(today);
  if (!pending.length) return;

  const q = (sql) => db.prepare(sql);
  const raw = `FROM records r INDEXED BY records_member_metrics
    WHERE r.member_id=$id AND ${recordsInDay('$day')}`;
  const tooLarge = q(`SELECT 1 ${raw} LIMIT 1 OFFSET ${MAX_COMPACT_RECORDS}`);
  const rebuild = q(`INSERT INTO dashboard_member_days (day, member_id, ${fields.join(', ')})
    SELECT $day, $id, ${dayMeasures} ${raw} AND (${dashboardPractice}) HAVING COUNT(*)>0`);
  const keep = q('UPDATE dashboard_dirty_days SET large=1 WHERE day=$day AND member_id=$id');
  const clear = q('DELETE FROM dashboard_dirty_days WHERE day=$day AND member_id=$id');
  db.exec('SAVEPOINT dashboard_compact');
  try {
    for (const { member_id: id, day } of pending) {
      const parameters = { $id: id, $day: day };
      if (tooLarge.get(parameters)) {
        keep.run(parameters);
        continue;
      }
      rebuild.run(parameters);
      clear.run(parameters);
    }
    db.exec('RELEASE dashboard_compact');
  } catch (error) {
    db.exec('ROLLBACK TO dashboard_compact; RELEASE dashboard_compact');
    throw error;
  }
}
