<!-- 雨滴游戏的铜 / 银 / 金三枚奖牌：到第 3 / 6 / 10 关依次点亮 -->
<script lang="ts">
  import { MEDALS } from '../../content/games';

  let { level, size = 22 }: { level: number; size?: number } = $props();
  const NAME: Record<number, string> = { 3: '铜', 6: '银', 10: '金' };
  const FILL: Record<number, string> = { 3: '#d98a5b', 6: '#d7e0ea', 10: '#ffbe2e' };
</script>

<span
  class="medals"
  role="img"
  aria-label="奖牌 {MEDALS.filter((m) => level >= m.level).length} / 3"
>
  {#each MEDALS as m (m.level)}
    <span
      class="medal-dot"
      class:got={level >= m.level}
      title="{NAME[m.level]}牌：到第 {m.level} 关"
    >
      <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
        <path
          d="M8.5 3h7l-1.5 6h-4L8.5 3z"
          fill={m.level === 10 ? '#3a9bef' : '#ff7b6b'}
          stroke="#2a2838"
          stroke-width="2"
          stroke-linejoin="round"
        />
        <circle cx="12" cy="15" r="6.5" fill={FILL[m.level]} stroke="#2a2838" stroke-width="2" />
      </svg>
    </span>
  {/each}
</span>

<style>
  .medals {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    font-size: 0;
  }
  .medal-dot {
    display: inline-flex;
    opacity: 0.25;
    filter: grayscale(1);
  }
  .medal-dot.got {
    opacity: 1;
    filter: none;
  }
</style>
