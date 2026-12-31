// 大库查询的覆盖索引和活跃窗口边界。by AI.Coding
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { DAY, dayStart, monthStart } from '../src/engine/time';
import { computeDashboard } from './dashboard.mjs';
import { openDb, tx } from './db.mjs';
import { compactDashboardDays } from './dashboard-days.mjs';
import { replayDeletions } from '../deploy/deletion-journal.mjs';

it('旧统计索引升级后覆盖成员指标，并保留通用时间索引', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'kt-dashboard-plan-'));
  const path = join(dir, 'database.db');
  try {
    const old = openDb(path);
    try {
      old.exec(`DROP INDEX records_member_metrics;
        DROP INDEX records_time;
        CREATE INDEX records_time ON records(started_at,member_id,coral);
        CREATE INDEX records_member_metrics ON records(
          member_id, started_at, kind, ref_id, complete, suspicious, target_chars,
          first_try_correct, wpm, duration_ms
        )`);
    } finally {
      old.close();
    }
    const migrated = openDb(path);
    try {
      const plan = migrated
        .prepare(
          `EXPLAIN QUERY PLAN
        SELECT r.coral, r.wpm, r.target_chars FROM records r INDEXED BY records_member_metrics
        WHERE r.member_id=? AND r.started_at>=? AND r.started_at<?`,
        )
        .get('m', 0, 86400000);
      expect(plan.detail).toContain('COVERING INDEX records_member_metrics');
      const time = migrated.prepare('PRAGMA index_info(records_time)').all();
      expect(time.map(({ name }) => name)).toEqual(['started_at']);
      const member = migrated
        .prepare(
          `EXPLAIN QUERY PLAN
        SELECT family_id, joined_at FROM members INDEXED BY members_dashboard WHERE id=?`,
        )
        .get('m');
      expect(member.detail).toContain('COVERING INDEX members_dashboard');
    } finally {
      migrated.close();
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

it('日汇总和脏日桶逐项等于原查询，回滚及恢复删除不遗留旧统计', () => {
  const db = openDb(':memory:');
  const from = dayStart(Date.UTC(2026, 10, 28, 6));
  const end = from + 3 * DAY;
  const day = (from + 8 * 3600000) / DAY;
  try {
    db.exec(`INSERT INTO families (id,name,account,pw_hash,created_at,updated_at)
      VALUES ('f','测试家庭','fixture','unused',0,0);
      INSERT INTO members (id,family_id,avatar,settings_json,created_at,joined_at,edited_at,updated_at)
      VALUES ('large','f','cat','{}',0,0,0,0), ('small','f','cat','{}',0,0,0,0);`);
    const save = db.prepare(`INSERT INTO records
      (member_id,client_id,family_id,ver,kind,ref_id,started_at,duration_ms,complete,
       target_chars,first_try_correct,extra_errors,accuracy,cpm,wpm,max_combo,received_at,updated_at,coral)
      VALUES (?,?,'f',1,?,?,?,12345.67,1,20,19,1,0.95,20,4.33,20,0,0,?)
      ON CONFLICT(member_id,client_id) DO UPDATE SET started_at=excluded.started_at, wpm=2.17`);
    tx(db, () => {
      for (let i = 0; i < 130; i++) save.run('large', String(i), 'lesson', '1-1', from + i + 50, 0);
      save.run('small', 'one', 'drill', '10-1', from + DAY + 140, 1);
      save.run('small', 'two', 'game', 'rain:letters', from + DAY * 2 + 240, 0);
    });
    /** 两端只缩一毫秒，可触发部分日旧查询，所有合成记录仍在相同日期。 */
    function compare() {
      const cached = computeDashboard(db, { from, end, asOf: end });
      const raw = computeDashboard(db, { from: from + 1, end: end - 1, asOf: end });
      expect(cached.cards).toEqual(raw.cards);
      for (const key of ['active', 'practice', 'learning']) {
        const values = (data) => data.charts[key].map(({ day: _day, ...row }) => row);
        expect(values(cached)).toEqual(values(raw));
      }
    }
    compare();
    tx(db, () => compactDashboardDays(db, end + DAY));
    expect(db.prepare('SELECT member_id, day, large FROM dashboard_dirty_days').all()).toEqual([
      { member_id: 'large', day, large: 1 },
    ]);
    expect(db.prepare('SELECT COUNT(*) n FROM dashboard_member_days').get().n).toBe(2);
    compare();

    expect(() =>
      tx(db, () => {
        save.run('small', 'one', 'drill', '10-1', from + DAY * 2 + 340, 1);
        throw new Error('rollback');
      }),
    ).toThrow('rollback');
    expect(db.prepare('SELECT COUNT(*) n FROM dashboard_member_days').get().n).toBe(2);
    save.run('small', 'one', 'drill', '10-1', from + DAY * 2 + 340, 1);
    save.run('small', 'one', 'drill', '10-1', from + DAY * 2 + 360, 1);
    expect(
      db.prepare('SELECT day FROM dashboard_dirty_days WHERE member_id=?').all('small'),
    ).toEqual([{ day: day + 2 }]);
    compare();

    replayDeletions(db, [{ t: 'member', familyId: 'f', memberId: 'small', at: end }]);
    expect(
      db.prepare('SELECT COUNT(*) n FROM dashboard_member_days WHERE member_id=?').get('small').n,
    ).toBe(0);
    expect(
      db.prepare('SELECT COUNT(*) n FROM dashboard_dirty_days WHERE member_id=?').get('small').n,
    ).toBe(0);
    replayDeletions(db, [{ t: 'family', familyId: 'f', at: end }]);
    expect(db.prepare('SELECT COUNT(*) n FROM dashboard_dirty_days').get().n).toBe(0);
    expect(db.prepare('SELECT COUNT(*) n FROM dashboard_member_days').get().n).toBe(0);
    compare();
  } finally {
    db.close();
  }
});

it('日周月共用截止和未来结束日各自沿用原活跃边界', () => {
  const db = openDb(':memory:');
  const day = dayStart(Date.UTC(2026, 10, 28, 6));
  const month = monthStart(day);
  const from = day - 6 * DAY;
  const end = day + DAY;
  try {
    db.exec(`INSERT INTO families (id,name,account,pw_hash,created_at,updated_at)
      VALUES ('f','测试家庭','fixture','unused',0,0);`);
    const member = db.prepare(`INSERT INTO members
      (id,family_id,avatar,settings_json,created_at,joined_at,edited_at,updated_at)
      VALUES (?,'f','cat','{}',0,0,0,0)`);
    const record = db.prepare(`INSERT INTO records
      (member_id,client_id,family_id,ver,kind,ref_id,started_at,duration_ms,complete,
       target_chars,first_try_correct,extra_errors,accuracy,cpm,wpm,max_combo,received_at,updated_at)
      VALUES (?,'r','f',1,'lesson','1-1',?,60000,1,20,20,0,1,20,4,20,0,0)`);
    for (const [id, time] of [
      ['month', month + DAY],
      ['week', day - 2 * DAY],
      ['day', day],
      ['future-week', end + 1],
      ['future-month', end + 4 * DAY],
    ]) {
      member.run(id);
      record.run(id, time);
    }

    const normal = computeDashboard(db, { from, end, asOf: day + 8 * 3600000 });
    expect(normal.cards.activeMembers.value).toBe(2);
    expect(normal.cards.dau.value).toBe(1);
    expect(normal.cards.wau.value).toBe(2);
    expect(normal.cards.mau.value).toBe(3);

    const future = computeDashboard(db, { from, end: end + 9 * DAY, asOf: day + 8 * 3600000 });
    expect(future.cards.activeMembers.value).toBe(4);
    expect(future.cards.dau.value).toBe(1);
    expect(future.cards.wau.value).toBe(3);
    expect(future.cards.mau.value).toBe(4);
  } finally {
    db.close();
  }
});
