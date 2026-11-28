<!-- 我的进步：上面 4 个大数字；下面左边键盘热力图 + 弱键提示，右边本周每天练习时长 + 今天的目标。Esc 回地图 -->
<script lang="ts">
  import { keyFor } from '../../engine/fingers';
  import { GOAL_MINUTES, today, weekMinutes } from '../../engine/goal';
  import { isCleared } from '../../engine/progress';
  import { LESSONS } from '../../content/lessons';
  import { app, isMac } from '../state.svelte';
  import Keyboard from '../components/Keyboard.svelte';
  import Icon from '../components/Icon.svelte';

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
  const week = $derived(weekMinutes(app.sessions, Date.now()));
  const todayIdx = (new Date().getDay() + 6) % 7;
  const maxMin = $derived(Math.max(15, ...week));
  const lessonSessions = $derived(app.sessions.filter((s) => s.kind === 'lesson' && s.complete));
  const avgAcc = $derived(
    lessonSessions.length
      ? lessonSessions.reduce((a, s) => a + s.accuracy, 0) / lessonSessions.length
      : null,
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
  const todayGoal = $derived(today(app.sessions, Date.now()));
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

  <div class="pagecol stack">
    <div class="stats">
      <div class="cap stat">
        <span class="si">⭐</span>
        <b>{stars}</b>
        <small>拿到的星星</small>
      </div>
      <div class="cap stat">
        <span class="si">🏝️</span>
        <b>{cleared}<i> / {real.length}</i></b>
        <small>节课通关</small>
      </div>
      <div class="cap stat">
        <span class="si">🎯</span>
        <b>{avgAcc === null ? '—' : `${Math.round(avgAcc * 100)}%`}</b>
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
  </div>
</section>
