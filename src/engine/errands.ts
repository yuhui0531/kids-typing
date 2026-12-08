// 差事终身体验判定与今日跳过逻辑（纯引擎层，不依赖 store/ui）。
import { ymd } from './time';

export interface ProfileErrandsLike {
  errands?: { done?: Record<string, number>; dismissedDay?: Record<string, string> };
  badges?: Record<string, number>;
}

export interface SessionErrandLike {
  kind: 'lesson' | 'drill' | 'game' | 'activity';
  refId: string;
  complete: boolean;
  postcard?: unknown;
}

/** 从历史收藏/勋章前缀反推老用户已经体验过的活动（不要求老用户重玩补标志）。 */
const BADGE_PREFIX_TO_ACTIVITY: ReadonlyArray<readonly [string, string]> = [
  ['shell:', 'shells'],
  ['beat-tone:', 'beat'],
  ['fish:', 'dive'],
  ['card:', 'cards'],
  ['story:', 'story'],
  ['stamp:', 'notes'],
  ['wonder:', 'lighthouse'],
];

const BADGE_ID_TO_ACTIVITY: Readonly<Record<string, string>> = {
  'island-shell-postman': 'shells',
  'island-light-observer': 'shadow-lab',
  'island-shadow-transfer': 'shadow-lab',
  'island-number-lens': 'proofread',
  'island-meaning-detective': 'proofread',
  'island-route-fixer': 'route-book',
  'island-route-author': 'route-book',
};

/** 收集档案中终身已体验过的活动 ID 集合（综合 errands.done、全历史记录、老档案收藏/勋章）。 */
export function playedActivityIdSet(
  profile: ProfileErrandsLike | null | undefined,
  allSessions: readonly SessionErrandLike[],
): Set<string> {
  const played = new Set<string>();

  for (const id of Object.keys(profile?.errands?.done ?? {})) {
    if (profile?.errands?.done?.[id] !== undefined) played.add(id);
  }

  for (const s of allSessions) {
    if (!s.complete) continue;
    if (s.kind === 'activity' && s.refId) played.add(s.refId);
    if (s.postcard) played.add('postoffice');
  }

  for (const badgeId of Object.keys(profile?.badges ?? {})) {
    const exact = BADGE_ID_TO_ACTIVITY[badgeId];
    if (exact) {
      played.add(exact);
      continue;
    }
    for (const [prefix, activityId] of BADGE_PREFIX_TO_ACTIVITY) {
      if (badgeId.startsWith(prefix)) {
        played.add(activityId);
        break;
      }
    }
  }

  return played;
}

/** 终身体验判定：综合 errands.done、全历史会话与老档案已有收藏/勋章标志。 */
export function hasEverPlayedActivity(
  activityId: string,
  profile: ProfileErrandsLike | null | undefined,
  allSessions: readonly SessionErrandLike[],
): boolean {
  return playedActivityIdSet(profile, allSessions).has(activityId);
}

/** 按项目 UTC+8 自然日判断某个差事或邀请今天是否已被点击「今天到这儿」。 */
export function isErrandDismissedToday(
  profile: Pick<ProfileErrandsLike, 'errands'> | null | undefined,
  errandKey: string,
  now = Date.now(),
): boolean {
  if (!errandKey) return false;
  return profile?.errands?.dismissedDay?.[errandKey] === ymd(now);
}

export function milestoneErrandKey(activityId: string): string {
  return `milestone:${activityId}`;
}
