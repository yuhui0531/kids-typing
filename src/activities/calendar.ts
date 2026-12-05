// UTC+8 活动日历。by AI.Coding
import { DAY, dayIndex, parseYmd, ymd } from '../engine/time';

export const WEEKLY_THEMES = [
  '珊瑚花园',
  '星光海湾',
  '珍珠浅滩',
  '海龟小径',
  '月亮灯塔',
  '海藻森林',
  '小鱼集市',
  '海鸟邮局',
  '水母舞会',
  '贝壳沙滩',
  '彩虹码头',
  '海底音乐会',
] as const;

/** ISO 周年取周四，跨年自然归入下一周。 */
export function weekKey(date: string): string {
  const at = parseYmd(date);
  if (at === null) return '';
  const monday = (time: number) => time - ((((dayIndex(time) + 3) % 7) + 7) % 7) * DAY;
  const thursday = monday(at) + 3 * DAY;
  const year = ymd(thursday).slice(0, 4);
  const week = Math.floor((thursday - monday(parseYmd(year + '-01-04')!)) / (7 * DAY)) + 1;
  return `${year}-W${String(week).padStart(2, '0')}`;
}

/** 每个 ISO 周号轮换一个主题。 */
export function weeklyTheme(key: string) {
  const week = Number(/^\d{4}-W(\d{2})$/.exec(key)?.[1]);
  return WEEKLY_THEMES[week >= 1 && week <= 53 ? (week - 1) % WEEKLY_THEMES.length : 0]!;
}

/** 按 UTC+8 日期取季节。 */
export function season(date: string) {
  const month = Number(date.slice(5, 7));
  return month >= 3 && month <= 5
    ? 'spring'
    : month >= 6 && month <= 8
      ? 'summer'
      : month >= 9 && month <= 11
        ? 'autumn'
        : 'winter';
}

const EVENTS = {
  spring: { theme: '海岛花开', itemId: 'spring-flower' },
  summer: { theme: '夏日浪花', itemId: 'summer-shell' },
  autumn: { theme: '金色海湾', itemId: 'autumn-lantern' },
  winter: { theme: '冬日星光', itemId: 'winter-star' },
} as const;

/** 活动和季节商店可共享主题与商品标识。 */
export function seasonEvent(date: string) {
  const id = season(date);
  return { id, ...EVENTS[id] };
}
