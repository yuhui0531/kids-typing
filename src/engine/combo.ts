// 连击、计分和贝壳币规则，由客户端与服务端共用。by AI.Coding
import { ACTIVITIES } from '../activities/index';
import { readParams as islandParams } from '../activities/islands/logic';
import { season } from '../activities/calendar';
import { MEDALS } from '../content/games';
import { mailTier, POSTCARD, totals, type Postcard } from './postcard';
import { CORAL_PASS } from './coral';
import { costumeItems } from './costume-items';
import { themeItems, themePrices } from './island-style';
import { mascotPoseItems } from './mascot-poses';
import { keyboardSounds } from './keyboard-sounds';
import { keyboardSkins, styledKeycaps } from './keyboard-styles';
import { keycapPurchaseItem } from './individual-keycaps';
import { backgroundEffects } from './background-effects';
import { CHALLENGE_ID, CHALLENGE_UNIT, LESSONS } from '../content/lessons';
import { accuracy, lessonStars, passLine } from './scoring';
import type { KeyObservation } from './session';
import { dayIndex, ymd } from './time';

export const SCORE_VERSION = 2;
export type ScoreVersion = 1 | typeof SCORE_VERSION;

/** 两代记录都有可重放的计分规则。 */
export function isScoreVersion(value: unknown): value is ScoreVersion {
  return value === 1 || value === SCORE_VERSION;
}
export const COMBO_WINDOWS = { early: Infinity, middle: 3000, late: 2000, ime: 5000 } as const;
export const COMBO_TIERS = [
  [50, 2],
  [25, 1.5],
  [10, 1.2],
  [0, 1],
] as const;
export const MILESTONES: Readonly<Partial<Record<number, number>>> = {
  10: 50,
  25: 100,
  50: 200,
  100: 400,
};
export const SHIELD_CHARGE = 20;
export const SHIELD_LIMIT = 2;
export const BOUNTY_WINDOW = 1800;
export const EARLY_BOUNTY_WINDOW = 3000;
export const BOUNTY_BONUS = 150;
/** 单字错键上传上限；乱敲总数另有汇总字段。 */
export const MAX_UPLOADED_CONFUSIONS = 1000;
const CHAR_POINTS = 10;
const ACCURACY_POINTS = 300;
const PERFECT_BONUS = 500;
const MASH_PENALTY = 10;

export type BountyRange = readonly [start: number, end: number];

export interface ScoreBreakdown {
  chars: number;
  milestone: number;
  accuracy: number;
  perfect: number;
  bounty: number;
  mash: number;
  total: number;
}

export interface ComboEvent {
  combo: number;
  multiplier: (typeof COMBO_TIERS)[number][1];
  charScore: number;
  milestone?: number;
  milestoneBonus: number;
  shields: number;
  shieldChange: -1 | 0 | 1;
  timedOut: boolean;
  broken: boolean;
}

/** 订正错字或还在输入一个词时，停在整十连击不会再次庆祝。 */
export function shouldCelebrateCombo({ combo, charScore }: ComboEvent): boolean {
  return charScore > 0 && combo > 0 && combo % 10 === 0;
}

/** 一个词里的错字和等待逐字累计，到词末才加连击；非中文每个字就是一个单位。 */
export class ComboTracker {
  combo = 0;
  maxCombo = 0;
  shields = 0;
  private charge = 0;
  private chars = 0;
  private milestone = 0;
  private mash = 0;
  private awarded = new Set<number>();
  private unitMissed = false;
  private unitChars = 0;
  private unitMs = 0;
  private completedUnits = 0;
  private readonly window: number;

  constructor(
    private readonly unit = 0,
    private readonly ime = false,
    private readonly scoreVer: ScoreVersion = SCORE_VERSION,
  ) {
    this.window = ime
      ? COMBO_WINDOWS.ime
      : unit <= 1
        ? COMBO_WINDOWS.early
        : unit <= 3
          ? COMBO_WINDOWS.middle
          : COMBO_WINDOWS.late;
  }

  /** 首错立即消耗护盾或断连，同一计分单位其余错字只可能产生乱敲扣分。 */
  miss(firstMiss: boolean, extraErrors = firstMiss ? 0 : 1): ComboEvent {
    this.mash -= extraErrors * MASH_PENALTY;
    if (!firstMiss || this.unitMissed) return this.event();
    this.unitMissed = true;
    if (this.shields > 0) {
      this.shields--;
      return this.event({ shieldChange: -1 });
    }
    this.combo = 0;
    this.charge = 0;
    return this.event({ broken: true });
  }

  /** 词末或非中文的当前字结算，首个计分单位不判超时。 */
  correct({ ms, wordEnd }: Pick<KeyObservation, 'key' | 'ms' | 'wordEnd'>): ComboEvent {
    // 中文标点在素材里是独立的单字词，也计一字分。
    this.unitChars++;
    this.unitMs += ms ?? 0;
    if (this.ime && !wordEnd) return this.event();

    const timedOut = !this.unitMissed && this.completedUnits > 0 && this.unitMs > this.window;
    const size = this.unitChars;
    const missed = this.unitMissed;
    this.unitChars = this.unitMs = 0;
    this.unitMissed = false;
    this.completedUnits++;
    if (missed) return this.event();

    if (timedOut) this.combo = Math.floor(this.combo / 2);
    this.combo++;
    this.maxCombo = Math.max(this.combo, this.maxCombo);
    const event = this.event({ timedOut });
    event.charScore = Math.round(size * CHAR_POINTS * event.multiplier);
    this.chars += event.charScore;
    const bonus = MILESTONES[this.combo];
    if (bonus !== undefined && !this.awarded.has(this.combo)) {
      this.awarded.add(this.combo);
      this.milestone += bonus;
      event.milestone = this.combo;
      event.milestoneBonus = bonus;
    }
    // 满盾时暂停充能，耗盾后的下一次连对才开始累计。
    if (this.shields < SHIELD_LIMIT && ++this.charge === SHIELD_CHARGE) {
      this.charge = 0;
      event.shields = ++this.shields;
      event.shieldChange = 1;
    }
    return event;
  }

  /** 结算时加上准确率和赏金；可重复读取。 */
  breakdown(acc: number, bounty = 0): ScoreBreakdown {
    const accuracy = Math.round(acc * ACCURACY_POINTS);
    const perfect = acc === 1 ? PERFECT_BONUS : 0;
    const { chars, milestone, mash } = this;
    const total = Math.max(0, chars + milestone + accuracy + perfect + bounty + mash);
    return { chars, milestone, accuracy, perfect, bounty, mash, total };
  }

  /** 打字时只展示已经结算的字分、里程碑、赏金和乱敲扣分。 */
  liveScore(bounty: number): number {
    return Math.max(0, this.chars + this.milestone + this.mash + bounty);
  }

  /** 实时状态和观测重放使用同一份准确率与赏金结算。 */
  finish(
    observations: readonly KeyObservation[],
    bounty: readonly BountyRange[] = [],
  ): ScoreBreakdown {
    const first = observations.filter((o) => !o.err).length;
    return this.breakdown(
      accuracy(first, observations.length),
      earnedBounties(observations, bounty, this.unit, this.scoreVer).length * BOUNTY_BONUS,
    );
  }

  private event(changes: Partial<ComboEvent> = {}): ComboEvent {
    const multiplier = COMBO_TIERS.find(([min]) => this.combo >= min)![1];
    return {
      combo: this.combo,
      multiplier,
      charScore: 0,
      milestoneBonus: 0,
      shields: this.shields,
      shieldChange: 0,
      timedOut: false,
      broken: false,
      ...changes,
    };
  }
}

/** 返回已达成的赏金词；首字无等待时长，视为未超时。 */
export function earnedBounties(
  observations: readonly KeyObservation[],
  ranges: readonly BountyRange[],
  unit: number,
  scoreVer: ScoreVersion = SCORE_VERSION,
): BountyRange[] {
  const window =
    unit <= 1 ? Infinity : scoreVer === 2 && unit <= 3 ? EARLY_BOUNTY_WINDOW : BOUNTY_WINDOW;
  return ranges.filter(
    ([start, end]) =>
      start >= 0 &&
      end > start &&
      end <= observations.length &&
      observations
        .slice(start, end)
        .every(
          (o, i) =>
            !o.err && (unit <= 1 || (o.ms === undefined ? start + i === 0 : o.ms <= window)),
        ),
  );
}

interface ScoreInput {
  observations: readonly KeyObservation[];
  complete: boolean;
  enabled?: boolean;
  scoreVer?: ScoreVersion;
  unit?: number;
  ime?: boolean;
  bounty?: readonly BountyRange[];
  /** 观测错键截断后，服务端用已核对的汇总补齐乱敲扣分。 */
  extraErrors?: number;
}

/** 服务端重放逐字观测，同时得到权威最长连击。 */
export function replayRun({
  observations,
  complete,
  enabled = true,
  unit = 0,
  ime = false,
  bounty,
  extraErrors,
  scoreVer = SCORE_VERSION,
}: ScoreInput) {
  const tracker = new ComboTracker(unit, ime, scoreVer);
  if (!complete || !enabled) return { breakdown: tracker.breakdown(0), maxCombo: 0 };
  let observedErrors = 0;
  for (const o of observations) {
    if (o.err) {
      const extra = Math.max(0, o.confusions.length - 1);
      observedErrors += extra;
      tracker.miss(true, extra);
    }
    tracker.correct(o);
  }
  if (extraErrors !== undefined && extraErrors > observedErrors)
    tracker.miss(false, extraErrors - observedErrors);
  return { breakdown: tracker.finish(observations, bounty), maxCombo: tracker.maxCombo };
}

/** 纯函数结算完整练习，未完成、引导课和空记录返回零分。 */
export function scoreRun(input: ScoreInput): ScoreBreakdown {
  return replayRun(input).breakdown;
}

export const SHOP = [
  { id: 'straw-hat', name: '草帽', slot: 'head', price: 30 },
  { id: 'crown', name: '皇冠', slot: 'head', price: 150 },
  { id: 'bow', name: '蝴蝶结', slot: 'head', price: 50 },
  { id: 'headphones', name: '耳机', slot: 'head', price: 120 },
  { id: 'pirate-hat', name: '海盗帽', slot: 'head', price: 90 },
  { id: 'flower-crown', name: '花环', slot: 'head', price: 60 },
  { id: 'goggles', name: '潜水镜', slot: 'face', price: 80 },
  { id: 'round-glasses', name: '圆框眼镜', slot: 'face', price: 50 },
  { id: 'heart-sunglasses', name: '爱心墨镜', slot: 'face', price: 90 },
  // 常驻脸饰和领饰沿用各自槽位，商品目录同时用于家庭同步。
  { id: 'star-cheek-stickers', name: '星星贴纸', slot: 'face', price: 30 },
  { id: 'cat-whiskers', name: '猫咪胡须', slot: 'face', price: 35 },
  { id: 'jelly-square-glasses', name: '果冻方框镜', slot: 'face', price: 55 },
  { id: 'moon-monocle', name: '月牙单片镜', slot: 'face', price: 65 },
  { id: 'salt-freckles', name: '海盐雀斑贴', slot: 'face', price: 50 },
  { id: 'tide-face-paint', name: '潮汐面绘', slot: 'face', price: 85 },
  { id: 'shell-goggles', name: '贝壳护目镜', slot: 'face', price: 130 },
  { id: 'seagull-face-paint', name: '海鸥面绘', slot: 'face', price: 65 },
  { id: 'comet-mask', name: '星轨面罩', slot: 'face', price: 120 },
  { id: 'aurora-goggles', name: '极光护目镜', slot: 'face', price: 150 },
  { id: 'scarf', name: '小围巾', slot: 'neck', price: 40 },
  { id: 'swim-ring', name: '泳圈', slot: 'neck', price: 70 },
  { id: 'bow-tie', name: '小领结', slot: 'neck', price: 40 },
  { id: 'pearl-necklace', name: '珍珠项链', slot: 'neck', price: 100 },
  { id: 'anchor-pendant', name: '船锚吊坠', slot: 'neck', price: 45 },
  { id: 'lemon-bandana', name: '柠檬方巾', slot: 'neck', price: 50 },
  { id: 'sea-bell', name: '海盐铃铛', slot: 'neck', price: 55 },
  { id: 'coral-lei', name: '珊瑚花串', slot: 'neck', price: 80 },
  { id: 'starfish-brooch', name: '海星胸针', slot: 'neck', price: 75 },
  { id: 'sailor-pocket-watch', name: '航海怀表', slot: 'neck', price: 150 },
  { id: 'aurora-crystal-necklace', name: '极光水晶领链', slot: 'neck', price: 200 },
  { id: 'star-wand', name: '星星魔杖', slot: 'hand', price: 100 },
  { id: 'balloon', name: '气球', slot: 'hand', price: 60 },
  { id: 'ice-cream', name: '冰淇淋', slot: 'hand', price: 50 },
  // 常驻手持饰品，购买和同步共用同一份商品目录。
  { id: 'rubber-duck', name: '小黄鸭', slot: 'hand', price: 30 },
  { id: 'message-bottle', name: '漂流信瓶', slot: 'hand', price: 35 },
  { id: 'rainbow-pinwheel', name: '彩虹风车', slot: 'hand', price: 40 },
  { id: 'bubble-tea', name: '珍珠奶茶', slot: 'hand', price: 55 },
  { id: 'sailor-spyglass', name: '航海望远镜', slot: 'hand', price: 75 },
  { id: 'whale-plush', name: '鲸鱼玩偶', slot: 'hand', price: 90 },
  { id: 'brass-compass', name: '小铜罗盘', slot: 'hand', price: 80 },
  { id: 'crystal-wind-chime', name: '水晶风铃', slot: 'hand', price: 130 },
  { id: 'firefly-lantern', name: '萤火提灯', slot: 'hand', price: 160 },
  { id: 'mint-green', name: '薄荷绿', slot: 'color', price: 120 },
  { id: 'starry-purple', name: '星空紫', slot: 'color', price: 150 },
  { id: 'lemon-yellow', name: '柠檬黄', slot: 'color', price: 120 },
  { id: 'coral-pink', name: '珊瑚粉', slot: 'keycap', price: 120 },
  { id: 'kelp-green', name: '海藻绿', slot: 'keycap', price: 120 },
  { id: 'glow-blue', name: '夜光蓝', slot: 'keycap', price: 120 },
  { id: 'rainbow-candy', name: '彩虹糖', slot: 'keycap', price: 150 },
  ...styledKeycaps,
  ...keyboardSkins,
  { id: 'spring-flower', name: '春天小花', slot: 'hand', price: 45, season: 'spring' },
  { id: 'summer-shell', name: '浪花贝壳', slot: 'hand', price: 45, season: 'summer' },
  { id: 'autumn-lantern', name: '金叶灯笼', slot: 'hand', price: 45, season: 'autumn' },
  { id: 'winter-star', name: '冬日星灯', slot: 'hand', price: 45, season: 'winter' },
  ...costumeItems,
  ...mascotPoseItems,
  ...keyboardSounds,
  ...backgroundEffects,
] as const;

type ShopItem = (typeof SHOP)[number];

/** 上架看 UTC+8 的购买日；已拥有装扮继续使用商品原价与部位。 */
export function shopItemAvailable(item: ShopItem, at: number) {
  return !('season' in item) || item.season === season(ymd(at));
}

export type Wear = { [Slot in ShopItem['slot']]?: Extract<ShopItem, { slot: Slot }>['id'] };
const shopById = new Map<string, ShopItem>(SHOP.map((item) => [item.id, item]));

/** 免费款直接可用。单独购买和套装授权都可穿戴，本单已包含的单件无需另买。 */
export function ownsShopItem(
  id: string,
  badges: Readonly<Record<string, number>> | undefined,
  purchasingThemes?: readonly number[],
): boolean {
  const item = shopById.get(id);
  if (!item) return false;
  if (item.price === 0 || badges?.[`own:${id}`] !== undefined) return true;
  return (
    'themeIndex' in item &&
    (themePrices[item.themeIndex] === 0 ||
      badges?.[`own:theme-${item.themeIndex}`] !== undefined ||
      !!purchasingThemes?.includes(item.themeIndex))
  );
}

const legacyWearSlots = new Map<string, string>([
  ['goggles', 'head'],
  ['scarf', 'prop'],
  ['swim-ring', 'prop'],
  ['star-wand', 'prop'],
  ['headphones', 'prop'],
]);

/** 只识别商品自己的部位和以前实际支持的旧部位，供迁移及服务端校验共用。 */
export function wearSlotFor(slot: string, id: unknown): keyof Wear | undefined {
  if (typeof id !== 'string') return;
  const item = shopById.get(id);
  if (item && (slot === item.slot || slot === legacyWearSlots.get(id))) return item.slot;
}

/** 把旧装扮移到新部位，明确放在新部位的物品优先，忽略无法识别的本机数据。 */
export function normalizeWear(raw: unknown): Wear {
  const wear: Wear = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return wear;
  for (const [slot, id] of Object.entries(raw)) {
    const target = wearSlotFor(slot, id);
    if (target && (target === slot || wear[target] === undefined)) {
      Object.assign(wear, { [target]: id });
    }
  }
  return wear;
}

interface PassRecord {
  kind: 'lesson' | 'drill' | 'game' | 'activity';
  refId: string;
  complete: boolean;
  targetChars: number;
  firstTryCorrect: number;
  wpm: number;
  cpm: number;
  medianMs?: number | null;
  suspicious?: boolean;
}

const lessons = new Map(LESSONS.map((lesson) => [lesson.id, lesson]));

/** 游戏化榜单和贝壳币沿用课程星级口径；挑战沿用 U2 通过线。 */
export function isGamificationPass(r: PassRecord): boolean {
  if (!r.complete || r.suspicious || r.targetChars <= 0) return false;
  const acc = accuracy(r.firstTryCorrect, r.targetChars);
  if (r.kind === 'drill' && r.refId === CHALLENGE_ID) return acc >= passLine(CHALLENGE_UNIT);
  const lesson = r.kind === 'lesson' ? lessons.get(r.refId) : undefined;
  return !!lesson && lesson.kind !== 'guide' && lessonStars(lesson, { ...r, accuracy: acc }) > 0;
}

export type CoinRecord = PassRecord & {
  startedAt: number;
  /** 旧版奖励索引没有时长，仍可计算余额，但不参与每分钟收益推荐。 */
  durationMs?: number;
  score?: number | null;
  clientId?: string;
  syncRejection?: string;
  activityPassed?: boolean;
  activityVer?: number;
  activityRewardVer?: number;
  activity?: { activityVer: number; params?: unknown };
  islandStage?: number;
  postcard?: Postcard;
  postcardVerified?: boolean;
  rainLevel?: number;
  coral?: true;
  coralCorrect?: number;
} & ({ profileId: string } | { memberId: string });

/** 正课和每日挑战沿用旧版的本地余额规则，包括同步前已达标的记录。 */
export function isCoinCandidate(r: CoinRecord): boolean {
  if (!r.complete || r.suspicious) return false;
  if (r.kind === 'lesson' || (r.kind === 'drill' && r.refId === CHALLENGE_ID))
    return isGamificationPass(r);
  if (r.syncRejection) return false;
  if (r.kind === 'activity') return ACTIVITIES.has(r.refId) && r.activityPassed !== undefined;
  if (r.kind === 'game')
    return r.refId.startsWith('rain:') && r.rainLevel !== undefined && r.score != null;
  return (
    (r.refId === POSTCARD && !!r.postcard && r.postcardVerified === true) ||
    (r.coral === true && (r.coralCorrect ?? 0) >= CORAL_PASS)
  );
}

export const REPLAY_DAILY_COINS = 60;

/** 轻松、进阶各 144 关。同关接力和单人共享一次奖励，回练与旧版不发币。 */
export function islandCoinStage(record: CoinRecord) {
  if (
    record.kind !== 'activity' ||
    record.refId !== 'islands' ||
    !record.activityPassed ||
    (record.activity?.activityVer ?? record.activityVer) !== 2
  )
    return;
  if (!record.activity) return record.islandStage;
  const params = islandParams(record.activity.params, 2);
  if (params && !params.review) return (params.difficulty * 12 + params.island) * 12 + params.level;
}

/** 按 UTC+8 发放；课程、挑战沿用原有首通与递减规则。 */
export function* coinAwards(records: readonly CoinRecord[], memberId: string) {
  const mine = records.filter(
    (r) => ('profileId' in r ? r.profileId : r.memberId) === memberId && isCoinCandidate(r),
  );
  const validLessons = new Set(mine.filter((r) => r.kind === 'lesson').map((r) => r.refId));
  const passed = new Set<string>();
  const repaired = new Set<string>();
  const daily = new Map<string, number>();
  const rain = new Map<string, { score: number; level: number }>();
  // 无分数的旧课程只给珊瑚解锁，不进入奖励排序。
  for (const r of mine
    .filter((r) => r.kind !== 'lesson' || Number.isFinite(r.score))
    .sort(
      (a, b) =>
        a.startedAt - b.startedAt ||
        (a.score ?? 0) - (b.score ?? 0) ||
        (a.clientId ?? '').localeCompare(b.clientId ?? ''),
    )) {
    const day = dayIndex(r.startedAt);
    const spend = (key: string, n = 1) => {
      const id = `${day}:${key}`;
      const used = daily.get(id) ?? 0;
      daily.set(id, used + n);
      return used;
    };
    let award = 0;
    if (r.kind === 'activity') {
      const activity = ACTIVITIES.get(r.refId);
      if (!activity || r.activityPassed === undefined) continue;
      if (r.refId === 'islands') {
        const stage = islandCoinStage(r);
        if (stage === undefined || spend(`islands:${stage}`)) continue;
      }

      const coins = Math.max(
        0,
        Math.floor(
          activity.coins.perRun({
            score: r.score ?? 0,
            passed: r.activityPassed,
            chars: r.targetChars,
          }),
        ),
      );
      const legacy = (r.activityRewardVer ?? r.activityVer ?? r.activity?.activityVer ?? 1) === 1;
      const count = legacy ? spend(`activity-v1:${r.refId}`) : 0;
      const qualifying = r.activityPassed && coins > 0;
      const eligible = qualifying ? spend(`activity:${r.refId}`) : 0;
      if (!legacy && !qualifying) continue;
      const dailyLimit = legacy && r.refId === 'notes' ? 120 : (activity.dailyLimit ?? 1);
      const used = legacy ? count : eligible;
      if (activity.scoring === 'creative' && used >= dailyLimit) continue;
      award = used >= activity.coins.dailyFullCap ? Math.floor(coins / 5) : coins;
      if (activity.scoring === 'replay') {
        const paid = spend('activity-replay-coins', legacy ? award : 0);
        if (!legacy) {
          award = Math.max(0, Math.min(award, REPLAY_DAILY_COINS - paid));
          spend('activity-replay-coins', award);
        }
      }
    } else if (r.refId === POSTCARD && r.postcard && r.postcardVerified) {
      const tier = mailTier(r.postcard.edition);
      if (spend('postcard') < 3) award = 2 * tier + 2 * totals(r.postcard).stars;
    } else if (
      r.kind === 'game' &&
      r.refId.startsWith('rain:') &&
      r.rainLevel !== undefined &&
      r.score != null
    ) {
      const best = rain.get(r.refId) ?? { score: 0, level: 0 };
      const medals = MEDALS.filter(
        (medal) => best.level < medal.level && (r.rainLevel ?? 0) >= medal.level,
      );
      const coins =
        (r.score > best.score ? 3 : 0) + medals.reduce((n, medal) => n + medal.level, 0);
      rain.set(r.refId, {
        score: Math.max(best.score, r.score),
        level: Math.max(best.level, r.rainLevel),
      });
      award = Math.max(0, Math.min(coins, 18 - spend('rain', coins)));
    } else if (r.coral && (r.coralCorrect ?? 0) >= CORAL_PASS && validLessons.has(r.refId)) {
      if (repaired.has(r.refId)) continue;
      repaired.add(r.refId);
      if (spend('coral') < 3) award = 4;
    } else if (typeof r.score === 'number' && Number.isFinite(r.score) && isGamificationPass(r)) {
      const count = spend(r.refId);
      const coins = Math.floor(r.score / 100);
      award = count >= 2 ? Math.floor(coins / 5) : passed.has(r.refId) ? coins : 2 * coins;
      passed.add(r.refId);
    }
    yield { clientId: r.clientId, award, record: r };
  }
}

/** 从通关记录和拥有标记推导余额，离线跨设备超支时显示零。 */
export function coinsFor(
  records: readonly CoinRecord[],
  memberId: string,
  badges: Readonly<Record<string, number>> = {},
): number {
  let balance = 0;
  for (const { award } of coinAwards(records, memberId)) balance += award;
  for (const item of SHOP) if (badges[`own:${item.id}`] !== undefined) balance -= item.price;
  for (const item of themeItems) if (badges[`own:${item.id}`] !== undefined) balance -= item.price;
  for (const badge of Object.keys(badges)) balance -= keycapPurchaseItem(badge)?.price ?? 0;
  return Math.max(0, balance);
}

/** 返回指定局实际发放的币数，不受已购商品影响。 */
export function coinsForRun(records: readonly CoinRecord[], memberId: string, runId: string) {
  for (const { clientId, award } of coinAwards(records, memberId))
    if (clientId === runId) return award;
  return 0;
}
