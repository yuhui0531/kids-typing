<!-- 家庭档案的全局试衣间。只在应用时写入当前孩子的搭配。by AI.Coding -->
<script lang="ts">
  import ShellCoin from '../components/ShellCoin.svelte';
  import { onMount, tick } from 'svelte';
  import { app, isMac, type FittingRoute } from '../state.svelte';
  import { islandAppearance } from '../island-appearance';
  import { earningTip } from '../earning-tip';
  import { beep, previewSwitch, unlockAudio } from '../../audio/sound';
  import { SHOP, coinsFor, ownsShopItem } from '../../engine/combo';
  import { keyboardSound, keyboardSounds } from '../../engine/keyboard-sounds';
  import { keyboardSkins } from '../../engine/keyboard-styles';
  import type { IndividualKeycap, KeycapId } from '../../engine/individual-keycaps';
  import { fingerFor, fingerIdFor, fingerName } from '../../engine/fingers';
  import { rows } from '../../engine/layout';
  import { missingThemes, themePrices, themeSlots } from '../../engine/island-style';
  import type { CoinRow } from '../../store/db';
  import { islandNames } from '../../activities/islands/content';
  import { memberLabel } from '../../activities/islands/history';
  import { islandIcon, islandPalette } from '../art/island-icons';
  import { landmarks, palm, skyline } from '../art/island-art';
  import FittingShelf from '../components/FittingShelf.svelte';
  import KeycapPicker from '../components/KeycapPicker.svelte';
  import AccessoryArt from '../components/AccessoryArt.svelte';
  import BackgroundEffect from '../components/BackgroundEffect.svelte';
  import {
    fittingOrderFeedback,
    keys,
    mascots,
    quote,
    removeSound,
    tryOn,
    uncover,
    type Outfit,
    type Item,
    type AccessoryPatch,
  } from '../fitting';
  import Avatar from '../components/Avatar.svelte';
  import MemberMenu from '../components/MemberMenu.svelte';
  import JourneyHeader from '../components/JourneyHeader.svelte';
  import Icon from '../components/Icon.svelte';
  import Mascot from '../components/Mascot.svelte';
  import Keyboard, { targetTones } from '../components/Keyboard.svelte';
  import Hands, { HAND_OPACITY } from '../components/Hands.svelte';

  let { route }: { route: FittingRoute } = $props();
  const owner = app.profile!.id;
  const repo = app.repo;
  const profile = $derived(app.profiles.find((p) => p.id === owner) ?? app.profile!);
  let fittingFeedback = $state('');
  /** 刷新档案时重读同一事务保存的本机待办或服务端回执。 */
  $effect(() => {
    const id = profile.id;
    void app.dataRev;
    let current = true;
    if (repo && app.family) {
      void repo
        .getMeta(`fitting-orders:${id}`)
        .then((orders) => {
          if (!current) return;
          fittingFeedback = fittingOrderFeedback(orders);
        })
        .catch(() => {});
    }
    return () => {
      current = false;
    };
  });
  const children = $derived(
    [...app.profiles].sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id)),
  );
  const member = $derived(memberLabel(profile, children));
  let accessories = $state.raw<AccessoryPatch>({});
  const wear = $derived(tryOn(profile.settings.wear, accessories));
  const extras = $derived(SHOP.filter((i) => wear[i.slot] === i.id));
  let now = $state(Date.now());
  const sunset = $props.id();
  const platform = isMac ? 'mac' : 'win';
  const layout = rows(platform).flat();

  // 只暂存改过的部位。闯关来源中的岛和难度只用于返回，不带进搭配。
  let preview = $state.raw<Outfit>();
  let restore = $state(false);
  const editing = $derived(restore || !!preview || Object.keys(accessories).length > 0);
  let busy = $state(false);
  let note = $state('');
  let cheer = $state(0);
  let handGuide: ReturnType<typeof Hands> | undefined;
  let flash = $state<{ code: string; ok: boolean; n: number }>();
  let records = $state.raw<readonly CoinRow[]>();
  let readFailed = $state(false);
  let refresh = $state(0);
  let checkout: HTMLDialogElement;
  type Order = ReturnType<typeof quote> & { member: string; balance: number; revision: string };
  const revision = $derived([profile.wearAt, profile.islandStyleAt].join('/'));
  let order = $state.raw<Order>();
  let keycapChoice = $state.raw<IndividualKeycap>();
  const style = $derived<Outfit>({
    ...(restore ? {} : islandAppearance(profile.islandStyle)),
    ...preview,
  });
  const activeSound = $derived(keyboardSound(wear.sound, style.sound));
  const activeKeyboard = $derived(keyboardSkins.find((item) => item.id === wear.keyboard));
  const balance = $derived(records && coinsFor(records, owner, profile.badges));
  const cost = $derived(quote(profile, style, wear));
  const needed = $derived(cost.themes);
  const total = $derived(cost.total);
  const count = $derived(
    [needed.length && needed.length + ' 套', cost.items.length && cost.items.length + ' 件']
      .filter(Boolean)
      .join(' + '),
  );
  const shortfall = $derived(balance === undefined ? 0 : Math.max(0, total - balance));
  const earning = $derived(
    records && earningTip(records, owner, app.activityContext, app.currentLesson.id),
  );
  const replacing = $derived.by(() => {
    const previous = profile.islandStyle;
    if (!previous) return false;
    const legacy = missingThemes(previous, profile.badges);
    return themeSlots.some((slot) => {
      const id = previous[slot];
      return id !== undefined && id !== style[slot] && legacy.includes(id) && !needed.includes(id);
    });
  });
  const island = $derived(style.island ?? 0);
  const palette = $derived(islandPalette(island));
  const islandLabel = $derived(style.island === undefined ? '原装小岛' : islandNames[island]);
  const plants = $derived(
    [1, 3, 8].includes(island)
      ? landmarks[1]
      : island === 4 || island === 9
        ? landmarks[4]
        : island === 2
          ? landmarks[2]
          : palm,
  );
  const target = $derived(flash?.code ?? 'KeyF');
  const finger = $derived(fingerIdFor(target));
  const keyLabel = $derived(
    target === 'Space' ? '空格' : layout.find((k) => k.code === target)?.label,
  );
  const summary = $derived(
    [
      activeKeyboard?.name ?? (style.keyboard === undefined ? '原装键盘' : keys[style.keyboard]),
      islandLabel,
      style.mascot === undefined ? '经典小八' : mascots[style.mascot],
    ].join('  /  '),
  );

  onMount(() => {
    app.syncIfStale();
    const timer = setInterval(() => (now = Date.now()), 30000);
    return () => clearInterval(timer);
  });

  // 套装与单件共用当前孩子的余额，同步后重新读取。
  $effect(() => {
    void app.dataRev;
    void refresh;
    if (!repo || repo !== app.repo || app.profile?.id !== owner) return;
    let live = true;
    void repo.listCoinRecords(owner).then(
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

  function retryBalance() {
    readFailed = false;
    refresh++;
  }

  function back() {
    if (busy) return;
    if (route.from === 'islands') {
      const { island, level, difficulty } = route;
      app.route = { name: 'islands', from: route.islandFrom ?? 'map', island, level, difficulty };
    } else app.route = { name: route.from };
  }

  /** 从头像菜单切换后重新读取该成员的余额和试衣间状态。 */
  async function switchTo(id: string) {
    const child = children.find((p) => p.id === id);
    if (busy || !child || child.id === owner || repo !== app.repo) return;
    busy = true;
    handGuide?.releaseAll();
    try {
      await app.selectProfile(child, { name: 'fitting', from: 'map' });
    } catch {
      note = '暂时无法切换，请重试。';
    } finally {
      busy = false;
    }
  }

  function change(patch: Outfit) {
    if (busy) return;
    const removed = uncover(wear, patch);
    accessories = { ...accessories, ...removed };
    preview = { ...preview, ...patch };
    flash = undefined;
    note = Object.keys(removed).length ? '正在试穿主题原配，已购单件仍可在「我的收藏」里找到' : '';
  }

  /** 货架保留重复试听，普通单件重复点击即可摘下。 */
  function toggle(item: Item) {
    if (busy || app.rest) return;
    // 同一音效可以反复试听，选「原音」即可切回普通击键声。
    if (item.slot === 'sound') {
      if (activeSound.id !== item.id) {
        accessories = { ...accessories, sound: item.id };
        note = '已选' + item.name + '，应用后生效';
      }
      if (profile.settings.sound) previewSwitch(item.tone);
      return;
    }
    const remove = wear[item.slot] === item.id;
    // 独立皮肤替换本次试穿的套装键盘，岛和小八仍按各自的试穿选择报价。
    if (!remove && item.slot === 'keyboard' && preview?.keyboard !== undefined) {
      const remaining = { ...preview };
      delete remaining.keyboard;
      preview = Object.keys(remaining).length ? remaining : undefined;
    }
    accessories = { ...accessories, [item.slot]: remove ? null : item.id };
    note = remove ? '已摘下' + item.name + '，应用后生效' : '正在试穿' + item.name + '，应用后生效';
    if (!remove && item.slot !== 'effect') cheer++;
  }

  /** 底栏只操作选中的单件，不重置键盘、主题和其他正在试穿的部位。 */
  function takeOff(item: Item) {
    if (busy || app.rest) return;
    if (item.slot !== 'sound') return toggle(item);
    accessories = removeSound(accessories);
    note = '已摘下' + item.name + '，应用后生效';
  }

  function clear() {
    accessories = { ...accessories, ...uncover(wear, {}, true) };
    note = '已摘下全部单件，应用后生效';
  }

  function undo() {
    restore = false;
    preview = undefined;
    accessories = {};
    flash = undefined;
    note = '';
  }

  async function markWish(item: Item) {
    if (busy || order || app.rest || app.profile?.id !== owner || app.repo !== repo) return;
    busy = true;
    const cancel = profile.wish === item.id;
    try {
      await app.setWish(cancel ? undefined : item.id);
      note = cancel ? '已取消心愿' : '已把' + item.name + '设为心愿，可在「我的收藏」查看进度';
    } catch {
      note = '心愿没有存好，请再试一次。';
    } finally {
      busy = false;
    }
  }

  function earn() {
    if (earning) app.route = earning.route;
  }

  function shuffle() {
    const random = () => Math.floor(Math.random() * islandNames.length);
    change({
      keyboard: random(),
      island: random(),
      mascot: random(),
      tone: Math.floor(Math.random() * targetTones.length),
    });
  }

  function reset() {
    clear();
    restore = true;
    preview = undefined;
    flash = undefined;
    note = replacing ? '正在试穿原装，换下旧款后穿回需购买' : '正在试穿原装，点击应用后生效。';
  }

  /** 试按区快捷切换免费或已拥有的音色，付费音效仍可从货架试听。 */
  function nextSound() {
    const owned = keyboardSounds.filter((item) => ownsShopItem(item.id, profile.badges));
    const next = (owned.findIndex((item) => item.id === activeSound.id) + 1) % owned.length;
    toggle(owned[next]!);
  }

  function dismiss() {
    order = undefined;
    checkout?.close();
  }

  function chooseKeycap(item: IndividualKeycap) {
    if (busy || order || app.rest) return;
    handGuide?.releaseAll();
    keycapChoice = item;
  }

  async function applyKeycap(code: string, design: KeycapId | null, label: string) {
    if (busy || app.rest || app.repo !== repo || app.profile?.id !== owner) return false;
    busy = true;
    try {
      const spent = await app.applyIndividualKeycap(owner, code, design);
      if (spent === undefined) return false;
      note = design
        ? `已为 ${label} 键装上${keycapChoice?.name ?? '键帽'}` +
          (spent ? `，花费 ${spent} 枚贝壳币` : '')
        : `已摘下 ${label} 键的个性键帽`;
      cheer++;
      return true;
    } finally {
      refresh++;
      busy = false;
    }
  }

  async function review() {
    if (
      busy ||
      order ||
      !total ||
      balance === undefined ||
      shortfall ||
      app.rest ||
      app.profile?.id !== owner ||
      repo !== app.repo
    )
      return;
    handGuide?.releaseAll();
    note = '';
    order = { member, ...cost, balance, revision };
    await tick();
    if (order && checkout?.isConnected) checkout.showModal();
  }

  // 在确认期间跨页同步了余额、套装归属或档案时，旧清单作废。
  function stale(pending: Order) {
    return (
      app.profile?.id !== owner ||
      app.repo !== repo ||
      app.rest ||
      pending.member !== member ||
      pending.balance !== balance ||
      pending.total !== total ||
      pending.revision !== revision ||
      pending.items.length !== cost.items.length ||
      pending.items.some((item, i) => item.id !== cost.items[i]?.id) ||
      pending.themes.length !== needed.length ||
      pending.themes.some((id) => !needed.includes(id))
    );
  }

  $effect(() => {
    if (order && !busy && stale(order)) {
      dismiss();
      note = '档案或余额已更新，请重新核对搭配。';
    }
  });

  async function save(pending?: Order) {
    if (busy || app.profile?.id !== owner || repo !== app.repo || app.rest) return;
    if (pending ? pending !== order || stale(pending) : total > 0) return;
    busy = true;
    note = '';
    try {
      // 不提交未改动的部位。事务内从最新档案和拥有标记重新核价。
      if (
        !(await app.updateIslandStyle(owner, preview ?? {}, restore, pending?.themes, {
          wear: accessories,
          purchase: pending?.items.map((i) => i.id) ?? [],
          clearKeycaps: restore,
        }))
      ) {
        note = '档案已切换，请重新进入试衣间。';
        return;
      }
      undo();
      if (pending && app.family) {
        fittingFeedback = '装扮订单待家庭确认';
      } else {
        note = `已为${member}应用搭配` + (pending ? `，花费 ${pending.total} 枚贝壳币` : '');
      }
      cheer++;
    } catch (error) {
      note = error instanceof Error && error.message ? error.message : '搭配没有存好，请再试一次。';
      refresh++;
    } finally {
      if (pending) dismiss();
      busy = false;
    }
  }

  // 与主线共用实体键的按压、松开和手影。这里不创建练习或成绩。
  function press(e: KeyboardEvent) {
    if (
      app.rest ||
      busy ||
      order ||
      keycapChoice ||
      e.defaultPrevented ||
      e.isComposing ||
      e.repeat ||
      e.altKey ||
      e.metaKey ||
      e.ctrlKey ||
      (e.target instanceof Element && e.target.closest('dialog[data-member-appearance]')) ||
      e.target instanceof HTMLSelectElement
    )
      return;
    if (e.key === 'Escape') {
      back();
      return;
    }
    if (
      e.code === 'Tab' ||
      e.code === 'Enter' ||
      (e.code === 'Space' && e.target instanceof HTMLButtonElement)
    )
      return;
    if (!fingerIdFor(e.code)) return;
    e.preventDefault();
    if (profile.settings.sound) {
      unlockAudio();
      if (!activeSound.tone) beep('ok');
    }
    flash = { code: e.code, ok: true, n: (flash?.n ?? 0) + 1 };
    if (profile.settings.animations !== false) handGuide?.press(e.code);
  }
</script>

<svelte:window
  onkeydown={press}
  onkeyup={(e) => handGuide?.release(e.code)}
  onblur={() => handGuide?.releaseAll()}
/>

<section
  class="screen on fitting"
  aria-label="试衣间"
  style:--popup-sky={palette.sky}
  style:--popup-sea={palette.sea}
  style:--popup-foam={palette.foam}
>
  <JourneyHeader>
    <button class="cap btn" disabled={busy} onclick={back}>
      <Icon name="back" size={18} />{{ map: '地图', islands: '海岛闯关' }[route.from]}
    </button>
    <h1>试衣间</h1>
    {#if readFailed}
      <button class="cap btn" disabled={busy} onclick={retryBalance}>重新读取贝壳币</button>
    {:else}
      <div class="balance" aria-live="polite" aria-atomic="true">
        <ShellCoin size={28} /> 贝壳币 <strong>{balance ?? '…'}</strong>
      </div>
    {/if}
    <div class="member">
      <MemberMenu {profile} label={member} disabled={busy} onSwitch={switchTo} trial={editing} />
    </div>
  </JourneyHeader>

  <main inert={busy}>
    <div class="cap fitting-preview">
      <div class="scene particle-container">
        <svg
          class="landscape"
          viewBox="0 0 960 308"
          preserveAspectRatio="xMidYMid slice"
          aria-hidden="true"
        >
          <rect width="960" height="308" fill={palette.sky} />
          <!-- eslint-disable-next-line svelte/no-at-html-tags -- 共用地图的内置天空和地平线 -->
          {@html skyline(island, sunset)}
          <path d="M0 107Q90 101 180 107T405 107T680 107T960 106V308H0Z" fill={palette.sea} />
          <g stroke="white" opacity=".58" fill="none" stroke-width="3" stroke-linecap="round">
            {#each Array(23) as _, i (i)}
              <path
                transform="translate({(i * 167 + 41) % 953} {128 + ((i * 41) % 172)}) scale({0.65 +
                  (i % 3) * 0.22})"
                d="M0 0q7 7 15 0q7 7 15 0"
              />
            {/each}
          </g>
          <ellipse cx="480" cy="247" rx="300" ry="47" fill={palette.foam} />
          <g stroke="var(--ink)" stroke-width="3.5">
            <ellipse cx="480" cy="237" rx="280" ry="45" fill={palette.sand} />
            <ellipse cx="480" cy="228" rx="280" ry="45" fill={palette.sand} />
          </g>
          <ellipse cx="480" cy="222" rx="255" ry="36" fill={palette.grass} />
          <ellipse cx="480" cy="224" rx="94" ry="13" fill="#29233b" opacity=".16" />
        </svg>
        {#if wear.effect}
          <BackgroundEffect effect={wear.effect} animated={profile.settings.animations !== false} />
        {/if}
        <svg
          class="landmark"
          viewBox="-90 -138 180 150"
          preserveAspectRatio="xMidYMax meet"
          aria-hidden="true"
        >
          <g stroke-linecap="round" stroke-linejoin="round">
            <!-- eslint-disable-next-line svelte/no-at-html-tags -- 本地主题地标 -->
            {@html landmarks[island] ?? landmarks[0]}
          </g>
        </svg>
        <svg
          class="plants"
          viewBox="-70 -104 140 120"
          preserveAspectRatio="xMidYMax meet"
          aria-hidden="true"
        >
          <g stroke-linecap="round" stroke-linejoin="round">
            {#each [1, 0.7] as scale, i (i)}
              <g transform="translate({i ? 27 : -13} {i ? 4 : -5}) scale({scale})">
                <!-- eslint-disable-next-line svelte/no-at-html-tags -- 本地椰树、雪松与果树 -->
                {@html plants}
              </g>
            {/each}
          </g>
        </svg>
        {#if editing}
          <button class="undo" onclick={undo}><Icon name="restart" size={16} />撤销试穿</button>
        {/if}
        <div class="model">
          <Mascot mascotPreview={style.mascot ?? -1} previewWear={wear} {cheer} cheerRepeats={1} />
        </div>
        <div class="sign"><Icon name="island" size={18} />{islandLabel}</div>
      </div>

      <div class="test-strip">
        <div class="finger">
          <b style:background={targetTones[style.tone ?? 0]}>{keyLabel}</b>
          {finger ? fingerName(finger) : ''}
        </div>
        <small>按实体键试试手感</small>
        <button
          class="sound"
          title={profile.settings.sound ? '切换已解锁的键盘音效' : '当前孩子已关闭声音'}
          disabled={!profile.settings.sound}
          onclick={nextSound}
        >
          <Icon name={profile.settings.sound ? 'volume' : 'volumeOff'} size={17} />
          {profile.settings.sound ? activeSound.name : '静音'}
        </button>
      </div>
      <div class="kb-wrap">
        <Keyboard
          {target}
          {platform}
          {flash}
          stylePreview={style}
          previewKeyboard={wear.keyboard}
          previewKeycap={wear.keycap}
          previewIndividualKeycaps={restore ? {} : profile.settings.individualKeycaps}
          previewSound={wear.sound}
        >
          {#snippet hands()}
            <Hands
              bind:this={handGuide}
              targets={[target]}
              finger={fingerFor(target)}
              opacity={profile.settings.handOpacity ?? HAND_OPACITY}
            />
          {/snippet}
        </Keyboard>
      </div>
    </div>

    <aside class="cap closet">
      <div class="bar">
        <h2>挑选搭配</h2>
        <button class="mix" onclick={shuffle}><Icon name="sparkles" size={18} />随机搭配</button>
      </div>
      <FittingShelf
        {profile}
        {style}
        {wear}
        {balance}
        {now}
        {change}
        {toggle}
        {clear}
        {markWish}
        {earn}
        {chooseKeycap}
      />
      <div
        class="quote"
        aria-live="polite"
        title={needed
          .map((id) => `${islandNames[id]}套装 · ${themePrices[id]} 枚贝壳币`)
          .concat(cost.items.map((item) => item.name + ' · ' + item.price + ' 枚贝壳币'))
          .join('，') || undefined}
      >
        {#if total}
          <strong>{count} · {total} 枚贝壳币</strong>
          {#if shortfall}
            <span class="short">还差 {shortfall} 枚贝壳币</span>
          {:else if balance !== undefined}
            <span>买后剩 {balance - total} 枚</span>
          {:else}
            <span>{readFailed ? '未读到余额' : '正在读取余额'}</span>
          {/if}
        {:else}
          <span>
            {extras.length
              ? '已搭配 ' + extras.length + ' 件单品 · 无需额外付费'
              : '免费试穿 · 买一套解锁键盘、小岛和小八'}
          </span>
        {/if}
      </div>
      <div class="actions">
        <button class="reset" onclick={reset}>恢复原装</button>
        {#if !total}
          <button class="cap btn sun apply" disabled={busy} onclick={() => save()}>
            <Icon name="check" size={18} />应用搭配
          </button>
        {:else if shortfall && earning}
          <button
            class="cap btn sun earn"
            aria-label="去练习攒币"
            title={earning.label}
            onclick={earn}
          >
            <Icon name="keyboard" size={18} />去练习攒币
          </button>
        {:else if readFailed}
          <button class="cap btn" onclick={retryBalance}>重试</button>
        {:else}
          <button
            class="cap btn sun buy"
            disabled={busy || balance === undefined || !!shortfall}
            onclick={review}
          >
            <ShellCoin size={22} />购买并应用
          </button>
        {/if}
      </div>
    </aside>
  </main>

  <footer>
    <span class="summary">{summary}</span>
    {#if extras.length}
      <div class="worn" role="group" aria-label="搭配中的单件">
        {#each extras as item (item.id)}
          <button
            title={'摘下' + item.name}
            aria-label={'摘下' + item.name}
            disabled={busy}
            onclick={() => takeOff(item)}
          >
            <AccessoryArt {item} />
          </button>
        {/each}
      </div>
    {/if}
    <span role="status" class:order-feedback={!!fittingFeedback}>
      {#if replacing}
        换下旧款后，穿回时需购买套装
      {:else if note}
        {note}
      {:else if !fittingFeedback}
        {total
          ? '试穿免费，确认购买后才扣币'
          : editing
            ? '正在试穿，应用后仅对当前孩子生效'
            : '搭配在当前孩子的所有练习中生效'}
      {/if}
      {#if fittingFeedback}
        {#if replacing || note}<br />{/if}
        {fittingFeedback}
      {/if}
    </span>
  </footer>

  <dialog
    bind:this={checkout}
    class="popup-panel"
    aria-labelledby={sunset + '-order'}
    oncancel={(e) => {
      e.preventDefault();
      if (!busy) dismiss();
    }}
  >
    {#if order}
      <h2 id={sunset + '-order'}>确认购买{order.items.length ? '装扮' : '套装'}</h2>
      <div class="buyer">
        <Avatar name={profile.avatar} frame={profile.settings.avatarFrame} size={34} />
        <strong>{order.member}</strong>
        <span>余额 {order.balance} 枚贝壳币</span>
      </div>
      <ul>
        {#each order.themes as id (id)}
          <li>
            <div class="portrait">
              <!-- eslint-disable-next-line svelte/no-at-html-tags -- 本地套装插图 -->
              {@html islandIcon(id)}
            </div>
            <div>
              <strong>{islandNames[id]}套装</strong>
              <small>{keys[id]} · {islandNames[id]} · {mascots[id]}</small>
            </div>
            <b><ShellCoin />{themePrices[id]}</b>
          </li>
        {/each}
        {#each order.items as item (item.id)}
          <li>
            <div class="portrait"><AccessoryArt {item} /></div>
            <strong>{item.name}</strong>
            <b><ShellCoin />{item.price}</b>
          </li>
        {/each}
      </ul>
      <div class="bar totals">
        <strong>共 {order.total} 枚贝壳币</strong>
        <span>买后剩 {order.balance - order.total} 枚</span>
      </div>
      <p>购买后会为当前孩子应用这套搭配，已拥有的装扮不重复扣币。</p>
      {#if replacing}<p>换下旧款后，穿回时需购买套装。</p>{/if}
      <div class="bar decisions">
        <button class="cap btn" disabled={busy} onclick={dismiss}>取消</button>
        <button class="cap btn sun" disabled={busy} onclick={() => order && save(order)}>
          {busy ? '购买中…' : '确认购买'}
        </button>
      </div>
    {/if}
  </dialog>

  {#if keycapChoice}
    <KeycapPicker
      item={keycapChoice}
      {platform}
      keycaps={profile.settings.individualKeycaps}
      badges={profile.badges}
      {balance}
      apply={applyKeycap}
      close={() => (keycapChoice = undefined)}
    />
  {/if}
</section>

<style>
  .fitting {
    --edge: clamp(12px, 1.28vw, 22px);
    --outline: 2px solid var(--ink);
    padding: clamp(12px, 2vh, 24px) clamp(18px, 2.4vw, 42px);
    gap: clamp(14px, 2.2vh, 24px);
    overflow: auto;
    align-items: center;
    font-size: clamp(13px, 1.08vw, 17px);
    font-weight: 700;
  }
  .fitting > :is(main, footer) {
    width: min(100%, 1460px);
  }
  .member,
  .balance,
  .quote,
  .buyer,
  dialog li,
  dialog li b,
  .sign,
  .test-strip,
  .finger,
  .sound,
  .bar,
  .mix,
  .actions,
  footer {
    display: flex;
    align-items: center;
  }
  h1 {
    margin-right: auto;
    font: 400 clamp(26px, 2.35vw, 36px)/1.2 var(--f-head);
  }
  h2 {
    font-size: 1.32em;
  }
  .fitting .btn,
  .mix,
  .sound {
    border: var(--outline);
    border-radius: 13px;
    font-size: 1em;
    line-height: 1.3;
  }
  .fitting .btn {
    gap: 6px;
    justify-content: center;
    min-height: 42px;
    padding: 6px clamp(9px, 1vw, 16px);
  }
  .fitting button:disabled {
    opacity: 0.7;
    cursor: default;
  }
  .member {
    max-width: clamp(164px, 21vw, 270px);
  }
  footer span {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  footer .order-feedback {
    white-space: normal;
    overflow-wrap: anywhere;
  }
  .balance {
    gap: 6px;
    padding: 5px 13px 5px 9px;
    background: #fff3c8;
    border: var(--outline);
    border-radius: 24px;
    color: #604318;
  }
  .balance strong {
    font: 800 1.4em/1 var(--f-num);
    color: var(--ink);
  }
  main {
    flex: 1;
    max-height: 915px;
    min-height: 566px;
    display: grid;
    grid-template-columns: minmax(0, 1fr) max(336px, 31%);
    gap: var(--edge);
  }
  .fitting-preview,
  .closet {
    border-radius: clamp(20px, 1.9vw, 28px);
    min-height: 0;
    min-width: 0;
    overflow: hidden;
    display: flex;
    flex-direction: column;
  }
  .scene {
    position: relative;
    flex: 1;
    min-height: 0;
    border-bottom: var(--outline);
    container-type: size;
    overflow: hidden;
    background: linear-gradient(var(--popup-sky) 34.7%, var(--popup-sea) 34.7%);
  }
  .landscape {
    display: block;
    width: min(100%, 312cqh);
    margin-inline: auto;
    height: 100%;
  }
  @container (aspect-ratio > 240 / 77) {
    .landscape {
      mask-image: linear-gradient(to right, transparent, black 6%, black 94%, transparent);
    }
  }
  .landmark,
  .plants {
    position: absolute;
    bottom: 22%;
    width: 18%;
    height: 55%;
    overflow: visible;
  }
  .landmark {
    left: 21%;
  }
  .plants {
    right: 21%;
    height: 43%;
  }
  .model {
    --mascot-size: min(27cqw, 78cqh);
    position: absolute;
    top: 73%;
    left: 50%;
    translate: -50% -83%;
    line-height: 0;
  }
  .sign {
    position: absolute;
    left: 2.3%;
    top: 6%;
    gap: 6px;
    background: #fffaf0;
    border: var(--outline);
    border-radius: 99px;
    box-shadow: 0 3px var(--ink);
    padding: 5px 12px;
  }
  .test-strip,
  .bar,
  .actions {
    justify-content: space-between;
    gap: 8px;
  }
  .test-strip {
    padding: clamp(10px, 1.55vh, 18px) var(--edge);
  }
  .test-strip small {
    font-size: 0.96em;
    color: #56536b;
  }
  .finger {
    gap: 9px;
  }
  .finger b {
    display: grid;
    place-items: center;
    min-width: 34px;
    height: 31px;
    border: var(--outline);
    border-radius: 9px;
    box-shadow: 0 2px var(--ink);
    padding: 0 6px;
  }
  .sound,
  .mix {
    gap: 6px;
    padding: 6px 10px;
    background: #dcf7ee;
    border-radius: 10px;
    box-shadow: 0 2px var(--ink);
    font-size: 0.95em;
  }
  .sound {
    background: #f7f4ec;
    min-width: 7em;
    justify-content: center;
  }
  .fitting-preview .kb-wrap {
    --kh: clamp(35px, 5.15vh, 56px);
    --kp: clamp(10px, 1.5vh, 17px);
    --key-gap: clamp(5px, 0.57vw, 9px);
    margin: 0 var(--edge);
    padding-bottom: calc(1.4 * var(--row-step));
  }
  .fitting-preview :global(.kb .k) {
    font-size: clamp(16px, 1.55vw, 24px);
  }
  .fitting-preview :global(.kb .k.mod) {
    font-size: clamp(11px, 1vw, 15px);
  }
  .closet {
    padding: var(--edge);
    gap: clamp(8px, 1.25vh, 16px);
  }
  .undo {
    position: absolute;
    display: flex;
    align-items: center;
    gap: 5px;
    top: 6%;
    right: 2.3%;
    background: #fffaf0;
    border: var(--outline);
    box-shadow: 0 3px var(--ink);
    padding: 5px 10px;
    border-radius: 99px;
    font-size: 0.96em;
  }
  .worn {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .worn button {
    width: 48px;
    height: 42px;
    padding: 2px;
    border: 1.5px solid #c7bfac;
    border-radius: 9px;
    background: #fffefa;
  }
  .worn button:hover {
    border-color: var(--ink);
    background: #ffefcf;
  }
  .actions {
    gap: var(--edge);
    padding-bottom: 4px;
  }
  .quote {
    justify-content: space-between;
    gap: 3px;
    color: #55516b;
    font-size: max(12px, 0.92em);
    padding-top: 0.35em;
  }
  .quote strong {
    color: var(--ink);
  }
  .short {
    color: #a3381e;
  }
  .fitting .actions .btn {
    flex: 1;
    font-size: 1.12em;
  }
  .reset {
    background: transparent;
    border: 0;
    text-decoration: underline;
    text-underline-offset: 4px;
    padding: 4px;
  }
  footer {
    gap: 1em;
    font-size: 0.94em;
    color: #58556c;
    min-height: 26px;
  }
  .summary {
    margin-right: auto;
    color: var(--ink);
  }
  /* 矮窗只压缩风景和货架。报价、购买动作和结果提示留在外层。 */
  @media (min-width: 980px) and (max-height: 690px) {
    .fitting {
      gap: 9px;
      padding-block: 10px;
    }
    main {
      min-height: 435px;
    }
    .fitting-preview .kb-wrap {
      padding-bottom: var(--row-step);
    }
    .closet :global(.outfits:not(.keyboard-catalog)) {
      grid-template-rows: repeat(4, minmax(64px, 1fr));
      overflow-y: auto;
      scrollbar-width: thin;
      padding: 2px 3px 4px 2px;
    }
    .quote,
    .actions {
      flex: none;
    }
    footer {
      flex: none;
    }
    footer span {
      white-space: normal;
      overflow-wrap: anywhere;
    }
  }
  /* 分屏时把预览挪到上方，货架内滚动，保留报价与应用按钮。 */
  @media (max-width: 979px) {
    .fitting {
      padding: 12px 14px;
      gap: 13px;
      font-size: 14px;
    }
    main {
      grid-template-columns: minmax(0, 1fr);
      grid-template-rows: clamp(175px, 27dvh, 264px) minmax(354px, 1fr);
      min-height: calc(clamp(175px, 27dvh, 264px) + 366px);
    }
    .fitting-preview {
      display: grid;
      grid-template-columns: minmax(0, 34%) minmax(0, 1fr);
      grid-template-rows: auto minmax(0, 1fr);
    }
    .scene {
      grid-row: span 2;
      border-bottom: 0;
      border-right: var(--outline);
    }
    .model {
      --mascot-size: min(48cqw, 57cqh);
    }
    .test-strip {
      padding: 5px 10px 6px;
      font-size: 12px;
    }
    .finger b {
      height: 26px;
      min-width: 27px;
    }
    .sign,
    .undo {
      padding: 4px 7px;
      font-size: 12px;
    }
    .fitting-preview .kb-wrap {
      --kh: clamp(16px, 2.65dvh, 27px);
      --kp: 5px;
      --key-gap: 3px;
      margin: 0 8px;
      padding-bottom: 0;
    }
    .fitting-preview :global(.kb .k) {
      font-size: 12px;
    }
    .fitting-preview :global(.kb .k.mod) {
      font-size: 10px;
    }
    .closet {
      padding: 9px 13px;
      gap: 7px;
    }
    .closet :global(.outfits),
    .closet :global(.pieces),
    .closet :global(.owned-grid) {
      grid-template-columns: repeat(auto-fill, minmax(102px, 1fr));
      grid-template-rows: none;
      grid-auto-rows: 112px;
      overflow-y: auto;
      padding: 5px;
    }
    .closet :global(.item .art) {
      min-height: 54px;
    }
    .summary {
      display: none;
    }
    footer {
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 6px;
      flex: none;
    }
    .worn button {
      width: 38px;
      height: 35px;
    }
    footer span {
      white-space: normal;
    }
  }
  @media (max-width: 650px) {
    .test-strip small,
    .sign :global(.icon),
    .undo :global(.icon) {
      display: none;
    }
    .undo {
      top: auto;
      bottom: 6%;
    }
    .fitting-preview {
      grid-template-columns: minmax(106px, 30%) minmax(0, 1fr);
    }
    .closet :global(.parts) {
      flex-wrap: wrap;
    }
  }
  dialog {
    width: min(480px, 90vw);
    margin: auto;
    padding: 24px;
    font-size: 16px;
  }
  .buyer {
    gap: 8px;
    margin-top: 16px;
  }
  .buyer strong {
    overflow-wrap: anywhere;
  }
  .buyer span {
    margin-left: auto;
    white-space: nowrap;
    color: #5b566d;
    font-size: 14px;
  }
  dialog ul {
    max-height: 40vh;
    overflow: auto;
    padding: 5px 0;
    margin: 14px 0;
    border-block: 2px dashed #e1dcd0;
  }
  dialog li {
    gap: 10px;
    padding: 7px 0;
  }
  dialog li b {
    margin-left: auto;
    gap: 4px;
  }
  .portrait {
    width: 64px;
    height: 54px;
    flex: none;
    display: grid;
    align-items: center;
    line-height: 0;
  }
  .portrait :global(svg) {
    max-height: 100%;
  }
  dialog small,
  dialog p {
    display: block;
    color: #5b566d;
    margin-top: 5px;
    font-size: 14px;
  }
  .totals {
    padding: 10px 12px;
    margin-bottom: 12px;
    border-radius: 12px;
    background: #fff1c8;
  }
  .decisions {
    gap: 16px;
    margin-top: 22px;
    margin-bottom: 5px;
  }
  .decisions button {
    flex: 1;
  }
</style>
