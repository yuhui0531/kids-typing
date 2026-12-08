// 第二阶段集成与服务端防伪往返测试：海岛徽章、路书不可变版本与回执、阅读偏好/差事/展示板同步、局内证据往返。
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
import { buildShells } from '../src/activities/shells/logic';
import { buildShadowTask, SHADOW_VARIANTS } from '../src/activities/shadow-lab/logic';
import { buildProofread } from '../src/activities/proofread/logic';
import { ISLAND_BADGE_IDS } from '../src/content/island-badges';
import { LESSONS } from '../src/content/lessons';
import { makeBottle } from '../src/content/bottle';
import { POSTCARD, newMail, PARTS, totals, typeMail } from '../src/engine/postcard';
import { Session } from '../src/engine/session';
import { uploadShape } from '../src/store/family';

let T = Date.UTC(2026, 11, 8, 2); // 2026-12-08 10:00 UTC+8
let dir;
let server;
let base;
let db;
let request;
const errors = [];

/** 沙箱禁止监听时，将请求直接路由给真实 createApp 与 SQLite。 */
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
  dir = await mkdtemp(join(tmpdir(), 'kt-island-'));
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
    await fetch(`${base}/api/health`);
    request = fetch;
  } catch (error) {
    const code = error?.cause?.code ?? error?.code;
    if (code !== 'EPERM' && code !== 'EACCES') throw error;
    if (server?.listening) server.close();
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
  let token;
  const call = async (method, path, body, headers = {}) => {
    const res = await request(base + path, {
      method,
      headers: {
        origin: base,
        ...(body !== undefined && { 'content-type': 'application/json' }),
        ...(token && { authorization: `Bearer ${token}` }),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    const out = text ? JSON.parse(text) : undefined;
    if (typeof out?.token === 'string') token = out.token;
    return { status: res.status, body: out };
  };
  return { call };
}

let seq = 0;
async function createFamilyWithTwoMembers(name = `IslandFam${++seq}`) {
  const c = client();
  const account = `island${seq}_${Math.random().toString(36).slice(2, 6)}`;
  const reg = await c.call('POST', '/api/auth/register', {
    familyName: name,
    account,
    password: 'password1',
  });
  expect(reg.status).toBe(201);
  expect((await c.call('PUT', '/api/pin', { pin: '1234', password: 'password1' })).status).toBe(
    200,
  );
  const m1 = await c.call('POST', '/api/members', { avatar: 'bear', nickname: '大宝' });
  const m2 = await c.call('POST', '/api/members', { avatar: 'cat', nickname: '二宝' });
  expect(m1.status).toBe(201);
  expect(m2.status).toBe(201);
  return { c, familyId: reg.body.family.id, m1: m1.body, m2: m2.body };
}

function makeLessonRecord(memberId, lessonId, startedAt, extras = {}) {
  const lesson = LESSONS.find((l) => l.id === lessonId);
  const generated = lesson.imeGen
    ? lesson.imeGen(() => 0.1)
    : lesson.gen
      ? lesson.gen(() => 0.1, { learned: lesson.learned })
      : { text: lesson.text };
  const text = generated.text;
  const imeLens = generated.ime?.map((w) => w.hanzi.length);
  const s = new Session(text, {
    unit: lesson.unit,
    ...(imeLens && { ime: imeLens }),
  });
  for (let i = 0; i < text.length; i++) {
    s.press(text[i], i * 300);
  }
  const {
    activeMs,
    observations,
    breakdown: _b,
    correctChars: _c,
    ...summary
  } = s.summary(Infinity);
  return uploadShape(
    {
      ...summary,
      profileId: memberId,
      clientId: randomUUID(),
      ver: 1,
      kind: 'lesson',
      refId: lessonId,
      startedAt,
      durationMs: activeMs,
      medianMs: 300,
      scoreVer: 1,
      ...extras,
    },
    observations,
  );
}

function makeShellsRecord(memberId, startedAt, seed = 10, params = ['d', 's']) {
  const task = buildShells(seed, params, params);
  const payload = task.targets.map((key, idx) => [200 + idx * 300, key]);
  const durationMs = payload.at(-1)[0] + 100;
  return {
    memberId,
    clientId: randomUUID(),
    ver: 1,
    kind: 'activity',
    refId: 'shells',
    startedAt,
    durationMs,
    activeIntervals: [[startedAt, startedAt + durationMs]],
    complete: true,
    targetChars: payload.length,
    firstTryCorrect: payload.length,
    extraErrors: 0,
    accuracy: 1,
    cpm: 120,
    wpm: 0,
    maxCombo: 0,
    activityVer: 1,
    seed,
    params,
    payload,
  };
}

function makeShadowRecord(
  memberId,
  startedAt,
  { variantId, hintUsed = false, guidedSilhouette = 'fish', seed = 1 } = {},
) {
  const variant = SHADOW_VARIANTS.find((v) => v.variantId === variantId) ?? SHADOW_VARIANTS[0];
  const params = { guidedSilhouette, challengeVariantId: variant.variantId };
  const task = buildShadowTask(seed, params, { learnedKeys: ['f', 'j'] });
  const challengeSteps = [];
  let pos = variant.startPos;
  let stepAt = 400;
  while (pos !== variant.targetPos) {
    if (pos > variant.targetPos) {
      challengeSteps.push([stepAt, 'f']);
      pos--;
    } else {
      challengeSteps.push([stepAt, 'j']);
      pos++;
    }
    stepAt += 80;
  }
  const confirmedAt = stepAt + 50;
  const durationMs = confirmedAt + 50;
  return {
    memberId,
    clientId: randomUUID(),
    ver: 1,
    kind: 'activity',
    refId: 'shadow-lab',
    startedAt,
    durationMs,
    activeIntervals: [[startedAt, startedAt + durationMs]],
    complete: true,
    targetChars: 3 + challengeSteps.length,
    firstTryCorrect: 3 + challengeSteps.length,
    extraErrors: 0,
    accuracy: 1,
    cpm: 60,
    wpm: 0,
    maxCombo: 0,
    activityVer: 1,
    seed,
    params,
    payload: {
      predict: { question: task.predictQuestion, firstChoice: 'bigger', resolved: true },
      explore: {
        startPos: 5,
        steps: [
          [100, 'f'],
          [200, 'j'],
          [300, 'j'],
        ],
      },
      challenge: {
        variantId: variant.variantId,
        startPos: variant.startPos,
        targetPos: variant.targetPos,
        steps: challengeSteps,
        hintUsed,
        confirmedAt,
      },
    },
  };
}

function makeProofreadRecord(memberId, startedAt, { layer, seed = 1, unlockedKeys, ime = false }) {
  const ctx = { cleared: (id) => ime && id === '10-1', learnedKeys: unlockedKeys };
  const task = buildProofread(seed, { layer }, ctx);
  let at = 100;
  const entries = task.items.map((item) => {
    const a1 = { at, fieldId: item.diffFieldId, kind: 'pick' };
    at += 100;
    const a2 = { at, fieldId: item.diffFieldId, kind: 'submit', value: item.expectedValue };
    at += 100;
    return { itemId: item.id, actions: [a1, a2], hintUsed: false };
  });
  const durationMs = at + 100;
  return {
    memberId,
    clientId: randomUUID(),
    ver: 1,
    kind: 'activity',
    refId: 'proofread',
    startedAt,
    durationMs,
    activeIntervals: [[startedAt, startedAt + durationMs]],
    complete: true,
    targetChars: 10,
    firstTryCorrect: 10,
    extraErrors: 0,
    accuracy: 1,
    cpm: 60,
    wpm: 0,
    maxCombo: 0,
    activityVer: 1,
    seed,
    params: { layer },
    payload: { entries },
  };
}

function makePostcardRecord(memberId, startedAt) {
  const bottle = makeBottle(123, 1);
  const draft = newMail(bottle, { runId: randomUUID(), startedAt, profileId: memberId }, []);
  let cursorAt = startedAt;
  for (const part of PARTS) {
    const text = part === 'reply' ? bottle.replies[0] : bottle[part];
    for (let i = 0; i < text.length; i++) {
      cursorAt += 120;
      typeMail(draft, part, text, text[i], 120, cursorAt);
    }
  }
  const postcard = {
    edition: draft.edition,
    seed: draft.seed,
    choice: draft.choice,
    parts: draft.parts,
  };
  const t = totals(postcard);
  return {
    memberId,
    clientId: draft.run.runId,
    ver: 1,
    kind: 'drill',
    refId: POSTCARD,
    startedAt,
    durationMs: t.ms,
    complete: true,
    targetChars: t.chars,
    firstTryCorrect: t.first,
    extraErrors: t.extra,
    accuracy: t.accuracy,
    cpm: 0,
    wpm: 0,
    maxCombo: draft.best,
    postcard,
    mailEvidence: { v: 1, startedAt, inputs: draft.inputs },
    perKey: {},
    obs: [],
  };
}

describe('海岛徽章服务端防伪与 8 枚全链路发放', () => {
  it('拒绝无凭证伪造的海岛徽章与越权展示板', async () => {
    const { c, m1 } = await createFamilyWithTwoMembers();
    const forgedBadges = Object.fromEntries(ISLAND_BADGE_IDS.map((id) => [id, T - 5000]));
    const sync = await c.call('POST', '/api/sync', {
      members: [
        {
          id: m1.id,
          games: {},
          badges: { ...forgedBadges, 'first-lesson': T - 6000 },
          sound: true,
          soundAt: 1,
          showcase: ['island-shell-postman', 'own:hat'],
          showcaseAt: T - 1000,
        },
      ],
    });
    expect(sync.status).toBe(200);
    const ack = sync.body.members[0];
    expect(ack.badges['first-lesson']).toBe(T - 6000);
    for (const id of ISLAND_BADGE_IDS) {
      expect(ack.badges[id]).toBeUndefined();
    }
    expect(ack.showcase).toBeUndefined();

    const pull = await c.call('GET', '/api/pull?since=0');
    expect(pull.status).toBe(200);
    const pulled = pull.body.members.find((m) => m.id === m1.id);
    for (const id of ISLAND_BADGE_IDS) {
      expect(pulled.badges[id]).toBeUndefined();
    }
    expect(pulled.showcase).toBeUndefined();
  });

  it('真实记录与路书同步后自动发放全部 8 枚海岛徽章，重复同步不重复发', async () => {
    const { c, familyId, m1 } = await createFamilyWithTwoMembers();
    const t0 = T - 3_000_000;
    const allKeys = LESSONS.find((l) => l.id === '10-1').learned;
    // 解锁到 10-1（包含 1-1, 1-3, 3-6, 5-2, 10-1 等，彼此间隔 60s 避免时间重叠）
    const unlocks = ['1-1', '1-3', '3-6', '5-2', '10-1'].map((id, i) =>
      makeLessonRecord(m1.id, id, t0 + i * 60_000),
    );
    const syncUnlocks = await c.call('POST', '/api/sync', { records: unlocks });
    expect(syncUnlocks.status).toBe(200);
    expect(syncUnlocks.body.accepted).toHaveLength(unlocks.length);
    const afterUnlocks = t0 + 360_000;

    // 1. 贝壳辨键 (island-shell-postman) + 2. 海岛尝鲜家 (需要 3 种单人出海练习)
    const shellsRec = makeShellsRecord(m1.id, afterUnlocks);
    // 3. 影子实验船第 1 轮（带提示）-> island-light-observer
    const shadow1 = makeShadowRecord(m1.id, afterUnlocks + 60_000, {
      variantId: 'shadow:shell:s7:t3',
      hintUsed: true,
      seed: 1,
    });
    // 4. 影子实验船第 2 轮（同变式重开无提示！不能拿 island-shadow-transfer）
    const shadowSameVariant = makeShadowRecord(m1.id, afterUnlocks + 120_000, {
      variantId: 'shadow:shell:s7:t3',
      hintUsed: false,
      seed: 2,
    });
    // 5. 影子实验船第 3 轮（换新变式无提示 -> 拿到 island-shadow-transfer）
    const shadowTransfer = makeShadowRecord(m1.id, afterUnlocks + 180_000, {
      variantId: 'shadow:crab:s3:t6',
      hintUsed: false,
      seed: 3,
    });
    // 6. 海风校对员：数量层 -> island-number-lens；中文词义层 -> island-meaning-detective
    const proofQty = makeProofreadRecord(m1.id, afterUnlocks + 240_000, {
      layer: 'quantity',
      seed: 4,
      unlockedKeys: allKeys,
    });
    const proofSem = makeProofreadRecord(m1.id, afterUnlocks + 300_000, {
      layer: 'semantic',
      seed: 5,
      unlockedKeys: allKeys,
      ime: true,
    });
    // 7. 漂流瓶（计入海岛尝鲜家）
    const mailRec = makePostcardRecord(m1.id, afterUnlocks + 360_000);

    // 8. 领航员路书：修路书 (island-route-fixer) + 写路书 (island-route-author)
    const rbFixId = randomUUID();
    const rbAuthorId = randomUUID();
    const syncMain = await c.call('POST', '/api/sync', {
      familyItems: [
        {
          id: rbFixId,
          familyId,
          memberId: m1.id,
          type: 'routebook',
          ver: 1,
          createdAt: afterUnlocks + 420_000,
          updatedAt: afterUnlocks + 420_000,
          deleted: false,
          json: {
            kind: 'routebook',
            rootId: 'rb-fix-root',
            rev: 1,
            mapSeed: 0,
            mapKind: 'fix-xiaoba',
            rulesVer: 1,
            title: '修好了小八拐弯',
            lines: ['turn right', 'go 3', 'turn left', 'go 3'],
            mode: 'repair',
            repairedFrom: ['turn right', 'go 3', 'turn right', 'go 3'],
            outcome: { reachedGoal: true, reachedStep: 4, totalLines: 4 },
          },
        },
        {
          id: rbAuthorId,
          familyId,
          memberId: m1.id,
          type: 'routebook',
          ver: 1,
          createdAt: t0 + 420_000,
          updatedAt: t0 + 420_000,
          deleted: false,
          json: {
            kind: 'routebook',
            rootId: 'rb-author-root',
            rev: 1,
            mapSeed: 0,
            mapKind: 'starter',
            rulesVer: 1,
            title: '直航小路书',
            lines: ['go 4'],
            mode: 'author',
            outcome: { reachedGoal: true, reachedStep: 1, totalLines: 1 },
          },
        },
      ],
      records: [shellsRec, shadow1, shadowSameVariant, shadowTransfer, proofQty, proofSem, mailRec],
    });
    expect(syncMain.status).toBe(200);
    expect(syncMain.body.dropped).toEqual([]);
    expect(syncMain.body.familyItems.every((a) => !a.reason)).toBe(true);

    const pull1 = await c.call('GET', '/api/pull?since=0');
    expect(pull1.status).toBe(200);
    const member1 = pull1.body.members.find((m) => m.id === m1.id);
    for (const id of ISLAND_BADGE_IDS) {
      expect(member1.badges[id]).toBeTypeOf('number');
    }
    const cursorAfter = pull1.body.cursor;

    // 重复同步同一批活动记录和路书条目：幂等不报错，也不重复触发更新
    const dupSync = await c.call('POST', '/api/sync', {
      familyItems: [syncMain.body.familyItems[0].item],
      records: [shellsRec, shadowTransfer],
    });
    expect(dupSync.status).toBe(200);
    expect(dupSync.body.accepted).toHaveLength(2);
    const pull2 = await c.call('GET', `/api/pull?since=${cursorAfter}`);
    expect(pull2.body.members).toEqual([]);
  });

  it('影子同变式重开不授迁移章，可疑/重叠记录不发海岛徽章', async () => {
    const { c, m1 } = await createFamilyWithTwoMembers();
    const t0 = T - 500_000;
    await c.call('POST', '/api/sync', {
      records: [makeLessonRecord(m1.id, '1-1', t0)],
    });
    const s1 = makeShadowRecord(m1.id, t0 + 60_000, {
      variantId: 'shadow:shell:s7:t3',
      hintUsed: true,
      seed: 1,
    });
    const s2 = makeShadowRecord(m1.id, t0 + 90_000, {
      variantId: 'shadow:shell:s7:t3',
      hintUsed: false,
      seed: 2,
    });
    // 重叠时间线的贝壳记录应被判 suspicious=1，不发 island-shell-postman
    const overlappingShells = makeShellsRecord(m1.id, t0 + 90_500);
    const sync = await c.call('POST', '/api/sync', {
      records: [s1, s2, overlappingShells],
    });
    expect(sync.status).toBe(200);
    const pull = await c.call('GET', '/api/pull?since=0');
    const member = pull.body.members.find((m) => m.id === m1.id);
    expect(member.badges['island-light-observer']).toBeTypeOf('number');
    expect(member.badges['island-shadow-transfer']).toBeUndefined();
    expect(member.badges['island-shell-postman']).toBeUndefined();
  });

  it('看提示后重来同题完成并同步不发独立徽章；换未见变式独立完成才发', async () => {
    const { c, m1 } = await createFamilyWithTwoMembers('ShadowHintRestart');
    const t0 = T - 1_200_000;
    await c.call('POST', '/api/sync', {
      records: [makeLessonRecord(m1.id, '1-1', t0)],
    });

    // 1) 看过提示后整局重来（无完成记录），本机通过 member.variantExposure 同步曝光事实
    await c.call('POST', '/api/sync', {
      members: [
        {
          id: m1.id,
          variantExposure: {
            'shadow:shell:s7:t3': {
              concept: 'shadow-size',
              firstSeenAt: t0 + 30_000,
              hintExposed: true,
            },
          },
        },
      ],
    });

    // 2) 同变式重开后不用提示完成（仅先有引导记录 + 重来同题），同步后绝不发 island-shadow-transfer
    const guidedRun = makeShadowRecord(m1.id, t0 + 60_000, {
      variantId: 'shadow:crab:s3:t6',
      hintUsed: true,
      seed: 1,
    });
    const restartedSameRun = makeShadowRecord(m1.id, t0 + 120_000, {
      variantId: 'shadow:shell:s7:t3',
      hintUsed: false,
      seed: 2,
    });
    await c.call('POST', '/api/sync', { records: [guidedRun, restartedSameRun] });
    const pull1 = await c.call('GET', '/api/pull?since=0');
    const mAfterSame = pull1.body.members.find((m) => m.id === m1.id);
    expect(mAfterSame.badges['island-shadow-transfer']).toBeUndefined();

    // 3) 换一个未见变式独立完成并同步，才发放 island-shadow-transfer
    const freshVariantId = SHADOW_VARIANTS[2].variantId;
    expect(freshVariantId).not.toBe('shadow:shell:s7:t3');
    expect(freshVariantId).not.toBe('shadow:crab:s3:t6');
    const freshVariantRun = makeShadowRecord(m1.id, t0 + 180_000, {
      variantId: freshVariantId,
      hintUsed: false,
      seed: 3,
    });
    await c.call('POST', '/api/sync', { records: [freshVariantRun] });
    const pull2 = await c.call('GET', '/api/pull?since=0');
    const mAfterFresh = pull2.body.members.find((m) => m.id === m1.id);
    expect(mAfterFresh.badges['island-shadow-transfer']).toBeTypeOf('number');
  });
});

describe('路书不可变版本、家庭隔离、防自留与防重复回执', () => {
  it('作者写 v2 后旧回执仍绑定 v1；同成员不能自留路书或重复回执；跨家庭拒绝', async () => {
    const famA = await createFamilyWithTwoMembers('FamA');
    const famB = await createFamilyWithTwoMembers('FamB');
    const t0 = T - 300_000;

    // 解锁 3-6（3-6 本身耗时约 30s，之后留出间隔）
    await famA.c.call('POST', '/api/sync', {
      records: [makeLessonRecord(famA.m1.id, '3-6', t0), makeLessonRecord(famA.m2.id, '3-6', t0)],
    });

    const rbV1Id = randomUUID();
    const rbV2Id = randomUUID();
    const receiptId = randomUUID();
    const dupReceiptId = randomUUID();
    const after36 = t0 + 60_000;

    // 作者 m1 发布 v1 路书并提交 creative 记录
    const v1Json = {
      kind: 'routebook',
      rootId: 'route-root-1',
      rev: 1,
      mapSeed: 0,
      mapKind: 'starter',
      rulesVer: 1,
      title: '第一版航线',
      lines: ['go 4'],
      mode: 'author',
      targetMemberId: famA.m2.id,
      outcome: { reachedGoal: true, reachedStep: 1, totalLines: 1 },
    };
    const resV1 = await famA.c.call('POST', '/api/sync', {
      familyItems: [
        {
          id: rbV1Id,
          familyId: famA.familyId,
          memberId: famA.m1.id,
          type: 'routebook',
          ver: 1,
          createdAt: after36,
          updatedAt: after36,
          deleted: false,
          json: v1Json,
        },
      ],
      records: [
        {
          memberId: famA.m1.id,
          clientId: rbV1Id,
          ver: 1,
          kind: 'activity',
          refId: 'route-book',
          startedAt: after36,
          durationMs: 2000,
          activeIntervals: [[after36, after36 + 2000]],
          complete: true,
          targetChars: 3,
          firstTryCorrect: 3,
          extraErrors: 0,
          accuracy: 1,
          cpm: 90,
          wpm: 0,
          maxCombo: 0,
          activityVer: 1,
          seed: 1,
          params: null,
          payload: rbV1Id,
        },
      ],
    });
    expect(resV1.status).toBe(200);
    expect(resV1.body.familyItems[0].reason).toBeUndefined();
    expect(resV1.body.accepted).toHaveLength(1);

    // 禁止同成员给自己定向留路书，也禁止跨家庭成员作为 targetMemberId
    const badTargets = await famA.c.call('POST', '/api/sync', {
      familyItems: [
        {
          id: randomUUID(),
          familyId: famA.familyId,
          memberId: famA.m1.id,
          type: 'routebook',
          ver: 1,
          createdAt: t0 + 25_000,
          updatedAt: t0 + 25_000,
          deleted: false,
          json: { ...v1Json, targetMemberId: famA.m1.id },
        },
        {
          id: randomUUID(),
          familyId: famA.familyId,
          memberId: famA.m1.id,
          type: 'routebook',
          ver: 1,
          createdAt: t0 + 26_000,
          updatedAt: t0 + 26_000,
          deleted: false,
          json: { ...v1Json, targetMemberId: famB.m1.id },
        },
      ],
    });
    expect(badTargets.body.familyItems[0].reason).toBe('bad family item content');
    expect(badTargets.body.familyItems[1].reason).toBe('bad family item content');

    // 收件人 m2 对 v1 发回执成功；作者 m1 给自己发回执失败；m2 重复对同一 routeItemId 发第二份回执失败
    const receiptJson = {
      kind: 'routebook-receipt',
      routeItemId: rbV1Id,
      rootId: 'route-root-1',
      routeRev: 1,
      authorId: famA.m1.id,
      followedLines: ['go 4'],
      reachedGoal: true,
      reachedStep: 1,
      note: 'v1 到港啦',
    };
    const receiptSync = await famA.c.call('POST', '/api/sync', {
      familyItems: [
        {
          id: receiptId,
          familyId: famA.familyId,
          memberId: famA.m2.id,
          type: 'routebook-receipt',
          ver: 1,
          createdAt: t0 + 30_000,
          updatedAt: t0 + 30_000,
          deleted: false,
          json: receiptJson,
        },
        {
          id: randomUUID(),
          familyId: famA.familyId,
          memberId: famA.m1.id,
          type: 'routebook-receipt',
          ver: 1,
          createdAt: t0 + 31_000,
          updatedAt: t0 + 31_000,
          deleted: false,
          json: receiptJson,
        },
        {
          id: dupReceiptId,
          familyId: famA.familyId,
          memberId: famA.m2.id,
          type: 'routebook-receipt',
          ver: 1,
          createdAt: t0 + 32_000,
          updatedAt: t0 + 32_000,
          deleted: false,
          json: receiptJson,
        },
      ],
    });
    expect(receiptSync.body.familyItems[0].reason).toBeUndefined();
    expect(receiptSync.body.familyItems[1].reason).toBe('bad family item content');
    expect(receiptSync.body.familyItems[2].reason).toBe('routebook receipt already exists');

    // 跨家庭 B 不能对家庭 A 的路书发回执，也拉不到家庭 A 的路书
    const crossFam = await famB.c.call('POST', '/api/sync', {
      familyItems: [
        {
          id: randomUUID(),
          familyId: famB.familyId,
          memberId: famB.m1.id,
          type: 'routebook-receipt',
          ver: 1,
          createdAt: t0 + 35_000,
          updatedAt: t0 + 35_000,
          deleted: false,
          json: receiptJson,
        },
      ],
    });
    expect(crossFam.body.familyItems[0].reason).toBe('bad family item content');
    const pullB = await famB.c.call('GET', '/api/pull?since=0');
    expect(pullB.body.familyItems).toEqual([]);

    // 作者 m1 发布不可变 v2（新 ID，同 rootId，rev: 2），旧回执仍绑定 v1
    const resV2 = await famA.c.call('POST', '/api/sync', {
      familyItems: [
        {
          id: rbV2Id,
          familyId: famA.familyId,
          memberId: famA.m1.id,
          type: 'routebook',
          ver: 1,
          createdAt: t0 + 40_000,
          updatedAt: t0 + 40_000,
          deleted: false,
          json: {
            ...v1Json,
            rev: 2,
            title: '第二版航线',
            lines: ['go 2', 'go 2'],
            outcome: { reachedGoal: true, reachedStep: 2, totalLines: 2 },
          },
        },
      ],
    });
    expect(resV2.body.familyItems[0].reason).toBeUndefined();

    const pullA = await famA.c.call('GET', '/api/pull?since=0');
    const v1Pulled = pullA.body.familyItems.find((i) => i.id === rbV1Id);
    const v2Pulled = pullA.body.familyItems.find((i) => i.id === rbV2Id);
    const receiptPulled = pullA.body.familyItems.find((i) => i.id === receiptId);
    expect(v1Pulled.json.rev).toBe(1);
    expect(v2Pulled.json.rev).toBe(2);
    expect(receiptPulled.json.routeItemId).toBe(rbV1Id);
    expect(receiptPulled.json.routeRev).toBe(1);
    expect(receiptPulled.json.followedLines).toEqual(['go 4']);

    // 家长 PIN 下允许清理 routebook 与 routebook-receipt
    const cleanup = await famA.c.call('POST', '/api/sync', {
      familyItems: [
        {
          id: receiptId,
          familyId: famA.familyId,
          memberId: famA.m1.id,
          type: 'routebook-receipt',
          ver: 2,
          createdAt: t0 + 30_000,
          updatedAt: T,
          deleted: true,
          json: null,
        },
      ],
    });
    expect(cleanup.body.familyItems[0].reason).toBeUndefined();
    expect(cleanup.body.familyItems[0].item.deleted).toBe(true);
  });
});

describe('readingMode / errands / showcase 多设备合并与 unhintedKeys/sessionConfusions 往返', () => {
  it('readingMode、errands 与 showcase 按成员隔离合并并返回 ack', async () => {
    const { c, m1, m2 } = await createFamilyWithTwoMembers();
    // 家长 PATCH 设置 readingMode
    const patched = await c.call('PATCH', `/api/members/${m1.id}`, {
      settings: { readingMode: 'visual' },
    });
    expect(patched.status).toBe(200);
    expect(patched.body.settings.readingMode).toBe('visual');
    expect(patched.body.readingModeAt).toBeTypeOf('number');

    // 设备 1 上传 m1 勋章、errands、showcase（推进服务端时钟以模拟稍后同步）
    T += 1000;
    const sync1 = await c.call('POST', '/api/sync', {
      members: [
        {
          id: m1.id,
          games: {},
          badges: { 'first-lesson': T - 10_000, comeback: T - 9000 },
          sound: true,
          soundAt: 1,
          readingMode: 'short',
          readingModeAt: patched.body.readingModeAt + 100,
          errands: { done: { shells: 2000 }, dismissedDay: { 'milestone:beat': '2026-12-08' } },
          errandsAt: T - 5000,
          showcase: ['first-lesson', 'comeback'],
          showcaseAt: T - 5000,
        },
      ],
    });
    expect(sync1.status).toBe(200);
    expect(sync1.body.members[0]).toMatchObject({
      id: m1.id,
      settings: { readingMode: 'short' },
      errands: { done: { shells: 2000 }, dismissedDay: { 'milestone:beat': '2026-12-08' } },
      showcase: ['first-lesson', 'comeback'],
    });

    // 设备 2 离线更早完成了 shells (1200) 和 beat (3000)，且有更新的 dismissedDay
    const sync2 = await c.call('POST', '/api/sync', {
      members: [
        {
          id: m1.id,
          games: {},
          badges: {},
          sound: true,
          soundAt: 1,
          errands: {
            done: { shells: 1200, beat: 3000 },
            dismissedDay: { 'milestone:dive': '2026-12-08' },
          },
          errandsAt: T - 1000,
          showcase: ['comeback'],
          showcaseAt: T - 1000,
        },
      ],
    });
    expect(sync2.status).toBe(200);
    expect(sync2.body.members[0].errands).toEqual({
      done: { shells: 1200, beat: 3000 },
      dismissedDay: { 'milestone:dive': '2026-12-08' },
    });
    expect(sync2.body.members[0].showcase).toEqual(['first-lesson', 'comeback'].slice(1));

    // m2 完全不受 m1 的 readingMode / errands / showcase 影响
    const pull = await c.call('GET', '/api/pull?since=0');
    const pulledM1 = pull.body.members.find((m) => m.id === m1.id);
    const pulledM2 = pull.body.members.find((m) => m.id === m2.id);
    expect(pulledM1.settings.readingMode).toBe('short');
    expect(pulledM1.errands.done).toEqual({ shells: 1200, beat: 3000 });
    expect(pulledM1.showcase).toEqual(['comeback']);
    expect(pulledM2.settings.readingMode).toBeUndefined();
    expect(pulledM2.errands).toBeUndefined();
    expect(pulledM2.showcase).toBeUndefined();
  });

  it('unhintedKeys、alwaysHint 与 sessionConfusions 经 /api/sync 到 /api/pull 往返保真并拦截超大异常载荷', async () => {
    const { c, m1 } = await createFamilyWithTwoMembers();
    const t0 = T - 100_000;
    const validRec = makeLessonRecord(m1.id, '1-1', t0, {
      alwaysHint: false,
      unhintedKeys: { f: 12, j: 10 },
      sessionConfusions: { d: { s: 2 } },
    });
    const oversizedKeys = Object.fromEntries(Array.from({ length: 205 }, (_, i) => [`k${i}`, 1]));
    const badRec1 = makeLessonRecord(m1.id, '1-1', t0 + 20_000, {
      unhintedKeys: oversizedKeys,
    });
    const badRec2 = makeLessonRecord(m1.id, '1-1', t0 + 40_000, {
      alwaysHint: 'yes',
    });
    const badRec3 = makeLessonRecord(m1.id, '1-1', t0 + 60_000, {
      sessionConfusions: { f: { tooLongKey: 1 } },
    });

    const sync = await c.call('POST', '/api/sync', {
      records: [validRec, badRec1, badRec2, badRec3],
    });
    expect(sync.status).toBe(200);
    expect(sync.body.accepted.map((a) => a.clientId)).toEqual([validRec.clientId]);
    expect(sync.body.dropped.map((d) => d.reason)).toEqual([
      'bad unhintedKeys',
      'bad alwaysHint',
      'bad sessionConfusions',
    ]);

    const pull = await c.call('GET', '/api/pull?since=0');
    const pulledRec = pull.body.records.find((r) => r.clientId === validRec.clientId);
    expect(pulledRec.alwaysHint).toBe(false);
    expect(pulledRec.unhintedKeys).toEqual({ f: 12, j: 10 });
    expect(pulledRec.sessionConfusions).toEqual({ d: { s: 2 } });
  });
});
