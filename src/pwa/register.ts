// 桌面端查看当前入口的离线包状态，更新等待旧窗口自然退出。by AI.Coding
import { readonly, writable } from 'svelte/store';

type Phase = 'idle' | 'preparing' | 'ready' | 'waiting' | 'unverified' | 'failed';
const state = writable({ phase: 'idle' as Phase, fallback: false });
export const offlineStatus = readonly(state);
let registration: ServiceWorkerRegistration | undefined;
let stopObserving: (() => void) | undefined;

/** 更新进度不覆盖本次打开时的网络回退标记。 */
function indicate(phase: Phase) {
  state.update((current) => ({ ...current, phase }));
}

/** 只有控制本页的 Worker 确认主入口在完整预缓存清单中，才报告可离线。 */
function currentEntryCached(worker: ServiceWorker) {
  const entry = document.querySelector<HTMLScriptElement>('script[type="module"][src]')?.src;
  if (!entry) return Promise.resolve(false);
  return new Promise<boolean>((resolve) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => finish(false), 1500);
    /** 旧版 Worker 不响应时也要释放消息端口。 */
    function finish(ok: boolean) {
      clearTimeout(timer);
      channel.port1.close();
      resolve(ok);
    }
    channel.port1.onmessage = (event) => finish(event.data === true);
    try {
      worker.postMessage({ type: 'offline-shell-check', entry }, [channel.port2]);
    } catch {
      channel.port2.close();
      finish(false);
    }
  });
}

/** 跟踪安装、待更新和首次接管状态，不刷新正在练习的窗口。 */
function observe(sw: ServiceWorkerContainer, reg: ServiceWorkerRegistration) {
  stopObserving?.();
  const lifetime = new AbortController();
  const options = { signal: lifetime.signal };
  let request = 0;
  /** 旧的版本确认应答不得覆盖后续安装状态。 */
  async function refresh() {
    const id = ++request;
    if (reg.waiting) return indicate('waiting');
    if (reg.installing) return indicate('preparing');
    if (!reg.active) return indicate('failed');
    if (!sw.controller) return indicate('preparing');
    const ready = await currentEntryCached(sw.controller);
    if (!lifetime.signal.aborted && id === request) indicate(ready ? 'ready' : 'unverified');
  }
  /** 每次更新开始时，监听本次安装实例直到切换或失败。 */
  function install() {
    reg.installing?.addEventListener('statechange', refresh, options);
    void refresh();
  }
  stopObserving = () => lifetime.abort();
  sw.addEventListener('controllerchange', refresh, options);
  reg.addEventListener('updatefound', install, options);
  install();
}

/** 注册失败不影响在线使用，用户可以从成员菜单重新检查。 */
async function register() {
  try {
    const base = import.meta.env.BASE_URL;
    const sw = navigator.serviceWorker;
    if (!sw) return indicate('failed');
    const reg = await sw.register(base + 'app-sw.js', { scope: base });
    registration = reg;
    observe(sw, reg);
  } catch {
    indicate('failed');
  }
}

/** 首次放大窗口时 load 事件可能已结束。 */
export function registerOffline() {
  state.set({
    phase: 'preparing',
    fallback: document.documentElement?.dataset.offlineShell === 'true',
  });
  if (document.readyState === 'complete') void register();
  else window.addEventListener('load', register, { once: true });
}

/** 浏览器只下载待更新版本，保留其他窗口中的练习。 */
export async function checkOfflineUpdate() {
  if (registration) await registration.update();
  else await register();
}
