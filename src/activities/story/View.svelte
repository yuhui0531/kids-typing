<!-- 海岛电台故事界面：3 个剧本频道切换、候选动作实时前缀引导、中途存档与结局结算。 -->
<script lang="ts">
  import { beep } from '../../audio/sound';
  import { app } from '../../ui/state.svelte';
  import type { ActivityViewProps, Json } from '../types';
  import RadioScene from './RadioScene.svelte';
  import {
    STORY_MIN_STEP_GAP_MS,
    STORY_MIN_TIMEOUT_STEPS,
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

  let { task, elapsedMs, paused, checkpoint, update, finish }: ActivityViewProps = $props();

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

  function switchChannel(scriptId: ScriptId) {
    if (paused || lockedChannel || scriptId === payload.scriptId) return;
    inputText = '';
    feedback = `已调频到 ${storyTask.scripts[scriptId].freq} · ${storyTask.scripts[scriptId].title}`;
    beep('ok');
    update({ scriptId, steps: [] } as unknown as Json, true);
    inputEl?.focus();
  }

  function pickHint(choice: BuiltChoice) {
    if (paused || node.ending) return;
    feedback = `试试打出「${choice.en}」或「${choice.zh}」再按回车！`;
    inputEl?.focus();
  }

  function submitCommand(event?: SubmitEvent) {
    event?.preventDefault();
    if (paused || node.ending || elapsedMs >= STORY_MS) return;
    const choice = matchStoryChoice(node, inputText);
    if (!choice) {
      feedback = '电台没听懂这条指令，照着下面的候选行动打一遍再按回车吧。';
      beep('bad');
      return;
    }
    const lastAt = payload.steps.at(-1)?.[0] ?? -STORY_MIN_STEP_GAP_MS;
    const at = Math.min(STORY_MS, Math.max(Math.floor(elapsedMs), lastAt + STORY_MIN_STEP_GAP_MS));
    if (at > elapsedMs) {
      feedback = '慢慢来，再按一次回车出发！';
      return;
    }
    const clean = normalizeStoryCommand(inputText);
    const nextPayload: StoryPayload = {
      scriptId: payload.scriptId,
      steps: [...payload.steps, [at, clean]],
    };
    const nextState = replayStory(storyTask, nextPayload, Math.min(elapsedMs, STORY_MS));
    if (!nextState) {
      feedback = '指令还没送出去，再试一次吧。';
      beep('bad');
      return;
    }
    inputText = '';
    feedback = nextState.ended
      ? `🎉 到达结局「${nextState.currentNode.ending?.title}」！`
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
    if (
      elapsedMs >= STORY_MS &&
      !paused &&
      (replay.ended || stepsCount >= STORY_MIN_TIMEOUT_STEPS)
    ) {
      finish(payload as unknown as Json);
    }
  });
</script>

<div class="story-shell" class:still>
  <header class="cap status-strip">
    <span class="stat-pill">⏱️ 剩余 {clockText}</span>
    <span class="stat-pill">🧭 第 {stepsCount + 1} 幕</span>
    <span class="stat-pill">⭐ {replay.score} 分</span>
  </header>

  <nav class="channel-bar" aria-label="海岛电台频道">
    {#each STORY_SCRIPTS as item (item.id)}
      {@const prog = endingsEarned(item.id)}
      {@const active = payload.scriptId === item.id}
      <button
        type="button"
        class="cap channel-btn"
        class:active
        disabled={lockedChannel && !active}
        aria-pressed={active}
        style:--ch={item.color}
        onclick={() => switchChannel(item.id)}
      >
        <span class="freq">{item.freq}</span>
        <strong>{item.title}</strong>
        <small>结局 {prog.got} / {prog.total}</small>
      </button>
    {/each}
  </nav>

  <section class="cap stage-card" aria-label={`当前场景：${node.title}`}>
    <RadioScene
      mood={node.mood}
      freq={script.freq}
      sceneTitle={node.title}
      color={script.color}
      {still}
    />

    <div class="broadcast-note">
      <span>📡 今日播报：</span>{script.event.broadcast}
    </div>

    <div class="scene-copy">
      <h2 class="scene-title">{node.title}</h2>
      <p class="scene-text">{node.text}</p>
    </div>

    {#if node.ending}
      <div class="cap ending-box">
        <span class="ending-tag">🏆 解锁电台结局收藏</span>
        <h3>{node.ending.badgeTitle}</h3>
        <p>{node.ending.epilogue}</p>
        <button type="button" class="cap btn primary" onclick={finishStory}>
          🎙️ 结束广播并结算成绩
        </button>
      </div>
    {:else if elapsedMs >= STORY_MS}
      <div class="cap ending-box">
        <h3>广播时间到啦！</h3>
        <p>这一局走了 {stepsCount} 步，下次打得再快一点就能解锁结局啦。</p>
      </div>
    {:else}
      <div class="choices-wrap" aria-label="候选行动提示">
        <div class="choices-head">选一个行动，照着打出英文或中文指令：</div>
        <div class="choices-grid">
          {#each node.choices as choice (choice.to + choice.en)}
            {@const enHit = prefixLength(choice.en)}
            {@const zhHit = prefixLength(choice.zh)}
            <button
              type="button"
              class="cap choice-card"
              class:matching={enHit > 0 || zhHit > 0}
              onclick={() => pickHint(choice)}
            >
              <strong class="choice-label">{choice.label}</strong>
              <div class="cmd-pair">
                <code class="cmd-en">
                  {#if enHit > 0}
                    <mark>{choice.en.slice(0, enHit)}</mark>{choice.en.slice(enHit)}
                  {:else}
                    {choice.en}
                  {/if}
                </code>
                <span class="cmd-sep">或</span>
                <span class="cmd-zh">
                  {#if zhHit > 0}
                    <mark>{choice.zh.slice(0, zhHit)}</mark>{choice.zh.slice(zhHit)}
                  {:else}
                    {choice.zh}
                  {/if}
                </span>
              </div>
            </button>
          {/each}
        </div>
      </div>

      <form class="cmd-form" onsubmit={submitCommand}>
        <label for="story-cmd-input" class="sr-only">输入你的行动指令</label>
        <input
          id="story-cmd-input"
          bind:this={inputEl}
          type="text"
          autocomplete="off"
          autocapitalize="off"
          spellcheck="false"
          placeholder={`输入指令，如 ${node.choices[0]?.en ?? ''} 或 ${node.choices[0]?.zh ?? ''}`}
          bind:value={inputText}
        />
        <button type="submit" class="cap btn primary">发送指令</button>
      </form>
    {/if}

    <p class="feedback" role="status" aria-live="polite">{feedback}</p>
  </section>
</div>

<style>
  .story-shell {
    width: min(760px, calc(100vw - 32px));
    display: grid;
    gap: 14px;
    text-align: left;
  }
  .status-strip {
    background: var(--card);
    padding: 10px 14px;
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 8px;
  }
  .stat-pill {
    font-family: var(--f-num);
    font-weight: 800;
    font-size: 16px;
  }
  .channel-bar {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 10px;
  }
  .channel-btn {
    padding: 10px 12px;
    display: grid;
    gap: 3px;
    text-align: left;
    background: var(--card);
    box-shadow: 0 4px 0 var(--ink);
  }
  .channel-btn.active {
    background: color-mix(in srgb, var(--ch, var(--index)) 26%, #fff);
  }
  .channel-btn:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }
  .channel-btn .freq {
    font-family: var(--f-num);
    font-size: 12px;
    font-weight: 800;
    color: var(--ink-soft);
  }
  .channel-btn strong {
    font-family: var(--f-head);
    font-weight: 400;
    font-size: 17px;
    line-height: 1.25;
  }
  .channel-btn small {
    font-size: 12px;
    color: var(--ink-soft);
    font-weight: 700;
  }
  .stage-card {
    background: var(--card);
    padding: 16px;
    display: grid;
    gap: 14px;
  }
  .broadcast-note {
    background: var(--paper);
    border: 2px dashed color-mix(in srgb, var(--ink) 35%, transparent);
    border-radius: 12px;
    padding: 8px 12px;
    font-size: 14px;
    line-height: 1.5;
  }
  .broadcast-note span {
    font-weight: 700;
  }
  .scene-copy {
    display: grid;
    gap: 6px;
  }
  .scene-title {
    font-family: var(--f-head);
    font-weight: 400;
    font-size: 26px;
    margin: 0;
  }
  .scene-text {
    font-size: 18px;
    line-height: 1.65;
    margin: 0;
  }
  .choices-wrap {
    display: grid;
    gap: 8px;
  }
  .choices-head {
    font-size: 14px;
    font-weight: 700;
    color: var(--ink-soft);
  }
  .choices-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 240px), 1fr));
    gap: 10px;
  }
  .choice-card {
    padding: 11px 13px;
    text-align: left;
    display: grid;
    gap: 6px;
    background: var(--paper);
    box-shadow: 0 4px 0 var(--ink);
  }
  .choice-card.matching {
    background: color-mix(in srgb, var(--middle) 24%, #fff);
  }
  .choice-label {
    font-size: 16px;
  }
  .cmd-pair {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    font-size: 15px;
  }
  .cmd-en {
    font-family: var(--f-type);
    font-weight: 700;
    background: var(--card);
    border: 2px solid var(--ink);
    border-radius: 8px;
    padding: 2px 8px;
  }
  .cmd-sep {
    font-size: 12px;
    color: var(--ink-soft);
  }
  .cmd-zh {
    font-weight: 700;
    background: var(--card);
    border: 2px solid color-mix(in srgb, var(--ink) 40%, transparent);
    border-radius: 8px;
    padding: 2px 8px;
  }
  .cmd-pair mark {
    background: var(--ring);
    color: var(--ink);
    border-radius: 4px;
    padding: 0 1px;
  }
  .cmd-form {
    display: flex;
    gap: 10px;
  }
  .cmd-form input {
    flex: 1;
    min-width: 0;
    font-family: var(--f-type);
    font-size: 20px;
    font-weight: 700;
    padding: 10px 14px;
    border: 3px solid var(--ink);
    border-radius: 14px;
    background: #fff;
    color: var(--ink);
    user-select: text;
  }
  .cmd-form .btn {
    flex: none;
    font-size: 17px;
    padding: 10px 18px;
  }
  .ending-box {
    background: color-mix(in srgb, var(--ring) 26%, #fff);
    padding: 18px;
    display: grid;
    gap: 8px;
    justify-items: start;
  }
  .ending-tag {
    font-size: 13px;
    font-weight: 800;
    background: var(--ink);
    color: #fff;
    padding: 2px 10px;
    border-radius: 99px;
  }
  .ending-box h3 {
    font-family: var(--f-head);
    font-weight: 400;
    font-size: 26px;
    margin: 0;
  }
  .ending-box p {
    margin: 0;
    font-size: 16px;
    line-height: 1.55;
  }
  .feedback {
    margin: 0;
    min-height: 1.4em;
    font-size: 15px;
    font-weight: 700;
    color: var(--ink-soft);
  }
  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }

  @media (max-width: 640px) {
    .channel-bar {
      grid-template-columns: 1fr;
    }
    .cmd-form {
      flex-direction: column;
    }
    .stage-card {
      padding: 12px;
    }
  }
</style>
