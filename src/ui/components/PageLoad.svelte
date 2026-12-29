<!-- 分片加载过慢或首次缓存尚未完成时，保留通往已加载页面的退路。by AI.Coding -->
<script lang="ts">
  import { onMount } from 'svelte';
  import { app } from '../state.svelte';

  let { failed = false, backToProfiles = false }: { failed?: boolean; backToProfiles?: boolean } =
    $props();
  let slow = $state(false);
  onMount(() => {
    const timer = setTimeout(() => (slow = true), 300);
    return () => clearTimeout(timer);
  });
</script>

{#if failed || slow}
  <div class="veil on" role={failed ? 'alert' : 'status'}>
    <div class="cap sheet">
      <p>
        {failed
          ? app.online
            ? '这一页没加载出来，请刷新后重试。'
            : '离线时打不开这一页，联网后再试试。'
          : '正在打开这一页…'}
      </p>
      {#if app.profile && !backToProfiles}
        <button type="button" class="cap btn primary" onclick={() => (app.route = { name: 'map' })}>
          回地图
        </button>
      {:else}
        <button
          type="button"
          class="cap btn primary"
          onclick={() => (app.route = { name: 'profiles' })}
        >
          返回选人
        </button>
      {/if}
      {#if failed && app.online}
        <button type="button" class="cap btn" onclick={() => location.reload()}>刷新应用</button>
      {/if}
    </div>
  </div>
{/if}
