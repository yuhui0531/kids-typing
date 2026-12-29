// 活动路由和玩法加载期间共享前台判断，避免缩窗事件发生在组件挂载前。
import { DESKTOP_QUERY, onWindowInactive } from '../desktop';

export function canRunActivity(viewport = window.matchMedia(DESKTOP_QUERY)) {
  return viewport.matches && document.visibilityState === 'visible' && document.hasFocus();
}

/** 只通知中断，窗口恢复由孩子手动继续。 */
export function onActivityInterrupted(pause: () => void) {
  const visibility = () => {
    if (document.visibilityState !== 'visible') pause();
  };
  const detach = onWindowInactive(pause);
  window.addEventListener('pagehide', pause);
  document.addEventListener('visibilitychange', visibility);
  return () => {
    detach();
    window.removeEventListener('pagehide', pause);
    document.removeEventListener('visibilitychange', visibility);
  };
}

/** 导入期间即使窗口已经重新放大，也要通知即将自动开局的活动。 */
export async function loadActivityPage<T>(load: () => Promise<T>) {
  let interrupted = !canRunActivity();
  const detach = onActivityInterrupted(() => {
    interrupted = true;
  });
  try {
    const page = await load();
    return { page, interrupted };
  } finally {
    detach();
  }
}
