<!-- 通用分段切换 / Tab 组件：pills 为键帽胶囊排，track 为暖底凹槽切页 -->
<script lang="ts">
  import Icon, { type IconName } from './Icon.svelte';

  export interface SegTabItem {
    readonly id: string;
    readonly label: string;
    readonly icon?: IconName;
    readonly badge?: number;
  }

  let {
    items,
    value,
    onChange,
    ariaLabel,
    mode = 'group',
    variant = 'pills',
    size = 'md',
    idPrefix,
    controlsPrefix,
    class: extraClass = '',
  }: {
    items: readonly SegTabItem[];
    value: string;
    onChange: (id: string) => void;
    ariaLabel: string;
    mode?: 'group' | 'tabs';
    variant?: 'pills' | 'track';
    size?: 'sm' | 'md';
    idPrefix?: string;
    controlsPrefix?: string;
    class?: string;
  } = $props();

  let tabEls = $state<Record<string, HTMLButtonElement | null>>({});

  function onTabKey(e: KeyboardEvent, index: number) {
    if (mode !== 'tabs') return;
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const next = items[(index + (e.key === 'ArrowRight' ? 1 : -1) + items.length) % items.length];
    if (!next) return;
    onChange(next.id);
    tabEls[next.id]?.focus();
  }
</script>

<div
  class="seg-tabs {variant} {size} {extraClass}"
  role={mode === 'tabs' ? 'tablist' : 'group'}
  aria-label={ariaLabel}
>
  {#each items as item, i (item.id)}
    {@const active = value === item.id}
    {#if mode === 'tabs'}
      <button
        type="button"
        role="tab"
        id={idPrefix ? `${idPrefix}${item.id}` : undefined}
        aria-selected={active}
        aria-controls={controlsPrefix ? `${controlsPrefix}${item.id}` : undefined}
        tabindex={active ? 0 : -1}
        class:cap={variant === 'pills'}
        class:btn={variant === 'pills'}
        class:small={variant === 'pills'}
        class="seg-btn"
        class:active
        bind:this={tabEls[item.id]}
        onclick={() => onChange(item.id)}
        onkeydown={(e) => onTabKey(e, i)}
      >
        {#if item.icon}<Icon name={item.icon} size={size === 'sm' ? 16 : 18} />{/if}
        <span>{item.label}</span>
        {#if item.badge !== undefined && item.badge > 0}
          <span class="seg-badge">{item.badge}</span>
        {/if}
      </button>
    {:else}
      <button
        type="button"
        aria-pressed={active}
        class:cap={variant === 'pills'}
        class:btn={variant === 'pills'}
        class:small={variant === 'pills'}
        class="seg-btn"
        class:active
        onclick={() => onChange(item.id)}
      >
        {#if item.icon}<Icon name={item.icon} size={size === 'sm' ? 16 : 18} />{/if}
        <span>{item.label}</span>
        {#if item.badge !== undefined && item.badge > 0}
          <span class="seg-badge">{item.badge}</span>
        {/if}
      </button>
    {/if}
  {/each}
</div>

<style>
  .seg-tabs.pills {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
  }
  .seg-tabs.pills.sm {
    gap: 8px;
  }
  .seg-tabs.pills .seg-btn {
    background: var(--card);
    border-radius: 14px;
    padding: 9px 16px;
    font-size: 16px;
    font-weight: 700;
  }
  .seg-tabs.pills.sm .seg-btn {
    border-radius: 12px;
    padding: 6px 13px;
    font-size: 14px;
    min-height: 36px;
  }
  .seg-tabs.pills .seg-btn.active {
    background: var(--ring);
    color: var(--ink);
  }
  .seg-badge {
    display: inline-grid;
    place-items: center;
    min-width: 22px;
    height: 22px;
    padding: 0 6px;
    border-radius: 99px;
    font: 800 13px/1 var(--f-num);
    background: var(--paper-2);
    border: 2px solid var(--ink);
  }
  .seg-btn.active .seg-badge {
    background: var(--card);
  }

  .seg-tabs.track {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(0, 1fr));
    padding: 5px;
    gap: 5px;
    background: var(--paper-2);
    border: var(--bw) solid var(--ink);
    border-radius: 14px;
  }
  .seg-tabs.track .seg-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    padding: 9px 8px;
    font-size: 18px;
    font-weight: 700;
    background: none;
    border: 0;
    border-radius: 9px;
    color: var(--ink-soft);
    white-space: nowrap;
  }
  .seg-tabs.track.sm .seg-btn {
    padding: 7px 6px;
    font-size: 15px;
  }
  .seg-tabs.track .seg-btn.active {
    background: var(--card);
    color: var(--ink);
    box-shadow: 0 3px 0 var(--ink);
  }
</style>
