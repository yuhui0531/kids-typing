<!-- 游戏大厅：各种"雨"，学到对应单元就解锁；显示最好成绩和奖牌。数字键 1–6 直接开始，Esc 回地图 -->
<script lang="ts">
  import PageHeader from '../components/PageHeader.svelte';
  import GameEmblem, { gameLookOf } from '../components/GameEmblem.svelte';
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
  const MEDAL_FILL: Record<number, string> = {
    3: '#d98a5b',
    6: '#d7e0ea',
    10: '#ffbe2e',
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

<section class="screen on content-screen" id="games">
  <PageHeader
    title="雨滴游戏厅"
    subtitle="按数字键 1–6 可直接开玩，一局 3 分钟"
    onBack={() => (app.route = { name: 'map' })}
  />
  <div class="pagecol ggrid">
    {#each GAMES as g, i (g.id)}
      {@const ok = open(g.unlockAfter)}
      {@const best = app.profile?.games?.[g.id]}
      {@const look = gameLookOf(g.id)}
      <button
        class="cap gcard"
        class:lock={!ok}
        disabled={!ok}
        style:--g-tint={look.tint}
        style:--g-deep={look.deep}
        onclick={() => play(i)}
      >
        <div class="gstage">
          <GameEmblem id={g.id} locked={!ok} size={64} />
          {#if ok}
            <kbd class="shortcut gkey" aria-label="快捷键 {i + 1}">{i + 1}</kbd>
          {/if}
        </div>
        <div class="gbody">
          <div class="gtitle">{g.title}</div>
          {#if ok}
            <div class="gdesc">{g.desc}</div>
            <div class="gfoot">
              <div class="medals">
                {#each MEDALS as m (m.level)}
                  <span class:got={(best?.level ?? 0) >= m.level} title="到第 {m.level} 关">
                    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                      <path
                        d="M8.5 3h7l-1.5 6h-4L8.5 3z"
                        fill={m.level === 10 ? '#3a9bef' : '#ff7b6b'}
                        stroke="#2a2838"
                        stroke-width="2"
                        stroke-linejoin="round"
                      />
                      <circle
                        cx="12"
                        cy="15"
                        r="6.5"
                        fill={MEDAL_FILL[m.level] ?? '#ffbe2e'}
                        stroke="#2a2838"
                        stroke-width="2"
                      />
                    </svg>
                  </span>
                {/each}
              </div>
              <span class="pill gscore">
                {best ? `最好 第 ${best.level} 关 · ${best.score} 分` : '还没玩过'}
              </span>
            </div>
          {:else}
            <div class="gdesc">学完 {lessonName(g.unlockAfter)} 就能玩</div>
            <div class="gfoot">
              <span class="pill">暂未解锁</span>
            </div>
          {/if}
        </div>
      </button>
    {/each}
  </div>
</section>

<style>
  .ggrid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 20px;
    margin-block: auto;
    padding-bottom: 12px;
  }
  .gcard {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    padding: 0;
    overflow: hidden;
    background: var(--card);
    text-align: left;
  }
  .gcard.lock {
    background: var(--paper);
    color: var(--ink-soft);
    border-color: var(--ink-soft);
    box-shadow: 0 4px 0 var(--ink-soft);
    cursor: default;
  }
  .gstage {
    position: relative;
    display: grid;
    place-items: center;
    height: 112px;
    background: var(--g-tint);
    border-bottom: var(--bw) solid var(--ink);
  }
  .gcard.lock .gstage {
    background: #ece6d8;
    border-bottom-color: var(--ink-soft);
  }
  .gkey {
    position: absolute;
    top: 10px;
    right: 12px;
    font-family: var(--f-num);
    font-weight: 800;
  }
  .gbody {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 16px 18px 18px;
  }
  .gtitle {
    font-family: var(--f-head);
    font-size: 26px;
    line-height: 1.2;
  }
  .gdesc {
    font-size: 15px;
    line-height: 1.45;
    color: var(--ink-soft);
  }
  .gfoot {
    margin-top: auto;
    padding-top: 8px;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .medals {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: 0;
  }
  .medals span {
    display: inline-flex;
    opacity: 0.25;
    filter: grayscale(1);
  }
  .medals span.got {
    opacity: 1;
    filter: none;
  }
  .gscore {
    font-size: 13px;
  }
  @media (max-width: 960px) {
    .ggrid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
  @media (max-width: 560px) {
    .ggrid {
      grid-template-columns: 1fr;
    }
    .gstage {
      height: 96px;
    }
  }
</style>
