// 应用路由、同步与全站护眼计时。by AI.Coding
import { memberLabel } from '../activities/islands/history';
import type { ActiveInterval } from '../engine/active-intervals';
import type { IslandStyle } from '../engine/island-style';
import { islandAppearance } from './island-appearance';
import {
  ACTIVITIES,
  activityBadges,
  activityContext,
  replayActivity,
  suspiciousActivity,
} from '../activities/index';
import { prepareActivityReplay } from '../activities/session-rules';
import type {
  Activity,
  ActivityContext,
  ActivityRun,
  ActivityResult,
  FamilyItem,
  Json,
  SuggestionContext,
} from '../activities/types';
import type { RainEvidence } from '../engine/rain';
import { coinsForRun } from '../engine/combo';
import type { KeycapId } from '../engine/individual-keycaps';
import { summarizeConfusions } from './next-practice';
import { playedActivityIdSet } from '../engine/errands';
import { AppRest } from '../engine/rest';
import {
  fingeringLearned,
  fingeringTip,
  suggestedFinger,
  type PostureTip,
} from '../content/fingering';
import type { FingerId } from '../engine/fingers';
import { makeBottle } from '../content/bottle';
import {
  MAIL_TIERS,
  mailTier,
  POSTCARD,
  replayMail,
  totals,
  type MailDraft,
  type MailEvidence,
} from '../engine/postcard';
import { SvelteMap, SvelteSet } from 'svelte/reactivity';
import { imeDrillRef, lessonHighlights } from '../engine/metrics';
import { appendPractice, practiceRow, practiceSince, recentPractice } from './practice-history';
import { isGamificationPass, SCORE_VERSION, type SHOP } from '../engine/combo';
import { buildCoral, coralCorrect, CORAL_PASS } from '../engine/coral';
import { buildQuickReview, type QuickReview } from '../engine/lesson-feedback';
import type { ImeWord } from '../content/words';
// 全局状态：当前档案、进度、逐键统计、近期记录、路由。所有写入经 Repo。

import { type KeyStat } from '../engine/adaptive';
import { detectWeakHand } from '../engine/stats';
import { isCleared, isUnlocked, type LessonProgress } from '../engine/progress';
import { lessonStars } from '../engine/scoring';
import type { SessionSummary } from '../engine/session';
import { CHALLENGE_ID, LESSONS, type Lesson } from '../content/lessons';
import { challengeKeys, selectChallengeWeak, type ChallengeSnapshot } from '../content/challenge';
import {
  dropFamilyDb,
  familyDbName,
  openDb,
  requestPersist,
  type Profile,
  type SessionRec,
} from '../store/db';
import {
  ApiError,
  setToken,
  api,
  setFamilyHeader,
  pushOutbox,
  pullFamily,
  PULL_DEFERRED,
  type FamilyInfo,
} from '../store/family';
import {
  EarlierActivitySubmission,
  MailDraftConflict,
  MissingProfileError,
  PendingMemberDeletionError,
  Repo,
  type FittingChanges,
  type PracticeWrite,
} from '../store/repo';
import { SHOWCASE_LIMIT, type MemberAppearancePatch } from '../engine/member-appearance';
import { reconcilePendingMemberDeletions } from '../store/member-archive';
import { setSound } from '../audio/sound';
import { earnedBadges, type Badge } from '../content/badges';
import { CLOCK_TOO_FAR_AHEAD, dayStart, ymd } from '../engine/time';

/** 普通加练、回练和每日挑战共用练习页。 */
export type DrillRoute =
  | {
      name: 'drill';
      text: string;
      weak: string[];
      /** 自选回练只在本页反馈，绝不按 rescueFor 结算。 */
      reviewFor?: string;
      rescueFor?: string;
      coralFor?: string;
      ime?: ImeWord[];
      finger?: FingerId;
      challenge?: false;
    }
  | {
      name: 'drill';
      challenge: true;
      reviewFor?: never;
      rescueFor?: never;
      coralFor?: never;
      ime?: never;
      finger?: never;
    };

/** 暂存和结算用同一个记录编号。 */
export function drillRef(route: DrillRoute) {
  if (route.challenge) return CHALLENGE_ID;
  if (route.reviewFor) return route.reviewFor;
  if (route.ime && route.rescueFor) return imeDrillRef(route.rescueFor);
  return route.coralFor ?? route.rescueFor ?? 'daily';
}

/** 试衣间不管理关卡，往返时按原入口还原选择。 */
export type FittingRoute = {
  name: 'fitting';
  from: 'map' | 'islands';
  islandFrom?: 'map' | 'harbor';
  island?: number;
  level?: number;
  difficulty?: number;
};

export type Route =
  | { name: 'profiles' }
  | { name: 'map' }
  | { name: 'lesson'; lessonId: string }
  | DrillRoute
  | { name: 'result'; result: LessonResult }
  /** memberId：家长从周报点进来看某个成员（只读，返回家长区） */
  | { name: 'progress'; memberId?: string; parentFrom?: 'profiles' | 'map' }
  | { name: 'parent'; from?: 'profiles' | 'map' }
  | { name: 'board' }
  /** 家庭账户：登录、注册、恢复码重置、必须改密码 */
  | {
      name: 'account';
      mode?: 'login' | 'register' | 'recover' | 'change' | 'pin';
      parentFrom?: 'profiles' | 'map';
    }
  | { name: 'postoffice'; from?: 'harbor' }
  | { name: 'harbor' }
  | {
      name: 'activity';
      id: string;
      params?: Json;
      resume?: boolean;
      /** 同一关可能同时有旧短题和新版长题，只恢复孩子点选的那一局。 */
      resumeRunId?: string;
      fresh?: boolean;
      /** 从课程结算页等非码头入口进入时指定返回目标与下一步主操作；省略则回出海码头。 */
      back?: {
        label: string;
        route: Route;
        next?: { label: string; route: Route };
      };
    }
  | { name: 'games' }
  | { name: 'badges' }
  | FittingRoute
  | {
      name: 'islands';
      from?: FittingRoute['islandFrom'];
      island?: number;
      level?: number;
      difficulty?: number;
    }
  | { name: 'rain'; mode: string };

export interface LessonResult {
  /** 与保存进队列的 clientId 对应，结算页按本局核对同步状态。 */
  runId: string;
  inputMode?: 'ime';
  retryWords?: ImeWord[];
  /** 未过关时提供本局错键或错词，短练结束后只能返回原课。 */
  quickReview?: QuickReview;
  reviewFor?: string;
  saveNotice?: string;
  /** 只跟随本局的备份回执，不把历史记录或数据库连接带到结算页。 */
  backup?: Promise<boolean>;
  inviteHistory?: {
    familyId: string;
    profileId: string;
    dataRev: number;
    played: string[];
  };
  confusions?: SuggestionContext['confusions'];
  postureTip?: PostureTip;
  fingerDrill?: FingerId;
  lessonId?: string;
  /** 结算页继续练习的目标；复习时沿本次课程顺序前进。 */
  nextLessonId?: string;
  kind: 'lesson' | 'drill';
  rescueFor?: string;
  challengeAt?: number;
  coralDrill?: DrillRoute;
  coralCorrect?: number;
  summary: Omit<SessionSummary, 'observations'>;
  stars: number;
  passed: boolean;
  needRescue: boolean;
  /** 本次刚解锁的下一课 */
  unlocked?: Lesson;
  /** 本次新得的勋章 */
  badges?: Badge[];
}

export const isMac = /Mac|iPad|iPhone/.test(globalThis.navigator?.platform ?? '');
export const REST_AFTER_MS = 15 * 60000;
export interface AccountRequest {
  readonly version: string | undefined;
  readonly signal: AbortSignal;
  readonly signOutRecovery?: { readonly storedVersion: string | undefined };
}
/** 回到前台、进页面时：上次同步超过 15 秒就再同步 */
const SYNC_STALE_MS = 15000;
/** 给网络请求和落盘留出时间，从本轮发起时间计算下次拉取。 */
const SYNC_POLL_MS = 40000;
const SYNC_WAIT_NOTICE_MS = 15000;
const SYNC_REQUEST_BUDGETS = [15000, 30000, 60000, 120000, 300000];
const FAMILY_SESSION_MARKER = 'kids-typing:family-session-version';
const EMPTY_SYNC_ITEMS = {
  packs: 0,
  works: 0,
  members: 0,
  rejected: 0,
  reconcile: 0,
  pin: 0,
  pinPacks: 0,
};
/** 同步失败后的重试间隔 */
const SYNC_BACKOFF = [5000, 15000, 60000, 300000];
const SYNC_OFFLINE = Symbol('network offline');
type SyncKind = 'push' | 'full';
type SyncCause = 'passive' | 'changes' | 'return' | 'manual';
const BUSY_ROUTES: readonly Route['name'][] = ['lesson', 'drill', 'rain', 'postoffice', 'activity'];

interface PracticeRun extends Partial<ChallengeSnapshot> {
  startedAt: number;
  runId: string;
  profileId: string;
}
/** 标签页的兜底凭证，保留旧格式以便本机库不可写时仍可恢复。 */
const PENDING_RESULT = 'kids-typing.pending-result.v1';
const pendingResultKey = (familyId: string, runId: string | number) =>
  `${PENDING_RESULT}.${familyId}.${runId}`;
const practiceId = (write: PracticeWrite) =>
  write.session.clientId ?? write.session.runId ?? write.session.startedAt;

/** 重放、跨窗口冲突恢复和正常提交都落成同一种成绩凭证。 */
function activityWrite(
  activity: Activity,
  run: ActivityRun,
  result: ActivityResult,
  draftKey: string,
): PracticeWrite {
  const { activityVer, params, payload, seed } = run;
  const evidence = { activityVer, params, payload, seed };
  const suspicious = suspiciousActivity(activity.id, evidence, result);
  const typing = activity.id === 'islands' ? result.typing : undefined;
  return {
    session: {
      runId: run.runId,
      profileId: run.profileId,
      startedAt: run.startedAt,
      kind: 'activity',
      refId: activity.id,
      durationMs: run.elapsedMs,
      activeIntervals: run.activeIntervals,
      complete: true,
      activity: evidence,
      activityPassed: result.passed,
      score: activity.scoring === 'replay' && !suspicious ? result.score : null,
      suspicious,
      activityRewardVer: 2,
      targetChars: result.chars,
      firstTryCorrect: typing?.firstTryCorrect ?? result.chars,
      extraErrors: typing?.extraErrors ?? 0,
      accuracy: typing?.accuracy ?? (result.chars ? 1 : 0),
      wpm: 0,
      cpm: run.elapsedMs ? Math.min(100000, (result.chars * 60000) / run.elapsedMs) : 0,
      maxCombo: 0,
      perKey: {},
    },
    observations: [],
    badgeIds: suspicious ? [] : activityBadges(activity, evidence, result),
    draftKey,
  };
}

export class AppState {
  repo: Repo | null = null;
  /** 本机小库（kids-typing）：只记着当前登录的家庭和令牌 */
  localRepo: Repo | null = null;
  /** 登录的家庭；null = 没登录（只能看登录页） */
  family = $state<FamilyInfo | null>(null);
  private registeredHere = $state(false);
  /** 新设备须先确认家庭已有档案；本次成功注册的空家庭可以直接加人。 */
  get familyRosterPending() {
    return !!this.family && !this.registeredHere && this.lastSyncAt === undefined;
  }
  /** 恢复前台前先确认账户版本，保留正在练习页的组件实例。 */
  sessionChecking = $state(false);
  private sessionVersion?: string;
  private checkingSessionVersion?: Promise<void>;
  private visibilityEpoch = 0;
  /** 家长 PIN 状态（服务端会话上）到什么时候 */
  pinUntil = $state(0);
  private pinExpiry?: ReturnType<typeof setTimeout>;
  // 网络恢复、刷新或其他标签页交还后，旧的 /me 响应不得重新解锁。
  private pinEpoch = 0;
  pinLockPending = $state(false);
  private pinLockRequest?: Promise<void>;
  private abort = new AbortController();
  ready = $state(false);
  error = $state('');
  dbBlocked = $state(false);
  stale = $state(false);
  profiles = $state<Profile[]>([]);
  profile = $state<Profile | null>(null);
  progress = $state<Record<string, LessonProgress>>({});
  keyStats = $state<Record<string, KeyStat>>({});
  // 练习记录只整体替换，局末筛选和地图汇总无需给每个历史按键创建响应式代理。
  sessions = $state.raw<SessionRec[]>([]);
  /** 当前成员历次成绩中的榜单和个人最佳，每课最多六条。 */
  scoredLessons = $state.raw<SessionRec[]>([]);
  private activeRoute = $state<Route>({ name: 'profiles' });
  private lastOpenedUnit?: number;

  get route(): Route {
    return this.activeRoute;
  }

  /** 所有练习入口经过这里；在进度可能变化前记住本局所在岛。 */
  set route(next: Route) {
    if (next.name === 'account' && this.activeRoute.name !== 'account') this.stopSync();
    const lessonId =
      next.name === 'lesson'
        ? next.lessonId
        : next.name === 'drill'
          ? (next.coralFor ?? next.rescueFor ?? next.reviewFor)
          : undefined;
    // 仅与课程绑定的练习才改变回岛位置。
    if (lessonId) {
      const lesson = LESSONS.find((l) => l.id === lessonId);
      if (lesson) this.lastOpenedUnit = lesson.unit;
    }
    if (next !== this.activeRoute) {
      this.rest = null;
      this.activitySettled = false;
    }
    this.activeRoute = next;
    // 即使这局没有触发上传，离开练习也应补拉一次。
    if (this.busy && this.canSync) {
      this.fullSyncOnReturn = true;
      this.activePull?.abort();
    }
  }

  /** 地图每次打开时读取一次，之后可自由翻页。 */
  get mapUnit(): number {
    return this.lastOpenedUnit ?? this.currentLesson.unit;
  }
  /** 连续玩了几局游戏（上课后清零） */
  gamesInRow = $state(0);
  activitySettled = $state(false);
  /** 距离上次休息累计练习的毫秒数 */
  get practiceMs() {
    return this.restClock.elapsedMs;
  }

  private restClock = new AppRest(REST_AFTER_MS);
  rest = $state<{ ready: boolean; resume: () => void } | null>(null);

  /** 仅累计当前成员在前台、实际开练时的时长。 */
  activeTick(ms: number) {
    if (globalThis.document?.visibilityState !== 'hidden') this.restClock.add(ms);
  }

  /** 安全点先暂停，等本局存下后再出现休息提示。 */
  restAt(save: () => Promise<boolean> | boolean, resume: () => void) {
    if (this.rest || !this.restClock.due) return false;
    const entry = { ready: false, resume };
    const route = this.route;
    this.rest = entry;
    void Promise.resolve()
      .then(save)
      .then((saved) => {
        if (this.route !== route || this.rest?.resume !== resume) return;
        this.rest = saved ? { ...entry, ready: true } : null;
      })
      .catch(() => {
        if (this.route === route && this.rest?.resume === resume) this.rest = null;
      });
    return true;
  }

  /** 继续后全站重新累计十五分钟。 */
  finishRest() {
    if (!this.rest?.ready) return;
    const { resume } = this.rest;
    this.rest = null;
    this.restClock.reset();
    resume();
  }
  /** 云同步 */
  syncState = $state<'idle' | 'syncing' | 'ok' | 'error'>('idle');
  syncError = $state('');
  syncWaiting = $state(false);
  /** 多页下载完成前，即使已有上次成功时间也不能把本轮显示为完成。 */
  syncIncomplete = $state(false);
  familyItemNotice = $state('');
  authRequired = $state<'login' | 'change' | null>(null);
  /** 上次完整同步（上传 + 下载）成功的时间 */
  lastSyncAt = $state<number>();
  /** 还没上传的练习条数 */
  pending = $state(0);
  syncItems = $state({ ...EMPTY_SYNC_ITEMS });
  /** 还有需要发送的记录、作品或成员状态。 */
  get hasUploads() {
    const { packs, works, members } = this.syncItems;
    return !!(this.pending || packs || works || members);
  }
  /** 设备时间超前被拒绝，保留提示直到用户手动同步。 */
  clockRejected = $state(false);
  online = $state(globalThis.navigator?.onLine ?? true);
  /** 小八的一句播报（别的设备上的新成绩），几秒后自动消失 */
  notice = $state('');
  /** 同步写进了新数据：读本地库的页面跟着刷新 */
  dataRev = $state(0);
  private syncTimer: ReturnType<typeof setTimeout> | undefined;
  private pollTimer?: ReturnType<typeof setTimeout>;
  private watchingSync = false;
  private nextPollAt = 0;
  private retryUploadsAt?: number;
  /** 练习途中安排或降级的完整同步，离开练习就补做。 */
  private fullSyncOnReturn = false;
  private noticeTimer: ReturnType<typeof setTimeout> | undefined;
  private syncing: Promise<void> | null = null;
  private retryCurrentSync?: AbortController;
  private activePull?: AbortController;
  /** 只保留确实还需要处理的变化、回程下载或手动重试。 */
  private queued: { kind: SyncKind; cause: SyncCause; changes: boolean } | null = null;
  /** 连续失败次数：重试间隔逐步拉长 */
  private failures = 0;
  private syncRetryAt = 0;

  private dbEvents = {
    onBlocked: () => (this.dbBlocked = true),
    onStale: () => (this.stale = true),
  };

  async init() {
    try {
      const db = await openDb(this.dbEvents);
      this.dbBlocked = false;
      this.localRepo = new Repo(db);
      void requestPersist(db).catch(() => false);
      const tx = db.transaction('meta');
      const [fam, token, version] = await Promise.all([
        tx.store.get('currentFamily') as Promise<FamilyInfo | undefined>,
        tx.store.get('familyToken') as Promise<string | undefined>,
        tx.store.get('familySessionVersion') as Promise<string | undefined>,
      ]);
      this.sessionVersion = version;
      this.watchSync();
      if (!this.checkSessionVersion(this.readSessionVersion())) {
        // 退出已在另一页同步公布，即使它的本地事务尚未完成也不得打开旧资料。
        this.ready = true;
        return;
      }
      setToken(token);
      if (fam) await this.openFamily(fam);
      this.ready = true;
      if (token || fam) void this.checkSession();
    } catch (e) {
      this.error = String(e);
    }
  }

  // ---------- 登录 / 退出 ----------

  /** 进入账户流程或关闭家庭库前，先取消当前批次和定时同步。 */
  private stopSync() {
    this.abort.abort();
    this.abort = new AbortController();
    this.clearSyncTimer();
    clearTimeout(this.pollTimer);
    this.syncRetryAt = 0;
    this.fullSyncOnReturn = false;
    this.syncState = 'idle';
    this.syncError = '';
    this.syncWaiting = false;
    this.retryCurrentSync = undefined;
    this.activePull = undefined;
    this.familyItemNotice = '';
    this.syncing = null;
    this.queued = null;
  }

  private clearProfileData() {
    this.repo?.invalidateProgressSessions();
    this.rest = null;
    this.restClock.reset();
    this.progress = {};
    this.keyStats = {};
    this.sessions = [];
    this.scoredLessons = [];
    this.lastOpenedUnit = undefined;
  }

  /** 清空旧家庭的内存数据。 */
  private resetMemory() {
    this.stopSync();
    this.selectSequence++;
    this.selecting = false;
    this.profile = null;
    this.profiles = [];
    this.clearProfileData();
    this.pinEpoch++;
    this.pinLockRequest = undefined;
    this.pinLockPending = false;
    this.setPinExpiry(0);
    this.authRequired = null;
    this.lastSyncAt = undefined;
    this.registeredHere = false;
    this.syncIncomplete = false;
    this.pending = 0;
    this.syncItems = { ...EMPTY_SYNC_ITEMS };
    this.nextPollAt = 0;
    this.retryUploadsAt = undefined;
    this.clockRejected = false;
    this.failures = 0;
    this.recoveryPending = 0;
    this.pendingResultKeys.clear();
    this.refreshOnReturn = false;
    this.notice = '';
  }

  /** 没登录：清空内存，回到首页的登录框 */
  private signedOut() {
    this.resetMemory();
    this.changes?.close();
    this.changes = undefined;
    this.repo?.db.close();
    this.repo = null;
    this.family = null;
    setFamilyHeader(undefined);
  }

  /** 浏览器只广播随机版本号，令牌仍由本机数据库保存。 */
  private readSessionVersion(): string | null | undefined {
    try {
      return globalThis.localStorage?.getItem(FAMILY_SESSION_MARKER);
    } catch {
      return undefined;
    }
  }

  /** 先公布退出版本，接收页即刻遮蔽；广播与共享库为存储事件不可用时兜底。 */
  private announceSessionVersion(version: string, previous = this.sessionVersion) {
    try {
      globalThis.localStorage?.setItem(FAMILY_SESSION_MARKER, version);
    } catch {
      // 禁用网页存储时还可走广播与共享库校验。
    }
    this.changes?.postMessage({ sessionVersion: version, sessionPrevious: previous ?? null });
  }

  /** 旧标签页只锁定自身，旧登录响应不能修改后来会话。 */
  private checkSessionVersion(version: string | null | undefined): boolean {
    if (!version || version === this.sessionVersion) return true;
    this.signedOut();
    this.sessionVersion = version;
    this.sessionChecking = false;
    setToken(undefined);
    this.route = { name: 'profiles' };
    return false;
  }

  /** 前台入口先同步读取浏览器版本；共享库校验作为存储事件的兜底。 */
  private async verifySessionVersion() {
    const browser = this.readSessionVersion();
    if (!this.checkSessionVersion(browser) || browser) return;
    if (!this.localRepo || this.checkingSessionVersion) return this.checkingSessionVersion;
    const local = this.localRepo;
    this.checkingSessionVersion = local.getMeta('familySessionVersion').then((version) => {
      if (local === this.localRepo) this.checkSessionVersion(version);
    });
    try {
      await this.checkingSessionVersion;
    } finally {
      this.checkingSessionVersion = undefined;
    }
  }

  private async openFamily(fam: FamilyInfo, newlyRegistered = false) {
    this.signedOut();
    this.family = fam;
    this.registeredHere = newlyRegistered;
    setFamilyHeader(fam.id);
    const signal = this.abort.signal;
    const repo = new Repo(await openDb(this.dbEvents, familyDbName(fam.id)));
    if (signal.aborted) {
      repo.db.close();
      return;
    }
    this.dbBlocked = false;
    this.repo = repo;
    this.route = { name: 'profiles' };
    if (typeof BroadcastChannel !== 'undefined') {
      this.changes = new BroadcastChannel(familyDbName(fam.id));
      this.changes.onmessage = ({ data }) => {
        if (data && typeof data.sessionVersion === 'string') {
          if (data.sessionPrevious === (this.sessionVersion ?? null))
            this.checkSessionVersion(this.readSessionVersion() || data.sessionVersion);
          return;
        }
        if (data === 'pin-locked') {
          this.pinEpoch++;
          this.pinLockPending = true;
          this.setPinExpiry(0);
          return;
        }
        if (data === 'pin-lock-confirmed') {
          const epoch = this.pinEpoch;
          void repo
            .getMeta('pendingPinLock')
            .then((pending) => {
              if (!pending && repo === this.repo && epoch === this.pinEpoch)
                this.pinLockPending = false;
            })
            .catch(() => {});
          return;
        }
        if (data === 'practice-pending') {
          void this.refreshRecoveryPending();
          return;
        }
        if (data === true) repo.invalidateProgressSessions(true);
        if (!this.busy) void this.afterDataReplaced(false);
        else this.refreshOnReturn = true;
      };
    }
    const locked = await repo.getMeta('pendingPinLock');
    if (repo !== this.repo) return;
    this.pinLockPending ||= !!locked;
    await this.recoverResults(true);
    if (repo !== this.repo) return;
    await repo.requeueUnconfirmedLessons();
    if (repo !== this.repo) return;
    const [
      { profiles, lastSyncAt },
      pending,
      last,
      chooseMember,
      snapshotPending,
      syncItems,
      pull,
    ] = await Promise.all([
      repo.profileRoster(),
      repo.countOutbox(),
      repo.getMeta('lastMemberId'),
      repo.getMeta('chooseMemberOnStart'),
      repo.getMeta('snapshotPending'),
      repo.countSyncItems(),
      repo.pullStart(),
    ]);
    if (repo !== this.repo) return;
    this.profiles = profiles;
    this.lastSyncAt = lastSyncAt;
    this.syncIncomplete = !!pull.checkpoint;
    this.pending = pending;
    this.syncItems = syncItems;
    // 共用电脑可先选人。单人家庭、未启用时仍直接回到上次成员的地图。
    const choose = chooseMember && profiles.length > 1;
    const p = !choose && this.profiles.find((x) => x.id === last);
    // 自动进入档案时，补发勋章后再备份一次。停在选人页也要保护已落库的成绩。
    if (p && !this.recoveryPending) await this.selectProfile(p, undefined, snapshotPending);
    else if (snapshotPending) void this.backup(repo, false);
  }

  /** 登录或注册成功 */
  async enterFamily(
    fam: FamilyInfo,
    pinUntil = 0,
    token?: string,
    newlyRegistered = false,
    request = this.accountRequest,
  ) {
    if (token) {
      if (!(await this.rememberFamily(fam, token, false, request))) return;
    } else if (
      !this.accountRequestCurrent(request) ||
      !(await this.saveCurrentFamily(fam, request.version)) ||
      !this.accountRequestCurrent(request)
    ) {
      return;
    }
    await this.openFamily(fam, newlyRegistered);
    if (this.family?.id !== fam.id) return;
    if (!this.pinLockPending) this.setPinExpiry(pinUntil);
    await this.checkSession();
  }

  /** 保存注册或待改密会话，刷新页面后仍可继续。 */
  async rememberFamily(
    fam: FamilyInfo,
    token: string,
    mustChangePassword = false,
    request = this.accountRequest,
  ) {
    if (!(await this.writeAccountSession(request, token, fam))) return false;
    if (this.family && this.family.id !== fam.id) this.signedOut();
    setFamilyHeader(fam.id);
    // 同一家庭从账户页返回选人后，点击同步仍应进入改密页。
    if (mustChangePassword && this.family?.id === fam.id) this.authRequired = 'change';
    return true;
  }

  /** 登录、注册、改密码以后服务端给的新令牌 */
  async setFamilyToken(t: string | undefined, request = this.accountRequest) {
    return this.writeAccountSession(request, t);
  }

  /** 比较请求发起时的版本，和凭证写入共用一个事务。 */
  private async writeAccountSession(request: AccountRequest, token?: string, fam?: FamilyInfo) {
    const local = this.localRepo;
    if (!local || !this.accountRequestCurrent(request)) return false;
    const tx = local.db.transaction('meta', 'readwrite');
    const previous = (await tx.store.get('familySessionVersion')) as string | undefined;
    const recovery = request.signOutRecovery;
    const canReplace =
      previous === request.version ||
      (fam &&
        recovery &&
        previous === recovery.storedVersion &&
        request.version === this.readSessionVersion());
    if (!canReplace || !this.accountRequestCurrent(request)) {
      await tx.done;
      if (this.accountRequestCurrent(request) && !this.readSessionVersion()) {
        this.checkSessionVersion(previous);
      }
      return false;
    }
    const version = crypto.randomUUID();
    await Promise.all([
      fam && tx.store.put(fam, 'currentFamily'),
      tx.store.put(token, 'familyToken'),
      tx.store.put(version, 'familySessionVersion'),
      tx.done,
    ]);
    if (!this.accountRequestCurrent(request)) return false;
    this.sessionVersion = version;
    this.announceSessionVersion(version, request.version);
    setToken(token);
    return true;
  }

  /** 账户表单绑定当前页的会话，旧请求返回后不能接着改密码、设 PIN 或登录。 */
  get accountRequest(): AccountRequest {
    const request = { version: this.sessionVersion, signal: this.abort.signal };
    this.checkSessionVersion(this.readSessionVersion());
    return request;
  }

  get accountSignal() {
    return this.accountRequest.signal;
  }

  /** 退出标记可能已公布，而旧凭证未清理。主动登录前同时记下两边的版本。 */
  async beginAccountRequest(request = this.accountRequest): Promise<AccountRequest> {
    if (this.family || !request.version || request.version !== this.readSessionVersion()) {
      return request;
    }
    const storedVersion = await this.localRepo?.getMeta('familySessionVersion');
    if (storedVersion === request.version || !this.accountRequestCurrent(request)) return request;
    return { ...request, signOutRecovery: { storedVersion } };
  }

  private accountRequestCurrent(request: AccountRequest): boolean {
    return (
      !request.signal.aborted &&
      request.version === this.sessionVersion &&
      this.checkSessionVersion(this.readSessionVersion())
    );
  }

  /** 本机凭证与家长态先锁定，慢注销只撤销当次请求携带的旧令牌。 */
  async logout() {
    const localSignOut = this.clearSession();
    // 服务端注销仅按调用时的令牌撤销，之后重新登录不会被该响应影响。
    const serverSignOut = api(
      'POST',
      '/api/auth/logout',
      undefined,
      AbortSignal.timeout(SYNC_WAIT_NOTICE_MS),
    ).catch(() => {});
    setToken(undefined);
    await Promise.all([localSignOut, serverSignOut]);
  }

  /** 一次事务清理旧指针，只能改动本页最初持有的会话。 */
  private async clearSession() {
    const previous = this.sessionVersion;
    const browserVersion = this.readSessionVersion();
    if (browserVersion && browserVersion !== previous) {
      this.checkSessionVersion(browserVersion);
      return;
    }
    const version = crypto.randomUUID();
    this.announceSessionVersion(version);
    this.signedOut();
    this.route = { name: 'profiles' };
    this.sessionVersion = version;
    const tx = this.localRepo!.db.transaction('meta', 'readwrite');
    if ((await tx.store.get('familySessionVersion')) === previous) {
      await Promise.all([
        tx.store.delete('currentFamily'),
        tx.store.delete('familyToken'),
        tx.store.put(version, 'familySessionVersion'),
      ]);
    }
    await tx.done;
  }

  /** 保留旧版离线入口，但迟到的 /me 只能更新发出请求时的会话。 */
  private async saveCurrentFamily(fam: FamilyInfo, version = this.sessionVersion) {
    const local = this.localRepo;
    if (!local || !this.checkSessionVersion(this.readSessionVersion())) return false;
    const tx = local.db.transaction('meta', 'readwrite');
    const current = await tx.store.get('familySessionVersion');
    if (current === version) await tx.store.put(fam, 'currentFamily');
    await tx.done;
    return current === version && version === this.sessionVersion;
  }

  /** 删除可能跨过退出和换号。响应只属于发起请求时的家庭。 */
  async deleteFamily(confirmName: string, password: string) {
    const id = this.family?.id;
    const repo = this.repo;
    const request = this.accountRequest;
    if (!id || !repo || request.signal.aborted) return;
    try {
      await api('DELETE', '/api/family', { confirmName, password });
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 410 && error.code === 'family deleted')) {
        if (this.repo === repo && this.accountRequestCurrent(request)) throw error;
        return;
      }
    }
    await this.wipeFamily(id);
  }

  /** 只清理服务端已确认注销的家庭，保留其他家庭的会话和待传。 */
  private async wipeFamily(id: string | undefined) {
    if (!id) return;
    if (this.family?.id === id) {
      const localSignOut = this.clearSession();
      setToken(undefined);
      await localSignOut;
    }
    await dropFamilyDb(id).catch(() => {});
  }

  /** 启动时确认会话还有效 */
  async checkSession() {
    const signal = this.abort.signal;
    const version = this.sessionVersion;
    const epoch = this.pinEpoch;
    if (this.pinLockPending) await this.retryPinLock();
    if (signal.aborted) return;
    try {
      const me = await api<{
        family: FamilyInfo;
        mustChangePassword: boolean;
        pinSet: boolean;
        pinUntil: number;
      }>('GET', '/api/me', undefined, signal);
      if (signal.aborted || !(await this.saveCurrentFamily(me.family, version))) return;
      if (signal.aborted) return;
      // 会话已经是另一个家庭（别的标签页登录了别的家庭）：切过去
      if (me.family.id !== this.family?.id) return this.enterFamily(me.family, me.pinUntil);
      setFamilyHeader(me.family.id);
      this.family = me.family;
      if (epoch === this.pinEpoch && !this.pinLockPending) this.setPinExpiry(me.pinUntil);
      this.authRequired = me.mustChangePassword ? 'change' : null;
      if (me.mustChangePassword) this.requireAccount('change');
      else if (!me.pinSet) this.route = { name: 'account', mode: 'pin' };
      else this.syncIfStale();
    } catch (e) {
      if (!signal.aborted) await this.onApiError(e);
    }
  }

  /** 认证错误只打开一次表单，返回选人后仍可离线练习。 */
  private requireAccount(mode: 'login' | 'change') {
    this.authRequired = mode;
    this.setPinExpiry(0);
    if (this.route.name === 'account' && this.route.mode === mode) return;
    this.route = { name: 'account', mode };
  }

  retrySync() {
    if (this.recoveryPending) {
      const repo = this.repo;
      void this.recoverResults().then(() => {
        if (repo === this.repo && !this.recoveryPending && !this.authRequired) void this.syncNow();
      });
      return;
    }
    if (this.authRequired) return this.requireAccount(this.authRequired);
    this.clockRejected = false;
    void this.syncNow();
  }

  /** 401 回登录页（本机数据留着）；410 清库；409 别的标签页换了家庭 */
  async onApiError(e: unknown): Promise<boolean> {
    if (!(e instanceof ApiError)) return false;
    if (e.requestFamilyId && e.requestFamilyId !== this.family?.id) return true;
    if (e.status === 401 && e.code !== 'wrong account or password') {
      this.requireAccount('login');
      return true;
    }
    if (e.status === 410 && e.code === 'family deleted') {
      await this.wipeFamily(this.family?.id);
      return true;
    }
    if (e.status === 409 && e.code === 'family changed') {
      // 不带家庭头问一次服务端现在是哪个家庭，切过去（不能直接刷新：会一直循环）
      setFamilyHeader(undefined);
      await this.checkSession();
      return true;
    }
    if (e.status === 403 && e.code === 'pin required') this.setPinExpiry(0);
    if (e.status === 403 && e.code === 'must change password') {
      this.requireAccount('change');
      return true;
    }
    return false;
  }

  /** 家长 PIN（家庭模式：服务端验证，10 分钟有效） */
  get pinOk() {
    return this.pinUntil > Date.now();
  }
  /** 所有入口共用有效期，信箱和家长区都能及时显示解锁入口。 */
  private setPinExpiry(at: number) {
    clearTimeout(this.pinExpiry);
    this.pinUntil = at > Date.now() ? at : 0;
    if (this.pinUntil) {
      this.pinExpiry = setTimeout(() => {
        if (this.pinUntil === at) this.setPinExpiry(0);
      }, at - Date.now());
    }
  }
  /** 先在本机锁定，再请求服务器撤销授权。网络故障不妨碍交还电脑。 */
  async lockParent() {
    const repo = this.repo;
    this.pinEpoch++;
    this.setPinExpiry(0);
    this.changes?.postMessage('pin-locked');
    this.pinLockPending = true;
    try {
      await repo?.setMeta('pendingPinLock', true);
    } catch {
      this.notice = '未能保存本机锁定状态，请联网确认锁定后再关闭页面。';
    }
    if (repo === this.repo) await this.retryPinLock();
  }

  /** 多个联网事件共用一次请求。成功前一直保留本机锁定标记。 */
  private async retryPinLock() {
    const repo = this.repo;
    if (!repo || !this.online || !this.pinLockPending) return;
    if (this.pinLockRequest) return this.pinLockRequest;
    const signal = this.abort.signal;
    const request = (async () => {
      try {
        await api('POST', '/api/pin/lock', {}, signal);
        if (repo !== this.repo) return;
        await repo.setMeta('pendingPinLock', false);
        if (repo === this.repo) {
          this.pinLockPending = false;
          this.changes?.postMessage('pin-lock-confirmed');
        }
      } catch (error) {
        // 家庭变更由下一次会话检查处理，避免检查会话时再次等待同一个锁定请求。
        if (
          !signal.aborted &&
          repo === this.repo &&
          error instanceof ApiError &&
          (error.status === 401 || error.status === 410)
        )
          await this.onApiError(error);
      }
    })();
    this.pinLockRequest = request;
    await request;
    if (this.pinLockRequest === request) this.pinLockRequest = undefined;
  }

  /** 重置与验证统一处理十分钟到期、并发交还和切换家庭。 */
  async verifyPin(pin: string, password?: string) {
    const epoch = this.pinEpoch;
    const signal = this.abort.signal;
    if (this.pinLockPending) await this.retryPinLock();
    if (this.pinLockPending || epoch !== this.pinEpoch) throw new ApiError(403, 'pin required');
    const changing = password !== undefined;
    const r = await api<{ pinUntil: number }>(
      changing ? 'PUT' : 'POST',
      changing ? '/api/pin' : '/api/pin/verify',
      { pin, password },
      signal,
    );
    if (epoch !== this.pinEpoch || signal.aborted) {
      if (!signal.aborted) await this.lockParent();
      throw new ApiError(403, 'pin required');
    }
    this.setPinExpiry(r.pinUntil);
    this.requestSync(0);
  }

  // ---------- 云同步 ----------
  // 上传：练完马上传，练习中也传（只发请求、删已确认的队列项，不影响打字）。
  // 下载：要整库写入，只在不练习时做——回到前台、进需要全家数据的页面、前台每分钟一次。

  /** 稍等一下再完整同步，把连着的几次改动并成一次 */
  requestSync(delay = 1500) {
    if (!this.canSync || !this.online) {
      const repo = this.repo;
      // 离线改偏好也会改变待办数量，不必等待下次联网才显示。
      if (repo && !this.busy) void this.refreshSyncItems(repo).catch(() => {});
      return;
    }
    if (this.busy) this.fullSyncOnReturn = true;
    this.scheduleSync(delay, 'changes');
  }

  /** 定时任务启动前清掉句柄，后续被动入口能识别是否已经有人负责同步。 */
  private clearSyncTimer() {
    clearTimeout(this.syncTimer);
    this.syncTimer = undefined;
  }

  /** 后台自动触发统一遵守退避截止，本机新写入从下一轮继续。 */
  private scheduleSync(delay: number, cause: SyncCause) {
    this.clearSyncTimer();
    this.syncTimer = setTimeout(
      () => {
        this.syncTimer = undefined;
        void this.syncNow('full', cause);
      },
      Math.max(delay, this.syncRetryAt - Date.now()),
    );
  }

  /** 上次完整同步已经超过 ms：马上同步一次 */
  syncIfStale(ms = SYNC_STALE_MS) {
    if (!this.canSync || !this.online || this.busy || this.syncing || this.syncTimer !== undefined)
      return;
    if (this.lastSyncAt === undefined || Date.now() - this.lastSyncAt >= ms)
      this.scheduleSync(0, 'passive');
    else this.scheduleSyncPoll();
  }

  /** 正在打字或玩游戏：不下载（不在打字时做整库写入） */
  get busy() {
    return (
      BUSY_ROUTES.includes(this.route.name) &&
      !(this.route.name === 'activity' && this.activitySettled)
    );
  }

  private get canSync() {
    return !!this.family && !!this.repo && !this.authRequired && this.route.name !== 'account';
  }

  /** 启动后挂上自动同步：联网、回到前台、切到后台、前台定时 */
  private watchSync() {
    this.watchingSync = true;
    globalThis.window?.addEventListener('storage', (event) => {
      if (event.key === FAMILY_SESSION_MARKER) this.checkSessionVersion(this.readSessionVersion());
    });
    globalThis.window?.addEventListener('online', () => {
      const reconnected = !this.online;
      this.online = true;
      void this.retryPinLock();
      if (reconnected) {
        this.failures = 0;
        this.syncRetryAt = 0;
        this.clearSyncTimer();
        const repo = this.repo;
        // 等断网时已取消的轮次释放本机会话，再从上个已提交页继续。
        void Promise.resolve(this.syncing).then(() => {
          if (repo === this.repo && this.online) void this.syncNow('full', 'passive');
        });
      } else {
        void this.syncNow('full', 'passive');
      }
    });
    globalThis.window?.addEventListener('offline', () => {
      this.online = false;
      clearTimeout(this.pollTimer);
      this.retryCurrentSync?.abort(SYNC_OFFLINE);
    });
    globalThis.document?.addEventListener('visibilitychange', () => {
      const epoch = ++this.visibilityEpoch;
      this.sessionChecking = !!this.family;
      if (document.visibilityState === 'visible') {
        void this.verifySessionVersion()
          .then(() => {
            if (epoch !== this.visibilityEpoch) return;
            this.sessionChecking = false;
            this.syncIfStale();
          })
          .catch(() => {
            if (epoch !== this.visibilityEpoch) return;
            this.signedOut();
            setToken(undefined);
            this.sessionChecking = false;
            this.route = { name: 'profiles' };
          });
      } else {
        clearTimeout(this.pollTimer);
        // 切到后台、锁屏、关页面：没传的马上补传。
        if (this.hasUploads) void this.syncNow('push', 'passive');
      }
    });
    if (!this.readSessionVersion() && typeof BroadcastChannel === 'undefined') {
      setInterval(() => {
        if (this.family && globalThis.document?.visibilityState === 'visible')
          void this.verifySessionVersion().catch(() => {});
      }, 1000);
    }
  }

  /** 根据实际到期时间安排下一轮，不靠固定相位轮询判断“是否已经超时”。 */
  private scheduleSyncPoll() {
    clearTimeout(this.pollTimer);
    if (
      !this.watchingSync ||
      !this.canSync ||
      !this.online ||
      this.busy ||
      this.syncing ||
      this.syncTimer !== undefined ||
      this.syncRetryAt > Date.now() ||
      globalThis.document?.visibilityState !== 'visible'
    )
      return;
    const pollAt = this.nextPollAt || (this.lastSyncAt ?? 0) + SYNC_POLL_MS;
    const due = Math.min(pollAt, this.retryUploadsAt ?? Infinity);
    this.pollTimer = setTimeout(
      () => {
        void this.retryPinLock();
        void this.syncNow('full', 'passive');
      },
      Math.max(0, due - Date.now()),
    );
  }

  /** 开课或换家庭时取消页请求，已提交的页面从检查点续传。 */
  private async downloadFamily(repo: Repo, signal: AbortSignal, pageBudget: number) {
    const attempt = new AbortController();
    this.activePull = attempt;
    this.syncIncomplete = true;
    try {
      return await pullFamily(
        repo,
        AbortSignal.any([signal, attempt.signal]),
        () =>
          repo === this.repo &&
          this.online &&
          !this.busy &&
          this.checkSessionVersion(this.readSessionVersion()),
        pageBudget,
      );
    } catch (error) {
      if (attempt.signal.aborted && !signal.aborted) return PULL_DEFERRED;
      throw error;
    } finally {
      if (this.activePull === attempt) this.activePull = undefined;
    }
  }

  /** kind = 'push' 只上传；'full' 上传 + 下载（练习中自动降为只上传，稍后再下载） */
  async syncNow(kind: SyncKind = 'full', cause: SyncCause = 'manual'): Promise<void> {
    const repo = this.repo;
    if (
      !repo ||
      !this.canSync ||
      !this.online ||
      !this.checkSessionVersion(this.readSessionVersion())
    )
      return;
    if (kind === 'full' && this.busy) {
      kind = 'push';
      this.fullSyncOnReturn = true;
    }
    if (cause !== 'manual' && this.syncRetryAt > Date.now()) {
      if (this.syncTimer === undefined) this.scheduleSync(0, 'passive');
      return;
    }
    if (kind === 'push' && !this.hasUploads && (cause !== 'manual' || !this.syncWaiting)) return;
    if (this.syncing) {
      const restart = cause === 'manual' && (this.syncWaiting || this.syncState === 'error');
      const resume = kind === 'full' && (cause === 'return' || this.fullSyncOnReturn);
      if (restart || resume || cause === 'changes') {
        const nextKind = this.queued?.kind === 'full' || kind === 'full' ? 'full' : 'push';
        const nextCause =
          restart || this.queued?.cause === 'manual'
            ? 'manual'
            : resume || this.queued?.cause === 'return'
              ? 'return'
              : 'changes';
        this.queued = {
          kind: nextKind,
          cause: nextCause,
          changes: !!this.queued?.changes || cause === 'changes',
        };
      }
      if (restart && this.syncWaiting) this.retryCurrentSync?.abort();
      return this.syncing;
    }
    this.clearSyncTimer();
    if (kind === 'full') {
      this.fullSyncOnReturn = false;
      clearTimeout(this.pollTimer);
      this.nextPollAt = Date.now() + SYNC_POLL_MS;
    }
    const sessionSignal = this.abort.signal;
    // 连续慢响应逐步延长请求预算，大档案可在后续尝试中正常下载。
    const budget = SYNC_REQUEST_BUDGETS[Math.min(this.failures, SYNC_REQUEST_BUDGETS.length - 1)]!;
    const deadline = AbortSignal.timeout(budget);
    const manualRetry = new AbortController();
    this.retryCurrentSync = manualRetry;
    const runSignal = AbortSignal.any([sessionSignal, manualRetry.signal]);
    const uploadSignal = AbortSignal.any([runSignal, deadline]);
    this.syncWaiting = false;
    const waiting = setTimeout(() => {
      if (!runSignal.aborted && repo === this.repo) this.syncWaiting = true;
    }, SYNC_WAIT_NOTICE_MS);
    this.syncState = 'syncing';
    const work = (async () => {
      let completedFull = false;
      try {
        let familyItemIssue = '';
        const pushing = pushOutbox(repo, uploadSignal, (reasons) => {
          if (!uploadSignal.aborted && repo === this.repo && reasons.includes(CLOCK_TOO_FAR_AHEAD))
            this.clockRejected = true;
          if (uploadSignal.aborted || repo !== this.repo) return;
          if (reasons.includes('pin required')) {
            this.setPinExpiry(0);
            familyItemIssue = '有家庭内容待同步，请家长重新输入 PIN。';
          }
          if (reasons.includes('family item limit'))
            familyItemIssue = '家庭内容已满，作品已保存在本机。请家长清理旧内容，联网后会重试。';
        });
        const [pushed, checkedDeletions] = await Promise.all([
          pushing,
          reconcilePendingMemberDeletions(repo, uploadSignal),
        ]);
        uploadSignal.throwIfAborted();
        if (repo !== this.repo) return;
        await this.refreshSyncItems(repo);
        runSignal.throwIfAborted();
        // 上传已确认即可更新结算文案，慢速下载不影响这一状态。
        this.retryUploadsAt = pushed.retryAt;
        this.familyItemNotice = familyItemIssue;
        // 在地图发起上传时可能还没开练。上传返回后再检查，避免在练习中启动整库下载。
        if (kind === 'full' && this.busy) {
          kind = 'push';
          this.fullSyncOnReturn = true;
        }
        const fresh =
          kind === 'full' ? await this.downloadFamily(repo, runSignal, budget) : undefined;
        runSignal.throwIfAborted();
        if (repo !== this.repo) return;
        if (fresh === PULL_DEFERRED || (kind === 'full' && this.busy)) {
          kind = 'push';
          this.fullSyncOnReturn = true;
        }
        const firstRoster = kind === 'full' && this.lastSyncAt === undefined;
        const syncedAt = kind === 'full' ? Date.now() : undefined;
        if (syncedAt !== undefined) {
          await repo.setMeta('lastSyncAt', syncedAt);
          if (sessionSignal.aborted || repo !== this.repo) return;
        }
        if (
          firstRoster ||
          (fresh && fresh !== PULL_DEFERRED) ||
          pushed.gone.length ||
          pushed.confirmed ||
          checkedDeletions
        ) {
          // 同一家庭的其他标签页共用库和游标，写入后通知它们刷新。
          this.changes?.postMessage('data-updated-v7');
          await this.afterDataReplaced(false);
        }
        if (sessionSignal.aborted || repo !== this.repo) return;
        if (syncedAt !== undefined) {
          this.lastSyncAt = syncedAt;
          this.syncIncomplete = false;
          completedFull = true;
          if (!this.busy) this.fullSyncOnReturn = false;
        }
        this.syncState = kind === 'full' ? 'ok' : 'idle';
        this.syncError = '';
        this.failures = 0;
        this.syncRetryAt = 0;
        if (fresh && fresh !== PULL_DEFERRED) this.announce(fresh);
      } catch (e) {
        if (sessionSignal.aborted || repo !== this.repo) return;
        if (manualRetry.signal.reason === SYNC_OFFLINE) {
          this.syncState = 'idle';
          this.syncError = '';
          return;
        }
        if ((await this.onApiError(e)) || sessionSignal.aborted) return;
        this.syncState = 'error';
        this.syncError =
          (e instanceof DOMException && e.name === 'TimeoutError') || manualRetry.signal.aborted
            ? '同步等待超时，稍后会自动重试'
            : this.online
              ? String((e as Error).message ?? e)
              : '没有网络';
        const delay = SYNC_BACKOFF[Math.min(this.failures++, SYNC_BACKOFF.length - 1)]!;
        this.syncRetryAt = Date.now() + delay;
        if (this.online) this.scheduleSync(delay, 'passive');
      } finally {
        clearTimeout(waiting);
        if (!sessionSignal.aborted && repo === this.repo) {
          await this.refreshSyncItems(repo).catch(() => {});
          if (!sessionSignal.aborted && repo === this.repo) {
            this.syncing = null;
            this.retryCurrentSync = undefined;
            this.syncWaiting = false;
            const next = this.queued;
            this.queued = null;
            const needsFollowup =
              next &&
              (next.cause === 'manual' ||
                (!this.syncRetryAt &&
                  ((next.changes && this.hasUploads) ||
                    (next.cause === 'return' && !completedFull))));
            if (needsFollowup) void this.syncNow(next.kind, next.cause);
            else this.scheduleSyncPoll();
          }
        }
      }
    })();
    this.syncing = work;
    return work;
  }

  /** 刚写进上传队列：更新待传条数；页面已切到后台（暂停、关页面时的保存）就马上传 */
  private async afterQueued() {
    const repo = this.repo;
    if (!repo) return;
    const pending = await repo.countOutbox();
    if (repo !== this.repo) return;
    this.pending = pending;
    if (globalThis.document?.visibilityState === 'hidden') void this.syncNow('push', 'changes');
  }

  /** 从共享库读取所有同步待办；练习存档路径仍只读轻量的练习队列计数。 */
  private async refreshSyncItems(repo: Repo) {
    const [pending, items] = await Promise.all([repo.countOutbox(), repo.countSyncItems()]);
    if (repo !== this.repo) return;
    this.pending = pending;
    this.syncItems = items;
  }

  /** 小八播报别的设备上的新成绩（练习中不打扰） */
  private announce(fresh: Record<string, number>) {
    const parts = Object.entries(fresh).flatMap(([id, n]) => {
      const p = this.profiles.find((x) => x.id === id);
      return p ? [`「${memberLabel(p, this.profiles)}」${n} 次`] : [];
    });
    if (!parts.length || this.busy) return;
    this.notice = `收到别的设备上的新练习：${parts.join('、')}`;
    clearTimeout(this.noticeTimer);
    this.noticeTimer = setTimeout(() => (this.notice = ''), 6000);
  }

  /** 本机数据被整体替换后（同步或导入），刷新界面上的档案和进度 */
  private changes?: BroadcastChannel;
  private refreshOnReturn = false;
  onRouteChange(route: Route['name']) {
    if (!this.checkSessionVersion(this.readSessionVersion())) return;
    if (BUSY_ROUTES.includes(route) || route === 'account') return;
    if (this.refreshOnReturn) {
      this.refreshOnReturn = false;
      void this.afterDataReplaced(false);
    }
    if (this.fullSyncOnReturn) {
      void this.syncNow('full', 'return');
    } else this.scheduleSyncPoll();
  }

  async afterDataReplaced(legacy = true) {
    const repo = this.repo;
    if (!repo) return;
    repo.invalidateProgressSessions(legacy, 'refresh');
    const [{ profiles, lastSyncAt }] = await Promise.all([
      repo.profileRoster(),
      this.refreshSyncItems(repo),
    ]);
    if (repo !== this.repo) return;
    if (this.busy || this.selecting || this.route.name === 'account') {
      this.refreshOnReturn = true;
      return;
    }
    this.profiles = profiles;
    // 一定先显示共享库中的成员，才允许把空名单解释为家庭没有成员。
    if (this.lastSyncAt === undefined && lastSyncAt !== undefined) this.lastSyncAt = lastSyncAt;
    if (!this.profile) return void this.dataRev++;
    const p = this.profiles.find((x) => x.id === this.profile!.id);
    if (!p) {
      this.profile = null;
      this.clearProfileData();
      this.route = { name: 'profiles' };
      return;
    }
    this.profile = p;
    if (await this.reload()) this.dataRev++;
  }

  async createProfile(avatar: string, name?: string) {
    const repo = this.repo;
    if (!repo || !this.family) return;
    if (this.familyRosterPending) throw new Error('请先同步家庭档案');
    const route = this.route;
    const p = await api<Profile>(
      'POST',
      '/api/members',
      { avatar, nickname: name },
      this.accountSignal,
    );
    if (repo !== this.repo) return;
    await repo.updateProfile(p);
    if (repo !== this.repo || route !== this.route) return;
    this.profiles = [...this.profiles, p];
    this.requestSync(0);
    await this.selectProfile(p, { name: 'lesson', lessonId: LESSONS[0]!.id });
  }

  private selectSequence = 0;
  private selecting = false;

  /** 读取成功后才记住下一位成员。失败回到选人页，不能在旧页面留下新成员身份。 */
  async selectProfile(p: Profile, destination: Route = { name: 'map' }, snapshotPending = false) {
    const repo = this.repo;
    if (!repo) return;
    const route = this.route;
    const sequence = ++this.selectSequence;
    const current = () =>
      sequence === this.selectSequence && repo === this.repo && route === this.route;
    this.selecting = true;
    if (this.profile?.id !== p.id) this.clearProfileData();
    this.profile = p;
    try {
      if (this.recoveryPending) await this.recoverResults(true);
      if (!current()) return;
      if (!(await this.reload()) || !current()) return;
      await repo.setMeta('lastMemberId', p.id);
      if (!current()) return;
      setSound(p.settings.sound);
      const history = await repo.historyIsReady(p.id);
      if (!current()) return;
      if (!history.ready && history.count > 0) {
        // 旧库只在首次选人准备概览。慢盘或读取失败仍允许进入，补建与授章在后台继续。
        let timeout: ReturnType<typeof setTimeout> | undefined;
        try {
          await Promise.race([
            repo.prepareHistoryMigration(p.id, Date.now(), history.count).catch(() => {}),
            new Promise<void>((resolve) => (timeout = setTimeout(resolve, 700))),
          ]);
        } finally {
          clearTimeout(timeout);
        }
        if (!current()) return;
        const pendingBackup = snapshotPending;
        snapshotPending = false;
        this.gamesInRow = 0;
        this.route = destination;
        const selected = () =>
          sequence === this.selectSequence && repo === this.repo && this.profile?.id === p.id;
        void this.checkBadges(selected)
          .catch(() => [])
          .then((fresh) => {
            if (repo === this.repo && (pendingBackup || fresh.length))
              void this.backup(repo, false);
          });
        return;
      }
      const fresh = await this.checkBadges(current).catch(() => []); // 补发以前就该得的勋章（不弹提示）
      snapshotPending ||= fresh.length > 0;
      if (!current()) return;
      this.gamesInRow = 0;
      this.route = destination;
    } catch (error) {
      if (current()) {
        this.profile = null;
        this.clearProfileData();
        this.route = { name: 'profiles' };
        this.notice = '暂时读不到这个档案，请重新选择。';
        clearTimeout(this.noticeTimer);
        this.noticeTimer = setTimeout(() => (this.notice = ''), 6000);
      }
      throw error;
    } finally {
      if (snapshotPending && this.repo === repo) void this.backup(repo, false);
      if (sequence === this.selectSequence) {
        this.selecting = false;
        if (this.refreshOnReturn && !this.busy && this.route.name !== 'account') {
          this.refreshOnReturn = false;
          await this.afterDataReplaced(false);
        }
      }
    }
  }

  private reloadSequence = 0;

  async reload(): Promise<boolean> {
    const repo = this.repo;
    const id = this.profile?.id;
    if (!id || !repo) return false;
    const sequence = ++this.reloadSequence;
    const since = practiceSince(Date.now());
    const [progress, keyStats, { sessions, scoredLessons }] = await Promise.all([
      repo.getProgress(id),
      repo.getKeyStats(id),
      repo.practiceHistory(id, since),
    ]);
    if (sequence !== this.reloadSequence || repo !== this.repo || this.profile?.id !== id)
      return false;
    this.progress = progress;
    this.keyStats = keyStats;
    this.sessions = recentPractice(sessions);
    this.scoredLessons = lessonHighlights(scoredLessons).map((row) => practiceRow(row));
    return true;
  }

  async setSoundOn(on: boolean) {
    if (!this.profile) return;
    const p = await this.repo!.patchSettings(this.profile.id, { sound: on });
    this.showProfile(p);
    if (p.id === this.profile?.id) setSound(on);
    this.requestSync(0);
  }

  private showProfile(p: Profile) {
    if (this.profile?.id === p.id) this.profile = p;
    this.profiles = this.profiles.map((old) => (old.id === p.id ? p : old));
  }

  /** 算一遍勋章；在最新档案上追加奖励。 */
  async checkBadges(current = () => true, history?: readonly SessionRec[]): Promise<Badge[]> {
    const profile = this.profile;
    const repo = this.repo;
    if (!profile || !repo) return [];
    // 从同一档案读取进度，异步刷新也不会把其他成员的进度混入。
    const [sessions, progress, familyItems, variantExposure] = await Promise.all([
      history ?? repo.settlementSessions(profile.id, profile.badges ?? {}),
      repo.getProgress(profile.id),
      repo.listFamilyItems('routebook'),
      repo.getVariantExposure(profile.id),
    ]);
    if (!current() || repo !== this.repo || this.profile?.id !== profile.id) return [];
    const eligible = earnedBadges(
      {
        progress,
        sessions,
        games: profile.games ?? {},
        memberId: profile.id,
        familyItems,
        variantExposure,
      },
      profile.badges,
    );
    if (!eligible.length) return [];
    const { profile: updated, fresh } = await repo.awardBadges(
      profile.id,
      eligible.map((b) => b.id),
    );
    if (repo !== this.repo) return [];
    this.showProfile(updated);
    if (fresh.length) this.requestSync(0);
    return eligible.filter((b) => fresh.includes(b.id));
  }

  /** 家长区改某个档案的设置（提示、双手演示等）。 */
  async setSettings(id: string, patch: Partial<Profile['settings']>) {
    return this.patchMember(id, { settings: patch });
  }

  /** 当前成员可直接保存昵称和头像外观。 */
  async setMemberAppearance(id: string, patch: MemberAppearancePatch) {
    if (this.profile?.id !== id) return false;
    return this.patchMember(id, patch, '/appearance');
  }

  /** 按最新服务端档案更新显示，保留本地尚未同步的练习与装扮。 */
  private async patchMember(
    id: string,
    patch: MemberAppearancePatch | { settings: Partial<Profile['settings']> },
    suffix: '' | '/appearance' = '',
  ) {
    const repo = this.repo;
    if (!repo) return false;
    let remote: Profile;
    try {
      remote = await api<Profile>('PATCH', '/api/members/' + id + suffix, patch);
    } catch (e) {
      if (repo === this.repo && !(await this.onApiError(e))) throw e;
      return false;
    }
    if (repo !== this.repo) return false;
    const p = await repo.mergeProfile(remote);
    if (!p || repo !== this.repo) return false;
    this.showProfile(p);
    this.changes?.postMessage('data-updated-v7');
    this.requestSync(0);
    return true;
  }

  /** 衣橱在本机更新，购买和穿戴随现有成员状态队列上传。 */
  async updateWardrobe(...[action, item]: ['buy' | 'wear', (typeof SHOP)[number]] | ['clear']) {
    const repo = this.repo;
    const id = this.profile?.id;
    if (!repo || !id) return false;
    const updated = await (action === 'buy' ? repo.buyItem(id, item) : repo.toggleWear(id, item));
    if (repo !== this.repo) return false;
    if (!updated) {
      await this.afterDataReplaced(false);
      return false;
    }
    this.showProfile(updated);
    this.changes?.postMessage('data-updated-v7');
    this.requestSync(0);
    return true;
  }

  newRun(): PracticeRun {
    return { runId: crypto.randomUUID(), startedAt: Date.now(), profileId: this.profile!.id };
  }

  /** 进练习页时只取一次，暂停、完成和重传都沿用本局参数。 */
  challengeSnapshot(): ChallengeSnapshot {
    return {
      challengeSeed: crypto.getRandomValues(new Uint32Array(1))[0]!,
      challengeWeak: selectChallengeWeak(this.keyStats, challengeKeys(this.progress)),
      challengeWeakHand: detectWeakHand(this.keyStats)?.hand,
    };
  }

  private warnBeforeUnload = (event: BeforeUnloadEvent) => {
    event.preventDefault();
    event.returnValue = '';
  };

  recoveryPending = $state(0);
  recovering = $state(false);
  private volatileResults = new SvelteMap<string, PracticeWrite>();
  private pendingResultKeys = new SvelteSet<string>();

  /** 兼容旧草稿及上次写 IndexedDB 失败的情况。只认本家庭、本成员、同玩法同局的完整交付。 */
  restoreActivityDraft(
    activity: Activity,
    draft: ActivityRun,
    shared?: PracticeWrite,
  ): ActivityRun {
    if (
      (draft.retryEvidence !== undefined && !shared) ||
      !this.family ||
      this.profile?.id !== draft.profileId ||
      activity.id !== draft.id
    )
      return draft;
    try {
      const key = pendingResultKey(this.family.id, draft.runId);
      const held = shared ?? this.volatileResults.get(key);
      const raw = held ? null : sessionStorage.getItem(key);
      const session = (held ?? (raw ? (JSON.parse(raw) as PracticeWrite) : undefined))?.session;
      const evidence = session?.activity;
      if (
        session?.kind !== 'activity' ||
        !session.complete ||
        session.profileId !== draft.profileId ||
        session.refId !== draft.id ||
        session.runId !== draft.runId ||
        !Number.isFinite(session.startedAt) ||
        !Number.isFinite(session.durationMs) ||
        evidence?.payload === undefined
      )
        return draft;
      return {
        ...draft,
        activityVer: evidence.activityVer,
        seed: evidence.seed,
        params: evidence.params,
        payload: activity.scoring === 'creative' ? draft.payload : evidence.payload,
        retryEvidence: evidence.payload,
        startedAt: session.startedAt,
        elapsedMs: session.durationMs,
        activeIntervals: session.activeIntervals,
      };
    } catch {
      return draft;
    }
  }

  private async collectPendingResults(repo: Repo, familyId: string) {
    const prefix = `${PENDING_RESULT}.${familyId}.`;
    const results = new SvelteMap<string, PracticeWrite>();
    try {
      for (const key of Object.keys(sessionStorage)) {
        if (!key.startsWith(prefix)) continue;
        const raw = sessionStorage.getItem(key);
        if (!raw) continue;
        try {
          const write = JSON.parse(raw) as PracticeWrite;
          if (write.session?.complete) results.set(key, write);
        } catch {
          // 此条无法恢复；其余凭证仍可保存。
        }
      }
    } catch {
      // 浏览器可能阻止访问标签页存储。
    }
    for (const [key, write] of this.volatileResults)
      if (key.startsWith(prefix)) results.set(key, write);
    for (const write of await repo.pendingPractice().catch(() => []))
      results.set(pendingResultKey(familyId, practiceId(write)), write);
    return results;
  }

  private forgetPendingResult(key: string) {
    this.volatileResults.delete(key);
    this.pendingResultKeys.delete(key);
    try {
      sessionStorage.removeItem(key);
    } catch {
      // 成绩已原子保存，标签页副本留待下次幂等核对。
    }
    if (!this.volatileResults.size)
      window.removeEventListener('beforeunload', this.warnBeforeUnload);
  }

  private async refreshRecoveryPending() {
    const repo = this.repo;
    const familyId = this.family?.id;
    if (!repo || !familyId || this.recovering) return;
    const results = await this.collectPendingResults(repo, familyId);
    if (repo !== this.repo || this.recovering) return;
    this.pendingResultKeys = new SvelteSet(results.keys());
    this.recoveryPending = this.pendingResultKeys.size;
  }

  async recoverResults(opening = false) {
    const repo = this.repo;
    const familyId = this.family?.id;
    if (!repo || !familyId || this.recovering) return;
    this.recovering = true;
    try {
      const results = await this.collectPendingResults(repo, familyId);
      const remaining = new SvelteSet(results.keys());
      for (const [key, write] of results) {
        try {
          try {
            await repo.commitPractice(write);
          } catch (error) {
            if (error instanceof MailDraftConflict && write.mailDelivery) {
              await repo.retainMailConflict(write.mailDelivery);
            } else if (error instanceof EarlierActivitySubmission && write.draftKey) {
              await this.recoverEarlierActivity(repo, familyId, error.draft, write.draftKey);
            } else throw error;
          }
          this.forgetPendingResult(key);
          remaining.delete(key);
        } catch (error) {
          if (error instanceof MissingProfileError) {
            this.forgetPendingResult(key);
            remaining.delete(key);
          }
        }
      }
      if (repo !== this.repo) return;
      this.pendingResultKeys = remaining;
      this.recoveryPending = remaining.size;
      // 打开家庭时由选人流程统一刷新档案与快照，避免在补章之前写入旧档案。
      if (!opening && this.ready && results.size > remaining.size) {
        void this.backup(repo, false);
        await this.afterDataReplaced(false);
        this.changes?.postMessage('data-updated-v7');
        this.changes?.postMessage('practice-pending');
        this.requestSync(0);
      }
    } finally {
      this.recovering = false;
    }
  }

  private async recoverEarlierActivity(
    repo: Repo,
    familyId: string,
    draft: ActivityRun,
    key: string,
  ) {
    const activity = ACTIVITIES.get(draft.id);
    if (!activity || draft.retryEvidence === undefined) return;
    const run = { ...draft, payload: draft.retryEvidence };
    const [progress, rows] = await Promise.all([
      repo.getProgress(run.profileId),
      activity.familyItems ? repo.listFamilyItems() : [],
    ]);
    const items = new SvelteMap(rows.map((item) => [item.id, item]));
    const findItem = (id: string) => items.get(id);
    const replay = prepareActivityReplay(activity, run, progress, findItem, familyId);
    const context =
      replay?.ctx ??
      activityContext(
        progress,
        findItem,
        { memberId: run.profileId, runId: run.runId },
        run.startedAt,
      );
    const result = replayActivity(activity, run, run.elapsedMs, context);
    // 老卡包等缺少原题时，受保护的原草稿仍可从玩法暂存区查看。
    if (result) await repo.commitPractice(activityWrite(activity, run, result, key));
  }

  private async commit(write: PracticeWrite) {
    const repo = this.repo!;
    if (write.session.complete && !write.session.clientId && !write.session.runId)
      write = { ...write, session: { ...write.session, clientId: crypto.randomUUID() } };
    const journalKey = pendingResultKey(this.family!.id, practiceId(write));
    let journaled = false;
    if (write.session.complete) {
      try {
        sessionStorage.setItem(journalKey, JSON.stringify(write));
        journaled = true;
      } catch {
        this.volatileResults.set(journalKey, write);
        window.addEventListener('beforeunload', this.warnBeforeUnload);
      }
    }
    let saved;
    try {
      saved = await repo.commitPractice(write);
    } catch (error) {
      if (!write.session.complete) throw error;
      if (
        error instanceof EarlierActivitySubmission ||
        error instanceof MissingProfileError ||
        error instanceof PendingMemberDeletionError
      ) {
        this.forgetPendingResult(journalKey);
        throw error;
      }
      if (error instanceof MailDraftConflict && write.mailDelivery) {
        const retained = await repo.retainMailConflict(write.mailDelivery).then(
          () => true,
          () => false,
        );
        if (retained) {
          this.forgetPendingResult(journalKey);
          if (this.repo === repo) this.recoveryPending = this.pendingResultKeys.size;
          throw error;
        }
      }
      if (this.repo === repo) {
        this.pendingResultKeys.add(journalKey);
        this.recoveryPending = this.pendingResultKeys.size;
      }
      try {
        await repo.stagePractice(write);
        if (!journaled) this.volatileResults.delete(journalKey);
        if (!this.volatileResults.size)
          window.removeEventListener('beforeunload', this.warnBeforeUnload);
        if (this.repo === repo) this.changes?.postMessage('practice-pending');
      } catch {
        // 家庭库不可写时保留标签页凭证或内存副本，供离开练习页后重试。
      }
      throw error;
    }
    if (write.session.complete) {
      this.forgetPendingResult(journalKey);
      if (this.repo === repo) this.recoveryPending = this.pendingResultKeys.size;
    }
    if (this.repo === repo && this.profile?.id === saved.session.profileId) {
      this.keyStats = { ...this.keyStats, ...saved.stats };
      if (saved.progress)
        this.progress = { ...this.progress, [saved.progress.lessonId]: saved.progress };
      this.sessions = appendPractice(this.sessions, saved.session, Date.now());
      if (saved.session.kind === 'lesson' && saved.session.score != null)
        this.scoredLessons = lessonHighlights([
          ...this.scoredLessons.filter((s) => s.id !== saved.session.id),
          practiceRow(saved.session),
        ]);
      this.showProfile(saved.profile);
    }
    if (this.repo === repo) {
      await this.afterQueued();
      this.changes?.postMessage('data-updated-v7');
      this.requestSync(0);
    }
    return saved;
  }

  save(
    run: PracticeRun,
    kind: 'lesson' | 'drill',
    refId: string,
    summary: SessionSummary &
      Partial<Pick<SessionRec, 'unhintedKeys' | 'alwaysHint' | 'sessionConfusions'>>,
    lesson?: PracticeWrite['lesson'],
    trackKeys = true,
    coral?: true,
    extras?: Partial<Pick<SessionRec, 'unhintedKeys' | 'alwaysHint' | 'sessionConfusions'>>,
  ) {
    const {
      activeMs,
      observations,
      correctChars: _,
      medianMs,
      breakdown: _breakdown,
      score,
      bounty,
      bountySeed,
      bountyWeak,
      unhintedKeys: summaryUnhintedKeys,
      alwaysHint: summaryAlwaysHint,
      sessionConfusions: summarySessionConfusions,
      ...metrics
    } = summary;
    const unhintedKeys = extras?.unhintedKeys ?? summaryUnhintedKeys;
    const alwaysHint =
      extras?.alwaysHint ??
      summaryAlwaysHint ??
      (this.profile?.settings.alwaysHint ? true : undefined);
    const sessionConfusions = extras?.sessionConfusions ?? summarySessionConfusions;
    return this.commit({
      session: {
        ...run,
        ...metrics,
        ...(score !== undefined && { score, scoreVer: SCORE_VERSION }),
        ...(summary.complete && bounty?.length && { bounty, bountySeed, bountyWeak }),
        ...(coral && { coral }),
        ...(unhintedKeys !== undefined && { unhintedKeys }),
        ...(alwaysHint !== undefined && { alwaysHint }),
        ...(sessionConfusions !== undefined && { sessionConfusions }),
        medianMs: medianMs ?? null,
        kind,
        refId,
        durationMs: activeMs,
      },
      observations: trackKeys || score !== undefined ? [...observations] : [],
      trackKeys,
      lesson,
    });
  }

  /** 离开时只写练习快照，完成时才处理珊瑚奖励或兜底进度。 */
  saveDrill(
    route: DrillRoute,
    summary: SessionSummary &
      Partial<Pick<SessionRec, 'unhintedKeys' | 'alwaysHint' | 'sessionConfusions'>>,
    run: PracticeRun,
    extras?: Partial<Pick<SessionRec, 'unhintedKeys' | 'alwaysHint' | 'sessionConfusions'>>,
  ) {
    // 短练不写快照或成绩。带课号的普通加练上传后会触发服务端救援解锁。
    if (route.reviewFor) return;
    return this.save(
      run,
      'drill',
      drillRef(route),
      summary,
      summary.complete && route.rescueFor ? { rescueFor: route.rescueFor } : undefined,
      !route.ime,
      route.coralFor ? true : undefined,
      extras,
    );
  }

  /** 失败不撤销成绩。结算页使用本局回执，其余入口用站内提示。 */
  private async backup(repo: Repo, hasResult: boolean) {
    try {
      await repo.snapshot(true);
      return true;
    } catch {
      if (!hasResult && this.repo === repo) {
        this.notice = '成绩已保存在本机，自动备份未完成。';
        clearTimeout(this.noticeTimer);
        this.noticeTimer = setTimeout(() => (this.notice = ''), 6000);
      }
      return false;
    }
  }

  /** 只读一次当前成员的历史。跨家庭切换时不把旧局的奖励和提示给新成员。 */
  private async finishExtras(repo: Repo, run: PracticeRun, summary?: SessionSummary) {
    const current = () => this.repo === repo && this.profile?.id === run.profileId;
    if (!current()) return { badges: [] };
    this.requestSync(0);
    const dataRev = this.dataRev;
    const familyId = this.family!.id;
    const sessions = await repo
      .settlementSessions(run.profileId, this.profile?.badges ?? {})
      .catch(() => undefined);
    if (!current()) return { badges: [] };
    let saveNotice: string | undefined;
    let badges: Badge[] = [];
    try {
      badges = await this.checkBadges(current, sessions);
    } catch {
      saveNotice = '成绩已保存在本机。勋章将在下次进入档案时更新。';
    }
    const feedback =
      summary && sessions && current() ? await this.finishFingering(run, summary, sessions) : {};
    const inviteHistory =
      summary && sessions
        ? {
            familyId,
            profileId: run.profileId,
            dataRev,
            played: [...playedActivityIdSet(undefined, sessions)],
          }
        : undefined;
    // 落库和授章完成后就可以展示结果。快照独立写入，未完成时重开家庭库可补做。
    const backup = this.backup(repo, !!summary);
    return { badges, saveNotice, backup, inviteHistory, ...feedback };
  }

  /** byProfile 索引按时间、主键升序。只取最近五局和最近三次有结论的姿势。 */
  private async finishFingering(
    run: PracticeRun,
    summary: SessionSummary,
    history: readonly SessionRec[],
  ) {
    if (!this.repo || this.profile?.id !== run.profileId) return {};
    const repo = this.repo;
    const profile = this.profile;
    try {
      const sessions: SessionRec[] = [];
      let needed = summary.posture?.flag === 'hunt' || summary.posture?.flag === 'peek' ? 3 : 0;
      for (let i = history.length - 1; i >= 0 && (sessions.length < 5 || needed > 0); i--) {
        const row = history[i]!;
        if (!row.complete) continue;
        const known = row.posture && row.posture.flag !== 'unknown';
        if (known) needed--;
        if (sessions.length < 5 || known) sessions.push(row);
      }
      sessions.reverse();
      const tip = fingeringTip(sessions, summary.posture);
      const fingerDrill = suggestedFinger(
        sessions,
        fingeringLearned(this.progress),
        profile.settings.postureChecks?.at(-1)?.fingers,
      );
      const postureTip =
        tip && (await repo.claimPostureTip(profile.id, dayStart(Date.now()), tip, run.runId))
          ? tip
          : undefined;
      return { postureTip, fingerDrill };
    } catch {
      return {};
    }
  }

  /** 正课未过且还未触发救援时，仅为当前结果保留一次短练。 */
  async finishLesson(
    lesson: Lesson,
    summary: SessionSummary &
      Partial<Pick<SessionRec, 'unhintedKeys' | 'alwaysHint' | 'sessionConfusions'>>,
    run: PracticeRun,
    ime?: readonly ImeWord[],
    extras?: Partial<Pick<SessionRec, 'unhintedKeys' | 'alwaysHint' | 'sessionConfusions'>>,
  ): Promise<LessonResult> {
    const repo = this.repo!;
    const reviewing = lesson.id !== this.nextLesson?.id;
    const stars = lessonStars(lesson, summary);
    const wasUnlocked = new SvelteSet(
      LESSONS.filter((l) => this.isUnlocked(l.id)).map((l) => l.id),
    );
    const { needRescue, newlyCleared } = await this.save(
      run,
      'lesson',
      lesson.id,
      summary,
      {
        ref: { id: lesson.id, unit: lesson.unit, kind: lesson.kind },
        attempt: { stars, accuracy: summary.accuracy, wpm: summary.wpm },
      },
      !lesson.ime,
      undefined,
      extras,
    );
    this.gamesInRow = 0;
    const nextLesson = reviewing
      ? LESSONS[LESSONS.findIndex((l) => l.id === lesson.id) + 1]
      : this.nextLesson;
    const { observations: _, ...rest } = summary;
    const coralDrill: DrillRoute | undefined =
      stars > 0 && lesson.kind !== 'guide'
        ? {
            name: 'drill',
            coralFor: lesson.id,
            ...buildCoral(lesson, summary.observations, ime, detectWeakHand(this.keyStats)?.hand),
          }
        : undefined;
    return {
      ...(await this.finishExtras(repo, run, lesson.kind === 'guide' ? undefined : summary)),
      runId: run.runId,
      lessonId: lesson.id,
      nextLessonId: nextLesson && this.isUnlocked(nextLesson.id) ? nextLesson.id : undefined,
      kind: 'lesson',
      coralDrill,
      quickReview: !stars && !needRescue ? buildQuickReview(lesson, summary, ime) : undefined,
      summary: rest,
      confusions: summarizeConfusions(summary.observations),
      stars,
      passed: lesson.kind === 'guide' || stars > 0,
      needRescue,
      unlocked: newlyCleared
        ? LESSONS.find((l) => this.isUnlocked(l.id) && !wasUnlocked.has(l.id))
        : undefined,
    };
  }

  /** 短练只反馈实际按对的数量，跳过存档、奖励和进度计算。 */
  async finishDrill(
    route: Extract<Route, { name: 'drill' }>,
    summary: SessionSummary &
      Partial<Pick<SessionRec, 'unhintedKeys' | 'alwaysHint' | 'sessionConfusions'>>,
    run: PracticeRun,
    extras?: Partial<Pick<SessionRec, 'unhintedKeys' | 'alwaysHint' | 'sessionConfusions'>>,
  ): Promise<LessonResult> {
    const repo = this.repo!;
    const wasUnlocked = new SvelteSet(
      LESSONS.filter((l) => this.isUnlocked(l.id)).map((l) => l.id),
    );
    const saved = await this.saveDrill(route, summary, run, extras);
    if (!saved) {
      const { observations: _, score: _score, breakdown: _breakdown, ...rest } = summary;
      return {
        runId: run.runId,
        kind: 'drill',
        reviewFor: route.reviewFor,
        summary: rest,
        passed: summary.complete,
        stars: 0,
        needRescue: false,
      };
    }
    const correct = route.coralFor ? coralCorrect(summary.observations, !!route.ime) : undefined;
    const { observations: _, ...rest } = summary;
    return {
      ...(await this.finishExtras(repo, run, summary)),
      runId: run.runId,
      kind: 'drill',
      rescueFor: route.rescueFor,
      ...(route.challenge && { challengeAt: run.startedAt }),
      ...(correct !== undefined && { coralCorrect: correct, coralDrill: route }),
      nextLessonId: this.nextLesson?.id,
      summary: rest,
      confusions: summarizeConfusions(summary.observations),
      stars: 0,
      passed: route.challenge
        ? isGamificationPass(saved.session)
        : (correct ?? CORAL_PASS) >= CORAL_PASS,
      needRescue: false,
      unlocked: saved.newlyCleared
        ? LESSONS.find((l) => this.isUnlocked(l.id) && !wasUnlocked.has(l.id))
        : undefined,
    };
  }

  /** 家庭共享条目先存本机，后续同步按服务端规则确认。 */
  async saveFamilyItem(
    item: Omit<FamilyItem, 'ver' | 'createdAt' | 'updatedAt' | 'familyId' | 'memberId'>,
    expectedVersion?: number,
  ) {
    const repo = this.repo;
    if (!repo || !this.family || !this.profile) throw new Error('请先选择档案');
    const saved = await repo.saveFamilyItem(
      {
        ...item,
        familyId: this.family.id,
        memberId: this.profile.id,
      },
      this.pinOk,
      expectedVersion,
    );
    if (repo !== this.repo) return saved;
    await this.refreshSyncItems(repo);
    if (repo !== this.repo) return saved;
    this.dataRev++;
    this.changes?.postMessage('data-updated-v7');
    this.requestSync(0);
    return saved;
  }

  /** 只有作者当前使用的档案能重新发送其本机草稿。 */
  async retryFamilyItem(id: string, version: number) {
    const repo = this.repo;
    const member = this.profile;
    if (!repo || !member) return false;
    const queued = await repo.retryRejectedFamilyItem(member.id, id, version);
    if (!queued || repo !== this.repo || member.id !== this.profile?.id) return false;
    await this.refreshSyncItems(repo);
    if (repo !== this.repo) return false;
    this.dataRev++;
    this.changes?.postMessage('data-updated-v7');
    this.requestSync(0);
    return true;
  }

  /** 草稿按钮必须与当前家庭和作者一致，避免切换档案后处理另一家的内容。 */
  async resolveFamilyItem(item: FamilyItem, action: 'copy' | 'discard') {
    const repo = this.repo;
    const familyId = this.family?.id;
    const memberId = this.profile?.id;
    if (!repo || familyId !== item.familyId || memberId !== item.memberId) return false;
    const resolved = await repo.resolveRejectedFamilyItem(
      { familyId, memberId, parent: this.pinOk },
      item,
      action,
    );
    if (!resolved || repo !== this.repo) return false;
    this.dataRev++;
    this.changes?.postMessage('data-updated-v7');
    if (action === 'copy') this.requestSync(0);
    await this.refreshSyncItems(repo).catch(() => {});
    return repo === this.repo && familyId === this.family?.id && memberId === this.profile?.id;
  }

  /** 金币读取和整家备份共用 meta。先排入本局查询，避免被后续快照写事务挡住。 */
  private async finishRewards(repo: Repo, run: PracticeRun) {
    const [coins, { badges: medals }] = await Promise.all([
      repo
        .listCoinRecords(run.profileId)
        .then((records) => coinsForRun(records, run.profileId, run.runId))
        .catch(() => 0),
      this.finishExtras(repo, run),
    ]);
    return { coins, medals };
  }

  /** 贝壳、创作等活动复用原子结算和上传队列。 */
  async finishActivity(
    activity: Activity,
    run: ActivityRun,
    result: ActivityResult,
    draftKey: string,
    context?: ActivityContext,
  ): Promise<{
    coins: number;
    medals: Badge[];
    badgeIds: string[];
    freshBadgeIds: string[];
    result: ActivityResult;
    run: ActivityRun;
    conflict: boolean;
    suspicious?: boolean;
  }> {
    const repo = this.repo!;
    let written;
    try {
      written = await this.commit(activityWrite(activity, run, result, draftKey));
    } catch (error) {
      if (!(error instanceof EarlierActivitySubmission) || this.repo !== repo) throw error;
      const earlier = { ...error.draft, payload: error.draft.retryEvidence! };
      const replay = prepareActivityReplay(
        activity,
        earlier,
        this.progress,
        context?.familyItem,
        this.family?.id,
      );
      const earlierResult = replayActivity(
        activity,
        earlier,
        earlier.elapsedMs,
        replay?.ctx ?? context ?? this.activityContext,
      );
      if (!earlierResult) throw error;
      return {
        ...(await this.finishActivity(activity, earlier, earlierResult, draftKey, context)),
        conflict: true,
      };
    }
    if (
      repo === this.repo &&
      this.profile?.id === run.profileId &&
      (result.passed || written.session.complete)
    ) {
      await this.markErrandDone(activity.id, written.session.startedAt).catch(() => {});
    }
    const session = written.session;
    const savedRun: ActivityRun = {
      ...run,
      ...session.activity,
      startedAt: session.startedAt,
      elapsedMs: session.durationMs,
      activeIntervals: session.activeIntervals,
    };
    const savedResult: ActivityResult = {
      score: session.score ?? 0,
      chars: session.targetChars,
      passed: session.activityPassed ?? false,
      ...(activity.id === 'islands' && {
        typing: {
          firstTryCorrect: session.firstTryCorrect,
          extraErrors: session.extraErrors,
          accuracy: session.accuracy,
        },
      }),
    };
    return {
      ...(await this.finishRewards(repo, run)),
      badgeIds:
        session.suspicious || !session.activity
          ? []
          : activityBadges(activity, session.activity, savedResult).filter(
              (id) => written.profile.badges?.[id] !== undefined,
            ),
      freshBadgeIds: written.freshBadgeIds,
      result: savedResult,
      run: savedRun,
      conflict: written.conflict,
      suspicious: session.suspicious,
    };
  }

  /** 只更新当前孩子主动改动的部位，恢复原装仍保留闯关难度。 */
  async updateIslandStyle(
    memberId: string,
    patch: IslandStyle,
    restore = false,
    purchase?: readonly number[],
    fitting?: FittingChanges,
  ) {
    const repo = this.repo;
    if (!repo || this.profile?.id !== memberId) return false;
    const changes = { ...patch };
    const updated = await repo.setIslandStyle(
      memberId,
      !restore && fitting && !Object.keys(changes).length
        ? undefined
        : (saved) => {
            const original = saved?.difficulty ? { difficulty: saved.difficulty } : {};
            return { ...(restore ? original : islandAppearance(saved)), ...changes };
          },
      purchase,
      fitting,
    );
    if (repo !== this.repo) return false;
    this.showProfile(updated);
    this.changes?.postMessage('data-updated-v7');
    this.requestSync(0);
    return this.profile?.id === memberId;
  }

  async applyIndividualKeycap(memberId: string, code: string, design: KeycapId | null) {
    const repo = this.repo;
    if (!repo || this.profile?.id !== memberId) return;
    const { profile, spent } = await repo.applyIndividualKeycap(memberId, code, design);
    if (repo !== this.repo) return;
    this.showProfile(profile);
    this.changes?.postMessage('data-updated-v7');
    this.requestSync(0);
    return spent;
  }

  /** 更新单件心愿，使用已有成员状态同步。 */
  async setWish(id: string | undefined) {
    const repo = this.repo;
    if (!repo || !this.profile) return;
    const p = await repo.setWish(this.profile.id, id);
    if (repo !== this.repo) return;
    this.showProfile(p);
    this.changes?.postMessage('data-updated-v7');
    this.requestSync(0);
  }

  /** 两处展示板沿用同一份成员选择，避免切换档案时写到另一位成员。 */
  async setShowcase(ids: readonly string[], memberId = this.profile?.id) {
    const repo = this.repo;
    if (!repo || !memberId || this.profile?.id !== memberId) return false;
    const p = await repo.saveShowcase(memberId, ids);
    if (repo !== this.repo) return false;
    this.showProfile(p);
    this.changes?.postMessage('data-updated-v7');
    this.requestSync(0);
    return this.profile?.id === memberId;
  }

  /** 向展示板添加一枚，已满时保留原有展品。 */
  async addToShowcase(id: string): Promise<boolean> {
    if (!this.repo || !this.profile || !id) return false;
    const current = this.profile.showcase ?? [];
    if (current.includes(id)) return true;
    if (current.length >= SHOWCASE_LIMIT) return false;
    return this.setShowcase([...current, id]);
  }

  /** 今日不参加某个差事邀请（按 UTC+8 自然日）。 */
  async dismissErrandToday(key: string) {
    const repo = this.repo;
    if (!repo || !this.profile) return;
    const p = await repo.updateErrands(this.profile.id, {
      dismissKey: key,
      dismissYmd: ymd(Date.now()),
    });
    if (repo !== this.repo) return;
    this.showProfile(p);
    this.changes?.postMessage('data-updated-v7');
    this.requestSync(0);
  }

  /** 记录活动差事已完成（取最早时间戳）。 */
  async markErrandDone(activityId: string, at = Date.now()) {
    const repo = this.repo;
    if (!repo || !this.profile) return;
    const p = await repo.updateErrands(this.profile.id, {
      doneId: activityId,
      doneAt: at,
    });
    if (repo !== this.repo) return;
    this.showProfile(p);
    this.changes?.postMessage('data-updated-v7');
    this.requestSync(0);
  }

  /** 切换孩子阅读偏好（多看图 / 读短句），离线可保存并排队同步。 */
  async setReadingMode(mode: 'visual' | 'short') {
    const repo = this.repo;
    if (!repo || !this.profile) return;
    const p = await repo.patchSettings(this.profile.id, { readingMode: mode });
    if (repo !== this.repo) return;
    this.showProfile(p);
    this.changes?.postMessage('data-updated-v7');
    this.requestSync(0);
  }

  get activityContext() {
    return activityContext(this.progress);
  }

  get graduated() {
    return this.activityContext.cleared(LESSONS.at(-1)!.id);
  }

  async deliverMail(d: MailDraft) {
    const repo = this.repo!;
    const { edition, seed, choice, parts } = d;
    const postcard = { edition, seed, choice, parts };
    const t = totals(postcard);
    const deliveredAt = Date.now();
    const evidence: MailEvidence | undefined = d.inputs && {
      v: 1,
      startedAt: d.run.startedAt,
      inputs: d.inputs,
    };
    const replayed =
      evidence &&
      replayMail(postcard, makeBottle(seed, edition ?? 1), evidence, 0, deliveredAt + 1000);
    const eligible =
      replayed &&
      activityContext(this.progress, undefined, undefined, replayed.startedAt).cleared(
        MAIL_TIERS[mailTier(edition) - 1]!.lesson,
      );
    await this.commit({
      ...(eligible && { mailEvidence: evidence }),
      mailDelivery: d,
      session: {
        ...d.run,
        // 续写可间隔几天；整封信记入投递当天的实际练习。
        startedAt: Math.max(d.run.startedAt, dayStart(deliveredAt), deliveredAt - t.ms),
        kind: 'drill',
        refId: POSTCARD,
        complete: true,
        postcard,
        ...(eligible &&
          ['english', 'pinyin'].every((part) => {
            const value = parts[part as 'english' | 'pinyin'];
            return value.ms >= value.chars * 40;
          }) && { postcardVerified: true }),
        targetChars: t.chars,
        firstTryCorrect: t.first,
        extraErrors: t.extra,
        durationMs: t.ms,
        accuracy: t.accuracy,
        wpm: 0,
        cpm: 0,
        maxCombo: d.best,
        perKey: {},
      },
      observations: [],
    });
    this.gamesInRow = 0;
    return (await this.finishRewards(repo, d.run)).coins;
  }

  async saveGame(
    mode: string,
    startedAt: number,
    durationMs: number,
    score: number,
    level: number,
    runId?: string,
    maxCombo = 0,
    rain?: RainEvidence,
    activeIntervals?: ActiveInterval[],
    draftKey?: string,
  ) {
    const saved = await this.commit({
      session: {
        runId,
        profileId: this.profile!.id,
        kind: 'game',
        refId: 'rain:' + mode,
        ...(rain && { rain, rainLevel: level, score, activeIntervals }),
        startedAt,
        durationMs,
        complete: true,
        targetChars: score,
        firstTryCorrect: score,
        extraErrors: 0,
        accuracy: 1,
        cpm: durationMs ? score / (durationMs / 60000) : 0,
        wpm: 0,
        maxCombo,
        perKey: {},
      },
      observations: [],
      game: { mode, score, level },
      draftKey,
    });
    this.requestSync(0);
    const badges = await this.checkBadges().catch(() => []);
    const coins = runId
      ? await this.repo!.listCoinRecords(saved.profile.id)
          .then((records) => coinsForRun(records, saved.profile.id, runId))
          .catch(() => 0)
      : 0;
    return { record: saved.record, badges, coins };
  }

  isUnlocked(id: string) {
    return isUnlocked(id, LESSONS, this.progress);
  }

  /** 优先沿正课前进，正课结束后可补尚未完成的小考。 */
  get nextLesson(): Lesson | undefined {
    const available = LESSONS.filter(
      (l) => !isCleared(this.progress[l.id]) && this.isUnlocked(l.id),
    );
    return available.find((l) => l.kind !== 'quiz') ?? available[0];
  }

  get currentLesson(): Lesson {
    return this.nextLesson ?? LESSONS[LESSONS.length - 1]!;
  }

  /** 已学过的键（按已打通的课累计） */
  get learnedKeys(): string[] {
    const done = LESSONS.filter((l) => isCleared(this.progress[l.id]));
    return done.at(-1)?.learned ?? [];
  }
}

export const app = new AppState();
