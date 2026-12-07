<!-- 中文课：用输入法打汉字。聚焦一个输入框，按上屏的字逐字比对（整词上屏也行）；按错就停，选对才前进 -->
<script lang="ts">
  import { onDestroy, onMount, tick } from 'svelte';
  import { SvelteSet } from 'svelte/reactivity';
  import { ActiveSample } from '../../engine/rest';
  import { Session } from '../../engine/session';
  import { CORAL_QUESTIONS } from '../../engine/coral';
  import { focusControl } from '../../input/keyboard';
  import { ImeField, preventTextTransfer } from '../../input/ime-field';
  import { beep, unlockAudio } from '../../audio/sound';
  import type { Lesson } from '../../content/lessons';
  import { app, drillRef, type DrillRoute } from '../state.svelte';
  import StatsBar from '../components/StatsBar.svelte';
  import Mascot from '../components/Mascot.svelte';
  import ComboEffects from '../components/ComboEffects.svelte';
  import { STAR_TRAIL, PracticeFeedback, practiceShadowMs } from '../practice-feedback.svelte';

  let { lesson, drill }: { lesson: Lesson; drill?: DrillRoute } = $props();

  // svelte-ignore state_referenced_locally
  const L = lesson;
  // svelte-ignore state_referenced_locally
  const rescue = drill;
  // 每次随机出题
  const words = rescue?.ime ?? L.gen?.().ime ?? L.ime!;
  const hasPhrases = words.some((word) => word.hanzi.length > 1);
  const text = words.map((word) => word.hanzi).join('');
  /** 每个词在 text 里的起点 */
  const starts = words.map((_, i) => words.slice(0, i).reduce((n, w) => n + w.hanzi.length, 0));
  const wordBoundaries = new Set(starts);
  /** 英文标点 → 中文标点（输入法在英文标点模式时也算对） */
  const FULL: Record<string, string> = { ',': '，', '.': '。', '?': '？', '!': '！' };
  const PUNCT_KEY: Record<string, string> = { '，': ',', '。': '.', '？': '?', '！': '!' };

  const session = new Session(text, { unit: L.unit, ime: words.map((word) => word.hanzi.length) });
  const refId = rescue ? drillRef(rescue) : L.id;
  const feedback = new PracticeFeedback(practiceShadowMs(rescue ? undefined : L.id));
  onDestroy(() => feedback.dispose());
  const previous = app.sessions
    .filter(
      (entry) =>
        entry.kind === (rescue ? 'drill' : 'lesson') &&
        entry.refId === refId &&
        !!entry.coral === !!rescue?.coralFor,
    )
    .at(-1);
  const run = app.newRun();
  let finishing = $state(false);
  let saveError = $state('');
  let leaving = $state(false);
  let leaveAfterSave = $state(false);

  let phase = $state<'ready' | 'run' | 'paused' | 'done'>('ready');
  let v = $state(0);
  let now = $state(performance.now());
  const missed = new SvelteSet<number>();
  let box = $state<HTMLInputElement>();
  const imeField = new ImeField();
  let tip = $state('');

  const after = <T,>(_: number, x: T) => x;
  const cursor = $derived(after(v, session.cursor));
  const curWord = $derived(starts.findLastIndex((s) => s <= cursor));
  const accuracy = $derived(after(v, session.liveAccuracy));
  const score = $derived(after(v, session.liveScore));
  const elapsed = $derived(after(v, session.activeMs(now)));
  const shadow = $derived(feedback.shadowMs ? Math.min(1, elapsed / feedback.shadowMs) : undefined);

  function followWord(node: HTMLElement, active: boolean) {
    const show = (current: boolean) => {
      if (current) node.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    };
    show(active);
    return { update: show };
  }

  async function save() {
    if (session.done || !session.cursor) return true;
    try {
      const summary = session.summary(performance.now());
      if (rescue) await app.saveDrill(rescue, summary, run);
      else await app.save(run, 'lesson', refId, summary, undefined, false);
      return true;
    } catch {
      saveError = '练习进度还没有保存，请再试一次。';
      return false;
    }
  }

  async function start() {
    if (app.rest) return;
    unlockAudio();
    imeField.clear(box);
    now = performance.now();
    if (phase === 'paused') session.resume(now);
    phase = 'run';
    v++;
    await tick();
    if (phase === 'run') box?.focus();
  }

  function pause(flush = true) {
    if (phase !== 'run') return;
    now = performance.now();
    app.activeTick(active.sample(now, true));
    active.sample(now, false);
    session.pause(now);
    phase = 'paused';
    imeField.clear(box);
    if (flush) void save();
  }

  async function finish() {
    if (finishing) return;
    finishing = true;
    phase = 'done';
    saveError = '';
    const summary = session.summary(performance.now());
    try {
      const route = app.route;
      const result = rescue
        ? await app.finishDrill(rescue, summary, run)
        : await app.finishLesson(L, summary, run, words);
      result.inputMode = 'ime';
      if (result.needRescue)
        result.retryWords = words.filter((word, i) =>
          [...missed].some((k) => k >= starts[i]! && k < starts[i]! + word.hanzi.length),
        );
      if (app.route === route)
        app.route = leaveAfterSave ? { name: 'map' } : { name: 'result', result };
    } catch {
      saveError = '成绩还没有保存，请再试一次。';
    } finally {
      finishing = false;
    }
  }

  /** 处理上屏的文字：逐字比对，遇到错字就停（后面的字丢掉，重新选） */
  function commit(s: string) {
    if (app.rest || phase !== 'run' || leaving || saveError) return;
    // 整批上屏共用时间戳。提示音只播一次，错字优先，否则取最后一个得分词尾。
    const t = performance.now();
    let combo: number | undefined;
    let wrong = false;
    for (const raw of s) {
      if (raw === ' ' || raw === '\n') continue;
      if (/[a-z]/i.test(raw)) {
        tip = '请切换到中文输入法';
        break;
      }
      const res = session.press(FULL[raw] ?? raw, t);
      if (res.type === 'ignored' || res.type === 'backspaceHint') continue;
      v++;
      now = t;
      feedback.update(res);
      if (res.type === 'wrong') {
        if (res.firstMiss) missed.add(res.index);
        wrong = true;
        tip = '这个字不对，再选一次';
        break;
      }
      tip = '';
      combo = res.charScore > 0 ? res.combo : (combo ?? 0);
      if (res.done) break;
    }
    if (wrong) beep('bad');
    else if (combo !== undefined) beep('ok', combo);
    if (combo !== undefined) feedback.checkShadow(session, t);
    if (session.done) void finish();
    else if (wordBoundaries.has(session.cursor))
      app.restAt(() => {
        pause(false);
        return save();
      }, start);
  }

  function take(composing: boolean) {
    const s = imeField.take(box, composing);
    if (s) commit(s);
  }

  const active = new ActiveSample();
  onMount(() => {
    const tick = setInterval(() => {
      now = performance.now();
      app.activeTick(active.sample(now, phase === 'run' && document.visibilityState === 'visible'));
    }, 200);
    const onKey = (e: KeyboardEvent) => {
      if (app.rest || leaving || saveError) return;
      if (
        (phase === 'ready' || phase === 'paused') &&
        (e.key === 'Enter' || e.key === ' ') &&
        !e.isComposing
      ) {
        e.preventDefault();
        start();
      }
    };
    const onBlur = () => pause();
    const onVis = () => document.visibilityState === 'hidden' && pause();
    const onHide = () => void save();
    window.addEventListener('keydown', onKey);
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pagehide', onHide);
    return () => {
      clearInterval(tick);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pagehide', onHide);
    };
  });

  async function back() {
    if (phase === 'done' || leaving) return;
    leaveAfterSave = true;
    leaving = true;
    if (await save()) app.route = { name: 'map' };
    leaving = false;
  }

  async function retrySave() {
    saveError = '';
    if (session.done) await finish();
    else if (leaveAfterSave) await back();
    else await save();
  }
</script>

<section
  class="screen on ime-practice"
  id="practice"
  inert={phase === 'ready' || phase === 'paused'}
>
  <StatsBar
    title={rescue?.coralFor
      ? `修补珊瑚 · 第 ${curWord + 1}/${CORAL_QUESTIONS} 题`
      : rescue
        ? '中文加练 · 练习刚才的错字词'
        : `${L.id}  ${L.title}`}
    progress={cursor / text.length}
    {accuracy}
    seconds={Math.floor(elapsed / 1000)}
    {score}
    {shadow}
    animated={feedback.animated}
    sound={app.profile?.settings.sound ?? true}
    onBack={back}
    focusPractice={() => box?.focus({ preventScroll: true })}
    onSound={() => app.setSoundOn(!app.profile?.settings.sound)}
  />
  <div class="stage">
    <Mascot
      wave={feedback.wave}
      starry={feedback.combo >= STAR_TRAIL}
      animated={feedback.animated}
      size={88}
    />
    <div class="bubble" id="ime-feedback">
      {#if tip}
        {tip}
      {:else if words[curWord]?.pinyin}
        打 <b>{words[curWord]!.pinyin.replaceAll(' ', '')}</b>，按空格选字
      {:else if words[curWord]}
        按 <b>{PUNCT_KEY[words[curWord]!.hanzi]}</b> 打出「{words[curWord]!.hanzi}」
      {:else}
        真棒！
      {/if}
    </div>
  </div>
  <ComboEffects {feedback} />
  <div class="cap ime-stage">
    <div class="ime-ribbon" aria-hidden="true"></div>
    <div class="ime-text">
      {#each words as w, i (i)}
        <span class="w" class:cur={i === curWord} use:followWord={i === curWord}>
          <small>{w.pinyin || ' '}</small>
          <span>
            {#each [...w.hanzi] as c, j (j)}
              {@const k = starts[i]! + j}
              <b class:ok={k < cursor && !missed.has(k)} class:miss={k < cursor && missed.has(k)}>
                {c}
              </b>
            {/each}
          </span>
        </span>
      {/each}
    </div>
    <input
      class="cap ime-box"
      bind:this={box}
      aria-label="输入题目中的汉字"
      aria-invalid={tip ? true : undefined}
      aria-describedby={tip ? 'ime-feedback' : undefined}
      placeholder="在这里打字"
      autocomplete="off"
      autocapitalize="off"
      spellcheck="false"
      onpaste={preventTextTransfer}
      ondrop={preventTextTransfer}
      oncompositionstart={() => (imeField.composing = true)}
      oncompositionend={() => {
        if (imeField.composing) take(false);
      }}
      oninput={(e) => take('isComposing' in e ? e.isComposing === true : imeField.composing)}
    />
    <div class="ime-hint muted">
      用中文输入法打拼音，按 <kbd class="kbd">空格</kbd> 或数字键选字。{hasPhrases
        ? '整个词一起打也可以。'
        : ''}
    </div>
  </div>
</section>

{#if phase === 'ready' || phase === 'paused'}
  <div class="veil on">
    <button class="cap sheet" onclick={start} use:focusControl>
      {#if phase === 'ready' && previous && !previous.complete}<div>
          上次练了一部分，这次从头开始。
        </div>{/if}
      <div class="h2">{phase === 'ready' ? '用输入法打汉字' : '休息一下 ☕'}</div>
      <div class="big">
        {#if phase === 'ready'}
          先打开<b>中文输入法</b>，<br />准备好了按 <kbd class="kbd">回车</kbd>，或点这里
        {:else}
          点这里继续
        {/if}
      </div>
    </button>
  </div>
{/if}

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
  .ime-stage {
    width: min(860px, 100%);
    margin: 4px auto auto;
    padding: 0 24px 20px;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    background: var(--card);
  }
  .ime-ribbon {
    width: calc(100% + 48px);
    height: 10px;
    background: repeating-linear-gradient(
      -45deg,
      #3fbf84 0 14px,
      #fff 14px 22px,
      #ff7b6b 22px 36px,
      #fff 36px 44px
    );
    border-bottom: 2px solid var(--ink);
  }
  .ime-stage .ime-text {
    margin: 6px auto 0;
  }
  .ime-stage .ime-box {
    margin: 4px auto 0;
    box-shadow: 0 4px 0 var(--ink);
  }
  .ime-hint {
    font-size: 14px;
    text-align: center;
  }
  .ime-hint .kbd {
    font-size: 13px;
    padding: 1px 8px;
  }
  .ime-box[aria-invalid='true'] {
    border-color: var(--bad);
    background: color-mix(in srgb, var(--bad) 8%, var(--card));
  }

  @media (min-width: 861px) {
    .stage {
      margin-top: auto;
    }
    .ime-stage {
      margin-top: 8px;
      margin-bottom: auto;
    }
  }
  @media (max-width: 600px) {
    .ime-stage {
      padding: 0 12px 14px;
      gap: 6px;
    }
    .ime-ribbon {
      width: calc(100% + 24px);
      height: 8px;
    }
  }
</style>
