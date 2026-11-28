<!-- 游戏大厅：各种"雨"，学到对应单元就解锁；显示最好成绩和奖牌。数字键 1–6 直接开始，Esc 回地图 -->
<script lang="ts">
  import { GAMES, MEDALS } from '../../content/games';
  import { LESSONS } from '../../content/lessons';
  import { isCleared } from '../../engine/progress';
  import { unlockAudio } from '../../audio/sound';
  import { app } from '../state.svelte';

  const open = (id: string) => isCleared(app.progress[id]);
  const lessonName = (id: string) => {
    const l = LESSONS.find((x) => x.id === id);
    return l ? `${l.id}「${l.title}」` : id;
  };

  function play(i: number) {
    const g = GAMES[i];
    if (!g || !open(g.unlockAfter)) return;
    unlockAudio();
    app.route = { name: 'rain', mode: g.id };
  }

  function onkeydown(e: KeyboardEvent) {
    if (e.key === 'Escape') app.route = { name: 'map' };
    else if (/^[1-9]$/.test(e.key)) play(+e.key - 1);
  }
</script>

<svelte:window {onkeydown} />

<section class="screen on" id="games">
  <div class="top">
    <button class="cap btn small" onclick={() => (app.route = { name: 'map' })}>← 地图</button>
    <div class="h2">🎮 选一个游戏</div>
  </div>
  <div class="ggrid">
    {#each GAMES as g, i (g.id)}
      {@const ok = open(g.unlockAfter)}
      {@const best = app.profile?.games?.[g.id]}
      <button class="cap gcard" class:lock={!ok} disabled={!ok} onclick={() => play(i)}>
        <div class="gicon">{ok ? g.icon : '🔒'}</div>
        <div class="gtitle">{g.title} <small>{i + 1}</small></div>
        {#if ok}
          <div class="muted">{g.desc}</div>
          <div class="medals">
            {#each MEDALS as m (m.level)}
              <span class:got={(best?.level ?? 0) >= m.level} title="到第 {m.level} 关">
                {m.icon}
              </span>
            {/each}
          </div>
          <div class="muted">
            {best ? `最好：第 ${best.level} 关，${best.score} 分` : '还没玩过'}
          </div>
        {:else}
          <div class="muted">学完 {lessonName(g.unlockAfter)} 就能玩</div>
        {/if}
      </button>
    {/each}
  </div>
</section>
