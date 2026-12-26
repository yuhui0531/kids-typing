// 同一家庭同一周的孩子端、周报与后台口径对照。by AI.Coding
import { expect, it } from 'vitest';
import { leaderboard } from '../src/engine/metrics';
import { weekReport } from '../src/engine/stats';
import { DAY, weekStart } from '../src/engine/time';
import { computeDashboard } from './dashboard.mjs';
import { openDb } from './db.mjs';
import { recordOut } from './records.mjs';

it('活动单独记录，勤奋榜、学习样本和后台汇总保留各自定义', () => {
  const db = openDb(':memory:');
  try {
    const from = weekStart(Date.UTC(2026, 11, 24));
    const end = from + 7 * DAY;
    // 一名成员先只有一场合格活动，再加入第二场、完整课与 35 秒中途退出。
    db.exec(`INSERT INTO families (id, name, account, pw_hash, created_at, updated_at)
             VALUES ('f','测试家庭','fixture','unused',0,0);
             INSERT INTO members (id, family_id, avatar, settings_json, created_at, joined_at, edited_at, updated_at)
             VALUES ('m','f','cat','{}',0,0,0,0)`);
    const insert = db.prepare(`INSERT INTO records
      (member_id,client_id,family_id,ver,kind,ref_id,started_at,duration_ms,complete,
      target_chars,first_try_correct,extra_errors,accuracy,cpm,wpm,max_combo,received_at,updated_at)
      VALUES ('m',?,'f',1,?,?,?,35000,?,100,99,4,0.99,0,0,0,0,0)`);
    /** 三个入口读取同一份合成明细，避免修改业务统计口径。 */
    function inspect() {
      const rows = db.prepare('SELECT * FROM records').all().map(recordOut);
      const board = leaderboard([{ id: 'm', avatar: 'cat' }], rows, from);
      const report = weekReport(rows, {}, 0, end - 1);
      const { cards } = computeDashboard(db, { from, end, asOf: end });
      return { board, report, cards };
    }
    insert.run('one', 'activity', 'islands', from + 10000, 1);
    const solo = inspect();
    expect(solo.board.effort[0].value).toBe(1);
    expect(solo.report.days).toBe(1);
    expect(solo.report.accuracy).toBeNull();
    expect(solo.cards.practice.n).toBe(0);
    expect(solo.cards.activeMembers.value).toBe(0);
    insert.run('two', 'activity', 'islands', from + 60000, 1);
    insert.run('three', 'lesson', '1-1', from + 120000, 1);
    insert.run('four', 'lesson', '1-2', from + 180000, 0);
    const mixed = inspect();
    expect(mixed.board.effort[0].value).toBe(4);
    expect(mixed.board.speed[0]).toMatchObject({ sampleCount: 1, need: 2 });
    expect(mixed.report.minutes).toBeCloseTo(140 / 60);
    expect(mixed.cards.practice).toMatchObject({ n: 2, ms: 70000 });
  } finally {
    db.close();
  }
});
