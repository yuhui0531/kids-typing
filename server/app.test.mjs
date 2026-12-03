// 家庭平台 API 测试：认证、越权、PIN、上传下载、删除、迁移、管理员。需要 Node 24（node:sqlite）。
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createServer } from 'node:http';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb } from './db.mjs';
import { createApp } from './app.mjs';
import { initAdmin } from './admin.mjs';
import { createHandler as legacyHandler } from './sync.mjs';
import { replayTombstones } from './main.mjs';
import { sha256 } from './security.mjs';
import { LESSONS } from '../src/content/lessons';

const L = LESSONS.find((l) => l.id === '1-1').text.length;

let T = Date.UTC(2026, 10, 30, 2); // 上海周一 10:00
let dir, legacyDir, server, base, db;
const errors = [];

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'kt-app-'));
  legacyDir = await mkdtemp(join(tmpdir(), 'kt-legacy-'));
  db = openDb(':memory:');
  await initAdmin(db, { ADMIN_USER: 'root', ADMIN_INITIAL_PASSWORD: 'initial-pass-1' }, () => {});
  const claimed = db.prepare('SELECT 1 FROM legacy_claims WHERE code_hash = ?');
  const lh = legacyHandler({ dataDir: legacyDir, isClaimed: (c) => !!claimed.get(sha256(c)) });
  const app = createApp({
    db,
    now: () => T,
    dataDir: dir,
    legacy: { dir: legacyDir, handler: lh, serial: lh.serial },
    log: (...a) => errors.push(a.join(' ')),
  });
  server = createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
afterAll(async () => {
  expect(errors).toEqual([]);
  server.close();
  await rm(dir, { recursive: true, force: true });
  await rm(legacyDir, { recursive: true, force: true });
});
beforeEach(() => db.exec('DELETE FROM limits'));

/** 一个"设备"：自己的 Cookie */
function client() {
  const jar = {};
  const call = async (method, path, body, headers = {}) => {
    const res = await fetch(base + path, {
      method,
      headers: {
        origin: base,
        ...(body !== undefined && { 'content-type': 'application/json' }),
        cookie: Object.entries(jar)
          .map(([k, v]) => `${k}=${v}`)
          .join('; '),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    for (const c of res.headers.getSetCookie()) {
      const [kv] = c.split(';');
      const [k, v] = kv.split('=');
      if (v) jar[k] = v;
      else delete jar[k];
    }
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : undefined };
  };
  return { call, jar };
}

let n = 0;
async function family(name = 'F' + ++n) {
  const c = client();
  const account = 'acct' + n + Math.random().toString(36).slice(2, 6);
  const r = await c.call('POST', '/api/auth/register', {
    familyName: name,
    account,
    password: 'password1',
  });
  expect(r.status).toBe(201);
  expect((await c.call('PUT', '/api/pin', { pin: '1234', password: 'password1' })).status).toBe(
    200,
  );
  const m = await c.call('POST', '/api/members', { avatar: 'bear', nickname: '小明' });
  expect(m.status).toBe(201);
  return { c, account, name, id: r.body.family.id, member: m.body, recovery: r.body.recoveryCode };
}

// 一条真实形状的 1-1 完成记录：L 个字、1 分钟、错 5 个
const rec = (memberId, o = {}) => ({
  memberId,
  clientId: randomUUID(),
  ver: 1,
  kind: 'lesson',
  refId: '1-1',
  startedAt: T - 3600000,
  durationMs: 60000.5,
  complete: true,
  targetChars: L,
  firstTryCorrect: L - 5,
  extraErrors: 3,
  accuracy: (L - 5) / L,
  cpm: L / (60000.5 / 60000),
  wpm: L / 5 / (60000.5 / 60000),
  maxCombo: 30,
  medianMs: 300,
  perKey: { f: { n: L - 10, err: 2 }, j: { n: 10, err: 3 } },
  obs: Array.from({ length: L }, (_, i) => [
    i < 10 ? 'j' : 'f',
    i < 2 || (i >= 5 && i < 8) ? 1 : 0,
    300,
    [],
  ]),
  ...o,
});

describe('账户', () => {
  it('注册 → 登录 → 退出 → 改密码使其他会话失效', async () => {
    const f = await family();
    const other = client();
    expect(
      (await other.call('POST', '/api/auth/login', { account: f.account, password: 'password1' }))
        .status,
    ).toBe(200);
    expect((await other.call('GET', '/api/me')).status).toBe(200);
    expect(
      (await f.c.call('POST', '/api/auth/password', { old: 'wrong-pass', new: 'password2' }))
        .status,
    ).toBe(403);
    expect(
      (await f.c.call('POST', '/api/auth/password', { old: 'password1', new: 'password2' })).status,
    ).toBe(204);
    expect((await other.call('GET', '/api/me')).status).toBe(401);
    expect((await f.c.call('GET', '/api/me')).status).toBe(200);
    expect((await f.c.call('POST', '/api/auth/logout', {})).status).toBe(204);
    expect((await f.c.call('GET', '/api/me')).status).toBe(401);
  });

  it('恢复码重置密码；错误提示不区分账号是否存在', async () => {
    const f = await family();
    const c = client();
    const bad1 = await c.call('POST', '/api/auth/login', {
      account: 'nobody-here',
      password: 'password1',
    });
    const bad2 = await c.call('POST', '/api/auth/login', {
      account: f.account,
      password: 'wrongpass',
    });
    expect(bad1).toEqual(bad2);
    const r = await c.call('POST', '/api/auth/recover', {
      account: f.account,
      recoveryCode: f.recovery.toLowerCase(),
      newPassword: 'newpass99',
    });
    expect(r.status).toBe(200);
    expect(r.body.recoveryCode).not.toBe(f.recovery);
    expect((await f.c.call('GET', '/api/me')).status).toBe(401);
    expect(
      (await c.call('POST', '/api/auth/login', { account: f.account, password: 'newpass99' }))
        .status,
    ).toBe(200);
  });

  it('登录爆破：5 次锁 15 分钟', async () => {
    const f = await family();
    const c = client();
    for (let i = 0; i < 4; i++)
      expect(
        (await c.call('POST', '/api/auth/login', { account: f.account, password: 'x'.repeat(8) }))
          .status,
      ).toBe(401);
    expect(
      (await c.call('POST', '/api/auth/login', { account: f.account, password: 'x'.repeat(8) }))
        .status,
    ).toBe(429);
    expect(
      (await c.call('POST', '/api/auth/login', { account: f.account, password: 'password1' }))
        .status,
    ).toBe(429);
    T += 15 * 60000 + 1;
    expect(
      (await c.call('POST', '/api/auth/login', { account: f.account, password: 'password1' }))
        .status,
    ).toBe(200);
  });

  it('CSRF：不是 JSON 或跨来源一律 403', async () => {
    const c = client();
    const r1 = await fetch(base + '/api/auth/login', {
      method: 'POST',
      headers: { origin: base, 'content-type': 'text/plain' },
      body: '{}',
    });
    expect(r1.status).toBe(403);
    const r2 = await c.call('POST', '/api/auth/login', {}, { origin: 'https://evil.example' });
    expect(r2.status).toBe(403);
    const r3 = await fetch(base + '/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    });
    expect(r3.status).toBe(403);
  });
});

describe('PIN 与成员', () => {
  it('没验证 PIN 调成员管理接口返回 403；跨设备输错 5 次被锁', async () => {
    const f = await family();
    const d2 = client();
    await d2.call('POST', '/api/auth/login', { account: f.account, password: 'password1' });
    expect((await d2.call('POST', '/api/members', { avatar: 'cat' })).status).toBe(403);
    expect((await d2.call('PATCH', `/api/members/${f.member.id}`, { nickname: 'x' })).status).toBe(
      403,
    );
    expect((await d2.call('DELETE', `/api/members/${f.member.id}`, {})).status).toBe(403);
    for (let i = 0; i < 2; i++)
      expect((await f.c.call('POST', '/api/pin/verify', { pin: '0000' })).status).toBe(403);
    for (let i = 0; i < 2; i++)
      expect((await d2.call('POST', '/api/pin/verify', { pin: '0000' })).status).toBe(403);
    expect((await d2.call('POST', '/api/pin/verify', { pin: '0000' })).status).toBe(429);
    expect((await f.c.call('POST', '/api/pin/verify', { pin: '1234' })).status).toBe(429);
  });

  it('PIN 10 分钟后过期；最多 8 个成员', async () => {
    const f = await family();
    for (let i = 0; i < 7; i++)
      expect((await f.c.call('POST', '/api/members', { avatar: 'cat' })).status).toBe(201);
    expect((await f.c.call('POST', '/api/members', { avatar: 'cat' })).status).toBe(409);
    T += 10 * 60000 + 1;
    expect((await f.c.call('PATCH', `/api/members/${f.member.id}`, { nickname: 'y' })).status).toBe(
      403,
    );
  });
});

describe('越权', () => {
  it('A 访问 B 的每个对象接口都是 404，上传 B 的成员不会写进 B', async () => {
    const a = await family();
    const b = await family();
    const id = b.member.id;
    for (const [m, p, body] of [
      ['PATCH', `/api/members/${id}`, { nickname: 'hack' }],
      ['DELETE', `/api/members/${id}`, {}],
      ['GET', `/api/members/${id}/export`],
    ])
      expect((await a.c.call(m, p, body)).status, `${m} ${p}`).toBe(404);
    const s = await a.c.call('POST', '/api/sync', { records: [rec(id)] });
    expect(s.body.accepted).toEqual([]);
    expect(s.body.dropped[0].reason).toBe('unknown member');
    expect(db.prepare('SELECT COUNT(*) n FROM records WHERE member_id = ?').get(id).n).toBe(0);
    const pull = await a.c.call('GET', '/api/pull');
    expect(pull.body.members.map((m) => m.id)).toEqual([a.member.id]);
  });

  it('家庭会话访问 /api/admin/* 返回 401', async () => {
    const a = await family();
    expect(
      (await a.c.call('GET', '/api/admin/dashboard?from=2026-11-01&to=2026-11-30')).status,
    ).toBe(401);
  });

  it('另一个标签页换了家庭：带旧家庭 id 的请求返回 409', async () => {
    const a = await family();
    expect((await a.c.call('GET', '/api/pull', undefined, { 'x-family-id': 'other' })).status).toBe(
      409,
    );
  });
});

describe('上传和下载', () => {
  it('两台设备各练一次，attempts 和 keyStats 正确累加；重传幂等；结算后不接受未完成版本', async () => {
    const f = await family();
    const d2 = client();
    await d2.call('POST', '/api/auth/login', { account: f.account, password: 'password1' });
    const r1 = rec(f.member.id);
    const r2 = rec(f.member.id, { startedAt: T - 1800000 });
    expect((await f.c.call('POST', '/api/sync', { records: [r1] })).body.accepted.length).toBe(1);
    expect((await d2.call('POST', '/api/sync', { records: [r2] })).body.accepted.length).toBe(1);
    // 响应丢了重传
    expect((await f.c.call('POST', '/api/sync', { records: [r1] })).body.accepted.length).toBe(1);
    await f.c.call('POST', '/api/sync', { records: [{ ...r1, ver: 2, complete: false }] });
    const pull = (await f.c.call('GET', '/api/pull')).body;
    const p = pull.progress.find((x) => x.lessonId === '1-1');
    expect(p.attempts).toBe(2);
    expect(p.stars).toBeGreaterThan(0);
    expect(pull.keyStats.find((k) => k.key === 'f').n).toBe(2 * (L - 10));
    expect(pull.records.length).toBe(2);
    expect(pull.records.every((r) => r.complete)).toBe(true);
    // 增量：游标之后没有变化
    const again = (await f.c.call('GET', `/api/pull?since=${pull.cursor}`)).body;
    expect(again.records).toEqual([]);
  });

  it('校验：越界丢弃，超速标可疑且不进进度', async () => {
    const f = await family();
    const bad = await f.c.call('POST', '/api/sync', {
      records: [
        rec(f.member.id, { firstTryCorrect: L + 1 }),
        rec(f.member.id, { refId: 'nope' }),
        rec(f.member.id, { startedAt: T + 3600000 }),
      ],
    });
    expect(bad.body.dropped.map((d) => d.reason)).toEqual([
      'out of range',
      'bad refId',
      'out of range',
    ]);
    const fast = rec(f.member.id, { durationMs: 2000, wpm: L / 5 / (2000 / 60000) });
    await f.c.call('POST', '/api/sync', { records: [fast] });
    const row = db
      .prepare('SELECT suspicious, applied FROM records WHERE client_id = ?')
      .get(fast.clientId);
    expect(row).toEqual({ suspicious: 1, applied: 0 });
  });

  it('第一节引导课（1 个字、0 毫秒）和日常加练能正常接受', async () => {
    const f = await family();
    const s = await f.c.call('POST', '/api/sync', {
      records: [
        rec(f.member.id, {
          refId: '0-1',
          targetChars: 1,
          firstTryCorrect: 1,
          extraErrors: 0,
          accuracy: 1,
          durationMs: 0,
          wpm: 0,
          cpm: 0,
          perKey: { ' ': { n: 1, err: 0 } },
          obs: [[' ', 0, null, []]],
          startedAt: T - 7200000,
        }),
        rec(f.member.id, {
          kind: 'drill',
          refId: 'daily',
          targetChars: 40,
          firstTryCorrect: 40,
          accuracy: 1,
          wpm: 8,
          durationMs: 60000,
          perKey: {},
          obs: [],
          startedAt: T - 5000000,
        }),
      ],
    });
    expect(s.body.dropped).toEqual([]);
    const p = (await f.c.call('GET', '/api/pull')).body.progress;
    expect(p.find((x) => x.lessonId === '0-1').firstPassedAt).toBeDefined();
  });

  it('游戏最好成绩取高分，勋章取最早', async () => {
    const f = await family();
    await f.c.call('POST', '/api/sync', {
      members: [
        {
          id: f.member.id,
          games: { letters: { level: 3, score: 30 } },
          badges: { 'first-lesson': T - 1000 },
        },
      ],
    });
    await f.c.call('POST', '/api/sync', {
      members: [
        {
          id: f.member.id,
          games: { letters: { level: 2, score: 20 } },
          badges: { 'first-lesson': T - 5000 },
        },
      ],
    });
    const m = (await f.c.call('GET', '/api/pull')).body.members[0];
    expect(m.games.letters.score).toBe(30);
    expect(m.badges['first-lesson']).toBe(T - 5000);
  });
});

describe('删除', () => {
  it('删除成员：之后上传这个成员被拒（gone），墓碑写进日志', async () => {
    const f = await family();
    await f.c.call('POST', '/api/sync', { records: [rec(f.member.id)] });
    expect((await f.c.call('DELETE', `/api/members/${f.member.id}`, {})).status).toBe(204);
    const s = await f.c.call('POST', '/api/sync', { records: [rec(f.member.id)] });
    expect(s.body.gone).toEqual([f.member.id]);
    expect(
      db.prepare('SELECT COUNT(*) n FROM records WHERE member_id = ?').get(f.member.id).n,
    ).toBe(0);
    expect((await f.c.call('GET', '/api/pull')).body.deleted).toContain(f.member.id);
  });

  it('家长删除家庭：所有设备收到 410，账号名可以重新注册；备份恢复后重放墓碑', async () => {
    const f = await family();
    const d2 = client();
    await d2.call('POST', '/api/auth/login', { account: f.account, password: 'password1' });
    expect(
      (await f.c.call('DELETE', '/api/family', { password: 'password1', confirmName: 'wrong' }))
        .status,
    ).toBe(400);
    expect(
      (await f.c.call('DELETE', '/api/family', { password: 'password1', confirmName: f.name }))
        .status,
    ).toBe(204);
    expect((await d2.call('GET', '/api/pull')).status).toBe(410);
    const again = client();
    expect(
      (
        await again.call('POST', '/api/auth/register', {
          familyName: 'x',
          account: f.account,
          password: 'password1',
        })
      ).status,
    ).toBe(201);
    // 模拟从旧备份恢复：家庭又出现了
    const restored = openDb(':memory:');
    restored
      .prepare(
        "INSERT INTO families (id, name, account, pw_hash, created_at, updated_at) VALUES (?, 'x', 'old', 'h', 0, 0)",
      )
      .run(f.id);
    replayTombstones(restored, dir);
    expect(restored.prepare('SELECT COUNT(*) n FROM families WHERE id = ?').get(f.id).n).toBe(0);
  });
});

describe('排行榜', () => {
  it('只显示本家庭；门槛；上周保留', async () => {
    const f = await family();
    const m2 = (await f.c.call('POST', '/api/members', { avatar: 'cat', nickname: '妹妹' })).body;
    const recs = [0, 1, 2].map((i) =>
      rec(f.member.id, { startedAt: T - (i + 1) * 120000 - 3600000 * 2 }),
    );
    await f.c.call('POST', '/api/sync', {
      records: [...recs, rec(m2.id, { startedAt: T - 5 * 3600000 })],
    });
    const b = (await f.c.call('GET', '/api/leaderboard')).body;
    expect(b.speed[0]).toMatchObject({ memberId: f.member.id, rank: 1 });
    expect(b.speed[1]).toMatchObject({ memberId: m2.id, rank: null, need: 2 });
    expect((await f.c.call('GET', '/api/leaderboard?week=2026-10-01')).status).toBe(400);
    const last = (await f.c.call('GET', '/api/leaderboard?week=2026-11-23')).body;
    expect(last.speed.every((r) => r.rank === null)).toBe(true);
  });
});

describe('迁移', () => {
  const doc = (pid) => ({
    app: 'kids-typing',
    version: 1,
    profiles: [
      {
        id: pid,
        avatar: 'fox',
        name: '旧档案',
        createdAt: T - 90 * 86400000,
        settings: { sound: false, voice: true, animations: true },
      },
      { id: 'gone-1', avatar: 'cat', createdAt: T - 90 * 86400000, settings: {} },
    ],
    progress: [
      {
        profileId: pid,
        lessonId: '1-1',
        stars: 2,
        bestAccuracy: 0.9,
        bestWpm: 15,
        attempts: 4,
        failStreak: 0,
        provisional: false,
        firstPassedAt: T - 80 * 86400000,
      },
    ],
    keyStats: [
      {
        profileId: pid,
        key: 'f',
        emaErr: 0.1,
        emaMs: 400,
        n: 20,
        confusions: {},
        updatedAt: T - 80 * 86400000,
      },
    ],
    sessions: [
      {
        profileId: pid,
        kind: 'lesson',
        refId: '1-1',
        startedAt: T - 80 * 86400000,
        durationMs: 60000,
        complete: true,
        targetChars: L,
        firstTryCorrect: L,
        extraErrors: 1,
        accuracy: 1,
        cpm: L,
        wpm: L / 5,
        maxCombo: 9,
        perKey: {},
      },
    ],
    deleted: ['gone-1'],
  });

  it('合并导入：映射新 id、去重、幂等、不覆盖新进度', async () => {
    const f = await family();
    const d = doc('old-1');
    const pre = await f.c.call('POST', '/api/migrate/import', { doc: d, preview: true });
    expect(pre.body.profiles.map((p) => p.id)).toEqual(['old-1']);
    const r = await f.c.call('POST', '/api/migrate/import', { doc: d });
    expect(r.status).toBe(200);
    const mid = r.body.remap['old-1'];
    expect(mid).not.toBe('old-1');
    expect(r.body.imported).toEqual({ members: 1, records: 1, skipped: 0 });
    const r2 = await f.c.call('POST', '/api/migrate/import', { doc: d });
    expect(r2.body.imported).toEqual({ members: 0, records: 0, skipped: 0 });
    expect(r2.body.remap['old-1']).toBe(mid);
    const pull = (await f.c.call('GET', '/api/pull')).body;
    expect(pull.progress.find((p) => p.profileId === mid).attempts).toBe(4);
    expect(pull.members.find((m) => m.id === mid).createdAt).toBe(T - 90 * 86400000);
  });

  it('超过 8 人整批回滚', async () => {
    const f = await family();
    for (let i = 0; i < 7; i++) await f.c.call('POST', '/api/members', { avatar: 'cat' });
    const r = await f.c.call('POST', '/api/migrate/import', { doc: doc('old-9') });
    expect(r.status).toBe(409);
    expect(db.prepare('SELECT COUNT(*) n FROM members WHERE family_id = ?').get(f.id).n).toBe(8);
  });

  it('同步码：只能被一个家庭认领，认领后旧接口返回 410，本家重试返回原结果', async () => {
    const code = 'ABCDEFGHJKLMNPQRSTUV2345';
    await writeFile(
      join(legacyDir, createHash('sha256').update(code).digest('hex') + '.json'),
      JSON.stringify({ rev: 3, data: doc('old-sync') }),
    );
    const a = await family();
    const b = await family();
    const legacyGet = () =>
      fetch(base + '/v1/data', { headers: { authorization: `Bearer ${code}` } }).then(
        (r) => r.status,
      );
    expect(await legacyGet()).toBe(200);
    const [ra, rb] = await Promise.all([
      a.c.call('POST', '/api/migrate/sync-code', { code }),
      b.c.call('POST', '/api/migrate/sync-code', { code }),
    ]);
    expect([ra.status, rb.status].sort()).toEqual([200, 409]);
    const winner = ra.status === 200 ? a : b;
    const first = ra.status === 200 ? ra : rb;
    const retry = await winner.c.call('POST', '/api/migrate/sync-code', {
      code: code.toLowerCase(),
    });
    expect(retry.body.remap).toEqual(first.body.remap);
    expect(await legacyGet()).toBe(410);
  });
});

describe('管理员', () => {
  it('首次登录只能改密码；重启不覆盖；家庭禁用和重置密码', async () => {
    const adm = client();
    expect(
      (await adm.call('POST', '/api/admin/login', { user: 'root', password: 'initial-pass-1' }))
        .body.mustChangePassword,
    ).toBe(true);
    expect((await adm.call('GET', '/api/admin/families')).status).toBe(403);
    expect(
      (
        await adm.call('POST', '/api/admin/password', {
          old: 'initial-pass-1',
          new: 'better-pass-22',
        })
      ).status,
    ).toBe(204);
    expect(
      await initAdmin(db, { ADMIN_USER: 'root', ADMIN_INITIAL_PASSWORD: 'again' }, () => {}),
    ).toBe(false);
    const f = await family();
    expect((await adm.call('POST', `/api/admin/families/${f.id}/disable`, {})).status).toBe(204);
    expect((await f.c.call('GET', '/api/me')).status).toBe(401);
    await adm.call('POST', `/api/admin/families/${f.id}/enable`, {});
    expect((await adm.call('POST', `/api/admin/families/${f.id}/reset-password`, {})).status).toBe(
      400,
    );
    const temp = (
      await adm.call('POST', `/api/admin/families/${f.id}/reset-password`, { reason: '电话核实' })
    ).body.tempPassword;
    const c = client();
    expect(
      (await c.call('POST', '/api/auth/login', { account: f.account, password: temp })).body
        .mustChangePassword,
    ).toBe(true);
    expect((await c.call('GET', '/api/pull')).status).toBe(403);
    expect(
      (await client().call('POST', '/api/auth/login', { account: f.account, password: temp }))
        .status,
    ).toBe(401);
    expect(
      (await c.call('POST', '/api/auth/password', { old: temp, new: 'mine-again1' })).status,
    ).toBe(204);
    expect((await c.call('GET', '/api/pull')).status).toBe(200);
    const log = (await adm.call('GET', '/api/admin/audit')).body.rows.map((r) => r.action);
    expect(log).toEqual(
      expect.arrayContaining([
        'family.disable',
        'family.reset-password',
        'admin.login',
        'admin.password',
      ]),
    );
  });

  it('迁入旧练习后的成员基数、历史注册数和零准确率可与明细核对', async () => {
    const adm = client();
    await adm.call('POST', '/api/admin/login', { user: 'root', password: 'better-pass-22' });
    const f = await family();
    const disabled = await family();
    const before = Date.UTC(2020, 0, 1);
    const practiceAt = Date.UTC(2020, 0, 3);
    db.prepare('UPDATE families SET created_at = ? WHERE id IN (?,?)').run(
      before,
      f.id,
      disabled.id,
    );
    db.prepare("UPDATE families SET status = 'disabled' WHERE id = ?").run(disabled.id);
    const lesson = rec(f.member.id);
    await f.c.call('POST', '/api/sync', { records: [lesson] });
    db.prepare(
      'UPDATE records SET started_at = ?, first_try_correct = 0, accuracy = 0 WHERE client_id = ?',
    ).run(practiceAt, lesson.clientId);
    const range = 'from=2020-01-01&to=2020-01-04';
    const { body: d } = await adm.call('GET', '/api/admin/dashboard?' + range);
    expect(d.cards.members.value).toBe(0);
    expect(d.cards.activeMembers.value).toBe(0);
    expect(d.cards.inactiveMembers.value).toBe(0);
    expect(d.charts.active[2].members).toBe(0);
    const { body: drill } = await adm.call('GET', '/api/admin/drill?metric=activeMembers&' + range);
    expect(drill.total).toBe(d.cards.activeMembers.value);
    expect(d.cards.newFamilies.value).toBe(1);
    expect(d.charts.families[0].n).toBe(1);
    expect(d.charts.families.at(-1).total).toBe(d.cards.families.value);
    expect(d.cards.families.value).toBe(2);
    expect(d.cards.accuracy.value).toBe(0);
    expect(d.charts.learning.map((r) => r.accuracy)).toEqual([null, null, 0, null]);
    // 期末前已加入的同一成员，在有效练习日应纳入活跃人数。
    db.prepare('UPDATE members SET joined_at = ? WHERE id = ?').run(
      practiceAt + 86400000,
      f.member.id,
    );
    const { body: eligible } = await adm.call('GET', '/api/admin/dashboard?' + range);
    expect(eligible.cards.activeMembers.value).toBe(1);
    expect(eligible.charts.active[2].members).toBe(1);
  });

  it('列表和详情都排除引导课、计入待回炉，最近活跃排除游戏', async () => {
    const adm = client();
    await adm.call('POST', '/api/admin/login', { user: 'root', password: 'better-pass-22' });
    const f = await family();
    const completed = rec(f.member.id);
    await f.c.call('POST', '/api/sync', {
      records: [completed, rec(f.member.id, { kind: 'game', refId: 'rain:letters', startedAt: T })],
    });
    const progress = db.prepare('INSERT OR REPLACE INTO progress VALUES (?,?,?,?)');
    progress.run(f.member.id, '0-1', JSON.stringify({ firstPassedAt: T }), T);
    progress.run(f.member.id, '0-2', JSON.stringify({ firstPassedAt: T }), T);
    progress.run(f.member.id, '1-2', JSON.stringify({ provisional: true }), T);
    const { body: members } = await adm.call('GET', '/api/admin/members?family=' + f.id);
    expect(members.rows[0].passedLessons).toBe(2);
    expect(members.rows[0].lastActiveAt).toBe(completed.startedAt);
    const { body: families } = await adm.call('GET', '/api/admin/families?q=' + f.account);
    const { body: detail } = await adm.call('GET', '/api/admin/families/' + f.id);
    expect(families.rows[0].lastActiveAt).toBe(detail.summary.lastActiveAt);
    expect(detail.summary.lastActiveAt).toBe(completed.startedAt);
  });

  it('成员最近练习和普通记录目录只读取页面需要的数据，并保留原接口', async () => {
    const adm = client();
    await adm.call('POST', '/api/admin/login', { user: 'root', password: 'better-pass-22' });
    const f = await family();
    const records = Array.from({ length: 25 }, (_, i) =>
      rec(f.member.id, {
        startedAt: T - (25 - i) * 60000,
      }),
    );
    const saved = await f.c.call('POST', '/api/sync', { records });
    expect(saved.body.accepted).toHaveLength(25);
    const member = '/api/admin/members/' + f.member.id;
    const all = (await adm.call('GET', member)).body;
    const latest = (await adm.call('GET', member + '?recent=20')).body;
    expect(all.records.map((r) => r.clientId)).toEqual(records.map((r) => r.clientId));
    expect(latest.records).toEqual(all.records.slice(-20).reverse());
    expect(latest.keyStats).toEqual(all.keyStats);
    expect(latest.progress).toEqual(all.progress);

    const list = '/api/admin/records?member=' + f.member.id + '&kind=lesson&from=2026-11-30&page=2';
    const summary = (await adm.call('GET', list)).body;
    const page = (await adm.call('GET', list + '&summary=0')).body;
    expect(summary.sum.ms).toBeCloseTo(25 * records[0].durationMs);
    expect(page.sum).toBeUndefined();
    expect(page.total).toBe(25);
    expect(page.rows).toHaveLength(5);
    expect(page.rows).toEqual(summary.rows);
  });

  it('中文错词加练归入原课程，两种同课加练按实际输入方式统计', async () => {
    const adm = client();
    await adm.call('POST', '/api/admin/login', { user: 'root', password: 'better-pass-22' });
    const f = await family();
    const upload = (records) => f.c.call('POST', '/api/sync', { records });
    const legacy = rec(f.member.id, { kind: 'drill', refId: '10-1' });
    const chinese = rec(f.member.id, {
      kind: 'drill',
      refId: 'ime:10-1',
      durationMs: 200,
      cpm: 321,
      wpm: 64.2,
      obs: [],
    });
    expect((await upload([legacy])).body.accepted).toHaveLength(1);
    const dashboardUrl = '/api/admin/dashboard?from=2026-11-01&to=2026-11-30';
    const before = (await adm.call('GET', dashboardUrl)).body;
    expect((await upload([chinese])).body.accepted).toHaveLength(1);
    expect(
      (await upload([rec(f.member.id, { kind: 'drill', refId: 'ime:1-1' })])).body.dropped[0]
        .reason,
    ).toBe('bad refId');
    const after = (await adm.call('GET', dashboardUrl)).body;
    expect(after.cards.wpm.value).toBe(before.cards.wpm.value);
    expect(after.cards.practice.n).toBe(before.cards.practice.n + 1);
    const list = (await adm.call('GET', '/api/admin/records?member=' + f.member.id)).body;
    expect(list.sum.wpm).toBeCloseTo(legacy.wpm);
    expect(list.rows.find((r) => r.refId === 'ime:10-1')).toMatchObject({
      suspicious: false,
      cpm: 321,
    });
    const pull = (await f.c.call('GET', '/api/pull')).body;
    expect(pull.progress.map((p) => p.lessonId)).toEqual(['10-1']);
  });

  it('Dashboard 与下钻 total 一致', async () => {
    const adm = client();
    await adm.call('POST', '/api/admin/login', { user: 'root', password: 'better-pass-22' });
    const f = await family();
    await f.c.call('POST', '/api/sync', {
      records: [
        rec(f.member.id),
        rec(f.member.id, { kind: 'game', refId: 'rain:letters', startedAt: T - 7200000 }),
      ],
    });
    const range = 'from=2026-11-01&to=2026-11-30';
    const dr0 = await adm.call('GET', `/api/admin/dashboard?${range}`);
    expect(dr0.body.error ?? '', errors.join('\n')).toBe('');
    const d = dr0.body;
    for (const metric of [
      'families',
      'newFamilies',
      'activeFamilies',
      'members',
      'activeMembers',
      'practice',
      'games',
    ]) {
      const dr = (await adm.call('GET', `/api/admin/drill?${range}&metric=${metric}`)).body;
      const card = d.cards[metric];
      expect(dr.total, metric).toBe(card.value ?? card.n);
    }
    const pr = (await adm.call('GET', `/api/admin/drill?${range}&metric=practice`)).body;
    expect(pr.sum.ms).toBe(d.cards.practice.ms);
    expect(d.charts.families.length).toBe(30);
    expect(
      (await adm.call('GET', '/api/admin/dashboard?from=2025-01-01&to=2026-11-30')).status,
    ).toBe(400);
  });
});
