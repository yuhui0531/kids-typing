import { POSTCARD, totals, type MailDraft } from '../engine/postcard';
import { imeDrillRef } from '../engine/metrics';
import { isGamificationPass, SCORE_VERSION, type SHOP } from '../engine/combo';
import { buildCoral, coralCorrect, CORAL_PASS } from '../engine/coral';
import type { ImeWord } from '../content/words';
// 全局状态：当前档案、进度、逐键统计、近期记录、路由。所有写入经 Repo。

import { type KeyStat } from '../engine/adaptive';
import { detectWeakHand } from '../engine/stats';
import { isCleared, isUnlocked, type LessonProgress } from '../engine/progress';
import { lessonStars } from '../engine/scoring';
import type { SessionSummary } from '../engine/session';
import { CHALLENGE_ID, CHALLENGE_UNIT, LESSONS, type Lesson } from '../content/lessons';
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
import { MissingProfileError, Repo, type PracticeWrite } from '../store/repo';
import { setSound } from '../audio/sound';
import { earnedBadges, type Badge } from '../content/badges';
import { weekStart } from '../engine/goal';

/** 三种加练共用练习页；每日挑战在开局时才随机出题。 */
export type DrillRoute =
  | {
      name: 'drill';
      text: string;
      weak: string[];
      rescueFor?: string;
      coralFor?: string;
      ime?: ImeWord[];
      challenge?: false;
    }
  | { name: 'drill'; challenge: true; rescueFor?: never; coralFor?: never; ime?: never };

/** 暂存和结算用同一个记录编号。 */
export function drillRef(route: DrillRoute) {
  if (route.challenge) return CHALLENGE_ID;
  if (route.ime && route.rescueFor) return imeDrillRef(route.rescueFor);
  return route.coralFor ?? route.rescueFor ?? 'daily';
}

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
  | { name: 'postoffice' }
  | { name: 'games' }
  | { name: 'badges' }
  | { name: 'wardrobe' }
  | { name: 'rain'; mode: string };

export interface LessonResult {
  /** 与保存进队列的 clientId 对应，结算页按本局核对同步状态。 */
  runId: string;
  inputMode?: 'ime';
  retryWords?: ImeWord[];
  saveNotice?: string;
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
const BUSY_ROUTES: readonly Route['name'][] = ['lesson', 'drill', 'rain', 'postoffice'];

interface PracticeRun extends Partial<ChallengeSnapshot> {
  startedAt: number;
  runId: string;
  profileId: string;
}
/** One pending result per tab. sessionStorage survives reload even if IndexedDB was blocked. */
const PENDING_RESULT = 'kids-typing.pending-result.v1';

class AppState {
  repo: Repo | null = null;
  /** 本机小库（kids-typing）：只记着当前登录的家庭和令牌 */
  localRepo: Repo | null = null;
  /** 登录的家庭；null = 没登录（只能看登录页） */
  family = $state<FamilyInfo | null>(null);
  /** 家长 PIN 状态（服务端会话上）到什么时候 */
  pinUntil = $state(0);
  private abort = new AbortController();
  ready = $state(false);
  error = $state('');
  dbBlocked = $state(false);
  stale = $state(false);
  profiles = $state<Profile[]>([]);
  profile = $state<Profile | null>(null);
  progress = $state<Record<string, LessonProgress>>({});
  keyStats = $state<Record<string, KeyStat>>({});
  sessions = $state<SessionRec[]>([]);
  /** 当前成员完整历史中的课程分数，含上周之前的个人最佳。 */
  scoredLessons = $state.raw<SessionRec[]>([]);
  private activeRoute = $state<Route>({ name: 'profiles' });
  private lastOpenedUnit?: number;

  get route(): Route {
    return this.activeRoute;
  }

  /** 所有练习入口经过这里；在进度可能变化前记住本局所在岛。 */
  set route(next: Route) {
    if (next.name === 'lesson') {
      const lesson = LESSONS.find((l) => l.id === next.lessonId);
      if (lesson) this.lastOpenedUnit = lesson.unit;
    } else if (next.name === 'drill') {
      const lessonId = next.coralFor ?? next.rescueFor;
      this.lastOpenedUnit = next.challenge
        ? CHALLENGE_UNIT
        : (LESSONS.find((l) => l.id === lessonId)?.unit ?? this.currentLesson.unit);
    }
    this.activeRoute = next;
  }

  /** 地图每次打开时读取一次，之后可自由翻页。 */
  get mapUnit(): number {
    return this.lastOpenedUnit ?? this.currentLesson.unit;
  }
  /** 连续玩了几局游戏（上课后清零） */
  gamesInRow = $state(0);
  /** 距离上次休息累计练习的毫秒数 */
  practiceMs = 0;
  /** 云同步 */
  syncState = $state<'idle' | 'syncing' | 'ok' | 'error'>('idle');
  syncError = $state('');
  /** 上次完整同步（上传 + 下载）成功的时间 */
  lastSyncAt = $state<number>();
  /** 还没上传的练习条数 */
  pending = $state(0);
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
      setToken(await this.localRepo.getMeta('familyToken'));
      if (fam) await this.openFamily(fam);
      this.ready = true;
      if (fam) void this.checkSession();
      this.watchSync();
    } catch (e) {
      this.error = String(e);
    }
  }

  // ---------- 登录 / 退出 ----------

  /** 清空内存里的数据，取消正在进行的请求 */
  private resetMemory() {
    this.abort.abort();
    this.abort = new AbortController();
    clearTimeout(this.syncTimer);
    this.fullSyncOnReturn = false;
    this.profile = null;
    this.lastOpenedUnit = undefined;
    this.profiles = [];
    this.progress = {};
    this.keyStats = {};
    this.sessions = [];
    this.scoredLessons = [];
    this.pinUntil = 0;
    this.syncState = 'idle';
    this.syncError = '';
    this.pending = 0;
    this.failures = 0;
    this.syncing = null;
    this.queued = null;
    this.recoveryPending = 0;
    this.refreshOnReturn = false;
    this.notice = '';
    this.route = { name: 'profiles' };
  }

  /** 没登录：清空内存，回到首页的登录框 */
  private signedOut() {
    this.changes?.close();
    this.changes = undefined;
    this.repo?.db.close();
    this.repo = null;
    this.resetMemory();
    this.family = null;
    setFamilyHeader(undefined);
  }

  private async openFamily(fam: FamilyInfo) {
    this.changes?.close();
    this.changes = undefined;
    this.repo?.db.close();
    this.resetMemory();
    this.family = fam;
    setFamilyHeader(fam.id);
    this.repo = new Repo(await openDb(this.dbEvents, familyDbName(fam.id)));
    if (typeof BroadcastChannel !== 'undefined') {
      this.changes = new BroadcastChannel(familyDbName(fam.id));
      this.changes.onmessage = () => {
        if (!this.busy) void this.afterDataReplaced();
        else this.refreshOnReturn = true;
      };
    }
    await this.recoverResults();
    this.profiles = await this.repo.listProfiles();
    this.lastSyncAt = await this.repo.getMeta('lastSyncAt');
    this.pending = await this.repo.countOutbox();
    // 记着上次选的成员、这个成员还在：直接进地图
    const last = await this.repo.getMeta('lastMemberId');
    const p = this.profiles.find((x) => x.id === last);
    if (p && !this.recoveryPending) await this.selectProfile(p);
  }

  /** 登录或注册成功 */
  async enterFamily(fam: FamilyInfo, pinUntil = 0, token?: string) {
    if (token) await this.setFamilyToken(token);
    await this.localRepo!.setMeta('currentFamily', fam);
    await this.openFamily(fam);
    this.pinUntil = pinUntil;
    await this.checkSession();
  }

  /** 注册刚成功：先记下这个家庭，注册流程中途关掉页面，下次打开也能接着设 PIN */
  async rememberFamily(fam: FamilyInfo, token: string) {
    await this.setFamilyToken(token);
    setFamilyHeader(fam.id);
    await this.localRepo!.setMeta('currentFamily', fam);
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
  }

  /** 家庭已被删除（410）：清掉这个家庭在本机的库 */
  async wipeFamily() {
    const id = this.family?.id;
    await this.setFamilyToken(undefined);
    await this.localRepo!.setMeta('currentFamily', undefined);
    this.signedOut();
    if (id) await dropFamilyDb(id).catch(() => {});
  }

  /** 启动时确认会话还有效 */
  async checkSession() {
    try {
      const me = await api<{
        family: FamilyInfo;
        mustChangePassword: boolean;
        pinSet: boolean;
        pinUntil: number;
      }>('GET', '/api/me');
      // 会话已经是另一个家庭（别的标签页登录了别的家庭）：切过去
      if (me.family.id !== this.family?.id) return this.enterFamily(me.family, me.pinUntil);
      this.family = me.family;
      this.pinUntil = me.pinUntil;
      await this.localRepo!.setMeta('currentFamily', me.family);
      if (me.mustChangePassword) this.route = { name: 'account', mode: 'change' };
      else if (!me.pinSet) this.route = { name: 'account', mode: 'pin' };
      else void this.syncNow();
    } catch (e) {
      await this.onApiError(e);
    }
  }

  /** 401 回登录页（本机数据留着）；410 清库；409 别的标签页换了家庭 */
  async onApiError(e: unknown): Promise<boolean> {
    if (!(e instanceof ApiError)) return false;
    if (e.status === 401 && e.code !== 'wrong account or password') {
      this.route = { name: 'account', mode: 'login' };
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
    if (e.status === 403 && e.code === 'pin required') this.pinUntil = 0;
    if (e.status === 403 && e.code === 'must change password') {
      this.route = { name: 'account', mode: 'change' };
      return true;
    }
    return false;
  }

  /** 家长 PIN（家庭模式：服务端验证，10 分钟有效） */
  get pinOk() {
    return this.pinUntil > Date.now();
  }
  async verifyPin(pin: string) {
    const r = await api<{ pinUntil: number }>('POST', '/api/pin/verify', { pin });
    this.pinUntil = r.pinUntil;
  }

  // ---------- 云同步 ----------
  // 上传：练完马上传，练习中也传（只发请求、删已确认的队列项，不影响打字）。
  // 下载：要整库写入，只在不练习时做——回到前台、进需要全家数据的页面、前台每分钟一次。

  /** 稍等一下再完整同步，把连着的几次改动并成一次 */
  requestSync(delay = 1500) {
    if (!this.family) return;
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
    return BUSY_ROUTES.includes(this.route.name);
  }

  /** 启动后挂上自动同步：联网、回到前台、切到后台、前台定时 */
  private watchSync() {
    window.addEventListener('online', () => {
      this.online = true;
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
      if (document.visibilityState === 'visible' && !this.busy) this.syncIfStale(SYNC_POLL_MS);
    }, SYNC_POLL_MS / 4);
  }

  /** kind = 'push' 只上传；'full' 上传 + 下载（练习中自动降为只上传，稍后再下载） */
  async syncNow(kind: 'push' | 'full' = 'full'): Promise<void> {
    if (!this.repo || !this.family) return;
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
    const repo = this.repo;
    const signal = this.abort.signal;
    this.syncState = 'syncing';
    this.syncing = (async () => {
      try {
        const pushed = await pushOutbox(repo, signal);
        const pending = await repo.countOutbox();
        if (repo !== this.repo) return; // 中途换了家庭
        // 上传已确认即可更新结算文案，慢速下载不影响这一状态。
        this.pending = pending;
        const fresh = kind === 'full' ? await pullFamily(repo, signal) : undefined;
        if (repo !== this.repo) return;
        if (kind === 'full') {
          this.lastSyncAt = Date.now();
          await repo.setMeta('lastSyncAt', this.lastSyncAt);
        }
        this.syncState = 'ok';
        this.syncError = '';
        this.failures = 0;
        if (fresh || pushed.gone.length || pushed.confirmed) await this.afterDataReplaced();
        if (fresh) this.announce(fresh);
      } catch (e) {
        if (signal.aborted || repo !== this.repo) return;
        if (await this.onApiError(e)) return;
        this.syncState = 'error';
        this.syncError = navigator.onLine ? String((e as Error).message ?? e) : '没有网络';
        this.requestSync(SYNC_BACKOFF[Math.min(this.failures++, SYNC_BACKOFF.length - 1)]);
      } finally {
        if (repo === this.repo) {
          this.pending = await repo.countOutbox();
          this.syncing = null;
        }
      }
    })();
    await this.syncing;
    if (repo !== this.repo) return;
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
      return p ? [`「${p.name ?? '小伙伴'}」${n} 次`] : [];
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
    if (BUSY_ROUTES.includes(route)) return;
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
    const profiles = await repo.listProfiles();
    if (repo !== this.repo) return;
    if (this.busy) {
      this.refreshOnReturn = true;
      return;
    }
    this.profiles = profiles;
    if (!this.profile) return void this.dataRev++;
    const p = this.profiles.find((x) => x.id === this.profile!.id);
    if (!p) {
      this.profile = null;
      this.lastOpenedUnit = undefined;
      this.route = { name: 'profiles' };
      return;
    }
    this.profile = p;
    await this.reload();
    this.dataRev++;
  }

  async createProfile(avatar: string, name?: string) {
    const p = await api<Profile>('POST', '/api/members', { avatar, nickname: name });
    await this.repo!.updateProfile(p);
    this.profiles = [...this.profiles, p];
    this.requestSync(0);
    await this.selectProfile(p);
    this.route = { name: 'lesson', lessonId: LESSONS[0]!.id };
  }

  async selectProfile(p: Profile) {
    if (this.profile?.id !== p.id) this.lastOpenedUnit = undefined;
    this.profile = p;
    await this.repo!.setMeta('lastMemberId', p.id);
    setSound(p.settings.sound);
    await this.reload();
    await this.checkBadges().catch(() => []); // 补发以前就该得的勋章（不弹提示）
    this.gamesInRow = 0;
    this.route = { name: 'map' };
  }

  private reloadSequence = 0;

  async reload() {
    const id = this.profile?.id;
    if (!id) return;
    const sequence = ++this.reloadSequence;
    const since = weekStart(Date.now()) - 7 * 86400000;
    const [progress, keyStats, sessions, scoredLessons] = await Promise.all([
      this.repo!.getProgress(id),
      this.repo!.getKeyStats(id),
      this.repo!.listSessions(id, since),
      this.repo!.listScoredLessons(id),
    ]);
    if (sequence !== this.reloadSequence || this.profile?.id !== id) return;
    this.progress = progress;
    this.keyStats = keyStats;
    this.sessions = sessions;
    this.scoredLessons = scoredLessons;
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
  async checkBadges(): Promise<Badge[]> {
    const profile = this.profile;
    if (!profile || !this.repo) return [];
    const sessions = await this.repo.listSessions(profile.id);
    if (this.profile?.id !== profile.id) return [];
    const eligible = earnedBadges({
      progress: this.progress,
      sessions,
      games: profile.games ?? {},
    }).filter((b) => !profile.badges?.[b.id]);
    if (!eligible.length) return [];
    const { profile: updated, fresh } = await this.repo.awardBadges(
      profile.id,
      eligible.map((b) => b.id),
    );
    this.showProfile(updated);
    if (fresh.length) this.requestSync(0);
    return eligible.filter((b) => fresh.includes(b.id));
  }

  /** 家长区改某个档案的设置（提示、双手演示等）。 */
  async setSettings(id: string, patch: Partial<Profile['settings']>) {
    await api('PATCH', '/api/members/' + id, { settings: patch });
    this.showProfile(await this.repo!.patchSettings(id, patch));
    this.requestSync(0);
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

  async recoverResults() {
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
      if (this.ready && keys.length > remaining) await this.afterDataReplaced();
    } finally {
      this.recovering = false;
    }
  }

  private async commit(write: PracticeWrite) {
    const journalKey =
      PENDING_RESULT +
      '.' +
      this.family!.id +
      '.' +
      (write.session.runId ?? write.session.startedAt);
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
    if (this.profile?.id === saved.session.profileId) {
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
    summary: SessionSummary,
    lesson?: PracticeWrite['lesson'],
    trackKeys = true,
    coral?: true,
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
      ...metrics
    } = summary;
    return this.commit({
      session: {
        ...run,
        ...metrics,
        ...(score !== undefined && { score, scoreVer: SCORE_VERSION }),
        ...(summary.complete && bounty?.length && { bounty, bountySeed, bountyWeak }),
        ...(coral && { coral }),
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
  saveDrill(route: DrillRoute, summary: SessionSummary, run: PracticeRun) {
    return this.save(
      run,
      'drill',
      drillRef(route),
      summary,
      summary.complete && route.rescueFor ? { rescueFor: route.rescueFor } : undefined,
      !route.ime,
      route.coralFor ? true : undefined,
    );
  }

  private async finishExtras() {
    this.requestSync(0);
    let saveNotice: string | undefined;
    let badges: Badge[] = [];
    try {
      await this.repo!.snapshot();
    } catch {
      saveNotice = '成绩已保存在本机，自动备份未完成。';
    }
    try {
      badges = await this.checkBadges();
    } catch {
      saveNotice = (saveNotice ?? '成绩已保存在本机。') + '勋章将在下次进入档案时更新。';
    }
    return { badges, saveNotice };
  }

  async finishLesson(
    lesson: Lesson,
    summary: SessionSummary,
    run: PracticeRun,
    ime?: readonly ImeWord[],
  ): Promise<LessonResult> {
    const reviewing = lesson.id !== this.nextLesson?.id;
    const stars = lessonStars(lesson, summary);
    const wasUnlocked = new Set(LESSONS.filter((l) => this.isUnlocked(l.id)).map((l) => l.id));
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
    );
    this.practiceMs += summary.activeMs;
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
      ...(await this.finishExtras()),
      runId: run.runId,
      lessonId: lesson.id,
      nextLessonId: nextLesson && this.isUnlocked(nextLesson.id) ? nextLesson.id : undefined,
      kind: 'lesson',
      coralDrill,
      summary: rest,
      stars,
      passed: lesson.kind === 'guide' || stars > 0,
      needRescue,
      unlocked: newlyCleared
        ? LESSONS.find((l) => this.isUnlocked(l.id) && !wasUnlocked.has(l.id))
        : undefined,
    };
  }

  async finishDrill(
    route: Extract<Route, { name: 'drill' }>,
    summary: SessionSummary,
    run: PracticeRun,
  ): Promise<LessonResult> {
    const wasUnlocked = new Set(LESSONS.filter((l) => this.isUnlocked(l.id)).map((l) => l.id));
    const saved = await this.saveDrill(route, summary, run);
    const correct = route.coralFor ? coralCorrect(summary.observations, !!route.ime) : undefined;
    this.practiceMs += summary.activeMs;
    const { observations: _, ...rest } = summary;
    return {
      ...(await this.finishExtras()),
      runId: run.runId,
      kind: 'drill',
      rescueFor: route.rescueFor,
      ...(route.challenge && { challengeAt: run.startedAt }),
      ...(correct !== undefined && { coralCorrect: correct, coralDrill: route }),
      nextLessonId: this.nextLesson?.id,
      summary: rest,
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

  async deliverMail(d: MailDraft) {
    const { edition, seed, choice, parts } = d;
    const postcard = { edition, seed, choice, parts };
    const t = totals(postcard);
    await this.commit({
      session: {
        ...d.run,
        kind: 'drill',
        refId: POSTCARD,
        complete: true,
        postcard,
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
  }

  async saveGame(
    mode: string,
    startedAt: number,
    durationMs: number,
    score: number,
    level: number,
    runId?: string,
    maxCombo = 0,
  ) {
    const saved = await this.commit({
      session: {
        runId,
        profileId: this.profile!.id,
        kind: 'game',
        refId: 'rain:' + mode,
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
    });
    this.requestSync(0);
    const badges = await this.checkBadges().catch(() => []);
    return { record: saved.record, badges };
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
