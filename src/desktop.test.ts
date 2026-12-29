import { expect, it } from 'vitest';
import { isMobileDevice } from './desktop';

it.each([
  ['iPhone', 'iPhone', 5, true],
  ['Linux Android 14', 'Linux armv8l', 5, true],
  ['Macintosh', 'MacIntel', 5, true],
  ['Macintosh', 'MacIntel', 0, false],
  ['Windows NT 10.0', 'Win32', 10, false],
  ['X11 Linux x86_64', 'Linux x86_64', 0, false],
  ['Silk/86', 'Linux', 0, true],
  ['OpenHarmony', 'Linux', 0, true],
] as const)('设备判断 %s %s 触点 %d', (userAgent, platform, maxTouchPoints, blocked) => {
  expect(isMobileDevice({ userAgent, platform, maxTouchPoints })).toBe(blocked);
});
it('平板请求桌面网页时仍检查平台信息', () => {
  expect(
    isMobileDevice({
      userAgent: 'Linux',
      platform: 'Linux',
      maxTouchPoints: 5,
      userAgentData: { mobile: false, platform: 'Android' },
    }),
  ).toBe(true);
});
