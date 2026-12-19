<!-- 小八：cheer 变化时跳一下，wave 变化时用触手根部作旋转轴。by AI.Coding -->
<script lang="ts">
  import { prefersReducedMotion } from 'svelte/motion';
  import type { Wear } from '../../engine/combo';
  import { DEFAULT_ARM, holdingArm, mascotArms, mascotFaceSvg, mascotPalettes } from '../art';
  import { costumeAccessoryArt, islandCostumes, type IslandCostume } from '../art/island-mascots';
  import { mascotPoses } from '../art/mascot-poses';
  import { islandAppearance } from '../island-appearance';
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
    mascotPreview,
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
    /** 指定试穿款，-1 显示原始小八。未指定时跟随当前档案。 */
    mascotPreview?: number;
    portrait?: boolean;
    roomy?: boolean;
  } = $props();

  let svg = $state<SVGSVGElement>();
  const mascotId = $props.id();
  const gripMaskId = `${mascotId}-grip`;
  const gripPath = 'M108.5 92.5q1-6 5.5-5.5 4 1 2 5-2 3.5-5.5 2.5';
  const moving = $derived(
    animated && app.profile?.settings.animations !== false && !prefersReducedMotion.current,
  );
  const wear = $derived(previewWear ?? (dressed ? app.profile?.settings.wear : undefined));
  const pose = $derived(portrait ? undefined : wear?.pose);
  const poseArt = $derived(pose ? mascotPoses[pose] : undefined);
  const costume = $derived.by((): IslandCostume | undefined => {
    if (mascotPreview !== undefined) return islandCostumes[mascotPreview];
    if (!dressed || !app.profile) return undefined;
    return islandCostumes[islandAppearance(app.profile.islandStyle).mascot ?? -1];
  });
  const palette = $derived(wear?.color ? mascotPalettes[wear.color] : costume);
  // 脸饰和普通帽子可以独立混搭，罩住脸部的套装头盔仍给单件眼镜让位。
  const head = $derived(!wear?.head && (!wear?.face || !costume?.coversFace) && costume?.head);
  const tallHead = $derived(!!head || (!!wear?.head && costumeAccessoryArt.has(wear.head)));
  const extent = $derived(
    mascotPreview !== undefined ? `var(--mascot-size, ${size}px)` : `${size}px`,
  );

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

{#snippet artwork()}
  {#if !portrait}
    {#each poseArt?.arms ?? mascotArms as posedArm, index (posedArm.rootX)}
      {@const arm = index === holdingArm && wear?.hand ? mascotArms[holdingArm]! : posedArm}
      <g class="arm" class:staggered={index % 2 === 1} style:--arm-root-x="{arm.rootX}px">
        <path
          d={arm.path}
          fill={palette?.arm ?? DEFAULT_ARM}
          stroke="var(--ink)"
          stroke-width="2.6"
          stroke-linejoin="round"
        />
        {#if arm.back}
          <path d={arm.path} fill="#000" opacity=".08" />
        {/if}
        {#each arm.suckers as s, i (i)}
          <circle cx={s.x} cy={s.y} r={s.r} fill="#fff" opacity=".6" />
        {/each}
        {#if index === holdingArm && wear?.hand}
          <path
            d={gripPath}
            fill={palette?.arm ?? DEFAULT_ARM}
            stroke="var(--ink)"
            stroke-width="2.2"
            stroke-linejoin="round"
          />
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
    {#if costume}
      <g stroke="var(--ink)" stroke-width="2.35" stroke-linejoin="round" stroke-linecap="round">
        {#if head}
          <!-- eslint-disable-next-line svelte/no-at-html-tags -- 内置小八头饰 -->
          {@html head}
        {/if}
        {#if !wear?.face && costume.face}
          <!-- eslint-disable-next-line svelte/no-at-html-tags -- 内置小八脸饰 -->
          {@html costume.face}
        {/if}
      </g>
    {/if}
    <WearIcon slot="face" id={wear?.face} />
    <WearIcon slot="head" id={wear?.head} />
    <!-- 默认领饰和单件领饰都在头饰之后绘制，显示于头饰前方。 -->
    {#if costume && !wear?.neck}
      <g stroke="var(--ink)" stroke-width="2.35" stroke-linejoin="round" stroke-linecap="round">
        <!-- eslint-disable-next-line svelte/no-at-html-tags -- 内置小八领饰 -->
        {@html costume.neck}
      </g>
    {/if}
    <WearIcon slot="neck" id={wear?.neck} />
    <!-- 仅饰品画在最前层。遮罩在道具上让出原来的抓握轮廓，保留触手所在的图层。 -->
    <g
      class="arm hand-layer"
      class:staggered={holdingArm % 2 === 1}
      style:--arm-root-x="{mascotArms[holdingArm]!.rootX}px"
    >
      {#if wear?.hand}
        <defs>
          <mask id={gripMaskId} maskUnits="userSpaceOnUse" x="94" y="12" width="52" height="88">
            <rect x="94" y="12" width="52" height="88" fill="#fff" />
            <path
              d={gripPath}
              fill="#000"
              stroke="#000"
              stroke-width="2.2"
              stroke-linejoin="round"
            />
          </mask>
        </defs>
        <g mask="url(#{gripMaskId})">
          <WearIcon slot="hand" id={wear.hand} />
        </g>
      {/if}
    </g>
  {/if}
{/snippet}

{#snippet positionedArtwork()}
  <!-- 倾斜时让身体、饰品和握持遮罩走同一个变换。 -->
  <g transform={poseArt?.tilt ? `rotate(${poseArt.tilt} 60 70)` : undefined}>
    {@render artwork()}
  </g>
{/snippet}

<svg
  bind:this={svg}
  class="mascot"
  class:still={!moving}
  class:regular={!portrait && !roomy}
  data-pose={pose}
  viewBox={portrait
    ? '15 12 90 80'
    : roomy
      ? tallHead
        ? '-12 -14 151 138'
        : '-12 -8 151 132'
      : '0 0 120 120'}
  style:width={extent}
  style:height={extent}
  style:--mascot-body={palette?.body}
  aria-hidden="true"
>
  {#if portrait || roomy}
    {@render positionedArtwork()}
  {:else if tallHead}
    <!-- 试装头饰需要多留 8 个单位，原有装扮保持原绘制区域。 -->
    <svg x="-12" y="-14" width="160" height="140" viewBox="0 0 160 140">
      <g transform="translate(12 14)">
        {@render positionedArtwork()}
      </g>
    </svg>
  {:else}
    <svg x="-12" y="-6" width="160" height="132" viewBox="0 0 160 132">
      <g transform="translate(12 6)">
        {@render positionedArtwork()}
      </g>
    </svg>
  {/if}
</svg>

<style>
  .mascot.regular {
    overflow: visible;
  }
  .mascot.still,
  .mascot.still .arm {
    animation: none;
  }
</style>
