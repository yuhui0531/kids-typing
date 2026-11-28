<!-- 结算页 / 游戏结束：这次新得的勋章 -->
<script lang="ts">
  import type { Badge } from '../../content/badges';
  import { app } from '../state.svelte';

  let { badges }: { badges: readonly Badge[] } = $props();
</script>

{#if badges.length}
  <button class="cap newbadges" onclick={() => (app.route = { name: 'badges' })}>
    <b>获得新勋章！</b>
    {#each badges as b (b.id)}
      <span class="nb"><span class="medal got">{b.icon}</span>{b.title}</span>
    {/each}
  </button>
{/if}
