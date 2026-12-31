// 活动与同步的共享类型。by AI.Coding
import type { ActiveInterval } from '../engine/active-intervals';
import type { KeyStat } from '../engine/adaptive';

export const ACTIVITY_MAX_MS = 180_000;
export const ISLAND_MAX_MS = 8 * 60_000;
export const ACTIVITY_MAX_BYTES = 8192;

/** 百键长关按实际练习时间计，老版短关和其他活动沿用原来的上限。 */
export function activityLimit(activity?: Activity, version = activity?.version) {
  if (activity?.id === 'islands' && version === 2) return ISLAND_MAX_MS;
  return Math.min(ACTIVITY_MAX_MS, activity?.durationMs ?? ACTIVITY_MAX_MS);
}

export type ActivityCategory = 'learn' | 'play' | 'create' | 'family';
export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

export interface FamilyItem {
  id: string;
  familyId: string;
  memberId: string;
  type: string;
  json: Json;
  ver: number;
  createdAt: number;
  updatedAt: number;
  deleted: boolean;
}

export interface FamilyItemRule {
  maxItems: number;
  maxBytes?: number;
  access: 'member' | 'parent';
  validate(
    json: unknown,
    ctx: {
      id: string;
      familyId: string;
      pin: boolean;
      memberId: string;
      previous: FamilyItem | undefined;
      familyItem(id: string): FamilyItem | undefined;
      hasMember(id: string): boolean;
    } & Pick<FamilyBadgeContext, 'now' | 'records'>,
  ): boolean;
}

export interface UnlockCtx {
  cleared(lessonId: string): boolean;
  learnedKeys: readonly string[];
}

export interface ActivityContext extends UnlockCtx {
  familyItem(id: string, version?: number): FamilyItem | undefined;
  startedAt?: number;
  /** 校验创作成果确实属于这一局和当前成员。 */
  identity?: { memberId: string; runId: string };
}

export interface ActivityResult {
  score: number;
  chars: number;
  passed: boolean;
  /** 由按键证据重放得到的首次命中与重复错误，不读取上传的统计值。 */
  typing?: { firstTryCorrect: number; extraErrors: number; accuracy: number };
}

export interface ActivityEvidence {
  activityVer: number;
  seed: number;
  params: Json;
  payload: Json;
}

export interface ActivityDraftEvidence {
  /** 自建卡包交付时可用原题恢复，只存在于本机存档，不进入上传证据。 */
  cardPack?: FamilyItem;
}

export interface ActivityRun extends ActivityEvidence, ActivityDraftEvidence {
  id: string;
  runId: string;
  profileId: string;
  startedAt: number;
  /** 码头按最近有效操作排序，仅存本机草稿，不参与判题和计时。 */
  lastActionAt?: number;
  /** 本机已交付但尚待写盘的原始证据。创作时 payload 仍是可编辑原稿。 */
  retryEvidence?: Json;
  elapsedMs: number;
  activeIntervals?: ActiveInterval[];
}

export interface FamilyBadgeContext {
  memberId: string;
  now: number;
  records(
    from: number,
    to: number,
  ): readonly (ActivityEvidencePartial & {
    memberId: string;
    kind: 'lesson' | 'drill' | 'game' | 'activity';
    refId: string;
    startedAt: number;
    durationMs: number;
    complete: boolean;
    targetChars: number;
    firstTryCorrect: number;
  })[];
  items(type: string): readonly FamilyItem[];
}

interface ActivityEvidencePartial {
  activity?: ActivityEvidence;
  activityPassed?: boolean;
}

export interface CollectionRule {
  label(id: string): string;
  /** 只接收服务端已校验且未标可疑的活动结果。 */
  earn?(evidence: ActivityEvidence, result: ActivityResult): readonly string[];
  verifyFamily?(id: string, ctx: FamilyBadgeContext): boolean;
  /** 只接受这个玩法目录定义的收藏 ID。 */
  accepts?(id: string): boolean;
}

export interface ActivitySuggestion {
  text: string;
  label: string;
  params?: Json;
}

export interface SuggestionContext extends UnlockCtx {
  confusions: readonly { key: string; pressed: string; count: number }[];
}

export interface ActivityReplay<Task = unknown> {
  build(seed: number, params: unknown, ctx: ActivityContext): Task | null;
  verify(task: Task, evidence: unknown, elapsedMs: number): ActivityResult | null;
  /** 还没交卷的本机草稿也可能存在玩法特有的完整性约束，沿用该局出题版本。 */
  validateCheckpoint?(task: Task, payload: Json, elapsedMs: number): boolean;
}

interface ActivityDraftPolicy {
  prepare?(
    run: ActivityRun,
    context: ActivityContext,
    familyId?: string,
  ): {
    context: ActivityContext;
    draftPatch?: ActivityDraftEvidence;
  };
  unavailable?: { draft: string; submitted?: string; restartWithDefault?: boolean };
}

export interface VariantExposure {
  concept: string;
  firstSeenAt: number;
  hintExposed?: boolean;
  answerExposed?: boolean;
  firstPredictionCorrect?: boolean;
  guidedDone?: boolean;
}

export interface Activity<Task = unknown> {
  id: string;
  version: number;
  title: string;
  icon: string;
  desc: string;
  category: ActivityCategory;
  unlock(ctx: UnlockCtx): boolean;
  unlockHint: string;
  legacyUnlock?(ctx: UnlockCtx): boolean;
  scoring: 'replay' | 'creative' | 'none';
  /** 对象型证据按玩法版本声明允许持久化的字段。 */
  evidenceFields?: Readonly<
    Record<number, { params?: readonly string[]; payload?: readonly string[] }>
  >;
  replay?: ActivityReplay<Task>;
  versions?: Readonly<Record<number, ActivityReplay<Task>>>;
  validateCreation?(payload: unknown, ctx: ActivityContext): ActivityResult | null;
  creativeVersions?: Readonly<Record<number, NonNullable<Activity['validateCreation']>>>;
  /** 创作型硬上限，默认每天一局。 */
  dailyLimit?: number;
  /** 小于三分钟的玩法可声明自己的计时上限。 */
  durationMs?: number;
  coins: { perRun(result: ActivityResult): number; dailyFullCap: number };
  ranked: boolean;
  /** 到时仍无有效行动的空局不生成结算。 */
  discardEmptyAtLimit?: true;
  draftPolicy?: ActivityDraftPolicy;
  rankEvidence?(evidence: ActivityEvidence): boolean;
  /** 验证新上传的参数快照，历史重放仍使用原版本。 */
  uploadParams?(params: Json, ctx: ActivityContext): boolean;
  params?(ctx: ActivityContext, stats: Readonly<Record<string, KeyStat>>): Json;
  familyItems?: Readonly<Record<string, FamilyItemRule>>;
  collections?: Readonly<Record<string, CollectionRule>>;
  suggest?(ctx: SuggestionContext): ActivitySuggestion | undefined;
  harborPriority?(ctx: UnlockCtx): number;
  restartMode?: 'round' | 'creative' | 'none';
  hasMeaningfulAction?(payload: Json): boolean;
}

export interface ActivityViewProps<Task = unknown> {
  task: Task | null;
  runId: string;
  elapsedMs: number;
  activityVer: number;
  startedAt: number;
  time(): number;
  leave(): void;
  discard(): Promise<void>;
  restart(params: Json): Promise<void>;
  hold(value: boolean): void;
  compose(value: boolean): void;
  print(value: boolean): void;
  paused: boolean;
  /** 外壳正在保存结算，本局画面马上退出或回到暂停状态。 */
  saving?: boolean;
  checkpoint: Json;
  /** 保存纯 JSON 观测/作品，在每个可暂停点调用。 */
  update(payload: Json, safePoint?: boolean): void;
  finish(payload: Json): void;
  readingMode?: 'visual' | 'short';
  onForkDraft?: () => Promise<void>;
  recordExposure?: (variantId: string, patch: Partial<VariantExposure>) => Promise<void>;
  getExposure?: (variantId: string) => VariantExposure | undefined;
  onMeaningfulAction?: () => void;
}
