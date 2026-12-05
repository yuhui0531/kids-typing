<!-- 小八：cheer 变化时跳一下，wave 变化时用触手根部作旋转轴。by AI.Coding -->
<script lang="ts">
  import { prefersReducedMotion } from 'svelte/motion';
  import type { Wear } from '../../engine/combo';
  import { holdingArm, mascotArms, mascotFaceSvg, mascotPalettes } from '../art';
  import { app } from '../state.svelte';
  import WearIcon from './WearIcon.svelte';

  let {
    cheer = 0,
    cheerRepeats = 2,
    wave = 0,
    starry = false,
    animated = true,
    size = 120,
    dressed = true,
    previewWear,
    portrait = false,
    roomy = false,
  }: {
    cheer?: number;
    cheerRepeats?: number;
    wave?: number;
    starry?: boolean;
    animated?: boolean;
    size?: number;
    dressed?: boolean;
    previewWear?: Wear;
    portrait?: boolean;
    roomy?: boolean;
  } = $props();

  let svg = $state<SVGSVGElement>();
  const moving = $derived(
    animated && app.profile?.settings.animations !== false && !prefersReducedMotion.current,
  );
  const wear = $derived(previewWear ?? (dressed ? app.profile?.settings.wear : undefined));
  const palette = $derived(wear?.color && mascotPalettes[wear.color]);

  // 单独重播庆祝和挥手，不销毁 SVG，也不停止触手平时的摆动。
  $effect(() => {
    if (!svg || !moving || !cheer) return;
    const hop = svg.animate(
      [
        { transform: 'none' },
        { transform: 'translateY(-14px) rotate(-4deg)' },
        { transform: 'none' },
      ],
      { duration: 500, easing: 'ease', iterations: cheerRepeats },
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
        ],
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
  viewBox={portrait ? '15 12 90 80' : roomy || wear?.hand ? '-12 -8 151 132' : '0 0 120 120'}
  style:width="{size}px"
  style:height="{size}px"
  style:--mascot-body={palette?.body}
  aria-hidden="true"
>
  {#if !portrait}
    {#each mascotArms as arm, index (arm.rootX)}
      <g class="arm" style:--arm-root-x="{arm.rootX}px">
        <path d={arm.path} stroke="var(--ink)" stroke-width="13" />
        <path d={arm.path} stroke={palette?.arm ?? `var(--${arm.color})`} stroke-width="8" />
        {#if index === holdingArm && wear?.hand}
          <!-- 道具和触手用同一个旋转轴，握住的位置随挥手一起移动。 -->
          <WearIcon slot="hand" id={wear.hand} />
          <ellipse cx="112" cy="91" rx="2.6" ry="3.3" fill={palette?.arm ?? 'var(--pinky)'} />
        {/if}
      </g>
    {/each}
  {/if}
  <!-- eslint-disable-next-line svelte/no-at-html-tags -- 内置常量 SVG -->
  {@html mascotFaceSvg}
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
  {#if !portrait}
    <WearIcon slot="neck" id={wear?.neck} />
    <WearIcon slot="face" id={wear?.face} />
    <WearIcon slot="head" id={wear?.head} />
  {/if}
</svg>

<style>
  .arm > path {
    fill: none;
    stroke-linecap: round;
  }
  .mascot.still,
  .mascot.still .arm {
    animation: none;
  }
</style>
