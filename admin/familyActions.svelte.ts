// 仅当前后台会话内使用。临时密码和操作草稿都不写入 URL 或浏览器存储。
import { api, message } from './common';

export type Action = 'enable' | 'disable' | 'reset-password' | 'delete';
type Reset = {
  id: string;
  name: string;
  result?: { tempPassword: string; expiresAt: number };
  error?: string;
};
export const familyActions = $state({
  reset: null as Reset | null,
  draft: null as { adminId: string; id: string; action: Action; reason: string } | null,
  notice: '',
});
let expiration: ReturnType<typeof setTimeout> | undefined;

export function clearReset() {
  clearTimeout(expiration);
  familyActions.reset = null;
}

export function clearFamilyActions() {
  clearReset();
  familyActions.draft = null;
  familyActions.notice = '';
}

export async function resetPassword(
  id: string,
  name: string,
  reason: string,
  onUnauthorized: () => void,
) {
  if (familyActions.reset) return;
  familyActions.reset = { id, name };
  const pending = familyActions.reset;
  try {
    const result = await api<{ tempPassword: string; expiresAt: number }>(
      'families/' + encodeURIComponent(id) + '/reset-password',
      { method: 'POST', body: { reason }, onUnauthorized },
    );
    // 登出、重新认证或关闭页面后，不再展示上一会话的迟到响应。
    if (familyActions.reset !== pending) return;
    pending.result = result;
    expiration = setTimeout(clearReset, Math.max(0, result.expiresAt - Date.now()));
  } catch (e) {
    if (familyActions.reset !== pending) return;
    pending.error = message(e) + '。请先查看操作日志，核实后再决定是否重新重置。';
  }
}
