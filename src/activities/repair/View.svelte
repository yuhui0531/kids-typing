<!-- 港口报修界面：海岛夜港 SVG 亮灯 + 故障牌编码录入 + 对侧 Shift 实时提示。 -->
<script lang="ts">
  import { onMount } from 'svelte';
  import { prefersReducedMotion } from 'svelte/motion';
  import { attachKeyboard, type KeyInput } from '../../input/keyboard';
  import { fingerFor, fingerIdFor, fingerName, keyFor } from '../../engine/fingers';
  import { beep } from '../../audio/sound';
  import { app } from '../../ui/state.svelte';
  import type { ActivityViewProps, Json } from '../types';
  import {
    REPAIR_MS,
    replayRepair,
    shiftMatch,
    type RepairKeyEvent,
    type RepairTask,
  } from './logic';

  let {
    task,
    elapsedMs,
    time,
    activityVer,
    paused,
    checkpoint,
    update,
    finish,
  }: ActivityViewProps = $props();
  const repairTask = $derived(task as RepairTask);
  const events = $derived((Array.isArray(checkpoint) ? checkpoint : []) as RepairKeyEvent[]);
  const replayed = $derived(
    replayRepair(repairTask, events, events.at(-1)?.[0] ?? 0, activityVer === 1),
  );
  const currentTicket = $derived(repairTask.tickets[replayed?.ticketIndex ?? 0]);
  const charIdx = $derived(replayed?.charIndex ?? 0);
  const expected = $derived(currentTicket?.code[charIdx]);
  const expectedTarget = $derived(expected ? keyFor(expected) : undefined);
  const expectedFingerId = $derived(expectedTarget ? fingerIdFor(expectedTarget.code) : undefined);
  const expectedFingerKind = $derived(
    expectedTarget ? fingerFor(expectedTarget.code)?.kind : undefined,
  );
  const seconds = $derived(Math.max(0, Math.ceil((REPAIR_MS - elapsedMs) / 1000)));
  const timePct = $derived(Math.max(0, Math.min(100, ((REPAIR_MS - elapsedMs) / REPAIR_MS) * 100)));
  const reducedMotion = $derived(
    app.profile?.settings.animations === false || prefersReducedMotion.current,
  );
  const repairedSet = $derived(
    new Set(repairTask.tickets.slice(0, replayed?.repaired ?? 0).map((t) => t.facilityId)),
  );

  let message = $state('按故障牌上的编号录入，大写和符号记得用对侧 Shift！');
  let msgKind = $state<'ok' | 'bad' | 'shift' | 'info'>('info');
  let shake = $state(false);
  let heldLeft = false;
  let heldRight = false;

  function currentShiftCode(fallbackShiftKey: boolean): 0 | 1 | 2 | 3 {
    if (heldLeft && heldRight) return 3;
    if (heldLeft) return 1;
    if (heldRight) return 2;
    return fallbackShiftKey ? 3 : 0;
  }

  function triggerShake() {
    if (reducedMotion) return;
    shake = false;
    requestAnimationFrame(() => {
      shake = true;
    });
  }

  function onInput(input: KeyInput) {
    if (paused || !currentTicket || !expected || elapsedMs >= REPAIR_MS || !replayed) return;
    if (
      document.activeElement instanceof HTMLElement &&
      document.activeElement.matches('input, textarea')
    ) {
      return;
    }
    if (input.type === 'ime') {
      message = '请切换到英文输入法录入工单代码。';
      msgKind = 'info';
      return;
    }
    if (input.type === 'caps') {
      message = '请关掉 Caps Lock，用对侧 Shift 打大写！';
      msgKind = 'shift';
      return;
    }
    if (input.type !== 'key' || input.key.length !== 1) return;

    const at = time();
    const last = events.at(-1)?.[0] ?? -35;
    if (events.length >= 320 || at < last + (activityVer === 1 ? 35 : 0)) return;

    const shiftCode = currentShiftCode(input.shiftKey);
    const next: Json = [...events, [at, input.key, shiftCode]];

    if (input.key !== expected) {
      message =
        expected >= 'A' && expected <= 'Z' && input.key.toLowerCase() === expected.toLowerCase()
          ? `这里需要大写 ${expected}，按住对侧 Shift 再打！`
          : `不对哦，下一个字符是「${expected === ' ' ? '空格' : expected}」`;
      msgKind = 'bad';
      beep('bad');
      triggerShake();
      update(next, false);
      return;
    }

    const sm = shiftMatch(expected, shiftCode);
    const finishedTicket = charIdx === currentTicket.code.length - 1;
    const finishedAll = finishedTicket && replayed.ticketIndex === repairTask.tickets.length - 1;

    if (finishedTicket) {
      message = `太棒了！${currentTicket.name}亮灯恢复工作啦！`;
      msgKind = 'ok';
      beep('pop');
    } else if (sm === 'ok') {
      message = '对侧 Shift 很标准，+4 分！';
      msgKind = 'ok';
      beep('ok', 15);
    } else if (sm === 'wrong') {
      message =
        expectedTarget?.shift === 'ShiftLeft'
          ? '打对啦！小提示：这个键在右手，配左手 Shift 更顺手。'
          : '打对啦！小提示：这个键在左手，配右手 Shift 更顺手。';
      msgKind = 'shift';
      beep('ok');
    } else {
      message = '继续录入下一位…';
      msgKind = 'info';
      beep('ok');
    }

    if (finishedAll) finish(next);
    else update(next, finishedTicket);
  }

  onMount(() => {
    const detach = attachKeyboard(onInput, {
      capsMatters: true,
      onPhysicalKey: (code) => {
        if (code === 'ShiftLeft') heldLeft = true;
        if (code === 'ShiftRight') heldRight = true;
      },
      onPhysicalKeyUp: (code) => {
        if (code === 'ShiftLeft') heldLeft = false;
        if (code === 'ShiftRight') heldRight = false;
      },
    });
    const clearShifts = () => {
      heldLeft = false;
      heldRight = false;
    };
    window.addEventListener('blur', clearShifts);
    return () => {
      detach();
      window.removeEventListener('blur', clearShifts);
    };
  });

  $effect(() => {
    if (elapsedMs >= REPAIR_MS && !paused) finish(events as unknown as Json);
  });
</script>

<div class="repair-wrap cap" class:still={reducedMotion}>
  <header class="top-bar">
    <div class="title-pill">🔧 港口抢修指挥台</div>
    <div class="stats">
      <span class="chip">已修 {replayed?.repaired ?? 0} / {repairTask.tickets.length}</span>
      <span class="chip score">⭐ {replayed?.score ?? 0}</span>
      <span class="chip shift">✋ 对侧 Shift ×{replayed?.goodShifts ?? 0}</span>
    </div>
  </header>

  <div class="timer-row" aria-label={`剩余 ${seconds} 秒`}>
    <div class="timer-track">
      <div class="timer-fill" class:low={seconds <= 20} style:width="{timePct}%"></div>
    </div>
    <span class="timer-num">⏱ {seconds}s</span>
  </div>

  <!-- 港口夜景点灯全景 SVG：修好哪台设施，对应建筑立即亮灯 -->
  <div class="harbor-scene cap" aria-label={`港口已亮灯 ${replayed?.repaired ?? 0} 处`}>
    <svg viewBox="0 0 600 150" role="img" aria-hidden="true">
      <defs>
        <linearGradient id="repair-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#1d2f4a" />
          <stop offset="100%" stop-color="#2c4e73" />
        </linearGradient>
      </defs>
      <rect width="600" height="114" fill="url(#repair-sky)" />
      <rect y="114" width="600" height="36" fill="#215e78" />
      <path
        d="M0 128q25-6 50 0t50 0t50 0t50 0t50 0t50 0t50 0t50 0t50 0t50 0t50 0t50 0"
        fill="none"
        stroke="#62b6cb"
        stroke-width="3"
        opacity="0.55"
      />
      <!-- 1. 灯塔探照灯 -->
      <g class="fac" class:lit={repairedSet.has('lighthouse')}>
        {#if repairedSet.has('lighthouse')}
          <polygon points="62,38 150,16 150,60" fill="#ffe066" opacity="0.35" />
        {/if}
        <path d="M46 114L53 48h18l7 66z" fill="#e6edf5" stroke="#182334" stroke-width="3" />
        <rect
          x="49"
          y="34"
          width="26"
          height="14"
          rx="3"
          fill={repairedSet.has('lighthouse') ? '#ffd43b' : '#4a5c73'}
          stroke="#182334"
          stroke-width="3"
        />
        <path d="M47 34l15-12 15 12z" fill="#ff7b6b" stroke="#182334" stroke-width="3" />
      </g>
      <!-- 2. 码头大吊车 -->
      <g class="fac" class:lit={repairedSet.has('crane')}>
        <rect
          x="135"
          y="72"
          width="32"
          height="42"
          fill="#4f6d8c"
          stroke="#182334"
          stroke-width="3"
        />
        <path
          d="M150 72L188 32L218 44"
          fill="none"
          stroke="#ffbe2e"
          stroke-width="5"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
        <line x1="210" y1="42" x2="210" y2="76" stroke="#e6edf5" stroke-width="2.5" />
        <circle
          cx="151"
          cy="88"
          r="6"
          fill={repairedSet.has('crane') ? '#ffd43b' : '#2d3f54'}
          stroke="#182334"
          stroke-width="2.5"
        />
      </g>
      <!-- 3. 潮汐水尺表 -->
      <g class="fac" class:lit={repairedSet.has('gauge')}>
        <rect
          x="255"
          y="58"
          width="28"
          height="56"
          rx="5"
          fill="#d9eef7"
          stroke="#182334"
          stroke-width="3"
        />
        <line x1="263" y1="70" x2="276" y2="70" stroke="#182334" stroke-width="2.5" />
        <line x1="263" y1="84" x2="273" y2="84" stroke="#182334" stroke-width="2.5" />
        <line x1="263" y1="98" x2="276" y2="98" stroke="#182334" stroke-width="2.5" />
        <circle
          cx="269"
          cy="48"
          r="8"
          fill={repairedSet.has('gauge') ? '#3fbf84' : '#4a5c73'}
          stroke="#182334"
          stroke-width="3"
        />
      </g>
      <!-- 4. 海风无线电塔 -->
      <g class="fac" class:lit={repairedSet.has('radio')}>
        <path
          d="M352 114L365 44L378 114M357 86h16M360 66h10"
          fill="none"
          stroke="#c9d8e8"
          stroke-width="3"
          stroke-linejoin="round"
        />
        <circle
          cx="365"
          cy="38"
          r="7"
          fill={repairedSet.has('radio') ? '#ff7b6b' : '#4a5c73'}
          stroke="#182334"
          stroke-width="3"
        />
        {#if repairedSet.has('radio')}
          <path
            d="M350 32a18 18 0 0 0 0 12M380 32a18 18 0 0 1 0 12"
            fill="none"
            stroke="#ffd43b"
            stroke-width="3"
            stroke-linecap="round"
          />
        {/if}
      </g>
      <!-- 5. 防波堤水闸 -->
      <g class="fac" class:lit={repairedSet.has('gate')}>
        <rect
          x="424"
          y="64"
          width="54"
          height="50"
          rx="4"
          fill="#5e7c99"
          stroke="#182334"
          stroke-width="3"
        />
        <rect
          x="434"
          y="76"
          width="34"
          height="38"
          fill="#2c445c"
          stroke="#182334"
          stroke-width="2.5"
        />
        <circle
          cx="451"
          cy="54"
          r="7"
          fill={repairedSet.has('gate') ? '#ffd43b' : '#4a5c73'}
          stroke="#182334"
          stroke-width="3"
        />
      </g>
      <!-- 6. 码头补给水泵 -->
      <g class="fac" class:lit={repairedSet.has('pump')}>
        <rect
          x="518"
          y="70"
          width="44"
          height="44"
          rx="8"
          fill="#5aa9e6"
          stroke="#182334"
          stroke-width="3"
        />
        <path
          d="M562 84h14v30"
          fill="none"
          stroke="#c9d8e8"
          stroke-width="5"
          stroke-linecap="round"
        />
        <circle
          cx="540"
          cy="92"
          r="10"
          fill={repairedSet.has('pump') ? '#ffd43b' : '#35506b'}
          stroke="#182334"
          stroke-width="3"
        />
      </g>
    </svg>
    <div class="fac-pills">
      {#each repairTask.tickets as t, i (t.facilityId)}
        <span
          class="fac-tag"
          class:done={i < (replayed?.repaired ?? 0)}
          class:cur={i === (replayed?.ticketIndex ?? 0)}
        >
          {i < (replayed?.repaired ?? 0) ? '💡' : i === (replayed?.ticketIndex ?? 0) ? '🔧' : '⚪'}
          {t.name}
        </span>
      {/each}
    </div>
  </div>

  {#if currentTicket}
    <div class="ticket cap" class:shake onanimationend={() => (shake = false)}>
      <div class="ticket-head">
        <span class="badge-num">工单 #{(replayed?.ticketIndex ?? 0) + 1}</span>
        <h2>{currentTicket.name}</h2>
      </div>
      <p class="symptom">{currentTicket.symptom}</p>

      <div class="code-line" aria-label={`目标代码 ${currentTicket.code}`}>
        {#each [...currentTicket.code] as ch, idx (idx)}
          <span
            class="char-cap"
            class:done={idx < charIdx}
            class:cur={idx === charIdx}
            class:space={ch === ' '}
          >
            {ch === ' ' ? '␣' : ch}
          </span>
        {/each}
      </div>

      {#if expected}
        <div class="finger-guide">
          {#if expectedFingerId}
            <span class="f-pill {expectedFingerKind ?? ''}">
              用 <b>{fingerName(expectedFingerId)}</b> 按
              <code>{expected === ' ' ? '空格' : expected}</code>
            </span>
          {/if}
          {#if expectedTarget?.shift}
            <span class="f-pill shift-tip">
              {expectedTarget.shift === 'ShiftLeft'
                ? '✋ 左手小指按住 左 Shift'
                : '✋ 右手小指按住 右 Shift'}
            </span>
          {/if}
        </div>
      {/if}
    </div>
  {:else}
    <div class="ticket cap"><p role="status">港口设施全部修好亮灯啦，正在结算…</p></div>
  {/if}

  <p
    class="msg"
    class:ok={msgKind === 'ok'}
    class:bad={msgKind === 'bad'}
    class:shift={msgKind === 'shift'}
    role="status"
    aria-live="polite"
  >
    {message}
  </p>
</div>

<style>
  .repair-wrap {
    background: linear-gradient(180deg, #e2f2fc 0%, #fffdf8 100%);
    width: min(680px, 100%);
    padding: 18px 20px;
    display: grid;
    gap: 12px;
    text-align: center;
  }
  .top-bar {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
  }
  .title-pill {
    font-family: var(--f-head);
    font-weight: 400;
    font-size: 22px;
  }
  .stats {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .chip {
    background: var(--card);
    border: 2px solid var(--ink);
    border-radius: 999px;
    padding: 3px 10px;
    font-size: 14px;
    font-weight: 700;
  }
  .chip.score {
    background: #fff1b8;
  }
  .chip.shift {
    background: #dff5e8;
  }
  .timer-row {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .timer-track {
    flex: 1;
    height: 12px;
    border-radius: 999px;
    background: #dbe8f2;
    border: 2px solid var(--ink);
    overflow: hidden;
  }
  .timer-fill {
    height: 100%;
    background: var(--index);
    transition: width 0.2s linear;
  }
  .timer-fill.low {
    background: var(--pinky);
  }
  .timer-num {
    font-family: var(--f-num);
    font-weight: 700;
    min-width: 56px;
    text-align: right;
  }
  .harbor-scene {
    background: #1d2f4a;
    padding: 8px 8px 10px;
    overflow: hidden;
  }
  .harbor-scene svg {
    width: 100%;
    height: auto;
    display: block;
    border-radius: 10px;
  }
  .fac-pills {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 6px;
    margin-top: 8px;
  }
  .fac-tag {
    font-size: 12px;
    font-weight: 700;
    color: #d6e4f2;
    background: rgba(255, 255, 255, 0.12);
    padding: 2px 8px;
    border-radius: 999px;
  }
  .fac-tag.cur {
    background: #ffbe2e;
    color: var(--ink);
  }
  .fac-tag.done {
    background: #3fbf84;
    color: #fff;
  }
  .ticket {
    background: var(--card);
    padding: 18px 16px;
    display: grid;
    gap: 10px;
    justify-items: center;
  }
  .ticket.shake {
    animation: r-shake 0.28s ease;
  }
  @keyframes r-shake {
    25% {
      transform: translateX(-6px);
    }
    75% {
      transform: translateX(6px);
    }
  }
  .ticket-head {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .ticket-head h2 {
    font-family: var(--f-head);
    font-weight: 400;
    font-size: 26px;
  }
  .badge-num {
    background: var(--ring);
    border: 2px solid var(--ink);
    border-radius: 999px;
    padding: 2px 10px;
    font-weight: 700;
    font-size: 14px;
  }
  .symptom {
    color: var(--ink-soft);
    font-weight: 700;
  }
  .code-line {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 7px;
    margin: 6px 0;
  }
  .char-cap {
    min-width: 44px;
    height: 54px;
    padding: 0 8px;
    border: 3px solid var(--ink);
    border-radius: 12px;
    box-shadow: 0 4px 0 var(--ink);
    background: #f8f2e4;
    font: 700 28px/48px var(--f-type);
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }
  .char-cap.cur {
    background: #fff0a6;
    border-color: var(--index);
    transform: translateY(-2px);
  }
  .char-cap.done {
    background: #c7f2d8;
    box-shadow: 0 2px 0 var(--ink);
    transform: translateY(2px);
  }
  .finger-guide {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 8px;
  }
  .f-pill {
    border: 2px solid var(--ink);
    border-radius: 999px;
    padding: 4px 12px;
    font-size: 14px;
    font-weight: 700;
    background: #f5efe0;
  }
  .f-pill.pinky {
    background: color-mix(in srgb, var(--pinky) 28%, #fff);
  }
  .f-pill.ring {
    background: color-mix(in srgb, var(--ring) 32%, #fff);
  }
  .f-pill.middle {
    background: color-mix(in srgb, var(--middle) 28%, #fff);
  }
  .f-pill.index {
    background: color-mix(in srgb, var(--index) 25%, #fff);
  }
  .f-pill.thumb {
    background: color-mix(in srgb, var(--thumb) 28%, #fff);
  }
  .f-pill.shift-tip {
    background: #ffe3b8;
  }
  .msg {
    font-weight: 700;
    min-height: 1.5em;
    color: var(--ink-soft);
  }
  .msg.ok {
    color: var(--good);
  }
  .msg.bad {
    color: var(--bad);
  }
  .msg.shift {
    color: #c26a00;
  }
  .still,
  .still * {
    animation: none !important;
    transition: none !important;
  }
  @media (prefers-reduced-motion: reduce) {
    .ticket.shake,
    .timer-fill {
      animation: none;
      transition: none;
    }
  }
  @media (max-width: 520px) {
    .repair-wrap {
      padding: 14px 12px;
    }
    .char-cap {
      min-width: 34px;
      height: 44px;
      font-size: 22px;
      line-height: 38px;
    }
  }
</style>
