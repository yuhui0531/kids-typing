<!-- 灯光和合成乐器共用活动时钟；慢拍也可以继续弹。by AI.Coding -->
<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { fingerFor, keyFor } from '../../engine/fingers';
  import { attachKeyboard, type KeyInput } from '../../input/keyboard';
  import { app } from '../../ui/state.svelte';
  import ActivityEmblem from '../ActivityEmblem.svelte';
  import type { ActivityViewProps } from '../types';
  import { TEMPOS, TONES, type Tempo, type Tone } from './content';
  import {
    BEAT_KEY_GAP,
    BEAT_MAX_KEYS,
    BEAT_MS,
    readBeat,
    type BeatTake,
    type BeatTask,
  } from './logic';
  import { BandSound } from './sound';

  let {
    task,
    elapsedMs,
    time,
    activityVer,
    hold,
    paused,
    checkpoint,
    update,
    finish,
  }: ActivityViewProps = $props();
  const chart = $derived(task as BeatTask);
  const take = $derived(checkpoint as unknown as BeatTake | null);
  const run = $derived(
    readBeat(chart, checkpoint, take?.hits.at(-1)?.[0] ?? take?.start ?? 0, activityVer === 1),
  );
  $effect(() => hold(!take));
  const word = $derived(chart.words[run?.wordIndex ?? 0] ?? '');
  const target = $derived(word[run?.offset ?? 0]);
  const code = $derived(target && keyFor(target)?.code);
  const finger = $derived((code && fingerFor(code)?.kind) || 'index');
  const tempo = $derived(TEMPOS.find((entry) => entry.id === take?.tempo));
  const seconds = $derived(Math.ceil((BEAT_MS - elapsedMs) / 1000));
  const pulseAt = $derived(
    run?.next != null && tempo && elapsedMs >= run.next
      ? run.next + Math.floor((elapsedMs - run.next) / tempo.period) * tempo.period
      : -1000,
  );
  const lit = $derived(
    !!take && !!tempo && pulseAt >= take.start + tempo.period && elapsedMs - pulseAt < 150,
  );
  const sound = new BandSound();
  const soundOn = $derived(app.profile?.settings.sound !== false);
  let lastClick = -1000;
  let tone = $state<Tone>('bell');
  let feedback = $state('');
  const available = $derived(
    TONES.filter(
      (entry) =>
        entry.id === 'bell' || Object.hasOwn(app.profile?.badges ?? {}, `beat-tone:${entry.id}`),
    ),
  );
  const tempoSub: Record<Tempo, string> = {
    slow: '轻松跟拍',
    medium: '活力节拍',
    fast: '演出狂欢',
  };

  /** 速度一旦确定就存进本局，暂停时不累加任何拍子。 */
  function chooseTempo(id: Tempo) {
    if (paused || take || elapsedMs >= BEAT_MS) return;
    if (soundOn) sound.unlock();
    update({ tempo: id, start: time(), hits: [] }, true);
  }

  /** 乐器只影响音色，可随时试听已解锁的音色。 */
  function chooseTone(next: Tone) {
    tone = next;
    if (soundOn && !paused) {
      sound.unlock();
      sound.play(tone);
    }
  }

  /** 输入存原始按键与毫秒，晚到的正确字母一样会演奏。 */
  function press(key: string) {
    if (
      paused ||
      !take ||
      !run ||
      !target ||
      elapsedMs >= BEAT_MS ||
      take.hits.length >= BEAT_MAX_KEYS
    )
      return;
    const at = time();
    if (at - (take.hits.at(-1)?.[0] ?? take.start - BEAT_KEY_GAP) < BEAT_KEY_GAP) return;
    const hits = [...take.hits, [at, key] as [number, string]];
    const next = { tempo: take.tempo, start: take.start, hits };
    const played = readBeat(chart, next, at, activityVer === 1);
    if (!played) return;
    if (soundOn) sound.unlock();
    if (played.chars > run.chars) {
      if (soundOn) sound.play(tone, run.chars);
      feedback = played.streak ? '拍子很稳！' : '弹出来啦，按自己的速度继续。';
    } else feedback = key === target ? '等灯亮了再按。' : '看看亮起来的字母。';
    if (hits.length === BEAT_MAX_KEYS) finish(next);
    else update(next, played.wordIndex > run.wordIndex);
  }

  /** 沿用英文键盘的长按、组合键和输入法过滤。 */
  function onInput(input: KeyInput) {
    if (paused || !take) return;
    if (input.type === 'caps' || input.type === 'ime') feedback = '请切回英文小写。';
    if (input.type === 'key' && /^[a-z]$/.test(input.key)) press(input.key);
  }

  onMount(() => {
    const detach = attachKeyboard(onInput);
    return () => {
      detach();
      sound.stop();
    };
  });

  $effect(() => {
    if (paused || !soundOn) sound.stop();
    else if (lit && pulseAt > lastClick + 120) {
      lastClick = pulseAt;
      sound.play('click');
    }
  });
  $effect(() => {
    if (!paused && (seconds === 0 || take?.hits.length === BEAT_MAX_KEYS)) finish(checkpoint);
    // 长拍和选速度的间隙也能停下来休息。
    else if (seconds > 0)
      untrack(() => {
        if (!paused) update(checkpoint, true);
      });
  });
</script>

<div class="cap bt-wrap" class:still={app.profile?.settings.animations === false}>
  <header class="bt-hud">
    <div class="bt-brand">
      <span class="bt-emblem"><ActivityEmblem id="beat" size={34} /></span>
      <strong class="bt-title">潮汐节拍乐队</strong>
    </div>
    <div class="bt-chips" aria-label="演出状态与得分">
      <span class="bt-chip" class:low={seconds <= 15}>
        <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
          <circle cx="10" cy="11" r="7" fill="var(--act-tint)" stroke="#2a2838" stroke-width="2" />
          <path
            d="M10 7v4l2.5 1.8M8 2h4"
            fill="none"
            stroke="#2a2838"
            stroke-width="2"
            stroke-linecap="round"
          />
        </svg>
        剩余 <b class="bt-num">{seconds}</b> 秒
      </span>
      <span class="bt-chip bt-chip-note">
        <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
          <path
            d="M8 14V5l8-2v9"
            fill="none"
            stroke="#2a2838"
            stroke-width="2.2"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
          <circle
            cx="6"
            cy="14.5"
            r="2.8"
            fill="var(--act-deep)"
            stroke="#2a2838"
            stroke-width="1.8"
          />
          <circle
            cx="14"
            cy="12.5"
            r="2.8"
            fill="var(--ring)"
            stroke="#2a2838"
            stroke-width="1.8"
          />
        </svg>
        音符 <b class="bt-num">{run?.chars ?? 0}</b>
      </span>
      <span class="bt-chip bt-chip-score">
        <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
          <path
            d="m10 2 2.4 5 5.4.8-4 3.8 1 5.4-4.8-2.6L5.2 17l1-5.4-4-3.8 5.4-.8Z"
            fill="var(--ring)"
            stroke="#2a2838"
            stroke-width="2"
            stroke-linejoin="round"
          />
        </svg>
        <b class="bt-num">{run?.score ?? 0}</b> 分
      </span>
      {#if tempo}
        <span class="bt-chip bt-chip-tempo">{tempo.label}</span>
      {/if}
    </div>
  </header>

  <!-- 海上音乐节演出舞台：聚光灯束、飘动音符、节奏主灯与海浪舞台 -->
  <div class="bt-stage" class:lit>
    <svg viewBox="0 0 760 220" aria-hidden="true" class="bt-stage-svg">
      <defs>
        <linearGradient id="bt-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#2c224d" />
          <stop offset="68%" stop-color="#4e3d85" />
          <stop offset="100%" stop-color="#2e7e8f" />
        </linearGradient>
        <linearGradient id="bt-spot-l" x1="0.3" y1="0" x2="0.5" y2="1">
          <stop offset="0%" stop-color="#ffd966" stop-opacity="0.48" />
          <stop offset="100%" stop-color="#ffd966" stop-opacity="0" />
        </linearGradient>
        <linearGradient id="bt-spot-c" x1="0.5" y1="0" x2="0.5" y2="1">
          <stop offset="0%" stop-color="#fff099" stop-opacity="0.62" />
          <stop offset="100%" stop-color="#fff099" stop-opacity="0" />
        </linearGradient>
        <linearGradient id="bt-spot-r" x1="0.7" y1="0" x2="0.5" y2="1">
          <stop offset="0%" stop-color="#ff99c2" stop-opacity="0.45" />
          <stop offset="100%" stop-color="#ff99c2" stop-opacity="0" />
        </linearGradient>
      </defs>

      <rect width="760" height="220" fill="url(#bt-sky)" />

      <!-- 舞台灯架与三道演出光柱 -->
      <polygon class="bt-spot-beam" points="168,28 56,184 268,184" fill="url(#bt-spot-l)" />
      <polygon
        class="bt-spot-beam bt-spot-center"
        class:lit
        points="380,26 276,184 484,184"
        fill="url(#bt-spot-c)"
      />
      <polygon class="bt-spot-beam" points="592,28 492,184 704,184" fill="url(#bt-spot-r)" />

      <!-- 顶棚灯架 -->
      <rect x="0" y="0" width="760" height="14" fill="#231c3c" />
      <line x1="0" y1="14" x2="760" y2="14" stroke="#2a2838" stroke-width="3" />
      {#each [168, 380, 592] as lx (lx)}
        <g transform={`translate(${lx} 14)`} stroke="#2a2838" stroke-width="3">
          <line x1="0" y1="0" x2="0" y2="8" />
          <path d="M-16 8h32l-6 14h-20Z" fill="#3a3357" stroke-linejoin="round" />
          <ellipse
            cx="0"
            cy="22"
            rx="10"
            ry="3.5"
            fill={lx === 380 && lit ? '#fff4a3' : '#ffd56d'}
          />
        </g>
      {/each}

      <!-- 舞台背景星点 -->
      <g fill="#fff5cc" opacity="0.7">
        <circle cx="72" cy="48" r="2.2" />
        <circle cx="268" cy="42" r="2.6" />
        <circle cx="496" cy="38" r="2.4" />
        <circle cx="686" cy="54" r="2.2" />
      </g>

      <!-- 演出海浪与木质舞台甲板 -->
      <path d="M0 164 H760 V220 H0 Z" fill="#2b7a8a" />
      <path
        d="M110 156 h540 l28 24 H82 Z"
        fill="#d79b61"
        stroke="#2a2838"
        stroke-width="3.5"
        stroke-linejoin="round"
      />
      <path d="M98 168 h564" stroke="#b97b42" stroke-width="3" />
      <path
        d="M-8 188q76-22 152-6t152 0t152 0t152 0t160-4M-8 208q76-18 152-4t152 0t152 0t152 0t160-4"
        stroke="#88dce6"
        stroke-width="5"
        fill="none"
        stroke-linecap="round"
        opacity="0.7"
      />

      <!-- 乐队乐器组 -->
      <g stroke="#2a2838" stroke-width="4" stroke-linejoin="round">
        <!-- 左侧潮汐箱鼓 -->
        <g transform="translate(86 16)">
          <path d="M84 110l42-16 54 13-44 19z" fill="#ffdb79" />
          <path d="M84 110v26l52 19 44-19v-29l-44 19z" fill="#f79a73" />
          <path d="M136 126v29m-35-39v24m62-26v28" fill="none" />
        </g>

        <!-- 右侧珊瑚木琴 -->
        <g transform="translate(152 16)">
          <path d="M332 114l9-28 96 14-3 19-9 26-104-18z" fill="#8ddab4" />
          <path
            d="M346 92l-8 36m28-33-8 37m26-33-8 37m27-34-10 37m28-35-10 38"
            fill="none"
            stroke-width="3"
          />
        </g>

        <!-- 中央海螺节奏主灯 -->
        <path d="M328 160a62 62 0 1 1 104 0l-14 16h-76z" fill="var(--act-deep, #8466e4)" />
        <circle class="bt-lamp" class:lit cx="380" cy="116" r="40" />
        <path d="M360 118h11l9-16 9 16h11" fill="none" stroke-linecap="round" />
      </g>

      <!-- 飘动的彩色音符 -->
      <g
        class="bt-notes"
        stroke="#2a2838"
        stroke-width="3.2"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        <g class="bt-note bt-n1">
          <path d="M214 82V54l28-6v24" fill="none" />
          <ellipse cx="206" cy="83" rx="8.5" ry="5.5" fill="#ff8c74" />
          <ellipse cx="234" cy="73" rx="8.5" ry="5.5" fill="#ff8c74" />
        </g>
        <g class="bt-note bt-n2">
          <path d="M532 76V46l28 8" fill="none" />
          <ellipse cx="524" cy="78" rx="8.5" ry="5.5" fill="#ffdb79" />
        </g>
        <g class="bt-note bt-n3">
          <path d="M132 74v26" fill="none" />
          <path d="M132 74q14 3 16 14" fill="none" />
          <ellipse cx="124" cy="100" rx="8" ry="5" fill="#8ddab4" />
        </g>
        <g class="bt-note bt-n4">
          <path d="M626 68V42l22-5v22" fill="none" />
          <ellipse cx="619" cy="69" rx="7.5" ry="4.8" fill="#c7b2ff" />
          <ellipse cx="641" cy="60" rx="7.5" ry="4.8" fill="#c7b2ff" />
        </g>
      </g>

      {#if lit}
        <g
          class="bt-sparks"
          fill="#ffe66d"
          stroke="#2a2838"
          stroke-width="2"
          stroke-linejoin="round"
        >
          <path d="m306 72 3 7 7 2-7 3-3 7-3-7-7-3 7-2Z" />
          <path d="m454 68 3 7 7 2-7 3-3 7-3-7-7-3 7-2Z" />
        </g>
      {/if}
    </svg>
  </div>

  <div class="bt-console cap">
    {#if !take}
      <div class="bt-choose-head">
        <h2>给乐队挑个速度</h2>
        <p class="bt-instruction">敲一颗鼓面键帽开演！跟灯光打字，没赶上也能继续弹。</p>
      </div>
      <div class="bt-drums">
        {#each TEMPOS as speed, idx (speed.id)}
          <button
            type="button"
            class="cap bt-drum bt-drum-{speed.id}"
            onclick={() => chooseTempo(speed.id)}
          >
            <span class="bt-drum-rim" aria-hidden="true">
              <span class="bt-drum-dots">
                {#each Array.from({ length: idx + 1 }) as _, d (d)}
                  <i></i>
                {/each}
              </span>
              <strong class="bt-drum-label">{speed.label}</strong>
              <small class="bt-drum-sub">{tempoSub[speed.id]}</small>
            </span>
          </button>
        {/each}
      </div>
    {:else}
      <p class="bt-instruction">
        <span class="bt-tempo-pill">{tempo?.label}</span> 跟着灯光，打亮起来的字母！
      </p>
      <div class="bt-word" style:--n={Math.max(1, [...word].length)} aria-hidden="true">
        {#each [...word] as letter, i (i)}
          <span
            class="bt-letter"
            class:typed={i < (run?.offset ?? 0)}
            class:next={i === run?.offset}
            class:beat-hit={lit && i === run?.offset}
            style:--key-color={`var(--${finger})`}
          >
            {letter}
          </span>
        {/each}
      </div>
      <p class="bt-sr-only" aria-live="polite">{word}，当前字母 {target}</p>
      <div class="bt-callout-wrap" role="status" aria-live="polite">
        <p class="bt-callout">{feedback || '慢慢来，每个按对的字母都会响。'}</p>
      </div>
      <details class="bt-touch">
        <summary class="cap bt-touch-sum">屏幕键盘</summary>
        <div>
          {#each [...'asdfghjkl'] as key (key)}
            <button class="cap bt-touch-key" onclick={() => press(key)}>{key}</button>
          {/each}
        </div>
      </details>
    {/if}
  </div>

  <fieldset class="bt-rack">
    <legend>乐器音色</legend>
    {#each TONES as instrument (instrument.id)}
      {@const open = available.includes(instrument)}
      <button
        type="button"
        class="cap bt-instrument"
        aria-pressed={tone === instrument.id}
        disabled={!open}
        title={open ? instrument.label : instrument.hint}
        onclick={() => chooseTone(instrument.id)}
      >
        {#if !open}
          <svg viewBox="0 0 18 18" width="14" height="14" aria-hidden="true">
            <rect
              x="4"
              y="8"
              width="10"
              height="8"
              rx="2"
              fill="#e6e1f2"
              stroke="#2a2838"
              stroke-width="1.8"
            />
            <path
              d="M6.5 8V5.8a2.5 2.5 0 0 1 5 0V8"
              fill="none"
              stroke="#2a2838"
              stroke-width="1.8"
            />
          </svg>
        {/if}
        <b>{instrument.label}</b>
        {#if !open}<span class="bt-lock-hint">{instrument.hint}</span>{/if}
      </button>
    {/each}
  </fieldset>
</div>

<style>
  .bt-wrap {
    width: min(860px, 100%);
    background: linear-gradient(
      180deg,
      color-mix(in srgb, var(--act-tint, #e6dcff) 72%, #fff) 0%,
      var(--card) 100%
    );
    border-radius: 26px;
    padding: 18px 22px 22px;
    display: grid;
    gap: 14px;
    overflow: hidden;
  }
  .bt-hud {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    align-items: center;
    justify-content: space-between;
  }
  .bt-brand {
    display: inline-flex;
    align-items: center;
    gap: 10px;
  }
  .bt-emblem {
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    border: 2.5px solid var(--ink);
    border-radius: 14px;
    background: var(--act-tint, #e6dcff);
    box-shadow: 0 3px 0 var(--ink);
    flex: none;
  }
  .bt-title {
    font-family: var(--f-head);
    font-weight: 400;
    font-size: clamp(20px, 2.8vw, 25px);
  }
  .bt-chips {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }
  .bt-chip {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    background: var(--card);
    border: 2.5px solid var(--ink);
    border-radius: 999px;
    box-shadow: 0 3px 0 var(--ink);
    padding: 4px 12px;
    font-size: 14px;
    font-weight: 700;
    white-space: nowrap;
  }
  .bt-num {
    font-family: var(--f-num);
    font-weight: 800;
    font-size: 17px;
    line-height: 1;
  }
  .bt-chip.low {
    background: color-mix(in srgb, var(--bad) 18%, #fff);
    color: var(--bad);
  }
  .bt-chip-note {
    background: color-mix(in srgb, var(--act-tint, #e6dcff) 75%, #fff);
  }
  .bt-chip-score {
    background: color-mix(in srgb, var(--ring) 28%, #fff);
  }
  .bt-chip-tempo {
    background: var(--act-deep, #8466e4);
    color: #fff;
  }

  /* ---------- 乐队演出舞台 ---------- */
  .bt-stage {
    border: var(--bw) solid var(--ink);
    border-radius: 22px;
    overflow: hidden;
    background: #2c224d;
    box-shadow: 0 5px 0 var(--ink);
  }
  .bt-stage-svg {
    width: 100%;
    height: auto;
    display: block;
  }
  .bt-spot-beam {
    opacity: 0.72;
    transition: opacity 0.12s ease;
  }
  .bt-spot-center.lit {
    opacity: 1;
  }
  .bt-lamp {
    fill: var(--act-tint, #e6dcff);
    transform-origin: center;
    transform-box: fill-box;
    transition: transform 90ms ease;
  }
  .bt-lamp.lit {
    fill: #ffdc68;
    transform: scale(1.12);
  }
  .bt-note {
    animation: bt-float 3s ease-in-out infinite alternate;
  }
  .bt-n2 {
    animation-delay: -0.9s;
  }
  .bt-n3 {
    animation-delay: -1.7s;
  }
  .bt-n4 {
    animation-delay: -2.3s;
  }
  @keyframes bt-float {
    from {
      transform: translateY(3px) rotate(-4deg);
    }
    to {
      transform: translateY(-9px) rotate(5deg);
    }
  }

  /* ---------- 控制台与鼓面键帽 ---------- */
  .bt-console {
    width: 100%;
    min-width: 0;
    container-type: inline-size;
    background: var(--card);
    border-radius: 22px;
    padding: 20px 18px 22px;
    display: grid;
    gap: 14px;
    justify-items: center;
    border-top: 8px solid var(--act-deep, #8466e4);
  }
  .bt-choose-head {
    display: grid;
    gap: 6px;
  }
  .bt-choose-head h2 {
    font: 400 clamp(24px, 4vw, 32px) / 1.2 var(--f-head);
  }
  .bt-instruction {
    font-size: 15px;
    font-weight: 700;
    color: var(--ink-soft);
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 8px;
  }
  .bt-tempo-pill {
    padding: 2px 11px;
    border-radius: 999px;
    border: 2px solid var(--ink);
    background: var(--act-tint, #e6dcff);
    color: var(--ink);
    font-size: 13px;
    font-weight: 800;
  }
  .bt-drums {
    display: flex;
    flex-wrap: wrap;
    gap: 16px;
    justify-content: center;
    padding: 6px 4px 4px;
  }
  .bt-drum {
    position: relative;
    width: 148px;
    min-height: 118px;
    padding: 8px;
    border-radius: 28px;
    border: var(--bw) solid var(--ink);
    box-shadow:
      0 8px 0 var(--ink),
      inset 0 -7px 0 color-mix(in srgb, var(--ink) 12%, transparent);
    display: grid;
    place-items: stretch;
  }
  .bt-drum-slow {
    background: color-mix(in srgb, var(--good) 28%, #fff);
  }
  .bt-drum-medium {
    background: color-mix(in srgb, var(--act-tint, #e6dcff) 92%, #fff);
  }
  .bt-drum-fast {
    background: color-mix(in srgb, var(--pinky) 28%, #fff);
  }
  .bt-drum-rim {
    display: grid;
    align-content: center;
    justify-items: center;
    gap: 5px;
    padding: 10px 8px;
    border-radius: 20px;
    border: 2.5px dashed color-mix(in srgb, var(--ink) 45%, transparent);
    background: color-mix(in srgb, #fff 78%, transparent);
  }
  .bt-drum-dots {
    display: inline-flex;
    gap: 5px;
  }
  .bt-drum-dots i {
    width: 9px;
    height: 9px;
    border-radius: 50%;
    border: 2px solid var(--ink);
    background: var(--act-deep, #8466e4);
  }
  .bt-drum-slow .bt-drum-dots i {
    background: var(--good);
  }
  .bt-drum-fast .bt-drum-dots i {
    background: var(--pinky);
  }
  .bt-drum-label {
    font-family: var(--f-head);
    font-weight: 400;
    font-size: 26px;
    line-height: 1.1;
  }
  .bt-drum-sub {
    font-size: 12px;
    font-weight: 700;
    color: var(--ink-soft);
  }

  /* ---------- 演奏打字字格 + 按字符数容器自适应 ---------- */
  .bt-word {
    width: 100%;
    --cap-gap: clamp(3px, calc((100cqi - 4px - var(--n, 4) * 36px) / max(1, var(--n, 4) - 1)), 8px);
    --cap-w: clamp(
      30px,
      calc((100cqi - 4px - (var(--n, 4) - 1) * var(--cap-gap)) / var(--n, 4)),
      56px
    );
    --cap-h: clamp(44px, calc(var(--cap-w) * 1.22), 68px);
    --cap-fs: clamp(26px, calc(var(--cap-w) * 0.78), 44px);
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: var(--cap-gap);
    padding-block: 6px;
  }
  .bt-letter {
    position: relative;
    flex: 0 0 var(--cap-w);
    width: var(--cap-w);
    height: var(--cap-h);
    padding: 0;
    border: clamp(2px, calc(var(--cap-w) * 0.08), var(--bw)) solid var(--ink);
    border-radius: clamp(9px, calc(var(--cap-w) * 0.27), 15px);
    box-shadow: 0 clamp(3px, calc(var(--cap-w) * 0.09), 5px) 0 var(--ink);
    background: var(--paper);
    font: 700 var(--cap-fs) / 1 var(--f-type);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    transition: transform 0.1s ease;
  }
  .bt-letter.typed {
    background: color-mix(in srgb, var(--good) 26%, #fff);
    color: #16653b;
    box-shadow: 0 2px 0 var(--ink);
    transform: translateY(2px);
  }
  .bt-letter.next {
    z-index: 1;
    background: color-mix(in srgb, var(--key-color, var(--act-deep)) 32%, #fff);
    border-color: var(--act-deep, #8466e4);
    box-shadow:
      0 clamp(4px, calc(var(--cap-w) * 0.11), 6px) 0 var(--act-deep, #8466e4),
      0 0 0 clamp(2px, calc(var(--cap-w) * 0.075), 4px)
        color-mix(in srgb, var(--act-deep, #8466e4) 24%, transparent);
    transform: translateY(-4px);
  }
  .bt-letter.next.beat-hit {
    transform: translateY(-6px) scale(1.06);
  }
  .bt-letter.next::after {
    content: '';
    position: absolute;
    left: clamp(4px, 18%, 10px);
    right: clamp(4px, 18%, 10px);
    bottom: clamp(3px, 9%, 6px);
    height: clamp(3px, 7%, 4px);
    border-radius: 99px;
    background: var(--act-deep, #8466e4);
  }
  .bt-callout-wrap {
    min-height: 36px;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .bt-callout {
    display: inline-flex;
    align-items: center;
    padding: 6px 16px;
    border: 2px solid var(--ink);
    border-radius: 14px;
    background: color-mix(in srgb, var(--act-tint, #e6dcff) 52%, #fff);
    font-size: 14px;
    font-weight: 700;
    color: var(--ink);
  }

  /* ---------- 乐器音色架 ---------- */
  .bt-rack {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    justify-content: center;
    padding: 10px 14px 14px;
    min-width: 0;
    border: 2.5px solid var(--ink);
    border-radius: 18px;
    background: color-mix(in srgb, var(--act-tint, #e6dcff) 48%, #fff);
  }
  .bt-rack legend {
    padding: 2px 12px;
    border: 2px solid var(--ink);
    border-radius: 999px;
    background: var(--card);
    font-family: var(--f-head);
    font-size: 16px;
  }
  .bt-instrument {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 5px;
    padding: 7px 14px;
    min-height: 40px;
    font-size: 14px;
    border-width: 2.5px;
    border-radius: 14px;
    box-shadow: 0 3px 0 var(--ink);
    background: var(--card);
  }
  .bt-instrument[aria-pressed='true'] {
    background: var(--act-deep, #8466e4);
    color: #fff;
  }
  .bt-instrument:disabled {
    opacity: 0.72;
    cursor: default;
    box-shadow: none;
    border-style: dashed;
    background: color-mix(in srgb, var(--paper) 75%, #fff);
  }
  .bt-lock-hint {
    font-size: 12px;
    color: var(--ink-soft);
    font-weight: 600;
  }

  /* ---------- 屏幕键盘 ---------- */
  .bt-touch {
    padding: 0;
  }
  .bt-touch-sum {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    list-style: none;
    cursor: pointer;
    padding: 6px 16px;
    font-size: 14px;
    font-weight: 700;
    border-radius: 999px;
    box-shadow: 0 3px 0 var(--ink);
  }
  .bt-touch > div {
    display: flex;
    gap: 5px;
    flex-wrap: wrap;
    justify-content: center;
    margin-top: 8px;
  }
  .bt-touch-key {
    width: 40px;
    min-height: 41px;
    border-width: 2px;
    border-radius: 10px;
    box-shadow: 0 3px 0 var(--ink);
    font-family: var(--f-type);
    font-size: 18px;
    font-weight: 700;
  }
  .bt-sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }

  .still,
  .still * {
    animation: none !important;
    transition: none !important;
  }
  .still .bt-lamp {
    transform: none;
  }
  @media (prefers-reduced-motion: reduce) {
    .bt-lamp,
    .bt-note,
    .bt-spot-beam,
    .bt-letter {
      animation: none;
      transition: none;
    }
    .bt-lamp.lit {
      transform: none;
    }
  }
  @media (max-width: 560px) {
    .bt-wrap {
      padding: 14px 10px 16px;
    }
    .bt-console {
      padding: 16px 10px 18px;
    }
    .bt-drum {
      width: min(100%, 106px);
      min-height: 98px;
      padding: 6px;
      border-radius: 22px;
    }
    .bt-drum-label {
      font-size: 21px;
    }
  }
</style>
