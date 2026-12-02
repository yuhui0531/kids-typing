// 全局状态：当前档案、进度、逐键统计、近期记录、路由。所有写入经 Repo。

import { applyObservations, type KeyStat } from '../engine/adaptive';
import {
  applyAttempt,
  applyRescueDone,
  isCleared,
  isUnlocked,
  type LessonProgress,
} from '../engine/progress';
import { IME_THREE_STAR_CPM, stars as starsFor, threeStarWpm } from '../engine/scoring';
import type { KeyObservation, SessionSummary } from '../engine/session';
import { LESSONS, type Lesson } from '../content/lessons';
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
  syncFamily,
  uploadShape,
  type FamilyInfo,
} from '../store/family';
import { Repo } from '../store/repo';
import { setSound } from '../audio/sound';
import { earnedBadges, type Badge } from '../content/badges';
import { weekStart } from '../engine/goal';

export type Route =
  | { name: 'profiles' }
  | { name: 'map' }
  | { name: 'lesson'; lessonId: string }
  /** 加练：rescueFor = 连续失败后的兜底加练 */
  | { name: 'drill'; text: string; weak: string[]; rescueFor?: string }
  | { name: 'result'; result: LessonResult }
  /** memberId：家长从周报点进来看某个成员（只读，返回家长区） */
  | { name: 'progress'; memberId?: string }
  | { name: 'parent' }
  | { name: 'board' }
  /** 家庭账户：登录、注册、恢复码重置、必须改密码 */
  | { name: 'account'; mode?: 'login' | 'register' | 'recover' | 'change' | 'pin' }
  | { name: 'games' }
  | { name: 'badges' }
  | { name: 'rain'; mode: string };

export interface LessonResult {
  lessonId?: string;
  kind: 'lesson' | 'drill';
  rescueFor?: string;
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

const plain = <T>(x: T): T => $state.snapshot(x) as T;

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
  route = $state<Route>({ name: 'profiles' });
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
    this.profile = null;
    this.profiles = [];
    this.progress = {};
    this.keyStats = {};
    this.sessions = [];
    this.pinUntil = 0;
    this.syncState = 'idle';
    this.syncError = '';
    this.pending = 0;
    this.failures = 0;
    this.notice = '';
    this.route = { name: 'profiles' };
  }

  /** 没登录：清空内存，回到首页的登录框 */
  private signedOut() {
    this.repo?.db.close();
    this.repo = null;
    this.resetMemory();
    this.family = null;
    setFamilyHeader(undefined);
  }

  private async openFamily(fam: FamilyInfo) {
    this.repo?.db.close();
    this.resetMemory();
    this.family = fam;
    setFamilyHeader(fam.id);
    this.repo = new Repo(await openDb(this.dbEvents, familyDbName(fam.id)));
    this.profiles = await this.repo.listProfiles();
    this.lastSyncAt = await this.repo.getMeta('lastSyncAt');
    this.pending = await this.repo.countOutbox();
    // 记着上次选的成员、这个成员还在：直接进地图
    const last = await this.repo.getMeta('lastMemberId');
    const p = this.profiles.find((x) => x.id === last);
    if (p) await this.selectProfile(p);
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

  /** 记一下：这个成员的勋章 / 游戏 / 音效要上传 */
  private async markDirty(id: string) {
    const d = (await this.repo!.getMeta('dirtyMembers')) ?? [];
    if (!d.includes(id)) await this.repo!.setMeta('dirtyMembers', [...d, id]);
  }

  // ---------- 云同步 ----------
  // 上传：练完马上传，练习中也传（只发请求、删已确认的队列项，不影响打字）。
  // 下载：要整库写入，只在不练习时做——回到前台、进需要全家数据的页面、前台每分钟一次。

  /** 稍等一下再完整同步，把连着的几次改动并成一次 */
  requestSync(delay = 1500) {
    if (!this.family) return;
    clearTimeout(this.syncTimer);
    this.syncTimer = setTimeout(() => void this.syncNow(), delay);
  }

  /** 上次完整同步已经超过 ms：马上同步一次 */
  syncIfStale(ms = SYNC_STALE_MS) {
    if (!this.lastSyncAt || Date.now() - this.lastSyncAt > ms) this.requestSync(0);
  }

  /** 正在打字或玩游戏：不下载（不在打字时做整库写入） */
  private get busy() {
    return ['lesson', 'drill', 'rain'].includes(this.route.name);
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
        const r: { gone: string[]; fresh?: Record<string, number> } =
          kind === 'full' ? await syncFamily(repo, signal) : await pushOutbox(repo, signal);
        if (repo !== this.repo) return; // 中途换了家庭
        if (kind === 'full') {
          this.lastSyncAt = Date.now();
          await repo.setMeta('lastSyncAt', this.lastSyncAt);
        }
        this.syncState = 'ok';
        this.syncError = '';
        this.failures = 0;
        if (kind === 'full' || r.gone.length) await this.afterDataReplaced();
        if (r.fresh) this.announce(r.fresh);
      } catch (e) {
        if (signal.aborted || repo !== this.repo) return;
        if (await this.onApiError(e)) return;
        this.syncState = 'error';
        this.syncError = navigator.onLine ? String((e as Error).message ?? e) : '没有网络';
        this.requestSync(SYNC_BACKOFF[Math.min(this.failures++, SYNC_BACKOFF.length - 1)]);
      } finally {
        if (repo === this.repo) this.pending = await repo.countOutbox();
        this.syncing = null;
      }
    })();
    await this.syncing;
    const next = this.queued;
    this.queued = null;
    if (next) void this.syncNow(next);
  }

  /** 刚写进上传队列：更新待传条数；页面已切到后台（暂停、关页面时的保存）就马上传 */
  private async afterQueued() {
    this.pending = await this.repo!.countOutbox();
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
  async afterDataReplaced() {
    this.profiles = await this.repo!.listProfiles();
    if (!this.profile) return void this.dataRev++;
    const p = this.profiles.find((x) => x.id === this.profile!.id);
    if (!p) {
      this.profile = null;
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
    this.requestSync();
    await this.selectProfile(p);
    this.route = { name: 'lesson', lessonId: LESSONS[0]!.id };
  }

  async selectProfile(p: Profile) {
    this.profile = p;
    await this.repo!.setMeta('lastMemberId', p.id);
    setSound(p.settings.sound);
    await this.reload();
    await this.checkBadges(); // 补发以前就该得的勋章（不弹提示）
    this.gamesInRow = 0;
    this.route = { name: 'map' };
  }

  async reload() {
    const id = this.profile!.id;
    const since = weekStart(Date.now()) - 7 * 86400000;
    [this.progress, this.keyStats, this.sessions] = await Promise.all([
      this.repo!.getProgress(id),
      this.repo!.getKeyStats(id),
      this.repo!.listSessions(id, since),
    ]);
  }

  async setSoundOn(on: boolean) {
    if (!this.profile) return;
    this.profile.settings.sound = on;
    this.profile.soundAt = Date.now();
    setSound(on);
    await this.repo!.updateProfile(plain(this.profile));
    await this.markDirty(this.profile.id);
    this.requestSync();
  }

  /** 算一遍勋章，新得的存进档案；返回新得的 */
  async checkBadges(): Promise<Badge[]> {
    const profile = this.profile;
    if (!profile || !this.repo) return [];
    const sessions = await this.repo.listSessions(profile.id);
    const fresh = earnedBadges({
      progress: this.progress,
      sessions,
      games: profile.games ?? {},
    }).filter((b) => !profile.badges?.[b.id]);
    if (!fresh.length) return [];
    const now = Date.now();
    const add = Object.fromEntries(fresh.map((b) => [b.id, now]));
    for (const p of [profile, ...this.profiles])
      if (p.id === profile.id) p.badges = { ...p.badges, ...add };
    await this.repo.updateProfile(plain(profile));
    await this.markDirty(profile.id);
    return fresh;
  }

  /** 家长区改某个档案的设置（提示、双手演示等）。 */
  async setSettings(id: string, patch: Partial<Profile['settings']>) {
    // 先改服务端（要 PIN、要联网），成功了再改本机
    await api('PATCH', `/api/members/${id}`, { settings: patch });
    const t = Date.now();
    for (const p of [this.profile, ...this.profiles])
      if (p?.id === id) {
        Object.assign(p.settings, patch);
        p.editedAt = t;
      }
    const p = this.profiles.find((x) => x.id === id);
    if (p) await this.repo!.updateProfile(plain(p));
    this.requestSync();
  }

  /**
   * 写一次练习数据（结算、暂停、页面隐藏时调用）。
   * obs 只传尚未写入的新观测；返回会话 id，下次用同一 id 覆盖。
   */
  async save(opts: {
    sessionId?: number;
    kind: SessionRec['kind'];
    refId: string;
    startedAt: number;
    summary: SessionSummary;
    newObs: readonly KeyObservation[];
    lesson?: { id: string; progress: LessonProgress };
  }): Promise<number | undefined> {
    if (!this.profile || !this.repo) return;
    const now = Date.now();
    const stats = applyObservations(plain(this.keyStats), opts.newObs, now);
    const changed = Object.fromEntries(opts.newObs.map((o) => [o.key, stats[o.key]!]));
    const s = opts.summary;
    // 同一节课的每次保存：同一个 clientId，版本 +1
    const prev = opts.sessionId ? this.sessions.find((x) => x.id === opts.sessionId) : undefined;
    const clientId = prev?.clientId ?? crypto.randomUUID();
    const ver = (prev?.ver ?? 0) + 1;
    const rec: SessionRec = {
      clientId,
      ver,
      medianMs: s.medianMs ?? null,
      ...(opts.sessionId ? { id: opts.sessionId } : {}),
      profileId: this.profile.id,
      kind: opts.kind,
      refId: opts.refId,
      startedAt: opts.startedAt,
      durationMs: s.activeMs,
      complete: s.complete,
      targetChars: s.targetChars,
      firstTryCorrect: s.firstTryCorrect,
      extraErrors: s.extraErrors,
      accuracy: s.accuracy,
      cpm: s.cpm,
      wpm: s.wpm,
      maxCombo: s.maxCombo,
      perKey: s.perKey,
    };
    const id = await this.repo.saveResult(this.profile.id, {
      session: rec,
      lesson: opts.lesson,
      keyStats: changed,
      outbox: {
        clientId,
        memberId: this.profile.id,
        ver,
        rec: uploadShape({ ...rec, clientId, ver }, s.observations),
      },
    });
    this.keyStats = stats;
    rec.id = id;
    this.sessions = [...this.sessions.filter((x) => x.id !== id), rec];
    await this.afterQueued();
    if (opts.lesson) this.progress = { ...this.progress, [opts.lesson.id]: opts.lesson.progress };
    return id;
  }

  /** 课程结算：计算星级、进度、兜底；写库并做快照 */
  async finishLesson(
    lesson: Lesson,
    summary: SessionSummary,
    base: { sessionId?: number; startedAt: number; newObs: readonly KeyObservation[] },
  ): Promise<LessonResult> {
    const stars = starsFor(
      lesson.unit,
      summary.accuracy,
      // 中文课每个字要拼好几个键，不考反应时间
      lesson.kind === 'quiz' && !lesson.ime ? summary.medianMs : undefined,
      lesson.ime ? summary.cpm >= IME_THREE_STAR_CPM : summary.wpm >= threeStarWpm(lesson.unit),
    );
    const wasUnlocked = new Set(LESSONS.filter((l) => this.isUnlocked(l.id)).map((l) => l.id));
    const { next, needRescue } = applyAttempt(
      lesson,
      this.progress[lesson.id],
      { stars, accuracy: summary.accuracy, wpm: summary.wpm },
      Date.now(),
    );
    await this.save({
      ...base,
      kind: 'lesson',
      refId: lesson.id,
      summary,
      lesson: { id: lesson.id, progress: next },
    });
    await this.repo!.snapshot();
    this.gamesInRow = 0;
    const badges = await this.checkBadges();
    this.requestSync(0); // 练完马上同步（练习中只上传）
    const { observations: _, ...rest } = summary;
    return {
      badges,
      lessonId: lesson.id,
      kind: 'lesson',
      summary: rest,
      stars,
      passed: lesson.kind === 'guide' || stars > 0,
      needRescue,
      unlocked: LESSONS.find((l) => this.isUnlocked(l.id) && !wasUnlocked.has(l.id)),
    };
  }

  async finishDrill(
    route: Extract<Route, { name: 'drill' }>,
    summary: SessionSummary,
    base: { sessionId?: number; startedAt: number; newObs: readonly KeyObservation[] },
  ): Promise<LessonResult> {
    const wasUnlocked = new Set(LESSONS.filter((l) => this.isUnlocked(l.id)).map((l) => l.id));
    const lesson = route.rescueFor
      ? { id: route.rescueFor, progress: applyRescueDone(this.progress[route.rescueFor]) }
      : undefined;
    await this.save({ ...base, kind: 'drill', refId: route.rescueFor ?? 'daily', summary, lesson });
    await this.repo!.snapshot();
    const badges = await this.checkBadges();
    this.requestSync(0); // 练完马上同步（练习中只上传）
    const { observations: _, ...rest } = summary;
    return {
      badges,
      kind: 'drill',
      rescueFor: route.rescueFor,
      summary: rest,
      stars: 0,
      passed: true,
      needRescue: false,
      unlocked: LESSONS.find((l) => this.isUnlocked(l.id) && !wasUnlocked.has(l.id)),
    };
  }

  /**
   * 游戏结束：记一条游戏会话（不算进每日目标），并更新这个玩法的最好成绩。
   * 返回是否破了纪录，以及新得的勋章。
   */
  async saveGame(
    mode: string,
    startedAt: number,
    durationMs: number,
    score: number,
    level: number,
  ): Promise<{ record: boolean; badges: Badge[] }> {
    if (!this.profile || !this.repo) return { record: false, badges: [] };
    const best = this.profile.games?.[mode];
    const record = score > 0 && (!best || score > best.score);
    if (record) {
      for (const p of [this.profile, ...this.profiles])
        if (p.id === this.profile.id) p.games = { ...p.games, [mode]: { level, score } };
      await this.repo.updateProfile(plain(this.profile));
      await this.markDirty(this.profile.id);
    }
    const clientId = crypto.randomUUID();
    const rec: SessionRec = {
      clientId,
      ver: 1,
      profileId: this.profile.id,
      kind: 'game',
      refId: `rain:${mode}`,
      startedAt,
      durationMs,
      complete: true,
      targetChars: score,
      firstTryCorrect: score,
      extraErrors: 0,
      accuracy: 1,
      cpm: durationMs ? score / (durationMs / 60000) : 0,
      wpm: 0,
      maxCombo: 0,
      perKey: {},
    };
    rec.id = await this.repo.saveResult(this.profile.id, {
      session: rec,
      outbox: {
        clientId,
        memberId: this.profile.id,
        ver: 1,
        rec: uploadShape({ ...rec, clientId, ver: 1 }, []),
      },
    });
    this.sessions = [...this.sessions, rec];
    await this.afterQueued();
    const badges = await this.checkBadges();
    this.requestSync(0); // 练完马上同步（练习中只上传）
    return { record, badges };
  }

  isUnlocked(id: string) {
    return isUnlocked(id, LESSONS, this.progress);
  }

  /** 地图上"当前该上的课"：第一节已解锁但还没打通的非小考课；都打通了就回到最后一课 */
  get currentLesson(): Lesson {
    return (
      LESSONS.find((l) => this.isUnlocked(l.id) && !isCleared(this.progress[l.id])) ??
      LESSONS[LESSONS.length - 1]!
    );
  }

  /** 已学过的键（按已打通的课累计） */
  get learnedKeys(): string[] {
    const done = LESSONS.filter((l) => isCleared(this.progress[l.id]));
    return done.at(-1)?.learned ?? [];
  }
}

export const app = new AppState();
