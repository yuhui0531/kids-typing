<script lang="ts">
  import type { Snippet } from 'svelte';
  import { focusControl } from '../../input/keyboard';
  import Icon from './Icon.svelte';

  let {
    title,
    subtitle,
    backLabel = '地图',
    onBack,
    busy = false,
    children,
  }: {
    title: string;
    subtitle?: string;
    backLabel?: string;
    onBack: () => void;
    busy?: boolean;
    children?: Snippet;
  } = $props();
</script>

<header class="ptop pagecol">
  <button class="cap btn small" onclick={onBack} disabled={busy}>
    <Icon name="back" size={18} />
    {backLabel}
  </button>
  <h1 class="h2" tabindex="-1" use:focusControl>{title}</h1>
  {#if subtitle}<span class="muted">{subtitle}</span>{/if}
  {#if children}<div class="header-actions">{@render children()}</div>{/if}
</header>

<style>
  h1:focus {
    outline: none;
  }
  .header-actions {
    margin-left: auto;
  }
</style>
