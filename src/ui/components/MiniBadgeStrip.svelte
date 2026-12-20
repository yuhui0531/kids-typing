<script lang="ts">
  import type { ShowcaseItem } from '../showcase';
  import IslandBadgeArt from './IslandBadgeArt.svelte';

  let {
    items,
    decorative = false,
  }: { items: readonly ShowcaseItem[]; decorative?: boolean } = $props();
</script>

{#if items.length}
  <span
    class="mini-badge-strip"
    role={decorative ? undefined : 'group'}
    aria-label={decorative ? undefined : '徽章展览'}
    aria-hidden={decorative || undefined}
  >
    {#each items as item (item.id)}
      <span class="mini-badge" role="img" aria-label={item.title} title={item.title}>
        {#if item.isIslandBadge}
          <IslandBadgeArt id={item.id} size={18} />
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
    width: 22px;
    height: 22px;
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
</style>
