<!-- 港口报修界面：海岛夜港 SVG 亮灯 + 故障牌编码录入 + 对侧 Shift 实时提示。 -->
<script lang="ts">
  import { onMount } from 'svelte';
  import { prefersReducedMotion } from 'svelte/motion';
  import { attachKeyboard, type KeyInput } from '../../input/keyboard';
  import { fingerFor, fingerIdFor, fingerName, keyFor } from '../../engine/fingers';
  import { beep } from '../../audio/sound';
  import { app } from '../../ui/state.svelte';
  import ActivityEmblem from '../ActivityEmblem.svelte';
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

<div class="rp-wrap cap" class:still={reducedMotion}>
  <header class="rp-hud">
    <div class="rp-brand">
      <span class="rp-emblem"><ActivityEmblem id="repair" size={34} /></span>
      <strong class="rp-title">港口抢修指挥台</strong>
    </div>
    <div class="rp-chips" aria-label="抢修进度与得分">
      <span class="rp-chip">
        已修 <b class="rp-num">{replayed?.repaired ?? 0}/{repairTask.tickets.length}</b>
      </span>
      <span class="rp-chip rp-chip-score">
        <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
          <path
            d="m10 2 2.4 5 5.4.8-4 3.8 1 5.4-4.8-2.6L5.2 17l1-5.4-4-3.8 5.4-.8Z"
            fill="var(--ring)"
            stroke="#2a2838"
            stroke-width="2"
            stroke-linejoin="round"
          />
        </svg>
        <b class="rp-num">{replayed?.score ?? 0}</b> 分
      </span>
      <span class="rp-chip rp-chip-shift">
        对侧 Shift <b class="rp-num">×{replayed?.goodShifts ?? 0}</b>
      </span>
      <span
        class="rp-chip rp-chip-time"
        class:low={seconds <= 20}
        aria-label={`剩余 ${seconds} 秒`}
      >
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
        <b class="rp-num">{seconds}s</b>
      </span>
    </div>
  </header>

  <div class="rp-timer-bar" aria-hidden="true">
    <div class="rp-timer-fill" class:low={seconds <= 20} style:width="{timePct}%"></div>
  </div>

  <!-- 港口夜景点灯全景 SVG：修好哪台设施，对应建筑立即亮灯 -->
  <div class="rp-harbor-stage cap" aria-label={`港口已亮灯 ${replayed?.repaired ?? 0} 处`}>
    <svg viewBox="0 0 600 162" role="img" aria-hidden="true" class="rp-harbor-svg">
      <defs>
        <linearGradient id="rp-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#192a46" />
          <stop offset="100%" stop-color="#2a4e76" />
        </linearGradient>
      </defs>
      <rect width="600" height="122" fill="url(#rp-sky)" />
      <!-- 夜空弯月与星星 -->
      <path d="M558 18a12 12 0 1 0 10 18 10 10 0 1 1-10-18Z" fill="#ffe89e" />
      <g class="rp-stars" fill="#fff4c4">
        <circle cx="110" cy="20" r="2" />
        <circle cx="215" cy="15" r="2.2" />
        <circle cx="310" cy="24" r="1.8" />
        <circle cx="430" cy="16" r="2.4" />
        <circle cx="496" cy="26" r="1.8" />
      </g>
      <rect y="122" width="600" height="40" fill="#1e5772" />
      <path
        d="M0 136q25-6 50 0t50 0t50 0t50 0t50 0t50 0t50 0t50 0t50 0t50 0t50 0t50 0"
        fill="none"
        stroke="#70c6dc"
        stroke-width="3"
        opacity="0.55"
      />
      <path
        d="M15 150q25-5 50 0t50 0t50 0t50 0t50 0t50 0t50 0t50 0t50 0t50 0t50 0"
        fill="none"
        stroke="#9fe0ef"
        stroke-width="2"
        opacity="0.35"
      />
      <!-- 1. 灯塔探照灯 -->
      <g class="rp-fac" class:lit={repairedSet.has('lighthouse')}>
        {#if repairedSet.has('lighthouse')}
          <polygon class="rp-beam" points="62,46 158,20 158,68" fill="#ffe066" opacity="0.38" />
        {/if}
        <path d="M46 122L53 56h18l7 66z" fill="#e6edf5" stroke="#182334" stroke-width="3" />
        <path d="M49.5 92h25M51 74h22" stroke="#ee5a4f" stroke-width="5" />
        <rect
          x="49"
          y="42"
          width="26"
          height="14"
          rx="3"
          fill={repairedSet.has('lighthouse') ? '#ffd43b' : '#4a5c73'}
          stroke="#182334"
          stroke-width="3"
        />
        <path d="M47 42l15-12 15 12z" fill="#ff7b6b" stroke="#182334" stroke-width="3" />
      </g>
      <!-- 2. 码头大吊车 -->
      <g class="rp-fac" class:lit={repairedSet.has('crane')}>
        <rect
          x="135"
          y="80"
          width="32"
          height="42"
          rx="3"
          fill="#4f6d8c"
          stroke="#182334"
          stroke-width="3"
        />
        <path
          d="M150 80L188 40L218 52"
          fill="none"
          stroke="#ffbe2e"
          stroke-width="5"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
        <line x1="210" y1="50" x2="210" y2="84" stroke="#e6edf5" stroke-width="2.5" />
        <circle
          cx="151"
          cy="96"
          r="6"
          fill={repairedSet.has('crane') ? '#ffd43b' : '#2d3f54'}
          stroke="#182334"
          stroke-width="2.5"
        />
      </g>
      <!-- 3. 潮汐水尺表 -->
      <g class="rp-fac" class:lit={repairedSet.has('gauge')}>
        <rect
          x="255"
          y="66"
          width="28"
          height="56"
          rx="5"
          fill="#d9eef7"
          stroke="#182334"
          stroke-width="3"
        />
        <line x1="263" y1="78" x2="276" y2="78" stroke="#182334" stroke-width="2.5" />
        <line x1="263" y1="92" x2="273" y2="92" stroke="#182334" stroke-width="2.5" />
        <line x1="263" y1="106" x2="276" y2="106" stroke="#182334" stroke-width="2.5" />
        <circle
          cx="269"
          cy="56"
          r="8"
          fill={repairedSet.has('gauge') ? '#3fbf84' : '#4a5c73'}
          stroke="#182334"
          stroke-width="3"
        />
      </g>
      <!-- 4. 海风无线电塔 -->
      <g class="rp-fac" class:lit={repairedSet.has('radio')}>
        <path
          d="M352 122L365 52L378 122M357 94h16M360 74h10"
          fill="none"
          stroke="#c9d8e8"
          stroke-width="3"
          stroke-linejoin="round"
        />
        <circle
          cx="365"
          cy="46"
          r="7"
          fill={repairedSet.has('radio') ? '#ff7b6b' : '#4a5c73'}
          stroke="#182334"
          stroke-width="3"
        />
        {#if repairedSet.has('radio')}
          <path
            class="rp-radio-wave"
            d="M350 40a18 18 0 0 0 0 12M380 40a18 18 0 0 1 0 12"
            fill="none"
            stroke="#ffd43b"
            stroke-width="3"
            stroke-linecap="round"
          />
        {/if}
      </g>
      <!-- 5. 防波堤水闸 -->
      <g class="rp-fac" class:lit={repairedSet.has('gate')}>
        <rect
          x="424"
          y="72"
          width="54"
          height="50"
          rx="4"
          fill="#5e7c99"
          stroke="#182334"
          stroke-width="3"
        />
        <rect
          x="434"
          y="84"
          width="34"
          height="38"
          fill="#2c445c"
          stroke="#182334"
          stroke-width="2.5"
        />
        <circle
          cx="451"
          cy="62"
          r="7"
          fill={repairedSet.has('gate') ? '#ffd43b' : '#4a5c73'}
          stroke="#182334"
          stroke-width="3"
        />
      </g>
      <!-- 6. 码头补给水泵 -->
      <g class="rp-fac" class:lit={repairedSet.has('pump')}>
        <rect
          x="518"
          y="78"
          width="44"
          height="44"
          rx="8"
          fill="#5aa9e6"
          stroke="#182334"
          stroke-width="3"
        />
        <path
          d="M562 92h14v30"
          fill="none"
          stroke="#c9d8e8"
          stroke-width="5"
          stroke-linecap="round"
        />
        <circle
          cx="540"
          cy="100"
          r="10"
          fill={repairedSet.has('pump') ? '#ffd43b' : '#35506b'}
          stroke="#182334"
          stroke-width="3"
        />
      </g>
    </svg>
    <div class="rp-fac-pills">
      {#each repairTask.tickets as t, i (t.facilityId)}
        {@const done = i < (replayed?.repaired ?? 0)}
        {@const cur = i === (replayed?.ticketIndex ?? 0)}
        <span class="rp-fac-tag" class:done class:cur>
          <span class="rp-led" aria-hidden="true"></span>
          {t.name}
        </span>
      {/each}
    </div>
  </div>

  {#if currentTicket}
    <div class="rp-ticket cap" class:shake onanimationend={() => (shake = false)}>
      <div class="rp-ticket-head">
        <span class="rp-badge-num">工单 #{(replayed?.ticketIndex ?? 0) + 1}</span>
        <h2>{currentTicket.name}</h2>
      </div>
      <p class="rp-symptom">{currentTicket.symptom}</p>

      <div
        class="rp-code-line"
        style:--n={Math.max(1, [...currentTicket.code].length)}
        aria-label={`目标代码 ${currentTicket.code}`}
      >
        {#each [...currentTicket.code] as ch, idx (idx)}
          <span
            class="rp-char-cap"
            class:done={idx < charIdx}
            class:cur={idx === charIdx}
            class:space={ch === ' '}
          >
            {ch === ' ' ? '␣' : ch}
          </span>
        {/each}
      </div>

      {#if expected}
        <div class="rp-finger-guide">
          {#if expectedFingerId}
            <span class="rp-f-pill {expectedFingerKind ?? ''}">
              用 <b>{fingerName(expectedFingerId)}</b> 按
              <code>{expected === ' ' ? '空格' : expected}</code>
            </span>
          {/if}
          {#if expectedTarget?.shift}
            <span class="rp-f-pill rp-shift-tip">
              {expectedTarget.shift === 'ShiftLeft'
                ? '左手小指按住 左 Shift'
                : '右手小指按住 右 Shift'}
            </span>
          {/if}
        </div>
      {/if}
    </div>
  {:else}
    <div class="rp-ticket cap rp-done-box">
      <ActivityEmblem id="repair" size={48} />
      <p role="status">港口设施全部修好亮灯啦，正在结算…</p>
    </div>
  {/if}

  <div class="rp-callout-wrap" role="status" aria-live="polite">
    <div
      class="rp-callout"
      class:ok={msgKind === 'ok'}
      class:bad={msgKind === 'bad'}
      class:shift={msgKind === 'shift'}
    >
      <span class="rp-callout-ico" aria-hidden="true">
        {#if msgKind === 'ok'}
          <svg viewBox="0 0 20 20" width="18" height="18">
            <circle cx="10" cy="10" r="8" fill="var(--good)" stroke="#2a2838" stroke-width="2" />
            <path
              d="M6.5 10.5l2.3 2.3 4.8-5"
              fill="none"
              stroke="#fff"
              stroke-width="2.2"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
        {:else if msgKind === 'bad'}
          <svg viewBox="0 0 20 20" width="18" height="18">
            <circle cx="10" cy="10" r="8" fill="var(--bad)" stroke="#2a2838" stroke-width="2" />
            <path
              d="M10 6v4.5M10 13.5h.01"
              fill="none"
              stroke="#fff"
              stroke-width="2.4"
              stroke-linecap="round"
            />
          </svg>
        {:else if msgKind === 'shift'}
          <svg viewBox="0 0 20 20" width="18" height="18">
            <path
              d="M10 3l7 7h-4v7H7v-7H3Z"
              fill="var(--ring)"
              stroke="#2a2838"
              stroke-width="2"
              stroke-linejoin="round"
            />
          </svg>
        {:else}
          <svg viewBox="0 0 20 20" width="18" height="18">
            <circle
              cx="10"
              cy="10"
              r="8"
              fill="var(--act-deep)"
              stroke="#2a2838"
              stroke-width="2"
            />
            <path
              d="M10 9v4.5M10 6.2h.01"
              fill="none"
              stroke="#fff"
              stroke-width="2.2"
              stroke-linecap="round"
            />
          </svg>
        {/if}
      </span>
      <span>{message}</span>
    </div>
  </div>
</div>

<style>
  .rp-wrap {
    background: linear-gradient(
      180deg,
      color-mix(in srgb, var(--act-tint, #d3e5ff) 62%, #fff) 0%,
      var(--card) 100%
    );
    width: min(860px, 100%);
    padding: 18px 22px 22px;
    border-radius: 26px;
    display: grid;
    gap: 14px;
    text-align: center;
  }
  .rp-hud {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 10px;
  }
  .rp-brand {
    display: inline-flex;
    align-items: center;
    gap: 10px;
  }
  .rp-emblem {
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    border: 2.5px solid var(--ink);
    border-radius: 14px;
    background: var(--act-tint, #d3e5ff);
    box-shadow: 0 3px 0 var(--ink);
    flex: none;
  }
  .rp-title {
    font-family: var(--f-head);
    font-weight: 400;
    font-size: clamp(20px, 2.8vw, 25px);
  }
  .rp-chips {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }
  .rp-chip {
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
  .rp-num {
    font-family: var(--f-num);
    font-weight: 800;
    font-size: 17px;
    line-height: 1;
  }
  .rp-chip-score {
    background: color-mix(in srgb, var(--ring) 28%, #fff);
  }
  .rp-chip-shift {
    background: color-mix(in srgb, var(--good) 20%, #fff);
  }
  .rp-chip-time.low {
    background: color-mix(in srgb, var(--bad) 18%, #fff);
    color: var(--bad);
  }
  .rp-timer-bar {
    height: 12px;
    border-radius: 999px;
    background: color-mix(in srgb, var(--act-tint, #d3e5ff) 55%, #fff);
    border: 2.5px solid var(--ink);
    overflow: hidden;
  }
  .rp-timer-fill {
    height: 100%;
    background: var(--act-deep, #3a7bd5);
    border-radius: 999px;
    transition: width 0.2s linear;
  }
  .rp-timer-fill.low {
    background: var(--bad);
  }

  /* ---------- 夜港亮灯舞台 ---------- */
  .rp-harbor-stage {
    background: #192a46;
    border-radius: 22px;
    padding: 10px 10px 12px;
    overflow: hidden;
  }
  .rp-harbor-svg {
    width: 100%;
    height: auto;
    display: block;
    border-radius: 14px;
  }
  .rp-stars {
    animation: rp-twinkle 3.2s ease-in-out infinite alternate;
  }
  .rp-radio-wave {
    animation: rp-pulse 1.5s ease-in-out infinite alternate;
  }
  @keyframes rp-twinkle {
    to {
      opacity: 0.45;
    }
  }
  @keyframes rp-pulse {
    to {
      opacity: 0.3;
    }
  }
  .rp-fac-pills {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 7px;
    margin-top: 10px;
  }
  .rp-fac-tag {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 13px;
    font-weight: 700;
    color: #dbe8f8;
    background: rgba(255, 255, 255, 0.12);
    border: 1.5px solid rgba(255, 255, 255, 0.22);
    padding: 3px 10px;
    border-radius: 999px;
  }
  .rp-led {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: #6c84a1;
    border: 1.5px solid #182334;
    flex: none;
  }
  .rp-fac-tag.cur {
    background: var(--ring);
    border-color: var(--ink);
    color: var(--ink);
  }
  .rp-fac-tag.cur .rp-led {
    background: var(--act-deep, #3a7bd5);
  }
  .rp-fac-tag.done {
    background: var(--good);
    border-color: var(--ink);
    color: #fff;
  }
  .rp-fac-tag.done .rp-led {
    background: #fff4b0;
  }

  /* ---------- 故障工单卡 ---------- */
  .rp-ticket {
    width: 100%;
    min-width: 0;
    container-type: inline-size;
    background: var(--card);
    border-radius: 22px;
    padding: 20px 20px 22px;
    display: grid;
    gap: 12px;
    justify-items: center;
    border-top: 8px solid var(--act-deep, #3a7bd5);
  }
  .rp-ticket.shake {
    animation: rp-shake 0.28s ease;
  }
  @keyframes rp-shake {
    25% {
      transform: translateX(-7px);
    }
    75% {
      transform: translateX(7px);
    }
  }
  .rp-ticket-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 10px;
  }
  .rp-ticket-head h2 {
    font-family: var(--f-head);
    font-weight: 400;
    font-size: clamp(24px, 3.6vw, 30px);
  }
  .rp-badge-num {
    background: var(--act-deep, #3a7bd5);
    color: #fff;
    border: 2px solid var(--ink);
    border-radius: 999px;
    padding: 3px 12px;
    font-family: var(--f-num);
    font-weight: 800;
    font-size: 14px;
  }
  .rp-symptom {
    color: var(--ink-soft);
    font-size: 16px;
    font-weight: 700;
  }

  /* ---------- 加大打字字格 + 按字符数容器自适应 ---------- */
  .rp-code-line {
    width: 100%;
    --cap-gap: clamp(3px, calc((100cqi - 4px - var(--n, 8) * 36px) / max(1, var(--n, 8) - 1)), 8px);
    --cap-w: clamp(
      26px,
      calc((100cqi - 4px - (var(--n, 8) - 1) * var(--cap-gap)) / var(--n, 8)),
      56px
    );
    --cap-h: clamp(42px, calc(var(--cap-w) * 1.26), 68px);
    --cap-fs: clamp(20px, calc(var(--cap-w) * 0.76), 38px);
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: var(--cap-gap);
    margin: 6px 0 8px;
  }
  .rp-char-cap {
    position: relative;
    flex: 0 0 var(--cap-w);
    width: var(--cap-w);
    height: var(--cap-h);
    padding: 0;
    border: clamp(2px, calc(var(--cap-w) * 0.08), var(--bw)) solid var(--ink);
    border-radius: clamp(8px, calc(var(--cap-w) * 0.27), 15px);
    box-shadow: 0 clamp(3px, calc(var(--cap-w) * 0.09), 5px) 0 var(--ink);
    background: var(--paper);
    font: 700 var(--cap-fs) / 1 var(--f-type);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    transition: transform 0.12s ease;
  }
  .rp-char-cap.cur {
    z-index: 1;
    background: color-mix(in srgb, var(--act-tint, #d3e5ff) 88%, #fff);
    border-color: var(--act-deep, #3a7bd5);
    box-shadow:
      0 clamp(4px, calc(var(--cap-w) * 0.11), 6px) 0 var(--act-deep, #3a7bd5),
      0 0 0 clamp(2px, calc(var(--cap-w) * 0.075), 4px)
        color-mix(in srgb, var(--act-deep, #3a7bd5) 26%, transparent);
    transform: translateY(-4px);
    color: var(--ink);
  }
  .rp-char-cap.cur::after {
    content: '';
    position: absolute;
    left: clamp(4px, 18%, 11px);
    right: clamp(4px, 18%, 11px);
    bottom: clamp(3px, 9%, 6px);
    height: clamp(3px, 7%, 4px);
    border-radius: 99px;
    background: var(--act-deep, #3a7bd5);
    animation: rp-blink 0.95s steps(2) infinite;
  }
  .rp-char-cap.done {
    background: color-mix(in srgb, var(--good) 26%, #fff);
    box-shadow: 0 2px 0 var(--ink);
    transform: translateY(2px);
  }
  .rp-char-cap.space {
    border-style: dashed;
  }
  @keyframes rp-blink {
    50% {
      opacity: 0.2;
    }
  }
  .rp-finger-guide {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 8px;
  }
  .rp-f-pill {
    border: 2px solid var(--ink);
    border-radius: 999px;
    padding: 5px 14px;
    font-size: 14px;
    font-weight: 700;
    background: var(--paper);
  }
  .rp-f-pill code {
    font-family: var(--f-type);
    font-size: 16px;
    font-weight: 700;
    margin-left: 2px;
  }
  .rp-f-pill.pinky {
    background: color-mix(in srgb, var(--pinky) 26%, #fff);
  }
  .rp-f-pill.ring {
    background: color-mix(in srgb, var(--ring) 32%, #fff);
  }
  .rp-f-pill.middle {
    background: color-mix(in srgb, var(--middle) 26%, #fff);
  }
  .rp-f-pill.index {
    background: color-mix(in srgb, var(--index) 24%, #fff);
  }
  .rp-f-pill.thumb {
    background: color-mix(in srgb, var(--thumb) 26%, #fff);
  }
  .rp-f-pill.rp-shift-tip {
    background: color-mix(in srgb, var(--act-tint, #d3e5ff) 85%, #fff);
    border-color: var(--act-deep, #3a7bd5);
  }
  .rp-done-box {
    padding: 28px 16px;
    font-family: var(--f-head);
    font-size: 22px;
  }

  /* ---------- 气泡提示 ---------- */
  .rp-callout-wrap {
    display: flex;
    justify-content: center;
    padding-top: 4px;
  }
  .rp-callout {
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: 8px;
    max-width: 100%;
    padding: 9px 18px;
    border: 2.5px solid var(--ink);
    border-radius: 18px;
    background: color-mix(in srgb, var(--act-tint, #d3e5ff) 45%, #fff);
    box-shadow: 0 3px 0 var(--ink);
    font-size: 15px;
    font-weight: 700;
    color: var(--ink);
    text-align: left;
  }
  .rp-callout::before {
    content: '';
    position: absolute;
    top: -10px;
    left: 50%;
    transform: translateX(-50%);
    width: 0;
    height: 0;
    border-left: 9px solid transparent;
    border-right: 9px solid transparent;
    border-bottom: 9px solid var(--ink);
  }
  .rp-callout::after {
    content: '';
    position: absolute;
    top: -6px;
    left: 50%;
    transform: translateX(-50%);
    width: 0;
    height: 0;
    border-left: 7px solid transparent;
    border-right: 7px solid transparent;
    border-bottom: 7px solid color-mix(in srgb, var(--act-tint, #d3e5ff) 45%, #fff);
  }
  .rp-callout-ico {
    display: inline-flex;
    flex: none;
  }
  .rp-callout.ok {
    background: color-mix(in srgb, var(--good) 20%, #fff);
    color: #16653b;
  }
  .rp-callout.ok::after {
    border-bottom-color: color-mix(in srgb, var(--good) 20%, #fff);
  }
  .rp-callout.bad {
    background: color-mix(in srgb, var(--bad) 15%, #fff);
    border-color: var(--bad);
    box-shadow: 0 3px 0 var(--bad);
    color: #a91e27;
  }
  .rp-callout.bad::before {
    border-bottom-color: var(--bad);
  }
  .rp-callout.bad::after {
    border-bottom-color: color-mix(in srgb, var(--bad) 15%, #fff);
  }
  .rp-callout.shift {
    background: color-mix(in srgb, var(--ring) 30%, #fff);
    color: #7c4700;
  }
  .rp-callout.shift::after {
    border-bottom-color: color-mix(in srgb, var(--ring) 30%, #fff);
  }

  .still,
  .still * {
    animation: none !important;
    transition: none !important;
  }
  @media (prefers-reduced-motion: reduce) {
    .rp-ticket.shake,
    .rp-char-cap.cur::after,
    .rp-stars,
    .rp-radio-wave,
    .rp-timer-fill {
      animation: none;
      transition: none;
    }
  }
  @media (max-width: 560px) {
    .rp-wrap {
      padding: 14px 10px 16px;
    }
    .rp-ticket {
      padding: 16px 8px 18px;
    }
  }
</style>
