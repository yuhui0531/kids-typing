<!-- 练习页顶栏：返回、标题、进度、准确率、用时、音效和全屏开关 -->
<script lang="ts">
  let {
    title,
    progress,
    accuracy,
    seconds,
    sound,
    onBack,
    onSound,
  }: {
    title: string;
    progress: number;
    accuracy: number | null;
    seconds: number;
    sound: boolean;
    onBack: () => void;
    onSound: () => void;
  } = $props();

  const mmss = $derived(`${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`);
  const toggleFs = () =>
    document.fullscreenElement
      ? document.exitFullscreen()
      : document.documentElement.requestFullscreen?.().catch(() => {});
</script>

<div class="pbar">
  <div class="back-control">
    <button
      class="cap btn small"
      onclick={onBack}
      aria-describedby={progress > 0 && progress < 1 ? 'restart-note' : undefined}
    >
      ← 地图
    </button>
    {#if progress > 0 && progress < 1}<small id="restart-note">再进会从头开始</small>{/if}
  </div>
  <div class="title">{title}</div>
  <div class="progress"><i style:transform="scaleX({progress})"></i></div>
  <div class="acc">{accuracy === null ? '—' : `${Math.round(accuracy * 100)}%`}</div>
  <div class="acc timer">⏱{mmss}</div>
  <button class="cap tog" class:off={!sound} title="按键声音" onclick={onSound}>
    {sound ? '🔊' : '🔈'}
  </button>
  <button class="cap tog" title="全屏" onclick={toggleFs}>⛶</button>
</div>

<style>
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
