<!-- 家长区：家长 PIN → 家庭账户 / 备份 / 档案。三张卡片，像一个给家长的小工具箱 -->
<script lang="ts">
  import { focusControl } from '../../input/keyboard';
  import PageHeader from '../components/PageHeader.svelte';
  import { app } from '../state.svelte';
  import Avatar from '../components/Avatar.svelte';
  import Icon from '../components/Icon.svelte';
  import { HAND_OPACITY } from '../components/Hands.svelte';
  import { GOAL_MINUTES } from '../../engine/goal';
  import { isCleared } from '../../engine/progress';
  import { dayStart, weekReport } from '../../engine/stats';
  import { weekday } from '../../engine/time';
  import type { KeyStat } from '../../engine/adaptive';
  import type { Profile, SessionRec } from '../../store/db';
  import { fingeringLearned } from '../../content/fingering';
  import type { PostureCheck } from '../../engine/posture';
  import PostureReport from '../components/PostureReport.svelte';
  import { LESSONS } from '../../content/lessons';
  import { api, errorText } from '../../store/family';
  import FamilyCards from '../components/FamilyCards.svelte';
  import FamilyContentCleanup from '../components/FamilyContentCleanup.svelte';
  import ParentPacks from '../../activities/cards/ParentPacks.svelte';

  type TabId = 'weekly' | 'kids' | 'content' | 'account';
  const TABS: readonly {
    id: TabId;
    label: string;
    icon: import('../components/Icon.svelte').IconName;
  }[] = [
    { id: 'weekly', label: '学习周报', icon: 'chart' },
    { id: 'kids', label: '孩子与设置', icon: 'users' },
    { id: 'content', label: '卡包与内容', icon: 'folder' },
    { id: 'account', label: '账户与备份', icon: 'cloud' },
  ];
  let activeTab = $state<TabId>('weekly');
  let tabEls = $state<Record<string, HTMLButtonElement | null>>({});
  let opacityDraft = $state<Record<string, number>>({});

  function onTabKey(e: KeyboardEvent, index: number) {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const next = TABS[(index + (e.key === 'ArrowRight' ? 1 : -1) + TABS.length) % TABS.length]!;
    activeTab = next.id;
    tabEls[next.id]?.focus();
  }

  const repo = app.repo!;
  // 服务端 PIN，10 分钟有效
  const from = $derived(
    (app.route.name === 'parent' && app.route.from) || (app.profile ? 'map' : 'profiles'),
  );
  const back = () => (app.route = { name: from });
  const unlocked = $derived(app.pinOk);
  let pin = $state('');
  let msg = $state('');
  let lastExportAt = $state<number | undefined>();
  let confirmDelete = $state<string | null>(null);

  void repo.getMeta('lastExportAt').then((t) => (lastExportAt = t));

  const daysAgo = $derived(
    lastExportAt === undefined ? null : Math.floor((Date.now() - lastExportAt) / 86400000),
  );

  // ---- 这周练得怎样：每个孩子一份周报 ----
  const DAYS = ['一', '二', '三', '四', '五', '六', '日'];
  const real = LESSONS.filter((l) => l.kind !== 'guide');
  type Report = ReturnType<typeof weekReport>;
  type Raw = { ss: SessionRec[]; ks: Record<string, KeyStat>; opened: number; learned: string[] };
  let raw = $state<Record<string, Raw>>({});
  // 页面开着跨过 0 点时，"今天"跟着变
  let now = $state(Date.now());
  $effect(() => {
    const t = setInterval(() => (now = Date.now()), 60000);
    return () => clearInterval(t);
  });
  app.syncIfStale();
  $effect(() => {
    if (!unlocked) return;
    void app.dataRev; // 同步拉到新数据时重读
    let stale = false;
    for (const p of app.profiles)
      void Promise.all([
        repo.listSessions(p.id),
        repo.getKeyStats(p.id),
        repo.getProgress(p.id),
      ]).then(([ss, ks, pr]) => {
        if (stale) return;
        raw[p.id] = {
          ss,
          ks,
          opened: real.filter((l) => isCleared(pr[l.id])).length,
          learned: fingeringLearned(pr),
        };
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
    if (!r.lastAt && r.opened) return '已打通的课程都在，可以从地图继续练习。';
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

  let checkingPin = $state(false);
  let pinInput = $state<HTMLInputElement>();
  async function submitPin() {
    if (checkingPin) return;
    if (!/^\d{4}$/.test(pin)) {
      msg = '请输入 4 位数字';
      pinInput?.focus();
      return;
    }
    checkingPin = true;
    try {
      await app.verifyPin(pin);
      pin = msg = '';
    } catch (e) {
      if (!(await app.onApiError(e))) {
        msg = errorText(e);
        pinInput?.focus();
        pinInput?.select();
      }
    } finally {
      checkingPin = false;
    }
  }

  /** 家庭模式改成员：要 PIN、要联网 */
  async function patchMember(id: string, body: { nickname?: string }) {
    try {
      const p = await api<import('../../store/db').Profile>('PATCH', `/api/members/${id}`, body);
      await repo.mergeProfile(p);
      app.profiles = await repo.listProfiles();
      if (app.profile?.id === id) app.profile = app.profiles.find((x) => x.id === id) ?? null;
    } catch (e) {
      if (!(await app.onApiError(e))) msg = errorText(e);
    }
  }

  /** 显示最后一次保存的值，等待服务器确认后再刷新控件。 */
  async function updateSettings(
    id: string,
    patch: Partial<Profile['settings']>,
    restore: () => void,
  ) {
    restore();
    msg = '';
    try {
      await app.setSettings(id, patch);
    } catch (e) {
      msg = errorText(e);
    }
  }
  /** 这条观察通过家长 PIN 保护的成员设置保存，服务端合并历史。 */
  async function savePostureCheck(id: string, check: PostureCheck) {
    msg = '';
    try {
      return await app.setSettings(id, { postureChecks: [check] });
    } catch (error) {
      msg = errorText(error);
      return false;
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
    let data: Awaited<ReturnType<typeof repo.exportAll>>;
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

  async function doDelete(id: string) {
    // 删除前自动导出一份备份
    if (!(await download(`kids-typing-删除前备份-${stamp()}.json`))) return;
    try {
      await api('DELETE', `/api/members/${id}`);
    } catch (e) {
      if (!(await app.onApiError(e))) msg = errorText(e);
      return;
    }
    await repo.dropProfile(id);
    app.profiles = await repo.listProfiles();
    app.requestSync();
    confirmDelete = null;
    if (app.profile?.id === id) {
      app.profile = null;
      app.route = { name: 'profiles' };
    }
  }
</script>

<section class="screen on content-screen" id="parent">
  {#if unlocked}
    <PageHeader title="家长区" subtitle="孩子的数据都在这里" backLabel="返回" onBack={back} />
  {/if}

  {#if !unlocked}
    <form
      class="cap pinbox"
      onsubmit={(e) => {
        e.preventDefault();
        void submitPin();
      }}
    >
      <span class="pbadge c-sun"><Icon name="lock" size={30} /></span>
      <div class="muted">家长区</div>
      <div class="h2">请输入家长 PIN</div>
      <div class="muted">只有家长知道</div>
      <input
        class="cap pin"
        type="password"
        inputmode="numeric"
        maxlength="4"
        placeholder="••••"
        use:focusControl
        bind:this={pinInput}
        aria-label="PIN"
        bind:value={pin}
      />
      <button class="cap btn primary" disabled={checkingPin}>
        {checkingPin ? '正在验证…' : '确定'}
      </button>
      {#if msg}<div class="err-msg" role="alert">{msg}</div>{/if}
      <button type="button" class="link" onclick={back}>
        <Icon name="back" size={16} /> 返回
      </button>
    </form>
  {:else}
    <div class="parent-tabs pagecol" role="tablist" aria-label="家长区栏目">
      {#each TABS as t, i (t.id)}
        <button
          type="button"
          role="tab"
          id="ptab-{t.id}"
          aria-selected={activeTab === t.id}
          aria-controls="ppanel-{t.id}"
          tabindex={activeTab === t.id ? 0 : -1}
          class="cap btn small ptab"
          class:active={activeTab === t.id}
          bind:this={tabEls[t.id]}
          onclick={() => (activeTab = t.id)}
          onkeydown={(e) => onTabKey(e, i)}
        >
          <Icon name={t.icon} size={18} />
          <span>{t.label}</span>
          {#if t.id === 'kids' && app.profiles.length}
            <span class="tab-badge">{app.profiles.length}</span>
          {/if}
        </button>
      {/each}
    </div>

    {#if activeTab === 'weekly'}
      <div
        class="pagecol tab-panel"
        role="tabpanel"
        id="ppanel-weekly"
        aria-labelledby="ptab-weekly"
      >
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
                {@const details = raw[p.id]}
                <div class="report-card">
                  <div class="report-top">
                    <div class="rhead">
                      <Avatar name={p.avatar} size={44} />
                      <div class="rhead-meta">
                        <b>{p.name ?? '（没起名）'}</b>
                        {#if r}
                          <span class="pill" class:ok={(daysSince(r.lastAt) ?? 9) <= 1}>
                            {!r.lastAt && r.opened ? '暂无最近练习记录' : lastText(r.lastAt)}
                          </span>
                        {/if}
                      </div>
                    </div>
                    {#if r}
                      <button
                        class="cap btn small"
                        onclick={() =>
                          (app.route = { name: 'progress', memberId: p.id, parentFrom: from })}
                      >
                        <Icon name="chart" size={18} /> 看详细进步
                      </button>
                    {/if}
                  </div>
                  {#if r}
                    <div class="report-body">
                      <div class="rbars-box">
                        <div class="rbars-cap">本周每天练习</div>
                        <div class="rbars" aria-label="本周每天练习分钟数">
                          {#each r.week as m, i (i)}
                            <div
                              class="rday"
                              class:today={i === todayIdx}
                              class:met={m >= GOAL_MINUTES}
                            >
                              <i
                                style:height="{Math.min(100, (m / (GOAL_MINUTES * 2)) * 100)}%"
                                title="{Math.round(m)} 分钟"
                              ></i>
                              <span>{DAYS[i]}</span>
                            </div>
                          {/each}
                        </div>
                      </div>
                      <div class="report-metrics">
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
                      </div>
                    </div>
                    {#if details}
                      <PostureReport
                        sessions={details.ss}
                        checks={p.settings.postureChecks}
                        learned={details.learned}
                        {now}
                        save={(check) => savePostureCheck(p.id, check)}
                      />
                    {/if}
                  {:else}
                    <div class="ptip">读取中…</div>
                  {/if}
                </div>
              {/each}
            </div>
          </section>
        {:else}
          <section class="cap pcard2 empty-parent">
            <span class="pbadge c-rose"><Icon name="users" /></span>
            <div class="ttl">还没有孩子的档案</div>
            <div class="ptip">回到首页点「新的小伙伴」，给孩子选个头像就能开始记周报了。</div>
            <button
              class="cap btn small primary"
              onclick={() => (app.route = { name: 'profiles' })}
            >
              去选人首页
            </button>
          </section>
        {/if}
      </div>
    {:else if activeTab === 'kids'}
      <div class="pagecol tab-panel" role="tabpanel" id="ppanel-kids" aria-labelledby="ptab-kids">
        <section class="cap pcard2 people">
          <header>
            <span class="pbadge c-green"><Icon name="users" /></span>
            <div class="ttl">孩子的档案与设置</div>
            <span class="pill">{app.profiles.length} 个</span>
          </header>
          <div class="person-list">
            {#each app.profiles as p (p.id)}
              {@const speedVal = p.settings.demoSpeed ?? 'slow'}
              {@const opacityVal = opacityDraft[p.id] ?? p.settings.handOpacity ?? HAND_OPACITY}
              <article class="person-card">
                <div class="person-head">
                  <Avatar name={p.avatar} size={54} />
                  <div class="who2">
                    <input
                      class="nick"
                      maxlength="8"
                      placeholder="（没起名）"
                      aria-label="孩子昵称"
                      value={p.name ?? ''}
                      onchange={(e) =>
                        patchMember(p.id, { nickname: e.currentTarget.value.trim() })}
                    />
                    <span class="muted">
                      {new Date(p.createdAt).toLocaleDateString('zh-CN', {
                        year: 'numeric',
                        month: 'long',
                        day: 'numeric',
                      })} 加入
                    </span>
                  </div>
                  <div class="person-actions">
                    <button
                      class="cap ibtn"
                      title="导出这个孩子"
                      aria-label="导出"
                      onclick={() => exportMember(p.id)}
                    >
                      <Icon name="download" />
                    </button>
                    {#if confirmDelete === p.id}
                      <div class="confirm2 inline">
                        删除前会自动导出备份
                        <button class="cap btn small" onclick={() => (confirmDelete = null)}>
                          取消
                        </button>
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
                  </div>
                </div>
                <div class="prefs-grid">
                  <div class="pref-group">
                    <div class="pref-title">提示与起手</div>
                    <label class="switch" title="每个键都马上亮起提示，不按熟练度减弱">
                      <input
                        type="checkbox"
                        checked={p.settings.alwaysHint ?? false}
                        onchange={({ currentTarget: input }) =>
                          updateSettings(
                            p.id,
                            { alwaysHint: input.checked },
                            () => (input.checked = p.settings.alwaysHint ?? false),
                          )}
                      />
                      <span class="track"><span class="knob"></span></span>
                      总是马上提示
                    </label>
                    {#each [['startChord', '开局双手按住 F、J', '练习前用食指摸到 F、J 凸点；关闭后按空格或点击开始'], ['checkShiftSide', '检查左右 Shift', '从第 4 岛开始，提醒左手键配右 Shift、右手键配左 Shift']] as const as [key, label, description] (key)}
                      <label class="switch" title={description}>
                        <input
                          type="checkbox"
                          checked={p.settings[key] ?? true}
                          onchange={({ currentTarget: input }) =>
                            updateSettings(
                              p.id,
                              { [key]: input.checked },
                              () => (input.checked = p.settings[key] ?? true),
                            )}
                        />
                        <span class="track"><span class="knob"></span></span>
                        {label}
                      </label>
                    {/each}
                  </div>
                  <div class="pref-group">
                    <div class="pref-title">小手示范</div>
                    <label class="switch" title="孩子停下来时，屏幕上的小手自动示范该用哪根手指">
                      <input
                        type="checkbox"
                        checked={p.settings.handDemo ?? true}
                        onchange={({ currentTarget: input }) =>
                          updateSettings(
                            p.id,
                            { handDemo: input.checked },
                            () => (input.checked = p.settings.handDemo ?? true),
                          )}
                      />
                      <span class="track"><span class="knob"></span></span>
                      小手示范指法
                    </label>
                    <div class="pref-row">
                      <span class="pref-label">示范速度</span>
                      <div class="speed-seg" role="group" aria-label="示范速度">
                        {#each [['slow', '慢'], ['mid', '中'], ['fast', '快']] as const as [val, label] (val)}
                          <button
                            type="button"
                            class="cap btn small seg-opt"
                            aria-pressed={speedVal === val}
                            onclick={() => updateSettings(p.id, { demoSpeed: val }, () => {})}
                          >
                            {label}
                          </button>
                        {/each}
                      </div>
                    </div>
                    <label class="pref-row">
                      <span class="pref-label">小手透明度</span>
                      <div class="range-wrap">
                        <input
                          class="opacity-range"
                          type="range"
                          min="0.4"
                          max="1"
                          step="0.05"
                          value={opacityVal}
                          oninput={({ currentTarget: input }) =>
                            (opacityDraft = { ...opacityDraft, [p.id]: Number(input.value) })}
                          onchange={({ currentTarget: input }) => {
                            const nextVal = Number(input.value);
                            void updateSettings(p.id, { handOpacity: nextVal }, () => {
                              const nextDraft = { ...opacityDraft };
                              delete nextDraft[p.id];
                              opacityDraft = nextDraft;
                              input.value = String(p.settings.handOpacity ?? HAND_OPACITY);
                            });
                          }}
                        />
                        <span class="range-val">{Math.round(opacityVal * 100)}%</span>
                      </div>
                    </label>
                  </div>
                </div>
              </article>
            {:else}
              <div class="empty-inline">
                <Icon name="users" size={26} />
                <span>还没有孩子档案，先回到首页添加一个吧。</span>
              </div>
            {/each}
          </div>
        </section>
      </div>
    {:else if activeTab === 'content'}
      <div
        class="pagecol tab-panel parent-split"
        role="tabpanel"
        id="ppanel-content"
        aria-labelledby="ptab-content"
      >
        <ParentPacks />
        {#if app.profile}
          <FamilyContentCleanup />
        {:else}
          <section class="cap pcard2 empty-parent">
            <span class="pbadge c-rose"><Icon name="trash" /></span>
            <div class="ttl">清理家庭内容</div>
            <div class="ptip">
              先在首页选择一个孩子的档案再进入家长区，就可以按分类清理家庭内容。
            </div>
          </section>
        {/if}
      </div>
    {:else}
      <div
        class="pagecol tab-panel parent-split stretch"
        role="tabpanel"
        id="ppanel-account"
        aria-labelledby="ptab-account"
      >
        <FamilyCards />
        <section class="cap pcard2 backup-card">
          <header>
            <span class="pbadge c-sun"><Icon name="box" /></span>
            <div class="ttl">备份文件</div>
            <span
              class="pill"
              class:ok={daysAgo !== null && daysAgo <= 7}
              class:warn={daysAgo === null || daysAgo > 7}
            >
              {daysAgo === null
                ? '从没导出过'
                : daysAgo === 0
                  ? '今天导出过'
                  : `${daysAgo} 天前导出`}
            </span>
          </header>
          <div class="ptip">把全部数据存成一个文件，放在电脑或网盘里，万一出事可以导回来。</div>
          <div class="prow">
            <button
              class="cap btn small primary"
              onclick={() => download(`kids-typing-备份-${stamp()}.json`)}
            >
              <Icon name="download" size={18} /> 导出全部备份
            </button>
          </div>
        </section>
      </div>
    {/if}
    {#if msg}<div class="err-msg pagecol" role="alert">{msg}</div>{/if}
  {/if}
</section>

<style>
  .parent-tabs {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
  }
  .ptab {
    background: var(--card);
    border-radius: 14px;
    padding: 9px 16px;
    font-size: 16px;
    font-weight: 700;
  }
  .ptab.active {
    background: var(--ring);
    color: var(--ink);
  }
  .tab-badge {
    display: inline-grid;
    place-items: center;
    min-width: 22px;
    height: 22px;
    padding: 0 6px;
    border-radius: 99px;
    font: 800 13px/1 var(--f-num);
    background: var(--paper-2);
    border: 2px solid var(--ink);
  }
  .ptab.active .tab-badge {
    background: var(--card);
  }
  .tab-panel {
    animation: rise 0.3s cubic-bezier(0.2, 0.9, 0.3, 1.2) both;
  }
  .parent-split {
    display: grid;
    grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr);
    gap: 24px;
    align-items: start;
  }
  .parent-split.stretch {
    align-items: stretch;
  }
  .report-card {
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding: 18px 20px;
    border-radius: 20px;
    background: var(--paper-2);
    border: 2px solid color-mix(in srgb, var(--ink) 22%, transparent);
  }
  .report-top {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }
  .rhead-meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }
  .rhead-meta b {
    flex: 0 0 auto;
    font-size: 20px;
  }
  .report-body {
    display: grid;
    grid-template-columns: minmax(220px, 280px) minmax(0, 1fr);
    gap: 18px 24px;
    align-items: stretch;
  }
  .rbars-box {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 8px;
    padding: 12px 14px;
    border-radius: 16px;
    background: var(--card);
    border: 2px solid color-mix(in srgb, var(--ink) 16%, transparent);
  }
  .rbars-cap {
    font-size: 13px;
    font-weight: 700;
    color: var(--ink-soft);
  }
  .report-metrics {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 12px;
    min-width: 0;
  }
  .rnums {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 10px 14px;
    padding: 12px 14px;
    border-radius: 16px;
    background: var(--card);
    border: 2px solid color-mix(in srgb, var(--ink) 16%, transparent);
  }
  .person-list {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  .person-card {
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding: 16px 18px;
    border-radius: 18px;
    background: var(--paper);
    border: 2px solid color-mix(in srgb, var(--ink) 20%, transparent);
  }
  .person-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 14px;
  }
  .person-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    margin-left: auto;
  }
  .prefs-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 14px;
  }
  .pref-group {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 12px 14px;
    border-radius: 14px;
    background: var(--card);
    border: 2px solid color-mix(in srgb, var(--ink) 14%, transparent);
  }
  .pref-title {
    font-size: 13px;
    font-weight: 800;
    color: var(--ink-soft);
    letter-spacing: 0.5px;
  }
  .pref-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    font-size: 15px;
    color: var(--ink-soft);
  }
  .pref-label {
    font-weight: 600;
  }
  .speed-seg {
    display: inline-flex;
    gap: 6px;
  }
  .seg-opt {
    padding: 5px 12px;
    font-size: 14px;
    border-radius: 10px;
    background: var(--paper);
  }
  .seg-opt[aria-pressed='true'] {
    background: var(--middle);
    color: #fff;
  }
  .range-wrap {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .opacity-range {
    appearance: none;
    width: 128px;
    height: 10px;
    border-radius: 99px;
    background: var(--paper-2);
    border: 2px solid var(--ink);
    cursor: pointer;
  }
  .opacity-range::-webkit-slider-thumb {
    appearance: none;
    width: 22px;
    height: 22px;
    border-radius: 50%;
    background: var(--middle);
    border: 2.5px solid var(--ink);
    box-shadow: 0 2px 0 var(--ink);
  }
  .opacity-range::-moz-range-thumb {
    width: 22px;
    height: 22px;
    border-radius: 50%;
    background: var(--middle);
    border: 2.5px solid var(--ink);
    box-shadow: 0 2px 0 var(--ink);
  }
  .range-val {
    min-width: 3.2em;
    text-align: right;
    font: 700 14px/1 var(--f-num);
    color: var(--ink);
  }
  .empty-parent {
    align-items: center;
    text-align: center;
    padding: 36px 24px;
    gap: 12px;
  }
  .empty-inline {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    padding: 28px 16px;
    border-radius: 16px;
    background: var(--paper);
    border: 2px dashed color-mix(in srgb, var(--ink) 20%, transparent);
    color: var(--ink-soft);
  }
  .nick {
    font: inherit;
    font-weight: 700;
    border: 2px solid color-mix(in srgb, var(--ink) 18%, transparent);
    border-radius: 10px;
    padding: 4px 10px;
    background: var(--card);
    width: 9em;
    max-width: 100%;
    user-select: text;
  }
  .nick:hover,
  .nick:focus {
    border-color: var(--ink);
    background: #fff;
  }
  @media (max-width: 960px) {
    .parent-split {
      grid-template-columns: 1fr;
    }
  }
  @media (max-width: 860px) {
    .report-body,
    .prefs-grid {
      grid-template-columns: 1fr;
    }
  }
  @media (max-width: 520px) {
    .rnums {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .person-actions {
      margin-left: 0;
    }
  }
</style>
