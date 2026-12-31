// 家庭平台 API 测试：认证、越权、PIN、上传下载、主题购买、删除、管理员。需要 Node 24（node:sqlite）。by AI.Coding
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { EventEmitter } from 'node:events';
import { Readable } from 'node:stream';
import { createServer } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb } from './db.mjs';
import { createApp, recordOut } from './app.mjs';
import { initAdmin } from './admin.mjs';
import { replayTombstones } from './main.mjs';
import { ACTIVITIES } from '../src/activities/index';
import { buildShells } from '../src/activities/shells/logic';
import { GAMES } from '../src/content/games';
import { RainRun } from '../src/engine/rain';
import { coinsFor } from '../src/engine/combo';
import { makeBottle } from '../src/content/bottle';
import { POSTCARD, newMail, PARTS, totals, typeMail } from '../src/engine/postcard';
import { LESSONS, legacyChallengeText, pickBounty } from '../src/content/lessons';
import { challengeText } from '../src/content/challenge';
import { emptyProgress } from '../src/engine/progress';
import { Session } from '../src/engine/session';
import { buildCoral } from '../src/engine/coral';
import { weeklyConfusion } from '../src/engine/stats';
import { weekStart, ymd } from '../src/engine/time';
import { FINGER_IDS } from '../src/engine/fingers';
import { uploadShape } from '../src/store/family';

const L = LESSONS.find((l) => l.id === '1-1').text.length;

let T = Date.UTC(2026, 10, 30, 2); // 上海周一 10:00
let dir, server, base, db, request;
const errors = [];

/** 沙箱禁止监听时，把相同的请求交给真实路由和 SQLite。 */
function inProcess(app, observe) {
  return async (url, { method = 'GET', headers = {}, body } = {}) => {
    const target = new URL(url);
    const req = Object.assign(Readable.from(body === undefined ? [] : [Buffer.from(body)]), {
      method,
      url: target.pathname + target.search,
      headers: { host: target.host, ...Object.fromEntries(new Headers(headers)) },
      socket: { remoteAddress: '127.0.0.1' },
    });
    const out = new Headers();
    let status = 200;
    let result;
    const res = Object.assign(new EventEmitter(), {
      setHeader: (key, value) => out.set(key, value),
      writeHead(code, values) {
        status = code;
        for (const [key, value] of Object.entries(values))
          for (const item of Array.isArray(value) ? value : [value]) out.append(key, item);
      },
      end: (data) => {
        result = data;
      },
    });
    observe?.(req, res);
    await app(req, res);
    return new Response(status === 204 ? null : result, { status, headers: out });
  };
}

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'kt-app-'));
  db = openDb(':memory:');
  await initAdmin(db, { ADMIN_USER: 'root', ADMIN_INITIAL_PASSWORD: 'initial-pass-1' }, () => {});
  const app = createApp({
    db,
    now: () => T,
    dataDir: dir,
    origins: ['https://yuhui0531.github.io'],
    log: (...a) => errors.push(a.join(' ')),
  });
  server = createServer(app);
  try {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    base = `http://127.0.0.1:${server.address().port}`;
    request = fetch;
  } catch (error) {
    if (error.code !== 'EPERM' && error.code !== 'EACCES') throw error;
    base = 'http://127.0.0.1';
    request = inProcess(app);
  }
});
afterAll(async () => {
  expect(errors).toEqual([]);
  if (server?.listening) server.close();
  await rm(dir, { recursive: true, force: true });
});
beforeEach(() => db.exec('DELETE FROM limits'));

/** 一个"设备"：家庭令牌（请求头）+ 后台 Cookie */
function client(send = request) {
  const jar = {};
  let token;
  const call = async (method, path, body, headers = {}) => {
    const res = await send(base + path, {
      method,
      headers: {
        origin: base,
        ...(body !== undefined && { 'content-type': 'application/json' }),
        cookie: Object.entries(jar)
          .map(([k, v]) => `${k}=${v}`)
          .join('; '),
        ...(token && { authorization: `Bearer ${token}` }),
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
    const out = text ? JSON.parse(text) : undefined;
    if (typeof out?.token === 'string') token = out.token;
    return { status: res.status, body: out, headers: res.headers };
  };
  return { call, jar };
}

let n = 0;
async function family(name = 'F' + ++n, send = request) {
  const c = client(send);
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
    i === 0 ? null : 60000.5 / (L - 1),
    i === 0 ? ['x', 'x', 'x', 'x'] : i < 2 || (i >= 5 && i < 8) ? ['x'] : [],
  ]),
  ...o,
});

/** 用练习引擎和真实上传编码生成记录，用于前后端交叉验证。 */
function scoredRec(memberId, text, options, fields = {}, mistake, step = 250) {
  const s = new Session(text, options);
  for (let i = 0; i < text.length; i++) {
    const t = i * step;
    if (i === mistake) s.press('x', t);
    s.press(text[i], t);
  }
  const { activeMs, observations, breakdown, correctChars, ...summary } = s.summary(Infinity);
  const row = rec(memberId, { ...summary, durationMs: activeMs, scoreVer: 1, ...fields });
  return {
    local: summary,
    upload: uploadShape({ ...row, profileId: memberId }, observations),
  };
}

it('旧 SQLite 库重复打开只迁移一次，保留原记录并让旧分数为空', async () => {
  const file = join(dir, 'old-records.db');
  const old = openDb(file);
  try {
    old.exec(`ALTER TABLE records DROP COLUMN score;
      ALTER TABLE records DROP COLUMN bounty_json;
      ALTER TABLE records DROP COLUMN challenge_json;
      ALTER TABLE records DROP COLUMN score_ver;
      ALTER TABLE records DROP COLUMN posture_json;
      INSERT INTO records (
        member_id, client_id, family_id, ver, kind, ref_id, started_at, duration_ms, complete,
        target_chars, first_try_correct, extra_errors, accuracy, cpm, wpm, max_combo, received_at, updated_at
      ) VALUES ('child', 'old', 'family', 1, 'lesson', '1-1', 1, 60000, 1, 100, 95, 0, .95, 100, 20, 30, 2, 2);`);
  } finally {
    old.close();
  }
  for (let i = 0; i < 2; i++) {
    const migrated = openDb(file);
    try {
      expect(
        migrated
          .prepare(
            'SELECT client_id, score, bounty_json, challenge_json, score_ver, posture_json FROM records',
          )
          .get(),
      ).toEqual({
        client_id: 'old',
        score: null,
        bounty_json: null,
        challenge_json: null,
        score_ver: null,
        posture_json: null,
      });
      expect(
        migrated
          .prepare('PRAGMA table_info(records)')
          .all()
          .find((c) => c.name === 'score')?.type,
      ).toBe('INTEGER');
    } finally {
      migrated.close();
    }
  }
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
    ).toBe(200);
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
    expect(bad1.status).toBe(401);
    expect(bad1.status).toBe(bad2.status);
    expect(bad1.body).toEqual(bad2.body);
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

  it('家庭接口：只认令牌、必须 JSON；只给孩子端的网站开跨站', async () => {
    const r1 = await request(base + '/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'text/plain' },
      body: '{}',
    });
    expect(r1.status).toBe(403);
    const pages = 'https://yuhui0531.github.io';
    const pre = await request(base + '/api/sync', {
      method: 'OPTIONS',
      headers: { origin: pages, 'access-control-request-method': 'POST' },
    });
    expect(pre.status).toBe(204);
    expect(pre.headers.get('access-control-allow-origin')).toBe(pages);
    expect(pre.headers.get('access-control-allow-headers')).toContain('authorization');
    const f = await family();
    const ok = await f.c.call('GET', '/api/me', undefined, { origin: pages });
    expect(ok.status).toBe(200);
    expect(ok.headers.get('access-control-allow-origin')).toBe(pages);
    const evil = await f.c.call('GET', '/api/me', undefined, { origin: 'https://evil.example' });
    expect(evil.headers.get('access-control-allow-origin')).toBeNull();
    // 不带令牌（哪怕带着 Cookie）不算登录
    const anon = await request(base + '/api/me', { headers: { cookie: 'kt_f=whatever' } });
    expect(anon.status).toBe(401);
    // 后台仍然只认同源
    const adm = await request(base + '/api/admin/login', {
      method: 'POST',
      headers: { origin: pages, 'content-type': 'application/json' },
      body: '{}',
    });
    expect(adm.status).toBe(403);
    expect(adm.headers.get('access-control-allow-origin')).toBeNull();
  });
});

describe('PIN 与成员', () => {
  it('家庭成员可免 PIN 换内置头像，其余成员资料仍由 PIN 保护', async () => {
    const f = await family();
    const child = client();
    await child.call('POST', '/api/auth/login', { account: f.account, password: 'password1' });
    const member = `/api/members/${f.member.id}`;
    const path = member + '/avatar';
    expect((await client().call('PATCH', path, { avatar: 'seal' })).status).toBe(401);
    expect((await child.call('PATCH', member, { avatar: 'seal' })).status).toBe(403);
    expect((await child.call('PATCH', path, { avatar: 'seal', nickname: '改名' })).status).toBe(
      400,
    );
    expect((await child.call('PATCH', path, { avatar: 'unknown' })).status).toBe(400);
    const outsider = await family();
    expect((await outsider.c.call('PATCH', path, { avatar: 'seal' })).status).toBe(404);
    const result = await child.call('PATCH', path, { avatar: 'seal' });
    expect(result.status).toBe(200);
    expect(result.body).toMatchObject({
      name: f.member.name,
      avatar: 'seal',
      settings: f.member.settings,
    });
    const pulled = await f.c.call('GET', '/api/pull');
    expect(pulled.body.members[0]).toMatchObject({ id: f.member.id, avatar: 'seal' });
  });

  it('头像、头像框、昵称和颜色一次保存，其他设备同步到相同外观', async () => {
    const f = await family();
    const other = client();
    await other.call('POST', '/api/auth/login', { account: f.account, password: 'password1' });
    const path = `/api/members/${f.member.id}`;
    const patch = {
      nickname: ' 小岛队长 ',
      avatar: 'axolotl',
      settings: { nicknameColor: 'ocean', avatarFrame: 'pearl-tide' },
    };
    expect((await other.call('PATCH', path, patch)).status).toBe(403);
    expect((await f.c.call('PATCH', path, { settings: { nicknameColor: '#123456' } })).status).toBe(
      400,
    );
    expect((await f.c.call('PATCH', path, { settings: { avatarFrame: 'unknown' } })).status).toBe(
      400,
    );
    expect((await f.c.call('PATCH', path, patch)).status).toBe(200);
    const pulled = await other.call('GET', '/api/pull');
    expect(pulled.body.members[0]).toMatchObject({
      name: '小岛队长',
      avatar: 'axolotl',
      settings: {
        nicknameColor: 'ocean',
        avatarFrame: 'pearl-tide',
        sound: true,
        animations: true,
      },
    });
    await f.c.call('PATCH', path, {
      nickname: '',
      settings: { nicknameColor: 'default', avatarFrame: 'none' },
    });
    const reset = (await other.call('GET', '/api/pull')).body.members[0];
    expect(reset.name).toBeUndefined();
    expect(reset.settings.nicknameColor).toBe('default');
    expect(reset.settings.avatarFrame).toBe('none');
  });

  it('新增和修改昵称最多 10 个字符，原来较长的昵称仍可保存其他设置', async () => {
    const f = await family();
    const member = '/api/members/' + f.member.id;
    const exact = '海'.repeat(10);
    const long = exact + '岛';
    expect(
      (await f.c.call('POST', '/api/members', { avatar: 'bear', nickname: long })).status,
    ).toBe(400);
    expect((await f.c.call('PATCH', member, { nickname: long })).status).toBe(400);
    expect((await f.c.call('PATCH', member + '/appearance', { nickname: long })).status).toBe(400);

    db.prepare('UPDATE members SET nickname=? WHERE id=?').run(long, f.member.id);
    const unchanged = await f.c.call('PATCH', member + '/appearance', { avatar: 'cat' });
    expect(unchanged.body).toMatchObject({ name: long, avatar: 'cat' });
    const accepted = await f.c.call('PATCH', member + '/appearance', {
      nickname: ' ' + exact + ' ',
    });
    expect(accepted.body.name).toBe(exact);
  });

  it('已登录家庭可免 PIN 保存四项外观，只更新请求中的外观字段', async () => {
    const f = await family();
    const child = client();
    await child.call('POST', '/api/auth/login', { account: f.account, password: 'password1' });
    const member = `/api/members/${f.member.id}`;
    const path = member + '/appearance';
    const patch = {
      avatar: 'bubble-jelly',
      avatarFrame: 'orbit-stars',
      nickname: ' 小岛队长 ',
      nicknameColor: 'ocean',
    };

    expect((await client().call('PATCH', path, patch)).status).toBe(401);
    const outsider = await family();
    expect((await outsider.c.call('PATCH', path, patch)).status).toBe(404);
    expect((await child.call('PATCH', member, { settings: { voice: true } })).status).toBe(403);
    for (const invalid of [
      { ...patch, settings: { voice: true } },
      { avatarFrame: 'unknown' },
      { nicknameColor: '#888888' },
      {},
    ]) {
      expect((await child.call('PATCH', path, invalid)).status).toBe(400);
    }
    expect((await f.c.call('GET', '/api/pull')).body.members[0]).toMatchObject({
      name: f.member.name,
      avatar: f.member.avatar,
    });

    const saved = await child.call('PATCH', path, patch);
    expect(saved.status).toBe(200);
    expect(saved.body).toMatchObject({
      name: '小岛队长',
      avatar: 'bubble-jelly',
      settings: { ...f.member.settings, avatarFrame: 'orbit-stars', nicknameColor: 'ocean' },
    });
    const cleared = await child.call('PATCH', path, { nickname: '' });
    expect(cleared.status).toBe(200);
    const synced = (await f.c.call('GET', '/api/pull')).body.members[0];
    expect(synced.name).toBeUndefined();
    expect(synced).toMatchObject({ avatar: 'bubble-jelly', settings: saved.body.settings });
  });

  it('同一家庭不能重复选择头像、头像框或昵称颜色，释放后可由另一位成员使用', async () => {
    const f = await family();
    const created = await f.c.call('POST', '/api/members', { avatar: 'cat', nickname: '队友' });
    expect(created.status).toBe(201);
    const current = '/api/members/' + f.member.id;
    const other = '/api/members/' + created.body.id;
    const device = client();
    await device.call('POST', '/api/auth/login', { account: f.account, password: 'password1' });
    const choice = { avatar: 'seal', avatarFrame: 'orbit-stars', nicknameColor: 'ocean' };

    expect((await device.call('PATCH', current + '/appearance', choice)).status).toBe(200);
    for (const [field, value] of Object.entries(choice)) {
      const conflict = await device.call('PATCH', other + '/appearance', {
        nickname: '不应写入',
        [field]: value,
      });
      expect(conflict.status).toBe(409);
      expect(conflict.body).toMatchObject({ error: 'appearance in use', field });
    }
    expect((await f.c.call('POST', '/api/members', { avatar: 'seal' })).status).toBe(409);
    expect((await device.call('PATCH', other + '/avatar', { avatar: 'seal' })).status).toBe(409);
    expect(
      (await f.c.call('PATCH', other, { settings: { avatarFrame: 'orbit-stars' } })).status,
    ).toBe(409);
    const pulled = (await device.call('GET', '/api/pull')).body.members;
    expect(pulled.find((member) => member.id === created.body.id)).toMatchObject({
      name: '队友',
      avatar: 'cat',
    });

    const reset = { nicknameColor: 'default', avatarFrame: 'none' };
    expect((await device.call('PATCH', other + '/appearance', reset)).status).toBe(200);
    expect(
      (await device.call('PATCH', current + '/appearance', { avatar: 'bear', ...reset })).status,
    ).toBe(200);
    expect((await f.c.call('POST', '/api/members', { avatar: 'legacy-preview' })).status).toBe(409);
    expect((await device.call('PATCH', other + '/appearance', choice)).status).toBe(200);
    const unrelated = await family();
    expect(
      (await unrelated.c.call('PATCH', `/api/members/${unrelated.member.id}/appearance`, choice))
        .status,
    ).toBe(200);
  });

  it('跨设备并发时只允许一位成员认领外观，旧重复头像仍可修改昵称', async () => {
    const f = await family();
    const device = client();
    await device.call('POST', '/api/auth/login', { account: f.account, password: 'password1' });
    const other = await f.c.call('POST', '/api/members', { avatar: 'cat' });
    expect(other.status).toBe(201);
    const paths = [f.member.id, other.body.id].map((id) => `/api/members/${id}/appearance`);
    db.prepare('UPDATE members SET avatar=? WHERE id=?').run('bear', other.body.id);
    expect((await device.call('PATCH', paths[1], { nickname: '旧档案' })).status).toBe(200);
    const choice = { avatar: 'fox', avatarFrame: 'pearl-tide', nicknameColor: 'ocean' };
    const results = await Promise.all([
      f.c.call('PATCH', paths[0], choice),
      device.call('PATCH', paths[1], choice),
    ]);
    expect(results.map((result) => result.status).sort()).toEqual([200, 409]);
    const pulled = (await device.call('GET', '/api/pull')).body.members;
    expect(pulled.filter((member) => member.avatar === 'fox')).toHaveLength(1);
    expect(pulled.filter((member) => member.settings.avatarFrame === 'pearl-tide')).toHaveLength(1);
    expect(pulled.filter((member) => member.settings.nicknameColor === 'ocean')).toHaveLength(1);
  });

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
    for (const avatar of ['cat', 'fox', 'panda', 'koala', 'seal', 'owl', 'rabbit'])
      expect((await f.c.call('POST', '/api/members', { avatar })).status).toBe(201);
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

it('指法开关和家长观察要求 PIN、校验结构并同步最近十条', async () => {
  const f = await family();
  const second = client();
  await second.call('POST', '/api/auth/login', { account: f.account, password: 'password1' });
  const path = `/api/members/${f.member.id}`;
  const sample = { at: T - 100, lookedDown: true, fingers: ['L:index', 'R:index'] };
  const checks = Array.from({ length: 10 }, (_, i) => ({ ...sample, at: sample.at + i }));
  const patch = { startChord: false, checkShiftSide: false, postureChecks: checks };
  expect((await second.call('PATCH', path, { settings: patch })).body).toEqual({
    error: 'pin required',
  });
  expect((await f.c.call('PATCH', path, { settings: patch })).body.settings).toMatchObject(patch);
  for (const settings of [
    { startChord: 1 },
    { checkShiftSide: 'false' },
    { postureChecks: {} },
    { postureChecks: [...checks, sample] },
    ...[
      { at: -1 },
      { at: '2026' },
      { at: 9e15 },
      { at: T + 5 * 60_000 + 1 },
      { lookedDown: 1 },
      { fingers: null },
      { fingers: ['R:unknown'] },
      { fingers: ['L:index', 'L:index'] },
      { fingers: [...FINGER_IDS, 'L:index'] },
      { raw: [] },
    ].map((bad) => ({ postureChecks: [{ ...sample, ...bad }] })),
  ]) {
    const result = await f.c.call('PATCH', path, { settings });
    expect(result).toMatchObject({ status: 400, body: { error: 'bad settings' } });
  }
  // 旧版本曾接收超前数天的观察，下一次保存须让正常观察重新排在最新。
  const stored = db.prepare('SELECT settings_json FROM members WHERE id = ?').get(f.member.id);
  const legacy = { ...sample, at: T + 3 * 86400000 };
  db.prepare('UPDATE members SET settings_json = ? WHERE id = ?').run(
    JSON.stringify({
      ...JSON.parse(stored.settings_json),
      postureChecks: [...checks.slice(1), legacy],
    }),
    f.member.id,
  );
  const last = { at: T + 5 * 60_000, lookedDown: false, fingers: FINGER_IDS };
  expect(
    (await f.c.call('PATCH', path, { settings: { postureChecks: [last] } })).body.settings,
  ).toMatchObject({
    ...patch,
    postureChecks: [...checks.slice(1), last],
  });
  const pull = await second.call('GET', '/api/pull');
  expect(pull.body.members[0].settings).toMatchObject({
    ...patch,
    postureChecks: [...checks.slice(1), last],
  });
});

describe('上传和下载', () => {
  it('真实出题记录的 v2 分数和指法汇总落库，增量下载同时提供勋章需要的逐键计数', async () => {
    const f = await family();
    const lesson = LESSONS.find((l) => l.id === '2-1');
    const bounty = pickBounty(lesson.text, lesson, 17, []);
    const posture = {
      v: 1,
      pairs: 35,
      altRatio: 1.05,
      distRatio: 1.11,
      rollover: 0.1,
      wordStartRatio: 1,
      flag: 'ok',
      slowFinger: 'R:ring',
      shiftWrongSide: 0,
    };
    const { local, upload } = scoredRec(
      f.member.id,
      lesson.text,
      { unit: 2, bounty, bountySeed: 17, bountyWeak: [] },
      { refId: lesson.id, scoreVer: 2, posture },
      undefined,
      2500,
    );
    const initial = (await f.c.call('GET', '/api/pull')).body.cursor;
    const posted = await f.c.call('POST', '/api/sync', { records: [upload] });
    expect(posted.body.dropped).toEqual([]);
    const stored = db
      .prepare('SELECT score_ver, posture_json FROM records WHERE client_id = ?')
      .get(upload.clientId);
    expect(stored.score_ver).toBe(2);
    expect(JSON.parse(stored.posture_json)).toEqual(posture);
    const pull = await f.c.call('GET', `/api/pull?since=${initial}`);
    expect(pull.body.records).toEqual([
      expect.objectContaining({
        clientId: upload.clientId,
        posture,
        score: local.score,
        scoreVer: 2,
        perKey: local.perKey,
        suspicious: false,
      }),
    ]);
    const newer = {
      ...upload,
      clientId: randomUUID(),
      startedAt: upload.startedAt + Math.ceil(upload.durationMs) + 1000,
      posture: { ...posture, v: 2 },
    };
    const accepted = await f.c.call('POST', '/api/sync', { records: [newer] });
    expect(accepted.body.dropped).toEqual([]);
    const storedNewer = db
      .prepare('SELECT score, posture_json, suspicious FROM records WHERE client_id = ?')
      .get(newer.clientId);
    expect(storedNewer).toMatchObject({ score: local.score, posture_json: null, suspicious: 0 });
  });

  it('服务器重算赏金词、分数和连击，覆盖客户端宣称的分数，旧记录留空', async () => {
    const f = await family();
    const lesson = LESSONS.find((l) => l.id === '1-1');
    const bounty = pickBounty(lesson.text, lesson, 17, []);
    const { local, upload } = scoredRec(
      f.member.id,
      lesson.text,
      { unit: 1, bounty, bountySeed: 17, bountyWeak: [] },
      {
        score: 99999,
        maxCombo: 99999,
      },
    );
    const legacy = rec(f.member.id, { obs: [], startedAt: T - 2 * 3600000 });
    const { body } = await f.c.call('POST', '/api/sync', { records: [upload, legacy] });
    expect(body.dropped).toEqual([]);
    const pull = (await f.c.call('GET', '/api/pull')).body;
    const scored = pull.records.find((r) => r.clientId === upload.clientId);
    expect(scored).toMatchObject({
      score: local.score,
      scoreVer: 1,
      bounty,
      bountySeed: 17,
      bountyWeak: [],
      maxCombo: local.maxCombo,
      suspicious: false,
    });
    expect(pull.records.find((r) => r.clientId === legacy.clientId).score).toBeNull();
    expect(pull.progress[0]).not.toHaveProperty('bestScore');
    expect(pull.progress[0]).not.toHaveProperty('bestCombo');
    expect(pull.progress[0]).not.toHaveProperty('bestMs');
  });

  it('拒绝少于三处、同词重复、跨词和小考的赏金区间', async () => {
    const f = await family();
    const lesson = LESSONS.find((l) => l.id === '1-1');
    const bounty = pickBounty(lesson.text, lesson, 17, []);
    const { upload } = scoredRec(f.member.id, lesson.text, {
      unit: 1,
      bounty,
      bountySeed: 17,
      bountyWeak: [],
    });
    const { body } = await f.c.call('POST', '/api/sync', {
      records: [
        { ...upload, bounty: bounty.slice(0, 2) },
        { ...upload, bounty: [bounty[0], bounty[0], bounty[2]] },
        { ...upload, bounty: [[bounty[0][0], bounty[1][1]], bounty[1], bounty[2]] },
        { ...upload, refId: '1-7' },
      ],
    });
    expect(body.dropped.map((d) => d.reason)).toEqual(Array(4).fill('bad bounty'));
  });

  it('每日挑战按 UTC+8 开始日校验长度与观测，不写课程进度', async () => {
    const f = await family();
    const startedAt = weekStart(T) - 1;
    const text = legacyChallengeText(ymd(startedAt));
    const fields = { kind: 'drill', refId: 'challenge', startedAt };
    const { local, upload } = scoredRec(f.member.id, text, { unit: 2 }, fields);
    const tomorrow = scoredRec(
      f.member.id,
      legacyChallengeText(ymd(startedAt + 1)),
      { unit: 2 },
      fields,
    );
    const locked = await f.c.call('POST', '/api/sync', { records: [upload] });
    expect(locked.body.accepted).toEqual([]);
    expect(locked.body.dropped[0].reason).toBe('challenge locked');
    const u2 = LESSONS.filter((lesson) => lesson.unit === 2 && lesson.kind === 'lesson');
    const putProgress = db.prepare('INSERT INTO progress VALUES (?,?,?,?)');
    const passed = JSON.stringify({ ...emptyProgress(), firstPassedAt: startedAt - 1 });
    for (const lesson of u2.slice(0, -1)) putProgress.run(f.member.id, lesson.id, passed, T);
    const last = u2.at(-1);
    const finish = scoredRec(f.member.id, last.text, { unit: 2 }, { refId: last.id, startedAt });
    const { body } = await f.c.call('POST', '/api/sync', {
      records: [
        { ...upload, targetChars: 81, accuracy: 80 / 81 },
        tomorrow.upload,
        { ...upload, obs: upload.obs.slice(0, -1) },
        upload,
        finish.upload,
      ],
    });
    expect(body.dropped.map((d) => d.reason)).toEqual([
      'length mismatch',
      'challenge mismatch',
      'challenge mismatch',
    ]);
    expect(body.accepted).toHaveLength(2);
    const pull = (await f.c.call('GET', '/api/pull')).body;
    expect(pull.records.find((r) => r.clientId === upload.clientId)).toMatchObject({
      kind: 'drill',
      refId: 'challenge',
      score: local.score,
      suspicious: false,
    });
    expect(pull.progress).toHaveLength(u2.length);
  });

  it('同批完成课程解锁新键后可上传挑战，下载保留开局参数', async () => {
    const f = await family();
    const lesson = LESSONS.find((l) => l.id === '3-3');
    const startedAt = T - 120000;
    const completed = scoredRec(
      f.member.id,
      lesson.text,
      { unit: 3 },
      { refId: lesson.id, startedAt },
    );
    const snapshot = { challengeSeed: 123, challengeWeak: [...'xqwerty'], challengeWeakHand: 'L' };
    const text = challengeText(
      snapshot.challengeSeed,
      snapshot.challengeWeak,
      snapshot.challengeWeakHand,
    );
    const { local, upload } = scoredRec(
      f.member.id,
      text,
      { unit: 2 },
      {
        kind: 'drill',
        refId: 'challenge',
        startedAt: T,
        ...snapshot,
      },
    );
    const putProgress = db.prepare('INSERT INTO progress VALUES (?,?,?,?)');
    const passed = JSON.stringify({ ...emptyProgress(), firstPassedAt: startedAt - 1 });
    for (const entry of LESSONS.filter(
      (l) => (l.unit === 2 && l.kind === 'lesson') || l.id === '3-2',
    ))
      putProgress.run(f.member.id, entry.id, passed, T);
    const early = await f.c.call('POST', '/api/sync', { records: [upload] });
    expect(early.body.dropped[0].reason).toBe('bad challenge snapshot');
    const synced = await f.c.call('POST', '/api/sync', { records: [completed.upload, upload] });
    expect(synced.body.dropped).toEqual([]);
    expect(synced.body.accepted).toHaveLength(2);
    const pull = (await f.c.call('GET', '/api/pull')).body;
    expect(pull.records.find((r) => r.clientId === upload.clientId)).toMatchObject({
      ...snapshot,
      score: local.score,
      suspicious: false,
    });
  });

  it('单批重放上限保留超出的合法挑战，下次同步可接收', async () => {
    const f = await family();
    const putProgress = db.prepare('INSERT INTO progress VALUES (?,?,?,?)');
    const passed = JSON.stringify({ ...emptyProgress(), firstPassedAt: T - 60000 });
    for (const lesson of LESSONS.filter((l) => l.unit === 2 && l.kind === 'lesson'))
      putProgress.run(f.member.id, lesson.id, passed, T);
    const challengeWeak = [...'qwerty'];
    const records = Array.from({ length: 21 }, (_, challengeSeed) => {
      const text = challengeText(challengeSeed, challengeWeak);
      const { upload } = scoredRec(
        f.member.id,
        text,
        { unit: 2 },
        { kind: 'drill', refId: 'challenge', challengeSeed, challengeWeak, startedAt: T },
      );
      return upload;
    });
    const { body } = await f.c.call('POST', '/api/sync', { records });
    expect(body.accepted).toHaveLength(20);
    expect(body.dropped).toEqual([
      {
        clientId: records[20].clientId,
        memberId: f.member.id,
        reason: 'challenge replay limit',
        retryable: true,
      },
    ]);
    const retry = await f.c.call('POST', '/api/sync', { records: [records[20]] });
    expect(retry.body.accepted).toHaveLength(1);
    expect(retry.body.dropped).toEqual([]);
  });

  it('中文随词尾重放，保留逐字准确率，不写逐键熟练度', async () => {
    const f = await family();
    const { local, upload } = scoredRec(
      f.member.id,
      '妈妈你好小猫',
      { unit: 10, ime: [2, 2, 2] },
      {
        refId: '10-2',
        maxCombo: 99,
      },
    );
    const { body } = await f.c.call('POST', '/api/sync', { records: [upload] });
    expect(body.dropped).toEqual([]);
    const pull = (await f.c.call('GET', '/api/pull')).body;
    expect(pull.records[0]).toMatchObject({
      score: 860,
      maxCombo: 3,
      accuracy: 1,
      suspicious: false,
    });
    expect(pull.records[0].score).toBe(local.score);
    expect(pull.keyStats).toEqual([]);
  });

  it('周榜使用周前的最高分作为进步基线，缺少或不一致的观测不能上新榜', async () => {
    const f = await family();
    const text = LESSONS.find((l) => l.id === '1-1').text;
    const beforeWeek = scoredRec(
      f.member.id,
      text,
      { unit: 1 },
      { startedAt: weekStart(T) - 1 },
      0,
    );
    const earlier = scoredRec(
      f.member.id,
      text,
      { unit: 1 },
      { startedAt: weekStart(T) - 3600000 },
    );
    const lower = scoredRec(f.member.id, text, { unit: 1 }, { startedAt: weekStart(T) - 7200000 });
    const thisWeek = scoredRec(f.member.id, text, { unit: 1 });
    const invalid = rec(f.member.id, {
      obs: thisWeek.upload.obs.slice(0, -1),
      startedAt: T - 3 * 3600000,
    });
    const { body } = await f.c.call('POST', '/api/sync', {
      records: [beforeWeek.upload, earlier.upload, lower.upload, thisWeek.upload, invalid],
    });
    expect(body.dropped).toEqual([]);
    // 同一门课的更高历史分若未通关，聚合前就应被滤除。
    db.prepare('UPDATE records SET first_try_correct = 0, score = 99999 WHERE client_id = ?').run(
      earlier.upload.clientId,
    );
    db.prepare('UPDATE records SET score = ? WHERE client_id = ?').run(
      beforeWeek.local.score - 100,
      lower.upload.clientId,
    );
    const pull = (await f.c.call('GET', '/api/pull')).body;
    expect(pull.records.find((r) => r.clientId === invalid.clientId)).toMatchObject({
      score: null,
      suspicious: true,
    });
    const b = (await f.c.call('GET', '/api/leaderboard')).body;
    expect(b.score[0]).toMatchObject({ value: thisWeek.local.score, rank: 1, count: 2 });
    expect(b.combo[0]).toMatchObject({ value: thisWeek.local.maxCombo, rank: 1 });
    expect(b.progress[0]).toMatchObject({
      value: thisWeek.local.score - beforeWeek.local.score,
      rank: 1,
    });
  });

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
    const normal = rec(f.member.id, { startedAt: T - 2 * 3600000 });
    const bad = await f.c.call('POST', '/api/sync', {
      records: [
        rec(f.member.id, { firstTryCorrect: L + 1 }),
        rec(f.member.id, { refId: 'nope' }),
        rec(f.member.id, { startedAt: T + 3600000 }),
        rec(f.member.id, { startedAt: T + 86400000 }),
        normal,
      ],
    });
    expect(bad.body.dropped.map((d) => d.reason)).toEqual([
      'out of range',
      'bad refId',
      'out of range',
      'clock too far ahead',
    ]);
    expect(bad.body.dropped[2].retryable).toBe(true);
    expect(bad.body.dropped[3].retryable).toBeUndefined();
    expect(bad.body.accepted).toMatchObject([{ clientId: normal.clientId }]);
    const fast = rec(f.member.id, { durationMs: 2000, wpm: L / 5 / (2000 / 60000) });
    for (let i = 0; i < 2; i++) {
      const reply = await f.c.call('POST', '/api/sync', { records: [fast] });
      expect(reply.body.accepted).toEqual([
        { memberId: f.member.id, clientId: fast.clientId, ver: fast.ver, suspicious: true },
      ]);
    }
    const row = db
      .prepare('SELECT suspicious, applied FROM records WHERE client_id = ?')
      .get(fast.clientId);
    expect(row).toEqual({ suspicious: 1, applied: 0 });
  });

  it('换机下载无姿势课的本周错按证据，加入全对局后分母保持一致', async () => {
    const { c, member, account } = await family();
    const course = LESSONS.find(({ id }) => id === '1-1');
    const make = (errors, startedAt) => {
      const run = new Session(course.text, { unit: course.unit });
      let mistakes = 0;
      for (const [i, key] of [...course.text].entries()) {
        if (errors && key === 'f' && mistakes < 5) {
          run.press('j', i * 250);
          mistakes++;
        }
        run.press(key, i * 250);
      }
      const {
        activeMs,
        observations,
        breakdown: _breakdown,
        correctChars: _correctChars,
        ...summary
      } = run.summary(Infinity);
      return uploadShape(
        {
          ...summary,
          profileId: member.id,
          clientId: randomUUID(),
          ver: 1,
          kind: 'lesson',
          refId: course.id,
          scoreVer: 1,
          startedAt,
          durationMs: activeMs,
          ...(errors && { sessionConfusions: { f: { j: mistakes } } }),
        },
        observations,
      );
    };
    const wrong = make(true, T - 300000);
    const correct = make(false, T - 120000);
    const second = client();
    await second.call('POST', '/api/auth/login', { account, password: 'password1' });
    expect(
      (await c.call('POST', '/api/sync', { records: [wrong] })).body.accepted[0].suspicious,
    ).toBeUndefined();
    const first = (await second.call('GET', '/api/pull?since=0')).body;
    expect(first.records[0].perKey.f).toEqual({ n: wrong.perKey.f.n, err: 5 });
    expect(first.records[0].posture).toBeUndefined();
    expect(weeklyConfusion(first.records, T, ['f', 'j'])).toEqual({
      key: 'f',
      other: 'j',
      count: 5,
    });
    await c.call('POST', '/api/sync', { records: [correct] });
    const full = (await second.call('GET', '/api/pull?since=0')).body;
    expect(full.records).toHaveLength(2);
    expect(weeklyConfusion(full.records, T, ['f', 'j'])).toBeNull();
  });

  it('乱序批次按开始时间处理，保留最早通关时间和正确的失败连续次数', async () => {
    const f = await family();
    const first = rec(f.member.id, { obs: [], perKey: {}, startedAt: T - 500000 });
    const later = rec(f.member.id, { obs: [], perKey: {}, startedAt: T - 100000 });
    const fail = rec(f.member.id, {
      obs: [],
      perKey: {},
      accuracy: 0,
      firstTryCorrect: 0,
      startedAt: T - 700000,
    });
    const uploaded = await f.c.call('POST', '/api/sync', { records: [later, first, fail] });
    expect(uploaded.body.accepted.map((r) => r.clientId)).toEqual([
      fail.clientId,
      first.clientId,
      later.clientId,
    ]);
    const download = (await f.c.call('GET', '/api/pull')).body;
    expect(download.progress[0]).toMatchObject({
      firstPassedAt: first.startedAt + first.durationMs,
      failStreak: 0,
    });
  });

  it.each([true, false])('漂流瓶与课程同时间段互不标记可疑，邮局先上传：%s', async (mailFirst) => {
    const f = await family();
    const start = T - 600000;
    const b = makeBottle(123);
    const d = newMail(b, { profileId: f.member.id, runId: randomUUID(), startedAt: start }, []);
    for (const k of PARTS) {
      const target = k === 'reply' ? b.replies[0] : b[k];
      typeMail(d, k, target, target, 15000);
      d.parts[k].ms = target.length * 120;
    }
    const t = totals(d);
    const mail = rec(f.member.id, {
      clientId: d.run.runId,
      kind: 'drill',
      refId: POSTCARD,
      startedAt: start,
      postcard: { edition: b.edition, seed: b.seed, choice: 0, parts: d.parts },
      durationMs: t.ms,
      targetChars: t.chars,
      firstTryCorrect: t.first,
      extraErrors: 0,
      accuracy: 1,
      wpm: 0,
      cpm: 0,
      perKey: {},
      obs: [],
    });
    const text = LESSONS.find((l) => l.id === '1-1').text;
    const lesson = scoredRec(
      f.member.id,
      text,
      { unit: 1 },
      { startedAt: start },
      undefined,
      1500,
    ).upload;
    const duplicate = { ...lesson, clientId: randomUUID() };
    const records = mailFirst ? [mail, lesson, duplicate] : [lesson, mail, duplicate];
    const upload = await f.c.call('POST', '/api/sync', { records });
    expect(upload.body.dropped).toEqual([]);
    const pull = (await f.c.call('GET', '/api/pull')).body;
    const byId = new Map(pull.records.map((r) => [r.clientId, r]));
    expect(byId.get(mail.clientId)).toMatchObject({ suspicious: false });
    expect(byId.get(lesson.clientId)).toMatchObject({
      suspicious: false,
      score: expect.any(Number),
    });
    expect(byId.get(duplicate.clientId)).toMatchObject({ suspicious: true, score: null });
    expect(pull.progress[0]).toMatchObject({ attempts: 1 });
  });

  it.each([1, 2, 3])('第 %s 版漂流瓶只算一次加练，分段成绩与对应谜题一致', async (edition) => {
    const f = await family();
    const b = makeBottle(123, edition);
    const d = newMail(b, { profileId: f.member.id, runId: randomUUID(), startedAt: T - 60000 }, []);
    for (const k of PARTS) {
      const target = k === 'reply' ? b.replies[0] : b[k];
      for (const ch of target) typeMail(d, k, target, ch, 120);
    }
    const t = totals(d);
    const r = rec(f.member.id, {
      kind: 'drill',
      refId: POSTCARD,
      postcard: { ...(edition >= 2 && { edition }), seed: b.seed, choice: 0, parts: d.parts },
      durationMs: t.ms,
      targetChars: t.chars,
      firstTryCorrect: t.first,
      extraErrors: 0,
      accuracy: 1,
      wpm: 0,
      cpm: 0,
      perKey: {},
      obs: [],
    });
    const send = async (record) =>
      (await f.c.call('POST', '/api/sync', { records: [record] })).body;
    expect((await send(r)).dropped).toEqual([]);
    expect((await send(r)).dropped).toEqual([]);
    const pull = (await f.c.call('GET', '/api/pull?since=0')).body;
    expect(pull.records).toHaveLength(1);
    expect(pull.records[0]).toMatchObject({
      refId: POSTCARD,
      postcard: r.postcard,
      suspicious: false,
    });
    expect(pull.progress).toHaveLength(0);
    expect(
      (await send({ ...r, clientId: randomUUID(), targetChars: t.chars + 1 })).dropped[0].reason,
    ).toBe('bad postcard');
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
    // 游戏得分超过 5000 也要收（targetChars 是得分）
    const g = await f.c.call('POST', '/api/sync', {
      records: [
        rec(f.member.id, {
          kind: 'game',
          refId: 'rain:letters',
          targetChars: 6000,
          firstTryCorrect: 6000,
          accuracy: 1,
          durationMs: 40 * 60000,
          startedAt: T - 3 * 3600000,
          perKey: {},
          obs: [],
        }),
      ],
    });
    expect(g.body.dropped).toEqual([]);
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
          games: { letters: { level: 4, score: 20 } },
          badges: { 'first-lesson': T - 5000 },
        },
      ],
    });
    const m = (await f.c.call('GET', '/api/pull')).body.members[0];
    expect(m.games.letters).toEqual({ level: 4, score: 30 });
    expect(m.badges['first-lesson']).toBe(T - 5000);
  });

  // 用同一套购买和摘下流程校验头饰、脸饰、领饰和手持物。
  it.each([
    { slot: 'head', item: 'straw-hat' },
    { slot: 'face', item: 'star-cheek-stickers' },
    { slot: 'neck', item: 'anchor-pendant' },
    { slot: 'hand', item: 'rubber-duck' },
    { slot: 'pose', item: 'pose-confident' },
  ])('$item 的购买与穿戴通过成员同步，旧装扮不会盖掉摘下操作', async ({ slot, item }) => {
    const f = await family();
    const id = f.member.id;
    const path = `/api/members/${id}`;
    const wear = { [slot]: item };
    const badges = { [`own:${item}`]: T - 500 };
    const sync = (wear, wearAt, badges = {}) =>
      f.c.call('POST', '/api/sync', { members: [{ id, wear, wearAt, badges }] });
    const pulled = async () => (await f.c.call('GET', '/api/pull')).body.members[0];
    expect((await f.c.call('PATCH', path, { settings: { wear: { head: 'scarf' } } })).status).toBe(
      400,
    );
    await sync(wear, T - 100);
    expect((await pulled()).settings.wear).toBeUndefined();
    const lesson = LESSONS.find((l) => l.id === '1-1');
    const { upload } = scoredRec(id, lesson.text, { unit: 1 });
    await f.c.call('POST', '/api/sync', { records: [upload] });
    await sync(wear, T - 100, badges);
    expect(await pulled()).toMatchObject({
      settings: { wear },
      wearAt: T - 100,
      badges,
    });
    expect((await f.c.call('PATCH', path, { settings: { voice: true } })).status).toBe(200);
    await sync({}, T - 50);
    await sync(wear, T - 90);
    expect(await pulled()).toMatchObject({ settings: { voice: true, wear: {} }, wearAt: T - 50 });
    expect((await f.c.call('PATCH', path, { settings: { wear } })).status).toBe(200);
    expect((await pulled()).settings.wear).toEqual(wear);
  });

  it('免费姿势可直接保存和同步，无需新增购买标记', async () => {
    const {
      c,
      member: { id },
    } = await family();
    const wear = { pose: 'pose-hello' };
    const synced = await c.call('POST', '/api/sync', {
      members: [{ id, wear, wearAt: T }],
    });
    expect(synced.body.members[0]).toMatchObject({ settings: { wear }, wearAt: T, badges: {} });
    const patched = await c.call('PATCH', `/api/members/${id}`, {
      settings: { wear: { pose: 'pose-relaxed' } },
    });
    expect(patched.status).toBe(200);
    expect(patched.body.badges).toEqual({});
  });

  it('只同步白名单勋章，用本成员重算分数扣币并校验珊瑚的两条记录', async () => {
    const f = await family();
    const id = f.member.id;
    const sync = async (badges, records = [], wear) =>
      (await f.c.call('POST', '/api/sync', { records, members: [{ id, badges, wear, wearAt: T }] }))
        .body.members[0];
    const rejected = await sync(
      {
        ['__proto__']: T,
        toString: T,
        'made-up': T,
        'first-lesson': T,
        'own:crown': T,
        'own:unknown': T,
        'coral:1-1': T,
        'coral:0-1': T,
      },
      [],
      { head: 'crown' },
    );
    expect(rejected.badges).toEqual({ 'first-lesson': T });
    expect(rejected.settings.wear).toBeUndefined();

    const lesson = LESSONS.find((l) => l.id === '1-1');
    const prior = scoredRec(id, lesson.text, { unit: 1 }, { score: 50000 }).upload;
    const coral = scoredRec(
      id,
      'fj jf ff jj fj jf',
      { unit: 1 },
      { kind: 'drill', refId: '1-1', coral: true, startedAt: T - 1800000 },
    ).upload;
    const collected = { 'coral:1-1': T };
    expect((await sync(collected, [coral])).badges).not.toHaveProperty('coral:1-1');
    // 珊瑚证据与通关记录可以在同次同步到达；同批购买共用可用余额。
    const accepted = await sync({ ...collected, 'own:straw-hat': T - 1, 'own:scarf': T }, [prior], {
      head: 'straw-hat',
      prop: 'scarf',
    });
    expect(accepted.badges).toEqual({ 'first-lesson': T, 'own:straw-hat': T - 1, ...collected });
    expect(accepted.settings.wear).toBeUndefined();
    expect(
      (await sync({ 'own:straw-hat': T - 2 }, [], { head: 'straw-hat' })).badges,
    ).toHaveProperty('own:straw-hat', T - 2);
    expect((await sync({ 'own:crown': T })).badges).not.toHaveProperty('own:crown');
  });

  it('珊瑚记录完成但首次答对不足四题时不能收集，旧设备时间不能盖过新穿戴', async () => {
    const f = await family();
    const id = f.member.id;
    const lesson = LESSONS.find((l) => l.id === '1-1');
    const pass = scoredRec(id, lesson.text, { unit: 1 }).upload;
    const coral = scoredRec(
      id,
      'fj jf ff jj fj jf',
      { unit: 1 },
      { kind: 'drill', refId: '1-1', coral: true, startedAt: T - 1800000 },
    ).upload;
    for (const i of [0, 3, 6]) {
      coral.obs[i][1] = 1;
      coral.obs[i][3] = ['x'];
    }
    coral.perKey = {};
    coral.firstTryCorrect -= 3;
    coral.accuracy = coral.firstTryCorrect / coral.targetChars;
    const first = (
      await f.c.call('POST', '/api/sync', {
        records: [pass, coral],
        members: [
          {
            id,
            badges: { 'coral:1-1': T, 'own:straw-hat': T },
            wear: { head: 'straw-hat' },
            wearAt: T + 600000,
          },
        ],
      })
    ).body;
    expect(first.accepted).toHaveLength(2);
    expect(first.members[0]).toMatchObject({
      wearAt: T,
      settings: { wear: { head: 'straw-hat' } },
    });
    expect(first.members[0].badges).not.toHaveProperty('coral:1-1');
    const now = T;
    try {
      T += 100;
      const next = (
        await f.c.call('POST', '/api/sync', {
          members: [
            { id, wear: {}, wearAt: T },
            { id, wear: { head: 'straw-hat' }, wearAt: now - 1 },
          ],
        })
      ).body.members.at(-1);
      expect(next).toMatchObject({ wearAt: T, settings: { wear: {} } });
    } finally {
      T = now;
    }
  });
});

describe('试衣间主题', () => {
  /** 用真实按键记录凑够指定预算，上传后服务端还会独立重放计分。 */
  function earn(id, minimum) {
    const records = [];
    for (const lesson of LESSONS.filter((l) => l.kind === 'lesson' && !l.ime)) {
      records.push(
        scoredRec(
          id,
          lesson.text,
          { unit: lesson.unit },
          {
            refId: lesson.id,
            startedAt: T - 7200000 + records.length * 120000,
          },
        ).upload,
      );
      if (coinsFor(records, id) >= minimum) return records;
    }
    throw new Error('测试课程不足');
  }

  it.each([
    [false, 0],
    [false, 1],
    [false, 6000],
    [true, 0],
    [true, 1],
    [true, 6000],
  ])('旧版同次混合确认不拆单（余额足够 %s，套装时间偏移 %i ms）', async (affordable, offset) => {
    const {
      c,
      account,
      member: { id },
    } = await family();
    const second = client();
    await second.call('POST', '/api/auth/login', { account, password: 'password1' });
    const records = earn(id, 270);
    expect(coinsFor(records, id)).toBe(324);
    await c.call('POST', '/api/sync', { records });
    if (!affordable)
      await second.call('POST', '/api/sync', {
        members: [{ id, badges: { 'own:crown': T - 4 } }],
      });
    const at = T - 2;
    const purchase = { 'own:theme-2': at + offset, 'own:straw-hat': at };
    const members = [
      {
        id,
        badges: purchase,
        wear: { head: 'straw-hat' },
        wearAt: at + offset + 2,
        islandStyle: { island: 2 },
        islandStyleAt: at + 3,
      },
    ];
    const expected = affordable ? purchase : { 'own:crown': T - 4 };
    for (let replay = 0; replay < 2; replay++) {
      const { body } = await c.call('POST', '/api/sync', { members });
      expect(body.members[0].badges).toEqual(expected);
      expect(body.members[0].settings.wear ?? {}).toEqual(affordable ? members[0].wear : {});
      expect(body.members[0].islandStyle).toEqual(affordable ? members[0].islandStyle : {});
    }
    const { body } = await c.call('GET', '/api/pull');
    expect(coinsFor(body.records, id, body.members[0].badges)).toBe(affordable ? 54 : 174);
  });

  it.each([false, true])(
    '混合订单整体确认，十次重试仍只结算一笔（余额足够 %s）',
    async (affordable) => {
      const {
        c,
        account,
        member: { id },
      } = await family();
      const second = client();
      await second.call('POST', '/api/auth/login', { account, password: 'password1' });
      const records = earn(id, 270);
      const initial = coinsFor(records, id);
      expect(initial).toBeLessThan(420);
      await c.call('POST', '/api/sync', { records });
      if (!affordable) {
        // 老客户端用原协议买皇冠，占用新版离线确认单的旧余额。
        await second.call('POST', '/api/sync', {
          members: [{ id, badges: { 'own:crown': T - 3 } }],
        });
      }
      const order = {
        id: randomUUID(),
        at: T - 2,
        items: ['theme-2', 'straw-hat'],
        wearAt: T - 2,
        islandStyleAt: T - 2,
      };
      const message = {
        id,
        fittingOrders: [order],
        badges: { 'own:theme-2': T - 2, 'own:straw-hat': T - 2 },
        wear: { head: 'straw-hat' },
        wearAt: T - 2,
        islandStyle: { island: 2 },
        islandStyleAt: T - 2,
      };
      for (let repeat = 0; repeat <= 10; repeat++) {
        const result = await c.call('POST', '/api/sync', { members: [message] });
        expect(result.status).toBe(200);
        expect(result.body.members[0].fittingOrders).toEqual([
          {
            id: order.id,
            status: affordable ? 'accepted' : 'insufficient-balance',
            spent: affordable ? 270 : 0,
          },
        ]);
      }
      const pulled = (await c.call('GET', '/api/pull')).body;
      expect(pulled.members[0].badges).toEqual(
        affordable ? message.badges : { 'own:crown': T - 3 },
      );
      expect(coinsFor(pulled.records, id, pulled.members[0].badges)).toBe(
        initial - (affordable ? 270 : 150),
      );
    },
  );

  it('独立键盘和键帽可混搭，只有实付购买后才同步到家庭档案', async () => {
    const {
      c,
      member: { id },
    } = await family();
    const path = `/api/members/${id}`;
    const wear = { keyboard: 'keyboard-red-cloud', keycap: 'keycap-ink-bamboo' };
    const badges = { 'own:keyboard-red-cloud': T, 'own:keycap-ink-bamboo': T };
    expect((await c.call('PATCH', path, { settings: { wear } })).status).toBe(400);
    const bought = await c.call('POST', '/api/sync', {
      records: earn(id, 240),
      members: [{ id, wear, wearAt: T, badges }],
    });
    expect(bought.body.members[0]).toMatchObject({ settings: { wear }, badges });
    const synced = (await c.call('GET', '/api/pull')).body.members[0];
    expect(synced).toMatchObject({ settings: { wear }, badges });
  });

  it('个性键帽逐键购买，重传不扣钱，无授权或过期穿戴不能覆盖已保存键位', async () => {
    const {
      c,
      member: { id },
    } = await family();
    const design = 'pixel-heart';
    const keyF = 'own:key-art:KeyF:pixel-heart';
    const keyJ = 'own:key-art:KeyJ:pixel-heart';
    const records = earn(id, 100);
    const sync = async (individualKeycaps, badges = {}, incoming = []) =>
      (
        await c.call('POST', '/api/sync', {
          records: incoming,
          members: [{ id, individualKeycaps, badges }],
        })
      ).body.members[0];
    const f = { design, at: T - 100 };
    const j = { design, at: T - 80 };
    expect(await sync({ KeyF: f }, { [keyF]: T - 100 })).toMatchObject({
      settings: { individualKeycaps: {} },
      badges: {},
    });
    expect(await sync({ KeyF: f, KeyJ: j }, { [keyF]: T - 100 }, records)).toMatchObject({
      settings: { individualKeycaps: { KeyF: f } },
      badges: { [keyF]: T - 100 },
    });
    const both = await sync({ KeyF: f, KeyJ: j }, { [keyF]: T - 100, [keyJ]: T - 80 }, records);
    expect(both.settings.individualKeycaps).toEqual({ KeyF: f, KeyJ: j });
    expect(Object.keys(both.badges)).toEqual([keyF, keyJ]);
    expect(coinsFor(records, id, both.badges)).toBe(coinsFor(records, id) - 100);

    const removeF = { design: null, at: T - 50 };
    await sync({ KeyF: removeF });
    const stale = await sync(
      { KeyF: f, Escape: j, KeyC: j },
      {
        'own:key-art:Escape:pixel-heart': T - 30,
        'own:key-art:KeyC:unknown': T - 30,
      },
    );
    expect(stale.settings.individualKeycaps).toEqual({ KeyF: removeF, KeyJ: j });
    expect(stale.badges).toEqual(both.badges);
    const pulled = (await c.call('GET', '/api/pull')).body.members[0];
    expect(pulled.settings.individualKeycaps).toEqual(stale.settings.individualKeycaps);
  });

  it.each([
    ['flame-phoenix', 'clockwork'],
    ['whale-mail', 'kite-breeze'],
    ['dandelion-hedgehog', 'honeycomb-glow'],
    ['paperboat-crab', 'moon-chart'],
    ['stardust-puppy', 'berry-fireflies'],
    ['peach-cloud-bee', 'honeycomb-glow'],
    ['mint-seahorse', 'moon-chart'],
    ['berry-butterfly', 'kite-breeze'],
  ])('动态外观 %s / %s 可免 PIN 保存和从另一设备读取', async (avatar, avatarFrame) => {
    const f = await family();
    const child = client();
    await child.call('POST', '/api/auth/login', { account: f.account, password: 'password1' });
    const patch = {
      avatar,
      avatarFrame,
      nicknameColor: 'tidal-jade',
    };
    const saved = await child.call('PATCH', `/api/members/${f.member.id}/appearance`, patch);
    expect(saved.status).toBe(200);
    const pulled = (await f.c.call('GET', '/api/pull')).body.members[0];
    expect(pulled).toMatchObject({
      avatar: patch.avatar,
      settings: { avatarFrame: patch.avatarFrame, nicknameColor: patch.nicknameColor },
    });
  });

  it('鱼、鸟、风景和浅色昵称均通过家庭外观白名单', async () => {
    const f = await family();
    const child = client();
    await child.call('POST', '/api/auth/login', { account: f.account, password: 'password1' });
    const path = `/api/members/${f.member.id}/appearance`;
    const avatars = [
      'silk-betta',
      'gold-koi',
      'bubble-puffer',
      'silver-flyfish',
      'teal-kingfisher',
      'rosy-robin',
      'sun-crown-hoopoe',
      'lime-parrot',
      'reef-clownfish',
      'blue-lanternfish',
      'kelp-ribbon-eel',
      'paperwing-swallow',
      'orange-hummingbird',
      'indigo-tit',
      'mist-pine-island',
      'sunset-sail-cove',
      'moonlit-snow-ridge',
      'blossom-stone-bridge',
      'rainy-lighthouse',
      'aurora-ice-lake',
      'golden-wind-hill',
      'starlit-dunes',
      'moss-waterfall',
      'coral-sea-window',
    ];
    const tones = ['peach-sorbet', 'mint-soda', 'lavender-candy', 'lemon-sun', 'sky-jelly'];
    for (const [index, avatar] of avatars.entries()) {
      const nicknameColor = tones[index % tones.length];
      const saved = await child.call('PATCH', path, { avatar, nicknameColor });
      expect(saved.status).toBe(200);
      expect(saved.body).toMatchObject({ avatar, settings: { nicknameColor } });
    }
    const pulled = (await f.c.call('GET', '/api/pull')).body.members[0];
    expect(pulled).toMatchObject({
      avatar: avatars.at(-1),
      settings: { nicknameColor: tones[(avatars.length - 1) % tones.length] },
    });
  });

  it('下架头像不能重新设置，仍允许编辑已经使用它的旧档案', async () => {
    const f = await family();
    const path = `/api/members/${f.member.id}`;
    const retired = ['moonshadow-crow', 'trinket-crow', 'redberry-crow', 'frostwing-crow'];
    for (const avatar of retired) {
      expect((await f.c.call('PATCH', path + '/appearance', { avatar })).status).toBe(400);
      expect((await f.c.call('PATCH', path, { avatar })).status).toBe(400);
      expect((await f.c.call('POST', '/api/members', { avatar })).status).toBe(400);
    }
    db.prepare('UPDATE members SET avatar=? WHERE id=?').run(retired[0], f.member.id);
    const edited = await f.c.call('PATCH', path + '/appearance', { nickname: '新的名字' });
    expect(edited.status).toBe(200);
    expect(edited.body).toMatchObject({ avatar: retired[0], name: '新的名字' });
  });

  it('同步五枚已获徽章，并拒绝第六枚与未拥有的徽章', async () => {
    const {
      c,
      member: { id },
    } = await family();
    const earned = [
      'first-lesson',
      'first-3star',
      'stars-30',
      'stars-100',
      'quiz-3star',
      'comeback',
    ];
    db.prepare('UPDATE members SET badges_json=? WHERE id=?').run(
      JSON.stringify(Object.fromEntries(earned.map((key) => [key, T - 1000]))),
      id,
    );
    const sync = (showcase, showcaseAt) =>
      c.call('POST', '/api/sync', { members: [{ id, showcase, showcaseAt }] });
    const selected = earned.slice(0, 5);
    const accepted = await sync(selected, T - 30);
    expect(accepted.body.members[0].showcase).toEqual(selected);
    const tooMany = await sync(earned, T - 20);
    expect(tooMany.body.members[0].showcase).toEqual(selected);
    const notOwned = await sync(['streak-7'], T - 10);
    expect(notOwned.body.members[0].showcase).toEqual(selected);
    expect((await c.call('GET', '/api/pull')).body.members[0].showcase).toEqual(selected);
  });

  it('背景特效和音效独立购买和换装，服务端拒绝无购买记录的装备', async () => {
    const {
      c,
      member: { id },
    } = await family();
    const wear = { effect: 'effect-petals', sound: 'sound-wood' };
    const badges = { 'own:effect-petals': T, 'own:sound-wood': T };
    const sync = (member, records = []) =>
      c.call('POST', '/api/sync', { records, members: [{ id, ...member }] });
    const denied = await sync({ wear, wearAt: T });
    expect(denied.body.members[0].settings.wear).toBeUndefined();
    const bought = await sync({ wear, wearAt: T, badges }, earn(id, 200));
    expect(bought.body.members[0]).toMatchObject({ settings: { wear }, badges });
    const free = { sound: 'sound-original' };
    const changed = await c.call('PATCH', `/api/members/${id}`, { settings: { wear: free } });
    expect(changed.status).toBe(200);
    expect(changed.body).toMatchObject({ settings: { wear: free }, badges });
    const reapplied = await c.call('PATCH', `/api/members/${id}`, { settings: { wear } });
    expect(reapplied.status).toBe(200);
    expect(reapplied.body).toMatchObject({ settings: { wear }, badges });
  });

  it('首次拒购回执明确还原默认值，其他孩子的余额和家长设置不能解锁主题', async () => {
    const { c, member } = await family();
    const { id } = (await c.call('POST', '/api/members', { avatar: 'cat' })).body;
    const path = '/api/members/' + id;
    const islandStyle = { island: 2 };
    const badges = { 'own:theme-2': T, 'own:theme-0': T, 'own:theme-12': T };
    const ack = await c.call('POST', '/api/sync', {
      records: earn(member.id, 280),
      members: [{ id, islandStyle, islandStyleAt: T, badges, coins: 9999 }],
    });
    expect(ack.body.members[0].islandStyle).toEqual({});
    expect(ack.body.members[0].islandStyleAt).toBe(0);
    expect(ack.body.members[0].badges).toEqual({});
    for (const settings of [{ islandStyle }, { badges }, { wear: { head: 'theme-2' } }])
      expect((await c.call('PATCH', path, { settings })).status).toBe(400);
    const stored = (await c.call('GET', '/api/pull')).body.members.find((m) => m.id === id);
    expect(stored).not.toHaveProperty('islandStyle');
    expect(stored.badges).toEqual({});
  });

  it('同次混搭整单拒购，单套解锁三个部位，跨设备和重试共用一次扣费', async () => {
    const {
      c,
      member: { id },
      account,
    } = await family();
    const other = client();
    await other.call('POST', '/api/auth/login', { account, password: 'password1' });
    const records = earn(id, 280);
    const total = coinsFor(records, id);
    expect(total).toBeLessThan(390);
    const sync = async (device, islandStyle, at, badges, rows = []) =>
      (
        await device.call('POST', '/api/sync', {
          records: rows,
          members: [{ id, islandStyle, islandStyleAt: at, badges }],
        })
      ).body.members[0];
    const mixed = await sync(
      c,
      { keyboard: 2, mascot: 3 },
      T - 4,
      {
        'own:theme-2': T - 4,
        'own:theme-3': T - 4,
      },
      records,
    );
    expect(mixed.badges).toEqual({});
    expect(mixed).toMatchObject({ islandStyle: {}, islandStyleAt: 0 });
    // 有余额也必须确认购买，不能只上传穿戴偏好。
    expect((await sync(c, { island: 2 }, T - 3)).islandStyleAt).toBe(0);
    const style = { keyboard: 2, mascot: 2, island: 2, difficulty: 1 };
    const badges = { 'own:theme-2': T - 2 };
    const bought = await sync(c, style, T - 2, badges);
    expect(bought).toMatchObject({ badges, islandStyle: style, islandStyleAt: T - 2 });
    expect(await sync(c, style, T - 2, badges)).toEqual(bought);
    // 另一台设备还以为有足够余额，服务端须保留先到的订单。
    expect(await sync(other, { keyboard: 3 }, T - 1, { 'own:theme-3': T - 1 })).toEqual(bought);
    expect(await sync(other, style, T - 2, { 'own:crown': T })).toEqual(bought);
    const pulled = (await c.call('GET', '/api/pull')).body;
    expect(pulled.members[0].badges).toEqual(badges);
    expect(coinsFor(pulled.records, id, badges)).toBe(total - 240);
  });

  it('家庭同步校验套装拆件的归属，拒绝无凭证穿戴，不重复收取套装单件费用', async () => {
    const {
      c,
      member: { id },
    } = await family();
    const wear = { head: 'orchard-cap', neck: 'captain-neckerchief' };
    const path = `/api/members/${id}`;
    expect((await c.call('PATCH', path, { settings: { wear } })).status).toBe(400);
    const records = earn(id, 335);
    const badges = { 'own:theme-2': T - 2 };
    const synced = await c.call('POST', '/api/sync', {
      records,
      members: [{ id, wear, wearAt: T, badges: { ...badges, 'own:orchard-cap': T - 1 } }],
    });
    expect(synced.body.members[0]).toMatchObject({ settings: { wear }, wearAt: T });
    expect(synced.body.members[0].badges).toEqual(badges);
    expect(
      (await c.call('PATCH', path, { settings: { wear: { neck: 'orchard-leaf-bow' } } })).status,
    ).toBe(200);
  });

  it('离线先买衣橱商品会占用主题预算，后续订单按时间依次结算', async () => {
    const {
      c,
      member: { id },
    } = await family();
    const records = earn(id, 520);
    expect(coinsFor(records, id)).toBeLessThan(670);
    const badges = { 'own:crown': T - 3, 'own:theme-2': T - 2 };
    const result = await c.call('POST', '/api/sync', {
      records,
      members: [
        {
          id,
          islandStyle: { keyboard: 2, island: 3 },
          islandStyleAt: T,
          badges: { 'own:theme-3': T, ...badges },
        },
      ],
    });
    expect(result.body.dropped).toEqual([]);
    expect(result.body.members[0].badges).toEqual(badges);
    expect(result.body.members[0]).toMatchObject({ islandStyle: {}, islandStyleAt: 0 });
  });

  it.each([false, true])('混搭整单解锁，已购主题不重复计费（预购一套 %s）', async (owned) => {
    const {
      c,
      member: { id },
    } = await family();
    const order = { 'own:theme-2': T, 'own:theme-3': T };
    const records = earn(id, 520);
    const mixed = await c.call('POST', '/api/sync', {
      records,
      members: [
        ...(owned ? [{ id, badges: { 'own:theme-2': T } }] : []),
        { id, badges: order, islandStyle: { keyboard: 2, mascot: 3 }, islandStyleAt: T },
      ],
    });
    expect(mixed.body.members.at(-1)).toMatchObject({
      badges: order,
      islandStyle: { keyboard: 2, mascot: 3 },
    });
    const pulled = (await c.call('GET', '/api/pull')).body;
    expect(coinsFor(pulled.records, id, pulled.members[0].badges)).toBe(
      coinsFor(records, id) - 520,
    );
  });

  it('旧档案只保留原部位，改难度不收费，换掉后不能凭旧记录重新穿戴', async () => {
    const {
      c,
      member: { id, settings },
    } = await family();
    const legacy = { keyboard: 11, island: 6, difficulty: 1 };
    db.prepare('UPDATE members SET settings_json=? WHERE id=?').run(
      JSON.stringify({ ...settings, islandStyle: legacy, islandStyleAt: T - 10 }),
      id,
    );
    const sync = async (islandStyle, islandStyleAt) =>
      (await c.call('POST', '/api/sync', { members: [{ id, islandStyle, islandStyleAt }] })).body
        .members[0];
    const changed = { ...legacy, difficulty: 0, sound: 3 };
    const saved = await sync(changed, T - 5);
    expect(saved).toMatchObject({ islandStyle: changed, islandStyleAt: T - 5 });
    expect(saved.badges).toEqual({});
    expect(await sync(legacy, T - 6)).toEqual(saved);
    expect(await sync({ ...changed, mascot: 11 }, T - 4)).toEqual(saved);
    const free = await sync({ keyboard: 1, island: 0, difficulty: 1 }, T - 2);
    expect(free.islandStyleAt).toBe(T - 2);
    expect(await sync(legacy, T - 1)).toEqual(free);
    expect(await sync({}, T)).toMatchObject({ islandStyle: {}, islandStyleAt: T });
  });
});

describe('家长交还和删除前核对', () => {
  it('锁定只撤销本次登录，另一设备不受影响，密码仍可重设 PIN', async () => {
    const f = await family();
    const other = client();
    await other.call('POST', '/api/auth/login', { account: f.account, password: 'password1' });
    await other.call('POST', '/api/pin/verify', { pin: '1234' });
    const path = '/api/members/' + f.member.id + '/archive';
    expect((await f.c.call('POST', '/api/pin/lock', {})).status).toBe(204);
    expect((await f.c.call('GET', '/api/me')).body.pinUntil).toBe(0);
    expect((await f.c.call('GET', path)).status).toBe(403);
    expect((await other.call('GET', path)).status).toBe(200);
    expect((await f.c.call('PUT', '/api/pin', { password: 'password1', pin: '5678' })).status).toBe(
      200,
    );
    expect((await other.call('GET', path)).status).toBe(403);
  });
  it.each(['verify', 'reset'])(
    '验证散列期间交还，迟到的 %s 不会恢复权限或改掉 PIN',
    async (mode) => {
      const f = await family();
      const prepare = db.prepare.bind(db);
      const prior = prepare('SELECT pin_hash FROM families WHERE id=?').get(f.id);
      let locked = false;
      const spy = vi.spyOn(db, 'prepare').mockImplementation((sql) => {
        if (!locked && sql.startsWith('UPDATE logins SET expires_at')) {
          locked = true;
          // 在读出会话之后、异步校验完成之前重现另一次锁定写入。
          queueMicrotask(() =>
            prepare('UPDATE logins SET pin_epoch=pin_epoch+1,pin_until=0 WHERE family_id=?').run(
              f.id,
            ),
          );
        }
        return prepare(sql);
      });
      try {
        const response =
          mode === 'verify'
            ? await f.c.call('POST', '/api/pin/verify', { pin: '1234' })
            : await f.c.call('PUT', '/api/pin', { pin: '5678', password: 'password1' });
        expect(locked).toBe(true);
        expect(response.status).toBe(403);
        expect((await f.c.call('GET', '/api/me')).body.pinUntil).toBe(0);
        expect(prepare('SELECT pin_hash FROM families WHERE id=?').get(f.id)).toEqual(prior);
      } finally {
        spy.mockRestore();
      }
    },
  );
  it('文件包含单个成员的进度、练习与作品。下载后更新会阻止旧版本删除', async () => {
    const f = await family();
    const second = await f.c.call('POST', '/api/members', { avatar: 'cat', nickname: '小林' });
    const id = f.member.id;
    const path = '/api/members/' + id;
    const other = await family();
    expect((await other.c.call('GET', path + '/archive')).status).toBe(404);
    const record = rec(id);
    await f.c.call('POST', '/api/sync', { records: [record, rec(second.body.id)] });
    const put = db.prepare(
      'INSERT INTO family_items (id,family_id,member_id,type,json,ver,created_at,updated_at,deleted) VALUES(?,?,?,?,?,?,?,?,?)',
    );
    for (const mid of [id, second.body.id])
      put.run(randomUUID(), f.id, mid, 'note', '{"text":"测试"}', 1, T, T, 0);
    const archive = (await f.c.call('GET', path + '/archive')).body;
    expect(archive.data.profile.id).toBe(id);
    expect(archive.data.sessions).toMatchObject([{ memberId: id, clientId: record.clientId }]);
    expect(archive.data.familyItems).toMatchObject([{ memberId: id, json: { text: '测试' } }]);
    expect(archive.data.progress).toMatchObject([{ profileId: id, lessonId: '1-1' }]);
    expect(archive.data.keyStats.length).toBeGreaterThan(0);
    await f.c.call('PATCH', path, { nickname: '新名字' });
    expect((await f.c.call('DELETE', path, { archiveRevision: archive.revision })).status).toBe(
      409,
    );
    const fresh = (await f.c.call('GET', path + '/archive')).body;
    expect(fresh.data.profile.name).toBe('新名字');
    T += 200;
    expect((await f.c.call('DELETE', path, { archiveRevision: fresh.revision })).status).toBe(204);
    expect((await f.c.call('GET', path + '/archive')).status).toBe(404);
    expect((await f.c.call('GET', '/api/pull')).body.deleted).toContain(id);
    expect((await f.c.call('POST', '/api/sync', { records: [record] })).body.gone).toContain(id);
  });
});

describe('删除', () => {
  it('删除核对先到时撤销本次档案凭据，迟到删除不能执行', async () => {
    const f = await family();
    const path = '/api/members/' + f.member.id;
    const first = await f.c.call('GET', path + '/archive?deletion=1');
    const { deletionId, revision } = first.body;
    expect(deletionId).toMatch(/^[\da-f-]{36}$/);
    const stranger = await family();
    const foreign = await stranger.c.call('POST', path + '/deletion-check', { deletionId });
    const unknown = await stranger.c.call(
      'POST',
      '/api/members/missing-after-restore/deletion-check',
      { deletionId },
    );
    expect(foreign).toMatchObject({ status: 200, body: { deletionId, state: 'absent' } });
    expect(foreign.body).toEqual(unknown.body);
    const sameFamily = client();
    await sameFamily.call('POST', '/api/auth/login', { account: f.account, password: 'password1' });
    const checked = await sameFamily.call('POST', path + '/deletion-check', { deletionId });
    expect(checked.body).toEqual({ deletionId, state: 'cancelled' });
    expect(
      (await f.c.call('DELETE', path + '/confirmed', { archiveRevision: revision, deletionId }))
        .body.error,
    ).toBe('deletion cancelled');
    expect((await f.c.call('GET', '/api/pull')).body.members[0].id).toEqual(f.member.id);
    const issued = (await f.c.call('GET', path + '/archive?deletion=1')).body;
    expect(issued.deletionId).not.toBe(deletionId);
    expect(
      (
        await f.c.call('DELETE', path + '/confirmed', {
          archiveRevision: issued.revision,
          deletionId: issued.deletionId,
        })
      ).status,
    ).toBe(204);
    expect(
      (await sameFamily.call('POST', path + '/deletion-check', { deletionId: issued.deletionId }))
        .body.state,
    ).toBe('removed');
  });

  it('异机日志等待超时后保持单笔删除，其余家庭仍能同步', async () => {
    const isolated = openDb(':memory:');
    const waiting = Promise.withResolvers();
    const entered = Promise.withResolvers();
    const writer = vi.fn((entry) => {
      entered.resolve(entry);
      return waiting.promise;
    });
    try {
      await initAdmin(
        isolated,
        { ADMIN_USER: 'root', ADMIN_INITIAL_PASSWORD: 'initial-pass-1' },
        () => {},
      );
      const send = inProcess(
        createApp({
          db: isolated,
          now: () => T,
          writeDeletion: writer,
          deletionResponseMs: 20,
          log: () => {},
        }),
      );
      const a = await family('首个家庭', send);
      const b = await family('另一个家庭', send);
      const adm = client(send);
      await adm.call('POST', '/api/admin/login', { user: 'root', password: 'initial-pass-1' });
      expect(
        (
          await adm.call('POST', '/api/admin/password', {
            old: 'initial-pass-1',
            new: 'better-pass-22',
          })
        ).status,
      ).toBe(204);
      const path = '/api/members/' + a.member.id;
      const confirmation = (await a.c.call('GET', path + '/archive?deletion=1')).body;
      const deleting = a.c.call('DELETE', path, {
        archiveRevision: confirmation.revision,
        deletionId: confirmation.deletionId,
      });
      expect(await entered.promise).toMatchObject({ t: 'member', memberId: a.member.id });
      expect((await deleting).body.error).toBe('deletion pending');
      expect((await a.c.call('PATCH', path, { nickname: '过期改名' })).body.error).toBe(
        'deletion pending',
      );
      expect((await a.c.call('GET', '/api/pull')).body.error).toBe('deletion pending');
      expect(
        (await a.c.call('POST', path + '/deletion-check', { deletionId: confirmation.deletionId }))
          .body.state,
      ).toBe('pending');
      expect(
        (
          await adm.call('POST', '/api/admin/families/' + a.id + '/reset-password', {
            reason: 'test',
          })
        ).body.error,
      ).toBe('deletion pending');
      expect(
        (await b.c.call('POST', '/api/sync', { records: [rec(b.member.id)] })).body.accepted,
      ).toHaveLength(1);
      expect((await b.c.call('DELETE', '/api/members/' + b.member.id, {})).body.error).toBe(
        'deletion busy',
      );
      expect((await a.c.call('POST', '/api/pin/lock', {})).status).toBe(204);
      expect((await a.c.call('DELETE', path, {})).body.error).toBe('deletion pending');
      expect(writer).toHaveBeenCalledOnce();
      waiting.resolve();
      await expect
        .poll(async () => (await a.c.call('GET', '/api/pull')).body.deleted)
        .toContain(a.member.id);
      expect(
        (await a.c.call('POST', path + '/deletion-check', { deletionId: confirmation.deletionId }))
          .body.state,
      ).toBe('removed');
      expect(
        (await a.c.call('PATCH', '/api/members/' + a.member.id + '/avatar', { avatar: 'cat' }))
          .status,
      ).toBe(404);
      expect((await adm.call('GET', '/api/admin/families/' + a.id)).body.members).toEqual([]);
    } finally {
      waiting.resolve();
      isolated.close();
    }
  });

  it('删除日志工作线程不确定失败时明确待确认且不重复写入', async () => {
    const isolated = openDb(':memory:');
    const writer = vi.fn(async () => {
      throw Object.assign(new Error('工作线程提前退出'), { deletionMayHaveStarted: true });
    });
    try {
      const send = inProcess(
        createApp({ db: isolated, now: () => T, writeDeletion: writer, log: () => {} }),
      );
      const a = await family('受影响家庭', send);
      const b = await family('仍可用家庭', send);
      const deletion = '/api/members/' + a.member.id;
      expect((await a.c.call('DELETE', deletion, {})).body.error).toBe('deletion pending');
      expect((await a.c.call('DELETE', deletion, {})).body.error).toBe('deletion pending');
      expect(writer).toHaveBeenCalledOnce();
      expect((await b.c.call('GET', '/api/pull')).status).toBe(200);
      expect((await b.c.call('DELETE', '/api/members/' + b.member.id, {})).body.error).toBe(
        'deletion journal unavailable',
      );
      expect((await b.c.call('GET', '/api/health')).body.deletionJournal).toBe('needs-recovery');
      expect(isolated.prepare('SELECT id FROM members WHERE id=?').get(a.member.id)).toBeDefined();
    } finally {
      isolated.close();
    }
  });

  it('发起删除后关闭连接，确认的墓碑仍完成数据库事务', async () => {
    const isolated = openDb(':memory:');
    const pending = Promise.withResolvers();
    const arrived = Promise.withResolvers();
    try {
      const send = inProcess(
        createApp({
          db: isolated,
          now: () => T,
          log: () => {},
          writeDeletion: () => pending.promise,
        }),
        (req, res) => {
          if (req.method === 'DELETE') arrived.resolve(res);
        },
      );
      const f = await family('关闭连接前已确认', send);
      const path = '/api/members/' + f.member.id;
      const request = f.c.call('DELETE', path, {});
      const response = await arrived.promise;
      await expect
        .poll(async () => (await f.c.call('GET', '/api/pull')).body.error)
        .toBe('deletion pending');
      response.destroyed = true;
      response.emit('close');
      pending.resolve();
      await request;
      expect((await f.c.call('GET', '/api/pull')).body.deleted).toEqual([f.member.id]);
    } finally {
      pending.resolve();
      isolated.close();
    }
  });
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
    expect((await c.call('GET', '/api/me', undefined, { 'x-family-id': f.id })).body).toMatchObject(
      { family: { id: f.id }, mustChangePassword: true },
    );
    expect(
      (
        await c.call(
          'POST',
          '/api/auth/password',
          { old: temp, new: 'mine-again1' },
          { 'x-family-id': f.id },
        )
      ).status,
    ).toBe(200);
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
      startedAt: T - 1800000,
      targetChars: 2,
      firstTryCorrect: 2,
      accuracy: 1,
      durationMs: (2 * 60000) / 321,
      cpm: 321,
      wpm: 64.2,
      obs: [],
    });
    expect((await upload([legacy])).body.accepted).toHaveLength(1);
    const dashboardUrl = '/api/admin/dashboard?from=2026-11-01&to=2026-11-30';
    const before = (await adm.call('GET', dashboardUrl)).body;
    expect((await upload([chinese])).body.accepted).toHaveLength(1);
    const lesson = LESSONS.find(({ id }) => id === '10-1');
    const words = buildCoral(lesson, []).ime.map((word) => word.hanzi);
    const coral = scoredRec(
      f.member.id,
      words.join(''),
      {
        unit: lesson.unit,
        ime: words.map((word) => word.length),
      },
      { kind: 'drill', refId: '10-1', coral: true, startedAt: T - 900000 },
    ).upload;
    expect((await upload([coral])).body.accepted).toEqual([
      { memberId: f.member.id, clientId: coral.clientId, ver: coral.ver },
    ]);
    expect(
      (await upload([rec(f.member.id, { kind: 'drill', refId: 'ime:1-1' })])).body.dropped[0]
        .reason,
    ).toBe('bad refId');
    const after = (await adm.call('GET', dashboardUrl)).body;
    expect(after.cards.wpm.value).toBe(before.cards.wpm.value);
    expect(after.cards.practice.n).toBe(before.cards.practice.n + 2);
    expect(after.charts.learning.at(-1).wpm).toBe(before.charts.learning.at(-1).wpm);
    const list = (await adm.call('GET', '/api/admin/records?member=' + f.member.id)).body;
    expect(list.sum.wpm).toBeCloseTo(legacy.wpm);
    expect(list.rows.find((r) => r.refId === 'ime:10-1')).toMatchObject({
      suspicious: false,
    });
    expect(list.rows.find((r) => r.refId === 'ime:10-1').cpm).toBeCloseTo(321);
    expect(list.rows.find((r) => r.clientId === coral.clientId)).toMatchObject({
      refId: '10-1',
      coral: true,
      suspicious: false,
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

  it('概览复用同一快照，跨会话、改日期、过期和等值更新都拒绝下钻', async () => {
    const adm = client();
    if (
      (await adm.call('POST', '/api/admin/login', { user: 'root', password: 'better-pass-22' }))
        .status !== 200
    ) {
      // 单独运行此用例时，先完成本套件首登设置。
      expect(
        (await adm.call('POST', '/api/admin/login', { user: 'root', password: 'initial-pass-1' }))
          .status,
      ).toBe(200);
      expect(
        (
          await adm.call('POST', '/api/admin/password', {
            old: 'initial-pass-1',
            new: 'better-pass-22',
          })
        ).status,
      ).toBe(204);
    }
    const { member } = await family();
    const range = 'from=2026-11-01&to=2026-11-30';
    const overview = () => adm.call('GET', '/api/admin/dashboard?' + range);
    const { body: first } = await overview();
    const drill = (snapshot, filters = range) =>
      `/api/admin/drill?${filters}&metric=members&snapshot=${snapshot}`;
    const originalTime = T;
    try {
      expect(first.snapshot).toEqual(expect.any(String));
      for (let i = 0; i < 10; i++) {
        T += 111;
        expect((await overview()).body).toEqual(first);
      }
      const query = drill(first.snapshot);
      const same = await adm.call('GET', query);
      expect(same.status).toBe(200);
      expect(same.body).toMatchObject({ revision: first.revision, asOf: first.asOf });
      expect((await adm.call('GET', query)).body.rows).toEqual(same.body.rows);
      const other = client();
      expect(
        (await other.call('POST', '/api/admin/login', { user: 'root', password: 'better-pass-22' }))
          .status,
      ).toBe(200);
      expect(await other.call('GET', query)).toMatchObject({
        status: 409,
        body: { error: 'dashboard snapshot expired' },
      });
      expect(
        (await adm.call('GET', drill(first.snapshot, 'from=2026-11-02&to=2026-11-30'))).status,
      ).toBe(409);
      db.prepare('UPDATE members SET nickname=? WHERE id=?').run('等值更新', member.id);
      const stale = await adm.call('GET', query);
      expect(stale).toMatchObject({ status: 409, body: { error: 'dashboard snapshot expired' } });
      expect(stale.body.rows).toBeUndefined();
      const { body: changed } = await overview();
      expect(changed.cards.members.value).toBe(first.cards.members.value);
      expect(changed.revision).not.toBe(first.revision);
      const next = drill(changed.snapshot);
      expect((await adm.call('GET', next)).status).toBe(200);
      expect((await adm.call('GET', `${next}&page=2`)).body).toMatchObject({
        revision: changed.revision,
        asOf: changed.asOf,
      });
      T += 60001;
      expect((await adm.call('GET', next)).status).toBe(409);
    } finally {
      T = originalTime;
    }
  });
});

// 只为接口用例构造已通关进度，证据重放仍走实际 /api/sync。
function clearLesson(memberId, lessonId, firstPassedAt = T - 4 * 3600000) {
  db.prepare(
    'INSERT INTO progress (member_id,lesson_id,data_json,updated_at) VALUES (?,?,?,?)',
  ).run(memberId, lessonId, JSON.stringify({ ...emptyProgress(), stars: 1, firstPassedAt }), T);
}

it('活动上传按版本和已学键重放，贝壳币与字母贝壳收藏只能由有效记录产生', async () => {
  const { c, member } = await family();
  const params = ['d', 's'];
  const task = buildShells(85, params, params);
  const data = rec(member.id, {
    kind: 'activity',
    refId: 'shells',
    activityVer: 1,
    seed: 85,
    params,
    payload: task.targets.map((key, i) => [200 * i, key]),
    durationMs: 4000,
    score: 99999,
  });
  const locked = await c.call('POST', '/api/sync', { records: [data] });
  expect(locked.body.dropped[0].reason).toBe('activity locked');
  clearLesson(member.id, '1-3');
  const result = await c.call('POST', '/api/sync', {
    records: [
      { ...data, clientId: randomUUID(), activityVer: 999 },
      { ...data, clientId: randomUUID(), params: ['d', 'z'] },
      { ...data, clientId: randomUUID(), payload: [[4001, 's']] },
      data,
    ],
    members: [
      {
        id: member.id,
        badges: {
          'shell:z': T,
          'fish:forged': T,
          'free:badge': T,
          'own:straw-hat': T,
        },
      },
    ],
  });
  expect(result.status).toBe(200);
  expect(result.body.dropped).toHaveLength(3);
  expect(result.body.accepted).toHaveLength(1);
  const pull = (await c.call('GET', '/api/pull?since=0')).body;
  expect(pull.records).toMatchObject([
    {
      kind: 'activity',
      refId: 'shells',
      score: 200,
      targetChars: 20,
      activityPassed: true,
      activity: { activityVer: 1, seed: 85, params, payload: data.payload },
    },
  ]);
  expect(Object.keys(pull.members[0].badges).sort()).toEqual([
    'island-shell-postman',
    'shell:d',
    'shell:s',
  ]);
  expect(coinsFor(pull.records, member.id)).toBe(10);
  const retry = await c.call('POST', '/api/sync', { records: [{ ...data, ver: 2, payload: [] }] });
  expect(retry.body.accepted).toMatchObject([{ clientId: data.clientId, ver: 2 }]);
  expect((await c.call('GET', `/api/pull?since=${pull.cursor}`)).body.records).toEqual([]);
});

it('家庭共享数据支持 PIN、权限隔离、类型配额、版本冲突和增量墓碑', async () => {
  const owner = await family();
  const outside = await family();
  const kid = client();
  await kid.call('POST', '/api/auth/login', { account: owner.account, password: 'password1' });
  const put = (device, item) => device.call('POST', '/api/sync', { familyItems: [item] });
  const base = {
    id: randomUUID(),
    familyId: owner.id,
    memberId: owner.member.id,
    type: 'pack',
    ver: 1,
    deleted: false,
    json: { title: '词语', cards: ['海岛', '小八', '鲸鱼', '贝壳'] },
  };
  expect((await put(kid, base)).body.familyItems[0].reason).toBe('pin required');
  expect((await put(owner.c, { ...base, type: 'unregistered' })).body.familyItems[0].reason).toBe(
    'unknown family item type',
  );
  expect(
    (await put(owner.c, { ...base, json: { ...base.json, cards: ['海'.repeat(4000)] } })).body
      .familyItems[0].reason,
  ).toBe('bad family item content');
  const initial = (await kid.call('GET', '/api/pull?since=0')).body.cursor;
  expect((await put(owner.c, base)).body.familyItems[0].item).toMatchObject(base);
  expect(
    (await put(outside.c, { ...base, familyId: outside.id, memberId: outside.member.id })).body
      .familyItems[0].reason,
  ).toBe('family item owner mismatch');
  expect((await outside.c.call('GET', '/api/pull?since=0')).body.familyItems).toEqual([]);
  const first = (await kid.call('GET', `/api/pull?since=${initial}`)).body;
  expect(first.familyItems).toMatchObject([base]);
  expect(
    (await put(owner.c, { ...base, json: { ...base.json, title: '重试' } })).body.familyItems[0]
      .item.json,
  ).toEqual(base.json);
  const creations = Array.from({ length: 25 }, () => ({
    ...base,
    id: randomUUID(),
  }));
  const many = await owner.c.call('POST', '/api/sync', { familyItems: creations });
  expect(many.body.familyItems.filter((ack) => ack.reason === 'family item limit')).toHaveLength(2);
  expect(
    (await put(owner.c, { ...base, ver: 2, deleted: true })).body.familyItems[0].item.deleted,
  ).toBe(true);
  expect((await put(owner.c, { ...base, ver: 3 })).body.familyItems[0].item.deleted).toBe(true);
  const delta = (await kid.call('GET', `/api/pull?since=${first.cursor}`)).body;
  expect(delta.familyItems).toContainEqual(
    expect.objectContaining({ id: base.id, ver: 2, deleted: true, json: null }),
  );
  expect((await kid.call('GET', `/api/pull?since=${delta.cursor}`)).body.familyItems).toEqual([]);
  const creation = { ...base, id: randomUUID(), type: 'creation', json: { text: '海岛故事' } };
  expect((await put(kid, creation)).body.familyItems[0].item).toMatchObject(creation);
  const sibling = (await owner.c.call('POST', '/api/members', { avatar: 'cat' })).body;
  expect(
    (await put(kid, { ...creation, memberId: sibling.id, ver: 2 })).body.familyItems[0].reason,
  ).toBe('family item owner mismatch');
});

it('创作每日硬上限、统一发币和家庭成员心愿随同步生效', async () => {
  const activity = {
    id: 'test-paper',
    version: 1,
    unlock: () => true,
    scoring: 'creative',
    ranked: false,
    validateCreation: (data) =>
      typeof data === 'string' && data.length >= 4
        ? { score: 0, chars: data.length, passed: true }
        : null,
    dailyLimit: 1,
    coins: { perRun: () => 7, dailyFullCap: 1 },
  };
  ACTIVITIES.set(activity.id, activity);
  try {
    const f = await family();
    const body = {
      kind: 'activity',
      refId: activity.id,
      activityVer: 1,
      seed: 0,
      params: null,
      payload: '海边的故事',
      durationMs: 1000,
    };
    const result = await f.c.call('POST', '/api/sync', {
      records: [rec(f.member.id, body), rec(f.member.id, body)],
      members: [{ id: f.member.id, wish: 'crown', wishAt: T }],
    });
    expect(result.body.accepted).toHaveLength(1);
    expect(result.body.dropped[0].reason).toBe('activity daily limit');
    const data = (await f.c.call('GET', '/api/pull?since=0')).body;
    expect(data.records[0].score).toBeNull();
    expect(coinsFor(data.records, f.member.id)).toBe(7);
    expect(data.members[0].wish).toBe('crown');
  } finally {
    ACTIVITIES.delete(activity.id);
  }
});

it('短瓶、中瓶、长程瓶按通关解锁；新雨成绩使用实际重放分数', async () => {
  const f = await family();
  const { id } = f.member;
  const prepared = (edition) => {
    const bottle = makeBottle(21, edition);
    const draft = newMail(bottle, { runId: randomUUID(), profileId: id, startedAt: T }, []);
    for (const part of PARTS) {
      const text = part === 'reply' ? bottle.replies[0] : bottle[part];
      draft.parts[part] = {
        chars: text.length,
        first: text.length,
        extra: 0,
        ms: text.length * 90,
        missed: '',
      };
    }
    const t = totals(draft);
    return rec(id, {
      kind: 'drill',
      refId: POSTCARD,
      startedAt: T - 10_000,
      postcard: { edition, seed: draft.seed, choice: 0, parts: draft.parts },
      targetChars: t.chars,
      firstTryCorrect: t.first,
      durationMs: t.ms,
      accuracy: 1,
      extraErrors: 0,
      cpm: 0,
      wpm: 0,
      perKey: {},
      obs: [],
    });
  };
  clearLesson(id, '3-6');
  const first = await f.c.call('POST', '/api/sync', {
    records: [prepared(4), prepared(5), prepared(6)],
  });
  expect(first.body.accepted).toHaveLength(1);
  expect(first.body.dropped.map((r) => r.reason)).toEqual(['postcard locked', 'postcard locked']);
  clearLesson(id, '6-4');
  clearLesson(id, '10-4');
  const second = await f.c.call('POST', '/api/sync', { records: [prepared(5), prepared(6)] });
  expect(second.body.accepted).toHaveLength(2);
  clearLesson(id, '1-1');
  const keys = ['f', 'j'];
  const run = new RainRun(GAMES[0], keys, 31);
  run.advance(400);
  const rain = { v: 1, seed: 31, keys, events: [[400, run.drops[0].item.answer]] };
  const result = await f.c.call('POST', '/api/sync', {
    records: [
      rec(id, {
        kind: 'game',
        refId: 'rain:letters',
        startedAt: T - 100_000,
        targetChars: 999,
        firstTryCorrect: 999,
        perKey: {},
        obs: [],
        durationMs: 400,
        rain: { ...rain, ignored: '海'.repeat(30_000) },
      }),
    ],
  });
  expect(result.body.accepted).toHaveLength(1);
  const data = (await f.c.call('GET', '/api/pull?since=0')).body;
  expect(data.records).toContainEqual(
    expect.objectContaining({
      kind: 'game',
      score: 1,
      targetChars: 1,
      maxCombo: 1,
      rainLevel: 1,
      rain,
    }),
  );
  expect(coinsFor(data.records, id)).toBe(3);
  const stored = db
    .prepare('SELECT payload_json FROM records WHERE member_id=? AND kind=?')
    .get(id, 'game');
  expect(JSON.parse(stored.payload_json)).toEqual({ rain, rainLevel: 1, rainCorrectChars: 1 });
});

it('从旧 SQLite 库升级保留课程分数和旧记录，重复打开不重复迁移', () => {
  const path = join(dir, 'before-activities.sqlite');
  const old = openDb(path);
  old.exec('ALTER TABLE records DROP COLUMN payload_json');
  old.exec('DROP TABLE family_items');
  old
    .prepare(
      `INSERT INTO records (
    member_id, client_id, family_id, ver, kind, ref_id, started_at, duration_ms, complete,
    target_chars, first_try_correct, extra_errors, accuracy, cpm, wpm, max_combo, received_at,
    updated_at, score
  ) VALUES (?, ?, ?, 1, 'lesson', '1-1', ?, 60000, 1, 40, 40, 0, 1, 40, 8, 40, ?, ?, 1100)`,
    )
    .run('member', randomUUID(), 'family', T, T, T);
  old.close();
  for (let i = 0; i < 2; i++) {
    const upgraded = openDb(path);
    expect(recordOut(upgraded.prepare('SELECT * FROM records').get())).toMatchObject({
      kind: 'lesson',
      refId: '1-1',
      score: 1100,
      scoreVer: 1,
    });
    expect(upgraded.prepare('SELECT count(*) n FROM family_items').get().n).toBe(0);
    upgraded.close();
  }
});

// 新家庭玩法使用真实同步路由，只有准备历史练习时直接写已校验记录。
function historicalPractice(f, at, chars, score = 5000) {
  db.prepare(
    `INSERT INTO records (
    member_id, client_id, family_id, ver, kind, ref_id, started_at, duration_ms, complete,
    target_chars, first_try_correct, extra_errors, accuracy, cpm, wpm, max_combo, score,
    received_at, updated_at
  ) VALUES (?,?,?,1,'lesson','1-1',?,60000,1,?,?,0,1,100,20,0,?,?,?)`,
  ).run(f.member.id, randomUUID(), f.id, at, chars, chars, score, T, T);
}

it('家庭纸条保留待 PIN 投递，只有本家收件人凭本局回执领邮票', async () => {
  const f = await family();
  const other = await family();
  const child = (await f.c.call('POST', '/api/members', { avatar: 'cat' })).body;
  const reader = client();
  await reader.call('POST', '/api/auth/login', { account: f.account, password: 'password1' });
  clearLesson(child.id, '3-6');
  const root = {
    id: randomUUID(),
    memberId: f.member.id,
    familyId: f.id,
    type: 'note',
    ver: 1,
    deleted: false,
    json: { to: child.id, text: '小八你好！' },
  };
  const write = (device, item) => device.call('POST', '/api/sync', { familyItems: [item] });
  expect((await write(reader, root)).body.familyItems[0].reason).toBe('pin required');
  expect(
    (await write(f.c, { ...root, json: { ...root.json, to: other.member.id } })).body.familyItems[0]
      .reason,
  ).toBe('bad family item content');
  expect(
    (await write(f.c, { ...root, json: { ...root.json, to: f.member.id } })).body.familyItems[0]
      .reason,
  ).toBe('bad family item content');
  expect((await write(f.c, root)).body.familyItems[0].item.json).toEqual(root.json);
  const reply = {
    ...root,
    id: randomUUID(),
    memberId: child.id,
    json: { to: f.member.id, text: '小八你好!', mode: 'copy', replyTo: root.id },
  };
  expect(
    (await write(reader, { ...reply, memberId: f.member.id })).body.familyItems[0].reason,
  ).toBe('bad family item content');
  expect(
    (await write(reader, { ...reply, json: { ...reply.json, text: '错字' } })).body.familyItems[0]
      .reason,
  ).toBe('bad family item content');
  expect(
    (
      await write(other.c, {
        ...reply,
        familyId: other.id,
        memberId: other.member.id,
        json: { ...reply.json, to: other.member.id },
      })
    ).body.familyItems[0].reason,
  ).toBe('bad family item content');
  const mark = `stamp:note-${root.id}`;
  const run = rec(child.id, {
    kind: 'activity',
    refId: 'notes',
    clientId: reply.id,
    payload: root.id,
    activityVer: 1,
    seed: 0,
    params: null,
    durationMs: 2000,
  });
  const forged = await reader.call('POST', '/api/sync', {
    records: [run],
    members: [{ id: child.id, badges: { [mark]: T } }],
  });
  expect(forged.body.dropped[0].reason).toBe('bad activity evidence');
  const completed = await reader.call('POST', '/api/sync', {
    familyItems: [reply],
    records: [run],
  });
  expect(completed.body.accepted).toHaveLength(1);
  expect((await reader.call('POST', '/api/sync', { records: [run] })).body.accepted).toHaveLength(
    1,
  );
  const pull = (await reader.call('GET', '/api/pull?since=0')).body;
  expect(pull.records).toMatchObject([{ activityPassed: true, targetChars: 5, score: null }]);
  expect(pull.members.find((member) => member.id === child.id).badges).toEqual({
    [mark]: run.startedAt,
  });
  expect(coinsFor(pull.records, child.id)).toBe(2);
  const repeat = { ...reply, id: randomUUID() };
  expect((await write(reader, repeat)).body.familyItems[0].reason).toBe('note already answered');
  await write(f.c, { ...reply, ver: 2, deleted: true, json: null });
  expect((await write(reader, repeat)).body.familyItems[0].reason).toBe('note already answered');
  expect(ACTIVITIES.get('notes').dailyLimit).toBe(8);
});

it('接力同页并发都能拉到，创作不能冒用别人的篇章且币按日结算', async () => {
  const f = await family();
  const sibling = (await f.c.call('POST', '/api/members', { avatar: 'cat' })).body;
  clearLesson(f.member.id, '6-4');
  clearLesson(sibling.id, '6-4');
  const thread = randomUUID();
  const text = '小八和朋友一起走到海岸边，他们捡到了一只紫色贝壳。';
  const chapter = (memberId, page) => ({
    id: randomUUID(),
    memberId,
    familyId: f.id,
    type: 'relay',
    ver: 1,
    deleted: false,
    json: { thread, page, text },
  });
  const [root, a, b] = [chapter(f.member.id, 1), chapter(f.member.id, 2), chapter(sibling.id, 2)];
  const run = (item, offset = 0) =>
    rec(item.memberId, {
      clientId: item.id,
      kind: 'activity',
      refId: 'relay',
      activityVer: 1,
      params: null,
      seed: 0,
      payload: item.id,
      durationMs: 5000,
      startedAt: T - 3600000 + offset,
    });
  const uploaded = await f.c.call('POST', '/api/sync', {
    familyItems: [
      root,
      a,
      b,
      { ...chapter(f.member.id, 3), json: { thread, page: 3, text: '太短' } },
    ],
    records: [run(root), run(a, 10_000), run(b), { ...run(b), memberId: f.member.id }],
  });
  expect(uploaded.body.familyItems.at(-1).reason).toBe('bad family item content');
  expect(uploaded.body.accepted).toHaveLength(3);
  expect(uploaded.body.dropped[0].reason).toBe('bad activity evidence');
  const pull = (await f.c.call('GET', '/api/pull?since=0')).body;
  expect(pull.familyItems).toHaveLength(3);
  expect(pull.familyItems.filter((i) => i.json.page === 2)).toHaveLength(2);
  expect(pull.records.every((r) => r.score === null && r.targetChars === text.length)).toBe(true);
  expect(coinsFor(pull.records, f.member.id)).toBe(3);
});

it('短局的实际活跃区间防止重叠领币，续玩的空档可以玩别的玩法', async () => {
  const { c, member, id } = await family();
  const start = T - 180_000;
  clearLesson(member.id, '1-3', start - 2_000);
  clearLesson(member.id, '5-5', start - 2_000);
  const params = ['d', 's'];
  const seed = 85;
  const shell = rec(member.id, {
    kind: 'activity',
    refId: 'shells',
    startedAt: start,
    activityVer: 1,
    seed,
    params,
    payload: buildShells(seed, params, params).targets.map((key, i) => [200 * i, key]),
    durationMs: 30_000,
    activeIntervals: [
      [start, start + 15_000],
      [start + 60_000, start + 75_000],
    ],
  });
  const draw = rec(member.id, {
    kind: 'activity',
    refId: 'maze-draw',
    startedAt: start + 20_000,
    activityVer: 2,
    seed,
    params: null,
    payload: { code: 'paint go 3' },
    durationMs: 20_000,
    activeIntervals: [[start + 20_000, start + 40_000]],
  });
  const overlap = {
    ...shell,
    clientId: randomUUID(),
    startedAt: start + 60_000,
    durationMs: 15_000,
    activeIntervals: [[start + 60_000, start + 75_000]],
  };
  const duplicate = { ...shell, clientId: randomUUID() };
  const incompleteSpans = {
    ...shell,
    clientId: randomUUID(),
    activeIntervals: [[start, start + 1]],
  };
  const preUnlock = { ...shell, startedAt: start - 3000, clientId: randomUUID() };
  const legacyShort = {
    ...shell,
    startedAt: start + 100_000,
    activeIntervals: undefined,
    clientId: randomUUID(),
  };
  const sync = await c.call('POST', '/api/sync', {
    familyItems: [
      {
        id: draw.clientId,
        familyId: id,
        memberId: member.id,
        type: 'maze-pattern',
        ver: 1,
        deleted: false,
        json: draw.payload,
      },
    ],
    records: [
      shell,
      draw,
      overlap,
      duplicate,
      preUnlock,
      incompleteSpans,
      legacyShort,
      {
        ...legacyShort,
        clientId: randomUUID(),
      },
    ],
  });
  expect(sync.body.dropped.map((row) => row.reason)).toEqual([
    'activity locked',
    'bad active intervals',
  ]);
  const { records } = (await c.call('GET', '/api/pull')).body;
  expect(records.filter((r) => !r.suspicious).map((r) => r.clientId)).toEqual(
    expect.arrayContaining([shell.clientId, draw.clientId, legacyShort.clientId]),
  );
  expect(records.filter((r) => r.suspicious)).toHaveLength(3);
  expect(coinsFor(records, member.id)).toBe(23);
});

it('后续课程解锁的键位不能用于更早的贝壳局', async () => {
  const { c, member } = await family();
  const start = T - 60_000;
  clearLesson(member.id, '1-3', start - 1000);
  clearLesson(member.id, '2-7', start + 4000);
  const params = ['d', 'p'];
  const upload = await c.call('POST', '/api/sync', {
    records: [
      rec(member.id, {
        kind: 'activity',
        refId: 'shells',
        durationMs: 30_000,
        startedAt: start,
        activityVer: 1,
        params,
        seed: 85,
        payload: buildShells(85, params, params).targets.map((key, i) => [200 * i, key]),
      }),
    ],
  });
  expect(upload.body.dropped[0].reason).toBe('bad activity evidence');
});

it('先收到删除再收到创建，墓碑挡住高版本迟到创建并随游标送达', async () => {
  const f = await family();
  const before = (await f.c.call('GET', '/api/pull')).body.cursor;
  const creation = {
    id: randomUUID(),
    familyId: f.id,
    memberId: f.member.id,
    type: 'creation',
    ver: 1,
    deleted: false,
    json: { text: '小报' },
  };
  const send = (item) => f.c.call('POST', '/api/sync', { familyItems: [item] });
  const deleted = { ...creation, json: null, ver: 2, deleted: true };
  expect((await send(deleted)).body.familyItems[0].item).toMatchObject(deleted);
  expect((await send({ ...creation, ver: 3 })).body.familyItems[0].item).toMatchObject(deleted);
  const pull = (await f.c.call('GET', `/api/pull?since=${before}`)).body;
  expect(pull.familyItems).toMatchObject([deleted]);
});

it('过深 JSON 按条拒绝，规范化活动证据和同批家庭内容正常提交', async () => {
  const f = await family();
  clearLesson(f.member.id, '5-5');
  let deep = null;
  for (let i = 0; i < 256; i++) deep = { child: deep };
  const good = rec(f.member.id, {
    kind: 'activity',
    refId: 'maze-draw',
    activityVer: 2,
    seed: 9,
    params: null,
    payload: { code: 'paint go 3', ignored: '海'.repeat(5000) },
    durationMs: 10_000,
  });
  const item = {
    id: randomUUID(),
    familyId: f.id,
    memberId: f.member.id,
    type: 'creation',
    ver: 1,
    json: { text: '开始画图' },
    deleted: false,
  };
  const result = await f.c.call('POST', '/api/sync', {
    records: [{ ...good, clientId: randomUUID(), payload: { ...good.payload, deep } }, good],
    familyItems: [
      { ...item, id: randomUUID(), json: { ...item.json, deep } },
      item,
      {
        ...item,
        id: good.clientId,
        type: 'maze-pattern',
        json: { code: good.payload.code },
      },
    ],
  });
  expect(result.body.dropped.map((r) => r.reason)).toEqual(['bad activity evidence']);
  expect(result.body.accepted.map((r) => r.clientId)).toEqual([good.clientId]);
  expect(result.body.familyItems[0].reason).toBe('bad family item content');
  const pull = (await f.c.call('GET', '/api/pull')).body;
  expect(pull.familyItems).toMatchObject([item, { id: good.clientId }]);
  expect(pull.records[0].activity.payload).toEqual({ code: good.payload.code });
});

it('邮局重放逐段输入并检查旧版长程档位，汇总仍可同步且没有奖励资格', async () => {
  const f = await family();
  const start = T - 180_000;
  const bottle = makeBottle(123, 3);
  const draft = newMail(
    bottle,
    { runId: randomUUID(), profileId: f.member.id, startedAt: start },
    [],
  );
  let at = start;
  for (const part of PARTS) {
    at += 10_000;
    const target = part === 'reply' ? bottle.replies[0] : bottle[part];
    for (const ch of target) typeMail(draft, part, target, ch, 90, (at += 90));
  }
  const t = totals(draft);
  const summary = rec(f.member.id, {
    clientId: draft.run.runId,
    kind: 'drill',
    refId: POSTCARD,
    startedAt: start,
    postcard: { edition: 3, seed: bottle.seed, choice: 0, parts: draft.parts },
    durationMs: t.ms,
    targetChars: t.chars,
    firstTryCorrect: t.first,
    accuracy: 1,
    wpm: 0,
    cpm: 0,
    extraErrors: 0,
    perKey: {},
    obs: [],
  });
  const mail = { ...summary, mailEvidence: { v: 1, startedAt: start, inputs: draft.inputs } };
  const sync = (record) => f.c.call('POST', '/api/sync', { records: [record] });
  const pull = async () => (await f.c.call('GET', '/api/pull')).body.records;
  expect((await sync(mail)).body.dropped[0].reason).toBe('postcard locked');
  expect(
    (await sync({ ...summary, clientId: randomUUID(), postcardVerified: true })).body.dropped,
  ).toEqual([]);
  expect(coinsFor(await pull(), f.member.id)).toBe(0);
  clearLesson(f.member.id, '10-4', start + 1);
  expect((await sync(mail)).body.dropped[0].reason).toBe('postcard locked');
  db.prepare('DELETE FROM progress WHERE member_id=? AND lesson_id=?').run(f.member.id, '10-4');
  clearLesson(f.member.id, '10-4', start - 1);

  const inputs = structuredClone(draft.inputs);
  inputs.english[0][2] = '?';
  expect(
    (await sync({ ...mail, mailEvidence: { ...mail.mailEvidence, inputs } })).body.dropped[0]
      .reason,
  ).toBe('bad postcard evidence');
  expect((await sync(mail)).body.dropped).toEqual([]);
  expect(coinsFor(await pull(), f.member.id)).toBe(12);
  expect((await pull()).find((r) => r.clientId === mail.clientId)).toMatchObject({
    postcardVerified: true,
  });
});

it('补传多个收藏时每条活动历史只重建一次收藏', async () => {
  const f = await family();
  clearLesson(f.member.id, '1-3');
  const params = ['d', 's'];
  const seed = 85;
  const data = rec(f.member.id, {
    kind: 'activity',
    refId: 'shells',
    activityVer: 1,
    seed,
    params,
    durationMs: 4000,
    payload: buildShells(seed, params, params).targets.map((key, i) => [200 * i, key]),
  });
  expect((await f.c.call('POST', '/api/sync', { records: [data] })).body.dropped).toEqual([]);
  db.prepare("UPDATE members SET badges_json='{}' WHERE id=?").run(f.member.id);
  const earn = vi.spyOn(ACTIVITIES.get('shells').collections.shell, 'earn');
  try {
    const { body } = await f.c.call('POST', '/api/sync', {
      members: [
        {
          id: f.member.id,
          badges: { 'shell:d': T, 'shell:s': T, 'shell:b': T, 'shell:forged': T },
        },
      ],
    });
    expect(Object.keys(body.members[0].badges).sort()).toEqual([
      'island-shell-postman',
      'shell:d',
      'shell:s',
    ]);
    expect(earn).toHaveBeenCalledOnce();
  } finally {
    earn.mockRestore();
  }
});

it('只有周末达标的同步练习能点亮家庭纪念，其他家庭不可领取', async () => {
  const initial = T;
  try {
    T = Date.UTC(2026, 11, 7, 2);
    const monday = weekStart(T);
    const f = await family();
    const outsider = await family();
    const memory = {
      id: `wonder-${f.id}-2026-W50`,
      familyId: f.id,
      memberId: f.member.id,
      type: 'memory',
      ver: 1,
      deleted: false,
      json: { week: '2026-W50', title: '星光海湾' },
    };
    const state = (f) => ({ id: f.member.id, badges: { 'wonder:2026-W50': T } });
    const light = () =>
      f.c.call('POST', '/api/sync', { familyItems: [memory], members: [state(f)] });
    expect((await light()).body.familyItems[0].reason).toBe('bad family item content');
    for (let day = 0; day < 3; day++) historicalPractice(f, monday + day * 86_400_000, 120);
    T = monday + 5 * 86_400_000;
    db.prepare('UPDATE records SET complete=0 WHERE family_id=?').run(f.id);
    expect((await light()).body.familyItems[0].reason).toBe('bad family item content');
    db.prepare('UPDATE records SET complete=1 WHERE family_id=?').run(f.id);
    expect((await light()).body.familyItems[0].item.json).toEqual(memory.json);
    expect((await f.c.call('GET', '/api/pull?since=0')).body.members[0].badges).toEqual(
      state(f).badges,
    );
    await outsider.c.call('POST', '/api/sync', { members: [state(outsider)] });
    const childDevice = client();
    await childDevice.call('POST', '/api/auth/login', {
      account: f.account,
      password: 'password1',
    });
    const remove = { ...memory, ver: 2, deleted: true, json: null };
    const forbidden = await childDevice.call('POST', '/api/sync', { familyItems: [remove] });
    expect(forbidden.body.familyItems[0].reason).toBe('pin required');
    await f.c.call('POST', '/api/pin/verify', { pin: '1234' });
    const allowed = await f.c.call('POST', '/api/sync', { familyItems: [remove] });
    expect(allowed.body.familyItems[0].item).toMatchObject({ deleted: true, json: null });
    const outside = (await outsider.c.call('GET', '/api/pull?since=0')).body;
    expect(outside.familyItems).toEqual([]);
    expect(outside.members[0].badges).toEqual({});
  } finally {
    T = initial;
  }
});

it('限定品跨季保留所有权和穿戴，首次购买校验季节及通关', async () => {
  const initial = T;
  try {
    T = Date.UTC(2026, 4, 31, 15, 50);
    const f = await family();
    historicalPractice(f, T - 60_000, 120);
    const state = (badges, wear, wearAt) =>
      f.c.call('POST', '/api/sync', {
        members: [{ id: f.member.id, badges, wear, wearAt }],
      });
    await state({ 'own:spring-flower': T }, { hand: 'spring-flower' }, T);
    expect((await f.c.call('GET', '/api/pull?since=0')).body.members[0].badges).toEqual({});
    clearLesson(f.member.id, '3-6');
    const spring = T;
    T = Date.UTC(2026, 4, 31, 16, 10);
    await state({ 'own:spring-flower': T }, { hand: 'spring-flower' }, T);
    expect((await f.c.call('GET', '/api/pull?since=0')).body.members[0].badges).toEqual({});
    T = spring + 3 * 86400000 + 1;
    await state({ 'own:spring-flower': spring }, { hand: 'spring-flower' }, T);
    expect((await f.c.call('GET', '/api/pull?since=0')).body.members[0].badges).toEqual({});
    T = spring + 3 * 86400000;
    await state({ 'own:spring-flower': spring }, { hand: 'spring-flower' }, T);
    const pull = (await f.c.call('GET', '/api/pull?since=0')).body;
    expect(pull.members[0]).toMatchObject({
      badges: { 'own:spring-flower': spring },
      settings: { wear: { hand: 'spring-flower' } },
    });
    expect(coinsFor(pull.records, f.member.id, pull.members[0].badges)).toBe(55);
  } finally {
    T = initial;
  }
});
