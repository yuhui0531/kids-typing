<script lang="ts">
  import { avatarSvg } from '../art';

  let { name, size = 110 }: { name: string; size?: number } = $props();
</script>

<svg viewBox="0 0 110 110" style:width="{size}px" style:height="{size}px" aria-hidden="true">
  <!-- eslint-disable-next-line svelte/no-at-html-tags -- 内置常量 SVG -->
  {@html avatarSvg(name)}
</svg>
