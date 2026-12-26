<!-- 海岛电台故事：频道切换、指令引导与结局结算。by AI.Coding -->
<script lang="ts">
  import { beep } from '../../audio/sound';
  import { app } from '../../ui/state.svelte';
  import type { ActivityViewProps, Json } from '../types';
  import RadioScene from './RadioScene.svelte';
  import {
    STORY_MIN_STEP_GAP_MS,
    STORY_MS,
    STORY_SCRIPTS,
    matchStoryChoice,
    normalizeStoryCommand,
    replayStory,
    restoreStoryPayload,
    type BuiltChoice,
    type ScriptId,
    type StoryPayload,
    type StoryTask,
  } from './logic';

  let { task, elapsedMs, time, paused, checkpoint, update, finish, compose }: ActivityViewProps =
    $props();

  const storyTask = $derived(task as StoryTask);
  const payload = $derived<StoryPayload>(restoreStoryPayload(checkpoint, storyTask.defaultScript));
  const replay = $derived(
    replayStory(storyTask, payload, Math.min(elapsedMs, STORY_MS)) ??
      replayStory(storyTask, { scriptId: storyTask.defaultScript, steps: [] }, 0)!,
  );
  const script = $derived(replay.script);
  const node = $derived(replay.currentNode);
  const stepsCount = $derived(payload.steps.length);
  const lockedChannel = $derived(stepsCount > 0);
  const secondsLeft = $derived(Math.max(0, Math.ceil((STORY_MS - elapsedMs) / 1000)));
  const clockText = $derived(
    `${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, '0')}`,
  );
  const still = $derived(app.profile?.settings.animations === false);

  let inputText = $state('');
  let feedback = $state('');
  let inputEl = $state<HTMLInputElement>();
  let doneButton = $state<HTMLButtonElement>();
  let composing = false;

  // 仅在进入场景、读档、恢复或到达结局时定位。倒计时和输入变化不抢走手动焦点。
  $effect(() => {
    if (!paused) (inputEl ?? doneButton)?.focus();
  });

  /** 输入法确认候选字时保留本幕，交给下一次主动回车提交。 */
  function composition(active: boolean) {
    composing = active;
    compose(active);
  }

  const normalizedInput = $derived(normalizeStoryCommand(inputText));
  const badges = $derived(app.profile?.badges ?? {});

  /** 统计每个剧本已经点亮了多少个结局。 */
  function endingsEarned(scriptId: ScriptId) {
    const def = STORY_SCRIPTS.find((s) => s.id === scriptId);
    if (!def) return { got: 0, total: 0 };
    const ids = Object.values(def.nodes)
      .map((n) => n.ending?.id)
      .filter((id): id is string => Boolean(id));
    return {
      got: ids.filter((id) => Object.hasOwn(badges, `story:${id}`)).length,
      total: ids.length,
    };
  }

  /** 判断当前输入是否是某条候选指令的前缀，用于实时高亮防卡住。 */
  function prefixLength(target: string): number {
    if (!normalizedInput) return 0;
    const normTarget = normalizeStoryCommand(target);
    return normTarget.startsWith(normalizedInput) ? normalizedInput.length : 0;
  }

  /** 切换后立即可以输入新指令，不留在调频按钮上。 */
  function switchChannel(scriptId: ScriptId) {
    if (paused || composing) return;
    inputEl?.focus();
    if (lockedChannel || scriptId === payload.scriptId) return;
    inputText = '';
    feedback = `已调频到 ${storyTask.scripts[scriptId].freq} · ${storyTask.scripts[scriptId].title}`;
    beep('ok');
    update({ scriptId, steps: [] } as unknown as Json, true);
  }

  function pickHint(choice: BuiltChoice) {
    if (paused || node.ending) return;
    feedback = `试试打出「${choice.en}」或「${choice.zh}」再按回车！`;
    inputEl?.focus();
  }

  /** 鼠标提交后与键盘提交一样，下一步仍在输入框作答。 */
  function submitCommand(event?: SubmitEvent) {
    event?.preventDefault();
    if (paused || composing || node.ending || elapsedMs >= STORY_MS) return;
    inputEl?.focus();
    const choice = matchStoryChoice(node, inputText);
    if (!choice) {
      feedback = '没听清，请照着指令卡打出英文或中文，再按回车。';
      inputEl?.select();
      beep('bad');
      return;
    }
    const lastAt = payload.steps.at(-1)?.[0] ?? -STORY_MIN_STEP_GAP_MS;
    const at = time();
    if (at < lastAt + STORY_MIN_STEP_GAP_MS) {
      feedback = '慢慢来，再按一次回车出发！';
      return;
    }
    const clean = normalizeStoryCommand(inputText);
    const nextPayload: StoryPayload = {
      scriptId: payload.scriptId,
      steps: [...payload.steps, [at, clean]],
    };
    const nextState = replayStory(storyTask, nextPayload, at);
    if (!nextState) {
      feedback = '指令还没送出去，再试一次吧。';
      beep('bad');
      return;
    }
    inputText = '';
    feedback = nextState.ended
      ? `到达结局「${nextState.currentNode.ending?.title}」！`
      : `已执行「${choice.label}」，进入新场景！`;
    beep(nextState.ended ? 'pop' : 'ok');
    update(nextPayload as unknown as Json, true);
  }

  function finishStory() {
    if (paused) return;
    beep('pop');
    finish(payload as unknown as Json);
  }

  $effect(() => {
    if (elapsedMs >= STORY_MS && !paused) finish(payload as unknown as Json);
  });
</script>

<div class="cap st-shell" class:still>
  <header class="st-hud">
    <div class="st-chips" aria-label="电台节目进度与得分">
      <span class="st-chip" class:low={secondsLeft <= 20}>
        <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
          <circle cx="10" cy="11" r="7" fill="var(--act-tint)" stroke="#2a2838" stroke-width="2" />
          <path
            d="M10 7v4l2.5 1.8M8 2h4"
            fill="none"
            stroke="#2a2838"
            stroke-width="2"
            stroke-linecap="round"
          />
        </svg>
        剩余 <b class="st-num">{clockText}</b>
      </span>
      <span class="st-chip st-chip-act">
        第 <b class="st-num">{stepsCount + 1}</b> 幕
      </span>
      <span class="st-chip st-chip-score">
        <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
          <path
            d="m10 2 2.4 5 5.4.8-4 3.8 1 5.4-4.8-2.6L5.2 17l1-5.4-4-3.8 5.4-.8Z"
            fill="var(--ring)"
            stroke="#2a2838"
            stroke-width="2"
            stroke-linejoin="round"
          />
        </svg>
        <b class="st-num">{replay.score}</b> 分
      </span>
    </div>

    <nav class="st-channel-bar" aria-label="海岛电台频道">
      {#each STORY_SCRIPTS as item (item.id)}
        {@const prog = endingsEarned(item.id)}
        {@const active = payload.scriptId === item.id}
        <button
          type="button"
          class="cap st-channel-btn"
          class:active
          disabled={lockedChannel && !active}
          aria-pressed={active}
          onclick={() => switchChannel(item.id)}
        >
          <span class="st-ch-top">
            <span class="st-freq">{item.freq}</span>
            <span class="st-ch-led" aria-hidden="true"></span>
          </span>
          <strong>{item.title}</strong>
          <small>结局 <b class="st-num-sm">{prog.got}/{prog.total}</b></small>
        </button>
      {/each}
    </nav>
  </header>

  <section class="cap st-stage-card" aria-label={`当前场景：${node.title}`}>
    <div class="st-visual">
      <RadioScene
        mood={node.mood}
        scriptId={script.id}
        sceneId={node.id}
        freq={script.freq}
        sceneTitle={node.title}
        color={script.color}
        {still}
      />

      <div class="st-broadcast-note">
        <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" class="st-wave-ico">
          <circle cx="10" cy="11" r="2.2" fill="var(--act-deep)" />
          <path
            d="M6.5 14.5a5 5 0 0 1 0-7M13.5 7.5a5 5 0 0 1 0 7M4 17a8.5 8.5 0 0 1 0-12M16 5a8.5 8.5 0 0 1 0 12"
            fill="none"
            stroke="var(--act-deep)"
            stroke-width="2"
            stroke-linecap="round"
          />
        </svg>
        <span><b>今日播报：</b>{script.event.broadcast}</span>
      </div>
    </div>

    <div class="st-scene-copy">
      <h2 class="st-scene-title">{node.title}</h2>
      <p class="st-scene-text">{node.text}</p>
    </div>

    <div class="st-console">
      {#if node.ending}
        <div class="cap st-ending-box">
          <span class="st-ending-tag">解锁电台结局收藏</span>
          <h3>{node.ending.badgeTitle}</h3>
          <p>{node.ending.epilogue}</p>
          <button
            bind:this={doneButton}
            type="button"
            class="cap btn primary st-primary-btn"
            onclick={finishStory}
          >
            结束广播并结算成绩
          </button>
        </div>
      {:else if elapsedMs >= STORY_MS}
        <div class="cap st-ending-box">
          <h3>广播时间到啦！</h3>
          <p>这一局走了 {stepsCount} 步，下次打得再快一点就能解锁结局啦。</p>
        </div>
      {:else}
        <div class="st-choices-wrap" aria-label="候选行动提示">
          <div class="st-choices-head" id="story-instructions">
            任选一张指令卡，打出英文或中文，按回车发送
          </div>
          <div class="st-choices-grid">
            {#each node.choices as choice, ci (choice.to + choice.en)}
              {@const enHit = prefixLength(choice.en)}
              {@const zhHit = prefixLength(choice.zh)}
              {@const matching = enHit > 0 || zhHit > 0}
              <button
                type="button"
                class="cap st-program-card"
                class:matching
                onclick={() => pickHint(choice)}
              >
                <span class="st-prog-head" aria-hidden="true">
                  <span class="st-prog-slot">节目 {String.fromCharCode(65 + ci)}</span>
                  {#if matching}
                    <span class="st-prog-match">信号匹配中</span>
                  {:else}
                    <svg viewBox="0 0 24 14" width="22" height="13">
                      <path
                        d="M2 10V6m4 6V3m4 9V5m4 5V2m4 8V6m4 4V4"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="2.2"
                        stroke-linecap="round"
                      />
                    </svg>
                  {/if}
                </span>

                <span class="st-prog-body">
                  <strong class="st-choice-label">{choice.label}</strong>
                  <span class="st-cmd-pair">
                    <code class="st-cmd-en">
                      {#if enHit > 0}
                        <mark>{choice.en.slice(0, enHit)}</mark>{choice.en.slice(enHit)}
                      {:else}
                        {choice.en}
                      {/if}
                    </code>
                    <span class="st-cmd-sep">或</span>
                    <span class="st-cmd-zh">
                      {#if zhHit > 0}
                        <mark>{choice.zh.slice(0, zhHit)}</mark>{choice.zh.slice(zhHit)}
                      {:else}
                        {choice.zh}
                      {/if}
                    </span>
                  </span>
                </span>
              </button>
            {/each}
          </div>
        </div>

        <form class="st-cmd-form" onsubmit={submitCommand}>
          <label for="story-cmd-input" class="st-sr-only">输入你的行动指令</label>
          <input
            id="story-cmd-input"
            aria-describedby="story-instructions"
            bind:this={inputEl}
            oncompositionstart={() => composition(true)}
            oncompositionend={() => composition(false)}
            onblur={() => composition(false)}
            type="text"
            autocomplete="off"
            autocapitalize="off"
            spellcheck="false"
            placeholder={`输入指令，如 ${node.choices[0]?.en ?? ''} 或 ${node.choices[0]?.zh ?? ''}`}
            bind:value={inputText}
          />
          <button type="submit" class="cap btn primary st-primary-btn">发送指令</button>
        </form>
      {/if}

      {#if feedback}
        <p class="st-feedback" role="status" aria-live="polite">{feedback}</p>
      {:else}
        <p class="st-feedback st-feedback-empty" role="status" aria-live="polite"></p>
      {/if}
    </div>
  </section>
</div>

<style>
  .st-shell {
    width: min(1200px, 100%);
    padding: 14px 16px 16px;
    border-radius: 26px;
    display: grid;
    gap: 14px;
    text-align: left;
    background: linear-gradient(
      180deg,
      color-mix(in srgb, var(--act-tint, #ffd8e5) 68%, #fff) 0%,
      var(--card) 100%
    );
  }
  .st-hud {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: 14px;
  }
  /* 活动外壳已提供页头，计时后优先把故事和指令留在首屏。 */
  :global(.activity-screen .stage):has(.st-shell) {
    padding-block: 4px 10px;
  }
  .st-chips {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }
  .st-chip {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    background: var(--card);
    border: 2.5px solid var(--ink);
    border-radius: 999px;
    box-shadow: 0 3px 0 var(--ink);
    padding: 4px 12px;
    font-size: 14px;
    font-weight: 700;
    white-space: nowrap;
  }
  .st-num {
    font-family: var(--f-num);
    font-weight: 800;
    font-size: 17px;
    line-height: 1;
  }
  .st-num-sm {
    font-family: var(--f-num);
    font-weight: 800;
  }
  .st-chip.low {
    background: color-mix(in srgb, var(--bad) 18%, #fff);
    color: var(--bad);
  }
  .st-chip-act {
    background: color-mix(in srgb, var(--act-tint, #ffd8e5) 78%, #fff);
  }
  .st-chip-score {
    background: color-mix(in srgb, var(--ring) 28%, #fff);
  }

  /* ---------- 电台频道调频条 ---------- */
  .st-channel-bar {
    order: -1;
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 10px;
  }
  .st-channel-btn {
    padding: 7px 10px;
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: 4px;
    text-align: left;
    background: var(--card);
    border-radius: 16px;
    box-shadow: 0 4px 0 var(--ink);
  }
  .st-channel-btn.active {
    background: color-mix(in srgb, var(--act-tint, #ffd8e5) 80%, #fff);
    border-color: var(--ink);
    box-shadow:
      0 4px 0 var(--ink),
      inset 0 4px 0 var(--act-deep, #de5689);
  }
  .st-channel-btn:disabled {
    opacity: 0.56;
    cursor: not-allowed;
  }
  .st-ch-top {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .st-freq {
    font-family: var(--f-num);
    font-size: 12px;
    font-weight: 800;
    padding: 1px 8px;
    border-radius: 99px;
    background: var(--paper);
    border: 1.5px solid var(--ink);
    color: var(--ink);
  }
  .st-channel-btn.active .st-freq {
    background: var(--act-deep, #de5689);
    color: #fff;
  }
  .st-ch-led {
    width: 9px;
    height: 9px;
    border-radius: 50%;
    border: 1.8px solid var(--ink);
    background: #d8d4e0;
  }
  .st-channel-btn.active .st-ch-led {
    background: var(--good);
  }
  .st-channel-btn strong {
    grid-column: 1 / -1;
    font-weight: 700;
    font-size: 15px;
    line-height: 1.25;
  }
  .st-channel-btn small {
    grid-area: 1 / 2;
    font-size: 12px;
    white-space: nowrap;
    text-align: right;
    color: var(--ink-soft);
    font-weight: 700;
  }

  /* ---------- 电台主舞台 ---------- */
  .st-stage-card {
    background: var(--card);
    border-radius: 22px;
    padding: 16px;
    display: grid;
    grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
    grid-template-areas: 'visual console' 'scene console';
    align-content: start;
    gap: 14px 22px;
  }
  .st-visual,
  .st-console {
    display: grid;
    align-content: start;
    gap: 14px;
  }
  .st-visual {
    grid-area: visual;
  }
  .st-console {
    grid-area: console;
    padding-top: 4px;
  }
  .st-broadcast-note {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    background: color-mix(in srgb, var(--act-tint, #ffd8e5) 38%, #fff);
    border: 2px dashed color-mix(in srgb, var(--act-deep, #de5689) 55%, var(--ink));
    border-radius: 14px;
    padding: 9px 13px;
    font-size: 14px;
    line-height: 1.5;
  }
  .st-wave-ico {
    flex: none;
    margin-top: 2px;
  }
  .st-scene-copy {
    grid-area: scene;
    display: grid;
    align-content: start;
    gap: 6px;
  }
  .st-scene-title {
    font-family: var(--f-head);
    font-weight: 400;
    font-size: clamp(22px, 2vw, 26px);
    padding-left: 12px;
    border-left: 6px solid var(--act-deep, #de5689);
    line-height: 1.2;
  }
  .st-scene-text {
    font-size: 16px;
    line-height: 1.55;
  }

  /* ---------- 电台节目选项卡 ---------- */
  .st-choices-wrap {
    display: grid;
    gap: 10px;
  }
  .st-choices-head {
    font-size: 14px;
    font-weight: 700;
    color: var(--ink-soft);
  }
  .st-choices-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
  }
  .st-program-card {
    padding: 0;
    overflow: hidden;
    text-align: left;
    display: grid;
    grid-template-rows: auto 1fr;
    background: var(--card);
    border-radius: 18px;
    box-shadow: 0 5px 0 var(--ink);
  }
  .st-prog-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 6px 12px;
    background: var(--act-tint, #ffd8e5);
    border-bottom: 2.5px solid var(--ink);
    color: var(--act-deep, #de5689);
  }
  .st-program-card.matching .st-prog-head {
    background: color-mix(in srgb, var(--good) 28%, #fff);
    color: #16653b;
  }
  .st-prog-slot {
    font-family: var(--f-num);
    font-size: 12px;
    font-weight: 800;
    padding: 1px 9px;
    border-radius: 99px;
    background: var(--card);
    border: 2px solid var(--ink);
    color: var(--ink);
  }
  .st-prog-match {
    font-size: 12px;
    font-weight: 800;
    padding: 1px 8px;
    border-radius: 99px;
    background: var(--good);
    color: #fff;
  }
  .st-prog-body {
    padding: 12px 14px 14px;
    display: grid;
    gap: 9px;
    align-content: start;
  }
  .st-program-card.matching .st-prog-body {
    background: color-mix(in srgb, var(--good) 12%, #fff);
  }
  .st-choice-label {
    font-family: var(--f-head);
    font-weight: 400;
    font-size: 20px;
    line-height: 1.25;
  }
  .st-cmd-pair {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 7px;
    font-size: 16px;
  }
  .st-cmd-en {
    font-family: var(--f-type);
    font-weight: 700;
    background: var(--paper);
    border: 2px solid var(--ink);
    box-shadow: 0 2px 0 var(--ink);
    border-radius: 10px;
    padding: 3px 10px;
  }
  .st-cmd-sep {
    font-size: 12px;
    font-weight: 700;
    color: var(--ink-soft);
  }
  .st-cmd-zh {
    font-weight: 700;
    background: var(--paper);
    border: 2px solid color-mix(in srgb, var(--ink) 55%, transparent);
    box-shadow: 0 2px 0 color-mix(in srgb, var(--ink) 45%, transparent);
    border-radius: 10px;
    padding: 3px 10px;
  }
  .st-cmd-pair mark {
    background: var(--act-deep, #de5689);
    color: #fff;
    border-radius: 4px;
    padding: 0 2px;
  }

  /* ---------- 指令输入区 ---------- */
  .st-cmd-form {
    display: flex;
    gap: 10px;
  }
  .st-cmd-form input {
    flex: 1;
    min-width: 0;
    font-family: var(--f-type);
    font-size: 22px;
    font-weight: 700;
    padding: 11px 16px;
    border: var(--bw) solid var(--ink);
    border-radius: 16px;
    background: var(--paper);
    color: var(--ink);
    user-select: text;
  }
  .st-cmd-form input:focus-visible {
    outline: 3px solid var(--act-deep, #de5689);
    outline-offset: 2px;
  }
  .st-primary-btn {
    flex: none;
    background: color-mix(in srgb, var(--act-deep, #de5689) 65%, var(--ink));
    color: #fff;
    font-size: 18px;
    padding: 11px 22px;
    min-height: 50px;
    justify-content: center;
  }
  .st-ending-box {
    background: linear-gradient(
      135deg,
      color-mix(in srgb, var(--act-tint, #ffd8e5) 75%, #fff) 0%,
      color-mix(in srgb, var(--ring) 26%, #fff) 100%
    );
    border-radius: 20px;
    padding: 20px;
    display: grid;
    gap: 10px;
    justify-items: start;
  }
  .st-ending-tag {
    font-size: 13px;
    font-weight: 800;
    background: var(--act-deep, #de5689);
    color: #fff;
    border: 2px solid var(--ink);
    padding: 2px 12px;
    border-radius: 99px;
  }
  .st-ending-box h3 {
    font-family: var(--f-head);
    font-weight: 400;
    font-size: 28px;
  }
  .st-ending-box p {
    font-size: 16px;
    line-height: 1.6;
  }
  .st-feedback {
    padding: 8px 14px;
    border: 2px solid var(--ink);
    border-radius: 14px;
    background: color-mix(in srgb, var(--act-tint, #ffd8e5) 45%, #fff);
    font-size: 14px;
    font-weight: 700;
    color: var(--ink);
  }
  .st-feedback-empty {
    border-color: transparent;
    background: transparent;
    min-height: 1.4em;
    padding: 0;
  }
  .st-sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }

  .still,
  .still * {
    animation: none !important;
    transition: none !important;
  }
  @media (max-width: 1100px) {
    .st-cmd-pair {
      gap: 5px;
    }
    .st-prog-body {
      padding: 10px;
    }
  }
  @media (max-width: 1000px) {
    .st-hud {
      grid-template-columns: minmax(0, 1fr);
    }
    .st-chips {
      justify-content: center;
    }
    .st-stage-card {
      grid-template-columns: minmax(0, 1fr);
      grid-template-areas: 'scene' 'console' 'visual';
    }
    .st-visual {
      width: min(100%, 440px);
      justify-self: center;
    }
  }
  @media (max-width: 620px) {
    .st-choices-grid {
      grid-template-columns: minmax(0, 1fr);
    }
    .st-channel-btn {
      padding: 6px;
      grid-template-columns: minmax(0, 1fr);
    }
    .st-ch-led,
    .st-channel-btn small {
      display: none;
    }
    .st-channel-btn strong {
      font-size: 13px;
    }
    .st-primary-btn {
      padding-inline: 12px;
    }
    .st-cmd-form input {
      font-size: 17px;
      padding-inline: 10px;
    }
  }
  @media (max-width: 560px) {
    .st-shell {
      padding: 14px 12px 16px;
    }
    .st-stage-card {
      padding: 12px;
    }
  }
</style>
