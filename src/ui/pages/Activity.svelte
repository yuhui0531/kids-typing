<!-- 活动统一外壳，玩法界面只处理本局任务与观测。by AI.Coding -->
<script lang="ts">
  import { DESKTOP_QUERY } from '../../desktop';
  import { canRunActivity, onActivityInterrupted } from '../../activities/activity-window';
  import ModalSheet from '../components/ModalSheet.svelte';
  import ShellCoin from '../components/ShellCoin.svelte';
  import { onMount, tick, type Component } from 'svelte';
  import { ACTIVITIES, activityContext, COLLECTIONS } from '../../activities/index';
  import {
    activityTime,
    hasHarborProgress,
    newActivityBadges,
    prepareActivityReplay,
    settleActivity,
    shouldSaveActivityDraft,
  } from '../../activities/session-rules';
  import { BUILTIN_PACKS, familyPackInfo } from '../../activities/cards/logic';
  import { ACTIVITY_VIEWS } from '../../activities/views';
  import {
    activityLimit,
    type ActivityContext,
    type ActivityRun,
    type ActivityResult,
    type ActivityViewProps,
    type Json,
    type VariantExposure,
  } from '../../activities/types';
  import { dayStart } from '../../engine/time';
  import { coinsForRun } from '../../engine/combo';
  import { SHOWCASE_LIMIT } from '../../engine/member-appearance';
  import { initialActive, snapshotActive } from '../../engine/active-intervals';
  import { ActiveSample } from '../../engine/rest';
  import { practiceTicks } from '../practice-ticks';
  import { readStashedList } from '../../engine/stash';
  import {
    canOpenRestart,
    extractCreativeDraftTitle,
    formatActivityParamsLabel,
    hasActivityAction,
    paramsEqual,
    resolveActivityRestartMode,
    resolvePauseDialogState,
  } from '../../engine/restart';
  import { unlockAudio } from '../../audio/sound';
  import { plainShortcut } from '../../input/keyboard';
  import { routeBookGradeRejectionText } from '../../store/family';
  import { app, type Route } from '../state.svelte';
  import PageHeader from '../components/PageHeader.svelte';
  import SyncChip from '../components/SyncChip.svelte';
  import Icon from '../components/Icon.svelte';
  import RestartDialog from '../components/RestartDialog.svelte';
  import RejectedFamilyDrafts from '../components/RejectedFamilyDrafts.svelte';
  import ActivityEmblem from '../../activities/ActivityEmblem.svelte';
  import { lookStyle } from '../../activities/look';

  let {
    route,
    interrupted = false,
  }: {
    route: Extract<Route, { name: 'activity' }>;
    interrupted?: boolean;
  } = $props();
  const viewport = window.matchMedia(DESKTOP_QUERY);
  let wide = $state(viewport.matches);
  // svelte-ignore state_referenced_locally
  let pauseOnStart = interrupted || !canRunActivity(viewport);
  let playfield = $state<HTMLDivElement>();
  let previousInput: HTMLElement | undefined;
  // svelte-ignore state_referenced_locally
  const entry = route;
  const activity = ACTIVITIES.get(entry.id);
  const recoverableItemTypes =
    activity?.id !== 'route-book'
      ? Object.keys(activity?.familyItems ?? {}).filter((type) => type !== 'pack')
      : [];
  const backRoute = $derived<Route>(entry.back?.route ?? { name: 'harbor' });
  const backShortLabel = $derived(entry.back?.label ?? '码头');
  const backButtonLabel = $derived(entry.back ? `回${entry.back.label}` : '回出海码头');
  const repo = app.repo!;
  const profile = app.profile!;
  const key = `activity:${profile.id}:${entry.id}` as const;
  const stashKey = `activity-stash:${profile.id}` as const;
  const tabKey = `kids-typing.${app.family?.id}.${key}`;
  const active = new ActiveSample();
  let windowAt = 0;
  let sampledAt = 0;
  let lastReadMs = 0;
  let held = false;
  let printing = false;
  let composing = $state(false);
  let windowElapsed = 0;
  let ctx = $state.raw(activityContext(app.progress));
  let replayContext: ActivityContext | undefined;
  /** 从码头直接进入时核对包版本，装载旧存档时仍走原有重放逻辑。 */
  function packInfo(params: Json | undefined) {
    if (
      entry.id !== 'cards' ||
      !params ||
      typeof params !== 'object' ||
      Array.isArray(params) ||
      params.kind !== 'custom' ||
      typeof params.packId !== 'string'
    )
      return;
    const item = ctx.familyItem(params.packId);
    return item && item.ver === params.ver && item.familyId === app.family?.id
      ? familyPackInfo(item, ctx)
      : undefined;
  }
  const selectedPack = $derived(packInfo(entry.params));
  /** 暂存区显示实际包名，便于家庭包和内置包之间切换。 */
  function draftLabel(saved: ActivityRun) {
    const params = saved.params;
    if (saved.id === 'cards' && params && typeof params === 'object' && !Array.isArray(params)) {
      return (
        packInfo(params)?.title ??
        BUILTIN_PACKS.find((pack) => pack.id === params.packId)?.title ??
        '旧卡包'
      );
    }
    return formatActivityParamsLabel(saved.id, params);
  }
  let View = $state<Component<ActivityViewProps>>();
  let draft = $state.raw<ActivityRun>();
  let incompatibleId = $state<string>();
  let stashedDrafts = $state.raw<ActivityRun[]>([]);
  let exposures = $state.raw<Record<string, VariantExposure>>({});
  let pendingRestartConfig = $state.raw<
    { seed: number; params: Json; activityVer: number } | undefined
  >(undefined);
  const plainJson = <T,>(value: T): T => {
    if (value === null || value === undefined || typeof value !== 'object') return value;
    return JSON.parse(JSON.stringify($state.snapshot(value))) as T;
  };
  let viewMeaningfulAction = $state(false);
  let restartOpen = $state(false);
  let restartFromPause = $state(false);
  let restartError = $state('');
  let restarting = $state(false);
  let leaving = $state(false);
  let restartEpoch = 0;
  let restoringId = $state<string>();
  /** 切换家庭、成员、页面或局次后，旧事务不能拉起新局。 */
  function currentRequest(epoch: number) {
    return (
      app.route === entry &&
      app.repo === repo &&
      app.profile?.id === profile.id &&
      epoch === restartEpoch
    );
  }
  const CATEGORY_LABEL = {
    learn: '练本领',
    play: '去探险',
    create: '做作品',
    family: '全家一起',
  } as const;
  const durationText = (ms: number) =>
    ms % 60_000 ? `${Math.round(ms / 1000)} 秒` : `${ms / 60_000} 分钟`;
  let task = $state.raw<unknown>();
  let run = $state.raw<ActivityRun>();
  const retryEvidence = $derived(run?.retryEvidence);
  const restartMode = $derived(resolveActivityRestartMode(activity, retryEvidence !== undefined));
  const retryMessage = '成绩没有存好，点这里重新结算。';
  let result = $state<ActivityResult>();
  let resultConflict = $state(false);
  let resultSuspicious = $state(false);
  let summary = $state<{
    coins: number;
    freshBadgeIds: string[];
    newBadgeIds: string[];
  }>();
  let showcaseAdded = $state(false);
  let showcaseBusy = $state(false);
  let rank = $state<number>();
  let pending = $state<string>();
  let rejection = $state<string>();
  let blocked = $state<'empty' | 'invalid'>();
  let phase = $state<'loading' | 'ready' | 'run' | 'paused' | 'saving' | 'result'>('loading');
  const interactive = $derived(phase === 'run' && !app.rest && !restarting && !leaving);
  // 海岛保存期间沿用练习布局，避免即将卸载的键盘随版面重新栅格化。
  const islandSaving = $derived(activity?.id === 'islands' && phase === 'saving');
  let error = $state('');
  let loadErr = $state(false);
  let redirect = false;
  const canPlay = $derived(activity?.unlock(app.activityContext));
  const elapsed = $derived(run?.elapsedMs ?? 0);
  const limit = $derived(activityLimit(activity, run?.activityVer));
  const timedDraft =
    activity?.scoring === 'none' ||
    (activity?.scoring === 'creative' &&
      activity.id !== 'maze-draw' &&
      activity.durationMs !== undefined);
  const timeUp = $derived(timedDraft && elapsed >= limit);
  const pauseDialog = $derived(
    resolvePauseDialogState({
      error,
      hasRetryEvidence: retryEvidence !== undefined,
      timeUp,
      blocked,
    }),
  );

  /** 用活动版本和本机已同步内容打开玩法。 */
  async function load() {
    phase = 'loading';
    loadErr = false;
    error = '';
    const mountEpoch = restartEpoch;
    try {
      const [stored, items, module, stashMap, exposureMap] = await Promise.all([
        repo.getMeta(key),
        activity?.id === 'cards' ? repo.listFamilyItems('pack') : [],
        activity && ACTIVITY_VIEWS[activity.id]?.(),
        repo.getMeta(stashKey),
        repo.getVariantExposure(profile.id),
      ]);
      if (!currentRequest(mountEpoch)) return;
      const byId = new Map(items.map((item) => [item.id, item]));
      ctx = activityContext(app.progress, (id) => byId.get(id));
      // 入口过期时不移动当前存档，也不自动改进另一个包。
      if (
        entry.id === 'cards' &&
        entry.params &&
        typeof entry.params === 'object' &&
        !Array.isArray(entry.params) &&
        entry.params.kind === 'custom' &&
        !entry.resumeRunId &&
        (!selectedPack || selectedPack.locked)
      ) {
        loadErr = true;
        error = selectedPack?.locked || '这份家庭卡包已变更，请回码头重新选择。';
        return;
      }
      draft = stored;
      try {
        const saved = JSON.parse(sessionStorage.getItem(tabKey) ?? 'null') as ActivityRun | null;
        if (
          saved &&
          saved.profileId === profile.id &&
          saved.id === entry.id &&
          (!draft ||
            (draft.retryEvidence === undefined &&
              (saved.startedAt > draft.startedAt ||
                (saved.runId === draft.runId &&
                  (saved.retryEvidence !== undefined || saved.elapsedMs >= draft.elapsedMs)))))
        ) {
          if (!(await repo.runSyncStatus(saved.runId, profile.id))) draft = saved;
        }
      } catch {
        // IndexedDB 是主存档。
      }
      if (!currentRequest(mountEpoch)) return;
      let stashedList = readStashedList(stashMap, entry.id);
      // 断电前的标签页副本可能比本机存档更新。换包前先把它放回主槽，
      // 同一事务保留原有的其他局，防止后续清理标签页时丢失最后几道题。
      if (
        entry.id === 'cards' &&
        draft &&
        draft !== stored &&
        (draft.runId !== stored?.runId ||
          draft.elapsedMs > stored.elapsedMs ||
          (draft.lastActionAt ?? 0) > (stored.lastActionAt ?? 0))
      ) {
        const restored = await repo.activateStashedDraft(key, stashKey, entry.id, draft);
        if (!currentRequest(mountEpoch)) return;
        if (!restored.ok) {
          loadErr = true;
          error = '上次练习的存档有变化，请重新打开。';
          return;
        }
        stashedList = restored.stashedList;
      }
      if (entry.params !== undefined) {
        const matches = (s: ActivityRun) =>
          paramsEqual(entry.params, s.params) &&
          (entry.resumeRunId
            ? entry.resumeRunId === s.runId
            : entry.id !== 'islands' || s.activityVer === activity?.version);
        if (draft && !matches(draft)) {
          const matched = stashedList.find(matches);
          if (matched) {
            const swapped = await repo.activateStashedDraft(key, stashKey, entry.id, matched);
            if (!currentRequest(mountEpoch)) return;
            clearJournal();
            if (swapped.ok) {
              draft = swapped.draft;
              stashedList = swapped.stashedList;
            } else {
              stashedList = await repo.stashCurrentActivityDraft(
                key,
                stashKey,
                entry.id,
                draft.runId,
              );
              draft = undefined;
            }
          } else {
            stashedList = await repo.stashCurrentActivityDraft(
              key,
              stashKey,
              entry.id,
              draft.runId,
            );
            if (!currentRequest(mountEpoch)) return;
            clearJournal();
            draft = undefined;
          }
        } else if (!draft && stashedList.length) {
          const matched = stashedList.find(matches);
          if (matched) {
            const swapped = await repo.activateStashedDraft(key, stashKey, entry.id, matched);
            if (swapped.ok) draft = swapped.draft;
            stashedList = swapped.stashedList;
          }
        }
      } else if (!draft && stashedList.length === 1) {
        const only = stashedList[0]!;
        const swapped = await repo.activateStashedDraft(key, stashKey, entry.id, only);
        if (swapped.ok) draft = swapped.draft;
        stashedList = swapped.stashedList;
      }
      if (!currentRequest(mountEpoch)) return;
      stashedDrafts = stashedList;
      exposures = exposureMap ?? {};
      View = module?.default;
      if (entry.resumeRunId && draft?.runId !== entry.resumeRunId) {
        app.route = backRoute;
        return;
      }
      if (draft && activity) {
        const pending = await repo.pendingActivityPractice(profile.id, draft.runId);
        if (!currentRequest(mountEpoch)) return;
        draft = app.restoreActivityDraft(activity, draft, pending);
      }
      if (draft?.retryEvidence !== undefined && View) start(draft);
      else if (entry.fresh && View) start(entry.id === 'cards' ? draft : undefined);
      else if (entry.resume && View && (draft || (entry.id === 'islands' && entry.params)))
        start(draft);
    } catch {
      loadErr = true;
    } finally {
      if (phase === 'loading') phase = 'ready';
      pauseOnStart = false;
    }
  }

  /** 存档为一份完整的纯 JSON，可重放并继续同一局。 */
  async function checkpoint() {
    if (!run || phase === 'result' || !hasDraft()) return true;
    try {
      const saved = plainJson(phase === 'run' ? withTiming(run) : run);
      await repo.saveActivityDraft(key, saved);
      return true;
    } catch {
      error = retryEvidence !== undefined ? retryMessage : '暂时没存好，请再试一次。';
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
    if (!activity || !canPlay || app.rest || restoringId) return;
    if (draft && incompatibleId === draft.runId) {
      void keepDraftAndStart(draft);
      return;
    }
    const rawParams =
      pendingRestartConfig?.params ?? entry.params ?? activity.params?.(ctx, app.keyStats) ?? null;
    let initial: ActivityRun = saved
      ? plainJson(app.restoreActivityDraft(activity, saved))
      : {
          id: activity.id,
          ...app.newRun(),
          elapsedMs: 0,
          activityVer: pendingRestartConfig?.activityVer ?? activity.version,
          seed: pendingRestartConfig?.seed ?? crypto.getRandomValues(new Uint32Array(1))[0]!,
          params: plainJson(rawParams),
          payload: null,
        };
    const replay =
      activity.scoring === 'replay'
        ? prepareActivityReplay(activity, initial, app.progress, ctx.familyItem, app.family?.id)
        : null;
    const unavailable = activity.draftPolicy?.unavailable;
    if (unavailable?.submitted && saved && !replay && initial.retryEvidence !== undefined) {
      draft = initial;
      incompatibleId = initial.runId;
      error = unavailable.submitted;
      return;
    }
    if (activity.scoring === 'replay' && !replay && initial.retryEvidence === undefined) {
      if (saved && unavailable) incompatibleId = saved.runId;
      error = saved
        ? (unavailable?.draft ?? '这份旧存档打不开，可以重新开一局。')
        : '这局暂时不能开始。';
      return;
    }
    if (replay?.draftPatch) initial = { ...initial, ...plainJson(replay.draftPatch) };
    task = replay?.task ?? null;
    replayContext = replay?.ctx;
    pendingRestartConfig = undefined;
    viewMeaningfulAction = false;
    showcaseAdded = false;
    unlockAudio();
    app.activitySettled = activity.scoring === 'none' || activity.category === 'family';
    if (app.activitySettled) app.syncIfStale();
    result = summary = undefined;
    resultConflict = resultSuspicious = false;
    rank = undefined;
    pending = undefined;
    rejection = undefined;
    blocked = undefined;
    error = initial.retryEvidence !== undefined ? retryMessage : '';
    held = false;
    previousInput = undefined;
    openWindow(initial);
    if (initial.retryEvidence !== undefined) {
      // 把旧版标签页的交付标记补进共享草稿，以便其他窗口也只提供结算。
      journal();
      void checkpoint();
    }
  }

  /** 只有明确新开一局时才腾出主槽。标签页里较新的原稿也要先存好。 */
  async function keepDraftAndStart(saved: ActivityRun) {
    const epoch = ++restartEpoch;
    restoringId = saved.runId;
    try {
      await repo.saveActivityDraft(key, saved);
      if (!currentRequest(epoch)) return;
      const list = await repo.stashCurrentActivityDraft(key, stashKey, entry.id, saved.runId);
      if (!currentRequest(epoch)) return;
      if (!list.some((item) => item.runId === saved.runId)) {
        error = '上次练习的存档有变化，请重新打开。';
        return;
      }
      stashedDrafts = list;
      incompatibleId = undefined;
      draft = undefined;
      if (activity?.draftPolicy?.unavailable?.restartWithDefault && activity.params)
        pendingRestartConfig = {
          seed: crypto.getRandomValues(new Uint32Array(1))[0]!,
          activityVer: activity.version,
          params: activity.params(ctx, app.keyStats),
        };
      clearJournal();
    } catch {
      if (currentRequest(epoch)) error = '暂时没存好，请再试一次。';
      return;
    } finally {
      if (epoch === restartEpoch) restoringId = undefined;
    }
    start();
  }

  /** 整个准备页共享恢复锁，避免双击或同时按空格启动两份存档。 */
  async function resumeStashed(saved: ActivityRun) {
    if (!activity || !canPlay || app.rest || restoringId || phase !== 'ready' || loadErr) return;
    const epoch = ++restartEpoch;
    restoringId = saved.runId;
    try {
      const swapped = await repo.activateStashedDraft(key, stashKey, activity.id, saved);
      if (!currentRequest(epoch) || phase !== 'ready') return;
      stashedDrafts = swapped.stashedList;
      if (!swapped.ok || !swapped.draft) {
        error = '这一局已经完成，不需要再继续啦。';
        return;
      }
      clearJournal();
      const pending = await repo.pendingActivityPractice(profile.id, swapped.draft.runId);
      if (!currentRequest(epoch) || phase !== 'ready') return;
      draft = app.restoreActivityDraft(activity, swapped.draft, pending);
    } catch {
      if (currentRequest(epoch)) error = '暂时没法恢复刚才那局，请再试一次。';
      return;
    } finally {
      if (epoch === restartEpoch) restoringId = undefined;
    }
    start(draft);
  }

  async function handleRecordExposure(variantId: string, patch: Partial<VariantExposure>) {
    const next = await repo.recordVariantExposure(profile.id, variantId, patch);
    exposures = next;
  }

  function handleGetExposure(variantId: string) {
    return exposures[variantId];
  }

  async function resetToReady(discardAttempt: boolean) {
    const oldRun = run;
    if (!oldRun || !activity || retryEvidence !== undefined) return;
    const epoch = restartEpoch;
    const restartNow = activity.id === 'islands' || blocked === 'empty';
    if (discardAttempt) {
      await repo.discardIncompleteAttempt(oldRun.runId, key);
    } else {
      await repo.clearActivityDraft(key, oldRun.runId);
    }
    if (!currentRequest(epoch)) return;
    clearJournal();
    restartEpoch++;
    active.sample(performance.now(), false);
    held = false;
    draft = undefined;
    pendingRestartConfig = {
      seed: oldRun.seed,
      params: plainJson(oldRun.params),
      activityVer: oldRun.activityVer,
    };
    run = undefined;
    task = undefined;
    blocked = undefined;
    viewMeaningfulAction = false;
    error = '';
    phase = 'ready';
    // 海岛沿用选关页配置，未作答的超时局直接从头开始。
    if (restartNow && app.route === entry && app.profile?.id === profile.id) start();
  }

  async function forkCreativeDraft() {
    const oldRun = run;
    if (!oldRun || !activity || retryEvidence !== undefined) return;
    const epoch = restartEpoch;
    const meaningful = hasActivityAction(activity, oldRun.payload) || viewMeaningfulAction;
    if (meaningful && oldRun.payload !== null) {
      const title = extractCreativeDraftTitle(oldRun.payload);
      await repo.saveCreativeDraftCopy(profile.id, activity.id, {
        id: oldRun.runId,
        savedAt: Date.now(),
        ...(title ? { title } : {}),
        payload: plainJson(oldRun.payload),
      });
    }
    if (!currentRequest(epoch)) return;
    await repo.discardIncompleteAttempt(oldRun.runId, key);
    if (!currentRequest(epoch)) return;
    clearJournal();
    restartEpoch++;
    draft = undefined;
    app.dataRev++;
    const nextRun: ActivityRun = {
      id: activity.id,
      ...app.newRun(),
      elapsedMs: 0,
      activityVer: activity.version,
      seed: oldRun.seed,
      params: plainJson(oldRun.params),
      payload: null,
    };
    blocked = undefined;
    viewMeaningfulAction = false;
    error = '';
    held = false;
    previousInput = undefined;
    openWindow(nextRun);
  }

  function requestRestart(source: 'bar' | 'pause') {
    if (
      !canOpenRestart({
        rest: app.rest,
        phase,
        busy: phase === 'saving',
        leaving,
        composing,
        restartMode,
      }) ||
      restartOpen ||
      restarting ||
      restartMode === 'none'
    )
      return;
    const meaningful = hasActivityAction(activity, run?.payload ?? null) || viewMeaningfulAction;
    restartFromPause = source === 'pause';
    freeze();
    if (!meaningful) {
      restarting = true;
      void (restartMode === 'creative' ? forkCreativeDraft() : resetToReady(false))
        .catch(() => {
          error = '暂时不能重来，请再试一次。';
        })
        .finally(() => {
          restarting = false;
        });
      return;
    }
    restartError = '';
    restartOpen = true;
  }

  function cancelRestart() {
    if (restarting || leaving) return;
    restartOpen = false;
    restartError = '';
    if (!restartFromPause) resume();
  }

  async function confirmRestart() {
    if (restarting || leaving || restartMode === 'none') return;
    restartError = '';
    restarting = true;
    try {
      if (restartMode === 'creative') await forkCreativeDraft();
      else await resetToReady(true);
      restartOpen = false;
    } catch {
      restartError =
        restartMode === 'creative'
          ? '保存草稿副本失败，请再试一次。'
          : '清理刚才这局记录失败，请再试一次。';
    } finally {
      restarting = false;
    }
  }

  async function pinToShowcase(id: string) {
    if (showcaseBusy || !id) return;
    showcaseBusy = true;
    try {
      const ok = await app.addToShowcase(id);
      if (ok) showcaseAdded = true;
    } finally {
      showcaseBusy = false;
    }
  }

  /** 等待存档、清理空局或返回时都先停表、禁止输入。 */
  function freeze() {
    if (phase !== 'run') return;
    const focused = document.activeElement;
    previousInput =
      focused instanceof HTMLElement && playfield?.contains(focused) ? focused : undefined;
    if (run) run = withTiming({ ...run, elapsedMs: time() });
    phase = 'paused';
    active.sample(performance.now(), false);
  }

  /** 停表、存档，再允许外壳弹出护眼层。 */
  function pause() {
    if (phase !== 'run') return true;
    freeze();
    journal();
    return checkpoint();
  }

  /** 已暂停的界面原位继续，View 保持挂载；若处于结算重试态则直接重试结算。 */
  function resume() {
    if (
      app.rest ||
      phase !== 'paused' ||
      !run ||
      blocked ||
      restarting ||
      leaving ||
      !canRunActivity(viewport)
    )
      return;
    if (retryEvidence !== undefined) {
      void finish(retryEvidence);
      return;
    }
    unlockAudio();
    error = '';
    openWindow(run);
    void tick().then(() => {
      if (phase !== 'run' || app.rest || !playfield || document.querySelector('dialog[open]'))
        return;
      if (entry.id === 'islands') {
        playfield.focus({ preventScroll: true });
      } else if (!playfield.contains(document.activeElement)) {
        const target = previousInput?.isConnected ? previousInput : playfield;
        target.focus({ preventScroll: true });
      }
    });
  }

  /** 下一个计时窗沿用原稿、开局时间与之前的活跃区间。 */
  function openWindow(saved: ActivityRun) {
    const paused = saved.retryEvidence !== undefined || pauseOnStart || !canRunActivity(viewport);
    pauseOnStart = false;
    const reset = !paused && timedDraft && saved.elapsedMs >= limit;
    const activeIntervals = initialActive(saved.activeIntervals, saved.startedAt, saved.elapsedMs);
    run = {
      ...saved,
      elapsedMs: reset ? 0 : saved.elapsedMs,
      activeIntervals,
    };
    windowElapsed = run.elapsedMs;
    lastReadMs = run.elapsedMs;
    windowAt = Date.now();
    sampledAt = performance.now();
    active.sample(sampledAt, !paused && !held);
    phase = paused ? 'paused' : 'run';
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
    // 按键之后立刻切走时，存档时间也不能早于刚才已经交给玩法的动作时间。
    if (phase === 'run' && !held && canRunActivity(viewport))
      lastReadMs = Math.max(lastReadMs, activityTime(current, sampledAt, performance.now(), limit));
    return Math.max(current, lastReadMs);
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

  /** 不给纯浏览生成空记录，已选配置仍能从原入口恢复。 */
  function hasDraft() {
    if (retryEvidence !== undefined) return true;
    return (
      !!run &&
      blocked !== 'empty' &&
      (run.payload !== null || !!run.lastActionAt) &&
      shouldSaveActivityDraft(activity?.id, run.payload)
    );
  }

  /** 主动存档是明确意愿，Esc、失焦和离开页面则保留上一次有效操作时间。 */
  function saveAndPause() {
    if (run && activity?.scoring !== 'none' && shouldSaveActivityDraft(entry.id, run.payload))
      run = { ...run, lastActionAt: Date.now() };
    void pause();
  }

  /** 离开前清理当前活动存档，避免旧卡包或语言覆盖新局。 */
  async function discard() {
    if (phase === 'saving' || retryEvidence !== undefined) return;
    const epoch = restartEpoch;
    if (run) await repo.clearActivityDraft(key, run.runId);
    if (!currentRequest(epoch)) return;
    clearJournal();
    redirect = true;
  }

  /** 有答题进度时，换卡包沿用外壳的多参数存档机制。 */
  async function restart(params: Json) {
    if (!interactive || retryEvidence !== undefined) return;
    const epoch = restartEpoch;
    const preserve = entry.id === 'cards' && run && hasHarborProgress(entry.id, run.payload);
    if (preserve && paramsEqual(params, run?.params)) return;
    restarting = true;
    restartFromPause = false;
    try {
      if (preserve) {
        if (!(await pause())) return;
        redirect = true;
      } else {
        freeze();
        await discard();
      }
      if (currentRequest(epoch))
        app.route = {
          name: 'activity',
          id: entry.id,
          params: plainJson(params),
          fresh: true,
          back: entry.back,
        };
    } catch {
      if (currentRequest(epoch)) error = '暂时不能重来，请再试一次。';
    } finally {
      restarting = false;
    }
  }

  /** 由玩法提供安全点，护眼无需了解具体游戏过程。 */
  function update(payload: Json, safePoint = false) {
    if (!run || !interactive) return;
    const next = payload === run.payload ? payload : plainJson(payload);
    // 安全点和恢复时的同值刷新不改变最近练习顺序。按键数组只增不减，避免逐键序列化对比。
    const changed =
      next !== run.payload &&
      (Array.isArray(next) && Array.isArray(run.payload)
        ? next.length !== run.payload.length
        : !paramsEqual(next, run.payload));
    const acted = changed && hasHarborProgress(entry.id, next);
    run = { ...run, payload: next, ...(acted ? { lastActionAt: Date.now() } : {}) };
    redirect = false;
    if (safePoint) app.restAt(pause, resume);
  }

  /** 客户端判定和服务端重放调用相同版本。 */
  async function finish(payload: Json) {
    if (
      !activity ||
      !run ||
      app.rest ||
      restarting ||
      leaving ||
      blocked ||
      (phase !== 'run' && !(phase === 'paused' && retryEvidence !== undefined))
    )
      return;
    const myEpoch = restartEpoch;
    const cleanPayload = plainJson(retryEvidence !== undefined ? retryEvidence : payload);
    let submitted = plainJson({
      ...(phase === 'run' ? withTiming({ ...run, elapsedMs: time() }) : run),
      payload: cleanPayload,
    });
    if (
      retryEvidence === undefined &&
      activity.id === 'paper' &&
      dayStart(submitted.startedAt) !== dayStart(Date.now())
    ) {
      // 跨日续写的旧区间仍已计入护眼，今日奖励只使用今天的活跃区间。
      const midnight = dayStart(Date.now());
      const activeIntervals = (submitted.activeIntervals ?? []).flatMap(
        ([start, end]): [number, number][] =>
          end > midnight ? [[Math.max(start, midnight), end]] : [],
      );
      submitted = plainJson({
        ...submitted,
        startedAt: activeIntervals[0]?.[0] ?? Date.now(),
        elapsedMs: Math.min(
          limit,
          activeIntervals.reduce((sum, [a, b]) => sum + b - a, 0),
        ),
        activeIntervals,
      });
    }
    // 创作结算交付的是作品 ID，异常时仍须保留能继续编辑的原始草稿。
    run = activity.scoring === 'creative' ? { ...submitted, payload: run.payload } : submitted;
    windowElapsed = submitted.elapsedMs;
    windowAt = Date.now();
    active.sample(performance.now(), false);
    // 上一轮失败的提示只属于暂停页，重新提交时由新的结果决定是否再次提示。
    error = '';
    phase = 'saving';
    try {
      let context = replayContext ?? ctx;
      if (activity.scoring === 'creative' && activity.familyItems) {
        // 创作可能引用本局刚保存的纸条或章节。
        const groups = await Promise.all(
          Object.keys(activity.familyItems).map((type) => repo.listFamilyItems(type)),
        );
        const items = new Map(groups.flat().map((item) => [item.id, item]));
        context = activityContext(
          app.progress,
          (id) => items.get(id),
          {
            memberId: submitted.profileId,
            runId: submitted.runId,
          },
          submitted.startedAt,
        );
      }
      if (app.route !== entry || restartEpoch !== myEpoch) return;
      const viewing = activity.scoring === 'none';
      const checked = await settleActivity(
        activity,
        submitted,
        context,
        async (score) => {
          if (viewing) {
            await repo.clearActivityDraft(key, submitted.runId);
            return;
          }
          return app.finishActivity(activity, submitted, score, key, context);
        },
        (saved) => saved?.result,
      );
      if (app.route !== entry || restartEpoch !== myEpoch) return;
      if (checked.status === 'retry') {
        if (!viewing) run = { ...run, retryEvidence: checked.payload };
        phase = 'paused';
        error = viewing ? '暂时没存好，请再试一次。' : retryMessage;
        journal();
        await checkpoint();
        return;
      }
      if (checked.status !== 'saved') {
        const pendingError = activity.draftPolicy?.unavailable?.submitted;
        if (pendingError && retryEvidence !== undefined) {
          draft = run;
          incompatibleId = run?.runId;
          phase = 'ready';
          error = pendingError;
          return;
        }
        blocked =
          activity.scoring === 'replay' && retryEvidence === undefined ? checked.status : undefined;
        phase = 'paused';
        error = blocked ? '' : '这局还不能结算，请再试一次。';
        journal();
        await checkpoint();
        return;
      }
      const saved = checked.saved;
      clearJournal();
      if (saved) run = saved.run;
      summary = saved ? { coins: saved.coins, ...newActivityBadges(saved) } : undefined;
      resultConflict = saved?.conflict ?? false;
      resultSuspicious = saved?.suspicious ?? false;
      result = checked.result;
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
      if (app.route !== entry || restartEpoch !== myEpoch || phase === 'result') return;
      phase = 'paused';
      journal();
      error = '这局还不能结算，请再试一次。';
    }
  }

  /** 返回前尽量保存当前存档，任何存储异常都先写标签页保底但不阻断离开。 */
  async function leave(target: Route = backRoute) {
    if (app.rest || phase === 'saving' || restarting || leaving) return;
    const epoch = restartEpoch;
    leaving = true;
    if (!redirect && run && phase !== 'result') {
      freeze();
      try {
        if (!hasDraft()) await discard();
        else {
          journal();
          await checkpoint();
        }
      } catch {
        journal();
      }
    }
    if (!currentRequest(epoch)) return;
    redirect = true;
    app.route = target;
  }

  // 暂停、挑选卡包、结算和载入期间无需保留练习时钟。
  $effect(() =>
    practiceTicks(interactive && !held, 50, () => {
      if (!run || !interactive || held) return;
      if (!canRunActivity(viewport)) {
        void pause();
        return;
      }
      sampledAt = performance.now();
      const ms = active.sample(sampledAt, true);
      app.activeTick(ms);
      run = { ...run, elapsedMs: Math.min(limit, run.elapsedMs + Math.round(ms)) };
      // 玩法在时间到时主动交付，外壳的上限始终有效。
      if (run.elapsedMs >= limit) {
        if (timedDraft && !composing) {
          if (!app.restAt(pause, resume)) void pause();
        } else if (!activity?.durationMs) void finish(run.payload);
      }
    }),
  );

  onMount(() => {
    void load();
    const hide = () => {
      if (phase === 'loading' || restoringId || restarting) pauseOnStart = true;
      if (phase === 'run' && !printing && !redirect) void pause();
    };
    const resize = () => {
      wide = viewport.matches;
    };
    const beforePrint = () => {
      if (entry.id === 'paper') print(true);
    };
    const afterPrint = () => {
      if (printing) print(false);
    };
    window.addEventListener('beforeprint', beforePrint);
    window.addEventListener('afterprint', afterPrint);
    viewport.addEventListener('change', resize);
    const detachInactive = onActivityInterrupted(hide);
    return () => {
      restartEpoch++;
      window.removeEventListener('beforeprint', beforePrint);
      window.removeEventListener('afterprint', afterPrint);
      detachInactive();
      viewport.removeEventListener('change', resize);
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
      repo.runSyncInfo(id, profile.id),
      repo.listCoinRecords(profile.id),
    ])
      .then(([groups, sync, records]) => {
        if (!live) return;
        pending = sync?.status;
        rejection =
          sync?.status === 'rejected' ? routeBookGradeRejectionText(sync.reason) : undefined;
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
    const begin =
      phase === 'ready' &&
      !restoringId &&
      !loadErr &&
      canPlay &&
      View &&
      (event.key === ' ' || event.key === 'Enter');
    // 只为导航键检查顶层弹窗。输入框内可用 Esc 暂停，候选与对话框优先处理。
    if (
      (!begin && event.key !== 'Escape') ||
      restartOpen ||
      !plainShortcut(event) ||
      composing ||
      app.rest ||
      document.querySelector('dialog[open]')
    )
      return;
    if (begin) {
      const target = event.target as HTMLElement | null;
      if (target?.closest('button, input, textarea, select, [contenteditable]')) return;
      event.preventDefault();
      start(draft);
      return;
    }
    if (event.key !== 'Escape') return;
    event.preventDefault();
    if (phase === 'run') void pause();
    else void leave();
  }}
/>

<section
  class="screen on content-screen activity-screen"
  class:still={profile.settings.animations === false}
  style={lookStyle(activity?.id)}
  aria-label={activity?.title ?? '玩法'}
  inert={restartOpen}
>
  <PageHeader
    title={activity?.title ?? '出海玩法'}
    backLabel={backShortLabel}
    onBack={() => void leave()}
    busy={phase === 'saving' || !!app.rest || leaving || restarting}
  >
    <div class="activity-header-actions" class:island-saving={islandSaving}>
      {#if phase === 'run' || islandSaving}
        <button
          class="cap btn small pause"
          disabled={islandSaving}
          onclick={saveAndPause}
          aria-label="暂停并存档"
        >
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3v10M11 3v10" /></svg>
          <span>暂停并存档</span>
        </button>
        {#if restartMode !== 'none'}
          <button
            type="button"
            class="cap btn small desktop-restart"
            disabled={!!app.rest || composing || islandSaving}
            onclick={() => requestRestart('bar')}
          >
            <Icon name="restart" size={16} />
            <span>{restartMode === 'creative' ? '另开一份' : '这局重来'}</span>
          </button>
        {/if}
      {/if}
      <SyncChip />
    </div>
  </PageHeader>
  <main
    class="pagecol stage"
    class:centered={phase !== 'run' && phase !== 'result' && !islandSaving}
  >
    {#if recoverableItemTypes.length && (phase === 'ready' || phase === 'run')}
      <RejectedFamilyDrafts types={recoverableItemTypes} />
    {/if}
    {#if phase === 'loading'}
      <div class="launch loading" role="status">
        <div class="launch-art" aria-hidden="true">
          <span class="halo">
            {#if activity}<ActivityEmblem id={activity.id} size={112} />{/if}
          </span>
        </div>
        <div class="launch-copy">
          <span class="skel w40"></span>
          <span class="skel w70 tall"></span>
          <span class="skel w90"></span>
          <p class="desc">正在准备…</p>
        </div>
      </div>
    {:else if loadErr || !canPlay || !activity || !View}
      <div class="launch locked">
        <div class="launch-art" aria-hidden="true">
          <span class="halo">
            {#if activity}<ActivityEmblem id={activity.id} size={112} />{/if}
          </span>
          <span class="lock-badge"><Icon name="lock" size={26} /></span>
        </div>
        <div class="launch-copy">
          <p class="kind">{loadErr ? '出了点小状况' : '还没开放'}</p>
          <h1>{activity?.title ?? '出海玩法'}</h1>
          {#if loadErr}
            <p class="desc" role="alert">{error || '暂时打不开，点下面再试一次。'}</p>
          {:else}
            <p class="desc">{activity?.unlockHint ?? '这个玩法暂时打不开。'}</p>
            <p class="desc small">先回去上课，学会的键越多，开放的玩法越多。</p>
          {/if}
          <div class="launch-actions">
            {#if loadErr}
              <button class="cap btn primary big" onclick={load}>重新打开</button>
            {/if}
            <button
              class="cap btn"
              class:primary={!loadErr}
              class:big={!loadErr}
              onclick={() => void leave()}
            >
              <Icon name="back" size={18} />回{backShortLabel}
            </button>
          </div>
        </div>
      </div>
    {:else if phase === 'ready'}
      <div class="launch">
        <div class="launch-art" aria-hidden="true">
          <span class="fizz b1"></span><span class="fizz b2"></span><span class="fizz b3"></span>
          <span class="halo"><ActivityEmblem id={activity.id} size={112} /></span>
          <svg class="launch-wave" viewBox="0 0 400 40" preserveAspectRatio="none">
            <path d="M0 20q25-14 50 0t50 0t50 0t50 0t50 0t50 0t50 0t50 0V40H0Z" />
          </svg>
        </div>
        <div class="launch-copy">
          <p class="kind">{CATEGORY_LABEL[activity.category]}</p>
          <h1>{selectedPack?.title ?? activity.title}</h1>
          <p class="desc">
            {selectedPack
              ? '家庭卡包 · ' + selectedPack.count + ' 张 · ' + selectedPack.input
              : activity.desc}
          </p>
          <ul class="facts">
            {#if activity.durationMs}
              <li><Icon name="clock" size={15} />一局 {durationText(activity.durationMs)}</li>
            {/if}
            {#if activity.ranked && !selectedPack}<li>
                <Icon name="trophy" size={15} />进家庭榜
              </li>{/if}
            {#if activity.scoring === 'creative'}
              <li><Icon name="book" size={15} />作品会留下来</li>
            {/if}
            {#if activity.coins.dailyFullCap > 0}
              <li><ShellCoin size={18} />能赚贝壳币</li>
            {/if}
          </ul>
          <div class="launch-actions">
            {#if draft && incompatibleId === draft.runId}
              <button class="cap btn primary big" disabled={!!restoringId} onclick={() => start()}>
                新开一局 <kbd>空格</kbd>
              </button>
            {:else if entry.params !== undefined && !selectedPack && stashedDrafts.length > 0}
              <button class="cap btn primary big" disabled={!!restoringId} onclick={() => start()}>
                按本次建议开始（{formatActivityParamsLabel(activity.id, entry.params)}）
                <kbd>空格</kbd>
              </button>
            {:else if draft}
              <button class="cap btn" disabled={!!restoringId} onclick={() => start()}>
                新开一局
              </button>
              <button
                class="cap btn primary big"
                disabled={!!restoringId}
                onclick={() => start(draft)}
              >
                接着玩 <kbd>空格</kbd>
              </button>
            {:else}
              <button class="cap btn primary big" disabled={!!restoringId} onclick={() => start()}>
                开始 <kbd>空格</kbd>
              </button>
            {/if}
          </div>
          {#if stashedDrafts.length > 0 && (entry.params !== undefined || !draft || activity.id === 'cards')}
            <div class="launch-stashed" aria-label="未完成的练习">
              <span class="launch-stashed-label">未完成的练习</span>
              <div class="launch-stashed-btns">
                {#each stashedDrafts as stashed (stashed.runId)}
                  <button
                    class="cap btn small"
                    disabled={!!restoringId}
                    onclick={() => void resumeStashed(stashed)}
                  >
                    {restoringId === stashed.runId
                      ? '正在恢复…'
                      : entry.params !== undefined
                        ? '先接着玩 '
                        : '接着玩 '}
                    {draftLabel(stashed)}
                  </button>
                {/each}
              </div>
            </div>
          {/if}
        </div>
      </div>
    {:else if phase === 'result' && result && run && activity.id === 'islands'}
      {#await import('../../activities/islands/IslandResult.svelte') then m}
        <m.default {run} {result} {pending} {backRoute} coins={summary?.coins ?? 0} />
      {:catch}
        <button class="cap btn" onclick={() => leave()}>成绩已保存，回海岛</button>
      {/await}
    {:else if phase === 'result' && result}
      <div class="finish" class:won={result.passed}>
        <div class="finish-head">
          {#if result.passed}
            <svg class="burst" viewBox="0 0 200 60" aria-hidden="true">
              <path
                d="M20 40l6-12 6 12M60 18l4 8 8 2-8 3-4 8-3-8-8-3 8-2ZM150 14l4 8 8 2-8 3-4 8-3-8-8-3 8-2ZM176 44l5-10 5 10"
              />
            </svg>
          {/if}
          <ActivityEmblem id={activity.id} size={72} />
          <h1>{result.passed ? '这一局完成啦！' : '做得好，再试一局吧！'}</h1>
        </div>
        <div class="stats">
          {#if activity.scoring === 'replay'}
            <div class="stat"><b>{result.score}</b><span>分</span></div>
            <div class="stat"><b>{result.chars}</b><span>个字符</span></div>
          {/if}
          {#if summary?.coins}<div class="stat coin">
              <b><ShellCoin size={24} />+{summary.coins}</b><span>贝壳币</span>
            </div>{/if}
        </div>
        {#each summary?.freshBadgeIds ?? [] as badge (badge)}
          {@const [namespace, id] = badge.split(':')}
          <p class="prize">🎁 新收藏 · {COLLECTIONS.get(namespace!)?.rule.label(id!) ?? badge}</p>
        {/each}
        {#if run && activity.ranked && activity.scoring === 'replay' && (activity.rankEvidence?.(run) ?? true)}
          <p class="rank">{rank ? `🏆 本玩法家庭榜第 ${rank} 名` : '这局暂未上榜'}</p>
        {/if}
        {#if pending === 'pending'}<p class="muted">
            本局待同步
          </p>{:else if pending === 'rejected'}<p class="muted" role="status">
            {rejection ?? '本局成绩未获确认'}
          </p>{/if}
        {#if summary?.newBadgeIds?.length}
          {@const firstNewId = summary.newBadgeIds[0]!}
          {@const alreadyPinned = (app.profile?.showcase ?? []).includes(firstNewId)}
          {@const fullShowcase = (app.profile?.showcase ?? []).length >= SHOWCASE_LIMIT}
          <div class="new-badge-tip" role="status">
            <span>你得到了一枚新章</span>
            {#if showcaseAdded || alreadyPinned}
              <span class="badge-tip-done">已放到展示板</span>
            {:else if fullShowcase}
              <span class="badge-tip-note">展示板已放满 {SHOWCASE_LIMIT} 枚，可在勋章墙更换</span>
            {:else}
              <button
                type="button"
                class="cap btn small"
                disabled={showcaseBusy}
                onclick={() => void pinToShowcase(firstNewId)}
              >
                {showcaseBusy ? '正在放置…' : '放到展示板'}
              </button>
            {/if}
          </div>
        {/if}
        <div class="launch-actions">
          <button class="cap btn" onclick={() => void leave()}>{backButtonLabel}</button>
          {#if entry.back?.next}
            {@const next = entry.back.next}
            <button class="cap btn" onclick={() => start()}>
              {activity.scoring === 'none' ? '再看一眼' : '再玩一局'}
            </button>
            <button class="cap btn primary big" onclick={() => void leave(next.route)}>
              {next.label}
            </button>
          {:else}
            <button class="cap btn primary big" onclick={() => start()}>
              {activity.scoring === 'none' ? '再看一眼' : '再玩一局'}
            </button>
          {/if}
        </div>
      </div>
    {:else}
      {#key run?.runId}
        <div
          class="activity-view playfield"
          bind:this={playfield}
          tabindex="-1"
          inert={!interactive || restartOpen}
        >
          {#if retryEvidence === undefined}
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
              leave={() => void leave()}
              {discard}
              {restart}
              paused={!interactive}
              saving={islandSaving}
              checkpoint={run?.payload ?? null}
              {update}
              {finish}
              readingMode={app.profile?.settings.readingMode ?? 'short'}
              onForkDraft={restartMode === 'creative' ? forkCreativeDraft : undefined}
              recordExposure={handleRecordExposure}
              getExposure={handleGetExposure}
              onMeaningfulAction={() => (viewMeaningfulAction = true)}
            />
          {/if}
        </div>
      {/key}
      <ModalSheet
        open={phase === 'paused' &&
          wide &&
          !app.rest &&
          !restartOpen &&
          !leaving &&
          (!restarting || restartFromPause)}
        title={pauseDialog.heading}
        busy={restarting || leaving}
        onClose={() => void leave()}
      >
        <div class="paused paused-card">
          <ActivityEmblem id={activity.id} size={56} />
          {#if error}
            <p class="pause-error" role="alert">{error}</p>
          {:else if blocked === 'empty'}
            <p>时间到了，这次不算成绩。</p>
          {:else if blocked === 'invalid'}
            <p>答题记录对不上，可以重来或返回。</p>
          {:else if hasDraft()}
            <p>进度已经留好，随时可以回来。</p>
          {:else}
            <p>还没有需要保存的内容，可以继续或返回。</p>
          {/if}
          {#if pauseDialog.showResume}
            <button
              class="cap btn primary big"
              data-modal-focus
              disabled={leaving}
              onclick={resume}
            >
              {timeUp ? '接着下一段' : '继续'}
            </button>
          {/if}
          {#if pauseDialog.showRetry}
            <button
              class="cap btn primary big"
              data-modal-focus
              disabled={leaving}
              onclick={resume}
            >
              重新结算
            </button>
          {/if}
          {#if restartMode !== 'none'}
            <button
              type="button"
              class="cap btn"
              class:primary={!!blocked}
              data-modal-focus={blocked ? '' : undefined}
              disabled={restarting || leaving}
              onclick={() => requestRestart('pause')}
            >
              {restartMode === 'creative' ? '保留草稿，另开一份' : '这局重来'}
            </button>
          {/if}
          <button class="cap btn" disabled={restarting || leaving} onclick={() => void leave()}>
            {backButtonLabel}
          </button>
        </div>
      </ModalSheet>
      {#if phase === 'saving' && !islandSaving}<p role="status">正在保存成绩…</p>{/if}
    {/if}
    {#if phase === 'result' && resultConflict}
      <p role="status">这局已从另一个窗口交付，显示的是先保存的成绩。</p>
    {/if}
    {#if phase === 'result' && resultSuspicious}
      <p role="status">本局速度异常，成绩和奖励暂不计入。</p>
    {/if}
    {#if app.familyItemNotice}<p role="status">{app.familyItemNotice}</p>{/if}
    {#if error && !loadErr && (phase === 'ready' || phase === 'run')}<p role="alert">
        {error}
      </p>{/if}
  </main>
</section>
{#if islandSaving}<p class="island-save-status" role="status">正在保存成绩…</p>{/if}

<RestartDialog
  busy={restarting || leaving}
  open={restartOpen &&
    wide &&
    restartMode !== 'none' &&
    !app.rest &&
    phase !== 'saving' &&
    phase !== 'result'}
  title={restartMode === 'creative' ? '要保留草稿，另开一份吗？' : '想从头再试一次吗？'}
  message={restartMode === 'creative'
    ? '刚才写的草稿会先存到历史草稿里，不会丢掉，也不会删掉已保存的作品。'
    : '题目还是这份。刚才这一段不算成绩，也不会扣星星。'}
  cancelLabel={restartFromPause ? '回到暂停' : '接着练'}
  confirmLabel={restartMode === 'creative' ? '保留草稿，另开一份' : '从头再来'}
  error={restartError}
  onCancel={cancelRestart}
  onConfirm={confirmRestart}
/>

<style>
  .activity-screen {
    overflow-y: auto;
    background:
      linear-gradient(
        180deg,
        color-mix(in srgb, var(--act-tint) 75%, transparent) 0,
        transparent 320px
      ),
      transparent;
  }
  .still,
  .still :global(*) {
    animation: none !important;
  }
  .still :global(.cap) {
    transition: none;
  }
  .pause {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  .activity-header-actions {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }
  .desktop-restart {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 40px;
  }
  /* 保留窄屏顶栏的换行高度。 */
  .island-saving :is(.pause, .desktop-restart) {
    visibility: hidden;
  }
  .island-save-status {
    /* 提示随视口定位，避免窄屏滚动时移出可见范围或改变练习网格。 */
    position: fixed;
    inset-inline: 0;
    inset-block-end: max(8px, env(safe-area-inset-bottom));
    width: fit-content;
    max-width: calc(100% - 24px);
    margin-inline: auto;
    padding: 4px 10px;
    border-radius: 99px;
    background: var(--card);
    text-align: center;
    pointer-events: none;
  }
  .new-badge-tip {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 10px;
    padding: 8px 14px;
    border: 2px solid var(--ink);
    border-radius: 14px;
    background: color-mix(in srgb, var(--ring) 26%, var(--card));
    font-weight: 700;
  }
  .badge-tip-done {
    color: var(--good);
  }
  .badge-tip-note {
    font-size: 14px;
    color: var(--ink-soft);
  }
  .pause svg {
    width: 14px;
    height: 14px;
    stroke: currentColor;
    stroke-width: 3;
    stroke-linecap: round;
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
    padding: 24px 16px 48px;
    text-align: center;
  }
  .stage.centered {
    flex: 1;
    align-content: center;
    padding-bottom: 8vh;
  }
  .stage.centered .launch {
    margin-top: 0;
  }
  .launch.locked .halo {
    filter: grayscale(1);
    opacity: 0.6;
    animation: none;
  }
  .launch.locked .launch-art {
    background: repeating-linear-gradient(-45deg, #efe9dc 0 14px, #f6f1e6 14px 28px);
  }
  .lock-badge {
    position: absolute;
    top: calc(50% + 40px);
    left: calc(50% + 40px);
    display: grid;
    place-items: center;
    width: 54px;
    height: 54px;
    border: var(--bw) solid var(--ink);
    border-radius: 50%;
    background: var(--ring);
    box-shadow: 0 4px 0 var(--ink);
  }
  .desc.small {
    margin-top: -6px;
    font-size: 15px;
  }
  .launch.loading .halo {
    animation-duration: 1.6s;
  }
  .skel {
    display: block;
    height: 14px;
    border-radius: 99px;
    background: linear-gradient(90deg, #efe7d6 0 40%, #faf5ea 50%, #efe7d6 60%) 0 0 / 300% 100%;
    animation: shimmer 1.4s linear infinite;
  }
  .skel.tall {
    height: 38px;
    border-radius: 12px;
  }
  .w40 {
    width: 40%;
  }
  .w70 {
    width: 70%;
  }
  .w90 {
    width: 90%;
  }
  @keyframes shimmer {
    to {
      background-position: -150% 0;
    }
  }
  .activity-view {
    display: grid;
    justify-items: center;
    min-width: 0;
    width: 100%;
  }
  kbd {
    margin-left: 6px;
    padding: 1px 8px;
    border: 2px solid currentColor;
    border-radius: 8px;
    font: 800 13px var(--f-body);
    opacity: 0.85;
  }
  @media (pointer: coarse) {
    kbd {
      display: none;
    }
  }
  .big {
    font-size: 19px;
    padding: 13px 30px;
  }
  /* ---------- 开场 ---------- */
  .launch {
    display: grid;
    grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr);
    width: min(100%, 880px);
    overflow: hidden;
    border: var(--bw) solid var(--ink);
    border-radius: 30px;
    background: var(--card);
    box-shadow: 0 10px 0 var(--ink);
    margin-top: clamp(0px, 5vh, 48px);
    text-align: left;
    animation: pop 0.45s cubic-bezier(0.2, 1.4, 0.4, 1) both;
  }
  .launch-art {
    position: relative;
    display: grid;
    place-items: center;
    min-height: 300px;
    border-right: var(--bw) solid var(--ink);
    background:
      repeating-linear-gradient(
        -35deg,
        transparent 0 22px,
        color-mix(in srgb, #fff 22%, transparent) 22px 30px
      ),
      var(--act-tint);
  }
  .halo {
    display: grid;
    place-items: center;
    width: 176px;
    height: 176px;
    border: var(--bw) solid var(--ink);
    border-radius: 50%;
    background: #fff;
    box-shadow:
      0 0 0 12px color-mix(in srgb, #fff 55%, transparent),
      0 8px 0 12px color-mix(in srgb, var(--act-deep) 25%, transparent);
    animation: float 3.6s ease-in-out infinite;
  }
  .fizz {
    position: absolute;
    border: 2.5px solid var(--ink);
    border-radius: 50%;
    background: #fff9;
    animation: float 4s ease-in-out infinite;
  }
  .b1 {
    width: 26px;
    height: 26px;
    left: 14%;
    top: 16%;
  }
  .b2 {
    width: 14px;
    height: 14px;
    right: 16%;
    top: 24%;
    animation-delay: -1.3s;
  }
  .b3 {
    width: 18px;
    height: 18px;
    right: 22%;
    bottom: 24%;
    animation-delay: -2.4s;
  }
  .launch-wave {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    width: 100%;
    height: 34px;
  }
  .launch-wave path {
    fill: var(--act-deep);
    opacity: 0.35;
  }
  .launch-copy {
    display: grid;
    align-content: center;
    justify-items: start;
    gap: 12px;
    padding: clamp(22px, 4vw, 40px);
  }
  .kind {
    padding: 3px 12px;
    border-radius: 99px;
    background: var(--act-deep);
    color: #fff;
    font-size: 13px;
    font-weight: 800;
    letter-spacing: 0.08em;
  }
  .launch-copy h1 {
    font-family: var(--f-head);
    font-size: clamp(32px, 4.6vw, 46px);
    font-weight: 400;
    line-height: 1.1;
  }
  .desc {
    color: var(--ink-soft);
    font-size: 17px;
    line-height: 1.6;
  }
  .facts {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    padding: 0;
    list-style: none;
  }
  .facts li {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 4px 12px;
    border: 2px solid var(--ink);
    border-radius: 99px;
    background: color-mix(in srgb, var(--act-tint) 55%, #fff);
    font-size: 13.5px;
    font-weight: 700;
  }
  .launch-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px;
    margin-top: 6px;
  }
  .launch-stashed {
    width: 100%;
    display: grid;
    gap: 8px;
    margin-top: 4px;
    padding: 10px 12px;
    border: 2px dashed color-mix(in srgb, var(--ink) 32%, transparent);
    border-radius: 16px;
    background: color-mix(in srgb, var(--paper-2) 70%, #fff);
  }
  .launch-stashed-label {
    font-size: 13px;
    font-weight: 800;
    color: var(--ink-soft);
  }
  .launch-stashed-btns {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  /* ---------- 结算 ---------- */
  .finish {
    display: grid;
    justify-items: center;
    gap: 14px;
    width: min(100%, 560px);
    padding: 0 0 28px;
    overflow: hidden;
    border: var(--bw) solid var(--ink);
    border-radius: 30px;
    background: var(--card);
    box-shadow: 0 10px 0 var(--ink);
    animation: pop 0.45s cubic-bezier(0.2, 1.4, 0.4, 1) both;
  }
  .finish-head {
    position: relative;
    display: grid;
    justify-items: center;
    gap: 8px;
    width: 100%;
    padding: 26px 20px 20px;
    border-bottom: var(--bw) solid var(--ink);
    background: var(--act-tint);
  }
  .finish-head h1 {
    font-family: var(--f-head);
    font-size: clamp(26px, 4vw, 34px);
    font-weight: 400;
  }
  .burst {
    position: absolute;
    inset: 10px 10px auto;
    width: calc(100% - 20px);
    fill: #ffbe2e;
    stroke: var(--ink);
    stroke-width: 2.5;
    stroke-linejoin: round;
    animation: twinkle 1.6s ease-in-out infinite;
  }
  .stats {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 12px;
    padding: 0 20px;
  }
  .stat {
    display: grid;
    min-width: 108px;
    padding: 10px 16px;
    border: 2.5px solid var(--ink);
    border-radius: 18px;
    background: #fff;
  }
  .stat b {
    font-family: var(--f-num);
    font-size: 32px;
    line-height: 1;
  }
  .stat span {
    color: var(--ink-soft);
    font-size: 13px;
    font-weight: 700;
  }
  .coin {
    background: #fff1c2;
  }
  .coin b {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
  }
  .prize,
  .rank {
    padding: 6px 14px;
    border: 2px dashed var(--act-deep);
    border-radius: 12px;
    font-weight: 700;
  }
  .muted {
    color: var(--ink-soft);
  }
  .finish .launch-actions {
    justify-content: center;
  }
  /* ---------- 暂停 ---------- */
  .paused-card {
    margin-inline: auto;
    display: grid;
    justify-items: center;
    gap: 10px;
    width: min(100%, 360px);
    animation: pop 0.3s cubic-bezier(0.2, 1.4, 0.4, 1) both;
  }
  .paused-card p {
    color: var(--ink-soft);
  }
  .paused-card .pause-error {
    color: var(--bad);
    font-weight: 700;
    text-align: center;
  }
  .paused-card .btn {
    width: 100%;
  }
  @keyframes pop {
    from {
      opacity: 0;
      transform: scale(0.94) translateY(10px);
    }
  }
  @keyframes float {
    50% {
      transform: translateY(-8px);
    }
  }
  @keyframes twinkle {
    50% {
      opacity: 0.4;
      transform: scale(0.96);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .launch,
    .finish,
    .halo,
    .fizz,
    .burst,
    .paused-card {
      animation: none;
    }
  }
  @media (max-width: 720px) {
    .launch {
      grid-template-columns: 1fr;
    }
    .launch-art {
      min-height: 200px;
      border-right: 0;
      border-bottom: var(--bw) solid var(--ink);
    }
    .halo {
      width: 136px;
      height: 136px;
    }
  }
  @media (max-width: 700px) {
    .desktop-restart {
      display: none;
    }
  }
  @media (max-width: 560px) {
    .pause span {
      display: none;
    }
    .pause {
      padding-inline: 12px;
      margin-right: 4px;
    }
    .activity-screen {
      padding-inline: 12px;
    }
    .stage {
      padding-inline: 2px;
    }
  }
</style>
