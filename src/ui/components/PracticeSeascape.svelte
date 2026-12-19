<!-- 英文、中文和加练共用的小八背景。地标在两侧，题面、手势和键盘不参与背景布局。by AI.Coding -->
<script lang="ts">
  import { landmarks, vessel } from '../art/island-art';
  import { islandPalette } from '../art/island-palette';
  import { islandAppearance } from '../island-appearance';
  import { app } from '../state.svelte';
  import BackgroundEffect from './BackgroundEffect.svelte';

  const island = $derived(islandAppearance(app.profile?.islandStyle).island);
  const effect = $derived(app.profile?.settings.wear?.effect);
</script>

{#if island !== undefined || effect}
  {@const palette = islandPalette(island ?? 0)}
  <div
    class="seascape"
    aria-hidden="true"
    style:--sky={palette.sky}
    style:--water={palette.sea}
    style:--foam={palette.foam}
  >
    {#if island !== undefined}
      <div class="wash"></div>
      <div class="horizon">
        <svg viewBox="0 0 400 170" class="coast" stroke-linecap="round" stroke-linejoin="round">
          <path
            d="M10 64q-3-16 18-15 13-35 40-12 16-5 20 11 17 1 17 16Z"
            fill="white"
            opacity=".8"
          />
          <ellipse cx="171" cy="136" rx="139" ry="28" fill={palette.foam} />
          <g stroke="var(--ink)" stroke-width="3.8">
            <path
              d="M49 133C46 116 97 100 130 103Q160 89 220 103C297 104 341 145 238 149Q194 160 129 151Q49 153 49 133Z"
              fill={palette.sand}
            />
            <path
              d="M49 125C46 108 97 92 130 95Q160 81 220 95C297 96 341 137 238 141Q194 152 129 143Q49 145 49 125Z"
              fill={palette.grass}
            />
            <path d="M302 43q9-1 13 9 4-10 13-9m24 22q6-1 10 7 4-8 10-7" fill="none" />
          </g>
          <g transform="translate(169 121) scale(.9)">
            <!-- eslint-disable-next-line svelte/no-at-html-tags -- 试装间的内置地标 -->
            {@html landmarks[island]}
          </g>
          <path
            d="M305 130q12 11 24 0 12 11 24 0M13 110q7 7 14 0 7 7 14 0"
            fill="none"
            stroke="#fff"
            stroke-width="4"
            opacity=".78"
          />
        </svg>
        <svg viewBox="0 0 400 170" class="voyage" stroke-linecap="round">
          <circle cx="309" cy="62" r="44" fill="#ffe8a2" stroke="#fff8d5" stroke-width="7" />
          <path
            d="M248 95q-4-14 23-18 8-29 43-12 14-3 23 11 37 0 44 19Z"
            fill="white"
            opacity=".87"
          />
          <ellipse cx="145" cy="136" rx="68" ry="10" fill={palette.foam} />
          <g transform="translate(145 118) scale(2)">
            <!-- eslint-disable-next-line svelte/no-at-html-tags -- 试装间的内置载具 -->
            {@html vessel(island)}
          </g>
          <path
            d="M223 122q9 8 18 0 9 8 18 0M315 147q13 11 26 0 13 11 26 0M15 151q8 7 16 0 8 7 16 0"
            fill="none"
            stroke="#fff"
            stroke-width="4"
            opacity=".78"
          />
        </svg>
      </div>
    {/if}
    {#if effect}
      <BackgroundEffect {effect} animated={app.profile?.settings.animations !== false} />
    {/if}
  </div>
{/if}

<style>
  /* 用现有提示区作画框，原装档案不生成背景或更改定位。 */
  :global(#practice .stage):has(> .seascape),
  :global(#practice .warmup):has(> .seascape) {
    position: relative;
  }
  .seascape {
    position: absolute;
    inset: 0;
    z-index: -1;
    margin: auto;
    max-width: var(--page);
    max-height: 218px;
    pointer-events: none;
  }
  .wash {
    position: fixed;
    inset: 0;
    background: linear-gradient(
      to bottom,
      color-mix(in srgb, var(--sky) 24%, var(--card)),
      var(--card) 26%,
      var(--card) 49%,
      color-mix(in srgb, var(--foam) 34%, var(--card)) 82%,
      color-mix(in srgb, var(--water) 52%, var(--card))
    );
  }
  .horizon {
    position: absolute;
    inset: 0;
    display: flex;
    justify-content: space-between;
    align-items: center;
    border-radius: 22px;
    background:
      radial-gradient(ellipse 33% 110% at 50% 53%, #fff6, transparent),
      linear-gradient(var(--sky) 57%, var(--water) 57%);
    box-shadow:
      inset 0 0 0 var(--bw) var(--ink),
      0 3px var(--ink);
  }
  .horizon svg {
    width: 25%;
    height: 100%;
  }
  /* 高对比模式保留纯色阅读背景。 */
  @media (forced-colors: active), (prefers-contrast: more) {
    .seascape {
      display: none;
    }
  }
</style>
