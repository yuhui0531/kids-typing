<!-- 出海码头展示玩法分类、解锁条件和可续玩的任务。by AI.Coding -->
<script module lang="ts">
  // 一次性返回位置只用于本页到活动的往返，同一家庭和档案才恢复。
  let returnPoint: { familyId: string; profileId: string; id: string; top: number } | undefined;
</script>

<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { lastMailAction, sortHarborDrafts } from '../../activities/session-rules';
  import { bestFamilyPack, familyPackShelf, matchesFamilyPack } from '../../activities/cards/logic';
  import { readStashedList } from '../../engine/stash';
  import { canUseShortcut } from '../../input/keyboard';
  import { ACTIVITIES } from '../../activities/index';
  import { weekKey, weeklyTheme } from '../../activities/calendar';
  import { currentPoster } from '../../activities/seasons/logic';
  import SeasonMark from '../../activities/seasons/SeasonMark.svelte';
  import { ymd } from '../../engine/time';
  import type { ActivityCategory, ActivityRun } from '../../activities/types';
  import { app } from '../state.svelte';
  import PageHeader from '../components/PageHeader.svelte';
  import Icon from '../components/Icon.svelte';
  import SyncChip from '../components/SyncChip.svelte';
  import ActivityEmblem from '../../activities/ActivityEmblem.svelte';
  import { lookStyle } from '../../activities/look';

  const groups: [ActivityCategory, string, string][] = [
    ['learn', '练本领', '把手指练得又快又准'],
    ['play', '去探险', '出海闯关，捡星星'],
    ['create', '做作品', '写一写、画一画，存进故事书'],
    ['family', '全家一起', '和家人一起搭、一起写'],
  ];
  const activities = [...ACTIVITIES.values()];
  let harbor: HTMLElement;
  let packs = $state.raw<ReturnType<typeof familyPackShelf>>([]);
  let failed = $state(false);
  let retry = $state(0);
  const familyPack = $derived(bestFamilyPack(packs));

  /** 点击前记录精确滚动位置，兼容鼠标点击未聚焦按钮的平台。 */
  function remember(id: string) {
    if (app.family && app.profile)
      returnPoint = {
        familyId: app.family.id,
        profileId: app.profile.id,
        id,
        top: harbor.scrollTop,
      };
  }

  /** 返回码头后，等草稿和推荐位完成渲染再恢复焦点与滚动。 */
  async function restore() {
    const place = returnPoint;
    if (!place) return;
    returnPoint = undefined;
    if (place.profileId !== app.profile?.id || place.familyId !== app.family?.id) return;
    await tick();
    if (!harbor?.isConnected) return;
    harbor.scrollTop = place.top;
    const button =
      harbor.querySelector<HTMLButtonElement>('[data-entry="' + place.id + '"]') ??
      harbor.querySelector<HTMLButtonElement>('.hero .go');
    button?.focus({ preventScroll: true });
    button?.scrollIntoView({ block: 'nearest' });
  }

  /** 分类导航同时把键盘焦点移到分组标题。 */
  function jump(category: ActivityCategory) {
    const heading = harbor.querySelector<HTMLElement>('#harbor-' + category);
    heading?.focus({ preventScroll: true });
    heading?.scrollIntoView({ block: 'start' });
  }

  /** 邮局沿用邮袋自己的恢复规则。 */
  function openMail(origin: string) {
    remember(origin);
    app.route = { name: 'postoffice', from: 'harbor' };
  }

  /** 只带卡包 ID 和版本进入准备页，不跳过服务端重放和解锁规则。 */
  function openPack() {
    if (!familyPack || familyPack.locked) return;
    remember('family-pack');
    app.route = { name: 'activity', id: 'cards', params: familyPack.params };
  }

  /** 只在恢复已确认的存档时带上原局标识，避免其他参数的存档被误开。 */
  function openActivity(id: string, saved?: ActivityRun, origin = id) {
    remember(origin);
    const resume = !!saved;
    const target = saved ? { params: saved.params, resumeRunId: saved.runId } : {};
    if (id !== 'islands') {
      app.route = {
        name: 'activity',
        id,
        resume,
        ...target,
      };
      return;
    }
    const route = { name: 'islands', from: 'harbor' } as const;
    app.route = resume
      ? { name: 'activity', id, resume, ...target, back: { label: '海岛', route } }
      : route;
  }
  let now = $state(Date.now());
  const date = $derived(ymd(now));
  const poster = $derived(currentPoster(now));
  const unlocked = $derived(activities.filter((a) => a.unlock(app.activityContext)));
  const fullHarbor = $derived(app.activityContext.cleared('3-6'));
  let showAllLocked = $state(false);
  const previewPool = $derived.by(() => {
    const items: { id: string; title: string; unlockHint: string; open: boolean }[] = [];
    for (const id of ['shadow-lab', 'proofread', 'shells', 'beat', 'dive'] as const) {
      const a = ACTIVITIES.get(id);
      if (a)
        items.push({
          id: a.id,
          title: a.title,
          unlockHint: a.unlockHint,
          open: a.unlock(app.activityContext),
        });
    }
    items.push({
      id: 'postoffice',
      title: '漂流瓶邮局',
      unlockHint: '通关 3-6 后开放',
      open: fullHarbor,
    });
    for (const id of ['cards', 'route-book', 'lighthouse'] as const) {
      const a = ACTIVITIES.get(id);
      if (a)
        items.push({
          id: a.id,
          title: a.title,
          unlockHint: a.unlockHint,
          open: a.unlock(app.activityContext),
        });
    }
    return items.filter((item) => !item.open).slice(0, 2);
  });
  const totalLocked = $derived(activities.length - unlocked.length + (fullHarbor ? 0 : 1));
  let saves = $state.raw<ActivityRun[]>([]);
  let mailAt = $state(0);
  const mailSaved = $derived(mailAt > 0);
  const featured = $derived(
    saves[0]
      ? ACTIVITIES.get(saves[0].id)
      : ([...unlocked]
          .filter((a) => (a.harborPriority?.(app.activityContext) ?? 0) > 0)
          .sort(
            (a, b) =>
              (b.harborPriority?.(app.activityContext) ?? 0) -
              (a.harborPriority?.(app.activityContext) ?? 0),
          )[0] ??
          unlocked.find((a) => a.id === 'lighthouse') ??
          unlocked.find((a) => a.id === 'cards') ??
          unlocked[0]),
  );
  const showMail = $derived(
    fullHarbor &&
      (mailAt > (saves[0]?.lastActionAt ?? saves[0]?.startedAt ?? 0) ||
        !featured?.unlock(app.activityContext)),
  );
  const showPack = $derived(!!familyPack && !familyPack.locked && !mailSaved && !saves[0]);
  const continuingPack = $derived(
    !showMail && featured?.id === 'cards'
      ? packs.find((info) => matchesFamilyPack(info, saves[0]?.params))
      : undefined,
  );

  onMount(() => {
    const refresh = setInterval(() => (now = Date.now()), 30_000);
    return () => clearInterval(refresh);
  });

  $effect(() => {
    const id = app.profile?.id;
    const repo = app.repo;
    const open = unlocked;
    void app.dataRev;
    void retry;
    if (!repo || !id) return;
    let live = true;
    void Promise.all([
      Promise.all(open.map((a) => repo.getMeta(`activity:${id}:${a.id}`))),
      repo.getMeta(`postcard:${id}`),
      repo.getMeta(`activity-stash:${id}`),
      repo.listFamilyItems('pack'),
    ])
      .then(([drafts, mail, stash, items]) => {
        if (!live) return;
        failed = false;
        packs = familyPackShelf(items, app.family?.id ?? '', app.activityContext);
        const stashed = open.flatMap(({ id }, i) =>
          readStashedList(stash, id).filter(
            (d) => !drafts[i] || id === 'cards' || d.retryEvidence !== undefined,
          ),
        );
        const available = [...drafts, ...stashed].filter((d): d is ActivityRun => {
          if (!d || !open.some((a) => a.id === d.id)) return false;
          // 已下架或已换版的家庭包不再占据首位，原存档仍保留在本机。
          if (
            d.id !== 'cards' ||
            !d.params ||
            typeof d.params !== 'object' ||
            Array.isArray(d.params) ||
            d.params.kind !== 'custom'
          )
            return true;
          return packs.some((info) => !info.locked && matchesFamilyPack(info, d.params));
        });
        saves = sortHarborDrafts(available, id);
        mailAt = mail?.run.profileId === id && fullHarbor ? lastMailAction(mail) : 0;
        void restore();
      })
      .catch(() => {
        if (live) failed = true;
      });
    return () => (live = false);
  });
</script>

<svelte:window
  onkeydown={(e) => {
    if (e.key === 'Escape' && !app.rest && canUseShortcut(e)) app.route = { name: 'map' };
  }}
/>

<section
  bind:this={harbor}
  class="screen on content-screen harbor"
  class:still={app.profile?.settings.animations === false}
  aria-label="出海码头"
>
  <PageHeader title="出海码头" onBack={() => (app.route = { name: 'map' })}>
    <SyncChip />
  </PageHeader>
  <main class="pagecol">
    {#if app.familyItemNotice}<p class="notice" role="status">{app.familyItemNotice}</p>{/if}
    {#if failed}
      <p class="notice" role="alert">
        暂时读不出本机存档和家庭卡包。<button class="cap btn small" onclick={() => retry++}>
          重试
        </button>
      </p>
    {/if}
    {#if fullHarbor}
      <nav class="anchors" aria-label="出海分类">
        {#each groups as [category, label] (category)}
          <button class="cap btn small" onclick={() => jump(category)}>{label}</button>
        {/each}
      </nav>
    {/if}
    <div class="hero" style:--sky={poster.sky} style:--water={poster.water}>
      <div class="hero-copy">
        <p class="kicker">{poster.theme} · 本周 {weeklyTheme(weekKey(date))}</p>
        <h1>
          {showMail && mailSaved
            ? '邮袋还在等你'
            : saves[0]
              ? '接着上次玩'
              : showPack
                ? '家庭练习'
                : '今天先做这一件'}
        </h1>
        {#if showPack && familyPack}
          <div class="ticket" style={lookStyle('cards')}>
            <ActivityEmblem id="cards" size={46} />
            <div>
              <strong>{familyPack.title}</strong><small>
                {familyPack.count} 张 · {familyPack.input}
              </small>
            </div>
          </div>
        {:else if showMail || featured}
          <div class="ticket" style={lookStyle(showMail ? 'postoffice' : featured?.id)}>
            <ActivityEmblem id={showMail ? 'postoffice' : (featured?.id ?? '')} size={46} />
            <div>
              <strong>
                {showMail ? '漂流瓶邮局' : (continuingPack?.title ?? featured?.title)}
              </strong>
              <small>
                {showMail
                  ? '帮小八把漂流瓶送到岛民手里。'
                  : continuingPack
                    ? '家庭卡包 · ' + continuingPack.count + ' 张 · ' + continuingPack.input
                    : (featured?.desc ?? '上完 3-6 就可以出海。')}
              </small>
            </div>
          </div>
        {/if}
        {#if showPack}
          <button class="cap btn primary go" data-entry="family-pack" onclick={openPack}>
            练这份卡包 →
          </button>
        {:else if showMail && app.activityContext.cleared('3-6')}
          <button
            class="cap btn primary go"
            data-entry="continue"
            onclick={() => openMail('continue')}
          >
            {mailSaved ? '接着送信' : '出发送信'} →
          </button>
        {:else if featured?.unlock(app.activityContext)}
          <button
            class="cap btn primary go"
            data-entry={continuingPack && continuingPack === familyPack
              ? 'family-pack'
              : 'continue'}
            onclick={() => openActivity(featured!.id, saves[0], 'continue')}
          >
            {saves[0]?.retryEvidence !== undefined ? '重新结算' : saves[0] ? '继续这一局' : '出发'} →
          </button>
        {/if}
      </div>
      <svg class="scene" viewBox="0 0 320 200" aria-hidden="true">
        <circle cx="262" cy="46" r="26" fill="#fff6d6" stroke="#2a2838" stroke-width="3" />
        <g transform="translate(244 28) scale(.8)"><SeasonMark season={poster.id} /></g>
        <path
          d="M30 40q12-10 24 0q10-8 20 0"
          fill="none"
          stroke="#fff"
          stroke-width="5"
          stroke-linecap="round"
        />
        <path
          d="M120 22q10-8 20 0q8-6 16 0"
          fill="none"
          stroke="#fff"
          stroke-width="4"
          stroke-linecap="round"
        />
        <g class="boat">
          <path
            d="M70 118h150l-26 30H96Z"
            fill="#ffb273"
            stroke="#2a2838"
            stroke-width="4"
            stroke-linejoin="round"
          />
          <path
            d="M106 132h86"
            stroke="#2a2838"
            stroke-width="3"
            stroke-linecap="round"
            opacity=".35"
          />
          <path d="M146 30v88" stroke="#2a2838" stroke-width="4" stroke-linecap="round" />
          <path
            d="M140 40 92 108h48Z"
            fill="#fff7e8"
            stroke="#2a2838"
            stroke-width="4"
            stroke-linejoin="round"
          />
          <path
            d="M152 44l50 64h-50Z"
            fill="#ff7b6b"
            stroke="#2a2838"
            stroke-width="4"
            stroke-linejoin="round"
          />
          <path
            d="M146 30l22 8-22 8"
            fill="#ffbe2e"
            stroke="#2a2838"
            stroke-width="3"
            stroke-linejoin="round"
          />
        </g>
        <path
          class="wave w1"
          d="M-20 150q20-12 40 0t40 0t40 0t40 0t40 0t40 0t40 0t40 0t40 0v60h-360Z"
          fill="var(--water)"
          stroke="#2a2838"
          stroke-width="3"
        />
        <path
          class="wave w2"
          d="M-40 170q20-12 40 0t40 0t40 0t40 0t40 0t40 0t40 0t40 0t40 0t40 0v40h-400Z"
          fill="#fff"
          opacity=".45"
        />
        <g class="dock">
          <path d="M0 176h96v12H0Z" fill="#c98b55" stroke="#2a2838" stroke-width="3" />
          <path d="M20 188v14M70 188v14" stroke="#2a2838" stroke-width="5" />
          <path d="M24 176v-10m24 10v-10m24 10v-10" stroke="#2a2838" stroke-width="3" />
        </g>
      </svg>
    </div>

    {#if familyPack && !showPack && familyPack !== continuingPack}
      <div class="family-pack">
        <b>家庭练习 · {familyPack.title}</b>
        <span>{familyPack.count} 张 · {familyPack.input}</span>
        {#if familyPack.locked}
          <span><Icon name="lock" size={15} /> {familyPack.locked}</span>
        {:else}
          <button data-entry="family-pack" class="cap btn small" onclick={openPack}>
            练这份卡包 →
          </button>
        {/if}
      </div>
    {/if}
    {#if !fullHarbor}
      <div
        class:paired={unlocked.length > 0 &&
          unlocked.length <= 2 &&
          previewPool.length > 0 &&
          previewPool.length <= 2}
        class="entry-groups"
      >
        <div class="entry-column">
          {#if unlocked.length}
            <header class="sign">
              <h2>现在就能玩</h2>
              <span>用刚学会的键就能出发</span>
            </header>
            <div class="tiles cards">
              {#each unlocked as a, i (a.id)}
                {@const saved = saves.find((d) => d.id === a.id)}
                <button
                  data-entry={a.id}
                  class="card"
                  style={lookStyle(a.id)}
                  style:--i={i}
                  onclick={() => openActivity(a.id, saved)}
                >
                  <span class="art"><ActivityEmblem id={a.id} size={58} /></span>
                  <span class="body">
                    <strong>{a.title}</strong>
                    <small>{a.desc}</small>
                  </span>
                  {#if saved}<span class="chip">有存档</span>{/if}
                </button>
              {/each}
            </div>
          {:else}
            <p class="ptip">通关 1-1（学会 F 和 J）后就会开放第一批出海玩法。</p>
          {/if}
        </div>
        {#if previewPool.length}
          <div class="entry-column">
            <header class="sign">
              <h2>下一站预告</h2>
              <span>再打通几课就能解锁</span>
            </header>
            <div class="tiles cards">
              {#each previewPool as item, i (item.id)}
                <button class="card locked" style={lookStyle(item.id)} style:--i={i} disabled>
                  <span class="art"><ActivityEmblem id={item.id} size={58} /></span>
                  <span class="body">
                    <strong>{item.title}</strong>
                    <small>{item.unlockHint}</small>
                  </span>
                  <span class="chip lock"><Icon name="lock" size={12} /> 未开放</span>
                </button>
              {/each}
            </div>
          </div>{/if}
      </div>
      {#if totalLocked > previewPool.length}
        <div class="catalog-toggle">
          <button class="cap btn small" onclick={() => (showAllLocked = !showAllLocked)}>
            {showAllLocked ? '收起未开放玩法' : `查看全部未开放玩法（还有 ${totalLocked} 个）`}
          </button>
        </div>
      {/if}
    {/if}

    {#if fullHarbor || showAllLocked}
      {#each groups as [category, label, hint] (category)}
        {@const list = activities.filter(
          (a) => a.category === category && (fullHarbor || !a.unlock(app.activityContext)),
        )}
        {#if list.length || category === 'play'}
          <header class="sign">
            <h2 id={'harbor-' + category} tabindex="-1">{label}</h2>
            <span>{hint}</span>
          </header>
          <div class="tiles cards">
            {#each list as a, i (a.id)}
              {@const open = a.unlock(app.activityContext)}
              {@const saved = saves.find((d) => d.id === a.id)}
              <button
                data-entry={a.id}
                class="card"
                class:locked={!open}
                style={lookStyle(a.id)}
                style:--i={i}
                disabled={!open}
                onclick={() => openActivity(a.id, saved)}
              >
                <span class="art"><ActivityEmblem id={a.id} size={58} /></span>
                <span class="body">
                  <strong>{a.title}</strong>
                  <small>{open ? a.desc : a.unlockHint}</small>
                </span>
                {#if !open}<span class="chip lock"><Icon name="lock" size={12} /> 未开放</span>
                {:else if saved}<span class="chip">有存档</span>{/if}
              </button>
            {/each}
            {#if category === 'play'}
              {@const open = fullHarbor}
              <button
                class="card"
                class:locked={!open}
                style={lookStyle('postoffice')}
                style:--i={list.length}
                disabled={!open}
                data-entry="postoffice"
                onclick={() => openMail('postoffice')}
              >
                <span class="art"><ActivityEmblem id="postoffice" size={58} /></span>
                <span class="body">
                  <strong>漂流瓶邮局</strong>
                  <small>{open ? '帮小八送一封信。' : '通关 3-6 后开放'}</small>
                </span>
                {#if !open}<span class="chip lock"><Icon name="lock" size={12} /> 未开放</span>
                {:else if mailSaved}<span class="chip">有存档</span>{/if}
              </button>
            {/if}
          </div>
        {/if}
      {/each}
    {/if}
  </main>
</section>

<style>
  main {
    padding: 0 16px 56px;
  }
  .anchors,
  .family-pack {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 10px;
  }
  .anchors {
    margin-bottom: 18px;
  }
  .family-pack {
    margin-top: 20px;
    padding: 10px 16px;
    border: 2px solid var(--ink);
    border-radius: 16px;
    background: var(--card);
    font-weight: 700;
  }
  .family-pack b {
    flex: 1;
    min-width: 130px;
    overflow-wrap: anywhere;
  }
  .sign h2 {
    scroll-margin-top: 18px;
  }
  .sign h2:focus-visible {
    outline: 3px solid var(--index);
    outline-offset: 4px;
  }
  .notice {
    margin-bottom: 12px;
    font-weight: 700;
  }
  /* ---------- 头图：海天 + 帆船 + 码头 ---------- */
  .hero {
    position: relative;
    display: grid;
    grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr);
    align-items: end;
    gap: 12px;
    overflow: hidden;
    border: var(--bw) solid var(--ink);
    border-radius: 28px;
    box-shadow: 0 8px 0 var(--ink);
    background: linear-gradient(
      180deg,
      color-mix(in srgb, var(--sky) 70%, #fff) 0%,
      var(--sky) 62%,
      var(--water) 100%
    );
  }
  .hero-copy {
    position: relative;
    z-index: 1;
    display: grid;
    justify-items: start;
    gap: 8px;
    min-width: 0;
    padding: clamp(16px, 2vw, 24px);
  }
  .kicker {
    padding: 4px 12px;
    border: 2px solid var(--ink);
    border-radius: 99px;
    background: #fff;
    font-size: 13px;
    font-weight: 800;
  }
  .hero h1 {
    font-family: var(--f-head);
    font-size: clamp(30px, 4.4vw, 46px);
    line-height: 1.1;
    font-weight: 400;
  }
  .ticket {
    display: flex;
    align-items: center;
    gap: 12px;
    max-width: min(420px, 100%);
    overflow-wrap: anywhere;
    padding: 10px 16px 10px 10px;
    border: 2.5px solid var(--ink);
    border-radius: 16px;
    background: #fff;
    text-align: left;
    -webkit-mask:
      radial-gradient(circle 9px at 100% 50%, #0000 98%, #000) right / 51% 100% no-repeat,
      linear-gradient(#000 0 0) left / 50% 100% no-repeat;
    mask:
      radial-gradient(circle 9px at 100% 50%, #0000 98%, #000) right / 51% 100% no-repeat,
      linear-gradient(#000 0 0) left / 50% 100% no-repeat;
  }
  .ticket :global(.emblem) {
    padding: 4px;
    border-radius: 14px;
    background: var(--act-tint);
  }
  .ticket strong {
    display: block;
    font-family: var(--f-head);
    font-size: 20px;
    font-weight: 400;
  }
  .ticket small {
    color: var(--ink-soft);
    font-size: 14px;
  }
  .go {
    font-size: 18px;
    padding: 12px 26px;
  }
  .scene {
    width: 100%;
    max-height: 260px;
    align-self: end;
  }
  .boat {
    transform-origin: 145px 140px;
    animation: bob 4s ease-in-out infinite;
  }
  .w1 {
    animation: drift 7s linear infinite;
  }
  .w2 {
    animation: drift 5s linear infinite reverse;
  }
  @keyframes bob {
    50% {
      transform: translateY(5px) rotate(-2deg);
    }
  }
  @keyframes drift {
    to {
      transform: translateX(40px);
    }
  }
  /* ---------- 分区招牌 ---------- */
  .sign {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 6px 14px;
    margin: 34px 0 14px;
  }
  .sign h2 {
    position: relative;
    padding: 6px 18px 4px;
    border: var(--bw) solid var(--ink);
    border-radius: 12px;
    background: #f6c88f;
    box-shadow: 0 4px 0 var(--ink);
    font-family: var(--f-head);
    font-size: 22px;
    font-weight: 400;
    transform: rotate(-1.5deg);
  }
  .sign h2::before,
  .sign h2::after {
    content: '';
    position: absolute;
    top: 50%;
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--ink);
    translate: 0 -50%;
  }
  .sign h2::before {
    left: 6px;
  }
  .sign h2::after {
    right: 6px;
  }
  .sign span {
    color: var(--ink-soft);
    font-size: 14px;
    font-weight: 700;
  }
  /* ---------- 船票卡片 ---------- */
  .cards {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 230px), 1fr));
    gap: 18px;
  }
  .card {
    position: relative;
    display: grid;
    grid-template-rows: auto 1fr;
    padding: 0;
    overflow: hidden;
    border: var(--bw) solid var(--ink);
    border-radius: 22px;
    background: var(--card);
    box-shadow: 0 6px 0 var(--ink);
    text-align: left;
    transition:
      transform 0.12s,
      box-shadow 0.12s;
    animation: rise 0.4s calc(var(--i) * 60ms) both;
  }
  .card:not(:disabled):hover {
    transform: translateY(-3px) rotate(-0.6deg);
    box-shadow: 0 9px 0 var(--ink);
  }
  .card:not(:disabled):active {
    transform: translateY(4px);
    box-shadow: 0 2px 0 var(--ink);
  }
  .art {
    display: grid;
    place-items: center;
    height: 96px;
    border-bottom: var(--bw) solid var(--ink);
    background:
      radial-gradient(circle at 20% 30%, #fff8 0 5px, transparent 6px),
      radial-gradient(circle at 82% 70%, #fff8 0 8px, transparent 9px),
      radial-gradient(circle at 70% 22%, #fff6 0 3px, transparent 4px), var(--act-tint);
  }
  .art :global(.emblem) {
    transition: transform 0.2s;
  }
  .card:not(:disabled):hover .art :global(.emblem) {
    transform: scale(1.08) rotate(-4deg);
  }
  .body {
    display: grid;
    align-content: start;
    gap: 4px;
    padding: 12px 16px 16px;
    border-top: 6px solid var(--act-deep);
    margin-top: -3px;
  }
  .body strong {
    font-family: var(--f-head);
    font-size: 19px;
    font-weight: 400;
  }
  .body small {
    color: var(--ink-soft);
    font-size: 13.5px;
    line-height: 1.45;
  }
  .chip {
    position: absolute;
    top: 10px;
    right: 10px;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 2px 10px;
    border: 2px solid var(--ink);
    border-radius: 99px;
    background: #fff;
    font-size: 12px;
    font-weight: 800;
  }
  .catalog-toggle {
    margin-top: 22px;
    display: flex;
    justify-content: flex-start;
  }
  .locked {
    cursor: not-allowed;
    box-shadow: 0 4px 0 color-mix(in srgb, var(--ink) 40%, transparent);
    border-style: dashed;
  }
  .locked .art {
    background: #ece8e0;
  }
  .locked .art :global(.emblem) {
    filter: grayscale(1);
    opacity: 0.45;
  }
  .locked .body {
    border-top-color: #cfc8bb;
  }
  .lock {
    background: #f4efe6;
  }
  @keyframes rise {
    from {
      opacity: 0;
      transform: translateY(10px);
    }
  }
  .still,
  .still .boat,
  .still .wave,
  .still .card {
    animation: none;
  }
  .still .card {
    transition: none;
  }
  @media (prefers-reduced-motion: reduce) {
    .boat,
    .wave,
    .card {
      animation: none;
    }
  }
  @media (max-width: 560px) {
    .cards {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px;
    }
    .art {
      height: 72px;
    }
    .art :global(.emblem) {
      width: 46px;
      height: 46px;
    }
    .body {
      padding: 10px 12px 12px;
    }
    .body strong {
      font-size: 16px;
    }
    .body small {
      font-size: 12px;
    }
    .chip {
      top: 6px;
      right: 6px;
      font-size: 11px;
    }
  }
  @media (max-width: 640px) {
    .hero {
      grid-template-columns: 1fr;
    }
    .scene {
      max-height: 170px;
      margin-top: -16px;
    }
  }

  .entry-groups,
  .entry-column {
    display: grid;
    gap: 16px;
    align-content: start;
  }
  .entry-groups {
    gap: 24px;
  }
  @media (min-width: 1120px) {
    .paired {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .paired .entry-column {
      grid-template-rows: auto 1fr;
    }
    .paired .cards {
      grid-template-columns: repeat(auto-fit, minmax(230px, 1fr));
    }
  }
</style>
