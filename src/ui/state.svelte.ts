// 应用路由、同步与全站护眼计时。by AI.Coding
import { memberLabel } from '../activities/islands/history';
import type { ActiveInterval } from '../engine/active-intervals';
import type { IslandStyle } from '../engine/island-style';
import { islandAppearance } from './island-appearance';
import { activityBadges, activityContext, suspiciousActivity } from '../activities/index';
import type {
  Activity,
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
import { SvelteSet } from 'svelte/reactivity';
import { imeDrillRef } from '../engine/metrics';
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
  type FamilyInfo,
} from '../store/family';
import { MissingProfileError, Repo, type FittingChanges, type PracticeWrite } from '../store/repo';
import { SHOWCASE_LIMIT, type MemberAppearancePatch } from '../engine/member-appearance';
import { setSound } from '../audio/sound';
import { earnedBadges, type Badge } from '../content/badges';
import { CLOCK_TOO_FAR_AHEAD, dayStart, weekStart, ymd } from '../engine/time';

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
/** 回到前台、进页面时：上次同步超过 15 秒就再同步 */
const SYNC_STALE_MS = 15000;
/** 前台不练习时：每分钟拉一次别的设备的新数据 */
const SYNC_POLL_MS = 60000;
/** 同步失败后的重试间隔 */
const SYNC_BACKOFF = [5000, 15000, 60000, 300000];
const BUSY_ROUTES: readonly Route['name'][] = ['lesson', 'drill', 'rain', 'postoffice', 'activity'];

interface PracticeRun extends Partial<ChallengeSnapshot> {
  startedAt: number;
  runId: string;
  profileId: string;
}
/** One pending result per tab. sessionStorage survives reload even if IndexedDB was blocked. */
const PENDING_RESULT = 'kids-typing.pending-result.v1';
const pendingResultKey = (familyId: string, runId: string | number) =>
  `${PENDING_RESULT}.${familyId}.${runId}`;

export class AppState {
  repo: Repo | null = null;
  /** 本机小库（kids-typing）：只记着当前登录的家庭和令牌 */
  localRepo: Repo | null = null;
  /** 登录的家庭；null = 没登录（只能看登录页） */
  family = $state<FamilyInfo | null>(null);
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
  /** 当前成员完整历史中的课程分数，含上周之前的个人最佳。 */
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
  familyItemNotice = $state('');
  authRequired = $state<'login' | 'change' | null>(null);
  /** 上次完整同步（上传 + 下载）成功的时间 */
  lastSyncAt = $state<number>();
  /** 还没上传的练习条数 */
  pending = $state(0);
  /** 设备时间超前被拒绝，保留提示直到用户手动同步。 */
  clockRejected = $state(false);
  online = $state(globalThis.navigator?.onLine ?? true);
  /** 小八的一句播报（别的设备上的新成绩），几秒后自动消失 */
  notice = $state('');
  /** 同步写进了新数据：读本地库的页面跟着刷新 */
  dataRev = $state(0);
  private syncTimer: ReturnType<typeof setTimeout> | undefined;
  /** 练习途中安排或降级的完整同步，离开练习就补做。 */
  private fullSyncOnReturn = false;
  private noticeTimer: ReturnType<typeof setTimeout> | undefined;
  private syncing: Promise<void> | null = null;
  /** 同步进行中又被叫了一次：这次完了再来（'full' 优先） */
  private queued: 'push' | 'full' | null = null;
  /** 连续失败次数：重试间隔逐步拉长 */
  private failures = 0;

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
      const fam = await this.localRepo.getMeta('currentFamily');
      const token = await this.localRepo.getMeta('familyToken');
      setToken(token);
      if (fam) await this.openFamily(fam);
      this.ready = true;
      if (token || fam) void this.checkSession();
      this.watchSync();
    } catch (e) {
      this.error = String(e);
    }
  }

  // ---------- 登录 / 退出 ----------

  /** 进入账户流程或关闭家庭库前，先取消当前批次和定时同步。 */
  private stopSync() {
    this.abort.abort();
    this.abort = new AbortController();
    clearTimeout(this.syncTimer);
    this.fullSyncOnReturn = false;
    this.syncState = 'idle';
    this.syncError = '';
    this.familyItemNotice = '';
    this.syncing = null;
    this.queued = null;
  }

  private clearProfileData() {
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
    this.pending = 0;
    this.clockRejected = false;
    this.failures = 0;
    this.recoveryPending = 0;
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

  private async openFamily(fam: FamilyInfo) {
    this.signedOut();
    this.family = fam;
    setFamilyHeader(fam.id);
    const signal = this.abort.signal;
    const repo = new Repo(await openDb(this.dbEvents, familyDbName(fam.id)));
    if (signal.aborted) {
      repo.db.close();
      return;
    }
    this.repo = repo;
    this.route = { name: 'profiles' };
    if (typeof BroadcastChannel !== 'undefined') {
      this.changes = new BroadcastChannel(familyDbName(fam.id));
      this.changes.onmessage = ({ data }) => {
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
        if (!this.busy) void this.afterDataReplaced();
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
    const [profiles, lastSyncAt, pending, last, chooseMember, snapshotPending] = await Promise.all([
      repo.listProfiles(),
      repo.getMeta('lastSyncAt'),
      repo.countOutbox(),
      repo.getMeta('lastMemberId'),
      repo.getMeta('chooseMemberOnStart'),
      repo.getMeta('snapshotPending'),
    ]);
    if (repo !== this.repo) return;
    this.profiles = profiles;
    this.lastSyncAt = lastSyncAt;
    this.pending = pending;
    // 共用电脑可先选人。单人家庭、未启用时仍直接回到上次成员的地图。
    const choose = chooseMember && profiles.length > 1;
    const p = !choose && this.profiles.find((x) => x.id === last);
    // 自动进入档案时，补发勋章后再备份一次。停在选人页也要保护已落库的成绩。
    if (p && !this.recoveryPending) await this.selectProfile(p, undefined, snapshotPending);
    else if (snapshotPending) void this.backup(repo, false);
  }

  /** 登录或注册成功 */
  async enterFamily(fam: FamilyInfo, pinUntil = 0, token?: string) {
    if (token) await this.rememberFamily(fam, token);
    else await this.localRepo!.setMeta('currentFamily', fam);
    await this.openFamily(fam);
    if (!this.pinLockPending) this.setPinExpiry(pinUntil);
    await this.checkSession();
  }

  /** 保存注册或待改密会话，刷新页面后仍可继续。 */
  async rememberFamily(fam: FamilyInfo, token: string, mustChangePassword = false) {
    if (this.family && this.family.id !== fam.id) this.signedOut();
    // 刷新可恢复改密会话；凭证和所属家庭必须同时落盘。
    const tx = this.localRepo!.db.transaction('meta', 'readwrite');
    await Promise.all([
      tx.store.put(fam, 'currentFamily'),
      tx.store.put(token, 'familyToken'),
      tx.done,
    ]);
    setFamilyHeader(fam.id);
    setToken(token);
    // 同一家庭从账户页返回选人后，点击同步仍应进入改密页。
    if (mustChangePassword && this.family?.id === fam.id) this.authRequired = 'change';
  }

  /** 登录、注册、改密码以后服务端给的新令牌 */
  async setFamilyToken(t: string | undefined) {
    setToken(t);
    await this.localRepo!.setMeta('familyToken', t);
  }

  /** 退出：本机库保留（没上传的记录等下次登录再传） */
  async logout() {
    await api('POST', '/api/auth/logout').catch(() => {});
    await this.setFamilyToken(undefined);
    await this.localRepo!.setMeta('currentFamily', undefined);
    this.signedOut();
    this.route = { name: 'profiles' };
  }

  /** 家庭已被删除（410）：清掉这个家庭在本机的库 */
  async wipeFamily() {
    const id = this.family?.id;
    await this.setFamilyToken(undefined);
    await this.localRepo!.setMeta('currentFamily', undefined);
    this.signedOut();
    this.route = { name: 'profiles' };
    if (id) await dropFamilyDb(id).catch(() => {});
  }

  /** 启动时确认会话还有效 */
  async checkSession() {
    const signal = this.abort.signal;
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
      if (signal.aborted) return;
      // 会话已经是另一个家庭（别的标签页登录了别的家庭）：切过去
      if (me.family.id !== this.family?.id) return this.enterFamily(me.family, me.pinUntil);
      setFamilyHeader(me.family.id);
      this.family = me.family;
      if (epoch === this.pinEpoch && !this.pinLockPending) this.setPinExpiry(me.pinUntil);
      this.authRequired = me.mustChangePassword ? 'change' : null;
      await this.localRepo!.setMeta('currentFamily', me.family);
      if (signal.aborted) return;
      if (me.mustChangePassword) this.requireAccount('change');
      else if (!me.pinSet) this.route = { name: 'account', mode: 'pin' };
      else void this.syncNow();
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
    if (this.authRequired) this.requireAccount(this.authRequired);
    else {
      this.clockRejected = false;
      void this.syncNow();
    }
  }

  /** 401 回登录页（本机数据留着）；410 清库；409 别的标签页换了家庭 */
  async onApiError(e: unknown): Promise<boolean> {
    if (!(e instanceof ApiError)) return false;
    if (e.status === 401 && e.code !== 'wrong account or password') {
      this.requireAccount('login');
      return true;
    }
    if (e.status === 410) {
      await this.wipeFamily();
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
    if (!this.canSync) return;
    if (this.busy) this.fullSyncOnReturn = true;
    clearTimeout(this.syncTimer);
    this.syncTimer = setTimeout(() => void this.syncNow(), delay);
  }

  /** 上次完整同步已经超过 ms：马上同步一次 */
  syncIfStale(ms = SYNC_STALE_MS) {
    if (!this.lastSyncAt || Date.now() - this.lastSyncAt > ms) this.requestSync(0);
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
    window.addEventListener('online', () => {
      this.online = true;
      void this.retryPinLock();
      this.failures = 0;
      this.requestSync(0);
    });
    window.addEventListener('offline', () => (this.online = false));
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') this.syncIfStale();
      // 切到后台、锁屏、关页面：没传的马上补传
      else if (this.pending) void this.syncNow('push');
    });
    setInterval(() => {
      if (document.visibilityState === 'visible' && !this.busy) {
        void this.retryPinLock();
        this.syncIfStale(SYNC_POLL_MS);
      }
    }, SYNC_POLL_MS / 4);
  }

  /** kind = 'push' 只上传；'full' 上传 + 下载（练习中自动降为只上传，稍后再下载） */
  async syncNow(kind: 'push' | 'full' = 'full'): Promise<void> {
    const repo = this.repo;
    if (!repo || !this.canSync) return;
    if (kind === 'full' && this.busy) {
      kind = 'push';
      this.requestSync(10000);
    } else if (kind === 'full') {
      this.fullSyncOnReturn = false;
    }
    // 只上传又没有练习要传：不打扰界面（勋章、游戏成绩随下一次上传或完整同步走）
    if (kind === 'push' && !this.pending) return;
    if (this.syncing) {
      if (this.queued !== 'full') this.queued = kind;
      return this.syncing;
    }
    const signal = this.abort.signal;
    this.syncState = 'syncing';
    this.syncing = (async () => {
      try {
        let familyItemIssue = '';
        const pushed = await pushOutbox(repo, signal, (reasons) => {
          if (!signal.aborted && repo === this.repo && reasons.includes(CLOCK_TOO_FAR_AHEAD))
            this.clockRejected = true;
          if (signal.aborted || repo !== this.repo) return;
          if (reasons.includes('pin required')) {
            this.setPinExpiry(0);
            familyItemIssue = '有家庭内容待同步，请家长重新输入 PIN。';
          }
          if (reasons.includes('family item limit'))
            familyItemIssue = '家庭内容已满，作品已保存在本机。请家长清理旧内容，联网后会重试。';
        });
        const pending = await repo.countOutbox();
        if (signal.aborted || repo !== this.repo) return;
        // 上传已确认即可更新结算文案，慢速下载不影响这一状态。
        this.pending = pending;
        this.familyItemNotice = familyItemIssue;
        // 在地图发起上传时可能还没开练。上传返回后再检查，避免在练习中启动整库下载。
        if (kind === 'full' && this.busy) {
          kind = 'push';
          this.fullSyncOnReturn = true;
        }
        const fresh = kind === 'full' ? await pullFamily(repo, signal) : undefined;
        if (signal.aborted || repo !== this.repo) return;
        if (kind === 'full') {
          this.lastSyncAt = Date.now();
          await repo.setMeta('lastSyncAt', this.lastSyncAt);
        }
        if (signal.aborted) return;
        this.syncState = 'ok';
        this.syncError = '';
        this.failures = 0;
        if (fresh || pushed.gone.length || pushed.confirmed) {
          // 同一家庭的其他标签页共用库和游标，写入后通知它们刷新。
          this.changes?.postMessage(true);
          await this.afterDataReplaced();
        }
        if (fresh) this.announce(fresh);
      } catch (e) {
        if (signal.aborted || repo !== this.repo) return;
        if ((await this.onApiError(e)) || signal.aborted) return;
        this.syncState = 'error';
        this.syncError = navigator.onLine ? String((e as Error).message ?? e) : '没有网络';
        this.requestSync(SYNC_BACKOFF[Math.min(this.failures++, SYNC_BACKOFF.length - 1)]);
      } finally {
        if (!signal.aborted && repo === this.repo) {
          const pending = await repo.countOutbox();
          if (!signal.aborted) {
            this.pending = pending;
            this.syncing = null;
          }
        }
      }
    })();
    await this.syncing;
    if (signal.aborted || repo !== this.repo) return;
    const next = this.queued;
    this.queued = null;
    if (next) void this.syncNow(next);
  }

  /** 刚写进上传队列：更新待传条数；页面已切到后台（暂停、关页面时的保存）就马上传 */
  private async afterQueued() {
    const repo = this.repo;
    if (!repo) return;
    const pending = await repo.countOutbox();
    if (repo !== this.repo) return;
    this.pending = pending;
    if (document.visibilityState === 'hidden') void this.syncNow('push');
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
    if (BUSY_ROUTES.includes(route) || route === 'account') return;
    if (this.refreshOnReturn) {
      this.refreshOnReturn = false;
      void this.afterDataReplaced();
    }
    if (this.fullSyncOnReturn) {
      clearTimeout(this.syncTimer);
      void this.syncNow('full');
    }
  }

  async afterDataReplaced() {
    const repo = this.repo;
    if (!repo) return;
    repo.invalidateProgressSessions();
    const profiles = await repo.listProfiles();
    if (repo !== this.repo) return;
    if (this.busy || this.selecting || this.route.name === 'account') {
      this.refreshOnReturn = true;
      return;
    }
    this.profiles = profiles;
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
    const repo = this.repo!;
    const route = this.route;
    const p = await api<Profile>('POST', '/api/members', { avatar, nickname: name });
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
      if (!(await this.reload()) || !current()) return;
      await repo.setMeta('lastMemberId', p.id);
      if (!current()) return;
      setSound(p.settings.sound);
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
          await this.afterDataReplaced();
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
    const since = weekStart(Date.now()) - 7 * 86400000;
    const [progress, keyStats, sessions, scoredLessons] = await Promise.all([
      repo.getProgress(id),
      repo.getKeyStats(id),
      repo.listSessions(id, since),
      repo.listScoredLessons(id),
    ]);
    if (sequence !== this.reloadSequence || repo !== this.repo || this.profile?.id !== id)
      return false;
    this.progress = progress;
    this.keyStats = keyStats;
    this.sessions = sessions;
    this.scoredLessons = scoredLessons;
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
      history ?? repo.listSessions(profile.id),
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
    this.changes?.postMessage(true);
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
      await this.afterDataReplaced();
      return false;
    }
    this.showProfile(updated);
    this.changes?.postMessage(true);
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

  /** 兼容旧草稿及上次写 IndexedDB 失败的情况。只认本家庭、本成员、同玩法同局的完整交付。 */
  restoreActivityDraft(activity: Activity, draft: ActivityRun): ActivityRun {
    if (
      draft.retryEvidence !== undefined ||
      !this.family ||
      this.profile?.id !== draft.profileId ||
      activity.id !== draft.id
    )
      return draft;
    try {
      const raw = sessionStorage.getItem(pendingResultKey(this.family.id, draft.runId));
      if (!raw) return draft;
      const session = (JSON.parse(raw) as PracticeWrite).session;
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

  async recoverResults(opening = false) {
    const repo = this.repo;
    if (!repo || !this.family || this.recovering) return;
    let keys: string[];
    try {
      keys = Object.keys(sessionStorage).filter((key) =>
        key.startsWith(PENDING_RESULT + '.' + this.family!.id + '.'),
      );
    } catch {
      return;
    }
    this.recovering = true;
    let remaining = 0;
    try {
      for (const key of keys) {
        try {
          const raw = sessionStorage.getItem(key);
          if (raw) await repo.commitPractice(JSON.parse(raw) as PracticeWrite);
          sessionStorage.removeItem(key);
        } catch (error) {
          if (error instanceof MissingProfileError) sessionStorage.removeItem(key);
          else remaining++;
        }
      }
      if (repo !== this.repo) return;
      this.recoveryPending = remaining;
      // 打开家庭时由选人流程统一刷新档案与快照，避免在补章之前写入旧档案。
      if (!opening && this.ready && keys.length > remaining) {
        void this.backup(repo, false);
        await this.afterDataReplaced();
      }
    } finally {
      this.recovering = false;
    }
  }

  private async commit(write: PracticeWrite) {
    const journalKey = pendingResultKey(
      this.family!.id,
      write.session.runId ?? write.session.startedAt,
    );
    let journaled = false;
    if (write.session.complete) {
      try {
        sessionStorage.setItem(journalKey, JSON.stringify(write));
        journaled = true;
      } catch {
        window.addEventListener('beforeunload', this.warnBeforeUnload);
      }
    }
    const repo = this.repo!;
    const saved = await repo.commitPractice(write);
    if (write.session.complete) window.removeEventListener('beforeunload', this.warnBeforeUnload);
    if (journaled) {
      try {
        sessionStorage.removeItem(journalKey);
      } catch {
        /* The atomic commit is already durable. */
      }
    }
    if (this.repo === repo && this.profile?.id === saved.session.profileId) {
      this.keyStats = { ...this.keyStats, ...saved.stats };
      if (saved.progress)
        this.progress = { ...this.progress, [saved.progress.lessonId]: saved.progress };
      this.sessions = [...this.sessions.filter((s) => s.id !== saved.session.id), saved.session];
      if (saved.session.kind === 'lesson' && saved.session.score != null)
        this.scoredLessons = [
          ...this.scoredLessons.filter((s) => s.id !== saved.session.id),
          saved.session,
        ];
      this.showProfile(saved.profile);
    }
    if (this.repo === repo) {
      await this.afterQueued();
      this.changes?.postMessage(true);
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
    const sessions = await repo.listSessions(run.profileId).catch(() => undefined);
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
    if (!this.repo || !this.family || !this.profile) throw new Error('请先选择档案');
    const saved = await this.repo.saveFamilyItem(
      {
        ...item,
        familyId: this.family.id,
        memberId: this.profile.id,
      },
      this.pinOk,
      expectedVersion,
    );
    this.dataRev++;
    this.changes?.postMessage(true);
    this.requestSync(0);
    return saved;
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
  ) {
    const { activityVer, params, payload, seed } = run;
    const data = { activityVer, params, payload, seed };
    const suspicious = suspiciousActivity(activity.id, data, result);
    const badgeIds = suspicious ? [] : activityBadges(activity, data, result);
    const typing = activity.id === 'islands' ? result.typing : undefined;
    const repo = this.repo!;
    const written = await this.commit({
      session: {
        runId: run.runId,
        profileId: run.profileId,
        startedAt: run.startedAt,
        kind: 'activity',
        refId: activity.id,
        durationMs: run.elapsedMs,
        activeIntervals: run.activeIntervals,
        complete: true,
        activity: data,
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
      badgeIds,
      draftKey,
    });
    if (
      repo === this.repo &&
      this.profile?.id === run.profileId &&
      (result.passed || written.session.complete)
    ) {
      await this.markErrandDone(activity.id, written.session.startedAt).catch(() => {});
    }
    return {
      ...(await this.finishRewards(repo, run)),
      badgeIds: badgeIds.filter((id) => written.profile.badges?.[id] !== undefined),
      freshBadgeIds: written.freshBadgeIds,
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
    this.changes?.postMessage(true);
    this.requestSync(0);
    return this.profile?.id === memberId;
  }

  async applyIndividualKeycap(memberId: string, code: string, design: KeycapId | null) {
    const repo = this.repo;
    if (!repo || this.profile?.id !== memberId) return;
    const { profile, spent } = await repo.applyIndividualKeycap(memberId, code, design);
    if (repo !== this.repo) return;
    this.showProfile(profile);
    this.changes?.postMessage(true);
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
    this.changes?.postMessage(true);
    this.requestSync(0);
  }

  /** 两处展示板沿用同一份成员选择，避免切换档案时写到另一位成员。 */
  async setShowcase(ids: readonly string[], memberId = this.profile?.id) {
    const repo = this.repo;
    if (!repo || !memberId || this.profile?.id !== memberId) return false;
    const p = await repo.saveShowcase(memberId, ids);
    if (repo !== this.repo) return false;
    this.showProfile(p);
    this.changes?.postMessage(true);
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
    this.changes?.postMessage(true);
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
    this.changes?.postMessage(true);
    this.requestSync(0);
  }

  /** 切换孩子阅读偏好（多看图 / 读短句），离线可保存并排队同步。 */
  async setReadingMode(mode: 'visual' | 'short') {
    const repo = this.repo;
    if (!repo || !this.profile) return;
    const p = await repo.patchSettings(this.profile.id, { readingMode: mode });
    if (repo !== this.repo) return;
    this.showProfile(p);
    this.changes?.postMessage(true);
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
