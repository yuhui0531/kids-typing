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

  let {
    platform,
    target = undefined,
    shift = undefined,
    flash = undefined,
    heat = undefined,
    hands,
  }: {
    platform: Platform;
    target?: string;
    shift?: string;
    /** 按键反馈：n 变化时重新触发动画 */
    flash?: { code: string; ok: boolean; n: number };
    heat?: Record<string, number>;
    hands?: Snippet;
  } = $props();

  let shiftDown = $state(false);
  function trackShift(event: KeyboardEvent) {
    if (!heat) shiftDown = event.shiftKey;
  }

  const layout = $derived(rows(platform));
  let shown = $state<{ code: string; ok: boolean } | null>(null);
  $effect(() => {
    if (!flash) return;
    shown = { code: flash.code, ok: flash.ok };
    const t = setTimeout(() => (shown = null), flash.ok ? 90 : 300);
    return () => clearTimeout(t);
  });
</script>

<svelte:window onkeydown={trackShift} onkeyup={trackShift} onblur={() => (shiftDown = false)} />

<div class="kb" class:heat={!!heat}>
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
        </div>
      {/each}
      {#if homeRow}
        {@render hands?.()}
      {/if}
    </div>
  {/each}
</div>

<style>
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
