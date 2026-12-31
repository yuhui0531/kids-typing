<!-- 课程地图：每个单元一座岛，空格 / 回车继续上课。by AI.Coding -->
<script lang="ts">
  import ShellCoin from '../components/ShellCoin.svelte';
  import { onMount, tick } from 'svelte';
  import { MediaQuery } from 'svelte/reactivity';
  import { buildDrill, drillWeakKeys } from '../../engine/adaptive';
  import { detectWeakHand, practiceKeyLabel } from '../../engine/stats';
  import { GOAL_MINUTES, today, weekPracticeDays } from '../../engine/goal';
  import { lessonBestsById, unitCleared } from '../../engine/metrics';
  import { weekStart, DAY } from '../../engine/time';
  import { isCleared, prerequisite } from '../../engine/progress';
  import { canUseShortcut } from '../../input/keyboard';
  import { guideMessage, lessonHint } from '../map-courses';
  import { CHALLENGE_UNIT, ISLES, LESSONS, materialFor, type Lesson } from '../../content/lessons';
  import { ACTIVITIES } from '../../activities/index';
  import { GAMES } from '../../content/games';
  import { BADGES } from '../../content/badges';
  import { buildCoral } from '../../engine/coral';
  import {
    coinsFor,
    isGamificationPass,
    ownsShopItem,
    SHOP,
    shopItemAvailable,
  } from '../../engine/combo';
  import type { CoinRow, SessionRec } from '../../store/db';
  import { unlockAudio } from '../../audio/sound';
  import { app } from '../state.svelte';
  import MemberMenu from '../components/MemberMenu.svelte';
  import GoalRing from '../components/GoalRing.svelte';
  import Icon from '../components/Icon.svelte';
  import SyncChip from '../components/SyncChip.svelte';
  import CourseSea from '../components/CourseSea.svelte';
  import CourseFinder from '../components/CourseFinder.svelte';
  import BackgroundEffect from '../components/BackgroundEffect.svelte';
  import CourseVoyage from '../components/CourseVoyage.svelte';
  import CourseShore from '../components/CourseShore.svelte';
  import Mascot from '../components/Mascot.svelte';
  import KeyboardStyleArt from '../components/KeyboardStyleArt.svelte';
  import IndividualKeycapArt from '../components/IndividualKeycapArt.svelte';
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

  // 常驻地图跨日后刷新目标、周练习和限时心愿，不改变正在浏览的岛。
  let now = $state(Date.now());
  onMount(() => {
    const timer = setInterval(() => (now = Date.now()), 60_000);
    return () => clearInterval(timer);
  });
  const weekFrom = $derived(weekStart(now));
  const goal = $derived(today(app.sessions, now));
  const week = $derived(weekPracticeDays(app.sessions, now));
  const days = $derived(week.filter(Boolean).length);
  const intro = $derived(guideMessage(app.progress, days));
  const islandsOpen = $derived(isCleared(app.progress['1-1']));
  const cur = $derived(app.currentLesson);
  const pickerTitle = $props.id();
  let picker: HTMLDialogElement;
  let replayLesson = $state.raw<Lesson>();
  let previous = $state.raw<SessionRec>();
  let coralLoading = $state(false);
  const weakHand = $derived(detectWeakHand(app.keyStats)?.hand);
  const coral = $derived(
    replayLesson && !coralLoading
      ? buildCoral(replayLesson, [], undefined, weakHand, previous?.perKey)
      : undefined,
  );
  // 只有实际抽中的词含上次打错的字，才说明是练错词。满分和无明细时练本课重点。
  const missedWord = $derived(
    coral?.ime?.some((word) =>
      [...word.hanzi].some((key) => (previous?.perKey?.[key]?.err ?? 0) > 0),
    ),
  );
  const bests = $derived(lessonBestsById(app.scoredLessons, app.profile?.id ?? ''));
  let firstUnit = $state(app.mapUnit);
  const page = $derived(Math.floor(firstUnit / perPage));
  const away = $derived(page !== Math.floor(cur.unit / perPage));
  let islesHeight = $state(0);
  // 极矮的窗口里只滚动关卡区。进入地图和窗口缩小时，优先保留正在操作的关卡。
  $effect(() => {
    if (!islesHeight || away) return;
    const current = document.getElementById('course-' + cur.id);
    const region = current?.closest('.isles');
    if (region && region.scrollHeight > islesHeight) {
      (region.querySelector('.node:focus') ?? current)?.scrollIntoView({ block: 'nearest' });
    }
  });
  let focused = $state.raw<Lesson>();
  let hovered = $state.raw<Lesson>();
  const preview = $derived(hovered ?? focused);
  const completed = $derived(LESSONS.filter((l) => isCleared(app.progress[l.id])).length);
  function pageRange(index: number) {
    const islands = ISLES.slice(index * perPage, (index + 1) * perPage);
    return islands.length > 1 ? `${islands[0]!.name} — ${islands.at(-1)!.name}` : islands[0]?.name;
  }

  /** 找课和回到当前课只定位，不开课；未解锁节点仍保持禁用。 */
  async function locate(lesson: Lesson) {
    firstUnit = lesson.unit;
    hovered = undefined;
    await tick();
    const node = document.getElementById('course-' + lesson.id);
    if (!node) return;
    const target = node.matches(':disabled') ? node.parentElement : node;
    target?.focus({ preventScroll: true });
    node.scrollIntoView({ block: 'nearest' });
    focused = lesson;
  }

  /** 翻岛只切视野，底栏和空格仍指向当前进度。 */
  function turn(index: number) {
    firstUnit = index * perPage;
    focused = hovered = undefined;
  }

  /** 快速换人沿用档案加载、待传队列与同名档案 ID 校验。 */
  async function switchTo(id: string) {
    const person = app.profiles.find((p) => p.id === id);
    if (!person || person.id === app.profile?.id) return;
    const entry = app.route;
    try {
      await app.selectProfile(person);
    } catch {
      // 加载失败由档案层返回选人页，切换期间已离开此地图则不打扰新页面。
      if (app.route === entry) app.route = { name: 'profiles' };
    }
  }
  // 弱项加练：U1 完成后开放
  const drillOpen = $derived(isCleared(app.progress['1-6']));
  const challengeOpen = $derived(unitCleared(CHALLENGE_UNIT, LESSONS, app.progress));
  const unlockedGames = $derived(
    GAMES.filter((g) => isCleared(app.progress[g.unlockAfter])).length,
  );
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
        !ownsShopItem(item.id, app.profile?.badges) &&
        (!('season' in item) || postOpen) &&
        shopItemAvailable(item, now),
    ),
  );
  const fittingHint = $derived.by(() => {
    if (balance === undefined) return '试穿搭配';
    if (!wish) return String(balance);
    return balance >= wish.price ? '可兑换啦' : `还差 ${wish.price - balance}`;
  });
  const fittingTitle = $derived.by(() => {
    if (balance === undefined) return fittingHint;
    if (!wish) return `贝壳币 ${balance}`;
    return `贝壳币 ${balance} · ${wish.name}${fittingHint}${balance < wish.price ? ' 枚' : ''}`;
  });
  const unlockedActivities = $derived(
    [...ACTIVITIES.values()].filter((a) => a.unlock(app.activityContext)).length,
  );
  const harborOpen = $derived(unlockedActivities > 0 || islandsOpen);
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

  /** 地图上的已通关正式课提供两种重练方式，未通关课程直接进入打字。 */
  async function chooseLesson(lesson: Lesson) {
    if (lesson.kind === 'guide' || (app.progress[lesson.id]?.stars ?? 0) === 0) {
      startLesson(lesson.id);
      return;
    }
    // 先用最近的成绩显示错键，旧记录才按需读取本人的完整历史。
    const member = app.profile?.id;
    const repo = app.repo;
    const lastPass = (sessions: readonly SessionRec[]) =>
      sessions.findLast(
        (entry) =>
          entry.kind === 'lesson' && entry.refId === lesson.id && isGamificationPass(entry),
      );
    previous = lastPass(app.sessions);
    replayLesson = lesson;
    coralLoading = !previous && !!member && !!repo;
    await tick();
    if (!picker?.isConnected || picker.open) return;
    picker.showModal();
    if (coralLoading && member && repo) {
      try {
        const older = lastPass(await repo.listSessions(member));
        if (replayLesson === lesson && app.profile?.id === member && app.repo === repo)
          previous = older;
      } catch {
        // 成绩明细读取失败仍能用本课重点开始练习。
        if (replayLesson === lesson) previous = undefined;
      } finally {
        if (replayLesson === lesson) coralLoading = false;
      }
    }
  }

  /** 直接使用窗口展示的同一组错键，避免二次抽题。 */
  function startCoral(lesson: Lesson) {
    if (!picker.open || replayLesson !== lesson || !coral || !app.isUnlocked(lesson.id)) return;
    unlockAudio();
    picker.close();
    app.route = {
      name: 'drill',
      coralFor: lesson.id,
      ...coral,
    };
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

  /** 不占用系统快捷键，也不从找课、换人等弹层透传按键。 */
  function onkeydown(e: KeyboardEvent) {
    if (
      !canUseShortcut(e) ||
      (e.target instanceof Element && e.target.closest('button, a, select, .nodes'))
    )
      return;
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      continueFromMap();
    }
  }
</script>

<svelte:window {onkeydown} />

<section class="screen on" id="map">
  <header class="top pagecol">
    {#if app.profile}<MemberMenu
        profile={app.profile}
        size={48}
        prominent
        onSwitch={switchTo}
      />{/if}
    <div class="goal">
      <GoalRing minutes={goal.minutes} goal={GOAL_MINUTES} met={goal.met} />
      <div class="t">
        <b>
          {intro && isCleared(app.progress['0-3'])
            ? '入门完成！'
            : goal.met
              ? '今天的目标完成啦！'
              : `今日目标 · 1 节课或 ${GOAL_MINUTES} 分钟`}
        </b>
        <div class="week">
          {#if intro}<span>{intro}</span>
          {:else}
            <span>本周练了 {days} 天</span>
            {#each week as practiced, i (i)}<i class:y={practiced}></i>{/each}
          {/if}
        </div>
      </div>
    </div>
    <button
      class="cap btn style-room"
      aria-label="试衣间"
      aria-describedby="fitting-hint"
      title={fittingTitle}
      onclick={() => (app.route = { name: 'fitting', from: 'map' })}
    >
      <span><Icon name="shirt" size={20} />试衣间</span>
      <small>
        {#if balance !== undefined}
          <ShellCoin size={16} />
          <span class:wish={!!wish}>{wish?.name ?? '贝壳币'}</span>
        {/if}
        {fittingHint}
      </small>
    </button>
    <span hidden id="fitting-hint">{fittingTitle}</span>
    <button class="cap btn medals-key" onclick={() => (app.route = { name: 'badges' })}>
      <span><Icon name="medal" size={20} />勋章</span>
      <small>{badgeCount} / {BADGES.length}</small>
    </button>
    <button class="cap btn" onclick={() => (app.route = { name: 'board' })}>
      <Icon name="trophy" size={20} /> 本周排行
    </button>
    <button class="cap btn" onclick={() => (app.route = { name: 'progress' })}>
      <Icon name="chart" size={20} /> 我的进步
    </button>
    <SyncChip keycap />
    <button class="cap btn" title="家长区" onclick={() => (app.route = { name: 'parent' })}>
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
    {#if app.profile?.settings.wear?.effect}
      <BackgroundEffect
        effect={app.profile.settings.wear.effect}
        animated={app.profile.settings.animations !== false}
      />
    {/if}
    <div class="departure">
      <button class="cap embark" onclick={() => (app.route = { name: 'islands', from: 'map' })}>
        <span class="captain"><Mascot size={90} /></span>
        <span class="sail-copy">
          <strong>海岛闯关</strong>
          <span>{islandsOpen ? '12 座岛 · 收集贴纸' : '完成 1-1 开放'}</span>
        </span>
        <span class="launch"><Icon name={islandsOpen ? 'play' : 'lock'} size={20} /></span>
      </button>
      <div class="map-tools">
        <CourseFinder {locate} />
        {#if away}
          <button class="back-course" onclick={() => locate(cur)}>回到 {cur.id}</button>
        {/if}
      </div>
    </div>
    <!-- 岛和岛之间的航线 -->
    <svg class="searoute" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      <path d="M2 52 C 14 34, 24 70, 37 50 S 60 32, 63 52 S 86 70, 98 48" />
    </svg>
    <div class="isles" bind:clientHeight={islesHeight}>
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
          <div
            class="nodes"
            tabindex="-1"
            role="group"
            aria-label={isle.name}
            onfocusout={() => (focused = undefined)}
          >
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
              {@const hint = lessonHint(l, app.progress)}
              <button
                id={'course-' + l.id}
                class="node"
                class:found={focused === l}
                class:done={!isCur && isCleared(p)}
                class:cur={isCur}
                class:lock={!open}
                class:quiz={l.kind === 'quiz'}
                class:scored={best !== undefined}
                class:has-stars={Boolean(stars)}
                style:left="{POS[j]![0]}%"
                style:top="{POS[j]![1]}%"
                aria-current={isCur ? 'step' : undefined}
                disabled={!open}
                aria-label={`${l.id} · ${l.title} · ${hint}${best ? ' · 最佳 ' + best.score + ' 分' : ''}`}
                onpointerenter={() => (hovered = l)}
                onpointerleave={() => (hovered = undefined)}
                onfocus={() => (focused = l)}
                onclick={() => chooseLesson(l)}
              >
                <span class="node-label">
                  {l.kind === 'quiz' ? (open && !isCleared(p) ? '可挑战' : '考') : l.id}
                </span>
                {#if !open}<span class="lock-sign"><Icon name="lock" size={12} /></span>{/if}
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
            {@const gate = prerequisite(ls[0]!.id, LESSONS)}
            <div class="isle-gate">
              <Icon name="sail" size={14} />
              {gate ? `完成 ${gate.id} 开放` : '即将开放'}
            </div>
          {/if}
        </div>
      {/each}
    </div>
    {#if preview && Math.floor(preview.unit / perPage) === page}
      <span class="lesson-preview" aria-hidden="true">
        {preview.id} · {preview.title} · {lessonHint(preview, app.progress)}
      </span>
    {/if}
    {#if page > 0}
      <button class="cap btn turn prev" onclick={() => turn(page - 1)}>
        <Icon name="back" size={20} />
        <span>前面的岛<small>{pageRange(page - 1)}</small></span>
      </button>
    {/if}
    {#if page < pages - 1}
      <button class="cap btn turn next" onclick={() => turn(page + 1)}>
        <span>后面的岛<small>{pageRange(page + 1)}</small></span>
        <Icon name="back" size={20} />
      </button>
    {/if}
    <CourseVoyage {completed} total={LESSONS.length} />
    <nav class="dock" aria-label="快捷入口">
      <button class="cap btn primary dock-primary" onclick={continueFromMap}>
        <span class="dock-ico"><Icon name={app.graduated ? 'sail' : 'play'} size={20} /></span>
        <span class="dock-copy">
          <strong>{app.graduated ? '出海码头' : '继续上课'} <kbd>空格</kbd></strong>
          <span class="hint">
            {app.graduated ? '用学到的本领去探险' : `${cur.id} · ${cur.title}`}
          </span>
        </span>
      </button>
      {#if challengeOpen}
        <button class="cap btn" onclick={() => (app.route = { name: 'drill', challenge: true })}>
          <span class="dock-ico c-sun"><Icon name="target" size={20} /></span>
          <span class="dock-copy">
            <strong>今日挑战</strong>
            <span class="hint">专练你的弱键</span>
          </span>
        </button>
      {/if}
      {#if drillOpen && weak.length}
        <button class="cap btn" onclick={startDrill}>
          <span class="dock-ico c-lilac"><Icon name="bolt" size={20} /></span>
          <span class="dock-copy">
            <strong>今日加练</strong>
            <span class="hint">
              {weak.map((k) => practiceKeyLabel(k, app.keyStats)).join(' 和 ')} 有点调皮
            </span>
          </span>
        </button>
      {/if}
      {#if harborOpen && !app.graduated}
        <button class="cap btn" onclick={() => (app.route = { name: 'harbor' })}>
          <span class="dock-ico c-sea"><Icon name="sail" size={20} /></span>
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
        class="cap btn post-entry"
        disabled={!postOpen}
        onclick={() => (app.route = { name: 'postoffice' })}
      >
        <span class="dock-ico c-mint"><Icon name={postOpen ? 'mail' : 'lock'} size={20} /></span>
        <span class="dock-copy">
          <strong>漂流瓶邮局</strong>
          <span class="hint">{postOpen ? '帮小八送一封信' : '完成 3-6 开放'}</span>
        </span>
      </button>
      {#if app.learnedKeys.length > 1}
        <button
          class="cap btn"
          onclick={() => {
            unlockAudio();
            app.route = { name: 'games' };
          }}
        >
          <span class="dock-ico c-coral"><Icon name="gamepad" size={20} /></span>
          <span class="dock-copy">
            <strong>游戏</strong>
            <span class="hint">{unlockedGames} 种 · 每局 3 分钟</span>
          </span>
        </button>
      {/if}
    </nav>
  </div>
</section>

<dialog
  class="popup-panel lesson-picker"
  bind:this={picker}
  aria-labelledby={pickerTitle}
  onclose={() => (replayLesson = undefined)}
>
  {#if replayLesson}
    {@const lesson = replayLesson}
    <header class="picker-heading">
      <h2 id={pickerTitle}>
        <span class="lesson-number">{lesson.id}</span>
        <span>{lesson.title}</span>
      </h2>
      <span class="picker-reef" aria-hidden="true">
        <IndividualKeycapArt design="coral-reef" />
      </span>
    </header>
    <div class="practice-options">
      <button
        class="cap btn primary"
        aria-labelledby={pickerTitle + '-practice'}
        aria-describedby={pickerTitle + '-practice-detail'}
        onclick={() => {
          picker.close();
          startLesson(lesson.id);
        }}
      >
        <span class="practice-icon" aria-hidden="true"><KeyboardStyleArt design="aurora" /></span>
        <span class="practice-copy">
          <span id={pickerTitle + '-practice'}>进行打字</span>
          <small id={pickerTitle + '-practice-detail'}>完整练习本关</small>
        </span>
        <span class="practice-arrow"><Icon name="back" size={18} /></span>
      </button>
      <button
        class="cap btn coral-choice"
        aria-labelledby={pickerTitle + '-coral'}
        aria-describedby={pickerTitle + '-focus'}
        disabled={coralLoading}
        onclick={() => startCoral(lesson)}
      >
        <span class="practice-icon" aria-hidden="true">
          <IndividualKeycapArt design="coral-reef" />
        </span>
        <span class="practice-copy">
          <span id={pickerTitle + '-coral'}>修补珊瑚</span>
          <small id={pickerTitle + '-focus'}>
            {#if coralLoading}
              读取中…
            {:else if missedWord}
              练错词
            {:else if coral?.weak.length}
              练错键
              {#each coral.weak as key (key)}
                <kbd>{practiceKeyLabel(key, app.keyStats)}</kbd>
              {/each}
            {:else}
              练本课重点
            {/if}
          </small>
        </span>
        <span class="practice-arrow"><Icon name="back" size={18} /></span>
      </button>
    </div>
    <button class="popup-close picker-close" aria-label="关闭" onclick={() => picker.close()}>
      <Icon name="close" size={22} />
    </button>
  {/if}
</dialog>

<style>
  .lesson-picker {
    --picker-gutter: clamp(14px, 4vw, 25px);
    --popup-band: 110px;
    width: min(500px, calc(100% - 28px));
    margin: auto;
    padding: 0;
  }
  .picker-heading {
    display: flex;
    align-items: center;
    gap: 6px;
    min-height: 104px;
    padding: 16px 62px 16px var(--picker-gutter);
  }
  .lesson-picker h2 {
    flex: 1;
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: center;
    gap: clamp(12px, 3vw, 17px);
    font: 400 clamp(23px, 5vw, 30px) / 1.2 var(--f-head);
  }
  .picker-reef {
    flex: 0 0 64px;
    height: 64px;
    margin-top: 14px;
    transform: rotate(9deg);
  }
  .picker-close {
    position: absolute;
    top: 10px;
    right: 10px;
  }
  .lesson-number {
    display: grid;
    place-items: center;
    min-width: 2.2em;
    min-height: 2em;
    padding: 0 0.26em;
    border: 2px solid #be741a;
    border-radius: 11px;
    background: linear-gradient(#fff0b8, #ffd26d);
    box-shadow:
      inset 0 0 0 2px #ffffff70,
      0 3px #bc741b;
    font: 800 0.87em / 1 var(--f-num);
    white-space: nowrap;
  }
  .practice-options {
    display: grid;
    gap: 15px;
    padding: 8px var(--picker-gutter) 25px;
  }
  .practice-options .btn {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    gap: 12px;
    min-height: 76px;
    padding: 9px 13px;
    border-width: 2px;
    border-radius: 18px;
    text-align: left;
    font: 400 clamp(23px, 4.8vw, 27px) / 1.2 var(--f-head);
  }
  .practice-options .primary {
    box-shadow:
      inset 0 1px #ffffff50,
      0 4px var(--popup-shadow);
  }
  .practice-icon {
    display: grid;
    place-items: center;
    width: clamp(38px, 11vw, 62px);
    aspect-ratio: 1;
    transform: rotate(-8deg);
  }
  .practice-arrow {
    display: grid;
    transform: rotate(180deg);
  }
  .coral-choice {
    border-color: color-mix(in srgb, var(--popup-sea, #6cc7df) 50%, #467078);
    background: var(--popup-secondary);
    box-shadow: 0 4px var(--popup-rim);
  }
  .practice-copy {
    display: grid;
    gap: 4px;
  }
  .practice-copy small {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 5px;
    font: 700 14px / 1.35 var(--f-body);
    opacity: 1;
  }
  .coral-choice small {
    color: #365564;
  }
  .coral-choice kbd {
    min-width: 22px;
    padding: 0 4px;
    border: 1px solid var(--popup-frame);
    border-radius: 5px;
    background: var(--card);
    box-shadow: 0 2px var(--popup-rim);
    color: var(--ink);
    font: 700 14px / 19px var(--f-num);
    text-align: center;
  }
  @media (max-width: 500px) {
    .picker-reef {
      display: none;
    }
  }
  @media (max-height: 380px) {
    .lesson-picker {
      --popup-band: 85px;
    }
    .picker-heading {
      min-height: 80px;
      padding-block: 7px;
    }
    .picker-reef {
      flex-basis: 48px;
      height: 48px;
      margin-top: 0;
    }
    .practice-options {
      gap: 11px;
      padding-block: 6px 15px;
    }
    .practice-icon {
      width: min(49px, 11vw);
    }
  }
  @media (hover: hover) {
    .practice-options .btn:enabled:hover {
      filter: brightness(0.96);
    }
  }
  .sea {
    --sky-height: clamp(86px, 24vh - 88px, 212px);
    --turn-width: clamp(196px, 14vw, 216px);
    isolation: isolate;
  }
  #map {
    --key-height: clamp(62px, 7.1vh, 70px);
    --key-gap: clamp(8px, 0.85vw, 14px);
    --key-font: clamp(14px, 1.22vw, 18px);
  }
  /* 首页成员卡给五枚徽章预留一行，其他入口与目标栏沿用原有布局。 */
  .top {
    display: grid;
    grid-template-columns:
      minmax(195px, 1.6fr) clamp(242px, 22vw, 332px)
      repeat(6, minmax(0, 1fr));
    grid-template-rows: minmax(72px, auto);
    grid-auto-rows: var(--key-height);
    align-items: stretch;
    flex: none;
    gap: var(--key-gap);
  }
  .top .btn,
  .sea .turn {
    justify-content: center;
    gap: clamp(4px, 0.5vw, 8px);
    padding: 0 5px;
    font-size: var(--key-font);
    white-space: nowrap;
  }
  .top .btn {
    min-width: 0;
  }
  .style-room small span {
    max-width: 100%;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .top .style-room {
    container-type: inline-size;
    background: #ffdf8a;
  }
  .style-room :global(.icon) {
    fill: var(--card);
  }
  .medals-key :global(.icon) {
    fill: var(--ring);
  }
  .top .btn:is(.style-room, .medals-key) {
    flex-direction: column;
    gap: 2px;
    line-height: 1.2;
  }
  .top .btn:is(.style-room, .medals-key) > span {
    display: flex;
    align-items: center;
    gap: 5px;
  }
  .top small {
    display: flex;
    align-items: center;
    max-width: 100%;
    font-size: clamp(12px, 0.92vw, 14px);
    font-variant-numeric: tabular-nums;
    font-weight: 600;
    opacity: 1;
  }
  .style-room small {
    gap: 3px;
    font-size: clamp(12px, 9.2cqi, 14px);
  }
  /* 入口较窄时优先保留贝壳和金额，悬停和读屏仍有完整心愿信息。 */
  @container (width < 124px) {
    .style-room small .wish {
      display: none;
    }
  }
  @container (width < 106px) {
    .style-room small span {
      display: none;
    }
  }
  .goal {
    display: flex;
    justify-content: center;
    align-items: center;
    gap: var(--key-gap);
    border-radius: var(--r);
    background: var(--paper-2);
    border: 2px dashed #daa966;
    white-space: nowrap;
    line-height: 1.3;
  }
  .goal :global(.ring) {
    width: clamp(38px, 3.4vw, 50px);
    flex: none;
    border-radius: 50%;
    background: var(--card);
  }
  .goal b {
    font-size: clamp(13px, 1.1vw, 17px);
  }
  .week {
    display: flex;
    align-items: center;
    gap: 4px;
    margin-top: 3px;
    font-size: clamp(12px, 1vw, 14px);
  }
  .week span {
    margin-right: 4px;
  }
  .week i {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    border: 2px solid var(--ink);
    background: var(--card);
  }
  .week i.y {
    background: var(--middle);
  }
  @media (max-width: 1150px) {
    .top .btn {
      padding-inline: 3px;
      font-size: 14px;
    }
    .top .btn :global(.icon) {
      width: 17px;
      flex: none;
    }
  }
  @media (min-width: 980px) and (max-width: 1079px) {
    .top .btn:not(.style-room, .medals-key) {
      flex-direction: column;
      gap: 4px;
    }
  }
  @media (max-width: 979px) {
    .top {
      grid-template-columns: repeat(6, minmax(0, 1fr));
    }
    .goal {
      grid-column: span 4;
    }
    .top :global(.member-trigger.prominent) {
      grid-column: span 2;
    }
  }
  @media (max-width: 700px) {
    .top {
      grid-template-columns: repeat(4, minmax(0, 1fr));
      grid-template-rows: minmax(78px, auto);
    }
    .goal {
      grid-column: 1 / -1;
    }
    #map .sea {
      flex: 1 0 auto;
      min-height: auto;
    }
  }
  @media (max-width: 360px) {
    .top {
      grid-template-columns: repeat(4, minmax(0, 1fr));
    }
    .goal {
      grid-column: 1 / -1;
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
    display: flex;
    justify-content: center;
    align-items: center;
    gap: 14px;
    padding-left: 44px;
    position: relative;
    z-index: 1;
  }
  .map-tools {
    display: grid;
    justify-items: stretch;
    gap: 5px;
    min-width: 88px;
  }
  .back-course {
    background: #fff8e6;
    color: var(--ink);
    padding: 4px 7px;
    border: 1.5px solid var(--ink);
    border-radius: 10px;
    font-size: 13px;
    font-weight: 700;
  }
  .map-tools :global(button:hover) {
    background: #ffedb9;
  }
  .sea .turn,
  .embark {
    height: var(--key-height);
    width: var(--turn-width);
  }
  .sea :global(.sky .boat) {
    left: max(17%, var(--turn-width) + 28px);
  }
  .embark {
    position: relative;
    display: flex;
    align-items: center;
    gap: 8px;
    justify-content: center;
    background: #ffd25a;
    padding: 0 10px 0 28px;
    white-space: nowrap;
    box-shadow:
      inset 0 4px #ffed9f,
      inset 0 -5px #ffab38,
      0 6px var(--ink);
  }
  .embark:hover {
    background: #ffe378;
  }
  .captain {
    position: absolute;
    right: calc(100% - 26px);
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
    flex: none;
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
    font-size: 12px;
    line-height: 1.2;
    font-weight: 700;
  }
  .sail-copy strong {
    font: clamp(22px, 2.6vh, 25px) / 1.1 var(--f-head);
    letter-spacing: 2px;
  }
  .sea .turn {
    top: calc((var(--sky-height) - var(--key-height)) / 2);
  }
  .turn span {
    display: grid;
    gap: 2px;
    line-height: 1.2;
  }
  .turn small {
    font-weight: 600;
    opacity: 1;
    color: var(--ink-soft);
  }
  .turn.next :global(.icon) {
    transform: rotate(180deg);
  }
  @media (max-width: 879px) {
    .sea {
      --turn-width: 148px;
    }
    .launch,
    .sea :global(.sky .boat) {
      display: none;
    }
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
  .still .node.cur {
    animation: none;
  }
  @media (min-width: 701px) {
    #map {
      overflow-y: auto;
      justify-content: safe center;
    }
    #map .sea {
      flex: 1 0 auto;
      max-height: clamp(880px, 68vw, 1140px);
    }
    .isles {
      /* 为最多七个关卡及其奖杯、星级留位，窄窗口底栏换行时可纵向滚动。 */
      min-height: 450px;
      grid-template-columns: repeat(auto-fit, minmax(20%, 1fr));
    }
    .sea .isle {
      max-height: clamp(470px, 36vw, 600px);
    }
    .sea .isle .name {
      min-width: 5.2em;
      text-align: center;
    }
    .sea .isle-count {
      min-width: 4em;
      text-align: center;
    }
  }
  @media (min-width: 701px) and (max-height: 810px) {
    .sea .isles {
      min-height: 410px;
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
  @media (min-width: 980px) and (max-height: 719px) {
    #map {
      --key-height: 56px;
      padding-block: 8px;
    }
    #map .sea {
      margin-top: 14px;
    }
    .sea .isles {
      min-height: 380px;
    }
    .sea .dock {
      padding-block: 9px 14px;
    }
  }
  /* 600 高时整张地图和快捷栏同屏。再矮时保留岛的最小行高，避免成绩和星级相叠。 */
  @media (min-width: 980px) and (max-height: 655px) {
    .top {
      grid-template-rows: minmax(62px, auto);
    }
    #map .sea {
      --sky-height: 76px;
      flex: 1 1 0;
      min-height: 336px;
      margin-top: 12px;
    }
    .sea .isles {
      min-height: 0;
      grid-template-rows: minmax(313px, 1fr);
      padding-block: 14px 22px;
      overflow-y: auto;
      scrollbar-width: thin;
    }
    .sea .isle:nth-child(2),
    .sea .isle:nth-child(4) {
      transform: translateY(6px);
    }
    .sea .isle:nth-child(3) {
      transform: translateY(-2px);
    }
    .sea .node {
      width: 44px;
      scroll-margin-block: 12px;
    }
    .sea .node.scored .node-label {
      font-size: 12px;
    }
    .sea .node .st {
      bottom: -8px;
    }
    .sea .dock {
      padding-block: 8px 12px;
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
  /* 在航线与岛名之间留出说明，悬停和键盘聚焦都不遮临近的课程。 */
  .lesson-preview {
    position: absolute;
    top: calc(var(--sky-height) - 8px);
    left: 50%;
    transform: translateX(-50%);
    z-index: 3;
    padding: 3px 12px;
    background: var(--ink);
    color: white;
    border-radius: 12px;
    font: 600 14px/1.3 var(--f-body);
    white-space: nowrap;
    pointer-events: none;
  }
  .nodes:focus {
    outline: none;
  }
  .node {
    align-content: center;
    line-height: 1;
  }
  .node:enabled:hover,
  .node.found {
    outline: 3px solid #1559af;
    outline-offset: 3px;
  }
  .node.quiz:enabled:not(.has-stars) .node-label {
    font: 700 12px/1 var(--f-body);
    letter-spacing: -0.7px;
  }
  .lock-sign {
    position: absolute;
    right: -4px;
    bottom: -2px;
    display: grid;
    place-items: center;
    width: 18px;
    height: 18px;
    border-radius: 50%;
    background: #e1e4e6;
    color: #565367;
  }
  /* 从路外指向当前关，避开上一关下方的星级。 */
  .node.cur::before {
    content: '';
    position: absolute;
    right: calc(100% + 12px);
    top: calc(50% - 10px);
    width: 13px;
    height: 20px;
    background: var(--ink);
    clip-path: polygon(0 0, 100% 50%, 0 100%);
  }
  .node.cur:nth-of-type(even)::before {
    right: auto;
    left: calc(100% + 12px);
    transform: scaleX(-1);
  }
  .node.has-stars {
    padding-bottom: 6px;
  }
  .node.scored {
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
  .isle .node.lock {
    background: #f6f2ea;
    color: var(--ink-soft);
    border-color: color-mix(in srgb, var(--ink) 40%, transparent);
    box-shadow: none;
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
  /* 入口由学习进度决定，所有按钮平分可用宽度，入口少时居中。 */
  .dock {
    position: relative;
    z-index: 2;
    display: flex;
    justify-content: center;
    gap: var(--key-gap);
    padding: 13px max(16px, 1.5vw) 18px;
    border-top: var(--bw) solid var(--ink);
    background-color: #ffe2ac;
    background-image:
      linear-gradient(#fff1c8 4px, transparent 4px),
      repeating-linear-gradient(90deg, #be814e66 0 2px, #ffefc1 2px 4px, transparent 4px 84px);
    box-shadow: inset 0 -6px #e8ab72;
  }
  .dock::before,
  .dock::after {
    content: '';
    position: absolute;
    width: 11px;
    inset-block: 17%;
    --rivet: radial-gradient(circle, #c98753 3px, #714d3c 3.5px 4.5px, transparent 5px);
    background:
      var(--rivet) top / 100% 11px no-repeat,
      var(--rivet) bottom / 100% 11px no-repeat;
  }
  .dock::before {
    left: 5px;
  }
  .dock::after {
    right: 5px;
  }
  .dock .btn {
    flex: 1 1 0;
    min-width: 0;
    max-width: 242px;
    height: var(--key-height);
    padding: 0 clamp(8px, 1vw, 18px);
    gap: clamp(6px, 0.75vw, 12px);
    text-align: left;
    font-size: clamp(15px, 1.28vw, 19px);
    white-space: nowrap;
  }
  .dock .btn:disabled {
    opacity: 1;
    background: #fff4dd;
    color: #72614e;
    border-color: #80684f;
    box-shadow: 0 6px #80684f;
    cursor: not-allowed;
  }
  .dock .btn:disabled .dock-ico {
    background: #eadac3;
    color: inherit;
    border-color: currentColor;
  }
  .dock .dock-primary {
    background: #176ac4;
  }
  .primary .dock-ico :global(.icon) {
    fill: #65bcfa;
  }
  .c-lilac :global(.icon) {
    fill: #ffd669;
  }
  .c-sea :global(.icon),
  .c-mint :global(.icon) {
    fill: var(--card);
  }
  .dock-copy {
    display: grid;
    min-width: 0;
    gap: 3px;
    line-height: 1.25;
  }
  .dock-copy strong {
    display: flex;
    align-items: center;
    gap: 6px;
    font-weight: 800;
  }
  .dock kbd {
    border: 1px solid;
    border-bottom-width: 2px;
    border-radius: 5px;
    padding: 0 4px;
    font: 600 11px/1.35 var(--f-body);
  }
  .dock-ico {
    width: clamp(32px, 2.8vw, 42px);
    aspect-ratio: 1;
    border-radius: 11px;
    border: 2px solid var(--ink);
    display: grid;
    place-items: center;
    flex: none;
    color: var(--ink);
    background: var(--card);
  }
  .dock-ico.c-sun {
    background: #ffdf8a;
  }
  .dock-ico.c-lilac {
    background: #e3d9ff;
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
    white-space: normal;
    text-wrap: balance;
    font-size: clamp(12px, 0.95vw, 14px);
    font-weight: 500;
  }
  @media (max-width: 1250px) {
    .dock {
      padding-inline: 10px;
    }
    .dock::before,
    .dock::after {
      display: none;
    }
    .dock .btn {
      padding-inline: 6px;
      gap: 6px;
    }
    .dock .hint {
      letter-spacing: -0.3px;
    }
  }
  @media (min-width: 980px) and (max-width: 1179px) {
    .dock .btn {
      font-size: 14px;
      gap: 4px;
    }
    .dock-ico {
      width: 28px;
      border-radius: 9px;
    }
    .dock-copy strong {
      gap: 4px;
    }
  }
  @media (max-width: 979px) {
    .dock {
      flex-wrap: wrap;
    }
    .dock .btn {
      flex: 0 1 calc((100% - 2 * var(--key-gap)) / 3);
    }
  }
  @media (max-width: 700px) {
    .lesson-preview {
      top: calc(var(--sky-height) + 62px);
      font-size: 12px;
    }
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
    .dock .btn {
      flex-basis: 180px;
    }
  }
</style>
