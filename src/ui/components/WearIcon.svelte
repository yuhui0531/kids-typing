<!-- 衣橱装扮的 SVG 片段，沿用小八的坐标。by AI.Coding -->
<script module lang="ts">
  import type { Wear } from '../../engine/combo';

  type WearId = NonNullable<Wear['head'] | Wear['prop']>;

  // 货架按各件装扮的边界取景，留出描边空间。
  export const wearViewBoxes: Record<WearId, string> = {
    'straw-hat': '22 1 76 36',
    crown: '34 0 52 33',
    bow: '55 3 49 35',
    goggles: '19 33 82 33',
    scarf: '29 72 62 40',
    'star-wand': '83 42 42 63',
    headphones: '27 72 66 34',
    'swim-ring': '15 72 90 31',
  };
</script>

<script lang="ts">
  let { id, slot }: { id?: WearId; slot: 'head' | 'prop' } = $props();
</script>

<g
  data-head={slot === 'head' ? id : undefined}
  data-prop={slot === 'prop' ? id : undefined}
  stroke="var(--ink)"
  stroke-width="2.5"
  stroke-linejoin="round"
>
  {#if id === 'straw-hat'}
    <path d="M40 25 44 10Q60 1 76 10L80 25Z" fill="#ffcf76" />
    <ellipse cx="60" cy="26" rx="34" ry="6" fill="#ffdf96" />
    <path d="M42 20Q60 23 78 20" stroke="#a8473b" stroke-width="5" fill="none" />
  {:else if id === 'crown'}
    <path d="M39 9 51 17 60 4 69 17 81 9 77 28H43Z" fill="#ffd45e" />
    <circle cx="60" cy="21" r="3.5" fill="#ed696f" />
  {:else if id === 'bow'}
    <path d="M77 19Q65 5 64 15L65 28Q67 32 77 23 93 32 93 24L95 13Q93 7 77 19Z" fill="#ec79ad" />
    <circle cx="78" cy="21" r="4.5" fill="#ffd2e7" />
  {:else if id === 'goggles'}
    <path d="M23 49h74" stroke="#3982a2" stroke-width="6" stroke-linecap="round" />
    <rect x="32" y="38" width="24" height="23" rx="9" fill="#a8ebff" fill-opacity="0.55" />
    <rect x="64" y="38" width="24" height="23" rx="9" fill="#a8ebff" fill-opacity="0.55" />
  {:else if id === 'scarf'}
    <path
      d="M33 76Q60 87 87 76L85 85Q78 89 70 89L74 105 63 108 58 90Q42 90 35 85Z"
      fill="#89c8ef"
    />
    <path d="m63 100 9-3" stroke="#eef9ff" />
  {:else if id === 'star-wand'}
    <path d="m93 95 12-30" stroke-width="5" stroke-linecap="round" />
    <path d="m105 50 3 7 8 1-6 5 2 8-7-4-7 4 2-8-6-5 8-1Z" fill="#ffd45e" />
  {:else if id === 'headphones'}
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
    <rect x="73" y="77" width="14" height="19" rx="5" fill="#a79ae5" transform="rotate(25 80 86)" />
  {:else if id === 'swim-ring'}
    <path d="M22 75C3 103 117 103 98 75L94 82C80 96 40 96 26 82Z" fill="#ffb65f" />
    <path d="m35 87-5 7m51-6 6 7" stroke="#fff2e3" stroke-width="5" />
  {/if}
</g>
