<!-- 家庭总览、各项领奖台和每周打卡使用同一周次。by AI.Coding -->
<script lang="ts">
  import { memberLabel } from '../../activities/islands/history';
  import { onMount, untrack } from 'svelte';
  import PageHeader from '../components/PageHeader.svelte';
  import { BOARD_MIN_CHARS, BOARD_MIN_SAMPLES, type BoardRow } from '../../engine/metrics';
  import { DAY, monthDay, weekStart, weekday, ymd } from '../../engine/time';
  import { weekKey } from '../../activities/calendar';
  import { api, errorText } from '../../store/family';
  import { app } from '../state.svelte';
  import Avatar from '../components/Avatar.svelte';
  import EmptyState from '../components/EmptyState.svelte';
  import Icon, { type IconName } from '../components/Icon.svelte';
  import Mascot from '../components/Mascot.svelte';
  import SegTabs from '../components/SegTabs.svelte';
  import SyncChip from '../components/SyncChip.svelte';

  type Board = {
    weekStart: number;
    speed: BoardRow[];
    accuracy: BoardRow[];
    /** 老服务端没有 */
    effort?: BoardRow[];
    score?: BoardRow[];
    combo?: BoardRow[];
    progress?: BoardRow[];
  };
  /** 0 = 本周，1 = 上周 */
  let back = $state(0);
  let board = $state<Board | null>(null);
  /** 再往前一周，用来算进步；拿不到就不显示涨跌 */
  let prev = $state<Board | null>(null);
  let updated = $state<number>();
  const updatedLabel = new Intl.DateTimeFormat('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: 'Etc/GMT-8',
  });
  let msg = $state('');
  let retry = $state(0);
  // 页面跨午夜仍指向对应的自然周。
  let now = $state(Date.now());
  onMount(() => {
    const timer = setInterval(() => (now = Date.now()), 60000);
    return () => clearInterval(timer);
  });
  const period = $derived(back ? '上周' : '本周');
  const week = $derived(weekStart(now) - back * 7 * DAY);
  const compareWeek = $derived(back ? '前一周' : '上周');
  let firstLoad = true;
  let entrySync: Promise<void> | undefined;
  let requestedWeek: number | undefined;

  $effect(() => {
    const w = week;
    const online = app.online;
    const repo = app.repo;
    const family = app.family?.id;
    void retry;
    void app.dataRev;
    untrack(() => {
      if (!firstLoad) return;
      firstLoad = false;
      if (app.pending) entrySync = app.syncNow('full', 'passive');
      else app.syncIfStale();
    });
    let live = true;
    // 同一周同步刷新时保留现有榜单，只在切换周时显示加载态。
    if (w !== requestedWeek) {
      requestedWeek = w;
      board = null;
      prev = null;
      updated = undefined;
    }
    msg = '';
    const ctrl = new AbortController();
    const fetchWeek = async (start: number, set: (data: Board, at: number) => void) => {
      if (!repo || !family) return;
      const key = `board:${family}:${weekKey(ymd(start))}` as const;
      const cached = await repo.getMeta(key).catch(() => undefined);
      if (!live || repo !== app.repo) return;
      if (cached) set(cached.data, cached.at);
      if (!online) {
        if (!cached && start === w) msg = `这台电脑还没保存${period}排行，联网后自动更新。`;
        return;
      }
      await entrySync;
      if (!live) return;
      const data = await api<Board>(
        'GET',
        `/api/leaderboard?week=${ymd(start)}`,
        undefined,
        ctrl.signal,
      );
      const at = Date.now();
      if (!live || repo !== app.repo) return;
      set(data, at);
      void repo.cacheBoard(key, { data, at }).catch(() => {});
    };
    void fetchWeek(w, (value, at) => {
      board = value;
      updated = at;
    }).catch(async (e) => {
      if (!live) return;
      const handled = await app.onApiError(e);
      if (live && !handled && !board) msg = errorText(e);
    });
    void fetchWeek(w - 7 * DAY, (value) => {
      prev = value;
    }).catch(() => {});
    return () => {
      live = false;
      ctrl.abort();
    };
  });

  const label = (t: number) => {
    const a = monthDay(t);
    const b = monthDay(t + 6 * DAY);
    return `${a.month}月${a.day}日 – ${b.month}月${b.day}日`;
  };

  const WEEK = ['一', '二', '三', '四', '五', '六', '日'];
  const pct = (v: number) => Math.round(v * 100);
  const sum = (rows: BoardRow[], k: 'count' | 'minutes' | 'chars') =>
    rows.reduce((a, r) => a + (r[k] ?? 0), 0);
  const find = (rows: BoardRow[] | undefined, id: string) => rows?.find((r) => r.memberId === id);
  const isMe = (r: BoardRow) => r.memberId === app.profile?.id;
  function displayName(row: BoardRow) {
    const profile = app.profiles.find((p) => p.id === row.memberId);
    return profile ? memberLabel(profile, app.profiles) : row.nickname || '小伙伴';
  }
  const speedSourceLabel = {
    ime: '只练了中文课',
    postcard: '只练了漂流瓶邮局',
    both: '练了中文课和漂流瓶邮局',
  };

  // 新旧服务端共用领奖台，收到对应榜单才显示。
  const rankedByScore = $derived([
    {
      key: 'score',
      t: '总分榜',
      icon: 'star' as IconName,
      color: 'c-sun',
      hint: '每课只算最高分',
      unit: '分',
      empty: '过一关就能上榜！',
    },
    {
      key: 'combo',
      t: '最长连击榜',
      icon: 'sparkle' as IconName,
      color: 'c-red',
      hint: `${period}哪一局连对最多`,
      unit: '连',
      empty: '过一关就能上榜！',
    },
    {
      key: 'progress',
      t: '进步榜',
      icon: 'sprout' as IconName,
      color: 'c-green',
      hint: `${period}比旧纪录多拿了几分`,
      unit: '分',
      empty: '重玩以前过关的课，超过自己的纪录吧！',
    },
  ] as const);

  const boards = $derived(
    board
      ? [
          {
            t: '速度榜',
            icon: 'bolt' as IconName,
            color: 'c-sun',
            hint: '每分钟打几个词',
            unit: '词/分',
            empty: undefined,
            rows: board.speed,
            fmt: (v: number) => `${Math.round(v)}`,
          },
          {
            t: '准确率榜',
            icon: 'target' as IconName,
            color: 'c-green',
            hint: '一次就打对的比例',
            unit: '%',
            empty: undefined,
            rows: board.accuracy,
            fmt: (v: number) => `${pct(v)}`,
          },
          ...(board.effort
            ? [
                {
                  t: '勤奋榜',
                  icon: 'flame' as IconName,
                  color: 'c-red',
                  hint: `${period}有效练习次数`,
                  unit: '次',
                  empty: '有 1 次有效练习就能上榜！',
                  rows: board.effort,
                  fmt: (v: number) => `${v}`,
                },
              ]
            : []),
          ...rankedByScore.flatMap(({ key, ...meta }) => {
            const rows = board?.[key];
            return rows ? [{ ...meta, rows, fmt: (v: number) => `${v}` }] : [];
          }),
        ]
      : [],
  );

  let boardGroup = $state<'core' | 'challenge' | 'all'>('core');
  const BOARD_GROUP_TABS = [
    { id: 'core', label: '基础榜' },
    { id: 'challenge', label: '挑战榜' },
    { id: 'all', label: '全部榜单' },
  ] as const;
  const hasChallengeBoards = $derived(boards.length > 3);
  const visibleBoards = $derived(
    !hasChallengeBoards || boardGroup === 'all'
      ? boards
      : boardGroup === 'core'
        ? boards.slice(0, 3)
        : boards.slice(3),
  );

  /** 全家合计和上一周比 */
  const totals = $derived.by(() => {
    if (!board) return [];
    const rows = board.effort ?? board.speed;
    const old = prev ? (prev.effort ?? prev.speed) : null;
    const days = rows.length
      ? rows[0]!.days?.map((_, i) => rows.some((r) => (r.days?.[i] ?? 0) > 0)).filter(Boolean)
          .length
      : 0;
    // 接口按成员四舍五入到分钟。每名有记录但被舍为零的人练习不足半分钟。
    const short = rows.filter((r) => r.minutes === 0 && r.count > 0).length;
    const item = (
      k: 'count' | 'minutes' | 'chars',
      t: string,
      unit: string,
      icon: IconName,
      color: string,
    ) => ({
      t,
      unit,
      icon,
      color,
      v:
        k === 'minutes' && rows.some((r) => r.minutes === undefined)
          ? '–'
          : k === 'minutes' && short && !sum(rows, k)
            ? '<' + Math.ceil(short / 2)
            : sum(rows, k),
      d:
        k === 'minutes' && (short || old?.some((r) => r.count && !r.minutes))
          ? null
          : old && old[0]?.[k] !== undefined
            ? sum(rows, k) - sum(old, k)
            : null,
    });
    return [
      item('count', '有效练习', '次', 'book', 'c-sea'),
      item('minutes', '一起练了', '分钟', 'clock', 'c-violet'),
      item('chars', '打对了', '个字', 'keyboard', 'c-green'),
      {
        t: '有人练习',
        unit: '天',
        icon: 'calendar' as IconName,
        color: 'c-sun',
        v: days ?? 0,
        d: null,
      },
    ];
  });

  /** 每个孩子一行：打卡、时长、速度准确率和上周比 */
  const people = $derived(
    board
      ? (board.effort ?? board.speed).map((r) => {
          const sp = find(board!.speed, r.memberId);
          const ac = find(board!.accuracy, r.memberId);
          const psp = find(prev?.speed, r.memberId)?.value ?? null;
          const pac = find(prev?.accuracy, r.memberId)?.value ?? null;
          return {
            r,
            speed: sp?.value ?? null,
            acc: ac?.value ?? null,
            dSpeed:
              sp?.value != null && psp != null ? Math.round(sp.value) - Math.round(psp) : null,
            dAcc: ac?.value != null && pac != null ? pct(ac.value) - pct(pac) : null,
          };
        })
      : [],
  );

  /** 小八说的话 */
  const say = $derived.by(() => {
    if (!board) return '';
    const fast = board.speed.find((r) => r.rank === 1);
    const hard = board.effort?.find((r) => r.rank === 1);
    const up = people.filter((p) => (p.dSpeed ?? 0) > 0).sort((a, b) => b.dSpeed! - a.dSpeed!)[0];
    if (up) return `${displayName(up.r)}比${compareWeek}快了 ${up.dSpeed} 词/分，进步真大！`;
    if (fast)
      return `${displayName(fast)}${back ? '上周' : '这周'}打得最快：${Math.round(fast.value!)} 词/分！`;
    if (hard) return `${displayName(hard)}最勤快，${period}完成了 ${hard.value} 次有效练习！`;
    return back ? '上周大家都在休息呢。' : '这周还没人上榜，一起去练一节吧！';
  });

  /** 上榜还同时受字符数限制，按当前平均长度估计的次数不能承诺一定够。 */
  function waitingLabel(row: BoardRow) {
    const samples = row.sampleCount;
    const chars = row.sampleChars;
    // 短词课每局字数少，达成次数后直接展示还差多少字符，避免建议再练十几局。
    if (
      samples !== undefined &&
      chars !== undefined &&
      samples >= BOARD_MIN_SAMPLES &&
      chars < BOARD_MIN_CHARS
    )
      return back
        ? `上周已计 ${samples} 次，共 ${chars} / ${BOARD_MIN_CHARS} 个目标字符`
        : `已计 ${samples} 次，还差 ${BOARD_MIN_CHARS - chars} 个目标字符`;
    const known = samples === undefined ? '' : `已计 ${samples} 次，`;
    const estimated = samples === undefined || (row.need ?? 0) > BOARD_MIN_SAMPLES - samples;
    return back
      ? `上周${known}未达到完整练习门槛`
      : `${known}${estimated ? '约' : '至少'}还需 ${row.need} 次符合条件的完整练习`;
  }
  const today = $derived(back ? 7 : weekday(now));
  const sign = (d: number) => (d > 0 ? `↑${d}` : d < 0 ? `↓${-d}` : '持平');
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && (app.route = { name: 'map' })} />

<section class="screen on content-screen" id="board">
  <PageHeader
    title={period + '排行'}
    subtitle={label(week)}
    onBack={() => (app.route = { name: 'map' })}
  >
    <div class="board-actions">
      <div class="seg" role="group" aria-label="选择周">
        <button aria-pressed={!back} class:on={!back} onclick={() => (back = 0)}>本周</button>
        <button aria-pressed={!!back} class:on={!!back} onclick={() => (back = 1)}>上周</button>
      </div>
      <SyncChip />
    </div>
  </PageHeader>

  <div class="pagecol stack">
    {#if msg}
      <div class="cap pcard2 read-state">
        <p role="alert">{msg}</p>
        {#if app.online}<button class="cap btn small" onclick={() => retry++}>重试</button>{/if}
      </div>
    {:else if !board}
      <div class="cap pcard2 muted" role="status">正在读取排行…</div>
    {:else}
      {#if updated}<small class="muted" role="status">
          更新于 {ymd(updated)}
          {updatedLabel.format(updated)}{app.online ? '' : ' · 离线缓存'}
        </small>{/if}
      <!-- 总览：小八播报 + 全家合计 -->
      <section class="cap pcard2 hero">
        <div class="talk">
          <Mascot size={96} />
          <div class="bubble">{say}</div>
        </div>
        <div class="sums">
          {#each totals as t (t.t)}
            <div class="sum">
              <span class="pbadge {t.color}"><Icon name={t.icon} /></span>
              <div>
                <small>{t.t}</small>
                <div class="num">{t.v.toLocaleString()}<em>{t.unit}</em></div>
                {#if t.d !== null}
                  <small class="delta" class:up={t.d > 0} class:down={t.d < 0}>
                    比{compareWeek}
                    {sign(t.d)}
                  </small>
                {/if}
              </div>
            </div>
          {/each}
        </div>
      </section>

      {#if hasChallengeBoards}
        <SegTabs
          items={BOARD_GROUP_TABS}
          value={boardGroup}
          size="sm"
          ariaLabel="榜单分类"
          onChange={(id) => (boardGroup = id as 'core' | 'challenge' | 'all')}
        />
      {/if}

      <!-- 家庭各项领奖台 -->
      <div class="boards">
        {#each visibleBoards as b (b.t)}
          {@const ranked = b.rows.filter((r) => r.rank !== null)}
          {@const waiting = b.rows.filter((r) => r.rank === null)}
          {@const top = ranked.slice(0, 3)}
          <section class="cap pcard2 bcard">
            <header>
              <span class="pbadge {b.color}"><Icon name={b.icon} /></span>
              <div class="ttl">{b.t}</div>
              <span class="pill">{b.hint}</span>
            </header>

            {#if top.length}
              <div class="podium">
                {#each [top[1], top[0], top[2]] as r, i (r?.memberId ?? `empty${i}`)}
                  {#if r}
                    <div class="col p{Math.min(r.rank ?? 3, 3)}" class:me={isMe(r)}>
                      <div class="who">
                        {#if r.rank === 1}
                          <span class="crown" aria-hidden="true">
                            <Icon name="crown" size={26} />
                          </span>
                        {/if}
                        <span class="ava">
                          <Avatar name={r.avatar} size={r.rank === 1 ? 72 : 56} />
                        </span>
                        <b class="name">{displayName(r)}</b>
                        <span class="score">{b.fmt(r.value!)}<small>{b.unit}</small></span>
                      </div>
                      <div class="step"><span>{r.rank}</span></div>
                    </div>
                  {:else}
                    <div class="col ghost"></div>
                  {/if}
                {/each}
              </div>
            {:else}
              <EmptyState
                title={period + '领奖台还空着'}
                hint={back && b.empty
                  ? '上周没有符合条件的成绩。'
                  : (b.empty ??
                    `${period}完整练习至少 ${BOARD_MIN_SAMPLES} 次、共 ${BOARD_MIN_CHARS} 个目标字符。`)}
              >
                {#snippet art()}
                  <svg
                    viewBox="0 0 64 52"
                    width="56"
                    height="46"
                    aria-hidden="true"
                    fill="none"
                    stroke="#2a2838"
                    stroke-width="3"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                  >
                    <rect x="6" y="26" width="16" height="18" rx="4" fill="#9fd7ea" />
                    <rect x="24" y="14" width="16" height="30" rx="4" fill="#ffbe2e" />
                    <rect x="42" y="30" width="16" height="14" rx="4" fill="#ffd8e5" />
                    <path d="M29 10l3-5 3 5" stroke="#e79a0c" />
                  </svg>
                {/snippet}
              </EmptyState>
            {/if}

            {#if ranked.length > 3}
              <ol class="rest">
                {#each ranked.slice(3) as r (r.memberId)}
                  <li class:me={isMe(r)}>
                    <span class="rk">{r.rank}</span>
                    <Avatar name={r.avatar} size={36} />
                    <b>{displayName(r)}</b>
                    <span class="v">{b.fmt(r.value!)}<small>{b.unit}</small></span>
                  </li>
                {/each}
              </ol>
            {/if}

            {#if waiting.length}
              <div class="wait">
                <div class="label">候场区</div>
                {#each waiting as r (r.memberId)}
                  {@const samples = r.sampleCount ?? 0}
                  <div class="wrow" class:me={isMe(r)}>
                    <Avatar name={r.avatar} size={36} />
                    <div class="wmain">
                      <div class="wtop">
                        <b>{displayName(r)}</b>
                        <small>
                          {r.need
                            ? waitingLabel(r)
                            : b.empty && b.t !== '勤奋榜'
                              ? period + '未上榜'
                              : r.speedSource
                                ? speedSourceLabel[r.speedSource]
                                : b.t === '勤奋榜'
                                  ? period + '暂无有效练习'
                                  : r.count
                                    ? '还没有英文课速度'
                                    : '还没开始练'}
                        </small>
                      </div>
                      {#if r.need}
                        {@const fraction =
                          r.sampleChars === undefined
                            ? samples / (samples + r.need)
                            : Math.min(
                                samples / BOARD_MIN_SAMPLES,
                                r.sampleChars / BOARD_MIN_CHARS,
                              )}
                        <div class="meter">
                          <i style:width="{fraction * 100}%"></i>
                        </div>
                      {/if}
                    </div>
                  </div>
                {/each}
              </div>
            {:else if !b.rows.length}
              <div class="muted">还没有人参加</div>
            {/if}
          </section>
        {/each}
      </div>

      <!-- 每人一周打卡 -->
      {#if people.length}
        <section class="cap pcard2">
          <header>
            <span class="pbadge c-sea"><Icon name="calendar" /></span>
            <div class="ttl">一周打卡</div>
            <span class="pill">每天有效练习次数 · 和{compareWeek}比</span>
          </header>
          <div class="grid" role="table">
            <div class="gh" role="row">
              <span role="columnheader">小伙伴</span>
              <span class="days" role="columnheader">
                {#each WEEK as d, i (d)}<i class:today={i === today}>{d}</i>{/each}
              </span>
              <span role="columnheader">时长</span>
              <span role="columnheader">打对</span>
              <span role="columnheader">速度</span>
              <span role="columnheader">准确率</span>
            </div>
            {#each people as p (p.r.memberId)}
              <div class="gr" class:me={isMe(p.r)} role="row">
                <span class="pn" role="cell">
                  <Avatar name={p.r.avatar} size={40} /><b>{displayName(p.r)}</b>
                </span>
                <span class="days" role="cell">
                  {#each WEEK as d, i (d)}
                    {@const n = p.r.days?.[i] ?? 0}
                    <i
                      class="dot"
                      class:l1={n === 1}
                      class:l2={n === 2}
                      class:l3={n >= 3}
                      class:future={i > today}
                      class:today={i === today}
                      title="周{d} · {n} 次有效练习"
                    >
                      {n || ''}
                    </i>
                  {/each}
                </span>
                <span class="m" role="cell" data-k="时长">
                  {p.r.minutes === 0 && p.r.count > 0 ? '<1' : (p.r.minutes ?? '–')}<small>
                    分钟
                  </small>
                </span>
                <span class="m" role="cell" data-k="打对">
                  {p.r.chars?.toLocaleString() ?? '–'}<small>字</small>
                </span>
                <span class="m" role="cell" data-k="速度">
                  {p.speed !== null ? Math.round(p.speed) : '–'}<small>词/分</small>
                  {#if p.dSpeed !== null}<em class:up={p.dSpeed > 0} class:down={p.dSpeed < 0}>
                      {sign(p.dSpeed)}
                    </em>{/if}
                </span>
                <span class="m" role="cell" data-k="准确率">
                  {p.acc !== null ? pct(p.acc) + '%' : '–'}
                  {#if p.dAcc !== null}<em class:up={p.dAcc > 0} class:down={p.dAcc < 0}>
                      {sign(p.dAcc)}
                    </em>{/if}
                </span>
              </div>
            {/each}
          </div>
        </section>
      {/if}

      <p class="ptip foot">
        每周一 0 点重新开始。勤奋榜统计有目标的正式课、加练和合格出海活动，已完成或满 30
        秒算一次。入门和游戏不计入。 速度榜和准确率榜只统计已完成且无异常的正式课和加练，至少 {BOARD_MIN_SAMPLES}
        次、共 {BOARD_MIN_CHARS} 个目标字符。 英文速度不含中文课和邮局。总分榜累加{period}每课最高分，最长连击榜看{period}通关局，进步榜看{period}超过旧纪录的总分。
      </p>
    {/if}
  </div>
</section>

<style>
  .board-actions {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .seg {
    margin-left: auto;
    display: flex;
    padding: 4px;
    gap: 4px;
    border: var(--bw) solid var(--ink);
    border-radius: 99px;
    background: var(--card);
    box-shadow: 0 4px 0 var(--ink);
  }
  .seg button {
    white-space: nowrap;
    border: 0;
    background: none;
    padding: 6px 16px;
    border-radius: 99px;
    font-weight: 700;
    font-size: 16px;
    color: var(--ink-soft);
  }
  .seg button.on {
    background: var(--ink);
    color: #fff;
  }
  .boards {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 320px), 1fr));
    gap: 24px;
    align-items: stretch;
  }
  .bcard {
    gap: 20px;
  }

  /* 领奖台：2-1-3 摆放，台阶高度不同 */
  .podium {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    align-items: end;
    gap: 10px;
    padding: 18px 8px 0;
    border-radius: 16px;
    background:
      radial-gradient(
        circle at 50% 30%,
        color-mix(in srgb, var(--ring) 28%, transparent),
        transparent 60%
      ),
      var(--paper);
    border-bottom: var(--bw) solid var(--ink);
    overflow: hidden;
  }
  .col {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    min-width: 0;
    animation: pop 0.5s cubic-bezier(0.2, 0.9, 0.3, 1.3) both;
  }
  .col.p1 {
    animation-delay: 0.12s;
  }
  .col.p3 {
    animation-delay: 0.24s;
  }
  @keyframes pop {
    from {
      opacity: 0;
      transform: translateY(24px);
    }
  }
  .who {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    position: relative;
    min-width: 0;
    max-width: 100%;
  }
  .crown {
    color: #d99c00;
    line-height: 1;
    margin-bottom: -4px;
    animation: bob 2.4s ease-in-out infinite;
  }
  @keyframes bob {
    50% {
      transform: translateY(-4px) rotate(-6deg);
    }
  }
  .ava {
    display: grid;
    border-radius: 50%;
    border: var(--bw) solid var(--ink);
    background: var(--card);
  }
  .p1 .ava {
    box-shadow: 0 0 0 5px var(--ring);
  }
  .name {
    margin-top: 6px;
    font-size: 16px;
    line-height: 1.2;
    max-width: 100%;
    text-align: center;
    overflow-wrap: anywhere;
  }
  .score {
    font-family: var(--f-num);
    font-weight: 800;
    font-size: 26px;
    line-height: 1.1;
  }
  .p1 .score {
    font-size: 34px;
  }
  .score small,
  .v small {
    font-family: var(--f-body);
    font-size: 13px;
    font-weight: 700;
    color: var(--ink-soft);
    margin-left: 3px;
  }
  .step {
    width: 100%;
    border: var(--bw) solid var(--ink);
    border-bottom: 0;
    border-radius: 14px 14px 0 0;
    display: grid;
    place-items: start center;
    padding-top: 8px;
    font-family: var(--f-num);
    font-weight: 800;
    font-size: 34px;
    color: var(--ink);
  }
  .p1 .step {
    height: 110px;
    background: var(--ring);
    font-size: 44px;
  }
  .p2 .step {
    height: 78px;
    background: var(--sea-2);
  }
  .p3 .step {
    height: 56px;
    background: color-mix(in srgb, var(--pinky) 60%, white);
  }
  .step span {
    -webkit-text-stroke: 0;
    text-shadow: 0 3px 0 color-mix(in srgb, white 60%, transparent);
  }
  .col.me .name::after {
    content: '（我）';
    color: var(--index);
    font-size: 14px;
  }

  .rest {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .rest li {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 8px 14px;
    border-radius: 14px;
    background: var(--paper);
    font-size: 17px;
  }
  .rk {
    width: 26px;
    text-align: center;
    font-family: var(--f-num);
    font-weight: 800;
    font-size: 22px;
    color: var(--ink-soft);
  }
  .v {
    margin-left: auto;
    font-family: var(--f-num);
    font-weight: 800;
    font-size: 22px;
  }
  .rest li.me,
  .wrow.me {
    background: #fff3c4;
  }

  .wait {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .wait .label {
    font-size: 14px;
    font-weight: 700;
    color: var(--ink-soft);
    letter-spacing: 1px;
  }
  .wrow {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 8px 14px;
    border-radius: 14px;
    border: 2px dashed color-mix(in srgb, var(--ink) 18%, transparent);
  }
  .wmain {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .wtop {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 10px;
    font-size: 16px;
  }
  .wtop small {
    color: var(--ink-soft);
    font-weight: 700;
    overflow-wrap: anywhere;
  }
  .meter {
    height: 8px;
    border-radius: 99px;
    background: var(--paper-2);
    overflow: hidden;
  }
  .meter i {
    display: block;
    height: 100%;
    border-radius: 99px;
    background: var(--middle);
    transition: width 0.5s;
  }

  /* 总览 */
  .hero {
    flex-direction: row;
    align-items: center;
    gap: 28px;
    flex-wrap: wrap;
    background:
      radial-gradient(
        circle at 8% 50%,
        color-mix(in srgb, var(--sea) 70%, transparent),
        transparent 40%
      ),
      var(--card);
  }
  .talk {
    display: flex;
    align-items: center;
    gap: 6px;
    flex: 1 1 360px;
    min-width: 0;
  }
  .sums {
    display: grid;
    grid-template-columns: repeat(4, minmax(140px, 1fr));
    gap: 12px;
    flex: 2 1 600px;
  }
  .sum {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 12px 14px;
    border-radius: 16px;
    background: var(--paper);
  }
  .sum > div {
    min-width: 0;
  }
  .sum .delta {
    white-space: nowrap;
  }
  .sum small {
    display: block;
    color: var(--ink-soft);
    font-weight: 500;
    font-size: 13px;
  }
  .num {
    white-space: nowrap;
    font-family: var(--f-num);
    font-weight: 800;
    font-size: 30px;
    line-height: 1.1;
  }
  .num em {
    font-style: normal;
    font-family: var(--f-body);
    font-size: 13px;
    font-weight: 700;
    color: var(--ink-soft);
    margin-left: 3px;
  }
  .delta.up,
  .m em.up {
    color: var(--good-ink);
  }
  .delta.down,
  .m em.down {
    color: var(--bad-ink);
  }

  /* 一周打卡 */
  .grid {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .gh,
  .gr {
    display: grid;
    grid-template-columns: minmax(150px, 1.3fr) auto repeat(4, minmax(90px, 1fr));
    align-items: center;
    gap: 16px;
    padding: 8px 14px;
    border-radius: 14px;
  }
  .gh {
    font-size: 13px;
    font-weight: 700;
    color: var(--ink-soft);
    padding-block: 0;
  }
  .gr {
    background: var(--paper);
  }
  .gr.me {
    background: #fff3c4;
  }
  .pn {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
    font-size: 17px;
  }
  .pn b {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .days {
    display: grid;
    grid-template-columns: repeat(7, 34px);
    gap: 6px;
    justify-items: center;
  }
  .days i {
    font-style: normal;
  }
  .gh .days i.today {
    color: var(--index);
  }
  .dot {
    width: 34px;
    height: 34px;
    border-radius: 10px;
    display: grid;
    place-items: center;
    font-family: var(--f-num);
    font-weight: 800;
    font-size: 15px;
    background: color-mix(in srgb, var(--ink) 7%, transparent);
  }
  .dot.l1 {
    background: color-mix(in srgb, var(--middle) 40%, white);
  }
  .dot.l2 {
    background: color-mix(in srgb, var(--middle) 70%, white);
  }
  .dot.l3 {
    background: var(--middle);
    color: #fff;
  }
  .dot.today {
    outline: 2px solid var(--index);
    outline-offset: 2px;
  }
  .dot.future {
    background: none;
    border: 2px dashed color-mix(in srgb, var(--ink) 15%, transparent);
  }
  .m {
    font-family: var(--f-num);
    font-weight: 800;
    font-size: 22px;
    white-space: nowrap;
  }
  .m small {
    font-family: var(--f-body);
    font-size: 12px;
    color: var(--ink-soft);
    margin-left: 2px;
  }
  .m em {
    font-style: normal;
    font-family: var(--f-body);
    font-size: 13px;
    margin-left: 6px;
    color: var(--ink-soft);
  }
  .foot {
    text-align: center;
    margin: 0;
  }

  @media (max-width: 1100px) {
    .sums {
      grid-template-columns: repeat(2, 1fr);
    }
    .gh {
      display: none;
    }
    .gr {
      grid-template-columns: repeat(4, 1fr);
      gap: 10px 12px;
    }
    .pn,
    .gr .days {
      grid-column: 1 / -1;
    }
    .gr .days {
      justify-content: start;
    }
    .m::before {
      content: attr(data-k);
      display: block;
      font-family: var(--f-body);
      font-size: 12px;
      color: var(--ink-soft);
    }
  }
  @media (max-width: 600px) {
    .sums {
      grid-template-columns: 1fr 1fr;
      flex-basis: 100%;
    }
    .num {
      font-size: 24px;
    }
    .gr {
      grid-template-columns: 1fr 1fr;
    }
    .days {
      grid-template-columns: repeat(7, 1fr);
      width: 100%;
    }
    .dot {
      width: 100%;
      max-width: 34px;
      aspect-ratio: 1;
      height: auto;
    }
    .seg {
      margin-left: 0;
    }
    .podium {
      gap: 6px;
      padding: 14px 4px 0;
    }
    .score {
      font-size: 20px;
    }
    .p1 .score {
      font-size: 26px;
    }
  }

  .sum:not(:first-child) .pbadge {
    width: 24px;
    background: none;
    border: 0;
    color: var(--ink-soft);
  }
  .num,
  .m {
    font-variant-numeric: tabular-nums;
  }
</style>
