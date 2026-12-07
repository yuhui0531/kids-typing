<!-- 家长区的家庭账户卡：同步状态、密码、恢复码、PIN、退出、注销 -->
<script lang="ts">
  import { app } from '../state.svelte';
  import { api, errorText } from '../../store/family';
  import { copyText } from '../clipboard';
  import Icon from './Icon.svelte';
  import SyncChip from './SyncChip.svelte';

  let msg = $state('');
  let busy = $state(false);
  const online = $derived(app.online);

  async function run(fn: () => Promise<void>) {
    if (busy) return;
    busy = true;
    msg = '';
    try {
      await fn();
    } catch (e) {
      if (!(await app.onApiError(e))) msg = errorText(e);
    } finally {
      busy = false;
    }
  }

  // ---- 账户 ----
  let recovery = $state('');
  let panel = $state<'' | 'pin' | 'delete'>('');
  let password = $state('');
  let newPin = $state('');
  let confirmName = $state('');

  const newRecovery = () =>
    run(async () => {
      recovery = (await api<{ recoveryCode: string }>('POST', '/api/recovery-code')).recoveryCode;
    });
  const resetPin = () =>
    run(async () => {
      if (!/^\d{4}$/.test(newPin)) return void (msg = 'PIN 是 4 位数字');
      const r = await api<{ pinUntil: number }>('PUT', '/api/pin', { pin: newPin, password });
      app.pinUntil = r.pinUntil;
      panel = '';
      password = newPin = '';
      msg = 'PIN 改好了';
    });
  const deleteFamily = () =>
    run(async () => {
      await api('DELETE', '/api/family', { confirmName, password });
      await app.wipeFamily();
    });
</script>

<section class="cap pcard2">
  <header>
    <span class="pbadge c-sea"><Icon name="cloud" /></span>
    <div class="ttl">家庭账户</div>
    <SyncChip />
  </header>
  <div class="ptip">
    {app.family!.name}（{app.family!.account}）· 每次练完自动上传，别的设备登录同一个账户就能看到。
    {#if app.syncState === 'error'}<br />{app.syncError}{/if}
  </div>
  {#if !online}<div class="ptip warn">没有网络，下面的操作要联网才能用</div>{/if}
  <div class="prow">
    <button class="cap btn small" disabled={busy} onclick={() => app.syncNow()}>
      <Icon name="sync" size={18} /> 立即同步
    </button>
    <button
      class="cap btn small"
      onclick={() =>
        (app.route = {
          name: 'account',
          mode: 'change',
          parentFrom:
            (app.route.name === 'parent' && app.route.from) || (app.profile ? 'map' : 'profiles'),
        })}
    >
      改密码
    </button>
    <button class="cap btn small" disabled={busy || !online} onclick={newRecovery}>
      换恢复码
    </button>
    <button class="cap btn small" onclick={() => (panel = panel === 'pin' ? '' : 'pin')}>
      重设 PIN
    </button>
    <button class="cap btn small" onclick={() => app.logout()}>退出登录</button>
  </div>
  {#if recovery}
    <div class="confirm2">
      新恢复码（旧的作废了），请抄下来：<b class="rc">{recovery}</b>
      <div class="prow">
        <button class="cap btn small" onclick={() => void copyText(recovery)}>复制</button>
        <button class="cap btn small" onclick={() => (recovery = '')}>记好了</button>
      </div>
    </div>
  {/if}
  {#if panel === 'pin'}
    <div class="confirm2">
      <input class="cap" type="password" placeholder="登录密码" bind:value={password} />
      <input
        class="cap"
        inputmode="numeric"
        maxlength="4"
        placeholder="新 PIN"
        bind:value={newPin}
      />
      <button class="cap btn small" disabled={busy} onclick={resetPin}>确定</button>
    </div>
  {:else if panel === 'delete'}
    <div class="confirm2">
      注销后这个家庭的全部数据都会删掉，不能恢复。请输入家庭名称和登录密码：
      <input class="cap" placeholder={app.family!.name} bind:value={confirmName} />
      <input class="cap" type="password" placeholder="登录密码" bind:value={password} />
      <div class="prow">
        <button class="cap btn small" onclick={() => (panel = '')}>取消</button>
        <button class="cap btn small danger" disabled={busy} onclick={deleteFamily}>
          永久注销
        </button>
      </div>
    </div>
  {:else}
    <div class="danger-zone">
      <button class="link" onclick={() => (panel = 'delete')}>
        <Icon name="trash" size={16} /> 注销家庭账户
      </button>
    </div>
  {/if}
  {#if msg}<div class="ptip">{msg}</div>{/if}
</section>

<style>
  .rc {
    font-family: ui-monospace, monospace;
    user-select: all;
    word-break: break-all;
  }
  input.cap {
    padding: 8px 10px;
    font-size: 16px;
  }
  .danger-zone {
    margin-top: auto;
    padding-top: 12px;
    border-top: 2px dashed color-mix(in srgb, var(--ink) 16%, transparent);
  }
</style>
