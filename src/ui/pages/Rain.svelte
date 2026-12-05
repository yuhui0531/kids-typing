<!-- 各种"雨"（玩法见 content/games.ts）：掉下来的东西打对就消掉；多字的先打第一个字就锁定它。
     按错或漏掉都少一颗心，心没了结束；每局最长 3 分钟；连玩 2 局后提示去上课 -->
<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { prefersReducedMotion } from 'svelte/motion';
  import { attachKeyboard, focusControl, type KeyInput } from '../../input/keyboard';
  import { beep, unlockAudio } from '../../audio/sound';
  import { GAMES, MEDALS, RAIN_COMBO_BONUS, type RainItem } from '../../content/games';
  import type { Badge } from '../../content/badges';
  import NewBadges from '../components/NewBadges.svelte';
  import { app } from '../state.svelte';
  import Mascot from '../components/Mascot.svelte';
  import { rainPauseHint, rainRemainingMs } from '../rain-play';

  let { mode }: { mode: string } = $props();

  const game = GAMES.find((g) => g.id === mode) ?? GAMES[0]!;
  const learned = app.learnedKeys;
  const LIVES = 5;
  const best = app.profile?.games?.[game.id];
  const letterRain = game.id === 'letters';
  const reduced = $derived(
    app.profile?.settings.animations === false || prefersReducedMotion.current,
  );

  interface Drop {
    id: number;
    item: RainItem;
    x: number;
    y: number;
    /** 已经打对了几个字 */
    typed: number;
    pop?: boolean;
  }
  let drops = $state<Drop[]>([]);
  let lockId = $state<number>();
  let score = $state(0);
  let cleared = $state(0);
  let combo = $state(0);
  let maxCombo = $state(0);
  let comboReward = $state<{ at: number; bonus: number }>();
  let comboTimer: ReturnType<typeof setTimeout> | undefined;
  let missed = $state(0);
  let phase = $state<'ready' | 'run' | 'paused' | 'saving' | 'saveError' | 'over'>('ready');
  let exitAfterSave = false;
  let elapsed = $state(0);
  const remaining = $derived(rainRemainingMs(elapsed));
  let pauseHint = $state('');
  let cheer = $state(0);
  let banner = $state('');
  let record = $state(false);
  let badges = $state<Badge[]>([]);
  let field = $state<HTMLDivElement>();
  let screen: HTMLElement;
  let nextId = 0;
  let spawnIn = 0;
  let last = 0;
  let raf = 0;
  const startedAt = Date.now();
  const runId = crypto.randomUUID();

  const level = $derived(Math.floor(cleared / game.perLevel) + 1);
  const medal = $derived([...MEDALS].reverse().find((m) => level >= m.level));

  function say(t: string, ms = 1400) {
    banner = t;
    setTimeout(() => banner === t && (banner = ''), ms);
  }

  function lose() {
    missed++;
    combo = 0;
    beep('bad');
  }

  function frame(t: number) {
    if (phase !== 'run') return;
    const dt = last ? Math.min(100, t - last, rainRemainingMs(elapsed)) : 0;
    last = t;
    elapsed += dt;
    const h = field?.clientHeight ?? 500;
    spawnIn -= dt;
    if (spawnIn <= 0) {
      spawnIn = game.spawnEvery(level);
      const item = game.next(level, learned, Math.random);
      // 长的东西离两边远一点
      const pad = Math.min(30, 6 + item.show.length * 3);
      drops.push({
        id: nextId++,
        item,
        x: pad + Math.random() * (100 - 2 * pad),
        y: -70,
        typed: 0,
      });
    }
    const v = (game.speed(level) * dt) / 1000;
    for (const d of drops) if (!d.pop) d.y += v;
    const fallen = drops.filter((d) => !d.pop && d.y > h - 50);
    if (fallen.length) {
      fallen.forEach(lose);
      if (fallen.some((d) => d.id === lockId)) lockId = undefined;
      drops = drops.filter((d) => !fallen.includes(d));
    }
    if (missed >= LIVES || !rainRemainingMs(elapsed)) return void end();
    raf = requestAnimationFrame(frame);
  }

  async function start() {
    unlockAudio();
    pauseHint = '';
    phase = 'run';
    last = 0;
    raf = requestAnimationFrame(frame);
    await tick();
    screen.focus({ preventScroll: true });
  }

  async function end(exit = false) {
    if (phase === 'saving' || phase === 'over') return;
    exitAfterSave = exit;
    phase = 'saving';
    cancelAnimationFrame(raf);
    try {
      ({ record, badges } = await app.saveGame(
        game.id,
        startedAt,
        elapsed,
        score,
        level,
        runId,
        maxCombo,
      ));
      app.gamesInRow++;
      phase = 'over';
      if (exit) app.route = { name: 'games' };
    } catch {
      phase = 'saveError';
    }
  }

  function hit(d: Drop) {
    d.pop = true;
    lockId = undefined;
    const before = level;
    cleared++;
    score++;
    if (letterRain) {
      combo++;
      maxCombo = Math.max(maxCombo, combo);
      const bonus = RAIN_COMBO_BONUS[combo];
      if (bonus) {
        score += bonus;
        comboReward = { at: cleared, bonus };
        clearTimeout(comboTimer);
        comboTimer = setTimeout(() => (comboReward = undefined), 1000);
      }
    }
    beep('pop');
    if (level > before) {
      cheer++;
      const m = MEDALS.find((x) => x.level === level);
      say(m ? `第 ${level} 关！拿到 ${m.icon}` : `第 ${level} 关！`);
    }
    setTimeout(() => (drops = drops.filter((x) => x.id !== d.id)), 200);
  }

  function press(k: string) {
    const live = drops.filter((d) => !d.pop);
    const locked = live.find((d) => d.id === lockId);
    if (locked) {
      // 已锁定：只看这一个的下一个字
      if (locked.item.answer[locked.typed] !== k) return lose();
      locked.typed++;
      if (locked.typed === locked.item.answer.length) hit(locked);
      return;
    }
    // 没锁定：找第一个字对得上、离地面最近的
    const d = live.filter((x) => x.item.answer[0] === k).sort((a, b) => b.y - a.y)[0];
    if (!d) return lose();
    d.typed = 1;
    if (d.item.answer.length === 1) hit(d);
    else lockId = d.id;
  }

  function onInput(i: KeyInput) {
    if (phase === 'run') {
      const reason = rainPauseHint(i);
      if (reason !== undefined) {
        pauseHint = reason;
        phase = 'paused';
        cancelAnimationFrame(raf);
        return;
      }
    }
    if ((phase === 'ready' || phase === 'paused') && (i.type === 'ime' || i.type === 'caps'))
      pauseHint = rainPauseHint(i) ?? '';
    if (i.type !== 'key') return;
    if (phase === 'ready' || phase === 'paused') {
      if (i.key === ' ' || i.key === 'Enter') return start();
      if (i.key === 'Escape') {
        if (phase === 'ready') app.route = { name: 'games' };
        else void end(true);
      }
      return;
    }
    if (phase === 'over') {
      if (i.key === ' ') app.route = { name: 'rain', mode: game.id };
      else if (i.key === 'Enter') app.route = { name: 'lesson', lessonId: app.currentLesson.id };
      else if (i.key === 'Escape') app.route = { name: 'games' };
      return;
    }
    if (phase !== 'run') return;
    if (i.key.length !== 1 || i.key === ' ') return;
    press(game.id === 'letters' ? i.key.toLowerCase() : i.key);
    if (missed >= LIVES) void end();
  }

  onMount(() => {
    // 大小写雨要打大写，Caps Lock 开着也照常玩
    const detach = attachKeyboard(onInput, {
      capsMatters: game.id !== 'caps' && game.id !== 'letters',
    });
    return () => {
      detach();
      cancelAnimationFrame(raf);
      clearTimeout(comboTimer);
    };
  });
</script>

<section class="screen on" id="rain" inert={phase !== 'run'} bind:this={screen} tabindex="-1">
  <div class="pbar pagecol">
    <button class="cap btn small" onclick={() => end(true)}> ← 游戏 </button>
    <div class="title">{game.icon} {game.title}</div>
    <div class="spacer"></div>
    <div class="acc">第 {level} 关 {medal?.icon ?? ''}</div>
    <div class="acc rain-score">
      得分 {score}
      {#if combo > 0}
        <small class="rain-combo">连对 {combo}</small>
      {/if}
      {#if comboReward}
        {#key comboReward.at}
          <small class="combo-reward" class:flash={!reduced}>连击！ +{comboReward.bonus}</small>
        {/key}
      {/if}
    </div>
    <div class="acc">
      {'❤️'.repeat(Math.max(0, LIVES - missed))}{'🤍'.repeat(Math.min(LIVES, missed))}
    </div>
    <div class="acc timer">
      ⏱{Math.floor(remaining / 60000)}:{String(Math.floor((remaining % 60000) / 1000)).padStart(
        2,
        '0',
      )}
    </div>
  </div>
  <div class="field cap pagecol" bind:this={field}>
    {#each drops as d (d.id)}
      <div
        class="drop"
        class:pop={d.pop}
        class:long={d.item.show.length > 1}
        class:lock={d.id === lockId}
        style:left="{d.x}%"
        style:transform="translate(-50%, {d.y}px)"
      >
        {#if d.item.show === d.item.answer && d.typed > 0}
          <span>
            <span class="done">{d.item.show.slice(0, d.typed)}</span>{d.item.show.slice(d.typed)}
          </span>
        {:else}
          <span>{d.item.show}</span>
        {/if}
        {#if d.item.show !== d.item.answer && d.typed > 0}
          <small class="done">{d.item.answer.slice(0, d.typed)}</small>
        {:else if d.item.sub}
          <small>{d.item.sub}</small>
        {/if}
      </div>
    {/each}
    {#if banner}<div class="h1 levelup">{banner}</div>{/if}
  </div>
</section>

{#if phase === 'ready'}
  <div class="veil on">
    <button class="cap sheet" onclick={start} use:focusControl>
      <div class="h2">{game.icon} {game.title}</div>
      <div class="big">{game.desc}<br />按错或漏掉，都会少一颗心</div>
      {#if pauseHint}<div role="status">{pauseHint}</div>{/if}
      {#if best}<div class="muted">最好成绩：第 {best.level} 关，{best.score} 分</div>{/if}
      <div class="big">准备好了按 <span class="kbd" style="padding:2px 40px">空格</span></div>
    </button>
  </div>
{:else if phase === 'paused'}
  <div class="veil on">
    <button class="cap sheet" onclick={start} use:focusControl>
      <div class="h2">{pauseHint || '休息一下 ☕'}</div>
      <div class="big">点这里或按空格继续</div>
    </button>
  </div>
{:else if phase === 'saving' || phase === 'saveError'}
  <div class="veil on">
    <div class="cap sheet">
      {#if phase === 'saving'}
        <div class="h2" role="status">正在保存本局成绩…</div>
      {:else}
        <div class="h2" role="alert">本局成绩没有保存</div>
        <div class="big">第 {level} 关，得分 {score}</div>
        <div class="actions">
          <button class="cap btn primary" onclick={() => end(exitAfterSave)} use:focusControl>
            重新保存
          </button>
          <button class="cap btn" onclick={() => (app.route = { name: 'games' })}>
            返回游戏大厅
          </button>
        </div>
      {/if}
    </div>
  </div>
{:else if phase === 'over'}
  <div class="veil on">
    <div class="cap sheet score-sheet">
      <Mascot {cheer} size={100} />
      <h2 class="h2" tabindex="-1" use:focusControl>
        {record ? '🎉 新纪录！' : ''}到了第 {level} 关，得了 {score} 分
      </h2>
      {#if letterRain}<p>最高连击 {maxCombo}</p>{/if}
      <div class="medals big">
        {#each MEDALS as m (m.level)}
          <span class:got={level >= m.level}>{m.icon}</span>
        {/each}
      </div>
      <NewBadges {badges} />
      {#if app.gamesInRow >= 2}
        <div class="big">玩得真开心，去上一节课吧？</div>
      {/if}
      <div class="actions">
        <button class="cap btn" onclick={() => (app.route = { name: 'rain', mode: game.id })}>
          再玩一局 <kbd class="shortcut">空格</kbd>
        </button>
        <button class="cap btn" onclick={() => (app.route = { name: 'games' })}>
          换个游戏 <kbd class="shortcut">Esc</kbd>
        </button>
        <button
          class="cap btn primary"
          onclick={() => (app.route = { name: 'lesson', lessonId: app.currentLesson.id })}
        >
          去上课 <kbd class="shortcut">回车</kbd>
        </button>
      </div>
    </div>
  </div>
{/if}

<style>
  .rain-combo {
    font-weight: 800;
    color: var(--ink-soft);
  }
  .rain-score {
    position: relative;
  }
  .combo-reward {
    position: absolute;
    top: 100%;
    left: 0;
    z-index: 1;
    white-space: nowrap;
    pointer-events: none;
    color: var(--ink);
    background: #ffe5a0;
    border-radius: 8px;
    padding: 1px 5px;
  }
  .combo-reward.flash {
    animation: combo-flash 320ms ease-out both;
  }
  @keyframes combo-flash {
    from {
      transform: scale(0.85);
      opacity: 0.45;
    }
    45% {
      transform: scale(1.1);
    }
  }
  .score-sheet {
    max-width: min(760px, 100%);
  }
  .score-sheet .actions {
    flex-wrap: wrap;
    justify-content: center;
  }
  h2:focus {
    outline: none;
  }
</style>
