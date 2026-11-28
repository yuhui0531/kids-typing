<!-- 家长区：4 位 PIN → 导出 / 导入 / 删除档案 -->
<script lang="ts">
  import { app } from '../state.svelte';
  import { validateExport, type ExportData } from '../../store/repo';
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
    await repo.importAll(pendingImport);
    pendingImport = null;
    app.profiles = await repo.listProfiles();
    app.profile = null;
    app.route = { name: 'profiles' };
  }

  async function doDelete(id: string) {
    // 删除前自动导出一份备份
    await download(`kids-typing-删除前备份-${stamp()}.json`);
    await repo.deleteProfile(id);
    app.profiles = await repo.listProfiles();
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
