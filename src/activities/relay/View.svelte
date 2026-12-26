<!-- 翻看独立书页，接力写出的章节会自动装订。by AI.Coding -->
<script lang="ts">
  import { tick } from 'svelte';
  import { beep } from '../../audio/sound';
  import { app, REST_AFTER_MS } from '../../ui/state.svelte';
  import Avatar from '../../ui/components/Avatar.svelte';
  import DiscardDraftDialog from '../../ui/components/DiscardDraftDialog.svelte';
  import { AVATARS } from '../../ui/art';
  import type { ActivityViewProps, FamilyItem, Json } from '../types';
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
  let draftCopies = $state.raw<
    Array<{ id: string; savedAt: number; title?: string; payload: Json }>
  >([]);
  let draftBoxOpen = $state(false);
  let pendingPage = $state.raw<{ thread: string; pageId: string }>();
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
    const member = app.profile?.id;
    void Promise.all([
      repo.listFamilyItems('relay'),
      member ? repo.listCreativeDraftCopies(member, 'relay') : Promise.resolve([]),
    ]).then(
      ([rows, copies]) => {
        if (live) {
          items = rows;
          draftCopies = copies;
        }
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

  async function restoreDraftCopy(payload: Json) {
    if (paused || busy || !payload || typeof payload !== 'object' || Array.isArray(payload)) return;
    const obj = payload as Record<string, unknown>;
    const thread = typeof obj.thread === 'string' && obj.thread ? obj.thread : crypto.randomUUID();
    const pageId = typeof obj.pageId === 'string' ? obj.pageId : '';
    const order =
      typeof obj.order === 'number' && Number.isInteger(obj.order) && obj.order >= 1
        ? obj.order
        : 1;
    const text = typeof obj.text === 'string' ? obj.text : '';
    error = '';
    update({ thread, pageId, order, text, writing: true }, true);
    draftBoxOpen = false;
    await tick();
    editor?.focus();
  }

  /** 翻页后把焦点带回正文标题，屏幕阅读器也能接着读。 */
  async function read(thread: string, pageId = '') {
    if (draft.writing && draft.text.trim()) {
      pendingPage = { thread, pageId };
      return;
    }
    await showPage(thread, pageId);
  }

  async function showPage(thread: string, pageId: string) {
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

{#snippet writeBook()}
  <button class="cap btn small primary" disabled={paused || !items} onclick={write}>
    写一本新的
  </button>
{/snippet}

{#snippet shelfArt(empty = false)}
  <svg
    class="relay-shelf-art"
    viewBox="0 0 324 162"
    aria-hidden="true"
    fill="none"
    stroke="var(--ink)"
    stroke-width="3.5"
    stroke-linecap="round"
    stroke-linejoin="round"
  >
    <path d="M29 145V58q0-43 42-43h183q42 0 42 43v87" fill="var(--act-tint)" />
    <path d="M41 143V62q0-33 33-33h179q31 0 31 33v81" stroke="var(--card)" stroke-width="4" />
    {#if empty}
      <path d="M53 120h82m46 0h90" stroke="var(--act-deep)" opacity=".5" />
      <path d="M151 77h22m-11-11v22M210 61h12m-6-6v12M101 92h12m-6-6v12" stroke="var(--act-deep)" />
      <path d="M144 115q10-4 18 2 8-6 18-2v24q-10-3-18 2-9-5-18-2Z" fill="var(--card)" />
      <path d="M162 118v22" />
    {:else}
      <rect x="52" y="75" width="28" height="69" rx="5" fill="var(--sea)" />
      <rect x="80" y="62" width="28" height="82" rx="5" fill="var(--act-deep)" />
      <rect x="108" y="97" width="23" height="47" rx="4" fill="var(--ring)" />
      <path d="M58 86h16m-16 46h16m13-57h14m-14 11h14m14 42h9" stroke="var(--card)" />
      <path d="M137 145v-17h83v17Zm7-17v-12h73v12Z" fill="var(--paper)" />
      <path d="M179 93q-24-16-41-9v31q23-5 41 8 16-13 41-8V84q-17-7-41 9Z" fill="var(--card)" />
      <path
        d="M179 93v30m-34-29q13-2 24 4m-24 4q13-2 24 4m20-8q12-7 23-4"
        stroke="var(--act-deep)"
      />
      <path d="M242 119h34l-6 25h-22Z" fill="var(--paper-2)" />
      <path d="M258 119q-24-6-19-28 15 2 19 20 2-24 17-28 5 20-17 36Z" fill="var(--good)" />
      <path d="m152 52 5 9 10 1-7 7 1 10-9-5-9 5 2-10-8-7 10-1Z" fill="var(--ring)" />
    {/if}
    <path d="M18 143h289v12H18Z" fill="var(--paper-2)" />
    <path d="M36 155v6m252-6v6" />
  </svg>
{/snippet}

<section class="relay-library" aria-label="家庭接力故事册">
  <header class="relay-stage">
    <div class="relay-heading">
      <h1>接力故事册</h1>
      {#if !draft.writing && !openPage && items}
        <p class="relay-chip">书架上有 <b>{library.size}</b> 本书</p>
      {/if}
    </div>
    {@render shelfArt()}
  </header>
  {#if draft.writing}
    <div class="relay-spread">
      <div class="relay-page">
        <h2>{draft.order === 1 ? '写个开头' : '接着写一页'}</h2>
        {#if draft.order === 1}
          <p>写你自己的故事，或者从这句找灵感。</p>
          <p class="relay-prompt">
            {STARTERS[
              [...draft.thread].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % STARTERS.length
            ]}
          </p>
        {:else if openPage}
          <div class="relay-byline">
            <Avatar
              name={app.profiles.find(({ id }) => id === openPage.memberId)?.avatar ?? ''}
              size={34}
            />
            {author(openPage.memberId)} 写
          </div>
          <blockquote class="relay-chapter">{openPage.text}</blockquote>
        {/if}
      </div>
      <div class="relay-page">
        <span class="relay-bookmark">轮到你接笔 · 第 {draft.order} 页</span>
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
        <p class="relay-chip" id="relay-count">
          <b>{length}</b> 字 · 写 {CHAPTER_MIN} 到 {CHAPTER_MAX} 字
        </p>
        <div class="relay-actions">
          <button
            class="cap btn small primary"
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
    </div>
  {:else if openPage}
    <article class="relay-spread">
      <div class="relay-page">
        <h2 tabindex="-1" bind:this={pageTitle}>{title(pages[0]!.text)}</h2>
        <p class="relay-chip">第 <b>{pageIndex + 1} / {pages.length}</b> 页</p>
        <div class="relay-byline">
          <Avatar
            name={app.profiles.find(({ id }) => id === openPage.memberId)?.avatar ?? ''}
            size={34}
          />
          {author(openPage.memberId)} 写
        </div>
        {#if (pages.at(-1)?.page ?? 0) < 160}<span class="relay-bookmark">
            下一页，轮到你接笔
          </span>{/if}
      </div>
      <div class="relay-page">
        <p class="relay-chapter">{openPage.text}</p>
        <div class="relay-actions">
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
            class="cap btn small primary"
            disabled={paused || (pages.at(-1)?.page ?? 0) >= 160}
            onclick={write}
          >
            接着写
          </button>
        </div>
      </div>
    </article>
    <button class="cap btn small" disabled={paused} onclick={() => read('')}>返回书架</button>
  {:else}
    {#if items && library.size}
      <div class="relay-shelves">
        <ul class="relay-books" aria-label="书架">
          {#each [...library] as [thread, chapters] (thread)}
            <li>
              <button
                class="cap btn small relay-spine"
                disabled={paused}
                onclick={() => read(thread)}
              >
                <span>{title(chapters[0]!.text)}</span><small>{chapters.length} 页</small>
              </button>
            </li>
          {/each}
        </ul>
        {@render writeBook()}
      </div>
    {:else if items}
      <div class="relay-empty">
        {@render shelfArt(true)}
        <p>书架是空的，来写个开头吧。</p>
        {@render writeBook()}
      </div>
    {:else if !error}
      <p role="status">正在打开书架…</p>
      {@render writeBook()}
    {/if}
  {/if}
  {#if draftCopies.length > 0}
    <div class="relay-drafts">
      <button
        type="button"
        class="cap btn small"
        disabled={paused || busy}
        aria-expanded={draftBoxOpen}
        onclick={() => (draftBoxOpen = !draftBoxOpen)}
      >
        历史草稿 · {draftCopies.length} 份
      </button>
      {#if draftBoxOpen}
        <ul class="relay-draft-list" aria-label="保留的故事草稿">
          {#each draftCopies as copy (copy.id)}
            {@const copyObj =
              copy.payload && typeof copy.payload === 'object' && !Array.isArray(copy.payload)
                ? (copy.payload as Record<string, unknown>)
                : null}
            {@const copyText = typeof copyObj?.text === 'string' ? copyObj.text.trim() : ''}
            <li>
              <div class="relay-draft-meta">
                <strong>{copy.title || copyText || '未命名故事页'}</strong>
                {#if copyText}<small>{chapterLength(copyText)} 字</small>{/if}
              </div>
              <button
                type="button"
                class="cap btn small"
                disabled={paused || busy}
                onclick={() => void restoreDraftCopy(copy.payload)}
              >
                找回草稿
              </button>
            </li>
          {/each}
        </ul>
      {/if}
    </div>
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

<DiscardDraftDialog
  open={!!pendingPage && !paused}
  message="返回后，这一页的草稿会丢失。"
  onClose={() => (pendingPage = undefined)}
  onDiscard={() => {
    if (!pendingPage) return;
    const { thread, pageId } = pendingPage;
    pendingPage = undefined;
    void showPage(thread, pageId);
  }}
/>

<style>
  .relay-library {
    width: min(100%, 860px);
    display: grid;
    gap: 17px;
    justify-items: start;
    text-align: left;
    overflow-wrap: anywhere;
  }
  .relay-stage,
  .relay-spread,
  .relay-empty,
  .relay-shelves {
    width: 100%;
    min-width: 0;
    border: var(--bw) solid var(--ink);
    border-radius: 24px;
    box-shadow: 0 6px 0 var(--ink);
  }
  .relay-stage {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(150px, 42%);
    align-items: center;
    padding: 14px clamp(12px, 4vw, 32px) 0;
    background:
      repeating-linear-gradient(-35deg, transparent 0 22px, #fff4 22px 28px), var(--act-tint);
    overflow: hidden;
  }
  .relay-heading {
    display: grid;
    gap: 10px;
    justify-items: start;
    padding-block: 12px;
  }
  h1,
  h2 {
    font: 400 clamp(28px, 5vw, 42px)/1.1 var(--f-head);
  }
  h2 {
    font-size: 27px;
  }
  .relay-chip {
    width: fit-content;
    padding: 2px 10px;
    border: 2px solid var(--ink);
    border-radius: 99px;
    background: #fff;
    font-size: 14px;
  }
  .relay-chip b {
    font: 800 18px/1.2 var(--f-num);
  }
  .relay-shelf-art {
    display: block;
    width: 100%;
  }
  .relay-empty {
    display: grid;
    justify-items: center;
    gap: 12px;
    padding: 20px 14px;
    background: var(--card);
    text-align: center;
  }
  .relay-empty .relay-shelf-art {
    width: min(100%, 237px);
  }
  .relay-shelves {
    display: grid;
    gap: 16px;
    justify-items: start;
    padding: 20px;
    background: var(--paper);
  }
  .relay-books {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 109px), 1fr));
    gap: 13px 9px;
    width: 100%;
    list-style: none;
    padding: 0 6px;
    border-inline: 3px solid var(--ink);
    border-radius: 12px 12px 6px 6px;
    background:
      repeating-linear-gradient(
        to bottom,
        transparent 0 162px,
        var(--ink) 162px 165px,
        color-mix(in srgb, var(--ring) 31%, var(--ink)) 165px 170px,
        transparent 170px 183px
      ),
      color-mix(in srgb, var(--act-deep) 14%, var(--paper));
  }
  .relay-books li {
    display: grid;
    justify-items: center;
    min-width: 0;
    padding: 8px 4px 0;
    padding-bottom: 8px;
  }
  .relay-spine {
    --spine: var(--act-tint);
    width: min(100%, 128px);
    height: 154px;
    gap: 8px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    text-align: left;
    padding: 14px 8px 12px 16px;
    border-radius: 11px 6px 6px 11px;
    overflow-wrap: anywhere;
    background:
      linear-gradient(
        90deg,
        color-mix(in srgb, var(--ink) 22%, transparent) 0 6px,
        #fff8 6px 9px,
        transparent 9px
      ),
      var(--spine);
  }
  .relay-books li:nth-child(4n + 2) .relay-spine {
    --spine: var(--sea);
  }
  .relay-books li:nth-child(4n + 3) .relay-spine {
    --spine: color-mix(in srgb, var(--ring) 54%, var(--paper));
  }
  .relay-books li:nth-child(4n + 4) .relay-spine {
    --spine: color-mix(in srgb, var(--good) 30%, var(--paper));
  }
  .relay-spine small {
    width: 100%;
    padding-top: 5px;
    border-top: 2px solid var(--ink);
    font: 800 14px var(--f-num);
  }
  .relay-spread {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    background: var(--act-deep);
    padding: 0 5px 7px;
  }
  .relay-page {
    min-width: 0;
    display: grid;
    align-content: start;
    justify-items: start;
    gap: 12px;
    padding: clamp(13px, 3vw, 25px);
    background: var(--paper);
    border-bottom: var(--bw) solid var(--ink);
  }
  .relay-page:first-child {
    border-right: 2px solid var(--ink);
    border-radius: 19px 0 12px 15px;
    background: linear-gradient(90deg, transparent 93%, #0001), var(--paper);
  }
  .relay-page:last-child {
    border-radius: 0 19px 15px 12px;
    background: linear-gradient(90deg, #0001, transparent 7%), var(--card);
  }
  .relay-bookmark {
    background: var(--act-tint);
    color: var(--ink);
    padding: 7px 22px 7px 10px;
    clip-path: polygon(0 0, 100% 0, calc(100% - 10px) 50%, 100% 100%, 0 100%);
    box-shadow: inset 3px 0 var(--act-deep);
    font-size: 14px;
    font-weight: 700;
  }
  .relay-byline,
  .relay-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 9px;
    align-items: center;
  }
  .relay-byline,
  label {
    font-size: 14px;
    color: var(--ink-soft);
    font-weight: 700;
  }
  .relay-chapter,
  .relay-prompt,
  textarea {
    width: 100%;
    line-height: 30px;
    background-image: repeating-linear-gradient(
      transparent 0 29px,
      color-mix(in srgb, var(--act-deep) 31%, transparent) 29px 30px
    );
    background-origin: content-box;
    white-space: pre-wrap;
  }
  .relay-chapter {
    min-height: 90px;
    font-size: 17px;
  }
  .relay-prompt {
    font-size: 17px;
  }
  textarea {
    min-width: 0;
    padding: 8px;
    border: 2px solid var(--ink);
    border-radius: 12px;
    background-color: var(--card);
    color: var(--ink);
    font-family: var(--f-type);
    font-size: 17px;
    caret-color: var(--act-deep);
    resize: vertical;
    user-select: text;
  }
  textarea:focus-visible {
    outline: 3px solid var(--act-deep);
    outline-offset: 2px;
  }
  .relay-library .primary {
    background: var(--act-deep);
    color: #fff;
  }
  .relay-library button {
    min-height: 40px;
  }
  button:disabled {
    opacity: 0.64;
  }
  .relay-drafts {
    width: 100%;
    display: grid;
    gap: 8px;
    justify-items: start;
  }
  .relay-draft-list {
    width: 100%;
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 8px;
  }
  .relay-draft-list li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 10px 14px;
    border: 2px solid var(--ink);
    border-radius: 14px;
    background: var(--card);
  }
  .relay-draft-meta {
    display: grid;
    gap: 2px;
    min-width: 0;
  }
  .relay-draft-meta strong {
    font-size: 15px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .relay-draft-meta small {
    font-size: 13px;
    color: var(--ink-soft);
  }
  @media (max-width: 720px) {
    .relay-spread {
      grid-template-columns: minmax(0, 1fr);
    }
    .relay-page:first-child {
      border-right: 0;
      border-radius: 19px 19px 0 0;
    }
    .relay-page:last-child {
      border-radius: 0 0 15px 15px;
    }
  }
  @media (max-width: 390px) {
    .relay-stage {
      grid-template-columns: minmax(0, 1fr) minmax(0, 43%);
    }
    .relay-shelves {
      padding: 12px;
    }
  }
</style>
