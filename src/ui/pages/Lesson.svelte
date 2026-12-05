<!-- 练习页（课程和加练共用）。布局见 design.md 3.6。 -->
<script lang="ts">
  import { onDestroy, onMount, tick } from 'svelte';
  import { SvelteSet } from 'svelte/reactivity';
  import { fingerFor, keyFor, type Finger } from '../../engine/fingers';
  import { hintLevel, MASTERY, shouldHighlight } from '../../engine/mastery';
  import { Session } from '../../engine/session';
  import { detectWeakHand } from '../../engine/stats';
  import { weakKeys } from '../../engine/adaptive';
  import { attachKeyboard, focusControl, type KeyInput } from '../../input/keyboard';
  import { beep, unlockAudio } from '../../audio/sound';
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
  import { app, drillRef, isMac, REST_AFTER_MS, type Route } from '../state.svelte';
  import Keyboard from '../components/Keyboard.svelte';
  import Hands, { HAND_OPACITY } from '../components/Hands.svelte';
  import { DEMO_DELAY_MS, DEMO_REPEAT_MS } from '../../engine/fingerReach';
  import TextLine from '../components/TextLine.svelte';
  import { lessonPausePhase, lessonResumePhase, type LessonPhase } from '../lesson-phase';
  import StatsBar from '../components/StatsBar.svelte';
  import Mascot from '../components/Mascot.svelte';
  import ComboEffects from '../components/ComboEffects.svelte';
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
  const run = { ...app.newRun(), ...challenge };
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
  const title =
    r.name === 'drill'
      ? r.challenge
        ? '今日挑战'
        : r.coralFor
          ? '修补珊瑚'
          : `加练 · ${r.weak.map((k) => k.toUpperCase()).join(' ')}`
      : `${lesson!.id}  ${lesson!.title}`;
  const isQuiz = lesson?.kind === 'quiz';
  const isPostureOnly = lesson?.id === '0-1';
  const platform = isMac ? 'mac' : 'win';
  const isIpad = /iPad/.test(navigator.userAgent) || (isMac && navigator.maxTouchPoints > 1);

  // 弱键在开局时取一次，结算复用这份快照。
  const bountyWeak = lesson ? weakKeys(app.keyStats, lesson.learned, BOUNTY_MAX_WEAK_KEYS) : [];
  const bounty = lesson ? pickBounty(text, lesson, seed, bountyWeak) : [];
  const refId = r.name === 'drill' ? drillRef(r) : r.lessonId;
  const session = new Session(text, {
    unit:
      lesson?.unit ??
      (r.name === 'drill' ? LESSONS.find((l) => l.id === refId)?.unit : undefined) ??
      CHALLENGE_UNIT,
    scored: lesson?.kind !== 'guide',
    bounty,
    bountySeed: seed,
    bountyWeak,
  });
  const scored = lesson?.kind !== 'guide';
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
  let finishing = $state(false);
  let saveError = $state('');
  let leaving = $state(false);
  let leaveAfterSave = $state(false);

  let phase = $state<LessonPhase>('ready');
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

  /** session 不是响应式对象：读 v 让派生值在每次按键后重算 */
  const after = <T,>(_: number, x: T) => x;
  const currentErrors = $derived(after(v, session.wrongsOnCurrent));
  const cursor = $derived(after(v, session.cursor));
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
  const settings = $derived(app.profile?.settings);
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

  async function flush() {
    if (session.done || !session.cursor) return true;
    try {
      const summary = session.summary(performance.now());
      if (r.name === 'drill') await app.saveDrill(r, summary, run);
      else await app.save(run, 'lesson', r.lessonId, summary);
      return true;
    } catch {
      saveError = '练习进度还没有保存，请再试一次。';
      return false;
    }
  }

  function pause(to: LessonPhase) {
    const next = lessonPausePhase(phase, to);
    if (next === phase) return;
    now = performance.now();
    session.pause(now);
    handGuide?.releaseAll();
    phase = next;
    if (to === 'paused' || to === 'rest') void flush();
  }

  async function resume() {
    unlockAudio();
    now = performance.now();
    session.resume(now);
    phase = lessonResumePhase(started);
    v++;
    if (phase === 'run') {
      await tick();
      screen.focus({ preventScroll: true });
    }
  }

  let started = false;

  async function start() {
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

  async function finish() {
    if (finishing) return;
    finishing = true;
    phase = 'done';
    saveError = '';
    const summary = session.summary(performance.now());
    try {
      const lastStroke = handGuide?.whenHome();
      const result =
        r.name === 'drill'
          ? await app.finishDrill(r, summary, run)
          : await app.finishLesson(lesson!, summary, run);
      await lastStroke;
      if (app.route !== r) return;
      if (leaveAfterSave) app.route = { name: 'map' };
      else if (lesson?.kind === 'guide') {
        const next = LESSONS[LESSONS.indexOf(lesson) + 1];
        app.route =
          next?.kind === 'guide' ? { name: 'lesson', lessonId: next.id } : { name: 'map' };
      } else app.route = { name: 'result', result };
    } catch {
      saveError = '成绩还没有保存，请再试一次。';
    } finally {
      finishing = false;
    }
  }

  function onInput(i: KeyInput) {
    if (phase === 'done' || leaving || saveError) return;
    if (i.type === 'pause') return pause('paused');
    if (i.type === 'ime') return pause('ime');
    if (i.type === 'caps') return pause('caps');
    if (i.type === 'layout') return showToast('键盘布局可能不是美式的，请家长看看');
    // Escape 可绕过大写锁定检查，不能用来判断键盘是否已经切回。
    if (phase === 'ime' || phase === 'caps') {
      if (i.key !== 'Escape') void resume();
      return;
    }
    if (phase === 'ready') {
      if (i.key === ' ' || i.key === 'Enter') start();
      return;
    }
    if ((phase === 'paused' || phase === 'rest') && (i.key === ' ' || i.key === 'Enter'))
      return resume();
    if (phase !== 'run') return;
    if (i.key === 'Escape') return pause('paused');
    if (i.key.length !== 1 && i.key !== 'Backspace') return;
    const t = performance.now();
    const res = session.press(i.key, t);
    if (res.type === 'backspaceHint') return showToast('不用删，直接按对的键就行 👍');
    if (res.type === 'ignored') return;
    v++;
    now = t;
    if (scored) feedback.update(res);
    sayWrong = res.type === 'wrong';
    if (res.type === 'wrong') {
      if (res.firstMiss) missed.add(res.index);
      errN++;
      flash = { code: i.code, ok: false, n: errN };
      beep('bad');
      return;
    }
    // 引擎只会在词尾开箱，界面也只在确有新增时更新。
    if (session.earnedBountyStarts.size > earned.size)
      for (const start of session.earnedBountyStarts) earned.add(start);
    flash = {
      code: i.code,
      ok: true,
      n: res.index,
      spark: res.charScore > 0 && res.combo >= SPARK,
    };
    beep('ok', res.charScore > 0 ? res.combo : 0);
    feedback.checkShadow(session, t);
    if (text[res.index] === ' ') {
      home = true;
      setTimeout(() => (home = false), 450);
    }
    if (res.done) return void finish();
    if (app.practiceMs + session.activeMs(t) >= REST_AFTER_MS) {
      app.practiceMs = -session.activeMs(t);
      pause('rest');
    }
  }

  onMount(() => {
    // 要打大写的课里，Caps Lock 开着不暂停
    const detach = attachKeyboard(onInput, {
      capsMatters: !/[A-Z]/.test(text),
      onPhysicalKey: (code) => {
        if (feedback.animated && (phase === 'run' || (phase === 'ready' && code === 'Space')))
          handGuide?.press(code);
      },
      onPhysicalKeyUp: (code) => handGuide?.release(code),
    });
    // 任何按键（包括输入法、长按重复）都立刻打断演示。
    const onAnyKey = () => {
      lastKeyAt = performance.now();
      handGuide?.cancelDemo();
    };
    window.addEventListener('keydown', onAnyKey, true);
    const tick = setInterval(() => (now = performance.now()), 200);
    const onHide = () => void flush();
    window.addEventListener('pagehide', onHide);
    return () => {
      detach();
      clearInterval(tick);
      window.removeEventListener('pagehide', onHide);
      window.removeEventListener('keydown', onAnyKey, true);
    };
  });

  async function back() {
    if (phase === 'done' || leaving) return;
    leaveAfterSave = true;
    leaving = true;
    if (await flush()) app.route = { name: 'map' };
    leaving = false;
  }

  async function retrySave() {
    saveError = '';
    if (session.done) await finish();
    else if (leaveAfterSave) await back();
    else await flush();
  }

  const imeTip = isIpad
    ? '按一下键盘上的 <span class="kbd">🌐</span> 地球键<br>切回英文，再继续打字'
    : isMac
      ? '按一下 <span class="kbd">Caps Lock</span> 或 <span class="kbd">⌃ 空格</span><br>切回英文，再继续打字'
      : '按一下 <span class="kbd">Shift</span> 切回英文，<br>再继续打字';
</script>

<section
  class="screen on"
  id="practice"
  bind:this={screen}
  tabindex="-1"
  inert={['ready', 'paused', 'rest', 'ime', 'caps'].includes(phase)}
>
  <StatsBar
    title={coralQuestion ? `${title} · 第 ${coralQuestion}/${CORAL_QUESTIONS} 题` : title}
    progress={cursor / text.length}
    {accuracy}
    seconds={Math.floor(elapsed / 1000)}
    {score}
    {shadow}
    animated={feedback.animated}
    sound={app.profile?.settings.sound ?? true}
    onBack={back}
    focusPractice={() => screen?.focus({ preventScroll: true })}
    onSound={() => app.setSoundOn(!app.profile?.settings.sound)}
  />
  <div class="stage">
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
    </div>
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
      errN={feedback.animated ? currentErrors : 0}
    />
  </div>
  <div class="kb-wrap">
    {#if demoing}<div class="cap demo-tag">看小手示范 👀</div>{/if}
    <Keyboard
      {platform}
      target={highlight || demoing ? target?.code : undefined}
      shift={highlight || demoing ? target?.shift : undefined}
      {flash}
      animated={feedback.animated}
      frenzy={feedback.combo >= FRENZY}
    >
      {#snippet hands()}
        <Hands
          bind:this={handGuide}
          bind:demoing
          targets={handTargets}
          opacity={settings?.handOpacity ?? HAND_OPACITY}
          finger={highlight ? finger : undefined}
          soft={!highlight && level === 'medium' ? finger : undefined}
          {home}
        />
      {/snippet}
    </Keyboard>
  </div>
</section>

{#if phase === 'ready'}
  <div class="veil on">
    <button class="cap sheet" onclick={start} use:focusControl>
      {#if phase === 'ready' && previous && !previous.complete}<div>
          上次练了一部分，这次从头开始。
        </div>{/if}
      <div class="h2">{isPostureOnly ? '先学坐姿和手型' : '准备好了吗？'}</div>
      <div class="steps">
        <div class="cap"><span class="n">1</span>坐直，<br />眼睛看屏幕</div>
        <div class="cap">
          <span class="n">2</span>食指摸到<br /><span class="kbd">F</span><span class="kbd">
            J
          </span>上的小凸点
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
      <div class="big">
        放好了，就用大拇指按 <span class="kbd" style="padding:2px 40px">空格</span>
      </div>
    </button>
  </div>
{:else if phase === 'paused' || phase === 'rest'}
  <div class="veil on">
    <button class="cap sheet" onclick={resume} use:focusControl>
      <div class="h2">{phase === 'rest' ? '休息一下，转转手腕' : '休息一下 ☕'}</div>
      <div class="big">点这里或按空格继续</div>
    </button>
  </div>
{:else if phase === 'ime' || phase === 'caps'}
  <div class="veil on">
    <div class="cap sheet">
      <div class="h2">{phase === 'ime' ? '键盘变成中文啦' : '大写锁定开着'}</div>
      <div class="big">
        {#if phase === 'caps' && !isMac}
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

{#if finishing || leaving || saveError}
  <div class="veil on">
    <div class="cap sheet" role="status">
      <div class="big">
        {saveError || (leaveAfterSave ? '保存完成后将返回地图…' : '正在保存到本机…')}
      </div>
      {#if finishing && !leaveAfterSave}<button
          class="cap btn"
          onclick={() => (leaveAfterSave = true)}
        >
          保存后回地图
        </button>{/if}
      {#if saveError}<button class="cap btn primary" onclick={retrySave} use:focusControl>
          重新保存
        </button>{/if}
    </div>
  </div>
{/if}

<style>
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
</style>
