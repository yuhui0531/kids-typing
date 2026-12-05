<!-- 小八与货架共用装扮形状，只有货架大卡片固定描边。by AI.Coding -->
<script module lang="ts">
  import type { Wear } from '../../engine/combo';

  type ArtSlot = 'head' | 'face' | 'neck' | 'hand';
  type WearId = NonNullable<Wear[ArtSlot]>;

  // 用同一套小八坐标取景，给独立展示的描边留出空间。
  export const wearViewBoxes: Record<WearId, string> = {
    'straw-hat': '19 0 82 39',
    crown: '32 -2 56 36',
    bow: '54 3 49 33',
    headphones: '9 1 102 65',
    'pirate-hat': '20 -4 80 42',
    'flower-crown': '22 7 76 31',
    goggles: '17 32 86 34',
    'round-glasses': '16 33 88 32',
    'heart-sunglasses': '17 33 86 33',
    scarf: '25 70 71 38',
    'swim-ring': '11 69 98 38',
    'bow-tie': '36 71 48 26',
    'pearl-necklace': '25 67 70 34',
    'star-wand': '103 44 31 53',
    balloon: '104 17 34 81',
    'ice-cream': '98 46 36 47',
  };
</script>

<script lang="ts">
  let { id, slot, shelf = false }: { id?: WearId; slot?: ArtSlot; shelf?: boolean } = $props();
</script>

{#if id}
  <g
    class="wear-icon"
    class:shelf
    data-head={slot === 'head' ? id : undefined}
    data-face={slot === 'face' ? id : undefined}
    data-neck={slot === 'neck' ? id : undefined}
    data-hand={slot === 'hand' ? id : undefined}
    stroke="var(--ink)"
    stroke-width="3"
    stroke-linecap="round"
    stroke-linejoin="round"
  >
    {#if id === 'straw-hat'}
      <path d="M37 26Q41 7 48 7Q60 4 72 7Q79 8 83 26Z" fill="#ffcf76" />
      <path d="m40 18q20 5 40 0l3 8H37Z" fill="#ea7766" />
      <ellipse cx="60" cy="28" rx="35" ry="6" fill="#ffe5a9" />
    {:else if id === 'crown'}
      <path d="M37 9 50 17 60 3 70 17 83 9 78 28Q60 31 42 28Z" fill="#ffd45e" />
      <path d="m60 17 4 4-4 5-4-5Z" fill="#ed696f" />
    {:else if id === 'bow'}
      <path d="M77 17Q62 3 60 14L62 28Q65 34 78 23 94 32 95 24L96 12Q93 5 77 17Z" fill="#ec79ad" />
      <circle cx="78" cy="20" r="5" fill="#ffd2e7" />
    {:else if id === 'headphones'}
      <path d="M19 43C19 0 101 0 101 43H94C94 9 26 9 26 43Z" fill="#a59beb" />
      <rect x="13" y="36" width="15" height="24" rx="6" fill="#7364bf" />
      <rect x="92" y="36" width="15" height="24" rx="6" fill="#7364bf" />
      <rect x="19" y="34" width="12" height="28" rx="5" fill="#ddc9ff" />
      <rect x="89" y="34" width="12" height="28" rx="5" fill="#ddc9ff" />
    {:else if id === 'pirate-hat'}
      <path d="M26 14Q37 21 48 10Q60 -1 72 10Q83 21 94 14L88 28Q60 38 32 28Z" fill="#534368" />
      <path d="M32 25Q60 34 88 25" fill="none" stroke="#ffcb64" />
      <path d="M54 17a6 6 0 0 1 12 0q0 4-3 4v3h-6v-3q-3-1-3-4Z" fill="#fff7e8" stroke="none" />
      <path d="M58 17h.1m3.8 0h.1" fill="none" />
    {:else if id === 'flower-crown'}
      <path d="M27 28Q60 5 93 28M38 22l-6-8m48 7 7-8" fill="none" stroke="#38916f" />
      <path d="M27 29Q38 17 45 24Q42 33 27 29ZM93 29Q82 17 75 24Q78 33 93 29Z" fill="#6cd59c" />
      {#each [{ x: 45, y: 21, fill: '#ff94bc' }, { x: 75, y: 21, fill: '#ad9aff' }, { x: 60, y: 17, fill: '#fff1b5' }] as flower (flower.x)}
        <path
          d="M0 -5C1 -13 12 -8 7 -2C15 1 8 10 3 6C0 14 -9 9 -7 3C-15 0 -8 -8 -4 -5C-4 -10 0 -11 0 -5Z"
          transform="translate({flower.x} {flower.y}) scale(.72)"
          fill={flower.fill}
        />
        <circle cx={flower.x} cy={flower.y} r="2.6" fill="#ed9a44" stroke="none" />
      {/each}
    {:else if id === 'goggles'}
      <path d="M20 45h18v9H20Zm62 0h18v9H82Z" fill="#53b9c3" />
      <path d="M56 49q4-4 8 0v5q-4-4-8 0Z" fill="#53b9c3" />
      <rect x="32" y="37" width="26" height="25" rx="10" fill="#abedff" fill-opacity=".45" />
      <rect x="62" y="37" width="26" height="25" rx="10" fill="#abedff" fill-opacity=".45" />
      <path d="m36 46 5-5m25 5 5-5" stroke="#e2fbff" />
    {:else if id === 'round-glasses'}
      <path d="m21 46 12 2m54 0 12-2M57 50q3-5 6 0" fill="none" />
      <circle cx="45.5" cy="50" r="11.8" fill="#fff" fill-opacity=".12" />
      <circle cx="74.5" cy="50" r="11.8" fill="#fff" fill-opacity=".12" />
    {:else if id === 'heart-sunglasses'}
      <path d="m21 45 12 3m54 0 12-3M56 49q4-4 8 0" fill="none" />
      {#each [45.5, 74.5] as eye (eye)}
        <g transform="translate({eye} 46)">
          <path d="M0 -3C6 -13 23 -4 9 8L0 16l-9-8C-23 -4 -6 -13 0 -3Z" fill="#9f4679" />
          <path d="M-9 -2q2-2 4-1" stroke="#ffc1dc" fill="none" />
        </g>
      {/each}
    {:else if id === 'scarf'}
      <path
        d="M30 75Q60 86 90 75L87 84Q78 89 69 89L74 101l-10 3-7-14Q39 89 33 84Z"
        fill="#89c8ef"
      />
      <path d="m63 96 9-3" stroke="#eef9ff" />
    {:else if id === 'swim-ring'}
      <path d="M22 74C4 81 10 100 60 101s56-20 38-27l-6 7c-10 13-54 13-64 0Z" fill="#be253d" />
      <path d="m29 86-5 7m20 0-3 6m35-6 3 6m12-13 5 7" stroke="#fff" stroke-width="4" />
    {:else if id === 'bow-tie'}
      <path d="M59 81Q43 70 41 78v10q2 8 18-2 16 10 20 2V78q-4-8-20 3Z" fill="#5d78d9" />
      <rect x="56" y="78" width="8" height="11" rx="3" fill="#c9cfff" />
    {:else if id === 'pearl-necklace'}
      <path d="M30 73Q60 108 90 73" fill="none" stroke="#ac6a89" />
      {#each [[34, 77], [43, 84], [51, 88], [60, 90], [69, 88], [77, 84], [86, 77]] as [x, y] (x)}
        <circle cx={x} cy={y} r="4.5" fill="#fff1f1" />
      {/each}
    {:else if id === 'star-wand'}
      <path d="m112 91 7-31" stroke="#8060af" />
      <path d="m120 48 3 7 8 1-6 5 2 8-7-4-7 4 2-8-6-5 8-1Z" fill="#ffd45e" />
    {:else if id === 'balloon'}
      <!-- 三件手持道具都握在右触手同一点。 -->
      <path d="M112 91c-11-14 14-19 9-43" fill="none" />
      <path d="m121 44 4 7h-8Z" fill="#f87dac" />
      <path d="M133 34c0 8-6 14-12 14s-12-6-12-14 5-13 12-13 12 5 12 13Z" fill="#f87dac" />
      <path d="M114 32q1-4 5-6" fill="none" stroke="#ffe7f3" />
    {:else if id === 'ice-cream'}
      <path d="m104 68 8 23 13-22Z" fill="#eab070" />
      <path d="m109 77 9 5m-8 1 11-9" fill="none" stroke="#ac7042" />
      <path
        d="M104 69c-6-4-2-12 3-12 1-10 17-11 19 0 6 1 7 9 1 12-4 2-7-2-10 1-3 4-6-3-9-1Z"
        fill="#ffabd0"
      />
      <path d="m113 56 2-2m7 8 2 1" fill="none" stroke="#fff7d6" />
    {/if}
  </g>
{/if}

<style>
  .shelf :global(path),
  .shelf :global(rect),
  .shelf :global(circle),
  .shelf :global(ellipse) {
    vector-effect: non-scaling-stroke;
  }
</style>
