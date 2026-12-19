<!-- 小八与货架共用装扮形状，只有货架大卡片固定描边。by AI.Coding -->
<script module lang="ts">
  import type { Wear } from '../../engine/combo';
  import type { CostumeItem } from '../../engine/costume-items';
  import { costumeAccessoryArt } from '../art/island-mascots';

  type ArtSlot = 'head' | 'face' | 'neck' | 'hand';
  type WearId = NonNullable<Wear[ArtSlot]>;

  // 用同一套小八坐标取景，给独立展示的描边留出空间。
  type OriginalWearId = Exclude<WearId, CostumeItem['id']>;
  const shopViewBoxes: Record<OriginalWearId, string> = {
    'straw-hat': '16 1 88 36',
    crown: '29 -4 62 37',
    bow: '53 6 49 30',
    headphones: '6 7 108 59',
    'pirate-hat': '19 1 82 37',
    'flower-crown': '20 2 80 32',
    goggles: '16 36 88 30',
    'round-glasses': '18 35 84 30',
    'heart-sunglasses': '17 35 86 31',
    'star-cheek-stickers': '22 51 76 23',
    'cat-whiskers': '24 52 72 24',
    'jelly-square-glasses': '18 35 84 32',
    'moon-monocle': '52 31 46 48',
    'salt-freckles': '24 54 72 17',
    'tide-face-paint': '21 52 78 22',
    'shell-goggles': '17 33 86 34',
    'seagull-face-paint': '20 51 80 22',
    'comet-mask': '18 32 85 35',
    'aurora-goggles': '17 35 86 30',
    scarf: '18 68 84 43',
    'swim-ring': '7 73 107 33',
    'bow-tie': '37 71 46 24',
    'pearl-necklace': '21 63 78 36',
    'anchor-pendant': '22 64 76 44',
    'lemon-bandana': '18 66 84 40',
    'sea-bell': '20 65 80 44',
    'coral-lei': '18 63 84 36',
    'starfish-brooch': '24 65 72 40',
    'sailor-pocket-watch': '21 64 78 50',
    'aurora-crystal-necklace': '18 63 84 51',
    'star-wand': '102 28 38 66',
    balloon: '101 17 34 77',
    'ice-cream': '100 36 31 59',
    'rubber-duck': '96 57 43 38',
    'message-bottle': '98 38 40 57',
    'rainbow-pinwheel': '98 30 41 65',
    'bubble-tea': '100 39 34 56',
    'sailor-spyglass': '96 41 43 53',
    'whale-plush': '95 56 45 38',
    'brass-compass': '99 45 41 50',
    'crystal-wind-chime': '99 31 43 65',
    'firefly-lantern': '101 34 39 61',
    'spring-flower': '98 36 44 58',
    'summer-shell': '98 36 44 58',
    'autumn-lantern': '98 36 44 58',
    'winter-star': '98 36 44 58',
  };

  // 单件货架使用套装零件各自的取景框，试穿仍按原坐标绘制。
  const costumeViewBoxes = Object.fromEntries(
    [...costumeAccessoryArt].map(([id, art]) => [id, art.viewBox]),
  ) as Record<Exclude<WearId, OriginalWearId>, string>;
  export const wearViewBoxes: Record<WearId, string> = { ...shopViewBoxes, ...costumeViewBoxes };
</script>

<script lang="ts">
  let { id, slot, shelf = false }: { id?: WearId; slot?: ArtSlot; shelf?: boolean } = $props();
  const costumeArt = $derived(id && costumeAccessoryArt.get(id));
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
    stroke-width={costumeArt ? 2.35 : 3}
    stroke-linecap="round"
    stroke-linejoin="round"
  >
    {#if costumeArt}
      <!-- eslint-disable-next-line svelte/no-at-html-tags -- 复用已随套装发布的内置 SVG -->
      {@html costumeArt.svg}
    {:else if id === 'straw-hat'}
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
    {:else if id === 'star-cheek-stickers'}
      <!-- 颊贴和胡须沿腮红分布，保留小八原来的眼睛和笑脸。 -->
      {#each [{ x: 35, turn: -12, color: '#ffe47d' }, { x: 85, turn: 12, color: '#c6a7ff' }] as { x, turn, color } (x)}
        <g transform="translate({x} 61) rotate({turn})">
          <path
            d="M0-6 1.9-2 6.3-1.3 3 1.9 3.8 6.4 0 4.2-3.8 6.4-3 1.9-6.3-1.3-1.9-2Z"
            fill={color}
            stroke-width="1.8"
          />
          <path d="m-2-1 1-1.5" stroke="#fff9ed" stroke-width="1.4" />
        </g>
      {/each}
      <path d="M25 65v4m-2-2h4m66-9v4m-2-2h4" stroke="#fff2c6" stroke-width="1.6" />
    {:else if id === 'cat-whiskers'}
      <path
        d="m40 60-10-3m9 6-11 1m13 2-9 5m48-11 10-3m-9 6 11 1m-13 2 9 5"
        fill="none"
        stroke="#57425d"
        stroke-width="2.3"
      />
      <path d="M56.5 55.5q3.5-2 7 0-1 4-3.5 4t-3.5-4Z" fill="#ff9bbd" stroke-width="1.7" />
      <path d="M32 60h.1m4.8 4.5h.1m47-4.5h.1m4.8 4.5h.1" stroke="#ffe1e7" stroke-width="2" />
    {:else if id === 'jelly-square-glasses'}
      <path
        d="m22 46 10 2m56 0 10-2m-42 3q4-4 8 0"
        fill="none"
        stroke="#3e706e"
        stroke-width="3.4"
      />
      {#each [32, 62] as x (x)}
        <rect
          {x}
          y="39"
          width="26"
          height="23"
          rx="6.5"
          fill="#bff6ee"
          fill-opacity=".22"
          stroke="#38746f"
          stroke-width="3.2"
        />
        <path
          d="M{x + 4} 47q0-4 4-4m12 16q3 0 3-4"
          fill="none"
          stroke="#edfff9"
          stroke-width="1.7"
        />
        <circle cx={x + 22} cy="43" r="1.4" fill="#ffe586" stroke="none" />
      {/each}
    {:else if id === 'moon-monocle'}
      <path
        d="M85 56q10 4 7 11-2 4-6 7"
        fill="none"
        stroke="#93602f"
        stroke-width="2.2"
        stroke-dasharray="2 3"
      />
      <circle
        cx="74"
        cy="50"
        r="12"
        fill="#fff3c1"
        fill-opacity=".18"
        stroke="#93602f"
        stroke-width="3.6"
      />
      <circle cx="74" cy="50" r="12" fill="none" stroke="#ffda77" stroke-width="1.6" />
      <path d="M65.8 46q1-4 5.5-5" fill="none" stroke="#fff" stroke-width="1.8" />
      <path
        d="M88 32q-6 3-3 8 2 3 7 1-2 6-8 4-6-2-5-7 0-5 9-6Z"
        fill="#fff0a7"
        stroke-width="1.8"
      />
      <circle cx="86" cy="74" r="2" fill="#ffd271" stroke-width="1.5" />
    {:else if id === 'salt-freckles'}
      <path d="M30 60q5-4 11 0m38 0q5-4 11 0" fill="none" stroke="#ffdfb1" stroke-width="4.8" />
      <path
        d="M29 62h.1m3.8-4h.1m4.8 5h.1m3.8-4h.1m37 0h.1m3.8 4h.1m4.8-5h.1m3.8 4h.1"
        stroke="#9d585a"
        stroke-width="2"
      />
      <path d="M35 65h.1m49 0h.1" stroke="#fff9e8" stroke-width="2.4" />
    {:else if id === 'tide-face-paint'}
      {#each [1, -1] as side (side)}
        <g transform={side === 1 ? undefined : 'translate(120 0) scale(-1 1)'}>
          <path
            d="M24 64q4-9 11-8 5 1 6 6-5-4-8 0-3 5-9 2Z"
            fill="#77dfe3"
            stroke="#356a88"
            stroke-width="1.8"
          />
          <path d="M27 67q5 2 8-2m5 2h.1" stroke="#f8ffff" stroke-width="1.9" fill="none" />
        </g>
      {/each}
    {:else if id === 'shell-goggles'}
      <path
        d="M20 47l13 2m54 0 13-2m-46 3q6-4 12 0"
        stroke="#786598"
        stroke-width="3.4"
        fill="none"
      />
      {#each [45, 75] as x (x)}
        <g transform="translate({x} 50)">
          <path
            d="M-13-3q-2-6 3-8 2-5 6-3 4-4 8 0 4-2 6 3 5 2 3 8l-2 10q-11 11-22 0Z"
            fill="#f9aeca"
            stroke-width="2.2"
          />
          <path d="m-7-7-2-4m8 3v-5m7 6 3-4" fill="none" stroke="#fff1e8" stroke-width="1.8" />
          <ellipse
            cy="1"
            rx="8.6"
            ry="8"
            fill="#a6e9ef"
            fill-opacity=".48"
            stroke="#79578e"
            stroke-width="2.2"
          />
          <path d="M-5 0q1-4 4-4m5 8 .7-.8" stroke="#fff" stroke-width="1.8" fill="none" />
        </g>
      {/each}
    {:else if id === 'seagull-face-paint'}
      <path
        d="M24 65q5-8 10-4 4-5 10-3m32 0q6-2 10 3 5-4 10-1"
        fill="none"
        stroke="#5783a6"
        stroke-width="3.6"
      />
      <path
        d="M24 64q5-8 10-4 4-5 10-3m32 0q6-2 10 3 5-4 10-1"
        fill="none"
        stroke="#fff5dc"
        stroke-width="2"
      />
      <path d="m29 68 3-2m58 0 3 2" fill="none" stroke="#fff5dc" stroke-width="1.5" />
    {:else if id === 'comet-mask'}
      <!-- 空心眼眶让小八原来的眼睛透出来，面罩上的彗尾贴合脸侧。 -->
      <path
        d="M21 42q13 1 20-6 11 2 19 10 8-8 19-10 8 7 20 6-4 17-16 21-14 4-23-7-9 11-23 7-12-4-16-21ZM34 50q10-11 23 0-12 13-23 0Zm29 0q13-11 23 0-11 13-23 0Z"
        fill="#7b67b3"
        fill-rule="evenodd"
        stroke-width="2.6"
      />
      <path
        d="m26 45 9-2m50 0 9 2M30 53q3 4 7 5m46 0q4-1 7-5"
        fill="none"
        stroke="#dcc7ff"
        stroke-width="1.8"
      />
      <path
        d="m60 40 1.2 3.5 3.8.3-3 2.2.9 3.6-2.9-2-2.9 2 .9-3.6-3-2.2 3.8-.3Z"
        fill="#ffd875"
        stroke-width="1.45"
      />
    {:else if id === 'aurora-goggles'}
      <path
        d="m20 47 12 1m56 0 12-1m-45 3q5-4 10 0"
        fill="none"
        stroke="#524c87"
        stroke-width="3.2"
      />
      {#each [45, 75] as x (x)}
        <g transform="translate({x} 50)">
          <path
            d="M-13-5l5-6H8l5 6v10l-5 6H-8l-5-6Z"
            fill="#80e6dd"
            fill-opacity=".36"
            stroke="#526291"
            stroke-width="2.8"
          />
          <path d="M-10 3q5-7 9-4 3 2 7-1l4-3" fill="none" stroke="#ecb6df" stroke-width="1.9" />
          <path d="M-9-4l4-4h6" fill="none" stroke="#effff9" stroke-width="1.6" />
          <circle cx="8" cy="5" r="1.2" fill="#fff1a6" stroke="none" />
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
    {:else if id === 'anchor-pendant'}
      <!-- 项链与围巾沿下颌绘制，垂饰留在脸部下方。 -->
      <path d="M26 68Q60 94 94 68" fill="none" stroke="#6b5646" stroke-width="3.2" />
      <path
        d="M26 68Q60 94 94 68"
        fill="none"
        stroke="#ffd78e"
        stroke-width="1.5"
        stroke-dasharray="1 3"
      />
      <circle cx="60" cy="93" r="11" fill="#497b9a" stroke-width="2.3" />
      <circle cx="60" cy="88" r="2" fill="none" stroke="#ffdf85" stroke-width="1.7" />
      <path
        d="M60 90v9m-4-6h8m-11 2q0 4 7 5 7-1 7-5m-14 0 2 1m12-1-2 1"
        fill="none"
        stroke="#ffdf85"
        stroke-width="1.8"
      />
    {:else if id === 'lemon-bandana'}
      <path d="M25 70q35 18 70 0l-7 13q-11 13-28 17-17-4-28-17Z" fill="#ffd768" />
      <path
        d="M34 79q26 13 52 0"
        fill="none"
        stroke="#fff2ae"
        stroke-width="2"
        stroke-dasharray="3 3"
      />
      <path
        d="M53.5 89h13q0 6-6.5 7-6.5-1-6.5-7Z"
        fill="#fff4c1"
        stroke="#9e6e34"
        stroke-width="1.5"
      />
      <path d="m55 91 5 3 5-3m-5-1v4" fill="none" stroke="#eda84e" stroke-width="1.25" />
      <path d="M60 88q1-3 4.6-2-1 2.1-4.6 2Z" fill="#68b884" stroke="none" />
    {:else if id === 'sea-bell'}
      <path d="M24 69Q60 87 96 69l-1 7Q60 95 25 76Z" fill="#6fd0c3" stroke-width="2.6" />
      <path
        d="M34 76q10 5 18 6m16 0q8-1 18-6"
        fill="none"
        stroke="#e7fff3"
        stroke-width="1.6"
        stroke-dasharray="2 3"
      />
      <circle cx="60" cy="100" r="3.4" fill="#efa84b" stroke-width="2" />
      <path
        d="M50.5 97q3-3 3-7a6.5 6.5 0 1 1 13 0q0 4 3 7-9.5 4-19 0Z"
        fill="#ffcf62"
        stroke-width="2.3"
      />
      <path d="M53 96q7 2 14 0m-10-5q0-3 2-4" fill="none" stroke="#fff0ab" stroke-width="1.7" />
    {:else if id === 'coral-lei'}
      <path d="M24 68Q60 97 96 68" fill="none" stroke="#497964" stroke-width="2.6" />
      {#each [[29, 73, -28], [42, 81, -18], [55, 87, -5], [65, 87, 5], [78, 81, 18], [91, 73, 28]] as [x, y, turn] (x)}
        <path
          d="M0 3q-7 0-7-5 4-3 7 2 3-5 7-2 0 5-7 5Z"
          transform="translate({x} {y}) rotate({turn})"
          fill="#84ca97"
          stroke-width="1.6"
        />
      {/each}
      {#each [{ x: 35, y: 78, color: '#f580a5' }, { x: 48, y: 85, color: '#b6a2ed' }, { x: 60, y: 88, color: '#ffa676' }, { x: 72, y: 85, color: '#f580a5' }, { x: 85, y: 78, color: '#b6a2ed' }] as { x, y, color } (x)}
        <g transform="translate({x} {y})">
          <path
            d="M0-4q3-4 5-1 4 0 2 4 3 3-1 5-2 4-6 1-4 3-6-1-4-2-1-5-2-4 2-4 2-3 5 1Z"
            fill={color}
            stroke-width="1.7"
          />
          <circle r="2.1" fill="#ffe682" stroke-width="1.15" />
        </g>
      {/each}
    {:else if id === 'starfish-brooch'}
      <path d="M27 73q34 14 66-1l-2 9q-32 16-62 0Z" fill="#fa9277" stroke-width="2.5" />
      <path
        d="M33 79q18 8 33 6"
        fill="none"
        stroke="#fff1df"
        stroke-width="1.7"
        stroke-dasharray="2 3"
      />
      <path
        d="M75 75l3.1 7 7.7 1-5.5 5.4 1.3 7.7-6.6-3.7-6.6 3.7 1.3-7.7-5.5-5.4 7.7-1Z"
        fill="#ffdc76"
        stroke-width="2"
      />
      <path
        d="M75 82v1m-4 2 .7.3m6.6-.3 .7-.3m-6 5-.4.5m4.4-.5.4.5"
        fill="none"
        stroke="#e68a52"
        stroke-width="1.7"
      />
      <circle cx="75" cy="87" r="1.5" fill="#fff6dc" stroke="none" />
    {:else if id === 'sailor-pocket-watch'}
      <path d="M26 69q34 8 33 19 6-8 35-19" fill="none" stroke="#846742" stroke-width="3" />
      <path
        d="M26 69q34 8 33 19 6-8 35-19"
        fill="none"
        stroke="#ffdc8c"
        stroke-width="1.4"
        stroke-dasharray="1 3"
      />
      <circle cx="60" cy="87" r="4" fill="#eaa659" stroke-width="1.8" />
      <circle cx="60" cy="98" r="12" fill="#eaaa5e" stroke-width="2.4" />
      <circle cx="60" cy="98" r="9" fill="#fff5d7" stroke="#ad754c" stroke-width="1.6" />
      <path d="M60 91h.1m6.9 7h.1m-7.1 7h.1m-7.1-7h.1" stroke="#b58a62" stroke-width="1.9" />
      <path d="M60 94v4l3 1.8" fill="none" stroke="#4f6174" stroke-width="1.8" />
      <circle cx="60" cy="98" r="1.2" fill="#e47d68" stroke="none" />
    {:else if id === 'aurora-crystal-necklace'}
      <path d="M23 68Q60 94 97 68" fill="none" stroke="#665a8a" stroke-width="3" />
      <path
        d="M23 68Q60 94 97 68"
        fill="none"
        stroke="#e6d4ff"
        stroke-width="1.55"
        stroke-dasharray="1 3"
      />
      {#each [{ x: 35, y: 76, turn: 15, fill: '#92e7da' }, { x: 85, y: 76, turn: -15, fill: '#a9c6ff' }, { x: 46, y: 82, turn: 10, fill: '#e4aaff' }, { x: 74, y: 82, turn: -10, fill: '#f1afd5' }] as crystal (crystal.x)}
        <g transform="translate({crystal.x} {crystal.y}) rotate({crystal.turn})">
          <path d="M0-2 4 4 0 12-4 4Z" fill={crystal.fill} stroke-width="1.55" />
          <path
            d="M0 0v9m-2.6-4.7h5.2"
            stroke="#fff"
            stroke-opacity=".7"
            stroke-width="1.05"
            fill="none"
          />
        </g>
      {/each}
      <path d="M60 83l8 8-2 10-6 9-6-9-2-10Z" fill="#b59bed" stroke-width="2.1" />
      <path d="M60 83l3.8 8-3.8 19-3.8-19Z" fill="#91e8e3" stroke="none" />
      <path d="m53 91 7 3.5 7-3.5m-7 3.5V106" stroke="#f5eeff" stroke-width="1.4" fill="none" />
      <circle cx="60" cy="84" r="2.9" fill="#ffe49b" stroke-width="1.5" />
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
    {:else if id === 'rubber-duck'}
      <!-- 手持饰品的底部或握柄落在小八同一处触手握点。 -->
      <path
        d="M100 76q6 3 11 1c-3-10 3-17 10-17 8 0 12 7 9 13l5 2-5 4q0 12-16 12-12 0-14-15Z"
        fill="#ffd45e"
      />
      <path d="M130 72q5-2 6 2 1 3-6 4" fill="#ff9860" stroke-width="2.2" />
      <path d="M107 80q8-4 13 1-7 8-13-1Z" fill="#ffba49" stroke-width="2" />
      <circle cx="124" cy="69" r="1.7" fill="var(--ink)" stroke="none" />
      <path d="M115 66q2-3 5-3" fill="none" stroke="#fff2b2" stroke-width="2" />
    {:else if id === 'message-bottle'}
      <g transform="rotate(16 112 90)">
        <path d="M109 45h12v8h-12Z" fill="#cf9469" stroke-width="2.4" />
        <path d="M109 52h12v10q7 3 7 10v14q0 5-5 5h-16q-5 0-5-5V72q0-7 7-10Z" fill="#9ce3e1" />
        <path d="M104 83q6-4 11 0t11 0v3q0 3-3 3h-16q-3 0-3-3Z" fill="#5abec8" stroke="none" />
        <path d="m110 69 11 3-3 12-11-3Z" fill="#fff3ca" stroke-width="1.6" />
        <path d="m109 77 10 3" stroke="#ed8278" stroke-width="1.8" />
        <path d="M106 73q0-4 3-6m-3 10v1" stroke="#f1fffa" stroke-width="1.8" />
        <path d="M108 54h14" stroke="#428785" stroke-width="2" />
      </g>
    {:else if id === 'rainbow-pinwheel'}
      <path d="m112 91 7-39" stroke="#af7251" stroke-width="4.5" />
      <path d="m112 91 7-39" stroke="#ffe0a8" stroke-width="1.6" />
      <g transform="translate(119 50)">
        {#each ['#ff88a7', '#ffe175', '#8fe0c0', '#a99bec'] as color, i (color)}
          <path
            d="M0 0Q-10-5-15-15 1-17 8-7Z"
            transform="rotate({90 * i})"
            fill={color}
            stroke-width="2.1"
          />
        {/each}
        <circle r="3.5" fill="#fff6d8" stroke-width="2" />
      </g>
    {:else if id === 'bubble-tea'}
      <path d="m118 59 3-16 7 1-4 16Z" fill="#a99bec" stroke-width="2.4" />
      <path d="m103 60 4 26q.5 5 5 5h7q4.5 0 5-5l5-26Z" fill="#e2a975" />
      <path d="M107 66q1 8 2 12" fill="none" stroke="#fff1d7" stroke-width="2" />
      <rect x="102" y="55" width="28" height="8" rx="3" fill="#fff1d7" stroke-width="2.5" />
      <path d="M118 73q-6-3-6 1 0 2 4 5 4-2 5-4 1-3-3-2Z" fill="#fef0d5" stroke="none" />
      <path d="M111 83h.1m6 3h.1m4-5h.1" stroke="#704655" stroke-width="3.6" />
    {:else if id === 'sailor-spyglass'}
      <path d="m112 91 2-13h5l-2 13Z" fill="#a27757" stroke-width="2.4" />
      <g transform="translate(116 69) rotate(-47)">
        <path d="M-17-4 10-7v14l-27-3Z" fill="#7d92d2" />
        <rect x="-19" y="-5" width="7" height="10" rx="2" fill="#edaf60" stroke-width="2.4" />
        <path d="M-8-2 8-4" fill="none" stroke="#c4dbff" stroke-width="2" />
        <rect x="7" y="-9" width="10" height="18" rx="3" fill="#ffd47c" />
        <ellipse cx="16" cy="0" rx="3" ry="7.2" fill="#90e2ec" stroke-width="2.2" />
        <path d="M16-3v2" stroke="#fff" stroke-width="1.7" />
      </g>
    {:else if id === 'whale-plush'}
      <path d="M126 74q1-8-1-13 6 0 8 6 2-4 5-4 1 10-8 14" fill="#8a9de2" stroke-width="2.4" />
      <path
        d="M132 77c-1 9-9 13-18 13-11 0-16-5-16-12 0-8 6-14 14-14 10 0 11 9 20 9Z"
        fill="#8a9de2"
      />
      <path d="M101 81q9 6 26 0-4 6-13 6-10 0-13-6Z" fill="#dfeafb" stroke="none" />
      <path d="M115 78q7-3 7 2-2 4-7 2" fill="#aab7ef" stroke-width="2" />
      <circle cx="105" cy="75" r="1.6" fill="var(--ink)" stroke="none" />
      <path d="M101 78q2 3 5 1" fill="none" stroke-width="1.6" />
      <path d="M109 78h1" stroke="#ffabc7" stroke-width="2.3" />
    {:else if id === 'brass-compass'}
      <!-- 底座接到保留的抓握点 (112, 91)，姿势变化时也由原触手握住。 -->
      <path d="M111 91l3-13 6 1-4 12Z" fill="#a97857" stroke-width="2.3" />
      <circle cx="118" cy="64" r="14.5" fill="#eab172" />
      <circle cx="118" cy="64" r="10.5" fill="#ffefc3" stroke-width="1.9" />
      <path d="m122 57-1 9-7 5 1-9Z" fill="#ee785e" stroke-width="1.7" />
      <path d="m115 62 3 2-4 7Z" fill="#6a9dcb" stroke="none" />
      <path d="M118 56h.1m8 8h.1m-8.2 8h.1m-8-8h.1" stroke="#a47958" stroke-width="1.6" />
      <circle cx="118" cy="64" r="1.6" fill="#fbe193" stroke-width="1.1" />
    {:else if id === 'crystal-wind-chime'}
      <path d="m112 91 4-46q1-7 8-7" stroke="#775f97" stroke-width="4.3" fill="none" />
      <path d="m112 90 4-45m8-7h10" stroke="#daccf9" stroke-width="1.7" fill="none" />
      <path d="M128 37v8m-8 5h16l-4-6h-8Z" fill="#ffda85" stroke-width="2.2" />
      <path d="M121 51v10m7-10v18m7-18v12" stroke-width="1.55" fill="none" />
      <path
        d="m121 59 4 5-4 8-4-8Zm7 8 4 5-4 9-4-9Zm7-6 4 5-4 8-4-8Z"
        fill="#aee7df"
        stroke-width="1.8"
      />
      <path d="M121 63v5m7 3v6m7-12v5" stroke="#fff" stroke-width="1.45" />
    {:else if id === 'firefly-lantern'}
      <path d="m112 91 4-14 6 1-5 13Z" fill="#79615d" stroke-width="2.2" />
      <path d="M114 48q-2-10 7-10t10 10" fill="none" stroke-width="2.4" />
      <path d="M108 53q0-5 5-6h16q5 1 5 6l1 19q0 5-6 7h-17q-5-2-5-7Z" fill="#77bab2" />
      <rect x="112" y="53" width="18" height="20" rx="4" fill="#f8d88d" stroke-width="2.1" />
      <path
        d="M116 64l1.2-2.8 1 2.8 2.8.8-2.8 1-1 2.7-1.2-2.7-2.7-1Zm8-7 1 2 2 .6-2 .9-1 2-.8-2-2.1-.9 2.1-.6Z"
        fill="#fff6bd"
        stroke="none"
      />
      <circle cx="125" cy="68" r="1.6" fill="#fff7d6" stroke="none" />
      <path d="M108 53h26m-27 20h28" fill="none" stroke="#426b69" stroke-width="2.3" />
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
      <!-- 贝壳底座延伸到 (112, 91) 附近，触手能压住底部而不悬空。 -->
      <path d="M112 78h12l-6 13q-2 2-5 0Z" fill="#ffcfbd" stroke-width="2.4" />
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
