// 同一组正式记录在实际 SQLite 与客户端统计函数中的分类契约。by AI.Coding
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { isEffective, isIme, isSample, wpm } from '../src/engine/metrics';
import { POSTCARD } from '../src/engine/postcard';
import { EFF, NOT_IME, SAMPLE } from './dashboard.mjs';
import { checkRecord } from './records.mjs';

it('SQLite 和客户端对有效课程、语种与速度样本使用一致口径', () => {
  const db = new DatabaseSync(':memory:');
  try {
    db.exec(
      'CREATE TABLE records (id TEXT PRIMARY KEY, kind TEXT, ref_id TEXT, coral INTEGER, duration_ms INTEGER, complete INTEGER, target_chars INTEGER, suspicious INTEGER)',
    );
    const cases = [
      ['引导', { refId: '0-1' }],
      ['英文课', {}],
      ['加练旧课号英文', { kind: 'drill', refId: '10-1' }],
      ['英文珊瑚', { kind: 'drill', coral: true }],
      ['中文课零时长', { refId: '10-1', durationMs: 0 }],
      ['中文课有时长', { refId: '10-1' }],
      ['中文珊瑚', { kind: 'drill', refId: '10-1', coral: true }],
      ['中文错词', { kind: 'drill', refId: 'ime:10-1' }],
      ['邮局', { kind: 'drill', refId: POSTCARD }],
      ['游戏', { kind: 'game', refId: 'rain:letters' }],
      ['零目标', { targetChars: 0 }],
      ['未完成第30秒前', { durationMs: 29999, complete: false }],
      ['未完成满30秒', { durationMs: 30000, complete: false }],
      ['可疑仍留记录', { suspicious: true }],
      ['活动', { kind: 'activity', refId: 'shells' }],
    ];
    const select =
      db.prepare(`SELECT ${EFF} AS effective, ${SAMPLE} AS sample, ${NOT_IME} AS english,
      ((${SAMPLE}) AND (${NOT_IME})) AS speed FROM records r WHERE id=?`);
    const insert = db.prepare('INSERT INTO records VALUES (?,?,?,?,?,?,?,?)');
    for (const [id, detail] of cases) {
      const session = {
        kind: 'lesson',
        refId: '1-1',
        startedAt: 1,
        durationMs: 30000,
        complete: true,
        targetChars: 30,
        firstTryCorrect: 28,
        extraErrors: 2,
        wpm: 12,
        cpm: 60,
        ...detail,
      };
      insert.run(
        id,
        session.kind,
        session.refId,
        Number(!!session.coral),
        session.durationMs,
        Number(session.complete),
        session.targetChars,
        Number(!!session.suspicious),
      );
      const sql = select.get(id);
      // 管理端有效练习只含课程及加练，孩子端也纳入符合条件的活动。
      expect(Boolean(sql.effective), id).toBe(session.kind !== 'activity' && isEffective(session));
      expect(Boolean(sql.sample), id).toBe(isSample(session));
      expect(Boolean(sql.english), id).toBe(!isIme(session) && session.refId !== POSTCARD);
      expect(Boolean(sql.speed), id).toBe(wpm([session]) !== null);
    }
    // 服务端丢弃非法项目，拒收的本机记录没有可供管理端统计的行。
    const rejected = checkRecord(
      { clientId: randomUUID(), ver: 1, kind: 'lesson', refId: 'not-a-lesson' },
      { now: 1 },
    );
    expect(rejected.reason).toBe('bad refId');
    expect(select.get('not-a-lesson')).toBeUndefined();
  } finally {
    db.close();
  }
});
