<!-- 家长区：4 位 PIN → 云同步 / 备份 / 档案。三张卡片，像一个给家长的小工具箱 -->
<script lang="ts">
  import { app } from '../state.svelte';
  import { validateExport, type ExportData } from '../../store/repo';
  import { formatCode, merge, normalizeCode, reviveDeleted } from '../../store/sync';
  import { copyText, pasteText } from '../clipboard';
  import Avatar from '../components/Avatar.svelte';
  import Icon from '../components/Icon.svelte';
  import { HAND_OPACITY } from '../components/Hands.svelte';
  import { GOAL_MINUTES } from '../../engine/goal';
  import { isCleared } from '../../engine/progress';
  import { dayStart, weekReport } from '../../engine/stats';
  import type { KeyStat } from '../../engine/adaptive';
  import type { SessionRec } from '../../store/db';
  import { LESSONS } from '../../content/lessons';

  const repo = app.repo!;
  let hasPin = $state<boolean | null>(null);
  let unlocked = $state(false);
  let pin = $state('');
  let pin2 = $state('');
  let msg = $state('');
  let lastExportAt = $state<number | undefined>();
  let confirmDelete = $state<string | null>(null);
  let pendingImport = $state.raw<ExportData | null>(null);
  let importInput = $state<HTMLInputElement>();
  let fileSelection = 0;
  let importing = $state(false);
  let importError = $state('');

  void repo.hasPin().then((h) => (hasPin = h));
  void repo.getMeta('lastExportAt').then((t) => (lastExportAt = t));

  const daysAgo = $derived(
    lastExportAt === undefined ? null : Math.floor((Date.now() - lastExportAt) / 86400000),
  );

  // ---- 这周练得怎样：每个孩子一份周报 ----
  const DAYS = ['一', '二', '三', '四', '五', '六', '日'];
  const guides = new Set(LESSONS.filter((l) => l.kind === 'guide').map((l) => l.id));
  const real = LESSONS.filter((l) => l.kind !== 'guide');
  type Report = ReturnType<typeof weekReport>;
  type Raw = { ss: SessionRec[]; ks: Record<string, KeyStat>; cleared: number };
  let raw = $state<Record<string, Raw>>({});
  // 页面开着跨过 0 点时，"今天"跟着变
  let now = $state(Date.now());
  $effect(() => {
    const t = setInterval(() => (now = Date.now()), 60000);
    return () => clearInterval(t);
  });
  $effect(() => {
    if (!unlocked) return;
    let stale = false;
    for (const p of app.profiles)
      void Promise.all([
        repo.listSessions(p.id),
        repo.getKeyStats(p.id),
        repo.getProgress(p.id),
      ]).then(([ss, ks, pr]) => {
        if (stale) return;
        raw[p.id] = { ss, ks, cleared: real.filter((l) => isCleared(pr[l.id])).length };
      });
    return () => (stale = true);
  });
  const reports = $derived(
    Object.fromEntries(
      Object.entries(raw).map(([id, r]) => [id, weekReport(r.ss, r.ks, r.cleared, guides, now)]),
    ) as Record<string, Report>,
  );
  const todayIdx = $derived((new Date(now).getDay() + 6) % 7);
  /** 离上次练习过了几天；没练过为 null */
  const daysSince = (t: number | null) =>
    t ? Math.round((dayStart(now) - dayStart(t)) / 86400000) : null;
  function lastText(t: number | null) {
    const d = daysSince(t);
    return d === null ? '还没练过' : d === 0 ? '今天练过' : d === 1 ? '昨天练过' : `${d} 天没练了`;
  }
  /** 给家长的一句话建议 */
  function advice(r: Report) {
    if (!r.lastAt)
      return r.onlyGames
        ? '只玩过游戏，还没上过课，陪孩子从第一节课开始吧。'
        : '还没开始，陪孩子做完第一节引导课吧。';
    if (r.days === 0) return '这周还没练，每天 10 分钟就够，慢慢来。';
    if (r.weak.length)
      return `${r.weak.map((k) => k.toUpperCase()).join('、')} 常按错，可以让孩子去「加练」专门练一练。`;
    if (r.days >= 5) return '这周很坚持，记得夸夸孩子！';
    return `这周练了 ${r.days} 天，争取每天练一会儿，${GOAL_MINUTES} 分钟就够。`;
  }

  async function submitPin() {
    if (!/^\d{4}$/.test(pin)) return (msg = '请输入 4 位数字');
    if (!hasPin) {
      if (pin !== pin2) return (msg = '两次输入不一样');
      try {
        await repo.setPin(pin);
      } catch {
        msg = '家长 PIN 还没有保存，请释放本机存储空间后重新确认。';
        return;
      }
      unlocked = true;
    } else if (await repo.checkPin(pin)) unlocked = true;
    else msg = 'PIN 不对';
    pin = pin2 = '';
    if (unlocked) msg = '';
  }

  async function download(name: string) {
    let data: ExportData;
    try {
      data = await repo.exportAll();
    } catch {
      msg = '本机数据暂时读不出来，请重试导出。';
      return false;
    }
    const url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: name });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    const at = Date.now();
    try {
      await repo.setMeta('lastExportAt', at);
      lastExportAt = at;
    } catch {
      msg = '备份文件已开始下载。本机空间不足，无法记录这次导出时间。';
    }
    return true;
  }
  const stamp = () => new Date().toISOString().slice(0, 10);

  // ---- 云同步 ----
  let codeInput = $state('');
  let codeError = $state('');
  let showCode = $state(false);
  let confirmOff = $state(false);
  let copyTip = $state('');
  let copied = $state(false);
  /** "3 分钟前"这种说法 */
  function ago(t: number) {
    const m = Math.floor((now - t) / 60000);
    if (m < 1) return '刚刚';
    if (m < 60) return `${m} 分钟前`;
    if (m < 1440) return `${Math.floor(m / 60)} 小时前`;
    return new Date(t).toLocaleDateString();
  }
  const groups = $derived(app.syncCode ? (formatCode(app.syncCode).split('-') as string[]) : []);
  async function joinCode() {
    if (app.syncConnecting) return;
    const c = normalizeCode(codeInput);
    if (!c) return (codeError = '同步码应为 24 个字母或数字，请对照原设备核对');
    codeError = '';
    if (await app.setSyncCode(c)) codeInput = '';
  }

  async function copyCode() {
    if (await copyText(formatCode(app.syncCode!))) {
      copied = true;
      copyTip = '已复制，发到另一台设备上粘贴就行';
    } else {
      showCode = true;
      copyTip = '浏览器不让复制：请长按同步码手动复制';
    }
    setTimeout(() => {
      copied = false;
      copyTip = '';
    }, 2500);
  }

  async function pasteCode() {
    const t = await pasteText();
    if (t === null)
      return (codeError = '浏览器不让读剪贴板：请点输入框，按 Ctrl+V（平板上长按选“粘贴”）');
    codeInput = t.trim();
    await joinCode();
  }

  async function pickImport(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    input.value = '';
    const selection = ++fileSelection;
    pendingImport = null;
    importError = '';
    try {
      const backup = validateExport(JSON.parse(await file.text()));
      if (selection !== fileSelection) return;
      pendingImport = backup;
      msg = '';
    } catch (err) {
      if (selection === fileSelection)
        importError = err instanceof Error ? err.message : '文件读不出来';
    }
  }

  async function doImport() {
    if (!pendingImport || importing) return;
    importing = true;
    importError = '';
    const expectedCode = app.syncCode;
    let bindingChanged = false;
    try {
      await repo.importAll(pendingImport, (local, file, code) => {
        if (code !== expectedCode) {
          bindingChanged = true;
          throw new Error('同步设置已变化');
        }
        const backup = reviveDeleted(file, local.deleted ?? []);
        return code ? merge(local, backup) : backup;
      });
    } catch {
      importError = bindingChanged
        ? '同步设置已变化，原数据已保留。请核对导入方式后再确认。'
        : '导入失败，原数据已保留。请重试或重新选择备份文件。';
      return;
    } finally {
      importing = false;
    }
    pendingImport = null;
    app.requestSync();
    app.profiles = await repo.listProfiles();
    app.profile = null;
    app.route = { name: 'profiles' };
  }

  async function doDelete(id: string) {
    // 删除前自动导出一份备份
    if (!(await download(`kids-typing-删除前备份-${stamp()}.json`))) return;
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
  {#if unlocked}
    <header class="ptop">
      <button
        class="cap btn small"
        onclick={() => (app.route = app.profile ? { name: 'map' } : { name: 'profiles' })}
      >
        <Icon name="back" size={18} /> 返回
      </button>
      <div class="h2">家长区</div>
      <span class="muted">孩子的数据都在这里</span>
    </header>
  {/if}

  {#if !unlocked}
    {#if hasPin !== null}
      <form
        class="cap pinbox"
        onsubmit={(e) => {
          e.preventDefault();
          void submitPin();
        }}
      >
        <span class="pbadge c-sun"><Icon name="lock" size={30} /></span>
        <div class="muted">家长区</div>
        <div class="h2">{hasPin ? '请输入家长 PIN' : '设一个 4 位家长 PIN'}</div>
        <div class="muted">{hasPin ? '只有家长知道' : '以后进家长区都要用它，别让孩子看到'}</div>
        <input
          class="cap pin"
          type="password"
          inputmode="numeric"
          maxlength="4"
          placeholder="••••"
          aria-label="PIN"
          bind:value={pin}
        />
        {#if !hasPin}
          <input
            class="cap pin"
            type="password"
            inputmode="numeric"
            maxlength="4"
            placeholder="再输一次"
            bind:value={pin2}
          />
        {/if}
        <button class="cap btn primary">确定</button>
        {#if msg}<div class="err-msg">{msg}</div>{/if}
        <button
          type="button"
          class="link"
          onclick={() => (app.route = app.profile ? { name: 'map' } : { name: 'profiles' })}
        >
          <Icon name="back" size={16} /> 返回
        </button>
      </form>
    {/if}
  {:else}
    <div class="parent-grid">
      <!-- 云同步 -->
      <section class="cap pcard2 sync-card">
        <header>
          <span class="pbadge c-sea"><Icon name="cloud" /></span>
          <div class="ttl">云同步</div>
          {#if app.syncCode}
            <span
              class="pill"
              class:ok={!app.syncPending &&
                app.syncState !== 'error' &&
                app.syncState !== 'syncing' &&
                app.lastSyncAt}
              class:bad={app.syncState === 'error'}
              class:busy={app.syncState === 'syncing'}
            >
              {#if app.syncState === 'syncing'}
                <Icon name="sync" size={16} /> 正在同步
              {:else if app.syncState === 'error'}
                同步失败
              {:else if app.syncPending}
                已存在本机，待同步
              {:else if app.lastSyncAt}
                <Icon name="check" size={16} /> 已同步 · {ago(app.lastSyncAt)}
              {:else}
                还没同步过
              {/if}
            </span>
          {:else}
            <span class="pill">{app.syncConnecting ? '正在连接' : '没开启'}</span>
          {/if}
        </header>

        {#if app.syncCode}
          <div class="labelrow">
            <div class="label">家庭同步码</div>
            <div class="tools">
              <button
                class="cap ibtn"
                title={showCode ? '隐藏' : '显示'}
                aria-label={showCode ? '隐藏' : '显示'}
                onclick={() => (showCode = !showCode)}
              >
                <Icon name={showCode ? 'eyeOff' : 'eye'} />
              </button>
              <button
                class="cap ibtn copy"
                class:done={copied}
                title="复制"
                aria-label="复制"
                onclick={copyCode}
              >
                <Icon name={copied ? 'check' : 'copy'} />
              </button>
            </div>
          </div>
          <div class="code" class:hide={!showCode} aria-label="同步码">
            {#each groups as g, i (i)}
              <span class="key">{showCode ? g : '••••'}</span>
            {/each}
          </div>
          {#if copyTip}
            <div class="ptip" class:ok={copied}>{copyTip}</div>
          {:else if app.syncState === 'error'}
            <div class="ptip bad" role="status">
              {app.recoveryPending ? '还有练习成绩等待补存。' : '本机数据已保存。'}{app.syncError}
            </div>
          {:else}
            <div class="ptip">
              在别的设备上粘贴这个码，两边的数据就会合在一起。它相当于密码，别给外人。
            </div>
          {/if}
          <div class="prow">
            <button
              class="cap btn small"
              disabled={app.syncState === 'syncing'}
              onclick={() => app.syncNow()}
            >
              <Icon name="sync" size={18} /> 立即同步
            </button>
            <div class="spacer"></div>
            {#if confirmOff}
              <span class="muted">关掉后这台设备不再同步</span>
              <button class="cap btn small" onclick={() => (confirmOff = false)}>取消</button>
              <button
                class="cap btn small danger"
                onclick={async () => {
                  confirmOff = false;
                  await app.setSyncCode(undefined);
                }}
              >
                确定关闭
              </button>
            {:else}
              <button class="link" onclick={() => (confirmOff = true)}>
                <Icon name="off" size={16} /> 关闭同步
              </button>
            {/if}
          </div>
        {:else}
          <div class="ptip">
            开启后，练习先保存在本机，联网后自动同步；换设备时可以用同步码找回已上传的数据。
          </div>
          <button
            class="cap btn primary big"
            disabled={app.syncConnecting}
            onclick={() => app.enableSync()}
          >
            <Icon name="cloud" /> 开启云同步
          </button>
          <div class="or"><span>已经在别的设备上开过？</span></div>
          <div class="joinrow">
            <div class="cap codefield">
              <input
                placeholder="粘贴同步码"
                aria-label="同步码"
                bind:value={codeInput}
                onkeydown={(e) => e.key === 'Enter' && void joinCode()}
              />
              <button class="ibtn flat" title="粘贴" aria-label="粘贴" onclick={pasteCode}>
                <Icon name="paste" />
              </button>
            </div>
            <button class="cap btn small" disabled={app.syncConnecting} onclick={joinCode}>
              <Icon name="link" size={18} /> 连接
            </button>
          </div>
          {#if app.syncConnecting}<button class="link" onclick={() => app.setSyncCode(undefined)}>
              取消连接
            </button>{/if}
          {#if codeError || app.syncError}<div class="ptip bad" role="status">
              {codeError || app.syncError}
            </div>{/if}
        {/if}
        {#if app.syncNotice}<div class="ptip" role="status">{app.syncNotice}</div>{/if}
      </section>

      <!-- 备份 -->
      <section class="cap pcard2">
        <header>
          <span class="pbadge c-sun"><Icon name="box" /></span>
          <div class="ttl">备份文件</div>
          <span
            class="pill"
            class:ok={daysAgo !== null && daysAgo <= 7}
            class:warn={daysAgo === null || daysAgo > 7}
          >
            {daysAgo === null ? '从没导出过' : daysAgo === 0 ? '今天导出过' : `${daysAgo} 天前导出`}
          </span>
        </header>
        <div class="ptip">把全部数据存成一个文件，放在电脑或网盘里，万一出事可以导回来。</div>
        <div class="prow">
          <button
            class="cap btn small"
            onclick={() => download(`kids-typing-备份-${stamp()}.json`)}
          >
            <Icon name="download" size={18} /> 导出
          </button>
          <button class="cap btn small" disabled={importing} onclick={() => importInput?.click()}>
            <Icon name="upload" size={18} /> 导入
          </button>
          <input
            bind:this={importInput}
            type="file"
            accept="application/json,.json"
            hidden
            disabled={importing}
            onchange={pickImport}
          />
        </div>
        {#if importError}<p role="alert">{importError}</p>{/if}
        {#if pendingImport}
          <div class="confirm2">
            导入会{app.syncCode
              ? '与本机数据合并，联网后同步到云端'
              : '替换现在的全部数据'}（文件里有 {pendingImport.profiles.length} 个档案）。确定吗？
            <div class="prow">
              <button
                class="cap btn small"
                disabled={importing}
                onclick={() => (pendingImport = null)}
              >
                取消
              </button>
              <button class="cap btn small danger" disabled={importing} onclick={doImport}>
                {importing ? '正在导入…' : '确定导入'}
              </button>
            </div>
          </div>
        {/if}
        {#if app.persistDenied}
          <div class="ptip warn">
            浏览器没有同意持久保存，数据可能被清理，请开云同步或定期导出。
          </div>
        {/if}
      </section>

      <!-- 档案 -->
      <section class="cap pcard2 people">
        <header>
          <span class="pbadge c-green"><Icon name="users" /></span>
          <div class="ttl">孩子的档案</div>
          <span class="pill">{app.profiles.length} 个</span>
        </header>
        {#each app.profiles as p (p.id)}
          <div class="person">
            <Avatar name={p.avatar} size={52} />
            <div class="who2">
              <b>{p.name ?? '（没起名）'}</b>
              <span class="muted">{new Date(p.createdAt).toLocaleDateString()} 加入</span>
            </div>
            <label class="switch" title="每个键都马上亮起提示，不按熟练度减弱">
              <input
                type="checkbox"
                checked={p.settings.alwaysHint ?? false}
                onchange={(e) => app.setSettings(p.id, { alwaysHint: e.currentTarget.checked })}
              />
              <span class="track"><span class="knob"></span></span>
              总是马上提示
            </label>
            {#if confirmDelete === p.id}
              <div class="confirm2 inline">
                删除前会自动导出备份
                <button class="cap btn small" onclick={() => (confirmDelete = null)}>取消</button>
                <button class="cap btn small danger" onclick={() => doDelete(p.id)}>
                  确定删除
                </button>
              </div>
            {:else}
              <button
                class="cap ibtn del"
                title="删除"
                aria-label="删除"
                onclick={() => (confirmDelete = p.id)}
              >
                <Icon name="trash" />
              </button>
            {/if}
            <div class="hand-prefs">
              <label class="switch" title="孩子停下来时，屏幕上的小手自动示范该用哪根手指">
                <input
                  type="checkbox"
                  checked={p.settings.handDemo ?? true}
                  onchange={(e) => app.setSettings(p.id, { handDemo: e.currentTarget.checked })}
                />
                <span class="track"><span class="knob"></span></span>
                小手示范指法
              </label>
              <label>
                示范速度
                <select
                  value={p.settings.demoSpeed ?? 'slow'}
                  onchange={(e) =>
                    app.setSettings(p.id, {
                      demoSpeed: e.currentTarget.value as 'slow' | 'mid' | 'fast',
                    })}
                >
                  <option value="slow">慢</option>
                  <option value="mid">中</option>
                  <option value="fast">快</option>
                </select>
              </label>
              <label>
                小手透明度
                <input
                  type="range"
                  min="0.4"
                  max="1"
                  step="0.05"
                  value={p.settings.handOpacity ?? HAND_OPACITY}
                  onchange={(e) =>
                    app.setSettings(p.id, { handOpacity: Number(e.currentTarget.value) })}
                />
              </label>
            </div>
          </div>
        {:else}
          <div class="ptip">还没有档案</div>
        {/each}
      </section>

      <!-- 周报 -->
      {#if app.profiles.length}
        <section class="cap pcard2 weekly">
          <header>
            <span class="pbadge c-rose"><Icon name="chart" /></span>
            <div class="ttl">这周练得怎样</div>
            <span class="pill">每天目标 {GOAL_MINUTES} 分钟</span>
          </header>
          <div class="reports">
            {#each app.profiles as p (p.id)}
              {@const r = reports[p.id]}
              <div class="report">
                <div class="rhead">
                  <Avatar name={p.avatar} size={40} />
                  <b>{p.name ?? '（没起名）'}</b>
                  {#if r}
                    <span class="pill" class:ok={(daysSince(r.lastAt) ?? 9) <= 1}>
                      {lastText(r.lastAt)}
                    </span>
                  {/if}
                </div>
                {#if r}
                  <div class="rbars" aria-label="本周每天练习分钟数">
                    {#each r.week as m, i (i)}
                      <div class="rday" class:today={i === todayIdx} class:met={m >= GOAL_MINUTES}>
                        <i
                          style:height="{Math.min(100, (m / (GOAL_MINUTES * 2)) * 100)}%"
                          title="{Math.round(m)} 分钟"
                        ></i>
                        <span>{DAYS[i]}</span>
                      </div>
                    {/each}
                  </div>
                  <dl class="rnums">
                    <div>
                      <dt>本周</dt>
                      <dd>{Math.round(r.minutes)}<small> 分钟</small></dd>
                    </div>
                    <div>
                      <dt>练了</dt>
                      <dd>{r.days}<small> 天</small></dd>
                    </div>
                    <div>
                      <dt>连续</dt>
                      <dd>{r.streak}<small> 天</small></dd>
                    </div>
                    <div>
                      <dt>准确率</dt>
                      <dd>
                        {r.accuracy === null ? '—' : Math.round(r.accuracy * 100)}<small>
                          {r.accuracy === null ? '' : '%'}
                        </small>
                      </dd>
                    </div>
                    <div>
                      <dt>通关</dt>
                      <dd>{r.cleared}<small> / {real.length}</small></dd>
                    </div>
                  </dl>
                  <div class="radvice">{advice(r)}</div>
                {:else}
                  <div class="ptip">读取中…</div>
                {/if}
              </div>
            {/each}
          </div>
        </section>
      {/if}
    </div>
    {#if msg}<div class="err-msg">{msg}</div>{/if}
  {/if}
</section>
