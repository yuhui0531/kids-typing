<!-- 小八衣橱：在海底试衣间试穿，用练习得来的海星币购买装扮。by AI.Coding -->
<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { SHOP, coinsFor, shopItemAvailable, type Wear } from '../../engine/combo';
  import { earningTip } from '../earning-tip';
  import type { CoinRow } from '../../store/db';
  import { STAR_PATH } from '../art';
  import { app, type FittingRoute } from '../state.svelte';
  import Mascot from '../components/Mascot.svelte';
  import Icon from '../components/Icon.svelte';
  import PageHeader from '../components/PageHeader.svelte';
  import WearIcon, { wearViewBoxes } from '../components/WearIcon.svelte';

  let { back }: { back?: FittingRoute } = $props();
  /** 从试衣间管理单件后原路返回，地图快捷入口仍可直接回地图。 */
  function leaveWardrobe() {
    app.route = back ?? { name: 'map' };
  }
  type Item = (typeof SHOP)[number];
  const sections = [
    ['head', '头顶', 'M4 7l4 3 4-5 4 5 4-3-2 11H6Z'],
    [
      'face',
      '脸上',
      'M10 12q2-2 4 0M3 11H1m20 0h2M10 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0Zm12 0a4 4 0 1 1-8 0 4 4 0 1 1 8 0Z',
    ],
    ['neck', '身上', 'M12 11 4 7v10l8-4 8 4V7Zm-2 1h4'],
    ['hand', '手里', 'm11 11-5 10m9-18 2 3 4 1-3 3v4l-4-2-3 2v-4L8 7l4-1Z'],
    ['color', '颜色', 'M12 3c2 4 7 8 7 12a7 7 0 1 1-14 0c0-4 5-8 7-12Zm-3 12q0 3 3 3'],
    ['keycap', '键帽', 'M4 5h16v14H4Zm4 4h.1m3.9 0h.1m3.9 0h.1M8 14h8'],
  ] as const;
  const sampleKeys = ['D', 'F', 'J', 'K', '空格'];
  const shelfKeys = ['F', 'J', '空格'];
  const itemById = new Map<string, Item>(SHOP.map((item) => [item.id, item]));

  let slot = $state<keyof Wear>('head');
  let selectedItem = $state.raw<Item>();
  let cheer = $state(0);
  let purchases = $state(0);
  let room = $state<HTMLElement>();
  let primaryAction = $state<HTMLButtonElement>();
  let cancelAction = $state<HTMLButtonElement>();

  let records = $state.raw<readonly CoinRow[]>();
  let busy = $state(false);
  let readFailed = $state(false);
  let refresh = $state(0);
  let message = $state('');
  let confirming = $state<Item['id']>();
  let lastBalance: number | undefined;
  let coinPop = $state(false);
  let now = $state(Date.now());

  const profile = $derived(app.profile);
  const wear = $derived(profile?.settings.wear);
  const hasOutfit = $derived(Object.keys(wear ?? {}).length > 0);
  // 已拥有的装扮选中后等待穿戴，舞台继续显示实际穿戴。
  const previewItem = $derived(
    selectedItem &&
      forSale(selectedItem) &&
      !owns(selectedItem) &&
      wear?.[selectedItem.slot] !== selectedItem.id
      ? selectedItem
      : undefined,
  );
  const previewWear = $derived<Wear>(
    previewItem ? { ...wear, [previewItem.slot]: previewItem.id } : (wear ?? {}),
  );
  const activeItem = $derived(
    selectedItem && (owns(selectedItem) || forSale(selectedItem))
      ? selectedItem
      : itemById.get(wear?.[slot] ?? ''),
  );
  const keycapTitle = $derived(itemById.get(previewWear.keycap ?? '')?.name);
  const balance = $derived(
    records && profile ? coinsFor(records, profile.id, profile.badges) : undefined,
  );
  const wish = $derived(
    SHOP.find((item) => item.id === profile?.wish && !owns(item) && forSale(item)),
  );
  const wishLeft = $derived(
    wish && balance !== undefined ? Math.max(0, wish.price - balance) : undefined,
  );
  const earning = $derived(
    wish && records && profile
      ? earningTip(records, profile.id, app.activityContext, app.currentLesson.id)
      : undefined,
  );
  const ownsSomething = $derived(SHOP.some((item) => owns(item)));
  const coinTip = $derived(
    records && profile
      ? earningTip(records, profile.id, app.activityContext, app.currentLesson.id)
      : undefined,
  );
  const shelfItems = $derived(
    SHOP.filter((item) => item.slot === slot && (owns(item) || forSale(item))),
  );
  const slotTitle = $derived(sections.find(([category]) => category === slot)?.[1] ?? '');

  onMount(() => {
    app.syncIfStale();
    const refreshWindow = setInterval(() => (now = Date.now()), 30_000);
    return () => clearInterval(refreshWindow);
  });

  /** 同步或本机更新后重新根据真实练习记录计算余额。 */
  $effect(() => {
    const id = profile?.id;
    const repo = app.repo;
    void app.dataRev;
    void refresh;
    if (!id || !repo) return;
    let live = true;
    void repo.listCoinRecords(id).then(
      (rows) => {
        if (!live) return;
        records = rows;
        readFailed = false;
      },
      () => {
        if (!live) return;
        records = undefined;
        readFailed = true;
      },
    );
    return () => (live = false);
  });

  // 第一次读出余额时直接显示。之后有收支再弹一下。
  $effect(() => {
    coinPop = lastBalance !== undefined && balance !== undefined && balance !== lastBalance;
    lastBalance = balance;
  });

  /** 时间戳为 0 也是有效的拥有标记。 */
  function owns(item: Item) {
    return profile?.badges?.[`own:${item.id}`] !== undefined;
  }

  /** 限定装扮随季节换货架，练到码头就可购买。 */
  function forSale(item: Item) {
    return (
      shopItemAvailable(item, now) && (!('season' in item) || app.activityContext.cleared('3-6'))
    );
  }

  /** 只保留一件未拥有的心愿装扮。 */
  async function markWish(item: Item) {
    try {
      await app.setWish(wish?.id === item.id ? undefined : item.id);
      message = wish?.id === item.id ? `已许愿：${item.name}` : '已取下心愿';
    } catch {
      message = '心愿暂时没存好，请再试一次。';
    }
  }

  /** 结束本次试穿，舞台恢复档案里实际穿戴的装扮。 */
  function resetPreview() {
    selectedItem = undefined;
    confirming = undefined;
    message = '';
  }

  /** 换分类时收起上一件商品的试穿和确认。 */
  function selectTab(next: keyof Wear) {
    if (busy || slot === next) return;
    slot = next;
    resetPreview();
  }

  /** 从搭配跳到货架，把键盘焦点也带到对应标签。 */
  function focusTab(next: keyof Wear) {
    selectTab(next);
    document.getElementById(`wardrobe-tab-${next}`)?.focus();
  }

  /** 左右键切换分类，Tab 进入当前货架。 */
  function tabKey(event: KeyboardEvent, index: number) {
    const last = sections.length - 1;
    const next = {
      ArrowLeft: (index + last) % sections.length,
      ArrowRight: (index + 1) % sections.length,
      Home: 0,
      End: last,
    }[event.key];
    if (next === undefined || busy) return;
    event.preventDefault();
    focusTab(sections[next]![0]);
  }

  /** 再点一次收起选择。键盘焦点留在货架，触屏仅在舞台顶部已滚出视口时回看。 */
  function tryOn(item: Item, keyboard: boolean) {
    if (busy) return;
    if (wear?.[item.slot] === item.id || selectedItem === item) {
      resetPreview();
    } else {
      selectedItem = item;
      confirming = undefined;
      message = '';
      if (!owns(item)) cheer++;
    }
    if (
      !keyboard &&
      room &&
      matchMedia('(max-width: 899px)').matches &&
      room.getBoundingClientRect().top < 0
    ) {
      room.scrollIntoView({ block: 'start' });
    }
  }

  /** 确认区收起后把焦点还给主购买按钮。 */
  async function cancelPurchase() {
    if (busy) return;
    confirming = undefined;
    await tick();
    primaryAction?.focus({ preventScroll: true });
  }

  /** 先询问确认，再用最新余额购买。穿戴已拥有的物品只需点一次。 */
  async function choose(item: Item) {
    if (busy) return;
    now = Date.now();
    const owned = owns(item);
    if (!owned && (!forSale(item) || balance === undefined || balance < item.price)) return;
    if (!owned && confirming !== item.id) {
      confirming = item.id;
      await tick();
      cancelAction?.focus({ preventScroll: true });
      return;
    }
    busy = true;
    message = '';
    try {
      const ok = await app.updateWardrobe(owned ? 'wear' : 'buy', item);
      if (ok && owned) {
        resetPreview();
        message = wear?.[item.slot] === item.id ? `小八穿上了${item.name}` : `摘下了${item.name}`;
      } else if (ok) {
        message = `买到${item.name}啦！再点一下「马上穿上」吧`;
        purchases++;
      } else message = owned ? '这件装扮还不能戴' : '海星币不够啦';
    } catch {
      message = '暂时保存不了，再试一次吧';
    } finally {
      confirming = undefined;
      busy = false;
    }
    await tick();
    (primaryAction ?? document.getElementById(`wardrobe-item-${item.id}`))?.focus({
      preventScroll: true,
    });
  }

  /** 只摘下实际穿戴的物品，关闭试穿，并保留已购买的装扮。 */
  async function clearOutfit() {
    if (busy || !hasOutfit) return;
    busy = true;
    try {
      if (!(await app.updateWardrobe('clear'))) return;
      resetPreview();
      message = '小八摘下了所有装扮';
    } catch {
      message = '暂时保存不了，再试一次吧';
    } finally {
      busy = false;
    }
    await tick();
    if (!hasOutfit)
      document.getElementById(`wardrobe-outfit-${slot}`)?.focus({ preventScroll: true });
  }
</script>

<svelte:window
  onkeydown={(event) => {
    if (event.key !== 'Escape' || busy) return;
    if (confirming) void cancelPurchase();
    else if (selectedItem) resetPreview();
    else leaveWardrobe();
  }}
/>

{#snippet star(size: number)}
  <svg class="coin-star" width={size} height={size} viewBox="0 0 96 96" aria-hidden="true">
    <!-- eslint-disable-next-line svelte/no-at-html-tags -- 内置常量 SVG -->
    {@html STAR_PATH}
  </svg>
{/snippet}

{#snippet keys(letters: string[], theme: Wear['keycap'], sample = false)}
  <span class="keys" class:sample data-keycap={theme} aria-hidden="true">
    {#each letters as letter (letter)}
      <span class="cap demo-key" class:space={letter === '空格'} data-letter={letter}>
        {letter}
      </span>
    {/each}
  </span>
{/snippet}

{#snippet itemArt(item: Item, mini = false)}
  {#if item.slot === 'keycap'}
    {@render keys(mini ? ['F'] : shelfKeys, item.id, true)}
  {:else if item.slot === 'color'}
    <Mascot size={mini ? 29 : 76} portrait animated={false} previewWear={{ color: item.id }} />
  {:else}
    <svg class="wear-art" viewBox={wearViewBoxes[item.id]} aria-hidden="true">
      <WearIcon id={item.id} slot={mini ? undefined : item.slot} shelf={!mini} />
    </svg>
  {/if}
{/snippet}

<section
  class="screen on content-screen"
  class:still={profile?.settings.animations === false}
  id="wardrobe"
>
  <PageHeader title="小八衣橱" {busy} backLabel={back ? '试衣间' : '地图'} onBack={leaveWardrobe}>
    <button
      class="cap btn sun small"
      disabled={busy}
      onclick={() => (app.route = back ? { name: 'map' } : { name: 'fitting', from: 'wardrobe' })}
    >
      <Icon name={back ? 'island' : 'shirt'} size={21} />
      {back ? '地图' : '试衣间'}
    </button>
  </PageHeader>

  <div class="pagecol room-layout">
    <section class="cap fitting-room wardrobe-preview" aria-label="小八的装扮" bind:this={room}>
      <div class="stage-water">
        <div class="stage-top">
          <h2 class="h2">单件搭配</h2>
          {#if readFailed}
            <button
              class="cap btn small"
              onclick={() => {
                readFailed = false;
                refresh++;
              }}
            >
              重新读取海星币
            </button>
          {:else}
            <div class="wallet" aria-live="polite" aria-atomic="true">
              {@render star(27)}
              <span>海星币</span>
              {#key balance}
                <strong class:coin-pop={coinPop}>{balance ?? '…'}</strong>
              {/key}
            </div>
          {/if}
        </div>

        <div class="stage-bubbles" aria-hidden="true">
          {#each [0, 1, 2, 3, 4] as bubble (bubble)}
            <i></i>
          {/each}
        </div>
        <div class="mascot-stand">
          <svg class="shell-stand" viewBox="0 0 272 66" aria-hidden="true">
            <path
              d="M3 33v11c0 12 59 20 133 20s133-8 133-20V33Z"
              fill="#edbb82"
              stroke="var(--ink)"
              stroke-width="3"
              stroke-linejoin="round"
            />
            <ellipse
              cx="136"
              cy="32"
              rx="133"
              ry="21"
              fill="var(--paper-2)"
              stroke="var(--ink)"
              stroke-width="3"
            />
            <path
              d="M136 44Q96 40 49 24M136 44Q110 30 88 17M136 44V14M136 44Q162 30 184 17M136 44Q176 40 223 24"
              fill="none"
              stroke="#e3b986"
              stroke-width="2"
              stroke-linecap="round"
            />
            <ellipse cx="136" cy="36" rx="76" ry="8" fill="#a36a45" opacity=".34" />
          </svg>
          <Mascot size={248} roomy {cheer} cheerRepeats={1} {previewWear} />
          {#if purchases}
            {#key purchases}
              <div class="purchase-stars" aria-hidden="true">
                {#each [0, 1, 2, 3, 4] as particle (particle)}
                  <span>{@render star(21)}</span>
                {/each}
              </div>
            {/key}
          {/if}
        </div>
      </div>

      <div class="stage-tray">
        {#if wish}
          <section class="wish-note" aria-label="心愿装扮">
            <strong>心愿 · {wish.name}</strong>
            {#if wishLeft !== undefined}
              <p>{wishLeft ? `还差 ${wishLeft} 个海星币` : '海星币攒够啦！'}</p>
              <progress max={wish.price} value={wish.price - wishLeft} aria-label="心愿进度"
              ></progress>
              {#if wishLeft && earning}
                {#if earning.rate > 0}<small>最近攒币最快</small>{/if}
                <button class="cap btn small" onclick={() => (app.route = earning.route)}>
                  {earning.label}
                </button>
              {/if}
            {/if}
          </section>
        {/if}
        <section class="outfit" aria-labelledby="wardrobe-outfit-title">
          <div class="outfit-heading">
            <h3 id="wardrobe-outfit-title">今天的搭配</h3>
            <button class="cap clear-outfit" disabled={busy || !hasOutfit} onclick={clearOutfit}>
              全部摘下
            </button>
          </div>
          <div class="outfit-slots">
            {#each sections as [category, title] (category)}
              {@const item = itemById.get(wear?.[category] ?? '')}
              <button
                id="wardrobe-outfit-{category}"
                class="outfit-slot"
                class:filled={!!item}
                data-slot={category}
                aria-label={item ? `${title}，已穿${item.name}` : `${title}，空着`}
                disabled={busy}
                onclick={() => focusTab(category)}
              >
                {#if item}{@render itemArt(item, true)}{:else}{title}{/if}
              </button>
            {/each}
          </div>
        </section>
        {#if slot === 'keycap' || previewWear.keycap}
          <div
            class="keyboard-sample"
            role="img"
            aria-label={`键帽示范：${keycapTitle ?? '默认键帽'}`}
          >
            <span>{keycapTitle ? `键帽效果：${keycapTitle}` : '默认键帽'}</span>
            {@render keys(sampleKeys, previewWear.keycap)}
          </div>
        {/if}
        <div class="fitting-controls">
          {#if activeItem}
            {@const owned = owns(activeItem)}
            {@const worn = wear?.[activeItem.slot] === activeItem.id}
            {@const canBuy = balance !== undefined && balance >= activeItem.price}
            {@const confirm = !owned && canBuy && confirming === activeItem.id}
            <div class="try-on">
              <strong>{activeItem.name}</strong>
              {#if owned && !worn}
                <span class="try-label bought-label">已买到 · 还没穿上</span>
              {:else if previewItem}
                <span class="try-label">试穿中</span>
                <button class="text-button" disabled={busy} onclick={resetPreview}>换回原样</button>
              {/if}
            </div>
            {#if !owned && !confirm}
              <button
                class="cap btn small"
                aria-pressed={wish?.id === activeItem.id}
                onclick={() => markWish(activeItem)}
              >
                {wish?.id === activeItem.id ? '取消心愿' : '设为心愿装扮'}
              </button>
            {/if}
            {#if confirm}
              <p class="buy-prompt" id="wardrobe-buy-prompt">
                要花 {activeItem.price} 个海星币买{activeItem.name}吗？
              </p>
              <div class="actions confirm-actions">
                <button
                  class="cap btn small"
                  bind:this={cancelAction}
                  aria-describedby="wardrobe-buy-prompt"
                  disabled={busy}
                  onclick={cancelPurchase}
                >
                  取消
                </button>
                <button
                  class="cap btn small primary"
                  disabled={busy}
                  aria-label={`确定购买${activeItem.name}`}
                  aria-describedby="wardrobe-buy-prompt"
                  onclick={() => choose(activeItem)}
                >
                  确定买？
                </button>
              </div>
            {:else if owned || canBuy}
              <div class="actions">
                <button
                  class="cap btn small sun"
                  bind:this={primaryAction}
                  disabled={busy}
                  aria-label={`${worn ? '摘下' : owned ? '穿戴' : '购买'}${activeItem.name}`}
                  onclick={() => choose(activeItem)}
                >
                  {#if worn}摘下
                  {:else if owned}马上穿上！
                  {:else}
                    买下 {activeItem.name} · <b class="number">{activeItem.price}</b>
                    {@render star(18)}
                  {/if}
                </button>
              </div>
            {:else if balance !== undefined}
              <p class="shortfall">
                还差 <b class="number">{activeItem.price - balance}</b> 个海星币。
              </p>
              <div class="coin-progress">
                <progress
                  max={activeItem.price}
                  value={balance}
                  aria-label="海星币进度"
                  aria-valuetext={`${balance} / ${activeItem.price} 海星币`}
                ></progress>
                <span class="number" aria-hidden="true">{balance} / {activeItem.price}</span>
              </div>
            {:else}
              <p class="shortfall">
                {readFailed
                  ? '海星币还没读出来，先点上面的「重新读取海星币」试试'
                  : '正在数海星币…'}
              </p>
            {/if}
          {:else}
            <div class="try-hint">
              <span class="try-hint-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24">
                  <path d="M12 3l2 5.5 5.5 2-5.5 2-2 5.5-2-5.5-5.5-2 5.5-2z" />
                </svg>
              </span>
              <p>
                <b>挑一件试试看</b>
                <span class="earn-hint">点装扮就能免费让小八试穿哦！</span>
              </p>
            </div>
            {#if balance === 0 && !ownsSomething}
              <p class="earn-hint">通关课程、每日挑战就能拿海星币 {@render star(17)}</p>
            {/if}
          {/if}
          <p class="wardrobe-message" class:sr-only={!message} role="status">
            {message || (previewItem ? `小八正在试穿${previewItem.name}` : '')}
          </p>
        </div>
      </div>
    </section>

    <section class="cap shelf" aria-label="装扮货架">
      <div class="shelf-tabs" role="tablist" aria-label="装扮分类">
        {#each sections as [category, title, path], index (category)}
          <button
            id="wardrobe-tab-{category}"
            class="cap shelf-tab"
            data-slot={category}
            role="tab"
            aria-controls="wardrobe-panel-{category}"
            aria-selected={slot === category}
            tabindex={slot === category ? 0 : -1}
            disabled={busy}
            onclick={() => selectTab(category)}
            onkeydown={(event) => tabKey(event, index)}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={path} /></svg>
            {title}
          </button>
        {/each}
      </div>

      <div class="shelf-head">
        <h2>{slotTitle}</h2>
        <span class="shelf-count">
          共 {shelfItems.length} 件 · 已拥有 {shelfItems.filter((item) => owns(item)).length} 件
        </span>
        <span class="shelf-tip">点一下就能试穿，不花海星币</span>
      </div>

      {#each sections as [category] (category)}
        <div
          id="wardrobe-panel-{category}"
          role="tabpanel"
          aria-labelledby="wardrobe-tab-{category}"
          hidden={slot !== category}
        >
          {#if slot === category}
            <ul class="items">
              {#each SHOP.filter((item) => item.slot === category && (owns(item) || forSale(item))) as item (item.id)}
                {@const owned = owns(item)}
                {@const worn = wear?.[item.slot] === item.id}
                <li class="item">
                  <button
                    id="wardrobe-item-{item.id}"
                    class="cap product"
                    class:worn
                    class:selected={selectedItem === item && !worn}
                    aria-labelledby="wardrobe-name-{item.id}"
                    aria-describedby="wardrobe-info-{item.id}"
                    aria-pressed={previewItem === item}
                    disabled={busy}
                    onclick={(event) => tryOn(item, event.detail === 0)}
                  >
                    <span class="product-art" data-slot={item.slot}>
                      {@render itemArt(item)}
                    </span>
                    <span class="item-name" id="wardrobe-name-{item.id}">{item.name}</span>
                    <span class="item-info" id="wardrobe-info-{item.id}">
                      {#if owned}
                        <span class="item-status" class:worn-status={worn}>
                          {worn ? '穿着中' : '已拥有'}
                        </span>
                      {:else}
                        {@const short = balance !== undefined && balance < item.price}
                        <span class="price" class:short>
                          {@render star(17)}
                          {item.price}<span class="sr-only">
                            海星币{short ? '，海星币还不够' : ''}
                          </span>
                        </span>
                      {/if}
                    </span>
                  </button>
                </li>
              {/each}
            </ul>
          {/if}
        </div>
      {/each}

      <div class="coin-tips">
        <span class="coin-badge" aria-hidden="true">{@render star(30)}</span>
        <div>
          <strong>怎么攒海星币？</strong>
          <p>通关新课、每日挑战和出海玩法都能拿，练得越准拿得越多。</p>
        </div>
        {#if coinTip}
          <button class="cap btn small" disabled={busy} onclick={() => (app.route = coinTip.route)}>
            {coinTip.label} →
          </button>
        {/if}
      </div>
    </section>
  </div>
</section>

<style>
  .wish-note {
    display: grid;
    gap: 6px;
    justify-items: start;
    margin-block: 12px;
  }
  .wish-note p {
    margin: 0;
  }
  #wardrobe {
    --page: 1180px;
    gap: 20px;
  }
  #wardrobe :is(.shelf-tab, .product, .clear-outfit, .btn) {
    transition: transform 80ms ease;
  }
  [data-slot='head'] {
    --shelf-color: #ffe5b7;
  }
  [data-slot='face'] {
    --shelf-color: #d2f0f4;
  }
  [data-slot='neck'] {
    --shelf-color: #f9dce9;
  }
  [data-slot='hand'] {
    --shelf-color: #e8ddfb;
  }
  [data-slot='color'] {
    --shelf-color: #d7efd9;
  }
  [data-slot='keycap'] {
    --shelf-color: #dbe6ff;
  }
  .room-layout {
    display: grid;
    gap: 24px;
    align-items: stretch;
  }
  .fitting-room {
    min-width: 0;
    border-radius: 24px;
  }
  .stage-water {
    position: relative;
    isolation: isolate;
    overflow: hidden;
    border-radius: 20px 20px 0 0;
    border-bottom: var(--bw) solid var(--ink);
    background:
      radial-gradient(ellipse at 50% 30%, #fff8 0, transparent 63%),
      repeating-radial-gradient(
        ellipse at 46% 115%,
        transparent 0 30px,
        #fff4 31px 33px,
        transparent 34px 59px
      ),
      linear-gradient(var(--sea), var(--sea-2));
  }
  .stage-top {
    position: relative;
    z-index: 2;
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 6px 12px;
    padding: 16px 18px 0;
  }
  .stage-top h2 {
    font-size: clamp(22px, 2.4vw, 29px);
    font-weight: 400;
  }
  .wallet {
    margin-left: auto;
    display: flex;
    align-items: center;
    gap: 5px;
    padding: 2px 10px 2px 6px;
    border: var(--bw) solid var(--ink);
    border-radius: 100px;
    background: var(--paper);
    box-shadow: 0 3px 0 var(--ink);
    white-space: nowrap;
  }
  .wallet span {
    font-size: 13px;
    font-weight: 700;
  }
  .wallet strong {
    min-width: 1ch;
    text-align: center;
    font: 800 28px/1.15 var(--f-num);
  }
  .coin-star {
    flex: none;
    vertical-align: middle;
  }
  .coin-pop {
    animation: coin-pop 420ms ease-out;
  }
  @keyframes coin-pop {
    40% {
      transform: translateY(-3px) scale(1.22);
    }
  }

  .mascot-stand {
    display: grid;
    justify-items: center;
    position: relative;
    padding: 3px 0 20px;
  }
  .mascot-stand :global(.mascot) {
    position: relative;
    z-index: 1;
    /* 挥动时触手可越过小八自身的 SVG 边缘，舞台四周仍保留裁切。 */
    overflow: visible;
  }
  .shell-stand {
    position: absolute;
    bottom: 21px;
    width: min(70%, 272px);
    height: 58px;
  }
  .stage-bubbles,
  .purchase-stars {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }
  .stage-bubbles i {
    position: absolute;
    width: var(--bubble-size, 17px);
    aspect-ratio: 1;
    border: 2px solid #fff9;
    border-radius: 50%;
    background: radial-gradient(circle at 30% 25%, #fffc 0 10%, #fff2 24% 100%);
    animation: float-bubble 6s ease-in-out infinite alternate;
  }
  .stage-bubbles i:nth-child(1) {
    inset: 52% auto auto 12%;
    --bubble-size: 22px;
  }
  .stage-bubbles i:nth-child(2) {
    inset: 68% auto auto 21%;
    animation-delay: -2s;
  }
  .stage-bubbles i:nth-child(3) {
    inset: 36% 19% auto auto;
    --bubble-size: 13px;
    animation-delay: -4s;
  }
  .stage-bubbles i:nth-child(4) {
    inset: 62% 11% auto auto;
    --bubble-size: 28px;
    animation-delay: -1s;
  }
  .stage-bubbles i:nth-child(5) {
    inset: 32% auto auto 23%;
    --bubble-size: 10px;
    animation-delay: -3s;
  }
  @keyframes float-bubble {
    to {
      transform: translate(4px, -19px);
      opacity: 0.6;
    }
  }
  .purchase-stars {
    z-index: 2;
  }
  .purchase-stars span {
    position: absolute;
    inset: 54% auto auto 48%;
    opacity: 0;
    animation: buy-star 550ms ease-out both;
  }
  .purchase-stars span:nth-child(1) {
    --fly: -96px, -36px;
  }
  .purchase-stars span:nth-child(2) {
    --fly: -72px, -89px;
  }
  .purchase-stars span:nth-child(3) {
    --fly: 12px, -110px;
  }
  .purchase-stars span:nth-child(4) {
    --fly: 74px, -79px;
  }
  .purchase-stars span:nth-child(5) {
    --fly: 98px, -35px;
  }
  @keyframes buy-star {
    0% {
      transform: scale(0.4);
    }
    30% {
      opacity: 1;
    }
    100% {
      transform: translate(var(--fly)) rotate(38deg);
      opacity: 0;
    }
  }
  #wardrobe.still,
  #wardrobe.still :global(*) {
    animation: none !important;
    transition: none !important;
  }

  .stage-tray {
    padding: 12px 14px 14px;
  }
  .outfit {
    display: grid;
    gap: 9px;
    padding-bottom: 13px;
    margin-bottom: 12px;
    border-bottom: 2px dashed color-mix(in srgb, var(--ink) 19%, transparent);
  }
  .outfit-heading {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
  }
  .outfit-heading h3 {
    font: 400 21px/1.15 var(--f-head);
  }
  .clear-outfit {
    padding: 4px 8px;
    border-radius: 10px;
    box-shadow: 0 2px 0 var(--ink);
    font-size: 12px;
    white-space: nowrap;
  }
  .clear-outfit:disabled {
    color: var(--ink-soft);
    box-shadow: none;
    border-color: #b9b3c0;
  }
  .outfit-slots {
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    gap: clamp(3px, 1vw, 9px);
    justify-items: center;
  }
  .outfit-slot {
    display: grid;
    place-items: center;
    width: min(100%, 54px);
    aspect-ratio: 1;
    padding: 0;
    border: 2px dashed #a9a4b4;
    border-radius: 50%;
    background: #f6f3f3;
    color: var(--ink-soft);
    font-size: 12px;
    white-space: nowrap;
  }
  .outfit-slot.filled {
    border: var(--bw) solid var(--ink);
    background: var(--shelf-color);
  }
  .outfit-slot .wear-art {
    width: 76%;
    height: 76%;
  }
  .outfit-slot .demo-key {
    min-width: 19px;
    padding: 0 3px;
    font-size: 14px;
  }
  .keyboard-sample {
    display: grid;
    justify-items: center;
    gap: 6px;
    padding: 0 0 10px;
    border-bottom: 2px dashed color-mix(in srgb, var(--ink) 20%, transparent);
    color: var(--ink-soft);
    font-size: 13px;
    font-weight: 700;
  }
  .keys {
    display: flex;
    justify-content: center;
    gap: 5px;
  }
  .demo-key {
    display: grid;
    place-items: center;
    min-width: 32px;
    padding: 2px 5px;
    border-width: 2px;
    border-radius: 8px;
    background: var(--cap-tint, var(--paper));
    color: var(--ink);
    box-shadow: 0 3px 0 var(--ink);
    font: 800 17px/1.25 var(--f-num);
    white-space: nowrap;
  }
  .demo-key.space {
    min-width: 52px;
    font: 700 12px/1.25 var(--f-body);
  }
  [data-keycap='rainbow-candy'] .demo-key {
    --c: var(--index);
    background: color-mix(in srgb, var(--c) 70%, #fff);
  }
  [data-keycap='rainbow-candy'] .demo-key:is([data-letter='D'], [data-letter='K']) {
    --c: var(--middle);
  }
  [data-keycap='rainbow-candy'] .demo-key.space {
    --c: var(--thumb);
  }
  .sample .demo-key {
    min-width: 25px;
    padding-inline: 4px;
  }
  .sample .space {
    min-width: 44px;
  }
  .fitting-controls {
    display: grid;
    align-content: start;
    gap: 8px;
    min-height: 108px;
  }
  .keyboard-sample + .fitting-controls {
    padding-top: 10px;
  }
  .actions,
  .try-on {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
  }
  .try-on > strong {
    font-size: 18px;
  }
  .try-label {
    padding: 3px 8px;
    border-radius: 100px;
    background: var(--sea);
    font-size: 12px;
    font-weight: 700;
  }
  .bought-label {
    background: var(--ring);
    font-size: 14px;
  }
  .text-button {
    margin-left: auto;
    padding: 4px 2px;
    border: 0;
    background: transparent;
    font-size: 13px;
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .actions .btn {
    justify-content: center;
    gap: 5px;
    min-height: 40px;
  }
  .confirm-actions {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .number {
    font-family: var(--f-num);
    font-weight: 800;
  }
  .shortfall,
  .earn-hint,
  .wardrobe-message,
  .buy-prompt {
    font-size: 14px;
    line-height: 1.42;
  }
  .wardrobe-message {
    color: var(--ink-soft);
  }
  .buy-prompt {
    /* 把确认按钮移出原购买按钮的点击区域，避免第二次点击直接扣币。 */
    display: grid;
    align-items: center;
    min-height: 40px;
    font-weight: 700;
  }
  .earn-hint {
    color: var(--ink-soft);
    text-align: center;
  }
  .try-hint {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 12px 14px;
    border: 2px dashed color-mix(in srgb, var(--index) 45%, transparent);
    border-radius: 16px;
    background: color-mix(in srgb, var(--sea) 35%, var(--card));
  }
  .try-hint p {
    display: grid;
    gap: 2px;
    margin: 0;
  }
  .try-hint b {
    font: 400 18px var(--f-head);
  }
  .try-hint .earn-hint {
    text-align: left;
  }
  .try-hint-icon {
    display: grid;
    place-items: center;
    flex: none;
    width: 40px;
    height: 40px;
    border: 2px solid var(--ink);
    border-radius: 12px;
    background: var(--ring);
  }
  .try-hint-icon svg {
    width: 22px;
    height: 22px;
    fill: #fff;
    stroke: var(--ink);
    stroke-width: 2;
    stroke-linejoin: round;
  }
  .coin-progress {
    display: flex;
    align-items: center;
    gap: 8px;
    white-space: nowrap;
  }
  progress {
    appearance: none;
    flex: 1;
    min-width: 0;
    height: 12px;
    overflow: hidden;
    border: 2px solid var(--ink);
    border-radius: 100px;
    background: var(--paper-2);
  }
  progress::-webkit-progress-bar {
    background: var(--paper-2);
  }
  progress::-webkit-progress-value {
    background: var(--ring);
  }
  progress::-moz-progress-bar {
    background: var(--ring);
  }

  .shelf {
    display: flex;
    flex-direction: column;
    min-width: 0;
    padding: 16px 18px 18px;
    border-radius: 24px;
    background: var(--card);
  }
  .shelf-head {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 6px 12px;
    margin-bottom: 14px;
  }
  .shelf-head h2 {
    margin: 0;
    font: 400 26px/1.1 var(--f-head);
  }
  .shelf-count {
    font-size: 14px;
    font-weight: 700;
    color: var(--ink-soft);
  }
  .shelf-tip {
    margin-left: auto;
    font-size: 14px;
    color: var(--ink-soft);
  }
  .coin-tips {
    display: flex;
    align-items: center;
    gap: 14px;
    margin-top: auto;
    padding: 14px 16px;
    border: 2px dashed color-mix(in srgb, #c49239 70%, transparent);
    border-radius: 18px;
    background: #fff5d6;
  }
  .shelf > :global([role='tabpanel']:not([hidden])) {
    margin-bottom: 20px;
  }
  .coin-badge {
    display: grid;
    place-items: center;
    flex: none;
    width: 52px;
    height: 52px;
    border: var(--bw) solid var(--ink);
    border-radius: 50%;
    background: var(--card);
    box-shadow: 0 4px 0 var(--ink);
  }
  .coin-tips strong {
    font: 400 19px var(--f-head);
  }
  .coin-tips p {
    margin: 2px 0 0;
    font-size: 14px;
    line-height: 1.45;
    color: var(--ink-soft);
  }
  .coin-tips .btn {
    flex: none;
    margin-left: auto;
    white-space: nowrap;
  }
  .shelf-tabs {
    display: flex;
    gap: 8px;
    overflow-x: auto;
    padding: 5px 6px 10px;
    margin: -5px -6px 12px;
    scrollbar-width: thin;
  }
  .shelf-tab {
    display: inline-flex;
    justify-content: center;
    align-items: center;
    flex: 1 0 auto;
    gap: 4px;
    min-height: 44px;
    padding: 4px 8px;
    box-shadow: 0 4px 0 var(--ink);
    border-radius: 15px;
    font: 400 18px var(--f-head);
    white-space: nowrap;
  }
  .shelf-tab svg {
    width: 19px;
    height: 19px;
    flex: none;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .shelf-tab[aria-selected='true'] {
    background: var(--shelf-color);
    box-shadow: 0 2px 0 var(--ink);
    transform: translateY(2px);
  }
  .items {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 16px 12px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .product {
    display: grid;
    grid-template-rows: minmax(0, 1fr) auto auto;
    justify-items: center;
    gap: 4px;
    position: relative;
    isolation: isolate;
    width: 100%;
    aspect-ratio: 6 / 5;
    min-height: 140px;
    padding: 7px 7px 8px;
    border-radius: 17px;
  }
  .product.worn {
    background: color-mix(in srgb, var(--middle) 18%, var(--card));
  }
  .product.selected {
    box-shadow:
      0 6px 0 var(--ink),
      0 0 0 4px var(--ring);
    background: var(--paper-2);
    transform: translateY(-3px);
  }
  .product-art {
    display: grid;
    place-items: center;
    width: 100%;
    min-height: 0;
    border-radius: 10px;
    background: radial-gradient(ellipse at 50% 32%, #ffffff90, transparent 71%), var(--shelf-color);
  }
  .product-art :global(.mascot) {
    max-height: 100%;
  }
  .wear-art {
    width: 75%;
    height: 79%;
  }
  .item-name {
    font: 400 clamp(18px, 1.9vw, 23px)/1.15 var(--f-head);
    white-space: nowrap;
  }
  .item-status {
    display: inline-block;
    padding: 2px 9px;
    border: 1px solid color-mix(in srgb, var(--ink) 35%, transparent);
    border-radius: 100px;
    background: var(--paper-2);
    font-size: 14px;
    font-weight: 700;
  }
  .item-status.worn-status {
    background: color-mix(in srgb, var(--middle) 28%, var(--card));
  }
  .price {
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 2px 9px 2px 7px;
    border: 1px solid #c49239;
    border-radius: 100px;
    background: #ffebaf;
    font: 800 17px/1.25 var(--f-num);
  }
  .price.short {
    border-color: #bcb8c4;
    background: #eceaf0;
    color: #555262;
  }
  .price.short :global(.coin-star) {
    filter: grayscale(1);
  }
  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
  @media (hover: hover) {
    .product:hover:not(:disabled, :active, .selected) {
      transform: translateY(-2px);
    }
  }
  @media (min-width: 900px) {
    .room-layout {
      grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
      gap: clamp(22px, 2.5vw, 36px);
    }
    .fitting-room {
      position: sticky;
      top: 0;
      align-self: start;
    }
    .items {
      gap: 18px 14px;
    }
    .items:has(> :nth-child(3):last-child),
    .items:has(> :nth-child(5)) {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
    .mascot-stand {
      padding-block: 14px 26px;
    }
    .shell-stand {
      bottom: 27px;
    }
    .stage-tray {
      padding: 14px 18px 16px;
    }
  }
  @media (max-width: 899px) {
    .room-layout {
      max-width: 560px;
    }
  }
  @media (max-width: 480px) {
    #wardrobe {
      gap: 12px;
    }
    .shelf {
      padding: 12px;
    }
    .shelf-tip {
      display: none;
    }
    .coin-tips {
      flex-wrap: wrap;
    }
    .coin-tips .btn {
      width: 100%;
      justify-content: center;
    }
    .mascot-stand :global(.mascot) {
      max-width: 208px;
      max-height: 208px;
    }
    .shell-stand {
      width: min(64%, 220px);
      height: 46px;
    }
  }
</style>
