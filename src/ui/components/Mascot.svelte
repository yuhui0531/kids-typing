<!-- 小八：cheer 变化时跳一下 -->
<script lang="ts">
  import { mascotSvg } from '../art';

  let { cheer = 0, size = 120 }: { cheer?: number; size?: number } = $props();
</script>

{#key cheer}
  <svg
    class="mascot"
    class:cheer={cheer > 0}
    viewBox="0 0 120 120"
    style:width="{size}px"
    style:height="{size}px"
    aria-hidden="true"
  >
    <!-- eslint-disable-next-line svelte/no-at-html-tags -- 内置常量 SVG -->
    {@html mascotSvg}
  </svg>
{/key}
