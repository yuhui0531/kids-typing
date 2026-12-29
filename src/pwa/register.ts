/** 首次放大窗口时 load 事件可能已结束。注册失败不影响本次在线使用。 */
export function registerOffline() {
  async function register() {
    try {
      const base = import.meta.env.BASE_URL;
      await navigator.serviceWorker?.register(base + 'app-sw.js', { scope: base });
    } catch {
      // 隐私模式、存储受限或安装期间离线时，下次打开再尝试。
    }
  }
  if (document.readyState === 'complete') void register();
  else window.addEventListener('load', register, { once: true });
}
