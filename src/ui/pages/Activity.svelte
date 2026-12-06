<!-- 活动统一外壳，玩法界面只处理本局任务与观测。by AI.Coding -->
<script lang="ts">
  import { onMount, type Component } from 'svelte';
  import {
    ACTIVITIES,
    activityContext,
    replayActivity,
    replayVersion,
    COLLECTIONS,
    suspiciousActivity,
  } from '../../activities/index';
  import { activityTime, shouldSaveActivityDraft } from '../../activities/session-rules';
  import { ACTIVITY_VIEWS } from '../../activities/views';
  import {
    ACTIVITY_MAX_MS,
    type ActivityRun,
    type ActivityResult,
    type ActivityViewProps,
    type Json,
  } from '../../activities/types';
  import { dayStart } from '../../engine/time';
  import { coinsForRun } from '../../engine/combo';
  import { initialActive, snapshotActive } from '../../engine/active-intervals';
  import { ActiveSample } from '../../engine/rest';
  import { unlockAudio } from '../../audio/sound';
  import { app, type Route } from '../state.svelte';
  import PageHeader from '../components/PageHeader.svelte';
  import SyncChip from '../components/SyncChip.svelte';

  let { route }: { route: Extract<Route, { name: 'activity' }> } = $props();
  // svelte-ignore state_referenced_locally
  const entry = route;
  const activity = ACTIVITIES.get(entry.id);
  const repo = app.repo!;
  const profile = app.profile!;
  const key = `activity:${profile.id}:${entry.id}` as const;
  const tabKey = `kids-typing.${app.family?.id}.${key}`;
  const active = new ActiveSample();
  let windowAt = 0;
  let sampledAt = 0;
  let held = false;
  let printing = false;
  let composing = false;
  let windowElapsed = 0;
  let ctx = $state.raw(activityContext(app.progress));
  let View = $state<Component<ActivityViewProps>>();
  let draft = $state.raw<ActivityRun>();
  let task = $state.raw<unknown>();
  let run = $state.raw<ActivityRun>();
  let result = $state<ActivityResult>();
  let summary = $state<{ coins: number; badgeIds: string[] }>();
  const wonBadges = $derived(
    summary?.badgeIds.filter((id) => Object.hasOwn(app.profile?.badges ?? {}, id)) ?? [],
  );
  let rank = $state<number>();
  let pending = $state<string>();
  let retryEvidence = $state.raw<Json>();
  let phase = $state<'loading' | 'ready' | 'run' | 'paused' | 'saving' | 'result'>('loading');
  let error = $state('');
  let loadErr = $state(false);
  let redirect = false;
  const canPlay = $derived(activity?.unlock(app.activityContext));
  const elapsed = $derived(run?.elapsedMs ?? 0);
  const limit = Math.min(ACTIVITY_MAX_MS, activity?.durationMs ?? ACTIVITY_MAX_MS);
  const timedDraft =
    activity?.scoring === 'none' ||
    (activity?.scoring === 'creative' &&
      activity.id !== 'maze-draw' &&
      activity.durationMs !== undefined);
  const timeUp = $derived(timedDraft && elapsed >= limit);

  /** 用活动版本和本机已同步内容打开玩法。 */
  async function load() {
    phase = 'loading';
    loadErr = false;
    try {
      const [stored, items, module] = await Promise.all([
        repo.getMeta(key),
        activity?.id === 'cards' ? repo.listFamilyItems('pack') : [],
        activity && ACTIVITY_VIEWS[activity.id]?.(),
      ]);
      if (app.route !== entry) return;
      const byId = new Map(items.map((item) => [item.id, item]));
      ctx = activityContext(app.progress, (id) => byId.get(id));
      draft = stored;
      try {
        const saved = JSON.parse(sessionStorage.getItem(tabKey) ?? 'null') as ActivityRun | null;
        if (
          saved &&
          saved.profileId === profile.id &&
          saved.id === entry.id &&
          (!draft ||
            saved.startedAt > draft.startedAt ||
            (saved.runId === draft.runId && saved.elapsedMs >= draft.elapsedMs))
        ) {
          if (!(await repo.runSyncStatus(saved.runId))) draft = saved;
        }
      } catch {
        // IndexedDB 是主存档。
      }
      View = module?.default;
      if (entry.fresh && View) start();
      else if (entry.resume && draft && View) start(draft);
    } catch {
      loadErr = true;
    } finally {
      if (phase === 'loading') phase = 'ready';
    }
  }

  /** 存档为一份完整的纯 JSON，可重放并继续同一局。 */
  async function checkpoint() {
    if (!run || phase === 'result' || !hasDraft()) return true;
    try {
      const saved = phase === 'run' ? withTiming(run) : run;
      await repo.saveActivityDraft(key, saved);
      return true;
    } catch {
      error = '暂时没存好，请再试一次。';
      return false;
    }
  }

  /** 页面刷新前补记本局在当前标签页的最后一个检查点。 */
  function journal() {
    if (!run || phase === 'result' || !hasDraft()) return;
    try {
      sessionStorage.setItem(tabKey, JSON.stringify(phase === 'run' ? withTiming(run) : run));
    } catch {
      // 存储受限时仍尝试写 IndexedDB。
    }
  }

  function clearJournal() {
    try {
      sessionStorage.removeItem(tabKey);
    } catch {
      // 完成的记录已落盘。
    }
  }

  /** 可以沿用已保存的种子，也可以按新的建议参数开始。 */
  function start(saved?: ActivityRun) {
    if (!activity || !canPlay || app.rest) return;
    const initial = saved ?? {
      id: activity.id,
      ...app.newRun(),
      elapsedMs: 0,
      activityVer: activity.version,
      seed: crypto.getRandomValues(new Uint32Array(1))[0]!,
      params: entry.params ?? activity.params?.(ctx, app.keyStats) ?? null,
      payload: null,
    };
    task =
      replayVersion(activity, initial.activityVer)?.build(initial.seed, initial.params, ctx) ??
      null;
    if (activity.scoring === 'replay' && !task) {
      error = saved ? '这份旧存档打不开，可以重新开一局。' : '这局暂时不能开始。';
      return;
    }
    unlockAudio();
    app.activitySettled = activity.scoring === 'none' || activity.category === 'family';
    if (app.activitySettled) app.syncIfStale();
    openWindow(initial);
    result = summary = undefined;
    rank = undefined;
    pending = undefined;
    retryEvidence = undefined;
    error = '';
    sampledAt = performance.now();
    held = false;
    active.sample(sampledAt, true);
    phase = 'run';
  }

  /** 停表、存档，再允许外壳弹出护眼层。 */
  function pause() {
    if (phase !== 'run') return true;
    if (run) run = withTiming({ ...run, elapsedMs: time() });
    phase = 'paused';
    active.sample(performance.now(), false);
    journal();
    return checkpoint();
  }

  /** 已暂停的界面原位继续，View 保持挂载。 */
  function resume() {
    if (app.rest || phase !== 'paused' || !run) return;
    unlockAudio();
    error = '';
    openWindow(run);
    sampledAt = performance.now();
    active.sample(sampledAt, !held);
    phase = 'run';
  }

  /** 下一个计时窗沿用原稿、开局时间与之前的活跃区间。 */
  function openWindow(saved: ActivityRun) {
    const reset = timedDraft && saved.elapsedMs >= limit;
    const activeIntervals = initialActive(saved.activeIntervals, saved.startedAt, saved.elapsedMs);
    run = {
      ...saved,
      elapsedMs: reset ? 0 : saved.elapsedMs,
      activeIntervals,
    };
    windowElapsed = run.elapsedMs;
    windowAt = Date.now();
  }

  /** 保存和结算都使用当前活跃窗口的快照。 */
  function withTiming(current: ActivityRun): ActivityRun {
    return {
      ...current,
      activeIntervals: snapshotActive(
        current.activeIntervals ?? [],
        windowAt,
        current.elapsedMs - windowElapsed,
      ),
    };
  }

  /** 插值只读最近有效采样，真实按键不受 50ms 画面刷新间隔影响。 */
  function time() {
    const current = run?.elapsedMs ?? 0;
    if (phase !== 'run' || held || document.visibilityState !== 'visible') return current;
    return activityTime(current, sampledAt, performance.now(), limit);
  }

  /** 选择卡包、节拍和打印时暂停计时，保留已经累计的活动区间。 */
  function hold(value: boolean) {
    if (held === value) return;
    if (value && run && phase === 'run') {
      run = withTiming({ ...run, elapsedMs: time() });
      windowElapsed = run.elapsedMs;
    }
    held = value;
    sampledAt = performance.now();
    active.sample(sampledAt, phase === 'run' && !held);
    windowAt = Date.now();
  }

  function compose(value: boolean) {
    composing = value;
  }

  /** 打印对话框抢占焦点时暂停采样，返回后恢复原视图。 */
  function print(value: boolean) {
    printing = value;
    hold(value);
  }

  /** 翻读纸条和接力故事的浏览状态不占据码头续玩。 */
  function hasDraft() {
    return shouldSaveActivityDraft(activity?.id, run?.payload ?? null);
  }

  /** 离开前清理当前活动存档，避免旧卡包或语言覆盖新局。 */
  async function discard() {
    if (phase === 'saving') return;
    if (run) await repo.clearActivityDraft(key, run.runId);
    clearJournal();
    redirect = true;
  }

  async function restart(params: Json) {
    await discard();
    if (app.route === entry) app.route = { name: 'activity', id: entry.id, params, fresh: true };
  }

  /** 由玩法提供安全点，护眼无需了解具体游戏过程。 */
  function update(payload: Json, safePoint = false) {
    if (!run || phase !== 'run' || app.rest) return;
    run = { ...run, payload };
    redirect = false;
    if (safePoint) app.restAt(pause, resume);
  }

  /** 客户端判定和服务端重放调用相同版本。 */
  async function finish(payload: Json) {
    if (!activity || !run || app.rest || (phase !== 'run' && phase !== 'paused')) return;
    let submitted = {
      ...(phase === 'run' ? withTiming({ ...run, elapsedMs: time() }) : run),
      payload,
    };
    if (activity.id === 'paper' && dayStart(submitted.startedAt) !== dayStart(Date.now())) {
      // 跨日续写的旧区间仍已计入护眼，今日奖励只使用今天的活跃区间。
      const midnight = dayStart(Date.now());
      const activeIntervals = (submitted.activeIntervals ?? []).flatMap(
        ([start, end]): [number, number][] =>
          end > midnight ? [[Math.max(start, midnight), end]] : [],
      );
      submitted = {
        ...submitted,
        startedAt: activeIntervals[0]?.[0] ?? Date.now(),
        elapsedMs: Math.min(
          limit,
          activeIntervals.reduce((sum, [a, b]) => sum + b - a, 0),
        ),
        activeIntervals,
      };
    }
    run = submitted;
    windowElapsed = submitted.elapsedMs;
    windowAt = Date.now();
    retryEvidence = payload;
    phase = 'saving';
    try {
      if (activity.scoring === 'creative' && activity.familyItems) {
        // 创作可能引用本局刚保存的纸条或章节。
        const groups = await Promise.all(
          Object.keys(activity.familyItems).map((type) => repo.listFamilyItems(type)),
        );
        const items = new Map(groups.flat().map((item) => [item.id, item]));
        ctx = activityContext(
          app.progress,
          (id) => items.get(id),
          {
            memberId: submitted.profileId,
            runId: submitted.runId,
          },
          submitted.startedAt,
        );
      }
      if (app.route !== entry) return;
      const viewing = activity.scoring === 'none';
      const checked = viewing
        ? { score: 0, chars: 0, passed: true }
        : replayActivity(activity, submitted, submitted.elapsedMs, ctx);
      if (!checked) {
        phase = 'run';
        error = '这局还不能结算，请再试一次。';
        await pause();
        return;
      }
      let saved;
      if (viewing) await repo.clearActivityDraft(key, submitted.runId);
      else saved = await app.finishActivity(activity, submitted, checked, key);
      clearJournal();
      if (app.route !== entry) return;
      summary = saved;
      result = checked;
      phase = 'result';
      app.activitySettled = true;
      if (!viewing) {
        app.dataRev++;
        app.requestSync(0);
      }
      app.restAt(
        () => true,
        () => {},
      );
    } catch {
      phase = 'paused';
      journal();
      error = '成绩没有存好，点这里重新结算。';
    }
  }

  /** 返回码头前先等待当前存档写完。 */
  async function leave() {
    if (app.rest || phase === 'saving') return;
    if (!redirect) {
      if (!hasDraft()) await discard();
      else if (phase === 'run') await pause();
      if (phase === 'paused' && hasDraft() && !(await checkpoint())) return;
    }
    redirect = true;
    app.route = { name: 'harbor' };
  }

  onMount(() => {
    void load();
    const timer = setInterval(() => {
      if (!run || phase !== 'run' || app.rest || held) return;
      sampledAt = performance.now();
      const ms = active.sample(sampledAt, document.visibilityState === 'visible');
      app.activeTick(ms);
      run = { ...run, elapsedMs: Math.min(limit, run.elapsedMs + Math.round(ms)) };
      // 玩法在时间到时主动交付，外壳的上限始终有效。
      if (run.elapsedMs >= limit) {
        if (timedDraft && !composing) {
          if (!app.restAt(pause, resume)) void pause();
        } else if (!activity?.durationMs) void finish(run.payload);
      }
    }, 50);
    const hide = () => {
      if (phase === 'run' && !printing && !redirect) void pause();
    };
    const visibility = () => {
      if (document.visibilityState === 'hidden') hide();
    };
    const beforePrint = () => {
      if (entry.id === 'paper') print(true);
    };
    const afterPrint = () => {
      if (printing) print(false);
    };
    window.addEventListener('beforeprint', beforePrint);
    window.addEventListener('afterprint', afterPrint);
    window.addEventListener('blur', hide);
    window.addEventListener('pagehide', hide);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      clearInterval(timer);
      window.removeEventListener('beforeprint', beforePrint);
      window.removeEventListener('afterprint', afterPrint);
      window.removeEventListener('blur', hide);
      window.removeEventListener('pagehide', hide);
      document.removeEventListener('visibilitychange', visibility);
      if (!redirect && phase === 'run') hide();
    };
  });

  $effect(() => {
    const id = run?.runId;
    const complete = result;
    const members = app.profiles.map((p) => p.id);
    void app.dataRev;
    void app.pending;
    if (!id || !complete || !activity || activity.scoring === 'none') return;
    const ranked =
      activity.ranked &&
      activity.scoring === 'replay' &&
      !!run &&
      (activity.rankEvidence?.(run) ?? true);
    let live = true;
    void Promise.all([
      ranked
        ? Promise.all(members.map((member) => repo.listScoredActivities(member, activity.id)))
        : [],
      repo.runSyncStatus(id),
      repo.listCoinRecords(profile.id),
    ])
      .then(([groups, status, records]) => {
        if (!live) return;
        pending = status;
        if (summary) summary = { ...summary, coins: coinsForRun(records, profile.id, id) };
        if (!ranked) return;
        const scores = groups.map((group) =>
          group.reduce(
            (best, r) =>
              r.activityPassed &&
              !r.suspicious &&
              !r.syncRejection &&
              r.activity &&
              (activity.rankEvidence?.(r.activity) ?? true)
                ? Math.max(best, r.score ?? -1)
                : best,
            -1,
          ),
        );
        const myScore = scores[members.indexOf(profile.id)] ?? -1;
        rank = myScore < 0 ? undefined : scores.filter((score) => score > myScore).length + 1;
      })
      .catch(() => {});
    return () => (live = false);
  });
</script>

<svelte:window
  onkeydown={(event) => {
    if (event.key !== 'Escape' || event.isComposing || event.repeat || app.rest) return;
    if (phase === 'run') void pause();
    else void leave();
  }}
/>

<section
  class="screen on content-screen activity-screen"
  class:still={profile.settings.animations === false}
  aria-label={activity?.title ?? '玩法'}
>
  <PageHeader
    title={activity?.title ?? '出海玩法'}
    backLabel="码头"
    onBack={leave}
    busy={phase === 'saving' || !!app.rest}
  >
    <SyncChip />
  </PageHeader>
  <main class="pagecol stage">
    {#if phase === 'loading'}
      <p role="status">正在准备…</p>
    {:else if loadErr}
      <p role="alert">暂时打不开，点这里再试一次。</p>
      <button class="cap btn" onclick={load}>重新打开</button>
    {:else if !canPlay || !activity || !View}
      <p>{activity?.unlockHint ?? '这个玩法暂时打不开。'}</p>
    {:else if phase === 'ready'}
      <div class="cap panel">
        <span class="symbol" aria-hidden="true">{activity.icon}</span>
        <h1>{activity.title}</h1>
        <p>{activity.desc}</p>
        {#if draft}<button class="cap btn primary" onclick={() => start(draft)}>接着玩</button>{/if}
        <button class="cap btn" class:primary={!draft} onclick={() => start()}>
          {draft ? '新开一局' : '开始'}
        </button>
      </div>
    {:else if phase === 'result' && result}
      <div class="cap panel">
        <h1>{result.passed ? '这一局完成啦！' : '做得好，再试一局吧！'}</h1>
        {#if activity.scoring === 'replay'}<p>{result.score} 分 · {result.chars} 个字符</p>{/if}
        {#if summary?.coins}<p>海星币 +{summary.coins}</p>{/if}
        {#each wonBadges as badge (badge)}
          {@const [namespace, id] = badge.split(':')}
          <p>收藏 · {COLLECTIONS.get(namespace!)?.rule.label(id!) ?? badge}</p>
        {/each}
        {#if run && activity.ranked && activity.scoring === 'replay' && (activity.rankEvidence?.(run) ?? true)}
          <p>
            {rank ? `本玩法家庭榜第 ${rank} 名` : '这局暂未上榜'}
          </p>
        {/if}
        {#if pending === 'pending'}<p>本局待同步</p>{:else if pending === 'rejected'}<p>
            本局成绩未获确认
          </p>{/if}
        <button class="cap btn primary" onclick={leave}>回出海码头</button>
        <button class="cap btn" onclick={() => start()}>
          {activity.scoring === 'none' ? '再看一眼' : '再玩一局'}
        </button>
      </div>
    {:else}
      {#key run?.runId}
        <div class="activity-view playfield" inert={phase !== 'run' || !!app.rest}>
          <View
            {task}
            runId={run?.runId ?? ''}
            elapsedMs={Math.floor(elapsed)}
            startedAt={run?.startedAt ?? 0}
            activityVer={run?.activityVer ?? activity.version}
            {time}
            {hold}
            {compose}
            {print}
            {leave}
            {discard}
            {restart}
            paused={phase !== 'run' || !!app.rest}
            checkpoint={run?.payload ?? null}
            {update}
            {finish}
          />
        </div>
      {/key}
      {#if phase === 'run'}<button class="cap btn" onclick={pause}>暂停并存档</button>{/if}
      {#if phase === 'paused' && !app.rest}
        {#if timeUp}<p>这段时间到了，进度已经留好。</p>{/if}
        <button class="cap btn primary" onclick={resume}>{timeUp ? '接着下一段' : '继续'}</button>
        {#if error && retryEvidence !== undefined}
          <button class="cap btn" onclick={() => finish(retryEvidence ?? null)}>重新结算</button>
        {/if}
      {/if}
      {#if phase === 'saving'}<p role="status">正在保存成绩…</p>{/if}
    {/if}
    {#if phase === 'result' && run && result && activity && suspiciousActivity(activity.id, run, result)}
      <p role="status">本局速度异常，成绩和奖励暂不计入。</p>
    {/if}
    {#if app.familyItemNotice}<p role="status">{app.familyItemNotice}</p>{/if}
    {#if error}<p role="alert">{error}</p>{/if}
  </main>
</section>

<style>
  .activity-screen {
    overflow-y: auto;
  }
  .still {
    animation: none;
  }
  .still :global(.cap) {
    transition: none;
  }
  .playfield {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    justify-items: center;
    width: 100%;
  }
  .stage {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    justify-items: center;
    gap: 20px;
    padding: 28px 16px 48px;
    text-align: center;
  }
  .activity-view {
    display: grid;
    justify-items: center;
    min-width: 0;
    width: 100%;
  }
  .panel {
    background: var(--card);
    padding: 24px 32px;
    width: min(100%, 560px);
  }
  @media (max-width: 560px) {
    .activity-screen {
      padding-inline: 12px;
    }
    .stage {
      padding-inline: 2px;
    }
  }
  .symbol {
    font-size: 52px;
  }
  .panel button {
    margin: 8px 4px;
  }
</style>
