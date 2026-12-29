<!-- 练习页（课程和加练共用）。布局见 design.md 3.6。by AI.Coding -->
<script lang="ts">
  import { onDestroy, onMount, tick } from 'svelte';
  import { SvelteSet } from 'svelte/reactivity';
  import {
    fingerFor,
    fingerName,
    fingerWarmup,
    keyFor,
    wrongShiftSide,
    type Finger,
    type ShiftCode,
  } from '../../engine/fingers';
  import { hintLevel, MASTERY, shouldHighlight } from '../../engine/mastery';
  import { PostureTracker } from '../../engine/posture';
  import { isCleared } from '../../engine/progress';
  import { Session } from '../../engine/session';
  import { detectWeakHand } from '../../engine/stats';
  import { weakKeys } from '../../engine/adaptive';
  import { attachKeyboard, focusControl, type KeyInput } from '../../input/keyboard';
  import { beep, unlockAudio } from '../../audio/sound';
  import { keyboardSound } from '../../engine/keyboard-sounds';
  import {
    BOUNTY_MAX_WEAK_KEYS,
    CHALLENGE_UNIT,
    LESSONS,
    pickBounty,
    seeded,
    wordRanges,
  } from '../../content/lessons';
  import { CORAL_QUESTIONS } from '../../engine/coral';
  import { challengeText } from '../../content/challenge';
  import { ActiveSample } from '../../engine/rest';
  import { app, drillRef, isMac, type Route } from '../state.svelte';
  import Keyboard from '../components/Keyboard.svelte';
  import { pressCodesFor } from '../press-codes';
  import Hands, { HAND_OPACITY } from '../components/Hands.svelte';
  import { DEMO_DELAY_MS, DEMO_REPEAT_MS } from '../../engine/fingerReach';
  import TextLine from '../components/TextLine.svelte';
  import {
    isStartKey,
    lessonPausePhase,
    lessonResumePhase,
    StartChord,
    START_HOLD_MS,
    type LessonPhase,
  } from '../lesson-phase';
  import StatsBar from '../components/StatsBar.svelte';
  import PracticeSeascape from '../components/PracticeSeascape.svelte';
  import Mascot from '../components/Mascot.svelte';
  import ComboEffects from '../components/ComboEffects.svelte';
  import RestartDialog from '../components/RestartDialog.svelte';
  import { canOpenRestart, hasLessonAction } from '../../engine/restart';
  import {
    FRENZY,
    SPARK,
    STAR_TRAIL,
    PracticeFeedback,
    practiceShadowMs,
  } from '../practice-feedback.svelte';

  let { route }: { route: Extract<Route, { name: 'lesson' } | { name: 'drill' }> } = $props();

  // 路由变化时整个页面会重建（App 里按 key 渲染），这里读一次即可
  // svelte-ignore state_referenced_locally
  const r = route;
  const lesson = r.name === 'lesson' ? LESSONS.find((l) => l.id === r.lessonId)! : undefined;
  // 每次进入练习页时出题，暂停和继续使用同一份题。
  const challenge = r.name === 'drill' && r.challenge ? app.challengeSnapshot() : undefined;
  let run = { ...app.newRun(), ...challenge };
  const seed = Number.parseInt(run.runId.slice(0, 8), 16);
  const weakHand = lesson?.review ? detectWeakHand(app.keyStats)?.hand : undefined;
  const text =
    r.name === 'drill'
      ? r.challenge
        ? challengeText(
            challenge!.challengeSeed,
            challenge!.challengeWeak,
            challenge!.challengeWeakHand,
          )
        : r.text
      : (lesson!.gen?.(seeded(seed), weakHand).text ?? lesson!.text) || ' ';
  const coralWords = r.name === 'drill' && r.coralFor ? wordRanges(text) : [];
  const review = r.name === 'drill' && !!r.reviewFor;
  const title =
    r.name === 'drill'
      ? r.challenge
        ? '今日挑战'
        : r.coralFor
          ? '修补珊瑚'
          : r.finger
            ? `${fingerName(r.finger)}加练`
            : review
              ? '短练 · 不计分'
              : `加练 · ${r.weak.map((k) => k.toUpperCase()).join(' ')}`
      : `${lesson!.id}  ${lesson!.title}`;
  const isQuiz = lesson?.kind === 'quiz';
  const isPostureOnly = lesson?.id === '0-1';
  const platform = isMac ? 'mac' : 'win';

  // 弱键在开局时取一次，结算复用这份快照。
  const bountyWeak = lesson ? weakKeys(app.keyStats, lesson.learned, BOUNTY_MAX_WEAK_KEYS) : [];
  const bounty = lesson ? pickBounty(text, lesson, seed, bountyWeak) : [];
  const refId = r.name === 'drill' ? drillRef(r) : r.lessonId;
  const source = lesson ?? LESSONS.find((l) => l.id === refId);
  const unit = source?.unit ?? CHALLENGE_UNIT;
  const scored = !review && lesson?.kind !== 'guide';
  function createSession() {
    return new Session(text, {
      unit,
      scored,
      bounty,
      bountySeed: seed,
      bountyWeak,
    });
  }
  let session = createSession();
  const feedback = new PracticeFeedback(practiceShadowMs(scored ? lesson?.id : undefined));
  onDestroy(() => feedback.dispose());
  const previous = app.sessions
    .filter(
      (entry) =>
        entry.kind === r.name &&
        entry.refId === refId &&
        !!entry.coral === (r.name === 'drill' && !!r.coralFor),
    )
    .at(-1);
  let showPreviousNote = $state(Boolean(!review && previous && !previous.complete));
  let finishing = $state(false);
  let saveError = $state('');
  let restSaving = $state(false);
  let leaving = $state(false);
  let leaveAfterSave = $state(false);
  let restartOpen = $state(false);
  let restartFromPause = $state(false);
  let restartError = $state('');
  let restartEpoch = 0;
  let unhintedKeys: Record<string, number> = {};
  let sessionConfusions: Record<string, Record<string, number>> = {};
  let alwaysHintSeen = Boolean(app.profile?.settings.alwaysHint);

  // 已通过的新键课默认直接准备，孩子仍能主动重看。
  const warmup = lesson?.kind === 'lesson' ? fingerWarmup(lesson.newKeys) : [];
  const showWarmup = !!warmup.length && !app.progress[refId]?.stars;
  let beforeStart: 'warmup' | 'ready' = showWarmup ? 'warmup' : 'ready';
  let phase = $state<LessonPhase>(showWarmup ? 'warmup' : 'ready');
  let warmupIndex = $state(0);
  let warmupFlash = $state<typeof flash>();
  let warmupPresses = 0;
  const warmupKey = $derived(warmup[warmupIndex]);
  const warmupTarget = $derived(warmupKey === undefined ? undefined : keyFor(warmupKey));
  const warmupFinger = $derived(warmupTarget && fingerFor(warmupTarget.code));

  const chord = new StartChord();
  const START_FALLBACK_MS = 8000;
  let chordTimer: ReturnType<typeof setTimeout> | undefined;
  let heldF = $state(false);
  let heldJ = $state(false);
  let chordArmed = $state(false);
  let spaceStart = $state(false);
  let showStartFallback = $state(false);
  let keyboardUsed = $state(false);
  let touchUsed = $state(false);
  const settings = $derived(app.profile?.settings);
  const requireChord = $derived(scored && settings?.startChord !== false && !spaceStart);
  function createPosture() {
    return scored && unit > 0 && refId !== '1-1' ? new PostureTracker(source?.newKeys) : undefined;
  }
  let posture = createPosture();
  const lowercaseOnly = !/[A-Z]/.test(text);
  const shiftLearned = source ? unit >= 4 : isCleared(app.progress['4-1']);
  // eslint-disable-next-line svelte/prefer-svelte-reactivity -- 按键监听内部状态，不进渲染。
  const shiftsHeld = new Set<ShiftCode>();
  const SHIFT_TIPS = 3;
  let shiftCount = 0;
  let shiftCue = $state<{ code: ShiftCode; n: number }>();
  let shiftTipAt = $state(0);
  let v = $state(0); // session 变化计数，驱动重绘
  let now = $state(performance.now());
  const missed = new SvelteSet<number>();
  let errN = $state(0);
  let flash = $state<{ code: string; ok: boolean; n: number; spark?: boolean }>();
  let handGuide: ReturnType<typeof Hands> | undefined;
  let screen: HTMLElement;
  let demoing = $state(false);
  /** 最近一次真实按键（含被忽略的键），演示只在孩子停下来时播放 */
  let lastKeyAt = $state(performance.now());
  let home = $state(false);
  let toast = $state('');
  let sayWrong = $state(false);

  // 进入暗号页后才计时，已按满时或离开准备页会取消等待。
  $effect(() => {
    if (phase !== 'ready' || !requireChord || chordArmed || showStartFallback) return;
    const timer = setTimeout(() => (showStartFallback = true), START_FALLBACK_MS);
    return () => clearTimeout(timer);
  });

  /** session 不是响应式对象：读 v 让派生值在每次按键后重算 */
  const after = <T,>(_: number, x: T) => x;
  const currentErrors = $derived(after(v, session.wrongsOnCurrent));
  const cursor = $derived(after(v, session.cursor));
  // 正课和加练都按正文光标准备键帽，跨页不断开，暂停、重来或结算时释放。
  const pressCodes = $derived(
    phase === 'run' && feedback.animated ? pressCodesFor(text, cursor) : undefined,
  );
  const expected = $derived(after(v, session.expected));
  const score = $derived(after(v, session.liveScore));
  const earned = new SvelteSet<number>();
  // 打完词后的空格仍属于本题，保存时保留最后一题的题号。
  const coralQuestion = $derived(
    cursor >= text.length
      ? coralWords.length
      : coralWords.findIndex(([, end]) => cursor <= end) + 1,
  );
  const target = $derived(expected === undefined ? undefined : keyFor(expected));
  const finger = $derived<Finger | undefined>(target ? fingerFor(target.code) : undefined);
  const level = $derived.by(() => {
    if (!expected || lesson?.kind === 'guide' || app.profile?.settings.alwaysHint) return 'strong';
    const l = hintLevel(app.keyStats[expected]);
    return isQuiz && l === 'strong' ? 'medium' : l; // 小考提示较弱
  });
  const highlight = $derived(
    after(v, shouldHighlight(level, session.waitingMs(now), currentErrors)),
  );
  // 犹豫到点那一刻准时刷新（不等 200ms 的时钟）
  $effect(() => {
    void v;
    if (phase !== 'run' || level !== 'medium') return;
    const left = MASTERY.hesitateMs - session.waitingMs(performance.now());
    if (left <= 0) return;
    const t = setTimeout(() => (now = performance.now()), left + 5);
    return () => clearTimeout(t);
  });
  // 教学演示：只调用双手，不碰 session，不计数不计分。
  // 热身独立于普通提示开关。关闭动画时只显示当前键位和静态手指。
  $effect(() => {
    if (phase !== 'warmup' || !warmupTarget || !feedback.animated) return;
    const { code, shift } = warmupTarget;
    const play = () => handGuide?.demo(code, shift, 'slow');
    const initial = setTimeout(play, 100);
    const repeat = setInterval(play, DEMO_REPEAT_MS);
    return () => {
      clearTimeout(initial);
      clearInterval(repeat);
      handGuide?.cancelDemo();
    };
  });
  const demoOn = $derived((settings?.handDemo ?? true) && feedback.animated);
  $effect(() => {
    void v;
    const idleSince = lastKeyAt; // 每次真实按键都重新计时
    if (phase !== 'run' || !demoOn || !target || (level === 'weak' && !highlight)) return;
    const { code, shift } = target;
    const speed = settings?.demoSpeed ?? 'slow';
    const play = () => {
      handGuide?.demo(code, shift, speed);
      timer = setTimeout(play, DEMO_REPEAT_MS);
    };
    let timer = setTimeout(play, Math.max(0, DEMO_DELAY_MS - (performance.now() - idleSince)));
    return () => {
      clearTimeout(timer);
      handGuide?.cancelDemo();
    };
  });
  const handTargets = $derived(
    target && (highlight || demoing) ? [target.code, ...(target.shift ? [target.shift] : [])] : [],
  );
  const accuracy = $derived(after(v, session.liveAccuracy));
  const elapsed = $derived(after(v, session.activeMs(now)));
  const shadow = $derived(feedback.shadowMs ? Math.min(1, elapsed / feedback.shadowMs) : undefined);

  const FINGER_NAME: Record<string, string> = {
    pinky: '小指',
    ring: '无名指',
    middle: '中指',
    index: '食指',
  };
  const FINGER_COLOR: Record<string, string> = {
    pinky: 'pinky',
    ring: 'ring',
    middle: 'middle',
    index: 'index',
    thumb: 'thumb',
  };
  const keyLabel = (c: string) => (c === ' ' ? '空格' : c.toUpperCase());
  // 易混键和标点显示文字名称，读屏也能直接读出区别。
  const challengeKeyNames: Readonly<Record<string, string>> = {
    l: '小写',
    I: '大写',
    1: '数字',
    ',': '逗号',
    '.': '句号',
    ';': '分号',
    ':': '冒号',
    "'": '单引号',
    '"': '双引号',
    '?': '问号',
    '!': '感叹号',
    '/': '斜杠',
    '-': '连字符',
  };
  const fingerLabel = (f: Finger) =>
    f.kind === 'thumb' ? '大拇指' : `${f.hand === 'L' ? '左手' : '右手'}${FINGER_NAME[f.kind]}`;

  function showToast(t: string) {
    toast = t;
    setTimeout(() => toast === t && (toast = ''), 1800);
  }

  function evidenceExtras() {
    const confusions = Object.fromEntries(
      Object.entries(sessionConfusions).map(([k, row]) => [k, { ...row }]),
    );
    return {
      alwaysHint: alwaysHintSeen || !!settings?.alwaysHint,
      ...(Object.keys(unhintedKeys).length > 0 && { unhintedKeys: { ...unhintedKeys } }),
      ...(Object.keys(confusions).length > 0 && { sessionConfusions: confusions }),
    };
  }

  async function flush() {
    if (session.done || !session.cursor) return true;
    const myEpoch = restartEpoch;
    const currentRun = run;
    const extras = evidenceExtras();
    try {
      const summary = session.summary(performance.now());
      if (r.name === 'drill') await app.saveDrill(r, summary, currentRun, extras);
      else
        await app.save(
          currentRun,
          'lesson',
          r.lessonId,
          summary,
          undefined,
          true,
          undefined,
          extras,
        );
      return restartEpoch === myEpoch;
    } catch {
      if (restartEpoch !== myEpoch) return true;
      saveError = '练习进度还没有保存，请再试一次。';
      return false;
    }
  }

  function pause(to: LessonPhase, save = true) {
    resetChord();
    posture?.reset();
    shiftsHeld.clear();
    shiftTipAt = 0;
    shiftCue = undefined;
    handGuide?.releaseAll();
    const next = lessonPausePhase(phase, to);
    if (next === phase) return;
    now = performance.now();
    app.activeTick(active.sample(now, phase === 'run'));
    active.sample(now, false);
    session.pause(now);
    phase = next;
    if (save && (to === 'paused' || to === 'rest')) void flush();
  }

  async function resume() {
    if (app.rest) return;
    unlockAudio();
    now = performance.now();
    session.resume(now);
    phase = lessonResumePhase(started, beforeStart);
    v++;
    if (phase === 'run' || phase === 'warmup') {
      await tick();
      screen.focus({ preventScroll: true });
    }
  }

  let started = false;

  /** 只在准备阶段开练，暗号完成时调用方已松开双键。 */
  async function start() {
    if (phase !== 'ready' || leaving || saveError) return;
    resetChord();
    shiftsHeld.clear();
    unlockAudio();
    started = true;
    now = performance.now();
    session.beginWaiting(now);
    phase = 'run';
    if (isPostureOnly) {
      session.press(' ', performance.now());
      void finish();
    } else {
      await tick();
      screen.focus({ preventScroll: true });
    }
  }

  /** 只修改本局开局方式，离开练习页即失效。 */
  function useSpaceStart() {
    resetChord();
    spaceStart = true;
  }

  /** 切换准备和手影，热身按键从未进入 Session。 */
  async function setWarmup(active: boolean) {
    resetChord();
    warmupIndex = 0;
    warmupFlash = undefined;
    beforeStart = active ? 'warmup' : 'ready';
    phase = beforeStart;
    if (active) {
      await tick();
      screen?.focus({ preventScroll: true });
    }
  }

  /** 按键帽和进度环只订阅暗号的当前状态。 */
  function refreshChord() {
    heldF = chord.has('KeyF');
    heldJ = chord.has('KeyJ');
    chordArmed = chord.armed;
  }

  /** 离开准备状态或失焦时清除定时和双键。 */
  function resetChord() {
    clearTimeout(chordTimer);
    chordTimer = undefined;
    chord.reset();
    refreshChord();
  }

  /** 松开前完整隔离准备输入；F/J 的重复 keydown 已在键盘层过滤。 */
  function chordDown(code: string) {
    if (!isStartKey(code)) return;
    const t = performance.now();
    chord.down(code, t);
    refreshChord();
    scheduleChord(t);
  }

  /** 按下、松开和计时器共用单调时钟，回调提前时继续等到满时。 */
  function scheduleChord(t: number) {
    if (chord.armed || chord.since === undefined || chordTimer !== undefined) return;
    chordTimer = setTimeout(
      () => {
        chordTimer = undefined;
        const time = performance.now();
        chord.advance(time);
        refreshChord();
        scheduleChord(time);
      },
      Math.max(1, Math.ceil(chord.since + START_HOLD_MS - t)),
    );
  }

  /** 松键同时供手影、Shift 侧和配对使用。 */
  function physicalUp(code: string, t: number) {
    handGuide?.release(code);
    if (code === 'ShiftLeft' || code === 'ShiftRight') shiftsHeld.delete(code);
    if (phase === 'run') posture?.up(code, t);
    if (phase !== 'ready' || !requireChord || !isStartKey(code)) return;
    const go = chord.up(code, performance.now());
    if (chord.since === undefined) {
      clearTimeout(chordTimer);
      chordTimer = undefined;
    }
    refreshChord();
    if (go) void start();
  }

  /** 错侧 Shift 只追加指法反馈，计分仍使用 Session 的结果。 */
  function checkShift(key: string) {
    if (!shiftLearned || settings?.checkShiftSide === false) return;
    const code = wrongShiftSide(keyFor(key), shiftsHeld);
    if (!code) return;
    if (posture) posture.shiftWrongSide++;
    shiftCue = { code, n: ++shiftCount };
    shiftTipAt = shiftCount <= SHIFT_TIPS ? shiftCount : 0;
  }

  $effect(() => {
    if (!shiftTipAt) return;
    const t = setTimeout(() => (shiftTipAt = 0), 1500);
    return () => clearTimeout(t);
  });

  function resetLessonState() {
    resetChord();
    shiftsHeld.clear();
    shiftTipAt = 0;
    shiftCue = undefined;
    handGuide?.releaseAll();
    posture?.reset();
    posture = createPosture();
    active.sample(performance.now(), false);
    run = { ...app.newRun(), ...challenge };
    session = createSession();
    missed.clear();
    earned.clear();
    feedback.reset();
    unhintedKeys = {};
    sessionConfusions = {};
    alwaysHintSeen = Boolean(settings?.alwaysHint);
    errN = 0;
    flash = undefined;
    sayWrong = false;
    home = false;
    toast = '';
    started = false;
    beforeStart = 'ready';
    showStartFallback = false;
    showPreviousNote = false;
    now = performance.now();
    v++;
    phase = 'ready';
  }

  function requestRestart(source: 'bar' | 'pause') {
    if (
      !canOpenRestart({ rest: app.rest, phase, finishing, leaving }) ||
      restartOpen ||
      saveError ||
      phase === 'warmup'
    )
      return;
    if (
      !hasLessonAction({
        cursor: session.cursor,
        errN,
        wrongsOnCurrent: session.wrongsOnCurrent,
      })
    ) {
      resetLessonState();
      return;
    }
    if (phase === 'run') pause('paused', false);
    restartFromPause = source === 'pause';
    restartError = '';
    restartOpen = true;
  }

  function cancelRestart() {
    restartOpen = false;
    restartError = '';
    if (!restartFromPause) void resume();
  }

  /** 短练从未暂存，重新开始时无需访问练习库。 */
  async function confirmRestart() {
    restartError = '';
    const oldRunId = run.runId;
    try {
      if (!review) await app.repo?.discardIncompleteAttempt(oldRunId);
    } catch {
      restartError = '清理刚才这局记录失败，请再试一次。';
      return;
    }
    restartEpoch++;
    restartOpen = false;
    resetLessonState();
  }

  async function finish() {
    if (finishing) return;
    const myEpoch = restartEpoch;
    const currentRun = run;
    const extras = evidenceExtras();
    finishing = true;
    phase = 'done';
    saveError = '';
    const summary = session.summary(performance.now());
    if (posture) summary.posture = posture.summary();
    try {
      const lastStroke = handGuide?.whenHome();
      const result =
        r.name === 'drill'
          ? await app.finishDrill(r, summary, currentRun, extras)
          : await app.finishLesson(lesson!, summary, currentRun, undefined, extras);
      await lastStroke;
      if (restartEpoch !== myEpoch || app.route !== r) return;
      if (leaveAfterSave) app.route = { name: 'map' };
      else if (lesson?.kind === 'guide') {
        const next = LESSONS[LESSONS.indexOf(lesson) + 1];
        app.route =
          next?.kind === 'guide' ? { name: 'lesson', lessonId: next.id } : { name: 'map' };
      } else app.route = { name: 'result', result };
    } catch {
      if (restartEpoch !== myEpoch) return;
      saveError = '成绩还没有保存，请再试一次。';
    } finally {
      if (restartEpoch === myEpoch) finishing = false;
    }
  }

  /** 输入提示解除时保留准备页的第一颗暗号键，正文仍按原流程恢复。 */
  function onInput(i: KeyInput) {
    if (app.rest || restartOpen || phase === 'done' || leaving || saveError) return;
    if (i.type === 'pause') return pause('paused');
    if (i.type === 'ime') return pause('ime');
    if (i.type === 'caps') return pause('caps');
    if (i.type === 'layout') {
      posture?.breakPair();
      return showToast('键盘布局可能不是美式的，请家长看看');
    }
    // 某些键盘会丢失 Shift 的 keyup，以当前事件为准清除残留侧。
    if (!i.shiftKey) shiftsHeld.clear();
    // Escape 可绕过大写锁定检查，不能用来判断键盘是否已经切回。
    if (phase === 'ime' || phase === 'caps') {
      if (i.key === 'Escape') return;
      void resume();
      if (started) return;
      if (beforeStart === 'ready') {
        if (requireChord) chordDown(i.code);
        return;
      }
      if (i.key !== warmupKey) return;
    }
    if (phase === 'warmup') {
      if (i.key === 'Escape') return void back();
      if (i.key !== warmupKey) {
        warmupFlash = { code: i.code, ok: false, n: ++warmupPresses };
      } else {
        warmupFlash = undefined;
        if (++warmupIndex === warmup.length) void setWarmup(false);
      }
      return;
    }
    if (phase === 'ready') {
      // 首次 Esc 保留双键降级，已经是空格起手时允许未开始就退出。
      if (i.key === 'Escape') return requireChord ? useSpaceStart() : void back();
      if (requireChord) chordDown(i.code);
      else if (i.key === ' ' || i.key === 'Enter') void start();
      return;
    }
    if ((phase === 'paused' || phase === 'rest') && (i.key === ' ' || i.key === 'Enter'))
      return resume();
    if (phase !== 'run') return;
    if (i.key === 'Escape') return pause('paused');
    if (i.key.length !== 1 && i.key !== 'Backspace') return;
    if (i.key !== session.expected) posture?.breakPair();
    if (settings?.alwaysHint) alwaysHintSeen = true;
    const expectedChar = session.expected;
    const isFirstTry = session.wrongsOnCurrent === 0;
    const isUnhinted = !settings?.alwaysHint && !highlight && !demoing;
    const t = performance.now();
    const res = session.press(i.key, t);
    if (res.type === 'backspaceHint') return showToast('不用删，直接按对的键就行 👍');
    if (res.type === 'ignored') return;
    v++;
    now = t;
    if (scored) feedback.update(res);
    sayWrong = res.type === 'wrong';
    if (res.type === 'wrong') {
      const row = (sessionConfusions[res.expected] ??= {});
      row[res.pressed] = (row[res.pressed] ?? 0) + 1;
      if (res.firstMiss) missed.add(res.index);
      errN++;
      flash = { code: i.code, ok: false, n: errN };
      beep('bad');
      return;
    }
    if (isFirstTry && isUnhinted && expectedChar !== undefined) {
      unhintedKeys[expectedChar] = (unhintedKeys[expectedChar] ?? 0) + 1;
    }
    if (!session.observations[res.index]!.err) posture?.down(i.code, i.t);
    if (i.shiftKey) checkShift(i.key);
    // 引擎只会在词尾开箱，界面也只在确有新增时更新。
    if (session.earnedBountyStarts.size > earned.size)
      for (const start of session.earnedBountyStarts) earned.add(start);
    flash = {
      code: i.code,
      ok: true,
      n: res.index,
      spark: res.charScore > 0 && res.combo >= SPARK,
    };
    // 已选机械轴时由键盘响应 flash，答对提示只保留连击和弦。
    const sound = keyboardSound(app.profile?.settings.wear?.sound, app.profile?.islandStyle?.sound);
    beep('ok', res.charScore > 0 ? res.combo : 0, sound.tone !== 0);
    feedback.checkShadow(session, t);
    if (text[res.index] === ' ') {
      home = true;
      setTimeout(() => (home = false), 450);
    }
    if (res.done) return void finish();
    if (text[res.index] === ' ' || text[res.index + 1] === ' ') {
      saveForRest();
    }
  }

  const active = new ActiveSample();

  onMount(() => {
    // 结算页已经主动选择短练，直接接题，不再多按一次起手键。
    if (review) void start();
    // 正文保留大写课程的规则；手影要明确练小写和对侧 Shift。
    const detach = attachKeyboard(onInput, {
      capsMatters: () => lowercaseOnly || (!started && beforeStart === 'warmup'),
      // 只有正常答题时才从工具栏收回焦点，准备、暂停和保存弹层自行处理按键。
      answerTarget: () =>
        (phase === 'run' || phase === 'warmup') &&
        !app.rest &&
        !restartOpen &&
        !leaving &&
        !saveError
          ? screen
          : undefined,
      onPhysicalKey: (code) => {
        if (phase === 'run' && (code === 'ShiftLeft' || code === 'ShiftRight'))
          shiftsHeld.add(code);
        if (
          feedback.animated &&
          (phase === 'run' || phase === 'warmup' || (phase === 'ready' && code === 'Space'))
        )
          handGuide?.press(code);
      },
      onPhysicalKeyUp: physicalUp,
    });
    // 任何按键（包括输入法、长按重复）都立刻打断演示。
    const onAnyKey = () => {
      keyboardUsed = true;
      lastKeyAt = performance.now();
      handGuide?.cancelDemo();
    };
    // 触屏可直接点开始；本局出现键盘输入后按实体键的流程走。
    const onPointer = (e: PointerEvent) => {
      if (!keyboardUsed && (e.pointerType === 'touch' || e.pointerType === 'pen')) touchUsed = true;
    };
    window.addEventListener('keydown', onAnyKey, true);
    window.addEventListener('pointerdown', onPointer, true);
    const tick = setInterval(() => {
      now = performance.now();
      app.activeTick(active.sample(now, phase === 'run' && document.visibilityState === 'visible'));
    }, 200);
    const onHide = () => {
      resetChord();
      posture?.reset();
      shiftsHeld.clear();
      void flush();
    };
    window.addEventListener('pagehide', onHide);
    return () => {
      detach();
      clearTimeout(chordTimer);
      posture?.reset();
      shiftsHeld.clear();
      clearInterval(tick);
      window.removeEventListener('pagehide', onHide);
      window.removeEventListener('keydown', onAnyKey, true);
      window.removeEventListener('pointerdown', onPointer, true);
    };
  });

  async function back() {
    if (phase === 'done' || leaving) return;
    leaveAfterSave = true;
    leaving = true;
    if (await flush()) app.route = { name: 'map' };
    leaving = false;
  }

  /** 在同一个词尾保存，成功后由全站护眼层接管继续操作。 */
  function saveForRest() {
    app.restAt(async () => {
      pause('rest', false);
      restSaving = true;
      try {
        return await flush();
      } finally {
        restSaving = false;
      }
    }, resume);
  }

  async function retrySave() {
    saveError = '';
    if (session.done) await finish();
    else if (leaveAfterSave) await back();
    else if (phase === 'rest') saveForRest();
    else await flush();
  }

  const imeTip = isMac
    ? '按一下 <span class="kbd">Caps Lock</span> 或 <span class="kbd">⌃ 空格</span><br>切回英文，再继续打字'
    : '按一下 <span class="kbd">Shift</span> 切回英文，<br>再继续打字';
</script>

<section
  class="screen on"
  id="practice"
  aria-label={`${title} · 打字练习区`}
  class:rehearsal={phase === 'warmup'}
  bind:this={screen}
  tabindex="-1"
  inert={['ready', 'paused', 'rest', 'ime', 'caps'].includes(phase) || restartOpen}
>
  <StatsBar
    title={coralQuestion ? `${title} · 第 ${coralQuestion}/${CORAL_QUESTIONS} 题` : title}
    progress={cursor / text.length}
    {accuracy}
    seconds={Math.floor(elapsed / 1000)}
    score={phase === 'warmup' ? undefined : score}
    shadow={phase === 'warmup' ? undefined : shadow}
    animated={feedback.animated}
    sound={app.profile?.settings.sound ?? true}
    onBack={back}
    onPause={phase === 'run' ? () => pause('paused') : undefined}
    onRestart={phase !== 'warmup' ? () => requestRestart('bar') : undefined}
    pauseDisabled={phase !== 'run' || !!app.rest}
    restartDisabled={!!app.rest || finishing || leaving || !!saveError || phase === 'warmup'}
    focusPractice={() => screen?.focus({ preventScroll: true })}
    onSound={() => app.setSoundOn(!app.profile?.settings.sound)}
  />
  {#if phase === 'warmup'}
    <div class="warmup">
      <PracticeSeascape />
      <div class="cap warmup-card">
        <Mascot wave={feedback.wave} animated={feedback.animated} size={96} />
        <div class="warmup-body">
          <span class="warmup-kicker">热身 · 新键手影</span>
          <div class="h2">跟小八手影做一遍</div>
          {#if warmupTarget && warmupFinger}
            <p class="warmup-say">
              {#if warmupTarget.shift}
                按住 <span class="kbd">
                  {warmupTarget.shift === 'ShiftLeft' ? '左' : '右'} Shift
                </span>，
              {/if}
              用
              <strong
                class="finger-chip"
                style:background="color-mix(in srgb,var(--{FINGER_COLOR[warmupFinger.kind]})
                35%,#fff)"
              >
                {fingerLabel(warmupFinger)}
              </strong>
              按
              <span class="kbd big-key">{warmupKey === ' ' ? '空格' : warmupKey}</span>
            </p>
            <div class="warmup-steps">
              <span class="dots" aria-hidden="true">
                {#each warmup as _, i (i)}
                  <i class:done={i < warmupIndex} class:cur={i === warmupIndex}></i>
                {/each}
              </span>
              <span class="muted">{warmupIndex + 1} / {warmup.length}</span>
            </div>
          {/if}
        </div>
        <button class="cap btn small warmup-skip" onclick={() => setWarmup(false)}>跳过</button>
      </div>
    </div>
  {:else}
    <div class="stage">
      <PracticeSeascape />
      <Mascot
        wave={feedback.wave}
        starry={feedback.combo >= STAR_TRAIL}
        animated={feedback.animated}
        size={88}
      />
      <div class="bubble">
        {#if lesson?.id === '0-2'}
          摸摸 <b>F</b> 和 <b>J</b> 上的小凸点，按 {expected ? keyLabel(expected) : ''}
        {:else if !expected}
          真棒！
        {:else if sayWrong && highlight}
          没关系～看看<b style="background:#FFE9B8">亮起来</b>的那个键
        {:else if sayWrong}
          再想想，用哪根手指？
        {:else if highlight && finger}
          {#if target?.shift}{target.shift === 'ShiftRight' ? '右手' : '左手'}按住 Shift，{/if}用
          <b style:background="color-mix(in srgb,var(--{FINGER_COLOR[finger.kind]}) 30%,#fff)">
            {fingerLabel(finger)}
          </b>
          按 {keyLabel(expected)}
        {:else}
          不看键盘，你能行！
        {/if}
        {#if phase === 'run' && shiftTipAt}
          <small class="shift-tip" role="status">用另一只手的 Shift</small>
        {/if}
      </div>
      {#if demoing}<div class="cap demo-tag">看小手示范 👀</div>{/if}
    </div>
    {#if scored}<ComboEffects {feedback} />{/if}
    <div class="textarea">
      <TextLine
        {text}
        {cursor}
        {missed}
        {bounty}
        {earned}
        animated={feedback.animated}
        errN={Math.min(currentErrors, 1)}
      />
    </div>
  {/if}
  <div class="kb-wrap">
    {#if demoing && phase === 'warmup'}<div class="cap demo-tag">看小手示范 👀</div>{/if}
    <Keyboard
      {platform}
      {pressCodes}
      target={phase === 'warmup'
        ? warmupTarget?.code
        : highlight || demoing
          ? target?.code
          : undefined}
      shift={phase === 'warmup'
        ? warmupTarget?.shift
        : highlight || demoing
          ? target?.shift
          : undefined}
      flash={phase === 'warmup' ? warmupFlash : flash}
      {shiftCue}
      animated={feedback.animated}
      frenzy={phase === 'run' && feedback.combo >= FRENZY}
    >
      {#snippet hands()}
        <Hands
          bind:this={handGuide}
          bind:demoing
          targets={phase === 'warmup' ? [] : handTargets}
          opacity={settings?.handOpacity ?? HAND_OPACITY}
          finger={phase === 'warmup' ? warmupFinger : highlight ? finger : undefined}
          soft={!highlight && level === 'medium' ? finger : undefined}
          {home}
        />
      {/snippet}
    </Keyboard>
  </div>
</section>

{#snippet readyContent()}
  {#if showPreviousNote}<div>上次练了一部分，这次从头开始。</div>{/if}
  <div class="h2">{isPostureOnly ? '先学坐姿和手型' : '准备好了吗？'}</div>
  <div class="steps">
    <div class="cap"><span class="n">1</span>坐直，<br />眼睛看屏幕</div>
    <div class="cap">
      <span class="n">2</span>食指摸到<br />
      {#if requireChord}
        F 和 J 上的小凸点
      {:else}
        <span class="kbd">F</span><span class="kbd">J</span>上的小凸点
      {/if}
    </div>
    <div class="cap"><span class="n">3</span>其他手指<br />轻轻放好</div>
  </div>
  {#if challenge}
    <div class="challenge-keys">
      这次练
      {#each challenge.challengeWeak as key (key)}
        <span class="kbd challenge-key">
          {#if keyFor(key)?.shift}<small>Shift +</small>{/if}
          {keyLabel(key)}
          {#if challengeKeyNames[key]}<small>{challengeKeyNames[key]}</small>{/if}
        </span>
      {/each}
    </div>
  {/if}
{/snippet}

{#if phase === 'ready' && !restartOpen}
  <div class="veil on ready-veil popup-veil">
    {#if requireChord}
      <div class="cap sheet chord-sheet" tabindex="-1" use:focusControl>
        {@render readyContent()}
        <div class="chord-prompt">
          <div class="big" aria-live="polite">
            {chordArmed ? '松开就开始！' : '两根食指按住 F 和 J'}
          </div>
          <div class="chord" aria-hidden="true">
            <div
              class="hold-ring"
              class:full={chordArmed}
              class:still={!feedback.animated}
              style:--hold-time={START_HOLD_MS + 'ms'}
            >
              {#if (heldF && heldJ) || chordArmed}<i></i><i></i>{/if}
            </div>
            <span class="kbd" class:held={heldF}>F</span>
            <span class="kbd" class:held={heldJ}>J</span>
          </div>
        </div>
        {#if !keyboardUsed}
          <button class="cap btn small touch-start" class:touched={touchUsed} onclick={start}>
            点一下开始
          </button>
        {/if}
        <div class="ready-actions">
          <button class="cap btn small" onclick={back}>回地图</button>
          {#if warmup.length}
            <button class="cap btn small" onclick={() => setWarmup(true)}>再看一遍手影</button>
          {/if}
        </div>
        <button
          class="space-start"
          class:encourage={showStartFallback}
          aria-keyshortcuts="Escape"
          onclick={useSpaceStart}
        >
          {showStartFallback ? '按不了？' : ''}按 Esc 切换为空格开局
        </button>
      </div>
    {:else}
      <div class="ready-actions">
        <button class="cap sheet popup-panel" onclick={start} use:focusControl>
          {@render readyContent()}
          <div class="big">
            放好了，就用大拇指按 <span class="kbd" style="padding:2px 40px">空格</span>
          </div>
        </button>
        <div class="ready-actions">
          <button class="cap btn small" aria-keyshortcuts="Escape" onclick={back}>
            回地图 <kbd class="shortcut" aria-hidden="true">Esc</kbd>
          </button>
          {#if warmup.length}
            <button class="cap btn small" onclick={() => setWarmup(true)}>再看一遍手影</button>
          {/if}
        </div>
      </div>
    {/if}
  </div>
{:else if phase === 'paused' && !restartOpen}
  <div class="veil on">
    <div
      class="cap sheet pause-sheet"
      role="dialog"
      aria-modal="true"
      aria-labelledby="lesson-pause-title"
    >
      <div class="h2" id="lesson-pause-title">休息一下 ☕</div>
      <div class="big">先歇一会儿，随时可以接着练</div>
      {#if cursor > 0}<p class="muted">回地图后，下次会从头开始。</p>{/if}
      <div class="pause-actions">
        <button type="button" class="cap btn primary" onclick={resume} use:focusControl>
          继续练习
        </button>
        <button type="button" class="cap btn" onclick={() => requestRestart('pause')}>
          这局重来
        </button>
        <button type="button" class="cap btn" onclick={back}>回地图</button>
      </div>
    </div>
  </div>
{:else if phase === 'ime' || phase === 'caps'}
  <div class="veil on">
    <div class="cap sheet">
      <div class="h2">{phase === 'ime' ? '键盘变成中文啦' : '大写锁定开着'}</div>
      <div class="big">
        {#if phase === 'caps'}
          按一下 <span class="kbd">Caps Lock</span> 关掉它，<br />再继续打字
        {:else}
          <!-- eslint-disable-next-line svelte/no-at-html-tags -- 内置常量 -->
          {@html imeTip}
        {/if}
      </div>
      <button class="cap btn primary" onclick={resume} use:focusControl>我切好了</button>
    </div>
  </div>
{/if}
{#if toast}<div class="cap toast on">{toast}</div>{/if}

{#if saveError || (!review && (finishing || leaving || restSaving))}
  <div class="veil on">
    <div class="cap sheet" role={saveError ? 'alert' : 'status'}>
      <div class="big">
        {saveError || (leaveAfterSave ? '保存完成后将返回地图…' : '正在保存到本机…')}
      </div>
      {#if finishing && !leaveAfterSave}<button
          class="cap btn"
          onclick={() => (leaveAfterSave = true)}
        >
          保存后回地图
        </button>{/if}
      {#if saveError}
        <div class="pause-actions">
          <button class="cap btn primary" onclick={retrySave} use:focusControl> 重新保存 </button>
          <button
            class="cap btn"
            onclick={() => {
              saveError = '';
              app.route = { name: 'map' };
            }}
          >
            先回地图
          </button>
        </div>
      {/if}
    </div>
  </div>
{/if}

<RestartDialog
  open={restartOpen && !app.rest && !finishing && !leaving && !saveError}
  cancelLabel={restartFromPause ? '回到暂停' : '接着练'}
  error={restartError}
  onCancel={cancelRestart}
  onConfirm={confirmRestart}
/>

<style>
  .warmup {
    flex: 1;
    display: grid;
    place-items: center;
    min-height: 0;
    padding: 8px 0 44px;
  }
  .warmup-card {
    position: relative;
    display: flex;
    align-items: center;
    gap: 22px;
    width: min(640px, 100%);
    padding: 20px 96px 20px 28px;
    border-radius: 26px;
    background:
      radial-gradient(
        80% 120% at 0% 50%,
        color-mix(in srgb, var(--sea) 55%, white) 0 30%,
        transparent 70%
      ),
      var(--card);
  }
  .warmup-card :global(.mascot) {
    position: static;
    flex: none;
  }
  .warmup-body {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 6px;
    min-width: 0;
  }
  .warmup-kicker {
    padding: 2px 10px;
    border-radius: 99px;
    background: var(--index);
    color: #fff;
    font-size: 13px;
    font-weight: 800;
  }
  .warmup-say {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    margin: 4px 0 0;
    font-size: 20px;
    font-weight: 700;
  }
  .finger-chip {
    padding: 2px 10px;
    border-radius: 10px;
  }
  .big-key {
    min-width: 54px;
    padding: 4px 14px;
    font-size: 28px;
    text-align: center;
    background: var(--ring);
  }
  .warmup-steps {
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: 14px;
    font-weight: 700;
  }
  .dots {
    display: inline-flex;
    gap: 6px;
  }
  .dots i {
    width: 12px;
    height: 12px;
    border: 2px solid var(--ink);
    border-radius: 50%;
    background: var(--card);
  }
  .dots i.done {
    background: var(--middle);
  }
  .dots i.cur {
    background: var(--ring);
    transform: scale(1.2);
  }
  .warmup-skip {
    position: absolute;
    top: 14px;
    right: 14px;
  }
  .shift-tip {
    display: block;
    margin-top: 0.2rem;
    font-size: 0.75em;
  }
  .rehearsal :global(.pbar .metrics) {
    display: none;
  }
  .ready-veil {
    overflow-y: auto;
    padding: 0.6rem;
    align-items: safe center;
  }
  @media (max-height: 540px) {
    .ready-veil .sheet {
      gap: 0.4rem;
      padding: 0.65rem 1rem;
    }
  }
  .ready-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 0.5rem;
  }
  .ready-veil > .ready-actions {
    flex-direction: column;
  }
  .chord-sheet {
    gap: 0.6rem;
    padding-block: 1rem;
  }
  .chord-prompt {
    display: grid;
    justify-items: center;
  }
  .chord {
    position: relative;
    display: grid;
    grid-auto-flow: column;
    align-items: center;
    justify-content: center;
    gap: 0.65rem;
    width: 12.5rem;
    height: 6rem;
  }
  .chord .kbd {
    display: grid;
    place-items: center;
    width: 4rem;
    height: 4rem;
    margin: 0;
    padding: 0;
    font-size: 2rem;
    line-height: 1;
    z-index: 1;
  }
  .chord .held {
    background: #ffe9b8;
  }
  /* 两个半环在椭圆轨道内旋转，按键反馈不改变布局。 */
  .hold-ring {
    position: absolute;
    top: 50%;
    left: 0;
    width: 100%;
    aspect-ratio: 1;
    transform: translateY(-50%) scaleY(0.47);
    border-radius: 50%;
    border: 0.25rem solid #d8e2ed;
  }
  .hold-ring i {
    position: absolute;
    inset: -0.25rem;
    border-radius: 50%;
    overflow: hidden;
    clip-path: inset(0 0 0 50%);
  }
  .hold-ring i::before {
    content: '';
    position: absolute;
    inset: 0;
    border: 0.25rem solid #337c78;
    border-radius: 50%;
    clip-path: inset(0 50% 0 0);
    animation: hold-half calc(var(--hold-time) / 2) linear forwards;
  }
  .hold-ring i + i {
    transform: rotate(180deg);
  }
  .hold-ring i + i::before {
    animation-delay: calc(var(--hold-time) / 2);
  }
  .hold-ring.full i::before {
    transform: rotate(180deg);
    animation: none;
  }
  .hold-ring.still i::before {
    animation: none;
  }
  .touch-start {
    display: none;
  }
  .touch-start.touched {
    display: inline-flex;
  }
  @media (any-pointer: coarse) {
    .touch-start {
      display: inline-flex;
    }
  }
  .space-start {
    padding: 0.4rem 0.8rem;
    border: 0;
    border-radius: 8px;
    background: transparent;
    color: var(--ink-soft);
    font: inherit;
    font-size: 0.85rem;
    text-decoration: underline;
    cursor: pointer;
  }
  .space-start.encourage,
  .space-start:hover,
  .space-start:focus-visible {
    color: var(--ink);
    background: var(--paper-2);
  }
  @keyframes hold-half {
    to {
      transform: rotate(180deg);
    }
  }
  @media (max-width: 520px) {
    .warmup-card {
      flex-direction: column;
      gap: 4px;
      text-align: center;
      padding: 14px 16px 16px;
    }
    .warmup-card :global(.mascot) {
      width: 64px !important;
      height: 64px !important;
    }
    .warmup-body {
      align-items: center;
    }
    .warmup-say {
      justify-content: center;
      font-size: 17px;
    }
    .warmup-skip {
      top: 10px;
      right: 10px;
    }
  }
  .challenge-keys {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    align-items: center;
    gap: 0.35rem;
    margin-block: 0.75rem;
  }
  .challenge-key {
    white-space: nowrap;
  }
  .challenge-key small {
    font-size: 0.75em;
  }
  .pause-sheet {
    width: min(440px, calc(100vw - 24px));
  }
  .pause-actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 10px;
    width: 100%;
  }
  .pause-actions .btn {
    min-height: 44px;
  }

  .stage .bubble b {
    white-space: nowrap;
  }
  .ready-veil > .ready-actions {
    min-width: 0;
    width: 100%;
  }
  .ready-veil .sheet {
    max-inline-size: min(620px, 100%);
    min-width: 0;
    overflow-y: auto;
  }
  .ready-veil .steps .kbd {
    padding-inline: 6px;
    margin-inline: 2px;
  }
  .ready-veil .steps div:nth-child(2) {
    width: 174px;
  }
</style>
