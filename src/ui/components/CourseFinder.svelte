<!-- 仅在地图主动找课，回车定位课程，仍由地图判断能否开练。by AI.Coding -->
<script lang="ts">
  import { tick } from 'svelte';
  import { ISLES, type Lesson } from '../../content/lessons';
  import { plainShortcut } from '../../input/keyboard';
  import { findCourses, lessonHint } from '../map-courses';
  import { app } from '../state.svelte';
  import Icon from './Icon.svelte';

  let { locate }: { locate: (lesson: Lesson) => void } = $props();
  const uid = $props.id();
  let modal: HTMLDialogElement;
  let field: HTMLInputElement;
  let results: HTMLDivElement;
  let query = $state('');
  let opened = $state(false);
  const matches = $derived(findCourses(query));

  /** 按需挂载列表，避免日常进地图时额外创建整张课程表。 */
  async function open() {
    query = '';
    opened = true;
    await tick();
    if (!modal?.isConnected || modal.open) return;
    modal.showModal();
    field.focus();
  }

  /** 关闭后由地图负责聚焦指定节点。未选择时由原生对话框交还焦点。 */
  function choose(lesson: Lesson) {
    modal.close();
    locate(lesson);
  }

  /** 输入法选字时保留方向键和回车，普通输入时允许方向键浏览结果。 */
  function navigate(event: KeyboardEvent, index = -1) {
    if (!plainShortcut(event)) return;
    if (index === -1 && event.key === 'Enter') {
      event.preventDefault();
      if (matches[0]) choose(matches[0]);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const next = index + (event.key === 'ArrowDown' ? 1 : -1);
      if (next < 0) field.focus();
      else results.querySelectorAll('button')[next]?.focus();
    }
  }

  /** 清空后继续输入，读屏与键盘始终留在当前窗口。 */
  function clear() {
    query = '';
    field.focus();
  }
</script>

<button class="cap find" aria-haspopup="dialog" onclick={open}>
  <Icon name="book" size={17} />找课
</button>
<dialog class="cap finder" bind:this={modal} aria-labelledby={uid} onclose={() => (opened = false)}>
  <div class="lineup">
    <h2 id={uid}>找课</h2>
    <button class="plain" aria-label="关闭找课" onclick={() => modal.close()}>
      <Icon name="close" size={20} />
    </button>
  </div>
  <div class="lineup">
    <input
      bind:this={field}
      bind:value={query}
      aria-label="搜索键位、课号或课程名"
      placeholder="输入键位、课号或课程名，如 K、1-2"
      onkeydown={(event) => navigate(event)}
      oninput={() => (results.scrollTop = 0)}
    />
    {#if query}<button class="plain" onclick={clear}>清空</button>{/if}
  </div>
  <p role="status">
    {matches.length
      ? `找到 ${matches.length} 课 · 回车定位，不会直接开始`
      : '没找到，试试课号或单个字母'}
  </p>
  <div class="matches" bind:this={results}>
    {#if opened}
      {#each matches as lesson, index (lesson.id)}
        <button
          class="result"
          onkeydown={(event) => navigate(event, index)}
          onclick={() => choose(lesson)}
        >
          <span><b>{lesson.id} · {lesson.title}</b><small>{ISLES[lesson.unit]!.name}</small></span>
          <span class="state">
            {#if !app.isUnlocked(lesson.id)}<Icon name="lock" size={15} />{/if}
            {lessonHint(lesson, app.progress)}
          </span>
        </button>
      {/each}
    {/if}
  </div>
</dialog>

<style>
  .find,
  .lineup,
  .state,
  .result {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .find {
    justify-content: center;
    border-radius: 13px;
    padding: 6px 11px;
    border-width: 2px;
    box-shadow: 0 3px var(--ink);
    font-weight: 800;
    font-size: 15px;
  }
  .finder {
    margin: auto;
    width: min(475px, calc(100vw - 28px));
    padding: 18px;
    color: var(--ink);
    background: var(--card);
    white-space: normal;
  }
  .finder::backdrop {
    background: #27233877;
  }
  .lineup,
  .result {
    justify-content: space-between;
  }
  .lineup {
    margin-bottom: 12px;
  }
  .lineup input {
    flex: 1;
    min-width: 0;
    border: 2px solid var(--ink);
    border-radius: 10px;
    padding: 10px;
    font: inherit;
  }
  .plain {
    padding: 7px;
    background: transparent;
    border: 0;
    font-weight: 700;
  }
  .matches {
    max-height: min(50dvh, 418px);
    overflow-y: auto;
    padding: 5px;
    margin: 6px -5px 0;
  }
  .result {
    padding: 9px 12px;
    border-radius: 11px;
    border: 0;
    width: 100%;
    text-align: left;
    background: transparent;
  }
  .result:hover,
  .result:focus-visible,
  .finder:has(input:focus) .result:first-child {
    background: #ffefbe;
  }
  .result small {
    display: block;
    margin-top: 2px;
  }
  .state,
  p,
  small {
    font-size: 14px;
    color: var(--ink-soft);
  }
  .state {
    flex-shrink: 0;
  }
</style>
