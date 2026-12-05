// 群岛小报（paper）与海岛电台故事（story）的服务端重放、发币、收藏与家庭墙同步测试。
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { EventEmitter } from 'node:events';
import { Readable } from 'node:stream';
import { mkdtemp, rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb } from './db.mjs';
import { createApp } from './app.mjs';
import { ACTIVITIES } from '../src/activities/index';
import { PAPER_COINS, toPaperCreation } from '../src/activities/paper/logic';
import { buildStory } from '../src/activities/story/logic';
import { coinsFor } from '../src/engine/combo';
import { emptyProgress } from '../src/engine/progress';

const T = Date.UTC(2026, 11, 6, 4, 0); // UTC+8 2026-12-06 12:00
let dir, db, request;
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

function client() {
  let token = '';
  const base = 'http://127.0.0.1';
  return {
    async call(method, path, body) {
      const headers = { origin: base };
      if (token) headers.authorization = `Bearer ${token}`;
      if (body !== undefined) headers['content-type'] = 'application/json';
      const r = await request(base + path, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const text = await r.text();
      const out = text ? JSON.parse(text) : null;
      if (typeof out?.token === 'string') token = out.token;
      return { status: r.status, body: out };
    },
  };
}

async function createFamily() {
  const c = client();
  const account = 'fam' + randomUUID().slice(0, 8);
  const reg = await c.call('POST', '/api/auth/register', {
    familyName: '测试家',
    account,
    password: 'password1',
  });
  expect(reg.status).toBe(201);
  expect((await c.call('PUT', '/api/pin', { pin: '1234', password: 'password1' })).status).toBe(
    200,
  );
  const member = await c.call('POST', '/api/members', { avatar: 'bear', nickname: '小记者' });
  expect(member.status).toBe(201);
  return { c, account, id: reg.body.family.id, member: member.body };
}

function clearLesson(memberId, lessonId) {
  db.prepare(
    'INSERT OR REPLACE INTO progress (member_id,lesson_id,data_json,updated_at) VALUES (?,?,?,?)',
  ).run(
    memberId,
    lessonId,
    JSON.stringify({ ...emptyProgress(), stars: 1, firstPassedAt: T - 120_000 }),
    T,
  );
}

function activityRec(memberId, extra) {
  return {
    clientId: randomUUID(),
    memberId,
    ver: 1,
    kind: 'activity',
    startedAt: T - 30_000,
    durationMs: 12_000,
    complete: true,
    targetChars: 0,
    firstTryCorrect: 0,
    extraErrors: 0,
    accuracy: 1,
    cpm: 0,
    wpm: 0,
    maxCombo: 0,
    perKey: {},
    obs: [],
    ...extra,
  };
}

function findEndingPath(script, endingId) {
  const queue = [{ id: script.start, cmds: [] }];
  const seen = new Set([script.start]);
  while (queue.length) {
    const { id, cmds } = queue.shift();
    const node = script.nodes[id];
    if (node.ending?.id === endingId) return cmds;
    for (const c of node.choices) {
      if (seen.has(c.to)) continue;
      seen.add(c.to);
      queue.push({ id: c.to, cmds: [...cmds, c.en] });
    }
  }
  throw new Error(`找不到结局路径: ${endingId}`);
}

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'kt-create-'));
  db = openDb(':memory:');
  const app = createApp({
    db,
    now: () => T,
    dataDir: dir,
    origins: ['https://yuhui0531.github.io'],
    log: (...a) => errors.push(a.join(' ')),
  });
  request = inProcess(app);
});

afterAll(async () => {
  expect(errors).toEqual([]);
  await rm(dir, { recursive: true, force: true });
});

beforeEach(() => db.exec('DELETE FROM limits'));

describe('paper 与 story 服务端集成校验', () => {
  it('paper 校验解锁、长度、每日首篇 10 币硬上限及 family_items(creation) 家庭墙同步', async () => {
    expect(ACTIVITIES.has('paper')).toBe(true);
    const fam = await createFamily();
    const otherFam = await createFamily();
    const kidDevice = client();
    await kidDevice.call('POST', '/api/auth/login', {
      account: fam.account,
      password: 'password1',
    });

    const validDraft = {
      date: '2026-12-06',
      title: '彩虹码头的漂流瓶',
      text: '小八在彩虹码头捡到了一个会发光的漂流瓶，里面写着海豚朋友邀请大家今晚去珊瑚湾听音乐会。',
      frame: 'wave',
      stamp: 'harbor',
      stickers: ['octo', 'shell'],
    };

    const rec1 = activityRec(fam.member.id, {
      refId: 'paper',
      activityVer: 1,
      seed: 100,
      params: '2026-12-06',
      payload: validDraft,
      score: 9999,
    });

    // 未通关 6-4 拒绝
    const locked = await fam.c.call('POST', '/api/sync', { records: [rec1] });
    expect(locked.body.dropped[0].reason).toBe('activity locked');

    clearLesson(fam.member.id, '6-4');

    // 过短、重复字灌水均被拒；当天两篇有效提交只接收首篇并给 10 币
    const tooShort = activityRec(fam.member.id, {
      refId: 'paper',
      activityVer: 1,
      seed: 101,
      params: '2026-12-06',
      payload: { ...validDraft, text: '太短啦' },
      startedAt: T - 90_000,
    });
    const spam = activityRec(fam.member.id, {
      refId: 'paper',
      activityVer: 1,
      seed: 102,
      params: '2026-12-06',
      payload: { ...validDraft, text: '海'.repeat(40) },
      startedAt: T - 70_000,
    });
    const rec2 = activityRec(fam.member.id, {
      refId: 'paper',
      activityVer: 1,
      seed: 103,
      params: '2026-12-06',
      payload: validDraft,
      startedAt: T - 10_000,
      durationMs: 5_000,
    });

    db.prepare('UPDATE members SET created_at=? WHERE id=?').run(T - 7 * 86400000, fam.member.id);
    const old = { ...rec2, clientId: randomUUID(), startedAt: T - 4 * 86400000 };
    const wrongDate = {
      ...rec2,
      clientId: randomUUID(),
      payload: { ...validDraft, date: '2026-12-05' },
    };
    const stored = (r) => ({
      id: r.clientId,
      familyId: fam.id,
      memberId: fam.member.id,
      type: 'creation',
      ver: 1,
      deleted: false,
      json: toPaperCreation(validDraft, true, '小记者'),
    });
    const res = await fam.c.call('POST', '/api/sync', {
      familyItems: [stored(rec1), stored(rec2)],
      records: [
        tooShort,
        spam,
        { ...rec1, activityVer: 2 },
        { ...rec2, activityVer: 2 },
        old,
        wrongDate,
      ],
    });
    expect(res.status).toBe(200);
    expect(res.body.accepted).toHaveLength(1);
    expect(res.body.accepted[0].clientId).toBe(rec1.clientId);
    expect(res.body.dropped.map((d) => d.reason)).toEqual([
      'activity outside offline window',
      'bad paper date or text',
      'bad paper date or text',
      'activity daily limit',
      'bad paper date or text',
    ]);

    const pull = (await kidDevice.call('GET', '/api/pull?since=0')).body;
    expect(pull.records).toHaveLength(1);
    expect(pull.records[0].score).toBeNull();
    expect(pull.records[0].activityPassed).toBe(true);
    expect(coinsFor(pull.records, fam.member.id)).toBe(PAPER_COINS);

    // 同步群岛小报作品到 family_items(creation) 家庭墙，跨家庭隔离
    const creationItem = {
      id: `paper-${randomUUID()}`,
      familyId: fam.id,
      memberId: fam.member.id,
      type: 'creation',
      ver: 1,
      deleted: false,
      json: toPaperCreation(validDraft, true, '小记者'),
    };
    const put = await kidDevice.call('POST', '/api/sync', { familyItems: [creationItem] });
    expect(put.body.familyItems[0].item).toMatchObject({
      id: creationItem.id,
      type: 'creation',
      json: { kind: 'paper', shared: true, title: validDraft.title },
    });
    const pulledItems = (await fam.c.call('GET', '/api/pull?since=0')).body.familyItems;
    expect(pulledItems).toContainEqual(expect.objectContaining({ id: creationItem.id }));
    const otherPulled = (await otherFam.c.call('GET', '/api/pull?since=0')).body.familyItems;
    expect(otherPulled).toEqual([]);
  });

  it('story 按种子重放状态图与事件模板，防伪造结局收藏并正确发分与发币', async () => {
    expect(ACTIVITIES.has('story')).toBe(true);
    const fam = await createFamily();
    const seed = 202612;
    const task = buildStory(seed, 'lighthouse');
    const cmds = findEndingPath(task.scripts.lighthouse, 'lh-starlight');
    const steps = cmds.map((cmd, i) => [500 + i * 700, cmd]);
    const durationMs = 500 + cmds.length * 700 + 300;

    const validRec = activityRec(fam.member.id, {
      refId: 'story',
      activityVer: 2,
      seed,
      params: 'lighthouse',
      payload: { scriptId: 'lighthouse', steps },
      durationMs,
      score: 999999,
    });

    // 未通关 6-4 拒绝
    expect(
      (await fam.c.call('POST', '/api/sync', { records: [validRec] })).body.dropped[0].reason,
    ).toBe('activity locked');

    clearLesson(fam.member.id, '6-4');

    const badCmd = activityRec(fam.member.id, {
      refId: 'story',
      activityVer: 2,
      seed,
      params: 'lighthouse',
      payload: { scriptId: 'lighthouse', steps: [[500, 'cheat command']] },
      startedAt: T - 80_000,
      durationMs: 2000,
    });
    const badScript = activityRec(fam.member.id, {
      refId: 'story',
      activityVer: 2,
      seed,
      params: 'invalid-script',
      payload: { scriptId: 'lighthouse', steps },
      startedAt: T - 60_000,
      durationMs,
    });

    // 同时尝试伪造一个未到达的 story 结局徽章 lh-map
    const synced = await fam.c.call('POST', '/api/sync', {
      records: [badCmd, badScript, validRec],
      members: [
        {
          id: fam.member.id,
          badges: { 'story:lh-map': T, 'story:forged': T },
        },
      ],
    });
    expect(synced.status).toBe(200);
    expect(synced.body.dropped).toHaveLength(2);
    expect(synced.body.accepted).toHaveLength(1);

    const pull = (await fam.c.call('GET', '/api/pull?since=0')).body;
    expect(pull.records).toHaveLength(1);
    expect(pull.records[0].refId).toBe('story');
    expect(pull.records[0].activityPassed).toBe(true);
    expect(pull.records[0].score).toBeLessThan(1000);
    expect(pull.records[0].score).toBeGreaterThan(150);
    // 只有真实重放到达的 lh-starlight 结局被授予，伪造的 lh-map 与 forged 被忽略
    expect(Object.keys(pull.members[0].badges)).toEqual(['story:lh-starlight']);
    expect(coinsFor(pull.records, fam.member.id)).toBeGreaterThanOrEqual(10);

    // 重复提交低证据改写同一 clientId 不覆盖已接受记录
    const retry = await fam.c.call('POST', '/api/sync', {
      records: [{ ...validRec, ver: 2, payload: { scriptId: 'lighthouse', steps: [] } }],
    });
    expect(retry.body.accepted).toMatchObject([{ clientId: validRec.clientId, ver: 2 }]);
    expect((await fam.c.call('GET', `/api/pull?since=${pull.cursor}`)).body.records).toEqual([]);
  });
});
