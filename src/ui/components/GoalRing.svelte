<!-- 每日目标进度环 -->
<script lang="ts">
  import { formatPracticeTime } from '../../engine/stats';
  let { minutes, goal, met }: { minutes: number; goal: number; met: boolean } = $props();
  const C = 2 * Math.PI * 21;
  const frac = $derived(met ? 1 : Math.min(1, minutes / goal));
</script>

<svg class="ring" viewBox="0 0 52 52" aria-label="今天练了 {formatPracticeTime(minutes)}">
  <circle cx="26" cy="26" r="21" fill="none" stroke="#E9E1D2" stroke-width="8" />
  <circle
    cx="26"
    cy="26"
    r="21"
    fill="none"
    stroke="var(--middle)"
    stroke-width="8"
    stroke-linecap="round"
    stroke-dasharray={C}
    stroke-dashoffset={C * (1 - frac)}
    transform="rotate(-90 26 26)"
  />
  <text
    x="26"
    y="31"
    text-anchor="middle"
    font-family="var(--f-num)"
    font-weight="800"
    font-size="15"
  >
    {met ? '✓' : minutes > 0 && minutes < 1 ? '<1分' : `${Math.floor(minutes)}分`}
  </text>
</svg>
