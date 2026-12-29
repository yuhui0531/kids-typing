<!-- 云朵小标签：同步状态一眼看到。点一下马上同步 -->
<script lang="ts">
  import { app } from '../state.svelte';
  import Icon from './Icon.svelte';

  let { keycap = false }: { keycap?: boolean } = $props();

  // "3 分钟前"跟着时间走
  let now = $state(Date.now());
  $effect(() => {
    const t = setInterval(() => (now = Date.now()), 30000);
    return () => clearInterval(t);
  });

  function ago(t: number) {
    const m = Math.floor((now - t) / 60000);
    if (m < 1) return '刚刚';
    if (m < 60) return `${m} 分钟前`;
    if (m < 1440) return `${Math.floor(m / 60)} 小时前`;
    return new Date(t).toLocaleDateString();
  }

  const view = $derived.by(() => {
    if (app.authRequired)
      return { cls: 'warn', text: app.authRequired === 'change' ? '改密后同步' : '登录后同步' };
    if (!app.online)
      return { cls: 'off', text: app.pending ? `离线 · ${app.pending} 条待传` : '离线' };
    if (app.syncState === 'syncing') return { cls: 'busy', text: '同步中' };
    if (app.syncState === 'error') return { cls: 'bad', text: '同步失败 · 点我重试' };
    if (app.clockRejected) return { cls: 'warn', text: '设备时间超前 · 部分成绩仅存本机' };
    if (app.pending) return { cls: 'warn', text: `${app.pending} 条待上传` };
    return { cls: 'ok', text: app.lastSyncAt ? `已同步 · ${ago(app.lastSyncAt)}` : '已同步' };
  });
  const tip = $derived(
    app.authRequired
      ? view.text
      : !app.online
        ? '没有网络，练习先存在这台设备上，联网后自动上传'
        : app.syncState === 'error'
          ? app.syncError
          : app.clockRejected
            ? '请检查设备的日期和时间。未上传的成绩已保存在本机'
            : '点一下马上同步',
  );
</script>

<button
  class="sync {view.cls}"
  class:cap={keycap}
  title={tip}
  aria-label="同步状态：{view.text}"
  onclick={() => app.retrySync()}
>
  <Icon name={view.cls === 'busy' ? 'sync' : view.cls === 'ok' ? 'check' : 'cloud'} size={16} />
  <span class="txt">{view.text}</span>
</button>

<style>
  .sync {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font: inherit;
    font-size: 14px;
    font-weight: 700;
    white-space: nowrap;
    cursor: pointer;
    background: var(--paper-2);
    color: var(--ink-soft);
  }
  .sync:not(.cap) {
    padding: 4px 12px;
    min-height: 40px;
    min-width: 40px;
    justify-content: center;
    border: 0;
    border-radius: 99px;
  }
  .sync.cap {
    flex-wrap: nowrap;
    justify-content: center;
    min-width: 0;
    padding: 0 5px;
    white-space: normal;
    text-wrap: balance;
    line-height: 1.25;
    font-size: clamp(12px, 1vw, 15px);
    color: var(--ink);
  }
  .sync.cap.ok {
    color: #116549;
  }
  .sync.cap :global(.icon) {
    flex: none;
  }
  .ok {
    background: color-mix(in srgb, var(--good) 16%, white);
    color: var(--good-ink);
  }
  .warn {
    background: color-mix(in srgb, var(--ring) 35%, white);
    color: var(--warn-ink);
  }
  .bad {
    background: color-mix(in srgb, var(--bad) 14%, white);
    color: var(--bad-ink);
  }
  .busy {
    background: color-mix(in srgb, var(--index) 15%, white);
    color: var(--action-blue);
  }
  .busy :global(.icon) {
    animation: spin 1s linear infinite;
  }
  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
  @media (max-width: 1240px) {
    .sync.cap:not(.busy) :global(.icon) {
      display: none;
    }
  }
  /* 异常状态保留文字说明，窄窗可换行。 */
  @media (max-width: 860px) {
    .sync:not(.cap):is(.ok, .busy) .txt {
      display: none;
    }
    .sync:not(.cap) {
      padding: 8px;
      white-space: normal;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .busy :global(.icon) {
      animation: none;
    }
  }
</style>
