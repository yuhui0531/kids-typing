<!-- 练习页顶栏：返回、标题、进度、准确率、用时、音效和全屏开关。by AI.Coding -->
<script lang="ts">
  import { accuracyPercent } from '../../engine/scoring';
  import { plainShortcut } from '../../input/keyboard';
  import Icon from './Icon.svelte';
  import Mascot from './Mascot.svelte';

  let {
    title,
    progress,
    score,
    shadow,
    animated = true,
    accuracy,
    seconds,
    sound,
    onBack,
    onPause,
    onRestart,
    pauseDisabled = false,
    restartDisabled = false,
    onSound,
    focusPractice,
  }: {
    title: string;
    progress: number;
    score?: number;
    shadow?: number;
    animated?: boolean;
    accuracy: number | null;
    seconds: number;
    sound: boolean;
    onBack: () => void;
    onPause?: () => void;
    onRestart?: () => void;
    pauseDisabled?: boolean;
    restartDisabled?: boolean;
    onSound: () => void;
    focusPractice: () => void;
  } = $props();

  const mmss = $derived(`${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`);
  const backHint = $derived(
    progress > 0 && progress < 1 ? '回地图后，下次会从头开始' : '返回课程地图',
  );
  let tools: HTMLDivElement;
  let moreButton: HTMLButtonElement;
  let expanded = $state(false);
  const toolsId = $props.id();

  /** 切换工具后鼠标和收纳栏都回到题面，桌面键盘导航可继续按 Tab。 */
  function afterTool(event: MouseEvent) {
    if (expanded || event.detail) focusPractice();
    expanded = false;
  }

  /** 点击别处、移出工具栏或恢复打字时收起菜单。 */
  function closeOutside(event: Event) {
    if (expanded && event.target instanceof Node && !tools?.contains(event.target))
      expanded = false;
  }

  /** 展开时只关闭这一层，避免同一次 Esc 又暂停课程。 */
  function closeOnEscape(event: KeyboardEvent) {
    if (!expanded || event.key !== 'Escape' || !plainShortcut(event)) return;
    // 展开后切回宽屏，工具按钮已直接可见，不再拦截课程的暂停键。
    if (!moreButton.offsetWidth) {
      expanded = false;
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    expanded = false;
    moreButton.focus({ preventScroll: true });
  }

  const toggleFs = () =>
    document.fullscreenElement
      ? document.exitFullscreen()
      : document.documentElement.requestFullscreen?.().catch(() => {});
</script>

<svelte:window
  onkeydowncapture={closeOnEscape}
  onpointerdown={closeOutside}
  onfocusin={closeOutside}
/>

<div class="pbar pagecol">
  <div class="bar-controls">
    <div class="back-control">
      <button type="button" class="cap btn small" onclick={onBack} aria-describedby="restart-note">
        ← 地图
      </button>
      <small class="tool-hint" id="restart-note" role="tooltip">{backHint}</small>
    </div>
    {#if onPause}
      <button
        type="button"
        class="cap btn small bar-action pause-action"
        disabled={pauseDisabled}
        aria-label="暂停"
        aria-keyshortcuts="Escape"
        onclick={onPause}
      >
        <Icon name="pause" size={16} />
        <span>暂停</span>
        <small class="tool-hint" aria-hidden="true">按 Esc 暂停</small>
      </button>
    {/if}
    {#if onRestart}
      <button
        type="button"
        class="cap btn small bar-action desktop-restart"
        disabled={restartDisabled}
        onclick={onRestart}
      >
        <Icon name="restart" size={16} />
        <span>这局重来</span>
      </button>
    {/if}
  </div>
  <div class="title" {title}>{title}</div>
  <div class="metrics">
    <div
      class="progress"
      class:race={shadow !== undefined}
      class:animated
      role="progressbar"
      aria-label="练习进度"
      aria-valuenow={Math.round(progress * 100)}
      aria-valuetext={shadow === undefined
        ? undefined
        : `我 ${Math.round(progress * 100)}%，影子小八 ${Math.round(shadow * 100)}%`}
    >
      <i style:transform="scaleX({progress})"></i>
      {#if shadow !== undefined}
        <span class="runner ghost" style:transform="translateX({shadow * 100}%)" title="影子小八">
          <Mascot size={18} animated={false} dressed={false} />
        </span>
        <span class="runner" style:transform="translateX({progress * 100}%)" title="我的小八">
          <Mascot size={18} animated={false} dressed={false} />
        </span>
      {/if}
    </div>
    {#if score !== undefined}
      <div class="acc live-score"><span>分数</span> {score}</div>
    {/if}
    <div class="acc accuracy">
      <span class="stat-label">准确率</span>
      {accuracy === null ? '—' : `${accuracyPercent(accuracy)}%`}
    </div>
    <div class="acc timer"><Icon name="clock" size={16} /><span>{mmss}</span></div>
  </div>
  <div class="tools" bind:this={tools}>
    <button
      type="button"
      class="cap btn small more"
      bind:this={moreButton}
      aria-expanded={expanded}
      aria-controls={toolsId}
      onclick={() => (expanded = !expanded)}
    >
      更多
    </button>
    <div class="tool-actions" class:expanded id={toolsId}>
      <button
        class="cap tog"
        class:off={!sound}
        aria-label="按键声音"
        aria-pressed={sound}
        onclick={(e) => {
          onSound();
          afterTool(e);
        }}
      >
        <Icon name={sound ? 'volume' : 'volumeOff'} size={18} />
        <small class="tool-hint" aria-hidden="true">{sound ? '关闭按键声' : '打开按键声'}</small>
      </button>
      <button
        class="cap tog"
        aria-label="全屏"
        onclick={(e) => {
          void toggleFs();
          afterTool(e);
        }}
      >
        <Icon name="expand" size={18} />
        <small class="tool-hint" aria-hidden="true">切换全屏</small>
      </button>
    </div>
  </div>
</div>

<style>
  /* 课程名不换行，数字预留固定宽，避免首键或计时更新推动整页。 */
  .pbar {
    flex: none;
    position: relative;
    z-index: 7;
    gap: 12px;
  }
  .pbar .title {
    min-width: 0;
    font: 700 20px/1.4 var(--f-body);
    text-overflow: ellipsis;
    white-space: nowrap;
    overflow: hidden;
  }
  .metrics {
    flex: 1 0 auto;
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .metrics .progress {
    min-width: 110px;
  }
  .metrics .acc {
    flex: none;
    min-width: 0;
    font: 700 18px/1.4 var(--f-body);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .live-score {
    width: 94px;
  }
  .accuracy {
    width: 110px;
  }
  .timer {
    width: 84px;
  }
  .tools,
  .bar-action,
  .tog,
  .back-control {
    position: relative;
    flex: none;
  }
  .more {
    display: none;
  }
  .tool-actions {
    display: flex;
    gap: 10px;
  }
  .tog.off {
    opacity: 1;
    color: var(--ink-soft);
    background: var(--paper);
  }
  .tool-hint {
    position: absolute;
    inset: calc(100% + 10px) auto auto 0;
    padding: 5px 9px;
    border-radius: 8px;
    background: var(--ink);
    color: #fff;
    font: 500 14px/1.4 var(--f-body);
    white-space: nowrap;
    pointer-events: none;
    opacity: 0;
  }
  .tog .tool-hint {
    left: auto;
    right: 0;
  }
  .back-control:has(button:is(:hover, :focus-visible)) .tool-hint,
  button:is(:hover, :focus-visible) .tool-hint {
    opacity: 1;
  }
  .progress.race {
    position: relative;
    min-height: 26px;
  }
  .runner {
    position: absolute;
    inset: 0 18px 0 0;
    display: flex;
    align-items: center;
    pointer-events: none;
  }
  .runner.ghost {
    opacity: 0.48;
  }
  .animated .runner {
    transition: transform 200ms linear;
  }
  .progress:not(.animated) i {
    transition: none;
  }
  .live-score {
    color: var(--ink);
    white-space: nowrap;
  }
  .live-score span {
    font: 700 14px var(--f-body);
  }
  .stat-label {
    font: 700 14px var(--f-body);
  }
  .timer {
    display: inline-flex;
    align-items: center;
    justify-content: flex-end;
    gap: 4px;
    white-space: nowrap;
  }
  .bar-controls {
    display: flex;
    align-items: center;
    gap: 8px;
    flex: none;
    white-space: nowrap;
  }
  .bar-action {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    min-height: 40px;
    white-space: nowrap;
  }
  /* 窄窗口把进度与数值分到第二行，重来仍可从暂停进入。 */
  @media (max-width: 1080px) {
    .pbar {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
      gap: 9px 12px;
    }
    .metrics {
      grid-area: 2 / 1 / auto / -1;
      min-width: 0;
    }
    .desktop-restart,
    .tool-actions {
      display: none;
    }
    .more {
      display: inline-flex;
    }
    .tool-actions.expanded {
      display: flex;
      position: absolute;
      right: 0;
      top: calc(100% + 9px);
      padding: 10px;
      background: var(--card);
      border: 2px solid var(--ink);
      border-radius: 16px;
      box-shadow: 0 3px var(--ink);
    }
  }
  @media (max-width: 550px), (max-height: 520px) {
    .bar-controls,
    .pbar,
    .metrics {
      gap: 6px;
    }
    .bar-controls .btn,
    .more {
      padding: 5px 8px;
      min-height: 34px;
      font-size: 14px;
    }
    .pbar .title {
      font-size: 16px;
    }
    .metrics .acc {
      font-size: 15px;
    }
    .metrics .progress {
      min-width: 36px;
      height: 14px;
    }
    .accuracy {
      width: 60px;
    }
    .live-score {
      width: 82px;
    }
    .timer {
      width: 70px;
    }
    .stat-label {
      position: absolute;
      clip-path: inset(50%);
    }
  }
</style>
