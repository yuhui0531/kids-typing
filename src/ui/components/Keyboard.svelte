<!-- 虚拟键盘：手指分色、F/J 凸点、目标高亮；传 heat 时兼作热力图 -->
<script lang="ts" module>
  import { fingerFor, type Platform } from '../../engine/fingers';
  import { rows } from '../../engine/layout';

  export function fingerAttr(code: string): string {
    if (/^(Control|Alt|Meta)/.test(code)) return '';
    const f = fingerFor(code);
    if (!f) return '';
    return f.kind === 'thumb' ? 'th' : f.hand.toLowerCase() + f.kind[0];
  }

  /** 0 = 很熟（绿）→ 1 = 要加油（红） */
  export const heatColor = (v: number) =>
    v < 0.5
      ? `color-mix(in srgb,#7ED6A6 ${100 - v * 200}%,#FFE07A)`
      : `color-mix(in srgb,#FFE07A ${200 - v * 200}%,#FF8C7A)`;
</script>

<script lang="ts">
  import type { Snippet } from 'svelte';
  import { app } from '../state.svelte';

  let {
    platform,
    target = undefined,
    shift = undefined,
    flash = undefined,
    shiftCue = undefined,
    frenzy = false,
    animated = true,
    heat = undefined,
    hands,
  }: {
    platform: Platform;
    target?: string;
    shift?: string;
    /** 按键反馈：n 变化时重新触发动画 */
    flash?: { code: string; ok: boolean; n: number; spark?: boolean };
    shiftCue?: { code: string; n: number };
    frenzy?: boolean;
    animated?: boolean;
    heat?: Record<string, number>;
    hands?: Snippet;
  } = $props();

  let shiftDown = $state(false);
  function trackShift(event: KeyboardEvent) {
    if (!heat) shiftDown = event.shiftKey;
  }

  const layout = $derived(rows(platform));
  const theme = $derived(heat ? undefined : app.profile?.settings.wear?.keycap);
  let shown = $state<{ code: string; ok: boolean } | null>(null);
  $effect(() => {
    if (!flash) return;
    shown = { code: flash.code, ok: flash.ok };
    const t = setTimeout(() => (shown = null), flash.ok ? 90 : 300);
    return () => clearTimeout(t);
  });
  let shownShift = $state<string>();
  // 正确侧的 Shift 提示和真实按键的反馈可以同时出现。
  $effect(() => {
    if (!shiftCue) {
      shownShift = undefined;
      return;
    }
    shownShift = shiftCue.code;
    const t = setTimeout(() => (shownShift = undefined), 420);
    return () => clearTimeout(t);
  });
</script>

<svelte:window onkeydown={trackShift} onkeyup={trackShift} onblur={() => (shiftDown = false)} />

<div class="kb" class:heat={!!heat} class:still={!animated} class:frenzy data-keycap={theme}>
  {#if frenzy && animated}
    <div class="glow" aria-hidden="true"><i></i><i></i></div>
  {/if}
  {#each layout as row, ri (ri)}
    {@const homeRow = hands && row[0]?.code === 'CapsLock'}
    <div
      class="row"
      class:home-row={homeRow}
      style:grid-template-columns={homeRow
        ? row.map((k) => `[${k.code}] minmax(0, ${k.w}fr)`).join(' ')
        : undefined}
    >
      {#each row as k (k.code)}
        <div
          class="k"
          class:mod={k.mod}
          class:bump={k.code === 'KeyF' || k.code === 'KeyJ'}
          class:target={!heat && (k.code === target || k.code === shift)}
          class:hit={shown?.ok && shown.code === k.code}
          class:wrong={shown && !shown.ok && shown.code === k.code}
          data-code={k.code}
          data-f={fingerAttr(k.code)}
          style:--w={k.w}
          style:background={heat?.[k.code] !== undefined ? heatColor(heat[k.code]!) : undefined}
        >
          {#if k.shifted}
            {@const useShift = !heat && (shiftDown || (k.code === target && !!shift))}
            <span class="legend upper" class:primary-legend={useShift}>{k.shifted}</span>
            <span class="legend lower" class:primary-legend={!useShift}>{k.label}</span>
          {:else}
            {k.label}
          {/if}
          {#if shownShift === k.code && shiftCue}
            {#key shiftCue.n}<span class="shift-cue" aria-hidden="true"></span>{/key}
          {/if}
          {#if animated && flash?.spark && flash.code === k.code}
            {#key flash.n}
              <span class="sparks" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
            {/key}
          {/if}
        </div>
      {/each}
      {#if homeRow}
        {@render hands?.()}
      {/if}
    </div>
  {/each}
</div>

<style>
  .shift-cue {
    position: absolute;
    inset: 1px;
    border: 3px solid #cb7400;
    border-radius: inherit;
    pointer-events: none;
  }
  .kb:not(.still) .shift-cue {
    animation: shift-cue 420ms ease-out both;
  }
  @keyframes shift-cue {
    from {
      opacity: 1;
    }
    to {
      opacity: 0;
    }
  }
  /* 保留手指分色与目标、击中和错键的高亮。 */
  [data-keycap]:not([data-keycap='rainbow-candy']) .k:not(.target, .hit, .wrong) {
    background: color-mix(in srgb, var(--c) 28%, var(--cap-tint));
  }
  [data-keycap='rainbow-candy'] .k[data-f]:not([data-f=''], .target, .hit, .wrong) {
    background: color-mix(in srgb, var(--c) 70%, #fff);
  }
  .kb.frenzy {
    position: relative;
  }
  .glow {
    position: absolute;
    inset: -4px;
    overflow: hidden;
    border-radius: inherit;
    pointer-events: none;
  }
  .glow i {
    position: absolute;
    inset: 0 0 auto;
    height: 4px;
    background: radial-gradient(ellipse at center, var(--ring), var(--pinky) 10%, transparent 32%);
    animation: shimmer 1.8s linear infinite;
  }
  .glow i + i {
    inset: auto 0 0;
    animation-direction: reverse;
  }
  @keyframes shimmer {
    from {
      transform: translateX(-70%);
    }
    to {
      transform: translateX(70%);
    }
  }
  /* 火花沿键帽边缘散开，字母和重复按同一个目标键时的提示仍可见。 */
  .sparks {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }
  .sparks i {
    position: absolute;
    width: 5px;
    height: 5px;
    border-radius: 1px;
    background: var(--c);
    animation: spark 320ms ease-out both;
    --dx: -4px;
    --dy: -5px;
  }
  .sparks i:nth-child(1) {
    top: 2px;
    left: 2px;
  }
  .sparks i:nth-child(2) {
    top: 2px;
    right: 2px;
    --dx: 4px;
  }
  .sparks i:nth-child(3) {
    bottom: 2px;
    left: 2px;
    --dy: 5px;
  }
  .sparks i:nth-child(4) {
    bottom: 2px;
    right: 2px;
    --dx: 4px;
    --dy: 5px;
  }
  @keyframes spark {
    from {
      transform: scale(0.7);
    }
    to {
      opacity: 0;
      transform: translate(var(--dx), var(--dy)) rotate(45deg);
    }
  }
  .still .k {
    animation: none;
    transition: none;
  }
  .legend {
    position: absolute;
    font-size: 0.72em;
    line-height: 1;
    opacity: 0.7;
    -webkit-text-stroke: 0;
  }
  .upper {
    top: 5%;
    left: 14%;
  }
  .lower {
    bottom: 5%;
    right: 14%;
  }
  .primary-legend {
    font-size: 0.9em;
    opacity: 1;
  }
  .target .primary-legend {
    -webkit-text-stroke: 2px white;
    paint-order: stroke fill;
  }
</style>
