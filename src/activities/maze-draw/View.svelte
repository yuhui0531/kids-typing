<!-- 在活动时钟内画图，图册用独立条目保存，每天首幅走创作结算。by AI.Coding -->
<script lang="ts">
  import { untrack } from 'svelte';
  import { app } from '../../ui/state.svelte';
  import { dayIndex, dayStart } from '../../engine/time';
  import { MAX_CODE } from '../maze/commands';
  import type { ActivityViewProps } from '../types';
  import {
    DAILY_DRAWINGS,
    DRAW_MS,
    DRAW_SIZE,
    PATTERN_CAP,
    PATTERN_TYPE,
    decodePattern,
    patternKey,
    drawPattern,
  } from './logic';

  let {
    runId,
    startedAt,
    activityVer,
    elapsedMs,
    paused,
    checkpoint,
    update,
    finish,
    hold,
    discard,
    leave,
  }: ActivityViewProps = $props();
  const draft = $derived(checkpoint as { code: string; day: number } | null);
  const code = $derived(draft?.code ?? '');
  const pattern = $derived(code.trim() ? drawPattern(code) : null);
  const pose = $derived(pattern && 'pose' in pattern ? pattern.pose : { x: 4, y: 4, facing: 1 });
  const points = $derived(new Set(pattern && 'points' in pattern ? pattern.points : []));
  const seconds = $derived(Math.ceil((DRAW_MS - elapsedMs) / 1000));
  let saved = $state<{ id: string; code: string; points: number[] }[]>([]);
  let feedback = $state('');
  let saving = $state(false);
  let canLeave = $state(false);
  let award = $state<{ code: string }>();

  /** 更新草稿时留住这局的 UTC+8 日期，隔天打开仍然按开局日计次。 */
  function edit(value: string) {
    if (paused || !seconds || saving || canLeave) return;
    feedback = '';
    update({ code: value, day: draft?.day ?? dayIndex(Date.now()) });
  }

  /** 先把作品写进图册，再决定是否提交今天的创作奖励。 */
  async function save() {
    const repo = app.repo;
    const member = app.profile?.id;
    const route = app.route;
    const current = draft;
    const artwork = decodePattern({ code });
    if (paused || saving || canLeave || !repo || !member || !current || !artwork) return;
    saving = true;
    const payload = { code: artwork.code };
    try {
      const items = await repo.listFamilyItems(PATTERN_TYPE);
      if (app.route !== route || app.profile?.id !== member) return;
      const key = patternKey(artwork);
      const duplicate = items.some((entry) => {
        if (entry.id === runId || entry.memberId !== member) return false;
        const previous = decodePattern(entry.json);
        return previous && patternKey(previous) === key;
      });
      if (!duplicate && !items.some((entry) => entry.id === runId)) {
        if (items.length >= PATTERN_CAP) {
          feedback = '图册已满，请家长在家长区清理旧图。';
          return;
        }
        await app.saveFamilyItem({
          id: runId,
          type: PATTERN_TYPE,
          json: payload,
          deleted: false,
        });
      }
      feedback = '图案已存进图册！';
      const records = await repo.listSessions(member, dayStart(startedAt));
      const today = records.filter(
        (record) =>
          record.kind === 'activity' &&
          record.refId === 'maze-draw' &&
          record.complete &&
          !record.suspicious &&
          !record.syncRejection &&
          dayIndex(record.startedAt) === dayIndex(startedAt),
      );
      if (
        activityVer > 1 &&
        !duplicate &&
        artwork.points.length >= 4 &&
        today.length < DAILY_DRAWINGS
      )
        award = payload;
      else {
        feedback = duplicate ? '这幅图已经在图册里了。' : '图案已存进图册！';
        canLeave = true;
        hold(true);
        await discard();
      }
    } catch {
      feedback = '这次没存好，点保存再试一次。';
    } finally {
      saving = false;
    }
  }

  /** 图册只展示当前成员的作品，保存后和家庭同步后刷新。 */
  $effect(() => {
    void app.dataRev;
    const repo = app.repo;
    const member = app.profile?.id;
    if (!repo || !member) return;
    let live = true;
    void repo
      .listFamilyItems(PATTERN_TYPE)
      .then((items) => {
        if (!live) return;
        saved = items
          .filter((item) => item.memberId === member && !item.deleted)
          .sort((a, b) => b.createdAt - a.createdAt)
          .flatMap((item) => {
            const preview = decodePattern(item.json);
            return preview ? [{ id: item.id, ...preview }] : [];
          });
      })
      .catch(() => {
        if (live) feedback = '图册还没读好，重新打开试试。';
      });
    return () => (live = false);
  });

  $effect(() => {
    if (award && !paused) finish(award);
  });
  $effect(() => {
    // 画到一半也能休息；计时结束后还可以保存当前图案。
    if (seconds >= 0)
      untrack(() => {
        if (!paused && !award && !canLeave)
          update(draft ?? { code: '', day: dayIndex(Date.now()) }, true);
      });
  });
</script>

<div class="cap studio">
  <header>
    <h2>小八的方格画纸</h2>
    <span>{seconds ? `剩余 ${seconds} 秒` : '时间到，可以保存啦。'}</span>
  </header>
  <div class="workbench">
    <svg
      class="paper"
      viewBox={`0 0 ${DRAW_SIZE * 20} ${DRAW_SIZE * 20}`}
      role="img"
      aria-label={`图案预览，画了 ${points.size} 格。`}
    >
      {#each Array.from({ length: DRAW_SIZE * DRAW_SIZE }, (_, i) => i) as i (i)}
        <rect
          x={(i % DRAW_SIZE) * 20 + 1}
          y={Math.floor(i / DRAW_SIZE) * 20 + 1}
          width="18"
          height="18"
          rx="3"
          fill={points.has(i) ? '#a68de4' : i === 40 ? '#f4c974' : '#f7eddc'}
          stroke="#514357"
          stroke-width="0.6"
        />
      {/each}
      <text
        x={pose.x * 20 + 10}
        y={pose.y * 20 + 11}
        text-anchor="middle"
        dominant-baseline="middle"
        font-size="15"
      >
        {['↑', '→', '↓', '←'][pose.facing]}
      </text>
    </svg>
    <div class="editor">
      <label for="drawing-code">小八从黄色格子朝右出发。</label>
      <textarea
        id="drawing-code"
        value={code}
        readonly={!seconds || saving || canLeave}
        oninput={(event) => edit(event.currentTarget.value)}
        maxlength={MAX_CODE}
        rows="4"
        lang="en"
        autocapitalize="off"
        autocomplete="off"
        spellcheck="false"
        aria-describedby="draw-feedback"
        placeholder="paint go 3 turn right go 3"></textarea>
      <p>
        用 <code>paint</code> 开关画笔，再用 <code>go</code>、<code>turn</code>、<code>jump</code>
        或 <code>repeat</code>。
      </p>
      <div class="draw-commands" aria-label="快捷输入指令">
        {#each ['paint', 'go', 'turn left', 'turn right', 'turn back', 'jump', 'repeat 2 go'] as command (command)}
          <button
            type="button"
            class="cap btn"
            disabled={!seconds || saving || canLeave}
            onclick={() => edit(`${code} ${command}`.trim().slice(0, MAX_CODE))}
          >
            {command}
          </button>
        {/each}
      </div>
      <p id="draw-feedback" role="status">
        {feedback ||
          (pattern && 'error' in pattern ? pattern.error : '每天第一幅图有 3 枚海星币。')}
      </p>
      {#if canLeave}<button class="cap btn primary" onclick={leave}>保存完成，回码头</button>
      {:else}<button class="cap btn primary" onclick={save} disabled={!points.size || saving}>
          {saving ? '正在保存…' : '保存图案'}
        </button>{/if}
    </div>
  </div>
  {#if saved.length}
    <details>
      <summary>我的图册 · {saved.length} 幅</summary>
      <div class="gallery">
        {#each saved as entry, i (entry.id)}
          <button
            class="cap preview"
            disabled={!seconds || saving || canLeave}
            onclick={() => edit(entry.code)}
            aria-label={`打开图案 ${i + 1}`}
          >
            <svg viewBox="0 0 9 9" aria-hidden="true">
              {#each entry.points as point (point)}
                <rect
                  x={point % DRAW_SIZE}
                  y={Math.floor(point / DRAW_SIZE)}
                  width="1"
                  height="1"
                  rx="0.15"
                  fill="#7155ae"
                />
              {/each}
            </svg>
          </button>
        {/each}
      </div>
    </details>
  {/if}
  <button class="cap btn back" onclick={() => (app.route = { name: 'activity', id: 'maze' })}>
    去走迷宫
  </button>
</div>

<style>
  .draw-commands {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .studio {
    width: min(100%, 640px);
    padding: 14px;
    background: #eee4fc;
  }
  header {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
    align-items: baseline;
    justify-content: space-between;
    padding-bottom: 12px;
  }
  h2 {
    font: 400 clamp(23px, 4vw, 32px)/1.2 var(--f-head);
  }
  .workbench {
    display: grid;
    grid-template-columns: minmax(0, 0.8fr) minmax(0, 1fr);
    gap: 14px;
    align-items: start;
  }
  .paper {
    display: block;
    width: 100%;
    margin-inline: auto;
    border: 3px solid var(--ink);
    border-radius: 12px;
    background: #fffdf7;
  }
  .editor {
    display: grid;
    gap: 7px;
    font-size: 0.9rem;
  }
  .editor button {
    justify-self: center;
  }
  textarea {
    width: 100%;
    user-select: text;
    resize: vertical;
    padding: 8px;
    border: 2px solid var(--ink);
    border-radius: 10px;
    color: var(--ink);
    background: var(--card);
    font: 700 1.05rem var(--f-type);
  }
  textarea:focus-visible {
    outline: 3px solid var(--index);
    outline-offset: 2px;
  }
  details {
    margin-top: 12px;
    padding: 5px;
  }
  summary {
    cursor: pointer;
    font-family: var(--f-head);
  }
  .gallery {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 7px;
    padding: 8px 0;
  }
  .preview {
    width: 55px;
    padding: 5px;
    border-width: 2px;
    border-radius: 7px;
    box-shadow: 0 3px 0 var(--ink);
  }
  .preview svg {
    display: block;
    width: 100%;
  }
  .back {
    margin-top: 12px;
  }
  @media (max-width: 510px) {
    .workbench {
      grid-template-columns: minmax(0, 1fr);
    }
    .paper {
      max-width: 210px;
    }
  }
</style>
