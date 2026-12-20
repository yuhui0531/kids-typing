<script lang="ts">
  import type { ShowcaseItem } from '../showcase';
  import BadgeArt from './BadgeArt.svelte';

  let {
    items,
    decorative = false,
    large = false,
  }: { items: readonly ShowcaseItem[]; decorative?: boolean; large?: boolean } = $props();
</script>

{#if items.length}
  <span
    class="mini-badge-strip"
    class:large
    role={decorative ? undefined : 'group'}
    aria-label={decorative ? undefined : '徽章展览'}
    aria-hidden={decorative || undefined}
  >
    {#each items as item (item.id)}
      <span class="mini-badge" role="img" aria-label={item.title} title={item.title}>
        {#if !item.collectionInfo}
          <BadgeArt id={item.id} size={large ? 23 : 18} />
        {:else}
          <span aria-hidden="true">{item.icon}</span>
        {/if}
      </span>
    {/each}
  </span>
{/if}

<style>
  .mini-badge-strip {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px;
  }
  .mini-badge {
    display: inline-grid;
    flex: none;
    width: var(--badge-size, 22px);
    height: var(--badge-size, 22px);
    place-items: center;
    border: 1px solid transparent;
    border-radius: 6px;
    font-size: 13px;
    line-height: 1;
  }
  .mini-badge:hover {
    border-color: #e3ce9e;
    background: #fff3d3;
  }
  .large {
    --badge-size: 25px;
    gap: 2px;
  }
  .large .mini-badge {
    font-size: 18px;
  }
  .large .mini-badge :global(svg) {
    max-width: calc(var(--badge-size) - 2px);
    max-height: calc(var(--badge-size) - 2px);
  }
  @media (max-width: 700px) {
    .large {
      --badge-size: 22px;
    }
    .large .mini-badge {
      font-size: 16px;
    }
  }
  @media (max-width: 360px) {
    .large {
      --badge-size: 18px;
    }
    .large .mini-badge {
      font-size: 14px;
    }
  }
</style>
