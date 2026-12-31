// 首页总是与当前 Worker 的预缓存资源配套。by AI.Coding
const NAVIGATION_TIMEOUT_MS = 2200;
const recoverable = new Set([500, 502, 503, 504]);

function attribute(tag: string, name: 'type' | 'src' | 'rel' | 'href') {
  return new RegExp(`\\s${name}\\s*=\\s*["']([^"']+)["']`, 'i').exec(tag)?.[1];
}

/** 构建生成的脚本、样式和预加载分片必须来自本版产物。 */
function appShellAssetURLs(html: string, index: URL): string[] | undefined {
  const modules = [...html.matchAll(/<script\s[^>]*>/gi)]
    .map(([tag]) => tag)
    .filter((tag) => attribute(tag, 'type')?.toLowerCase() === 'module');
  const links = [...html.matchAll(/<link\s[^>]*>/gi)].map(([tag]) => tag);
  const styles = links.filter((tag) => attribute(tag, 'rel')?.toLowerCase() === 'stylesheet');
  const preload = links.filter((tag) => attribute(tag, 'rel')?.toLowerCase() === 'modulepreload');
  if (!modules.length || !styles.length) return;
  const paths = [
    ...modules.map((tag) => attribute(tag, 'src')),
    ...[...styles, ...preload].map((tag) => attribute(tag, 'href')),
  ];
  const urls: string[] = [];
  for (const path of paths) {
    if (!path) return;
    try {
      const url = new URL(path, index);
      if (url.origin !== index.origin) return;
      urls.push(url.href);
    } catch {
      return;
    }
  }
  return urls;
}

export function isCurrentAppShell(
  html: string,
  index: URL,
  includesEntry: (url: string) => boolean,
) {
  return appShellAssetURLs(html, index)?.every(includesEntry) ?? false;
}

/** 托管站的 200 回退页不能写入 JS、CSS 或页面缓存。 */
export function isAppAssetResponse(url: URL, response: Response): boolean {
  const mime = response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase();
  if (url.pathname.endsWith('.js')) {
    return (
      response.status === 200 && (mime === 'application/javascript' || mime === 'text/javascript')
    );
  }
  if (url.pathname.endsWith('.css')) return response.status === 200 && mime === 'text/css';
  if (url.pathname.endsWith('.html')) return response.status === 200 && mime === 'text/html';
  return response.ok;
}

type PrecacheEntry = string | { readonly url: string; readonly revision?: string | null };

/** 包含动态加载的分片，不能只按首页中的链接判断。 */
export function offlineCodeURLs(
  manifest: readonly PrecacheEntry[],
  home: URL,
): ReadonlySet<string> {
  const code = new Set<string>();
  for (const entry of manifest) {
    const url = new URL(typeof entry === 'string' ? entry : entry.url, home);
    if (/\.(js|css)$/.test(url.pathname)) code.add(url.href);
  }
  return code;
}

/** 缓存安装时已验证过首页内容，这里只核对实际命中和响应头。 */
export async function isOfflineShellReady(
  index: URL,
  entry: string,
  code: ReadonlySet<string>,
  read: (url: string) => Promise<Response | undefined>,
): Promise<boolean> {
  if (!code.has(entry) || !new URL(entry).pathname.endsWith('.js')) return false;
  try {
    const valid = await Promise.all(
      [index.href, ...code].map(async (url) => {
        const response = await read(url);
        return response && isAppAssetResponse(new URL(url), response);
      }),
    );
    return valid.every(Boolean);
  } catch {
    return false;
  }
}

/** 将回退原因写入本次文档，缓存中的原始入口保持可重复使用。 */
async function offlineShell(cached: Response) {
  const html = (await cached.text()).replace('<html ', '<html data-offline-shell="true" ');
  const headers = new Headers(cached.headers);
  headers.delete('content-length');
  headers.delete('content-encoding');
  headers.set('Cache-Control', 'no-store');
  return new Response(html, { headers });
}

/** 在线响应可用时，已受控的窗口也使用当前 Worker 安装时的同版入口。 */
export async function serveAppShell(index: URL, cached?: Response, network: typeof fetch = fetch) {
  const controller = new AbortController();
  const request = network(index, { cache: 'no-store', signal: controller.signal }).catch(
    () => undefined,
  );
  if (!cached) return (await request) ?? Response.error();

  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<undefined>((resolve) => {
    timer = setTimeout(() => resolve(undefined), NAVIGATION_TIMEOUT_MS);
  });
  const response = await Promise.race([request, deadline]);
  clearTimeout(timer);
  // 权限、路由和限流等错误仍显示站点原有响应。
  if (response && !response.ok && !recoverable.has(response.status)) return response;
  controller.abort();
  return response?.ok ? cached : offlineShell(cached);
}
