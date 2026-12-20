<!-- 货架、心愿和确认清单沿用练习中小八的装扮图案。by AI.Coding -->
<script lang="ts">
  import type { Item } from '../fitting';
  import BackgroundEffect from './BackgroundEffect.svelte';
  import KeyboardStyleArt from './KeyboardStyleArt.svelte';
  import Mascot from './Mascot.svelte';
  import WearIcon, { wearViewBoxes } from './WearIcon.svelte';

  let { item }: { item: Item } = $props();
  const waveHeights = [
    [8, 14, 22, 14, 8],
    [10, 18, 29, 18, 10],
    [11, 26, 16, 26, 11],
    [7, 18, 24, 12, 7],
    [18, 29, 22, 13, 9],
    [6, 16, 28, 22, 8],
    [16, 26, 13, 20, 9],
    [10, 22, 31, 22, 10],
    [12, 25, 33, 16, 10],
  ];
  const waveColors = [
    '#9097b9',
    '#fac677',
    '#7bc8f4',
    '#ef888d',
    '#e99d5d',
    '#62d8b9',
    '#94aefe',
    '#e98eae',
    '#bc9efe',
  ];
</script>

<div class="accessory-art" aria-hidden="true">
  {#if item.slot === 'keyboard' || (item.slot === 'keycap' && 'design' in item)}
    <KeyboardStyleArt design={item.design} caps={item.slot === 'keycap'} />
  {:else if item.slot === 'keycap'}
    <span class="keys" data-keycap={item.id}><b>F</b><b>J</b></span>
  {:else if item.slot === 'color'}
    <Mascot portrait animated={false} previewWear={{ color: item.id }} />
  {:else if item.slot === 'pose'}
    <Mascot roomy dressed={false} animated={false} previewWear={{ pose: item.id }} />
  {:else if item.slot === 'effect'}
    <BackgroundEffect effect={item.id} thumbnail />
  {:else if item.slot === 'sound'}
    <svg viewBox="0 0 64 54" fill="none">
      <rect
        x="4"
        y="2"
        width="56"
        height="48"
        rx="13"
        fill={waveColors[item.tone]}
        stroke="var(--ink)"
        stroke-width="2.4"
      />
      {#each waveHeights[item.tone]! as height, i (i)}
        <path
          d="M{16 + i * 8} {26 - height / 2}v{height}"
          stroke="var(--ink)"
          stroke-width="3.2"
          stroke-linecap="round"
        />
      {/each}
    </svg>
  {:else}
    <svg viewBox={wearViewBoxes[item.id]}>
      <WearIcon id={item.id} slot={item.slot} shelf />
    </svg>
  {/if}
</div>

<style>
  .accessory-art {
    display: grid;
    place-items: center;
    width: 100%;
    height: 100%;
    min-height: 0;
    grid-template: minmax(0, 1fr) / minmax(0, 1fr);
    container-type: size;
  }
  svg,
  .accessory-art :global(.mascot) {
    width: 90%;
    height: 90%;
    max-width: 100%;
    max-height: 100%;
  }
  .keys {
    display: flex;
    justify-content: center;
    gap: 0.16em;
    font: 800 min(30cqw, 58cqh, 24px)/1.2 var(--f-num);
  }
  b {
    display: grid;
    place-items: center;
    background: var(--cap-tint, var(--paper));
    color: var(--ink);
    width: 1.34em;
    aspect-ratio: 1;
    border-radius: 0.34em;
    border: max(1px, 0.09em) solid var(--ink);
    box-shadow:
      inset 0 0.12em #fff7,
      0 0.13em var(--ink);
  }
  [data-keycap='rainbow-candy'] b {
    background: linear-gradient(135deg, #ffd87a, #ffb8ba 45%, #b9a7ff);
  }
  [data-keycap='rainbow-candy'] b + b {
    background: linear-gradient(135deg, #b9a7ff, #a2d7ff 45%, #94edc7);
  }
</style>
