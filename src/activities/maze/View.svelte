<!-- 网格、指令编辑器和安全点。迷宫状态始终从存档里的指令重放。by AI.Coding -->
<script lang="ts">
  import { untrack } from 'svelte';
  import { beep } from '../../audio/sound';
  import { app } from '../../ui/state.svelte';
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

<div class="cap maze">
  <div class="hud">
    <span>岛屿 {Math.min(level + 1, maze.islands.length)} / {maze.islands.length}</span>
    <span>剩余 {seconds} 秒</span>
  </div>
  <div class="explore">
    <div class="map">
      <svg viewBox={`0 0 ${island.size * 44} ${island.size * 44}`} aria-hidden="true">
        {#each island.floor as land, i (i)}
          {@const x = (i % island.size) * 44}
          {@const y = Math.floor(i / island.size) * 44}
          <g transform={`translate(${x} ${y})`}>
            {#if land}
              <rect
                x="2"
                y="2"
                width="40"
                height="40"
                rx="7"
                fill={i === island.exit ? '#a2deb3' : '#fae9b6'}
                stroke="#35455a"
                stroke-width="2"
              />
              {#if island.stars.includes(i) && !walk?.collected.includes(i)}
                <path
                  d="M22 8l4 9 10 1-8 7 3 10-9-5-9 5 3-10-8-7 10-1z"
                  fill="#ffbe2e"
                  stroke="#563a28"
                  stroke-width="2"
                />
              {:else if i === island.exit}
                <path
                  d="M15 35V10h15l-5 6 5 6H15"
                  fill="#ff907a"
                  stroke="#35455a"
                  stroke-width="2"
                  stroke-linejoin="round"
                />
              {/if}
            {:else}
              <path
                d="M7 23q7-5 14 0t14 0"
                stroke="#3e9fa6"
                stroke-width="2"
                fill="none"
                stroke-linecap="round"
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
              stroke="#303447"
              stroke-width="2"
            />
            <circle cx="-4" cy="1" r="1.5" /><circle cx="4" cy="1" r="1.5" />
            <path
              d="M-5-13 0-20l5 7z"
              fill="#ff806c"
              stroke="#303447"
              stroke-width="1.5"
              transform={`rotate(${walk.pose.facing * 90})`}
            />
          </g>
        {/if}
      </svg>
      <p role="status">星星 {walk?.collected.length ?? 0} / {island.stars.length} · {place}</p>
    </div>

    <form
      onsubmit={(event) => {
        event.preventDefault();
        runCode();
      }}
    >
      <label for="maze-code">给小八写指令</label>
      <textarea
        id="maze-code"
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
        <div class="actions" aria-label="快捷输入指令">
          {#each ['go', 'turn left', 'turn right', 'turn back', 'jump', 'repeat 2 go'] as command (command)}
            <button
              type="button"
              class="cap btn"
              onclick={() =>
                update({ programs, code: `${code} ${command}`.trim().slice(0, MAX_CODE) })}
            >
              {command}
            </button>
          {/each}
        </div>
      {/if}
      <p id="maze-syntax" role="status">
        {note || (syntax && 'error' in syntax ? syntax.error : '捡齐星星，再走到小旗子。')}
      </p>
      <div class="actions">
        <button class="cap btn primary" disabled={!code.trim() || programs.length >= MAX_PROGRAMS}>
          出发
        </button>
        <button
          class="cap btn"
          type="button"
          onclick={() => {
            if (walk) clue = nextDirection(island, walk);
          }}
        >
          下一步提示
        </button>
      </div>
      {#if clue}<p class="clue" role="status">试试 <code>{clue}</code></p>{/if}
      {#if programs.length >= MAX_PROGRAMS}
        <button type="button" class="cap btn" onclick={() => finish(programs)}>
          指令用完了，结算
        </button>
      {/if}
    </form>
  </div>
  <dl>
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
  <button class="cap btn draw" onclick={() => (app.route = { name: 'activity', id: 'maze-draw' })}>
    去自由画图
  </button>
</div>

<style>
  .maze {
    width: min(100%, 680px);
    padding: 12px 14px 16px;
    background: #fff7e6;
  }
  .hud {
    display: flex;
    gap: 10px;
    justify-content: space-between;
    margin-bottom: 10px;
    font: 400 1.15rem var(--f-head);
  }
  .explore {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 14px;
    align-items: start;
  }
  .map svg {
    display: block;
    width: 100%;
    max-width: 310px;
    margin-inline: auto;
    background: #aee4e4;
    border: 3px solid var(--ink);
    border-radius: 13px;
  }
  .map p {
    font-size: 0.85rem;
    margin-top: 7px;
  }
  form {
    display: grid;
    gap: 8px;
    min-width: 0;
  }
  label {
    font: 400 clamp(22px, 4vw, 31px)/1.2 var(--f-head);
  }
  textarea {
    width: 100%;
    min-width: 0;
    user-select: text;
    background: white;
    color: var(--ink);
    border: 2px solid var(--ink);
    border-radius: 10px;
    padding: 8px;
    resize: vertical;
    font: 700 1.1rem/1.25 var(--f-type);
  }
  textarea:focus-visible {
    outline: 3px solid var(--index);
    outline-offset: 2px;
  }
  form p {
    min-height: 2.2em;
    font-size: 0.9rem;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 7px;
  }
  .actions button {
    padding-inline: 12px;
  }
  .clue code {
    background: #ffdf7c;
    border-radius: 5px;
    padding: 2px 6px;
  }
  dl {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    margin: 14px 0 10px;
    gap: 6px;
    text-align: left;
  }
  dl div {
    background: #f4ead3;
    border-radius: 9px;
    padding: 5px 8px;
    overflow-wrap: break-word;
  }
  dt {
    font-weight: 700;
  }
  dd {
    margin: 0;
    font-size: 0.8rem;
  }
  .draw {
    background: #e1ccfb;
  }
  @media (max-width: 560px) {
    dl {
      grid-template-columns: 1fr;
    }
    .explore {
      grid-template-columns: minmax(0, 1fr);
    }
    .map svg {
      max-width: 234px;
    }
    .maze {
      padding-inline: 10px;
    }
  }
</style>
