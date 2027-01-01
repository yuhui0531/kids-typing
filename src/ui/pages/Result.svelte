<!-- 结算页：成绩、达标建议与错键短练。by AI.Coding -->
<script lang="ts">
  import { memberLabel } from '../../activities/islands/history';
  import ShellCoin from '../components/ShellCoin.svelte';
  import { onMount } from 'svelte';
  import { milestoneErrand, resolveResultInvite } from '../next-practice';
  import { playedActivityIdSet } from '../../engine/errands';
  import ActivityEmblem from '../../activities/ActivityEmblem.svelte';
  import { lookStyle } from '../../activities/look';
  import { prefersReducedMotion } from 'svelte/motion';
  import { inRange, lessonBests, lessonBoard, lessonTopRuns } from '../../engine/metrics';
  import { dayStart, DAY, monthDay } from '../../engine/time';
  import { coinsForRun, type ScoreBreakdown } from '../../engine/combo';
  import { CORAL_PASS, CORAL_QUESTIONS } from '../../engine/coral';
  import type { CoinRow, SessionRec } from '../../store/db';
  import type { RunSyncInfo } from '../../store/repo';
  import { detectWeakHand } from '../../engine/stats';
  import { buildDrill } from '../../engine/adaptive';
  import { CHALLENGE_ID, CHALLENGE_UNIT, LESSONS, materialFor } from '../../content/lessons';
  import { accuracyPercent, passLine } from '../../engine/scoring';
  import { prerequisite } from '../../engine/progress';
  import { displayedSpeed, lessonAdvice } from '../../engine/lesson-feedback';
  import { canUseShortcut, focusControl } from '../../input/keyboard';
  import { app, type LessonResult, type Route } from '../state.svelte';
  import { resultRunFeedback } from '../result-feedback';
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
  const nextCandidate = challenge ? undefined : res.nextLessonId;
  const nextPrerequisite = nextCandidate && prerequisite(nextCandidate, LESSONS);
  const attemptedLesson = res.lessonId ?? res.rescueFor;
  const lesson = LESSONS.find((l) => l.id === attemptedLesson);
  const review = res.quickReview;
  // 短练和救援都有明确下一步，不插入另一条练习推荐。
  const hasReview = Boolean(review || res.reviewFor || res.needRescue);
  const advice = lesson && res.kind === 'lesson' ? lessonAdvice(lesson, res.summary) : undefined;
  let runSync = $state.raw<RunSyncInfo>();
  const feedback = $derived(resultRunFeedback(runSync, challenge, app.online, res.needRescue));
  const won = $derived(res.passed && feedback.credited);
  const canUseLessonProgress = $derived(feedback.credited || feedback.lessonCleared);
  const nextLessonId = $derived(
    nextCandidate &&
      app.isUnlocked(nextCandidate) &&
      (!nextPrerequisite || nextPrerequisite.id !== attemptedLesson || canUseLessonProgress)
      ? nextCandidate
      : undefined,
  );
  const reviewTargets = review?.ime
    ? [...new Set(review.ime.map((word) => word.hanzi))]
    : review?.weak.map((key) => (key === ' ' ? '空格' : key));
  // 每局只订阅自己的备份回执，离开结算页后不再写入旧页面的状态。
  let backupFailed = $state(false);
  onMount(() => {
    let live = true;
    void res.backup?.then(
      (ok) => {
        if (live) backupFailed = !ok;
      },
      () => {
        if (live) backupFailed = true;
      },
    );
    app.restAt(
      () => true,
      () => {},
    );
    return () => (live = false);
  });
  let playedActivityIds = $state.raw<readonly string[]>([]);
  let historyReady = $state(false);
  let dismissedHere = $state(false);

  $effect(() => {
    // 只有里程碑课可能用到终身体验记录。普通结算即使收到同步也不用扫描历史。
    if (hasReview || !won || !milestoneErrand(res.lessonId, app.activityContext, new Set())) return;
    const repo = app.repo;
    const id = app.profile?.id;
    const history = res.inviteHistory;
    if (
      history &&
      history.familyId === app.family?.id &&
      history.profileId === id &&
      history.dataRev === app.dataRev
    ) {
      playedActivityIds = history.played;
      historyReady = true;
      return;
    }
    void app.dataRev;
    if (!repo || !id) {
      playedActivityIds = [...playedActivityIdSet(undefined, app.sessions)];
      historyReady = true;
      return;
    }
    let live = true;
    historyReady = false;
    void repo
      .listSessions(id)
      .then((rows) => {
        if (!live) return;
        playedActivityIds = [...playedActivityIdSet(undefined, rows)];
        historyReady = true;
      })
      .catch(() => {
        if (!live) return;
        playedActivityIds = [...playedActivityIdSet(undefined, app.sessions)];
        historyReady = true;
      });
    return () => (live = false);
  });

  const invite = $derived.by(() => {
    if (dismissedHere || hasReview) return undefined;
    return resolveResultInvite({
      result: { ...res, passed: won },
      ctx: app.activityContext,
      stats: app.keyStats,
      profile: app.profile,
      playedActivityIds,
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
  const time =
    secs === 0 && s.targetChars > 0
      ? '不到 1 秒'
      : `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;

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
      nickname: memberLabel(p, app.profiles),
      avatar: p.avatar,
    })),
  );
  const personal = $derived(
    !app.family || participants.length < 2 || !participants.some((p) => p.id === me),
  );
  let familyRecords = $state.raw<SessionRec[]>([]);
  let coinRecords = $state.raw<readonly CoinRow[]>([]);
  let ownChallenges = $state.raw<SessionRec[]>([]);
  let reading = $state(true);
  let readFailed = $state(false);

  // 结算已经落盘后读取记录；同步回来时，用服务端重算的成绩更新排行。
  $effect(() => {
    if (res.reviewFor) return;
    const repo = app.repo;
    const id = me;
    // 自己的成绩已随提交和同步更新，挑战也只读取一次。
    const members = personal || !boardRef ? [] : participants.filter((p) => p.id !== id);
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
    if (res.reviewFor) return;
    const repo = app.repo;
    const memberId = app.profile?.id;
    const runId = res.runId;
    void app.pending;
    void app.dataRev;
    if (!repo || !memberId) return;
    let live = true;
    void repo
      .runSyncInfo(runId, memberId)
      .then((status) => {
        if (live) runSync = status;
      })
      .catch(() => {});
    return () => (live = false);
  });

  const excludeCurrentRun = (row: SessionRec) => row.clientId !== res.runId || row.profileId !== me;
  const own = $derived.by(() => {
    const records = challenge ? inRange(ownChallenges, from, from + DAY) : app.scoredLessons;
    return feedback.credited ? records : records.filter(excludeCurrentRun);
  });
  const best = $derived.by(() => {
    if (!boardRef || !won || (challenge && (reading || readFailed))) return;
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
    return lessonBoard(participants, [...records, ...own], boardRef).filter((r) => r.rank !== null);
  });
  const myRow = $derived(ranks.find((r) => r.memberId === me));
  const visibleRanks = $derived(ranks.filter((r, i) => i < 3 || r.memberId === me));
  const gap = $derived.by(() => {
    const score = myRow?.value;
    if (score == null) return;
    const next = ranks.findLast((r) => r.value! > score);
    return next ? next.value! - score : undefined;
  });

  /** 分清正课、短练和救援，引导孩子回到各自的下一步。 */
  function resultHeadline() {
    if (res.reviewFor) return '短练完成，回到原课吧！';
    if (challenge) return won ? '挑战过关啦！' : '挑战完成！';
    if (feedback.retry) return '这一轮练完啦！';
    if (res.coralCorrect !== undefined)
      return res.passed ? '珊瑚修好啦！' : '再试一次，就能修好珊瑚';
    if (res.kind === 'drill') return '加练完成！';
    if (feedback.rescue) return lesson?.ime ? '先练练刚才选错的字词' : '这课有点难，先练练弱键';
    if (res.stars === 3 && s.accuracy >= 1) return '太棒了，满分！';
    return ['这一轮练完啦！', '过关啦！', '真厉害！', '太棒了，三颗星！'][res.stars]!;
  }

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
  const retry = $derived<Route | undefined>(
    challenge
      ? { name: 'drill', challenge: true }
      : lesson && ((res.kind === 'lesson' && res.passed) || (feedback.retry && res.rescueFor))
        ? { name: 'lesson', lessonId: lesson.id }
        : undefined,
  );
  const primaryRetry = $derived(
    feedback.retry && (challenge || (!canUseLessonProgress && !nextLessonId)) ? retry : undefined,
  );
  /** 单击和键盘入口共用同一操作，短练优先回原课，不受主线进度影响。 */
  function primaryAction(): { label: string; go: () => Route } {
    const id = res.reviewFor;
    if (id) return { label: `回到 ${id} 再试`, go: () => ({ name: 'lesson', lessonId: id }) };
    if (repairAgain) return { label: '↻ 再试一次', go: () => repairAgain };
    if (feedback.retry) {
      const again = primaryRetry;
      if (again) return { label: '↻ 再练一次', go: () => again };
      if (res.kind === 'drill' && res.coralDrill) {
        const drill = res.coralDrill;
        return { label: '↻ 再试一次', go: () => drill };
      }
    }
    if (feedback.rescue) return { label: '去加练 →', go: rescueDrill };
    if (res.kind === 'lesson' && !res.passed)
      return { label: '↻ 再来一次', go: () => ({ name: 'lesson', lessonId: lesson!.id }) };
    if (app.graduated && (attemptedLesson !== LESSONS.at(-1)?.id || canUseLessonProgress))
      return { label: '出海码头', go: () => ({ name: 'harbor' }) };
    if (nextLessonId)
      return {
        label: `下一课 ${nextLessonId} →`,
        go: () => ({ name: 'lesson', lessonId: nextLessonId }),
      };
    return { label: '回地图', go: () => ({ name: 'map' }) };
  }
  const primary = $derived(primaryAction());
  const hasDetails = $derived(Boolean((feedback.credited && s.breakdown) || boardRef));
  const animated = $derived(
    app.profile?.settings.animations !== false && !prefersReducedMotion.current,
  );
  /** 让课号与练习种类在结果页始终可见。 */
  function resultKicker() {
    if (res.reviewFor) return `${res.reviewFor} · 短练不计分`;
    if (challenge) return '今日家庭挑战';
    if (res.coralCorrect !== undefined) return '修补珊瑚';
    if (res.kind === 'drill') return '加练';
    return lesson ? `第 ${lesson.id} 课 · ${lesson.title}` : '';
  }
  const kicker = resultKicker();
  const statTiles = $derived([
    { icon: 'target', tone: 'c-green', v: `${accuracyPercent(s.accuracy)}%`, l: '准确率' },
    {
      icon: 'bolt',
      tone: 'c-sea',
      // 一次上屏完成整轮时没有可测的打字间隔。
      v: secs === 0 ? '—' : String(displayedSpeed(res.inputMode === 'ime' ? s.cpm : s.wpm)),
      l: res.inputMode === 'ime' ? '每分钟字数' : '每分钟单词',
    },
    { icon: 'flame', tone: 'c-rose', v: String(s.maxCombo), l: '最多连对' },
    { icon: 'clock', tone: 'c-violet', v: time, l: '用时' },
  ] as const);
  const coralFor = res.kind === 'lesson' ? res.coralDrill?.coralFor : undefined;
  const canRepair = $derived(coralFor && app.profile?.badges?.[`coral:${coralFor}`] === undefined);
  // 满分时珊瑚题会采用本课重点，不能把它们标成错键。
  const coralTopic =
    s.firstTryCorrect === s.targetChars ? '练重点' : lesson?.ime ? '练错词' : '练错键';

  /** 展开后把明细移进可见内容区，标题和按钮留在原位。 */
  function revealDetails(event: ToggleEvent) {
    const details = event.currentTarget as HTMLDetailsElement;
    const scroller = details.closest<HTMLElement>('.result-scroll');
    if (!scroller || !details.open) return;
    const hint = details.querySelector<HTMLElement>('.continue-reading');
    if (hint) hint.hidden = true;
    const panel = details.getBoundingClientRect();
    const viewport = scroller.getBoundingClientRect();
    const gap = 8;
    if (hint) hint.hidden = panel.height <= viewport.height - 2 * gap;
    if (panel.bottom <= viewport.bottom - gap && panel.top >= viewport.top + gap) return;
    // 放不下整段时先露出标题与第一行，让滚轮和键盘继续阅读。
    const top = panel.top - viewport.top - gap;
    const bottom = panel.bottom - viewport.bottom + gap;
    scroller.scrollBy({ top: top < 0 ? top : Math.min(top, bottom), behavior: 'instant' });
  }

  /** 修饰键和弹层优先，保留按钮、折叠栏原生的空格和回车。 */
  function onkeydown(e: KeyboardEvent) {
    if (app.rest || !canUseShortcut(e)) return;
    if (e.key === ' ' || e.key === 'Enter') {
      if (e.target instanceof Element && e.target.closest('button, a, summary, .result-scroll'))
        return;
      e.preventDefault();
      app.route = primary.go();
    } else if ((e.key === 'r' || e.key === 'R') && (repairAgain ?? retry)) {
      e.preventDefault();
      app.route = (repairAgain ?? retry)!;
    } else if (e.key === 'Escape') app.route = { name: 'map' };
  }
</script>

<svelte:window {onkeydown} />

{#snippet syncStatus()}
  {#if app.family && feedback.message && !feedback.retry}
    <div role="status" class="cloud" class:ok={feedback.saved}>
      <Icon name={feedback.saved ? 'check' : 'cloud'} size={16} />
      <span>{feedback.message}</span>
    </div>
  {/if}
{/snippet}

{#snippet continueReading()}
  <p class="continue-reading" hidden>向下滚动查看全部明细。</p>
{/snippet}

<section class="screen on" id="result">
  <div class="cap rcard" class:has-details={hasDetails} class:won>
    <header class="result-hero">
      {#if won && animated}
        <div class="confetti" aria-hidden="true">
          {#each { length: 16 } as _, i (i)}<i></i>{/each}
        </div>
      {/if}
      <div class="rmascot">
        <Mascot cheer={won ? 1 : 0} {animated} size={96} />
      </div>
      <div class="result-title">
        {#if kicker}<span class="hero-kicker">{kicker}</span>{/if}
        <h1 class="h1" tabindex="-1" use:focusControl>{resultHeadline()}</h1>
        {#if res.kind === 'lesson' && won}<Stars n={res.stars} size={48} />{/if}
        {#if feedback.retry}<p class="advice" role="status">{feedback.message}</p>{/if}
        {#if advice}<p class="advice">{advice}</p>{/if}
        {#if reviewTargets?.length}
          <p class="practice-targets">先练稳 <b>{reviewTargets.join('、')}</b> · 短练不计分</p>
        {:else if res.reviewFor}
          <p class="practice-targets">
            {s.firstTryCorrect}/{s.targetChars} 个第一次按对 · 原课成绩不变
          </p>
        {/if}
      </div>
    </header>

    <!-- svelte-ignore a11y_no_noninteractive_tabindex (独立滚动区需要接收键盘焦点才能翻阅末行) -->
    <div
      class="result-scroll"
      class:with-badges={hasDetails && feedback.credited && res.badges?.length}
      role="region"
      aria-label="结算内容"
      tabindex="0"
    >
      <div class="tiles">
        {#each statTiles as t (t.l)}
          <div class="stat">
            <span class="pbadge {t.tone}"><Icon name={t.icon} size={22} /></span>
            <div>
              <div class="v">{t.v}</div>
              <div class="l">{t.l}</div>
            </div>
          </div>
        {/each}
      </div>

      <div class="result-main">
        {#if res.coralCorrect !== undefined}
          <p class="result-note">
            首次答对了 {res.coralCorrect}/{CORAL_QUESTIONS} 题 · 答对 {CORAL_PASS} 题就能修好
          </p>
        {/if}
        {#if feedback.credited && res.unlocked && app.isUnlocked(res.unlocked.id)}
          <div class="unlock">
            <div class="unlock-id">{res.unlocked.id}</div>
            <div class="unlock-text">
              <b>新关卡解锁！</b>
              <span>{res.unlocked.title}</span>
            </div>
            <Icon name="sparkles" size={26} />
          </div>
        {/if}
        {#if res.postureTip}
          <div class="posture-tip">
            <Mascot cheer={0} size={44} dressed={false} />
            <p>
              <b>小八说</b>
              {res.postureTip === 'hunt'
                ? '小手指们也想上场！下一局先摸摸 F 和 J 的小凸点。'
                : '眼睛看屏幕，小手自己找键～'}
            </p>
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
        {#if feedback.credited && res.badges?.length}
          <details class="badge-group" ontoggle={revealDetails}>
            <summary>新章 × {res.badges.length}</summary>
            {@render continueReading()}
            <NewBadges badges={res.badges} />
          </details>
        {/if}
        {#if feedback.credited && res.rescueFor}
          <p class="result-note">可以往后走了，以后记得回来重练 {res.rescueFor}</p>
        {/if}
        {#if res.saveNotice}<p class="result-note" role="status">{res.saveNotice}</p>{/if}
        {#if backupFailed}
          <p class="result-note" role="status">成绩已保存在本机，自动备份未完成。</p>
        {/if}
        {#if !s.breakdown}{@render syncStatus()}{/if}
      </div>

      {#if hasDetails}
        <div class="result-details">
          {#if feedback.credited && s.breakdown}
            <section class="result-panel" aria-label="分数明细">
              <div class="score-total">
                <span>本局总分</span>
                <strong>{s.breakdown.total}</strong>
                {#if best}
                  <b class="record">
                    <Icon name="trophy" size={16} />
                    新纪录！{best.gain === undefined ? '' : `比上次多 ${best.gain} 分`}
                  </b>
                {/if}
                {@render syncStatus()}
              </div>
              {#if won && !reading && !readFailed && coins > 0}
                <div class="coins">
                  <ShellCoin size={22} />
                  <b>本局获得 {coins} 枚贝壳币</b>
                </div>
              {/if}
              {#if feedback.credited && challenge && !won}
                <p class="muted">准确率到 {challengePass}% 就能过关拿贝壳币！</p>
              {:else if feedback.credited && boardRef && !won}
                <p class="muted">
                  {personal ? '过关后可计入个人前三局' : '过关后可参加本关家庭榜'}
                </p>
              {/if}
              <details ontoggle={revealDetails}>
                <summary>分数明细</summary>
                {@render continueReading()}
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
              </details>
            </section>
          {/if}
          {#if boardRef}
            <section class="result-panel ranks">
              {#if personal && !challenge}
                <details ontoggle={revealDetails}>
                  <summary>个人前三局</summary>
                  {@render continueReading()}
                  {@render rankList()}
                </details>
              {:else}
                <h2>
                  <Icon name="trophy" size={18} />
                  {challenge
                    ? personal
                      ? '今日挑战 · 个人前三局'
                      : '今日家庭挑战榜 · 各人最佳'
                    : '本关家庭榜 · 各人最佳'}
                </h2>
                {@render rankList()}
              {/if}
              {#snippet rankList()}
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
                        </span>
                        <b class="rank-score">{row.value} 分</b>
                      </li>
                    {/each}
                  </ol>
                  {#if gap !== undefined}<p class="muted">离上一名还差 {gap} 分</p>{/if}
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
              {/snippet}
            </section>
          {/if}
        </div>
      {/if}
    </div>

    <footer class="actions">
      <div class="secondary">
        {#if res.fingerDrill && !hasReview}
          <FingerDrillButton finger={res.fingerDrill} sessions={app.sessions} />
        {/if}
        {#if feedback.credited && canRepair && res.coralDrill}
          {@const drill = res.coralDrill}
          <button class="cap btn" onclick={() => (app.route = drill)}>
            修补珊瑚 · {coralTopic}
          </button>
        {/if}
        {#if primary.label !== '回地图'}
          <button class="cap btn" onclick={() => (app.route = { name: 'map' })}>回地图</button>
        {/if}
        {#if review && lesson}
          <button
            class="cap btn short-review"
            onclick={() => (app.route = { name: 'drill', ...review, reviewFor: lesson.id })}
          >
            {review.ime ? '先练错词' : review.slow ? '先练慢键' : '先练错键'}
          </button>
        {/if}
        {#if retry && !primaryRetry}
          <button class="cap btn" onclick={() => (app.route = retry)}>
            ↻ 再练一次 <kbd class="shortcut">R</kbd>
          </button>
        {/if}
      </div>
      <button class="cap btn primary go" onclick={() => (app.route = primary.go())}>
        {primary.label} <kbd class="shortcut">空格</kbd>
      </button>
    </footer>
  </div>
</section>

<style>
  #result {
    justify-content: safe center;
    overflow-y: auto;
  }
  .rcard {
    flex: none;
    position: relative;
    width: min(720px, 100%);
    max-height: max(380px, 100%);
    overflow: clip;
    display: flex;
    flex-direction: column;
    --result-gap: 16px;
    --result-inline: 28px;
    background: var(--card);
  }
  .rcard.has-details {
    width: min(1080px, 100%);
  }
  .result-scroll {
    min-height: 0;
    overflow-y: auto;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--result-gap);
    align-items: start;
    padding: var(--result-gap) var(--result-inline);
    scroll-padding-block: 8px;
  }
  .result-scroll:focus-visible {
    outline: 2px solid var(--ink);
    outline-offset: -3px;
  }

  /* —— 头图：海天渐变 + 小八 + 标题与星星 —— */
  .result-hero {
    flex: none;
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 22px;
    padding: 18px 28px 20px;
    background:
      radial-gradient(120% 140% at 50% 0%, #fffbe9 0 36%, transparent 60%),
      linear-gradient(180deg, #ffe9a8 0%, #fff1cc 100%);
    border-bottom: var(--bw) solid var(--ink);
    overflow: hidden;
  }
  .rcard:not(.won) .result-hero {
    background:
      radial-gradient(120% 140% at 50% 0%, #f4fbff 0 36%, transparent 60%),
      linear-gradient(180deg, #cfeefa 0%, #e8f7fc 100%);
  }
  .result-hero::after {
    content: '';
    position: absolute;
    inset: auto 0 -1px;
    height: 18px;
    background: radial-gradient(14px 10px at 14px 18px, var(--card) 98%, transparent) repeat-x;
    background-size: 28px 18px;
    opacity: 0.85;
  }
  .rmascot :global(.mascot) {
    position: static;
  }
  .result-title {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 6px;
    min-width: 0;
  }
  .hero-kicker {
    padding: 3px 12px;
    border-radius: 99px;
    border: 2px solid var(--ink);
    background: var(--card);
    font-size: 14px;
    font-weight: 800;
  }
  .result-title .h1 {
    margin: 0;
    font-size: clamp(32px, 3.6vw, 44px);
    line-height: 1.15;
  }
  .advice,
  .practice-targets {
    margin: 0;
    line-height: 1.45;
    font-size: clamp(16px, 1.5vw, 20px);
    font-weight: 700;
    text-wrap: pretty;
  }
  .practice-targets {
    font-size: 16px;
  }
  .practice-targets b {
    font-family: var(--f-type);
    letter-spacing: 1px;
  }
  .short-review {
    background: #ffe6a0;
  }
  .result-title :global(.stars) {
    margin-top: 2px;
    gap: 6px;
  }
  .result-title :global(.stars .s:nth-child(2)) {
    margin-top: -10px;
  }
  .confetti {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }
  .confetti i {
    position: absolute;
    top: -16px;
    width: 10px;
    height: 16px;
    border: 2px solid var(--ink);
    border-radius: 3px;
    background: var(--pinky);
    animation: confetti 1.8s cubic-bezier(0.3, 0.6, 0.5, 1) both;
  }
  .confetti i:nth-child(4n + 1) {
    background: var(--index);
  }
  .confetti i:nth-child(4n + 2) {
    background: var(--middle);
    border-radius: 50%;
    width: 12px;
    height: 12px;
  }
  .confetti i:nth-child(4n + 3) {
    background: var(--thumb);
  }
  .confetti i:nth-child(5n) {
    background: var(--ring);
  }
  .confetti i:nth-child(1) {
    left: 4%;
    animation-delay: 0.05s;
    --r: 200deg;
  }
  .confetti i:nth-child(2) {
    left: 10%;
    animation-delay: 0.3s;
    --r: -160deg;
  }
  .confetti i:nth-child(3) {
    left: 17%;
    animation-delay: 0.15s;
    --r: 260deg;
  }
  .confetti i:nth-child(4) {
    left: 24%;
    animation-delay: 0.45s;
    --r: -220deg;
  }
  .confetti i:nth-child(5) {
    left: 31%;
    animation-delay: 0.1s;
    --r: 180deg;
  }
  .confetti i:nth-child(6) {
    left: 38%;
    animation-delay: 0.55s;
    --r: -140deg;
  }
  .confetti i:nth-child(7) {
    left: 45%;
    animation-delay: 0.25s;
    --r: 240deg;
  }
  .confetti i:nth-child(8) {
    left: 52%;
    animation-delay: 0.4s;
    --r: -260deg;
  }
  .confetti i:nth-child(9) {
    left: 59%;
    animation-delay: 0.05s;
    --r: 160deg;
  }
  .confetti i:nth-child(10) {
    left: 66%;
    animation-delay: 0.35s;
    --r: -200deg;
  }
  .confetti i:nth-child(11) {
    left: 73%;
    animation-delay: 0.2s;
    --r: 220deg;
  }
  .confetti i:nth-child(12) {
    left: 80%;
    animation-delay: 0.5s;
    --r: -180deg;
  }
  .confetti i:nth-child(13) {
    left: 86%;
    animation-delay: 0.12s;
    --r: 280deg;
  }
  .confetti i:nth-child(14) {
    left: 92%;
    animation-delay: 0.42s;
    --r: -240deg;
  }
  .confetti i:nth-child(15) {
    left: 97%;
    animation-delay: 0.22s;
    --r: 200deg;
  }
  .confetti i:nth-child(16) {
    left: 2%;
    animation-delay: 0.6s;
    --r: -150deg;
  }
  @keyframes confetti {
    0% {
      transform: translateY(0) rotate(0);
      opacity: 1;
    }
    80% {
      opacity: 1;
    }
    100% {
      transform: translateY(260px) rotate(var(--r));
      opacity: 0;
    }
  }

  /* —— 成绩条 —— */
  .tiles {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 12px;
  }
  .stat {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 12px 16px;
    border: 2px solid color-mix(in srgb, var(--ink) 16%, transparent);
    border-radius: 16px;
    background: var(--paper);
  }
  .stat:not(:first-child) .pbadge {
    width: 24px;
    background: none;
    border: 0;
    color: var(--ink-soft);
  }
  .stat:first-child {
    background: #fff1ce;
    border-color: #e4b755;
  }
  .stat .pbadge {
    flex: none;
  }
  .stat .v {
    font-variant-numeric: tabular-nums;
    font: 800 30px/1 var(--f-num);
  }
  .stat .l {
    margin-top: 4px;
    font-size: 14px;
    font-weight: 500;
    color: var(--ink-soft);
  }

  /* —— 解锁、建议与练习提示 —— */
  .result-main {
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-width: 0;
  }
  .result-main:not(:has(> *)) {
    display: none;
  }
  .result-note {
    margin: 0;
    color: var(--ink-soft);
    font-size: 15px;
    font-weight: 600;
  }
  .unlock {
    display: flex;
    align-items: center;
    gap: 16px;
    padding: 14px 18px;
    border: var(--bw) solid var(--ink);
    border-radius: var(--r);
    background: repeating-linear-gradient(-45deg, #ffe39a 0 14px, #ffeab0 14px 28px);
    box-shadow: 0 5px 0 var(--ink);
  }
  .unlock :global(.icon) {
    margin-left: auto;
    color: #c07a00;
  }
  .unlock-id {
    display: grid;
    place-items: center;
    flex: none;
    min-width: 64px;
    height: 56px;
    padding: 0 10px;
    border: var(--bw) solid var(--ink);
    border-radius: 14px;
    background: var(--ring);
    box-shadow: 0 4px 0 var(--ink);
    font: 800 24px var(--f-num);
  }
  .unlock-text {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .unlock-text b {
    font: 400 22px var(--f-head);
  }
  .unlock-text span {
    font-family: var(--f-type);
    font-size: 18px;
    font-weight: 700;
  }
  .posture-tip {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 10px 14px;
    border-radius: 16px;
    background: #e9f6fb;
  }
  .posture-tip :global(.mascot) {
    position: static;
    flex: none;
  }
  .posture-tip p {
    margin: 0;
    font-size: 15px;
    line-height: 1.5;
  }
  .posture-tip b {
    margin-right: 6px;
  }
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

  /* —— 得分与榜单各占两项指标的宽度，单项独占整行 —— */
  .result-details {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 360px), 1fr));
    gap: 12px;
    align-items: start;
    min-width: 0;
  }
  .badge-group {
    background: #fff1bf;
    border: 2px solid #e0bd62;
    border-radius: 16px;
    padding: 6px 14px;
  }
  summary {
    cursor: pointer;
    padding-block: 6px;
    font-weight: 800;
    font-size: 16px;
    border-radius: 6px;
  }
  summary:focus-visible {
    outline: 3px solid var(--ink);
    outline-offset: 2px;
  }
  summary:hover {
    text-decoration: underline;
  }
  details[open] summary {
    margin-bottom: 8px;
  }
  .continue-reading {
    font-size: 13px;
    color: var(--ink-soft);
  }
  .badge-group[open] {
    padding-bottom: 14px;
  }
  .result-panel {
    display: grid;
    align-content: start;
    min-width: 0;
    gap: 10px;
    padding: 14px 16px;
    border-radius: 16px;
    background: var(--paper);
    border: 2px solid color-mix(in srgb, var(--ink) 16%, transparent);
  }
  .result-panel p,
  .ranks h2,
  .score-parts,
  .score-parts dd {
    margin: 0;
  }
  .score-total {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 12px;
    font-weight: 800;
    color: var(--ink-soft);
  }
  .score-total strong {
    font: 800 40px/1 var(--f-num);
    color: var(--ink);
  }
  #result .score-total .cloud {
    margin-left: auto;
    font-size: 14px;
  }
  #result .cloud.ok {
    color: #197149;
  }
  .record {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 3px 10px;
    border-radius: 99px;
    background: color-mix(in srgb, var(--good) 15%, white);
    color: #197149;
    font-size: 14px;
  }
  .coins {
    display: flex;
    align-items: center;
    gap: 6px;
    color: #815108;
  }
  .score-parts {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 120px), 1fr));
    gap: 6px;
    padding-top: 10px;
    border-top: 2px dashed color-mix(in srgb, var(--ink) 14%, transparent);
    font-size: 14px;
  }
  .score-parts div {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 4px;
    padding: 3px 9px;
    border-radius: 99px;
    background: var(--card);
    white-space: nowrap;
    color: var(--ink-soft);
  }
  .score-parts dd {
    color: var(--ink);
  }
  .score-parts dd,
  .rank-score,
  .rank-no {
    font-family: var(--f-num);
    font-weight: 800;
    white-space: nowrap;
  }
  .ranks h2 {
    display: flex;
    align-items: center;
    gap: 6px;
    font: 400 20px var(--f-head);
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
    min-height: 36px;
    padding: 2px 10px;
    border-radius: 10px;
  }
  .ranks li span {
    overflow-wrap: anywhere;
  }
  .ranks .current {
    background: #fff3c4;
  }
  .rank-score {
    margin-left: auto;
  }

  /* —— 底部操作栏 —— */
  .actions {
    flex: none;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-inline: var(--result-inline);
    padding: 14px 0 18px;
    border-top: 2px dashed color-mix(in srgb, var(--ink) 18%, transparent);
    background: var(--card);
  }
  .secondary {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
  }
  .secondary :global(.btn) {
    min-height: 48px;
    font-size: 17px;
    padding: 8px 16px;
  }
  .go {
    min-height: 58px;
    padding-inline: 30px;
    font-size: 22px;
  }
  .rcard:not(.has-details) .actions {
    justify-content: center;
  }
  h1:focus {
    outline: none;
  }

  /* 矮窗口优先展示下一步和本局原因，明细展开时保留底栏。 */
  @media (min-width: 701px) and (max-height: 760px) {
    .rcard {
      --result-gap: 12px;
    }
    .result-hero {
      padding-block: 12px 16px;
    }
    .result-title .h1 {
      font-size: 36px;
    }
    .result-panel {
      padding-block: 10px;
      gap: 6px;
    }
    .actions {
      padding-block: 10px 14px;
    }
  }
  /* 新章可放到展示板，宽屏给它和练习建议单独留一栏。 */
  @media (min-width: 900px) {
    .result-scroll.with-badges {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      column-gap: 0;
    }
    .tiles {
      grid-column: 1 / -1;
    }
    .result-scroll.with-badges > .result-main {
      margin-right: 6px;
    }
    .result-scroll.with-badges > .result-details {
      margin-left: 6px;
    }
  }
  @media (max-width: 820px) {
    .stat {
      padding: 6px;
      gap: 8px;
    }
    .stat .v {
      font-size: 24px;
    }
  }
  @media (max-width: 700px) {
    .rcard {
      --result-gap: 10px;
      --result-inline: 16px;
    }
    .result-hero {
      gap: 10px;
      padding: 10px 12px 12px;
    }
    .result-title .h1 {
      font-size: 28px;
      text-wrap: balance;
    }
    .result-panel {
      padding: 10px 12px;
      gap: 6px;
    }
    .score-total strong {
      font-size: 32px;
    }
    #result .score-total .cloud {
      margin-left: 0;
      font-size: 13px;
    }
    .score-parts {
      padding-top: 6px;
      font-size: 13px;
    }
    .tiles {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px;
    }
    .actions {
      flex-direction: column-reverse;
      align-items: stretch;
      padding: 10px 0 16px;
      gap: 10px;
    }
    .secondary :global(.btn) {
      min-height: 44px;
      font-size: 15px;
      padding: 6px 8px;
    }
    .secondary {
      justify-content: center;
      gap: 6px;
    }
    .go {
      justify-content: center;
      min-height: 50px;
      padding: 6px 12px;
      font-size: 20px;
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
  @media (max-width: 359px) {
    .result-hero {
      flex-direction: column;
    }
    .result-title {
      align-items: center;
      text-align: center;
    }
    .stat:not(:first-child) .pbadge {
      width: 24px;
      background: none;
      border: 0;
      color: var(--ink-soft);
    }
    .stat:first-child {
      background: #fff1ce;
      border-color: #e4b755;
    }
    .stat .pbadge {
      width: 34px;
      height: 34px;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .confetti {
      display: none;
    }
  }

  @media (min-width: 900px) {
    .result-scroll.with-badges:has(.result-details details[open]):not(
        :has(.result-main details[open])
      ) {
      grid-template-columns: minmax(0, 1fr);
    }
    .result-scroll.with-badges:has(.result-details details[open]):not(
        :has(.result-main details[open])
      )
      > :is(.result-main, .result-details) {
      margin-inline: 0;
    }
    .result-scroll.with-badges:has(.result-details details[open]):not(
        :has(.result-main details[open])
      )
      .result-main {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      align-items: center;
    }
  }
</style>
