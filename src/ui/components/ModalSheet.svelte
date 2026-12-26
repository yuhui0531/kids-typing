<!-- 通用模态弹窗：统一遮罩、焦点与关闭操作。by AI.Coding -->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import { modalFocus } from '../modal';
  import Icon from './Icon.svelte';

  const uid = $props.id();
  let {
    open,
    title,
    subtitle,
    titleId = uid + '-title',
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
  let backdropPointer: number | undefined;

  /** 仅读取静止状态下的关闭请求，提交中不销毁表单。 */
  function handleClose() {
    if (!busy) onClose();
  }
</script>

{#if open}
  <dialog
    use:modalFocus
    class="veil on"
    aria-modal="true"
    aria-labelledby={titleId}
    onpointerdown={(e) => {
      backdropPointer = e.target === e.currentTarget && e.button === 0 ? e.pointerId : undefined;
    }}
    onpointerup={(e) => {
      if (e.target === e.currentTarget && backdropPointer === e.pointerId) handleClose();
      backdropPointer = undefined;
    }}
    oncancel={(e) => {
      e.preventDefault();
      handleClose();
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
  </dialog>
{/if}

<style>
  dialog.veil {
    width: 100%;
    height: 100%;
    max-width: none;
    max-height: none;
    margin: 0;
    border: 0;
    padding: 0;
    color: var(--ink);
  }
  dialog::backdrop {
    background: transparent;
  }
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
