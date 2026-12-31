<!-- 进步页的纯展示组件：孩子端、家长只读视角共用。by AI.Coding
     上面 6 个大数字；然后 键盘热力图 | 本周练习；速度和准确率 | 十根手指；小岛进度 | 练习日历和时间分配 -->
<script lang="ts">
  import { keyFor, type FingerId } from '../../engine/fingers';
  import { GOAL_MINUTES, today, weekMinutes, weekPracticeDays } from '../../engine/goal';
  import { rows } from '../../engine/layout';
  import { isCleared, type LessonProgress } from '../../engine/progress';
  import { accuracy, inRange } from '../../engine/metrics';
  import { monthDay, weekday, weekStart, ymd } from '../../engine/time';
  import { buildDrill, type KeyStat } from '../../engine/adaptive';
  import { fingeringLearned } from '../../content/fingering';
  import { unlockAudio } from '../../audio/sound';
  import type { SessionRec } from '../../store/db';
  import type { ProgressOverview } from '../../store/history';
  import { ISLES, LESSONS } from '../../content/lessons';
  import {
    formatPracticeTime,
    guideLessons,
    weeklyConfusion,
    detectWeakHand,
    fingerStats,
    countStreak,
    keyHeat,
    practiceKeyLabel,
    progressHistory,
    progressHighlights,
  } from '../../engine/stats';
  import { activityContext } from '../../activities/index';
  import type { FamilyItem, VariantExposure } from '../../activities/types';
  import { buildGrowthSummary } from '../../engine/learning-evidence';
  import { app, isMac } from '../state.svelte';
  import {
    PART_NAMES,
    PARTS,
    mailHasReply,
    partSpeed,
    totals,
    mailAccuracyLabel,
  } from '../../engine/postcard';
  import Keyboard, { heatLabel } from './Keyboard.svelte';
  import PracticeCalendar from './PracticeCalendar.svelte';
  import FingerDrillButton from './FingerDrillButton.svelte';
  import Icon from './Icon.svelte';
  import EmptyState from './EmptyState.svelte';
  import ActivityEmblem from '../../activities/ActivityEmblem.svelte';
  import { lookStyle } from '../../activities/look';

  let {
    progress,
    keyStats,
    sessions = [],
    snapshot,
    growthSessions,
    growthFailed = false,
    retryGrowth,
    variantExposure = {},
    familyItems = [],
    alwaysHint = false,
    readonly = false,
    finger,
  }: {
    progress: Record<string, LessonProgress>;
    keyStats: Record<string, KeyStat>;
    /** 来自 byProfile，按开始时间升序排列 */
    sessions?: readonly SessionRec[];
    snapshot?: ProgressOverview;
    growthSessions?: readonly SessionRec[];
    growthFailed?: boolean;
    retryGrowth?: () => void;
    variantExposure?: Readonly<Record<string, VariantExposure | undefined>>;
    familyItems?: readonly FamilyItem[];
    alwaysHint?: boolean;
    readonly?: boolean;
    finger?: FingerId;
  } = $props();

  const DAYS = ['一', '二', '三', '四', '五', '六', '日'];
  const stats = $derived(Object.entries(keyStats).filter(([k]) => k !== ' '));
  const heat = $derived(keyHeat(keyStats));
  // 与热图共用物理键位和聚合值，大小写与 Shift 组合在清单里只占一项。
  const heatKeys = rows('win')
    .flat()
    .filter((key) => !key.mod && key.code !== 'Space');
  const shifted = $derived(
    stats
      .filter(([k, s]) => s.n > 0 && keyFor(k)?.shift)
      .sort(([a, x], [b, y]) => y.emaErr - x.emaErr || a.localeCompare(b)),
  );
  const chips = $derived.by(() => {
    const out: { key: string; text: string; bg: string }[] = [];
    const byErr = [...stats].sort((a, b) => b[1].emaErr - a[1].emaErr || a[0].localeCompare(b[0]));
    const [worst, nextWorst] = byErr.filter(([, s]) => s.n >= 10);
    const showWorst = worst && worst[1].emaErr > 0.05 && worst[1].emaErr !== nextWorst?.[1].emaErr;
    if (showWorst) {
      const conf = Object.entries(worst[1].confusions).sort(
        (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
      )[0];
      out.push({
        key: worst[0],
        text:
          conf && conf[1] >= 3
            ? `常按成 ${practiceKeyLabel(conf[0], keyStats, worst[0])}`
            : '还要多练',
        bg: '#FFD9D2',
      });
    }
    const slow = byErr
      .filter(([, s]) => s.n >= 10 && s.emaMs > 0)
      .sort((a, b) => b[1].emaMs - a[1].emaMs)[0];
    if (slow && slow[1].emaMs > 900 && (!showWorst || slow[0] !== worst?.[0]))
      out.push({ key: slow[0], text: '有点慢', bg: '#FFE9B8' });
    const bestKeys = byErr.filter(([, s]) => s.n >= 20 && s.emaErr <= 0.05);
    const best = bestKeys.at(-1);
    if (best && best[1].emaErr !== bestKeys.at(-2)?.[1].emaErr)
      out.push({ key: best[0], text: '最熟练 👍', bg: '#D6F2E2' });
    return out;
  });
  // 页面一直开着跨过 0 点时，"今天"和各个时间窗口跟着更新
  let now = $state(Date.now());
  $effect(() => {
    const t = setInterval(() => (now = Date.now()), 60000);
    return () => clearInterval(t);
  });
  const monday = $derived(weekStart(now));
  const fromSessions = $derived(progressHistory(sessions, monday));
  const summary = $derived(snapshot ?? fromSessions);
  const recent = $derived(summary.recent);
  const week = $derived(weekMinutes(recent, now));
  const practiced = $derived(weekPracticeDays(recent, now));
  const todayIdx = $derived(weekday(now));
  const maxMin = $derived(Math.max(1, ...week));
  /** 学习效果样本：完成的有效练习（不算引导课） */
  const D14 = 14 * 86400000;
  const avgAcc = $derived(accuracy(inRange(recent, now - D14, now + 1)));
  const prevAcc = $derived(accuracy(inRange(recent, now - 2 * D14, now - D14)));
  const accDelta = $derived(
    avgAcc !== null && prevAcc !== null ? Math.round((avgAcc - prevAcc) * 100) : null,
  );
  const mail = $derived(
    snapshot?.mail ??
      sessions.filter((s) => s.postcard && s.complete).sort((a, b) => b.startedAt - a.startedAt),
  );
  const real = LESSONS.filter((l) => l.kind !== 'guide');
  const cleared = $derived(real.filter((l) => isCleared(progress[l.id])).length);
  const guides = $derived(guideLessons.filter((l) => isCleared(progress[l.id])).length);
  const stars = $derived(real.reduce((n, l) => n + (progress[l.id]?.stars ?? 0), 0));
  /** 最快速度：只看键盘课（中文课的速度单位不一样） */
  const bestWpm = $derived(
    Math.max(0, ...real.filter((l) => !l.ime).map((l) => progress[l.id]?.bestWpm ?? 0)),
  );
  const weekTotal = $derived(week.reduce((a, m) => a + m, 0));
  const weekDays = $derived(practiced.filter(Boolean).length);
  const todayGoal = $derived(today(recent, now));
  const kinds = $derived(summary.kinds);
  /** 一共练了多久：有效练习（游戏另算，见时间分配） */
  const totalMin = $derived(kinds.lesson + kinds.drill + kinds.activity);
  const days = $derived(countStreak(summary.days, now));
  const growth = $derived(
    buildGrowthSummary({
      sessions: snapshot ? (growthSessions ?? []) : fromSessions.activities,
      familyItems,
      variantExposure,
      ctx: activityContext(progress),
    }),
  );
  const triedNewActivities = $derived(
    (['shadow-lab', 'proofread', 'route-book'] as const)
      .map((id) => growth.activities[id])
      .filter((item) => item.sessionCount > 0),
  );
  let skippedNudgeId = $state<string | null>(null);
  const learned = $derived(fingeringLearned(progress));
  const confusion = $derived(weeklyConfusion(recent, now, learned));
  // 有本周专项练习时只保留进步亮点，避免历史累计数据在同屏推荐另一组键。
  const highlights = $derived(
    progressHighlights(keyStats, snapshot?.feedback ?? sessions, { alwaysHint }).filter(
      (item) => !confusion || item.icon !== 'target',
    ),
  );
  /** 两键交替出题，沿用普通加练，不绑定课程解锁或修补奖励。 */
  function practicePair() {
    if (!confusion || readonly) return;
    const { key: a, other: b } = confusion;
    const pool = [a + b, b + a, a + b + a, b + a + b];
    const drill = buildDrill(keyStats, learned, pool, 45, Math.random, { focusKeys: [a, b] });
    if (!drill.text) return;
    unlockAudio();
    app.route = { name: 'drill', ...drill };
  }

  let overview: HTMLDivElement;
  let fingering: HTMLDivElement;
  let history: HTMLDivElement;
  /** 只移动页面内焦点和滚动位置，不写浏览器历史。 */
  function jump(target: HTMLElement) {
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: 'start' });
  }
  const weakHand = $derived(detectWeakHand(keyStats));
  const fingers = $derived(fingerStats(keyStats));
  const ranked = $derived(
    fingers.filter((f) => f.n >= 20).sort((a, b) => b.accuracy! - a.accuracy!),
  );
  const ISLE_BG = ['#d6f2e2', '#cfe9fb', '#ffe6a8', '#ffd8e5', '#e4dcff'] as const;
  const isles = $derived(
    ISLES.map((isle, u) => {
      const ls = real.filter((l) => l.unit === u);
      return {
        ...isle,
        num: u,
        bg: ISLE_BG[(u - 1 + ISLE_BG.length) % ISLE_BG.length],
        total: ls.length,
        cleared: ls.filter((l) => isCleared(progress[l.id])).length,
        stars: ls.reduce((n, l) => n + (progress[l.id]?.stars ?? 0), 0),
      };
    }).filter((i) => i.total),
  );
  /** 速度变化：最近 20 节完成的键盘课（中文课的速度单位不一样，不放一起） */
  const trend = $derived(summary.trend);
  const trendPts = $derived.by(() => {
    const top = Math.max(10, ...trend.map((s) => s.wpm)) * 1.2;
    const n = trend.length;
    return trend.map((s, i) => ({
      x: n > 1 ? 3 + (i * 94) / (n - 1) : 50,
      y: 92 - (s.wpm / top) * 84,
      acc: s.accuracy,
      wpm: Math.round(s.wpm),
      title: `${ymd(s.startedAt)} · ${s.kind === 'lesson' ? (LESSONS.find((l) => l.id === s.refId)?.title ?? s.refId) : '加练'} · ${Math.round(s.wpm)} 词/分钟 · 首次正确率 ${Math.round(s.accuracy * 100)}%`,
    }));
  });
  let trendIndex = $state<number>();
  const selectedPoint = $derived(Math.min(trendIndex ?? Infinity, trendPts.length - 1));
  /** 趋势点和日历一样只占一个 Tab 位置，左右键查看相邻记录。 */
  function movePoint(event: KeyboardEvent, index: number) {
    if (
      event.defaultPrevented ||
      event.isComposing ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey
    )
      return;
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    event.preventDefault();
    const target = index + (event.key === 'ArrowRight' ? 1 : -1);
    const button = event.currentTarget as HTMLButtonElement;
    button.parentElement?.querySelector<HTMLButtonElement>(`[data-point="${target}"]`)?.focus();
  }
</script>

<div class="pagecol stack">
  <nav class="section-nav" aria-label="进步页分区">
    <button class="cap btn small" onclick={() => jump(overview)}>进步</button>
    <button class="cap btn small" onclick={() => jump(fingering)}>指法</button>
    <button class="cap btn small" onclick={() => jump(history)}>历史</button>
    <strong>入门 {guides}/{guideLessons.length} · 正式课 {cleared}/{real.length}</strong>
  </nav>
  <div
    class="overview-section jump-target"
    bind:this={overview}
    tabindex="-1"
    role="group"
    aria-label="进步概览"
  >
    {#if confusion}
      <div class="pair-practice">
        <strong>
          这周有 {confusion.count} 次把 {practiceKeyLabel(confusion.key, keyStats)} 按成 {practiceKeyLabel(
            confusion.other,
            keyStats,
          )}
        </strong>
        {#if !readonly}
          <button class="cap btn primary small" onclick={practicePair}>练这两个键</button>
        {/if}
      </div>
    {/if}
    {#if mail.length}
      <details class="cap mail-report">
        <summary>
          <span class="mail-ico"><Icon name="mail" size={18} /></span>
          <span>漂流瓶邮局 · 已送达 {snapshot?.mailCount ?? mail.length} 封</span>
        </summary>
        <div class="mail-entries">
          {#each mail.slice(0, 5) as entry (entry.clientId ?? entry.id)}
            {@const card = entry.postcard!}
            {@const { month, day } = monthDay(entry.startedAt)}
            <article class="mail-entry">
              <div class="mail-entry-head">
                <b>{month}月{day}日 · {'★'.repeat(totals(card).stars)}</b>
                <span class="pill ok">
                  {mailAccuracyLabel(entry.accuracy)} · {Math.round(entry.durationMs / 1000)} 秒
                </span>
              </div>
              <div class="mail-parts">
                {#each mailHasReply(card.edition) ? PARTS : PARTS.filter((part) => part !== 'reply') as k (k)}
                  {@const speed = partSpeed(card.parts[k], k)}
                  <span class="mail-part">
                    <strong>{PART_NAMES[k]}</strong>
                    首次正确 {card.parts[k].first}/{card.parts[k].chars} · {#if speed === null}计时不足{:else}{speed}
                      {k === 'reply' ? '字/分' : '词/分'}{/if}{card.parts[k].missed
                      ? ' · 再练 ' + card.parts[k].missed.replaceAll(' ', '␣')
                      : ''}
                  </span>
                {/each}
              </div>
            </article>
          {/each}
        </div>
      </details>
    {/if}
    <div class="stats">
      <div class="cap stat">
        <span class="si stat-ico c-sun"><Icon name="star" size={24} /></span>
        <b>{stars}<i> / {real.length * 3}</i></b>
        <small>拿到的星星</small>
      </div>
      <div class="cap stat">
        <span class="si stat-ico c-green"><Icon name="island" size={24} /></span>
        <b>{cleared}<i> / {real.length}</i></b>
        <small>已打通正式课</small>
      </div>
      <div class="cap stat">
        <span class="si stat-ico c-sea"><Icon name="clock" size={24} /></span>
        <b class="time-value">{formatPracticeTime(totalMin)}</b>
        <small>累计有效练习（不含游戏）</small>
      </div>
      <div class="cap stat">
        <span class="si stat-ico c-red"><Icon name="flame" size={24} /></span>
        <b>{days}<i> 天</i></b>
        <small>{days ? '连续有效练习' : '完成有效练习可点亮今天'}</small>
      </div>
      <div class="cap stat">
        <span class="si stat-ico c-violet"><Icon name="target" size={24} /></span>
        <b>
          {avgAcc === null ? '—' : `${Math.round(avgAcc * 100)}%`}{#if accDelta}<i
              class={accDelta > 0 ? 'up' : 'down'}
            >
              {accDelta > 0 ? ' ↑' : ' ↓'}{Math.abs(accDelta)}
            </i>{/if}
        </b>
        <small>近 14 天首次正确率</small>
      </div>
      <div class="cap stat">
        <span class="si stat-ico c-sun"><Icon name="bolt" size={24} /></span>
        <b>{bestWpm ? Math.round(bestWpm) : '—'}</b>
        <small>最高速度（词/分钟）</small>
      </div>
    </div>

    {#if highlights.length}
      <section class="cap pcard2 mastery-notes">
        <header>
          <span class="pbadge c-green"><Icon name="sprout" /></span>
          <div class="ttl">小八看到的进步</div>
          <span class="pill ok">真实能力变化</span>
        </header>
        <div class="notes-grid">
          {#each highlights as item (item.text)}
            <div class="note-item">
              <span class="note-ico c-{item.tone}"><Icon name={item.icon} size={18} /></span>
              <span>{item.text}</span>
            </div>
          {/each}
        </div>
      </section>
    {/if}

    {#if snapshot?.growthCount && !growthSessions}
      <section class="cap pcard2 growth-notes">
        <header>
          <span class="pbadge c-sea"><Icon name="sparkle" /></span>
          <div class="ttl">出海本领成长</div>
        </header>
        {#if growthFailed}
          <p role="alert">暂时读不出出海学习记录。</p>
          {#if retryGrowth}<button class="cap btn small" onclick={retryGrowth}>
              重试读取
            </button>{/if}
        {:else}
          <p role="status">正在读取出海学习记录…</p>
        {/if}
      </section>
    {:else if triedNewActivities.length}
      {@const nudge = growth.gentleRecommendation}
      <section class="cap pcard2 growth-notes">
        <header>
          <span class="pbadge c-sea"><Icon name="sparkle" /></span>
          <div class="ttl">出海本领成长</div>
          <span class="pill">{triedNewActivities.length} 项体验过</span>
        </header>
        {#if growth.primaryNote}
          <div class="note-item growth-primary">
            <span class="note-ico c-green"><Icon name="sprout" size={18} /></span>
            <span>{growth.primaryNote}</span>
          </div>
        {/if}
        <div class="stage-grid">
          {#each triedNewActivities as act (act.activityId)}
            {@const stageStep = act.stage === 'transfer' ? 3 : act.stage === 'independent' ? 2 : 1}
            <article class="stage-card stage-{act.stage}" style={lookStyle(act.activityId)}>
              <div class="stage-card-head">
                <span class="stage-emblem"><ActivityEmblem id={act.activityId} size={40} /></span>
                <div class="stage-card-title">
                  <strong>{act.title}</strong>
                  <span class="stage-pill">{act.stageLabel}</span>
                </div>
              </div>
              {#if act.growthNote}
                <p class="stage-note">{act.growthNote}</p>
              {/if}
              <div class="stage-ladder" aria-label="成长阶梯：第 {stageStep} 阶（共 3 阶）">
                {#each ['跟着做过', '独立做过', '换个情境'] as stepLabel, idx (stepLabel)}
                  <span class="ladder-step" class:reached={idx + 1 <= stageStep}>
                    <i class="ladder-dot"></i>
                    <span>{stepLabel}</span>
                  </span>
                {/each}
              </div>
            </article>
          {/each}
        </div>
        {#if nudge && !readonly && skippedNudgeId !== nudge.variantId}
          <div class="nudge-ticket" style={lookStyle(nudge.activityId)}>
            <div class="nudge-left">
              <span class="nudge-emblem"><ActivityEmblem id={nudge.activityId} size={42} /></span>
              <div class="nudge-copy">
                <span class="nudge-kicker">海岛船票 · 下一步试试</span>
                <strong>{nudge.title}</strong>
                <span>{nudge.reason}</span>
              </div>
            </div>
            <div class="nudge-actions">
              <button
                type="button"
                class="cap btn small"
                onclick={() => (skippedNudgeId = nudge.variantId)}
              >
                先跳过
              </button>
              <button
                type="button"
                class="cap btn small primary"
                onclick={() =>
                  (app.route = {
                    name: 'activity',
                    id: nudge.activityId,
                    params: nudge.params,
                    back: { label: '我的进步', route: { name: 'progress' } },
                  })}
              >
                {nudge.label} →
              </button>
            </div>
          </div>
        {/if}
      </section>
    {/if}
  </div>
  <div
    class="two jump-target"
    bind:this={fingering}
    tabindex="-1"
    role="group"
    aria-label="指法与本周练习"
  >
    <section class="cap pcard2">
      <header>
        <span class="pbadge c-sea"><Icon name="keyboard" /></span>
        <div class="ttl">哪些键还要多练？</div>
        <div class="heatlegend">很熟<span></span>要加油</div>
      </header>
      {#if finger && !readonly}<div>
          <FingerDrillButton {finger} sessions={snapshot?.latest ?? sessions} />
        </div>{/if}
      <div class="heat-scroll"><Keyboard platform={isMac ? 'mac' : 'win'} {heat} /></div>
      <div class="chips">
        {#each chips as c (c.key + c.text)}
          <div class="cap chip" style:background={c.bg}>
            <b>{practiceKeyLabel(c.key, keyStats)}</b>{c.text}
          </div>
        {:else}
          {#if Object.keys(heat).length}
            <div class="ptip">多练几节课，这里就会告诉你哪些键要加油</div>
          {/if}
        {/each}
      </div>
      {#if Object.keys(heat).length}
        <details class="key-mastery">
          <summary>查看逐键熟练度</summary>
          <ul role="list" aria-label="字母、数字和标点键熟练度">
            {#each heatKeys as key (key.code)}
              <li data-key={key.code}>
                <b>{key.label}</b><span>{heatLabel(heat[key.code])}</span>
              </li>
            {/each}
          </ul>
        </details>
      {:else}
        <p class="ptip">暂无逐键练习样本</p>
      {/if}
      {#if shifted.length}
        <details class="shift-stats">
          <summary>Shift 组合练习 · 查看各字符的近期错误率</summary>
          <div>
            {#each shifted as [key, stat] (key)}
              <span>{practiceKeyLabel(key, keyStats)} {Math.round(stat.emaErr * 100)}%</span>
            {/each}
          </div>
          <small>键盘颜色按同一键上所有字符的练习次数加权。</small>
        </details>
      {/if}
    </section>

    <section class="cap pcard2">
      <header>
        <span class="pbadge c-sun"><Icon name="chart" /></span>
        <div class="ttl">这周练了多久</div>
        <span class="pill" class:ok={weekDays >= 5}>练了 {weekDays} 天</span>
      </header>
      {#if weekDays === 0}
        <div class="empty-week">
          <EmptyState
            icon="sprout"
            title="这周还没有有效练习"
            hint="完成一节正式课，就能点亮第一根柱子。"
          >
            {#snippet action()}
              {#if !readonly}
                <button
                  class="cap btn small"
                  onclick={() => {
                    unlockAudio();
                    const next = app.nextLesson;
                    app.route = next ? { name: 'lesson', lessonId: next.id } : { name: 'map' };
                  }}
                >
                  {app.nextLesson ? '继续上课' : '回地图选课'}
                </button>
              {/if}
            {/snippet}
          </EmptyState>
        </div>
      {:else}
        <div class="bars">
          {#each week as m, i (i)}
            <div class:today={i === todayIdx}>
              <span title={practiced[i] && !m ? '完成练习，未记录时长' : undefined}>
                {m >= 1
                  ? `${Math.round(m)}分`
                  : m > 0
                    ? `${Math.ceil(m * 60)}秒`
                    : practiced[i]
                      ? '完成'
                      : ''}
              </span>
              <i class:empty={!practiced[i]} style:height="{(m / maxMin) * 100}%"></i>{i ===
              todayIdx
                ? '今天'
                : DAYS[i]}
            </div>
          {/each}
        </div>
        {#if practiced.some((day, i) => day && !week[i])}
          <p class="ptip">标注「完成」的日期有有效练习，未记录时长。</p>
        {/if}
      {/if}
      <div class="weeksum">
        <div>
          <b class="time-value">{formatPracticeTime(weekTotal)}</b>
          <small>本周有效练习（不含入门和游戏）</small>
        </div>
        <div class:met={todayGoal.met}>
          {#if todayGoal.met}
            <b>✓</b>
            <small>
              {weekDays === 0 && guides ? '入门也能完成今天的目标' : '今天的目标完成啦'}
            </small>
          {:else}
            <b>{Math.max(1, Math.ceil(GOAL_MINUTES - todayGoal.minutes))}</b>
            <small>今天还差几分钟</small>
          {/if}
        </div>
      </div>
    </section>
  </div>

  <div class="two" class:early={trendPts.length < 2}>
    <section class="cap pcard2">
      <header>
        <span class="pbadge c-green"><Icon name="sparkle" /></span>
        <div class="ttl">我变快了吗？</div>
        {#if trendPts.length > 1}
          {@const first = trendPts[0]!.wpm}
          {@const last = trendPts.at(-1)!.wpm}
          <span class="pill" class:ok={last > first}>第一节 {first} → 最近 {last} 词/分钟</span>
        {/if}
      </header>
      {#if trendPts.length > 1}
        <div class="tchart">
          {#each trendPts as p, i (i)}
            <b class="accbar" style:left="{p.x}%" style:height="{p.acc * 100}%"></b>
          {/each}
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <polyline points={trendPts.map((p) => `${p.x},${p.y}`).join(' ')} />
          </svg>
          {#each trendPts as p, i (i)}
            <button
              type="button"
              class="trend-dot"
              style:left="{p.x}%"
              style:top="{p.y}%"
              data-point={i}
              aria-label={p.title}
              aria-pressed={selectedPoint === i}
              tabindex={selectedPoint === i ? 0 : -1}
              onfocus={() => (trendIndex = i)}
              onclick={() => (trendIndex = i)}
              onmouseenter={() => (trendIndex = i)}
              onkeydown={(event) => movePoint(event, i)}
            ></button>
          {/each}
          {#each [trendPts[0]!, trendPts.at(-1)!] as p, i (i)}
            <span style:left="{p.x}%" style:top="{p.y}%">{p.wpm}</span>
          {/each}
        </div>
        <div class="legend">
          <span><i class="lspeed"></i>速度（词/分钟）</span>
          <span><i class="lacc"></i>准确率</span>
          <span class="muted">最近 {trendPts.length} 次 · 悬停或用左右键查看</span>
        </div>
        <small role="status">{trendPts[selectedPoint]?.title}</small>
      {:else}
        <div class="ptip">再上几节课，这里会画出你的速度一节比一节快</div>
      {/if}
    </section>

    <section class="cap pcard2">
      <header>
        <span class="pbadge c-sea"><Icon name="hand" /></span>
        <div class="ttl">哪根手指最棒？</div>
        {#if ranked.length > 1}
          <span class="pill ok">最稳：{ranked[0]!.name}</span>
        {/if}
      </header>
      <div class="fingers">
        {#each fingers as f (f.name)}
          <div class:weak={ranked.length > 1 && f === ranked.at(-1)}>
            <span class="fname"><i class="z-{f.kind}"></i>{f.name}</span>
            <span class="fbar">
              <b class="z-{f.kind}" style:width="{(f.accuracy ?? 0) * 100}%"></b>
            </span>
            <span class="fval">
              {f.accuracy === null ? '—' : `${Math.round(f.accuracy * 100)}%`}
            </span>
            <span class="fms muted">{f.ms === null ? '' : `${(f.ms / 1000).toFixed(1)} 秒`}</span>
          </div>
        {/each}
      </div>
      {#if weakHand}
        {@const hand = weakHand.hand === 'L' ? '左手' : '右手'}
        <div class="ptip">
          {hand}{weakHand.reason === 'speed' ? '慢一点' : '容易按错一点'}，复习课会多练{hand}哦
        </div>
      {/if}
      <small class="muted">准确率和每个键的平均反应时间，按最近的练习算</small>
    </section>
  </div>

  <div
    class="two jump-target history-section"
    bind:this={history}
    tabindex="-1"
    role="group"
    aria-label="历史与练习日历"
  >
    <section class="cap pcard2">
      <header>
        <span class="pbadge c-sun"><Icon name="island" /></span>
        <div class="ttl">每座小岛的星星</div>
        <span class="pill">
          {isles.filter((i) => i.cleared === i.total).length} / {isles.length} 座岛全打通
        </span>
      </header>
      <div class="islelist">
        {#each isles as isle (isle.name)}
          <div class:done={isle.cleared === isle.total} class:none={!isle.cleared}>
            <span class="iicon isle-badge" style:background={isle.bg}>{isle.num}</span>
            <span class="iname">{isle.name}</span>
            <span class="ibar">
              <b style:width="{(isle.stars / (isle.total * 3)) * 100}%"></b>
            </span>
            <span class="istar">★ {isle.stars}<i>/{isle.total * 3}</i></span>
          </div>
        {/each}
      </div>
      <strong class="history-total">全部历史 · 有效练习 {formatPracticeTime(totalMin)}</strong>
      <div class="split">
        {#each [['上课', kinds.lesson, 'var(--index)'], ['加练', kinds.drill, 'var(--ring)'], ['出海', kinds.activity, 'var(--middle)']] as const as [name, m, color] (name)}
          {#if m > 0}<b
              style:flex={m}
              style:background={color}
              title="{name} {formatPracticeTime(m)}"
            ></b>{/if}
        {/each}
      </div>
      <div class="legend">
        <span><i style:background="var(--index)"></i>上课 {formatPracticeTime(kinds.lesson)}</span>
        <span><i style:background="var(--ring)"></i>加练 {formatPracticeTime(kinds.drill)}</span>
        <span>
          <i style:background="var(--middle)"></i>出海 {formatPracticeTime(kinds.activity)}
        </span>
        <span>游戏另计 {formatPracticeTime(kinds.game)}</span>
      </div>
    </section>
    <PracticeCalendar sessions={recent} {now} />
  </div>
</div>

<style>
  .empty-week {
    flex: 1;
    display: grid;
    align-items: stretch;
  }
  .shift-stats {
    font-size: 15px;
    color: var(--ink-soft);
  }
  .key-mastery {
    font-size: 15px;
    color: var(--ink-soft);
  }
  :is(.shift-stats, .key-mastery) summary {
    color: var(--ink);
    font-weight: 700;
    cursor: pointer;
  }
  .key-mastery ul {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(7em, 1fr));
    gap: 6px;
    margin-top: 10px;
    padding: 0;
    list-style: none;
  }
  .key-mastery li {
    display: flex;
    align-items: baseline;
    gap: 8px;
    padding: 4px 8px;
    border-radius: 8px;
    background: var(--paper);
  }
  .shift-stats div {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 20px;
    margin: 10px 0;
    font-variant-numeric: tabular-nums;
  }
  /* 分区导航留在滚动区域内，不遮挡跳转后的第一个控件。 */
  .section-nav,
  .pair-practice {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
    font-size: 16px;
    background: var(--paper);
  }
  .section-nav {
    position: sticky;
    top: -20px;
    z-index: 2;
    padding: 10px 0 14px;
  }
  .section-nav strong,
  .pair-practice button {
    margin-left: auto;
  }
  .pair-practice {
    border-radius: 16px;
    padding: 12px 18px;
    background: color-mix(in srgb, var(--index) 12%, var(--card));
    border: 2px solid var(--ink);
  }
  .overview-section {
    display: grid;
    gap: 18px;
    min-width: 0;
  }
  .jump-target {
    scroll-margin-top: 76px;
  }
  .jump-target:focus {
    outline: none;
  }
  .stat .time-value,
  .weeksum .time-value {
    white-space: normal;
    font-size: clamp(19px, 1.65vw, 25px);
    line-height: 1.25;
  }
  .time-value,
  .history-total {
    font-variant-numeric: tabular-nums;
  }
  .history-total {
    margin-top: 10px;
  }
  .trend-dot {
    position: absolute;
    width: 18px;
    height: 18px;
    padding: 0;
    translate: -50% -50%;
    border: 3px solid var(--index);
    background: var(--card);
    border-radius: 50%;
  }
  .trend-dot[aria-pressed='true'] {
    background: var(--ring);
    border-color: var(--ink);
  }
  .tchart span {
    pointer-events: none;
  }
  @media (max-width: 1024px) {
    .two {
      grid-template-columns: minmax(0, 1fr);
    }
    .history-section {
      display: flex;
      flex-direction: column-reverse;
    }
  }
  @media (max-width: 720px) {
    .section-nav {
      position: static;
    }
    .section-nav strong {
      margin-left: 0;
    }
    .stats {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px;
    }
    .stat {
      padding: 10px;
      column-gap: 6px;
      grid-template-columns: 1fr;
    }
    .stat .si {
      display: none;
    }
    .islelist {
      grid-template-columns: minmax(0, 1fr);
    }
  }
  .isle-badge {
    width: 28px;
    height: 28px;
    border-radius: 9px;
    border: 2px solid var(--ink);
    display: grid;
    place-items: center;
    font: 800 13px/1 var(--f-num);
    color: var(--ink);
    box-shadow: 0 2px 0 var(--ink);
  }
  .done .isle-badge {
    background: var(--ring) !important;
  }
  .stat-ico {
    width: 48px;
    height: 48px;
    border-radius: 14px;
    border: var(--bw) solid var(--ink);
    display: grid;
    place-items: center;
    color: var(--ink);
  }
  .stat-ico.c-sea {
    background: var(--sea);
  }
  .stat-ico.c-sun {
    background: var(--ring);
  }
  .stat-ico.c-green {
    background: color-mix(in srgb, var(--middle) 55%, white);
  }
  .stat-ico.c-red {
    background: color-mix(in srgb, var(--pinky) 55%, white);
  }
  .stat-ico.c-violet {
    background: color-mix(in srgb, var(--thumb) 55%, white);
  }
  .notes-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr));
    gap: 10px;
  }
  .note-item {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 10px 12px;
    border-radius: 14px;
    background: var(--paper);
    border: 2px solid color-mix(in srgb, var(--ink) 16%, transparent);
    font-size: 15px;
    font-weight: 600;
    line-height: 1.45;
  }
  .note-ico {
    width: 34px;
    height: 34px;
    border-radius: 10px;
    border: 2px solid var(--ink);
    display: grid;
    place-items: center;
    flex: none;
    color: var(--ink);
  }
  .note-ico.c-green {
    background: color-mix(in srgb, var(--middle) 55%, white);
  }
  .note-ico.c-sea {
    background: var(--sea);
  }
  .note-ico.c-sun {
    background: var(--ring);
  }
  .mail-report {
    padding: 14px 18px;
  }
  .mail-report summary {
    cursor: pointer;
    font-weight: 700;
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .mail-ico {
    display: inline-grid;
    place-items: center;
    width: 28px;
    height: 28px;
    border-radius: 8px;
    background: #d3f2ea;
    border: 2px solid var(--ink);
  }
  .mail-entries {
    display: flex;
    flex-direction: column;
    gap: 10px;
    margin-top: 12px;
  }
  .mail-entry {
    padding: 12px 14px;
    border-radius: 14px;
    background: var(--paper);
    border: 2px solid color-mix(in srgb, var(--ink) 18%, transparent);
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .mail-entry-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    font-size: 15px;
  }
  .mail-parts {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .mail-part {
    font-size: 13px;
    padding: 4px 10px;
    border-radius: 99px;
    background: var(--card);
    border: 1.5px solid color-mix(in srgb, var(--ink) 18%, transparent);
    color: var(--ink-soft);
  }
  .mail-part strong {
    color: var(--ink);
    margin-right: 4px;
  }
  .growth-notes {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .stage-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr));
    gap: 12px;
  }
  .stage-card {
    display: grid;
    gap: 10px;
    padding: 14px;
    border-radius: 18px;
    border: 2.5px solid var(--ink);
    background: linear-gradient(
      180deg,
      color-mix(in srgb, var(--act-tint, var(--paper-2)) 55%, #fff) 0%,
      var(--card) 58%
    );
    box-shadow: 0 4px 0 color-mix(in srgb, var(--ink) 85%, transparent);
  }
  .stage-card-head {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .stage-emblem {
    width: 48px;
    height: 48px;
    border-radius: 14px;
    border: 2px solid var(--ink);
    background: var(--card);
    display: grid;
    place-items: center;
    flex: none;
  }
  .stage-card-title {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 4px;
    min-width: 0;
  }
  .stage-card-title strong {
    font-size: 16px;
    line-height: 1.2;
  }
  .stage-note {
    margin: 0;
    font-size: 13.5px;
    line-height: 1.45;
    color: var(--ink-soft);
  }
  .stage-pill {
    padding: 2px 10px;
    border-radius: 99px;
    font-size: 12px;
    font-weight: 800;
    background: var(--card);
    border: 2px solid var(--ink);
  }
  .stage-transfer .stage-pill {
    background: #d6f2e2;
  }
  .stage-independent .stage-pill {
    background: #cfe9fb;
  }
  .stage-guided .stage-pill {
    background: #fff3c4;
  }
  .stage-ladder {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 6px;
    padding-top: 8px;
    border-top: 2px dashed color-mix(in srgb, var(--ink) 18%, transparent);
  }
  .ladder-step {
    display: flex;
    align-items: center;
    gap: 5px;
    font-size: 12px;
    font-weight: 700;
    color: var(--ink-soft);
    min-width: 0;
  }
  .ladder-dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    border: 2px solid color-mix(in srgb, var(--ink) 40%, transparent);
    background: var(--card);
    flex: none;
  }
  .ladder-step.reached {
    color: var(--ink);
  }
  .ladder-step.reached .ladder-dot {
    border-color: var(--ink);
    background: var(--good);
  }
  .nudge-ticket {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px 16px;
    padding: 12px 16px;
    border-radius: 18px;
    background: color-mix(in srgb, var(--act-tint, var(--sea)) 50%, var(--paper));
    border: 2.5px dashed var(--ink);
  }
  .nudge-left {
    display: flex;
    align-items: center;
    gap: 12px;
    min-width: 0;
    flex: 1 1 240px;
  }
  .nudge-emblem {
    width: 48px;
    height: 48px;
    border-radius: 14px;
    border: 2px solid var(--ink);
    background: var(--card);
    display: grid;
    place-items: center;
    flex: none;
  }
  .nudge-copy {
    display: flex;
    flex-direction: column;
    gap: 2px;
    font-size: 14px;
    min-width: 0;
  }
  .nudge-kicker {
    font-size: 12px;
    font-weight: 800;
    color: var(--ink-soft);
  }
  .nudge-copy span:last-child {
    color: var(--ink-soft);
  }
  .nudge-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .heat-scroll {
    overflow-x: auto;
    padding-bottom: 12px;
  }
  .heat-scroll :global(.kb) {
    min-width: 630px;
  }
  .stats .stat {
    border: 2px solid #2a28382b;
    border-radius: 16px;
    box-shadow: none;
  }
  .stat:not(:first-child) .stat-ico {
    background: none;
    border: 0;
    color: var(--ink-soft);
    width: 28px;
  }
  .stats .stat:first-child {
    background: #fff2cf;
  }
  .stats .stat small {
    font-weight: 500;
    text-wrap: balance;
  }
  .early {
    grid-template-columns: minmax(0, 1fr);
  }
  @media (min-width: 960px) {
    .early .fingers {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px 32px;
    }
    .early section:first-child {
      flex-direction: row;
      align-items: center;
      flex-wrap: wrap;
      gap: 16px;
    }
  }
</style>
