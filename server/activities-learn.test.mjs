// 新增三个学习/探险玩法（cards / repair / grocery）的服务端同步、重放、权限与奖励测试。
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { EventEmitter } from 'node:events';
import { Readable } from 'node:stream';
import { createServer } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb } from './db.mjs';
import { createApp } from './app.mjs';
import { initAdmin } from './admin.mjs';
import { LESSONS } from '../src/content/lessons';
import { emptyProgress } from '../src/engine/progress';
import { coinsFor } from '../src/engine/combo';
import { keyFor } from '../src/engine/fingers';
import { activityContext } from '../src/activities/index';
import { buildCards } from '../src/activities/cards/logic';
import { buildRepair, repairParamsFor } from '../src/activities/repair/logic';
import {
  activeOrder,
  buildGrocery,
  groceryParamsFor,
  replayGrocery,
} from '../src/activities/grocery/logic';

let T = Date.UTC(2026, 11, 5, 4); // 上海周六 12:00
let dir, server, base, db, request;
const errors = [];

function inProcess(app) {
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
    await app(req, res);
    return new Response(status === 204 ? null : result, { status, headers: out });
  };
}

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'kt-learn-'));
  db = openDb(':memory:');
  await initAdmin(db, { ADMIN_USER: 'root', ADMIN_INITIAL_PASSWORD: 'initial-pass-1' }, () => {});
  const app = createApp({
    db,
    now: () => T,
    dataDir: dir,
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

function client() {
  const jar = {};
  let token;
  const call = async (method, path, body, headers = {}) => {
    const res = await request(base + path, {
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
    return { status: res.status, body: out };
  };
  return { call };
}

let seq = 0;
async function makeFamily() {
  const c = client();
  const account = `learn${++seq}${Math.random().toString(36).slice(2, 6)}`;
  const reg = await c.call('POST', '/api/auth/register', {
    account,
    password: 'password1',
    familyName: `Learn${seq}`,
  });
  expect(reg.status).toBe(201);
  expect((await c.call('PUT', '/api/pin', { pin: '1234', password: 'password1' })).status).toBe(
    200,
  );
  const member = (await c.call('POST', '/api/members', { avatar: 'bear', nickname: '小八' })).body;
  return { id: reg.body.family.id, account, c, member };
}

function clearUpTo(memberId, lessonId) {
  const idx = LESSONS.findIndex((l) => l.id === lessonId);
  const put = db.prepare('INSERT OR REPLACE INTO progress VALUES (?,?,?,?)');
  const passed = JSON.stringify({ ...emptyProgress(), stars: 2, firstPassedAt: T - 600_000 });
  const prog = {};
  for (const l of LESSONS.slice(0, idx + 1)) {
    put.run(memberId, l.id, passed, T);
    prog[l.id] = { ...emptyProgress(), stars: 2, firstPassedAt: T - 600_000 };
  }
  return prog;
}

function actRec(memberId, refId, fields) {
  return {
    clientId: randomUUID(),
    memberId,
    ver: 1,
    kind: 'activity',
    refId,
    startedAt: T - 60_000,
    durationMs: 20_000,
    complete: true,
    targetChars: 1,
    firstTryCorrect: 1,
    extraErrors: 0,
    accuracy: 1,
    cpm: 10,
    wpm: 0,
    maxCombo: 0,
    perKey: {},
    obs: [],
    activityVer: 1,
    ...fields,
  };
}

describe('服务端校验：cards / repair / grocery', () => {
  it('cards 内置卡包重放、中文包解锁边界、card: 图鉴与家长自定义 pack 跨家庭隔离', async () => {
    const f = await makeFamily();
    const other = await makeFamily();
    const prog36 = clearUpTo(f.member.id, '3-6');
    const ctx36 = activityContext(prog36);

    // 1. 内置英语卡包通过并点亮 card: 图鉴
    const enParams = { kind: 'builtin', packId: 'en-g12' };
    const enTask = buildCards(42, enParams, ctx36);
    const enPayload = enTask.cards.map((c, i) => [500 + i * 1200, i, c.answer]);
    const enRec = actRec(f.member.id, 'cards', {
      seed: 42,
      params: enParams,
      payload: enPayload,
      durationMs: 18_000,
      score: 99999, // 客户端伪造分会被服务端重算覆盖
    });
    const r1 = await f.c.call('POST', '/api/sync', { records: [enRec] });
    expect(r1.body.dropped).toEqual([]);
    expect(r1.body.accepted).toHaveLength(1);

    const pull1 = (await f.c.call('GET', '/api/pull?since=0')).body;
    const savedEn = pull1.records.find((r) => r.clientId === enRec.clientId);
    expect(savedEn.activityPassed).toBe(true);
    expect(savedEn.score).toBeLessThan(1000);
    expect(Object.keys(pull1.members[0].badges).some((b) => b.startsWith('card:en_g12_'))).toBe(
      true,
    );
    expect(coinsFor(pull1.records, f.member.id)).toBeGreaterThanOrEqual(6);

    // 2. 未通关 10-1 不能提交古诗卡包
    const prog10 = clearUpTo(other.member.id, '10-1');
    const poetryTask = buildCards(
      7,
      { kind: 'builtin', packId: 'poetry' },
      activityContext(prog10),
    );
    const poetryPayload = poetryTask.cards.map((c, i) => [1000 + i * 1500, i, c.answer]);
    const badPoetry = await f.c.call('POST', '/api/sync', {
      records: [
        actRec(f.member.id, 'cards', {
          startedAt: T - 300_000,
          seed: 7,
          params: { kind: 'builtin', packId: 'poetry' },
          payload: poetryPayload,
          durationMs: 20_000,
        }),
      ],
    });
    expect(badPoetry.body.dropped[0].reason).toBe('bad activity evidence');

    // 3. 家长自定义 pack 需要 PIN，且重放仅限本家庭
    const kidDevice = client();
    await kidDevice.call('POST', '/api/auth/login', { account: f.account, password: 'password1' });
    const customPack = {
      id: `pack-${randomUUID().slice(0, 8)}`,
      familyId: f.id,
      memberId: f.member.id,
      type: 'pack',
      ver: 1,
      deleted: false,
      json: {
        title: '周末单词',
        mode: 'en',
        cards: [
          { q: '太阳', a: 'sun' },
          { q: '月亮', a: 'moon' },
          { q: '星星', a: 'star' },
          { q: '大海', a: 'sea' },
        ],
      },
    };
    // 无 PIN 被拒
    expect(
      (await kidDevice.call('POST', '/api/sync', { familyItems: [customPack] })).body.familyItems[0]
        .reason,
    ).toBe('pin required');
    // 有 PIN 成功
    const savedPack = (await f.c.call('POST', '/api/sync', { familyItems: [customPack] })).body
      .familyItems[0].item;
    expect(savedPack.ver).toBe(1);

    const customParams = { kind: 'custom', packId: customPack.id, ver: 1 };
    const ctxWithPack = activityContext(prog36, (id) =>
      id === customPack.id ? savedPack : undefined,
    );
    const customTask = buildCards(55, customParams, ctxWithPack);
    const customPayload = customTask.cards.map((c, i) => [1000 + i * 1500, i, c.answer]);

    // 另一个家庭不能借用该 pack 重放
    const crossFam = await other.c.call('POST', '/api/sync', {
      records: [
        actRec(other.member.id, 'cards', {
          startedAt: T - 200_000,
          seed: 55,
          params: customParams,
          payload: customPayload,
          durationMs: 10_000,
        }),
      ],
    });
    expect(crossFam.body.dropped[0].reason).toBe('bad activity evidence');

    // PIN 家长从另一个档案删除卡包后，未同步的局仍能读取原版本。
    const sibling = (await f.c.call('POST', '/api/members', { avatar: 'bear' })).body;
    const deleted = await f.c.call('POST', '/api/sync', {
      familyItems: [{ ...customPack, memberId: sibling.id, ver: 2, deleted: true, json: null }],
    });
    expect(deleted.body.familyItems[0].item).toMatchObject({
      deleted: true,
      memberId: f.member.id,
    });
    // 本家庭成功重放并点亮 card:custom_pack
    const ownCustom = await f.c.call('POST', '/api/sync', {
      records: [
        actRec(f.member.id, 'cards', {
          startedAt: T - 200_000,
          seed: 55,
          params: customParams,
          payload: customPayload,
          durationMs: 10_000,
        }),
      ],
    });
    expect(ownCustom.body.dropped).toEqual([]);
    const pull2 = (await f.c.call('GET', '/api/pull?since=0')).body;
    expect(
      pull2.members.find(({ id }) => id === f.member.id).badges['card:custom_pack'],
    ).toBeDefined();
  });

  it('repair 港口报修校验 5-1 解锁、对侧 Shift 重放与防伪造', async () => {
    const f = await makeFamily();
    const prog43 = clearUpTo(f.member.id, '4-3');
    // 未通关 5-1 被拒
    const locked = await f.c.call('POST', '/api/sync', {
      records: [
        actRec(f.member.id, 'repair', {
          seed: 12,
          params: { digits: '4567', seps: './', endings: '' },
          payload: [],
          durationMs: 120_000,
        }),
      ],
    });
    expect(locked.body.dropped[0].reason).toBe('activity locked');

    const prog51 = { ...prog43, ...clearUpTo(f.member.id, '5-1') };
    const ctx51 = activityContext(prog51);
    const params = repairParamsFor(ctx51.learnedKeys);
    const task = buildRepair(12, params, ctx51);

    const payload = [];
    let at = 100;
    for (const tk of task.tickets) {
      for (const ch of tk.code) {
        const target = keyFor(ch);
        const shift = target?.shift === 'ShiftLeft' ? 1 : target?.shift === 'ShiftRight' ? 2 : 0;
        payload.push([at, ch, shift]);
        at += 100;
      }
      at += 200;
    }

    // 伪造空证据提前结算被拒
    const fake = await f.c.call('POST', '/api/sync', {
      records: [
        actRec(f.member.id, 'repair', {
          startedAt: T - 250_000,
          seed: 12,
          params,
          payload: [],
          durationMs: 5000,
        }),
      ],
    });
    expect(fake.body.dropped[0].reason).toBe('bad activity evidence');

    // 合法重放通过
    const ok = await f.c.call('POST', '/api/sync', {
      records: [
        actRec(f.member.id, 'repair', {
          startedAt: T - 100_000,
          seed: 12,
          params,
          payload,
          durationMs: at,
        }),
      ],
    });
    expect(ok.body.dropped).toEqual([]);
    const pull = (await f.c.call('GET', '/api/pull?since=0')).body;
    expect(pull.records[0]).toMatchObject({
      kind: 'activity',
      refId: 'repair',
      activityPassed: true,
    });
    expect(coinsFor(pull.records, f.member.id)).toBeGreaterThanOrEqual(6);
  });

  it('grocery 潮汐杂货铺校验 4-1/9-1 解锁、口碑重放与每日海星币递减', async () => {
    const f = await makeFamily();
    const prog41 = clearUpTo(f.member.id, '4-1');
    const ctx41 = activityContext(prog41);

    // 4-1 阶段强选英文模式被拒
    const badEn = await f.c.call('POST', '/api/sync', {
      records: [
        actRec(f.member.id, 'grocery', {
          seed: 99,
          params: { lang: 'en', digits: '' },
          payload: [],
          durationMs: 120_000,
        }),
      ],
    });
    expect(badEn.body.dropped[0].reason).toBe('bad activity evidence');

    // 4-1 拼音模式连续服务 12 单重放成功
    const params = groceryParamsFor(ctx41);
    const task = buildGrocery(99, params, ctx41);
    const payload = [];
    let at = 100;
    for (let i = 0; i < 12; i++) {
      const st = replayGrocery(task, payload, at);
      const order = activeOrder(task, st);
      for (const line of order.lines) {
        for (const ch of line.target) {
          payload.push([at, ch]);
          at += 60;
        }
      }
    }

    const run1 = actRec(f.member.id, 'grocery', {
      startedAt: T - 600_000,
      seed: 99,
      params,
      payload,
      durationMs: at,
    });
    const res = await f.c.call('POST', '/api/sync', { records: [run1] });
    expect(res.body.dropped).toEqual([]);

    // 重复提交更大 ver 伪造 payload 不改写已完成成绩
    const overwrite = await f.c.call('POST', '/api/sync', {
      records: [{ ...run1, ver: 2, payload: [] }],
    });
    expect(overwrite.body.accepted).toMatchObject([{ clientId: run1.clientId, ver: 2 }]);

    clearUpTo(f.member.id, '9-1');
    const narrowed = await f.c.call('POST', '/api/sync', {
      records: [
        actRec(f.member.id, 'grocery', {
          startedAt: T - 150_000,
          seed: 99,
          params: { lang: 'en', digits: '' },
          payload: [],
          durationMs: 120_000,
        }),
      ],
    });
    expect(narrowed.body.dropped[0].reason).toBe('bad activity params');

    const pull = (await f.c.call('GET', '/api/pull?since=0')).body;
    expect(pull.records).toHaveLength(1);
    expect(pull.records[0].activityPassed).toBe(true);
    expect(pull.records[0].score).toBeGreaterThan(500);
    expect(coinsFor(pull.records, f.member.id)).toBe(12);
  });
});
