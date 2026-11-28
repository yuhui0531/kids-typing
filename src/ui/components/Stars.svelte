<!-- 结算星星：依次弹出 -->
<script lang="ts">
  import { STAR_PATH } from '../art';

  let { n, size = 96 }: { n: number; size?: number } = $props();
</script>

<div class="stars" aria-label="{n} 颗星">
  {#each [0, 1, 2] as i (i)}
    <svg
      viewBox="0 0 96 96"
      class="s"
      class:got={i < n}
      style:width="{size}px"
      style:height="{size}px"
      style:animation-delay="{0.25 + i * 0.35}s"
    >
      <!-- eslint-disable-next-line svelte/no-at-html-tags -- 内置常量 SVG -->
      {@html STAR_PATH}
    </svg>
  {/each}
</div>
