<!-- 结算页 / 游戏结束：轻量提示本次新得的徽章，不遮挡结束练习，支持直接放到展示板 -->
<script lang="ts">
  import type { Badge } from '../../content/badges';
  import { ISLAND_BADGE_SET } from '../../content/island-badges';
  import { app } from '../state.svelte';
  import IslandBadgeArt from './IslandBadgeArt.svelte';

  let { badges }: { badges: readonly Badge[] } = $props();

  let fullTip = $state('');

  const uniqueBadges = $derived(
    badges.filter((b, idx, list) => list.findIndex((x) => x.id === b.id) === idx),
  );
  const showcase = $derived(app.profile?.showcase ?? []);

  async function pinToShowcase(id: string) {
    fullTip = '';
    const added = await app.addToShowcase(id);
    if (!added) {
      fullTip = '展示板已经放满 3 枚啦，不自动替换，去勋章墙换下一枚再放。';
    }
  }
</script>

{#if uniqueBadges.length}
  <div class="cap newbadges-box" role="status" aria-live="polite">
    <div class="newbadges-head">
      <b>
        {uniqueBadges.length === 1
          ? '你得到了一枚新章！'
          : `你得到了 ${uniqueBadges.length} 枚新章！`}
      </b>
      <button type="button" class="link" onclick={() => (app.route = { name: 'badges' })}>
        去勋章墙看看
      </button>
    </div>

    <div class="newbadges-list">
      {#each uniqueBadges as b (b.id)}
        {@const pinned = showcase.includes(b.id)}
        <div class="newbadge-row">
          <div class="newbadge-info">
            {#if ISLAND_BADGE_SET.has(b.id)}
              <IslandBadgeArt id={b.id} size={42} />
            {:else}
              <span class="medal got sm-medal" aria-hidden="true">{b.icon}</span>
            {/if}
            <span>{b.title}</span>
          </div>
          {#if pinned}
            <span class="pill ok">已在展示板</span>
          {:else}
            <button type="button" class="cap btn small" onclick={() => void pinToShowcase(b.id)}>
              放到展示板
            </button>
          {/if}
        </div>
      {/each}
    </div>

    {#if fullTip}
      <p class="ptip warn newbadges-tip">{fullTip}</p>
    {/if}
  </div>
{/if}

<style>
  .newbadges-box {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 12px 16px;
    background: #fff6cf;
    text-align: left;
  }

  .newbadges-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    flex-wrap: wrap;
  }

  .newbadges-head b {
    font-size: 16px;
    color: var(--ink);
  }

  .newbadges-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .newbadge-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    flex-wrap: wrap;
  }

  .newbadge-info {
    display: flex;
    align-items: center;
    gap: 8px;
    font-weight: 700;
    color: var(--ink);
  }

  .sm-medal {
    width: 42px;
    height: 42px;
    font-size: 21px;
  }

  .newbadges-tip {
    margin: 0;
    font-size: 13px;
  }
</style>
