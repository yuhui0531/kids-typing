<!-- 在活动时钟内画图，图册用独立条目保存，每天首幅走创作结算。by AI.Coding -->
<script lang="ts">
  import { untrack } from 'svelte';
  import { app } from '../../ui/state.svelte';
  import { dayIndex, dayStart } from '../../engine/time';
  import { MAX_CODE } from '../maze/commands';
  import type { ActivityViewProps, Json } from '../types';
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
  // 快捷键只分组展示，仍沿用同一个指令输入入口。
  const commandGroups = [
    { label: '画笔', keys: ['paint'] },
    { label: '移动', keys: ['go', 'jump', 'repeat 2 go'] },
    { label: '转向', keys: ['turn left', 'turn right', 'turn back'] },
  ];
  const draft = $derived(checkpoint as { code: string; day: number } | null);
  const code = $derived(draft?.code ?? '');
  const pattern = $derived(code.trim() ? drawPattern(code) : null);
  const pose = $derived(pattern && 'pose' in pattern ? pattern.pose : { x: 4, y: 4, facing: 1 });
  const points = $derived(new Set(pattern && 'points' in pattern ? pattern.points : []));
  const seconds = $derived(Math.ceil((DRAW_MS - elapsedMs) / 1000));
  let saved = $state<{ id: string; code: string; points: number[] }[]>([]);
  let albumOpen = $state(false);
  const albumId = $props.id();
  let draftCopies = $state.raw<
    Array<{ id: string; savedAt: number; title?: string; payload: Json }>
  >([]);
  let draftBoxOpen = $state(false);
  const draftBoxId = `${albumId}-drafts`;
  let feedback = $state('');
  let codeInput = $state<HTMLTextAreaElement>();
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
    void Promise.all([
      repo.listFamilyItems(PATTERN_TYPE),
      repo.listCreativeDraftCopies(member, 'maze-draw'),
    ])
      .then(([items, copies]) => {
        if (!live) return;
        saved = items
          .filter((item) => item.memberId === member && !item.deleted)
          .sort((a, b) => b.createdAt - a.createdAt)
          .flatMap((item) => {
            const preview = decodePattern(item.json);
            return preview ? [{ id: item.id, ...preview }] : [];
          });
        draftCopies = copies;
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

<div class="draw-studio">
  <header class="draw-header">
    <h2>小八的方格画纸</h2>
    <div class="draw-hud">
      <span>
        {#if seconds}剩余 <b>{seconds}</b> 秒{:else}时间到，可以保存啦。{/if}
      </span>
      <span>已上色 <b>{points.size}</b> 格</span>
    </div>
  </header>
  <div class="draw-panel">
    <div class="draw-easel">
      <div class="draw-pad">
        <svg
          class="draw-grid"
          viewBox={`0 0 ${DRAW_SIZE * 20} ${DRAW_SIZE * 20}`}
          role="img"
          aria-label={`图案预览，画了 ${points.size} 格。`}
        >
          {#each Array.from({ length: DRAW_SIZE * DRAW_SIZE }, (_, i) => i) as i (i)}
            <rect
              x={(i % DRAW_SIZE) * 20 + 1.2}
              y={Math.floor(i / DRAW_SIZE) * 20 + 1.2}
              width="17.6"
              height="17.6"
              rx="2"
              fill={points.has(i)
                ? 'var(--act-deep)'
                : i === 40
                  ? 'var(--ring)'
                  : 'var(--act-tint)'}
              stroke="var(--ink)"
              stroke-opacity={points.has(i) || i === 40 ? 1 : 0.46}
              stroke-width="0.85"
            />
          {/each}
          {#if points.has(40)}
            <path
              d="M82 87v-5h5"
              fill="none"
              stroke="var(--ring)"
              stroke-width="1.7"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          {/if}
          <g
            transform={`translate(${pose.x * 20 + 10} ${pose.y * 20 + 10}) rotate(${pose.facing * 90})`}
          >
            <path
              d="M0-6.2 5.5 3.4 0 1.8-5.5 3.4Z"
              fill="var(--card)"
              stroke="var(--ink)"
              stroke-width="1.4"
              stroke-linejoin="round"
            />
          </g>
        </svg>
      </div>
      <svg
        class="draw-pencil"
        viewBox="0 0 46 152"
        aria-hidden="true"
        fill="none"
        stroke="var(--ink)"
        stroke-width="3.5"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        <path d="M9 20a14 14 0 0 1 28 0v108l-14 21-14-21Z" fill="var(--ring)" />
        <path d="M9 20a14 14 0 0 1 28 0v15H9Z" fill="var(--act-deep)" />
        <path d="M9 35h28v12H9Zm0 93h28l-14 21Z" fill="var(--paper-2)" />
        <path d="M18 141h10l-5 8Z" fill="var(--ink)" />
        <path d="M18 56v62" stroke="var(--card)" />
      </svg>
    </div>
    <div class="draw-editor">
      <label for="drawing-code">小八从有黄色标记的格子朝右出发。</label>
      <textarea
        id="drawing-code"
        bind:this={codeInput}
        value={code}
        readonly={!seconds || saving || canLeave}
        oninput={(event) => edit(event.currentTarget.value)}
        maxlength={MAX_CODE}
        rows="3"
        lang="en"
        autocapitalize="off"
        autocomplete="off"
        spellcheck="false"
        aria-describedby="draw-feedback"
        placeholder="paint go 3 turn right go 3"></textarea>
      <p class="draw-help">用 <code>paint</code> 开关画笔，或点下面的键帽输入指令。</p>
      <div class="draw-command-layout" aria-label="快捷输入指令">
        {#each commandGroups as group (group.label)}
          <div class="draw-group">
            <span>{group.label}</span>
            {#each group.keys as command (command)}
              <button
                type="button"
                class="cap btn small draw-key"
                disabled={!seconds || saving || canLeave}
                onclick={() => edit(`${code} ${command}`.trim().slice(0, MAX_CODE))}
              >
                {command}
              </button>
            {/each}
          </div>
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
    <footer class="draw-footer">
      <div class="draw-actions">
        <button
          class="cap btn small"
          aria-expanded={albumOpen}
          aria-controls={albumId}
          onclick={() => (albumOpen = !albumOpen)}
        >
          我的图册 · {saved.length} 幅
        </button>
        {#if draftCopies.length > 0}
          <button
            class="cap btn small"
            aria-expanded={draftBoxOpen}
            aria-controls={draftBoxId}
            onclick={() => (draftBoxOpen = !draftBoxOpen)}
          >
            历史草稿 · {draftCopies.length} 份
          </button>
        {/if}
        <button
          class="cap btn small"
          onclick={() => (app.route = { name: 'activity', id: 'maze' })}
        >
          去走迷宫
        </button>
      </div>
      {#if draftCopies.length > 0}
        <div class="draw-drafts" id={draftBoxId} hidden={!draftBoxOpen}>
          {#each draftCopies as copy (copy.id)}
            {@const copyObj =
              copy.payload && typeof copy.payload === 'object' && !Array.isArray(copy.payload)
                ? copy.payload
                : null}
            {@const copyCode = typeof copyObj?.code === 'string' ? copyObj.code : ''}
            <button
              type="button"
              class="cap btn small draw-draft-btn"
              disabled={!seconds || saving || canLeave || !copyCode}
              onclick={() => {
                edit(copyCode);
                feedback = '已恢复历史草稿到画纸。';
              }}
            >
              <span>{copy.title || copyCode || '历史草稿'}</span>
              <small>恢复到画纸</small>
            </button>
          {/each}
        </div>
      {/if}
      <div class="draw-gallery" id={albumId} hidden={!albumOpen}>
        {#each saved as entry, i (entry.id)}
          <button
            class="cap draw-thumbnail"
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
                  fill="var(--act-deep)"
                />
              {/each}
            </svg>
          </button>
        {:else}
          <div class="draw-empty">
            <svg
              viewBox="0 0 102 76"
              aria-hidden="true"
              fill="none"
              stroke="var(--ink)"
              stroke-width="3"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <rect x="9" y="10" width="67" height="54" rx="7" fill="var(--card)" />
              <path d="M18 19h49v35H18Zm0 12h49m-49 12h49M34 19v35m17-35v35" />
              <path d="M34 31h17v12H34Z" fill="var(--act-deep)" />
              <path d="M63 62 87 29l8 6-24 33-11 3Zm20-28 8 6" fill="var(--ring)" />
            </svg>
            <p>画好第一幅图，存进图册吧。</p>
            <button class="cap btn small" type="button" onclick={() => codeInput?.focus()}>
              回画纸
            </button>
          </div>
        {/each}
      </div>
    </footer>
  </div>
</div>

<style>
  .draw-studio {
    width: min(100%, 860px);
    display: grid;
    justify-items: start;
    gap: 15px;
    text-align: left;
  }
  .draw-header,
  .draw-hud {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }
  .draw-header {
    width: 100%;
    justify-content: space-between;
  }
  .draw-header h2 {
    font: 400 clamp(26px, 4.6vw, 37px)/1.15 var(--f-head);
  }
  .draw-hud span {
    display: block;
    border: 2px solid var(--ink);
    border-radius: 99px;
    background: #fff;
    padding: 2px 10px;
    font-size: 14px;
  }
  .draw-hud b {
    font: 800 20px/1.15 var(--f-num);
  }
  /* 画纸、指令区和底部工具栏共用一圈外框。 */
  .draw-panel {
    display: grid;
    grid-template-columns: minmax(0, 1.06fr) minmax(0, 0.94fr);
    width: 100%;
    min-width: 0;
    border: var(--bw) solid var(--ink);
    border-radius: 25px;
    box-shadow: 0 6px 0 var(--ink);
    background: var(--card);
  }
  .draw-easel {
    position: relative;
    isolation: isolate;
    display: grid;
    justify-items: center;
    align-content: center;
    min-width: 0;
    border-radius: 22px 0 0;
    padding: clamp(23px, 4vw, 37px) clamp(25px, 5vw, 57px);
    background:
      repeating-linear-gradient(-33deg, transparent 0 25px, #fff5 25px 31px), var(--act-tint);
  }
  .draw-pad {
    width: min(100%, 350px);
    position: relative;
    border: var(--bw) solid var(--ink);
    border-radius: 15px;
    background: var(--card);
    padding: 8px;
    box-shadow:
      0 5px 0 var(--ink),
      0 9px 0 var(--act-deep);
  }
  .draw-pad::before,
  .draw-pad::after {
    content: '';
    z-index: 1;
    position: absolute;
    top: -9px;
    width: 37px;
    height: 15px;
    border: 2px solid var(--ink);
    border-radius: 4px;
    background: var(--act-tint);
    inset-inline-start: 12%;
    transform: rotate(-12deg);
  }
  .draw-pad::after {
    inset-inline: auto 12%;
    transform: rotate(12deg);
  }
  .draw-grid {
    display: block;
    width: 100%;
  }
  .draw-pencil {
    width: clamp(27px, 5vw, 45px);
    position: absolute;
    z-index: 2;
    inset: auto 3% 5% auto;
    transform: rotate(15deg);
    pointer-events: none;
  }
  .draw-editor {
    min-width: 0;
    display: grid;
    align-content: start;
    justify-items: start;
    gap: 11px;
    padding: clamp(12px, 3vw, 19px);
    border-inline-start: 2px solid var(--ink);
  }
  .draw-editor label {
    font-size: 15px;
    font-weight: 700;
  }
  textarea {
    width: 100%;
    min-width: 0;
    padding: 9px 10px;
    resize: vertical;
    color: var(--ink);
    caret-color: var(--act-deep);
    background: color-mix(in srgb, var(--act-tint) 36%, var(--card));
    border: 2px solid var(--ink);
    border-radius: 12px;
    font: 700 clamp(18px, 3vw, 23px)/1.4 var(--f-type);
    user-select: text;
  }
  textarea:focus-visible {
    outline: 3px solid var(--act-deep);
    outline-offset: 2px;
  }
  .draw-help,
  #draw-feedback {
    font-size: 14px;
    line-height: 1.45;
    color: var(--ink-soft);
    overflow-wrap: anywhere;
  }
  .draw-help code {
    font: 800 15px var(--f-type);
    color: var(--ink);
  }
  .draw-command-layout {
    display: grid;
    gap: 11px;
    width: 100%;
  }
  .draw-group {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 8px;
    width: 100%;
    min-width: 0;
  }
  .draw-group span {
    flex: 0 0 2.4em;
    font-size: 14px;
    font-weight: 700;
  }
  .draw-key {
    background: var(--act-tint);
    padding: 4px 9px;
    max-width: 100%;
    white-space: normal;
    overflow-wrap: anywhere;
    font-family: var(--f-type);
    font-size: 16px;
  }
  .draw-group:first-child .draw-key {
    background: color-mix(in srgb, var(--act-deep) 43%, var(--card));
  }
  .draw-group:last-child .draw-key {
    background: var(--card);
  }
  .draw-studio .primary {
    background: color-mix(in srgb, var(--act-deep) 78%, var(--card));
    color: var(--ink);
  }
  .draw-footer {
    grid-column: 1 / -1;
    padding: 12px clamp(12px, 3vw, 19px) 16px;
    border-top: 2px solid var(--ink);
    border-radius: 0 0 22px 22px;
    background: color-mix(in srgb, var(--act-tint) 72%, var(--card));
  }
  .draw-actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 10px;
  }
  .draw-actions button[aria-expanded]::after {
    content: '';
    width: 6px;
    height: 6px;
    border-right: 2px solid;
    border-bottom: 2px solid;
    transform: translateY(-2px) rotate(45deg);
  }
  .draw-actions button[aria-expanded='true'] {
    background: var(--act-tint);
  }
  .draw-actions button[aria-expanded='true']::after {
    transform: translateY(2px) rotate(225deg);
  }
  .draw-gallery {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 82px), 1fr));
    gap: 12px;
    margin-top: 16px;
  }
  .draw-gallery[hidden],
  .draw-drafts[hidden] {
    display: none;
  }
  .draw-drafts {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 12px;
  }
  .draw-draft-btn {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    max-width: 100%;
    text-align: left;
  }
  .draw-draft-btn span {
    font-family: var(--f-type);
    overflow-wrap: anywhere;
  }
  .draw-draft-btn small {
    color: var(--ink-soft);
    font-size: 12px;
    flex: none;
  }
  .draw-thumbnail {
    width: 100%;
    aspect-ratio: 1;
    padding: 7px;
  }
  .draw-thumbnail svg {
    width: 100%;
    height: 100%;
    display: block;
  }
  .draw-empty {
    grid-column: 1 / -1;
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    align-items: center;
  }
  .draw-empty svg {
    width: 98px;
    flex: none;
  }
  .draw-studio button {
    min-height: 40px;
  }
  button:disabled {
    opacity: 0.65;
    cursor: not-allowed;
  }
  @media (max-width: 720px) {
    .draw-panel {
      grid-template-columns: minmax(0, 1fr);
    }
    .draw-easel {
      border-radius: 22px 22px 0 0;
    }
    .draw-editor {
      border-inline-start: 0;
      border-top: 2px solid var(--ink);
    }
  }
</style>
