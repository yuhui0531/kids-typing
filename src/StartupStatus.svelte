<!-- 启动提示不依赖家庭库、课程和装扮资源，主程序分片加载失败时仍可使用。 -->
<script lang="ts">
  import { onMount } from 'svelte';

  let { failed = false }: { failed?: boolean } = $props();
  let slow = $state(false);
  onMount(() => {
    if (failed) return;
    const timer = setTimeout(() => (slow = true), 250);
    return () => clearTimeout(timer);
  });
</script>

{#if failed || slow}
  <section class="screen on startup" role={failed ? 'alert' : 'status'}>
    <img src="{import.meta.env.BASE_URL}icon.svg" width="112" height="104" alt="" />
    <h1>{failed ? '打字岛没能打开' : '正在打开打字岛…'}</h1>
    {#if failed}
      <p>请检查网络连接，联网后再试一次。</p>
      <button type="button" class="cap btn primary" onclick={() => location.reload()}>
        重新加载
      </button>
    {/if}
  </section>
{/if}

<style>
  .startup {
    align-items: center;
    justify-content: safe center;
    overflow-y: auto;
    gap: 12px;
    text-align: center;
  }
  h1 {
    font: 36px var(--f-head);
  }
  p {
    color: var(--ink-soft);
  }
  button {
    margin-top: 12px;
  }
</style>
