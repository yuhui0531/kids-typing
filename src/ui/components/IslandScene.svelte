<!-- 关卡、整组奖励、练习进度均由父层传入，试穿和正式练习共用同一个场景。by AI.Coding -->
<script lang="ts">
  import { prefersReducedMotion } from 'svelte/motion';
  import { chest, scenery, spots, vessel } from '../art/island-art';
  import { treasureSvg, treasures } from '../art/island-stickers';
  import { app } from '../state.svelte';
  import BackgroundEffect from './BackgroundEffect.svelte';
  import Mascot from './Mascot.svelte';

  let {
    island,
    mascot,
    current,
    mask,
    lastOpen = 11,
    best,
    stickerMask = mask,
    onselect,
    progress = 0,
    preview = false,
    levelNames,
    animated = true,
    cheer = 0,
    wave = 0,
  }: {
    island: number;
    mascot: number;
    current: number;
    mask: number;
    lastOpen?: number;
    best?: readonly number[];
    stickerMask?: number;
    onselect?: (index: number) => void;
    progress?: number;
    preview?: boolean;
    levelNames?: readonly string[];
    animated?: boolean;
    cheer?: number;
    wave?: number;
  } = $props();

  const sunsetId = $props.id();
  const moving = $derived(
    animated && app.profile?.settings.animations !== false && !prefersReducedMotion.current,
  );
  const shipX = $derived(77 + 648 * Math.max(0, Math.min(1, progress)));
  const effect = $derived(preview ? undefined : app.profile?.settings.wear?.effect);

  function levelTitle(index: number, done: boolean, earned: boolean) {
    const name = levelNames?.[index];
    const title = `第 ${index + 1} 关${name ? ' · ' + name : ''}${done ? '（已完成）' : ''}`;
    if ((index + 1) % 4 !== 0) return title;
    const reward = treasures[island]?.[Math.floor(index / 4)]?.[0];
    return (
      title +
      (earned
        ? ` · 已收集${reward ?? '贴纸'}`
        : ` · 完成第 ${index - 2} 至 ${index + 1} 关收集贴纸`)
    );
  }
</script>

<div class="scene particle-container" class:moving role="group" aria-label="海岛关卡">
  <svg class="landscape" viewBox="0 0 960 308" preserveAspectRatio="none" aria-hidden="true">
    <!-- eslint-disable-next-line svelte/no-at-html-tags -- 内置场景，渐变标识来自组件本身 -->
    {@html scenery(island, sunsetId)}
    <g class="boat" style:transform="translate({shipX}px, 287px)">
      <g class="sway">
        <!-- eslint-disable-next-line svelte/no-at-html-tags -- 内置载具 -->
        {@html vessel(island)}
      </g>
    </g>
  </svg>
  {#if effect}
    <BackgroundEffect {effect} animated={moving} />
  {/if}
  <!-- 小八保持正方形比例，触手对齐浮岛，地图随外框变化时不压扁角色。 -->
  <div class="crew">
    <Mascot
      mascotPreview={mascot}
      previewWear={preview ? {} : undefined}
      {animated}
      {cheer}
      cheerRepeats={1}
      {wave}
    />
  </div>
  {#each spots as [x, y], index (index)}
    {@const done = !!(mask & (1 << index))}
    {@const group = Math.floor(index / 4)}
    {@const earned = ((stickerMask >> (group * 4)) & 15) === 15}
    {@const locked = index > lastOpen}
    {@const rating = best?.[index] ?? 0}
    {@const title =
      levelTitle(index, done, earned) +
      (locked ? ' · 未解锁' : rating ? ' · ' + rating + ' 星' : '')}
    <button
      class="stop"
      class:done
      class:locked
      class:rated={rating > 0}
      class:reward={(index + 1) % 4 === 0}
      type="button"
      style:left="{(x / 960) * 100}%"
      style:top="{(y / 308) * 100}%"
      disabled={!onselect || locked}
      aria-label={title}
      {title}
      aria-current={!locked && current === index ? 'step' : undefined}
      onclick={() => onselect?.(index)}
    >
      {index + 1}
      {#if rating}
        <span class="rating" aria-hidden="true">{'★'.repeat(rating)}</span>
      {/if}
      {#if (index + 1) % 4 === 0}
        <!-- eslint-disable-next-line svelte/no-at-html-tags -- 内置奖励图标 -->
        {@html earned ? treasureSvg(island, group) : chest}
      {/if}
    </button>
  {/each}
</div>

<style>
  .scene {
    position: relative;
    width: 100%;
    height: 100%;
    container-type: size;
    isolation: isolate;
    overflow: hidden;
  }
  .landscape {
    display: block;
    width: 100%;
    height: 100%;
  }
  .crew {
    --mascot-size: min(16cqw, 50cqh);
    position: absolute;
    left: 88.44%;
    top: 75%;
    translate: -50% -87%;
    line-height: 0;
    pointer-events: none;
  }
  .stop {
    position: absolute;
    translate: -50% -50%;
    width: min(4.96cqw, 16cqh);
    aspect-ratio: 1;
    padding: 0;
    display: grid;
    place-items: center;
    border: clamp(2px, 0.16em, 3.6px) solid var(--ink);
    border-radius: 50%;
    font: 850 clamp(12px, min(1.98cqw, 6.4cqh), 22px)/1 system-ui;
    background: #fffdf3;
    color: var(--ink);
    box-shadow:
      0 0.21em var(--ink),
      inset 0 -0.24em #e7e0cd;
  }
  .stop:disabled {
    cursor: default;
    opacity: 1;
  }
  .stop:enabled:hover:not([aria-current]) {
    scale: 1.09;
    z-index: 3;
  }
  .stop:focus-visible {
    outline: 3px solid #1559af;
    outline-offset: 4px;
  }
  .stop.done {
    background: #107e65;
    color: #fff;
    box-shadow:
      0 0.21em var(--ink),
      inset 0 -0.24em #065f57;
  }
  .stop.locked {
    background: #f4f1e7;
    color: #666474;
    border-color: #625e66;
    box-shadow:
      0 0.18em #625e66,
      inset 0 -0.24em #d8d5cc;
  }
  .stop.locked::after {
    content: '';
    position: absolute;
    right: -0.18em;
    bottom: -0.05em;
    width: 0.61em;
    height: 0.5em;
    background: #625e66;
    border-radius: 0.1em;
    box-shadow: 0 0 0 1px #fffdf3;
  }
  .stop.locked::before {
    content: '';
    position: absolute;
    bottom: 0.38em;
    right: -0.09em;
    width: 0.45em;
    height: 0.4em;
    border: max(1.4px, 0.09em) solid #625e66;
    border-radius: 0.32em 0.32em 0 0;
  }
  .rating {
    position: absolute;
    top: 81%;
    padding: 0.1em 0.36em 0.22em;
    background: var(--ink);
    border: 1px solid #fff;
    border-radius: 2em;
    color: #ffd459;
    font-size: 0.62em;
    line-height: 1;
    white-space: nowrap;
  }
  .stop.done:not(.rated)::after {
    content: '✓';
    position: absolute;
    display: grid;
    place-items: center;
    bottom: -18%;
    right: -18%;
    border: 1.5px solid var(--ink);
    border-radius: 50%;
    width: 39%;
    height: 39%;
    font-size: 0.64em;
    color: #115540;
    background: #ebffdf;
  }
  .stop[aria-current] {
    z-index: 2;
    scale: 1.17;
    background: #ffc94e;
    color: var(--ink);
    box-shadow:
      0 0.21em var(--ink),
      inset 0 -0.24em #fda625,
      0 0 0 0.18em #fffdf7;
  }
  .stop[aria-current]:not(.reward)::before {
    content: '';
    position: absolute;
    top: -1.23em;
    width: 0.98em;
    height: 0.75em;
    background: var(--ink);
    clip-path: polygon(0 0, 100% 0, 50% 100%);
  }
  .stop :global(svg) {
    position: absolute;
    bottom: 103%;
    width: min(3.8cqw, 12.9cqh);
    height: auto;
    pointer-events: none;
    filter: drop-shadow(0 1px 0 white);
  }
  .moving .stop {
    transition: scale 0.14s;
  }
  .moving .stop[aria-current]::before {
    animation: nod 1.8s ease-in-out infinite;
  }
  .moving .boat {
    transition: transform 0.29s ease-out;
  }
  .moving .sway {
    animation: sail 3.7s ease-in-out infinite;
  }
  @keyframes nod {
    50% {
      transform: translateY(-2px);
    }
  }
  @keyframes sail {
    50% {
      transform: translateY(-3px) rotate(-5deg);
    }
  }

  .stop:not(:disabled),
  .stop.locked {
    min-width: 40px;
  }
  @container (max-width:720px) {
    .stop {
      font-size: 14px;
    }
  }
</style>
