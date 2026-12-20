// 通过本机 IndexedDB 与进程内家庭服务验证多成员换装。by AI.Coding
import 'fake-indexeddb/auto';
import { EventEmitter } from 'node:events';
import { Readable } from 'node:stream';
import { expect, it, vi } from 'vitest';
import { createApp } from './app.mjs';
import { openDb } from './db.mjs';
import { emptyProgress } from '../src/engine/progress';
import { familyDbName, openDb as openLocal } from '../src/store/db';
import { api, pullFamily, pushOutbox, setFamilyHeader, setToken } from '../src/store/family';
import { MissingProfileError, Repo } from '../src/store/repo';

/** 走真实请求头、成员合并和 SQLite，但不发送网络请求。 */
function inProcess(handle) {
  return async (url, { method, headers, body }) => {
    const req = Object.assign(Readable.from(body ? [Buffer.from(body)] : []), {
      method,
      url,
      headers,
      socket: { remoteAddress: '127.0.0.1' },
    });
    let status, payload;
    await handle(
      req,
      Object.assign(new EventEmitter(), {
        writeHead: (code) => (status = code),
        end: (data) => (payload = data),
      }),
    );
    return new Response(payload, { status });
  };
}

const invalid = [
  null,
  [],
  { keyboard: 12 },
  { island: -1 },
  { mascot: 1.5 },
  { difficulty: 2 },
  { tone: 4 },
  { sound: true },
  { island: '0' },
  { keyboard: 1, wear: {} },
  { constructor: 1 },
];

it('本机按家庭和档案隔离，改装、还原和迟到的旧确认互不覆盖', async () => {
  const first = new Repo(await openLocal({}, familyDbName('style-local-a')));
  const second = new Repo(await openLocal({}, familyDbName('style-local-b')));
  const profile = {
    id: 'child',
    avatar: 'bear',
    createdAt: 1,
    settings: { sound: false, voice: true, animations: false, wear: { head: 'crown' } },
    badges: { 'own:crown': 5 },
  };
  try {
    await first.updateProfile(profile);
    await second.updateProfile(profile);
    await expect(first.setIslandStyle('absent', {})).rejects.toThrow(MissingProfileError);
    for (const style of invalid)
      await expect(first.setIslandStyle(profile.id, style)).rejects.toThrow();
    expect(await first.listDirtyMembers()).toHaveLength(0);
    const original = await first.setIslandStyle(profile.id, { keyboard: 0, sound: 1 });
    const pending = await first.listDirtyMembers();
    const next = await first.setIslandStyle(profile.id, {});
    expect(next.islandStyleAt).toBeGreaterThan(original.islandStyleAt);
    await first.confirmMemberState(pending, [original]);
    await first.mergeProfile({ ...original, name: '换名字' });
    await first.confirmMemberState(await first.listDirtyMembers(), [profile]);
    expect((await first.listProfiles())[0]).toMatchObject({
      ...profile,
      name: '换名字',
      islandStyle: {},
      islandStyleAt: next.islandStyleAt,
    });
    expect(await first.listDirtyMembers()).toHaveLength(1);
    expect((await second.listProfiles())[0]).toEqual(profile);
    expect(await second.listDirtyMembers()).toHaveLength(0);
  } finally {
    first.db.close();
    second.db.close();
  }
});

const password = 'example1234';
/** 在内存库注册独立的测试家庭，并进入家长模式。 */
async function register(account) {
  setToken(undefined);
  setFamilyHeader(undefined);
  const auth = await api('POST', '/api/auth/register', { account, familyName: account, password });
  setToken(auth.token);
  setFamilyHeader(auth.family.id);
  await api('PUT', '/api/pin', { pin: '1234', password });
  return auth;
}

it('家庭真实同步同名的三位孩子，旧客户端、家长设置和跨家庭成员不会清除新偏好', async () => {
  const db = openDb(':memory:');
  vi.stubGlobal('fetch', inProcess(createApp({ db })));
  const a = new Repo(await openLocal({}, 'island-style-client-a'));
  const b = new Repo(await openLocal({}, 'island-style-client-b'));
  try {
    const auth = await register('style-family-one');
    const members = [];
    for (const avatar of ['bear', 'cat', 'fox']) {
      members.push(await api('POST', '/api/members', { nickname: '小海', avatar }));
    }
    // 新登录的会话没有家长 PIN，可以换装，但不能写入家长设置。
    const child = await api('POST', '/api/auth/login', { account: auth.family.account, password });
    setToken(child.token);
    await pullFamily(a);
    const styles = [
      { keyboard: 0, island: 1, tone: 3 },
      { mascot: 1, sound: 3, difficulty: 1 },
    ];
    for (let n = 0; n < 2; n++) await a.setIslandStyle(members[n].id, styles[n]);
    await pushOutbox(a);
    expect(await a.listDirtyMembers()).toHaveLength(0);
    await pullFamily(b);
    const rows = await b.listProfiles();
    const [first, other, untouched] = members.map((m) => rows.find((p) => p.id === m.id));
    expect(first.islandStyle).toEqual(styles[0]);
    expect(other.islandStyle).toEqual(styles[1]);
    expect(untouched).not.toHaveProperty('islandStyle');
    expect(other.settings).toEqual(members[1].settings);
    const { id } = first;
    await expect(
      api('PATCH', '/api/members/' + id, { settings: { handDemo: false } }),
    ).rejects.toMatchObject({ code: 'pin required' });
    setToken(auth.token);
    const edit = await api('PATCH', '/api/members/' + id, { settings: { handDemo: false } });
    expect(edit.islandStyle).toEqual(styles[0]);
    setToken(child.token);
    const changes = [
      { id, settings: { handDemo: true } },
      { id, islandStyleAt: 1, islandStyle: {} },
      { id, islandStyleAt: Date.now() + 1 },
      ...invalid.map((islandStyle) => ({ id, islandStyle, islandStyleAt: Date.now() + 1 })),
    ];
    const ack = await api('POST', '/api/sync', { members: changes });
    expect(ack.members).toHaveLength(changes.length);
    for (const entry of ack.members) expect(entry.islandStyle).toEqual(styles[0]);
    setToken(auth.token);
    const exported = await api('GET', '/api/members/' + id + '/export');
    expect(exported.profiles[0]).toMatchObject({
      settings: { handDemo: false },
      islandStyle: styles[0],
      islandStyleAt: first.islandStyleAt,
    });
    await register('style-family-two');
    const cross = await api('POST', '/api/sync', {
      members: [{ id, islandStyleAt: Date.now(), islandStyle: { island: 3 } }],
    });
    expect(cross.members).toEqual([]);
    setToken(auth.token);
    setFamilyHeader(auth.family.id);
    await pullFamily(a);
    expect((await a.listProfiles()).find((p) => p.id === id).islandStyle).toEqual(styles[0]);
    await b.setIslandStyle(id, {});
    await pushOutbox(b);
    await pullFamily(a);
    expect((await a.listProfiles()).find((p) => p.id === id)).toMatchObject({
      islandStyle: {},
      settings: { handDemo: false },
    });
  } finally {
    setToken(undefined);
    setFamilyHeader(undefined);
    vi.unstubAllGlobals();
    a.db.close();
    b.db.close();
    db.close();
  }
});

it('海岛接力只接收本家庭成员的当前棒，拒绝跨家庭队友和代打', async () => {
  const db = openDb(':memory:');
  vi.stubGlobal('fetch', inProcess(createApp({ db })));
  try {
    const addChild = (avatar) => api('POST', '/api/members', { nickname: '小海', avatar });
    await register('relay-family-one');
    const outsider = await addChild('bear');
    await register('relay-family-two');
    const runner = await addChild('bear');
    const teammate = await addChild('cat');
    const startedAt = Date.now() - 10000;
    db.prepare(
      'INSERT INTO progress (member_id,lesson_id,data_json,updated_at) VALUES (?,?,?,?)',
    ).run(
      runner.id,
      '1-1',
      JSON.stringify({ ...emptyProgress(), firstPassedAt: startedAt - 1, stars: 1 }),
      startedAt,
    );
    const entry = (partner, leg) => ({
      memberId: runner.id,
      kind: 'activity',
      refId: 'islands',
      clientId: crypto.randomUUID(),
      ver: 1,
      activityVer: 1,
      seed: 5,
      startedAt,
      durationMs: 1000,
      complete: true,
      targetChars: 4,
      firstTryCorrect: 4,
      extraErrors: 0,
      accuracy: 1,
      cpm: 240,
      wpm: 0,
      maxCombo: 0,
      params: {
        island: 0,
        level: 0,
        difficulty: 0,
        relay: { id: crypto.randomUUID(), members: [runner.id, partner.id], leg },
      },
      payload: [...'fjfj'].map((key, i) => [200 * (i + 1), key]),
    });
    const foreign = entry(outsider, 0);
    const wrongLeg = entry(teammate, 1);
    const valid = entry(teammate, 0);
    // 上传的统计列故意保留全对。首键和第二键各按错两次，由服务端按证据更正。
    valid.payload = [...'xxfffjfj'].map((key, i) => [100 * (i + 1), key]);
    const result = await api('POST', '/api/sync', { records: [foreign, wrongLeg, valid] });
    expect(result.accepted).toEqual([{ memberId: runner.id, clientId: valid.clientId, ver: 1 }]);
    expect(result.dropped).toEqual(
      [foreign, wrongLeg].map(({ memberId, clientId }) => ({
        memberId,
        clientId,
        reason: 'bad activity params',
      })),
    );
    expect(
      db.prepare('SELECT client_id, first_try_correct, extra_errors, accuracy FROM records').all(),
    ).toEqual([
      { client_id: valid.clientId, first_try_correct: 2, extra_errors: 2, accuracy: 0.5 },
    ]);
  } finally {
    setToken(undefined);
    setFamilyHeader(undefined);
    vi.unstubAllGlobals();
    db.close();
  }
});
