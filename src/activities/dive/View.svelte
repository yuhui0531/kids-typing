<!-- 潜艇仪表、氧气和开箱提示，共用活动页面的休息及结算。by AI.Coding -->
<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { beep } from '../../audio/sound';
  import { fingerFor, keyFor } from '../../engine/fingers';
  import { attachKeyboard, type KeyInput } from '../../input/keyboard';
  import { app } from '../../ui/state.svelte';
  import ActivityEmblem from '../ActivityEmblem.svelte';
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
  const oxygenPct = $derived(Math.max(0, Math.min(100, ((run?.oxygen ?? 0) / MAX_OXYGEN) * 100)));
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
  let shake = $state(false);
  const still = $derived(paused || app.profile?.settings.animations === false);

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
      else if (!still) {
        shake = false;
        requestAnimationFrame(() => {
          shake = true;
        });
      }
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

<div class="cap dv-wrap" class:still>
  <header class="dv-hud">
    <div class="dv-brand">
      <span class="dv-emblem"><ActivityEmblem id="dive" size={34} /></span>
      <strong class="dv-title">海底寻宝</strong>
    </div>
    <div class="dv-chips" aria-label="潜艇状态与收获">
      <span class="dv-chip">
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
        下潜 <b class="dv-num">{seconds}</b> 秒
      </span>
      <span class="dv-chip dv-chip-pearl">
        <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
          <circle cx="10" cy="10" r="7" fill="#fffdf8" stroke="#2a2838" stroke-width="2" />
          <circle cx="7.5" cy="7.5" r="2" fill="var(--act-tint)" />
        </svg>
        珍珠 <b class="dv-num">{run?.pearls ?? 0}</b>
      </span>
      <span class="dv-chip dv-chip-fish">
        小鱼 <b class="dv-num">{run?.fish.length ?? 0}/{FISH.length}</b>
      </span>
    </div>
  </header>

  <!-- 多层次海底深潜场景：光柱、摇曳海草、远近礁石与潜艇探照灯 -->
  <div class="dv-window">
    <svg viewBox="0 0 760 220" aria-hidden="true" class="dv-scene-svg">
      <defs>
        <linearGradient id="dv-ocean" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#c3edf6" />
          <stop offset="45%" stop-color="#5db4c8" />
          <stop offset="100%" stop-color="#1c5c74" />
        </linearGradient>
        <linearGradient id="dv-ray-grad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#ffffff" stop-opacity="0.46" />
          <stop offset="100%" stop-color="#ffffff" stop-opacity="0" />
        </linearGradient>
        <linearGradient id="dv-beam" x1="0" y1="0.5" x2="1" y2="0.5">
          <stop offset="0%" stop-color="#fff4a8" stop-opacity="0.55" />
          <stop offset="100%" stop-color="#fff4a8" stop-opacity="0" />
        </linearGradient>
      </defs>

      <rect width="760" height="220" fill="url(#dv-ocean)" />

      <!-- 海面波光 -->
      <path
        d="M0 14q38-10 76 0t76 0t76 0t76 0t76 0t76 0t76 0t76 0t76 0t76 0"
        fill="none"
        stroke="#ffffff"
        stroke-width="4"
        opacity="0.65"
        stroke-linecap="round"
      />

      <!-- 海底光柱 -->
      <g class="dv-rays">
        <polygon points="72,0 138,0 198,210 112,210" fill="url(#dv-ray-grad)" />
        <polygon points="246,0 326,0 404,210 296,210" fill="url(#dv-ray-grad)" />
        <polygon points="452,0 518,0 590,210 500,210" fill="url(#dv-ray-grad)" />
        <polygon points="618,0 676,0 738,210 662,210" fill="url(#dv-ray-grad)" />
      </g>

      <!-- 远景深海山丘 -->
      <path d="M0 168 Q120 124 248 164 T510 156 T760 152 V220 H0Z" fill="#28667a" opacity="0.72" />
      <!-- 中景礁坡 -->
      <path d="M0 184 Q145 148 296 188 T566 180 T760 176 V220 H0Z" fill="#225569" />
      <!-- 近景沙床 -->
      <path
        d="M0 198 Q180 178 360 202 T760 194 V220 H0Z"
        fill="#1a4356"
        stroke="#153244"
        stroke-width="2.5"
      />
      <!-- 沙床小石头与海星 -->
      <ellipse cx="186" cy="205" rx="14" ry="5" fill="#2c697f" />
      <ellipse cx="470" cy="207" rx="18" ry="6" fill="#2c697f" />
      <path
        d="m324 196 3 6 7 1-5 4 1 6-6-3-6 3 1-6-5-4 7-1Z"
        fill="#ff8f73"
        stroke="#172f43"
        stroke-width="2"
        stroke-linejoin="round"
      />

      <!-- 摇曳海草群（左/中/右） -->
      <g class="dv-kelp dv-kelp-a">
        <path
          d="M54 202 q-16-30 -6-62 q10-20 -4-36"
          fill="none"
          stroke="#4ec78f"
          stroke-width="9"
          stroke-linecap="round"
        />
        <path
          d="M78 204 q12-26 2-52 q-8-18 6-30"
          fill="none"
          stroke="#80dba9"
          stroke-width="7.5"
          stroke-linecap="round"
        />
        <path
          d="M98 202 q-12-22 -4-42"
          fill="none"
          stroke="#35a574"
          stroke-width="7"
          stroke-linecap="round"
        />
      </g>
      <g class="dv-kelp dv-kelp-b">
        <path
          d="M652 200 q15-28 4-58 q-10-18 4-34"
          fill="none"
          stroke="#4ec78f"
          stroke-width="9"
          stroke-linecap="round"
        />
        <path
          d="M680 202 q-12-28 -2-54 q8-16 -6-28"
          fill="none"
          stroke="#80dba9"
          stroke-width="7.5"
          stroke-linecap="round"
        />
        <path
          d="M708 198 q10-22 2-40"
          fill="none"
          stroke="#35a574"
          stroke-width="7"
          stroke-linecap="round"
        />
      </g>

      <!-- 上升气泡群 -->
      <g class="dv-bubbles" fill="#dff8fc" fill-opacity="0.35" stroke="#dff8fc" stroke-width="2">
        <circle cx="132" cy="136" r="8" />
        <circle cx="118" cy="104" r="11" />
        <circle cx="142" cy="68" r="6" />
        <circle cx="424" cy="62" r="9" />
        <circle cx="446" cy="34" r="5" />
        <circle cx="622" cy="96" r="7" />
      </g>

      <!-- 黄色探险潜艇 + 探照灯光束 -->
      <g class="dv-sub">
        <polygon points="354,104 510,64 510,164 354,132" fill="url(#dv-beam)" />
        <g stroke="#172f43" stroke-width="4" stroke-linejoin="round">
          <path d="M196 116l-30-22v50l30-18" fill="#fa866d" />
          <path d="M220 92q-36 2-36 29t40 29h84q48-4 53-27-5-27-52-31z" fill="#ffd56d" />
          <path d="M226 91l9-22h52l11 23" fill="#f9a258" />
          <path d="M262 67V52h28" fill="none" stroke-linecap="round" />
          <circle cx="308" cy="120" r="16" fill="#c3f0f6" />
          <circle cx="268" cy="120" r="10" fill="#c3f0f6" />
          <path d="M220 122h28" stroke-linecap="round" />
          <circle cx="303" cy="115" r="4" fill="#fff" stroke="none" />
        </g>
      </g>

      <!-- 前方目标物件 -->
      {#if prompt?.kind === 'chest'}
        <g transform="translate(110 20)" stroke="#172f43" stroke-width="4">
          <path d="M387 103v30h76v-30q0-18-18-18h-40q-18 0-18 18z" fill="#ffbc6d" />
          <path d="M388 106h74m-56-20v46m40-46v46" fill="none" />
          <rect x="415" y="100" width="20" height="18" rx="4" fill="#fff1a4" />
          <path d="m425 66 3 8 8 3-8 3-3 8-3-8-8-3 8-3Z" fill="#ffe66d" stroke-width="2" />
        </g>
      {:else if prompt?.kind === 'reef' || prompt?.kind === 'ink'}
        <g transform="translate(110 22)">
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
        </g>
      {:else}
        <g transform="translate(112 18)">
          <g fill="#c9f3f8" stroke="#172f43" stroke-width="3.5">
            <circle cx="424" cy="102" r="27" />
            <circle cx="458" cy="70" r="14" />
            <circle cx="398" cy="56" r="8" />
          </g>
          <path
            d="M412 96q2-9 10-11m30-19 5-4"
            fill="none"
            stroke="white"
            stroke-width="4"
            stroke-linecap="round"
          />
        </g>
      {/if}
    </svg>
  </div>

  <!-- 潜水气瓶氧气条 -->
  <div class="dv-tank-row" class:low={oxygen <= 8}>
    <label for="dive-oxygen" class="dv-sr-only">氧气 {oxygen} 秒</label>
    <progress id="dive-oxygen" class="dv-sr-only" max={MAX_OXYGEN} value={run?.oxygen ?? 0}
    ></progress>

    <div class="dv-tank-gauge" aria-hidden="true">
      <svg viewBox="0 0 32 32" width="26" height="26">
        <circle cx="16" cy="16" r="13" fill="#fffdf8" stroke="#2a2838" stroke-width="2.6" />
        <circle cx="16" cy="16" r="9" fill="var(--act-tint)" />
        <path d="M16 16 22 10" stroke="var(--act-deep)" stroke-width="2.8" stroke-linecap="round" />
        <circle cx="16" cy="16" r="2.5" fill="#2a2838" />
      </svg>
      <span>氧气</span>
      <b class="dv-num">{oxygen}s</b>
    </div>

    <div class="dv-scuba-tank" aria-hidden="true">
      <span class="dv-tank-valve"></span>
      <span class="dv-tank-neck"></span>
      <div class="dv-tank-body">
        <div class="dv-tank-fill" style:width="{oxygenPct}%"></div>
        <span class="dv-tank-shine"></span>
        <span class="dv-tank-ticks"><i></i><i></i><i></i><i></i></span>
      </div>
    </div>
  </div>

  <div class="dv-prompt cap" class:shake onanimationend={() => (shake = false)}>
    <div class="dv-prompt-head">
      <span class="dv-kind-pill">{label}</span>
      <p class="dv-hint">{hint}</p>
    </div>

    <div
      class="dv-word"
      style:--n={Math.max(1, [...(prompt?.word ?? '')].length)}
      aria-hidden="true"
    >
      {#each [...(prompt?.word ?? '')] as letter, i (i)}
        <span
          class="dv-letter"
          class:typed={i < (run?.offset ?? 0)}
          class:next={i === run?.offset}
          style:--key-color={`var(--${finger})`}
        >
          {letter}
        </span>
      {/each}
    </div>
    <p class="dv-sr-only" aria-live="polite">{prompt?.word}，当前字母 {target}</p>

    <div class="dv-callout-wrap" role="status" aria-live="polite">
      {#if feedback || oxygen <= 8}
        <p class="dv-callout" class:warn={oxygen <= 8 && !feedback}>
          {feedback || '氧气快用完了，快打完这个词补氧！'}
        </p>
      {/if}
    </div>
  </div>

  <details class="dv-touch">
    <summary class="cap dv-touch-sum">屏幕键盘</summary>
    {#each ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'] as row (row)}
      <div>
        {#each [...row] as key (key)}
          <button class="cap dv-touch-key" onclick={() => press(key)}>{key}</button>
        {/each}
      </div>
    {/each}
  </details>

  <ul class="dv-fish" aria-label="本局发现的鱼">
    {#each FISH as fish (fish.id)}
      {@const found = run?.fish.includes(fish.id)}
      <li class:found aria-label={found ? fish.label : '还没发现'}>
        <svg viewBox="0 0 42 30" aria-hidden="true">
          <path
            d="M13 15 3 6v18zM11 15q10-18 25-7 8 7 0 14-15 11-25-7z"
            fill={found ? fish.color : '#dce9ec'}
            stroke="#2a2838"
            stroke-width="2.5"
            stroke-linejoin="round"
          />
          <circle cx="31" cy="13" r="2" fill="#2a2838" />
        </svg>
        <small>{found ? fish.label : '待发现'}</small>
      </li>
    {/each}
  </ul>
</div>

<style>
  .dv-wrap {
    width: min(860px, 100%);
    overflow: hidden;
    border-radius: 26px;
    padding: 18px 22px 22px;
    display: grid;
    gap: 14px;
    background: linear-gradient(
      180deg,
      color-mix(in srgb, var(--act-tint, #c9eef3) 72%, #fff) 0%,
      var(--card) 100%
    );
  }
  .dv-hud {
    display: flex;
    gap: 10px;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
  }
  .dv-brand {
    display: inline-flex;
    align-items: center;
    gap: 10px;
  }
  .dv-emblem {
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    border: 2.5px solid var(--ink);
    border-radius: 14px;
    background: var(--act-tint, #c9eef3);
    box-shadow: 0 3px 0 var(--ink);
    flex: none;
  }
  .dv-title {
    font-family: var(--f-head);
    font-weight: 400;
    font-size: clamp(20px, 2.8vw, 25px);
  }
  .dv-chips {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }
  .dv-chip {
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
  .dv-num {
    font-family: var(--f-num);
    font-weight: 800;
    font-size: 17px;
    line-height: 1;
  }
  .dv-chip-pearl {
    background: color-mix(in srgb, var(--ring) 26%, #fff);
  }
  .dv-chip-fish {
    background: color-mix(in srgb, var(--act-tint, #c9eef3) 65%, #fff);
  }

  /* ---------- 海底深潜场景 ---------- */
  .dv-window {
    border: var(--bw) solid var(--ink);
    border-radius: 22px;
    overflow: hidden;
    background: #1c5c74;
    box-shadow: 0 5px 0 var(--ink);
  }
  .dv-scene-svg {
    width: 100%;
    height: auto;
    display: block;
  }
  .dv-sub {
    animation: dv-drift 2.6s ease-in-out infinite alternate;
  }
  .dv-rays {
    animation: dv-ray 4.2s ease-in-out infinite alternate;
  }
  .dv-kelp {
    transform-box: fill-box;
    transform-origin: bottom center;
    animation: dv-sway 3.6s ease-in-out infinite alternate;
  }
  .dv-kelp-b {
    animation-delay: -1.6s;
  }
  .dv-bubbles {
    animation: dv-rise 3s ease-in-out infinite alternate;
  }
  @keyframes dv-drift {
    to {
      transform: translateY(-7px);
    }
  }
  @keyframes dv-ray {
    from {
      opacity: 0.72;
    }
    to {
      opacity: 1;
    }
  }
  @keyframes dv-sway {
    from {
      transform: rotate(-4deg);
    }
    to {
      transform: rotate(5deg);
    }
  }
  @keyframes dv-rise {
    to {
      transform: translateY(-9px);
    }
  }

  /* ---------- 气瓶氧气条 ---------- */
  .dv-tank-row {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 10px 14px;
    border: 2.5px solid var(--ink);
    border-radius: 18px;
    background: color-mix(in srgb, var(--act-tint, #c9eef3) 50%, #fff);
  }
  .dv-tank-gauge {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 4px 12px 4px 6px;
    border: 2.5px solid var(--ink);
    border-radius: 999px;
    background: var(--card);
    box-shadow: 0 2px 0 var(--ink);
    font-size: 14px;
    font-weight: 700;
    white-space: nowrap;
    flex: none;
  }
  .dv-tank-row.low .dv-tank-gauge {
    background: color-mix(in srgb, var(--bad) 16%, #fff);
    color: var(--bad);
  }
  .dv-scuba-tank {
    flex: 1;
    min-width: 120px;
    display: flex;
    align-items: center;
  }
  .dv-tank-valve {
    width: 10px;
    height: 22px;
    border: 2.5px solid var(--ink);
    border-radius: 5px;
    background: var(--ring);
    flex: none;
  }
  .dv-tank-neck {
    width: 10px;
    height: 14px;
    border-block: 2.5px solid var(--ink);
    background: #d3dfe6;
    margin-left: -2px;
    flex: none;
  }
  .dv-tank-body {
    position: relative;
    flex: 1;
    height: 28px;
    border: var(--bw) solid var(--ink);
    border-radius: 10px 18px 18px 10px;
    background: #eaf4f7;
    overflow: hidden;
    margin-left: -2px;
    box-shadow: inset 0 -4px 0 rgba(23, 47, 67, 0.12);
  }
  .dv-tank-fill {
    height: 100%;
    background: linear-gradient(
      90deg,
      var(--act-deep, #1c97ad) 0%,
      color-mix(in srgb, var(--good) 70%, var(--act-deep, #1c97ad)) 100%
    );
    transition: width 0.2s linear;
  }
  .dv-tank-row.low .dv-tank-fill {
    background: var(--bad);
    animation: dv-low-pulse 0.7s ease-in-out infinite alternate;
  }
  @keyframes dv-low-pulse {
    to {
      opacity: 0.55;
    }
  }
  .dv-tank-shine {
    position: absolute;
    left: 10px;
    right: 16px;
    top: 4px;
    height: 5px;
    border-radius: 99px;
    background: rgba(255, 255, 255, 0.52);
    pointer-events: none;
  }
  .dv-tank-ticks {
    position: absolute;
    inset: 0;
    display: flex;
    justify-content: space-evenly;
    align-items: flex-end;
    pointer-events: none;
  }
  .dv-tank-ticks i {
    width: 2px;
    height: 8px;
    background: rgba(42, 40, 56, 0.35);
    border-radius: 2px;
  }

  /* ---------- 打字主角区 ---------- */
  .dv-prompt {
    width: 100%;
    min-width: 0;
    container-type: inline-size;
    background: var(--card);
    border-radius: 22px;
    padding: 18px 18px 16px;
    display: grid;
    gap: 12px;
    justify-items: center;
    border-top: 8px solid var(--act-deep, #1c97ad);
  }
  .dv-prompt.shake {
    animation: dv-shake 0.28s ease;
  }
  @keyframes dv-shake {
    25% {
      transform: translateX(-7px);
    }
    75% {
      transform: translateX(7px);
    }
  }
  .dv-prompt-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 8px 12px;
  }
  .dv-kind-pill {
    padding: 4px 16px;
    border: 2.5px solid var(--ink);
    border-radius: 999px;
    background: var(--act-tint, #c9eef3);
    font-family: var(--f-head);
    font-size: clamp(20px, 3vw, 26px);
    font-weight: 400;
  }
  .dv-hint {
    font-size: 15px;
    font-weight: 700;
    color: var(--ink-soft);
  }
  .dv-word {
    width: 100%;
    --cap-gap: clamp(3px, calc((100cqi - 4px - var(--n, 4) * 36px) / max(1, var(--n, 4) - 1)), 8px);
    --cap-w: clamp(
      30px,
      calc((100cqi - 4px - (var(--n, 4) - 1) * var(--cap-gap)) / var(--n, 4)),
      56px
    );
    --cap-h: clamp(44px, calc(var(--cap-w) * 1.22), 68px);
    --cap-fs: clamp(26px, calc(var(--cap-w) * 0.78), 44px);
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: var(--cap-gap);
    margin: 6px 0 4px;
  }
  .dv-letter {
    position: relative;
    flex: 0 0 var(--cap-w);
    width: var(--cap-w);
    height: var(--cap-h);
    padding: 0;
    border: clamp(2px, calc(var(--cap-w) * 0.08), var(--bw)) solid var(--ink);
    border-radius: clamp(9px, calc(var(--cap-w) * 0.27), 15px);
    box-shadow: 0 clamp(3px, calc(var(--cap-w) * 0.09), 5px) 0 var(--ink);
    background: var(--paper);
    font: 700 var(--cap-fs) / 1 var(--f-type);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    transition: transform 0.12s ease;
  }
  .dv-letter.typed {
    background: color-mix(in srgb, var(--good) 26%, #fff);
    color: #16653b;
    box-shadow: 0 2px 0 var(--ink);
    transform: translateY(2px);
  }
  .dv-letter.next {
    z-index: 1;
    background: color-mix(in srgb, var(--key-color, var(--act-deep)) 32%, #fff);
    border-color: var(--act-deep, #1c97ad);
    box-shadow:
      0 clamp(4px, calc(var(--cap-w) * 0.11), 6px) 0 var(--act-deep, #1c97ad),
      0 0 0 clamp(2px, calc(var(--cap-w) * 0.075), 4px)
        color-mix(in srgb, var(--act-deep, #1c97ad) 24%, transparent);
    transform: translateY(-4px);
  }
  .dv-letter.next::after {
    content: '';
    position: absolute;
    left: clamp(4px, 18%, 10px);
    right: clamp(4px, 18%, 10px);
    bottom: clamp(3px, 9%, 6px);
    height: clamp(3px, 7%, 4px);
    border-radius: 99px;
    background: var(--act-deep, #1c97ad);
    animation: dv-blink 0.95s steps(2) infinite;
  }
  @keyframes dv-blink {
    50% {
      opacity: 0.2;
    }
  }
  .dv-callout-wrap {
    min-height: 36px;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .dv-callout {
    display: inline-flex;
    align-items: center;
    padding: 6px 16px;
    border: 2px solid var(--ink);
    border-radius: 14px;
    background: color-mix(in srgb, var(--act-tint, #c9eef3) 50%, #fff);
    font-size: 14px;
    font-weight: 700;
    color: var(--ink);
  }
  .dv-callout.warn {
    background: color-mix(in srgb, var(--bad) 15%, #fff);
    border-color: var(--bad);
    color: #a91e27;
  }

  /* ---------- 小鱼收集槽 ---------- */
  .dv-fish {
    padding: 2px 0 0;
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 10px;
    list-style: none;
  }
  .dv-fish li {
    padding: 8px 6px;
    background: color-mix(in srgb, var(--act-tint, #c9eef3) 34%, #fff);
    border: 2.5px dashed color-mix(in srgb, var(--ink) 38%, transparent);
    border-radius: 16px;
    display: grid;
    justify-items: center;
    gap: 4px;
  }
  .dv-fish li.found {
    border-style: solid;
    border-color: var(--ink);
    background: color-mix(in srgb, var(--ring) 26%, #fff);
    box-shadow: 0 3px 0 var(--ink);
  }
  .dv-fish svg {
    width: 44px;
    height: auto;
    display: block;
  }
  .dv-fish small {
    font-size: 12px;
    font-weight: 700;
    color: var(--ink-soft);
  }
  .dv-fish li.found small {
    color: var(--ink);
  }

  /* ---------- 屏幕键盘 ---------- */
  .dv-touch {
    padding: 0;
  }
  .dv-touch-sum {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    list-style: none;
    cursor: pointer;
    padding: 6px 16px;
    font-size: 14px;
    font-weight: 700;
    border-radius: 999px;
    box-shadow: 0 3px 0 var(--ink);
  }
  .dv-touch > div {
    display: flex;
    gap: 4px;
    flex-wrap: wrap;
    justify-content: center;
    margin-top: 6px;
  }
  .dv-touch-key {
    width: 40px;
    min-height: 40px;
    border-width: 2px;
    border-radius: 10px;
    padding: 0;
    box-shadow: 0 3px 0 var(--ink);
    font-family: var(--f-type);
    font-size: 18px;
    font-weight: 700;
  }
  .dv-sr-only {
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
  @media (prefers-reduced-motion: reduce) {
    .dv-sub,
    .dv-rays,
    .dv-kelp,
    .dv-bubbles,
    .dv-letter.next::after,
    .dv-prompt.shake,
    .dv-tank-row.low .dv-tank-fill {
      animation: none;
    }
  }
  @media (max-width: 560px) {
    .dv-wrap {
      padding: 14px 10px 16px;
    }
    .dv-prompt {
      padding: 16px 10px 14px;
    }
    .dv-tank-row {
      flex-direction: column;
      align-items: stretch;
      gap: 8px;
    }
    .dv-tank-gauge {
      align-self: flex-start;
    }
    .dv-fish {
      grid-template-columns: repeat(5, minmax(0, 1fr));
      gap: 6px;
    }
    .dv-fish li {
      padding: 6px 3px;
    }
    .dv-fish svg {
      width: 32px;
    }
    .dv-fish small {
      font-size: 11px;
    }
  }
</style>
