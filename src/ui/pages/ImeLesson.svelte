<!-- 中文课用输入法打汉字，按上屏的字逐字比对，按错就停，选对才前进。by AI.Coding -->
<script lang="ts">
  import { onWindowInactive } from '../../desktop';
  import { onDestroy, onMount, tick } from 'svelte';
  import { SvelteSet } from 'svelte/reactivity';
  import { ActiveSample } from '../../engine/rest';
  import { Session } from '../../engine/session';
  import { CORAL_QUESTIONS } from '../../engine/coral';
  import { focusControl } from '../../input/keyboard';
  import {
    ImeField,
    imeLessonCommand,
    imeWordHint,
    preventTextTransfer,
  } from '../../input/ime-field';
  import { beep, playSwitch, unlockAudio } from '../../audio/sound';
  import { keyboardSound } from '../../engine/keyboard-sounds';
  import type { Lesson } from '../../content/lessons';
  import { app, drillRef, type DrillRoute } from '../state.svelte';
  import StatsBar from '../components/StatsBar.svelte';
  import PracticeSeascape from '../components/PracticeSeascape.svelte';
  import Mascot from '../components/Mascot.svelte';
  import ComboEffects from '../components/ComboEffects.svelte';
  import RestartDialog from '../components/RestartDialog.svelte';
  import { canOpenRestart, hasImeLessonAction } from '../../engine/restart';
  import { STAR_TRAIL, PracticeFeedback, practiceShadowMs } from '../practice-feedback.svelte';

  let { lesson, drill }: { lesson: Lesson; drill?: DrillRoute } = $props();

  // svelte-ignore state_referenced_locally
  const L = lesson;
  // svelte-ignore state_referenced_locally
  const rescue = drill;
  const review = !!rescue?.reviewFor;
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

  /** 实体输入键播所选音色，汉字是否上屏仍由输入法和原有校验决定。 */
  function typingSound(event: KeyboardEvent) {
    const profile = app.profile;
    if (
      !profile?.settings.sound ||
      phase !== 'run' ||
      app.rest ||
      leaving ||
      saveError ||
      restartOpen ||
      event.repeat ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      !/^(Key[A-Z]|Digit[0-9]|Space|Comma|Period|Slash|Backspace)$/.test(event.code)
    )
      return;
    playSwitch(
      keyboardSound(profile.settings.wear?.sound, profile.islandStyle?.sound).tone,
      event.code,
    );
  }

  /** 短练照常逐字校验，但不产生本局分数。 */
  function createSession() {
    const ime = words.map((word) => word.hanzi.length);
    return new Session(text, { unit: L.unit, ime, scored: !review });
  }
  let session = createSession();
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
  let showPreviousNote = $state(Boolean(!review && previous && !previous.complete));
  let run = app.newRun();
  let finishing = $state(false);
  let saveError = $state('');
  let leaving = $state(false);
  let leaveAfterSave = $state(false);
  let restartOpen = $state(false);
  let restartFromPause = $state(false);
  let restartError = $state('');
  let restartEpoch = 0;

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
  // 上屏可能跨词，取最新光标定位，不把已经写对的字再次列入提示。
  const offset = $derived(cursor - starts[curWord]!);
  const hint = $derived(imeWordHint(words[curWord], offset));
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
    const myEpoch = restartEpoch;
    const currentRun = run;
    try {
      const summary = session.summary(performance.now());
      if (rescue) await app.saveDrill(rescue, summary, currentRun);
      else await app.save(currentRun, 'lesson', refId, summary, undefined, false);
      return restartEpoch === myEpoch;
    } catch {
      if (restartEpoch !== myEpoch) return true;
      saveError = '练习进度还没有保存，请再试一次。';
      return false;
    }
  }

  async function start() {
    if (app.rest || restartOpen) return;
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

  function resetImeState() {
    imeField.clear(box);
    active.sample(performance.now(), false);
    run = app.newRun();
    session = createSession();
    missed.clear();
    feedback.reset();
    tip = '';
    showPreviousNote = false;
    now = performance.now();
    v++;
    phase = 'ready';
  }

  function requestRestart(source: 'bar' | 'pause') {
    if (
      !canOpenRestart({
        rest: app.rest,
        phase,
        finishing,
        leaving,
        composing: imeField.composing,
      }) ||
      restartOpen ||
      saveError
    )
      return;
    if (
      !hasImeLessonAction({
        cursor: session.cursor,
        wrongsOnCurrent: session.wrongsOnCurrent,
        missedCount: missed.size,
      })
    ) {
      resetImeState();
      return;
    }
    if (phase === 'run') pause(false);
    restartFromPause = source === 'pause';
    restartError = '';
    restartOpen = true;
  }

  function cancelRestart() {
    restartOpen = false;
    restartError = '';
    if (!restartFromPause) void start();
  }

  /** 错词短练没有待清理的练习记录。 */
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
    resetImeState();
  }

  async function finish() {
    if (finishing) return;
    const myEpoch = restartEpoch;
    const currentRun = run;
    finishing = true;
    phase = 'done';
    saveError = '';
    const summary = session.summary(performance.now());
    try {
      const route = app.route;
      const result = rescue
        ? await app.finishDrill(rescue, summary, currentRun)
        : await app.finishLesson(L, summary, currentRun, words);
      if (restartEpoch !== myEpoch) return;
      result.inputMode = 'ime';
      if (result.needRescue)
        result.retryWords = words.filter((word, i) =>
          [...missed].some((k) => k >= starts[i]! && k < starts[i]! + word.hanzi.length),
        );
      if (app.route === route)
        app.route = leaveAfterSave ? { name: 'map' } : { name: 'result', result };
    } catch {
      if (restartEpoch !== myEpoch) return;
      saveError = '成绩还没有保存，请再试一次。';
    } finally {
      if (restartEpoch === myEpoch) finishing = false;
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
        tip = hint?.correction ?? '这个字不对，再选一次';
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
    // 刚在中文课选择了错词短练，自动聚焦输入框。
    if (review) void start();
    const tick = setInterval(() => {
      now = performance.now();
      app.activeTick(active.sample(now, phase === 'run' && document.visibilityState === 'visible'));
    }, 200);
    /** 候选窗优先处理 Esc。按钮保留原生空格和回车激活。 */
    const onKey = (e: KeyboardEvent) => {
      if (app.rest || leaving || saveError || restartOpen) return;
      const command = imeLessonCommand(e, phase, imeField.composing);
      if (!command || (command === 'start' && e.target instanceof HTMLButtonElement)) return;
      e.preventDefault();
      if (command === 'back') void back();
      else if (command === 'pause') pause();
      else void start();
    };
    const onBlur = () => pause();
    const onVis = () => document.visibilityState === 'hidden' && pause();
    const onHide = () => void save();
    window.addEventListener('keydown', onKey);
    const detachInactive = onWindowInactive(onBlur);
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pagehide', onHide);
    return () => {
      clearInterval(tick);
      window.removeEventListener('keydown', onKey);
      detachInactive();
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
  inert={phase === 'ready' || phase === 'paused' || restartOpen}
>
  <StatsBar
    title={rescue?.coralFor
      ? `修补珊瑚 · 第 ${curWord + 1}/${CORAL_QUESTIONS} 题`
      : rescue
        ? review
          ? '错词短练 · 不计分'
          : '中文加练 · 练习刚才的错字词'
        : `${L.id}  ${L.title}`}
    progress={cursor / text.length}
    {accuracy}
    seconds={Math.floor(elapsed / 1000)}
    {score}
    {shadow}
    animated={feedback.animated}
    sound={app.profile?.settings.sound ?? true}
    onBack={back}
    onPause={phase === 'run' ? () => pause(true) : undefined}
    onRestart={() => requestRestart('bar')}
    pauseDisabled={phase !== 'run' || !!app.rest}
    restartDisabled={!!app.rest || finishing || leaving || !!saveError}
    focusPractice={() => box?.focus({ preventScroll: true })}
    onSound={() => app.setSoundOn(!app.profile?.settings.sound)}
  />
  <div class="stage">
    <PracticeSeascape />
    <Mascot
      wave={feedback.wave}
      starry={feedback.combo >= STAR_TRAIL}
      animated={feedback.animated}
      size={88}
    />
    <div class="bubble" id="ime-feedback" role="status">
      {#if tip}
        {tip}
      {:else if hint?.pinyin && !offset}
        打 <b>{hint.pinyin}</b>，按空格选字
      {:else if hint?.pinyin}
        接着打 {hint.remaining} · <b>{hint.pinyin}</b>
      {:else if hint && PUNCT_KEY[hint.next]}
        按 <b>{PUNCT_KEY[hint.next]}</b> 打出「{hint.next}」
      {:else if hint}
        接着打「{hint.next}」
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
              <b
                class:current={k === cursor}
                class:ok={k < cursor && !missed.has(k)}
                class:miss={k < cursor && missed.has(k)}
              >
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
      onkeydown={typingSound}
      oncompositionstart={() => (imeField.composing = true)}
      oncompositionend={() => {
        if (imeField.composing) take(false);
      }}
      oninput={(e) => take('isComposing' in e ? e.isComposing === true : imeField.composing)}
    />
    <div class="ime-hint muted">
      用中文输入法打拼音，按 <kbd class="kbd">空格</kbd> 或数字键选字。{hasPhrases && !offset
        ? '整个词一起打也可以。'
        : ''}
    </div>
  </div>
</section>

{#if phase === 'ready' && !restartOpen}
  <div class="veil on">
    <div class="ime-ready">
      <button class="cap sheet" onclick={start} use:focusControl>
        {#if showPreviousNote}<div>上次练了一部分，这次从头开始。</div>{/if}
        <div class="h2">用输入法打汉字</div>
        <div class="big">
          先打开<b>中文输入法</b>，<br />准备好了按 <kbd class="kbd">回车</kbd>，或点这里
        </div>
      </button>
      <button class="cap btn small" aria-keyshortcuts="Escape" onclick={back}>
        回地图 <kbd class="shortcut" aria-hidden="true">Esc</kbd>
      </button>
    </div>
  </div>
{:else if phase === 'paused' && !restartOpen}
  <div class="veil on">
    <div
      class="cap sheet pause-sheet"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ime-pause-title"
    >
      <div class="h2" id="ime-pause-title">休息一下 ☕</div>
      <div class="big">先歇一会儿，随时可以接着练</div>
      {#if cursor > 0}<p class="muted">回地图后，下次会从头开始。</p>{/if}
      <div class="pause-actions">
        <button type="button" class="cap btn primary" onclick={start} use:focusControl>
          继续练习
        </button>
        <button type="button" class="cap btn" onclick={() => requestRestart('pause')}>
          这局重来
        </button>
        <button type="button" class="cap btn" onclick={back}>回地图</button>
      </div>
    </div>
  </div>
{/if}

{#if saveError || (!review && (finishing || leaving))}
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
  .ime-ready {
    display: grid;
    gap: 18px;
    justify-items: center;
  }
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
</style>
