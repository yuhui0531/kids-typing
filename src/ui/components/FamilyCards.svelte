<!-- 家长区的家庭账户卡：同步状态、密码、恢复码、PIN、退出、注销。by AI.Coding -->
<script lang="ts">
  import { app } from '../state.svelte';
  import { api, errorText } from '../../store/family';
  import { copyText } from '../clipboard';
  import ModalSheet from './ModalSheet.svelte';
  import { tick } from 'svelte';
  import PinField from './PinField.svelte';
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
  let copyButton = $state<HTMLButtonElement>();
  type Panel = '' | 'pin' | 'delete' | 'recovery';
  let panel = $state<Panel>('');
  /** 切换敏感表单时丢弃旧输入，防止登录密码在不同操作间复用。 */
  function switchPanel(next: Panel) {
    password = newPin = confirmName = msg = '';
    panel = next;
  }
  /** 复制失败时显示可操作的替代方法。 */
  async function copyRecovery() {
    msg = (await copyText(recovery)) ? '已复制恢复码' : '未能复制，请选中恢复码手动复制';
  }
  let password = $state('');
  let newPin = $state('');
  let confirmName = $state('');

  /** 二次确认后再换码，保留展示直到家长明确记好。 */
  const newRecovery = () =>
    run(async () => {
      recovery = (await api<{ recoveryCode: string }>('POST', '/api/recovery-code')).recoveryCode;
      await tick();
      copyButton?.focus();
    });
  /** 密码验证通过后沿用统一的 PIN 到期计时。 */
  const resetPin = () =>
    run(async () => {
      if (!/^\d{4}$/.test(newPin)) return void (msg = 'PIN 是 4 位数字');
      await app.verifyPin(newPin, password);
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
  <div class="prow account-actions">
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
    <button
      class="cap btn small"
      disabled={busy || !online || !!recovery}
      onclick={() => switchPanel('recovery')}
    >
      换恢复码
    </button>
    <button
      class="cap btn small"
      disabled={busy}
      onclick={() => switchPanel(panel === 'pin' ? '' : 'pin')}
    >
      重设 PIN
    </button>
    <button class="cap btn small" onclick={() => app.logout()}>退出登录</button>
  </div>
  {#if panel === 'recovery'}
    <ModalSheet
      open
      title={recovery ? '保存新恢复码' : '要更换恢复码吗？'}
      busy={busy || !!recovery}
      onClose={() => switchPanel('')}
    >
      {#if recovery}
        <p>旧码已失效。这是新码唯一一次显示，请抄下来并妥善保存。</p>
        <b class="rc">{recovery}</b>
        <div class="prow">
          <button class="cap btn small" bind:this={copyButton} onclick={copyRecovery}>复制</button>
          <button
            class="cap btn small primary"
            onclick={() => {
              recovery = '';
              switchPanel('');
            }}
          >
            记好了
          </button>
        </div>
      {:else}
        <p>换码后旧码立即失效。新码只显示一次，请准备好保存。</p>
        <div class="prow">
          <button
            data-modal-focus
            class="cap btn small"
            disabled={busy}
            onclick={() => switchPanel('')}
          >
            取消
          </button>
          <button class="cap btn small danger" disabled={busy || !online} onclick={newRecovery}>
            {busy ? '正在换码…' : '确认换码'}
          </button>
        </div>
      {/if}
      {#if msg}<div class="ptip" role="status">{msg}</div>{/if}
    </ModalSheet>
  {:else if panel === 'pin'}
    <form
      class="confirm2"
      onsubmit={(event) => {
        event.preventDefault();
        void resetPin();
      }}
    >
      <input
        class="cap"
        type="password"
        placeholder="登录密码"
        autocomplete="current-password"
        aria-label="登录密码"
        bind:value={password}
      />
      <PinField compact bind:value={newPin} disabled={busy} label="新 PIN" placeholder="新 PIN" />
      <div class="prow">
        <button class="cap btn small" type="button" disabled={busy} onclick={() => switchPanel('')}>
          取消
        </button>
        <button class="cap btn small primary" disabled={busy || !online}>确认重设</button>
      </div>
    </form>
  {:else if panel === 'delete'}
    <div class="confirm2">
      注销后这个家庭的全部数据都会删掉，不能恢复。请输入家庭名称和登录密码：
      <input class="cap" placeholder={app.family!.name} bind:value={confirmName} />
      <input class="cap" type="password" placeholder="登录密码" bind:value={password} />
      <div class="prow">
        <button class="cap btn small" disabled={busy} onclick={() => switchPanel('')}>取消</button>
        <button class="cap btn small danger" disabled={busy} onclick={deleteFamily}>
          永久注销
        </button>
      </div>
    </div>
  {:else}
    <div class="danger-zone">
      <button class="link" disabled={busy} onclick={() => switchPanel('delete')}>
        <Icon name="trash" size={16} /> 注销家庭账户
      </button>
    </div>
  {/if}
  {#if msg && panel !== 'recovery'}<div class="ptip" role="status">{msg}</div>{/if}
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

  .account-actions {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 112px), 1fr));
    gap: 16px 12px;
  }
  .account-actions .btn {
    justify-content: center;
    padding-inline: 8px;
  }
</style>
