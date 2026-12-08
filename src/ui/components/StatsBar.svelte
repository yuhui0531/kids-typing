<!-- 练习页顶栏：返回、标题、进度、准确率、用时、音效和全屏开关 -->
<script lang="ts">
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
  const toggleFs = () =>
    document.fullscreenElement
      ? document.exitFullscreen()
      : document.documentElement.requestFullscreen?.().catch(() => {});
</script>

<div class="pbar pagecol" class:scored={score !== undefined}>
  <div class="bar-controls">
    <div class="back-control">
      <button
        type="button"
        class="cap btn small"
        onclick={onBack}
        aria-describedby={progress > 0 && progress < 1 ? 'restart-note' : undefined}
      >
        ← 地图
      </button>
      {#if progress > 0 && progress < 1}<small id="restart-note">再进会从头开始</small>{/if}
    </div>
    {#if onPause}
      <button
        type="button"
        class="cap btn small bar-action pause-action"
        disabled={pauseDisabled}
        aria-label="暂停"
        onclick={onPause}
      >
        <Icon name="pause" size={16} />
        <span>暂停</span>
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
  <div class="title">{title}</div>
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
  <div class="acc">
    <span class="stat-label">准确率</span>
    {accuracy === null ? '—' : `${Math.round(accuracy * 100)}%`}
  </div>
  <div class="acc timer"><Icon name="clock" size={16} /><span>{mmss}</span></div>
  <button
    class="cap tog"
    class:off={!sound}
    title="按键声音"
    aria-pressed={sound}
    onclick={(e) => {
      onSound();
      if (e.detail) focusPractice();
    }}
  >
    <Icon name={sound ? 'volume' : 'volumeOff'} size={18} />
  </button>
  <button
    class="cap tog"
    title="全屏"
    onclick={(e) => {
      void toggleFs();
      if (e.detail) focusPractice();
    }}
  >
    <Icon name="expand" size={18} />
  </button>
</div>

<style>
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
    align-items: flex-start;
    gap: 8px;
    flex: none;
  }
  .bar-action {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    min-height: 40px;
    white-space: nowrap;
  }
  @media (max-width: 700px) {
    .stat-label,
    .desktop-restart {
      display: none;
    }
    .bar-controls {
      gap: 6px;
    }
    .pause-action {
      padding: 6px 10px;
      font-size: 14px;
    }
    :global(#practice) .scored .progress {
      grid-row: 3;
      grid-column: 1 / -1;
    }
    .live-score {
      grid-column: 2;
    }
  }

  .back-control {
    display: grid;
    justify-items: center;
    gap: 4px;
  }
  small {
    font-size: 12px;
    color: var(--ink-soft);
  }
</style>
