<!-- 离线资源状态和手动更新入口。by AI.Coding -->
<script lang="ts">
  import { checkOfflineUpdate, offlineStatus } from './register';

  let { showReady = true }: { showReady?: boolean } = $props();

  const labels = {
    idle: '',
    preparing: '正在准备离线资源…',
    ready: '离线包已就绪',
    waiting: '新版已下载。练完后关闭所有打字岛窗口，再打开即可更新。',
    unverified: '本页的离线资源尚未就绪，联网时可继续使用。',
    failed: '离线资源未准备好，联网时可继续使用。',
  };
  let checking = $state(false);
  let updateFailed = $state(false);
  /** 手动检查不刷新页面；等待中的版本由浏览器在安全时激活。 */
  async function check() {
    checking = true;
    updateFailed = false;
    try {
      await checkOfflineUpdate();
    } catch {
      updateFailed = true;
    } finally {
      checking = false;
    }
  }
</script>

{#if $offlineStatus.phase !== 'idle' && (showReady || $offlineStatus.phase !== 'ready' || $offlineStatus.fallback)}
  <div class="offline-status">
    <span role="status">
      {#if $offlineStatus.fallback}已从离线包打开。{/if}
      {updateFailed ? '暂时无法检查新版。' : labels[$offlineStatus.phase]}
    </span>
    <button type="button" disabled={checking} onclick={check}>
      {checking ? '检查中…' : '检查新版'}
    </button>
  </div>
{/if}

<style>
  .offline-status {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 4px 10px;
    font-size: 13px;
    color: var(--ink-soft);
  }
  button {
    border: 0;
    padding: 4px;
    color: var(--action-blue);
    background: none;
    text-decoration: underline;
  }
</style>
