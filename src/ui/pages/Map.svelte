<!-- 课程地图：每个单元一座岛，空格 / 回车继续上课。by AI.Coding -->
<script lang="ts">
  import { MediaQuery } from 'svelte/reactivity';
  import { buildDrill, drillWeakKeys } from '../../engine/adaptive';
  import { detectWeakHand } from '../../engine/stats';
  import { daysPracticed, GOAL_MINUTES, today, weekMinutes } from '../../engine/goal';
  import { lessonBestsById, unitCleared } from '../../engine/metrics';
  import { weekStart, DAY } from '../../engine/time';
  import { isCleared } from '../../engine/progress';
  import { CHALLENGE_UNIT, ISLES, LESSONS, materialFor } from '../../content/lessons';
  import { ACTIVITIES } from '../../activities/index';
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
  import CourseSea from '../components/CourseSea.svelte';
  import CourseShore from '../components/CourseShore.svelte';
  import Mascot from '../components/Mascot.svelte';
  import { islandAppearance } from '../island-appearance';
  import { islandPalette } from '../art/island-palette';

  // 旧档案无需写库即可看到新版，主动恢复原装的孩子保留经典配色。
  const theme = $derived(islandAppearance(app.profile?.islandStyle).island);
  const palette = $derived(theme === undefined ? null : islandPalette(theme));

  const narrow = new MediaQuery('(max-width: 700px)');
  const perPage = $derived(narrow.current ? 2 : 4);
  const pages = $derived(Math.ceil(ISLES.length / perPage));
  /** n 课在岛上的位置（%）：左右交替的之字形，从上到下铺满整座岛 */
  const spots = (n: number) =>
    Array.from({ length: n }, (_, j) => [j % 2 ? 73 : 27, n > 1 ? 11 + (j * 78) / (n - 1) : 50]);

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
  const postOpen = $derived(app.activityContext.cleared('3-6'));
  const wish = $derived(
    SHOP.find(
      (item) =>
        item.id === app.profile?.wish &&
        app.profile?.badges?.[`own:${item.id}`] === undefined &&
        (!('season' in item) || postOpen) &&
        shopItemAvailable(item, now),
    ),
  );
  const fittingHint = $derived.by(() => {
    if (balance === undefined) return '试穿搭配';
    if (!wish) return `海星币 ${balance}`;
    return balance >= wish.price
      ? `可以买${wish.name}啦`
      : `${wish.name}还差 ${wish.price - balance} 币`;
  });
  const unlockedActivities = $derived(
    [...ACTIVITIES.values()].filter((a) => a.unlock(app.activityContext)).length,
  );
  const harborOpen = $derived(unlockedActivities > 0 || app.activityContext.cleared('1-1'));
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
      <Avatar name={app.profile?.avatar ?? ''} size={46} />
      {#if app.profile?.name}<span title={app.profile.name}>{app.profile.name}</span>{/if}
    </button>
    <button
      class="cap btn small style-room"
      aria-label="试衣间"
      title={wish && balance !== undefined ? `海星币 ${balance} · ${fittingHint}` : fittingHint}
      onclick={() => (app.route = { name: 'fitting', from: 'map' })}
    >
      <span><Icon name="shirt" size={18} />试衣间</span>
      <small>{fittingHint}</small>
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
      <Icon name="trophy" size={20} /> 本周排行
    </button>
    <button class="cap btn small" onclick={() => (app.route = { name: 'progress' })}>
      <Icon name="chart" size={20} /> 我的进步
    </button>
    <SyncChip />
    <button class="cap btn small" title="家长区" onclick={() => (app.route = { name: 'parent' })}>
      <Icon name="lock" size={20} /> 家长区
    </button>
  </header>
  <div
    class="sea pagecol"
    class:themed={!!palette}
    class:still={app.profile?.settings.animations === false}
    style:--sky={palette?.sky}
    style:--sea={palette?.sea}
    style:--sea-2={palette?.foam}
    style:--grass={palette?.grass}
    style:--sand={palette?.sand}
  >
    {#if theme !== undefined}
      <CourseSea {theme} />
    {/if}
    <div class="departure">
      <button class="cap embark" onclick={() => (app.route = { name: 'islands', from: 'map' })}>
        <span class="captain"><Mascot size={90} /></span>
        <span class="sail-copy">
          <strong>海岛闯关</strong>
          <span>12 座岛 · 收集贴纸</span>
        </span>
        <span class="launch"><Icon name="play" size={20} /></span>
      </button>
    </div>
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
          {#if theme !== undefined}
            <CourseShore unit={u} {theme} current={cur.unit === u} {locked} />
          {/if}
          <div class="name">
            {#if locked}<span class="isle-lock" aria-hidden="true">
                <Icon name="lock" size={14} />
              </span>{/if}{isle.name}
          </div>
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
                class:has-stars={Boolean(stars)}
                style:left="{POS[j]![0]}%"
                style:top="{POS[j]![1]}%"
                disabled={!open}
                title={l.title}
                onclick={() => startLesson(l.id)}
              >
                <span class="node-label">{l.kind === 'quiz' ? '考' : l.id}</span>
                {#if best}
                  <span class="best" title="个人最佳 {best.score} 分">
                    {shortScore(best.score)}
                  </span>
                {/if}
                {#if best && best.startedAt >= weekFrom && best.startedAt < weekFrom + 7 * DAY}
                  <span class="trophy" aria-label="本周新纪录" title="本周新纪录">
                    <Icon name="trophy" size={11} />
                  </span>
                {/if}
                {#if stars}
                  <span class="st" aria-label="{stars} 颗星">
                    <span class="st-on">{'★'.repeat(stars)}</span>{#if stars < 3}<span
                        class="st-off"
                      >
                        {'☆'.repeat(3 - stars)}
                      </span>{/if}
                  </span>
                {/if}
                {#if p?.provisional}<span class="redo">待回炉</span>{/if}
              </button>
            {/each}
          </div>
          {#if !locked}<div class="isle-count">{cleared} / {ls.length}</div>
          {:else}
            {@const gate = LESSONS.findLast((l) => l.unit === u - 1)}
            <div class="isle-gate">
              <Icon name="sail" size={14} />
              {gate
                ? gate.kind === 'quiz'
                  ? `过了${ISLES[u - 1]?.name ?? ''}小考就起航`
                  : `通关 ${gate.id} 就起航`
                : '即将开放'}
            </div>
          {/if}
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
      <div class="dock-main">
        <button class="cap btn primary dock-primary" onclick={continueFromMap}>
          <Icon name={app.graduated ? 'sail' : 'play'} size={22} />
          <span class="dock-copy">
            <strong>{app.graduated ? '出海码头' : '继续上课'}</strong>
            <span class="hint">
              {app.graduated ? '用学到的本领去探险' : `${cur.id} · ${cur.title} · 按空格`}
            </span>
          </span>
        </button>
        {#if challengeOpen || (drillOpen && weak.length)}
          <div class="dock-nudges">
            {#if challengeOpen}
              <button
                class="cap btn dock-nudge"
                onclick={() => (app.route = { name: 'drill', challenge: true })}
              >
                <Icon name="target" size={18} />
                <span class="dock-copy">
                  <strong>今日挑战</strong>
                  <span class="hint">专练你的弱键</span>
                </span>
              </button>
            {/if}
            {#if drillOpen && weak.length}
              <button class="cap btn dock-nudge" onclick={startDrill}>
                <Icon name="target" size={18} />
                <span class="dock-copy">
                  <strong>今日加练</strong>
                  <span class="hint">
                    {weak.map((k) => k.toUpperCase()).join(' 和 ')} 有点调皮
                  </span>
                </span>
              </button>
            {/if}
          </div>
        {/if}
      </div>
      <nav class="dock-nav" aria-label="快捷入口">
        {#if harborOpen && !app.graduated}
          <button class="cap btn dock-tile" onclick={() => (app.route = { name: 'harbor' })}>
            <span class="dock-ico c-sea"><Icon name="sail" size={18} /></span>
            <span class="dock-copy">
              <strong>出海码头</strong>
              <span class="hint">
                {postOpen
                  ? '自由探险与创作'
                  : unlockedActivities > 0
                    ? `已开放 ${unlockedActivities} 个玩法`
                    : '出海看看'}
              </span>
            </span>
          </button>
        {/if}
        <button
          class="cap btn dock-tile post-entry"
          disabled={!postOpen}
          onclick={() => (app.route = { name: 'postoffice' })}
        >
          <span class="dock-ico c-mint"><Icon name="mail" size={18} /></span>
          <span class="dock-copy">
            <strong>漂流瓶邮局</strong>
            <span class="hint">{postOpen ? '帮小八送一封信' : '完成 3-6 开放'}</span>
          </span>
        </button>
        {#if app.learnedKeys.length > 1}
          <button
            class="cap btn dock-tile"
            onclick={() => {
              unlockAudio();
              app.route = { name: 'games' };
            }}
          >
            <span class="dock-ico c-coral"><Icon name="gamepad" size={18} /></span>
            <span class="dock-copy">
              <strong>游戏</strong>
              <span class="hint">{unlockedGames} 种玩法，一局 3 分钟</span>
            </span>
          </button>
        {/if}
      </nav>
    </div>
  </div>
</section>

<style>
  .sea {
    --sky-height: clamp(80px, 12vh, 135px);
    isolation: isolate;
  }
  .top .btn.style-room {
    flex-direction: column;
    gap: 3px;
    background: #ffdf8a;
    line-height: 1.2;
  }
  .style-room span {
    display: flex;
    align-items: center;
    gap: 5px;
  }
  .style-room small {
    font-size: 12px;
    font-variant-numeric: tabular-nums;
  }
  @media (min-width: 701px) and (max-width: 1240px) {
    .top .btn :global(svg) {
      display: none;
    }
    .top .btn.style-room :global(svg) {
      display: block;
    }
  }
  .sea.themed {
    background: linear-gradient(
      var(--sea) var(--sky-height),
      color-mix(in srgb, var(--sea) 82%, var(--sea-2))
    );
  }
  /* 顶部集中放试装和闯关。保留主线练习的空格快捷键与底栏。 */
  .departure {
    height: var(--sky-height);
    flex: none;
    display: grid;
    place-items: center;
    position: relative;
    z-index: 1;
  }
  .embark {
    position: relative;
    display: flex;
    align-items: center;
    gap: 14px;
    border-radius: 24px;
    background: #ffd25a;
    padding: 5px 14px 6px 86px;
    box-shadow:
      inset 0 4px #ffed9f,
      inset 0 -5px #ffab38,
      0 5px var(--ink);
  }
  .embark:hover {
    background: #ffe378;
  }
  .captain {
    position: absolute;
    left: -16px;
    width: min(92px, calc(var(--sky-height) - 10px));
    aspect-ratio: 1;
    display: grid;
    place-items: center;
  }
  .captain :global(.mascot) {
    width: 100% !important;
    height: 100% !important;
  }
  .launch {
    display: grid;
    place-items: center;
    color: var(--card);
    width: 32px;
    height: 32px;
    border-radius: 50%;
    background: var(--ink);
  }
  .sail-copy {
    display: grid;
    text-align: left;
    font-size: 13px;
    font-weight: 700;
  }
  .sail-copy strong {
    font: 28px/1.15 var(--f-head);
    letter-spacing: 2px;
  }
  .sea .turn {
    top: calc(var(--sky-height) / 2 - 23px);
  }
  .sea .isles {
    padding-top: 26px;
    padding-bottom: 38px;
  }
  .sea.themed .isle {
    border: none;
    box-shadow: none;
    background: none;
    border-radius: 0;
  }
  .themed .isle.lock::after {
    content: none;
  }
  .themed .isle .name,
  .themed .isle .sub,
  .themed .isle-count {
    position: relative;
  }
  .themed .isle .sub {
    color: var(--ink);
    font-weight: 600;
  }
  .themed .isle.here .name {
    background: #ffde79;
  }
  .themed .node.done {
    background: #117861;
  }
  .themed .node.lock {
    background: var(--card);
  }
  .themed .trail line {
    stroke: color-mix(in srgb, var(--ink) 56%, var(--grass));
  }
  .themed .trail line.walked {
    stroke: #318264;
  }
  .themed .node.cur {
    box-shadow:
      0 5px var(--ink),
      0 0 0 6px #fff9db;
  }
  .still .node.cur {
    animation: none;
  }
  @media (min-width: 701px) {
    #map {
      overflow-y: auto;
    }
    #map .sea {
      min-height: 535px;
    }
    .isles {
      grid-template-columns: repeat(auto-fit, minmax(20%, 1fr));
    }
    .me {
      flex: none;
      max-width: 16%;
    }
    .me span {
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }
    .me :global(svg) {
      flex: none;
    }
    .top {
      gap: clamp(6px, 1vw, 16px);
    }
    .top .btn {
      white-space: nowrap;
    }
  }
  @media (min-width: 701px) and (max-width: 1160px) {
    .top {
      gap: 7px;
    }
    .top .me {
      gap: 6px;
      padding: 5px 10px 5px 4px;
      font-size: 17px;
    }
    .top .goal :global(.ring) {
      flex: none;
      width: 40px;
      height: 40px;
    }
    .top .goal .t {
      font-size: 13px;
    }
    .top .goal .t b {
      font-size: 14px;
    }
    .top :global(.sync) {
      flex-wrap: nowrap;
      padding: 7px;
    }
    .top :global(.sync.ok .txt) {
      display: none;
    }
    .top :global(.sync:not(.ok)) {
      white-space: normal;
      max-width: 112px;
      font-size: 13px;
    }
    .dock .dock-tile .dock-ico {
      display: none;
    }
  }
  @media (min-width: 701px) and (max-width: 1300px) {
    .top .btn {
      padding: 7px 9px;
      gap: 5px;
      font-size: 15px;
    }
    .top .goal {
      gap: 7px;
      padding: 5px 10px;
    }
    .goal .t b {
      font-size: 15px;
    }
    .dock .btn {
      padding-inline: 9px;
      gap: 6px;
    }
    .dock .dock-tile,
    .dock .dock-nudge {
      font-size: 15px;
    }
    .dock .dock-primary {
      font-size: 17px;
    }
    .dock .dock-nav,
    .dock .dock-main,
    .sea .dock {
      gap: 8px;
    }
    .sea .dock {
      padding-inline: 8px;
    }
  }
  @media (min-width: 701px) and (max-height: 810px) {
    .sea .isles {
      padding-block: 18px 30px;
    }
    .sea .isle {
      padding: 12px 0 9px;
    }
    .sea .isle:nth-child(2),
    .sea .isle:nth-child(4) {
      transform: translateY(11px);
    }
    .sea .isle:nth-child(3) {
      transform: translateY(-6px);
    }
    .sea .isle .name {
      font-size: 19px;
      padding: 1px 10px;
    }
    .sea .isle .sub {
      margin-block: 5px 0;
      font-size: 13px;
    }
  }
  @media (max-width: 700px) {
    .sea .turn {
      top: var(--sky-height);
    }
    .sea .isles {
      padding-top: 65px;
    }
  }
  /* 星星与本周新纪录奖杯挂在节点边缘，圆内仅留课号与最佳分。 */
  .nodes {
    margin-bottom: 6px;
  }
  .node {
    align-content: center;
    line-height: 1;
  }
  .node.has-stars {
    padding-bottom: 6px;
  }
  .node.scored {
    min-width: 56px;
    min-height: 50px;
    padding: 1px 4px 8px;
    gap: 1px;
    grid-template-columns: minmax(0, 1fr);
  }
  .scored .node-label {
    font-size: min(15px, 4cqh);
  }
  .isle-lock {
    display: inline-flex;
    vertical-align: -2px;
    margin-right: 4px;
    color: var(--ink-soft);
  }
  /* 还没到的岛：雾里的岛，保留岛形和颜色，只是淡、远、蒙一层雾 */
  .isle.lock {
    background: radial-gradient(ellipse 62% 66% at 50% 50%, #e3f1d6 0 70%, #f8eed6 72%);
    border-style: dashed;
    border-color: color-mix(in srgb, var(--ink) 50%, transparent);
    box-shadow:
      0 6px 0 color-mix(in srgb, var(--ink) 22%, var(--sea-2)),
      0 0 0 10px color-mix(in srgb, #fff 30%, transparent);
    filter: none;
    opacity: 1;
  }
  .isle.lock::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: inherit;
    pointer-events: none;
    background:
      radial-gradient(38% 16% at 28% 40%, #ffffffc0, transparent 70%),
      radial-gradient(42% 14% at 70% 62%, #ffffffb0, transparent 70%),
      radial-gradient(34% 12% at 40% 80%, #ffffff90, transparent 70%),
      linear-gradient(#ffffff40, #ffffff40);
  }
  .isle.lock .name {
    position: relative;
    z-index: 1;
    color: var(--ink-soft);
    border-color: color-mix(in srgb, var(--ink) 55%, transparent);
    box-shadow: 0 4px 0 color-mix(in srgb, var(--ink) 40%, transparent);
  }
  .isle.lock .node {
    background: #f6f2ea;
    color: color-mix(in srgb, var(--ink-soft) 80%, transparent);
    border-color: color-mix(in srgb, var(--ink) 40%, transparent);
    box-shadow: 0 4px 0 color-mix(in srgb, var(--ink) 30%, transparent);
  }
  .isle.lock :global(.trail line) {
    stroke: #cdb68a;
    opacity: 0.7;
  }
  .isle-gate {
    position: relative;
    z-index: 1;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 2px 10px;
    border: 2px solid color-mix(in srgb, var(--ink) 55%, transparent);
    border-radius: 12px;
    background: var(--card);
    color: var(--ink-soft);
    font-size: 13px;
    font-weight: 800;
    white-space: nowrap;
  }
  .trophy {
    position: absolute;
    top: -5px;
    left: -6px;
    z-index: 3;
    width: 20px;
    height: 20px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    background: var(--ring);
    color: var(--ink);
    border: 2px solid var(--ink);
    box-shadow: 0 2px 0 var(--ink);
  }
  .st {
    position: absolute;
    left: 50%;
    bottom: -9px;
    transform: translateX(-50%);
    z-index: 3;
    display: inline-flex;
    align-items: center;
    gap: 1px;
    padding: 1.5px 6px;
    border-radius: 99px;
    background: var(--ink);
    border: 1.5px solid var(--card);
    box-shadow: 0 2px 0 color-mix(in srgb, var(--ink) 40%, transparent);
    font-size: 11px;
    line-height: 1;
    letter-spacing: 0;
    white-space: nowrap;
  }
  .st-on {
    color: #ffd447;
  }
  .st-off {
    color: rgba(255, 255, 255, 0.36);
  }
  .best {
    font: 800 11.5px/1.1 var(--f-num);
    letter-spacing: 0;
    opacity: 0.96;
  }
  .dock {
    position: relative;
    z-index: 2;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 10px 14px;
    padding: 4px 18px 16px;
  }
  .dock-main {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 10px;
  }
  .dock-nudges {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .dock-nav {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 10px;
  }
  .dock .btn {
    flex-direction: row;
    align-items: center;
    text-align: left;
    gap: 10px;
    white-space: nowrap;
  }
  .dock-copy {
    display: flex;
    flex-direction: column;
    gap: 1px;
    min-width: 0;
    line-height: 1.25;
  }
  .dock-copy strong {
    font-weight: 800;
  }
  .dock .dock-primary {
    padding: 10px 22px;
    font-size: 20px;
  }
  .dock .dock-nudge {
    background: #fff4cc;
    padding: 8px 14px;
    font-size: 16px;
    border-radius: 14px;
    box-shadow: 0 4px 0 var(--ink);
  }
  .dock .dock-tile {
    padding: 8px 14px 8px 10px;
    font-size: 16px;
    border-radius: 15px;
    box-shadow: 0 4px 0 var(--ink);
  }
  .dock-tile:disabled {
    opacity: 0.62;
    cursor: not-allowed;
  }
  .dock-ico {
    width: 34px;
    height: 34px;
    border-radius: 10px;
    border: 2px solid var(--ink);
    display: grid;
    place-items: center;
    flex: none;
    color: var(--ink);
  }
  .dock-ico.c-sea {
    background: #bfe6f2;
  }
  .dock-ico.c-mint {
    background: #d3f2ea;
  }
  .dock-ico.c-coral {
    background: #ffdcd5;
  }
  .dock .hint {
    font-size: 12px;
    font-weight: 500;
  }
  @media (max-width: 700px) {
    .trophy {
      width: 18px;
      height: 18px;
      top: -4px;
      left: -5px;
    }
    .st {
      bottom: -8px;
      padding: 1.5px 5px;
      font-size: 10.5px;
    }
    .isles {
      flex: 1 0 auto;
    }
    .isle {
      min-height: 440px;
    }
    .dock {
      flex-direction: column;
      align-items: stretch;
      gap: 8px;
      padding: 4px 10px 12px;
    }
    .dock-main {
      flex-direction: column;
      align-items: stretch;
      gap: 8px;
    }
    .dock .dock-primary {
      width: 100%;
      justify-content: center;
      padding: 10px 14px;
      font-size: 18px;
    }
    .dock-nudges {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
      gap: 8px;
    }
    .dock-nav {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px;
    }
    .dock .dock-tile,
    .dock .dock-nudge {
      white-space: normal;
      padding: 8px 10px;
      font-size: 15px;
      gap: 8px;
    }
    .dock-copy strong {
      overflow-wrap: anywhere;
    }
  }
</style>
