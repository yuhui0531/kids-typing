<!-- 翻看独立书页，接力写出的章节会自动装订。by AI.Coding -->
<script lang="ts">
  import { tick } from 'svelte';
  import { beep } from '../../audio/sound';
  import { app, REST_AFTER_MS } from '../../ui/state.svelte';
  import { AVATARS } from '../../ui/art';
  import type { ActivityViewProps, FamilyItem } from '../types';
  import { books, chapterLength, CHAPTER_MAX, CHAPTER_MIN, readChapter, STARTERS } from './logic';

  type Draft = { thread: string; pageId: string; order: number; text: string; writing: boolean };
  const empty: Draft = { thread: '', pageId: '', order: 0, text: '', writing: false };
  let { runId, elapsedMs, paused, checkpoint, compose, update, finish }: ActivityViewProps =
    $props();
  let items = $state.raw<FamilyItem[]>();
  let refresh = $state(0);
  let error = $state('');
  let busy = $state(false);
  let editor = $state<HTMLTextAreaElement>();
  let pageTitle = $state<HTMLHeadingElement>();
  const draft = $derived((checkpoint as Draft | null) ?? empty);
  const library = $derived(books(items ?? []));
  const pages = $derived(library.get(draft.thread) ?? []);
  const pageIndex = $derived(
    Math.max(
      0,
      pages.findIndex((page) => page.id === draft.pageId),
    ),
  );
  const openPage = $derived(pages[pageIndex]);
  const length = $derived(chapterLength(draft.text));
  const nextChapter = $derived(
    readChapter({ thread: draft.thread, text: draft.text, page: draft.order }),
  );
  const published = $derived(
    items?.some((item) => item.id === runId && item.memberId === app.profile?.id),
  );

  $effect(() => {
    void app.dataRev;
    void refresh;
    const repo = app.repo;
    if (!repo) return;
    let live = true;
    void repo.listFamilyItems('relay').then(
      (rows) => {
        if (live) items = rows;
      },
      () => {
        if (live) error = '故事册暂时打不开。';
      },
    );
    return () => (live = false);
  });

  $effect(() => {
    const mark = Math.floor(elapsedMs / 5000);
    if (mark && !paused && !busy && !draft.writing && app.practiceMs >= REST_AFTER_MS)
      update(checkpoint, true);
  });

  /** 翻页后把焦点带回正文标题，屏幕阅读器也能接着读。 */
  async function read(thread: string, pageId = '') {
    if (draft.writing && draft.text.trim() && !window.confirm('返回会丢掉这一页草稿，确定返回吗？'))
      return;
    error = '';
    update({ ...empty, thread, pageId }, true);
    await tick();
    pageTitle?.focus();
  }

  /** 开写时锁定页码，同一页的不同稿件各用自己的局 ID。 */
  async function write() {
    if (paused || busy) return;
    const latest = pages.at(-1);
    const order = (latest?.page ?? 0) + 1;
    update(
      {
        ...draft,
        thread: draft.thread || crypto.randomUUID(),
        pageId: latest?.id ?? '',
        order,
        writing: true,
      },
      true,
    );
    await tick();
    editor?.focus();
  }

  /** 保留输入法的上屏结果，在一次上屏后允许护眼暂停。 */
  function capture(event: Event & { currentTarget: HTMLTextAreaElement }) {
    update(
      { ...draft, text: event.currentTarget.value },
      !(event instanceof InputEvent && event.isComposing),
    );
  }

  /** 不整本覆盖，只追加当前稿件；保存后中断可用同一局重试结算。 */
  async function publish() {
    if (paused || busy || !nextChapter || !app.repo || !app.profile) return;
    const route = app.route;
    const repo = app.repo;
    const member = app.profile.id;
    busy = true;
    error = '';
    try {
      const saved = (await repo.listFamilyItems('relay')).find(
        (item) => item.id === runId && item.memberId === member,
      );
      if (app.route !== route) return;
      if (!saved)
        await app.saveFamilyItem({
          id: runId,
          type: 'relay',
          json: { ...nextChapter, text: nextChapter.text.trim() },
          deleted: false,
        });
      if (app.route !== route) return;
      beep('ok');
      finish(runId);
    } catch {
      error = '这页暂时没存好，请再试一次。';
    } finally {
      busy = false;
    }
  }

  /** 书脊标题取第一页开头，沿用章节的字符计数。 */
  function title(text: string) {
    const chars = [...text];
    return chars.length > 18 ? chars.slice(0, 18).join('') + '…' : text;
  }

  /** 成员改名后用当前档案显示署名。 */
  function author(id: string) {
    const profile = app.profiles.find((entry) => entry.id === id);
    return profile?.name || AVATARS[profile?.avatar ?? '']?.label || '家人';
  }
</script>

<section class="cap story" aria-label="家庭接力故事册">
  <header>
    <svg viewBox="0 0 72 56" aria-hidden="true">
      <path
        d="M36 15C23 6 14 7 6 12v32c12-6 22-3 30 5 9-8 19-11 30-5V12c-8-5-18-6-30 3Z"
        fill="#fff7df"
        stroke="var(--ink)"
        stroke-width="3"
        stroke-linejoin="round"
      />
      <path
        d="M36 15v34M13 20q10-2 16 3m-16 5q9-2 16 3m-16 5q9-2 16 3"
        fill="none"
        stroke="var(--ink)"
        stroke-width="2.5"
        stroke-linecap="round"
      />
      <path
        d="m50 17 2 5 6 1-4 4 1 6-5-3-5 3 1-6-4-4 6-1Z"
        fill="#ffbe2e"
        stroke="var(--ink)"
        stroke-width="2"
        stroke-linejoin="round"
      />
    </svg>
    <h1>接力故事册</h1>
  </header>
  {#if draft.writing}
    <div class="sheet">
      <h2>{draft.order === 1 ? '写个开头' : '接着写一页'}</h2>
      {#if draft.order === 1}
        <p>写你自己的故事，或者从这句找灵感。</p>
        <p class="prompt">
          {STARTERS[
            [...draft.thread].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % STARTERS.length
          ]}
        </p>
      {:else if openPage}
        <blockquote>{openPage.text}</blockquote>
      {/if}
      <label for="relay-text">我的这一段</label>
      <textarea
        id="relay-text"
        rows="5"
        bind:this={editor}
        value={draft.text}
        maxlength={2 * CHAPTER_MAX}
        readonly={busy || published}
        disabled={paused}
        oncompositionstart={() => compose(true)}
        oncompositionend={() => compose(false)}
        oninput={capture}
        aria-describedby="relay-count"></textarea>
      <p id="relay-count">{length} 字 · 写 {CHAPTER_MIN} 到 {CHAPTER_MAX} 字</p>
      <div class="actions">
        <button
          class="cap btn small sun"
          disabled={paused || busy || !nextChapter}
          onclick={publish}
        >
          {published ? '完成结算' : '装订这一页'}
        </button>
        <button
          class="cap btn small"
          disabled={paused || busy}
          onclick={() => read(pages.length ? draft.thread : '', draft.pageId)}
        >
          返回书架
        </button>
      </div>
    </div>
  {:else if openPage}
    <article class="sheet">
      <h2 tabindex="-1" bind:this={pageTitle}>第 {pageIndex + 1} / {pages.length} 页</h2>
      <p class="byline">{author(openPage.memberId)} 写</p>
      <p class="chapter">{openPage.text}</p>
      <div class="actions">
        <button
          class="cap btn small"
          disabled={paused || pageIndex === 0}
          onclick={() => read(draft.thread, pages[pageIndex - 1]?.id)}
        >
          上一页
        </button>
        <button
          class="cap btn small"
          disabled={paused || pageIndex === pages.length - 1}
          onclick={() => read(draft.thread, pages[pageIndex + 1]?.id)}
        >
          下一页
        </button>
        <button
          class="cap btn small sun"
          disabled={paused || (pages.at(-1)?.page ?? 0) >= 160}
          onclick={write}
        >
          接着写
        </button>
      </div>
    </article>
    <button class="cap btn small" disabled={paused} onclick={() => read('')}>返回书架</button>
  {:else}
    {#if items}
      <p>{library.size ? '挑一本故事翻开看看。' : '书架是空的，来写个开头吧。'}</p>
      <ul class="books" aria-label="书架">
        {#each [...library] as [thread, chapters] (thread)}
          <li>
            <button class="cap btn small book" disabled={paused} onclick={() => read(thread)}>
              <span>{title(chapters[0]!.text)}</span><small>{chapters.length} 页</small>
            </button>
          </li>
        {/each}
      </ul>
    {:else if !error}
      <p role="status">正在打开书架…</p>
    {/if}
    <button class="cap btn small sun" disabled={paused || !items} onclick={write}>
      写一本新的
    </button>
  {/if}
  {#if error}
    <div role="alert">{error}</div>
    {#if !items}<button
        class="cap btn small"
        onclick={() => {
          error = '';
          refresh++;
        }}
      >
        重读故事册
      </button>{/if}
  {/if}
</section>

<style>
  .story {
    background: #e8e2fc;
    width: min(590px, 100%);
    text-align: left;
    padding: clamp(12px, 4vw, 22px);
    display: grid;
    justify-items: start;
    gap: 12px;
  }
  header {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  header svg {
    width: 62px;
    flex: none;
  }
  h1,
  h2 {
    font: 400 clamp(23px, 5vw, 36px)/1.15 var(--f-head);
  }
  h2 {
    font-size: 25px;
  }
  .sheet {
    width: 100%;
    min-width: 0;
    display: grid;
    gap: 9px;
    padding: 15px;
    border: 2px solid var(--ink);
    border-left: 7px solid #7765aa;
    border-radius: 12px;
    background: #fff9e9;
  }
  .chapter,
  blockquote,
  .prompt,
  .book {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .chapter {
    font-size: 20px;
    line-height: 1.6;
  }
  blockquote,
  .prompt {
    border-left: 3px solid #7765aa;
    padding-left: 10px;
    color: #51446c;
  }
  .byline,
  small {
    color: #51446c;
  }
  textarea {
    width: 100%;
    padding: 9px;
    border: 2px solid var(--ink);
    border-radius: 8px;
    font: 400 18px/1.5 var(--f-body);
    color: var(--ink);
    background: white;
    resize: vertical;
  }
  textarea:focus-visible,
  h2:focus-visible {
    outline: 3px solid #7765aa;
    outline-offset: 2px;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
  }
  .books {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 170px), 1fr));
    gap: 11px;
    width: 100%;
    list-style: none;
    padding: 0;
  }
  .book {
    display: grid;
    gap: 4px;
    width: 100%;
    text-align: left;
  }
  button:disabled {
    opacity: 0.65;
  }
</style>
