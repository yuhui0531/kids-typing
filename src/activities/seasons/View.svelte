<!-- 当季海报和本机可购买的限量装扮。by AI.Coding -->
<script lang="ts">
  import { onMount } from 'svelte';
  import { SHOP, coinsFor } from '../../engine/combo';
  import { beep } from '../../audio/sound';
  import { app, REST_AFTER_MS } from '../../ui/state.svelte';
  import type { SessionRec } from '../../store/db';
  import type { ActivityViewProps } from '../types';
  import { currentPoster } from './logic';
  import SeasonMark from './SeasonMark.svelte';

  let { elapsedMs, paused, checkpoint, update, finish }: ActivityViewProps = $props();
  let now = $state(Date.now());
  let rows = $state.raw<readonly SessionRec[]>();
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
      message = ok ? '已经存进小八的衣橱啦！' : '货架刚更新，请再看一眼。';
      if (ok) beep('ok');
    } catch {
      message = '暂时没能保存，请再试一次。';
    } finally {
      busy = false;
      update(null, true);
    }
  }
</script>

<section class="cap seasonal" aria-label="当季海报">
  <div
    class="poster"
    style:--sky={poster.sky}
    style:--water={poster.water}
    style:--accent={poster.ink}
  >
    <div>
      <h1>{poster.theme}</h1>
      <p>{poster.line}</p>
    </div>
    <svg viewBox="0 0 160 112" aria-hidden="true">
      <path d="M0 86Q20 76 40 86t40 0t40 0t40 0v26H0Z" fill={poster.water} />
      <path
        d="M32 77V18m97 59V18M33 21q48 25 95 0M39 25l7 20 12-13 10 18 10-14 12 14 8-16 12 12 8-19"
        fill="none"
        stroke="var(--ink)"
        stroke-width="3"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
      <circle cx="80" cy="73" r="28" fill={poster.flag} stroke="var(--ink)" stroke-width="3" />
      <g transform="translate(60 53) scale(.84)"><SeasonMark season={poster.id} /></g>
    </svg>
  </div>
  <div class="shelf">
    <h2>{item.name}</h2>
    {#if owned}
      <p>{wearing ? '小八正戴着呢。' : '已收入衣橱，换季也能戴。'}</p>
      <button class="cap btn small sun" disabled={paused || busy || wearing} onclick={choose}>
        戴上装扮
      </button>
    {:else}
      <p>{item.price} 海星币 · 卖到 {poster.lastDay.month} 月 {poster.lastDay.day} 日</p>
      {#if failed}
        <button class="cap btn small" onclick={() => revision++}>重读海星币</button>
      {:else if balance !== undefined}
        <p>你有 {balance} 海星币。</p>
      {/if}
      <div class="actions">
        <button
          class="cap btn small sun"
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
</section>

<style>
  .seasonal {
    width: min(620px, 100%);
    overflow: hidden;
    text-align: left;
  }
  .poster {
    display: grid;
    grid-template-columns: 1fr minmax(85px, 36%);
    align-items: center;
    gap: 7px;
    padding: clamp(12px, 4vw, 26px);
    background: radial-gradient(circle at top right, white, transparent 65%), var(--sky);
    border-bottom: 3px solid var(--ink);
  }
  h1,
  h2 {
    font-family: var(--f-head);
    font-weight: 400;
    line-height: 1.15;
  }
  h1 {
    font-size: clamp(28px, 6vw, 48px);
    color: var(--accent);
  }
  .poster p {
    margin-top: 8px;
  }
  svg {
    width: 100%;
    border-radius: 12px;
  }
  .shelf {
    display: grid;
    justify-items: start;
    gap: 12px;
    padding: 18px;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
  }
  button:disabled {
    opacity: 0.66;
  }
</style>
