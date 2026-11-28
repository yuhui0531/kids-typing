<!-- 家长区：4 位 PIN → 导出 / 导入 / 删除档案 -->
<script lang="ts">
  import { app } from '../state.svelte';
  import { validateExport, type ExportData } from '../../store/repo';
  import { formatCode, normalizeCode, reviveDeleted } from '../../store/sync';
  import { copyText, pasteText } from '../clipboard';
  import Avatar from '../components/Avatar.svelte';

  const repo = app.repo!;
  let hasPin = $state<boolean | null>(null);
  let unlocked = $state(false);
  let pin = $state('');
  let pin2 = $state('');
  let msg = $state('');
  let lastExportAt = $state<number | undefined>();
  let confirmDelete = $state<string | null>(null);
  let pendingImport = $state<ExportData | null>(null);

  void repo.hasPin().then((h) => (hasPin = h));
  void repo.getMeta('lastExportAt').then((t) => (lastExportAt = t));

  const daysAgo = $derived(
    lastExportAt === undefined ? null : Math.floor((Date.now() - lastExportAt) / 86400000),
  );

  async function submitPin() {
    if (!/^\d{4}$/.test(pin)) return (msg = '请输入 4 位数字');
    if (!hasPin) {
      if (pin !== pin2) return (msg = '两次输入不一样');
      await repo.setPin(pin);
      unlocked = true;
    } else if (await repo.checkPin(pin)) unlocked = true;
    else msg = 'PIN 不对';
    pin = pin2 = '';
    if (unlocked) msg = '';
  }

  async function download(name: string) {
    const data = await repo.exportAll();
    const url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: name });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    const at = Date.now();
    await repo.setMeta('lastExportAt', at);
    lastExportAt = at;
  }
  const stamp = () => new Date().toISOString().slice(0, 10);

  // ---- 云同步 ----
  let codeInput = $state('');
  let showCode = $state(false);
  let confirmOff = $state(false);
  let copyTip = $state('');
  const syncLabel = $derived(
    app.syncState === 'syncing'
      ? '正在同步…'
      : app.syncState === 'error'
        ? `同步失败：${app.syncError}`
        : app.lastSyncAt
          ? `上次同步：${new Date(app.lastSyncAt).toLocaleString()}`
          : '还没同步过',
  );
  async function joinCode() {
    const c = normalizeCode(codeInput);
    if (!c) return (msg = '同步码不对：应该是 24 个字母或数字');
    msg = '';
    codeInput = '';
    await app.setSyncCode(c);
  }

  async function copyCode() {
    if (await copyText(formatCode(app.syncCode!))) copyTip = '已复制，发到另一台设备上粘贴就行';
    else {
      showCode = true;
      copyTip = '浏览器不让复制：请手动选中同步码复制';
    }
    setTimeout(() => (copyTip = ''), 4000);
  }

  async function pasteCode() {
    const t = await pasteText();
    if (t === null)
      return (msg = '浏览器不让读剪贴板：请点输入框，按 Ctrl+V（平板上长按选“粘贴”）');
    codeInput = t.trim();
    await joinCode();
  }

  async function pickImport(e: Event) {
    const file = (e.currentTarget as HTMLInputElement).files?.[0];
    if (!file) return;
    try {
      pendingImport = validateExport(JSON.parse(await file.text()));
      msg = '';
    } catch (err) {
      msg = err instanceof Error ? err.message : '文件读不出来';
    }
  }

  async function doImport() {
    // 恢复被删掉的档案：换个新 id，免得同步时被墓碑再删一次
    await repo.importAll(
      reviveDeleted(pendingImport!, (await repo.getMeta('deletedProfiles')) ?? []),
    );
    pendingImport = null;
    app.requestSync();
    app.profiles = await repo.listProfiles();
    app.profile = null;
    app.route = { name: 'profiles' };
  }

  async function doDelete(id: string) {
    // 删除前自动导出一份备份
    await download(`kids-typing-删除前备份-${stamp()}.json`);
    await repo.deleteProfile(id);
    app.profiles = await repo.listProfiles();
    app.requestSync();
    confirmDelete = null;
    if (app.profile?.id === id) {
      app.profile = null;
      app.route = { name: 'profiles' };
    }
  }
</script>

<section class="screen on" id="parent">
  <div class="top">
    <button
      class="cap btn small"
      onclick={() => (app.route = app.profile ? { name: 'map' } : { name: 'profiles' })}
    >
      ← 返回
    </button>
    <div class="h2">家长区</div>
  </div>
  <div class="cap panel parent-panel">
    {#if !unlocked}
      {#if hasPin !== null}
        <b>{hasPin ? '请输入家长 PIN' : '第一次进入，请设置 4 位家长 PIN'}</b>
        <form
          class="pinrow"
          onsubmit={(e) => {
            e.preventDefault();
            void submitPin();
          }}
        >
          <input
            class="cap name"
            type="password"
            inputmode="numeric"
            maxlength="4"
            placeholder="PIN"
            bind:value={pin}
          />
          {#if !hasPin}
            <input
              class="cap name"
              type="password"
              inputmode="numeric"
              maxlength="4"
              placeholder="再输一次"
              bind:value={pin2}
            />
          {/if}
          <button class="cap btn primary">确定</button>
        </form>
      {/if}
    {:else}
      <div>
        <b>备份</b>
        <span class="muted">
          上次导出：{daysAgo === null ? '从没导出过' : daysAgo === 0 ? '今天' : `${daysAgo} 天前`}
        </span>
      </div>
      <div class="actions">
        <button class="cap btn" onclick={() => download(`kids-typing-备份-${stamp()}.json`)}>
          ⬇ 导出全部数据
        </button>
        <label class="cap btn">
          ⬆ 从文件导入<input
            type="file"
            accept="application/json,.json"
            hidden
            onchange={pickImport}
          />
        </label>
      </div>
      {#if pendingImport}
        <div class="cap confirm">
          导入会<b>替换</b>现在的全部数据（{pendingImport.profiles.length} 个档案）。确定吗？
          <button class="cap btn small" onclick={() => (pendingImport = null)}>取消</button>
          <button class="cap btn small danger" onclick={doImport}>确定导入</button>
        </div>
      {/if}
      <b>云同步</b>
      {#if app.syncCode}
        <div class="sync">
          <span>
            同步码：<code>
              {showCode ? formatCode(app.syncCode) : '••••-••••-••••-••••-••••-••••'}
            </code>
          </span>
          <button class="cap btn small" onclick={() => (showCode = !showCode)}>
            {showCode ? '隐藏' : '显示'}
          </button>
          <button class="cap btn small" onclick={copyCode}>📋 复制</button>
          <button class="cap btn small" onclick={() => app.syncNow()}>立即同步</button>
          {#if confirmOff}
            <button
              class="cap btn small danger"
              onclick={async () => {
                confirmOff = false;
                await app.setSyncCode(undefined);
              }}
            >
              确定关闭
            </button>
            <button class="cap btn small" onclick={() => (confirmOff = false)}>取消</button>
          {:else}
            <button class="cap btn small" onclick={() => (confirmOff = true)}>关闭同步</button>
          {/if}
        </div>
        {#if copyTip}<div class="muted">{copyTip}</div>{/if}
        <div class="muted">
          {syncLabel}。新设备打开后，在选头像的页面点"输入同步码"；已经有档案的设备，在这里输入。两边的数据会合在一起。同步码相当于密码，别给外人。
        </div>
      {:else}
        <div class="sync">
          <button class="cap btn primary" onclick={() => app.enableSync()}> ☁ 开启云同步 </button>
          <span class="muted">或者输入已有的同步码：</span>
          <input
            class="cap name"
            placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX"
            bind:value={codeInput}
            onkeydown={(e) => e.key === 'Enter' && void joinCode()}
          />
          <button class="cap btn small" onclick={pasteCode}>📋 粘贴</button>
          <button class="cap btn small" onclick={joinCode}>连接</button>
        </div>
        <div class="muted">
          开启后，每节课结束会自动把数据存到云端；换设备、清了浏览器也能找回来。
        </div>
      {/if}
      <b>档案</b>
      <div class="plist small">
        {#each app.profiles as p (p.id)}
          <div class="cap pcard">
            <Avatar name={p.avatar} size={64} />{p.name ?? '（没起名）'}
            <label class="muted">
              <input
                type="checkbox"
                checked={p.settings.alwaysHint ?? false}
                onchange={(e) => app.setAlwaysHint(p.id, e.currentTarget.checked)}
              />
              总是马上提示
            </label>
            {#if confirmDelete === p.id}
              <span class="muted">删除前会自动导出备份</span>
              <button class="cap btn small danger" onclick={() => doDelete(p.id)}>确定删除</button>
              <button class="cap btn small" onclick={() => (confirmDelete = null)}>取消</button>
            {:else}
              <button class="cap btn small" onclick={() => (confirmDelete = p.id)}>删除</button>
            {/if}
          </div>
        {/each}
      </div>
      {#if app.persistDenied}
        <div class="muted">浏览器没有同意持久保存，数据可能被清理，请定期导出。</div>
      {/if}
    {/if}
    {#if msg}<div class="err-msg">{msg}</div>{/if}
  </div>
</section>
