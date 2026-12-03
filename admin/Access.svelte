<script lang="ts">
  // 首次登录与账户设置共用改密表单。by AI.Coding
  import { api, message } from './common';
  import type { Admin } from './types';
  let {
    mode,
    user,
    onlogin,
    onlogout,
    onchange,
  }: {
    mode: 'login' | 'forced' | 'account';
    user: string;
    onlogin: (a: Admin) => void;
    onlogout: () => void;
    onchange: () => void;
  } = $props();
  let account = $state(''),
    old = $state(''),
    next = $state(''),
    confirm = $state(''),
    error = $state(''),
    busy = $state(false);
  /** 服务端轮换 Cookie 后再进入后台。 */
  async function submit(e: SubmitEvent) {
    e.preventDefault();
    if (busy) return;
    error = '';
    if (mode !== 'login' && next !== confirm) {
      error = '两次输入的新密码不一致';
      return;
    }
    busy = true;
    try {
      if (mode === 'login') {
        const a = await api<Admin>('login', {
          method: 'POST',
          body: { user: account, password: old },
        });
        old = '';
        onlogin(a);
      } else {
        await api('password', { method: 'POST', body: { old, new: next } });
        old = '';
        next = '';
        confirm = '';
        onchange();
      }
    } catch (e) {
      error = message(e);
    } finally {
      busy = false;
    }
  }
  async function logout() {
    if (busy) return;
    busy = true;
    error = '';
    try {
      await api('logout', { method: 'POST' });
      onlogout();
    } catch (e) {
      error = message(e);
    } finally {
      busy = false;
    }
  }
</script>

{#if mode === 'login'}<h1>管理员登录</h1>
{:else if mode === 'forced'}<h1>首次登录，请修改密码</h1>
{:else}<h2>修改密码</h2>{/if}
{#if mode !== 'login'}<p class="muted">当前账号 · {user}</p>{/if}
<form class="stack" onsubmit={submit}>
  {#if mode === 'login'}<label>
      管理员账号<input bind:value={account} autocomplete="username" required />
    </label>{/if}
  <label>
    {mode === 'login' ? '密码' : '当前密码'}<input
      bind:value={old}
      type="password"
      required
      autocomplete="current-password"
    />
  </label>
  {#if mode !== 'login'}
    <label>
      新密码<input
        type="password"
        bind:value={next}
        minlength="10"
        maxlength="128"
        required
        autocomplete="new-password"
        placeholder="至少 10 位"
      />
    </label>
    <label>
      确认新密码<input type="password" bind:value={confirm} required autocomplete="new-password" />
    </label>
  {/if}
  {#if error}<p role="alert">{error}</p>{/if}
  <button class="primary" disabled={busy}>{mode === 'login' ? '登录' : '保存新密码'}</button>
</form>
{#if mode !== 'login'}
  <div class="session-actions">
    <button type="button" onclick={logout} disabled={busy}>退出登录</button>
  </div>
{/if}
