<!-- 贝壳任务只采集键盘输入，计时和持久化由活动外壳提供。by AI.Coding -->
<script lang="ts">
  import { attachKeyboard, type KeyInput } from '../../input/keyboard';
  import { fingerIdFor, fingerName } from '../../engine/fingers';
  import { beep } from '../../audio/sound';
  import { onMount } from 'svelte';
  import { SHELL_MS, sortShells, type ShellTask } from './logic';
  import type { ActivityViewProps, Json } from '../types';

  let { task, elapsedMs, time, paused, checkpoint, update, finish }: ActivityViewProps = $props();
  const shell = $derived(task as ShellTask);
  const replayElapsed = $derived(
    Math.min(
      Math.max(elapsedMs, (checkpoint as [number, string][] | null)?.at(-1)?.[0] ?? 0),
      SHELL_MS,
    ),
  );
  let sorted = $derived(sortShells(shell, checkpoint ?? [], replayElapsed));
  let message = $state('');
  // 新输入才播收纳或摇晃反馈，恢复存档时直接显示已有进度。
  let tap = $state(0);
  let flight = $state('');
  const target = $derived(shell.targets[sorted?.index ?? 0]);
  const seconds = $derived(Math.max(0, Math.ceil((SHELL_MS - elapsedMs) / 1000)));

  /** 只记录英文字母，同一时刻的重复按键不进入证据。 */
  function onInput(input: KeyInput) {
    if (paused || !target || elapsedMs >= SHELL_MS) return;
    if (input.type === 'ime' || input.type === 'caps') {
      message = '请切回英文小写。';
      return;
    }
    if (
      input.type !== 'key' ||
      !/^[a-z]$/.test(input.key) ||
      (document.activeElement instanceof HTMLElement &&
        document.activeElement.matches('input, textarea'))
    )
      return;
    const events = (checkpoint ?? []) as [number, string][];
    const at = Math.min(SHELL_MS, Math.floor(time()));
    if (events.length >= 250 || at - (events.at(-1)?.[0] ?? -40) < 40) return;
    const next: Json = [...events, [at, input.key]];
    const correct = input.key === target;
    message = correct ? '' : '看看贝壳上的字母，再按一次。';
    flight = correct ? input.key : '';
    tap++;
    beep(correct ? 'ok' : 'bad');
    if (correct && sorted?.index === shell.targets.length - 1) finish(next);
    else update(next, correct);
  }

  onMount(() => attachKeyboard(onInput, { capsMatters: true }));

  $effect(() => {
    if (elapsedMs >= SHELL_MS && !paused) finish(checkpoint ?? []);
  });
</script>

{#snippet shellArt()}
  <path
    d="M61 110C34 107 14 95 11 70 8 49 20 43 27 37c1-15 14-24 29-24 10-11 28-11 38 0 15 0 28 9 29 24 7 6 19 12 16 33-3 25-23 37-50 40Z"
    fill="var(--shell-fill, var(--card))"
  />
  <path
    d="M24 49c4-13 13-19 24-19 8-10 18-13 27-13 10 0 20 3 28 13 10 0 19 6 23 19"
    stroke="var(--act-tint)"
    stroke-width="8"
  />
  <path
    d="M61 106 25 68m44 38L43 53m37 53 27-53m-20 53 36-38"
    stroke="var(--act-deep)"
    opacity=".52"
  />
  <path d="M59 107h32l-5 12H64Z" fill="var(--act-deep)" />
{/snippet}

<section class="shell-game" aria-label="贝壳辨键">
  <div class="shell-hud">
    <span>还剩 <b>{seconds}</b> 秒</span>
    <span>已收好 <b>{sorted?.index ?? 0} / {shell.targets.length}</b> 枚</span>
  </div>
  <div class="shell-beach">
    <svg
      class="shell-shore"
      viewBox="0 0 860 290"
      preserveAspectRatio="xMidYMin slice"
      aria-hidden="true"
    >
      <path
        d="M0 91q50-16 100 0t100 0t100 0t100 0t100 0t100 0t100 0t100 0t100 0v199H0Z"
        fill="var(--sea)"
      />
      <path
        d="M0 148q80-22 160 0t170 13t187 0t193-18t150 3v144H0Z"
        fill="var(--paper-2)"
        stroke="var(--card)"
        stroke-width="9"
      />
      <g fill="none" stroke="var(--ink)" stroke-width="3.5" stroke-linecap="round">
        <path
          d="M39 53q12-9 24 0 12-9 24 0m665-5q9-7 18 0 9-7 18 0M102 69h32m579 4h29m-429-29h24m165 17h26"
          opacity=".58"
        />
        <path
          d="M40 117q14-6 28 0m120 7q16-7 32 0m433-8q16-7 31 0m78 2q14-5 28 0m-475 9q10-5 20 0m117-8q11-6 22 0m-186 7q6-3 12 0"
          stroke="var(--card)"
        />
      </g>
      <g fill="var(--act-deep)" opacity=".45">
        <circle cx="62" cy="214" r="3" /><circle cx="85" cy="229" r="2" />
        <circle cx="227" cy="190" r="2" />
        <circle cx="333" cy="174" r="2.5" />
        <circle cx="532" cy="180" r="2" /><circle cx="645" cy="202" r="3" />
        <circle cx="720" cy="218" r="2" /><circle cx="760" cy="203" r="3" />
      </g>
      <g
        transform="translate(174 130) rotate(-16) scale(.52)"
        fill="none"
        stroke="var(--ink)"
        stroke-width="5"
        stroke-linejoin="round"
        stroke-linecap="round"
      >
        <path d="m36 8 9 24 25 1-19 16 6 25-21-14-21 14 6-25L2 33l25-1Z" fill="var(--ring)" />
        <path d="m36 27 1 13" opacity=".55" />
      </g>
    </svg>
    <p class="shell-help">按贝壳上的字母，把它放进对应的盒子。</p>
    <div class="shell-pick">
      {#key tap}
        <div
          class="shell-target"
          class:shell-shake={tap > 0 && flight === ''}
          aria-label={target ? `当前贝壳 ${target.toUpperCase()}` : '全部收好'}
        >
          <svg viewBox="0 0 150 123" aria-hidden="true">{@render shellArt()}</svg>
          <span>{target?.toUpperCase() ?? '✓'}</span>
        </div>
        {#if flight}
          <svg
            class="shell-flight"
            class:shell-flight-right={flight === shell.keys[1]}
            viewBox="0 0 150 123"
            aria-hidden="true"
          >
            {@render shellArt()}
          </svg>
        {/if}
      {/key}
    </div>
    <div class="shell-response">
      <p class="shell-hint" role="status">{message}</p>
    </div>

    <div class="shell-crates">
      {#each shell.keys as letter, index (letter)}
        {@const n = sorted?.boxes.get(letter) ?? 0}
        {@const finger = fingerIdFor(`Key${letter.toUpperCase()}`)}
        <div class="shell-crate" class:shell-rose={index === 1} class:shell-full={n === 10}>
          <div class="shell-pile" aria-hidden="true">
            {#each Array.from({ length: n }, (_, i) => i) as i (i)}
              <svg viewBox="0 0 150 123" style:--tilt={`${((i % 3) - 1) * 15}deg`}>
                {@render shellArt()}
              </svg>
            {/each}
          </div>
          <div class="shell-label">
            <kbd>{letter.toUpperCase()}</kbd>
            <div>
              <span>{finger ? fingerName(finger) : '贝壳盒'}</span><strong>{n} / 10</strong>
            </div>
          </div>
        </div>
      {/each}
    </div>
  </div>
</section>

<style>
  .shell-game {
    width: min(100%, 860px);
    display: grid;
    gap: 12px;
  }
  .shell-hud {
    display: flex;
    justify-content: center;
    flex-wrap: wrap;
    gap: 8px;
  }
  .shell-hud span {
    background: #fff;
    border: 2px solid var(--ink);
    border-radius: 99px;
    padding: 2px 13px;
    font-size: 14px;
  }
  .shell-hud b,
  .shell-label strong {
    font: 800 20px/1.3 var(--f-num);
  }
  .shell-beach {
    --shell-drop: 155px;
    position: relative;
    isolation: isolate;
    overflow: hidden;
    container-type: inline-size;
    display: grid;
    align-content: space-between;
    justify-items: center;
    gap: 8px;
    min-height: 420px;
    padding: 22px clamp(12px, 4vw, 48px) 24px;
    border: var(--bw) solid var(--ink);
    border-radius: 28px;
    box-shadow: 0 7px 0 var(--ink);
    background: var(--act-tint);
  }
  .shell-shore {
    position: absolute;
    z-index: -1;
    inset: 0;
    width: 100%;
    height: 100%;
  }
  .shell-help {
    font-size: 16px;
  }
  /* 给气泡留出独立的一行，错键时木箱不会移动。 */
  .shell-response {
    display: grid;
    place-items: center;
    min-height: 34px;
  }
  .shell-hint {
    position: relative;
    font-size: 14px;
  }
  .shell-hint:not(:empty) {
    padding: 5px 11px;
    border: 1.5px solid var(--ink);
    border-radius: 12px;
    background: var(--card);
  }
  .shell-hint:not(:empty)::before {
    content: '';
    position: absolute;
    inset: -5px auto auto calc(50% - 4px);
    width: 8px;
    height: 8px;
    transform: rotate(45deg);
    border-top: 1.5px solid var(--ink);
    border-left: 1.5px solid var(--ink);
    background: var(--card);
  }
  .shell-pick {
    position: relative;
    margin-top: 5px;
  }
  .shell-target {
    display: grid;
    place-items: center;
    position: relative;
    width: clamp(132px, 29vw, 184px);
  }
  .shell-target svg,
  .shell-flight,
  .shell-pile svg {
    width: 100%;
    fill: none;
    stroke: var(--ink);
    stroke-width: 3;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .shell-target span {
    position: absolute;
    inset: auto auto 21%;
    border-bottom: 4px solid var(--act-deep);
    border-radius: 4px;
    padding: 0 9px 3px;
    background: var(--card);
    font: 800 clamp(52px, 10vw, 78px)/0.96 var(--f-type);
  }
  .shell-flight {
    position: absolute;
    z-index: 3;
    inset: 0;
    pointer-events: none;
    --direction: -1;
    animation: shell-sort 0.36s ease-in both;
  }
  .shell-flight-right {
    --direction: 1;
  }
  .shell-shake {
    animation: shell-wobble 0.24s ease;
  }
  .shell-crates {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: clamp(10px, 4vw, 30px);
    width: 100%;
  }
  .shell-crate {
    --crate-board: var(--paper-2);
    --crate-grain: color-mix(in srgb, var(--ink) 20%, var(--crate-board));
    position: relative;
    isolation: isolate;
    display: grid;
    grid-template-rows: 45px auto;
    min-width: 0;
  }
  .shell-rose {
    --crate-board: color-mix(in srgb, var(--act-tint) 48%, var(--paper-2));
  }
  /* 后沿在贝壳后方，前板盖住贝壳下缘，露出箱口的一叠贝壳。 */
  .shell-crate::before {
    content: '';
    position: absolute;
    z-index: -1;
    inset: 14px 4px auto;
    height: 45px;
    transform: perspective(96px) rotateX(23deg);
    border: 2px solid var(--ink);
    border-radius: 10px;
    background: color-mix(in srgb, var(--crate-board) 82%, var(--ink));
    box-shadow: inset 0 6px var(--crate-board);
  }
  .shell-pile {
    align-self: end;
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 36px));
    justify-content: center;
    padding-inline: 8px;
    margin-bottom: -7px;
  }
  .shell-pile svg {
    display: block;
    margin-top: -9px;
    transform: rotate(var(--tilt));
    stroke-width: 6;
  }
  .shell-pile svg:nth-child(3n + 1) {
    --shell-fill: var(--act-tint);
  }
  .shell-pile svg:nth-child(3n + 3) {
    --shell-fill: color-mix(in srgb, var(--ring) 32%, var(--card));
  }
  .shell-label {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    padding: 12px 8px;
    border: var(--bw) solid var(--ink);
    border-radius: 6px 6px 17px 17px;
    background:
      linear-gradient(var(--crate-grain), var(--crate-grain)) 12% 25% / 21% 1px no-repeat,
      linear-gradient(var(--crate-grain), var(--crate-grain)) 86% 75% / 27% 1px no-repeat,
      linear-gradient(transparent 48%, var(--crate-grain) 48% 51%, transparent 51%),
      linear-gradient(var(--card) 0 3px, var(--crate-board) 3px);
    box-shadow: 0 4px 0 var(--ink);
  }
  .shell-label::before,
  .shell-label::after {
    content: '';
    position: absolute;
    top: 6px;
    width: 4px;
    height: 4px;
    border-radius: 50%;
    background: var(--ink-soft);
  }
  .shell-label::before {
    left: 8px;
  }
  .shell-label::after {
    right: 8px;
  }
  .shell-label kbd {
    display: grid;
    place-items: center;
    width: 37px;
    height: 39px;
    flex: none;
    border: 2px solid var(--ink);
    border-radius: 9px;
    background: var(--card);
    box-shadow: 0 2px 0 var(--ink);
    font: 800 24px var(--f-type);
  }
  .shell-full .shell-label kbd {
    background: color-mix(in srgb, var(--good) 45%, #fff);
  }
  .shell-label div {
    display: grid;
    gap: 1px;
  }
  .shell-label span {
    font-size: 13px;
    text-wrap: balance;
  }

  @keyframes shell-sort {
    from {
      transform: scale(0.98);
      opacity: 0.96;
    }
    28% {
      transform: translateY(-12px) scale(1.06);
    }
    85% {
      opacity: 1;
    }
    to {
      transform: translate(calc(var(--direction) * 25cqw), var(--shell-drop)) scale(0.16);
      opacity: 0;
    }
  }
  @keyframes shell-wobble {
    30% {
      transform: translateX(-5px) rotate(-3deg);
    }
    65% {
      transform: translateX(5px) rotate(3deg);
    }
  }
  :global(.still) .shell-flight {
    display: none;
  }
  :global(.still) .shell-shake {
    animation: none;
  }
  @media (max-width: 560px) {
    .shell-beach {
      --shell-drop: 126px;
      min-height: 348px;
    }
    .shell-crate {
      grid-template-rows: 34px auto;
    }
    .shell-crate::before {
      top: 9px;
      height: 35px;
    }
    .shell-label {
      gap: 6px;
      padding: 9px 5px;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .shell-flight {
      display: none;
    }
    .shell-shake {
      animation: none;
    }
  }
</style>
