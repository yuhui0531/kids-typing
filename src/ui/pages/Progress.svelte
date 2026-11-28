<!-- 我的进步：热力图（复用键盘）+ 弱键提示 + 本周每天练习时长 -->
<script lang="ts">
  import { keyFor } from '../../engine/fingers';
  import { weekMinutes } from '../../engine/goal';
  import { isCleared } from '../../engine/progress';
  import { LESSONS } from '../../content/lessons';
  import { app, isMac } from '../state.svelte';
  import Keyboard from '../components/Keyboard.svelte';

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
  const cleared = $derived(
    LESSONS.filter((l) => l.kind !== 'guide' && isCleared(app.progress[l.id])).length,
  );
</script>

<svelte:window
  onkeydown={(e) => {
    if (e.key === 'Escape') app.route = { name: 'map' };
  }}
/>

<section class="screen on" id="progress">
  <div class="top">
    <button class="cap btn small" onclick={() => (app.route = { name: 'map' })}>← 地图</button>
    <div class="h2">{app.profile?.name ? `${app.profile.name}的进步` : '我的进步'}</div>
  </div>
  <div class="pgrid">
    <div class="cap panel">
      <div style="display:flex;justify-content:space-between;align-items:center">
        <b style="font-size:20px">哪些键还要多练？</b>
        <div class="heatlegend">很熟<span></span>要加油</div>
      </div>
      <Keyboard platform={isMac ? 'mac' : 'win'} {heat} />
      <div class="chips">
        {#each chips as c (c.key + c.text)}
          <div class="cap chip" style:background={c.bg}>
            <b>{c.key === ' ' ? '空格' : c.key.toUpperCase()}</b>{c.text}
          </div>
        {:else}
          <div class="muted">多练几节课，这里就会告诉你哪些键要加油</div>
        {/each}
      </div>
    </div>
    <div class="cap panel">
      <b style="font-size:20px">这周每天练了多久</b>
      <div class="bars">
        {#each week as m, i (i)}
          <div class:today={i === todayIdx}>
            <span>{m >= 1 ? `${Math.round(m)}分` : ''}</span>
            <i style:height="{(m / maxMin) * 100}%"></i>{i === todayIdx ? '今天' : DAYS[i]}
          </div>
        {/each}
      </div>
      <div class="tiles" style="justify-content:center">
        <div class="cap tile">
          <div class="v">{avgAcc === null ? '—' : `${Math.round(avgAcc * 100)}%`}</div>
          <div class="l">平均准确率</div>
        </div>
        <div class="cap tile">
          <div class="v">{cleared}</div>
          <div class="l">节课通关</div>
        </div>
      </div>
    </div>
  </div>
</section>
