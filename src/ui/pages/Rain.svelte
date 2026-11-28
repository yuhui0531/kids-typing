<!-- 字母雨：只出已学过的键；每消 10 个升一关，越往后掉得越快、越密；按错或漏掉都少一颗心，
     心没了结束；每局最长 3 分钟；连玩 2 局后提示去上课 -->
<script lang="ts">
  import { onMount } from 'svelte';
  import { attachKeyboard, type KeyInput } from '../../input/keyboard';
  import { beep, unlockAudio } from '../../audio/sound';
  import { app } from '../state.svelte';
  import Mascot from '../components/Mascot.svelte';

  const MAX_MS = 3 * 60000;
  const LIVES = 5;
  const PER_LEVEL = 10;
  // 字母都显示成大写，所以只出小写字母（大写字母和小写会分不清）
  const keys = app.learnedKeys.filter((k) => k !== ' ' && !/[A-Z]/.test(k));

  interface Drop {
    id: number;
    ch: string;
    x: number;
    y: number;
    pop?: boolean;
  }
  let drops = $state<Drop[]>([]);
  let score = $state(0);
  let missed = $state(0);
  let phase = $state<'ready' | 'run' | 'paused' | 'over'>('ready');
  let elapsed = $state(0);
  let cheer = $state(0);
  let banner = $state('');
  let field = $state<HTMLDivElement>();
  let nextId = 0;
  let spawnIn = 0;
  let last = 0;
  let raf = 0;
  const startedAt = Date.now();

  // 难度随关数上升：第 1 关 50 px/s、1.5 秒一个；每关快 20 px/s、间隔少 130 ms
  const level = $derived(Math.floor(score / PER_LEVEL) + 1);
  const speed = () => 50 + 20 * (level - 1); // px/s
  const spawnEvery = () => Math.max(400, 1500 - 130 * (level - 1));

  function lose() {
    missed++;
    beep('bad');
  }

  function frame(t: number) {
    if (phase !== 'run') return;
    const dt = last ? Math.min(100, t - last) : 0;
    last = t;
    elapsed += dt;
    const h = field?.clientHeight ?? 500;
    spawnIn -= dt;
    if (spawnIn <= 0) {
      spawnIn = spawnEvery();
      drops.push({
        id: nextId++,
        ch: keys[Math.floor(Math.random() * keys.length)]!,
        x: 6 + Math.random() * 88,
        y: -60,
      });
    }
    const v = (speed() * dt) / 1000;
    for (const d of drops) if (!d.pop) d.y += v;
    const fallen = drops.filter((d) => !d.pop && d.y > h - 40);
    if (fallen.length) {
      fallen.forEach(lose);
      drops = drops.filter((d) => !fallen.includes(d));
    }
    if (missed >= LIVES || elapsed >= MAX_MS) return void end();
    raf = requestAnimationFrame(frame);
  }

  function start() {
    unlockAudio();
    phase = 'run';
    last = 0;
    raf = requestAnimationFrame(frame);
  }

  async function end() {
    phase = 'over';
    cancelAnimationFrame(raf);
    app.gamesInRow++;
    await app.saveGame(startedAt, elapsed, score);
  }

  function onInput(i: KeyInput) {
    if (i.type === 'pause') {
      if (phase === 'run') {
        phase = 'paused';
        cancelAnimationFrame(raf);
      }
      return;
    }
    if (i.type !== 'key') return;
    if (phase === 'ready' && i.key === ' ') return start();
    if (phase === 'over') {
      if (i.key === ' ') app.route = { name: 'rain' };
      if (i.key === 'Enter') app.route = { name: 'lesson', lessonId: app.currentLesson.id };
      return;
    }
    if (phase !== 'run') return;
    const hit = drops.filter((d) => !d.pop && d.ch === i.key).sort((a, b) => b.y - a.y)[0];
    if (!hit) {
      lose(); // 按了雨里没有的键
      if (missed >= LIVES) void end();
      return;
    }
    hit.pop = true;
    score++;
    beep('pop');
    if (score % PER_LEVEL === 0) {
      cheer++;
      banner = `第 ${level} 关！`;
      setTimeout(() => banner === `第 ${level} 关！` && (banner = ''), 1200);
    }
    setTimeout(() => (drops = drops.filter((d) => d !== hit && d.id !== hit.id)), 200);
  }

  onMount(() => {
    const detach = attachKeyboard(onInput);
    return () => {
      detach();
      cancelAnimationFrame(raf);
    };
  });
</script>

<section class="screen on" id="rain">
  <div class="pbar">
    <button
      class="cap btn small"
      onclick={async () => {
        if (phase === 'run' || phase === 'paused') await end();
        app.route = { name: 'map' };
      }}
    >
      ← 地图
    </button>
    <div class="title">🌧 字母雨</div>
    <div class="spacer"></div>
    <div class="acc">第 {level} 关</div>
    <div class="acc">得分 {score}</div>
    <div class="acc">
      {'❤️'.repeat(Math.max(0, LIVES - missed))}{'🤍'.repeat(Math.min(LIVES, missed))}
    </div>
    <div class="acc timer">
      ⏱{Math.floor((MAX_MS - elapsed) / 60000)}:{String(
        Math.floor(((MAX_MS - elapsed) % 60000) / 1000),
      ).padStart(2, '0')}
    </div>
  </div>
  <div class="field cap" bind:this={field}>
    {#each drops as d (d.id)}
      <div class="drop" class:pop={d.pop} style:left="{d.x}%" style:transform="translateY({d.y}px)">
        {d.ch.toUpperCase()}
      </div>
    {/each}
    {#if banner}<div class="h1 levelup">{banner}</div>{/if}
  </div>
</section>

{#if phase === 'ready'}
  <div class="veil on">
    <div class="cap sheet">
      <div class="h2">字母雨</div>
      <div class="big">字母掉下来，按对就消掉<br />按错或漏掉，都会少一颗心</div>
      <div class="big">准备好了按 <span class="kbd" style="padding:2px 40px">空格</span></div>
    </div>
  </div>
{:else if phase === 'paused'}
  <div class="veil on">
    <button class="cap sheet" onclick={start}>
      <div class="h2">休息一下 ☕</div>
      <div class="big">点这里继续</div>
    </button>
  </div>
{:else if phase === 'over'}
  <div class="veil on">
    <div class="cap sheet">
      <Mascot {cheer} size={100} />
      <div class="h2">到了第 {level} 关，消掉了 {score} 个字母！</div>
      {#if app.gamesInRow >= 2}
        <div class="big">玩得真开心，去上一节课吧？</div>
      {/if}
      <div class="actions">
        <button class="cap btn" onclick={() => (app.route = { name: 'rain' })}>
          再玩一局 <small>空格</small>
        </button>
        <button
          class="cap btn primary"
          onclick={() => (app.route = { name: 'lesson', lessonId: app.currentLesson.id })}
        >
          去上课 <small>回车</small>
        </button>
      </div>
    </div>
  </div>
{/if}
