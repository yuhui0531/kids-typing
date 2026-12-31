<!-- 家庭账户（家长用）：登录 / 注册（→ 设 PIN → 记下恢复码）/ 用恢复码重置密码 / 必须改密码。by AI.Coding -->
<script lang="ts">
  import OfflineStatus from '../../pwa/OfflineStatus.svelte';
  import { focusControl } from '../../input/keyboard';
  import { app, type AccountRequest } from '../state.svelte';
  import { api, errorText, type FamilyInfo } from '../../store/family';
  import PinField from '../components/PinField.svelte';
  import { copyText } from '../clipboard';
  import Icon from '../components/Icon.svelte';
  import Mascot from '../components/Mascot.svelte';
  import SegTabs from '../components/SegTabs.svelte';

  /** embedded：嵌在首页（没登录时），不显示返回键 */
  let { embedded = false }: { embedded?: boolean } = $props();

  type Mode = 'login' | 'register' | 'recover' | 'change' | 'pin';
  let mode = $state<Mode>(app.route.name === 'account' ? (app.route.mode ?? 'login') : 'login');
  const parentFrom = $derived(app.route.name === 'account' ? app.route.parentFrom : undefined);
  const back = () =>
    (app.route = parentFrom ? { name: 'parent', from: parentFrom } : { name: 'profiles' });
  let familyName = $state('');
  let account = $state('');
  let password = $state('');
  let password2 = $state('');
  let oldPassword = $state('');
  let code = $state('');
  let pin = $state('');
  let msg = $state('');
  let busy = $state(false);
  /** 注册 / 恢复后要家长抄下来的恢复码；注册时还要接着设 PIN */
  let recovery = $state('');
  let copyStatus = $state('');
  /** 只在复制成功时确认，失败则保留可选中的恢复码。 */
  async function copyRecovery() {
    copyStatus = (await copyText(recovery)) ? '已复制恢复码' : '未能复制，请选中恢复码手动复制';
  }
  let step = $state<'form' | 'pin' | 'code'>('form');
  let fam: FamilyInfo | null = null;
  let setupRequest: AccountRequest | undefined;
  let pinUntil = 0;

  const TITLES: Record<Mode, string> = {
    login: '登录家庭账户',
    register: '注册家庭账户',
    recover: '用恢复码重置密码',
    change: '请先改一个新密码',
    pin: '设一个家长 PIN',
  };

  /** 切换家庭或主动退出时，旧表单停止采用网络回执。 */
  async function run(fn: (request: AccountRequest) => Promise<void>) {
    if (busy) return;
    const current = app.accountRequest;
    const request = setupRequest ?? current;
    const { signal } = request;
    busy = true;
    msg = '';
    try {
      signal.throwIfAborted();
      const prepared = setupRequest ? request : await app.beginAccountRequest(request);
      signal.throwIfAborted();
      await fn(prepared);
    } catch (e) {
      if (!signal.aborted) msg = errorText(e);
    } finally {
      busy = false;
    }
  }

  function samePw(p: string) {
    if (p.length < 8) return ((msg = '密码至少 8 位'), false);
    if (p !== password2) return ((msg = '两次输入的密码不一样'), false);
    return true;
  }

  const submit = () =>
    run(async (request) => {
      const { signal } = request;
      if (mode === 'login') {
        const r = await api<{ family: FamilyInfo; mustChangePassword: boolean; token: string }>(
          'POST',
          '/api/auth/login',
          { account, password },
          signal,
        );
        if (r.mustChangePassword) {
          // 先在这页改密码，改好了再进家庭（进家庭会换页面，填的内容会丢）
          if (!(await app.rememberFamily(r.family, r.token, true, request))) return;
          setupRequest = app.accountRequest;
          fam = r.family;
          oldPassword = password;
          password = password2 = '';
          mode = 'change';
          return;
        }
        await app.enterFamily(r.family, 0, r.token, false, request);
      } else if (mode === 'register') {
        if (!samePw(password)) return;
        const r = await api<{ family: FamilyInfo; recoveryCode: string; token: string }>(
          'POST',
          '/api/auth/register',
          { familyName, account, password },
          signal,
        );
        if (!(await app.rememberFamily(r.family, r.token, false, request))) return;
        setupRequest = app.accountRequest;
        fam = r.family;
        recovery = r.recoveryCode;
        step = 'pin';
      } else if (mode === 'recover') {
        if (!samePw(password)) return;
        const r = await api<{ recoveryCode: string }>(
          'POST',
          '/api/auth/recover',
          { account, recoveryCode: code, newPassword: password },
          signal,
        );
        recovery = r.recoveryCode;
        step = 'code';
      } else if (mode === 'pin') {
        if (!/^\d{4}$/.test(pin)) return void (msg = 'PIN 是 4 位数字');
        await app.verifyPin(pin, password);
        pin = password = '';
        app.route = { name: 'profiles' };
        void app.syncNow();
      } else {
        if (!samePw(password)) return;
        const r = await api<{ token: string }>(
          'POST',
          '/api/auth/password',
          { old: oldPassword, new: password },
          signal,
        );
        if (!(await app.setFamilyToken(r.token, request))) return;
        if (fam) return void (await app.enterFamily(fam));
        back();
        await app.checkSession();
      }
    });

  const setPin = () =>
    run(async ({ signal }) => {
      if (!/^\d{4}$/.test(pin)) return void (msg = 'PIN 是 4 位数字');
      const r = await api<{ pinUntil: number }>('PUT', '/api/pin', { pin, password }, signal);
      pinUntil = r.pinUntil;
      pin = password = password2 = '';
      step = 'code';
    });

  /** 恢复码记好了：注册的直接进家庭，恢复的回登录 */
  const codeSaved = () =>
    run(async (request) => {
      if (fam) await app.enterFamily(fam, pinUntil, undefined, true, request);
      else {
        password = password2 = '';
        recovery = '';
        step = 'form';
        mode = 'login';
      }
    });

  /** 登录 / 注册用页签切换，标题就不用了 */
  const tabs = $derived(step === 'form' && (mode === 'login' || mode === 'register'));

  /** 独立页左边的大字键帽和一句话 */
  const HERO: Record<Mode | 'pin-step' | 'code', [string, string]> = {
    login: ['家长登录', '登录后，几台设备一起记进度'],
    register: ['新建家庭', '一个家庭账户，全家孩子都能用'],
    recover: ['找回密码', '用注册时记下的恢复码重置'],
    change: ['换新密码', '为了安全，先换一个新密码'],
    pin: ['设个暗号', '加成员、改设置时要用，别让孩子知道'],
    'pin-step': ['设个暗号', '加成员、改设置时要用，别让孩子知道'],
    code: ['记恢复码', '忘了密码全靠它，只显示这一次'],
  };
  const hero = $derived(HERO[step === 'pin' ? 'pin-step' : step === 'code' ? 'code' : mode]);
  const PERKS = [
    ['cloud', '换设备，进度不丢'],
    ['chart', '每周看看孩子进步'],
    ['trophy', '全家一起比一比'],
  ] as const;

  const ACCOUNT_TABS = [
    { id: 'login', label: '登录' },
    { id: 'register', label: '注册新家庭' },
  ] as const;

  function go(m: Mode) {
    mode = m;
    setupRequest = undefined;
    pin = password = password2 = oldPassword = code = copyStatus = '';
    msg = '';
  }
</script>

{#snippet card()}
  <form
    class="cap card"
    onsubmit={(e) => {
      e.preventDefault();
      if (step === 'form') void submit();
      else if (step === 'pin') void setPin();
      else void codeSaved();
    }}
  >
    {#if step === 'pin'}
      <p>设一个 4 位家长 PIN。加成员、改设置时要输入，别让孩子知道。</p>
      <PinField bind:value={pin} disabled={busy} initialFocus />
      <button class="cap btn primary" disabled={busy}>下一步</button>
    {:else if step === 'code'}
      <p>这是恢复码。忘了密码时用它重置，只显示这一次，请抄下来或存好。</p>
      <div class="code">{recovery}</div>
      <div class="row">
        <button type="button" class="cap btn" onclick={copyRecovery}>复制</button>
        <button class="cap btn primary" disabled={busy}>我记好了</button>
      </div>
      {#if copyStatus}<span role="status">{copyStatus}</span>{/if}
    {:else}
      {#if tabs}
        <SegTabs
          items={ACCOUNT_TABS}
          value={mode}
          mode="tabs"
          variant="track"
          ariaLabel="登录或注册"
          onChange={(id) => go(id as Mode)}
        />
        {#if embedded}<p class="hint">给家长用：登录后，几台设备一起记进度</p>{/if}
      {/if}
      {#if mode === 'pin'}
        <p>加成员、改设置时要输入家长 PIN，别让孩子知道。设之前请输入登录密码。</p>
        <PinField bind:value={pin} disabled={busy} label="4 位家长 PIN" />
      {/if}
      {#if mode === 'register'}
        <label>家庭名称<input class="cap name" maxlength="30" bind:value={familyName} /></label>
      {/if}
      {#if mode !== 'change' && mode !== 'pin'}
        <label>
          账号（字母、数字，3 位以上）
          <input class="cap name" autocomplete="username" bind:value={account} />
        </label>
      {/if}
      {#if mode === 'recover'}
        <label>恢复码<input class="cap name" autocomplete="off" bind:value={code} /></label>
      {/if}
      {#if mode === 'change'}
        <label>
          现在的密码
          <input
            class="cap name"
            type="password"
            autocomplete="current-password"
            use:focusControl
            bind:value={oldPassword}
          />
        </label>
      {/if}
      <label>
        {mode === 'login' || mode === 'pin' ? '登录密码' : '新密码（至少 8 位）'}
        <input
          class="cap name"
          type="password"
          autocomplete={mode === 'login' || mode === 'pin' ? 'current-password' : 'new-password'}
          bind:value={password}
        />
      </label>
      {#if mode !== 'login' && mode !== 'pin'}
        <label>
          再输一次
          <input
            class="cap name"
            type="password"
            autocomplete="new-password"
            bind:value={password2}
          />
        </label>
      {/if}
      <button class="cap btn primary" disabled={busy}>
        {mode === 'login' ? '登录' : mode === 'register' ? '注册' : '确定'}
      </button>
      {#if mode === 'login'}
        <button type="button" class="link" onclick={() => go('recover')}>忘了密码？</button>
      {:else if mode === 'recover'}
        <button type="button" class="link" onclick={() => go('login')}>想起来了，去登录</button>
      {:else if mode === 'change' && !parentFrom}
        <button
          type="button"
          class="link"
          disabled={busy}
          onclick={() => {
            fam = null;
            oldPassword = password = password2 = '';
            go('login');
          }}
        >
          返回登录
        </button>
      {/if}
    {/if}
    {#if msg}<div class="err-msg" role="alert">{msg}</div>{/if}
    {#if mode === 'login' && step === 'form'}<OfflineStatus showReady={false} />{/if}
  </form>
{/snippet}

{#if embedded}
  <section class="acc embed">
    <div class="top" class:gone={tabs}><div class="h2">{TITLES[mode]}</div></div>
    {@render card()}
  </section>
{:else}
  <section class="screen on acc-page" id="account">
    {#if (parentFrom || (mode !== 'change' && mode !== 'pin')) && step === 'form'}
      <button class="cap btn small back" disabled={busy} onclick={back}>
        <Icon name="back" size={18} />
        {parentFrom ? '家长区' : '返回'}
      </button>
    {/if}
    <div class="wl">
      <div class="wl-hero">
        <div class="wl-pal">
          <Mascot size={132} dressed={false} />
          <span class="wl-sand"></span>
          <span class="badge" aria-hidden="true"><Icon name="key" size={22} /></span>
        </div>
        {#key hero[0]}
          <h1 class="wl-caps" aria-label={hero[0]}>
            {#each hero[0].split('') as ch, i (i)}
              <span class="wl-key" style:--d="{0.08 * i}s">{ch}</span>
            {/each}
          </h1>
        {/key}
        <p class="wl-tag">{hero[1]}</p>
        {#if tabs}
          <ul class="perks">
            {#each PERKS as [icon, text], i (text)}
              <li style:--d="{0.4 + 0.08 * i}s">
                <span><Icon name={icon} size={16} /></span>{text}
              </li>
            {/each}
          </ul>
        {/if}
      </div>
      <div class="side">
        {#if !tabs && step === 'form'}<div class="h2 ttl">
            {parentFrom && mode === 'change' ? '修改家庭密码' : TITLES[mode]}
          </div>{/if}
        {@render card()}
      </div>
    </div>
    <svg class="wl-sea" viewBox="0 0 1200 120" preserveAspectRatio="none" aria-hidden="true">
      <path
        d="M0 50 Q 75 20 150 50 T 300 50 T 450 50 T 600 50 T 750 50 T 900 50 T 1050 50 T 1200 50 V120 H0 Z"
      />
    </svg>
  </section>
{/if}

<style>
  .acc {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 18px;
  }
  .embed .top {
    justify-content: center;
  }
  .top.gone {
    display: none;
  }
  .embed .card,
  .acc-page .card {
    padding: 24px;
    border-radius: 20px;
    box-shadow: 0 4px 0 #2a283840;
  }
  .hint {
    margin-top: -4px;
    font-size: 15px;
    color: var(--ink-soft);
    text-align: center;
  }
  .embed label,
  .acc-page label {
    font-size: 15px;
    font-weight: 700;
    color: var(--ink-soft);
  }
  .embed input.name,
  .acc-page input.name {
    width: 100%;
    border-radius: 12px;
    box-shadow: 0 2px 0 #2a283844;
  }
  .embed input.name:focus,
  .acc-page input.name:focus {
    outline: none;
    border-color: var(--index);
    box-shadow: 0 4px 0 var(--index);
  }
  .embed .btn.primary,
  .acc-page .btn.primary {
    justify-content: center;
    margin-top: 4px;
    font-size: 22px;
  }
  .link {
    align-self: center;
    background: none;
    border: 0;
    font-size: 15px;
    color: var(--ink-soft);
    text-decoration: underline dashed;
    text-underline-offset: 4px;
  }
  .link:hover {
    color: var(--index);
  }
  .top {
    display: flex;
    gap: 16px;
    align-items: center;
    align-self: stretch;
  }
  .card {
    display: flex;
    flex-direction: column;
    gap: 16px;
    width: min(440px, 100%);
    padding: 24px;
    text-align: left;
  }
  label {
    display: flex;
    flex-direction: column;
    gap: 8px;
    font-size: 16px;
  }
  .row {
    display: flex;
    gap: 10px;
    flex-wrap: wrap;
  }
  .code {
    font:
      700 22px/1.4 ui-monospace,
      monospace;
    letter-spacing: 1px;
    word-break: break-all;
    user-select: all;
  }

  /* ---------- 独立的家长登录页：和首页同一套小岛 ---------- */
  .acc-page {
    overflow-y: auto;
    align-items: center;
    justify-content: flex-start;
    background:
      radial-gradient(
        circle at 18% 38%,
        color-mix(in srgb, var(--sea) 55%, transparent),
        transparent 32%
      ),
      radial-gradient(
        circle at 82% 70%,
        color-mix(in srgb, var(--ring) 22%, transparent),
        transparent 30%
      );
  }
  .acc-page .wl {
    width: min(1120px, 100%);
  }
  .back {
    position: absolute;
    top: 20px;
    left: 28px;
    z-index: 2;
  }
  .side {
    display: flex;
    flex-direction: column;
    gap: 16px;
    animation: rise 0.45s cubic-bezier(0.2, 0.9, 0.3, 1.2) 0.15s both;
  }
  .ttl {
    text-align: center;
  }
  .side .card {
    width: 100%;
  }
  .badge {
    position: absolute;
    z-index: 2;
    right: -8px;
    top: 6px;
    display: grid;
    place-items: center;
    width: 46px;
    height: 46px;
    font-size: 24px;
    background: var(--ring);
    border: var(--bw) solid var(--ink);
    border-radius: 50%;
    box-shadow: 0 4px 0 var(--ink);
    rotate: 12deg;
    animation: jiggle 3.2s ease-in-out infinite;
  }
  @keyframes jiggle {
    50% {
      rotate: -8deg;
    }
  }
  .perks {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 8px;
  }
  .perks li {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 12px 6px 6px;
    font-size: 15px;
    white-space: nowrap;
    font-weight: 700;
    background: var(--card);
    border: 2px solid var(--ink);
    border-radius: 99px;
    animation: rise 0.45s cubic-bezier(0.2, 0.9, 0.3, 1.2) var(--d) both;
  }
  .perks span {
    display: grid;
    place-items: center;
    width: 30px;
    height: 30px;
    border-radius: 50%;
    background: var(--paper-2);
  }
  .code {
    padding: 14px;
    text-align: center;
    border: 2px dashed var(--ink);
    border-radius: 14px;
    background: var(--paper);
  }
  @media (max-width: 860px) {
    .back {
      position: static;
      align-self: flex-start;
    }
    .badge {
      width: 34px;
      height: 34px;
      font-size: 18px;
    }
    .perks {
      display: none;
    }
  }
</style>
