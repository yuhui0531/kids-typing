<!-- 游戏大厅：各种"雨"，学到对应单元就解锁；顶部推荐一局，下面是全部游戏和解锁进度。
     数字键 1–6 直接开始，Esc 回地图。by AI.Coding -->
<script lang="ts">
  import PageHeader from '../components/PageHeader.svelte';
  import GameEmblem, { gameLookOf } from '../components/GameEmblem.svelte';
  import Icon from '../components/Icon.svelte';
  import MedalRow from '../components/MedalRow.svelte';
  import { GAMES, MEDALS } from '../../content/games';
  import { LESSONS } from '../../content/lessons';
  import { isCleared, requiredProgress } from '../../engine/progress';
  import { canUseShortcut } from '../../input/keyboard';
  import { unlockAudio } from '../../audio/sound';
  import { prefersReducedMotion } from 'svelte/motion';
  import { app } from '../state.svelte';

  const open = (id: string) => isCleared(app.progress[id]);
  /** 推荐横幅里飘落的装饰字，只做氛围，不参与玩法。 */
  const SAMPLE: Record<string, readonly string[]> = {
    letters: ['F', 'J', 'A', 'K', 'D', 'L'],
    words: ['sea', 'sun', 'fish', 'sky', 'map', 'red'],
    caps: ['Aa', 'Bb', 'Sea', 'Cc', 'Sun', 'Dd'],
    math: ['3+4', '7', '2+5', '9', '6-1', '5'],
    pinyin: ['ma', 'yu', 'hai', 'xin', 'da', 'zi'],
    english: ['cat', 'egg', 'milk', 'cup', 'dog', 'pen'],
  };

  const animated = $derived(
    app.profile?.settings.animations !== false && !prefersReducedMotion.current,
  );
  /** 与地图共用先修规则，跳过选做的小考。 */
  const unlockInfo = (id: string) => {
    const lesson = LESSONS.find((l) => l.id === id);
    const { total, left } = requiredProgress(id, LESSONS, app.progress);
    return {
      name: lesson ? `${lesson.id}「${lesson.title}」` : id,
      done: total - left,
      total,
    };
  };
  const unlocked = $derived(GAMES.filter((g) => open(g.unlockAfter)));
  /** 推荐：最近解锁且还没拿金牌的那个；都拿过金牌就推荐第一个。 */
  const featured = $derived(
    unlocked.findLast((g) => (app.profile?.games?.[g.id]?.level ?? 0) < 10) ?? unlocked[0],
  );
  const medalCount = $derived(
    GAMES.reduce(
      (n, g) =>
        n + MEDALS.filter((m) => (app.profile?.games?.[g.id]?.level ?? 0) >= m.level).length,
      0,
    ),
  );

  function play(i: number) {
    const g = GAMES[i];
    if (!g || !open(g.unlockAfter)) return;
    unlockAudio();
    app.route = { name: 'rain', mode: g.id };
  }

  /** 数字直达仅响应普通按键，输入法和系统快捷键优先。 */
  function onkeydown(e: KeyboardEvent) {
    if (!canUseShortcut(e)) return;
    if (e.key === 'Escape') app.route = { name: 'map' };
    else if (/^[1-9]$/.test(e.key)) play(+e.key - 1);
  }
</script>

<svelte:window {onkeydown} />

<section class="screen on content-screen" id="games">
  <PageHeader
    title="雨滴游戏厅"
    subtitle="学会的键都能下成雨，一局 3 分钟"
    onBack={() => (app.route = { name: 'map' })}
  />

  {#if featured}
    {@const look = gameLookOf(featured.id)}
    {@const best = app.profile?.games?.[featured.id]}
    {@const index = GAMES.indexOf(featured)}
    <div class="pagecol feature cap" style:--g-tint={look.tint} style:--g-deep={look.deep}>
      <div class="sky" aria-hidden="true">
        <span class="cloud c1"></span>
        <span class="cloud c2"></span>
        {#each SAMPLE[featured.id] ?? SAMPLE.letters! as w, i (i)}
          <span class="fall" class:still={!animated} style:--i={i}>{w}</span>
        {/each}
      </div>
      <div class="feature-copy">
        <span class="kicker"><Icon name="sparkle" size={14} />今天玩这个</span>
        <h2 class="feature-title">{featured.title}</h2>
        <p class="feature-desc">{featured.desc}</p>
        <div class="feature-best">
          <MedalRow level={best?.level ?? 0} size={26} />
          <span>
            {best ? `最好 第 ${best.level} 关 · ${best.score} 分` : '还没有最佳成绩，开始一局吧！'}
          </span>
        </div>
        <button class="cap btn primary feature-go" onclick={() => play(index)}>
          <Icon name="play" size={20} />
          开始下雨
          <kbd class="shortcut">{index + 1}</kbd>
        </button>
      </div>
      <div class="feature-art">
        <GameEmblem id={featured.id} size={132} />
      </div>
    </div>
  {:else}
    {@const first = GAMES[0]!}
    {@const look = gameLookOf(first.id)}
    <div class="pagecol feature cap" style:--g-tint={look.tint} style:--g-deep={look.deep}>
      <div class="sky" aria-hidden="true">
        <span class="cloud c1"></span>
        <span class="cloud c2"></span>
      </div>
      <div class="feature-copy">
        <span class="kicker"><Icon name="lock" size={14} />快开张啦</span>
        <h2 class="feature-title">第一场雨快来了</h2>
        <p class="feature-desc">学完 {unlockInfo(first.unlockAfter).name}，{first.title}就开张。</p>
        <button
          class="cap btn primary feature-go"
          onclick={() => (app.route = { name: 'lesson', lessonId: first.unlockAfter })}
        >
          去上 {first.unlockAfter} →
        </button>
      </div>
      <div class="feature-art">
        <GameEmblem id={first.id} size={132} />
      </div>
    </div>
  {/if}

  <div class="pagecol list-head">
    <h2 class="list-title">全部游戏</h2>
    <span class="pill">已解锁 {unlocked.length} / {GAMES.length}</span>
    <span class="pill warn">奖牌 {medalCount} / {GAMES.length * MEDALS.length}</span>
    <span class="muted hint">到第 3 / 6 / 10 关拿铜、银、金牌</span>
  </div>

  <div class="pagecol ggrid">
    {#each GAMES as g, i (g.id)}
      {@const ok = open(g.unlockAfter)}
      {@const best = app.profile?.games?.[g.id]}
      {@const look = gameLookOf(g.id)}
      {@const info = unlockInfo(g.unlockAfter)}
      <button
        class="cap gcard"
        class:lock={!ok}
        disabled={!ok}
        style:--g-tint={look.tint}
        style:--g-deep={look.deep}
        onclick={() => play(i)}
      >
        <div class="gstage">
          <span class="drops" aria-hidden="true"></span>
          <span class="emblem"><GameEmblem id={g.id} size={72} /></span>
          {#if ok}
            <kbd class="shortcut gkey" aria-label="快捷键 {i + 1}">{i + 1}</kbd>
          {:else}
            <span class="lockchip"><Icon name="lock" size={14} />未解锁</span>
          {/if}
        </div>
        <div class="gbody">
          <div class="gtitle">{g.title}</div>
          {#if ok}
            <div class="gdesc">{g.desc}</div>
            <div class="gfoot">
              <MedalRow level={best?.level ?? 0} size={22} />
              <span class="pill gscore">
                {best ? `第 ${best.level} 关 · ${best.score} 分` : '暂无最佳成绩'}
              </span>
            </div>
          {:else}
            <div class="gdesc">学完 {info.name} 就能玩</div>
            <div class="gfoot unlock-bar">
              <span class="bar" role="img" aria-label="解锁进度 {info.done}/{info.total}">
                <i style:width="{(info.done / info.total) * 100}%"></i>
              </span>
              <span class="left">还差 {info.total - info.done} 课</span>
            </div>
          {/if}
        </div>
      </button>
    {/each}
  </div>
</section>

<style>
  /* —— 推荐横幅 —— */
  .feature,
  .list-head,
  .ggrid {
    flex: none;
  }
  .feature {
    position: relative;
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: 24px;
    min-height: 260px;
    padding: 30px 56px 30px 36px;
    overflow: hidden;
    background:
      radial-gradient(90% 120% at 85% 50%, #fffdf6 0 18%, transparent 55%),
      linear-gradient(160deg, var(--g-tint), color-mix(in srgb, var(--g-tint) 55%, var(--sea)));
  }
  .sky {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }
  .cloud {
    position: absolute;
    width: 120px;
    height: 40px;
    border: var(--bw) solid var(--ink);
    border-radius: 40px;
    background: #fff;
    opacity: 0.9;
  }
  .cloud::before {
    content: '';
    position: absolute;
    left: 22px;
    bottom: 14px;
    width: 56px;
    height: 46px;
    border: var(--bw) solid var(--ink);
    border-bottom: none;
    border-radius: 50% 50% 0 0;
    background: #fff;
  }
  .c1 {
    top: 26px;
    right: 30%;
  }
  .c2 {
    top: 56px;
    right: 4%;
    transform: scale(0.7);
  }
  .fall {
    position: absolute;
    top: -60px;
    left: calc(38% + var(--i) * 9%);
    display: grid;
    place-items: center;
    min-width: 46px;
    height: 46px;
    padding: 0 10px;
    border: var(--bw) solid var(--ink);
    border-radius: 24px;
    background: var(--card);
    box-shadow: 0 4px 0 var(--ink);
    font: 700 20px var(--f-type);
    opacity: 0.88;
    animation: fall calc(5s + var(--i) * 0.7s) linear calc(var(--i) * -1.3s) infinite;
  }
  .fall.still {
    animation: none;
    top: calc(40px + var(--i) * 28px);
  }
  @keyframes fall {
    to {
      transform: translateY(380px);
    }
  }
  .feature-copy {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 10px;
  }
  .kicker {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 4px 12px;
    border: 2px solid var(--ink);
    border-radius: 99px;
    background: var(--card);
    font-size: 14px;
    font-weight: 800;
  }
  .feature-title {
    margin: 0;
    font: 400 clamp(40px, 4.6vw, 56px) / 1.1 var(--f-head);
    letter-spacing: 2px;
  }
  .feature-desc {
    margin: 0;
    font-size: 18px;
    font-weight: 700;
  }
  .feature-best {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
    padding: 6px 14px 6px 8px;
    border-radius: 99px;
    background: color-mix(in srgb, var(--card) 78%, transparent);
    font-size: 15px;
    font-weight: 700;
    color: var(--ink-soft);
  }
  .feature-go {
    margin-top: 6px;
    min-height: 56px;
    padding-inline: 26px;
    font-size: 22px;
  }
  .feature-art {
    position: relative;
    display: grid;
    place-items: center;
    width: 200px;
    height: 200px;
    border: var(--bw) solid var(--ink);
    border-radius: 50%;
    background: var(--card);
    box-shadow: 0 6px 0 var(--ink);
  }

  /* —— 列表 —— */
  .list-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
    margin-bottom: -6px;
  }
  .list-title {
    margin: 0 6px 0 0;
    font: 400 26px var(--f-head);
  }
  .hint {
    margin-left: auto;
    font-size: 14px;
  }
  .ggrid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 20px;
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
    transition:
      transform 0.15s,
      box-shadow 0.15s;
  }
  .gcard:not(.lock):hover {
    transform: translateY(-3px);
    box-shadow: 0 9px 0 var(--ink);
  }
  .gcard.lock {
    cursor: default;
    background: var(--paper);
  }
  .gstage {
    position: relative;
    display: grid;
    place-items: center;
    height: 124px;
    background: linear-gradient(
      170deg,
      var(--g-tint),
      color-mix(in srgb, var(--g-tint) 60%, white)
    );
    border-bottom: var(--bw) solid var(--ink);
    overflow: hidden;
  }
  .drops {
    position: absolute;
    inset: 0;
    background:
      radial-gradient(circle at 12% 30%, var(--g-deep) 0 4px, transparent 5px),
      radial-gradient(circle at 26% 70%, var(--g-deep) 0 3px, transparent 4px),
      radial-gradient(circle at 78% 24%, var(--g-deep) 0 3px, transparent 4px),
      radial-gradient(circle at 88% 66%, var(--g-deep) 0 4px, transparent 5px),
      radial-gradient(circle at 66% 86%, var(--g-deep) 0 2.5px, transparent 3.5px);
    opacity: 0.35;
  }
  .emblem {
    position: relative;
    display: grid;
    place-items: center;
    width: 96px;
    height: 96px;
    border: var(--bw) solid var(--ink);
    border-radius: 50%;
    background: var(--card);
  }
  .gcard.lock .gstage {
    background: repeating-linear-gradient(-45deg, #efe9dc 0 12px, #f5f0e5 12px 24px);
  }
  .gcard.lock .drops {
    display: none;
  }
  .gcard.lock .emblem {
    filter: grayscale(1);
    opacity: 0.55;
  }
  .gkey {
    position: absolute;
    top: 10px;
    right: 12px;
    font-family: var(--f-num);
    font-weight: 800;
  }
  .lockchip {
    position: absolute;
    top: 10px;
    right: 12px;
    display: inline-flex;
    align-items: center;
    gap: 3px;
    padding: 2px 9px;
    border: 2px solid var(--ink);
    border-radius: 99px;
    background: var(--card);
    font-size: 12px;
    font-weight: 800;
    color: var(--ink);
  }
  .gbody {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 14px 18px 16px;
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
  .gscore {
    font-size: 13px;
  }
  .unlock-bar {
    flex-wrap: nowrap;
  }
  .bar {
    flex: 1;
    height: 12px;
    border: 2px solid var(--ink);
    border-radius: 99px;
    background: var(--card);
    overflow: hidden;
  }
  .bar i {
    display: block;
    height: 100%;
    min-width: 4px;
    background: var(--g-deep);
  }
  .left {
    font-size: 13px;
    font-weight: 800;
    color: var(--ink-soft);
    white-space: nowrap;
  }
  @media (max-width: 960px) {
    .ggrid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .hint {
      margin-left: 0;
      width: 100%;
    }
  }
  @media (max-width: 640px) {
    .feature {
      grid-template-columns: 1fr;
      padding: 22px 20px;
    }
    .feature-art,
    .c1 {
      display: none;
    }
    .c2 {
      top: 14px;
      right: -10px;
    }
    .fall {
      left: calc(6% + var(--i) * 16%);
      opacity: 0.22;
    }
    .feature-go {
      align-self: stretch;
      justify-content: center;
    }
    .ggrid {
      grid-template-columns: 1fr;
    }
    .gstage {
      height: 104px;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .fall {
      animation: none;
    }
  }
</style>
