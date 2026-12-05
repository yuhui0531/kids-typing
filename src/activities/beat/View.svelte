<!-- 灯光和合成乐器共用活动时钟；慢拍也可以继续弹。by AI.Coding -->
<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { fingerFor, keyFor } from '../../engine/fingers';
  import { attachKeyboard, type KeyInput } from '../../input/keyboard';
  import { app } from '../../ui/state.svelte';
  import type { ActivityViewProps } from '../types';
  import { TEMPOS, TONES, type Tempo, type Tone } from './content';
  import {
    BEAT_KEY_GAP,
    BEAT_MAX_KEYS,
    BEAT_MS,
    readBeat,
    type BeatTake,
    type BeatTask,
  } from './logic';
  import { BandSound } from './sound';

  let {
    task,
    elapsedMs,
    time,
    activityVer,
    hold,
    paused,
    checkpoint,
    update,
    finish,
  }: ActivityViewProps = $props();
  const chart = $derived(task as BeatTask);
  const take = $derived(checkpoint as unknown as BeatTake | null);
  const run = $derived(
    readBeat(chart, checkpoint, take?.hits.at(-1)?.[0] ?? take?.start ?? 0, activityVer === 1),
  );
  $effect(() => hold(!take));
  const word = $derived(chart.words[run?.wordIndex ?? 0] ?? '');
  const target = $derived(word[run?.offset ?? 0]);
  const code = $derived(target && keyFor(target)?.code);
  const finger = $derived((code && fingerFor(code)?.kind) || 'index');
  const tempo = $derived(TEMPOS.find((entry) => entry.id === take?.tempo));
  const seconds = $derived(Math.ceil((BEAT_MS - elapsedMs) / 1000));
  const pulseAt = $derived(
    run?.next != null && tempo && elapsedMs >= run.next
      ? run.next + Math.floor((elapsedMs - run.next) / tempo.period) * tempo.period
      : -1000,
  );
  const lit = $derived(
    !!take && !!tempo && pulseAt >= take.start + tempo.period && elapsedMs - pulseAt < 150,
  );
  const sound = new BandSound();
  const soundOn = $derived(app.profile?.settings.sound !== false);
  let lastClick = -1000;
  let tone = $state<Tone>('bell');
  let feedback = $state('');
  const available = $derived(
    TONES.filter(
      (entry) =>
        entry.id === 'bell' || Object.hasOwn(app.profile?.badges ?? {}, `beat-tone:${entry.id}`),
    ),
  );

  /** 速度一旦确定就存进本局，暂停时不累加任何拍子。 */
  function chooseTempo(id: Tempo) {
    if (paused || take || elapsedMs >= BEAT_MS) return;
    if (soundOn) sound.unlock();
    update({ tempo: id, start: time(), hits: [] }, true);
  }

  /** 乐器只影响音色，可随时试听已解锁的音色。 */
  function chooseTone(next: Tone) {
    tone = next;
    if (soundOn && !paused) {
      sound.unlock();
      sound.play(tone);
    }
  }

  /** 输入存原始按键与毫秒，晚到的正确字母一样会演奏。 */
  function press(key: string) {
    if (
      paused ||
      !take ||
      !run ||
      !target ||
      elapsedMs >= BEAT_MS ||
      take.hits.length >= BEAT_MAX_KEYS
    )
      return;
    const at = time();
    if (at - (take.hits.at(-1)?.[0] ?? take.start - BEAT_KEY_GAP) < BEAT_KEY_GAP) return;
    const hits = [...take.hits, [at, key] as [number, string]];
    const next = { tempo: take.tempo, start: take.start, hits };
    const played = readBeat(chart, next, at, activityVer === 1);
    if (!played) return;
    if (soundOn) sound.unlock();
    if (played.chars > run.chars) {
      if (soundOn) sound.play(tone, run.chars);
      feedback = played.streak ? '拍子很稳！' : '弹出来啦，按自己的速度继续。';
    } else feedback = key === target ? '等灯亮了再按。' : '看看亮起来的字母。';
    if (hits.length === BEAT_MAX_KEYS) finish(next);
    else update(next, played.wordIndex > run.wordIndex);
  }

  /** 沿用英文键盘的长按、组合键和输入法过滤。 */
  function onInput(input: KeyInput) {
    if (paused || !take) return;
    if (input.type === 'caps' || input.type === 'ime') feedback = '请切回英文小写。';
    if (input.type === 'key' && /^[a-z]$/.test(input.key)) press(input.key);
  }

  onMount(() => {
    const detach = attachKeyboard(onInput);
    return () => {
      detach();
      sound.stop();
    };
  });

  $effect(() => {
    if (paused || !soundOn) sound.stop();
    else if (lit && pulseAt > lastClick + 120) {
      lastClick = pulseAt;
      sound.play('click');
    }
  });
  $effect(() => {
    if (!paused && (seconds === 0 || take?.hits.length === BEAT_MAX_KEYS)) finish(checkpoint);
    // 长拍和选速度的间隙也能停下来休息。
    else if (seconds > 0)
      untrack(() => {
        if (!paused) update(checkpoint, true);
      });
  });
</script>

<div class="cap band" class:still={app.profile?.settings.animations === false}>
  <div class="hud">
    <span>剩余 {seconds} 秒</span>
    <span>音符 <strong>{run?.chars ?? 0}</strong> · <strong>{run?.score ?? 0}</strong> 分</span>
  </div>
  <div class="stage">
    <svg viewBox="0 0 540 166" aria-hidden="true">
      <path
        d="M-8 122q82-38 154-12t125 0t125 0t152-4M-8 148q80-30 155-10t126-1t120-1t154-9"
        stroke="#32848e"
        stroke-width="6"
        fill="none"
      />
      <g stroke="#29304a" stroke-width="4" stroke-linejoin="round">
        <path d="M109 103l38-15 48 12-39 17z" fill="#ffdb79" />
        <path d="M109 103v23l47 17 39-17v-26l-39 17z" fill="#f7aa83" />
        <path d="M155 117v26m-32-35v22m57-24v26" fill="none" />
        <path d="M332 106l8-26 85 13-2 17-8 24-93-17z" fill="#8ddab4" />
        <path
          d="M344 85l-7 33m25-30-7 34m23-30-7 34m24-31-9 34m25-32-9 35"
          fill="none"
          stroke-width="3"
        />
        <path d="M229 126a52 52 0 1 1 82 0l-12 14h-59z" fill="#a890e8" />
        <circle class="lamp" class:lit cx="270" cy="90" r="33" />
        <path d="M254 92h9l7-13 7 13h9" fill="none" stroke-linecap="round" />
        <path d="M181 43V24l23-4v16m153 9V23l25 6m-253 2v20" fill="none" stroke-linecap="round" />
        <ellipse cx="174" cy="43" rx="7" ry="4" fill="#ff8c74" /><ellipse
          cx="197"
          cy="37"
          rx="7"
          ry="4"
          fill="#ff8c74"
        />
        <ellipse cx="350" cy="45" rx="7" ry="4" fill="#a890e8" /><ellipse
          cx="122"
          cy="51"
          rx="7"
          ry="4"
          fill="#ffdb79"
        />
      </g>
    </svg>
  </div>

  {#if !take}
    <h2>给乐队挑个速度</h2>
    <div class="choices">
      {#each TEMPOS as speed (speed.id)}
        <button class="cap btn" onclick={() => chooseTempo(speed.id)}>{speed.label}</button>
      {/each}
    </div>
    <p class="instruction">跟灯光打字，没赶上也能继续弹。</p>
  {:else}
    <p class="instruction">{tempo?.label} · 跟着灯光，打亮起来的字母。</p>
    <div class="word" aria-hidden="true">
      {#each [...word] as letter, i (i)}
        <span
          class:typed={i < (run?.offset ?? 0)}
          class:next={i === run?.offset}
          style:--key-color={`var(--${finger})`}
        >
          {letter}
        </span>
      {/each}
    </div>
    <p class="sr-only" aria-live="polite">{word}，当前字母 {target}</p>
    <p class="feedback" role="status">{feedback || '慢慢来，每个按对的字母都会响。'}</p>
    <details class="touch">
      <summary>屏幕键盘</summary>
      <div>
        {#each [...'asdfghjkl'] as key (key)}
          <button class="cap touch-key" onclick={() => press(key)}>{key}</button>
        {/each}
      </div>
    </details>
  {/if}

  <fieldset>
    <legend>乐器</legend>
    {#each TONES as instrument (instrument.id)}
      {@const open = available.includes(instrument)}
      <button
        class="cap instrument"
        aria-pressed={tone === instrument.id}
        disabled={!open}
        title={open ? instrument.label : instrument.hint}
        onclick={() => chooseTone(instrument.id)}
      >
        {instrument.label}{#if !open}<span> {instrument.hint}</span>{/if}
      </button>
    {/each}
  </fieldset>
</div>

<style>
  .band {
    width: min(100%, 560px);
    background: #fff1ca;
    overflow: hidden;
  }
  .hud {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    justify-content: space-between;
    padding: 10px 14px;
    font-family: var(--f-head);
  }
  .hud strong {
    font-family: var(--f-num);
  }
  .stage {
    background: linear-gradient(#c9edf4, #88d3c7);
    border-block: 3px solid var(--ink);
  }
  .stage svg {
    width: 100%;
    display: block;
  }
  .lamp {
    fill: #e1d9fc;
    transform-origin: center;
    transform-box: fill-box;
    transition: transform 90ms;
  }
  .lamp.lit {
    fill: #ffdc68;
    transform: scale(1.15);
  }
  .still .lamp {
    transition: none;
    transform: none;
  }
  @media (prefers-reduced-motion: reduce) {
    .lamp {
      transition: none;
      transform: none !important;
    }
  }
  h2 {
    font: 400 clamp(22px, 4vw, 32px)/1.2 var(--f-head);
    margin: 12px 0 0;
  }
  .choices {
    padding: 10px 8px;
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
    justify-content: center;
  }
  .choices button {
    background: #c8efdc;
  }
  .choices button:nth-child(2) {
    background: #ffe39a;
  }
  .choices button:nth-child(3) {
    background: #ffb8a4;
  }
  .instruction,
  .feedback {
    padding: 8px 10px;
  }
  .word {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 6px;
    font: 700 clamp(28px, 9vw, 51px)/1.1 var(--f-type);
  }
  .word span {
    min-width: 0.85em;
    padding: 2px 4px;
    border: 2px solid transparent;
    border-radius: 8px;
  }
  .word .typed {
    color: #265e4a;
  }
  .word .next {
    background: var(--key-color);
    border-color: var(--ink);
  }
  fieldset {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    justify-content: center;
    padding: 6px 12px 13px;
    margin: 4px 12px 12px;
    min-width: 0;
    border: 2px solid var(--ink);
    border-radius: 12px;
  }
  legend {
    padding-inline: 6px;
    font-family: var(--f-head);
  }
  .instrument {
    padding: 4px 8px;
    font-size: 0.85rem;
    border-width: 2px;
    border-radius: 12px;
    box-shadow: 0 3px 0 var(--ink);
  }
  .instrument[aria-pressed='true'] {
    background: #decdfd;
  }
  .instrument:disabled {
    opacity: 0.75;
    cursor: default;
    box-shadow: none;
  }
  .instrument span {
    font-size: 0.75rem;
  }
  .touch {
    padding: 2px 10px 8px;
  }
  .touch summary {
    cursor: pointer;
    padding: 5px;
  }
  .touch > div {
    display: flex;
    gap: 5px;
    flex-wrap: wrap;
    justify-content: center;
  }
  .touch-key {
    width: 37px;
    min-height: 41px;
    border-width: 2px;
    border-radius: 8px;
    box-shadow: 0 3px 0 var(--ink);
    font-family: var(--f-type);
  }
  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
</style>
