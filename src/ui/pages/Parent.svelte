<!-- 家长区：4 位 PIN → 云同步 / 备份 / 档案。三张卡片，像一个给家长的小工具箱 -->
<script lang="ts">
  import { app } from '../state.svelte';
  import { validateExport, type ExportData } from '../../store/repo';
  import { formatCode, normalizeCode, reviveDeleted } from '../../store/sync';
  import { copyText, pasteText } from '../clipboard';
  import Avatar from '../components/Avatar.svelte';
  import Icon from '../components/Icon.svelte';
  import { HAND_OPACITY } from '../components/Hands.svelte';
  import { GOAL_MINUTES } from '../../engine/goal';
  import { isCleared } from '../../engine/progress';
  import { dayStart, weekReport } from '../../engine/stats';
  import { weekday } from '../../engine/time';
  import type { KeyStat } from '../../engine/adaptive';
  import type { SessionRec } from '../../store/db';
  import { LESSONS } from '../../content/lessons';
  import { api, errorText } from '../../store/family';
  import FamilyCards from '../components/FamilyCards.svelte';

  const repo = app.repo!;
  let hasPin = $state<boolean | null>(null);
  let unlockedLocal = $state(false);
  // 家庭模式：服务端 PIN，10 分钟有效
  const unlocked = $derived(app.family ? app.pinOk : unlockedLocal);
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

  // ---- 这周练得怎样：每个孩子一份周报 ----
  const DAYS = ['一', '二', '三', '四', '五', '六', '日'];
  const real = LESSONS.filter((l) => l.kind !== 'guide');
  type Report = ReturnType<typeof weekReport>;
  type Raw = { ss: SessionRec[]; ks: Record<string, KeyStat>; opened: number };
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
        raw[p.id] = { ss, ks, opened: real.filter((l) => isCleared(pr[l.id])).length };
      });
    return () => (stale = true);
  });
  const reports = $derived(
    Object.fromEntries(
      Object.entries(raw).map(([id, r]) => [id, weekReport(r.ss, r.ks, r.opened, now)]),
    ) as Record<string, Report>,
  );
  const todayIdx = $derived(weekday(now));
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

  const LOCK_N = 5;
  const LOCK_MS = 15 * 60000;
  async function submitPin() {
    if (!/^\d{4}$/.test(pin)) return (msg = '请输入 4 位数字');
    if (app.family) {
      try {
        await app.verifyPin(pin);
        msg = '';
      } catch (e) {
        if (!(await app.onApiError(e))) msg = errorText(e);
      }
      pin = '';
      return;
    }
    if (!hasPin) {
      if (pin !== pin2) return (msg = '两次输入不一样');
      await repo.setPin(pin);
      unlockedLocal = true;
    } else {
      // 本机 PIN：连错 5 次锁 15 分钟
      const f = (await repo.getMeta('pinFails')) ?? { n: 0, until: 0 };
      if (f.until > Date.now()) {
        pin = '';
        return (msg = '输错太多次，过一会儿再试');
      }
      if (await repo.checkPin(pin)) {
        unlockedLocal = true;
        await repo.setMeta('pinFails', undefined);
      } else {
        const n = f.n + 1;
        await repo.setMeta('pinFails', {
          n: n >= LOCK_N ? 0 : n,
          until: n >= LOCK_N ? Date.now() + LOCK_MS : 0,
        });
        msg = n >= LOCK_N ? '输错太多次，过一会儿再试' : 'PIN 不对';
      }
    }
    pin = pin2 = '';
    if (unlockedLocal) msg = '';
  }

  /** 家庭模式改成员：要 PIN、要联网 */
  async function patchMember(id: string, body: { nickname?: string; inBoard?: boolean }) {
    try {
      const p = await api<import('../../store/db').Profile>('PATCH', `/api/members/${id}`, body);
      await repo.updateProfile(p);
      app.profiles = await repo.listProfiles();
      if (app.profile?.id === id) app.profile = app.profiles.find((x) => x.id === id) ?? null;
    } catch (e) {
      if (!(await app.onApiError(e))) msg = errorText(e);
    }
  }
  async function exportMember(id: string) {
    try {
      const data = await api('GET', `/api/members/${id}/export`);
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(data)], { type: 'application/json' }),
      );
      const a = Object.assign(document.createElement('a'), {
        href: url,
        download: `kids-typing-${id.slice(0, 8)}-${stamp()}.json`,
      });
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      if (!(await app.onApiError(e))) msg = errorText(e);
    }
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
  let copied = $state(false);
  /** "3 分钟前"这种说法 */
  function ago(t: number) {
    const m = Math.floor((Date.now() - t) / 60000);
    if (m < 1) return '刚刚';
    if (m < 60) return `${m} 分钟前`;
    if (m < 1440) return `${Math.floor(m / 60)} 小时前`;
    return new Date(t).toLocaleDateString();
  }
  const groups = $derived(app.syncCode ? (formatCode(app.syncCode).split('-') as string[]) : []);
  async function joinCode() {
    const c = normalizeCode(codeInput);
    if (!c) return (msg = '同步码不对：应该是 24 个字母或数字');
    msg = '';
    codeInput = '';
    await app.setSyncCode(c);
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
    if (app.family) {
      try {
        await api('DELETE', `/api/members/${id}`);
      } catch (e) {
        if (!(await app.onApiError(e))) msg = errorText(e);
        return;
      }
      await repo.dropProfile(id);
    } else await repo.deleteProfile(id);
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
    {#if hasPin !== null || app.family}
      <form
        class="cap pinbox"
        onsubmit={(e) => {
          e.preventDefault();
          void submitPin();
        }}
      >
        <span class="pbadge c-sun"><Icon name="lock" size={30} /></span>
        <div class="muted">家长区</div>
        <div class="h2">{hasPin || app.family ? '请输入家长 PIN' : '设一个 4 位家长 PIN'}</div>
        <div class="muted">
          {hasPin || app.family ? '只有家长知道' : '以后进家长区都要用它，别让孩子看到'}
        </div>
        <input
          class="cap pin"
          type="password"
          inputmode="numeric"
          maxlength="4"
          placeholder="••••"
          aria-label="PIN"
          bind:value={pin}
        />
        {#if !hasPin && !app.family}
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
      {#if app.family}
        <FamilyCards />
      {:else}
        <!-- 云同步 -->
        <section class="cap pcard2 sync-card">
          <header>
            <span class="pbadge c-sea"><Icon name="cloud" /></span>
            <div class="ttl">云同步</div>
            {#if app.syncCode}
              <span
                class="pill"
                class:ok={app.syncState !== 'error' &&
                  app.syncState !== 'syncing' &&
                  app.lastSyncAt}
                class:bad={app.syncState === 'error'}
                class:busy={app.syncState === 'syncing'}
              >
                {#if app.syncState === 'syncing'}
                  <Icon name="sync" size={16} /> 正在同步
                {:else if app.syncState === 'error'}
                  同步失败
                {:else if app.lastSyncAt}
                  <Icon name="check" size={16} /> {ago(app.lastSyncAt)}同步过
                {:else}
                  还没同步过
                {/if}
              </span>
            {:else}
              <span class="pill">没开启</span>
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
              <div class="ptip bad">{app.syncError}</div>
            {:else}
              <div class="ptip">
                在别的设备上粘贴这个码，两边的数据就会合在一起。它相当于密码，别给外人。
              </div>
            {/if}
            <div class="prow">
              <button class="cap btn small" onclick={() => app.syncNow()}>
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
              开启后，每节课结束都会把数据存到云端；换设备、清了浏览器也能找回来。
            </div>
            <button class="cap btn primary big" onclick={() => app.enableSync()}>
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
              <button class="cap btn small" onclick={joinCode}>
                <Icon name="link" size={18} /> 连接
              </button>
            </div>
          {/if}
        </section>
      {/if}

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
          {#if !app.family}
            <label class="cap btn small">
              <Icon name="upload" size={18} /> 导入<input
                type="file"
                accept="application/json,.json"
                hidden
                onchange={pickImport}
              />
            </label>
          {/if}
        </div>
        {#if pendingImport}
          <div class="confirm2">
            导入会{app.syncCode ? '和云端合并' : '替换现在的全部数据'}（文件里有 {pendingImport
              .profiles.length} 个档案）。确定吗？
            <div class="prow">
              <button class="cap btn small" onclick={() => (pendingImport = null)}>取消</button>
              <button class="cap btn small danger" onclick={doImport}>确定导入</button>
            </div>
          </div>
        {/if}
        {#if app.persistDenied && !app.family}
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
              {#if app.family}
                <input
                  class="cap nick"
                  maxlength="8"
                  placeholder="（没起名）"
                  value={p.name ?? ''}
                  onchange={(e) => patchMember(p.id, { nickname: e.currentTarget.value.trim() })}
                />
              {:else}
                <b>{p.name ?? '（没起名）'}</b>
              {/if}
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
            {#if app.family}
              <label class="switch" title="关掉后不出现在本周排行里">
                <input
                  type="checkbox"
                  checked={p.inBoard ?? true}
                  onchange={(e) => patchMember(p.id, { inBoard: e.currentTarget.checked })}
                />
                <span class="track"><span class="knob"></span></span>
                参加排行
              </label>
              <button
                class="cap ibtn"
                title="导出这个孩子"
                aria-label="导出"
                onclick={() => exportMember(p.id)}
              >
                <Icon name="download" />
              </button>
            {/if}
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
                      <dt>速度</dt>
                      <dd>
                        {r.wpm === null ? '—' : Math.round(r.wpm)}<small>
                          {r.wpm === null ? '' : ' 词/分'}
                        </small>
                      </dd>
                    </div>
                    <div>
                      <dt>已打通</dt>
                      <dd>{r.opened}<small> / {real.length}</small></dd>
                    </div>
                  </dl>
                  <div class="radvice">{advice(r)}</div>
                  <button
                    class="cap btn small"
                    onclick={() => (app.route = { name: 'progress', memberId: p.id })}
                  >
                    <Icon name="chart" size={18} /> 看详细进步
                  </button>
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

<style>
  .nick {
    font: inherit;
    font-weight: 700;
    border: 2px solid transparent;
    border-radius: 10px;
    padding: 2px 6px;
    background: transparent;
    width: 9em;
  }
  .nick:hover,
  .nick:focus {
    border-color: #e6dccb;
    background: #fff;
  }
</style>
