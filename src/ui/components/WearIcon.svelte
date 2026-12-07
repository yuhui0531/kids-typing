<!-- 小八与货架共用装扮形状，只有货架大卡片固定描边。by AI.Coding -->
<script module lang="ts">
  import type { Wear } from '../../engine/combo';

  type ArtSlot = 'head' | 'face' | 'neck' | 'hand';
  type WearId = NonNullable<Wear[ArtSlot]>;

  // 用同一套小八坐标取景，给独立展示的描边留出空间。
  export const wearViewBoxes: Record<WearId, string> = {
    'straw-hat': '16 1 88 36',
    crown: '29 -4 62 37',
    bow: '53 6 49 30',
    headphones: '6 7 108 59',
    'pirate-hat': '19 1 82 37',
    'flower-crown': '20 2 80 32',
    goggles: '16 36 88 30',
    'round-glasses': '18 35 84 30',
    'heart-sunglasses': '17 35 86 31',
    scarf: '18 68 84 43',
    'swim-ring': '7 73 107 33',
    'bow-tie': '37 71 46 24',
    'pearl-necklace': '21 63 78 36',
    'star-wand': '102 28 38 66',
    balloon: '101 17 34 77',
    'ice-cream': '100 36 31 59',
    'spring-flower': '98 36 44 58',
    'summer-shell': '98 36 44 58',
    'autumn-lantern': '98 36 44 58',
    'winter-star': '98 36 44 58',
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
      <ellipse cx="60" cy="25" rx="41" ry="9" fill="#ffd98c" />
      <path d="M27 25q4 4 10 5m46 0q6-1 10-5" fill="none" stroke="#e0a64e" stroke-width="2" />
      <path d="M39 25C38 9 47 4 60 4S82 9 81 25Q60 30 39 25Z" fill="#ffcf76" />
      <path
        d="M45 10q3 6 2 13m13-18v19m13-14q-3 6-2 13"
        fill="none"
        stroke="#e0a64e"
        stroke-width="1.8"
      />
      <path d="M39.5 17Q60 22 80.5 17L81 24Q60 29 39 24Z" fill="#ef6f6c" stroke-width="2.6" />
      <g transform="translate(74 18)">
        {#each [0, 72, 144, 216, 288] as turn (turn)}
          <ellipse
            cy="-4"
            rx="2.6"
            ry="4"
            transform="rotate({turn})"
            fill="#fff"
            stroke-width="1.6"
          />
        {/each}
        <circle r="2.4" fill="#ffc93c" stroke-width="1.6" />
      </g>
    {:else if id === 'crown'}
      <path d="M38 28 35 9 49 18 60 4 71 18 85 9 82 28Q60 33 38 28Z" fill="#ffd45e" />
      <path d="M39 23Q60 28 81 23" fill="none" stroke="#e7a52f" stroke-width="2" />
      <path d="m44 13 2 7m28-7-2 7" fill="none" stroke="#fff3bf" stroke-width="2.4" />
      <circle cx="35" cy="8" r="3.2" fill="#ff9fc4" stroke-width="2.4" />
      <circle cx="60" cy="3" r="3.6" fill="#ff9fc4" stroke-width="2.4" />
      <circle cx="85" cy="8" r="3.2" fill="#ff9fc4" stroke-width="2.4" />
      <path d="m60 14 5 6-5 6-5-6Z" fill="#ef5b6e" stroke-width="2.4" />
      <circle cx="46" cy="24" r="2.8" fill="#6fc4ff" stroke-width="2" />
      <circle cx="74" cy="24" r="2.8" fill="#6fc4ff" stroke-width="2" />
    {:else if id === 'bow'}
      <path d="M77 21 82 32l-5 1m3-12 7 9-4 3" fill="#e9609b" stroke-width="2.6" />
      <path d="M77 20Q66 4 59 11T64 27Q72 26 77 20Z" fill="#f47fb2" />
      <path d="M78 20Q90 5 97 12T92 28Q84 27 78 20Z" fill="#f47fb2" />
      <path d="M65 14q2 4 7 6m19-6q-2 4-7 6" fill="none" stroke="#ffc6df" stroke-width="2" />
      {#each [[63, 19], [69, 13], [87, 13], [93, 20]] as [x, y] (x)}
        <circle cx={x} cy={y} r="1.5" fill="#fff" stroke="none" />
      {/each}
      <ellipse cx="77.5" cy="20" rx="5" ry="5.5" fill="#ffb3d3" />
    {:else if id === 'headphones'}
      <path d="M17 46C15 -2 105 -2 103 46H96C97 7 23 7 24 46Z" fill="#a59beb" />
      <path d="M36 19Q60 6 84 19" fill="none" stroke="#d7d1ff" stroke-width="2.4" />
      {#each [[9, 20], [93, 100]] as [cup, pad] (cup)}
        <rect x={cup} y="35" width="18" height="28" rx="8" fill="#7364bf" />
        <rect x={pad} y="37" width="9" height="24" rx="4.5" fill="#e4dbff" stroke-width="2.4" />
      {/each}
      <path
        d="m18 44 1.6 3.3 3.6.5-2.6 2.5.6 3.6-3.2-1.7-3.2 1.7.6-3.6-2.6-2.5 3.6-.5Zm84 0 1.6 3.3 3.6.5-2.6 2.5.6 3.6-3.2-1.7-3.2 1.7.6-3.6-2.6-2.5 3.6-.5Z"
        fill="#ffd45e"
        stroke-width="1.4"
      />
    {:else if id === 'pirate-hat'}
      <path d="M22 22Q34 26 44 14Q60 -6 76 14Q86 26 98 22L90 31Q60 39 30 31Z" fill="#3e3150" />
      <path d="M27 26Q60 36 93 26" fill="none" stroke="#ffcb64" stroke-width="3.4" />
      <path d="M27 26Q60 36 93 26" fill="none" stroke="var(--ink)" stroke-width="1" />
      <path d="M53 14a7 7 0 0 1 14 0q0 4-3 5v3h-8v-3q-3-1-3-5Z" fill="#fff7e8" stroke-width="2" />
      <path d="M57 14h.1m5.8 0h.1" fill="none" stroke-width="3" />
      <path d="m52 26 16-3m0 3-16-3" fill="none" stroke="#fff7e8" stroke-width="2.4" />
    {:else if id === 'flower-crown'}
      <path d="M24 30Q60 12 96 30" fill="none" stroke="#38916f" />
      {#each [[29, 25, -40], [44, 19, -70], [77, 19, 70], [92, 25, 40]] as [x, y, turn] (x)}
        <ellipse
          cx={x}
          cy={y}
          rx="5"
          ry="2.6"
          transform="rotate({turn} {x} {y})"
          fill="#6cd59c"
          stroke-width="2"
        />
      {/each}
      {#each [{ x: 35, y: 24, fill: '#ff94bc', r: 0.8 }, { x: 85, y: 24, fill: '#ad9aff', r: 0.8 }, { x: 50, y: 17, fill: '#fff1b5', r: 0.9 }, { x: 70, y: 17, fill: '#ff94bc', r: 0.9 }, { x: 60, y: 14, fill: '#ffb36b', r: 1 }] as flower (flower.x)}
        <g transform="translate({flower.x} {flower.y}) scale({flower.r})">
          {#each [0, 72, 144, 216, 288] as turn (turn)}
            <ellipse
              cy="-4.2"
              rx="3.4"
              ry="4.4"
              transform="rotate({turn})"
              fill={flower.fill}
              stroke-width="2"
            />
          {/each}
          <circle r="2.6" fill="#ffd45e" stroke-width="1.8" />
        </g>
      {/each}
    {:else if id === 'goggles'}
      <path d="M19 47h12v8H19Zm70 0h12v8H89Z" fill="#ff8f6b" stroke-width="2.6" />
      <path d="M55 50q5-4 10 0v4q-5-4-10 0Z" fill="#ff8f6b" stroke-width="2.4" />
      <ellipse cx="45" cy="51" rx="13" ry="12" fill="#ffd45e" />
      <ellipse cx="75" cy="51" rx="13" ry="12" fill="#ffd45e" />
      <ellipse
        cx="45"
        cy="51"
        rx="9.5"
        ry="8.5"
        fill="#7fdcf0"
        fill-opacity=".55"
        stroke-width="2.2"
      />
      <ellipse
        cx="75"
        cy="51"
        rx="9.5"
        ry="8.5"
        fill="#7fdcf0"
        fill-opacity=".55"
        stroke-width="2.2"
      />
      <path d="m39 49 4-4m27 4 4-4" stroke="#fff" stroke-width="2.6" />
    {:else if id === 'round-glasses'}
      <path d="M21 47l12 2m54 0 12-2M56 49q4-4 8 0" fill="none" stroke="#8a5a3c" stroke-width="3" />
      <circle
        cx="45.5"
        cy="50"
        r="12"
        fill="#fff"
        fill-opacity=".18"
        stroke="#8a5a3c"
        stroke-width="3.4"
      />
      <circle
        cx="74.5"
        cy="50"
        r="12"
        fill="#fff"
        fill-opacity=".18"
        stroke="#8a5a3c"
        stroke-width="3.4"
      />
      <path d="M38 47q1-4 5-5m25 5q1-4 5-5" fill="none" stroke="#fff" stroke-width="2" />
    {:else if id === 'heart-sunglasses'}
      <path d="m20 45 12 3m56 0 12-3M56 48q4-4 8 0" fill="none" />
      {#each [45.5, 74.5] as eye (eye)}
        <g transform="translate({eye} 46)">
          <path d="M0 -3C6 -14 25 -5 10 9L0 17l-10-8C-25 -5 -6 -14 0 -3Z" fill="#ff5c9a" />
          <path
            d="M0 -3C6 -14 25 -5 10 9L0 17l-10-8C-25 -5 -6 -14 0 -3Z"
            fill="#7d1f52"
            fill-opacity=".35"
            stroke="none"
          />
          <path d="M-11 -1q1-5 6-5" stroke="#fff" stroke-width="2.2" fill="none" />
          <circle cx="-4" cy="2" r="1.3" fill="#fff" stroke="none" />
        </g>
      {/each}
    {:else if id === 'scarf'}
      <path d="M80 78q7 11 4 24l9 1q4-15-4-26Z" fill="#ef6f6c" />
      <path d="M81.5 87.5l9 .5m-7.5 6.5 9 .5" fill="none" stroke="#fff6e9" stroke-width="2.6" />
      <path d="M85 103v4.5m4-4v4.5" fill="none" stroke-width="2.2" />
      <path d="M22 71Q60 86 98 71l1 7Q96 86 60 89 24 86 21 78Z" fill="#ef6f6c" />
      <path
        d="M24 76Q60 89 96 76"
        fill="none"
        stroke="#fff6e9"
        stroke-width="2.4"
        stroke-dasharray="4 3"
      />
      <ellipse cx="86" cy="80" rx="6.5" ry="6" fill="#ef6f6c" />
      <path d="M83 78q3 2 6 0" fill="none" stroke="#fff6e9" stroke-width="2" />
    {:else if id === 'swim-ring'}
      <path d="M14 76C2 86 14 102 60 103s58-17 46-27l-5 3c-6 13-76 13-82 0Z" fill="#be253d" />
      <path d="m26 88-4 9m18-5-1 9m42-9 1 9m16-13 4 9" stroke="#fff" stroke-width="6" />
      <path d="M22 92q8 4 16 5" fill="none" stroke="#ff9bab" stroke-width="2" />
    {:else if id === 'bow-tie'}
      <path d="M60 82Q43 70 40 77v12q3 8 20-3 17 11 20 3V77q-3-7-20 5Z" fill="#5d78d9" />
      <path d="M46 80h.1M47 87h.1M74 80h.1M73 87h.1" stroke="#fff" stroke-width="3.6" />
      <rect x="55.5" y="78" width="9" height="11" rx="3.5" fill="#8ea4ff" />
    {:else if id === 'pearl-necklace'}
      <path d="M26 68Q60 94 94 68" fill="none" stroke="#c9a2b8" stroke-width="2" />
      {#each [[28, 70], [35, 76], [43, 80], [51, 83], [69, 83], [77, 80], [85, 76], [92, 70]] as [x, y] (x)}
        <g transform="translate({x} {y})">
          <circle r="4.2" fill="#fff8f3" stroke-width="2.2" />
          <circle cx="-1.3" cy="-1.3" r="1.1" fill="#fff" stroke="none" />
        </g>
      {/each}
      <path d="M60 81q-7 7 0 15 7-8 0-15Z" fill="#ff9fc4" stroke-width="2.4" />
      <circle cx="58.4" cy="87.5" r="1.3" fill="#fff" stroke="none" />
    {:else if id === 'star-wand'}
      <path d="m112 91 8-33" stroke="#8060af" stroke-width="6" />
      <path d="m112 91 8-33" stroke="#e6d9ff" stroke-width="2.4" stroke-dasharray="3 3" />
      <path
        d="m121 37 4.2 8.6 9.4 1.4-6.8 6.6 1.6 9.4-8.4-4.4-8.4 4.4 1.6-9.4-6.8-6.6 9.4-1.4Z"
        fill="#ffd45e"
      />
      <path d="M118 48h.1m5.8 0h.1" stroke-width="2.6" />
      <path d="M119 52q2 2 4 0" fill="none" stroke-width="1.8" />
      <path d="M107 36v5m-2.5-2.5h5M134 31v4m-2-2h4" stroke="#ffb3d3" stroke-width="2" />
    {:else if id === 'balloon'}
      <path d="M112 91c-8-12 10-20 6-38" fill="none" stroke-width="2" />
      <path d="m118 52-3 5h6Z" fill="#f87dac" stroke-width="2.2" />
      <path d="M118 52c-8-2-14-9-14-18 0-8 6-14 14-14s14 6 14 14c0 9-6 16-14 18Z" fill="#f87dac" />
      <ellipse
        cx="111.5"
        cy="30"
        rx="3"
        ry="5"
        transform="rotate(25 111.5 30)"
        fill="#ffe1ee"
        stroke="none"
      />
    {:else if id === 'ice-cream'}
      <path d="m106 66 7 25 12-25Z" fill="#f2b874" />
      <path
        d="m109 72 11 10m-1-16-8 18m-3-14 13-4"
        fill="none"
        stroke="#c4834b"
        stroke-width="1.6"
      />
      <circle cx="115.5" cy="61" r="8.5" fill="#8fe0c0" />
      <path
        d="M104 66q-3-9 6-11 3-8 11-5 9 1 7 11 2 4-2 6-5 2-10 0-4 2-8 1-3 0-4-2Z"
        fill="#ffabd0"
      />
      <path d="M109 61q2-3 5-3" fill="none" stroke="#fff" stroke-width="2" />
      <circle cx="119" cy="47" r="3.6" fill="#ef4c62" stroke-width="2.2" />
      <path d="M119 43.5q1-4 4-5" fill="none" stroke-width="1.6" />
      <path d="m112 64 2.6 1.4" stroke="#ffd45e" stroke-width="1.6" />
      <path d="m121 62 2.6 1.4" stroke="#6fc4ff" stroke-width="1.6" />
      <path d="m116 58 2.6 1.4" stroke="#8fe0c0" stroke-width="1.6" />
    {:else if id === 'spring-flower'}
      <path d="m112 91 5-27" stroke="#3f9d64" />
      <path
        d="M115 80q-11-1-12-10 10 0 12 10Zm1-5q9-8 15-3-6 8-15 3Z"
        fill="#87dba0"
        stroke-width="2.4"
      />
      <g transform="translate(118 56)">
        {#each [0, 72, 144, 216, 288] as turn (turn)}
          <ellipse
            cy="-6.5"
            rx="5"
            ry="6.5"
            transform="rotate({turn})"
            fill="#ff9bbb"
            stroke-width="2.4"
          />
        {/each}
        <circle r="4.2" fill="#ffe078" stroke-width="2.2" />
        <circle cx="-1.2" cy="-1.2" r="1.1" fill="#fff" stroke="none" />
      </g>
    {:else if id === 'summer-shell'}
      <path d="M112 78h12l-2 6h-8Z" fill="#ffcfbd" stroke-width="2.4" />
      <path
        d="M118 80 103 65A5 5 0 0 1 107 56 5 5 0 0 1 113 50 5 5 0 0 1 123 50 5 5 0 0 1 129 56 5 5 0 0 1 133 65Z"
        fill="#ffb59c"
      />
      <path
        d="M118 78V51m-2 27-8-21m12 21 8-21m-11 22-11-14m15 14 11-14"
        fill="none"
        stroke="#e57e61"
        stroke-width="1.8"
      />
      <path d="M110 55q3-3 6-3" fill="none" stroke="#fff" stroke-width="2" />
    {:else if id === 'autumn-lantern'}
      <path d="m112 91 2-14" fill="none" />
      <path d="M119 40v5m-6 0h12" fill="none" />
      <rect x="114" y="43" width="10" height="5" rx="1.5" fill="#ffd45e" stroke-width="2.4" />
      <ellipse cx="119" cy="59" rx="14" ry="12" fill="#ef5b4f" />
      <path
        d="M119 47.5c-5 3-5 20 0 23m0-23c5 3 5 20 0 23m-9-21c-3 6-3 13 0 19m18-19c3 6 3 13 0 19"
        fill="none"
        stroke="#b83a33"
        stroke-width="1.8"
      />
      <ellipse cx="119" cy="59" rx="4" ry="5.5" fill="#ffd45e" fill-opacity=".7" stroke="none" />
      <rect x="114" y="69.5" width="10" height="5" rx="1.5" fill="#ffd45e" stroke-width="2.4" />
      <path
        d="M119 74.5v3m-2 0 4 0m-3 0-1 7m3-7 1 7"
        fill="none"
        stroke="#ef5b4f"
        stroke-width="2"
      />
    {:else if id === 'winter-star'}
      <path d="m112 91 6-25" stroke="#7266b9" stroke-width="4" />
      <path
        d="m119 39 5 10 11 1.6-8 7.8 1.9 10.9-9.9-5.2-9.9 5.2 1.9-10.9-8-7.8 11-1.6Z"
        fill="#ffdf78"
      />
      <path d="M109 45q10-5 20 0l-2 5q-8-3-16 0Z" fill="#fff" stroke-width="2.2" />
      <path d="M116 55h.1m6 0h.1" stroke-width="2.6" />
      <path d="M117 59q2 2 4 0" fill="none" stroke-width="1.8" />
      <path d="M104 62v5m-2.5-2.5h5M136 40v4m-2-2h4" stroke="#9fdcff" stroke-width="2" />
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
