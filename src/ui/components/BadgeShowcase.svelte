<!-- 「给朋友看」全屏展示徽章与背后的故事，隐藏个人账号和练习记录。by AI.Coding -->
<script lang="ts">
  import { SHOWCASE_LIMIT } from '../../engine/member-appearance';
  import { modalFocus } from '../modal';
  import type { ShowcaseItem } from '../showcase';
  import Icon from './Icon.svelte';
  import BadgeArt from './BadgeArt.svelte';

  let {
    open,
    selectedBadges,
    onClose,
  }: {
    open: boolean;
    selectedBadges: readonly ShowcaseItem[];
    onClose: () => void;
  } = $props();

  let stageEl = $state<HTMLDivElement>();
  let flippedId = $state<string | null>(null);
  let isFullscreen = $state(false);

  const visibleBadges = $derived(selectedBadges.slice(0, SHOWCASE_LIMIT));

  $effect(() => {
    if (open) flippedId = null;
  });

  $effect(() => {
    const stage = stageEl;
    if (!open || !stage || typeof document === 'undefined') return;
    // 关闭展示卡只退出它自己请求的全屏，保留打开之前的窗口状态。
    const onFsChange = () => {
      isFullscreen = document.fullscreenElement === stage;
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      if (document.fullscreenElement === stage && document.exitFullscreen) {
        void document.exitFullscreen().catch(() => {});
      }
      isFullscreen = false;
    };
  });

  async function toggleFullscreen() {
    if (typeof document === 'undefined' || !stageEl) return;
    try {
      if (document.fullscreenElement === stageEl) {
        await document.exitFullscreen?.();
        isFullscreen = false;
        return;
      }
      if (stageEl.requestFullscreen) {
        await stageEl.requestFullscreen();
        isFullscreen = true;
      }
    } catch {
      // 浏览器拒绝或不支持原生全屏时，保持当前干净的页内全屏展示层。
      isFullscreen = false;
    }
  }

  function toggleCard(id: string) {
    flippedId = flippedId === id ? null : id;
  }
</script>

{#if open && visibleBadges.length > 0}
  <dialog
    use:modalFocus
    aria-modal="true"
    aria-label="我的徽章展示卡"
    oncancel={(event) => {
      event.preventDefault();
      if (document.fullscreenElement !== stageEl) onClose();
    }}
  >
    <div bind:this={stageEl} class="showcase-overlay">
      <div class="popup-panel showcase-bar">
        <div class="showcase-brand">
          <span class="showcase-tag">小八打字岛 · 我的得意章</span>
          <p class="showcase-tip">点一枚徽章，看看我是怎么得到它的</p>
        </div>
        <div class="showcase-actions">
          <button
            type="button"
            class="cap btn small"
            aria-pressed={isFullscreen}
            onclick={() => void toggleFullscreen()}
          >
            <Icon name="expand" size={18} />
            {isFullscreen ? '退出全屏' : '全屏展示'}
          </button>
          <button data-modal-focus type="button" class="cap btn small primary" onclick={onClose}>
            <Icon name="close" size={18} />
            收起展示
          </button>
        </div>
      </div>

      <div class="showcase-cloth" data-count={visibleBadges.length}>
        {#each visibleBadges as item, idx (item.id)}
          {@const flipped = flippedId === item.id}
          {@const artSize = visibleBadges.length === 1 ? 124 : visibleBadges.length === 2 ? 96 : 84}
          <button
            type="button"
            class="cap showcase-pin"
            class:flipped
            style:--pin-delay="{idx * 0.06}s"
            aria-pressed={flipped}
            aria-label={flipped
              ? `${item.title}，点按返回正面`
              : `${item.title}，点按查看得到它的故事`}
            onclick={() => toggleCard(item.id)}
          >
            <span class="pin-rivet" aria-hidden="true"></span>
            {#if flipped}
              <div class="pin-back">
                <span class="pin-back-kicker">我是怎么得到它的</span>
                <h3 class="pin-title">{item.title}</h3>
                <p class="pin-story">{item.story}</p>
                <span class="pin-hint">再点一下翻回正面</span>
              </div>
            {:else}
              <div class="pin-front">
                <div class="pin-art" class:single={visibleBadges.length === 1}>
                  {#if !item.collectionInfo}
                    <BadgeArt id={item.id} size={artSize} />
                  {:else}
                    <span class="pin-emoji" aria-hidden="true">{item.icon}</span>
                  {/if}
                </div>
                <h3 class="pin-title">{item.title}</h3>
                {#if item.collectionInfo}
                  <span class="pill">{item.collectionInfo}</span>
                {/if}
                <span class="pin-hint">点我看故事</span>
              </div>
            {/if}
          </button>
        {/each}
      </div>
    </div>
  </dialog>
{/if}

<style>
  dialog {
    width: 100%;
    height: 100%;
    max-width: none;
    max-height: none;
    padding: 0;
    border: 0;
    color: var(--ink);
    background: var(--paper);
  }
  .showcase-overlay {
    position: fixed;
    inset: 0;
    z-index: 40;
    background: var(--paper);
    background-image: radial-gradient(
      color-mix(in srgb, var(--ink) 8%, transparent) 1.2px,
      transparent 1.4px
    );
    background-size: 24px 24px;
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 20px 24px 28px;
    gap: 20px;
    overflow-y: auto;
  }

  .showcase-bar {
    width: min(980px, 100%);
    max-block-size: none;
    padding: 14px 18px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 12px;
  }

  .showcase-brand {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .showcase-tag {
    font-family: var(--f-head);
    font-size: clamp(24px, 3.2vw, 32px);
    color: var(--ink);
  }

  .showcase-tip {
    margin: 0;
    font-size: 15px;
    color: var(--ink-soft);
  }

  .showcase-actions {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
  }

  /* 徽章随可用宽度排成一至三列。 */
  .showcase-cloth {
    width: min(980px, 100%);
    flex: 1;
    min-height: 360px;
    padding: clamp(20px, 4vw, 44px);
    border-radius: 28px;
    border: var(--bw) solid var(--ink);
    background:
      radial-gradient(
        circle at 50% 25%,
        color-mix(in srgb, #fff 55%, transparent),
        transparent 65%
      ),
      repeating-linear-gradient(
        -35deg,
        transparent 0 24px,
        color-mix(in srgb, #fff 20%, transparent) 24px 32px
      ),
      var(--paper-2);
    box-shadow: 0 8px 0 var(--ink);
    display: grid;
    place-items: center;
    align-content: center;
    justify-content: center;
    gap: clamp(16px, 3vw, 28px);
    grid-template-columns: repeat(3, minmax(0, 270px));
  }

  .showcase-cloth[data-count='1'] {
    grid-template-columns: minmax(0, 420px);
  }

  .showcase-cloth[data-count='2'] {
    grid-template-columns: repeat(2, minmax(0, 320px));
  }

  .showcase-pin {
    width: 100%;
    min-height: 278px;
    padding: 28px 20px 22px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
    background: var(--card);
    position: relative;
    animation: pin-in 0.32s cubic-bezier(0.2, 1.35, 0.4, 1) backwards;
    animation-delay: var(--pin-delay, 0s);
  }

  .pin-rivet {
    position: absolute;
    top: 12px;
    left: 50%;
    transform: translateX(-50%);
    width: 14px;
    height: 14px;
    border-radius: 50%;
    border: 2.5px solid var(--ink);
    background: var(--ring);
    box-shadow: 0 2px 0 color-mix(in srgb, var(--ink) 25%, transparent);
  }

  @keyframes pin-in {
    from {
      opacity: 0;
      transform: translateY(10px) scale(0.96);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .showcase-pin {
      animation: none;
    }
  }

  .showcase-cloth[data-count='1'] .showcase-pin {
    min-height: 340px;
    padding: 32px 28px;
  }

  .showcase-pin.flipped {
    background: #fff9e6;
  }

  .pin-front,
  .pin-back {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 12px;
    width: 100%;
  }

  .pin-art {
    width: 124px;
    height: 124px;
    border-radius: 50%;
    border: var(--bw) solid var(--ink);
    background: radial-gradient(circle at 35% 30%, #fffdf8, #ffe7a3);
    box-shadow: 0 5px 0 var(--ink);
    display: grid;
    place-items: center;
  }

  .pin-art.single {
    width: 164px;
    height: 164px;
  }

  .pin-emoji {
    font-size: 56px;
    line-height: 1;
  }

  .pin-art.single .pin-emoji {
    font-size: 76px;
  }

  .pin-title {
    margin: 0;
    font-family: var(--f-head);
    font-size: clamp(22px, 2.6vw, 28px);
    font-weight: 400;
    color: var(--ink);
  }

  .pin-back-kicker {
    display: inline-block;
    padding: 4px 12px;
    border-radius: 99px;
    background: var(--sea);
    border: 2px solid var(--ink);
    font-size: 13px;
    font-weight: 700;
    color: var(--ink);
  }

  .pin-story {
    margin: 4px 0;
    font-size: 18px;
    line-height: 1.6;
    font-weight: 600;
    color: var(--ink);
    text-wrap: balance;
  }

  .pin-hint {
    margin-top: 4px;
    font-size: 13px;
    font-weight: 700;
    color: var(--ink-soft);
  }

  @media (max-width: 780px) {
    .showcase-cloth {
      grid-template-columns: minmax(0, 1fr);
    }
    .showcase-overlay {
      padding: 14px 14px 24px;
    }
    .showcase-pin {
      min-height: 220px;
    }
  }
</style>
