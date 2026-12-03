// 全局状态：当前档案、进度、逐键统计、近期记录、路由。所有写入经 Repo。

import { type KeyStat } from '../engine/adaptive';
import { isCleared, isUnlocked, type LessonProgress } from '../engine/progress';
import { IME_THREE_STAR_CPM, stars as starsFor, threeStarWpm } from '../engine/scoring';
import type { SessionSummary } from '../engine/session';
import { imeDrillRef } from '../engine/metrics';
import { LESSONS, type Lesson } from '../content/lessons';
import type { ImeWord } from '../content/words';
import { openDb, requestPersist, type Profile, type SessionRec } from '../store/db';
import { newCode, readCloud, SyncDeferred, syncOnce } from '../store/sync';
import { MissingProfileError, Repo, type PracticeWrite } from '../store/repo';
import { setSound } from '../audio/sound';
import { earnedBadges, type Badge } from '../content/badges';
import { weekStart } from '../engine/goal';

export type Route =
  | { name: 'profiles' }
  | { name: 'map' }
  | { name: 'lesson'; lessonId: string }
  /** 加练：rescueFor = 连续失败后的兜底加练 */
  | { name: 'drill'; text: string; weak: string[]; rescueFor?: string; ime?: ImeWord[] }
  | { name: 'result'; result: LessonResult }
  | { name: 'progress' }
  | { name: 'parent' }
  | { name: 'games' }
  | { name: 'badges' }
  | { name: 'rain'; mode: string };

export interface LessonResult {
  inputMode?: 'ime';
  saveNotice?: string;
  retryWords?: ImeWord[];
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

interface PracticeRun {
  startedAt: number;
  runId: string;
  profileId: string;
}
/** One pending result per tab. sessionStorage survives reload even if IndexedDB was blocked. */
const PENDING_RESULT = 'kids-typing.pending-result.v1';

class AppState {
  repo: Repo | null = null;
  ready = $state(false);
  error = $state('');
  dbBlocked = $state(false);
  stale = $state(false);
  persistDenied = $state(false);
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
  syncCode = $state<string>();
  syncState = $state<'idle' | 'syncing' | 'ok' | 'error'>('idle');
  syncError = $state('');
  lastSyncAt = $state<number>();
  private syncTimer: ReturnType<typeof setTimeout> | undefined;
  syncPending = $state(false);
  syncConnecting = $state(false);
  syncNotice = $state('');
  private binding?: string;
  private controller = new AbortController();
  private syncing: Promise<void> | null = null;
  private uploading = false;
  private changes?: BroadcastChannel;
  deferredSync = $state(false);
  private resultEnteredAt = 0;
  private refreshOnReturn = false;

  private cancelSync() {
    clearTimeout(this.syncTimer);
    this.syncNotice = this.uploading ? '已发出的上传可能已到达云端，后续同步已停止。' : '';
    this.controller.abort();
    this.controller = new AbortController();
    this.syncing = null;
    this.uploading = false;
    this.syncConnecting = false;
    this.deferredSync = false;
  }

  private async readSyncStatus() {
    const signal = this.controller.signal;
    const status = await this.repo!.syncStatus();
    if (signal.aborted) return;
    if (status.binding !== this.binding || status.code !== this.syncCode) {
      this.cancelSync();
      this.syncState = 'idle';
      this.syncError = '';
    }
    this.binding = status.binding;
    this.syncCode = status.code;
    this.lastSyncAt = status.lastSyncAt;
    this.syncPending =
      !!status.code && (!status.lastSyncAt || status.revision !== status.acknowledged);
    return status;
  }

  async init() {
    try {
      const db = await openDb({
        onBlocked: () => (this.dbBlocked = true),
        onStale: () => (this.stale = true),
      });
      this.dbBlocked = false;
      this.repo = new Repo(db, () => {
        this.requestSync();
        this.changes?.postMessage('change');
      });
      await this.recoverResults();
      this.persistDenied = !(await requestPersist(db).catch(() => false));
      this.profiles = await this.repo.listProfiles();
      await this.readSyncStatus();
      if (typeof BroadcastChannel !== 'undefined') {
        this.changes = new BroadcastChannel('kids-typing-sync');
        this.changes.onmessage = async ({ data }) => {
          await this.readSyncStatus();
          if (data === 'change' || data === 'pulled') {
            if (this.busy) this.refreshOnReturn = true;
            else await this.afterDataReplaced();
          }
          if (this.syncCode && data !== 'pulled' && data !== 'ack') this.scheduleSync(0);
        };
      }
      this.ready = true;
      if (this.syncCode) void this.syncNow();
      window.addEventListener('online', () => this.scheduleSync(0));
    } catch (e) {
      this.error = String(e);
    }
  }

  // ---------- 云同步 ----------

  /** 数据已提交到本机，本轮开始时会核对持久化的版本令牌。 */
  requestSync() {
    if (!this.syncCode) return;
    this.syncPending = true;
    this.scheduleSync(0);
  }

  private scheduleSync(delay: number) {
    if (!this.syncCode) return;
    clearTimeout(this.syncTimer);
    this.syncTimer = setTimeout(() => void this.syncNow(), delay);
  }

  private get busy() {
    return ['lesson', 'drill', 'rain'].includes(this.route.name);
  }

  onRouteChange(route: Route['name']) {
    if (route === 'result') this.resultEnteredAt = performance.now();
    if (['lesson', 'drill', 'rain'].includes(route)) return;
    if (this.refreshOnReturn) {
      this.refreshOnReturn = false;
      void this.afterDataReplaced();
    }
    if (this.deferredSync) this.scheduleSync(route === 'result' ? 800 : 0);
  }

  async syncNow(): Promise<void> {
    if (!this.syncCode || !this.repo || this.syncConnecting) return;
    if (this.syncing) return this.syncing;
    clearTimeout(this.syncTimer);
    const code = this.syncCode;
    const binding = this.binding;
    const signal = this.controller.signal;
    this.syncState = 'syncing';
    this.syncing = (async () => {
      try {
        const status = await this.repo!.syncStatus();
        signal.throwIfAborted();
        if (status.binding !== binding || status.code !== code) {
          await this.readSyncStatus();
          return;
        }
        const revision = await syncOnce(this.repo!, code, {
          binding,
          signal,
          // 旧版本可能已绑定新码却从未成功上传，继续其原有创建流程。
          allowCreate: status.create ?? !status.lastSyncAt,
          canWrite: () => !this.busy,
          canProcessBulk: () =>
            !this.busy &&
            (this.route.name !== 'result' || performance.now() - this.resultEnteredAt >= 750),
          onChanged: async () => {
            this.changes?.postMessage('pulled');
            if (this.busy) this.refreshOnReturn = true;
            else await this.afterDataReplaced();
          },
          onUploading: (active) => {
            if (!signal.aborted) this.uploading = active;
          },
        });
        signal.throwIfAborted();
        const at = Date.now();
        const current = await this.repo!.acknowledgeSync(code, binding, revision, at);
        signal.throwIfAborted();
        await this.readSyncStatus();
        signal.throwIfAborted();
        this.deferredSync = false;
        this.syncState = 'ok';
        this.syncError = '';
        this.changes?.postMessage('ack');
        if (!current || this.syncPending) this.scheduleSync(0);
      } catch (e) {
        if (signal.aborted) return;
        if (e instanceof DOMException && e.name === 'AbortError') {
          await this.readSyncStatus();
          this.syncState = 'idle';
        } else if (e instanceof SyncDeferred) {
          this.syncState = 'idle';
          this.deferredSync = true;
          if (!this.busy) this.scheduleSync(this.route.name === 'result' ? 800 : 0);
        } else {
          this.syncState = 'error';
          this.syncError = navigator.onLine
            ? e instanceof Error
              ? e.message
              : '同步失败，请稍后重试'
            : '没有网络，联网后会自动同步';
          this.scheduleSync(60000);
        }
      } finally {
        if (!signal.aborted) this.syncing = null;
      }
    })();
    return this.syncing;
  }

  /** 本机数据被整体替换后（同步或导入），刷新界面上的档案和进度 */
  async afterDataReplaced() {
    const profiles = await this.repo!.listProfiles();
    if (this.busy) {
      this.refreshOnReturn = true;
      return;
    }
    this.profiles = profiles;
    if (!this.profile) return;
    const p = this.profiles.find((x) => x.id === this.profile!.id);
    if (!p) {
      this.profile = null;
      this.route = { name: 'profiles' };
      return;
    }
    this.profile = p;
    await this.reload();
  }

  /** 只有开启可创建云档；连接先核验，断网或错码不改变绑定和本机数据。 */
  async setSyncCode(code: string | undefined, create = false): Promise<boolean> {
    this.cancelSync();
    const signal = this.controller.signal;
    const previous = { code: this.syncCode, binding: this.binding };
    this.syncError = '';
    this.syncState = 'idle';
    this.syncConnecting = !!code;
    try {
      if (code && !create) await readCloud(code, signal);
      signal.throwIfAborted();
      const binding = await this.repo!.bindSync(code, create, previous);
      signal.throwIfAborted();
      this.binding = binding;
      this.syncCode = code;
      this.lastSyncAt = undefined;
      this.syncPending = !!code;
      this.syncConnecting = false;
      this.changes?.postMessage('binding');
      if (code) await this.syncNow();
      return !signal.aborted && !this.syncError;
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError' && !signal.aborted) {
        await this.readSyncStatus();
        return false;
      }
      if (!signal.aborted) {
        this.syncState = 'error';
        this.syncError = !navigator.onLine
          ? '没有网络，请联网后重试'
          : error instanceof DOMException
            ? '本机无法保存同步设置，请检查存储空间后重试'
            : error instanceof Error
              ? error.message
              : '连接失败，请稍后重试';
      }
      return false;
    } finally {
      if (!signal.aborted) this.syncConnecting = false;
    }
  }

  async enableSync() {
    if (this.syncConnecting) return;
    this.syncConnecting = true;
    try {
      await this.setSyncCode((await this.repo!.getMeta('oldSyncCode')) ?? newCode(), true);
    } finally {
      this.syncConnecting = false;
    }
  }

  async createProfile(avatar: string, name?: string) {
    const p = await this.repo!.createProfile(avatar, name);
    this.profiles = [...this.profiles, p];
    this.requestSync();
    await this.selectProfile(p);
    this.route = { name: 'lesson', lessonId: LESSONS[0]!.id };
  }

  async selectProfile(p: Profile) {
    this.profile = p;
    setSound(p.settings.sound);
    await this.reload();
    await this.checkBadges().catch(() => []); // 空间不足时仍可查看档案，稍后补发
    this.gamesInRow = 0;
    this.route = { name: 'map' };
  }

  private reloadSequence = 0;

  async reload() {
    const id = this.profile?.id;
    if (!id) return;
    const sequence = ++this.reloadSequence;
    const since = weekStart(Date.now()) - 7 * 86400000;
    const [progress, keyStats, sessions] = await Promise.all([
      this.repo!.getProgress(id),
      this.repo!.getKeyStats(id),
      this.repo!.listSessions(id, since),
    ]);
    if (sequence !== this.reloadSequence || this.profile?.id !== id) return;
    this.progress = progress;
    this.keyStats = keyStats;
    this.sessions = sessions;
  }

  async setSoundOn(on: boolean) {
    if (!this.profile) return;
    const p = await this.repo!.patchSettings(this.profile.id, { sound: on });
    this.showProfile(p);
    if (p.id === this.profile?.id) setSound(on);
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
    return eligible.filter((b) => fresh.includes(b.id));
  }

  /** 家长区改某个档案的设置（提示、双手演示等）。 */
  async setSettings(id: string, patch: Partial<Profile['settings']>) {
    this.showProfile(await this.repo!.patchSettings(id, patch));
  }

  newRun(): PracticeRun {
    return { runId: crypto.randomUUID(), startedAt: Date.now(), profileId: this.profile!.id };
  }

  private warnBeforeUnload = (event: BeforeUnloadEvent) => {
    event.preventDefault();
    event.returnValue = '';
  };

  recoveryPending = $state(0);
  recovering = $state(false);

  async recoverResults() {
    if (this.recovering) return;
    let keys: string[];
    try {
      keys = Object.keys(sessionStorage).filter((key) => key.startsWith(PENDING_RESULT + '.'));
    } catch {
      return;
    }
    this.recovering = true;
    let remaining = 0;
    try {
      for (const key of keys) {
        try {
          const raw = sessionStorage.getItem(key);
          if (raw) await this.repo!.commitPractice(JSON.parse(raw) as PracticeWrite);
          sessionStorage.removeItem(key);
        } catch (error) {
          if (error instanceof MissingProfileError) sessionStorage.removeItem(key);
          else remaining++;
        }
      }
      this.recoveryPending = remaining;
      if (this.ready && keys.length > remaining) await this.afterDataReplaced();
    } finally {
      this.recovering = false;
    }
  }

  private async commit(write: PracticeWrite) {
    const journalKey = PENDING_RESULT + '.' + (write.session.runId ?? write.session.startedAt);
    let journaled = false;
    if (write.session.complete) {
      try {
        sessionStorage.setItem(journalKey, JSON.stringify(write));
        journaled = true;
      } catch {
        window.addEventListener('beforeunload', this.warnBeforeUnload);
      }
    }
    const saved = await this.repo!.commitPractice(write);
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
      this.showProfile(saved.profile);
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
  ) {
    const { activeMs, observations, correctChars: _, medianMs: _median, ...metrics } = summary;
    return this.commit({
      session: { ...run, ...metrics, kind, refId, durationMs: activeMs },
      observations: trackKeys ? [...observations] : [],
      lesson,
    });
  }

  private async finishExtras() {
    this.requestSync();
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
  ): Promise<LessonResult> {
    const stars = starsFor(
      lesson.unit,
      summary.accuracy,
      lesson.kind === 'quiz' && !lesson.ime ? summary.medianMs : undefined,
      lesson.ime ? summary.cpm >= IME_THREE_STAR_CPM : summary.wpm >= threeStarWpm(lesson.unit),
    );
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
    const { observations: _, ...rest } = summary;
    return {
      ...(await this.finishExtras()),
      lessonId: lesson.id,
      kind: 'lesson',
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
    const refId =
      route.ime && route.rescueFor ? imeDrillRef(route.rescueFor) : (route.rescueFor ?? 'daily');
    const { newlyCleared } = await this.save(
      run,
      'drill',
      refId,
      summary,
      route.rescueFor ? { rescueFor: route.rescueFor } : undefined,
      !route.ime,
    );
    this.practiceMs += summary.activeMs;
    const { observations: _, ...rest } = summary;
    return {
      ...(await this.finishExtras()),
      kind: 'drill',
      rescueFor: route.rescueFor,
      summary: rest,
      stars: 0,
      passed: true,
      needRescue: false,
      unlocked: newlyCleared
        ? LESSONS.find((l) => this.isUnlocked(l.id) && !wasUnlocked.has(l.id))
        : undefined,
    };
  }

  async saveGame(
    mode: string,
    startedAt: number,
    durationMs: number,
    score: number,
    level: number,
    runId?: string,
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
        maxCombo: 0,
        perKey: {},
      },
      observations: [],
      game: { mode, score, level },
    });
    this.requestSync();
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
