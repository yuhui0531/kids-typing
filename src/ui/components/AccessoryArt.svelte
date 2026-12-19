<!-- 货架、心愿和确认清单沿用练习中小八的装扮图案。by AI.Coding -->
<script lang="ts">
  import type { Item } from '../fitting';
  import Mascot from './Mascot.svelte';
  import WearIcon, { wearViewBoxes } from './WearIcon.svelte';

  let { item }: { item: Item } = $props();
</script>

<div class="accessory-art" aria-hidden="true">
  {#if item.slot === 'keycap'}
    <span class="keys" data-keycap={item.id}><b>F</b><b>J</b></span>
  {:else if item.slot === 'color'}
    <Mascot portrait animated={false} previewWear={{ color: item.id }} />
  {:else if item.slot === 'pose'}
    <Mascot roomy dressed={false} animated={false} previewWear={{ pose: item.id }} />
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
