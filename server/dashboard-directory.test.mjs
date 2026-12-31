// 累计记录摘要和按时间分页共用原快照及真实记录归属。by AI.Coding
import { expect, it } from 'vitest';
import { readAdminQuery } from './admin-directory.mjs';
import { EFF, FAMSET } from './dashboard.mjs';
import { openDb } from './db.mjs';

it('累计目录保留浮点摘要、交错归属、同刻顺序与翻页边界', () => {
  const db = openDb(':memory:');
  try {
    db.exec(`INSERT INTO families (id,name,account,pw_hash,status,created_at,updated_at)
      VALUES ('a','有效家庭','fixture-a','unused','active',0,0),
      ('b','禁用家庭','fixture-b','unused','disabled',0,0);
      INSERT INTO members (id,family_id,avatar,settings_json,created_at,joined_at,edited_at,updated_at)
      VALUES ('first','a','cat','{}',0,0,0,0), ('second','b','dog','{}',0,0,0,0);`);
    const row = db.prepare(`INSERT INTO records (member_id,client_id,family_id,ver,kind,ref_id,
      started_at,duration_ms,complete,target_chars,first_try_correct,extra_errors,
      accuracy,cpm,wpm,max_combo,suspicious,received_at,updated_at,coral)
      VALUES (?,?,?,1,'drill',?,?,?,?,20,19,1,.95,4,?,20,?,0,0,?)`);
    for (let i = 0; i < 27; i++) {
      // 同刻、相同客户端局号可同时出现在不同成员名下，保持显示稳定顺序。
      row.run(
        i % 2 ? 'first' : 'second',
        `same-${Math.floor(i / 2)}`,
        'a',
        i % 3 ? '1-2' : '10-1',
        Math.floor(i / 4),
        30000 + i / 7,
        i % 2,
        3 + i / 19,
        i % 5 === 0 ? 1 : 0,
        i % 3 === 0 ? 1 : 0,
      );
    }
    row.run('first', 'disabled', 'b', 'daily', 20, 34000, 1, 4, 0, 0);
    row.run('gone', 'orphan', 'a', 'daily', 20, 34000, 1, 4, 0, 0);
    const where = `${FAMSET} AND ${EFF} AND r.started_at >= 0 AND r.started_at < $end`;
    const query = {
      kind: 'directory',
      section: 'records',
      where,
      includeSummary: true,
      params: { $end: 100 },
    };
    for (const dir of ['asc', 'desc']) {
      for (const page of [1, 2, 3]) {
        const legacy = readAdminQuery(db, { ...query, where: `(${where})`, dir, page });
        const optimized = readAdminQuery(db, { ...query, dir, page });
        expect(optimized).toEqual(legacy);
        expect(optimized.total).toBe(27);
        expect(optimized.rows).toHaveLength(page === 1 ? 20 : page === 2 ? 7 : 0);
      }
    }

    const ordinary = {
      ...query,
      where: 'r.member_id=$member',
      params: { $member: 'first' },
      page: 1,
    };
    const withSummary = readAdminQuery(db, ordinary);
    const withoutSummary = readAdminQuery(db, { ...ordinary, includeSummary: false });
    expect(withSummary.total).toBe(14);
    expect(withSummary.rows.some((row) => row.clientId === 'disabled')).toBe(true);
    expect(withoutSummary).toEqual({
      page: withSummary.page,
      pageSize: withSummary.pageSize,
      total: withSummary.total,
      rows: withSummary.rows,
      revision: withSummary.revision,
      privacyRevision: withSummary.privacyRevision,
    });
  } finally {
    db.close();
  }
});
