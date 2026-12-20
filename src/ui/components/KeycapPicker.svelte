<script lang="ts">
  import { onMount } from 'svelte';
  import { rows } from '../../engine/layout';
  import type { Platform } from '../../engine/fingers';
  import {
    keycapBadge,
    keycapItem,
    type IndividualKeycap,
    type KeycapId,
    type KeycapStates,
  } from '../../engine/individual-keycaps';
  import IndividualKeycapArt from './IndividualKeycapArt.svelte';
  import ShellCoin from './ShellCoin.svelte';

  let {
    item,
    platform,
    keycaps,
    badges,
    balance,
    apply,
    close,
  }: {
    item: IndividualKeycap;
    platform: Platform;
    keycaps?: KeycapStates;
    badges?: Record<string, number>;
    balance?: number;
    apply: (code: string, design: KeycapId | null, label: string) => Promise<boolean>;
    close: () => void;
  } = $props();

  const titleId = $props.id();
  let dialog: HTMLDialogElement;
  let selected = $state<string>();
  let busy = $state(false);
  let error = $state('');
  const layout = $derived(rows(platform));
  const key = $derived(layout.flat().find(({ code }) => code === selected));
  const previous = $derived(selected ? keycapItem(keycaps?.[selected]?.design) : undefined);
  const removing = $derived(previous?.id === item.id);
  const owned = $derived(!!selected && Object.hasOwn(badges ?? {}, keycapBadge(selected, item.id)));
  const price = $derived(owned || removing ? 0 : item.price);

  onMount(() => dialog.showModal());

  async function confirm() {
    if (!key || busy || (price > 0 && (balance === undefined || price > balance))) return;
    busy = true;
    error = '';
    try {
      if (await apply(key.code, removing ? null : item.id, key.label)) close();
    } catch (cause) {
      error = cause instanceof Error ? cause.message : '键帽没有存好，请重试';
    } finally {
      busy = false;
    }
  }
</script>

<dialog
  bind:this={dialog}
  class="cap picker"
  aria-labelledby={titleId}
  oncancel={(event) => {
    event.preventDefault();
    if (!busy) close();
  }}
>
  <header>
    <div class="cap-art"><IndividualKeycapArt design={item.id} cap /></div>
    <div>
      <h2 id={titleId}>选一个键安装「{item.name}」</h2>
      <p>每次购买对应一个键位。买过的款式可以在原键位免费换回。</p>
    </div>
  </header>
  <div class="keymap" role="group" aria-label="选择键位">
    {#each layout as row, index (index)}
      <div class="key-row">
        {#each row as entry (entry.code)}
          {@const installed = keycaps?.[entry.code]?.design}
          {@const name = entry.code.endsWith('Left')
            ? '左 ' + entry.label
            : entry.code.endsWith('Right')
              ? '右 ' + entry.label
              : entry.label}
          <button
            type="button"
            style:--key-width={entry.w}
            aria-label={name}
            aria-pressed={selected === entry.code}
            title={installed ? name + ' · ' + keycapItem(installed)?.name : name}
            disabled={busy}
            onclick={() => {
              selected = entry.code;
              error = '';
            }}
          >
            {entry.label}
            {#if installed}
              <i aria-hidden="true" class:matching={installed === item.id}></i>
            {/if}
          </button>
        {/each}
      </div>
    {/each}
  </div>
  <footer>
    <p aria-live="polite">
      {#if error}{error}
      {:else if !key}请点选一个键位
      {:else if removing}将 {key.label} 键恢复原样
      {:else if price && balance === undefined}正在读取余额
      {:else if price && balance !== undefined && price > balance}还差 {price - balance} 枚贝壳币
      {:else}{key.label} 键{previous ? '将替换「' + previous.name + '」' : '可安装'}{owned
          ? ' · 已购买'
          : ''}
      {/if}
    </p>
    <div class="decisions">
      <button class="cap btn" disabled={busy} onclick={close}>取消</button>
      <button
        class="cap btn sun"
        disabled={!key || busy || (price > 0 && (balance === undefined || price > balance))}
        onclick={confirm}
      >
        {#if busy}应用中…
        {:else if removing}摘下键帽
        {:else if owned}免费应用
        {:else}<ShellCoin size={18} />{price} · 购买并应用{/if}
      </button>
    </div>
  </footer>
</dialog>

<style>
  .picker {
    width: min(740px, calc(100vw - 24px));
    max-height: calc(100dvh - 24px);
    overflow: auto;
    margin: auto;
    padding: clamp(12px, 3vw, 23px);
    color: var(--ink);
    background: var(--card);
  }
  .picker::backdrop {
    background: #27243586;
  }
  header,
  footer,
  .decisions {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  h2 {
    margin: 0 0 4px;
    font: 22px/1.1 var(--f-head);
  }
  p {
    margin: 0;
    font-size: 0.88rem;
    color: var(--ink-soft);
  }
  .cap-art {
    flex: 0 0 55px;
  }
  .keymap {
    display: grid;
    gap: 5px;
    margin: 12px 0;
    padding: clamp(5px, 1.4vw, 11px);
    border: 2px solid #344962;
    border-radius: 13px;
    background: #dce9f1;
  }
  .key-row {
    display: flex;
    gap: 4px;
  }
  .key-row button {
    flex: var(--key-width) 1 0;
    position: relative;
    min-width: 0;
    min-height: 32px;
    padding: 0 1px;
    border: 1px solid #61758c;
    border-radius: 5px;
    background: #fcf8ed;
    color: #263b51;
    box-shadow: 0 2px #8ba1b3;
    font: 750 clamp(9px, 1.5vw, 14px)/1 var(--f-body);
  }
  .key-row button[aria-pressed='true'] {
    border-color: #5f451d;
    background: #ffdb81;
    color: #342b45;
    box-shadow: 0 2px #a47429;
  }
  .key-row i {
    position: absolute;
    width: 5px;
    height: 5px;
    border-radius: 50%;
    top: 3px;
    right: 3px;
    background: #397a8c;
  }
  .key-row .matching {
    background: #a2537d;
  }
  footer {
    flex-wrap: wrap;
    justify-content: space-between;
  }
  .decisions {
    margin-left: auto;
  }
  @media (max-width: 490px) {
    .key-row {
      display: grid;
      grid-template-columns: repeat(7, minmax(0, 1fr));
    }
    .key-row button {
      min-height: 34px;
      font-size: 12px;
    }
  }
</style>
