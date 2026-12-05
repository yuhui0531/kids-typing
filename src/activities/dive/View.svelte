<!-- 潜艇仪表、氧气和开箱提示，共用活动页面的休息及结算。by AI.Coding -->
<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { beep } from '../../audio/sound';
  import { fingerFor, keyFor } from '../../engine/fingers';
  import { attachKeyboard, type KeyInput } from '../../input/keyboard';
  import { app } from '../../ui/state.svelte';
  import type { ActivityViewProps } from '../types';
  import { FISH } from './content';
  import {
    DIVE_KEY_GAP,
    DIVE_MAX_KEYS,
    DIVE_MS,
    MAX_OXYGEN,
    readDive,
    type DiveKeys,
    type DiveTask,
  } from './logic';

  let { task, elapsedMs, time, paused, checkpoint, update, finish }: ActivityViewProps = $props();
  const dive = $derived(task as DiveTask);
  const keys = $derived((checkpoint ?? []) as DiveKeys);
  const observedAt = $derived(keys.at(-1)?.[0] ?? 0);
  const replay = $derived(readDive(dive, keys, observedAt));
  const run = $derived(
    replay && {
      ...replay,
      oxygen: Math.max(0, replay.oxygen - Math.max(0, elapsedMs - observedAt)),
      done: elapsedMs >= DIVE_MS || elapsedMs - observedAt >= replay.oxygen,
    },
  );
  const prompt = $derived(run && dive.prompts[run.index]);
  const seconds = $derived(Math.ceil((DIVE_MS - elapsedMs) / 1000));
  const oxygen = $derived(Math.ceil((run?.oxygen ?? 0) / 1000));
  const target = $derived(prompt?.word[run?.offset ?? 0]);
  const code = $derived(target && keyFor(target)?.code);
  const finger = $derived((code && fingerFor(code)?.kind) || 'index');
  const hint = $derived(
    prompt?.kind === 'event'
      ? prompt.event.hint
      : prompt?.kind === 'reef'
        ? '打对礁石上的词，就能绕过去。'
        : prompt?.kind === 'ink'
          ? '打对墨水里的词，把海水冲干净。'
          : prompt?.kind === 'chest'
            ? '打完这个词，打开宝箱。'
            : '打完一个词，给潜艇补氧。',
  );
  const label = $derived(
    prompt?.kind === 'event'
      ? prompt.event.label
      : prompt?.kind === 'chest'
        ? '藏宝箱'
        : prompt?.kind === 'reef'
          ? '珊瑚礁'
          : prompt?.kind === 'ink'
            ? '墨水挡路'
            : '氧气泡',
  );
  let feedback = $state('');

  /** 所有按键用活动时钟留证；只对正确字母推进光标。 */
  function press(key: string) {
    if (paused || !run || run.done || !target || keys.length >= DIVE_MAX_KEYS) return;
    const at = time();
    if (at - (keys.at(-1)?.[0] ?? -DIVE_KEY_GAP) < DIVE_KEY_GAP) return;
    const evidence = [...keys, [at, key] as [number, string]];
    const next = readDive(dive, evidence, at);
    if (!next) return;
    if (next.fish.length > run.fish.length) {
      const id = next.fish.at(-1);
      feedback = `发现${FISH.find((fish) => fish.id === id)?.label}！`;
      beep('pop');
    } else {
      feedback = key === target ? '' : '看亮起来的字母，再试一次。';
      if (key === target) beep('ok');
    }
    if (evidence.length === DIVE_MAX_KEYS) finish(evidence);
    else update(evidence, next.index > run.index);
  }

  /** 英文练习沿用项目的输入法、组合键和长按过滤。 */
  function onInput(input: KeyInput) {
    if (paused) return;
    if (input.type === 'ime' || input.type === 'caps') feedback = '请切回英文小写。';
    if (input.type === 'key' && /^[a-z]$/.test(input.key)) press(input.key);
  }

  onMount(() => attachKeyboard(onInput));

  $effect(() => {
    if (paused || (!run?.done && keys.length < DIVE_MAX_KEYS)) return;
    finish(keys);
  });
  $effect(() => {
    // 一秒内没打完词也能安全停在当前字母。
    if (seconds >= 0)
      untrack(() => {
        if (!paused && !run?.done) update(keys, true);
      });
  });
</script>

<div class="cap dive" class:still={paused || app.profile?.settings.animations === false}>
  <div class="instruments">
    <span>下潜 {seconds} 秒</span>
    <span>珍珠 <strong>{run?.pearls ?? 0}</strong></span>
  </div>
  <div class="window">
    <svg viewBox="0 0 570 166" aria-hidden="true">
      <path d="M0 136 Q95 104 187 140 T370 135 T570 130 V166 H0Z" fill="#35666e" />
      <path d="M0 148 Q83 118 185 153 T376 149 T570 146 V166 H0Z" fill="#2c5465" />
      <path
        d="M77 148 q-13-23-7-44m8 45q10-18 4-38m-7 39q-23-5-24-19m444 17q12-23 5-44m-6 44q-10-19-7-39m8 37q19-4 24-22"
        fill="none"
        stroke="#82cb9d"
        stroke-width="7"
        stroke-linecap="round"
      />
      <g class="sub" stroke="#172f43" stroke-width="4" stroke-linejoin="round">
        <path d="M164 94l-26-19v44l26-15" fill="#fa866d" />
        <path d="M186 74q-32 2-32 25t36 25h70q43-3 47-23-4-24-46-27z" fill="#ffd56d" />
        <path d="M191 73l8-20h45l10 21" fill="#f9a258" />
        <path d="M224 51V39h24" fill="none" stroke-linecap="round" />
        <circle cx="262" cy="98" r="14" fill="#b8eced" />
        <path d="M188 101h33" stroke-linecap="round" />
      </g>
      {#if prompt?.kind === 'chest'}
        <g stroke="#172f43" stroke-width="4">
          <path d="M387 103v28h70v-28q0-17-17-17h-36q-17 0-17 17z" fill="#ffbc6d" />
          <path d="M388 105h68m-53-18v43m37-43v43" fill="none" />
          <rect x="413" y="100" width="18" height="16" rx="3" fill="#fff1a4" />
        </g>
      {:else if prompt?.kind === 'reef' || prompt?.kind === 'ink'}
        <path
          d="M383 128q-10-14 1-25-6-23 15-23 4-23 23-15 14-7 19 16 20-4 20 14 14 23-3 33z"
          fill={prompt.kind === 'reef' ? '#ff947e' : '#ab9be1'}
          stroke="#172f43"
          stroke-width="4"
        />
        <path
          d="M420 123V81m0 29 21-13m-21 6-18-12"
          stroke="#172f43"
          stroke-width="3"
          fill="none"
          stroke-linecap="round"
        />
      {:else}
        <g fill="#bfedf2" stroke="#172f43" stroke-width="3">
          <circle cx="420" cy="98" r="23" />
          <circle cx="450" cy="70" r="12" />
          <circle cx="397" cy="57" r="7" />
        </g>
        <path
          d="M410 94q1-7 8-9m27-17 4-3"
          fill="none"
          stroke="white"
          stroke-width="4"
          stroke-linecap="round"
        />
      {/if}
      <g fill="none" stroke="#b1e5eb" stroke-width="2">
        <circle cx="109" cy="102" r="7" /><circle cx="94" cy="80" r="10" /><circle
          cx="116"
          cy="53"
          r="5"
        />
        <circle cx="331" cy="51" r="8" /><circle cx="350" cy="27" r="5" />
      </g>
    </svg>
  </div>
  <div class="oxygen" class:low={oxygen <= 8}>
    <label for="dive-oxygen">氧气 {oxygen} 秒</label>
    <progress id="dive-oxygen" max={MAX_OXYGEN} value={run?.oxygen ?? 0}></progress>
  </div>
  <div class="prompt">
    <h2>{label}</h2>
    <p>{hint}</p>
    <div class="word" aria-hidden="true">
      {#each [...(prompt?.word ?? '')] as letter, i (i)}
        <span
          class:typed={i < (run?.offset ?? 0)}
          class:next={i === run?.offset}
          style:--key-color={`var(--${finger})`}
        >
          {letter}
        </span>
      {/each}
    </div>
    <p class="sr-only" aria-live="polite">{prompt?.word}，当前字母 {target}</p>
    <p class="feedback" role="status">{feedback || (oxygen <= 8 ? '氧气快用完了。' : '')}</p>
  </div>
  <details class="touch">
    <summary>屏幕键盘</summary>
    {#each ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'] as row (row)}
      <div>
        {#each [...row] as key (key)}
          <button class="cap touch-key" onclick={() => press(key)}>{key}</button>
        {/each}
      </div>
    {/each}
  </details>
  <ul class="fish" aria-label="本局发现的鱼">
    {#each FISH as fish (fish.id)}
      {@const found = run?.fish.includes(fish.id)}
      <li class:found aria-label={found ? fish.label : '还没发现'}>
        <svg viewBox="0 0 42 30" aria-hidden="true">
          <path
            d="M13 15 3 6v18zM11 15q10-18 25-7 8 7 0 14-15 11-25-7z"
            fill={found ? fish.color : '#e2e9ed'}
            stroke="currentColor"
            stroke-width="2.5"
            stroke-linejoin="round"
          />
          <circle cx="31" cy="13" r="2" fill="currentColor" />
        </svg>
      </li>
    {/each}
  </ul>
</div>

<style>
  .dive {
    width: min(100%, 560px);
    overflow: hidden;
    background: #e2f4f0;
  }
  .instruments {
    display: flex;
    gap: 10px;
    flex-wrap: wrap;
    justify-content: space-between;
    padding: 10px 16px;
    font-family: var(--f-head);
  }
  .instruments strong {
    font-family: var(--f-num);
  }
  .window {
    background: linear-gradient(#aedce9, #4c869e);
    border-block: 3px solid var(--ink);
  }
  .window svg {
    width: 100%;
    display: block;
  }
  .sub {
    animation: drift 2.4s ease-in-out infinite alternate;
  }
  @keyframes drift {
    to {
      transform: translateY(-6px);
    }
  }
  .still .sub {
    animation: none;
  }
  @media (prefers-reduced-motion: reduce) {
    .sub {
      animation: none;
    }
  }
  .oxygen {
    margin: 10px 16px 0;
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    font-family: var(--f-num);
  }
  .oxygen progress {
    flex: 1;
    min-width: 64px;
    height: 15px;
    accent-color: #16845c;
  }
  .oxygen.low progress {
    accent-color: #b23e30;
  }
  .prompt {
    padding: 8px 10px 2px;
  }
  h2 {
    font: 400 clamp(24px, 5vw, 34px)/1.15 var(--f-head);
  }
  .word {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 5px;
    margin: 8px 0 3px;
    font: 700 clamp(30px, 9vw, 52px)/1.1 var(--f-type);
  }
  .word span {
    min-inline-size: 0.9em;
    border: 2px solid transparent;
    border-radius: 8px;
    padding: 2px 3px;
  }
  .word .typed {
    color: #236243;
  }
  .word .next {
    border-color: var(--ink);
    background: var(--key-color);
  }
  .feedback {
    min-height: 1.5em;
    font-size: 0.9rem;
  }
  .fish {
    padding: 8px 10px 12px;
    display: flex;
    justify-content: center;
    gap: 6px;
    list-style: none;
  }
  .fish li {
    width: 40px;
    background: #f6fbfa;
    border: 2px solid #687786;
    border-radius: 9px;
  }
  .fish li.found {
    border-color: var(--ink);
    background: #fff7dd;
  }
  .fish svg {
    width: 100%;
    display: block;
  }
  .touch {
    padding: 0 8px 4px;
  }
  .touch summary {
    cursor: pointer;
    padding: 5px;
  }
  .touch > div {
    display: flex;
    gap: 3px;
    flex-wrap: wrap;
    justify-content: center;
    margin-block: 5px;
  }
  .touch-key {
    width: 38px;
    min-height: 40px;
    min-height: 38px;
    border-width: 2px;
    border-radius: 8px;
    padding: 0;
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
