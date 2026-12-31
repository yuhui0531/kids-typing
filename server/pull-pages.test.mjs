// 核对大档案分页、页间变化和旧拉取协议。by AI.Coding
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EventEmitter } from 'node:events';
import { Readable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { createApp, memberOut, recordOut } from './app.mjs';
import { openDb } from './db.mjs';
import { createPullPager } from './pull-pages.mjs';
import { backupDatabase, restoreDatabase } from '../deploy/backup.mjs';
import { appendTombstone, bindJournal } from '../deploy/deletion-journal.mjs';

const NOW = Date.UTC(2026, 11, 30, 3);
const HEAD = NOW + 8;
const FAMILY = 'pagination-family';
const PAGE_BYTES = 512 * 1024;
const TOKEN = 'fixture-pagination';

/** 用同时间戳多主键模拟迁移和单次事务写入，全部数据仅存在内存。 */
function fixture(count, multiple = false, path = ':memory:') {
  const db = openDb(path);
  db.prepare(
    'INSERT INTO families (id,name,account,pw_hash,created_at,updated_at) VALUES (?,?,?,?,?,?)',
  ).run(FAMILY, '分页测试', 'pulltest', 'fixture-only', NOW, NOW);
  const member = db.prepare(`INSERT INTO members
    (id,family_id,nickname,avatar,settings_json,created_at,joined_at,edited_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?)`);
  member.run('learner-a', FAMILY, '甲', 'bear', '{}', NOW, NOW, NOW, NOW);
  if (multiple) member.run('learner-b', FAMILY, '乙', 'cat', '{}', NOW, NOW, NOW, NOW);
  db.prepare(
    `WITH RECURSIVE seq(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM seq WHERE i<?)
    INSERT INTO records (
      member_id,client_id,family_id,ver,kind,ref_id,started_at,duration_ms,complete,target_chars,
      first_try_correct,extra_errors,accuracy,cpm,wpm,max_combo,received_at,updated_at
    ) SELECT CASE WHEN ? AND i%2=0 THEN 'learner-b' ELSE 'learner-a' END,
      printf('run-%07d',i), ?,1,'lesson','1-1',?,10000,1,10,10,0,1,60,12,1,?,?+i%9 FROM seq`,
  ).run(count, multiple ? 1 : 0, FAMILY, NOW, NOW, NOW);
  return db;
}

/** 直接调用真实拉取 SQL，断言返回页体和畸形续页错误。 */
function pager(db) {
  return createPullPager(db, {
    memberOut,
    recordOut,
    fail: (status, error) => {
      throw Object.assign(new Error(error), { status });
    },
  });
}

/** 通过真实 HTTP 路由检查有无 opt-in 时的两种形状，使用进程内流而无需监听端口。 */
async function request(app, path, body) {
  const req = Object.assign(Readable.from(body ? [Buffer.from(JSON.stringify(body))] : []), {
    url: path,
    method: body ? 'POST' : 'GET',
    headers: {
      host: 'local',
      authorization: `Bearer ${TOKEN}`,
      'content-type': 'application/json',
    },
    socket: { remoteAddress: '127.0.0.1' },
  });
  let status;
  let text;
  const res = Object.assign(new EventEmitter(), {
    setHeader() {},
    writeHead(code) {
      status = code;
    },
    end(body) {
      text = body;
    },
  });
  await app(req, res);
  return { status, body: JSON.parse(text) };
}

/** 给真实拉取路由提供仅在这个内存库中有效的测试会话。 */
function signIn(db) {
  const hash = createHash('sha256').update(TOKEN).digest('hex');
  db.prepare(
    'INSERT INTO logins (token_hash,family_id,created_at,expires_at) VALUES (?,?,?,?)',
  ).run(hash, FAMILY, NOW, NOW + 60000);
}

describe('有界家庭拉取', () => {
  it.each([
    [10000, false],
    [50000, true],
  ])('%i 条历史每页至多 512 KiB，同毫秒顺序唯一且无漏行', (count, multiple) => {
    const db = fixture(count, multiple);
    try {
      const pull = pager(db);
      const seen = new Set();
      let after = null;
      let pages = 0;
      do {
        const page = pull(FAMILY, 0, HEAD, NOW, after);
        expect(Buffer.byteLength(JSON.stringify(page), 'utf8')).toBeLessThanOrEqual(PAGE_BYTES);
        expect(page.cursor).toBe(HEAD);
        expect(page.page.from).toBe(after);
        for (const r of page.records) {
          const key = `${r.memberId}/${r.clientId}`;
          if (seen.has(key)) throw new Error(`重复记录 ${key}`);
          seen.add(key);
        }
        after = page.page.next;
        pages++;
        if (pages > 70) throw new Error('续页没有终止');
      } while (after);
      expect(pages).toBeGreaterThan(1);
      expect(seen.size).toBe(count);
    } finally {
      db.close();
    }
  });

  it('中途断开可以重放，水位后的更新、新记录和删除在下一轮收齐', () => {
    const db = fixture(3100, true);
    try {
      const pull = pager(db);
      const first = pull(FAMILY, 0, HEAD, NOW, null);
      expect(pull(FAMILY, 0, HEAD, NOW, null)).toEqual(first);
      expect(first.page.next).toBeTruthy();
      expect(() => pull('other-family', 0, HEAD, NOW, first.page.next)).toThrow('bad pull page');

      const updated = HEAD + 1;
      db.prepare("UPDATE records SET ver=2, updated_at=? WHERE client_id='run-0001235'").run(
        updated,
      );
      db.prepare(
        "UPDATE records SET client_id='new-run', updated_at=? WHERE client_id='run-0001237'",
      ).run(updated);
      db.prepare("DELETE FROM records WHERE member_id='learner-b'").run();
      db.prepare("DELETE FROM members WHERE id='learner-b'").run();
      db.prepare('INSERT INTO deleted_members VALUES (?,?,?)').run(FAMILY, 'learner-b', updated);

      let after = first.page.next;
      let last;
      while (after) {
        last = pull(FAMILY, 0, updated, NOW, after);
        expect(last.cursor).toBe(HEAD);
        expect(last.page.head).toBe(updated);
        expect(last.records.every((row) => row.ver === 1 && row.clientId !== 'new-run')).toBe(true);
        after = last.page.next;
      }
      const delta = pull(FAMILY, HEAD, updated, NOW, null);
      expect(delta.deleted).toEqual(['learner-b']);
      expect(delta.records).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ clientId: 'run-0001235', ver: 2 }),
          expect.objectContaining({ clientId: 'new-run', ver: 1 }),
        ]),
      );
      expect(delta.page.next).toBeNull();
    } finally {
      db.close();
    }
  });

  it('旧客户端仍收到原形状，选择分页时收到首尾标记', async () => {
    const db = fixture(12);
    try {
      signIn(db);
      const app = createApp({ db, now: () => NOW });
      const legacy = await request(app, '/api/pull?since=0');
      expect(legacy.status).toBe(200);
      expect(legacy.body.records).toHaveLength(12);
      expect(legacy.body.page).toBeUndefined();
      const modern = await request(app, '/api/pull?since=0&paged=1');
      expect(modern.status).toBe(200);
      expect(modern.body.records).toHaveLength(12);
      expect(modern.body.page).toMatchObject({ from: null, next: null, head: HEAD });
    } finally {
      db.close();
    }
  });

  it('一次回滚占过的水位已发布后，服务重启仍能继续翻页', async () => {
    const db = fixture(1050);
    try {
      signIn(db);
      const app = createApp({ db, now: () => NOW });
      const rejected = await request(app, '/api/sync', {
        members: [
          { id: 'learner-a', sound: false, soundAt: NOW },
          { id: 'learner-a', fittingOrders: [{}] },
        ],
      });
      expect(rejected.status).toBe(400);
      expect(db.prepare('SELECT MAX(updated_at) AS max FROM members').get().max).toBe(NOW);
      const first = await request(app, '/api/pull?since=0&paged=1');
      expect(first.body.cursor).toBeGreaterThan(HEAD);
      expect(first.body.page.next).toBeTruthy();
      const restarted = createApp({ db, now: () => NOW });
      const next = await request(
        restarted,
        `/api/pull?since=0&paged=1&after=${first.body.page.next}`,
      );
      expect(next.status).toBe(200);
      expect(next.body.cursor).toBe(first.body.cursor);
      expect(next.body.page.next).toBeNull();
    } finally {
      db.close();
    }
  });

  it('恢复后旧世代和续页不能混写，新世代重放墓碑且旧游标响应有效', async () => {
    const root = mkdtempSync(join(tmpdir(), 'kt-restore-pull-'));
    const source = join(root, 'active.db');
    const recovered = join(root, 'restore.db');
    const backups = join(root, 'backups');
    mkdirSync(backups);
    const primary = join(root, 'primary.log');
    const replica = join(root, 'replica.log');
    const db = fixture(1100, true, source);
    let restored;
    try {
      const { id } = bindJournal(db, primary, join(root, 'legacy.log'), replica);
      signIn(db);
      const original = createApp({ db, now: () => NOW });
      const first = (await request(original, '/api/pull?since=0&paged=1')).body;
      expect(first.generation).toBe('base');
      expect(first.page.next).toBeTruthy();
      const at = Date.now() + 60000;
      db.prepare('INSERT INTO member_deletion_tokens VALUES (?,?)').run('learner-a', 'old-request');
      db.prepare('INSERT INTO admin_logins (token_hash, admin_id, expires_at) VALUES (?,?,?)').run(
        'test-session',
        'test-admin',
        at,
      );
      const snapshot = backupDatabase(source, backups, primary, replica, at);
      const tomb = at + 60000;
      appendTombstone(
        primary,
        { t: 'member', familyId: FAMILY, memberId: 'learner-b', at: tomb },
        id,
        replica,
      );
      restoreDatabase(snapshot, recovered, primary, replica);
      restored = openDb(recovered);
      const app = createApp({ db: restored, now: () => NOW });
      expect((await request(app, '/api/pull?since=0&paged=1')).status).toBe(401);
      for (const table of ['logins', 'admin_logins', 'member_deletion_tokens']) {
        expect(restored.prepare(`SELECT count(*) AS n FROM ${table}`).get().n).toBe(0);
        expect(db.prepare(`SELECT count(*) AS n FROM ${table}`).get().n).toBeGreaterThan(0);
      }
      signIn(restored);

      const expired = await request(app, `/api/pull?since=${HEAD}&generation=base&paged=1`);
      expect(expired.status).toBe(409);
      const generation = expired.body.generation;
      expect(generation).not.toBe('base');
      expect(expired.body.error).toBe('pull generation changed');
      const staleUpload = await request(app, '/api/sync', {
        generation: 'base',
        records: [{ memberId: 'new-after-backup', clientId: 'out' }],
      });
      expect(staleUpload).toMatchObject({
        status: 409,
        body: { error: 'pull generation changed', generation },
      });
      const oldPage = await request(app, `/api/pull?since=0&paged=1&after=${first.page.next}`);
      expect(oldPage).toMatchObject({
        status: 409,
        body: { error: 'pull generation changed', generation },
      });

      const ahead = tomb + 60000;
      const legacy = await request(app, `/api/pull?since=${ahead}&paged=1`);
      expect(legacy).toMatchObject({
        status: 200,
        body: { generation, cursor: ahead, page: { head: ahead, next: null } },
      });
      const complete = (await request(app, '/api/pull?since=0&generation=base&paged=1')).body;
      expect(complete.generation).toBe(generation);
      expect(complete.cursor).toBe(tomb);
      expect(complete.deleted).toEqual(['learner-b']);
      expect(complete.members.map(({ id }) => id)).toEqual(['learner-a']);
      expect(complete.records.every(({ memberId }) => memberId === 'learner-a')).toBe(true);

      await request(app, '/api/sync', {
        members: [{ id: 'learner-a', sound: false, soundAt: NOW }],
      });
      const delta = await request(app, `/api/pull?since=${tomb}&generation=${generation}&paged=1`);
      expect(delta.body.cursor).toBe(tomb + 1);
      expect(delta.body.members).toMatchObject([{ id: 'learner-a', settings: { sound: false } }]);
    } finally {
      restored?.close();
      db.close();
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('历史异常大单行显式独页，原文和下一页都保留', () => {
    const db = fixture(1);
    try {
      const text = '路'.repeat(PAGE_BYTES / 2);
      db.prepare('INSERT INTO family_items VALUES (?,?,?,?,?,?,?,?,?)').run(
        'legacy-item',
        FAMILY,
        'learner-a',
        'routebook',
        JSON.stringify({ text }),
        1,
        NOW,
        HEAD,
        0,
      );
      const pull = pager(db);
      const first = pull(FAMILY, 0, HEAD, NOW, null);
      const standalone = pull(FAMILY, 0, HEAD, NOW, first.page.next);
      expect(standalone.page.oversized).toBe(true);
      expect(standalone.familyItems).toHaveLength(1);
      expect(standalone.familyItems[0].json.text).toBe(text);
      expect(standalone.records).toHaveLength(0);
      const final = pull(FAMILY, 0, HEAD, NOW, standalone.page.next);
      expect(final.page.next).toBeNull();
      expect(final.records).toHaveLength(1);
    } finally {
      db.close();
    }
  });
});
