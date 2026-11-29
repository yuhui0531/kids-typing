<!-- 练习页（课程和加练共用）。布局见 design.md 3.6。 -->
<script lang="ts">
  import { onMount } from 'svelte';
  import { prefersReducedMotion } from 'svelte/motion';
  import { SvelteSet } from 'svelte/reactivity';
  import { fingerFor, keyFor, type Finger } from '../../engine/fingers';
  import { hintLevel, MASTERY, shouldHighlight } from '../../engine/mastery';
  import { Session } from '../../engine/session';
  import { attachKeyboard, type KeyInput } from '../../input/keyboard';
  import { beep, unlockAudio } from '../../audio/sound';
  import { LESSONS } from '../../content/lessons';
  import { app, isMac, REST_AFTER_MS, type Route } from '../state.svelte';
  import Keyboard from '../components/Keyboard.svelte';
  import Hands, { HAND_OPACITY } from '../components/Hands.svelte';
  import { DEMO_DELAY_MS, DEMO_REPEAT_MS } from '../../engine/fingerReach';
  import TextLine from '../components/TextLine.svelte';
  import StatsBar from '../components/StatsBar.svelte';
  import Mascot from '../components/Mascot.svelte';

  let { route }: { route: Extract<Route, { name: 'lesson' } | { name: 'drill' }> } = $props();

  // 路由变化时整个页面会重建（App 里按 key 渲染），这里读一次即可
  // svelte-ignore state_referenced_locally
  const r = route;
  const lesson = r.name === 'lesson' ? LESSONS.find((l) => l.id === r.lessonId)! : undefined;
  // U8 起每次随机出题
  const text = r.name === 'drill' ? r.text : (lesson!.gen?.().text ?? lesson!.text) || ' ';
  const title =
    r.name === 'drill'
      ? `加练 · ${r.weak.map((k) => k.toUpperCase()).join(' ')}`
      : `${lesson!.id}  ${lesson!.title}`;
  const isQuiz = lesson?.kind === 'quiz';
  const isPostureOnly = lesson?.id === '0-1';
  const platform = isMac ? 'mac' : 'win';
  const isIpad = /iPad/.test(navigator.userAgent) || (isMac && navigator.maxTouchPoints > 1);

  const session = new Session(text);
  const startedAt = Date.now();
  let sessionId: number | undefined;
  let flushed = 0;
  let saving: Promise<unknown> = Promise.resolve();

  type Phase = 'ready' | 'run' | 'paused' | 'rest' | 'ime' | 'caps' | 'done';
  let phase = $state<Phase>('ready');
  let v = $state(0); // session 变化计数，驱动重绘
  let now = $state(performance.now());
  const missed = new SvelteSet<number>();
  let errN = $state(0);
  let flash = $state<{ code: string; ok: boolean; n: number }>();
  let handGuide: ReturnType<typeof Hands> | undefined;
  let demoing = $state(false);
  /** 最近一次真实按键（含被忽略的键），演示只在孩子停下来时播放 */
  let lastKeyAt = $state(performance.now());
  let cheer = $state(0);
  let comboPop = $state(0);
  let home = $state(false);
  let toast = $state('');
  let sayWrong = $state(false);

  /** session 不是响应式对象：读 v 让派生值在每次按键后重算 */
  const after = <T,>(_: number, x: T) => x;
  const cursor = $derived(after(v, session.cursor));
  const expected = $derived(after(v, session.expected));
  const combo = $derived(after(v, session.combo));
  const target = $derived(expected === undefined ? undefined : keyFor(expected));
  const finger = $derived<Finger | undefined>(target ? fingerFor(target.code) : undefined);
  const level = $derived.by(() => {
    if (!expected || lesson?.kind === 'guide' || app.profile?.settings.alwaysHint) return 'strong';
    const l = hintLevel(app.keyStats[expected]);
    return isQuiz && l === 'strong' ? 'medium' : l; // 小考提示较弱
  });
  const highlight = $derived(
    after(v, shouldHighlight(level, session.waitingMs(now), session.wrongsOnCurrent)),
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
  const demoOn = $derived((settings?.handDemo ?? true) && !prefersReducedMotion.current);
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
  const accuracy = $derived(cursor === 0 ? null : (cursor - missed.size) / cursor);
  const seconds = $derived(after(v, Math.floor(session.activeMs(now) / 1000)));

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
  const fingerLabel = (f: Finger) =>
    f.kind === 'thumb' ? '大拇指' : `${f.hand === 'L' ? '左手' : '右手'}${FINGER_NAME[f.kind]}`;

  function showToast(t: string) {
    toast = t;
    setTimeout(() => toast === t && (toast = ''), 1800);
  }

  function flush() {
    if (session.observations.length === 0 && session.cursor === 0) return saving;
    const newObs = session.observations.slice(flushed);
    flushed = session.observations.length;
    const summary = session.summary(performance.now());
    saving = saving
      .then(() =>
        app.save({
          sessionId,
          kind: r.name === 'drill' ? 'drill' : 'lesson',
          refId: r.name === 'drill' ? (r.rescueFor ?? 'daily') : r.lessonId,
          startedAt,
          summary,
          newObs,
        }),
      )
      .then((id) => (sessionId = id as number | undefined))
      .catch(() => {});
    return saving;
  }

  function pause(to: Phase) {
    if (phase !== 'run' && phase !== 'ready') return;
    session.pause(performance.now());
    handGuide?.releaseAll();
    phase = to;
    if (to === 'paused' || to === 'rest') void flush();
  }

  function resume() {
    unlockAudio();
    session.resume(performance.now());
    phase = session.cursor === 0 && !startedTyping ? 'ready' : 'run';
    v++;
  }

  let startedTyping = false;

  async function finish() {
    phase = 'done';
    const lastStroke = handGuide?.whenHome();
    const t = performance.now();
    const summary = session.summary(t);
    const newObs = session.observations.slice(flushed);
    flushed = session.observations.length;
    await saving;
    const base = { sessionId, startedAt, newObs };
    app.practiceMs += summary.activeMs;
    const result =
      r.name === 'drill'
        ? await app.finishDrill(r, summary, base)
        : await app.finishLesson(lesson!, summary, base);
    await lastStroke;
    if (app.route !== r) return;
    if (lesson?.kind === 'guide') {
      const next = LESSONS[LESSONS.indexOf(lesson) + 1];
      app.route = next?.kind === 'guide' ? { name: 'lesson', lessonId: next.id } : { name: 'map' };
    } else app.route = { name: 'result', result };
  }

  function onInput(i: KeyInput) {
    if (phase === 'done') return;
    if (i.type === 'pause') return pause('paused');
    if (i.type === 'ime') return pause('ime');
    if (i.type === 'caps') return pause('caps');
    if (i.type === 'layout') return showToast('键盘布局可能不是美式的，请家长看看');
    // 输入法 / 大写提示后，第一次正常按键说明已经切好了：关提示，这一下不算
    if (phase === 'ime' || phase === 'caps') return resume();
    if (phase === 'ready') {
      if (i.key !== ' ') return;
      unlockAudio();
      phase = 'run';
      if (isPostureOnly) {
        session.press(' ', performance.now());
        void finish();
      }
      return;
    }
    if (phase !== 'run') return;
    const t = performance.now();
    const res = session.press(i.key, t);
    startedTyping = true;
    if (res.type === 'backspaceHint') return showToast('不用删，直接按对的键就行 👍');
    if (res.type === 'ignored') return;
    v++;
    sayWrong = res.type === 'wrong';
    if (res.type === 'wrong') {
      if (res.firstMiss) missed.add(res.index);
      errN++;
      flash = { code: i.code, ok: false, n: errN };
      beep('bad');
      return;
    }
    flash = { code: i.code, ok: true, n: res.index };
    beep('ok');
    if (text[res.index] === ' ') {
      home = true;
      setTimeout(() => (home = false), 450);
    }
    if (res.combo % 10 === 0) {
      cheer++;
      comboPop++;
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
        if (phase === 'run' || (phase === 'ready' && code === 'Space')) handGuide?.press(code);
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
    if (phase !== 'done') await flush();
    app.route = { name: 'map' };
  }

  const imeTip = isIpad
    ? '按一下键盘上的 <span class="kbd">🌐</span> 地球键<br>切回英文，再继续打字'
    : isMac
      ? '按一下 <span class="kbd">Caps Lock</span> 或 <span class="kbd">⌃ 空格</span><br>切回英文，再继续打字'
      : '按一下 <span class="kbd">Shift</span> 切回英文，<br>再继续打字';
</script>

<section class="screen on" id="practice">
  <StatsBar
    {title}
    progress={cursor / text.length}
    {accuracy}
    {seconds}
    sound={app.profile?.settings.sound ?? true}
    onBack={back}
    onSound={() => app.setSoundOn(!app.profile?.settings.sound)}
  />
  <div class="stage">
    <Mascot {cheer} size={88} />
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
  <div class="textarea">
    <TextLine {text} {cursor} {missed} {errN} />
    {#key comboPop}
      <div class="combo" class:pop={comboPop > 0}>{combo >= 5 ? `连对 ${combo} ！` : ''}</div>
    {/key}
  </div>
  <div class="kb-wrap">
    {#if demoing}<div class="cap demo-tag">看小手示范 👀</div>{/if}
    <Keyboard
      {platform}
      target={highlight || demoing ? target?.code : undefined}
      shift={highlight || demoing ? target?.shift : undefined}
      {flash}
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
    <div class="cap sheet">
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
      <div class="big">
        放好了，就用大拇指按 <span class="kbd" style="padding:2px 40px">空格</span>
      </div>
    </div>
  </div>
{:else if phase === 'paused' || phase === 'rest'}
  <div class="veil on">
    <button class="cap sheet" onclick={resume}>
      <div class="h2">{phase === 'rest' ? '休息一下，转转手腕' : '休息一下 ☕'}</div>
      <div class="big">点这里继续</div>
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
      <button class="cap btn primary" onclick={resume}>我切好了</button>
    </div>
  </div>
{/if}
{#if toast}<div class="cap toast on">{toast}</div>{/if}
