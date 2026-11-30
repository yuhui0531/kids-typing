<!-- 家庭账户（家长用）：登录 / 注册（→ 设 PIN → 记下恢复码）/ 用恢复码重置密码 / 必须改密码 -->
<script lang="ts">
  import { app } from '../state.svelte';
  import { api, errorText, type FamilyInfo } from '../../store/family';
  import { copyText } from '../clipboard';
  import Icon from '../components/Icon.svelte';

  /** embedded：嵌在首页（新设备没登录时），不显示返回键，多一个「先不登录」 */
  let { embedded = false, onskip }: { embedded?: boolean; onskip?: () => void } = $props();

  type Mode = 'login' | 'register' | 'recover' | 'change' | 'pin';
  let mode = $state<Mode>(app.route.name === 'account' ? (app.route.mode ?? 'login') : 'login');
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
  let step = $state<'form' | 'pin' | 'code'>('form');
  let fam: FamilyInfo | null = null;
  let pinUntil = 0;

  const TITLES: Record<Mode, string> = {
    login: '登录家庭账户',
    register: '注册家庭账户',
    recover: '用恢复码重置密码',
    change: '请先改一个新密码',
    pin: '设一个家长 PIN',
  };

  async function run(fn: () => Promise<void>) {
    if (busy) return;
    busy = true;
    msg = '';
    try {
      await fn();
    } catch (e) {
      msg = errorText(e);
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
    run(async () => {
      if (mode === 'login') {
        const r = await api<{ family: FamilyInfo; mustChangePassword: boolean; token: string }>(
          'POST',
          '/api/auth/login',
          { account, password },
        );
        if (r.mustChangePassword) {
          // 先在这页改密码，改好了再进家庭（进家庭会换页面，填的内容会丢）
          fam = r.family;
          await app.setFamilyToken(r.token);
          oldPassword = password;
          password = password2 = '';
          mode = 'change';
          return;
        }
        await app.enterFamily(r.family, 0, r.token);
      } else if (mode === 'register') {
        if (!samePw(password)) return;
        const r = await api<{ family: FamilyInfo; recoveryCode: string; token: string }>(
          'POST',
          '/api/auth/register',
          { familyName, account, password },
        );
        fam = r.family;
        recovery = r.recoveryCode;
        await app.rememberFamily(r.family, r.token);
        step = 'pin';
      } else if (mode === 'recover') {
        if (!samePw(password)) return;
        const r = await api<{ recoveryCode: string }>('POST', '/api/auth/recover', {
          account,
          recoveryCode: code,
          newPassword: password,
        });
        recovery = r.recoveryCode;
        step = 'code';
      } else if (mode === 'pin') {
        if (!/^\d{4}$/.test(pin)) return void (msg = 'PIN 是 4 位数字');
        const r = await api<{ pinUntil: number }>('PUT', '/api/pin', { pin, password });
        app.pinUntil = r.pinUntil;
        app.route = { name: 'profiles' };
        void app.syncNow();
      } else {
        if (!samePw(password)) return;
        const r = await api<{ token: string }>('POST', '/api/auth/password', {
          old: oldPassword,
          new: password,
        });
        await app.setFamilyToken(r.token);
        if (fam) return void (await app.enterFamily(fam));
        app.route = { name: 'profiles' };
        await app.checkSession();
      }
    });

  const setPin = () =>
    run(async () => {
      if (!/^\d{4}$/.test(pin)) return void (msg = 'PIN 是 4 位数字');
      const r = await api<{ pinUntil: number }>('PUT', '/api/pin', { pin, password });
      pinUntil = r.pinUntil;
      step = 'code';
    });

  /** 恢复码记好了：注册的直接进家庭，恢复的回登录 */
  const codeSaved = () =>
    run(async () => {
      if (fam) await app.enterFamily(fam, pinUntil);
      else {
        password = password2 = '';
        recovery = '';
        step = 'form';
        mode = 'login';
      }
    });

  /** 嵌在首页时，登录 / 注册用页签切换，标题就不用了 */
  const tabs = $derived(embedded && step === 'form' && (mode === 'login' || mode === 'register'));

  function go(m: Mode) {
    mode = m;
    msg = '';
  }
</script>

<section class={embedded ? 'acc embed' : 'acc screen on'} id={embedded ? undefined : 'account'}>
  <div class="top" class:gone={tabs}>
    {#if !embedded && mode !== 'change' && mode !== 'pin'}
      <button class="cap btn small" onclick={() => (app.route = { name: 'profiles' })}>
        <Icon name="back" size={18} /> 返回
      </button>
    {/if}
    <div class="h2">{TITLES[mode]}</div>
  </div>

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
      <input
        class="cap name"
        inputmode="numeric"
        maxlength="4"
        autocomplete="off"
        placeholder="4 位数字"
        bind:value={pin}
      />
      <button class="cap btn primary" disabled={busy}>下一步</button>
    {:else if step === 'code'}
      <p>这是恢复码。忘了密码时用它重置，只显示这一次，请抄下来或存好。</p>
      <div class="code">{recovery}</div>
      <div class="row">
        <button type="button" class="cap btn" onclick={() => void copyText(recovery)}>复制</button>
        <button class="cap btn primary" disabled={busy}>我记好了</button>
      </div>
    {:else}
      {#if tabs}
        <div class="tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            onclick={() => go('login')}
          >
            登录
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'register'}
            onclick={() => go('register')}
          >
            注册新家庭
          </button>
        </div>
        <p class="hint">给家长用：登录后，几台设备一起记进度</p>
      {/if}
      {#if mode === 'pin'}
        <p>加成员、改设置时要输入家长 PIN，别让孩子知道。设之前请输入登录密码。</p>
        <label>
          4 位家长 PIN
          <input
            class="cap name"
            inputmode="numeric"
            maxlength="4"
            autocomplete="off"
            bind:value={pin}
          />
        </label>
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
      {#if mode === 'login' && embedded}
        <button type="button" class="link" onclick={() => go('recover')}>忘了密码？</button>
      {:else if mode === 'register' && embedded}
        <!-- 页签里已经有「登录」 -->
      {:else if mode === 'login'}
        <div class="row">
          <button type="button" class="cap btn small" onclick={() => go('register')}>
            注册新家庭
          </button>
          <button type="button" class="cap btn small" onclick={() => go('recover')}>
            忘了密码
          </button>
        </div>
      {:else if mode !== 'change' && mode !== 'pin'}
        <button type="button" class="cap btn small" onclick={() => go('login')}>
          已有账户，去登录
        </button>
      {/if}
    {/if}
    {#if msg}<div class="err-msg">{msg}</div>{/if}
  </form>
  {#if embedded && onskip && step === 'form' && mode !== 'change'}
    <button class="skip" onclick={onskip}>先不登录，在这台设备上练 →</button>
  {/if}
</section>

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
  .embed .card {
    padding: 22px 28px 26px;
    box-shadow: 0 10px 0 var(--ink);
  }
  .tabs {
    display: grid;
    grid-template-columns: 1fr 1fr;
    padding: 5px;
    gap: 5px;
    background: var(--paper-2);
    border: var(--bw) solid var(--ink);
    border-radius: 14px;
  }
  .tabs button {
    padding: 9px 0;
    font-size: 18px;
    font-weight: 700;
    background: none;
    border: 0;
    border-radius: 9px;
    color: var(--ink-soft);
  }
  .tabs [aria-selected='true'] {
    background: var(--card);
    color: var(--ink);
    box-shadow: 0 3px 0 var(--ink);
  }
  .hint {
    margin-top: -4px;
    font-size: 15px;
    color: var(--ink-soft);
    text-align: center;
  }
  .embed label {
    font-size: 15px;
    font-weight: 700;
    color: var(--ink-soft);
  }
  .embed input.name {
    width: 100%;
  }
  .embed input.name:focus {
    outline: none;
    border-color: var(--index);
    box-shadow: 0 4px 0 var(--index);
  }
  .embed .btn.primary {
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
  .skip {
    padding: 8px 14px;
    background: none;
    border: 0;
    font-size: 17px;
    font-weight: 700;
    color: var(--ink);
    text-decoration: underline wavy var(--ring);
    text-decoration-thickness: 2px;
    text-underline-offset: 6px;
  }
  .skip:hover,
  .link:hover {
    color: var(--index);
  }
  .top {
    display: flex;
    gap: 14px;
    align-items: center;
    align-self: stretch;
  }
  .card {
    display: flex;
    flex-direction: column;
    gap: 14px;
    width: min(440px, 100%);
    padding: 24px;
    text-align: left;
  }
  label {
    display: flex;
    flex-direction: column;
    gap: 6px;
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
</style>
