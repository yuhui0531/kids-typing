<!-- 家长区里家庭模式才有的两张卡：账户（密码、恢复码、PIN、退出、注销）和把旧数据搬进来 -->
<script lang="ts">
  import { app } from '../state.svelte';
  import { api, errorText } from '../../store/family';
  import { validateExport } from '../../store/repo';
  import { normalizeCode } from '../../store/sync';
  import { copyText } from '../clipboard';
  import Avatar from './Avatar.svelte';
  import Icon from './Icon.svelte';

  let msg = $state('');
  let busy = $state(false);
  const online = $derived(navigator.onLine);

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

  // ---- 搬数据：本机档案 / 旧同步码 / 备份文件 → 预览 → 勾选 → 导入 ----
  type Preview = { id: string; name?: string; avatar: string; sessions: number };
  let source = $state<{ kind: 'doc'; doc: unknown } | { kind: 'code'; code: string } | null>(null);
  let preview = $state<Preview[]>([]);
  let pick = $state<string[]>([]);
  let codeInput = $state('');

  async function load(s: NonNullable<typeof source>) {
    const r = await api<{ profiles: Preview[]; alreadyImported?: boolean }>(
      'POST',
      s.kind === 'doc' ? '/api/migrate/import' : '/api/migrate/sync-code',
      s.kind === 'doc' ? { doc: s.doc, preview: true } : { code: s.code, preview: true },
    );
    if (r.alreadyImported) return void (msg = '这个同步码已经搬过了');
    source = s;
    preview = r.profiles;
    pick = r.profiles.map((p) => p.id);
    if (!preview.length) msg = '里面没有档案';
  }
  const fromLocal = () =>
    run(async () => load({ kind: 'doc', doc: await app.localRepo!.exportAll() }));
  const fromCode = () =>
    run(async () => {
      const c = normalizeCode(codeInput);
      if (!c) return void (msg = '同步码不对：应该是 24 个字母或数字');
      await load({ kind: 'code', code: c });
    });
  const fromFile = (e: Event) =>
    run(async () => {
      const f = (e.currentTarget as HTMLInputElement).files?.[0];
      if (f) await load({ kind: 'doc', doc: validateExport(JSON.parse(await f.text())) });
    });
  const doImport = () =>
    run(async () => {
      const s = source!;
      const r = await api<{ imported: { members: number; records: number } }>(
        'POST',
        s.kind === 'doc' ? '/api/migrate/import' : '/api/migrate/sync-code',
        s.kind === 'doc' ? { doc: s.doc, pick } : { code: s.code, pick },
      );
      source = null;
      preview = [];
      await app.syncNow();
      msg = `搬好了：${r.imported.members} 个新档案，${r.imported.records} 条练习记录`;
    });
</script>

<section class="cap pcard2">
  <header>
    <span class="pbadge c-sea"><Icon name="cloud" /></span>
    <div class="ttl">家庭账户</div>
    <span class="pill" class:ok={app.syncState === 'ok'} class:bad={app.syncState === 'error'}>
      {app.syncState === 'syncing'
        ? '正在同步'
        : app.syncState === 'error'
          ? '同步失败'
          : app.family!.account}
    </span>
  </header>
  <div class="ptip">
    {app.family!.name} · 每节课结束自动上传，别的设备登录同一个账户就能看到。
    {#if app.syncState === 'error'}<br />{app.syncError}{/if}
  </div>
  {#if !online}<div class="ptip warn">没有网络，下面的操作要联网才能用</div>{/if}
  <div class="prow">
    <button class="cap btn small" disabled={busy} onclick={() => app.syncNow()}>
      <Icon name="sync" size={18} /> 立即同步
    </button>
    <button class="cap btn small" onclick={() => (app.route = { name: 'account', mode: 'change' })}>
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
    <button class="link" onclick={() => (panel = 'delete')}>
      <Icon name="trash" size={16} /> 注销家庭账户
    </button>
  {/if}
</section>

<section class="cap pcard2">
  <header>
    <span class="pbadge c-sun"><Icon name="upload" /></span>
    <div class="ttl">把以前的数据搬进来</div>
  </header>
  <div class="ptip">可以搬这台设备上以前的档案、旧的同步码或备份文件。搬过的不会重复。</div>
  {#if preview.length}
    <div class="confirm2">
      选要搬进来的档案：
      {#each preview as p (p.id)}
        <label class="pickrow">
          <input type="checkbox" value={p.id} bind:group={pick} />
          <Avatar name={p.avatar} size={32} />
          {p.name ?? '（没起名）'} · {p.sessions} 次练习
        </label>
      {/each}
      <div class="prow">
        <button class="cap btn small" onclick={() => (preview = [])}>取消</button>
        <button class="cap btn small primary" disabled={busy || !pick.length} onclick={doImport}>
          搬进来
        </button>
      </div>
    </div>
  {:else}
    <div class="prow">
      <button class="cap btn small" disabled={busy || !online} onclick={fromLocal}>
        这台设备上的档案
      </button>
      <label class="cap btn small">
        备份文件<input
          type="file"
          accept="application/json,.json"
          hidden
          disabled={busy || !online}
          onchange={fromFile}
        />
      </label>
    </div>
    <div class="prow">
      <input class="cap" placeholder="旧同步码" bind:value={codeInput} />
      <button class="cap btn small" disabled={busy || !online} onclick={fromCode}>
        <Icon name="link" size={18} /> 读取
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
  .pickrow {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  input.cap {
    padding: 8px 10px;
    font-size: 16px;
  }
</style>
