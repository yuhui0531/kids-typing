<!-- 家长区：家长 PIN → 家庭账户 / 备份 / 档案。家庭工具箱。by AI.Coding -->
<script lang="ts">
  import { memberLabel } from '../../activities/islands/history';
  import { tick } from 'svelte';
  import PinField from '../components/PinField.svelte';
  import MemberDeletion from '../components/MemberDeletion.svelte';
  import { newPackDraft } from '../../activities/cards/parse';
  import { downloadFile } from '../../store/member-archive';
  import PageHeader from '../components/PageHeader.svelte';
  import { app } from '../state.svelte';
  import Avatar from '../components/Avatar.svelte';
  import EmptyState from '../components/EmptyState.svelte';
  import Icon from '../components/Icon.svelte';
  import SegTabs from '../components/SegTabs.svelte';
  import { HAND_OPACITY } from '../components/Hands.svelte';
  import { GOAL_MINUTES } from '../../engine/goal';
  import { MAX_NICKNAME_LENGTH } from '../../engine/member-appearance';
  import { isCleared } from '../../engine/progress';
  import {
    dayStart,
    formatPracticeTime,
    guideLessons,
    practiceKeyLabel,
    weekReport,
  } from '../../engine/stats';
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
  let opacityDraft = $state<Record<string, number>>({});

  const SPEED_OPTS = [
    { id: 'slow', label: '慢' },
    { id: 'mid', label: '中' },
    { id: 'fast', label: '快' },
  ] as const;

  const READING_MODE_OPTS = [
    { id: 'visual', label: '多看图' },
    { id: 'short', label: '读短句' },
  ] as const;

  const tabItems = $derived(
    TABS.map((t) =>
      t.id === 'kids' && app.profiles.length ? { ...t, badge: app.profiles.length } : t,
    ),
  );

  const repo = app.repo!;
  // 服务端 PIN，10 分钟有效
  const from = $derived(
    (app.route.name === 'parent' && app.route.from) || (app.profile ? 'map' : 'profiles'),
  );
  const back = () => (app.route = { name: from });
  const unlocked = $derived(app.pinOk);
  let pin = $state('');
  let resetting = $state(false);
  let loginPassword = $state('');
  let packDraft = $state(newPackDraft());
  let nameDraft = $state<Record<string, string>>({});
  let downloading = $state(false);
  let exportStatus = $state('');
  /** 锁屏保留非敏感的编辑草稿，关闭所有尚未确认的危险操作。 */
  $effect(() => {
    if (!unlocked) {
      confirmDelete = null;
      exportStatus = '';
    }
  });
  let msg = $state('');
  let lastExportAt = $state<number | undefined>();
  let confirmDelete = $state<string | null>(null);

  void repo.getMeta('lastExportAt').then((t) => (lastExportAt = t));

  const daysAgo = $derived(
    lastExportAt === undefined ? null : Math.floor((Date.now() - lastExportAt) / 86400000),
  );

  // 每个孩子一份周报，入门和正式课程分别展示。by AI.Coding
  const DAYS = ['一', '二', '三', '四', '五', '六', '日'];
  const real = LESSONS.filter((l) => l.kind !== 'guide');
  type Report = ReturnType<typeof weekReport>;
  type Raw = {
    ss: SessionRec[];
    ks: Record<string, KeyStat>;
    opened: number;
    guides: number;
    learned: string[];
  };
  // 每次完整替换该成员的周报数据，保持历史明细为只读快照。
  let raw = $state.raw<Record<string, Raw>>({});
  let reportFailed = $state<Record<string, boolean>>({});
  let reportEpoch = 0;
  /** 单人读取失败只重试该成员，旧请求不能覆盖解锁或同步后的新结果。 */
  async function readReport(id: string) {
    const epoch = reportEpoch;
    reportFailed[id] = false;
    try {
      const [ss, ks, pr] = await Promise.all([
        repo.listSessions(id),
        repo.getKeyStats(id),
        repo.getProgress(id),
      ]);
      if (epoch !== reportEpoch) return;
      raw = {
        ...raw,
        [id]: {
          ss,
          ks,
          opened: real.filter((l) => isCleared(pr[l.id])).length,
          guides: guideLessons.filter((l) => isCleared(pr[l.id])).length,
          learned: fingeringLearned(pr),
        },
      };
    } catch {
      if (epoch !== reportEpoch) return;
      const { [id]: _failed, ...others } = raw;
      raw = others;
      reportFailed[id] = true;
    }
  }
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
    for (const p of app.profiles) void readReport(p.id);
    return () => {
      reportEpoch++;
    };
  });
  const reports = $derived(
    Object.fromEntries(
      Object.entries(raw).map(([id, r]) => {
        const profile = app.profiles.find((p) => p.id === id);
        return [
          id,
          weekReport(r.ss, r.ks, r.opened, now, {
            alwaysHint: profile?.settings.alwaysHint,
            guides: r.guides,
          }),
        ];
      }),
    ) as Record<string, Report>,
  );
  const todayIdx = $derived(weekday(now));
  /** 离上次练习过了几天；没练过为 null */
  const daysSince = (t: number | null) =>
    t ? Math.round((dayStart(now) - dayStart(t)) / 86400000) : null;
  /** 无正式记录时优先说明已完成的入门和其他学习活动。 */
  function lastText(r: Report) {
    const d = daysSince(r.lastAt);
    if (d !== null) return d === 0 ? '今天练过' : d === 1 ? '昨天练过' : `${d} 天没练了`;
    if (r.stage === 'archive') return '暂无练习明细';
    if (r.stage === 'short') return '有短时练习';
    if (r.stage === 'introDone' || r.stage === 'intro')
      return `入门 ${r.guides}/${guideLessons.length}`;
    if (r.stage === 'games') return '玩过游戏';
    return r.stage === 'other' ? '暂无有效练习' : '还没开始';
  }
  /** 给家长的一句话建议 */
  function advice(r: Report, stats: Readonly<Record<string, KeyStat>>) {
    if (r.stage === 'archive') return '已打通的课程都在，可以从地图继续练习。';
    if (r.stage === 'short') return '孩子试练过，未完成且未满 30 秒，暂未计入周报。';
    if (r.stage === 'introDone') return '已完成入门，下一课练 F 和 J。';
    if (r.stage === 'intro') return '已经开始入门，跟着小八继续练习吧。';
    if (r.stage === 'games') return '只玩过游戏，还没上过课，陪孩子从第一节课开始吧。';
    if (r.stage === 'other') return '已有活动记录，暂时没有符合统计条件的练习。';
    if (r.stage === 'empty') return '还没开始，陪孩子做完第一节引导课吧。';
    if (r.days === 0) return '这周还没练，每天 10 分钟就够，慢慢来。';
    if (r.conqueredPair && !r.weak.length) {
      const { key, other } = r.conqueredPair;
      const pair = `${practiceKeyLabel(key, stats, other)} 按成 ${practiceKeyLabel(other, stats, key)}`;
      return r.unhintedCount >= 1
        ? `以前常把 ${pair}，现在已经能分清；已有 ${r.unhintedCount} 个键没用屏幕提示就按对了。`
        : r.fastAccurateCount >= 1
          ? `以前常把 ${pair}，现在已经能分清；已有 ${r.fastAccurateCount} 个键按得又快又准，可以试试少一点提示。`
          : `以前常把 ${pair}，现在已经能分清，继续保持就好。`;
    }
    if (r.weak.length) {
      const weak = r.weak.map((k) => practiceKeyLabel(k, stats)).join('、');
      return r.unhintedCount >= 3
        ? `已有 ${r.unhintedCount} 个键没用屏幕提示就按对了；${weak} 常按错，可以让孩子去「加练」或「贝壳辨键」专门练一练。`
        : r.fastAccurateCount >= 3
          ? `已有 ${r.fastAccurateCount} 个键按得又快又准；${weak} 常按错，可以让孩子去「加练」或「贝壳辨键」专门练一练。`
          : `${weak} 常按错，可以让孩子去「加练」专门练一练。`;
    }
    if (r.unhintedCount >= 3) {
      return `已有 ${r.unhintedCount} 个键没用屏幕提示就按对了，${
        r.days >= 5 ? '这周也很坚持，记得夸夸孩子！' : `这周练了 ${r.days} 天，保持节奏就好。`
      }`;
    }
    if (r.fastAccurateCount >= 3) {
      return `已有 ${r.fastAccurateCount} 个键按得又快又准，可以试试少一点提示，${
        r.days >= 5 ? '这周也很坚持，记得夸夸孩子！' : `这周练了 ${r.days} 天，保持节奏就好。`
      }`;
    }
    if (r.days >= 5) return '这周很坚持，记得夸夸孩子！';
    return `这周练了 ${r.days} 天，争取每天练一会儿，${GOAL_MINUTES} 分钟就够。`;
  }

  let checkingPin = $state(false);
  let pinInput = $state<HTMLInputElement>();
  /** 切换找回入口后不再保留上次表单中的密码和提示。 */
  function switchPinForm() {
    resetting = !resetting;
    pin = msg = loginPassword = '';
    pinInput?.focus();
  }

  /** 忘记 PIN 时使用现有的家庭登录密码校验，不降低家长权限要求。 */
  async function submitPin() {
    if (checkingPin) return;
    if (!/^\d{4}$/.test(pin)) {
      msg = '请输入 4 位数字';
      pinInput?.focus();
      return;
    }
    checkingPin = true;
    try {
      await app.verifyPin(pin, resetting ? loginPassword : undefined);
      pin = loginPassword = msg = '';
      resetting = false;
    } catch (e) {
      if (!(await app.onApiError(e))) {
        msg = errorText(e);
        checkingPin = false;
        await tick();
        pinInput?.focus();
        pinInput?.select();
      }
    } finally {
      checkingPin = false;
    }
  }

  /** 家庭模式改成员：要 PIN、要联网 */
  let savingNames = $state<Record<string, boolean>>({});
  async function patchMember(id: string, body: { nickname?: string }) {
    if (!app.pinOk || savingNames[id]) return;
    savingNames[id] = true;
    try {
      const p = await api<import('../../store/db').Profile>('PATCH', `/api/members/${id}`, body);
      if (app.repo !== repo) return;
      await repo.mergeProfile(p);
      const profiles = await repo.listProfiles();
      if (app.repo !== repo) return;
      app.profiles = profiles;
      if (nameDraft[id]?.trim() === body.nickname) delete nameDraft[id];
      if (app.profile?.id === id) app.profile = app.profiles.find((x) => x.id === id) ?? null;
    } catch (e) {
      if (!(await app.onApiError(e))) msg = errorText(e);
    } finally {
      savingNames[id] = false;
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

  const stamp = () => new Date().toISOString().slice(0, 10);
  /** 区分单人云端导出和本机全家记录，不承诺已落盘或支持恢复。 */
  async function download(id?: string) {
    if (downloading || !app.pinOk) return;
    downloading = true;
    exportStatus = msg = '';
    try {
      const data = id ? await api('GET', '/api/members/' + id + '/export') : await repo.exportAll();
      if (!app.pinOk || repo !== app.repo || app.route.name !== 'parent') return;
      const scope = id ? id.slice(0, 8) : '本机练习记录';
      downloadFile(
        new Blob([JSON.stringify(data)], { type: 'application/json' }),
        'kids-typing-' + scope + '-' + stamp() + '.json',
      );
      exportStatus = '已发起下载，请检查文件。';
      if (!id) {
        lastExportAt = Date.now();
        await repo.setMeta('lastExportAt', lastExportAt).catch(() => {
          exportStatus += '本机未能记录本次下载时间。';
        });
      }
    } catch (error) {
      if (!(await app.onApiError(error)))
        msg = id ? errorText(error) : '本机数据暂时读不出来，请重试导出。';
    } finally {
      downloading = false;
    }
  }

  /** 明确交还与短暂返回分开。离线锁定后会在联网时补发撤销请求。 */
  function handBack() {
    void app.lockParent();
    back();
  }
</script>

<section class="screen on content-screen" id="parent">
  {#if unlocked}
    <PageHeader
      title="家长区"
      subtitle={'已解锁至 ' +
        new Date(app.pinUntil).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}
      backLabel="返回"
      onBack={back}
    >
      <button class="cap btn small" onclick={handBack}>
        <Icon name="lock" size={16} />锁定并交还孩子
      </button>
    </PageHeader>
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
      <div class="h2">{resetting ? '重设家长 PIN' : '请输入家长 PIN'}</div>
      {#if resetting}
        <div class="muted">输入家庭登录密码，再设置新的 4 位 PIN。</div>
        <input
          type="password"
          class="cap name"
          autocomplete="current-password"
          aria-label="家庭登录密码"
          placeholder="家庭登录密码"
          required
          bind:value={loginPassword}
        />
      {:else}
        <div class="muted">验证后 10 分钟内可管理家庭</div>
      {/if}
      <PinField
        initialFocus
        bind:input={pinInput}
        bind:value={pin}
        label={resetting ? '新 PIN' : 'PIN'}
        placeholder={resetting ? '新 PIN' : '••••'}
      />
      <button class="cap btn primary" disabled={checkingPin || !app.online}>
        {checkingPin ? '正在验证…' : resetting ? '确认重设' : '确定'}
      </button>
      {#if !app.online}<p role="status">请联网后验证家长身份。</p>{/if}
      {#if msg}<div class="err-msg" role="alert">{msg}</div>{/if}
      <button type="button" disabled={checkingPin} class="link" onclick={switchPinForm}>
        {resetting ? '用原 PIN 解锁' : '忘了 PIN？'}
      </button>
      <button type="button" disabled={checkingPin} class="link" onclick={back}>
        <Icon name="back" size={16} /> 返回
      </button>
    </form>
  {:else}
    <SegTabs
      class="pagecol"
      items={tabItems}
      value={activeTab}
      mode="tabs"
      ariaLabel="家长区栏目"
      idPrefix="ptab-"
      controlsPrefix="ppanel-"
      onChange={(id) => (activeTab = id as TabId)}
    />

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
              <span class="pill">每日目标 · 1 节课或 {GOAL_MINUTES} 分钟</span>
            </header>
            <div class="reports">
              {#each app.profiles as p (p.id)}
                {@const r = reports[p.id]}
                {@const details = raw[p.id]}
                <div class="report-card">
                  <div class="report-top">
                    <div class="rhead">
                      <Avatar name={p.avatar} frame={p.settings.avatarFrame} size={44} />
                      <div class="rhead-meta">
                        <b>{memberLabel(p, app.profiles)}</b>
                        {#if r}
                          <span class="pill" class:ok={(daysSince(r.lastAt) ?? 9) <= 1}>
                            {lastText(r)}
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
                        {#if !r.days}
                          <EmptyState
                            compact
                            icon="sprout"
                            title="这周还没有有效练习"
                            hint="完成一节正式课，就能点亮第一根柱子。"
                          />
                        {:else}
                          <div class="rbars" role="list" aria-label="本周每天有效练习时长">
                            {#each r.week as m, i (i)}
                              {@const time = m
                                ? formatPracticeTime(m)
                                : r.practiced[i]
                                  ? '完成练习，未记录时长'
                                  : '无有效练习'}
                              <div
                                class="rday"
                                class:today={i === todayIdx}
                                class:met={m >= GOAL_MINUTES}
                                role="listitem"
                                aria-label="星期{DAYS[i]} · {time}"
                                title={time}
                              >
                                {#if r.practiced[i] && !m}
                                  <small>完成</small>
                                {:else if m > 0 && m < 1}
                                  <small>{time}</small>
                                {/if}
                                <i
                                  class:empty={!r.practiced[i]}
                                  style:height="{Math.min(100, (m / (GOAL_MINUTES * 2)) * 100)}%"
                                ></i>
                                <span>{DAYS[i]}</span>
                              </div>
                            {/each}
                          </div>
                          {#if r.practiced.some((day, i) => day && !r.week[i])}
                            <p class="ptip">标注「完成」的日期有有效练习，未记录时长。</p>
                          {/if}
                        {/if}
                      </div>
                      <div class="report-metrics">
                        <dl class="rnums">
                          <div>
                            <dt>本周有效练习</dt>
                            <dd class="week-duration">{formatPracticeTime(r.minutes)}</dd>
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
                            <dt>近 14 天首次正确率</dt>
                            <dd>
                              {r.accuracy === null ? '—' : Math.round(r.accuracy * 100)}<small>
                                {r.accuracy === null ? '' : '%'}
                              </small>
                            </dd>
                          </div>
                          <div>
                            <dt>本周英文速度</dt>
                            <dd>
                              {r.wpm === null ? '—' : Math.round(r.wpm)}<small>
                                {r.wpm === null ? '' : ' 词/分'}
                              </small>
                            </dd>
                          </div>
                          <div>
                            <dt>正式课已打通</dt>
                            <dd>{r.opened}<small> / {real.length}</small></dd>
                          </div>
                        </dl>
                        <div class="radvice">{advice(r, details?.ks ?? {})}</div>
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
                  {:else if reportFailed[p.id]}
                    <div role="alert">暂时读不出这份周报。</div>
                    <button class="cap btn small" onclick={() => readReport(p.id)}>重试</button>
                  {:else}
                    <div class="ptip" role="status">正在读取这份周报…</div>
                  {/if}
                </div>
              {/each}
            </div>
            <p class="ptip">
              本周时长和天数统计正式课、加练和合格的出海活动，未完成的练习需满 30
              秒。入门计入每日目标，游戏单独记录。首次正确率只看已完成的有效课程与加练，速度不含中文和邮局。
            </p>
          </section>
        {:else}
          <section class="cap pcard2 empty-parent">
            <EmptyState
              icon="users"
              title={app.familyRosterPending ? '家庭档案还在同步' : '还没有孩子的档案'}
              hint={app.familyRosterPending
                ? '返回选人首页继续同步。'
                : '回到首页点「新的小伙伴」，给孩子选个头像就能开始记周报了。'}
            >
              {#snippet action()}
                <button
                  class="cap btn small primary"
                  onclick={() => (app.route = { name: 'profiles' })}
                >
                  去选人首页
                </button>
              {/snippet}
            </EmptyState>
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
              {@const readingModeVal = p.settings.readingMode ?? 'short'}
              {@const opacityVal = opacityDraft[p.id] ?? p.settings.handOpacity ?? HAND_OPACITY}
              <article class="person-card">
                <div class="person-head">
                  <Avatar name={p.avatar} frame={p.settings.avatarFrame} size={54} />
                  <div class="who2">
                    <input
                      class="nick"
                      maxlength={MAX_NICKNAME_LENGTH}
                      placeholder={p.name ? '（没起名）' : memberLabel(p, app.profiles)}
                      aria-label="孩子昵称"
                      value={nameDraft[p.id] ?? p.name ?? ''}
                      oninput={(e) => (nameDraft[p.id] = e.currentTarget.value)}
                      onchange={(e) =>
                        patchMember(p.id, { nickname: e.currentTarget.value.trim() })}
                    />
                    {#if nameDraft[p.id] !== undefined && nameDraft[p.id]?.trim() !== (p.name ?? '')}
                      <button
                        class="link"
                        disabled={savingNames[p.id]}
                        onclick={() =>
                          patchMember(p.id, { nickname: (nameDraft[p.id] ?? p.name ?? '').trim() })}
                      >
                        保存昵称
                      </button>
                    {/if}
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
                      title="导出这个孩子的云端练习记录，不含家庭作品"
                      aria-label="导出"
                      disabled={downloading || !app.online}
                      onclick={() => download(p.id)}
                    >
                      <Icon name="download" />
                    </button>
                    <button
                      class="cap ibtn del"
                      title="删除"
                      aria-label="删除"
                      onclick={() => (confirmDelete = p.id)}
                    >
                      <Icon name="trash" />
                    </button>
                    {#if confirmDelete === p.id}
                      <MemberDeletion member={p} onClose={() => (confirmDelete = null)} />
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
                    <div class="pref-row">
                      <span class="pref-label">阅读提示偏好</span>
                      <SegTabs
                        items={READING_MODE_OPTS}
                        value={readingModeVal}
                        size="sm"
                        ariaLabel="阅读提示偏好"
                        onChange={(id) =>
                          updateSettings(p.id, { readingMode: id as 'visual' | 'short' }, () => {})}
                      />
                    </div>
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
                      <SegTabs
                        items={SPEED_OPTS}
                        value={speedVal}
                        size="sm"
                        ariaLabel="示范速度"
                        onChange={(id) =>
                          updateSettings(
                            p.id,
                            { demoSpeed: id as 'slow' | 'mid' | 'fast' },
                            () => {},
                          )}
                      />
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
              <EmptyState icon="users" hint="还没有孩子档案，先回到首页添加一个吧。" />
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
        <ParentPacks bind:draft={packDraft} />
        {#if app.profile}
          <FamilyContentCleanup />
        {:else}
          <section class="cap pcard2 empty-parent">
            <EmptyState
              icon="trash"
              title="清理家庭内容"
              hint="先在首页选择一个孩子的档案再进入家长区，就可以按分类清理家庭内容。"
            />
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
            <div class="ttl">本机练习记录</div>
            <span
              class="pill"
              class:ok={daysAgo !== null && daysAgo <= 7}
              class:warn={daysAgo === null || daysAgo > 7}
            >
              {daysAgo === null
                ? '未发起下载'
                : daysAgo === 0
                  ? '今天发起过下载'
                  : `${daysAgo} 天前发起下载`}
            </span>
          </header>
          <div class="ptip">
            包含这台电脑上的全家档案、进度、练习记录和按键统计。不含家庭作品，文件仅供留存，无法导回。
          </div>
          <div class="prow">
            <button class="cap btn small primary" disabled={downloading} onclick={() => download()}>
              <Icon name="download" size={18} /> 导出本机练习记录
            </button>
          </div>
        </section>
      </div>
    {/if}
    {#if exportStatus}<div role="status" class="export-status cap">{exportStatus}</div>{/if}
    {#if msg}<div class="err-msg pagecol" role="alert">{msg}</div>{/if}
  {/if}
</section>

<style>
  .export-status {
    position: sticky;
    bottom: 10px;
    align-self: center;
    padding: 10px 16px;
    background: var(--card);
    font-weight: 700;
  }
  .pinbox .name {
    width: 100%;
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
    gap: 16px;
    padding: 16px;
    border-radius: 14px;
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
    padding: 12px 16px;
    border-radius: 12px;
    background: var(--card);
    font-variant-numeric: tabular-nums;
  }
  .rbars-cap {
    font-size: 13px;
    font-weight: 700;
    color: var(--ink-soft);
  }
  .rday small {
    font-size: 11px;
    white-space: nowrap;
  }
  .report-metrics {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 12px;
    min-width: 0;
  }
  /* 时长可能同时包含时、分、秒，允许在单位之间换行。 */
  .rnums .week-duration {
    white-space: normal;
    font-size: 20px;
    line-height: 1.25;
    text-wrap: balance;
  }
  .rnums {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 12px 16px;
    padding: 12px 16px;
    border-radius: 12px;
    background: var(--card);
    font-variant-numeric: tabular-nums;
  }
  .person-list {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  .person-card {
    display: flex;
    flex-direction: column;
    gap: 16px;
    padding: 16px;
    border-radius: 14px;
    background: var(--paper);
    border: 2px solid color-mix(in srgb, var(--ink) 20%, transparent);
  }
  .person-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 16px;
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
    gap: 16px;
  }
  .pref-group {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 12px 14px;
    border-radius: 14px;
    background: var(--card);
  }
  .pref-title {
    font-size: 13px;
    font-weight: 600;
    color: var(--ink-soft);
    letter-spacing: 0.5px;
  }
  .pref-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    font-size: 15px;
    color: var(--ink-soft);
  }
  .pref-label {
    font-weight: 600;
  }
  .range-wrap {
    display: flex;
    align-items: center;
    gap: 12px;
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
    padding: 20px;
  }
  .empty-parent :global(.empty-state) {
    width: 100%;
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
