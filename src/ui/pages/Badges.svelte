<!-- 勋章墙：顶部「我的三枚得意章」展示板 + 徽章总览 + 出海图鉴 + 分类徽章墙 + 珊瑚礁画卷。Esc 回地图 -->
<script lang="ts">
  import { SvelteMap } from 'svelte/reactivity';
  import { COLLECTIONS } from '../../activities/index';
  import PageHeader from '../components/PageHeader.svelte';
  import { monthDay } from '../../engine/time';
  import { BADGES, BADGE_GROUPS, type Badge, type BadgeGroup } from '../../content/badges';
  import {
    evaluateIslandBadges,
    getBadgeStory,
    ISLAND_BADGE_SET,
  } from '../../content/island-badges';
  import ReefScroll from '../../activities/reef/ReefScroll.svelte';
  import { app } from '../state.svelte';
  import Icon, { type IconName } from '../components/Icon.svelte';
  import IslandBadgeArt from '../components/IslandBadgeArt.svelte';
  import BadgeShowcase, { type ShowcaseItem } from '../components/BadgeShowcase.svelte';
  import BadgePostcard from '../components/BadgePostcard.svelte';

  const GROUP_ICON: Record<BadgeGroup, IconName> = {
    学习: 'book',
    海岛: 'sail',
    小岛: 'island',
    坚持: 'flame',
    本领: 'bolt',
    游戏: 'gamepad',
  };
  const GROUP_COLOR: Record<BadgeGroup, string> = {
    学习: 'c-sea',
    海岛: 'c-sea',
    小岛: 'c-green',
    坚持: 'c-red',
    本领: 'c-sun',
    游戏: 'c-violet',
  };

  const collected = $derived(app.profile?.badges ?? {});
  const got = $derived(
    Object.fromEntries(
      BADGES.filter((b) => Object.hasOwn(collected, b.id)).map((b) => [b.id, collected[b.id]]),
    ),
  );
  const collection = $derived(
    Object.entries(collected).flatMap(([key, at]) => {
      const [namespace, id] = key.split(':');
      const entry = COLLECTIONS.get(namespace!);
      return entry && id
        ? [{ key, at, label: entry.rule.label(id), icon: entry.activity.icon }]
        : [];
    }),
  );
  const count = $derived(Object.keys(got).length);
  const date = (t: number) => {
    const d = monthDay(t);
    return `${d.month}月${d.day}日`;
  };

  // 当前孩子已拥有的可展示项（徽章 + 出海图鉴藏品）
  const ownedShowcaseMap = $derived.by(() => {
    const map = new SvelteMap<string, ShowcaseItem>();
    for (const b of BADGES) {
      if (!Object.hasOwn(collected, b.id)) continue;
      map.set(b.id, {
        id: b.id,
        title: b.title,
        icon: b.icon,
        story: getBadgeStory(b.id),
        isIslandBadge: ISLAND_BADGE_SET.has(b.id),
      });
    }
    for (const item of collection) {
      map.set(item.key, {
        id: item.key,
        title: item.label,
        icon: item.icon,
        story: getBadgeStory(item.key),
        isIslandBadge: false,
        collectionInfo: '出海图鉴',
      });
    }
    return map;
  });

  const selectedIds = $derived(
    (app.profile?.showcase ?? []).filter((id) => ownedShowcaseMap.has(id)).slice(0, 3),
  );
  const selectedItems = $derived(selectedIds.map((id) => ownedShowcaseMap.get(id)!));

  let showcaseOpen = $state(false);
  let postcardOpen = $state(false);
  let showcaseNotice = $state('');
  let values = $state<Record<string, number>>({});

  $effect(() => {
    const profile = app.profile;
    const repo = app.repo;
    void app.dataRev;
    if (!profile || !repo) {
      values = {};
      return;
    }
    let live = true;
    const profileId = profile.id;
    void Promise.all([
      repo.listSessions(profileId),
      repo.listFamilyItems('routebook'),
      repo.getVariantExposure(profileId),
    ])
      .then(async ([sessions, familyItems, variantExposure]) => {
        if (!live || app.profile?.id !== profileId) return;
        const input = {
          progress: app.progress,
          sessions,
          games: app.profile?.games ?? {},
          memberId: profileId,
          familyItems,
          variantExposure,
        };
        values = Object.fromEntries(BADGES.map((b) => [b.id, b.value(input)]));
        const eligibleIsland = evaluateIslandBadges({
          memberId: profileId,
          sessions,
          familyItems,
          variantExposure,
        });
        const missing = eligibleIsland.filter((id) => app.profile?.badges?.[id] === undefined);
        if (missing.length > 0) {
          const { fresh } = await repo.awardBadges(profileId, missing);
          if (live && fresh.length > 0) {
            await app.afterDataReplaced();
          }
        }
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  });

  $effect(() => {
    void app.profile?.id;
    showcaseOpen = false;
    postcardOpen = false;
    showcaseNotice = '';
  });

  const goal = (b: Badge) => b.goal ?? 1;
  const ratio = (b: Badge) => Math.min(1, (values[b.id] ?? 0) / goal(b));
  const left = (b: Badge) => Math.max(0, goal(b) - Math.floor(values[b.id] ?? 0));

  /** 快要得到的：能计数、已经有进度的，按完成比例排 */
  const soon = $derived(
    BADGES.filter((b) => !got[b.id] && goal(b) > 1 && (values[b.id] ?? 0) > 0)
      .sort((a, b) => ratio(b) - ratio(a))
      .slice(0, 3),
  );

  // 总进度圆环
  const R = 40;
  const C = 2 * Math.PI * R;

  function moveShowcase(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= selectedIds.length) return;
    const next = [...selectedIds];
    [next[index], next[target]] = [next[target]!, next[index]!];
    showcaseNotice = '';
    void app.setShowcase(next);
  }

  function removeShowcase(id: string) {
    showcaseNotice = '';
    void app.setShowcase(selectedIds.filter((item) => item !== id));
  }

  function toggleShowcase(id: string) {
    if (selectedIds.includes(id)) {
      removeShowcase(id);
      return;
    }
    if (selectedIds.length >= 3) {
      showcaseNotice = '展示板已经放满 3 枚啦，先取下一枚再换上新的。';
      return;
    }
    showcaseNotice = '';
    void app.setShowcase([...selectedIds, id]);
  }
</script>

<svelte:window
  onkeydown={(e) => {
    if (e.key === 'Escape' && !showcaseOpen && !postcardOpen) {
      app.route = { name: 'map' };
    }
  }}
/>

<section class="screen on content-screen" id="badges">
  <PageHeader
    title="勋章墙"
    subtitle="每一枚都是你努力的证明"
    onBack={() => (app.route = { name: 'map' })}
  />

  <div class="pagecol stack">
    <section class="cap pcard2 showcase-editor" aria-label="我的三枚得意章">
      <header>
        <span class="pbadge c-sun"><Icon name="star" size={22} /></span>
        <div class="ttl">我的三枚得意章</div>
        <span class="pill" class:ok={selectedItems.length > 0}>
          已选 {selectedItems.length} / 3
        </span>
      </header>

      <div class="showcase-selected-grid">
        {#each [0, 1, 2] as slotIndex (slotIndex)}
          {@const item = selectedItems[slotIndex]}
          {#if item}
            <div class="showcase-slot-card">
              <div class="slot-head">
                <span class="slot-index">第 {slotIndex + 1} 枚</span>
                <div class="slot-controls">
                  <button
                    type="button"
                    class="cap btn small slot-icon-btn"
                    disabled={slotIndex === 0}
                    aria-label="把 {item.title} 向左移"
                    title="左移"
                    onclick={() => moveShowcase(slotIndex, -1)}
                  >
                    <Icon name="back" size={16} />
                  </button>
                  <button
                    type="button"
                    class="cap btn small slot-icon-btn slot-next-icon"
                    disabled={slotIndex === selectedItems.length - 1}
                    aria-label="把 {item.title} 向右移"
                    title="右移"
                    onclick={() => moveShowcase(slotIndex, 1)}
                  >
                    <Icon name="back" size={16} />
                  </button>
                  <button
                    type="button"
                    class="cap btn small slot-icon-btn slot-remove-btn"
                    aria-label="从展示板取下 {item.title}"
                    title="取下"
                    onclick={() => removeShowcase(item.id)}
                  >
                    <Icon name="close" size={16} />
                  </button>
                </div>
              </div>
              <div class="slot-main">
                <div class="slot-art-wrap">
                  {#if item.isIslandBadge}
                    <IslandBadgeArt id={item.id} size={56} />
                  {:else}
                    <span class="medal got slot-medal" aria-hidden="true">{item.icon}</span>
                  {/if}
                </div>
                <div class="slot-text">
                  <div class="slot-title-row">
                    <b>{item.title}</b>
                    {#if item.collectionInfo}
                      <span class="pill">{item.collectionInfo}</span>
                    {/if}
                  </div>
                  <small>{item.story}</small>
                </div>
              </div>
            </div>
          {:else}
            <div class="showcase-slot-empty">
              <span class="slot-empty-circle" aria-hidden="true">
                <Icon name="medal" size={24} />
              </span>
              <b>第 {slotIndex + 1} 个展位</b>
              <small>点下方已得到的徽章或藏品别上来</small>
            </div>
          {/if}
        {/each}
      </div>

      {#if selectedItems.length > 0}
        <div class="showcase-actions-row">
          <button
            type="button"
            class="cap btn"
            onclick={() => {
              showcaseNotice = '';
              postcardOpen = true;
            }}
          >
            <Icon name="download" size={18} />
            打印明信片
          </button>
          <button
            type="button"
            class="cap btn primary"
            onclick={() => {
              showcaseNotice = '';
              showcaseOpen = true;
            }}
          >
            <Icon name="eye" size={18} />
            给朋友看
          </button>
        </div>
      {/if}

      {#if showcaseNotice}
        <p class="ptip warn" role="status">{showcaseNotice}</p>
      {/if}
    </section>

    <section class="cap pcard2 bhero">
      <div class="bring">
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <circle cx="50" cy="50" r={R} class="bg" />
          <circle
            cx="50"
            cy="50"
            r={R}
            class="fg"
            stroke-dasharray="{(count / BADGES.length) * C} {C}"
          />
        </svg>
        <div><b>{count}</b><small>/ {BADGES.length}</small></div>
      </div>
      <div class="hero-text">
        <div class="h2">已经得到 {count} 枚徽章！</div>
        <div class="ptip">
          {count === BADGES.length
            ? '全部集齐了，太厉害了！'
            : `还有 ${BADGES.length - count} 枚等你来拿，坚持练习就能点亮它们。`}
        </div>
      </div>
      {#if soon.length}
        <div class="soon">
          <div class="label"><Icon name="sparkle" size={16} /> 快要得到</div>
          {#each soon as b (b.id)}
            <div class="soon-row">
              {#if ISLAND_BADGE_SET.has(b.id)}
                <IslandBadgeArt id={b.id} size={38} earned={false} />
              {:else}
                <span class="medal sm">{b.icon}</span>
              {/if}
              <div class="soon-main">
                <div class="soon-top"><b>{b.title}</b><small>还差 {left(b)}</small></div>
                <div class="meter"><i style:width="{ratio(b) * 100}%"></i></div>
              </div>
            </div>
          {/each}
        </div>
      {/if}
    </section>

    {#if collection.length}
      <section class="cap pcard2">
        <header>
          <span class="pbadge c-sun"><Icon name="box" size={22} /></span>
          <div class="ttl">出海图鉴</div>
          <span class="pill">{collection.length} 件藏品</span>
        </header>
        <div class="bw-grid">
          {#each collection as item (item.key)}
            {@const pinned = selectedIds.includes(item.key)}
            <div class="bw-tile got">
              <span class="medal got" aria-hidden="true">{item.icon}</span><b>{item.label}</b>
              <small class="when">{date(item.at)}得到</small>
              <button
                type="button"
                class="cap btn small tile-pin-btn"
                aria-pressed={pinned}
                onclick={() => toggleShowcase(item.key)}
              >
                {pinned ? '已在展示板' : '放到展示板'}
              </button>
            </div>
          {/each}
        </div>
      </section>
    {/if}

    {#each BADGE_GROUPS as g (g)}
      {@const list = BADGES.filter((b) => b.group === g)}
      <section class="cap pcard2">
        <header>
          <span class="pbadge {GROUP_COLOR[g]}"><Icon name={GROUP_ICON[g]} size={22} /></span>
          <div class="ttl">{g}</div>
          <span class="pill" class:ok={list.every((b) => got[b.id])}>
            {list.filter((b) => got[b.id]).length} / {list.length}
          </span>
        </header>
        <div class="bw-grid">
          {#each list as b (b.id)}
            {@const at = got[b.id]}
            {@const pinned = selectedIds.includes(b.id)}
            <div class="bw-tile" class:got={at}>
              {#if ISLAND_BADGE_SET.has(b.id)}
                <IslandBadgeArt id={b.id} size={64} earned={Boolean(at)} />
              {:else}
                <span class="medal" class:got={at}>{b.icon}</span>
              {/if}
              <b>{b.title}</b>
              {#if at}
                <small class="when">{date(at)}得到</small>
                <button
                  type="button"
                  class="cap btn small tile-pin-btn"
                  aria-pressed={pinned}
                  onclick={() => toggleShowcase(b.id)}
                >
                  {pinned ? '已在展示板' : '放到展示板'}
                </button>
              {:else}
                <small>{b.how}</small>
                {#if goal(b) > 1}
                  <div class="meter"><i style:width="{ratio(b) * 100}%"></i></div>
                  <small class="left">还差 {left(b)}</small>
                {/if}
              {/if}
            </div>
          {/each}
        </div>
      </section>
    {/each}
    <ReefScroll {collected} />
  </div>
</section>

<BadgeShowcase
  open={showcaseOpen}
  selectedBadges={selectedItems}
  onClose={() => (showcaseOpen = false)}
/>

<BadgePostcard
  open={postcardOpen}
  selectedBadges={selectedItems}
  onClose={() => (postcardOpen = false)}
/>

<style>
  .showcase-editor {
    background:
      repeating-linear-gradient(
        -35deg,
        transparent 0 22px,
        color-mix(in srgb, var(--paper-2) 45%, transparent) 22px 30px
      ),
      var(--card);
  }

  .showcase-selected-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 14px;
  }

  .showcase-slot-card {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 14px;
    border-radius: 18px;
    background: linear-gradient(180deg, #fffdf8 0%, color-mix(in srgb, var(--ring) 16%, #fff) 100%);
    border: 2.5px solid var(--ink);
    box-shadow: 0 5px 0 color-mix(in srgb, var(--ring) 55%, var(--ink));
  }

  .showcase-slot-empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
    gap: 6px;
    min-height: 146px;
    padding: 16px 14px;
    border-radius: 18px;
    border: 2.5px dashed color-mix(in srgb, var(--ink) 28%, transparent);
    background: color-mix(in srgb, var(--paper) 82%, #fff);
    color: var(--ink-soft);
  }

  .showcase-slot-empty b {
    font-size: 14px;
    color: var(--ink);
  }

  .showcase-slot-empty small {
    font-size: 12.5px;
    line-height: 1.45;
  }

  .slot-empty-circle {
    width: 48px;
    height: 48px;
    border-radius: 50%;
    border: 2px dashed color-mix(in srgb, var(--ink) 32%, transparent);
    background: var(--card);
    display: grid;
    place-items: center;
    color: var(--ink-soft);
  }

  .slot-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .slot-index {
    padding: 2px 10px;
    border-radius: 99px;
    border: 2px solid var(--ink);
    background: var(--ring);
    font-size: 12px;
    font-weight: 800;
    color: var(--ink);
  }

  .slot-main {
    display: flex;
    align-items: flex-start;
    gap: 12px;
  }

  .slot-art-wrap {
    flex: none;
    display: grid;
    place-items: center;
  }

  .slot-medal {
    width: 56px;
    height: 56px;
    font-size: 28px;
    flex: none;
  }

  .slot-text {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }

  .slot-title-row {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
  }

  .slot-text small {
    font-size: 13px;
    line-height: 1.45;
    color: var(--ink-soft);
  }

  .slot-controls {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .slot-icon-btn {
    min-width: 40px;
    min-height: 40px;
    padding: 0 8px;
    justify-content: center;
  }

  .slot-next-icon :global(svg) {
    transform: rotate(180deg);
  }

  .slot-remove-btn:hover:not(:disabled) {
    background: color-mix(in srgb, var(--bad) 14%, #fff);
    border-color: var(--bad);
  }

  .showcase-actions-row {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 12px;
    flex-wrap: wrap;
  }

  .tile-pin-btn {
    margin-top: auto;
    min-height: 40px;
    font-size: 13px;
    padding: 6px 10px;
    width: 100%;
    justify-content: center;
  }

  .tile-pin-btn[aria-pressed='true'] {
    background: var(--paper-2);
    border-color: var(--ink);
  }

  @media (max-width: 860px) {
    .showcase-selected-grid {
      grid-template-columns: minmax(0, 1fr);
    }
    .showcase-slot-empty {
      min-height: 104px;
    }
    .showcase-actions-row {
      justify-content: stretch;
    }
    .showcase-actions-row .btn {
      flex: 1 1 160px;
      justify-content: center;
    }
  }

  @media (max-width: 520px) {
    .showcase-editor > header {
      gap: 8px;
    }
    .showcase-editor > header .ttl {
      font-size: 18px;
      white-space: nowrap;
    }
  }
</style>
