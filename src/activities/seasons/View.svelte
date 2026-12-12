<!-- 当季海报和本机可购买的限量装扮。by AI.Coding -->
<script lang="ts">
  import { onMount } from 'svelte';
  import { SHOP, coinsFor } from '../../engine/combo';
  import { beep } from '../../audio/sound';
  import { app, REST_AFTER_MS } from '../../ui/state.svelte';
  import type { CoinRow } from '../../store/db';
  import type { ActivityViewProps } from '../types';
  import { currentPoster } from './logic';
  import WearIcon, { wearViewBoxes } from '../../ui/components/WearIcon.svelte';
  import SeasonMark from './SeasonMark.svelte';

  let { elapsedMs, paused, checkpoint, update, finish }: ActivityViewProps = $props();
  let now = $state(Date.now());
  let rows = $state.raw<readonly CoinRow[]>();
  let failed = $state(false);
  let revision = $state(0);
  let busy = $state(false);
  let message = $state('');
  const poster = $derived(currentPoster(now));
  const item = $derived(SHOP.find(({ id }) => id === poster.itemId)!);
  const owned = $derived(!!app.profile?.badges?.[`own:${item.id}`]);
  const wearing = $derived(app.profile?.settings.wear?.hand === item.id);
  const confirming = $derived(checkpoint === item.id && !owned);
  const balance = $derived(
    rows && app.profile ? coinsFor(rows, app.profile.id, app.profile.badges) : undefined,
  );

  onMount(() => {
    const refresh = setInterval(() => (now = Date.now()), 20_000);
    return () => clearInterval(refresh);
  });

  $effect(() => {
    void app.dataRev;
    void revision;
    const repo = app.repo;
    const member = app.profile?.id;
    if (!repo || !member) return;
    let live = true;
    void repo.listCoinRecords(member).then(
      (data) => {
        if (!live) return;
        rows = data;
        failed = false;
      },
      () => {
        if (live) failed = true;
      },
    );
    return () => (live = false);
  });

  // 看海报时也留出可暂停的安全点。
  $effect(() => {
    const mark = Math.floor(elapsedMs / 5000);
    if (mark && !paused && !busy && app.practiceMs >= REST_AFTER_MS) update(checkpoint, true);
  });

  /** 购买和穿戴沿用衣橱事务，季末仍能在衣橱穿戴。 */
  async function choose() {
    if (paused || busy) return;
    now = Date.now();
    if (!owned && !confirming) {
      update(item.id, true);
      return;
    }
    busy = true;
    try {
      const ok = await app.updateWardrobe(owned ? 'wear' : 'buy', item);
      message = ok ? '已经换上这件装扮啦！' : '货架刚更新，请再看一眼。';
      if (ok) beep('ok');
    } catch {
      message = '暂时没能保存，请再试一次。';
    } finally {
      busy = false;
      update(null, true);
    }
  }
</script>

{#snippet coin()}
  <svg
    viewBox="0 0 32 32"
    aria-hidden="true"
    stroke="var(--ink)"
    stroke-width="2.5"
    stroke-linejoin="round"
  >
    <path d="m16 2 4 9 10 1-7 7 2 10-9-5-9 5 2-10-7-7 10-1Z" fill="var(--ring)" />
  </svg>
{/snippet}

<section class="season-board" aria-label="当季海报">
  {#if balance !== undefined && !failed}
    <p class="season-wallet">{@render coin()} 我的海星币 <strong>{balance}</strong></p>
  {/if}
  <div class="season-poster" style:--sky={poster.sky} style:--accent={poster.ink}>
    <div class="season-title">
      <h1>{poster.theme}</h1>
      <p>{poster.line}</p>
    </div>
    <svg
      class="season-poster-art"
      viewBox="0 0 400 254"
      aria-hidden="true"
      fill="none"
      stroke="var(--ink)"
      stroke-width="3.5"
      stroke-linecap="round"
      stroke-linejoin="round"
    >
      <path d="M14 202q38-20 76 0t76 0t76 0t76 0t67-1v30H14Z" fill={poster.water} />
      <path
        d="M35 217q13-5 26 0m248 1q16-6 32 0m-80-29q13-6 26 0m-169 9q14-6 28 0"
        stroke="var(--card)"
      />
      <path d="M68 198V38m264 160V38M69 47q130 74 262 0" />
      <path
        d="m85 55 7 30 21-18m14 6 9 28 20-20m15 3 14 25 17-24m17 0 17 22 12-27m17-3 20 20 8-28m13-6 20 16 4-26"
        fill={poster.flag}
      />
      <circle cx="200" cy="158" r="66" fill="var(--card)" />
      <circle cx="200" cy="158" r="55" fill={poster.flag} />
      <g transform="translate(157 115) scale(1.8)"><SeasonMark season={poster.id} /></g>
      <path
        d="M33 88v20m-10-10h20m321 6v24m-12-12h24M103 119v12m-6-6h12m191 25v16m-8-8h16"
        stroke={poster.ink}
      />
      <circle cx="68" cy="38" r="6" fill="var(--ring)" /><circle
        cx="332"
        cy="38"
        r="6"
        fill="var(--ring)"
      />
    </svg>
  </div>
  <div class="season-counter">
    <div class="season-display" aria-hidden="true">
      <svg
        class="season-display-art"
        viewBox="0 0 290 185"
        aria-hidden="true"
        fill="none"
        stroke="var(--ink)"
        stroke-width="3"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        <path d="M40 155V61q0-39 38-39h134q38 0 38 39v94Z" fill="var(--card)" />
        <path d="M52 148V64q0-30 29-30h128q29 0 29 30v84Z" fill="var(--act-tint)" />
        <path d="M83 53 67 73m13 6-8 10m145 10 9-13" stroke="var(--card)" stroke-width="5" />
        <path d="M82 144v11c0 12 126 12 126 0v-11" fill="var(--act-deep)" />
        <ellipse cx="145" cy="144" rx="63" ry="12" fill="var(--paper-2)" />
        <path d="M30 158h230v15H30Z" fill="var(--paper-2)" />
        <path d="M39 173v11m212-11v11" />
      </svg>
      <svg class="season-item-art" viewBox={wearViewBoxes[poster.itemId]} aria-hidden="true">
        <WearIcon id={poster.itemId} slot="hand" shelf />
      </svg>
    </div>
    <div class="season-info">
      <h2>{item.name}</h2>
      {#if owned}
        <p>{wearing ? '小八正戴着呢。' : '已收入「我的收藏」，换季也能戴。'}</p>
        <button class="cap btn small primary" disabled={paused || busy || wearing} onclick={choose}>
          戴上装扮
        </button>
      {:else}
        <div class="season-offer">
          <p class="season-price">{@render coin()} <strong>{item.price}</strong> 海星币</p>
          <p>卖到 {poster.lastDay.month} 月 {poster.lastDay.day} 日</p>
        </div>
        {#if failed}
          <button class="cap btn small" onclick={() => revision++}>重读海星币</button>
        {/if}
        <div class="season-actions">
          <button
            class="cap btn small primary"
            disabled={paused || busy || balance === undefined || balance < item.price}
            onclick={choose}
          >
            {confirming ? '确认购买' : '购买装扮'}
          </button>
          {#if confirming}
            <button
              class="cap btn small"
              disabled={paused || busy}
              onclick={() => update(null, true)}
            >
              再看看
            </button>
          {/if}
        </div>
      {/if}
      <p role="status">{message}</p>
      <button class="cap btn small" disabled={paused || busy} onclick={() => finish(checkpoint)}>
        看完啦
      </button>
    </div>
  </div>
</section>

<style>
  .season-board {
    width: min(100%, 860px);
    display: grid;
    gap: 14px;
    text-align: left;
  }
  .season-wallet,
  .season-price {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    width: fit-content;
    border: 2px solid var(--ink);
    border-radius: 99px;
    background: #fff;
    padding: 3px 11px;
    font-size: 14px;
  }
  .season-wallet strong,
  .season-price strong {
    font: 800 21px/1.1 var(--f-num);
  }
  .season-price {
    background: color-mix(in srgb, var(--ring) 29%, var(--card));
  }
  .season-wallet svg,
  .season-price svg {
    width: 20px;
    height: 20px;
  }
  .season-poster,
  .season-counter {
    min-width: 0;
    border: var(--bw) solid var(--ink);
    border-radius: 26px;
    box-shadow: 0 6px 0 var(--ink);
  }
  .season-poster {
    min-height: 295px;
    position: relative;
    isolation: isolate;
    display: grid;
    grid-template-columns: minmax(0, 0.93fr) minmax(0, 1.07fr);
    align-items: center;
    overflow: hidden;
    background:
      repeating-linear-gradient(-36deg, transparent 0 23px, #fff4 23px 29px),
      color-mix(in srgb, var(--sky) 77%, var(--act-tint));
  }
  .season-poster::before {
    content: '';
    position: absolute;
    z-index: -1;
    inset: 10px;
    border: 2px dashed var(--accent);
    border-radius: 17px;
    opacity: 0.55;
    pointer-events: none;
  }
  .season-title {
    padding: clamp(18px, 4vw, 43px);
  }
  h1,
  h2 {
    font: 400 clamp(36px, 6vw, 68px)/1.06 var(--f-head);
    overflow-wrap: anywhere;
  }
  h1 {
    color: var(--accent);
    margin-bottom: 10px;
  }
  h2 {
    font-size: 30px;
  }
  .season-title p {
    font-size: 17px;
  }
  .season-poster-art {
    width: 100%;
    display: block;
    padding: 8px 18px 8px 0;
  }
  .season-counter {
    display: grid;
    grid-template-columns: minmax(0, 0.8fr) minmax(0, 1.2fr);
    overflow: hidden;
    background: var(--card);
  }
  .season-display {
    min-height: 188px;
    display: grid;
    place-items: center;
    position: relative;
    isolation: isolate;
    overflow: hidden;
    border-right: var(--bw) solid var(--ink);
    background: radial-gradient(ellipse at 50% 35%, var(--card), transparent 65%), var(--act-tint);
  }
  .season-display-art {
    position: absolute;
    z-index: -1;
    width: 100%;
    height: 100%;
  }
  .season-item-art {
    width: 96px;
    height: 118px;
    display: block;
    margin-bottom: 33px;
  }
  .season-info {
    min-width: 0;
    display: grid;
    align-content: center;
    justify-items: start;
    gap: 10px;
    padding: 18px clamp(14px, 4vw, 27px);
  }
  .season-offer,
  .season-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 9px;
  }
  .season-offer {
    font-size: 14px;
    color: var(--ink-soft);
  }
  .season-info button {
    min-height: 40px;
  }
  .season-info .primary {
    background: var(--act-deep);
    color: var(--ink);
  }
  button:disabled {
    opacity: 0.65;
  }
  p[role='status']:empty {
    display: none;
  }
  @media (max-width: 720px) {
    .season-poster,
    .season-counter {
      grid-template-columns: minmax(0, 1fr);
    }
    .season-poster {
      min-height: auto;
    }
    .season-title {
      padding: 25px 23px 5px;
    }
    .season-poster-art {
      width: min(100%, 440px);
      margin-inline: auto;
      padding: 0 14px 10px;
    }
    .season-display {
      border-right: 0;
      border-bottom: var(--bw) solid var(--ink);
    }
  }
</style>
