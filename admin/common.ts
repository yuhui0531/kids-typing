// 后台的同源请求、链接和中文显示格式。by AI.Coding
import { DAY, dayStart, monthStart, parseYmd, ymd } from '../src/engine/time';
import { LESSONS } from '../src/content/lessons';
import { ACTIVITIES } from '../src/activities/index';
import { GAMES } from '../src/content/games';
import { POSTCARD } from '../src/engine/postcard';
import { imeDrillLessonId, isIme, unitOf, IME_UNIT } from '../src/engine/metrics';

export type Params = Record<string, string>;
export const titles = {
  dashboard: '数据概览',
  families: '家庭管理',
  members: '成员管理',
  records: '练习记录',
  audit: '操作日志',
  account: '账户设置',
} as const;
export const kinds = { lesson: '课程', drill: '加练', game: '游戏', activity: '活动' };
/** 加练标签区分同课号的历史英文按键、中文错词与修补珊瑚。 */
export function projectLabel(r: { kind: keyof typeof kinds; refId: string; coral?: true }) {
  if (r.kind === 'lesson') {
    const lesson = LESSONS.find((item) => item.id === r.refId);
    return lesson ? lesson.id + ' · ' + lesson.title : r.refId;
  }
  if (r.kind === 'activity') return ACTIVITIES.get(r.refId)?.title ?? r.refId;
  if (r.kind === 'game')
    return GAMES.find((game) => 'rain:' + game.id === r.refId)?.title ?? r.refId;
  if (r.refId === 'daily') return '今日加练';
  if (r.refId === POSTCARD) return '漂流瓶邮局';
  const lesson = imeDrillLessonId(r.refId);
  if (r.coral) return (lesson ?? r.refId) + (isIme(r) ? ' · 中文修补珊瑚' : ' · 修补珊瑚');
  if (lesson !== null) return lesson + ' · 中文错词';
  return unitOf(r.refId) === IME_UNIT ? r.refId + ' · 英文按键' : r.refId;
}
export const actions: Record<string, string> = {
  'admin.login': '管理员登录',
  'admin.login-failed': '管理员登录失败',
  'admin.password': '管理员改密',
  'family.enable': '启用家庭',
  'family.disable': '禁用家庭',
  'family.reset-password': '重置家庭密码',
  'family.delete': '删除家庭',
  'member.delete': '删除成员',
  'family.recover': '恢复码重置密码',
  'migrate.sync-code': '同步码迁移',
  'migrate.import': '导入迁移',
};

const errors: Record<string, string> = {
  'wrong password': '当前密码不正确',
  'wrong user or password': '账号或密码不正确',
  'name mismatch': '家庭名称不匹配',
  'reason required': '请填写操作原因',
  'deletion pending': '删除结果待确认，请稍后刷新查看。请勿重复提交。',
  'deletion busy': '还有一笔删除正在确认，请稍后再操作。',
  'deletion journal unavailable': '删除日志暂不可用，请核对主日志和异机副本。',
  'bad range': '请选择有效日期范围',
  'must change password': '请先修改密码',
  'dashboard snapshot expired': '这份概览已过期，请返回数据概览重新查询。',
  'dashboard data changed': '数据正在更新，请重新查询。',
  'dashboard busy': '后台查询繁忙，请稍后重试。',
  locked: '尝试次数过多，请稍后再试',
};
/** 保留管理接口错误码，用于区分快照过期和可原位重试的故障。 */
export class AdminApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}
let sessionEpoch = 0;
export function advanceSession() {
  sessionEpoch++;
  origin = undefined;
}

/** 所有写请求统一带 JSON，包括无参数的退出、启用和禁用。 */
export async function api<T>(
  path: string,
  options: {
    method?: 'POST' | 'DELETE';
    body?: object;
    signal?: AbortSignal;
    onUnauthorized?: () => void;
  } = {},
): Promise<T> {
  const requestEpoch = sessionEpoch;
  let res: Response;
  try {
    res = await fetch('/api/admin/' + path, {
      signal: options.signal,
      method: options.method ?? 'GET',
      ...(options.method && {
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(options.body ?? {}),
      }),
    });
  } catch (error) {
    if (options.signal?.aborted) throw error;
    throw new Error('无法连接服务，请重试', { cause: error });
  }
  if (!res.ok) {
    const reason = res.headers.get('content-type')?.includes('json')
      ? (await res.json()).error
      : '';
    if (!options.signal?.aborted && requestEpoch === sessionEpoch) {
      if (res.status === 401 && path !== 'login') {
        options.onUnauthorized?.();
        window.dispatchEvent(
          new CustomEvent('admin-expired', { detail: { write: !!options.method } }),
        );
      }
      if (res.status === 403 && reason === 'must change password')
        window.dispatchEvent(new Event('admin-password'));
    }
    throw new AdminApiError(
      reason,
      errors[reason] ??
        {
          400: '请求参数有误',
          401: '请重新登录',
          403: '无权执行此操作',
          404: '数据不存在',
          429: '请求过于频繁',
        }[res.status] ??
        '服务暂时不可用',
    );
  }
  return res.status === 204 ? (undefined as T) : res.json();
}
export const message = (e: unknown) => (e instanceof Error ? e.message : '请求失败，请重试');

/** 只在 hash 中保留查询条件，支持刷新、前进与后退。 */
export function route(hash: string) {
  const [path, query] = hash.slice(1).split('?');
  return { path: path || 'dashboard', params: Object.fromEntries(new URLSearchParams(query)) };
}
export function href(path: string, p: Params = {}) {
  const qs = new URLSearchParams(Object.entries(p).filter(([, v]) => v)).toString();
  return '#' + path + (qs ? '?' + qs : '');
}
export const detail = (path: string) => href(path, { back: location.hash || '#dashboard' });
export const back = (p: Params, fallback: string) =>
  p.back?.startsWith('#') ? p.back : href(fallback);
// 仅保留最近一次从列表打开的行，用于返回时继续查询。
let origin: { list: string; link: string; scrollY: number; restoring: boolean } | undefined;
export function trackList(node: HTMLElement) {
  function clicked(event: MouseEvent) {
    if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link =
      event.target instanceof Element
        ? event.target.closest<HTMLAnchorElement>('tbody a[href]')
        : null;
    if (link)
      origin = { list: location.hash, link: link.hash, scrollY: window.scrollY, restoring: false };
  }
  node.addEventListener('click', clicked);
  return { destroy: () => node.removeEventListener('click', clicked) };
}
export function returnToList(previous: string, next: string) {
  if (origin) origin.restoring = origin.link === previous && origin.list === next;
}
export function restoreListRow(pager: HTMLElement) {
  if (!origin?.restoring || origin.list !== location.hash) return;
  const saved = origin;
  origin = undefined;
  const links =
    pager.closest('.directory')?.querySelectorAll<HTMLAnchorElement>('tbody a[href]') ?? [];
  const target = Array.from(links).find((link) => link.hash === saved.link);
  target?.focus({ preventScroll: true });
  window.scrollTo(0, saved.scrollY);
}
export const presets = {
  today: '今日',
  week: '近 7 天',
  month: '近 30 天',
  calendar: '本月',
  custom: '自定义',
} as const;
export function dates(preset: string, now = Date.now()) {
  const end = dayStart(now);
  const start =
    preset === 'calendar'
      ? monthStart(end)
      : end - (preset === 'month' ? 29 : preset === 'week' ? 6 : 0) * DAY;
  return { from: ymd(start), to: ymd(end) };
}
export function validRange(from: string, to: string) {
  const a = parseYmd(from),
    b = parseYmd(to);
  return a !== null && b !== null && b >= a && b - a <= DAY * 365;
}
const clock = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Etc/GMT-8',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});
export const stamp = (t?: number | null) => (t == null ? '—' : ymd(t) + ' ' + clock.format(t));
const fmt = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 });
export const num = (n: number | null) => (n === null ? '—' : fmt.format(n));
export const percent = (n: number | null) => (n === null ? '—' : num(n * 100) + '%');
export const minutes = (ms: number) => num(ms / 60000) + ' 分钟';
export const stateName = (status: string) => (status === 'active' ? '已启用' : '已禁用');
export const memberName = (name?: string | null) => name || '未设置昵称';
