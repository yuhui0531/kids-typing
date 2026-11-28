import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createServer } from 'node:http';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHandler } from './sync.mjs';

const CODE = 'ABCDEFGHJKLMNPQRSTUV2345';
const data = (n) => ({ app: 'kids-typing', version: 1, n });
let dir, server, base;

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'kt-sync-'));
  server = createServer(createHandler({ dataDir: dir }));
  await new Promise((r) => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}`;
});
afterAll(async () => {
  server.close();
  await rm(dir, { recursive: true, force: true });
});

const call = (method, body, code = CODE, origin) =>
  fetch(base + '/v1/data', {
    method,
    headers: {
      authorization: `Bearer ${code}`,
      'content-type': 'application/json',
      ...(origin && { origin }),
    },
    body: body && JSON.stringify(body),
  });

describe('sync server', () => {
  it('没数据时 rev 0；同步码格式不对 401', async () => {
    expect(await (await call('GET')).json()).toEqual({ rev: 0, data: null });
    expect((await call('GET', undefined, 'short')).status).toBe(401);
  });

  it('按版本号写入；旧版本号 409 并返回最新数据', async () => {
    expect(await (await call('PUT', { baseRev: 0, data: data(1) })).json()).toEqual({ rev: 1 });
    const stale = await call('PUT', { baseRev: 0, data: data(2) });
    expect(stale.status).toBe(409);
    expect((await stale.json()).data).toEqual(data(1));
    expect((await call('PUT', { baseRev: 1, data: data(2) })).status).toBe(200);
    expect((await (await call('GET')).json()).rev).toBe(2);
  });

  it('磁盘上不出现同步码本身', async () => {
    const files = await readdir(dir);
    expect(files.join()).not.toContain(CODE);
    expect(await readFile(join(dir, files[0]), 'utf8')).not.toContain(CODE);
  });

  it('只给允许的网站开 CORS；不是本应用的数据拒绝', async () => {
    const ok = await call('GET', undefined, CODE, 'https://yuhui0531.github.io');
    expect(ok.headers.get('access-control-allow-origin')).toBe('https://yuhui0531.github.io');
    const bad = await call('GET', undefined, CODE, 'https://evil.example');
    expect(bad.headers.get('access-control-allow-origin')).toBeNull();
    expect((await call('PUT', { baseRev: 2, data: { app: 'x' } })).status).toBe(400);
  });

  it('同一个 IP 一天最多新建 5 个家庭', async () => {
    const codes = [...'ABCDEFG'].map((x) => 'NEWFAMILYABCDEFGHJKLMNP' + x);
    const st = [];
    for (const c of codes) st.push((await call('PUT', { baseRev: 0, data: data(1) }, c)).status);
    // 前面的测试已经建过 1 个
    expect(st).toEqual([200, 200, 200, 200, 429, 429, 429]);
  });
});
