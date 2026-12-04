<!-- 小八衣橱：用练习得来的海星币购买装扮。by AI.Coding -->
<script lang="ts">
  import { onMount } from 'svelte';
  import { SHOP, coinsFor, type Wear } from '../../engine/combo';
  import type { SessionRec } from '../../store/db';
  import { app, isMac } from '../state.svelte';
  import Keyboard from '../components/Keyboard.svelte';
  import Mascot from '../components/Mascot.svelte';
  import PageHeader from '../components/PageHeader.svelte';

  const sections: [keyof Wear, string][] = [
    ['head', '头饰'],
    ['prop', '道具'],
    ['keycap', '键帽主题'],
  ];
  let records = $state.raw<SessionRec[]>();
  let busy = $state(false);
  let readFailed = $state(false);
  let refresh = $state(0);
  let message = $state('');
  let confirming = $state<(typeof SHOP)[number]['id']>();
  const profile = $derived(app.profile);
  const balance = $derived(
    records && profile ? coinsFor(records, profile.id, profile.badges) : undefined,
  );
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

  /** 先询问确认，再用最新余额购买；穿戴已拥有的物品只需点一次。 */
  async function choose(item: (typeof SHOP)[number], owned: boolean) {
    if (busy) return;
    if (!owned && confirming !== item.id) {
      confirming = item.id;
      return;
    }
    confirming = undefined;
    busy = true;
    message = '';
    try {
      const ok = await app.updateWardrobe(item, owned ? 'wear' : 'buy');
      if (ok && !owned) message = `买到${item.name}啦！`;
      else if (!ok) message = owned ? '这件装扮还不能戴' : '海星币不够啦';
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
    else app.route = { name: 'map' };
  }}
/>

<section class="screen on content-screen" id="wardrobe">
  <PageHeader title="小八衣橱" {busy} onBack={() => (app.route = { name: 'map' })} />
  <div class="pagecol stack">
    <section class="cap pcard2 wardrobe-preview" aria-label="小八的装扮">
      <Mascot size={140} />
      <div>
        {#if balance !== undefined}
          <p class="h2">海星币 <strong>{balance}</strong></p>
        {:else if readFailed}
          <button class="cap btn small" onclick={() => refresh++}>重新读取海星币</button>
        {:else}
          <p class="muted">正在数海星币…</p>
        {/if}
        <p class="muted" role="status">{message}</p>
      </div>
      {#if profile?.settings.wear?.keycap}
        <div class="keyboard-preview">
          <Keyboard platform={isMac ? 'mac' : 'win'} animated={false} />
        </div>
      {/if}
    </section>
    {#each sections as [slot, title] (slot)}
      <section class="cap pcard2">
        <h2 class="h2">{title}</h2>
        <ul class="items">
          {#each SHOP.filter((item) => item.slot === slot) as item (item.id)}
            {@const owned = profile?.badges?.[`own:${item.id}`] !== undefined}
            {@const worn = profile?.settings.wear?.[slot] === item.id}
            {@const confirm = !owned && confirming === item.id}
            <li class="item">
              <div class="item-preview">
                {#if item.slot === 'keycap'}
                  <span class="keycap-swatch" data-keycap={item.id} aria-hidden="true">F</span>
                {:else}
                  <Mascot previewWear={{ [item.slot]: item.id }} size={56} animated={false} />
                {/if}
                <b>{item.name}</b>
              </div>
              <div class="item-actions">
                <button
                  class="cap btn small"
                  class:primary={(owned && !worn) || confirm}
                  disabled={busy || (!owned && (balance === undefined || balance < item.price))}
                  aria-label={`${worn ? '摘下' : owned ? '穿戴' : confirm ? '确定购买' : '购买'}${item.name}`}
                  onclick={() => choose(item, owned)}
                >
                  {worn ? '摘下' : owned ? '穿戴' : confirm ? '确定买？' : `${item.price} 币`}
                </button>
                {#if confirm}
                  <button class="cap btn small" onclick={() => (confirming = undefined)}>
                    取消
                  </button>
                {/if}
              </div>
            </li>
          {/each}
        </ul>
      </section>
    {/each}
  </div>
</section>

<style>
  .wardrobe-preview {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 8px 24px;
  }
  .keyboard-preview {
    width: 100%;
    overflow-x: auto;
  }
  .keyboard-preview :global(.kb) {
    min-width: 580px;
  }
  .items {
    margin: 12px 0 0;
    padding: 0;
    list-style: none;
    display: grid;
    gap: 10px;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 205px), 1fr));
  }
  .item {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
    padding: 8px 12px;
    background: var(--paper);
    border-radius: 12px;
  }
  .item-preview,
  .item-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }
  .item-actions {
    justify-content: flex-end;
  }
  .keycap-swatch {
    display: grid;
    place-items: center;
    width: 34px;
    height: 34px;
    border: 2px solid var(--ink);
    border-radius: 8px;
    background: var(--cap-tint);
    box-shadow: 0 3px 0 var(--ink);
    font: 800 17px var(--f-num);
  }
</style>
