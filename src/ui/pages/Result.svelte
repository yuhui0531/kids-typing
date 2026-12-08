<!-- 结算页：星星、成绩、新解锁；空格 = 主按钮，R = 再练一次 -->
<script lang="ts">
  import { onMount } from 'svelte';
  import { resolveResultInvite } from '../next-practice';
  import ActivityEmblem from '../../activities/ActivityEmblem.svelte';
  import { lookStyle } from '../../activities/look';
  import { prefersReducedMotion } from 'svelte/motion';
  import { inRange, lessonBests, lessonBoard, lessonTopRuns } from '../../engine/metrics';
  import { dayStart, DAY, monthDay } from '../../engine/time';
  import { coinsForRun, type ScoreBreakdown } from '../../engine/combo';
  import { CORAL_PASS, CORAL_QUESTIONS } from '../../engine/coral';
  import type { CoinRow, SessionRec } from '../../store/db';
  import { detectWeakHand } from '../../engine/stats';
  import { buildDrill } from '../../engine/adaptive';
  import { CHALLENGE_ID, CHALLENGE_UNIT, LESSONS, materialFor } from '../../content/lessons';
  import { accuracyPercent, passLine } from '../../engine/scoring';
  import { app, type LessonResult, type Route } from '../state.svelte';
  import Mascot from '../components/Mascot.svelte';
  import Stars from '../components/Stars.svelte';
  import NewBadges from '../components/NewBadges.svelte';
  import Icon from '../components/Icon.svelte';
  import FingerDrillButton from '../components/FingerDrillButton.svelte';
  import Avatar from '../components/Avatar.svelte';

  let { result }: { result: LessonResult } = $props();

  // svelte-ignore state_referenced_locally
  const res = result;
  const challenge = res.challengeAt !== undefined;
  const challengePass = Math.round(passLine(CHALLENGE_UNIT) * 100);
  const from = challenge ? dayStart(res.challengeAt!) : 0;
  const boardRef = challenge ? CHALLENGE_ID : res.lessonId;
  const nextLessonId = challenge ? undefined : res.nextLessonId;
  const lesson = LESSONS.find((l) => l.id === (res.lessonId ?? res.rescueFor));
  onMount(() => {
    app.restAt(
      () => true,
      () => {},
    );
  });
  let allSessions = $state.raw<SessionRec[]>([]);
  let historyReady = $state(false);
  let dismissedHere = $state(false);

  $effect(() => {
    const repo = app.repo;
    const id = app.profile?.id;
    void app.dataRev;
    if (!repo || !id) {
      allSessions = app.sessions;
      historyReady = true;
      return;
    }
    let live = true;
    historyReady = false;
    void repo
      .listSessions(id)
      .then((rows) => {
        if (!live) return;
        allSessions = rows;
        historyReady = true;
      })
      .catch(() => {
        if (!live) return;
        allSessions = app.sessions;
        historyReady = true;
      });
    return () => (live = false);
  });

  const invite = $derived.by(() => {
    if (dismissedHere) return undefined;
    return resolveResultInvite({
      result: res,
      ctx: app.activityContext,
      stats: app.keyStats,
      profile: app.profile,
      allSessions,
      historyReady,
    });
  });

  async function dismissInvite(errandKey: string) {
    dismissedHere = true;
    await app.dismissErrandToday(errandKey);
  }

  function goInvite(target: Route) {
    if (target.name === 'activity') {
      app.route = {
        ...target,
        back: {
          label: '地图',
          route: { name: 'map' },
          ...(nextLessonId
            ? {
                next: {
                  label: `继续下一课 ${nextLessonId} →`,
                  route: { name: 'lesson', lessonId: nextLessonId },
                },
              }
            : {}),
        },
      };
      return;
    }
    app.route = target;
  }
  const s = res.summary;
  const secs = Math.round(s.activeMs / 1000);
  const time = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;

  const scoreParts: [Exclude<keyof ScoreBreakdown, 'total'>, string][] = [
    ['chars', '字分'],
    ['milestone', '连击奖励'],
    ['accuracy', '准确奖励'],
    ['perfect', '全对奖励'],
    ['bounty', '赏金'],
    ['mash', '乱敲扣分'],
  ];

  const me = $derived(app.profile?.id ?? '');
  const participants = $derived(
    app.profiles.map((p) => ({
      id: p.id,
      nickname: p.name,
      avatar: p.avatar,
    })),
  );
  const personal = $derived(
    !app.family || participants.length < 2 || !participants.some((p) => p.id === me),
  );
  let familyRecords = $state.raw<SessionRec[]>([]);
  let coinRecords = $state.raw<readonly CoinRow[]>([]);
  let ownChallenges = $state.raw<SessionRec[]>([]);
  let runSync = $state<'pending' | 'rejected' | 'synced'>();
  let reading = $state(true);
  let readFailed = $state(false);

  // 结算已经落盘后读取记录；同步回来时，用服务端重算的成绩更新排行。
  $effect(() => {
    const repo = app.repo;
    const members = personal || !boardRef ? [] : participants;
    const id = me;
    void app.dataRev;
    if (!repo) {
      reading = false;
      return;
    }
    let live = true;
    void Promise.all([
      Promise.all(
        members.map((p) =>
          challenge ? repo.listScoredChallenges(p.id) : repo.listScoredLessons(p.id, boardRef),
        ),
      ),
      (boardRef && s.breakdown) || res.coralCorrect !== undefined ? repo.listCoinRecords(id) : [],
      challenge ? repo.listScoredChallenges(id) : [],
    ])
      .then(([records, coins, challenges]) => {
        if (!live) return;
        familyRecords = records.flat();
        coinRecords = coins;
        ownChallenges = challenges;
        readFailed = false;
      })
      .catch(() => {
        if (live) readFailed = true;
      })
      .finally(() => {
        if (live) reading = false;
      });
    return () => (live = false);
  });

  // 上传状态单独刷新，练习记录只随本机数据变化重查。
  $effect(() => {
    const repo = app.repo;
    const runId = res.runId;
    void app.pending;
    void app.dataRev;
    if (!repo) return;
    let live = true;
    void repo
      .runSyncStatus(runId)
      .then((status) => {
        if (live) runSync = status;
      })
      .catch(() => {});
    return () => (live = false);
  });

  const own = $derived(challenge ? inRange(ownChallenges, from, from + DAY) : app.scoredLessons);
  const best = $derived.by(() => {
    if (!boardRef || !res.passed || (challenge && (reading || readFailed))) return;
    const current = own.filter((r) => r.clientId === res.runId);
    const score = lessonBests(current, boardRef).get(me)?.score;
    const previous = lessonBests(
      own.filter((r) => r.clientId !== res.runId),
      boardRef,
    ).get(me)?.score;
    if (score !== undefined && (previous === undefined || score > previous))
      return { gain: previous === undefined ? undefined : score - previous };
  });

  const coins = $derived(coinsForRun(coinRecords, me, res.runId));
  const mine = $derived(boardRef ? lessonTopRuns(own, boardRef, me) : []);
  const ranks = $derived.by(() => {
    if (!boardRef || personal) return [];
    // 本局落盘后即可参榜，下载回来的可疑记录由 lessonBoard 排除。
    const records = challenge ? inRange(familyRecords, from, from + DAY) : familyRecords;
    return lessonBoard(participants, records, boardRef).filter((r) => r.rank !== null);
  });
  const myRow = $derived(ranks.find((r) => r.memberId === me));
  const visibleRanks = $derived(ranks.filter((r, i) => i < 3 || r.memberId === me));
  const gap = $derived.by(() => {
    const score = myRow?.value;
    if (score == null) return;
    const next = ranks.findLast((r) => r.value! > score);
    return next ? next.value! - score : undefined;
  });

  const headline = challenge
    ? res.passed
      ? '挑战过关啦！'
      : '挑战完成！'
    : res.coralCorrect !== undefined
      ? res.passed
        ? '珊瑚修好啦！'
        : '再试一次，就能修好珊瑚'
      : res.kind === 'drill'
        ? '加练完成！'
        : res.needRescue
          ? lesson?.ime
            ? '先练练刚才选错的字词'
            : '这课有点难，先练练弱键'
          : res.stars === 3 && s.accuracy >= 1
            ? '太棒了，满分！'
            : ['差一点点，再来一次！', '过关啦！', '真厉害！', '太棒了，三颗星！'][res.stars]!;

  function rescueDrill(): Route {
    if (lesson?.ime) {
      const ime = res.retryWords?.length ? res.retryWords : lesson.ime;
      return {
        name: 'drill',
        ime,
        text: ime.map((w) => w.hanzi).join(''),
        weak: [],
        rescueFor: lesson.id,
      };
    }
    const { learned, newKeys } = lesson!;
    const { text, weak } = buildDrill(
      app.keyStats,
      learned,
      materialFor(learned),
      60,
      Math.random,
      {
        weakHand: detectWeakHand(app.keyStats)?.hand,
        fallback: newKeys.length ? newKeys : ['f', 'j'],
      },
    );
    return { name: 'drill', text, weak, rescueFor: lesson!.id };
  }

  const repairAgain = !res.passed && res.coralCorrect !== undefined ? res.coralDrill : undefined;
  const primary = $derived<{ label: string; go: () => Route }>(
    repairAgain
      ? { label: '↻ 再试一次', go: () => repairAgain }
      : res.needRescue
        ? { label: '去加练 →', go: rescueDrill }
        : res.kind === 'lesson' && !res.passed
          ? { label: '↻ 再来一次', go: () => ({ name: 'lesson', lessonId: lesson!.id }) }
          : app.graduated
            ? { label: '出海码头', go: () => ({ name: 'harbor' }) }
            : nextLessonId
              ? {
                  label: `下一课 ${nextLessonId} →`,
                  go: () => ({ name: 'lesson', lessonId: nextLessonId }),
                }
              : { label: '回地图', go: () => ({ name: 'map' }) },
  );
  const retry: Route | undefined = challenge
    ? { name: 'drill', challenge: true }
    : res.kind === 'lesson' && res.passed
      ? { name: 'lesson', lessonId: lesson!.id }
      : undefined;
  const hasAside = $derived(
    Boolean(
      s.breakdown || boardRef || res.unlocked || res.postureTip || (res.badges?.length ?? 0) > 0,
    ),
  );
  const coralFor = res.kind === 'lesson' ? res.coralDrill?.coralFor : undefined;
  const canRepair = $derived(coralFor && app.profile?.badges?.[`coral:${coralFor}`] === undefined);

  function onkeydown(e: KeyboardEvent) {
    if (e.repeat || app.rest) return;
    if (e.key === ' ' || e.key === 'Enter') {
      if (e.target instanceof HTMLButtonElement) return;
      e.preventDefault();
      app.route = primary.go();
    } else if ((e.key === 'r' || e.key === 'R') && (repairAgain ?? retry))
      app.route = (repairAgain ?? retry)!;
    else if (e.key === 'Escape') app.route = { name: 'map' };
  }
</script>

<svelte:window {onkeydown} />

<section class="screen on" id="result">
  <div class="cap rcard" class:has-aside={hasAside}>
    <div class="result-main">
      <div class="result-hero">
        <div class="rmascot">
          <Mascot
            cheer={res.passed ? 1 : 0}
            animated={app.profile?.settings.animations !== false && !prefersReducedMotion.current}
            size={hasAside ? 96 : 112}
          />
        </div>
        <div class="result-title">
          <div class="h1">{headline}</div>
          {#if res.kind === 'lesson'}<Stars n={res.stars} />{/if}
        </div>
      </div>
      {#if res.coralCorrect !== undefined}
        <p class="result-note">
          首次答对了 {res.coralCorrect}/{CORAL_QUESTIONS} 题 · 答对 {CORAL_PASS} 题就能修好
        </p>
      {/if}
      <div class="tiles">
        <div class="cap tile">
          <div class="v">{accuracyPercent(s.accuracy)}%</div>
          <div class="l">准确率</div>
        </div>
        <div class="cap tile">
          <div class="v">{Math.round(res.inputMode === 'ime' ? s.cpm : s.wpm)}</div>
          <div class="l">{res.inputMode === 'ime' ? '每分钟字数' : '每分钟单词'}</div>
        </div>
        <div class="cap tile">
          <div class="v">{s.maxCombo}</div>
          <div class="l">最多连对</div>
        </div>
        <div class="cap tile">
          <div class="v">{time}</div>
          <div class="l">用时</div>
        </div>
      </div>
      {#if res.rescueFor}
        <div class="muted">可以往后走了，以后记得回来重练 {res.rescueFor}</div>
      {/if}
      {#if res.saveNotice}<p role="status">{res.saveNotice}</p>{/if}
      {#if app.family && runSync}
        <div role="status" class="cloud" class:ok={runSync === 'synced'}>
          <Icon name={runSync === 'synced' ? 'check' : 'cloud'} size={16} />
          <span>
            {runSync === 'pending'
              ? app.online
                ? '待同步 · 成绩已保存在本机'
                : '待同步 · 联网后自动上传'
              : runSync === 'rejected'
                ? '云端未接受这条成绩 · 记录已保存在本机'
                : '成绩已存到云端'}
          </span>
        </div>
      {/if}
      {#if invite}
        <div
          class="cap practice-invite"
          style={invite.activityId ? lookStyle(invite.activityId) : undefined}
        >
          <div class="invite-icon">
            {#if invite.activityId}
              <ActivityEmblem id={invite.activityId} size={44} />
            {:else}
              <span class="pbadge c-sea"><Icon name="target" size={20} /></span>
            {/if}
          </div>
          <div class="invite-body">
            <span class="invite-kicker">{invite.kicker}</span>
            <p>{invite.text}</p>
          </div>
          <div class="invite-actions">
            <button
              type="button"
              class="cap btn small invite-dismiss"
              onclick={() => void dismissInvite(invite.errandKey)}
            >
              今天到这儿
            </button>
            <button class="cap btn small invite-go" onclick={() => goInvite(invite.route)}>
              {invite.label} →
            </button>
          </div>
        </div>
      {/if}
      <div class="actions">
        {#if res.fingerDrill}
          <FingerDrillButton finger={res.fingerDrill} sessions={app.sessions} />
        {/if}
        {#if canRepair && res.coralDrill}
          {@const drill = res.coralDrill}
          <button class="cap btn" onclick={() => (app.route = drill)}>修补珊瑚</button>
        {/if}
        {#if primary.label !== '回地图'}
          <button class="cap btn" onclick={() => (app.route = { name: 'map' })}>回地图</button>
        {/if}
        {#if retry}
          <button class="cap btn" onclick={() => (app.route = retry)}>
            ↻ 再练一次 <kbd class="shortcut">R</kbd>
          </button>
        {/if}
        <button class="cap btn primary" onclick={() => (app.route = primary.go())}>
          {primary.label} <kbd class="shortcut">空格</kbd>
        </button>
      </div>
    </div>

    {#if hasAside}
      <aside class="result-aside">
        {#if s.breakdown}
          <section class="result-panel" aria-label="分数明细">
            <div class="score-total">总分 <strong>{s.breakdown.total}</strong></div>
            {#if best}
              <b class="record">
                🏆 新纪录！{best.gain === undefined ? '' : `比上次多 ${best.gain} 分`}
              </b>
            {/if}
            {#if challenge && !res.passed}
              <p class="muted">准确率到 {challengePass}% 就能过关拿海星币！</p>
            {:else if boardRef && !res.passed}
              <p class="muted">过关后才记录成绩</p>
            {/if}
            {#if res.passed && !reading && !readFailed && coins > 0}
              <b class="record">本局获得 {coins} 海星币</b>
            {/if}
            <dl class="score-parts">
              {#each scoreParts as [key, label] (key)}
                {@const value = s.breakdown[key]}
                {#if value !== 0 || key === 'chars' || key === 'accuracy'}
                  <div>
                    <dt>{label}</dt>
                    <dd>{value > 0 ? '+' : ''}{value}</dd>
                  </div>
                {/if}
              {/each}
            </dl>
          </section>
        {/if}
        {#if res.unlocked}
          <div class="cap unlock">
            <div class="unlock-id">{res.unlocked.id}</div>
            <div><b>新关卡解锁！</b><br />{res.unlocked.title}</div>
          </div>
        {/if}
        {#if res.postureTip}
          <div class="cap posture-tip">
            <b>小八说</b>
            {res.postureTip === 'hunt'
              ? '小手指们也想上场！下一局先摸摸 F 和 J 的小凸点。'
              : '眼睛看屏幕，小手自己找键～'}
          </div>
        {/if}
        <NewBadges badges={res.badges ?? []} />
        {#if boardRef}
          <section class="result-panel ranks">
            <h2>
              {challenge
                ? personal
                  ? '今日挑战 · 个人前三局'
                  : '今日家庭挑战榜'
                : personal
                  ? '个人前三局'
                  : '本关家庭榜'}
            </h2>
            {#if challenge && !personal}
              <p class="muted">各练各的弱键</p>
            {/if}
            {#if personal && challenge && (reading || readFailed)}
              <p class="muted">{reading ? '正在读取成绩…' : '暂时读不出成绩'}</p>
            {:else if personal && mine.length}
              <ol>
                {#each mine as entry, index (entry.clientId ?? entry.id ?? index)}
                  {@const { month, day } = monthDay(entry.startedAt)}
                  <li class:current={entry.clientId === res.runId}>
                    <b class="rank-no">{index + 1}</b>
                    <span>
                      {entry.clientId === res.runId ? '这一局' : `${month}月${day}日`}
                    </span>
                    <b class="rank-score">{entry.score} 分</b>
                  </li>
                {/each}
              </ol>
            {:else if !personal && ranks.length}
              <ol>
                {#each visibleRanks as row (row.memberId)}
                  <li class:current={row.memberId === me}>
                    <b class="rank-no">{row.rank}</b>
                    <Avatar name={row.avatar} size={28} />
                    <span>
                      {row.nickname ?? '小伙伴'}{row.memberId === me ? '（我）' : ''}
                      {#if row.memberId === me && runSync === 'pending' && res.passed && s.score != null}
                        <small class="muted">本局待同步</small>
                      {/if}
                    </span>
                    <b class="rank-score">{row.value} 分</b>
                  </li>
                {/each}
              </ol>
              {#if gap !== undefined}<p>离上一名还差 {gap} 分</p>{/if}
            {:else}
              <p class="muted">
                {personal
                  ? '还没有过关成绩'
                  : reading
                    ? '正在读取成绩…'
                    : readFailed
                      ? '暂时读不出成绩'
                      : '还没有上榜成绩'}
              </p>
            {/if}
          </section>
        {/if}
      </aside>
    {/if}
  </div>
</section>

<style>
  .practice-invite {
    display: flex;
    align-items: center;
    gap: 12px;
    width: 100%;
    padding: 12px 14px;
    background: color-mix(in srgb, var(--act-tint, #bfe6f2) 48%, #fffdf8);
    text-align: left;
  }
  .invite-icon {
    display: grid;
    place-items: center;
    flex: none;
    width: 48px;
    height: 48px;
    border-radius: 14px;
    border: 2px solid var(--ink);
    background: var(--card);
  }
  .invite-icon .pbadge {
    width: 100%;
    height: 100%;
    border: none;
  }
  .invite-body {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 4px;
    min-width: 0;
    flex: 1;
  }
  .invite-kicker {
    display: inline-block;
    padding: 2px 9px;
    border-radius: 99px;
    background: var(--act-deep, var(--index));
    color: #fff;
    font-size: 12px;
    font-weight: 800;
    line-height: 1.3;
  }
  .practice-invite p {
    margin: 0;
    font-size: 15px;
    font-weight: 700;
    line-height: 1.45;
  }
  .invite-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    flex: none;
  }
  .invite-dismiss {
    min-height: 40px;
    background: var(--paper);
    color: var(--ink-soft);
    white-space: nowrap;
  }
  .invite-go {
    flex: none;
    min-height: 40px;
    background: var(--card);
    white-space: nowrap;
  }
  .posture-tip {
    width: 100%;
    padding: 10px 14px;
    text-align: left;
  }
  .posture-tip b {
    margin-right: 6px;
  }
  #result {
    justify-content: safe center;
    overflow-y: auto;
  }
  .rcard {
    flex: none;
    width: min(700px, 100%);
    padding: 24px 30px 26px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 16px;
  }
  .rcard.has-aside {
    width: min(1040px, 100%);
  }
  .result-main {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 14px;
    width: 100%;
    min-width: 0;
  }
  .result-hero {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    text-align: center;
  }
  .result-title {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
  }
  .result-title .h1 {
    font-size: clamp(32px, 3.6vw, 42px);
    line-height: 1.15;
  }
  .result-title :global(.stars) {
    margin-top: 0;
  }
  .result-title :global(.stars svg) {
    width: 72px;
    height: 72px;
  }
  .result-title :global(.stars .s:nth-child(2)) {
    margin-top: -14px;
  }
  .rmascot {
    position: static;
    display: grid;
    place-items: center;
  }
  .rmascot :global(.mascot) {
    position: static;
    width: 96px;
    height: 96px;
  }
  .result-note {
    margin: 0;
    color: var(--ink-soft);
    font-size: 15px;
    text-align: center;
  }
  .tiles {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 12px;
    width: 100%;
  }
  .tiles .tile {
    width: auto;
    padding: 10px 8px;
  }
  .tiles .tile .v {
    font-size: 30px;
  }
  .result-aside {
    display: flex;
    flex-direction: column;
    gap: 14px;
    width: 100%;
    min-width: 0;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 12px;
    width: 100%;
  }
  .result-panel {
    display: grid;
    gap: 8px;
    width: 100%;
    padding: 14px 16px;
    border-radius: 16px;
    background: var(--paper);
    border: 2px solid color-mix(in srgb, var(--ink) 18%, transparent);
  }
  .result-panel p,
  .ranks h2,
  .score-parts,
  .score-parts dd {
    margin: 0;
  }
  .score-total {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    font-weight: 800;
  }
  .score-total strong {
    font: 800 30px var(--f-num);
  }
  .record {
    color: var(--good);
  }
  .score-parts {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 16px;
    font-size: 14px;
  }
  .score-parts div {
    display: flex;
    align-items: baseline;
    gap: 4px;
    white-space: nowrap;
  }
  .score-parts dd,
  .rank-score,
  .rank-no {
    font-family: var(--f-num);
    font-weight: 800;
    white-space: nowrap;
  }
  .ranks h2 {
    font: 800 20px var(--f-head);
  }
  .ranks ol {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .ranks li {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 34px;
    padding: 2px 8px;
    border-radius: 10px;
  }
  .ranks .current {
    background: #fff3c4;
  }
  .rank-score {
    margin-left: auto;
  }
  @media (min-width: 900px) {
    .rcard.has-aside {
      display: grid;
      grid-template-columns: minmax(0, 1.15fr) minmax(300px, 0.85fr);
      gap: 22px 28px;
      align-items: start;
    }
    .rcard.has-aside .tiles {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .rcard.has-aside .result-hero {
      flex-direction: row;
      text-align: left;
      gap: 16px;
      width: 100%;
    }
    .rcard.has-aside .result-title {
      align-items: flex-start;
    }
    .rcard.has-aside .actions {
      justify-content: flex-start;
    }
  }
  @media (max-width: 700px) {
    .rcard {
      padding: 20px 16px;
    }
    .tiles {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .actions .btn {
      font-size: 17px;
      padding: 10px 16px;
    }
    .practice-invite {
      flex-wrap: wrap;
      padding: 12px;
    }
    .invite-actions {
      width: 100%;
    }
    .invite-dismiss,
    .invite-go {
      flex: 1 1 0;
      justify-content: center;
    }
  }
</style>
