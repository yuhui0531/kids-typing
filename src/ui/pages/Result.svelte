<!-- 结算页：星星、成绩、新解锁；空格 = 主按钮，R = 再练一次 -->
<script lang="ts">
  import { prefersReducedMotion } from 'svelte/motion';
  import { lessonBests, lessonBoard, lessonTopRuns } from '../../engine/metrics';
  import { monthDay } from '../../engine/time';
  import type { ScoreBreakdown } from '../../engine/combo';
  import type { SessionRec } from '../../store/db';
  import { buildDrill } from '../../engine/adaptive';
  import { LESSONS, materialFor } from '../../content/lessons';
  import { app, type LessonResult, type Route } from '../state.svelte';
  import Mascot from '../components/Mascot.svelte';
  import Stars from '../components/Stars.svelte';
  import NewBadges from '../components/NewBadges.svelte';
  import Icon from '../components/Icon.svelte';
  import Avatar from '../components/Avatar.svelte';

  let { result }: { result: LessonResult } = $props();

  // svelte-ignore state_referenced_locally
  const res = result;
  const nextLessonId = res.nextLessonId;
  const lesson = LESSONS.find((l) => l.id === (res.lessonId ?? res.rescueFor));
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
    app.profiles
      .filter((p) => p.inBoard !== false)
      .map((p) => ({
        id: p.id,
        nickname: p.name,
        avatar: p.avatar,
        inBoard: true,
      })),
  );
  const personal = $derived(
    !app.family || participants.length < 2 || !participants.some((p) => p.id === me),
  );
  let familyRecords = $state.raw<SessionRec[]>([]);
  let pendingRun = $state<boolean>();
  let reading = $state(true);
  let readFailed = $state(false);

  // 结算已经落盘后读取记录；同步回来时，用服务端重算的成绩更新排行。
  $effect(() => {
    const repo = app.repo;
    const members = personal ? [] : participants;
    void app.dataRev;
    void app.pending;
    void app.syncState;
    if (!repo) {
      reading = false;
      return;
    }
    let live = true;
    void Promise.all([
      Promise.all(
        members.map((p) => (res.lessonId ? repo.listScoredLessons(p.id, res.lessonId) : [])),
      ),
      repo.hasOutbox(res.runId),
    ])
      .then(([records, pending]) => {
        if (!live) return;
        familyRecords = records.flat();
        pendingRun = pending;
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

  const best = $derived.by(() => {
    if (!res.lessonId || !res.passed) return;
    const own = app.scoredLessons;
    const current = own.filter((r) => r.clientId === res.runId);
    const score = lessonBests(current, res.lessonId).get(me)?.score;
    const previous = lessonBests(
      own.filter((r) => r.clientId !== res.runId),
      res.lessonId,
    ).get(me)?.score;
    if (score !== undefined && (previous === undefined || score > previous))
      return { gain: previous === undefined ? undefined : score - previous };
  });

  const mine = $derived(res.lessonId ? lessonTopRuns(app.scoredLessons, res.lessonId, me) : []);
  const ranks = $derived.by(() => {
    if (!res.lessonId || personal) return [];
    // 本局落盘后即可参榜，下载回来的可疑记录由 lessonBoard 排除。
    return lessonBoard(participants, familyRecords, res.lessonId).filter((r) => r.rank !== null);
  });
  const myRow = $derived(ranks.find((r) => r.memberId === me));
  const visibleRanks = $derived(ranks.filter((r, i) => i < 3 || r.memberId === me));
  const gap = $derived.by(() => {
    const score = myRow?.value;
    if (score == null) return;
    const next = ranks.findLast((r) => r.value! > score);
    return next ? next.value! - score : undefined;
  });

  const headline =
    res.kind === 'drill'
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
    const d = buildDrill(app.keyStats, lesson!.learned, materialFor(lesson!.learned), 60);
    // 没有错误记录时，就练这课的新键
    const weak = d.weak.length ? d.weak : lesson!.newKeys.length ? lesson!.newKeys : ['f', 'j'];
    const text =
      d.text ||
      weak
        .map((k) => `${k}${k}${k} ${k}f${k} ${k}j${k}`)
        .join(' ')
        .repeat(3)
        .trim();
    return { name: 'drill', text, weak, rescueFor: lesson!.id };
  }

  const primary: { label: string; go: () => Route } = res.needRescue
    ? { label: '去加练 →', go: rescueDrill }
    : res.kind === 'lesson' && !res.passed
      ? { label: '↻ 再来一次', go: () => ({ name: 'lesson', lessonId: lesson!.id }) }
      : nextLessonId
        ? {
            label: `下一课 ${nextLessonId} →`,
            go: () => ({ name: 'lesson', lessonId: nextLessonId }),
          }
        : { label: '回地图', go: () => ({ name: 'map' }) };
  const retry: Route | undefined =
    res.kind === 'lesson' && res.passed ? { name: 'lesson', lessonId: lesson!.id } : undefined;

  function onkeydown(e: KeyboardEvent) {
    if (e.repeat) return;
    if (e.key === ' ' || e.key === 'Enter') {
      if (e.target instanceof HTMLButtonElement) return;
      e.preventDefault();
      app.route = primary.go();
    } else if ((e.key === 'r' || e.key === 'R') && retry) app.route = retry;
    else if (e.key === 'Escape') app.route = { name: 'map' };
  }
</script>

<svelte:window {onkeydown} />

<section class="screen on" id="result">
  <div class="cap rcard">
    <div class="rmascot">
      <Mascot
        cheer={res.passed ? 1 : 0}
        animated={app.profile?.settings.animations !== false && !prefersReducedMotion.current}
        size={150}
      />
    </div>
    <div class="h1">{headline}</div>
    {#if res.kind === 'lesson'}<Stars n={res.stars} />{/if}
    <div class="tiles">
      <div class="cap tile">
        <div class="v">{Math.round(s.accuracy * 100)}%</div>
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
    {#if s.breakdown}
      <section class="result-panel" aria-label="分数明细">
        <div class="score-total">总分 <strong>{s.breakdown.total}</strong></div>
        {#if best}
          <b class="record">
            🏆 新纪录！{best.gain === undefined ? '' : `比上次多 ${best.gain} 分`}
          </b>
        {/if}
        {#if res.kind === 'lesson' && !res.passed}
          <p class="muted">过关后才记录成绩</p>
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
    {#if res.lessonId}
      <section class="result-panel ranks">
        <h2>{personal ? '个人前三局' : '本关家庭榜'}</h2>
        {#if personal && mine.length}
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
                  {#if row.memberId === me && pendingRun && res.passed && s.score != null}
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
    {#if res.unlocked}
      <div class="cap unlock">
        <div class="unlock-id">{res.unlocked.id}</div>
        <div><b>新关卡解锁！</b><br />{res.unlocked.title}</div>
      </div>
    {/if}
    <NewBadges badges={res.badges ?? []} />
    {#if res.rescueFor}
      <div class="muted">可以往后走了，以后记得回来重练 {res.rescueFor}</div>
    {/if}
    {#if res.saveNotice}<p role="status">{res.saveNotice}</p>{/if}
    {#if app.family && pendingRun !== undefined}
      <div role="status" class="cloud" class:ok={!pendingRun}>
        <Icon name={pendingRun ? 'cloud' : 'check'} size={16} />
        {pendingRun
          ? app.online
            ? '待同步 · 成绩已保存在本机'
            : '待同步 · 联网后自动上传'
          : '成绩已存到云端'}
      </div>
    {/if}
    <div class="actions">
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
</section>

<style>
  #result {
    justify-content: safe center;
    overflow-y: auto;
  }
  .rcard {
    flex: none;
  }
  .actions {
    flex-wrap: wrap;
    justify-content: center;
  }
  .result-panel {
    display: grid;
    gap: 8px;
    width: 100%;
    padding: 12px 16px;
    border-radius: 14px;
    background: var(--paper);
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
    font: 800 32px var(--f-num);
  }
  .record {
    color: var(--good);
  }
  .score-parts {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(106px, 1fr));
    gap: 4px 18px;
    font-size: 14px;
  }
  .score-parts div {
    display: flex;
    justify-content: space-between;
    gap: 6px;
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
    min-height: 32px;
    padding: 1px 8px;
    border-radius: 10px;
  }
  .ranks .current {
    background: #fff3c4;
  }
  .rank-score {
    margin-left: auto;
  }
  @media (max-width: 700px) {
    .rcard {
      padding: 22px 16px;
    }
    .tiles {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      width: 100%;
    }
    .tiles .tile {
      width: auto;
    }
  }
</style>
