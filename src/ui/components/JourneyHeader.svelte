<!-- 试衣间、选岛大厅共用的自适应页头，返回入口始终在首位。by AI.Coding -->
<script lang="ts">
  import type { Snippet } from 'svelte';

  let { children }: { children: Snippet } = $props();
</script>

<header>
  {@render children()}
</header>

<style>
  header {
    flex: none;
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--edge, clamp(8px, 1vw, 18px));
    width: min(100%, 1460px);
    min-width: 0;
  }
</style>
