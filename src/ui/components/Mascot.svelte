<!-- 小八：cheer 变化时跳一下 -->
<script lang="ts">
  import { prefersReducedMotion } from 'svelte/motion';
  import type { Wear } from '../../engine/combo';
  import { mascotSvg } from '../art';
  import { app } from '../state.svelte';

  let {
    cheer = 0,
    wave = 0,
    starry = false,
    animated = true,
    size = 120,
    dressed = true,
    previewWear,
  }: {
    cheer?: number;
    wave?: number;
    starry?: boolean;
    animated?: boolean;
    size?: number;
    dressed?: boolean;
    previewWear?: Wear;
  } = $props();

  let svg = $state<SVGSVGElement>();
  const moving = $derived(
    animated && app.profile?.settings.animations !== false && !prefersReducedMotion.current,
  );
  const wear = $derived(previewWear ?? (dressed ? app.profile?.settings.wear : undefined));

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
  <!-- 头饰和道具叠在小八原来的 SVG 上，保持触手反馈。 -->
  <g data-head={wear?.head} stroke="var(--ink)" stroke-width="2.5" stroke-linejoin="round">
    {#if wear?.head === 'straw-hat'}
      <path d="M40 25 44 10Q60 1 76 10L80 25Z" fill="#ffcf76" />
      <ellipse cx="60" cy="26" rx="34" ry="6" fill="#ffdf96" />
      <path d="M42 20Q60 23 78 20" stroke="#a8473b" stroke-width="5" fill="none" />
    {:else if wear?.head === 'crown'}
      <path d="M39 9 51 17 60 4 69 17 81 9 77 28H43Z" fill="#ffd45e" />
      <circle cx="60" cy="21" r="3.5" fill="#ed696f" />
    {:else if wear?.head === 'bow'}
      <path d="M77 19Q65 5 64 15L65 28Q67 32 77 23 93 32 93 24L95 13Q93 7 77 19Z" fill="#ec79ad" />
      <circle cx="78" cy="21" r="4.5" fill="#ffd2e7" />
    {:else if wear?.head === 'goggles'}
      <path d="M23 49h74" stroke="#3982a2" stroke-width="6" />
      <rect x="32" y="38" width="24" height="23" rx="9" fill="#a8ebff" fill-opacity="0.55" />
      <rect x="64" y="38" width="24" height="23" rx="9" fill="#a8ebff" fill-opacity="0.55" />
    {/if}
  </g>
  <g data-prop={wear?.prop} stroke="var(--ink)" stroke-width="2.5" stroke-linejoin="round">
    {#if wear?.prop === 'scarf'}
      <path
        d="M33 76Q60 87 87 76L85 85Q78 89 70 89L74 105 63 108 58 90Q42 90 35 85Z"
        fill="#89c8ef"
      />
      <path d="m63 100 9-3" stroke="#eef9ff" />
    {:else if wear?.prop === 'star-wand'}
      <path d="m93 95 12-30" stroke-width="5" stroke-linecap="round" />
      <path d="m105 50 3 7 8 1-6 5 2 8-7-4-7 4 2-8-6-5 8-1Z" fill="#ffd45e" />
    {:else if wear?.prop === 'headphones'}
      <!-- 耳机挂在颈下，给头饰和潜水镜留出位置。 -->
      <path d="M33 76C37 108 83 108 87 76" stroke="#484469" stroke-width="5" fill="none" />
      <rect
        x="33"
        y="77"
        width="14"
        height="19"
        rx="5"
        fill="#a79ae5"
        transform="rotate(-25 40 86)"
      />
      <rect
        x="73"
        y="77"
        width="14"
        height="19"
        rx="5"
        fill="#a79ae5"
        transform="rotate(25 80 86)"
      />
    {:else if wear?.prop === 'swim-ring'}
      <path d="M22 75C3 103 117 103 98 75L94 82C80 96 40 96 26 82Z" fill="#ffb65f" />
      <path d="m35 87-5 7m51-6 6 7" stroke="#fff2e3" stroke-width="5" />
    {/if}
  </g>
</svg>

<style>
  .mascot.still,
  .mascot.still :global(.arm) {
    animation: none;
  }
</style>
