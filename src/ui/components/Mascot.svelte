<!-- 小八：cheer 变化时跳一下 -->
<script lang="ts">
  import { prefersReducedMotion } from 'svelte/motion';
  import { mascotSvg } from '../art';

  let {
    cheer = 0,
    wave = 0,
    starry = false,
    animated = true,
    size = 120,
  }: {
    cheer?: number;
    wave?: number;
    starry?: boolean;
    animated?: boolean;
    size?: number;
  } = $props();

  let svg = $state<SVGSVGElement>();
  const moving = $derived(animated && !prefersReducedMotion.current);

  // 单独重播庆祝和挥手，不销毁 SVG，也不停止触手平时的摆动。
  $effect(() => {
    if (!svg || !moving || !cheer) return;
    const hop = svg.animate(
      [
        { transform: 'none' },
        { transform: 'translateY(-14px) rotate(-4deg)' },
        { transform: 'none' },
      ],
      { duration: 500, easing: 'ease', iterations: 2 },
    );
    return () => hop.cancel();
  });

  $effect(() => {
    if (!svg || !moving || !wave) return;
    const waves = Array.from(svg.querySelectorAll('.arm'), (arm) =>
      arm.animate(
        [
          { transform: 'rotate(0deg)', offset: 0 },
          { transform: 'rotate(-19deg)', offset: 0.38 },
          { transform: 'rotate(11deg)', offset: 0.7 },
          { transform: 'rotate(0deg)', offset: 1 },
        ].map((frame) => ({ ...frame, transformBox: 'fill-box', transformOrigin: '50% 0' })),
        { duration: 400, easing: 'ease-out' },
      ),
    );
    return () => waves.forEach((animation) => animation.cancel());
  });
</script>

<svg
  bind:this={svg}
  class="mascot"
  class:still={!moving}
  viewBox="0 0 120 120"
  style:width="{size}px"
  style:height="{size}px"
  aria-hidden="true"
>
  <!-- eslint-disable-next-line svelte/no-at-html-tags -- 内置常量 SVG -->
  {@html mascotSvg}
  {#if starry}
    {#each [46, 74] as eye (eye)}
      <path
        d="M0 -8 2.4 -2.7 8 -2.1 3.8 1.8 5 7.7 0 4.7 -5 7.7 -3.8 1.8 -8 -2.1 -2.4 -2.7Z"
        transform="translate({eye} 50)"
        fill="#FFD055"
        stroke="var(--ink)"
        stroke-width="1.5"
      />
    {/each}
  {/if}
</svg>

<style>
  .mascot.still,
  .mascot.still :global(.arm) {
    animation: none;
  }
</style>
