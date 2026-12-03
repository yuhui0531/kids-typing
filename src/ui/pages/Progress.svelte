<!-- 我的进步：上面 6 个大数字；然后 键盘热力图 | 本周练习；速度和准确率 | 十根手指；小岛进度 | 练习日历和时间分配。Esc 回地图 -->
<script lang="ts">
  import { keyFor } from '../../engine/fingers';
  import { GOAL_MINUTES, today, weekMinutes } from '../../engine/goal';
  import { isCleared } from '../../engine/progress';
  import { ISLES, LESSONS } from '../../content/lessons';
  import { ISLE_ICONS } from '../../content/badges';
  import { avgAccuracy, calendar, fingerStats, minutesByKind, streak } from '../../engine/stats';
  import { app, isMac } from '../state.svelte';
  import type { SessionRec } from '../../store/db';
  import Keyboard from '../components/Keyboard.svelte';
  import Icon from '../components/Icon.svelte';

  let history = $state.raw<SessionRec[]>([]);
  let historyState = $state<'loading' | 'ready' | 'error'>('loading');
  let retry = $state(0);

  $effect(() => {
    const id = app.profile?.id;
    // 云同步或别的窗口更新近期记录时，也刷新全历史。
    void app.sessions;
    void retry;
    if (!id || !app.repo) return;
    let current = true;
    historyState = 'loading';
    app.repo
      .listSessions(id)
      .then((rows) => {
        if (current) {
          history = rows;
          historyState = 'ready';
        }
      })
      .catch(() => {
        if (current) historyState = 'error';
      });
    return () => {
      current = false;
    };
  });

  const DAYS = ['一', '二', '三', '四', '五', '六', '日'];
  const stats = $derived(Object.entries(app.keyStats).filter(([k]) => k !== ' '));
  // 错误率 30% 以上算最红
  const heat = $derived(
    Object.fromEntries(stats.map(([k, s]) => [keyFor(k)?.code ?? k, Math.min(1, s.emaErr / 0.3)])),
  );
  const chips = $derived.by(() => {
    const out: { key: string; text: string; bg: string }[] = [];
    const byErr = [...stats].sort((a, b) => b[1].emaErr - a[1].emaErr);
    const worst = byErr[0];
    if (worst && worst[1].emaErr > 0.05) {
      const conf = Object.entries(worst[1].confusions).sort((a, b) => b[1] - a[1])[0];
      out.push({
        key: worst[0],
        text: conf ? `常按成 ${conf[0] === ' ' ? '空格' : conf[0].toUpperCase()}` : '还要多练',
        bg: '#FFD9D2',
      });
    }
    const slow = [...stats]
      .filter(([, s]) => s.emaMs > 0)
      .sort((a, b) => b[1].emaMs - a[1].emaMs)[0];
    if (slow && slow[1].emaMs > 900 && slow[0] !== worst?.[0])
      out.push({ key: slow[0], text: '有点慢', bg: '#FFE9B8' });
    const best = byErr.filter(([, s]) => s.n >= 20).at(-1);
    if (best) out.push({ key: best[0], text: '最熟练 👍', bg: '#D6F2E2' });
    return out;
  });
  // 页面一直开着跨过 0 点时，"今天"和各个时间窗口跟着更新
  let now = $state(Date.now());
  $effect(() => {
    const t = setInterval(() => (now = Date.now()), 60000);
    return () => clearInterval(t);
  });
  const week = $derived(weekMinutes(history, now));
  const todayIdx = $derived((new Date(now).getDay() + 6) % 7);
  const maxMin = $derived(Math.max(15, ...week));
  const guides = new Set(LESSONS.filter((l) => l.kind === 'guide').map((l) => l.id));
  /** 完成的课，不算 U0 引导课 */
  const lessonSessions = $derived(
    history.filter((s) => s.kind === 'lesson' && s.complete && !guides.has(s.refId)),
  );
  const D14 = 14 * 86400000;
  const avgAcc = $derived(avgAccuracy(lessonSessions, now - D14, now + 1));
  const prevAcc = $derived(avgAccuracy(lessonSessions, now - 2 * D14, now - D14));
  const accDelta = $derived(
    avgAcc !== null && prevAcc !== null ? Math.round((avgAcc - prevAcc) * 100) : null,
  );
  const real = LESSONS.filter((l) => l.kind !== 'guide');
  const cleared = $derived(real.filter((l) => isCleared(app.progress[l.id])).length);
  const stars = $derived(real.reduce((n, l) => n + (app.progress[l.id]?.stars ?? 0), 0));
  /** 最快速度：只看键盘课（中文课的速度单位不一样） */
  const bestWpm = $derived(
    Math.max(0, ...real.filter((l) => !l.ime).map((l) => app.progress[l.id]?.bestWpm ?? 0)),
  );
  const weekTotal = $derived(Math.round(week.reduce((a, m) => a + m, 0)));
  const weekDays = $derived(week.filter((m) => m >= 1).length);
  const todayGoal = $derived(today(history, now));
  const kinds = $derived(minutesByKind(history));
  const totalMin = $derived(Math.round(kinds.lesson + kinds.drill + kinds.game));
  const fmtMin = (m: number) =>
    m >= 60 ? `${Math.floor(m / 60)}<i> 小时 </i>${m % 60}<i> 分</i>` : `${m}<i> 分钟</i>`;
  const days = $derived(streak(history, now));
  const cal = $derived(calendar(history, now));
  const calLevel = (m: number | null) =>
    m === null ? 'future' : m <= 0 ? '' : m < 5 ? 'l1' : m < 10 ? 'l2' : m < 20 ? 'l3' : 'l4';
  const fingers = $derived(fingerStats(app.keyStats));
  const ranked = $derived(
    fingers.filter((f) => f.n >= 20).sort((a, b) => b.accuracy! - a.accuracy!),
  );
  const isles = $derived(
    ISLES.map((isle, u) => {
      const ls = real.filter((l) => l.unit === u);
      return {
        ...isle,
        icon: ISLE_ICONS[u] ?? '🏝️',
        total: ls.length,
        cleared: ls.filter((l) => isCleared(app.progress[l.id])).length,
        stars: ls.reduce((n, l) => n + (app.progress[l.id]?.stars ?? 0), 0),
      };
    }).filter((i) => i.total),
  );
  /** 速度变化：最近 20 节完成的键盘课（中文课的速度单位不一样，不放一起） */
  const imeIds = new Set(LESSONS.filter((l) => l.ime).map((l) => l.id));
  const trend = $derived(
    lessonSessions
      .filter((s) => s.wpm > 0 && !imeIds.has(s.refId))
      .sort((a, b) => a.startedAt - b.startedAt)
      .slice(-20),
  );
  const trendPts = $derived.by(() => {
    const top = Math.max(10, ...trend.map((s) => s.wpm)) * 1.2;
    const n = trend.length;
    return trend.map((s, i) => ({
      x: n > 1 ? 3 + (i * 94) / (n - 1) : 50,
      y: 92 - (s.wpm / top) * 84,
      acc: s.accuracy,
      wpm: Math.round(s.wpm),
      title: `${s.refId} · ${Math.round(s.wpm)} 词/分钟 · 准确率 ${Math.round(s.accuracy * 100)}%`,
    }));
  });
</script>

<svelte:window
  onkeydown={(e) => {
    if (e.key === 'Escape') app.route = { name: 'map' };
  }}
/>

<section class="screen on" id="progress">
  <header class="ptop pagecol">
    <button class="cap btn small" onclick={() => (app.route = { name: 'map' })}>
      <Icon name="back" size={18} /> 地图
    </button>
    <div class="h2">{app.profile?.name ? `${app.profile.name}的进步` : '我的进步'}</div>
    <span class="muted">看看自己变厉害了多少</span>
  </header>

  {#if historyState === 'loading'}
    <p role="status">正在读取练习记录…</p>
  {:else if historyState === 'error'}
    <p role="alert">
      练习记录暂时读不出来。<button class="cap btn small" onclick={() => retry++}>重试</button>
    </p>
  {/if}
  <div class="pagecol stack" style:display={historyState === 'ready' ? undefined : 'none'}>
    <div class="stats">
      <div class="cap stat">
        <span class="si">⭐</span>
        <b>{stars}<i> / {real.length * 3}</i></b>
        <small>拿到的星星</small>
      </div>
      <div class="cap stat">
        <span class="si">🏝️</span>
        <b>{cleared}<i> / {real.length}</i></b>
        <small>节课通关</small>
      </div>
      <div class="cap stat">
        <span class="si">⏱️</span>
        <!-- eslint-disable-next-line svelte/no-at-html-tags -- 只有数字和固定的单位 -->
        <b>{@html fmtMin(totalMin)}</b>
        <small>一共练了多久</small>
      </div>
      <div class="cap stat">
        <span class="si">🔥</span>
        <b>{days}<i> 天</i></b>
        <small>{days ? '连续练习，别断哦' : '今天练一练就开始连续'}</small>
      </div>
      <div class="cap stat">
        <span class="si">🎯</span>
        <b>
          {avgAcc === null ? '—' : `${Math.round(avgAcc * 100)}%`}{#if accDelta}<i
              class={accDelta > 0 ? 'up' : 'down'}
            >
              {accDelta > 0 ? ' ↑' : ' ↓'}{Math.abs(accDelta)}
            </i>{/if}
        </b>
        <small>最近两周准确率</small>
      </div>
      <div class="cap stat">
        <span class="si">⚡</span>
        <b>{bestWpm ? Math.round(bestWpm) : '—'}</b>
        <small>最快速度（词/分钟）</small>
      </div>
    </div>

    <div class="two">
      <section class="cap pcard2">
        <header>
          <span class="pbadge c-sea"><Icon name="keyboard" /></span>
          <div class="ttl">哪些键还要多练？</div>
          <div class="heatlegend">很熟<span></span>要加油</div>
        </header>
        <Keyboard platform={isMac ? 'mac' : 'win'} {heat} />
        <div class="chips">
          {#each chips as c (c.key + c.text)}
            <div class="cap chip" style:background={c.bg}>
              <b>{c.key === ' ' ? '空格' : c.key.toUpperCase()}</b>{c.text}
            </div>
          {:else}
            <div class="ptip">多练几节课，这里就会告诉你哪些键要加油</div>
          {/each}
        </div>
      </section>

      <section class="cap pcard2">
        <header>
          <span class="pbadge c-sun"><Icon name="chart" /></span>
          <div class="ttl">这周练了多久</div>
          <span class="pill" class:ok={weekDays >= 5}>练了 {weekDays} 天</span>
        </header>
        <div class="bars">
          {#each week as m, i (i)}
            <div class:today={i === todayIdx}>
              <span>{m >= 1 ? `${Math.round(m)}分` : ''}</span>
              <i style:height="{(m / maxMin) * 100}%"></i>{i === todayIdx ? '今天' : DAYS[i]}
            </div>
          {/each}
        </div>
        <div class="weeksum">
          <div>
            <b>{weekTotal}</b>
            <small>本周一共练了几分钟</small>
          </div>
          <div class:met={todayGoal.met}>
            {#if todayGoal.met}
              <b>✓</b>
              <small>今天的目标完成啦</small>
            {:else}
              <b>{Math.max(1, Math.ceil(GOAL_MINUTES - todayGoal.minutes))}</b>
              <small>今天还差几分钟</small>
            {/if}
          </div>
        </div>
      </section>
    </div>

    <div class="two">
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
              <i style:left="{p.x}%" style:top="{p.y}%" title={p.title}></i>
            {/each}
            {#each [trendPts[0]!, trendPts.at(-1)!] as p, i (i)}
              <span style:left="{p.x}%" style:top="{p.y}%">{p.wpm}</span>
            {/each}
          </div>
          <div class="legend">
            <span><i class="lspeed"></i>速度（词/分钟）</span>
            <span><i class="lacc"></i>准确率</span>
            <span class="muted">最近 {trendPts.length} 节课，鼠标放到点上看详情</span>
          </div>
        {:else}
          <div class="ptip">再上几节课，这里会画出你的速度一节比一节快</div>
        {/if}
      </section>

      <section class="cap pcard2">
        <header>
          <span class="pbadge c-sea">🖐️</span>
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
              <span class="fms muted">
                {f.ms === null ? '' : `${(f.ms / 1000).toFixed(1)} 秒`}
              </span>
            </div>
          {/each}
        </div>
        <small class="muted">准确率和每个键的平均反应时间，按最近的练习算</small>
      </section>
    </div>

    <div class="two">
      <section class="cap pcard2">
        <header>
          <span class="pbadge c-sun">🏝️</span>
          <div class="ttl">每座小岛的星星</div>
          <span class="pill">
            {isles.filter((i) => i.cleared === i.total).length} / {isles.length} 座岛全通关
          </span>
        </header>
        <div class="islelist">
          {#each isles as isle (isle.name)}
            <div class:done={isle.cleared === isle.total} class:none={!isle.cleared}>
              <span class="iicon">{isle.icon}</span>
              <span class="iname">{isle.name}</span>
              <span class="ibar">
                <b style:width="{(isle.stars / (isle.total * 3)) * 100}%"></b>
              </span>
              <span class="istar">★ {isle.stars}<i>/{isle.total * 3}</i></span>
            </div>
          {/each}
        </div>
      </section>

      <section class="cap pcard2">
        <header>
          <span class="pbadge c-green"><Icon name="chart" /></span>
          <div class="ttl">练习日历</div>
          <span class="pill" class:ok={days >= 3}>🔥 连续 {days} 天</span>
        </header>
        <div class="cal">
          {#each DAYS as d (d)}<em>{d}</em>{/each}
          {#each cal as c (c.day)}
            <i
              class={calLevel(c.minutes)}
              class:today={c.today}
              title={c.minutes === null
                ? ''
                : `${new Date(c.day).getMonth() + 1}月${new Date(c.day).getDate()}日 · ${Math.round(c.minutes)} 分钟`}
            ></i>
          {/each}
        </div>
        <div class="callegend muted">
          少<i></i><i class="l1"></i><i class="l2"></i><i class="l3"></i><i class="l4"></i>多
        </div>
        <div class="split">
          {#each [['上课', kinds.lesson, 'var(--index)'], ['加练', kinds.drill, 'var(--ring)'], ['游戏', kinds.game, 'var(--pinky)']] as const as [name, m, color] (name)}
            {#if m >= 0.5}<b
                style:flex={m}
                style:background={color}
                title="{name} {Math.round(m)} 分钟"
              ></b>{/if}
          {/each}
        </div>
        <div class="legend">
          <span><i style:background="var(--index)"></i>上课 {Math.round(kinds.lesson)} 分</span>
          <span><i style:background="var(--ring)"></i>加练 {Math.round(kinds.drill)} 分</span>
          <span><i style:background="var(--pinky)"></i>游戏 {Math.round(kinds.game)} 分</span>
        </div>
      </section>
    </div>
  </div>
</section>
