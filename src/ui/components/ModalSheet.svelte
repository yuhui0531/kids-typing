<!-- 通用模态弹窗：统一遮罩、Esc/点遮罩关闭、标题栏与关闭按钮 -->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import Icon from './Icon.svelte';

  let {
    open,
    title,
    subtitle,
    titleId = 'modal-sheet-title',
    busy = false,
    onClose,
    children,
  }: {
    open: boolean;
    title: string;
    subtitle?: string;
    titleId?: string;
    busy?: boolean;
    onClose: () => void;
    children: Snippet;
  } = $props();

  function handleClose() {
    if (!busy) onClose();
  }
</script>

<svelte:window
  onkeydown={(e) => {
    if (open && e.key === 'Escape') handleClose();
  }}
/>

{#if open}
  <div
    class="veil on"
    role="dialog"
    aria-modal="true"
    aria-labelledby={titleId}
    tabindex="-1"
    onclick={(e) => {
      if (e.target === e.currentTarget) handleClose();
    }}
    onkeydown={(e) => {
      if (e.key === 'Escape') handleClose();
    }}
  >
    <div class="cap sheet modal-sheet">
      <header class="modal-head">
        <div>
          <h3 id={titleId}>{title}</h3>
          {#if subtitle}<p class="muted">{subtitle}</p>{/if}
        </div>
        <button
          type="button"
          class="cap ibtn flat close-btn"
          aria-label="关闭"
          disabled={busy}
          onclick={handleClose}
        >
          <Icon name="close" size={18} />
        </button>
      </header>
      {@render children()}
    </div>
  </div>
{/if}

<style>
  .modal-sheet {
    width: min(560px, calc(100vw - 24px));
    max-height: calc(100dvh - 32px);
    overflow-y: auto;
    padding: 22px 24px;
    align-items: stretch;
    text-align: left;
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .modal-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
  }
  .modal-head h3 {
    margin: 0;
    font-family: var(--f-head);
    font-size: 24px;
    font-weight: 400;
  }
  .modal-head .muted {
    font-size: 14px;
    margin: 2px 0 0;
  }
  .close-btn {
    color: var(--ink-soft);
    flex: none;
  }
</style>
