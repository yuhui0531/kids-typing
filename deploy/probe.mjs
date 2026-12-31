// 发布后探针：验证公网和内部健康状态、权限边界及当前管理后台产物。by AI.Coding
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const PAGES_ORIGIN = 'https://yuhui0531.github.io';

/** 请求最多等待十秒，错误状态和不匹配的类型都视为失败。 */
async function checked(fetcher, url, status, contentType, options) {
  const response = await fetcher(url, { ...options, signal: AbortSignal.timeout(10000) });
  if (response.status !== status || !response.headers.get('content-type')?.includes(contentType))
    throw new Error(`${url.pathname} 返回异常（HTTP ${response.status}）`);
  return response;
}

/** 检查健康端点是否来自已打开家庭库的新版服务。 */
export async function probeHealth(base, fetcher = fetch, release) {
  const r = await checked(fetcher, new URL('/api/health', base), 200, 'application/json');
  const state = await r.json();
  if (state.ok !== true || state.database !== 'ok') throw new Error('健康检查未确认数据库可读');
  if (release && state.release !== release) throw new Error('公开接口仍指向其他部署版本');
  if (release && state.deletionJournal !== 'ok') throw new Error('删除日志尚未通过就绪检查');
}

/** 从公网检查入口和产物，避免静态服务器用 200 的入口 HTML 代替缺失分片。 */
export async function probePublic(base, dist, fetcher = fetch, release) {
  await probeHealth(base, fetcher, release);
  for (const path of ['/api/me', '/api/admin/me']) {
    const reply = await checked(fetcher, new URL(path, base), 401, 'application/json', {
      headers: { origin: PAGES_ORIGIN },
    });
    if ((await reply.json()).error !== 'login required')
      throw new Error(`${path} 未返回预期的鉴权结果`);
    if (path === '/api/me' && reply.headers.get('access-control-allow-origin') !== PAGES_ORIGIN)
      throw new Error('家庭入口未允许孩子站点跨域请求');
  }
  const preflight = await fetcher(new URL('/api/me', base), {
    method: 'OPTIONS',
    headers: {
      origin: PAGES_ORIGIN,
      'access-control-request-method': 'GET',
      'access-control-request-headers': 'authorization,x-family-id',
    },
    signal: AbortSignal.timeout(10000),
  });
  const allowed = new Set(
    preflight.headers.get('access-control-allow-headers')?.toLowerCase().split(/,\s*/),
  );
  const methods = new Set(
    preflight.headers.get('access-control-allow-methods')?.toUpperCase().split(/,\s*/),
  );
  if (
    preflight.status !== 204 ||
    preflight.headers.get('access-control-allow-origin') !== PAGES_ORIGIN ||
    !allowed.has('authorization') ||
    !allowed.has('x-family-id') ||
    !methods.has('GET')
  )
    throw new Error('家庭接口跨域预检未通过');
  const files = readdirSync(dist, { recursive: true }).filter((file) =>
    statSync(join(dist, file)).isFile(),
  );
  if (!files.includes('index.html') || !files.some((file) => /^assets\/.*\.js$/.test(file)))
    throw new Error('本地管理后台缺少入口或 JS 分片');
  const mime = {
    '.html': ['text/html'],
    '.css': ['text/css'],
    '.js': ['application/javascript', 'text/javascript'],
  };
  for (const item of files) {
    const route = item === 'index.html' ? '/admin/' : '/admin/' + item;
    const reply = await fetcher(new URL(route, base), { signal: AbortSignal.timeout(10000) });
    const expectedMime = mime[extname(item)];
    const type = reply.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
    if (reply.ok && expectedMime && !expectedMime.includes(type))
      throw new Error(`${route} 的响应类型无法供浏览器加载`);
    if (!reply.ok || !Buffer.from(await reply.arrayBuffer()).equals(readFileSync(join(dist, item))))
      throw new Error(`${route} 与本次构建产物不一致（HTTP ${reply.status}）`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [base, dist, release] = process.argv.slice(2);
  if (!base) throw new Error('用法：node probe.mjs <服务 URL> [管理后台产物] [部署版本]');
  if (dist) await probePublic(base, dist, fetch, release);
  else await probeHealth(base, fetch, release);
}
