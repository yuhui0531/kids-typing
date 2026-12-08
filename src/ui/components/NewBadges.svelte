<!-- 结算页 / 游戏结束：轻量提示本次新得的徽章，不遮挡结束练习，支持直接放到展示板 -->
<script lang="ts">
  import type { Badge } from '../../content/badges';
  import { ISLAND_BADGE_SET } from '../../content/island-badges';
  import { app } from '../state.svelte';
  import IslandBadgeArt from './IslandBadgeArt.svelte';
  import Icon from './Icon.svelte';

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
  <div class="newbadges-box" role="status" aria-live="polite">
    <div class="newbadges-head">
      <b>
        <Icon name="medal" size={18} />
        {uniqueBadges.length === 1
          ? '你得到了一枚新章！'
          : `你得到了 ${uniqueBadges.length} 枚新章！`}
      </b>
      <button type="button" class="link" onclick={() => (app.route = { name: 'badges' })}>
        去勋章墙看看
      </button>
    </div>

    <ul class="newbadges-list">
      {#each uniqueBadges as b, i (b.id)}
        {@const pinned = showcase.includes(b.id)}
        <li class="newbadge" style:animation-delay="{0.35 + i * 0.08}s">
          {#if ISLAND_BADGE_SET.has(b.id)}
            <IslandBadgeArt id={b.id} size={52} />
          {:else}
            <span class="medal got sm-medal" aria-hidden="true">{b.icon}</span>
          {/if}
          <span class="nb-title">{b.title}</span>
          {#if pinned}
            <span class="nb-pin on"><Icon name="check" size={14} />已在展示板</span>
          {:else}
            <button
              type="button"
              class="nb-pin"
              aria-label="把{b.title}放到展示板"
              onclick={() => void pinToShowcase(b.id)}
            >
              放到展示板
            </button>
          {/if}
        </li>
      {/each}
    </ul>

    {#if fullTip}
      <p class="ptip warn newbadges-tip">{fullTip}</p>
    {/if}
  </div>
{/if}

<style>
  .newbadges-box {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 14px 16px 16px;
    border: var(--bw) solid var(--ink);
    border-radius: 16px;
    background: radial-gradient(circle at 90% 0%, #fff9e2 0 30%, transparent 60%), #fff1bf;
    box-shadow: 0 5px 0 var(--ink);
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
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font: 400 19px var(--f-head);
    color: var(--ink);
  }
  .newbadges-list {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(136px, 1fr));
    gap: 10px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .newbadge {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    padding: 10px 6px 8px;
    border-radius: 14px;
    background: color-mix(in srgb, var(--card) 80%, transparent);
    text-align: center;
    animation: nb-in 0.45s cubic-bezier(0.3, 1.5, 0.5, 1) both;
  }
  .nb-title {
    font-size: 14px;
    font-weight: 800;
    line-height: 1.25;
  }
  .sm-medal {
    width: 52px;
    height: 52px;
    font-size: 26px;
  }
  .nb-pin {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    min-height: 30px;
    padding: 2px 10px;
    border: 2px solid var(--ink);
    border-radius: 99px;
    background: var(--card);
    color: var(--ink);
    font: inherit;
    font-size: 12px;
    font-weight: 800;
    white-space: nowrap;
    cursor: pointer;
  }
  .nb-pin:hover {
    background: var(--ring);
  }
  .nb-pin.on {
    border-color: transparent;
    background: color-mix(in srgb, var(--good) 16%, white);
    color: var(--good);
    cursor: default;
  }
  .newbadges-tip {
    margin: 0;
    font-size: 13px;
  }
  @keyframes nb-in {
    from {
      opacity: 0;
      transform: scale(0.6) translateY(8px);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .newbadge {
      animation: none;
    }
  }
</style>
