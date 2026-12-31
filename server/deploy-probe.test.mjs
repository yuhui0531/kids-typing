// 验证部署探针及时拒绝故障 HTTP 和错误后台产物。by AI.Coding
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { probePublic } from '../deploy/probe.mjs';

it('部署探针拒绝 503、错误版本、跨域缺失、分片内容或响应类型错误', async () => {
  const dist = await mkdtemp(join(tmpdir(), 'kt-probe-'));
  try {
    const html = '<script type="module" src="/admin/assets/admin.js"></script>';
    const js = 'console.log("admin")';
    await mkdir(join(dist, 'assets'));
    await writeFile(join(dist, 'index.html'), html);
    await writeFile(join(dist, 'assets', 'admin.js'), js);
    const base = 'https://deploy.invalid';
    const origin = 'https://yuhui0531.github.io';
    /** 使用合成 HTTP 响应，覆盖公网探针整体路径。 */
    const respond = (inject) => async (url, options) => {
      const override = inject?.(url.pathname, options);
      if (override) return override;
      if (url.pathname === '/api/health')
        return Response.json({ ok: true, database: 'ok', release: 'now', deletionJournal: 'ok' });
      if (options.method === 'OPTIONS')
        return new Response(null, {
          status: 204,
          headers: {
            'access-control-allow-origin': origin,
            'access-control-allow-headers': 'authorization, x-family-id',
            'access-control-allow-methods': 'GET, POST',
          },
        });
      if (url.pathname.startsWith('/api/'))
        return Response.json(
          { error: 'login required' },
          {
            status: 401,
            headers: { 'access-control-allow-origin': origin },
          },
        );
      return url.pathname === '/admin/'
        ? new Response(html, { headers: { 'content-type': 'text/html' } })
        : new Response(js, { headers: { 'content-type': 'text/javascript; charset=utf-8' } });
    };
    await expect(probePublic(base, dist, respond(), 'now')).resolves.toBeUndefined();
    await expect(probePublic(base, dist, respond(), 'old')).rejects.toThrow('其他部署版本');
    const blocked = respond((path) =>
      path === '/api/health'
        ? Response.json({
            ok: true,
            database: 'ok',
            release: 'now',
            deletionJournal: 'needs-recovery',
          })
        : null,
    );
    await expect(probePublic(base, dist, blocked, 'now')).rejects.toThrow('就绪检查');
    for (const [path, replacement] of [
      ['/api/health', () => new Response('503', { status: 503 })],
      ['/api/health', () => Response.json({ ok: true })],
      ['/api/me', () => Response.json({ error: 'login required' }, { status: 401 })],
      ['/admin/', () => new Response('missing', { status: 404 })],
      [
        '/admin/assets/admin.js',
        () => new Response(html, { headers: { 'content-type': 'text/javascript' } }),
      ],
      [
        '/admin/assets/admin.js',
        () => new Response(js, { headers: { 'content-type': 'text/plain' } }),
      ],
    ]) {
      const fetcher = respond((request) => (request === path ? replacement() : null));
      await expect(probePublic(base, dist, fetcher)).rejects.toThrow();
    }
  } finally {
    await rm(dist, { recursive: true, force: true });
  }
});
