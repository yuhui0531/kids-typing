/** 判断设备类型，不以窗口宽度、鼠标或是否连接外接键盘作为电脑的依据。 */
export function isMobileDevice(
  device: Pick<Navigator, 'userAgent' | 'platform' | 'maxTouchPoints'> & {
    userAgentData?: { mobile: boolean; platform: string };
  },
) {
  const { userAgent, platform, maxTouchPoints, userAgentData } = device;
  if (userAgentData?.mobile || /Android|iOS|iPadOS|HarmonyOS/i.test(userAgentData?.platform ?? ''))
    return true;
  if (
    /Android|iPhone|iPad|iPod|Mobile|Tablet|Silk\/|Kindle|HarmonyOS|OpenHarmony|Windows Phone/i.test(
      userAgent,
    )
  )
    return true;
  // iPadOS 的桌面模式使用 Macintosh UA 和 MacIntel 平台。
  return (
    maxTouchPoints > 1 && (/^Mac|iPad|iPhone|iPod/i.test(platform) || /Macintosh/i.test(userAgent))
  );
}

export const MIN_DESKTOP_WIDTH = 1024;
export const DESKTOP_QUERY = '(min-width: ' + MIN_DESKTOP_WIDTH + 'px)';

/** 窗口缩窄时沿用离开窗口的暂停和存档流程，恢复宽度不自动继续。 */
export function onWindowInactive(pause: () => void) {
  const viewport = window.matchMedia?.(DESKTOP_QUERY);
  const resize = () => {
    if (!viewport.matches) pause();
  };
  viewport?.addEventListener('change', resize);
  window.addEventListener('blur', pause);
  return () => {
    viewport?.removeEventListener('change', resize);
    window.removeEventListener('blur', pause);
  };
}
