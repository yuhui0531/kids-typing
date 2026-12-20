<!-- 离线可打印徽章明信片：只印小八头像、已选的 1–3 枚徽章与故事，绝不含姓名/账号/家庭标识/精确日期。 -->
<script lang="ts">
  import { SHOWCASE_LIMIT } from '../../engine/member-appearance';
  import type { ShowcaseItem } from '../showcase';
  import Icon from './Icon.svelte';
  import IslandBadgeArt from './IslandBadgeArt.svelte';
  import Mascot from './Mascot.svelte';
  import ModalSheet from './ModalSheet.svelte';

  let {
    open,
    selectedBadges,
    onClose,
    onPrintStateChange,
  }: {
    open: boolean;
    selectedBadges: readonly ShowcaseItem[];
    onClose: () => void;
    onPrintStateChange?: (printing: boolean) => void;
  } = $props();

  const visibleBadges = $derived(selectedBadges.slice(0, SHOWCASE_LIMIT));

  $effect(() => {
    if (!open || typeof window === 'undefined') return;
    const handleAfterPrint = () => onPrintStateChange?.(false);
    window.addEventListener('afterprint', handleAfterPrint);
    return () => {
      window.removeEventListener('afterprint', handleAfterPrint);
      onPrintStateChange?.(false);
    };
  });

  function printPostcard() {
    if (typeof window === 'undefined') return;
    onPrintStateChange?.(true);
    try {
      window.print?.();
    } finally {
      setTimeout(() => onPrintStateChange?.(false), 300);
    }
  }
</script>

<ModalSheet
  {open}
  title="徽章明信片"
  subtitle="离线预览后可以直接打印带走"
  titleId="badge-postcard-title"
  {onClose}
>
  <div class="postcard-print-root">
    <article class="postcard-sheet" aria-label="小八打字岛徽章明信片">
      <header class="postcard-head">
        <div class="postcard-mascot">
          <Mascot size={78} portrait animated={false} />
        </div>
        <div class="postcard-heading">
          <h4>小八打字岛 · 徽章明信片</h4>
          <p>每一枚印记，都是认真留下的脚步</p>
        </div>
        <div class="postcard-stamp" aria-hidden="true">海岛纪念</div>
      </header>

      <div class="postcard-list" data-count={visibleBadges.length}>
        {#each visibleBadges as item (item.id)}
          <div class="postcard-item">
            <div class="postcard-art">
              {#if item.isIslandBadge}
                <IslandBadgeArt id={item.id} size={56} />
              {:else}
                <span class="postcard-emoji" aria-hidden="true">{item.icon}</span>
              {/if}
            </div>
            <div class="postcard-body">
              <div class="postcard-title-row">
                <b>{item.title}</b>
                {#if item.collectionInfo}
                  <span class="postcard-tag">{item.collectionInfo}</span>
                {/if}
              </div>
              <p class="postcard-story">{item.story}</p>
            </div>
          </div>
        {/each}
      </div>
    </article>

    <p class="ptip postcard-privacy no-print">
      明信片只包含小八头像、选中的徽章和故事，不会印出真实姓名、账号、家庭信息或具体日期。
    </p>

    <div class="postcard-actions no-print">
      <button type="button" class="cap btn small" onclick={onClose}>关闭</button>
      <button type="button" class="cap btn small primary" onclick={printPostcard}>
        <Icon name="download" size={18} />
        打印明信片
      </button>
    </div>
  </div>
</ModalSheet>

<style>
  .postcard-print-root {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }

  .postcard-sheet {
    background: var(--paper);
    border: var(--bw) solid var(--ink);
    border-radius: 18px;
    padding: 18px 20px;
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  .postcard-head {
    display: flex;
    align-items: center;
    gap: 14px;
    padding-bottom: 12px;
    border-bottom: 2px dashed color-mix(in srgb, var(--ink) 22%, transparent);
  }

  .postcard-mascot {
    width: 78px;
    height: 78px;
    border-radius: 16px;
    border: 2.5px solid var(--ink);
    background: var(--sea);
    display: grid;
    place-items: center;
    flex: none;
  }

  .postcard-heading {
    flex: 1;
    min-width: 0;
  }

  .postcard-heading h4 {
    margin: 0;
    font-family: var(--f-head);
    font-size: 22px;
    font-weight: 400;
    color: var(--ink);
  }

  .postcard-heading p {
    margin: 4px 0 0;
    font-size: 14px;
    color: var(--ink-soft);
  }

  .postcard-stamp {
    flex: none;
    padding: 8px 10px;
    border: 2px dashed var(--pinky);
    border-radius: 10px;
    color: var(--pinky);
    font-family: var(--f-head);
    font-size: 14px;
    transform: rotate(6deg);
  }

  .postcard-list {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .postcard-item {
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 12px 14px;
    border-radius: 14px;
    border: 2px solid color-mix(in srgb, var(--ink) 75%, transparent);
    background: var(--card);
  }

  .postcard-art {
    width: 68px;
    height: 68px;
    border-radius: 50%;
    border: 2.5px solid var(--ink);
    background: #fff4cf;
    display: grid;
    place-items: center;
    flex: none;
  }

  .postcard-emoji {
    font-size: 32px;
    line-height: 1;
  }

  .postcard-body {
    flex: 1;
    min-width: 0;
  }

  .postcard-title-row {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }

  .postcard-title-row b {
    font-size: 17px;
    color: var(--ink);
  }

  .postcard-tag {
    padding: 2px 8px;
    border-radius: 99px;
    background: var(--paper-2);
    font-size: 12px;
    font-weight: 700;
    color: var(--ink-soft);
  }

  .postcard-story {
    margin: 4px 0 0;
    font-size: 14px;
    line-height: 1.5;
    color: var(--ink-soft);
  }

  .postcard-privacy {
    margin: 0;
    font-size: 13px;
  }

  .postcard-actions {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 10px;
    flex-wrap: wrap;
  }

  @media (max-width: 480px) {
    .postcard-stamp {
      display: none;
    }
    .postcard-item {
      align-items: flex-start;
    }
  }

  @media print {
    :global(body:has(.postcard-print-root)) {
      overflow: visible !important;
      background: #fff !important;
      background-image: none !important;
    }
    :global(body:has(.postcard-print-root) .screen) {
      position: static !important;
      inset: auto !important;
      padding: 0 !important;
      overflow: visible !important;
      height: auto !important;
    }
    :global(body:has(.postcard-print-root) .screen:not(:has(.postcard-print-root))),
    :global(body:has(.postcard-print-root) .screen > header.ptop),
    :global(body:has(.postcard-print-root) .screen > .pagecol),
    :global(body:has(.postcard-print-root) .modal-head),
    :global(body:has(.postcard-print-root) .no-print) {
      display: none !important;
    }
    :global(body:has(.postcard-print-root) .veil) {
      position: static !important;
      background: transparent !important;
      backdrop-filter: none !important;
      display: block !important;
    }
    :global(body:has(.postcard-print-root) .modal-sheet) {
      width: 100% !important;
      max-height: none !important;
      border: none !important;
      box-shadow: none !important;
      padding: 0 !important;
    }
    .postcard-sheet {
      border-width: 2.5px;
      box-shadow: none;
      background: #fffdf8 !important;
      page-break-inside: avoid;
    }
  }
</style>
