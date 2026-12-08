<!-- 局中重来二次确认弹窗：非破坏性按钮默认聚焦，拦截 Esc 防透传，IME 组合态防误触 -->
<script lang="ts">
  import { tick } from 'svelte';
  import Icon from './Icon.svelte';

  let {
    open,
    title = '想从头再试一次吗？',
    message = '题目还是这份。刚才这一段不算成绩，也不会扣星星。',
    cancelLabel = '接着练',
    confirmLabel = '从头再来',
    busy = false,
    error = '',
    onCancel,
    onConfirm,
  }: {
    open: boolean;
    title?: string;
    message?: string;
    cancelLabel?: string;
    confirmLabel?: string;
    busy?: boolean;
    error?: string;
    onCancel: () => void;
    onConfirm: () => Promise<void> | void;
  } = $props();

  let submitting = $state(false);
  const isBusy = $derived(busy || submitting);
  let cancelBtn = $state<HTMLButtonElement>();
  let confirmBtn = $state<HTMLButtonElement>();
  let closeBtn = $state<HTMLButtonElement>();
  const uid = $props.id();
  const titleId = `${uid}-title`;
  const descId = `${uid}-desc`;

  $effect(() => {
    if (!open) {
      submitting = false;
      return;
    }
    void tick().then(() => {
      cancelBtn?.focus({ preventScroll: true });
    });
  });

  function handleCancel() {
    if (isBusy) return;
    onCancel();
  }

  async function handleConfirm() {
    if (isBusy) return;
    submitting = true;
    try {
      await onConfirm();
    } finally {
      submitting = false;
    }
  }

  function handleWindowKeydown(e: KeyboardEvent) {
    if (!open) return;
    if (e.isComposing || e.key === 'Process' || e.keyCode === 229) {
      if (e.key === 'Enter' || e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
      }
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation?.();
      handleCancel();
      return;
    }
    if (e.key === 'Tab') {
      const focusables = [closeBtn, cancelBtn, confirmBtn].filter((el): el is HTMLButtonElement =>
        Boolean(el && !el.disabled),
      );
      if (!focusables.length) return;
      const idx = focusables.indexOf(document.activeElement as HTMLButtonElement);
      e.preventDefault();
      if (e.shiftKey) {
        const next = idx <= 0 ? focusables[focusables.length - 1]! : focusables[idx - 1]!;
        next.focus();
      } else {
        const next =
          idx === -1 || idx >= focusables.length - 1 ? focusables[0]! : focusables[idx + 1]!;
        next.focus();
      }
    }
  }
</script>

<svelte:window onkeydowncapture={handleWindowKeydown} />

{#if open}
  <div
    class="veil on restart-veil"
    role="alertdialog"
    aria-modal="true"
    aria-labelledby={titleId}
    aria-describedby={descId}
    tabindex="-1"
    onclick={(e) => {
      if (e.target === e.currentTarget) handleCancel();
    }}
    onkeydown={(e) => {
      if (e.key === 'Escape' && !e.isComposing) {
        e.preventDefault();
        e.stopPropagation();
        handleCancel();
      }
    }}
  >
    <div class="cap sheet restart-sheet">
      <header class="restart-head">
        <div class="restart-title-wrap">
          <span class="pbadge c-sun" aria-hidden="true">
            <Icon name="restart" size={20} />
          </span>
          <h3 id={titleId}>{title}</h3>
        </div>
        <button
          type="button"
          bind:this={closeBtn}
          class="cap ibtn flat close-btn"
          aria-label="关闭"
          disabled={isBusy}
          onclick={handleCancel}
        >
          <Icon name="close" size={18} />
        </button>
      </header>
      <p id={descId} class="restart-desc">{message}</p>
      {#if error}
        <p class="restart-err" role="alert">{error}</p>
      {/if}
      <div class="restart-actions">
        <button
          type="button"
          bind:this={cancelBtn}
          class="cap btn primary"
          disabled={isBusy}
          onclick={handleCancel}
        >
          {cancelLabel}
        </button>
        <button
          type="button"
          bind:this={confirmBtn}
          class="cap btn confirm-btn"
          disabled={isBusy}
          onclick={() => void handleConfirm()}
        >
          {isBusy ? '正在处理…' : confirmLabel}
        </button>
      </div>
    </div>
  </div>
{/if}

<style>
  .restart-veil {
    z-index: 40;
    padding: 16px;
  }
  .restart-sheet {
    width: min(460px, 100%);
    padding: 22px 24px;
    align-items: stretch;
    text-align: left;
    gap: 14px;
  }
  .restart-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }
  .restart-title-wrap {
    display: flex;
    align-items: center;
    gap: 12px;
    min-width: 0;
  }
  .restart-head h3 {
    margin: 0;
    font-family: var(--f-head);
    font-size: 24px;
    font-weight: 400;
    line-height: 1.25;
  }
  .close-btn {
    color: var(--ink-soft);
    flex: none;
    min-width: 40px;
    min-height: 40px;
  }
  .restart-desc {
    margin: 0;
    font-size: 16px;
    line-height: 1.6;
    color: var(--ink);
  }
  .restart-err {
    margin: 0;
    padding: 8px 12px;
    border-radius: 12px;
    border: 2px solid var(--bad);
    background: color-mix(in srgb, var(--bad) 12%, #fff);
    color: var(--ink);
    font-size: 14px;
    font-weight: 700;
  }
  .restart-actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 10px;
    margin-top: 4px;
  }
  .restart-actions .btn {
    min-height: 44px;
    padding: 10px 18px;
  }
  .confirm-btn {
    background: color-mix(in srgb, var(--bad) 10%, var(--card));
    border-color: color-mix(in srgb, var(--bad) 55%, var(--ink));
    color: var(--ink);
  }
  .confirm-btn:hover:not(:disabled) {
    background: color-mix(in srgb, var(--bad) 18%, var(--card));
  }
  @media (max-width: 480px) {
    .restart-sheet {
      padding: 18px 16px;
    }
    .restart-actions {
      flex-direction: column;
    }
    .restart-actions .btn {
      width: 100%;
      justify-content: center;
    }
  }
</style>
