<!-- 课程地图：每个单元一座岛；空格 / 回车 = 继续上课 -->
<script lang="ts">
  import { MediaQuery } from 'svelte/reactivity';
  import { buildDrill, drillWeakKeys } from '../../engine/adaptive';
  import { detectWeakHand } from '../../engine/stats';
  import { daysPracticed, GOAL_MINUTES, today, weekMinutes } from '../../engine/goal';
  import { lessonBestsById, unitCleared } from '../../engine/metrics';
  import { weekStart, DAY } from '../../engine/time';
  import { isCleared } from '../../engine/progress';
  import { CHALLENGE_UNIT, ISLES, LESSONS, materialFor } from '../../content/lessons';
  import { GAMES } from '../../content/games';
  import { BADGES } from '../../content/badges';
  import { coinsFor, SHOP, shopItemAvailable } from '../../engine/combo';
  import type { CoinRow } from '../../store/db';
  import { unlockAudio } from '../../audio/sound';
  import { app } from '../state.svelte';
  import Avatar from '../components/Avatar.svelte';
  import GoalRing from '../components/GoalRing.svelte';
  import Icon from '../components/Icon.svelte';
  import SyncChip from '../components/SyncChip.svelte';

  const narrow = new MediaQuery('(max-width: 700px)');
  const perPage = $derived(narrow.current ? 2 : 4);
  const pages = $derived(Math.ceil(ISLES.length / perPage));
  /** n 课在岛上的位置（%）：左右交替的之字形，从上到下铺满整座岛 */
  const spots = (n: number) =>
    Array.from({ length: n }, (_, j) => [j % 2 ? 73 : 27, n > 1 ? 14 + (j * 76) / (n - 1) : 50]);

  const now = Date.now();
  const weekFrom = weekStart(now);
  const goal = $derived(today(app.sessions, now));
  const week = $derived(weekMinutes(app.sessions, now));
  const cur = $derived(app.currentLesson);
  const bests = $derived(lessonBestsById(app.scoredLessons, app.profile?.id ?? ''));
  let firstUnit = $state(app.mapUnit);
  const page = $derived(Math.floor(firstUnit / perPage));
  // 弱项加练：U1 完成后开放
  const drillOpen = $derived(isCleared(app.progress['1-6']));
  const challengeOpen = $derived(unitCleared(CHALLENGE_UNIT, LESSONS, app.progress));
  const unlockedGames = $derived(
    GAMES.filter((g) => isCleared(app.progress[g.unlockAfter])).length,
  );
  const weakHand = $derived(detectWeakHand(app.keyStats)?.hand);
  const weak = $derived(drillWeakKeys(app.keyStats, app.learnedKeys, weakHand).slice(0, 2));
  let coinHistory = $state.raw<readonly CoinRow[]>();
  const balance = $derived(
    coinHistory && app.profile
      ? coinsFor(coinHistory, app.profile.id, app.profile.badges)
      : undefined,
  );
  const wish = $derived(
    SHOP.find(
      (item) =>
        item.id === app.profile?.wish &&
        !app.profile?.badges?.[`own:${item.id}`] &&
        shopItemAvailable(item, now),
    ),
  );
  const harborOpen = $derived(app.activityContext.cleared('3-6'));
  const badgeCount = $derived(
    BADGES.filter((b) => Object.hasOwn(app.profile?.badges ?? {}, b.id)).length,
  );

  // 读取所有可兑换的练习奖励。
  $effect(() => {
    const id = app.profile?.id;
    const repo = app.repo;
    void app.dataRev;
    if (!id || !repo) return;
    let live = true;
    void repo.listCoinRecords(id).then(
      (rows) => {
        if (live) coinHistory = rows;
      },
      () => {
        if (live) coinHistory = undefined;
      },
    );
    return () => (live = false);
  });

  /** 节点保留完整分数的提示，大分数在节点内用千分缩写。 */
  const shortScore = (score: number) =>
    score < 10000 ? String(score) : `${Number((score / 1000).toFixed(1))}k`;

  function startLesson(id: string) {
    unlockAudio();
    app.route = { name: 'lesson', lessonId: id };
  }
  function startDrill() {
    unlockAudio();
    const learned = app.learnedKeys;
    const d = buildDrill(app.keyStats, learned, materialFor(learned), 90, Math.random, {
      weakHand,
    });
    if (d.text) app.route = { name: 'drill', text: d.text, weak: d.weak };
  }
  /** 毕业后的地图主动作与键盘快捷键使用同一个入口。 */
  function continueFromMap() {
    if (app.graduated) app.route = { name: 'harbor' };
    else startLesson(cur.id);
  }

  function onkeydown(e: KeyboardEvent) {
    if (
      e.defaultPrevented ||
      e.isComposing ||
      e.ctrlKey ||
      e.metaKey ||
      e.altKey ||
      (e.target instanceof Element &&
        e.target.closest('button, a, input, select, textarea, [contenteditable]'))
    )
      return;
    if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
      e.preventDefault();
      continueFromMap();
    }
  }
</script>

<svelte:window {onkeydown} />

<section class="screen on" id="map">
  <header class="top pagecol">
    <button
      class="cap me"
      onclick={() => {
        app.requestSync(0);
        app.route = { name: 'profiles' };
      }}
    >
      <Avatar name={app.profile?.avatar ?? ''} size={46} />{app.profile?.name ?? ''}
    </button>
    <div class="cap goal">
      <GoalRing minutes={goal.minutes} goal={GOAL_MINUTES} met={goal.met} />
      <div class="t">
        <b>{goal.met ? '今天的目标完成啦！' : `今天目标：上 1 节课或练 ${GOAL_MINUTES} 分钟`}</b><br
        />本周练了
        {daysPracticed(week)} 天
        <div class="week">
          {#each week as m, i (i)}<i class:y={m > 0}></i>{/each}
        </div>
      </div>
    </div>
    <div class="spacer"></div>
    <button class="cap btn small" onclick={() => (app.route = { name: 'badges' })}>
      <Icon name="medal" size={20} /> 勋章 {badgeCount}/{BADGES.length}
    </button>
    <button class="cap btn small" onclick={() => (app.route = { name: 'board' })}>
      <Icon name="medal" size={20} /> 本周排行
    </button>
    <button class="cap btn small" onclick={() => (app.route = { name: 'progress' })}>
      <Icon name="chart" size={20} /> 我的进步
    </button>
    <SyncChip />
    <button class="cap btn small" title="家长区" onclick={() => (app.route = { name: 'parent' })}>
      <Icon name="lock" size={20} /> 家长区
    </button>
  </header>
  <div class="sea pagecol">
    <!-- 岛和岛之间的航线 -->
    <svg class="searoute" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      <path d="M2 52 C 14 34, 24 70, 37 50 S 60 32, 63 52 S 86 70, 98 48" />
    </svg>
    <div class="isles">
      {#each ISLES.slice(page * perPage, (page + 1) * perPage) as isle, i (isle.name)}
        {@const u = page * perPage + i}
        {@const ls = LESSONS.filter((l) => l.unit === u)}
        {@const locked = !app.isUnlocked(ls[0]!.id)}
        {@const cleared = ls.filter((l) => isCleared(app.progress[l.id])).length}
        {@const POS = spots(ls.length)}
        <div
          class="isle"
          class:lock={locked}
          class:here={cur.unit === u}
          class:clear={cleared === ls.length}
        >
          <div class="name">{locked ? '🔒 ' : ''}{isle.name}</div>
          <div class="sub">{isle.sub}</div>
          <div class="nodes">
            <!-- 岛上的小路：按顺序连起每一课，走过的路变实线 -->
            <svg class="trail" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              {#each ls.slice(1) as l, j (l.id)}
                <line
                  x1={POS[j]![0]}
                  y1={POS[j]![1]}
                  x2={POS[j + 1]![0]}
                  y2={POS[j + 1]![1]}
                  class:walked={isCleared(app.progress[ls[j]!.id])}
                />
              {/each}
            </svg>
            {#each ls as l, j (l.id)}
              {@const p = app.progress[l.id]}
              {@const open = app.isUnlocked(l.id)}
              {@const isCur = l.id === cur.id}
              {@const best = bests.get(l.id)}
              {@const stars = l.kind === 'guide' ? undefined : p?.stars}
              <button
                class="node"
                class:done={!isCur && isCleared(p)}
                class:cur={isCur}
                class:lock={!open}
                class:quiz={l.kind === 'quiz'}
                class:scored={best !== undefined}
                style:left="{POS[j]![0]}%"
                style:top="{POS[j]![1]}%"
                disabled={!open}
                title={l.title}
                onclick={() => startLesson(l.id)}
              >
                <span class="node-label">
                  {l.kind === 'quiz' ? '考' : l.id}
                  {#if best && best.startedAt >= weekFrom && best.startedAt < weekFrom + 7 * DAY}
                    <span class="trophy" aria-label="本周新纪录">🏆</span>
                  {/if}
                </span>
                {#if stars || best}
                  <span class="node-meta">
                    {#if stars}
                      <span class="st">{'★'.repeat(stars)}{'☆'.repeat(3 - stars)}</span>
                    {/if}
                    {#if best}
                      <span class="best" title="个人最佳 {best.score} 分">
                        {shortScore(best.score)}
                      </span>
                    {/if}
                  </span>
                {/if}
                {#if p?.provisional}<span class="redo">待回炉</span>{/if}
              </button>
            {/each}
          </div>
          {#if !locked}<div class="isle-count">{cleared} / {ls.length}</div>{/if}
        </div>
      {/each}
    </div>
    {#if page > 0}
      <button class="cap btn small turn prev" onclick={() => (firstUnit = (page - 1) * perPage)}>
        ← 前面的岛
      </button>
    {/if}
    {#if page < pages - 1}
      <button class="cap btn small turn next" onclick={() => (firstUnit = (page + 1) * perPage)}>
        后面的岛 →
      </button>
    {/if}
    <div class="dock">
      {#if challengeOpen}
        <button
          class="cap btn sun"
          onclick={() => (app.route = { name: 'drill', challenge: true })}
        >
          今日挑战 · 专练你的弱键
        </button>
      {/if}
      <button class="cap btn" onclick={() => (app.route = { name: 'wardrobe' })}>
        <span><span aria-hidden="true">👒</span> 小八衣橱</span>
        <span class="hint">
          {balance === undefined
            ? '给小八换装'
            : wish
              ? `${wish.name}还差 ${Math.max(0, wish.price - balance)} 币`
              : `海星币 ${balance}`}
        </span>
      </button>
      {#if drillOpen && weak.length}
        <button class="cap btn sun" onclick={startDrill}>
          🎯 今日加练<span class="hint">
            {weak.map((k) => k.toUpperCase()).join(' 和 ')} 有点调皮，来练练？
          </span>
        </button>
      {/if}
      <button class="cap btn primary" onclick={continueFromMap}>
        ▶ {app.graduated ? '出海码头' : '继续上课'}<span class="hint">
          {app.graduated ? '用学到的本领去探险' : `${cur.id} · ${cur.title} · 按空格`}
        </span>
      </button>
      {#if harborOpen && !app.graduated}
        <button class="cap btn" onclick={() => (app.route = { name: 'harbor' })}>
          ⛵ 出海码头
        </button>
      {/if}
      <button
        class="cap btn post-entry"
        disabled={!harborOpen}
        onclick={() => (app.route = { name: 'postoffice' })}
      >
        💌 漂流瓶邮局<span class="hint">
          {harborOpen ? '自由练习 · 帮小八送一封信' : '完成 3-6 开放'}
        </span>
      </button>
      {#if app.learnedKeys.length > 1}
        <button
          class="cap btn"
          style="background:var(--pinky);color:#fff"
          onclick={() => {
            unlockAudio();
            app.route = { name: 'games' };
          }}
        >
          🎮 游戏<span class="hint">{unlockedGames} 种玩法，一局 3 分钟</span>
        </button>
      {/if}
    </div>
  </div>
</section>

<style>
  /* 把分数放在星级下面，窄屏也为航线和课程节点保留足够高度。 */
  .node {
    align-content: center;
    line-height: 1;
  }
  .node.scored {
    min-width: 54px;
    min-height: 46px;
    padding: 0;
    grid-template-columns: minmax(0, 1fr);
  }
  .scored .node-label {
    font-size: min(15px, 4cqh);
  }
  .trophy {
    font-size: 10px;
  }
  .node-meta {
    display: grid;
    justify-items: center;
    max-width: 100%;
  }
  .node-meta .st {
    letter-spacing: -1px;
    font-size: 9px;
  }
  .best {
    font: 800 11px/1.1 var(--f-num);
    letter-spacing: 0;
  }
  @media (max-width: 700px) {
    .isles {
      flex: 1 0 auto;
    }
    .isle {
      min-height: 320px;
    }
  }
</style>
