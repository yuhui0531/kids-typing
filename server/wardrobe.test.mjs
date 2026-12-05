// 通过进程内请求验证衣橱接口和入库结果。by AI.Coding
import { EventEmitter } from 'node:events';
import { Readable } from 'node:stream';
import { expect, it } from 'vitest';
import { createApp } from './app.mjs';
import { openDb } from './db.mjs';

it('上传和编辑旧穿戴时保存新部位，新穿戴校验部位及拥有记录', async () => {
  const now = Date.UTC(2026, 11, 5);
  const db = openDb(':memory:');
  try {
    const handle = createApp({ db, now: () => now });
    let token;
    // 使用真实的鉴权与路由处理器，进程内传送 JSON 请求和响应。
    const call = async (method, url, payload) => {
      const req = Object.assign(
        Readable.from(payload === undefined ? [] : [Buffer.from(JSON.stringify(payload))]),
        {
          method,
          url,
          headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
          socket: { remoteAddress: '127.0.0.1' },
        },
      );
      let status, body;
      const res = Object.assign(new EventEmitter(), {
        writeHead: (code) => (status = code),
        end: (json) => (body = json ? JSON.parse(json) : undefined),
      });
      await handle(req, res);
      return { status, body };
    };

    const registered = await call('POST', '/api/auth/register', {
      familyName: '衣橱测试',
      account: 'wardrobe-test',
      password: 'password1',
    });
    expect(registered.status).toBe(201);
    token = registered.body.token;
    expect((await call('PUT', '/api/pin', { pin: '1234', password: 'password1' })).status).toBe(
      200,
    );
    const added = await call('POST', '/api/members', { avatar: 'bear' });
    expect(added.status).toBe(201);
    const { id } = added.body;
    const path = `/api/members/${id}`;
    const outfit = {
      head: 'crown',
      face: 'round-glasses',
      neck: 'bow-tie',
      hand: 'balloon',
      color: 'starry-purple',
      keycap: 'rainbow-candy',
    };
    const owned = [
      'straw-hat',
      'goggles',
      'scarf',
      'headphones',
      'glow-blue',
      ...Object.values(outfit),
    ];
    const badges = Object.fromEntries(owned.map((item) => [`own:${item}`, now - 100]));
    const old = { head: 'goggles', prop: 'scarf', keycap: 'glow-blue' };
    db.prepare('UPDATE members SET settings_json=?, badges_json=? WHERE id=?').run(
      JSON.stringify({ ...added.body.settings, wear: old }),
      JSON.stringify(badges),
      id,
    );
    const pulled = async () => (await call('GET', '/api/pull')).body.members[0];
    const stored = () =>
      JSON.parse(db.prepare('SELECT settings_json FROM members WHERE id=?').get(id).settings_json)
        .wear;
    const patch = (wear) => call('PATCH', path, { settings: { wear } });
    const sync = async (wear, wearAt) =>
      (await call('POST', '/api/sync', { members: [{ id, wear, wearAt }] })).body.members[0];

    expect((await pulled()).settings.wear).toEqual({
      face: 'goggles',
      neck: 'scarf',
      keycap: 'glow-blue',
    });
    const synced = await sync({ head: 'goggles', prop: 'headphones' }, now - 80);
    expect(synced.settings.wear).toEqual({ face: 'goggles', head: 'headphones' });
    expect(stored()).toEqual(synced.settings.wear);
    expect(await sync({ hand: 'goggles' }, now - 70)).toMatchObject({
      settings: { wear: synced.settings.wear },
      wearAt: now - 80,
    });
    expect((await sync(outfit, now - 60)).settings.wear).toEqual(outfit);
    expect(stored()).toEqual(outfit);

    const legacy = await patch({ prop: 'headphones', head: 'straw-hat' });
    expect(legacy.status).toBe(200);
    expect(stored()).toEqual({ head: 'straw-hat' });
    expect(legacy.body.badges).toEqual(badges);

    for (const bad of [
      { head: 'balloon' },
      { face: 'unknown' },
      { color: 'lemon-yellow' },
      { hand: ['balloon'] },
      { extra: 'crown' },
      null,
    ]) {
      expect((await patch(bad)).status).toBe(400);
      expect(stored()).toEqual({ head: 'straw-hat' });
    }
    expect((await patch(outfit)).status).toBe(200);
    expect(stored()).toEqual(outfit);
    expect((await pulled()).settings.wear).toEqual(outfit);
    expect((await patch({})).status).toBe(200);
    expect(stored()).toEqual({});
  } finally {
    db.close();
  }
});
