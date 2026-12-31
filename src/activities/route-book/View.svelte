<!-- 领航员路书：修航线、写路书、按同图同起点重走与回执。by AI.Coding -->
<script lang="ts">
  import { onDestroy, tick } from 'svelte';
  import { SvelteMap, SvelteSet } from 'svelte/reactivity';
  import { beep } from '../../audio/sound';
  import { ahead, DIRECTIONS, type Pose } from '../maze/commands';
  import { walkable } from '../maze/logic';
  import type { ActivityViewProps, FamilyItem } from '../types';
  import ActivityEmblem from '../ActivityEmblem.svelte';
  import Avatar from '../../ui/components/Avatar.svelte';
  import EmptyState from '../../ui/components/EmptyState.svelte';
  import Icon from '../../ui/components/Icon.svelte';
  import SegTabs from '../../ui/components/SegTabs.svelte';
  import { AVATARS } from '../../ui/art';
  import { app } from '../../ui/state.svelte';
  import { copyText } from '../../ui/clipboard';
  import type { RejectedFamilyItem } from '../../store/db';
  import {
    buildRouteMap,
    getXiaobaDraft,
    lineEditDistance,
    readRouteBook,
    readRouteBookReceipt,
    repairHintLine,
    ROUTE_MAX_ITEMS,
    ROUTE_MAX_LINE_CHARS,
    ROUTE_MAX_LINES,
    ROUTE_MAX_NOTE_CHARS,
    ROUTE_MAX_TITLE_CHARS,
    ROUTE_RECEIPT_MAX_ITEMS,
    ROUTE_RULES_VER,
    traceRouteBook,
    XIAOBA_BROKEN_ROUTES,
    type RouteBookMode,
    type RouteBookReceiptRecord,
    type RouteBookRecord,
    type RouteMapKind,
    type RouteTraceResult,
  } from './logic';

  type TabId = 'repair' | 'author' | 'inbox';

  interface EditorDraft {
    title: string;
    lines: string[];
    mapSeed: number;
    mapKind: RouteMapKind;
    mode: RouteBookMode;
    rootId: string;
    rev: number;
    repairedFrom?: string[];
    targetMemberId: string;
  }

  interface SavedLocalDraft {
    id: string;
    savedAt: number;
    tab: 'repair' | 'author';
    draft: EditorDraft;
  }

  interface CheckpointState {
    tab: TabId;
    repair: EditorDraft;
    author: EditorDraft;
    selectedItemId: string;
    receiptNote: string;
  }

  const RECEIPT_SNIPPETS = [
    '照着你的路书安全到港啦！',
    '每一步都很清楚，一次就走通啦！',
    '走到一半遇到礁石啦，我们一起改改看？',
  ] as const;

  const QUICK_COMMANDS = [
    'go 1',
    'go 2',
    'go 3',
    'turn left',
    'turn right',
    'turn back',
    'jump',
  ] as const;

  let { runId, paused, checkpoint, compose, update, finish }: ActivityViewProps = $props();

  const memberId = $derived(app.profile?.id ?? 'local');
  const familyKey = $derived(app.family?.id ?? 'local');
  const legacyDraftStorageKey = $derived(`kids-typing:routebook-drafts:${familyKey}:${memberId}`);
  const stillMode = $derived(app.profile?.settings.animations === false);

  function createRepairDraft(seed = 0): EditorDraft {
    const x = getXiaobaDraft(seed);
    return {
      title: x.title,
      lines: [...x.brokenLines],
      mapSeed: x.mapSeed,
      mapKind: 'fix-xiaoba',
      mode: 'repair',
      rootId: `rb-${runId.slice(0, 8) || 'fix'}`,
      rev: 1,
      repairedFrom: [...x.brokenLines],
      targetMemberId: '',
    };
  }

  function createAuthorDraft(
    kind: 'starter' | 'turn' = 'starter',
    seed = 1,
    rootId?: string,
  ): EditorDraft {
    return {
      title: kind === 'starter' ? '我的海岛小路书' : '海湾绕礁航线',
      lines: ['go 2'],
      mapSeed: seed,
      mapKind: kind,
      mode: 'author',
      rootId: rootId ?? `rb-a-${(runId || 'draft').slice(0, 12)}`,
      rev: 1,
      targetMemberId: '',
    };
  }

  function sanitizeDraft(raw: unknown, fallback: EditorDraft): EditorDraft {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return fallback;
    const obj = raw as Record<string, unknown>;
    const mapKind: RouteMapKind =
      obj.mapKind === 'starter' || obj.mapKind === 'turn' || obj.mapKind === 'fix-xiaoba'
        ? obj.mapKind
        : fallback.mapKind;
    const mapSeed =
      typeof obj.mapSeed === 'number' && Number.isInteger(obj.mapSeed) && obj.mapSeed >= 0
        ? obj.mapSeed
        : fallback.mapSeed;
    const lines =
      Array.isArray(obj.lines) && obj.lines.length > 0
        ? obj.lines.filter((l): l is string => typeof l === 'string').slice(0, ROUTE_MAX_LINES)
        : [...fallback.lines];
    const repairedFrom = Array.isArray(obj.repairedFrom)
      ? obj.repairedFrom.filter((l): l is string => typeof l === 'string').slice(0, ROUTE_MAX_LINES)
      : undefined;
    return {
      title: typeof obj.title === 'string' ? obj.title : fallback.title,
      lines: lines.length ? lines : [...fallback.lines],
      mapSeed,
      mapKind,
      mode: obj.mode === 'repair' ? 'repair' : 'author',
      rootId: typeof obj.rootId === 'string' && obj.rootId ? obj.rootId : fallback.rootId,
      rev: typeof obj.rev === 'number' && Number.isInteger(obj.rev) && obj.rev >= 1 ? obj.rev : 1,
      ...(repairedFrom?.length && { repairedFrom }),
      targetMemberId: typeof obj.targetMemberId === 'string' ? obj.targetMemberId : '',
    };
  }

  function restoreCheckpoint(raw: unknown): CheckpointState {
    const defRepair = createRepairDraft(0);
    const defAuthor = createAuthorDraft('starter', 1);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return {
        tab: 'repair',
        repair: defRepair,
        author: defAuthor,
        selectedItemId: '',
        receiptNote: '',
      };
    }
    const obj = raw as Record<string, unknown>;
    const tab: TabId =
      obj.tab === 'author' || obj.tab === 'inbox' || obj.tab === 'repair' ? obj.tab : 'repair';
    return {
      tab,
      repair: sanitizeDraft(obj.repair, defRepair),
      author: sanitizeDraft(obj.author, defAuthor),
      selectedItemId: typeof obj.selectedItemId === 'string' ? obj.selectedItemId : '',
      receiptNote: typeof obj.receiptNote === 'string' ? obj.receiptNote : '',
    };
  }

  const savedState = $derived(restoreCheckpoint(checkpoint));
  const activeTab = $derived(savedState.tab);
  const currentEditor = $derived(activeTab === 'author' ? savedState.author : savedState.repair);
  const activeIsland = $derived(
    buildRouteMap(currentEditor.mapSeed, currentEditor.mapKind, ROUTE_RULES_VER),
  );
  const activeTrace = $derived(traceRouteBook(activeIsland, currentEditor.lines));
  // 家人的修订版也能沿用同一张海图，不能把它当作小八的原始错题。
  const activeXiaoba = $derived.by(() => {
    if (currentEditor.mode !== 'repair' || currentEditor.mapKind !== 'fix-xiaoba') return null;
    const original = getXiaobaDraft(currentEditor.mapSeed);
    return currentEditor.repairedFrom &&
      lineEditDistance(currentEditor.repairedFrom, original.brokenLines) === 0
      ? original
      : null;
  });
  const hintLine = $derived(
    activeXiaoba && !activeTrace.reachedGoal
      ? repairHintLine(activeXiaoba, currentEditor.lines)
      : null,
  );
  // 地图、回放和行内反馈都保留碰撞位置，同时指出该检查的指令。
  const repairGuidance = $derived.by(() => {
    const impact = activeTrace.deviatedLine;
    if (!activeXiaoba || hintLine === null || impact === null || impact === hintLine) return null;
    const detail = activeXiaoba.solutionLines[hintLine]?.startsWith('turn') ? '转向' : '步数';
    return `走到第 ${impact + 1} 行时撞礁。先检查第 ${hintLine + 1} 行的${detail}。`;
  });

  let items = $state.raw<(FamilyItem & { pending?: boolean })[]>([]);
  let unsentDrafts = $state.raw<RejectedFamilyItem[]>([]);
  let itemsLoaded = $state(false);
  let loadError = $state('');
  let refreshNonce = $state(0);
  let busy = $state(false);
  let statusNotice = $state('');
  let errorNotice = $state('');
  let focusedLine = $state(0);
  let lineInputs = $state<(HTMLInputElement | null)[]>([]);
  let showLocalDrafts = $state(false);
  let localDrafts = $state<SavedLocalDraft[]>([]);

  // 重放步进状态（支持平滑逐行演示和减弱动画静态展示）
  let replayTimer: ReturnType<typeof setInterval> | undefined;
  let replayActive = $state(false);
  let replayVisibleLines = $state<number | null>(null);

  // 收件箱重走状态
  let inboxReplayLines = $state<number | null>(null);
  let inboxReplayDoneFor = $state('');

  const otherMembers = $derived(app.profiles.filter((p) => p.id !== memberId));

  const parsedRoutes = $derived.by(() => {
    const list: {
      item: FamilyItem & { pending?: boolean };
      book: RouteBookRecord;
    }[] = [];
    for (const item of items) {
      if (item.deleted || item.type !== 'routebook') continue;
      const book = readRouteBook(item.json);
      if (book) list.push({ item, book });
    }
    return list.sort(
      (a, b) => b.item.createdAt - a.item.createdAt || a.item.id.localeCompare(b.item.id),
    );
  });

  const parsedReceipts = $derived.by(() => {
    const list: {
      item: FamilyItem & { pending?: boolean };
      receipt: RouteBookReceiptRecord;
    }[] = [];
    for (const item of items) {
      if (item.deleted || item.type !== 'routebook-receipt') continue;
      const receipt = readRouteBookReceipt(item.json);
      if (receipt) list.push({ item, receipt });
    }
    return list.sort((a, b) => b.item.createdAt - a.item.createdAt);
  });

  const routebookCount = $derived(parsedRoutes.length);
  const receiptCount = $derived(parsedReceipts.length);
  const quotaFull = $derived(routebookCount >= ROUTE_MAX_ITEMS);
  const receiptQuotaFull = $derived(receiptCount >= ROUTE_RECEIPT_MAX_ITEMS);
  const pendingCount = $derived(items.filter((i) => i.pending && !i.deleted).length);

  // 他人留下的路书 vs 自己写的路书（定向路书只进入指定收件人的收件箱）
  const familyRoutes = $derived(
    parsedRoutes.filter(
      (r) =>
        r.item.memberId !== memberId &&
        (!r.book.targetMemberId || r.book.targetMemberId === memberId),
    ),
  );
  const myRoutes = $derived(parsedRoutes.filter((r) => r.item.memberId === memberId));

  // 自己已经发过回执的 routeItemId 集合
  const myReceiptTargetIds = $derived(
    new SvelteSet(
      parsedReceipts.filter((r) => r.item.memberId === memberId).map((r) => r.receipt.routeItemId),
    ),
  );

  const unreadFamilyCount = $derived(
    familyRoutes.filter((r) => !myReceiptTargetIds.has(r.item.id)).length,
  );

  const inboxPool = $derived(familyRoutes.length ? familyRoutes : myRoutes);
  const selectedRouteEntry = $derived(
    inboxPool.find((r) => r.item.id === savedState.selectedItemId) ?? inboxPool[0] ?? null,
  );
  const selectedIsland = $derived(
    selectedRouteEntry
      ? buildRouteMap(
          selectedRouteEntry.book.mapSeed,
          selectedRouteEntry.book.mapKind,
          selectedRouteEntry.book.rulesVer,
        )
      : null,
  );
  const selectedTrace = $derived(
    selectedRouteEntry && selectedIsland
      ? traceRouteBook(selectedIsland, selectedRouteEntry.book.lines)
      : null,
  );

  // 按 rootId 分组我的版本历史，确保 v1/v2 各自关联对应的回执
  const myGroupedVersions = $derived.by(() => {
    const groups = new SvelteMap<string, typeof myRoutes>();
    for (const entry of myRoutes) {
      const list = groups.get(entry.book.rootId) ?? [];
      list.push(entry);
      groups.set(entry.book.rootId, list);
    }
    return [...groups.values()].map((versions) =>
      versions.sort((a, b) => b.book.rev - a.book.rev || b.item.createdAt - a.item.createdAt),
    );
  });

  const receiptsByRouteId = $derived.by(() => {
    const map = new SvelteMap<string, typeof parsedReceipts>();
    for (const r of parsedReceipts) {
      const list = map.get(r.receipt.routeItemId) ?? [];
      list.push(r);
      map.set(r.receipt.routeItemId, list);
    }
    return map;
  });

  // 判断当前编辑器是否满足保存条件
  const repairDiff = $derived(
    currentEditor.mode === 'repair' && currentEditor.repairedFrom
      ? lineEditDistance(currentEditor.repairedFrom, currentEditor.lines)
      : 0,
  );
  const hasSyntaxError = $derived(
    activeTrace.steps.some((s) => s.status === 'syntax-error') ||
      currentEditor.lines.some((l) => !l.trim()),
  );
  const titleChars = $derived([...currentEditor.title.trim()].length);
  const titleValid = $derived(titleChars >= 1 && titleChars <= ROUTE_MAX_TITLE_CHARS);
  const canSaveRoute = $derived.by(() => {
    if (paused || busy || quotaFull || !titleValid || hasSyntaxError) return false;
    if (currentEditor.mode === 'repair') {
      return activeTrace.reachedGoal && repairDiff >= 1 && repairDiff <= 2;
    }
    return currentEditor.lines.length >= 1 && currentEditor.lines.length <= ROUTE_MAX_LINES;
  });

  const savedThisRun = $derived(
    items.some((i) => i.id === runId && i.memberId === memberId && !i.deleted),
  );

  function parseSavedDraftCopy(copy: {
    id: string;
    savedAt: number;
    title?: string;
    payload: unknown;
  }): SavedLocalDraft | null {
    const raw = copy.payload;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const obj = raw as Record<string, unknown>;
    if (obj.draft && typeof obj.draft === 'object') {
      const tab = obj.tab === 'author' ? 'author' : 'repair';
      const fallback = tab === 'repair' ? createRepairDraft() : createAuthorDraft();
      return {
        id: copy.id,
        savedAt: copy.savedAt,
        tab,
        draft: sanitizeDraft(obj.draft, fallback),
      };
    }
    if (obj.repair || obj.author) {
      const tab = obj.tab === 'author' ? 'author' : 'repair';
      const fallback = tab === 'repair' ? createRepairDraft() : createAuthorDraft();
      const rawEditor = tab === 'author' ? obj.author : obj.repair;
      return {
        id: copy.id,
        savedAt: copy.savedAt,
        tab,
        draft: sanitizeDraft(rawEditor, fallback),
      };
    }
    return null;
  }

  async function loadUnifiedDrafts() {
    const repo = app.repo;
    if (!repo || !app.profile?.id) {
      localDrafts = [];
      return;
    }
    try {
      const legacyRaw = localStorage.getItem(legacyDraftStorageKey);
      if (legacyRaw) {
        const parsed = JSON.parse(legacyRaw);
        if (Array.isArray(parsed)) {
          for (const entry of parsed) {
            if (entry && typeof entry === 'object' && typeof entry.id === 'string') {
              await repo.saveCreativeDraftCopy(memberId, 'route-book', {
                id: entry.id,
                savedAt: typeof entry.savedAt === 'number' ? entry.savedAt : Date.now(),
                ...(typeof entry.draft?.title === 'string' && { title: entry.draft.title }),
                payload: entry as import('../types').Json,
              });
            }
          }
        }
        localStorage.removeItem(legacyDraftStorageKey);
      }
    } catch {
      // 忽略旧本地草稿迁移异常
    }
    try {
      const copies = await repo.listCreativeDraftCopies(memberId, 'route-book');
      localDrafts = copies.map(parseSavedDraftCopy).filter((d): d is SavedLocalDraft => d !== null);
    } catch {
      localDrafts = [];
    }
  }

  $effect(() => {
    void app.dataRev;
    void legacyDraftStorageKey;
    void loadUnifiedDrafts();
  });

  $effect(() => {
    void app.dataRev;
    void refreshNonce;
    const repo = app.repo;
    if (!repo) {
      itemsLoaded = true;
      return;
    }
    let live = true;
    void Promise.all([
      repo.listFamilyItems('routebook'),
      repo.listFamilyItems('routebook-receipt'),
      repo.listRejectedFamilyItems(memberId),
    ]).then(
      ([books, receipts, rejected]) => {
        if (!live) return;
        items = [...books, ...receipts];
        unsentDrafts = rejected.filter(
          ({ item }) => item.type === 'routebook' || item.type === 'routebook-receipt',
        );
        itemsLoaded = true;
        loadError = '';
      },
      () => {
        if (!live) return;
        loadError = '暂时没能读取路书记录。';
        itemsLoaded = true;
      },
    );
    return () => {
      live = false;
    };
  });

  /** 保留孩子原本输入的空格和文字；不完整内容仍可用原始数据复制。 */
  function unsentDraftText(item: FamilyItem): string {
    const book = readRouteBook(item.json);
    if (book) return [book.title, ...book.lines].join('\n');
    const receipt = readRouteBookReceipt(item.json);
    if (receipt && item.json && typeof item.json === 'object' && !Array.isArray(item.json)) {
      const note = item.json.note;
      return typeof note === 'string' && note ? note : receipt.followedLines.join('\n');
    }
    return JSON.stringify(item.json, null, 2);
  }

  /** 明示拒收原因并让作者决定何时再次发送。 */
  function unsentReason(reason: string) {
    if (reason === 'family item removed') return '原路书或回执已被移除。';
    if (reason === 'family item source changed') return '原路书版本与这份回执不匹配。';
    if (reason === 'family item source rejected') return '原路书未获确认，作者重新寄出后可以再试。';
    if (reason === 'routebook receipt already exists') return '这份路书已经收到过回执。';
    if (reason === 'family item conflict') return '云端已有另一份内容，请检查后再试。';
    return '原路书或回执未通过云端确认。';
  }

  /** 浏览器剪贴板不可用时，草稿原文仍可以手动选中复制。 */
  async function copyUnsent(item: FamilyItem) {
    statusNotice = (await copyText(unsentDraftText(item)))
      ? '已复制草稿。'
      : '请选中草稿原文手动复制。';
  }

  /** 重试失败留在草稿箱，等待作者检查原路书。 */
  async function retryUnsent(item: FamilyItem) {
    try {
      statusNotice = (await app.retryFamilyItem(item.id, item.ver))
        ? '已将这份草稿重新排入待发送。'
        : '现在无法重新发送，可以先复制草稿原文。';
    } catch {
      errorNotice = '草稿还在这台设备，可以稍后重试。';
    }
  }

  $effect(() => {
    if (paused) stopReplay();
  });

  onDestroy(() => stopReplay());

  function stopReplay() {
    if (replayTimer) {
      clearInterval(replayTimer);
      replayTimer = undefined;
    }
    replayActive = false;
  }

  function patchCheckpoint(patch: Partial<CheckpointState>, safePoint = true) {
    update({ ...savedState, ...patch } as unknown as import('../types').Json, safePoint);
  }

  function patchEditor(patch: Partial<EditorDraft>, safePoint = false) {
    const key = activeTab === 'author' ? 'author' : 'repair';
    const nextEditor = { ...currentEditor, ...patch };
    patchCheckpoint({ [key]: nextEditor } as Partial<CheckpointState>, safePoint);
  }

  function switchTab(nextTab: TabId) {
    if (paused || busy) return;
    stopReplay();
    replayVisibleLines = null;
    statusNotice = '';
    errorNotice = '';
    patchCheckpoint({ tab: nextTab }, true);
  }

  function memberName(id: string) {
    if (id === memberId) return app.profile?.name || '我';
    const p = app.profiles.find((entry) => entry.id === id);
    return p?.name || AVATARS[p?.avatar ?? '']?.label || '家人';
  }

  function memberAvatar(id: string) {
    return app.profiles.find((entry) => entry.id === id)?.avatar ?? '';
  }

  function prefersReducedMotion(): boolean {
    return (
      stillMode ||
      (typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
    );
  }

  /** 从同一起点回放当前编辑的路书，减弱动画下直接静态展示完整结果。 */
  function replayCurrentRoute() {
    if (paused) return;
    stopReplay();
    statusNotice = '';
    errorNotice = '';
    const total = currentEditor.lines.length;
    if (prefersReducedMotion() || total <= 1) {
      replayVisibleLines = null;
      if (activeTrace.reachedGoal) {
        beep('ok');
        statusNotice = '从起点出发，小八顺利到港啦！';
      } else if (activeTrace.deviatedLine !== null) {
        beep('bad');
        statusNotice =
          repairGuidance ?? `回放到第 ${activeTrace.deviatedLine + 1} 行偏航：${activeTrace.error}`;
      } else {
        beep('pop');
        statusNotice = `已走完 ${activeTrace.reachedStep} 步，离港口还差一点点。`;
      }
      patchCheckpoint({}, true);
      return;
    }

    replayActive = true;
    replayVisibleLines = 0;
    let step = 0;
    const stopAt = activeTrace.deviatedLine !== null ? activeTrace.deviatedLine + 1 : total;

    replayTimer = setInterval(() => {
      if (paused) {
        stopReplay();
        return;
      }
      step++;
      replayVisibleLines = step;
      if (step >= stopAt) {
        stopReplay();
        replayVisibleLines = null;
        if (activeTrace.reachedGoal) {
          beep('ok');
          statusNotice = '从同一起点重放完毕：小八安全抵达港口！';
        } else if (activeTrace.deviatedLine !== null) {
          beep('bad');
          statusNotice =
            repairGuidance ??
            `小八走到第 ${activeTrace.deviatedLine + 1} 行停住啦：${activeTrace.error}`;
        } else {
          beep('pop');
          statusNotice = `已重放完 ${activeTrace.reachedStep} 条指令，再加几步就能到港。`;
        }
        patchCheckpoint({}, true);
      } else {
        beep('pop');
      }
    }, 320);
  }

  /** 撞礁的位置和需要检查的转向可能相差一行。 */
  async function focusRouteLine() {
    const idx = hintLine ?? activeTrace.deviatedLine;
    if (idx === null) return;
    focusedLine = idx;
    await tick();
    const el = lineInputs[idx];
    el?.focus();
    el?.select();
  }

  function updateLine(index: number, value: string) {
    if (paused || busy) return;
    stopReplay();
    replayVisibleLines = null;
    statusNotice = '';
    errorNotice = '';
    const next = [...currentEditor.lines];
    next[index] = value.slice(0, ROUTE_MAX_LINE_CHARS);
    patchEditor({ lines: next }, false);
  }

  async function addLine(afterIndex?: number) {
    if (paused || busy || currentEditor.lines.length >= ROUTE_MAX_LINES) return;
    stopReplay();
    replayVisibleLines = null;
    const insertAt = afterIndex !== undefined ? afterIndex + 1 : currentEditor.lines.length;
    const next = [...currentEditor.lines];
    next.splice(insertAt, 0, '');
    patchEditor({ lines: next }, true);
    focusedLine = insertAt;
    await tick();
    lineInputs[insertAt]?.focus();
  }

  async function removeLine(index: number) {
    if (paused || busy || currentEditor.lines.length <= 1) return;
    stopReplay();
    replayVisibleLines = null;
    const next = currentEditor.lines.filter((_, i) => i !== index);
    patchEditor({ lines: next }, true);
    const nextFocus = Math.max(0, Math.min(index, next.length - 1));
    focusedLine = nextFocus;
    await tick();
    lineInputs[nextFocus]?.focus();
  }

  function applyQuickCommand(cmd: string) {
    if (paused || busy) return;
    const idx = Math.max(0, Math.min(focusedLine, currentEditor.lines.length - 1));
    const next = [...currentEditor.lines];
    next[idx] = cmd;
    stopReplay();
    replayVisibleLines = null;
    patchEditor({ lines: next }, true);
    lineInputs[idx]?.focus();
  }

  function onLineKeydown(e: KeyboardEvent, idx: number) {
    if (e.isComposing || paused) return;
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      replayCurrentRoute();
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      if (idx + 1 < currentEditor.lines.length) {
        focusedLine = idx + 1;
        lineInputs[idx + 1]?.focus();
      } else if (currentEditor.lines.length < ROUTE_MAX_LINES) {
        void addLine(idx);
      }
    }
  }

  /** 保留当前草稿进统一草稿箱，再另开一份新草稿，不删已保存路书。 */
  async function forkDraft() {
    if (paused || busy) return;
    stopReplay();
    replayVisibleLines = null;
    const tabKey = activeTab === 'author' ? 'author' : 'repair';
    const snapshot: SavedLocalDraft = {
      id: crypto.randomUUID(),
      savedAt: Date.now(),
      tab: tabKey,
      draft: {
        ...currentEditor,
        lines: [...currentEditor.lines],
        ...(currentEditor.repairedFrom && { repairedFrom: [...currentEditor.repairedFrom] }),
      },
    };
    if (app.repo && app.profile?.id) {
      try {
        await app.repo.saveCreativeDraftCopy(memberId, 'route-book', {
          id: snapshot.id,
          savedAt: snapshot.savedAt,
          ...(snapshot.draft.title ? { title: snapshot.draft.title } : {}),
          payload: snapshot as unknown as import('../types').Json,
        });
      } catch {
        errorNotice = '草稿暂时没存好，请再试一次。';
        return;
      }
    }
    localDrafts = [snapshot, ...localDrafts].slice(0, 20);

    if (tabKey === 'repair') {
      const nextSeed = (currentEditor.mapSeed + 1) % XIAOBA_BROKEN_ROUTES.length;
      patchCheckpoint({ repair: createRepairDraft(nextSeed) }, true);
    } else {
      const nextSeed = (currentEditor.mapSeed + 1) % 997;
      patchCheckpoint(
        {
          author: createAuthorDraft(
            currentEditor.mapKind === 'turn' ? 'turn' : 'starter',
            nextSeed,
            `rb-${crypto.randomUUID().slice(0, 12)}`,
          ),
        },
        true,
      );
    }
    errorNotice = '';
    statusNotice = '已把当前草稿放进草稿箱，并为你另开一份！';
  }

  function restoreLocalDraft(saved: SavedLocalDraft) {
    if (paused || busy) return;
    stopReplay();
    replayVisibleLines = null;
    patchCheckpoint(
      {
        tab: saved.tab,
        [saved.tab]: sanitizeDraft(
          saved.draft,
          saved.tab === 'repair' ? createRepairDraft() : createAuthorDraft(),
        ),
      } as Partial<CheckpointState>,
      true,
    );
    showLocalDrafts = false;
    statusNotice = `已找回草稿「${saved.draft.title || '未命名路书'}」。`;
  }

  function deleteLocalDraft(id: string) {
    localDrafts = localDrafts.filter((d) => d.id !== id);
    if (app.repo && app.profile?.id) {
      void app.repo.deleteCreativeDraftCopy(memberId, 'route-book', id);
    }
  }

  function switchAuthorMap(kind: 'starter' | 'turn', nextSeed?: number) {
    if (paused || busy) return;
    stopReplay();
    replayVisibleLines = null;
    const seed = nextSeed ?? currentEditor.mapSeed;
    patchEditor(
      {
        mapKind: kind,
        mapSeed: seed,
        mode: 'author',
        repairedFrom: undefined,
        rootId: `rb-${crypto.randomUUID().slice(0, 12)}`,
        rev: 1,
        title: kind === 'starter' ? '我的海岛小路书' : '海湾绕礁航线',
        lines: ['go 1'],
      },
      true,
    );
  }

  function switchXiaobaPuzzle(seed: number) {
    if (paused || busy) return;
    stopReplay();
    replayVisibleLines = null;
    patchCheckpoint({ repair: createRepairDraft(seed) }, true);
    statusNotice = '';
    errorNotice = '';
  }

  /** 保存不可变版本并完成本局结算（若同 runId 已存过则直接幂等结算）。 */
  async function saveRouteBook() {
    if (paused || busy || !canSaveRoute || !app.repo || !app.profile) return;
    const route = app.route;
    busy = true;
    errorNotice = '';
    statusNotice = '';
    try {
      const existing = (await app.repo.listFamilyItems('routebook')).find(
        (item) => item.id === runId && item.memberId === memberId && !item.deleted,
      );
      if (app.route !== route) return;

      if (!existing) {
        const record: RouteBookRecord = {
          kind: 'routebook',
          rootId: currentEditor.rootId,
          rev: currentEditor.rev,
          mapSeed: currentEditor.mapSeed,
          mapKind: currentEditor.mapKind,
          rulesVer: ROUTE_RULES_VER,
          title: currentEditor.title.trim(),
          lines: [...currentEditor.lines],
          mode: currentEditor.mode,
          ...(currentEditor.mode === 'repair' &&
            currentEditor.repairedFrom && { repairedFrom: [...currentEditor.repairedFrom] }),
          ...(currentEditor.targetMemberId &&
            currentEditor.targetMemberId !== memberId && {
              targetMemberId: currentEditor.targetMemberId,
            }),
          outcome: {
            reachedGoal: activeTrace.reachedGoal,
            reachedStep: activeTrace.reachedStep,
            totalLines: activeTrace.totalLines,
          },
        };
        if (!readRouteBook(record)) {
          errorNotice = '路书内容还不符合航行要求，再检查一下标题和指令吧。';
          return;
        }
        await app.saveFamilyItem({
          id: runId,
          type: 'routebook',
          json: record as unknown as import('../types').Json,
          deleted: false,
        });
      }
      if (app.route !== route) return;
      beep('ok');
      finish(runId);
    } catch {
      errorNotice = '路书暂时没存好，请再试一次。';
    } finally {
      busy = false;
    }
  }

  /** 在收件箱对家人或自己的路书严格逐行重走。 */
  function replayInboxRoute(entryId: string, trace: RouteTraceResult) {
    if (paused) return;
    stopReplay();
    const total = trace.totalLines;
    if (prefersReducedMotion() || total <= 1) {
      inboxReplayLines = null;
      inboxReplayDoneFor = entryId;
      beep(trace.reachedGoal ? 'ok' : 'pop');
      return;
    }
    replayActive = true;
    inboxReplayLines = 0;
    let step = 0;
    const stopAt = trace.deviatedLine !== null ? trace.deviatedLine + 1 : total;
    replayTimer = setInterval(() => {
      if (paused) {
        stopReplay();
        return;
      }
      step++;
      inboxReplayLines = step;
      if (step >= stopAt) {
        stopReplay();
        inboxReplayLines = null;
        inboxReplayDoneFor = entryId;
        beep(trace.reachedGoal ? 'ok' : 'pop');
      } else {
        beep('pop');
      }
    }, 300);
  }

  /** 发回一张绑定不可变版本快照的真实重走回执并结算。 */
  async function sendReceipt() {
    if (
      paused ||
      busy ||
      receiptQuotaFull ||
      !selectedRouteEntry ||
      !selectedTrace ||
      selectedRouteEntry.item.memberId === memberId ||
      !app.repo ||
      !app.profile
    )
      return;
    const noteText = savedState.receiptNote.trim();
    if ([...noteText].length > ROUTE_MAX_NOTE_CHARS) {
      errorNotice = `回执留言最多 ${ROUTE_MAX_NOTE_CHARS} 个字。`;
      return;
    }
    const route = app.route;
    busy = true;
    errorNotice = '';
    try {
      const existing = (await app.repo.listFamilyItems('routebook-receipt')).find(
        (item) => item.id === runId && item.memberId === memberId && !item.deleted,
      );
      if (app.route !== route) return;

      if (!existing) {
        const receipt: RouteBookReceiptRecord = {
          kind: 'routebook-receipt',
          routeItemId: selectedRouteEntry.item.id,
          rootId: selectedRouteEntry.book.rootId,
          routeRev: selectedRouteEntry.book.rev,
          authorId: selectedRouteEntry.item.memberId,
          followedLines: [...selectedRouteEntry.book.lines],
          reachedGoal: selectedTrace.reachedGoal,
          reachedStep: selectedTrace.reachedStep,
          note: noteText || (selectedTrace.reachedGoal ? '照着路书到港啦！' : '我重走了一遍！'),
        };
        await app.saveFamilyItem({
          id: runId,
          type: 'routebook-receipt',
          json: receipt as unknown as import('../types').Json,
          deleted: false,
        });
      }
      if (app.route !== route) return;
      beep('ok');
      finish(runId);
    } catch {
      errorNotice = '回执暂时没发出去，请再试一次。';
    } finally {
      busy = false;
    }
  }

  /** 基于某一历史不可变版本开出下一修订版（v+1），不覆盖旧版。 */
  function startNewVersionFrom(entry: { item: FamilyItem; book: RouteBookRecord }) {
    if (paused || busy) return;
    const siblings = myRoutes.filter((r) => r.book.rootId === entry.book.rootId);
    const maxRev = siblings.reduce((m, r) => Math.max(m, r.book.rev), entry.book.rev);
    patchCheckpoint(
      {
        tab: 'author',
        author: {
          title: entry.book.title,
          lines: [...entry.book.lines],
          mapSeed: entry.book.mapSeed,
          mapKind: entry.book.mapKind,
          mode: 'author',
          rootId: entry.book.rootId,
          rev: maxRev + 1,
          targetMemberId: entry.book.targetMemberId ?? '',
        },
      },
      true,
    );
    statusNotice = `已载入第 ${entry.book.rev} 版，保存后将成为第 ${maxRev + 1} 版（旧版本和回执都会保留）。`;
  }

  /** 收件人将偏航的家人路书载入修图区，只改 1–2 行修复它。 */
  function startRepairFromFamily(entry: { item: FamilyItem; book: RouteBookRecord }) {
    if (paused || busy) return;
    patchCheckpoint(
      {
        tab: 'repair',
        repair: {
          title: `${entry.book.title.slice(0, 24)}（修好啦）`,
          lines: [...entry.book.lines],
          mapSeed: entry.book.mapSeed,
          mapKind: entry.book.mapKind,
          mode: 'repair',
          rootId: `rb-${crypto.randomUUID().slice(0, 12)}`,
          rev: 1,
          repairedFrom: [...entry.book.lines],
          targetMemberId: entry.item.memberId !== memberId ? entry.item.memberId : '',
        },
      },
      true,
    );
    statusNotice = '已载入这份偏航路书，试试只改 1 条指令帮它到港！';
  }

  /** 根据可见步数截取要画的路径点和偏航点（支持动画步进或全量静态）。 */
  function sliceTraceDisplay(
    island: { start: Pose },
    trace: RouteTraceResult,
    visibleLines: number | null,
  ) {
    if (visibleLines === null) {
      return {
        points: trace.path,
        pose: trace.finalPose,
        deviatedPose: trace.deviatedPose,
        reachedGoal: trace.reachedGoal,
        activeLine: trace.deviatedLine,
      };
    }
    const points: Pose[] = [{ ...island.start }];
    let pose: Pose = { ...island.start };
    let deviatedPose: Pose | null = null;
    for (let i = 0; i < Math.min(visibleLines, trace.steps.length); i++) {
      const s = trace.steps[i]!;
      points.push(...s.points);
      pose = s.endPose;
      if (s.deviatedPose) {
        deviatedPose = s.deviatedPose;
        break;
      }
    }
    return {
      points,
      pose,
      deviatedPose,
      reachedGoal: visibleLines >= trace.totalLines && trace.reachedGoal,
      activeLine: visibleLines > 0 ? visibleLines - 1 : 0,
    };
  }

  function toPolylinePoints(points: readonly Pose[]): string {
    return points.map((p) => `${p.x * 44 + 22},${p.y * 44 + 22}`).join(' ');
  }

  const activeDisplay = $derived(sliceTraceDisplay(activeIsland, activeTrace, replayVisibleLines));
  const inboxDisplay = $derived(
    selectedIsland && selectedTrace
      ? sliceTraceDisplay(selectedIsland, selectedTrace, inboxReplayLines)
      : null,
  );

  function mapKindLabel(kind: RouteMapKind): string {
    if (kind === 'starter') return '5×5 入门航线';
    if (kind === 'turn') return '6×6 转向航线';
    return '6×6 小八求助图';
  }

  function describeTraceStatus(
    island: ReturnType<typeof buildRouteMap>,
    trace: RouteTraceResult,
  ): string {
    if (trace.reachedGoal) {
      return `从第 ${island.start.y + 1} 行第 ${island.start.x + 1} 列出发，共 ${trace.totalLines} 条指令顺利抵达港口！`;
    }
    if (trace.deviatedLine !== null) {
      return `第 ${trace.deviatedLine + 1} 行偏航：${trace.error ?? '路线走偏啦'}`;
    }
    const nextWalkable = walkable(island, ahead(trace.finalPose));
    return `走了 ${trace.reachedStep} / ${trace.totalLines} 步，小八停在第 ${trace.finalPose.y + 1} 行第 ${trace.finalPose.x + 1} 列，朝${DIRECTIONS[trace.finalPose.facing]?.label}，前方${nextWalkable ? '还能继续走' : '是海水或礁石'}。`;
  }
</script>

{#snippet mapBoard(
  island: ReturnType<typeof buildRouteMap>,
  display: ReturnType<typeof sliceTraceDisplay>,
  label: string,
)}
  <div class="rb-map-head" aria-hidden="true">
    <span class="rb-chart-tag">{label}</span>
    <svg viewBox="0 0 24 24" width="22" height="22">
      <circle cx="12" cy="12" r="9.5" fill="#fffdf8" stroke="#2a2838" stroke-width="2.2" />
      <path
        d="M12 5l2.4 6.2L12 19l-2.4-7.8Z"
        fill="var(--act-deep)"
        stroke="#2a2838"
        stroke-width="1.5"
        stroke-linejoin="round"
      />
      <circle cx="12" cy="12" r="2" fill="#fffdf8" />
    </svg>
  </div>

  <svg
    class="rb-map-svg"
    viewBox={`-18 -18 ${island.size * 44 + 36} ${island.size * 44 + 36}`}
    aria-hidden="true"
  >
    {#each island.floor as land, i (i)}
      {@const gx = i % island.size}
      {@const gy = Math.floor(i / island.size)}
      {@const x = gx * 44}
      {@const y = gy * 44}
      {@const isStart = gx === island.start.x && gy === island.start.y}
      {@const isExit = i === island.exit}
      <g transform={`translate(${x} ${y})`}>
        {#if land}
          <rect
            x="2.5"
            y="2.5"
            width="39"
            height="39"
            rx="8"
            fill={isExit ? '#b8ebc5' : isStart ? '#e2f4ff' : '#fcebbd'}
            stroke="#2a2838"
            stroke-width="2.4"
          />
          <path
            d="M8 7h28"
            stroke="#fffdf8"
            stroke-width="2"
            stroke-linecap="round"
            opacity="0.6"
          />
          {#if isStart}
            <circle
              cx="22"
              cy="22"
              r="11"
              fill="none"
              stroke="var(--act-deep)"
              stroke-width="1.8"
              stroke-dasharray="3 3"
            />
          {/if}
          {#if isExit}
            <path
              d="M15 35V10h15l-5 6 5 6H15"
              fill="var(--pinky)"
              stroke="#2a2838"
              stroke-width="2.2"
              stroke-linejoin="round"
            />
          {/if}
        {:else}
          <path
            d="M7 26q7-4.5 14 0t14 0"
            stroke="#3997a3"
            stroke-width="2.2"
            fill="none"
            stroke-linecap="round"
            opacity="0.7"
          />
          {#if (gx + gy) % 2 === 1}
            <path
              d="M15 21l5-8 5 8Z"
              fill="#8eb7c4"
              stroke="#2a2838"
              stroke-width="1.8"
              stroke-linejoin="round"
            />
          {/if}
        {/if}
      </g>
    {/each}

    {#if display.points.length > 1}
      <polyline
        points={toPolylinePoints(display.points)}
        fill="none"
        stroke={display.deviatedPose ? 'var(--act-deep)' : '#2fae6b'}
        stroke-width="4.5"
        stroke-linecap="round"
        stroke-linejoin="round"
        opacity="0.88"
      />
      {#each display.points as pt, idx (`${pt.x}-${pt.y}-${idx}`)}
        <circle
          cx={pt.x * 44 + 22}
          cy={pt.y * 44 + 22}
          r="3.2"
          fill="#fffdf8"
          stroke="#2a2838"
          stroke-width="1.6"
        />
      {/each}
    {/if}

    {#if display.deviatedPose}
      {@const fx = display.pose.x * 44 + 22}
      {@const fy = display.pose.y * 44 + 22}
      {@const dx = display.deviatedPose.x * 44 + 22}
      {@const dy = display.deviatedPose.y * 44 + 22}
      {#if fx !== dx || fy !== dy}
        <line
          x1={fx}
          y1={fy}
          x2={dx}
          y2={dy}
          stroke="var(--bad)"
          stroke-width="4"
          stroke-dasharray="5 5"
          stroke-linecap="round"
        />
      {/if}
      <g transform={`translate(${dx} ${dy})`}>
        <circle cx="0" cy="0" r="15" fill="#ffd9dc" stroke="var(--bad)" stroke-width="2.6" />
        <path d="M-6-6 6 6M6-6-6 6" stroke="var(--bad)" stroke-width="3.6" stroke-linecap="round" />
      </g>
    {/if}

    <!-- 小八当前位置与朝向 -->
    <g transform={`translate(${display.pose.x * 44 + 22} ${display.pose.y * 44 + 22})`}>
      {#if display.reachedGoal}
        <circle cx="0" cy="0" r="19" fill="none" stroke="var(--ring)" stroke-width="3" />
      {/if}
      <path
        d="M-12 4q-4 3-3 8 3 5 8 0 4 5 8 0 5 5 8-1 5 2 6-3l-3-6q1-14-12-14T-12 4z"
        fill="#c4a6f3"
        stroke="#2a2838"
        stroke-width="2.2"
      />
      <circle cx="-4" cy="1" r="1.8" fill="#2a2838" />
      <circle cx="4" cy="1" r="1.8" fill="#2a2838" />
      <path
        d="M-5-13 0-20l5 7z"
        fill="#ff7b6b"
        stroke="#2a2838"
        stroke-width="1.8"
        stroke-linejoin="round"
        transform={`rotate(${display.pose.facing * 90})`}
      />
    </g>
  </svg>
{/snippet}

{#snippet emptyChartArt()}
  <svg
    class="rb-empty-art"
    viewBox="0 0 180 96"
    aria-hidden="true"
    fill="none"
    stroke="var(--ink)"
    stroke-width="3"
    stroke-linecap="round"
    stroke-linejoin="round"
  >
    <path d="M22 76q28-12 58 0t78 0" stroke="var(--act-deep)" opacity=".55" />
    <rect x="44" y="18" width="92" height="54" rx="10" fill="var(--card)" />
    <path d="M58 34h26m-26 12h42" stroke="var(--act-deep)" />
    <path d="M116 56V32h14l-4 5 4 5h-14" fill="var(--pinky)" />
    <circle cx="66" cy="57" r="4" fill="var(--ring)" />
  </svg>
{/snippet}

<div class="cap rb-wrap" class:still={stillMode}>
  <header class="rb-hud">
    <div class="rb-brand">
      <span class="rb-emblem"><ActivityEmblem id="route-book" size={34} /></span>
      <div class="rb-brand-copy">
        <strong class="rb-title">领航员路书</strong>
        <span class="rb-sub">写清楚每一步，小八和家人就能照着走</span>
      </div>
    </div>
    {#if activeTab !== 'inbox'}
      <div class="rb-chips" aria-label="航线状态">
        <span class="rb-chip rb-chip-kind">{mapKindLabel(currentEditor.mapKind)}</span>
        <span class="rb-chip">
          执行 <b class="rb-num">{activeTrace.reachedStep}/{activeTrace.totalLines}</b> 步
        </span>
        <span
          class="rb-chip"
          class:rb-chip-good={activeTrace.reachedGoal}
          class:rb-chip-bad={activeTrace.deviatedLine !== null}
        >
          {activeTrace.reachedGoal
            ? '已到港'
            : activeTrace.deviatedLine !== null
              ? `第 ${activeTrace.deviatedLine + 1} 行偏航`
              : '未到港'}
        </span>
      </div>
    {:else}
      <div class="rb-chips" aria-label="家庭路书数量">
        <span class="rb-chip">路书 <b class="rb-num">{routebookCount}</b>/{ROUTE_MAX_ITEMS}</span>
        <span class="rb-chip">回执 <b class="rb-num">{receiptCount}</b></span>
      </div>
    {/if}
  </header>

  <SegTabs
    mode="tabs"
    variant="track"
    size="md"
    idPrefix="rb-tab-"
    controlsPrefix="rb-panel-"
    ariaLabel="路书模式"
    value={activeTab}
    onChange={(id) => switchTab(id as TabId)}
    items={[
      { id: 'repair', label: '帮小八修路书' },
      { id: 'author', label: '自己写路书' },
      { id: 'inbox', label: '收件箱与回执', badge: unreadFamilyCount },
    ]}
  />

  {#if quotaFull}
    <div class="rb-banner rb-banner-warn" role="alert">
      家庭路书仓库快装满啦（已存 {routebookCount}/{ROUTE_MAX_ITEMS} 份），请先请家长在家长区清理旧路书，再保存新版本。
    </div>
  {:else if pendingCount > 0}
    <div class="rb-banner" role="status">
      有 {pendingCount} 份路书或回执已先存在本机，联网后会自动同步给家人。
    </div>
  {/if}

  {#if unsentDrafts.some(({ item }) => item.memberId === memberId)}
    <details class="rb-banner rb-banner-warn">
      <summary>未发送的本机草稿</summary>
      {#each unsentDrafts.filter(({ item }) => item.memberId === memberId) as { item, reason } (`${item.id}:${item.ver}`)}
        <div class="rb-unsent-draft">
          <strong>{item.type === 'routebook' ? '路书' : '回执'}</strong>
          <p>{unsentReason(reason)}</p>
          <pre>{unsentDraftText(item)}</pre>
          <div class="rb-draft-btns">
            <button
              type="button"
              class="cap btn small"
              disabled={paused || busy}
              onclick={() => void copyUnsent(item)}
            >
              复制原文
            </button>
            <button
              type="button"
              class="cap btn small"
              disabled={paused || busy}
              onclick={() => void retryUnsent(item)}
            >
              重新发送
            </button>
          </div>
        </div>
      {/each}
    </details>
  {/if}

  {#if activeTab !== 'inbox'}
    <div
      id={`rb-panel-${activeTab}`}
      role="tabpanel"
      aria-labelledby={`rb-tab-${activeTab}`}
      class="rb-workspace"
    >
      <!-- 左栏：SVG 海岛航图 -->
      <section class="rb-map-stage" aria-label="海岛航图">
        {@render mapBoard(
          activeIsland,
          activeDisplay,
          activeTab === 'repair' ? '小八求助航图' : mapKindLabel(currentEditor.mapKind),
        )}

        {#if activeTab === 'repair'}
          <div class="rb-map-tools" aria-label="切换小八的求助草稿">
            {#each XIAOBA_BROKEN_ROUTES as puzzle, idx (puzzle.id)}
              <button
                type="button"
                class="cap btn small rb-tool-btn"
                class:is-selected={currentEditor.mapSeed === puzzle.mapSeed &&
                  currentEditor.mapKind === 'fix-xiaoba'}
                disabled={paused || busy}
                onclick={() => switchXiaobaPuzzle(puzzle.mapSeed)}
              >
                草稿 {idx + 1}
              </button>
            {/each}
          </div>
        {:else}
          <div class="rb-map-tools" aria-label="选择航图大小">
            <button
              type="button"
              class="cap btn small rb-tool-btn"
              class:is-selected={currentEditor.mapKind === 'starter'}
              disabled={paused || busy}
              onclick={() => switchAuthorMap('starter')}
            >
              5×5 入门
            </button>
            <button
              type="button"
              class="cap btn small rb-tool-btn"
              class:is-selected={currentEditor.mapKind === 'turn'}
              disabled={paused || busy}
              onclick={() => switchAuthorMap('turn')}
            >
              6×6 多转向
            </button>
            <button
              type="button"
              class="cap btn small rb-tool-btn"
              disabled={paused || busy}
              onclick={() =>
                switchAuthorMap(
                  currentEditor.mapKind === 'turn' ? 'turn' : 'starter',
                  (currentEditor.mapSeed + 1) % 997,
                )}
            >
              换一张图
            </button>
          </div>
        {/if}

        <p class="rb-place" class:err={activeTrace.deviatedLine !== null} role="status">
          {repairGuidance ?? describeTraceStatus(activeIsland, activeTrace)}
        </p>
      </section>

      <!-- 右栏：指令列表与编辑台 -->
      <section class="rb-console cap" aria-label="路书指令列表">
        <div class="rb-title-row">
          <label for="rb-title-input">路书名字</label>
          <span class="rb-count">{titleChars}/{ROUTE_MAX_TITLE_CHARS}</span>
        </div>
        <input
          id="rb-title-input"
          class="rb-title-input"
          type="text"
          maxlength={ROUTE_MAX_TITLE_CHARS * 2}
          disabled={paused || busy}
          value={currentEditor.title}
          oninput={(e) => {
            if (!('isComposing' in e && e.isComposing)) {
              patchEditor({ title: e.currentTarget.value }, false);
            }
          }}
          oncompositionstart={() => compose(true)}
          oncompositionend={(e) => {
            compose(false);
            patchEditor({ title: e.currentTarget.value }, true);
          }}
          placeholder="给这份路书起个名字"
        />

        {#if activeXiaoba}
          <div class="rb-xiaoba-clue">
            <p>
              {activeTrace.reachedGoal
                ? '小八安全到港了！'
                : hintLine !== null
                  ? activeXiaoba.hint
                  : '路线已改动，重放看看小八走到了哪里。'}
            </p>
            <button
              type="button"
              class="cap btn small rb-mini-btn"
              disabled={paused || busy}
              onclick={() =>
                patchEditor(
                  {
                    lines: [...activeXiaoba.brokenLines],
                    repairedFrom: [...activeXiaoba.brokenLines],
                  },
                  true,
                )}
            >
              恢复原草稿
            </button>
          </div>
        {:else if currentEditor.mode === 'repair' && currentEditor.repairedFrom}
          <div class="rb-xiaoba-clue">
            <p>正在帮家人修航线：只改 1–2 条指令让小八安全到港。</p>
            <button
              type="button"
              class="cap btn small rb-mini-btn"
              disabled={paused || busy}
              onclick={() => patchEditor({ lines: [...currentEditor.repairedFrom!] }, true)}
            >
              恢复原路书
            </button>
          </div>
        {/if}

        <div class="rb-cmd-header">
          <span>指令列表（{currentEditor.lines.length}/{ROUTE_MAX_LINES} 行）</span>
          <span class="rb-hint-inline">点快捷按钮可改当前行</span>
        </div>

        <ol class="rb-cmd-list">
          {#each currentEditor.lines as line, idx (idx)}
            {@const stepTrace = activeTrace.steps[idx]}
            {@const isDeviated = activeTrace.deviatedLine === idx}
            {@const isOk = stepTrace?.status === 'ok'}
            <li
              class="rb-cmd-row"
              class:is-deviated={isDeviated}
              class:is-ok={isOk && activeTrace.deviatedLine === null}
              class:is-focused={focusedLine === idx}
            >
              <span class="rb-line-no" aria-hidden="true">{idx + 1}</span>
              <input
                bind:this={lineInputs[idx]}
                type="text"
                class="rb-cmd-input"
                aria-label={`第 ${idx + 1} 行指令`}
                value={line}
                maxlength={ROUTE_MAX_LINE_CHARS}
                disabled={paused || busy}
                lang="en"
                autocomplete="off"
                autocapitalize="off"
                spellcheck="false"
                enterkeyhint="next"
                onfocus={() => (focusedLine = idx)}
                oninput={(e) => updateLine(idx, e.currentTarget.value)}
                onkeydown={(e) => onLineKeydown(e, idx)}
                placeholder="例如 go 2"
              />
              <button
                type="button"
                class="cap btn small rb-row-del"
                aria-label={`删除第 ${idx + 1} 行`}
                disabled={paused || busy || currentEditor.lines.length <= 1}
                onclick={() => void removeLine(idx)}
              >
                <Icon name="close" size={16} />
              </button>

              {#if isDeviated}
                <div class="rb-deviated-bar" role="status">
                  <span>
                    {#if repairGuidance}
                      {repairGuidance}
                    {:else}
                      第 {idx + 1} 行{stepTrace?.status === 'syntax-error'
                        ? '有误'
                        : '偏航'}。{stepTrace?.error ?? '这里走不通'}
                    {/if}
                  </span>
                  <button
                    type="button"
                    class="cap btn small rb-fix-focus"
                    disabled={paused || busy}
                    onclick={() => void focusRouteLine()}
                  >
                    {hintLine !== null
                      ? '检查第 ' + (hintLine + 1) + ' 行'
                      : stepTrace?.status === 'syntax-error'
                        ? '查看错误指令'
                        : '查看偏航位置'}
                  </button>
                </div>
              {/if}
            </li>
          {/each}
        </ol>

        <div class="rb-quick-bar" aria-label="快捷指令">
          {#each QUICK_COMMANDS as cmd (cmd)}
            <button
              type="button"
              class="cap btn small rb-quick-btn"
              disabled={paused || busy}
              onclick={() => applyQuickCommand(cmd)}
            >
              {cmd}
            </button>
          {/each}
          <button
            type="button"
            class="cap btn small rb-add-btn"
            disabled={paused || busy || currentEditor.lines.length >= ROUTE_MAX_LINES}
            onclick={() => void addLine()}
          >
            + 加一行
          </button>
        </div>

        {#if !titleValid}
          <p class="rb-save-hint err">先给路书起个 1 到 {ROUTE_MAX_TITLE_CHARS} 字的名字吧。</p>
        {:else if hasSyntaxError}
          <p class="rb-save-hint err">先把标红或空白的那一行指令改对再保存。</p>
        {:else if currentEditor.mode === 'repair' && !activeTrace.reachedGoal}
          <p class="rb-save-hint">重放检查路线，修改 1–2 行让小八到达港口旗帜就能保存。</p>
        {:else if currentEditor.mode === 'repair' && repairDiff > 2}
          <p class="rb-save-hint err">修理模式一次最多改 2 行哦（当前改了 {repairDiff} 行）。</p>
        {/if}

        <div class="rb-actions">
          <button
            type="button"
            class="cap btn rb-replay-btn"
            disabled={paused || busy || replayActive}
            onclick={replayCurrentRoute}
          >
            <Icon name="play" size={18} />
            从同一起点重放
          </button>
          <button
            type="button"
            class="cap btn primary rb-save-btn"
            disabled={!canSaveRoute}
            onclick={() => void saveRouteBook()}
          >
            <Icon name="check" size={18} />
            {savedThisRun
              ? '完成结算'
              : currentEditor.mode === 'author' && !activeTrace.reachedGoal
                ? '保存探索版路书'
                : '保存这版路书'}
          </button>
        </div>

        <div class="rb-secondary-panel">
          {#if otherMembers.length > 0}
            <div class="rb-target-box">
              <span class="rb-target-label">留给谁重走：</span>
              <div class="rb-target-pills" role="group" aria-label="选择收件人">
                <button
                  type="button"
                  class="cap btn small rb-member-pill"
                  class:is-selected={currentEditor.targetMemberId === ''}
                  disabled={paused || busy}
                  onclick={() => patchEditor({ targetMemberId: '' }, true)}
                >
                  全家都能走
                </button>
                {#each otherMembers as p (p.id)}
                  <button
                    type="button"
                    class="cap btn small rb-member-pill"
                    class:is-selected={currentEditor.targetMemberId === p.id}
                    disabled={paused || busy}
                    onclick={() => patchEditor({ targetMemberId: p.id }, true)}
                  >
                    {memberName(p.id)}
                  </button>
                {/each}
              </div>
            </div>
          {:else}
            <p class="rb-solo-hint" role="status">
              现在只有你一位领航员，保存路书就能自己重走和集章；等家里人加入就能互留路书啦
            </p>
          {/if}

          <div class="rb-draft-tools">
            <button
              type="button"
              class="cap btn small rb-fork-btn"
              disabled={paused || busy}
              onclick={forkDraft}
            >
              <Icon name="copy" size={16} />
              保留草稿，另开一份
            </button>
            {#if localDrafts.length > 0}
              <button
                type="button"
                class="cap btn small"
                disabled={paused || busy}
                onclick={() => (showLocalDrafts = !showLocalDrafts)}
              >
                本地草稿箱 ({localDrafts.length})
              </button>
            {/if}
          </div>
        </div>

        {#if showLocalDrafts && localDrafts.length > 0}
          <ul class="rb-local-drafts" aria-label="本地草稿箱">
            {#each localDrafts as d (d.id)}
              <li>
                <div class="rb-draft-meta">
                  <strong>{d.draft.title || '未命名草稿'}</strong>
                  <small>{d.draft.lines.length} 行 · {mapKindLabel(d.draft.mapKind)}</small>
                </div>
                <div class="rb-draft-btns">
                  <button
                    type="button"
                    class="cap btn small"
                    disabled={paused || busy}
                    onclick={() => restoreLocalDraft(d)}
                  >
                    找回
                  </button>
                  <button
                    type="button"
                    class="cap btn small"
                    aria-label={`删除草稿 ${d.draft.title}`}
                    disabled={paused || busy}
                    onclick={() => deleteLocalDraft(d.id)}
                  >
                    <Icon name="trash" size={15} />
                  </button>
                </div>
              </li>
            {/each}
          </ul>
        {/if}

        {#if statusNotice}
          <p class="rb-feedback" role="status">{statusNotice}</p>
        {/if}
        {#if errorNotice}
          <p class="rb-feedback err" role="alert">{errorNotice}</p>
        {/if}
      </section>
    </div>

    <dl class="rb-guide">
      <div>
        <dt><code>go 2</code></dt>
        <dd>向前走两格（1 到 9）</dd>
      </div>
      <div>
        <dt><code>turn left</code> / <code>turn right</code></dt>
        <dd>向左转或向右转</dd>
      </div>
      <div>
        <dt><code>turn back</code> / <code>jump</code></dt>
        <dd>掉头，或跳过前方一格浅滩</dd>
      </div>
      <div>
        <dt><code>repeat 2 go</code></dt>
        <dd>重复执行两次向前走</dd>
      </div>
    </dl>
  {:else}
    <!-- 收件箱与回执页签 -->
    <div id="rb-panel-inbox" role="tabpanel" aria-labelledby="rb-tab-inbox" class="rb-inbox-panel">
      {#if otherMembers.length === 0}
        <p class="rb-solo-hint" role="status">
          现在只有你一位领航员，保存路书就能自己重走和集章；等家里人加入就能互留路书啦
        </p>
      {/if}

      {#if loadError}
        <div class="rb-banner rb-banner-warn" role="alert">
          {loadError}
          <button type="button" class="cap btn small" onclick={() => refreshNonce++}>重试</button>
        </div>
      {/if}

      {#if !itemsLoaded}
        <p role="status">正在打开路书抽屉…</p>
      {:else if !parsedRoutes.length}
        <EmptyState
          title="还没有保存过的路书"
          hint="先在「帮小八修路书」或「自己写路书」里保存一份，就能在这里重走和查看回执啦。"
        >
          {#snippet art()}
            {@render emptyChartArt()}
          {/snippet}
          {#snippet action()}
            <button type="button" class="cap btn primary" onclick={() => switchTab('repair')}>
              去帮小八修路书
            </button>
          {/snippet}
        </EmptyState>
      {:else}
        <div class="rb-inbox-grid">
          <!-- 左：可重走的路书卡 -->
          <section class="rb-inbox-list-col" aria-label="可重走的路书">
            <h2 class="rb-sec-title">
              {familyRoutes.length ? '家人留下的路书' : '我保存的路书（可自己重走）'}
            </h2>
            <ul class="rb-route-cards">
              {#each inboxPool as entry (entry.item.id)}
                {@const isSelected = selectedRouteEntry?.item.id === entry.item.id}
                {@const alreadyReplied = myReceiptTargetIds.has(entry.item.id)}
                <li>
                  <button
                    type="button"
                    class="cap rb-route-card"
                    class:is-selected={isSelected}
                    disabled={paused || busy}
                    onclick={() => {
                      inboxReplayDoneFor = '';
                      inboxReplayLines = null;
                      patchCheckpoint({ selectedItemId: entry.item.id }, true);
                    }}
                  >
                    <div class="rb-card-top">
                      <Avatar name={memberAvatar(entry.item.memberId)} size={32} />
                      <div class="rb-card-meta">
                        <strong>{entry.book.title}</strong>
                        <small>
                          {memberName(entry.item.memberId)} · v{entry.book.rev} · {mapKindLabel(
                            entry.book.mapKind,
                          )}
                        </small>
                      </div>
                    </div>
                    <div class="rb-card-badges">
                      <span
                        class="rb-mini-tag"
                        class:good={entry.book.outcome.reachedGoal}
                        class:warn={!entry.book.outcome.reachedGoal}
                      >
                        {entry.book.outcome.reachedGoal
                          ? '可到港'
                          : `走到 ${entry.book.outcome.reachedStep}/${entry.book.outcome.totalLines} 步`}
                      </span>
                      {#if entry.item.memberId !== memberId}
                        <span class="rb-mini-tag">{alreadyReplied ? '已回执' : '待重走'}</span>
                      {/if}
                    </div>
                  </button>
                </li>
              {/each}
            </ul>
          </section>

          <!-- 右：同图同起点重走与发回执 -->
          {#if selectedRouteEntry && selectedIsland && selectedTrace && inboxDisplay}
            <section class="rb-inbox-detail cap" aria-label="重走路书详情">
              <div class="rb-detail-head">
                <div>
                  <h3>{selectedRouteEntry.book.title}</h3>
                  <p class="rb-detail-sub">
                    作者：{memberName(selectedRouteEntry.item.memberId)} · 第 {selectedRouteEntry
                      .book.rev} 版 · {selectedRouteEntry.book.mode === 'repair'
                      ? '航线修图'
                      : '自主创作'}
                  </p>
                </div>
              </div>

              <div class="rb-detail-stage">
                <div class="rb-map-stage">
                  {@render mapBoard(
                    selectedIsland,
                    inboxDisplay,
                    `同图重走 v${selectedRouteEntry.book.rev}`,
                  )}
                  <p class="rb-place" role="status">
                    {describeTraceStatus(selectedIsland, selectedTrace)}
                  </p>
                </div>

                <div class="rb-readonly-book">
                  <strong>作者路书指令（按顺序重走）</strong>
                  <ol class="rb-readonly-lines">
                    {#each selectedRouteEntry.book.lines as line, idx (idx)}
                      <li class:is-deviated={selectedTrace.deviatedLine === idx}>
                        <span class="rb-line-no">{idx + 1}</span>
                        <code>{line}</code>
                      </li>
                    {/each}
                  </ol>

                  <div class="rb-actions">
                    <button
                      type="button"
                      class="cap btn"
                      disabled={paused || busy || replayActive}
                      onclick={() => replayInboxRoute(selectedRouteEntry.item.id, selectedTrace)}
                    >
                      <Icon name="play" size={18} />
                      从同一起点重走
                    </button>

                    {#if selectedRouteEntry.item.memberId === memberId}
                      <button
                        type="button"
                        class="cap btn primary"
                        disabled={paused || busy}
                        onclick={() => startNewVersionFrom(selectedRouteEntry)}
                      >
                        基于这版写下一版
                      </button>
                    {:else if !selectedTrace.reachedGoal}
                      <button
                        type="button"
                        class="cap btn"
                        disabled={paused || busy}
                        onclick={() => startRepairFromFamily(selectedRouteEntry)}
                      >
                        帮他修一修
                      </button>
                    {/if}
                  </div>

                  {#if selectedRouteEntry.item.memberId !== memberId}
                    <div class="rb-receipt-form">
                      <label for="rb-receipt-note">写一句重走回执（最多 60 字）</label>
                      <div class="rb-quick-bar">
                        {#each RECEIPT_SNIPPETS as snippet (snippet)}
                          <button
                            type="button"
                            class="cap btn small"
                            disabled={paused || busy}
                            onclick={() => patchCheckpoint({ receiptNote: snippet }, true)}
                          >
                            {snippet}
                          </button>
                        {/each}
                      </div>
                      <input
                        id="rb-receipt-note"
                        class="rb-title-input"
                        type="text"
                        maxlength={ROUTE_MAX_NOTE_CHARS * 2}
                        disabled={paused || busy}
                        value={savedState.receiptNote}
                        oninput={(e) => {
                          if (!('isComposing' in e && e.isComposing)) {
                            patchCheckpoint({ receiptNote: e.currentTarget.value }, false);
                          }
                        }}
                        oncompositionstart={() => compose(true)}
                        oncompositionend={(e) => {
                          compose(false);
                          patchCheckpoint({ receiptNote: e.currentTarget.value }, true);
                        }}
                        placeholder="写给作者的航行反馈"
                      />
                      <button
                        type="button"
                        class="cap btn primary"
                        disabled={paused ||
                          busy ||
                          receiptQuotaFull ||
                          inboxReplayDoneFor !== selectedRouteEntry.item.id}
                        onclick={() => void sendReceipt()}
                      >
                        <Icon name="mail" size={18} />
                        {inboxReplayDoneFor !== selectedRouteEntry.item.id
                          ? '请先点上方重走一遍再发回执'
                          : '发一张重走回执'}
                      </button>
                    </div>
                  {/if}
                </div>
              </div>
            </section>
          {/if}
        </div>

        <!-- 历史版本与对应回执（与编辑区隔离，保持版本绑定可查） -->
        {#if myGroupedVersions.length > 0}
          <section class="rb-history-sec" aria-label="我保存的版本与收到的回执">
            <h2 class="rb-sec-title">我保存的版本与收到的回执</h2>
            <div class="rb-history-groups">
              {#each myGroupedVersions as versions (versions[0]!.book.rootId)}
                <div class="rb-history-group cap">
                  <h3>{versions[0]!.book.title}</h3>
                  <ul class="rb-version-list">
                    {#each versions as verEntry (verEntry.item.id)}
                      {@const verReceipts = receiptsByRouteId.get(verEntry.item.id) ?? []}
                      <li class="rb-version-item">
                        <div class="rb-version-top">
                          <span class="rb-ver-badge">v{verEntry.book.rev}</span>
                          <span>
                            {verEntry.book.outcome.reachedGoal
                              ? '已到港'
                              : `走到 ${verEntry.book.outcome.reachedStep}/${verEntry.book.outcome.totalLines} 步`}
                            {#if verEntry.item.pending}· 待同步{/if}
                          </span>
                          <button
                            type="button"
                            class="cap btn small"
                            disabled={paused || busy}
                            onclick={() => startNewVersionFrom(verEntry)}
                          >
                            写下一版
                          </button>
                        </div>
                        {#if verReceipts.length > 0}
                          <ul class="rb-receipt-list">
                            {#each verReceipts as rec (rec.item.id)}
                              <li>
                                <Avatar name={memberAvatar(rec.item.memberId)} size={24} />
                                <span>
                                  <b>{memberName(rec.item.memberId)}</b> 重走 v{rec.receipt
                                    .routeRev}：
                                  {rec.receipt.reachedGoal
                                    ? '安全到港'
                                    : `走到第 ${rec.receipt.reachedStep} 步`}
                                  {#if rec.receipt.note}「{rec.receipt.note}」{/if}
                                </span>
                              </li>
                            {/each}
                          </ul>
                        {:else}
                          <small class="rb-no-receipt">这一版暂无家人回执</small>
                        {/if}
                      </li>
                    {/each}
                  </ul>
                </div>
              {/each}
            </div>
          </section>
        {/if}
      {/if}

      {#if statusNotice}
        <p class="rb-feedback" role="status">{statusNotice}</p>
      {/if}
      {#if errorNotice}
        <p class="rb-feedback err" role="alert">{errorNotice}</p>
      {/if}
    </div>
  {/if}
</div>

<style>
  /* 原文中的空格和换行需要保留，也要适应窄屏。 */
  .rb-unsent-draft pre {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .rb-wrap {
    width: min(880px, 100%);
    padding: 18px 20px 22px;
    border-radius: 26px;
    display: grid;
    gap: 16px;
    text-align: left;
    background: linear-gradient(
      180deg,
      color-mix(in srgb, var(--act-tint, #e8f4f8) 68%, #fff) 0%,
      var(--card) 100%
    );
  }
  .rb-hud {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    align-items: center;
    justify-content: space-between;
  }
  .rb-brand {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }
  .rb-brand-copy {
    display: grid;
    gap: 2px;
    min-width: 0;
  }
  .rb-emblem {
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    border: 2.5px solid var(--ink);
    border-radius: 14px;
    background: var(--act-tint, #e8f4f8);
    box-shadow: 0 3px 0 var(--ink);
    flex: none;
  }
  .rb-title {
    font-family: var(--f-head);
    font-weight: 400;
    font-size: clamp(20px, 2.8vw, 25px);
    line-height: 1.1;
  }
  .rb-sub {
    font-size: 13px;
    color: var(--ink-soft);
    font-weight: 700;
  }
  .rb-chips {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }
  .rb-chip {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    background: var(--card);
    border: 2.5px solid var(--ink);
    border-radius: 999px;
    box-shadow: 0 3px 0 var(--ink);
    padding: 4px 12px;
    font-size: 14px;
    font-weight: 700;
    white-space: nowrap;
  }
  .rb-chip-kind {
    background: color-mix(in srgb, var(--act-tint, #e8f4f8) 80%, #fff);
  }
  .rb-chip-good {
    background: color-mix(in srgb, var(--good) 24%, #fff);
    color: #166534;
  }
  .rb-chip-bad {
    background: color-mix(in srgb, var(--bad) 18%, #fff);
    color: #9b1c26;
  }
  .rb-num {
    font-family: var(--f-num);
    font-weight: 800;
    font-size: 17px;
    line-height: 1;
  }

  .rb-banner {
    padding: 10px 14px;
    border: 2px solid var(--ink);
    border-radius: 14px;
    background: color-mix(in srgb, var(--ring) 25%, #fff);
    font-size: 14px;
    font-weight: 700;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
  }
  .rb-banner-warn {
    background: color-mix(in srgb, var(--bad) 15%, #fff);
    border-color: var(--bad);
    color: #9b1c26;
  }

  /* ---------- 双栏主舞台 ---------- */
  .rb-workspace {
    display: grid;
    grid-template-columns: minmax(0, 0.96fr) minmax(0, 1.08fr);
    gap: 16px;
    align-items: start;
  }
  .rb-map-stage {
    border: var(--bw) solid var(--ink);
    border-radius: 22px;
    padding: 12px 14px 14px;
    display: grid;
    align-content: start;
    gap: 10px;
    min-width: 0;
    background:
      repeating-linear-gradient(
        -35deg,
        transparent 0 22px,
        color-mix(in srgb, #fff 24%, transparent) 22px 30px
      ),
      var(--act-tint, #e8f4f8);
    box-shadow: 0 5px 0 var(--ink);
  }
  .rb-map-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .rb-chart-tag {
    padding: 2px 12px;
    border-radius: 999px;
    border: 2px solid var(--ink);
    background: var(--card);
    font-family: var(--f-head);
    font-size: 15px;
  }
  .rb-map-svg {
    display: block;
    width: 100%;
    max-width: 340px;
    margin-inline: auto;
    background: linear-gradient(180deg, #bcebf0 0%, #96dce4 100%);
    border: var(--bw) solid var(--ink);
    border-radius: 16px;
    box-shadow: 0 4px 0 color-mix(in srgb, var(--ink) 25%, transparent);
  }
  .rb-map-tools {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    justify-content: center;
  }
  .rb-tool-btn,
  .rb-member-pill {
    min-height: 40px;
    padding: 5px 10px;
    font-size: 13px;
    background: var(--card);
  }
  .rb-tool-btn.is-selected,
  .rb-member-pill.is-selected {
    background: var(--ring);
  }
  .rb-place {
    padding: 8px 12px;
    border: 2px solid var(--ink);
    border-radius: 14px;
    background: var(--card);
    font-size: 13.5px;
    font-weight: 700;
    line-height: 1.45;
  }
  .rb-place.err {
    border-color: var(--bad);
    background: color-mix(in srgb, var(--bad) 12%, #fff);
    color: #9b1c26;
  }

  /* ---------- 右栏指令列表 ---------- */
  .rb-console {
    background: var(--card);
    border-radius: 22px;
    border-top: 8px solid var(--act-deep, #3a9bef);
    padding: 14px 16px 16px;
    display: grid;
    gap: 10px;
    min-width: 0;
  }
  .rb-title-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 14px;
    font-weight: 700;
    color: var(--ink-soft);
  }
  .rb-count {
    font-family: var(--f-num);
  }
  .rb-title-input {
    width: 100%;
    min-width: 0;
    min-height: 40px;
    padding: 7px 12px;
    border: 2.5px solid var(--ink);
    border-radius: 12px;
    background: var(--paper);
    color: var(--ink);
    font: 700 16px/1.35 var(--f-body);
  }
  .rb-title-input:focus-visible,
  .rb-cmd-input:focus-visible {
    outline: 3px solid var(--act-deep, #3a9bef);
    outline-offset: 2px;
  }
  .rb-xiaoba-clue {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 8px 12px;
    border-radius: 12px;
    border: 2px solid color-mix(in srgb, var(--ink) 28%, transparent);
    background: color-mix(in srgb, var(--ring) 22%, #fff);
    font-size: 13.5px;
    font-weight: 700;
  }
  .rb-mini-btn {
    min-height: 40px;
  }
  .rb-cmd-header {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 6px;
    font-size: 14px;
    font-weight: 700;
  }
  .rb-hint-inline {
    font-size: 12.5px;
    color: var(--ink-soft);
  }
  .rb-cmd-list {
    list-style: none;
    padding: 0;
    margin: 0;
    display: grid;
    gap: 8px;
  }
  .rb-cmd-row {
    display: grid;
    grid-template-columns: 28px minmax(0, 1fr) 40px;
    align-items: center;
    gap: 8px;
    padding: 6px 8px;
    border-radius: 14px;
    border: 2.5px solid color-mix(in srgb, var(--ink) 26%, transparent);
    background: var(--paper);
  }
  .rb-cmd-row.is-focused {
    border-color: var(--act-deep, #3a9bef);
  }
  .rb-cmd-row.is-ok {
    border-color: var(--good);
    background: color-mix(in srgb, var(--good) 11%, #fff);
  }
  .rb-cmd-row.is-deviated {
    border-color: var(--bad);
    background: color-mix(in srgb, var(--bad) 12%, #fff);
  }
  .rb-line-no {
    display: inline-grid;
    place-items: center;
    width: 28px;
    height: 28px;
    border-radius: 9px;
    background: var(--card);
    border: 2px solid var(--ink);
    font: 800 14px/1 var(--f-num);
  }
  .rb-cmd-input {
    width: 100%;
    min-width: 0;
    min-height: 40px;
    padding: 5px 10px;
    border: 2px solid var(--ink);
    border-radius: 10px;
    background: var(--card);
    color: var(--ink);
    font: 700 17px/1.3 var(--f-type);
    user-select: text;
  }
  .rb-row-del {
    width: 40px;
    min-height: 40px;
    padding: 0;
    justify-content: center;
  }
  .rb-deviated-bar {
    grid-column: 1 / -1;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    font-size: 13px;
    font-weight: 700;
    color: #9b1c26;
    padding-top: 2px;
  }
  .rb-fix-focus {
    min-height: 40px;
    background: var(--card);
    border-color: var(--bad);
    color: #9b1c26;
  }

  .rb-quick-bar {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .rb-quick-btn,
  .rb-add-btn {
    min-height: 40px;
    padding: 5px 10px;
    font-family: var(--f-type);
    font-size: 13.5px;
    font-weight: 700;
    background: color-mix(in srgb, var(--act-tint, #e8f4f8) 55%, #fff);
  }
  .rb-add-btn {
    font-family: var(--f-body);
    background: var(--paper-2);
  }
  .rb-target-box {
    display: grid;
    gap: 6px;
  }
  .rb-target-label {
    font-size: 13.5px;
    font-weight: 700;
    color: var(--ink-soft);
  }
  .rb-target-pills {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .rb-solo-hint {
    padding: 8px 12px;
    border-radius: 12px;
    background: color-mix(in srgb, var(--act-tint, #e8f4f8) 65%, #fff);
    border: 2px dashed color-mix(in srgb, var(--ink) 30%, transparent);
    font-size: 13.5px;
    font-weight: 700;
    color: var(--ink);
  }
  .rb-save-hint {
    font-size: 13px;
    font-weight: 700;
    color: var(--ink-soft);
  }
  .rb-save-hint.err {
    color: #9b1c26;
  }
  .rb-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
  }
  .rb-replay-btn,
  .rb-save-btn {
    flex: 1 1 140px;
    min-height: 46px;
    justify-content: center;
  }
  .rb-save-btn {
    background: var(--act-deep, #3a9bef);
    color: #fff;
  }
  .rb-save-btn:disabled {
    opacity: 0.52;
    cursor: not-allowed;
  }
  .rb-secondary-panel {
    display: grid;
    gap: 10px;
    padding: 12px;
    border-radius: 16px;
    background: color-mix(in srgb, var(--paper) 82%, #fff);
    border: 2px dashed color-mix(in srgb, var(--ink) 24%, transparent);
  }
  .rb-draft-tools {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    padding-top: 10px;
    border-top: 2px dashed color-mix(in srgb, var(--ink) 18%, transparent);
  }
  .rb-fork-btn {
    min-height: 40px;
  }
  .rb-local-drafts {
    list-style: none;
    padding: 8px;
    margin: 0;
    border-radius: 14px;
    background: var(--paper);
    border: 2px solid color-mix(in srgb, var(--ink) 25%, transparent);
    display: grid;
    gap: 8px;
  }
  .rb-local-drafts li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .rb-draft-meta {
    display: grid;
    min-width: 0;
  }
  .rb-draft-meta small {
    color: var(--ink-soft);
    font-size: 12px;
  }
  .rb-draft-btns {
    display: flex;
    gap: 6px;
  }
  .rb-feedback {
    padding: 8px 12px;
    border-radius: 12px;
    background: color-mix(in srgb, var(--good) 16%, #fff);
    border: 2px solid var(--good);
    font-size: 13.5px;
    font-weight: 700;
  }
  .rb-feedback.err {
    background: color-mix(in srgb, var(--bad) 14%, #fff);
    border-color: var(--bad);
    color: #9b1c26;
  }

  /* ---------- 底部指令小手册 ---------- */
  .rb-guide {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
  }
  .rb-guide div {
    background: color-mix(in srgb, var(--act-tint, #e8f4f8) 45%, #fff);
    border: 2px solid color-mix(in srgb, var(--ink) 30%, transparent);
    border-radius: 14px;
    padding: 8px 12px;
    display: grid;
    gap: 3px;
  }
  .rb-guide dt code {
    font-family: var(--f-type);
    font-size: 14px;
    font-weight: 700;
    padding: 1px 6px;
    border-radius: 6px;
    background: var(--card);
    border: 1.5px solid var(--ink);
  }
  .rb-guide dd {
    margin: 0;
    font-size: 13px;
    color: var(--ink-soft);
    font-weight: 700;
  }

  /* ---------- 收件箱与回执 ---------- */
  .rb-inbox-panel {
    display: grid;
    gap: 16px;
  }
  .rb-empty-art {
    width: min(100%, 180px);
  }
  .rb-inbox-grid {
    display: grid;
    grid-template-columns: minmax(0, 0.85fr) minmax(0, 1.35fr);
    gap: 16px;
    align-items: start;
  }
  .rb-sec-title {
    font: 400 22px/1.2 var(--f-head);
    margin: 0 0 8px;
  }
  .rb-route-cards {
    list-style: none;
    padding: 0;
    margin: 0;
    display: grid;
    gap: 10px;
    max-height: 460px;
    overflow-y: auto;
  }
  .rb-route-card {
    width: 100%;
    text-align: left;
    padding: 12px;
    border-radius: 16px;
    background: var(--card);
    display: grid;
    gap: 8px;
  }
  .rb-route-card.is-selected {
    background: color-mix(in srgb, var(--ring) 28%, #fff);
  }
  .rb-card-top {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }
  .rb-card-meta {
    display: grid;
    min-width: 0;
  }
  .rb-card-meta strong {
    font-size: 15px;
    overflow-wrap: anywhere;
  }
  .rb-card-meta small {
    font-size: 12.5px;
    color: var(--ink-soft);
  }
  .rb-card-badges {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .rb-mini-tag {
    padding: 2px 8px;
    border-radius: 999px;
    border: 1.5px solid var(--ink);
    background: var(--paper);
    font-size: 12px;
    font-weight: 700;
  }
  .rb-mini-tag.good {
    background: color-mix(in srgb, var(--good) 24%, #fff);
  }
  .rb-mini-tag.warn {
    background: color-mix(in srgb, var(--ring) 32%, #fff);
  }

  .rb-inbox-detail {
    background: var(--card);
    border-radius: 22px;
    padding: 14px 16px;
    display: grid;
    gap: 12px;
    min-width: 0;
  }
  .rb-detail-head h3 {
    font: 400 22px/1.2 var(--f-head);
    margin: 0;
  }
  .rb-detail-sub {
    font-size: 13px;
    color: var(--ink-soft);
    font-weight: 700;
  }
  .rb-detail-stage {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: 14px;
    align-items: start;
  }
  .rb-readonly-book {
    display: grid;
    gap: 10px;
    min-width: 0;
  }
  .rb-readonly-lines {
    list-style: none;
    padding: 0;
    margin: 0;
    display: grid;
    gap: 6px;
  }
  .rb-readonly-lines li {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 10px;
    border-radius: 12px;
    border: 2px solid color-mix(in srgb, var(--ink) 25%, transparent);
    background: var(--paper);
  }
  .rb-readonly-lines li.is-deviated {
    border-color: var(--bad);
    background: color-mix(in srgb, var(--bad) 12%, #fff);
  }
  .rb-readonly-lines code {
    font: 700 16px/1.3 var(--f-type);
  }
  .rb-receipt-form {
    display: grid;
    gap: 8px;
    padding-top: 8px;
    border-top: 2px dashed color-mix(in srgb, var(--ink) 20%, transparent);
  }
  .rb-receipt-form label {
    font-size: 13.5px;
    font-weight: 700;
    color: var(--ink-soft);
  }

  /* ---------- 历史版本与回执 ---------- */
  .rb-history-sec {
    display: grid;
    gap: 10px;
  }
  .rb-history-groups {
    display: grid;
    gap: 12px;
  }
  .rb-history-group {
    background: var(--card);
    border-radius: 18px;
    padding: 12px 14px;
    display: grid;
    gap: 8px;
  }
  .rb-history-group h3 {
    font: 400 18px/1.2 var(--f-head);
    margin: 0;
  }
  .rb-version-list {
    list-style: none;
    padding: 0;
    margin: 0;
    display: grid;
    gap: 8px;
  }
  .rb-version-item {
    padding: 8px 10px;
    border-radius: 12px;
    background: var(--paper);
    border: 2px solid color-mix(in srgb, var(--ink) 20%, transparent);
    display: grid;
    gap: 6px;
  }
  .rb-version-top {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    font-size: 14px;
    font-weight: 700;
  }
  .rb-ver-badge {
    padding: 2px 8px;
    border-radius: 999px;
    border: 2px solid var(--ink);
    background: var(--act-tint, #e8f4f8);
    font-family: var(--f-num);
  }
  .rb-receipt-list {
    list-style: none;
    padding: 4px 0 0;
    margin: 0;
    display: grid;
    gap: 6px;
  }
  .rb-receipt-list li {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 13.5px;
  }
  .rb-no-receipt {
    font-size: 12.5px;
    color: var(--ink-soft);
  }

  .still,
  .still * {
    animation: none !important;
    transition: none !important;
  }
  @media (prefers-reduced-motion: reduce) {
    .rb-wrap,
    .rb-wrap * {
      animation: none !important;
      transition: none !important;
    }
  }
  @media (max-width: 720px) {
    .rb-workspace,
    .rb-inbox-grid,
    .rb-detail-stage {
      grid-template-columns: minmax(0, 1fr);
    }
    .rb-map-svg {
      max-width: 280px;
    }
  }
  @media (max-width: 520px) {
    .rb-wrap {
      padding: 14px 12px 16px;
    }
    .rb-guide {
      grid-template-columns: 1fr;
    }
  }
</style>
