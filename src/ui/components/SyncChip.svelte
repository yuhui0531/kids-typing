<!-- 云朵小标签显示家庭同步，并标明本次打开使用的离线资源。by AI.Coding -->
<script lang="ts">
  import { offlineStatus } from '../../pwa/register';
  import { app } from '../state.svelte';
  import Icon from './Icon.svelte';

  let { keycap = false }: { keycap?: boolean } = $props();
  const shellNotice = $derived(
    $offlineStatus.fallback
      ? '从离线包打开'
      : $offlineStatus.phase === 'waiting'
        ? '新版待更新'
        : $offlineStatus.phase === 'preparing'
          ? '准备离线包'
          : $offlineStatus.phase === 'failed' || $offlineStatus.phase === 'unverified'
            ? '离线包未就绪'
            : '',
  );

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

  // 同步完成时间只记录连接结果；待保存、待传与本机草稿始终可见。
  const pendingDetails = $derived.by(() => {
    const { packs, works, members, rejected, reconcile } = app.syncItems;
    return [
      app.recoveryPending && `${app.recoveryPending} 次成绩待保存`,
      app.pending && `${app.pending} 条练习待传`,
      packs && `${packs} 份卡包待传`,
      works && `${works} 份作品待传`,
      members && `${members} 份成员状态待传`,
      rejected && `${rejected} 份未确认作品存于本机草稿`,
      reconcile && `${reconcile} 位成员的进度待核对`,
    ]
      .filter(Boolean)
      .join('，');
  });
  const uploadCount = $derived(
    app.pending + app.syncItems.packs + app.syncItems.works + app.syncItems.members,
  );
  const view = $derived.by(() => {
    if (app.recoveryPending) return { cls: 'warn', text: `${app.recoveryPending} 次成绩待保存` };
    if (app.authRequired)
      return { cls: 'warn', text: app.authRequired === 'change' ? '改密后同步' : '登录后同步' };
    if (app.profile?.recoveryLocalOnly) return { cls: 'warn', text: '档案仅存本机 · 请家长核对' };
    if (!app.online)
      return { cls: 'off', text: uploadCount ? `离线 · ${uploadCount} 项待传` : '离线' };
    if (app.syncState === 'syncing')
      return { cls: 'busy', text: app.syncWaiting ? '仍在同步 · 点我重试' : '同步中' };
    if (app.syncState === 'error') return { cls: 'bad', text: '同步失败 · 点我重试' };
    if (app.syncItems.pinPacks) {
      const other = uploadCount - app.syncItems.pinPacks;
      return {
        cls: 'warn',
        text: `已连接 · ${app.syncItems.pinPacks} 份卡包待验证${other ? ` · ${other} 项待传` : ''}`,
      };
    }
    if (app.syncItems.pin)
      return { cls: 'warn', text: `已连接 · ${app.syncItems.pin} 份家庭内容待验证` };
    if (app.clockRejected) return { cls: 'warn', text: '设备时间超前 · 部分成绩仅存本机' };
    if (uploadCount) return { cls: 'warn', text: `${uploadCount} 项待上传` };
    if (app.syncItems.rejected)
      return { cls: 'warn', text: `${app.syncItems.rejected} 份作品留在本机草稿` };
    if (app.syncItems.reconcile) return { cls: 'warn', text: '进度待核对' };
    if (app.syncIncomplete) return { cls: 'warn', text: '下载待继续' };
    return app.lastSyncAt
      ? { cls: 'ok', text: `已同步 · ${ago(app.lastSyncAt)}` }
      : { cls: 'off', text: '等待同步' };
  });
  const tip = $derived.by(() => {
    const action = app.recoveryPending
      ? '请保留这个标签页，点一下重试保存'
      : app.authRequired
        ? view.text
        : !app.online
          ? '联网后自动上传'
          : app.syncState === 'error'
            ? app.syncError
            : app.syncItems.pin
              ? '请家长重新输入 PIN'
              : app.clockRejected
                ? '请检查设备的日期和时间'
                : '点一下马上同步';
    const draftLocation = app.syncItems.rejected
      ? '原作者可在对应玩法查看本机草稿，卡包草稿在家长区'
      : '';
    return [pendingDetails, draftLocation, action].filter(Boolean).join('。');
  });
</script>

<button
  class="sync {view.cls}"
  class:cap={keycap}
  title={shellNotice ? `${tip ?? view.text} · ${shellNotice}` : tip}
  aria-label="同步状态：{view.text}{pendingDetails ? ` · ${pendingDetails}` : ''}{shellNotice
    ? ` · ${shellNotice}`
    : ''}"
  onclick={() => app.retrySync()}
>
  <Icon name={view.cls === 'busy' ? 'sync' : view.cls === 'ok' ? 'check' : 'cloud'} size={16} />
  <span class="txt">
    {view.text}{#if shellNotice}<small>{shellNotice}</small>{/if}
  </span>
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
  .txt small {
    display: block;
    font-size: 0.88em;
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
