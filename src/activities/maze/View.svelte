<!-- 网格、指令编辑器和安全点。迷宫状态始终从存档里的指令重放。by AI.Coding -->
<script lang="ts">
  import { untrack } from 'svelte';
  import { beep } from '../../audio/sound';
  import { app } from '../../ui/state.svelte';
  import ActivityEmblem from '../ActivityEmblem.svelte';
  import type { ActivityViewProps } from '../types';
  import { ahead, DIRECTIONS, MAX_CODE, parseProgram } from './commands';
  import {
    MAZE_MS,
    MAX_PROGRAMS,
    nextDirection,
    readMaze,
    walkable,
    walkProgram,
    type MazeTask,
    type Programs,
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
  const maze = $derived(task as MazeTask);
  const saved = $derived(
    Array.isArray(checkpoint) ? null : (checkpoint as { programs: Programs; code: string } | null),
  );
  const programs = $derived(
    Array.isArray(checkpoint) ? (checkpoint as Programs) : (saved?.programs ?? []),
  );
  const code = $derived(saved?.code ?? '');
  const run = $derived(readMaze(maze, programs, programs.at(-1)?.[0] ?? 0, activityVer === 1));
  const walk = $derived(run?.walk);
  const done = $derived(run?.done ?? false);
  const level = $derived(run?.level ?? 0);
  const island = $derived(maze.islands[Math.min(level, maze.islands.length - 1)]!);
  const seconds = $derived(Math.ceil((MAZE_MS - elapsedMs) / 1000));
  const syntax = $derived(code.trim() ? parseProgram(code, false, activityVer === 1) : null);
  const hasError = $derived(Boolean(syntax && 'error' in syntax));
  const place = $derived(
    walk &&
      `第 ${walk.pose.y + 1} 行第 ${walk.pose.x + 1} 列，朝${DIRECTIONS[walk.pose.facing]?.label}，前方${walkable(island, ahead(walk.pose)) ? '能走' : '是海水'}。`,
  );
  let note = $state('');
  let clue = $state('');

  /** 保留未执行的半条指令，续玩时仍在原位编辑。 */
  function edit(event: Event) {
    if (paused) return;
    note = '';
    update({ programs, code: (event.currentTarget as HTMLTextAreaElement).value });
  }

  /** 只提交成功执行的原始指令，走不通就保留在编辑器里。 */
  function runCode() {
    if (paused || !walk || elapsedMs >= MAZE_MS || programs.length >= MAX_PROGRAMS) return;
    const proposed = walkProgram(island, walk, code, activityVer === 1);
    if ('error' in proposed) {
      note = proposed.error;
      return;
    }
    const at = time();
    const next: Programs = [...programs, [at, code]];
    const replay = readMaze(maze, next, at, activityVer === 1);
    if (!replay) {
      note = '等一下，再让小八出发。';
      return;
    }
    clue = '';
    if (proposed.walk.arrived) {
      note = '这一座岛的星星都找到了！';
      beep('pop');
    } else if (proposed.walk.collected.length > walk.collected.length) {
      note = '捡到星星啦！';
      beep('ok');
    } else {
      note = '小八走好啦。';
    }
    if (replay.done) finish(next);
    else update({ programs: next, code: '' }, true);
  }

  /** 键盘可以直接从编辑器提交，回车仍可用来换行。 */
  function submitShortcut(event: KeyboardEvent) {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && !event.isComposing) {
      event.preventDefault();
      runCode();
    }
  }

  /** 每秒可以在指令之间安全存档，最后只提交已执行的指令。 */
  $effect(() => {
    if (!paused && (seconds === 0 || done)) finish(programs);
    else if (seconds > 0)
      untrack(() => {
        if (!paused) update({ programs, code }, true);
      });
  });
</script>

<div class="cap mz-wrap" class:still={app.profile?.settings.animations === false}>
  <header class="mz-hud">
    <div class="mz-brand">
      <span class="mz-emblem"><ActivityEmblem id="maze" size={34} /></span>
      <strong class="mz-title">小八走迷宫</strong>
    </div>
    <div class="mz-chips" aria-label="探索进度与时间">
      <span class="mz-chip mz-chip-island">
        岛屿 <b class="mz-num">{Math.min(level + 1, maze.islands.length)}/{maze.islands.length}</b>
      </span>
      <span class="mz-chip mz-chip-star">
        <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
          <path
            d="m10 2 2.4 5 5.4.8-4 3.8 1 5.4-4.8-2.6L5.2 17l1-5.4-4-3.8 5.4-.8Z"
            fill="var(--ring)"
            stroke="#2a2838"
            stroke-width="2"
            stroke-linejoin="round"
          />
        </svg>
        星星 <b class="mz-num">{walk?.collected.length ?? 0}/{island.stars.length}</b>
      </span>
      <span class="mz-chip mz-chip-time" class:low={seconds <= 20}>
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
        剩余 <b class="mz-num">{seconds}</b> 秒
      </span>
    </div>
  </header>

  <div class="mz-explore">
    <section class="mz-map-stage" aria-label="海岛迷宫地图">
      <div class="mz-map-head" aria-hidden="true">
        <span class="mz-chart-tag">海岛航图</span>
        <svg viewBox="0 0 24 24" width="22" height="22">
          <circle cx="12" cy="12" r="9.5" fill="#fffdf8" stroke="#2a2838" stroke-width="2.2" />
          <path
            d="M12 5l2.4 6.2L12 19l-2.4-7.8Z"
            fill="var(--act-deep)"
            stroke="#2a2838"
            stroke-width="1.5"
            stroke-linejoin="round"
          />
          <circle cx="12" cy="12" r="2" fill="#fffdf8" />
        </svg>
      </div>

      <svg
        class="mz-map-svg"
        viewBox={`0 0 ${island.size * 44} ${island.size * 44}`}
        aria-hidden="true"
      >
        {#each island.floor as land, i (i)}
          {@const x = (i % island.size) * 44}
          {@const y = Math.floor(i / island.size) * 44}
          <g transform={`translate(${x} ${y})`}>
            {#if land}
              <rect
                x="2.5"
                y="2.5"
                width="39"
                height="39"
                rx="8"
                fill={i === island.exit ? '#b8ebc5' : '#fcebbd'}
                stroke="#2a2838"
                stroke-width="2.4"
              />
              <path
                d="M8 7h28"
                stroke="#fffdf8"
                stroke-width="2.2"
                stroke-linecap="round"
                opacity="0.6"
              />
              {#if island.stars.includes(i) && !walk?.collected.includes(i)}
                <path
                  d="M22 8l4 9 10 1-8 7 3 10-9-5-9 5 3-10-8-7 10-1z"
                  fill="var(--ring)"
                  stroke="#2a2838"
                  stroke-width="2.2"
                  stroke-linejoin="round"
                />
              {:else if i === island.exit}
                <path
                  d="M15 35V10h15l-5 6 5 6H15"
                  fill="var(--pinky)"
                  stroke="#2a2838"
                  stroke-width="2.2"
                  stroke-linejoin="round"
                />
              {/if}
            {:else}
              <path
                d="M7 23q7-5 14 0t14 0"
                stroke="#3997a3"
                stroke-width="2.2"
                fill="none"
                stroke-linecap="round"
                opacity="0.75"
              />
            {/if}
          </g>
        {/each}
        {#if walk}
          {@const cx = walk.pose.x * 44 + 22}
          {@const cy = walk.pose.y * 44 + 22}
          <g transform={`translate(${cx} ${cy})`}>
            <path
              d="M-12 4q-4 3-3 8 3 5 8 0 4 5 8 0 5 5 8-1 5 2 6-3l-3-6q1-14-12-14T-12 4z"
              fill="#c4a6f3"
              stroke="#2a2838"
              stroke-width="2.2"
            />
            <circle cx="-4" cy="1" r="1.8" fill="#2a2838" />
            <circle cx="4" cy="1" r="1.8" fill="#2a2838" />
            <path
              d="M-5-13 0-20l5 7z"
              fill="#ff7b6b"
              stroke="#2a2838"
              stroke-width="1.8"
              stroke-linejoin="round"
              transform={`rotate(${walk.pose.facing * 90})`}
            />
          </g>
        {/if}
      </svg>

      <p class="mz-place" role="status">
        星星 {walk?.collected.length ?? 0} / {island.stars.length} · {place}
      </p>
    </section>

    <form
      class="mz-console cap"
      onsubmit={(event) => {
        event.preventDefault();
        runCode();
      }}
    >
      <div class="mz-console-head">
        <label for="maze-code">给小八写指令</label>
        <span class="mz-shortcut-hint">Ctrl/⌘ + ⏎ 出发</span>
      </div>

      <textarea
        id="maze-code"
        class="mz-editor"
        value={code}
        oninput={edit}
        onkeydown={submitShortcut}
        maxlength={MAX_CODE}
        rows="3"
        lang="en"
        autocomplete="off"
        autocapitalize="off"
        spellcheck="false"
        aria-describedby="maze-syntax"
        placeholder="go 2"></textarea>

      {#if activityVer > 1}
        <div class="mz-quick-grid" aria-label="快捷输入指令">
          {#each ['go', 'turn left', 'turn right', 'turn back', 'jump', 'repeat 2 go'] as command (command)}
            <button
              type="button"
              class="cap btn small mz-cmd-btn"
              onclick={() =>
                update({ programs, code: `${code} ${command}`.trim().slice(0, MAX_CODE) })}
            >
              {command}
            </button>
          {/each}
        </div>
      {/if}

      <p id="maze-syntax" class="mz-note" class:err={hasError} role="status">
        {note || (syntax && 'error' in syntax ? syntax.error : '捡齐星星，再走到小旗子。')}
      </p>

      <div class="mz-actions">
        <button
          class="cap btn primary mz-go-btn"
          disabled={!code.trim() || programs.length >= MAX_PROGRAMS}
        >
          出发
        </button>
        <button
          class="cap btn mz-tip-btn"
          type="button"
          onclick={() => {
            if (walk) clue = nextDirection(island, walk);
          }}
        >
          下一步提示
        </button>
      </div>

      {#if clue}
        <p class="mz-clue" role="status">试试 <code>{clue}</code></p>
      {/if}
      {#if programs.length >= MAX_PROGRAMS}
        <button type="button" class="cap btn" onclick={() => finish(programs)}>
          指令用完了，结算
        </button>
      {/if}
    </form>
  </div>

  <dl class="mz-guide">
    <div>
      <dt><code>go</code> / <code>go 3</code></dt>
      <dd>向前走一格或三格</dd>
    </div>
    <div>
      <dt><code>turn left</code> / <code>turn right</code> / <code>turn back</code></dt>
      <dd>向左转、向右转或掉头</dd>
    </div>
    <div>
      <dt><code>jump</code></dt>
      <dd>跳到前面第二格</dd>
    </div>
    <div>
      <dt><code>repeat 2 go</code></dt>
      <dd>重复两次向前走</dd>
    </div>
  </dl>

  <div class="mz-footer">
    <button
      type="button"
      class="cap btn small mz-draw-btn"
      onclick={() => (app.route = { name: 'activity', id: 'maze-draw' })}
    >
      <ActivityEmblem id="maze-draw" size={24} />
      去自由画图
    </button>
  </div>
</div>

<style>
  .mz-wrap {
    width: min(860px, 100%);
    padding: 18px 22px 22px;
    border-radius: 26px;
    display: grid;
    gap: 16px;
    background: linear-gradient(
      180deg,
      color-mix(in srgb, var(--act-tint, #d6f1d9) 68%, #fff) 0%,
      var(--card) 100%
    );
  }
  .mz-hud {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    align-items: center;
    justify-content: space-between;
  }
  .mz-brand {
    display: inline-flex;
    align-items: center;
    gap: 10px;
  }
  .mz-emblem {
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    border: 2.5px solid var(--ink);
    border-radius: 14px;
    background: var(--act-tint, #d6f1d9);
    box-shadow: 0 3px 0 var(--ink);
    flex: none;
  }
  .mz-title {
    font-family: var(--f-head);
    font-weight: 400;
    font-size: clamp(20px, 2.8vw, 25px);
  }
  .mz-chips {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }
  .mz-chip {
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
  .mz-num {
    font-family: var(--f-num);
    font-weight: 800;
    font-size: 17px;
    line-height: 1;
  }
  .mz-chip-island {
    background: color-mix(in srgb, var(--act-tint, #d6f1d9) 75%, #fff);
  }
  .mz-chip-star {
    background: color-mix(in srgb, var(--ring) 28%, #fff);
  }
  .mz-chip-time.low {
    background: color-mix(in srgb, var(--bad) 18%, #fff);
    color: var(--bad);
  }

  /* ---------- 双栏主舞台（<=720px 单栏） ---------- */
  .mz-explore {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.05fr);
    gap: 16px;
    align-items: stretch;
  }
  .mz-map-stage {
    border: var(--bw) solid var(--ink);
    border-radius: 22px;
    padding: 12px 14px 14px;
    display: grid;
    align-content: start;
    gap: 10px;
    background:
      repeating-linear-gradient(
        -35deg,
        transparent 0 22px,
        color-mix(in srgb, #fff 24%, transparent) 22px 30px
      ),
      var(--act-tint, #d6f1d9);
    box-shadow: 0 5px 0 var(--ink);
  }
  .mz-map-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .mz-chart-tag {
    padding: 2px 12px;
    border-radius: 999px;
    border: 2px solid var(--ink);
    background: var(--card);
    font-family: var(--f-head);
    font-size: 15px;
  }
  .mz-map-svg {
    display: block;
    width: 100%;
    max-width: 340px;
    margin-inline: auto;
    background: linear-gradient(180deg, #bcebf0 0%, #96dce4 100%);
    border: var(--bw) solid var(--ink);
    border-radius: 16px;
    box-shadow: 0 4px 0 color-mix(in srgb, var(--ink) 25%, transparent);
  }
  .mz-place {
    padding: 7px 12px;
    border: 2px solid var(--ink);
    border-radius: 14px;
    background: var(--card);
    font-size: 13.5px;
    font-weight: 700;
    color: var(--ink);
    line-height: 1.4;
  }

  /* ---------- 右侧指令控制台 ---------- */
  .mz-console {
    background: var(--card);
    border-radius: 22px;
    border-top: 8px solid var(--act-deep, #37a067);
    padding: 16px 16px 18px;
    display: grid;
    align-content: start;
    gap: 12px;
    min-width: 0;
  }
  .mz-console-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
  }
  .mz-console-head label {
    font: 400 clamp(22px, 3.4vw, 28px) / 1.15 var(--f-head);
  }
  .mz-shortcut-hint {
    padding: 2px 9px;
    border-radius: 999px;
    background: color-mix(in srgb, var(--act-tint, #d6f1d9) 70%, #fff);
    border: 2px solid color-mix(in srgb, var(--ink) 40%, transparent);
    font-size: 12px;
    font-weight: 700;
    color: var(--ink-soft);
  }
  .mz-editor {
    width: 100%;
    min-width: 0;
    user-select: text;
    background: var(--paper);
    color: var(--ink);
    border: var(--bw) solid var(--ink);
    border-radius: 14px;
    padding: 10px 12px;
    resize: vertical;
    font: 700 20px/1.35 var(--f-type);
  }
  .mz-editor:focus-visible {
    outline: 3px solid var(--act-deep, #37a067);
    outline-offset: 2px;
  }
  .mz-quick-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 8px;
  }
  .mz-cmd-btn {
    justify-content: center;
    padding: 7px 6px;
    min-height: 40px;
    font-family: var(--f-type);
    font-size: 14px;
    font-weight: 700;
    background: color-mix(in srgb, var(--act-tint, #d6f1d9) 42%, #fff);
    white-space: nowrap;
  }
  .mz-note {
    min-height: 40px;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 7px 12px;
    border-radius: 14px;
    border: 2px solid color-mix(in srgb, var(--ink) 32%, transparent);
    background: color-mix(in srgb, var(--act-tint, #d6f1d9) 35%, #fff);
    font-size: 14px;
    font-weight: 700;
    color: var(--ink);
  }
  .mz-note.err {
    background: color-mix(in srgb, var(--bad) 14%, #fff);
    border-color: var(--bad);
    color: #a91e27;
  }
  .mz-actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 10px;
  }
  .mz-go-btn {
    flex: 1 1 130px;
    justify-content: center;
    background: var(--act-deep, #37a067);
    color: #fff;
    min-height: 48px;
  }
  .mz-go-btn:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }
  .mz-tip-btn {
    flex: 1 1 130px;
    justify-content: center;
    min-height: 48px;
  }
  .mz-clue {
    font-size: 14px;
    font-weight: 700;
  }
  .mz-clue code {
    background: color-mix(in srgb, var(--ring) 55%, #fff);
    border: 2px solid var(--ink);
    border-radius: 8px;
    padding: 2px 9px;
    font-family: var(--f-type);
    font-size: 16px;
  }

  /* ---------- 指令手册与底部操作 ---------- */
  .mz-guide {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
    text-align: left;
  }
  .mz-guide div {
    background: color-mix(in srgb, var(--act-tint, #d6f1d9) 45%, #fff);
    border: 2px solid color-mix(in srgb, var(--ink) 35%, transparent);
    border-radius: 14px;
    padding: 9px 12px;
    display: grid;
    gap: 3px;
    overflow-wrap: break-word;
  }
  .mz-guide dt {
    font-weight: 700;
    font-size: 14px;
  }
  .mz-guide dt code {
    font-family: var(--f-type);
    font-size: 14px;
    padding: 1px 6px;
    border-radius: 6px;
    background: var(--card);
    border: 1.5px solid var(--ink);
  }
  .mz-guide dd {
    margin: 0;
    font-size: 13px;
    color: var(--ink-soft);
    font-weight: 700;
  }
  .mz-footer {
    display: flex;
    justify-content: center;
  }
  .mz-draw-btn {
    min-height: 44px;
    padding: 8px 18px;
    background: var(--card);
  }

  .still,
  .still * {
    animation: none !important;
    transition: none !important;
  }
  @media (max-width: 720px) {
    .mz-explore {
      grid-template-columns: minmax(0, 1fr);
    }
    .mz-map-svg {
      max-width: 280px;
    }
  }
  @media (max-width: 520px) {
    .mz-wrap {
      padding: 14px 12px 16px;
    }
    .mz-quick-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .mz-guide {
      grid-template-columns: 1fr;
    }
  }
</style>
