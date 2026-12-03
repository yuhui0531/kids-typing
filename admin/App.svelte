<script lang="ts">
  // 管理员会话决定可访问的页面。by AI.Coding
  import { onMount } from 'svelte';
  import { advanceSession, api, href, message, returnToList, route, titles } from './common';
  import type { Admin } from './types';
  import { clearFamilyActions, clearReset, familyActions } from './familyActions.svelte';
  import Access from './Access.svelte';
  import Dashboard from './Dashboard.svelte';
  import Directory from './Directory.svelte';
  import Family from './Family.svelte';
  import Details from './Details.svelte';
  import Icon from './Icon.svelte';
  import './style.css';

  let admin = $state<Admin | null>(null),
    loading = $state(true),
    error = $state('');
  let loginNotice = $state('');
  let hash = $state(location.hash);
  const current = $derived(route(hash));
  const section = $derived(current.path.split('/')[0] || 'dashboard');
  const nav = $derived(section === 'drill' ? 'dashboard' : section);
  /** 恢复 Cookie 对应的会话，服务不可用时允许重试。 */
  async function restore() {
    loading = true;
    error = '';
    try {
      admin = await api<Admin>('me');
    } catch (e) {
      if (message(e) !== '请重新登录') error = message(e);
    } finally {
      loading = false;
    }
  }
  function logout() {
    advanceSession();
    clearFamilyActions();
    loginNotice = '';
    admin = null;
    error = '';
  }
  function expired(e: Event) {
    if (!admin) return;
    advanceSession();
    clearReset();
    familyActions.notice = '';
    loginNotice = (e as CustomEvent<{ write: boolean }>).detail?.write
      ? '登录已过期，本次操作未执行。请重新登录后再次确认。'
      : '登录已过期，请重新登录以继续查看当前页面。';
    admin = null;
    error = '';
  }
  function loggedIn(user: Admin) {
    advanceSession();
    if (familyActions.draft?.adminId !== user.id) familyActions.draft = null;
    loginNotice = '';
    admin = user;
  }
  function mustChange() {
    clearFamilyActions();
    if (admin) admin = { ...admin, mustChangePassword: true };
  }
  onMount(() => {
    window.addEventListener('admin-expired', expired);
    window.addEventListener('admin-password', mustChange);
    window.addEventListener('pagehide', clearFamilyActions);
    void restore();
    return () => {
      window.removeEventListener('admin-expired', expired);
      window.removeEventListener('admin-password', mustChange);
      window.removeEventListener('pagehide', clearFamilyActions);
    };
  });
  $effect(() => {
    const reset = familyActions.reset;
    if (!reset || reset.error) return;
    const protect = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', protect);
    return () => window.removeEventListener('beforeunload', protect);
  });
  function changed() {
    // 先同步当前地址，避免改密后 hashchange 再次挂载概览并清空刚输入的筛选。
    location.hash = href('dashboard');
    hash = location.hash;
    if (admin) admin = { ...admin, mustChangePassword: false };
  }
</script>

<svelte:window
  onhashchange={(event) => {
    returnToList(new URL(event.oldURL).hash, location.hash);
    hash = location.hash;
    window.scrollTo(0, 0);
  }}
/>
{#snippet brand()}
  <div class="brand">
    <span class="brand-mark"><Icon name="island" /></span>
    <div><strong>小八打字岛</strong><small>系统管理后台</small></div>
  </div>
{/snippet}
{#if loading || error || !admin || admin.mustChangePassword}
  <main class="access-screen">
    <section class="access-panel">
      {@render brand()}
      {#if loading}<p role="status">正在验证会话…</p>
      {:else if error}<p role="alert">{error}</p>
        <button onclick={restore}>重新连接</button>
      {:else}{#if loginNotice}<p role="alert">{loginNotice}</p>{/if}{#key admin?.id}<Access
            mode={admin ? 'forced' : 'login'}
            user={admin?.user ?? ''}
            onlogin={loggedIn}
            onlogout={logout}
            onchange={changed}
          />{/key}{/if}
    </section>
  </main>
{:else}
  <div class="shell">
    <aside>
      {@render brand()}
      <nav aria-label="后台导航">
        {#each Object.entries(titles) as [key, title] (key)}
          <a href={href(key)} aria-current={nav === key ? 'page' : undefined}>
            <Icon name={key} />{title}
          </a>
        {/each}
      </nav>
      <div class="identity">
        <span class="user-mark">{admin.user.slice(0, 1).toUpperCase()}</span>
        <div><strong>{admin.user}</strong><small>管理员</small></div>
      </div>
    </aside>
    <main class="workspace">
      {#if familyActions.notice}<p role="status">
          {familyActions.notice}
          <button onclick={() => (familyActions.notice = '')}>关闭提示</button>
        </p>{/if}
      {#if familyActions.reset && current.path !== 'families/' + familyActions.reset.id}
        <p role="status">
          {familyActions.reset.result
            ? '临时密码待领取'
            : familyActions.reset.error
              ? '请核对重置结果'
              : '正在重置密码'} ·
          <a href={href('families/' + encodeURIComponent(familyActions.reset.id))}>
            {familyActions.reset.name}
          </a>
        </p>
      {/if}
      {#key hash}
        {#if current.path === 'dashboard'}<Dashboard params={current.params} />
        {:else if current.path === 'account'}<h1>账户设置</h1>
          <div class="panel account-panel">
            <Access
              mode="account"
              user={admin.user}
              onlogin={loggedIn}
              onlogout={logout}
              onchange={changed}
            />
          </div>
        {:else if current.path.startsWith('families/')}<Family
            adminId={admin.id}
            id={current.path.slice(9)}
            params={current.params}
          />
        {:else if current.path.startsWith('members/') || current.path.startsWith('records/')}<Details
            path={current.path}
            params={current.params}
          />
        {:else if ['families', 'members', 'records', 'audit', 'drill'].includes(current.path)}<Directory
            path={current.path}
            params={current.params}
          />
        {:else}<h1>页面不存在</h1>
          <a href="#dashboard">返回数据概览</a>{/if}
      {/key}
    </main>
  </div>
{/if}
