<!-- 主题、配饰和收藏共用一个试穿区，切换分类不丢掉正在搭配的单件。by AI.Coding -->
<script lang="ts">
  import ShellCoin from './ShellCoin.svelte';
  import { ownsShopItem, SHOP, shopItemAvailable, type Wear } from '../../engine/combo';
  import { keyboardSound } from '../../engine/keyboard-sounds';
  import { keyboardSkins } from '../../engine/keyboard-styles';
  import {
    individualKeycapGroups,
    individualKeycaps,
    keycapPurchaseItem,
    type IndividualKeycap,
    type KeycapId,
  } from '../../engine/individual-keycaps';
  import { missingThemes, themePrices, themeSlots } from '../../engine/island-style';
  import { islandNames } from '../../activities/islands/content';
  import type { Profile } from '../../store/db';
  import { app } from '../state.svelte';
  import { keys, mascots, ownsTheme, type Outfit, type Item } from '../fitting';
  import { islandIcon, keyIcon, mascotIcon } from '../art/island-icons';
  import { targetTones } from './Keyboard.svelte';
  import Icon from './Icon.svelte';
  import AccessoryArt from './AccessoryArt.svelte';
  import IndividualKeycapArt from './IndividualKeycapArt.svelte';

  let {
    profile,
    style,
    wear,
    balance,
    now,
    change,
    toggle,
    clear,
    markWish,
    earn,
    chooseKeycap,
  }: {
    profile: Profile;
    style: Outfit;
    wear: Wear;
    balance?: number;
    now: number;
    change: (patch: Outfit) => void;
    toggle: (item: Item) => void;
    clear: () => void;
    markWish: (item: Item) => void;
    earn: () => void;
    chooseKeycap: (item: IndividualKeycap) => void;
  } = $props();

  const modes = ['套装', '键盘', '小岛', '小八', '我的收藏'];
  const tones = ['蜂蜜黄', '蜜桃粉', '薄荷青', '葡萄紫'];
  const options = [islandNames, keys, islandNames, mascots];
  const mascotParts = [
    ['base', '造型'],
    ['pose', '姿势'],
    ['head', '头顶'],
    ['face', '脸上'],
    ['neck', '领饰'],
    ['hand', '手持'],
    ['color', '体色'],
  ] as const;
  const keyboardParts = [
    ['base', '键盘皮肤'],
    ['keycap', '键帽'],
    ['individual', '个性键帽'],
    ['sound', '音效'],
  ] as const;
  const islandParts = [
    ['base', '小岛背景'],
    ['effect', '背景特效'],
  ] as const;
  const uid = $props.id();
  let tab = $state(0);
  let part = $state<keyof Wear | 'base' | 'individual'>('base');
  const parts = $derived(
    tab === 1 ? keyboardParts : tab === 2 ? islandParts : tab === 3 ? mascotParts : [],
  );
  const activeSound = $derived(keyboardSound(wear.sound, style.sound));
  const selected = $derived(
    part === 'sound' ? activeSound : SHOP.find((i) => i.slot === part && i.id === wear[i.slot]),
  );
  const owned = $derived(SHOP.filter((item) => ownsShopItem(item.id, profile.badges)));
  const ownedKeycaps = $derived.by(() => {
    const counts: Partial<Record<KeycapId, number>> = {};
    for (const badge of Object.keys(profile.badges ?? {})) {
      const item = keycapPurchaseItem(badge);
      if (item) counts[item.id] = (counts[item.id] ?? 0) + 1;
    }
    return counts;
  });
  const wish = $derived(
    SHOP.find(
      (item) =>
        item.id === profile.wish && !ownsShopItem(item.id, profile.badges) && available(item),
    ),
  );
  const sets = $derived(islandNames.map((_, i) => i).filter((i) => ownsTheme(profile, i)));
  const pendingThemes = $derived(missingThemes(style, profile.badges, profile.islandStyle));
  const worn = $derived(SHOP.filter((i) => wear[i.slot] === i.id));
  const choice = $derived(
    [
      style.keyboard === style.island && style.mascot === style.island ? style.island : -1,
      wear.keyboard === undefined ? style.keyboard : undefined,
      style.island,
      style.mascot,
    ][tab === 4 ? 0 : tab],
  );

  function available(item: Item) {
    return (
      shopItemAvailable(item, now) && (!('season' in item) || app.activityContext.cleared('3-6'))
    );
  }
  function selectTab(i: number) {
    tab = i;
    part = 'base';
  }
  function step(event: KeyboardEvent, i: number) {
    let next = i;
    if (event.key === 'ArrowLeft') next--;
    else if (event.key === 'ArrowRight') next++;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = parts.length - 1;
    else return;
    event.preventDefault();
    const pos = (next + parts.length) % parts.length;
    part = parts[pos]![0];
    document.getElementById(uid + '-part-' + part)?.focus();
  }

  function selection(i: number): Outfit {
    if (tab === 0 || tab === 4) return { keyboard: i, island: i, mascot: i };
    return { [themeSlots[tab - 1]!]: i };
  }
  function priceLabel(i: number) {
    if (!themePrices[i]) return '免费';
    if (ownsTheme(profile, i)) return '已拥有';
    if (!missingThemes(selection(i), profile.badges, profile.islandStyle).length) return '可沿用';
    return themePrices[i]!;
  }
</script>

{#snippet check()}
  <span class="selected"><Icon name="check" size={14} /></span>
{/snippet}

{#snippet setCard(i: number)}
  {@const idx = tab === 4 ? 0 : tab}
  {@const name = options[idx]![i]!}
  {@const price = priceLabel(i)}
  <button
    class="outfit"
    aria-label={name}
    aria-describedby={uid + '-price-' + i}
    title={typeof price === 'number'
      ? islandNames[i] + '套装 · ' + price + ' 枚贝壳币，可免费试穿'
      : price}
    aria-pressed={choice === i}
    onclick={() => change(selection(i))}
  >
    <div class="art" class:set={idx === 0}>
      <!-- eslint-disable-next-line svelte/no-at-html-tags -- 内置套装插画 -->
      {@html (idx === 1 ? keyIcon : idx === 3 ? mascotIcon : islandIcon)(i)}
      {#if idx === 0}
        <!-- eslint-disable-next-line svelte/no-at-html-tags -- 内置小八插画 -->
        {@html mascotIcon(i)}
      {/if}
    </div>
    <b>{name}</b>
    <small id={uid + '-price-' + i} class="price" class:paid={typeof price === 'number'}>
      {#if typeof price === 'number'}<ShellCoin size={17} />{price}<span class="unit">
          枚贝壳币解锁整套，可免费试穿
        </span>
      {:else}{price}{/if}
    </small>
    {#if choice === i}{@render check()}{/if}
  </button>
{/snippet}

{#snippet piece(item: Item)}
  {@const active = item.slot === 'sound' ? activeSound.id === item.id : wear[item.slot] === item.id}
  {@const mine = ownsShopItem(item.id, profile.badges)}
  {@const included = ownsShopItem(item.id, profile.badges, pendingThemes)}
  {@const source = 'themeIndex' in item ? ' · ' + mascots[item.themeIndex] + '原配' : ''}
  <button
    class="outfit item"
    aria-label={item.name}
    aria-pressed={active}
    aria-describedby={uid + '-' + item.id}
    title={(item.slot === 'sound' ? '试听' : active ? '点击摘下' : '试穿') + item.name + source}
    onclick={() => toggle(item)}
  >
    <div class="art"><AccessoryArt {item} /></div>
    <b>{item.name}</b>
    <small id={uid + '-' + item.id} class="price" class:paid={!included}>
      {#if item.price === 0}
        {active ? '免费 · 已搭配' : '免费'}
      {:else if mine}{active ? '已搭配' : '已拥有'}
      {:else if included}套装包含
      {:else}<ShellCoin size={17} />{item.price}<span class="unit"> 枚贝壳币</span>{/if}
    </small>
    {#if active}{@render check()}{/if}
  </button>
{/snippet}

<div class="tabs" role="group" aria-label="换装分类">
  {#each modes as mode, i (mode)}
    <button aria-pressed={tab === i} onclick={() => selectTab(i)}>{mode}</button>
  {/each}
</div>

{#if parts.length}
  <div class="parts" role="tablist" aria-label={modes[tab] + '分类'}>
    {#each parts as [id, label], i (id)}
      <button
        role="tab"
        id={uid + '-part-' + id}
        aria-selected={part === id}
        tabindex={part === id ? 0 : -1}
        aria-controls={uid + '-panel'}
        onclick={() => (part = id)}
        onkeydown={(e) => step(e, i)}
      >
        {label}
      </button>
    {/each}
  </div>
{/if}
{#if tab === 4}
  <section aria-label="我的收藏" class="collection">
    {#if wish}
      <section class="wish" aria-label="心愿装扮">
        <div class="portrait"><AccessoryArt item={wish} /></div>
        <div>
          <strong>心愿 · {wish.name}</strong>
          <progress
            aria-label="心愿进度"
            value={Math.min(balance ?? 0, wish.price)}
            max={wish.price}
          ></progress>
          <small>
            {balance === undefined
              ? '正在读取余额'
              : balance < wish.price
                ? '还差 ' + (wish.price - balance) + ' 枚贝壳币'
                : '攒够啦，来试试吧！'}
          </small>
        </div>
        <div class="wish-actions">
          <button class="mini" onclick={() => toggle(wish!)}>
            {wish.slot === 'sound' ? '试听' : wear[wish.slot] === wish.id ? '摘下' : '试穿'}
          </button>
          <button class="link" onclick={() => markWish(wish!)}>取消心愿</button>
        </div>
      </section>
    {:else}
      <p class="how">试穿喜欢的单件，点「设为心愿」就能查看攒币进度。</p>
    {/if}
    <h3>我的套装 <small>{sets.length} / {islandNames.length}</small></h3>
    <div class="owned-grid">
      {#each sets as i (i)}{@render setCard(i)}{/each}
    </div>
    <h3>
      我的单件 <small>{owned.length} 件</small>
      {#if worn.length}<button class="link" onclick={clear}>摘下全部单件</button>{/if}
    </h3>
    {#if owned.length}
      <div class="owned-grid owned-items">
        {#each owned as item (item.id)}{@render piece(item)}{/each}
      </div>
    {:else}
      <button
        class="explore"
        onclick={() => {
          selectTab(3);
          part = 'head';
        }}
      >
        {worn.length ? '正在试穿，买下的单件会收藏在这里' : '还没有单件，去给小八挑一顶帽子吧 →'}
      </button>
    {/if}
  </section>
  <div class="help">
    <span>上课、闯关都能攒贝壳币</span><button
      class="link"
      onclick={earn}
      disabled={balance === undefined}
    >
      去练习
    </button>
  </div>
{:else}
  <div
    class="shelf-panel"
    id={uid + '-panel'}
    role={parts.length ? 'tabpanel' : undefined}
    aria-labelledby={parts.length ? uid + '-part-' + part : undefined}
  >
    {#if part === 'base'}
      <div class="outfits" class:keyboard-catalog={tab === 1}>
        {#if tab === 1}
          {#each keyboardSkins as item (item.id)}{@render piece(item)}{/each}
        {/if}
        {#each options[tab]! as _, i (i)}{@render setCard(i)}{/each}
      </div>
    {:else if part === 'individual'}
      <div class="individual-shelf">
        {#each individualKeycapGroups as name, group (name)}
          <h3>{name}</h3>
          <div class="pieces">
            {#each individualKeycaps.filter((item) => item.group === group) as item (item.id)}
              <button
                class="outfit item individual-card"
                aria-label={item.name}
                aria-haspopup="dialog"
                onclick={() => chooseKeycap(item)}
              >
                <div class="art"><IndividualKeycapArt design={item.id} cap /></div>
                <b>{item.name}</b>
                <small class="price paid">
                  <ShellCoin size={16} />{item.price}
                  {#if ownedKeycaps[item.id]}
                    <span class="keycap-owned">已购 {ownedKeycaps[item.id]} 键</span>
                  {/if}
                </small>
              </button>
            {/each}
          </div>
        {/each}
      </div>
    {:else}
      {@const pieces = SHOP.filter(
        (item) => item.slot === part && (ownsShopItem(item.id, profile.badges) || available(item)),
      )}
      {#key part}
        <div class="pieces" class:scrollable={pieces.length > 6}>
          {#each pieces as item (item.id)}
            {@render piece(item)}
          {/each}
        </div>
      {/key}
      <div class="piece-tip">
        {#if selected}
          <strong>{selected.name}</strong>
          {#if selected.slot !== 'sound'}
            <button class="link" onclick={() => selected && toggle(selected)}>摘下</button>
          {/if}
          {#if !ownsShopItem(selected.id, profile.badges)}
            <button class="mini" onclick={() => selected && markWish(selected)}>
              {wish?.id === selected.id ? '取消心愿' : '设为心愿'}
            </button>
          {/if}
        {:else}
          <span>点一下试穿，再点一下摘下</span>
        {/if}
      </div>
    {/if}
  </div>
  {#if tab === 0 || tab === 1}
    <div class="paints">
      <span>目标键颜色</span>
      <div class="swatches">
        {#each targetTones as color, i (color)}
          <button
            style:background={color}
            title={'目标键 · ' + tones[i]}
            aria-label={'目标键 · ' + tones[i]}
            aria-pressed={(style.tone ?? 0) === i}
            onclick={() => change({ tone: i })}
          >
            {#if (style.tone ?? 0) === i}<Icon name="check" size={15} />{/if}
          </button>
        {/each}
      </div>
    </div>
  {/if}
{/if}

<style>
  .tabs,
  .parts,
  .paints,
  .swatches,
  .price,
  .piece-tip,
  .help,
  h3 {
    display: flex;
    align-items: center;
  }
  .tabs {
    border: var(--outline);
    border-radius: 13px;
    font-size: 1em;
    line-height: 1.3;
  }
  .tabs {
    background: #f6f2eb;
    padding: 3px;
    gap: 2px;
  }
  .tabs button {
    flex: 1;
    padding: 0.55em 2px;
    border: 0;
    color: #514e65;
    background: transparent;
    border-radius: 9px;
  }
  .tabs button[aria-pressed='true'] {
    background: var(--ink);
    color: white;
  }
  .outfits {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    grid-template-rows: repeat(4, minmax(0, 1fr));
    gap: clamp(6px, 0.95vh, 12px);
  }
  /* 键盘皮肤和套装键盘共用货架，超出时滚动并保留清晰的插画。 */
  .keyboard-catalog {
    grid-template-rows: none;
    overflow-y: auto;
    padding: 2px 3px 5px 2px;
    scrollbar-width: thin;
  }
  @media (width > 979px) {
    .keyboard-catalog {
      grid-auto-rows: minmax(min-content, max-content);
    }
    .keyboard-catalog .outfit {
      min-height: 120px;
    }
    /* 保留插画的最小高度，避免 SVG 的固有尺寸撑大整行。 */
    .keyboard-catalog .art {
      contain: size;
    }
  }
  .outfit {
    position: relative;
    min-width: 0;
    min-height: 0;
    background: #fffefa;
    border: 2px solid #e3ded5;
    border-radius: 14px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2px;
    font-size: 0.97em;
    line-height: 1.15;
    padding: 4px;
  }
  .art {
    width: 100%;
    flex: 1;
    min-height: 0;
    position: relative;
    pointer-events: none;
  }
  .art :global(svg) {
    display: block;
    width: 100%;
    height: 100%;
  }
  .set :global(svg:first-child) {
    width: 76%;
  }
  .set :global(svg:last-child) {
    width: 51%;
    height: 71%;
    position: absolute;
    bottom: 0;
    right: 0;
    filter: drop-shadow(0 1px #fff);
  }
  .price {
    justify-content: center;
    color: #156352;
    font-size: max(12px, 0.88em);
    gap: 2px;
    height: 1.28em;
    font-weight: 800;
    font-variant-numeric: tabular-nums;
  }
  .price.paid {
    color: #795016;
  }
  .price .unit {
    position: absolute;
    width: 1px;
    height: 1px;
    clip-path: inset(50%);
    overflow: hidden;
  }
  .outfit .selected {
    display: grid;
    place-items: center;
    position: absolute;
    right: 2px;
    top: 2px;
    width: 21px;
    height: 21px;
    border-radius: 50%;
    border: 1.5px solid var(--ink);
    background: #ffcf52;
  }
  .outfit[aria-pressed='true'] {
    border-color: var(--ink);
    background: #fff0c8;
    box-shadow: 0 3px var(--ink);
  }
  .outfit:hover {
    border-color: var(--ink);
  }
  .paints {
    border-top: 2px dashed #e1dcd0;
    padding-top: clamp(9px, 1.45vh, 16px);
    padding-right: 4px;
  }
  .swatches {
    gap: clamp(9px, 0.8vw, 14px);
  }
  .swatches button {
    width: clamp(22px, 1.85vw, 29px);
    aspect-ratio: 1;
    border-radius: 50%;
    border: 1.5px solid var(--ink);
    padding: 0;
    display: grid;
    place-items: center;
  }
  .swatches button[aria-pressed='true'] {
    outline: 2px solid var(--ink);
    outline-offset: 2px;
  }
  .tabs button:last-child {
    flex: 1.6;
  }
  .tabs button,
  .parts button {
    white-space: nowrap;
  }
  .parts {
    gap: 0.22em;
  }
  .parts button {
    flex: 1;
    padding: 0.36em 0;
    background: transparent;
    border: 1.5px solid transparent;
    border-radius: 9px;
    color: #57516a;
    font-size: 0.95em;
  }
  .parts button:hover {
    background: #ffefcf;
  }
  .parts button[aria-selected='true'] {
    background: #ffdf8b;
    border-color: var(--ink);
    color: var(--ink);
    box-shadow: 0 2px var(--ink);
  }
  .shelf-panel {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-height: 0;
    gap: 10px;
  }
  .paints,
  .piece-tip,
  .help {
    justify-content: space-between;
    gap: 8px;
  }
  .piece-tip,
  .help,
  .how {
    padding: 0.62em 0.75em;
    border-radius: 12px;
    color: #554f68;
    background: #f8f4e9;
    font-size: 0.95em;
    line-height: 1.5;
  }
  .piece-tip {
    min-height: 3.5em;
  }
  .mini,
  .link,
  .explore {
    font-weight: 800;
    color: var(--ink);
  }
  .mini {
    background: #ffdf8b;
    border: 1.5px solid var(--ink);
    box-shadow: 0 2px var(--ink);
    border-radius: 9px;
    padding: 0.32em 0.68em;
    white-space: nowrap;
    margin-left: auto;
  }
  .link {
    padding: 4px;
    border: 0;
    background: transparent;
    text-decoration: underline;
    text-underline-offset: 4px;
    color: #156352;
  }
  .mini:hover,
  .explore:hover {
    background: #ffce52;
  }
  .link:hover {
    color: var(--ink);
  }
  .pieces,
  .owned-grid {
    display: grid;
    gap: clamp(7px, 1.2vh, 12px);
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  .pieces {
    flex: 1;
    min-height: 0;
    grid-template-rows: repeat(2, minmax(min-content, 1fr));
    align-content: start;
    overflow-y: auto;
    padding: 2px 3px 5px 2px;
    scrollbar-width: thin;
  }
  /* 每张单件卡给插画留足高度，多出的行在货架内滚动。 */
  .pieces.scrollable {
    grid-template-rows: none;
    grid-auto-rows: minmax(min-content, 1fr);
  }
  .individual-shelf {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    scrollbar-width: thin;
  }
  .individual-shelf h3 {
    margin: 10px 3px 6px;
    font-size: 0.88em;
  }
  .individual-shelf h3:first-child {
    margin-top: 2px;
  }
  .individual-card .art :global(svg) {
    width: min(88%, 82px);
  }
  .keycap-owned {
    margin-inline-start: 0.22em;
    font-size: 0.76em;
    color: #146155;
  }
  .item .art {
    padding: 0.28em;
    min-height: clamp(74px, 9.6vh, 100px);
    max-height: 8em;
    background: linear-gradient(150deg, #fff8ea, #f5f2ff);
    border-radius: 9px;
  }
  .item {
    gap: 0.45em;
    padding: 0.46em;
  }
  .item[aria-pressed='true'] .art {
    background: #fff8e8;
  }
  .owned-grid {
    grid-auto-rows: clamp(80px, 11.4vh, 108px);
  }
  .owned-items {
    grid-auto-rows: minmax(min-content, max-content);
  }
  .collection {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 3px 5px 6px 2px;
    scrollbar-width: thin;
  }
  .wish {
    display: grid;
    grid-template-columns: 4em minmax(0, 1fr) auto;
    padding: 0.7em;
    gap: 0.6em;
    border: 2px solid #e9b24b;
    background: #fff4d7;
    border-radius: 15px;
    align-items: center;
  }
  .portrait {
    height: 4em;
  }
  .wish-actions {
    display: grid;
    justify-items: center;
    gap: 4px;
  }
  .wish-actions .mini {
    margin: auto;
  }
  .wish-actions .link {
    font-size: 0.89em;
  }
  .wish progress {
    display: block;
    accent-color: #168369;
    width: 100%;
    margin: 0.26em 0;
  }
  .wish small {
    color: #745017;
    font-size: 0.91em;
  }
  h3 {
    gap: 0.52em;
    margin: 0.85em 0 0.65em;
    font-size: 1.05em;
  }
  h3 small {
    color: #635d70;
    font-family: var(--f-num);
  }
  h3 .link {
    margin-left: auto;
    font-size: 0.85em;
  }
  .explore {
    width: 100%;
    padding: 0.9em 0.6em;
    border-radius: 12px;
    border: 2px dashed #e3c891;
    background: #fff4d7;
    font-size: 0.94em;
  }

  @media (max-height: 760px) {
    .tabs button {
      padding: 0.42em 1px;
    }
    .outfits .outfit {
      gap: 1px;
      padding: 2px 3px;
    }
    .paints {
      padding-top: 7px;
    }
  }
</style>
