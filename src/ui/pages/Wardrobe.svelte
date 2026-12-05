<!-- 小八衣橱：在海底试衣间试穿，用练习得来的海星币购买装扮。by AI.Coding -->
<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { SHOP, coinsFor, type Wear } from '../../engine/combo';
  import type { SessionRec } from '../../store/db';
  import { STAR_PATH } from '../art';
  import { app } from '../state.svelte';
  import Mascot from '../components/Mascot.svelte';
  import PageHeader from '../components/PageHeader.svelte';
  import WearIcon, { wearViewBoxes } from '../components/WearIcon.svelte';

  type Item = (typeof SHOP)[number];
  const sections = [
    ['head', '头饰'],
    ['prop', '道具'],
    ['keycap', '键帽'],
  ] as const;
  const sampleKeys = ['D', 'F', 'J', 'K', '空格'];
  const shelfKeys = ['F', 'J', '空格'];

  let slot = $state<keyof Wear>('head');
  let previewItem = $state.raw<Item>();
  let cheer = $state(0);
  let purchases = $state(0);
  let room = $state<HTMLElement>();
  let controls = $state<HTMLElement>();

  let records = $state.raw<SessionRec[]>();
  let busy = $state(false);
  let readFailed = $state(false);
  let refresh = $state(0);
  let message = $state('');
  let confirming = $state<Item['id']>();
  let lastBalance: number | undefined;
  let coinPop = $state(false);

  const profile = $derived(app.profile);
  const wear = $derived(profile?.settings.wear);
  const previewWear = $derived<Wear>(
    previewItem ? { ...wear, [previewItem.slot]: previewItem.id } : (wear ?? {}),
  );
  const activeItem = $derived(previewItem ?? SHOP.find((item) => item.id === wear?.[slot]));
  const balance = $derived(
    records && profile ? coinsFor(records, profile.id, profile.badges) : undefined,
  );
  const ownsSomething = $derived(SHOP.some((item) => owns(item)));

  onMount(() => app.syncIfStale());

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

  /** 结束本次试穿，舞台恢复档案里实际穿戴的装扮。 */
  function resetPreview() {
    previewItem = undefined;
    confirming = undefined;
  }

  /** 换分类时收起上一件商品的试穿和确认。 */
  function selectTab(next: keyof Wear) {
    if (busy || slot === next) return;
    slot = next;
    resetPreview();
    message = '';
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
    const nextSlot = sections[next]![0];
    selectTab(nextSlot);
    document.getElementById(`wardrobe-tab-${nextSlot}`)?.focus();
  }

  /** 试穿只改这一页的预览。手机上选好后让舞台和按钮回到视线内。 */
  async function tryOn(item: Item, keyboard: boolean) {
    if (busy) return;
    if (previewItem !== item) {
      previewItem = item;
      confirming = undefined;
      message = '';
      cheer++;
    }
    await tick();
    if (keyboard) controls?.focus({ preventScroll: true });
    if (matchMedia('(max-width: 899px)').matches) room?.scrollIntoView({ block: 'nearest' });
  }

  /** 先询问确认，再用最新余额购买。穿戴已拥有的物品只需点一次。 */
  async function choose(item: Item) {
    if (busy) return;
    const owned = owns(item);
    if (!owned && (balance === undefined || balance < item.price)) return;
    if (!owned && confirming !== item.id) {
      confirming = item.id;
      return;
    }
    confirming = undefined;
    busy = true;
    message = '';
    try {
      const ok = await app.updateWardrobe(item, owned ? 'wear' : 'buy');
      if (ok && owned) resetPreview();
      else if (ok) {
        message = `买到${item.name}啦！`;
        purchases++;
      } else message = owned ? '这件装扮还不能戴' : '海星币不够啦';
    } catch {
      message = '暂时保存不了，再试一次吧';
    } finally {
      busy = false;
    }
  }
</script>

<svelte:window
  onkeydown={(event) => {
    if (event.key !== 'Escape' || busy) return;
    if (confirming) confirming = undefined;
    else if (previewItem) resetPreview();
    else app.route = { name: 'map' };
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
      <span class="cap demo-key" class:space={letter === '空格'}>{letter}</span>
    {/each}
  </span>
{/snippet}

<section
  class="screen on content-screen"
  class:still={profile?.settings.animations === false}
  id="wardrobe"
>
  <PageHeader title="小八衣橱" {busy} onBack={() => (app.route = { name: 'map' })} />

  <div class="pagecol room-layout">
    <section class="cap fitting-room wardrobe-preview" aria-label="小八的装扮" bind:this={room}>
      <div class="stage-water">
        <div class="stage-top">
          <h2 class="h2">海底试衣间</h2>
          {#if readFailed}
            <button class="cap btn small" onclick={() => refresh++}>重新读取海星币</button>
          {:else}
            <div class="wallet" aria-live="polite">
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
            <ellipse cx="136" cy="31" rx="82" ry="9" fill="#edbb82" opacity=".44" />
            <path
              d="m34 29 10-2m183 5 11 2m-42-14 7 1m-141 18 8 1"
              fill="none"
              stroke="#ca9865"
              stroke-width="3"
              stroke-linecap="round"
            />
          </svg>
          <Mascot size={208} {cheer} cheerRepeats={1} {previewWear} />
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
        <div class="keyboard-sample" role="img" aria-label="键帽示范">
          {@render keys(sampleKeys, previewWear.keycap)}
        </div>
        <div class="fitting-controls" bind:this={controls} tabindex="-1">
          {#if activeItem}
            {@const owned = owns(activeItem)}
            {@const worn = wear?.[activeItem.slot] === activeItem.id}
            {@const confirm = !owned && confirming === activeItem.id}
            <div class="try-on">
              <strong>{activeItem.name}</strong>
              {#if previewItem}
                <span class="try-label">试穿中</span>
                <button class="text-button" disabled={busy} onclick={resetPreview}>换回原样</button>
              {/if}
            </div>
            {#if owned || (balance !== undefined && balance >= activeItem.price)}
              <div class="actions">
                <button
                  class="cap btn small sun"
                  disabled={busy}
                  aria-label={`${worn ? '摘下' : owned ? '穿戴' : confirm ? '确定购买' : '购买'}${activeItem.name}`}
                  onclick={() => choose(activeItem)}
                >
                  {#if worn}摘下
                  {:else if owned}穿上
                  {:else if confirm}确定买？
                  {:else}
                    买下 {activeItem.name} · <b class="number">{activeItem.price}</b>
                    {@render star(18)}
                  {/if}
                </button>
                {#if confirm}
                  <button class="cap btn small" onclick={() => (confirming = undefined)}>
                    取消
                  </button>
                {/if}
              </div>
            {:else if balance !== undefined}
              <p class="shortfall">
                还差 <b class="number">{activeItem.price - balance}</b> 个海星币，通关再攒一点吧！
              </p>
              <progress max={activeItem.price} value={balance} aria-label="海星币进度"></progress>
            {/if}
          {/if}
          <p class="wardrobe-message" role="status">{message}</p>
          {#if balance === 0 && !ownsSomething}
            <p class="earn-hint">通关课程、每日挑战就能拿海星币 {@render star(17)}</p>
          {:else if !activeItem}
            <p class="earn-hint">点一件装扮，让小八试穿吧！</p>
          {/if}
        </div>
      </div>
    </section>

    <section class="shelf" aria-label="装扮货架">
      <div class="shelf-tabs" role="tablist" aria-label="装扮分类">
        {#each sections as [category, title], index (category)}
          <button
            id="wardrobe-tab-{category}"
            class="cap shelf-tab"
            role="tab"
            aria-controls="wardrobe-panel-{category}"
            aria-selected={slot === category}
            tabindex={slot === category ? 0 : -1}
            disabled={busy}
            onclick={() => selectTab(category)}
            onkeydown={(event) => tabKey(event, index)}
          >
            {title}
          </button>
        {/each}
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
              {#each SHOP.filter((item) => item.slot === category) as item (item.id)}
                {@const owned = owns(item)}
                {@const worn = wear?.[item.slot] === item.id}
                <li class="item">
                  <button
                    class="cap product"
                    class:worn
                    class:selected={previewItem === item}
                    aria-labelledby="wardrobe-name-{item.id}"
                    aria-describedby="wardrobe-info-{item.id}"
                    aria-current={previewItem === item ? 'true' : undefined}
                    disabled={busy}
                    onclick={(event) => tryOn(item, event.detail === 0)}
                  >
                    <span class="product-art" data-slot={item.slot}>
                      {#if item.slot === 'keycap'}
                        {@render keys(shelfKeys, item.id, true)}
                      {:else}
                        <svg class="wear-art" viewBox={wearViewBoxes[item.id]} aria-hidden="true">
                          <WearIcon id={item.id} slot={item.slot} />
                        </svg>
                      {/if}
                    </span>
                    {#if owned}
                      <span class="item-status" class:worn-status={worn} aria-hidden="true">
                        {worn ? '穿着' : '✓ 已拥有'}
                      </span>
                    {/if}
                    <span class="item-name" id="wardrobe-name-{item.id}">{item.name}</span>
                    <span class="item-info" id="wardrobe-info-{item.id}">
                      {#if owned}<span class="sr-only">{worn ? '穿着' : '已拥有'}，</span>{/if}
                      <span
                        class="price"
                        class:short={!owned && balance !== undefined && balance < item.price}
                      >
                        {@render star(16)}
                        {item.price}<span class="sr-only"> 海星币</span>
                      </span>
                    </span>
                  </button>
                </li>
              {/each}
            </ul>
          {/if}
        </div>
      {/each}
    </section>
  </div>
</section>

<style>
  #wardrobe {
    --page: 1180px;
    gap: 20px;
  }
  .room-layout {
    display: grid;
    gap: 24px;
    align-items: start;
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
    padding: 13px 14px 0;
  }
  .stage-top h2 {
    font-size: clamp(22px, 2.4vw, 29px);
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
  }
  .shell-stand {
    position: absolute;
    bottom: 10px;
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
  .still :is(.stage-bubbles i, .coin-pop, .purchase-stars span) {
    animation: none;
  }
  .still :is(.product, .shelf-tab, .actions button) {
    transition: none;
  }

  .stage-tray {
    padding: 12px 14px 14px;
  }
  .keyboard-sample {
    display: flex;
    justify-content: center;
    padding: 0 0 10px;
    border-bottom: 2px dashed color-mix(in srgb, var(--ink) 20%, transparent);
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
    box-shadow: 0 3px 0 var(--ink);
    font: 800 17px/1.25 var(--f-num);
    white-space: nowrap;
  }
  .demo-key.space {
    min-width: 52px;
    font: 700 12px/1.25 var(--f-body);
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
    gap: 8px;
    padding-top: 10px;
  }
  .fitting-controls:focus {
    outline: 2px solid var(--index);
    outline-offset: 3px;
    border-radius: 6px;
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
  .number {
    font-family: var(--f-num);
    font-weight: 800;
  }
  .shortfall,
  .earn-hint,
  .wardrobe-message {
    font-size: 14px;
    line-height: 1.42;
  }
  .wardrobe-message {
    color: var(--ink-soft);
  }
  .wardrobe-message:empty {
    position: absolute;
  }
  .earn-hint {
    color: var(--ink-soft);
    text-align: center;
  }
  progress {
    appearance: none;
    width: 100%;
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
    min-width: 0;
  }
  .shelf-tabs {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 9px;
    padding: 0 0 6px;
    margin-bottom: 18px;
  }
  .shelf-tab {
    min-height: 44px;
    padding: 5px;
    border-radius: 13px;
    font: 400 23px var(--f-head);
  }
  .shelf-tab[aria-selected='true'] {
    background: var(--sea);
    box-shadow: 0 4px 0 var(--ink);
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
    aspect-ratio: 1;
    min-height: 140px;
    padding: 7px 7px 8px;
    border-radius: 17px;
  }
  .product.worn {
    border-color: #248465;
    box-shadow: 0 6px 0 #248465;
  }
  .product.selected {
    outline: var(--bw) solid var(--ink);
    outline-offset: 2px;
    background: var(--paper-2);
    transform: translateY(-3px);
  }
  .product:focus-visible {
    outline-color: var(--index);
  }
  .product-art {
    display: grid;
    place-items: center;
    width: 100%;
    min-height: 0;
    border-radius: 10px;
    background: radial-gradient(ellipse at center, var(--card), var(--paper-2));
  }
  .product-art[data-slot='prop'] {
    background: radial-gradient(ellipse at center, var(--card), #f6e0dc);
  }
  .product-art[data-slot='keycap'] {
    background: radial-gradient(ellipse at center, var(--card), var(--sea));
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
    position: absolute;
    top: 9px;
    right: 9px;
    padding: 2px 6px;
    border: 1px solid var(--ink);
    border-radius: 100px;
    background: var(--card);
    font-size: 11px;
    font-weight: 700;
  }
  .item-status.worn-status {
    background: #d5f1e3;
  }
  .price {
    display: flex;
    align-items: center;
    gap: 2px;
    padding: 0 7px 0 5px;
    border: 1px solid #c49239;
    border-radius: 100px;
    background: #ffebaf;
    font: 800 15px/1.25 var(--f-num);
  }
  .price.short {
    border-color: #d9c29e;
    background: var(--paper);
    color: var(--ink-soft);
  }
  .price.short .coin-star {
    opacity: 0.67;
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
    }
    .items {
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 18px 14px;
    }
    .mascot-stand {
      padding-block: 14px 26px;
    }
    .shell-stand {
      bottom: 16px;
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
    .mascot-stand :global(.mascot) {
      max-width: 172px;
      max-height: 172px;
    }
  }
</style>
