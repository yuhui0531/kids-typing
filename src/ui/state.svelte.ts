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
import { openDb, requestPersist, type Profile, type SessionRec } from '../store/db';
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
  | { name: 'progress' }
  | { name: 'parent' }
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

const plain = <T>(x: T): T => $state.snapshot(x) as T;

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

  async init() {
    try {
      const db = await openDb({
        onBlocked: () => (this.dbBlocked = true),
        onStale: () => (this.stale = true),
      });
      this.dbBlocked = false;
      this.repo = new Repo(db);
      this.persistDenied = !(await requestPersist(db).catch(() => false));
      this.profiles = await this.repo.listProfiles();
      this.ready = true;
    } catch (e) {
      this.error = String(e);
    }
  }

  async createProfile(avatar: string, name?: string) {
    const p = await this.repo!.createProfile(avatar, name);
    this.profiles = [...this.profiles, p];
    await this.selectProfile(p);
    this.route = { name: 'lesson', lessonId: LESSONS[0]!.id };
  }

  async selectProfile(p: Profile) {
    this.profile = p;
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
    setSound(on);
    await this.repo!.updateProfile(plain(this.profile));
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
    return fresh;
  }

  async setAlwaysHint(id: string, on: boolean) {
    for (const p of [this.profile, ...this.profiles]) if (p?.id === id) p.settings.alwaysHint = on;
    const p = this.profiles.find((x) => x.id === id);
    if (p) await this.repo!.updateProfile(plain(p));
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
    const rec: SessionRec = {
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
    });
    this.keyStats = stats;
    rec.id = id;
    this.sessions = [...this.sessions.filter((x) => x.id !== id), rec];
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
    }
    const rec: SessionRec = {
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
    rec.id = await this.repo.saveResult(this.profile.id, { session: rec });
    this.sessions = [...this.sessions, rec];
    return { record, badges: await this.checkBadges() };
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
