<!-- 勋章墙：展示板、徽章总览、出海图鉴、分类徽章墙与珊瑚礁画卷。by AI.Coding -->
<script lang="ts">
  import { tick } from 'svelte';
  import { COLLECTIONS } from '../../activities/index';
  import PageHeader from '../components/PageHeader.svelte';
  import { canUseShortcut } from '../../input/keyboard';
  import { monthDay } from '../../engine/time';
  import { BADGES, BADGE_GROUPS, type Badge, type BadgeGroup } from '../../content/badges';
  import { evaluateIslandBadges } from '../../content/island-badges';
  import ReefScroll from '../../activities/reef/ReefScroll.svelte';
  import { app } from '../state.svelte';
  import Icon, { type IconName } from '../components/Icon.svelte';
  import BadgeArt from '../components/BadgeArt.svelte';
  import BadgeShowcase from '../components/BadgeShowcase.svelte';
  import { SHOWCASE_LIMIT } from '../../engine/member-appearance';
  import { moveShowcaseItem, ownedShowcaseItems } from '../showcase';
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
  const memberId = $derived(app.profile?.id);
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

  const ownedShowcaseMap = $derived(ownedShowcaseItems(collected));
  const selectedIds = $derived(
    (app.profile?.showcase ?? []).filter((id) => ownedShowcaseMap.has(id)).slice(0, SHOWCASE_LIMIT),
  );
  const selectedItems = $derived(selectedIds.map((id) => ownedShowcaseMap.get(id)!));
  const slotCount = $derived(Math.max(3, Math.min(SHOWCASE_LIMIT, selectedItems.length + 1)));

  let showcaseOpen = $state(false);
  let postcardOpen = $state(false);
  let showcaseNotice = $state('');
  let saving = $state(false);
  let dragging = $state.raw<{ from: number; ids: readonly string[] }>();
  let over = $state<number>();
  let slots: HTMLDivElement;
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
            await app.afterDataReplaced(false);
          }
        }
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  });

  $effect(() => {
    // 同一成员的后台同步不能把正在查看的预览关掉。
    void memberId;
    cancelDrag();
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

  /** 所有编辑均等待同一笔本机保存完成，防止重复点击互相覆盖。 */
  async function saveShowcase(ids: string[]) {
    if (saving) return false;
    saving = true;
    showcaseNotice = '';
    try {
      return await app.setShowcase(ids);
    } catch {
      showcaseNotice = '展示板暂时没存好，请再试一次。';
      return false;
    } finally {
      saving = false;
    }
  }

  /** 顺移后让键盘焦点跟随原展品，移到边界时改选仍可用的方向。 */
  async function moveShowcase(from: number, to: number, trigger?: HTMLButtonElement) {
    const next = moveShowcaseItem(selectedIds, from, to);
    if (!next || !(await saveShowcase(next)) || !trigger) return;
    await tick();
    if (document.activeElement !== trigger && document.activeElement !== document.body) return;
    const row = slots?.children[to];
    const direction = to > from ? '.slot-next-icon' : '.slot-prev-icon';
    const control =
      row?.querySelector<HTMLButtonElement>(direction + ':enabled') ??
      row?.querySelector<HTMLButtonElement>('.slot-controls button:enabled');
    control?.focus();
  }

  /** 只允许本展示板的拖动，跨档案或同步期间改变的展位不得继续写回。 */
  function startDrag(event: DragEvent, from: number) {
    if (!event.dataTransfer || saving || selectedIds.length < 2) return event.preventDefault();
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('application/x-showcase-position', String(from));
    dragging = { from, ids: selectedIds };
  }

  /** 只在有展品的位置显示落点。 */
  function dragOver(event: DragEvent, to: number) {
    if (!dragging || dragging.from === to) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
    over = to;
  }

  /** 无效落点和 Esc 均恢复原始展示。 */
  function cancelDrag() {
    dragging = undefined;
    over = undefined;
  }

  /** 仅在松手时写入，悬停期间只预览位置。 */
  function dropBadge(event: DragEvent, to: number) {
    if (!dragging) return;
    event.preventDefault();
    if (dragging.ids === selectedIds) void moveShowcase(dragging.from, to);
    cancelDrag();
  }

  /** 取下时保留其他展品的相对次序。 */
  function removeShowcase(id: string) {
    void saveShowcase(selectedIds.filter((item) => item !== id));
  }

  /** 已选则取下，未选则按顺序追加到下一个空展位。 */
  function toggleShowcase(id: string) {
    if (selectedIds.includes(id)) {
      removeShowcase(id);
      return;
    }
    if (selectedIds.length >= SHOWCASE_LIMIT) {
      showcaseNotice = `展示板已经放满 ${SHOWCASE_LIMIT} 枚啦，先取下一枚再换上新的。`;
      return;
    }
    void saveShowcase([...selectedIds, id]);
  }
</script>

<svelte:window
  onkeydown={(e) => {
    if (e.key !== 'Escape' || !canUseShortcut(e) || app.rest || showcaseOpen || postcardOpen)
      return;
    if (dragging) cancelDrag();
    else app.route = { name: 'map' };
  }}
/>

<section class="screen on content-screen" id="badges">
  <PageHeader
    title="勋章墙"
    subtitle="每一枚都是你努力的证明"
    onBack={() => (app.route = { name: 'map' })}
  />

  <div class="pagecol stack">
    <section class="cap pcard2 showcase-editor" aria-label="我的徽章展览">
      <header>
        <span class="pbadge c-sun"><Icon name="star" size={22} /></span>
        <div class="ttl">我的徽章展览</div>
        <span class="pill" class:ok={selectedItems.length > 0}>
          已选 {selectedItems.length} / {SHOWCASE_LIMIT}
        </span>
      </header>

      {#if selectedItems.length < SHOWCASE_LIMIT}
        <small class="showcase-hint">点下方已得到的徽章或藏品别上来</small>
      {/if}
      <div class="showcase-selected-grid" bind:this={slots} aria-busy={saving}>
        {#each { length: slotCount } as _, slotIndex (slotIndex)}
          {@const item = selectedItems[slotIndex]}
          {#if item}
            <div
              class="showcase-slot-card"
              role="group"
              aria-label={`第 ${slotIndex + 1} 枚 · ${item.title}`}
              class:dragged={dragging?.from === slotIndex}
              class:insert-before={over === slotIndex && dragging && dragging.from > slotIndex}
              class:insert-after={over === slotIndex && dragging && dragging.from < slotIndex}
              ondragover={(event) => dragOver(event, slotIndex)}
              ondragleave={(event) => {
                if (
                  over === slotIndex &&
                  !(
                    event.relatedTarget instanceof Node &&
                    event.currentTarget.contains(event.relatedTarget)
                  )
                )
                  over = undefined;
              }}
              ondrop={(event) => dropBadge(event, slotIndex)}
            >
              <div class="slot-head">
                <span
                  class="slot-index"
                  aria-hidden="true"
                  draggable={selectedItems.length > 1 && !saving}
                  title={selectedItems.length > 1 ? '拖动调整位置，也可以点左右箭头' : undefined}
                  ondragstart={(event) => startDrag(event, slotIndex)}
                  ondragend={cancelDrag}
                >
                  第 {slotIndex + 1} 枚
                </span>
                <div class="slot-controls">
                  <button
                    type="button"
                    class="cap btn small slot-icon-btn slot-prev-icon"
                    disabled={slotIndex === 0}
                    aria-label="把 {item.title} 向左移"
                    title="左移"
                    onclick={(event) =>
                      void moveShowcase(slotIndex, slotIndex - 1, event.currentTarget)}
                  >
                    <Icon name="back" size={16} />
                  </button>
                  <button
                    type="button"
                    class="cap btn small slot-icon-btn slot-next-icon"
                    disabled={slotIndex === selectedItems.length - 1}
                    aria-label="把 {item.title} 向右移"
                    title="右移"
                    onclick={(event) =>
                      void moveShowcase(slotIndex, slotIndex + 1, event.currentTarget)}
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
                  {#if !item.collectionInfo}
                    <BadgeArt id={item.id} size={56} />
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
            预览明信片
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
              <BadgeArt id={b.id} size={38} earned={false} />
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
                aria-label={(pinned ? '已在展示板，点击取下 ' : '放到展示板 ') + item.label}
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
              <BadgeArt id={b.id} size={64} earned={Boolean(at)} />
              <b>{b.title}</b>
              {#if at}
                <small class="when">{date(at)}得到</small>
                <button
                  type="button"
                  class="cap btn small tile-pin-btn"
                  aria-pressed={pinned}
                  aria-label={(pinned ? '已在展示板，点击取下 ' : '放到展示板 ') + b.title}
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
    position: relative;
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
    align-items: center;
    justify-content: center;
    min-height: 88px;
    flex-direction: row;
    gap: 12px;
    padding: 12px;
    border-radius: 18px;
    border: 2.5px dashed color-mix(in srgb, var(--ink) 28%, transparent);
    background: color-mix(in srgb, var(--paper) 82%, #fff);
    color: var(--ink-soft);
  }

  .showcase-slot-empty b {
    font-size: 14px;
    color: var(--ink);
  }

  .showcase-hint {
    color: var(--ink-soft);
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
    white-space: nowrap;
  }
  .slot-index[draggable='true'] {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding-block: 6px;
    cursor: grab;
  }
  .slot-index[draggable='true']::before {
    content: '';
    width: 9px;
    height: 15px;
    background: radial-gradient(circle, var(--ink) 1.2px, transparent 1.5px) 0 0 / 4.5px 5px;
  }
  .showcase-slot-card.dragged {
    opacity: 0.5;
  }
  .insert-before::before,
  .insert-after::after {
    content: '';
    position: absolute;
    inset-block: 0;
    width: 5px;
    border-radius: 8px;
    background: var(--index);
    pointer-events: none;
  }
  .insert-before::before {
    left: -12px;
  }
  .insert-after::after {
    right: -12px;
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

  @media (max-width: 940px) {
    .showcase-selected-grid {
      grid-template-columns: minmax(0, 1fr);
    }
    .showcase-slot-empty {
      min-height: 104px;
    }
    .insert-before::before,
    .insert-after::after {
      inset-inline: 0;
      width: auto;
      height: 5px;
    }
    .insert-before::before {
      top: -10px;
    }
    .insert-after::after {
      top: auto;
      bottom: -14px;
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
