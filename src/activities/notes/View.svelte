<!-- 家庭信箱保留纸条、打字稿和拆信回执。by AI.Coding -->
<script lang="ts">
  import { tick } from 'svelte';
  import { beep } from '../../audio/sound';
  import ActivityEmblem from '../ActivityEmblem.svelte';
  import Avatar from '../../ui/components/Avatar.svelte';
  import DiscardDraftDialog from '../../ui/components/DiscardDraftDialog.svelte';
  import { AVATARS } from '../../ui/art';
  import { app, REST_AFTER_MS } from '../../ui/state.svelte';
  import type { ActivityViewProps, FamilyItem, Json } from '../types';
  import { copyText, NOTE_MAX, readNote, TEMPLATES, validAnswer } from './logic';

  type Mode = 'inbox' | 'write' | 'copy' | 'reply' | 'read';
  type Draft = { mode: Mode; id: string; to: string; text: string };
  const empty: Draft = { mode: 'inbox', id: '', to: '', text: '' };
  let { runId, paused, elapsedMs, checkpoint, compose, update, finish }: ActivityViewProps =
    $props();
  let items = $state.raw<(FamilyItem & { pending?: boolean })[]>();
  let refresh = $state(0);
  let editor = $state<HTMLTextAreaElement>();
  let heading = $state<HTMLHeadingElement>();
  let busy = $state(false);
  let failed = $state(false);
  let notice = $state('');
  let pin = $state('');
  let pinMessage = $state('');
  let draftCopies = $state.raw<
    Array<{ id: string; savedAt: number; title?: string; payload: Json }>
  >([]);
  let draftBoxOpen = $state(false);
  let pendingNote = $state.raw<{ mode: Mode; id: string }>();
  const member = $derived(app.profile?.id ?? '');
  const draft = $derived((checkpoint as Draft | null) ?? empty);
  const source = $derived(items?.find(({ id }) => id === draft.id));
  const original = $derived(source && readNote(source.json));
  const savedAnswer = $derived(
    items?.find((item) => item.id === runId && item.memberId === member),
  );
  const opened = $derived(
    new Set(
      (items ?? []).flatMap((item) => {
        const note = readNote(item.json);
        return item.memberId === member && note?.replyTo ? [note.replyTo] : [];
      }),
    ),
  );
  const inbox = $derived(
    (items ?? [])
      .flatMap((item) => {
        const note = readNote(item.json);
        return note?.to === member && note.mode !== 'copy' && !item.pending ? [{ item, note }] : [];
      })
      .sort((a, b) => b.item.createdAt - a.item.createdAt || a.item.id.localeCompare(b.item.id)),
  );
  const sent = $derived(
    (items ?? [])
      .flatMap((item) => {
        const note = readNote(item.json);
        return item.memberId === member && note && note.mode !== 'copy' ? [{ item, note }] : [];
      })
      .sort((a, b) => b.item.createdAt - a.item.createdAt || a.item.id.localeCompare(b.item.id)),
  );
  const answer = $derived(
    readNote({
      replyTo: draft.id,
      to: source?.memberId,
      text: draft.text.trim(),
      mode: draft.mode,
    }),
  );
  const canOpen = $derived(
    !!(savedAnswer && readNote(savedAnswer.json)?.replyTo === draft.id) ||
      (!!answer &&
        !opened.has(draft.id) &&
        answer.to !== member &&
        validAnswer(answer, member, source)),
  );

  $effect(() => {
    void app.dataRev;
    void refresh;
    const repo = app.repo;
    if (!repo) return;
    let live = true;
    void Promise.all([
      repo.listFamilyItems('note'),
      member ? repo.listCreativeDraftCopies(member, 'notes') : Promise.resolve([]),
    ]).then(
      ([rows, copies]) => {
        if (live) {
          items = rows;
          draftCopies = copies;
          failed = false;
        }
      },
      () => {
        if (live) failed = true;
      },
    );
    return () => (live = false);
  });

  $effect(() => {
    const mark = Math.floor(elapsedMs / 5000);
    const reading = draft.mode === 'inbox' || draft.mode === 'read';
    if (mark && reading && !paused && !busy && app.practiceMs >= REST_AFTER_MS)
      update(checkpoint, true);
  });

  async function restoreDraftCopy(payload: Json) {
    if (paused || busy || !payload || typeof payload !== 'object' || Array.isArray(payload)) return;
    const obj = payload as Record<string, unknown>;
    const rawMode = obj.mode;
    const mode: Mode =
      rawMode === 'copy' || rawMode === 'reply' || rawMode === 'write' ? rawMode : 'write';
    const id = typeof obj.id === 'string' && obj.id ? obj.id : crypto.randomUUID();
    const to = typeof obj.to === 'string' ? obj.to : '';
    const text = typeof obj.text === 'string' ? obj.text : '';
    update({ mode, id, to, text }, true);
    draftBoxOpen = false;
    notice = '已找回保留的纸条草稿。';
    await tick();
    editor?.focus();
  }

  /** 切换纸条时把焦点带到新标题或正在写的纸条。 */
  async function switchTo(mode: Mode, id = '', saved = false) {
    if (!saved && draft.text.trim()) {
      pendingNote = { mode, id };
      return;
    }
    await showNote(mode, id);
  }

  async function showNote(mode: Mode, id: string) {
    notice = '';
    pinMessage = '';
    pin = '';
    update({ ...empty, mode, id }, true);
    await tick();
    if (mode === 'copy' || mode === 'reply') editor?.focus();
    else heading?.focus();
  }

  /** 姓名为空时显示头像名称。 */
  function name(id: string) {
    const profile = app.profiles.find((entry) => entry.id === id);
    return profile?.name || AVATARS[profile?.avatar ?? '']?.label || '家人';
  }

  /** 输入法候选过程保留文字，上屏后再给护眼安全点。 */
  function capture(event: Event & { currentTarget: HTMLTextAreaElement }) {
    if ('isComposing' in event && event.isComposing) return;
    update(
      { ...draft, text: event.currentTarget.value },
      !(event instanceof InputEvent && event.isComposing),
    );
  }

  /** 验证大人的 PIN，并唤醒包括曾离线保存的纸条在内的同步。 */
  async function verify() {
    if (paused || busy || !/^\d{4}$/.test(pin)) return;
    busy = true;
    try {
      await app.verifyPin(pin);
      pinMessage = '可以寄纸条啦。';
      app.requestSync(0);
    } catch {
      pinMessage = '暂时没验证成功，请检查网络和 PIN。';
    } finally {
      pin = '';
      busy = false;
    }
  }

  /** 第一次开信留下一条回执；回信也是收件人下一张可拆的纸条。 */
  async function openNote() {
    const route = app.route;
    if (paused || busy || !canOpen || !app.repo) return;
    const proof = draft.id;
    busy = true;
    notice = '';
    try {
      const saved = (await app.repo.listFamilyItems('note')).find(
        (item) => item.id === runId && item.memberId === member,
      );
      if (app.route !== route) return;
      if (!saved && answer?.replyTo)
        await app.saveFamilyItem({
          id: runId,
          type: 'note',
          json: { to: answer.to, text: answer.text, mode: answer.mode, replyTo: answer.replyTo },
          deleted: false,
        });
      if (app.route !== route) return;
      beep('ok');
      finish(proof);
    } catch {
      notice = '没有存好，请再试一次。';
    } finally {
      busy = false;
    }
  }

  /** 新纸条可先存本机，服务端要求家长 PIN 后才投递。 */
  async function send() {
    if (paused || busy || draft.mode !== 'write' || !app.repo) return;
    const note = readNote({ to: draft.to, text: draft.text.trim() });
    if (!note || note.to === member) return;
    const route = app.route;
    const id = draft.id;
    busy = true;
    try {
      const alreadySaved = (await app.repo.listFamilyItems('note')).some((item) => item.id === id);
      if (app.route !== route) return;
      if (!alreadySaved)
        await app.saveFamilyItem({
          id,
          type: 'note',
          json: { to: note.to, text: note.text },
          deleted: false,
        });
      if (app.route !== route) return;
      beep('ok');
      await switchTo('inbox', '', true);
      notice = app.pinOk ? '纸条已存好，等同步送达。' : '纸条已存，请家长用 PIN 寄出。';
    } catch {
      notice = '纸条暂时没存好，请再试一次。';
    } finally {
      busy = false;
    }
  }
</script>

{#snippet writeButton()}
  <button
    class="cap btn small primary"
    disabled={paused}
    onclick={() => switchTo('write', crypto.randomUUID())}
  >
    写新纸条
  </button>
{/snippet}

{#snippet pinForm()}
  {#if !app.pinOk}
    <label for="note-pin">寄新纸条请家长输入 PIN</label>
    <div class="note-actions">
      <input
        id="note-pin"
        type="password"
        inputmode="numeric"
        maxlength="4"
        autocomplete="off"
        bind:value={pin}
        disabled={paused || busy}
        onkeydown={(event) => {
          if (event.key === 'Enter') void verify();
        }}
      />
      <button
        class="cap btn small"
        disabled={paused || busy || !/^\d{4}$/.test(pin)}
        onclick={verify}
      >
        验证 PIN
      </button>
    </div>
  {/if}
  <p role="status">{pinMessage}</p>
{/snippet}

{#snippet postage()}
  <svg class="note-postage" viewBox="0 0 46 54" aria-hidden="true">
    <path
      d="M5 5h36v44H5Z"
      fill="var(--card)"
      stroke="var(--ink)"
      stroke-width="3"
      stroke-dasharray="3 3"
    />
    <rect x="10" y="10" width="26" height="34" rx="3" fill="var(--sea)" />
    <path
      d="M15 35q4-4 8 0t8 0m-15-6 7-11 7 11Z"
      fill="var(--act-deep)"
      stroke="var(--ink)"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
    />
  </svg>
{/snippet}

{#snippet emptyLetter()}
  <svg
    class="note-empty-art"
    viewBox="0 0 170 98"
    aria-hidden="true"
    fill="none"
    stroke="var(--ink)"
    stroke-width="3"
    stroke-linecap="round"
    stroke-linejoin="round"
  >
    <path d="M21 89h128" stroke="var(--act-deep)" opacity=".55" />
    <path d="m46 46 39-29 39 29v37H46Z" fill="var(--act-tint)" />
    <path d="M61 12h48v62H61Z" fill="var(--card)" />
    <path d="M71 23h15m-15 9h26m-26 9h20" stroke="var(--act-deep)" />
    <path d="m46 46 39 23 39-23v37H46Zm0 37 27-21m51 21-27-21" fill="var(--paper-2)" />
    <path d="M31 36v14m-7-7h14m103 9v12m-6-6h12" stroke="var(--act-deep)" />
  </svg>
{/snippet}

<section class="note-mailroom" aria-label="家庭信箱">
  <header class="note-stage">
    <div class="note-title">
      <ActivityEmblem id="notes" size={40} />
      <h1>家庭纸条</h1>
    </div>
    <svg
      class="note-house"
      viewBox="0 0 300 226"
      aria-hidden="true"
      fill="none"
      stroke="var(--ink)"
      stroke-width="3.5"
      stroke-linecap="round"
      stroke-linejoin="round"
    >
      <path d="M6 192q54-33 114-15t174-3v50H6Z" fill="var(--paper-2)" stroke="none" />
      <path d="M24 192h253" opacity=".4" />
      <path
        d="M21 54q5-11 16-6 10-14 22-3 8-1 12 9Zm191-17q6-10 16-5 8-12 19-2 9 0 14 7Z"
        fill="var(--card)"
        stroke="none"
      />
      <circle cx="151" cy="53" r="19" fill="var(--ring)" />
      <path d="M156 163h107v-52l-54-46-53 46Z" fill="var(--card)" />
      <path d="M232 84V65h15v32M147 112l62-55 63 55-10 9-53-47-53 47Z" fill="var(--act-deep)" />
      <path d="M199 163v-28a12 12 0 0 1 24 0v28Z" fill="var(--act-tint)" />
      <rect x="166" y="118" width="21" height="20" rx="4" fill="var(--sea)" />
      <rect x="233" y="118" width="21" height="20" rx="4" fill="var(--sea)" />
      <path d="M208 145h.1m-76 19h144" />
      <path
        d="M41 189v-30m17 30v-25m-8 23q-12-21-26-15 4 13 17 13m14-1q11-16 23-11-4 11-18 11"
        fill="var(--good)"
      />
      <path d="M89 143h17v45H89Z" fill="var(--act-deep)" />
      <path d="M61 147v-36a31 31 0 0 1 31-31h28a22 22 0 0 1 22 22v45Z" fill="var(--act-deep)" />
      <path d="M61 147v-36a31 31 0 0 1 62 0v36Z" fill="var(--bad)" />
      <path d="M71 119h42" stroke-width="6" />
      <path d="m82 129 10 7 10-7m-24-29q9-12 21-7" stroke="var(--card)" />
      <path d="M141 110V71h23l-5 10 5 10h-23" fill="var(--ring)" />
      <path d="m124 192 11-7m-1 8 15-3m102-2 11 5" stroke="var(--act-deep)" />
    </svg>
  </header>
  <div class="note-workspace">
    {#if draft.mode === 'inbox'}
      <h2 tabindex="-1" bind:this={heading}>我的信箱</h2>
      {#if items && !inbox.length}
        <div class="note-empty">
          {@render emptyLetter()}
          <p>还没有给你的纸条。</p>
          {@render writeButton()}
        </div>
      {:else}
        {#if items}
          <ul class="note-list" aria-label="收到的纸条">
            {#each inbox as { item, note } (item.id)}
              {@const read = opened.has(item.id)}
              <li class="note-letter">
                <div class="note-addressee">
                  <Avatar
                    name={app.profiles.find(({ id }) => id === item.memberId)?.avatar ?? ''}
                    size={38}
                  />
                  <div class="note-copy">
                    <strong>{name(item.memberId)} 的纸条</strong>
                    {#if read}<p>{note.text}</p>{/if}
                  </div>
                  {@render postage()}
                </div>
                <div class="note-letter-foot">
                  {#if !read}
                    <span class="note-seal">
                      <svg
                        viewBox="0 0 32 32"
                        aria-hidden="true"
                        stroke="var(--ink)"
                        stroke-width="2.5"
                        stroke-linejoin="round"
                      >
                        <path
                          d="M15 3c4-2 6 2 9 3 4 1 3 5 5 8 2 4-2 6-3 10-1 3-6 3-9 5-4 2-7-2-10-3-3-1-3-6-4-9-2-4 2-6 3-9 1-4 6-4 9-5Z"
                          fill="var(--bad)"
                        />
                        <path d="M16 13c-5-5-12 2 0 8 12-6 5-13 0-8Z" fill="var(--act-tint)" />
                      </svg>
                      还没拆开
                    </span>
                  {/if}
                  <button
                    class="cap btn small"
                    disabled={paused}
                    onclick={() => switchTo(read ? 'read' : 'copy', item.id)}
                  >
                    {read ? '查看' : '拆开'}
                  </button>
                </div>
              </li>
            {/each}
          </ul>
        {:else if !failed}<p role="status">正在打开信箱…</p>{/if}
        {@render writeButton()}
      {/if}
      {#if sent.length}
        <details>
          <summary class="cap btn small">寄过的纸条</summary>
          {#if sent.some(({ item }) => item.pending)}{@render pinForm()}{/if}
          <ul class="note-list" aria-label="寄过的纸条">
            {#each sent as { item, note } (item.id)}
              <li class="note-letter">
                <div class="note-addressee">
                  <Avatar
                    name={app.profiles.find(({ id }) => id === note.to)?.avatar ?? ''}
                    size={38}
                  />
                  <div class="note-copy">
                    <strong>给 {name(note.to)}</strong>
                    <p>{note.text}</p>
                    {#if item.pending}<small>等同步寄出</small>{/if}
                  </div>
                  {@render postage()}
                </div>
              </li>
            {/each}
          </ul>
        </details>
      {/if}
    {:else if draft.mode === 'write'}
      <div class="note-sheet">
        <h2 tabindex="-1" bind:this={heading}>寄一张纸条</h2>
        <label for="note-to">寄给谁</label>
        <select
          id="note-to"
          value={draft.to}
          disabled={paused || busy}
          onchange={(event) => update({ ...draft, to: event.currentTarget.value }, true)}
        >
          <option value="">选一位家人</option>
          {#each app.profiles.filter((profile) => profile.id !== member) as profile (profile.id)}
            <option value={profile.id}>
              {name(profile.id)}
            </option>
          {/each}
        </select>
        <div class="note-actions" aria-label="纸条模板">
          {#each TEMPLATES as template, index (template)}
            <button
              class="cap btn small"
              aria-label={`使用这句话：${template}`}
              disabled={paused || busy}
              onclick={async () => {
                update({ ...draft, text: template }, true);
                await tick();
                editor?.focus();
              }}
            >
              句子 {index + 1}
            </button>
          {/each}
        </div>
        <label for="note-write">写一句话</label>
        <textarea
          id="note-write"
          rows="3"
          bind:this={editor}
          value={draft.text}
          maxlength={NOTE_MAX}
          disabled={paused}
          readonly={busy}
          oninput={capture}
          oncompositionstart={() => compose(true)}
          oncompositionend={(event) => {
            compose(false);
            capture(event);
          }}></textarea>
        {@render pinForm()}
        <div class="note-actions">
          <button
            class="cap btn small primary"
            disabled={paused || busy || !draft.to || !draft.text.trim()}
            onclick={send}
          >
            {app.pinOk ? '寄出纸条' : '先存下纸条'}
          </button>
          <button class="cap btn small" disabled={paused || busy} onclick={() => switchTo('inbox')}>
            回信箱
          </button>
        </div>
      </div>
    {:else if original && source}
      <div class="note-sheet">
        <div class="note-addressee">
          <Avatar
            name={app.profiles.find(({ id }) => id === source.memberId)?.avatar ?? ''}
            size={38}
          />
          <h2>{name(source.memberId)} 写给你</h2>
        </div>
        {#if draft.mode === 'copy'}
          {@const expected = Array.from(copyText(original.text))}
          {@const typed = Array.from(copyText(draft.text))}
          {@const mismatch = expected.findIndex((char, i) => char !== typed[i])}
          {@const count = mismatch === -1 ? expected.length : mismatch}
          {@const originalChars = Array.from(original.text.trim())}
          {@const display = originalChars.length === expected.length ? originalChars : expected}
          <!-- 逐字标示抄写位置，原有拆信校验继续使用原稿和输入。 -->
          <blockquote id="note-source">
            <span class="note-done">{display.slice(0, count).join('')}</span><span
              class="note-next"
            >
              {display[count] ?? ''}
            </span>{display.slice(count + 1).join('')}
          </blockquote>
        {:else}
          <blockquote id="note-source">{original.text}</blockquote>
        {/if}
        {#if draft.mode === 'copy' || draft.mode === 'reply'}
          <label for="note-answer">{draft.mode === 'copy' ? '把纸条打一遍' : '给家人回一句'}</label>
          <textarea
            id="note-answer"
            rows="3"
            bind:this={editor}
            value={draft.text}
            maxlength={NOTE_MAX}
            disabled={paused}
            readonly={busy || !!savedAnswer}
            aria-describedby="note-source"
            oninput={capture}
            oncompositionstart={() => compose(true)}
            oncompositionend={(event) => {
              compose(false);
              capture(event);
            }}
            onpaste={(event) => {
              if (draft.mode === 'copy') event.preventDefault();
            }}></textarea>
          {#if draft.mode === 'copy' && draft.text && !copyText(original.text).startsWith(copyText(draft.text))}
            <p class="note-hint note-try-again">再看看纸条上的字。</p>
          {/if}
          <div class="note-actions">
            <button
              class="cap btn small primary"
              disabled={paused || busy || !canOpen}
              onclick={openNote}
            >
              {draft.mode === 'copy' ? '收下邮票' : '寄回信并领邮票'}
            </button>
            {#if !savedAnswer}
              <button
                class="cap btn small"
                disabled={paused || busy}
                onclick={() => switchTo(draft.mode === 'copy' ? 'reply' : 'copy', draft.id)}
              >
                {draft.mode === 'copy' ? '改为回一句' : '改为打一遍'}
              </button>
            {/if}
          </div>
        {/if}
        <button class="cap btn small" disabled={paused || busy} onclick={() => switchTo('inbox')}>
          回信箱
        </button>
      </div>
    {:else if items}
      <div class="note-empty">
        {@render emptyLetter()}
        <p role="status">暂时找不到这张纸条。</p>
        <button
          class="cap btn small primary"
          disabled={paused || busy}
          onclick={() => switchTo('inbox')}
        >
          回信箱
        </button>
      </div>
    {:else if !failed}
      <p role="status">正在找纸条…</p>
    {/if}
    {#if failed}
      <p role="alert">暂时没能读到信箱。</p>
      <button class="cap btn small" disabled={paused || busy} onclick={() => refresh++}>
        重读信箱
      </button>
    {/if}
    {#if draftCopies.length > 0}
      <div class="note-drafts">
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
          <ul class="note-draft-list" aria-label="保留的纸条草稿">
            {#each draftCopies as copy (copy.id)}
              {@const copyObj =
                copy.payload && typeof copy.payload === 'object' && !Array.isArray(copy.payload)
                  ? (copy.payload as Record<string, unknown>)
                  : null}
              {@const copyText = typeof copyObj?.text === 'string' ? copyObj.text.trim() : ''}
              <li>
                <div class="note-draft-meta">
                  <strong>{copy.title || copyText || '未命名纸条'}</strong>
                  {#if copyText}<small>{[...copyText].length} 字</small>{/if}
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
    <p role="status">{notice}</p>
  </div>
</section>

<DiscardDraftDialog
  open={!!pendingNote && !paused}
  message="离开这张纸条后，刚才写的内容会丢失。"
  onClose={() => (pendingNote = undefined)}
  onDiscard={() => {
    if (!pendingNote) return;
    const { mode, id } = pendingNote;
    pendingNote = undefined;
    void showNote(mode, id);
  }}
/>

<style>
  .note-mailroom {
    width: min(100%, 860px);
    display: grid;
    grid-template-columns: minmax(0, 0.68fr) minmax(0, 1.32fr);
    gap: 16px;
    text-align: left;
    align-items: start;
  }
  .note-stage,
  .note-workspace {
    min-width: 0;
    border: var(--bw) solid var(--ink);
    border-radius: 25px;
    box-shadow: 0 6px 0 var(--ink);
  }
  .note-stage {
    background: var(--act-tint);
    overflow: hidden;
  }
  .note-title {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 18px 16px 0;
  }
  .note-title h1,
  .note-workspace h2 {
    font: 400 clamp(25px, 4vw, 36px)/1.1 var(--f-head);
  }
  .note-house {
    display: block;
    width: 100%;
  }
  .note-workspace {
    display: grid;
    gap: 14px;
    padding: clamp(13px, 3vw, 22px);
    background: var(--card);
    justify-items: start;
    overflow-wrap: anywhere;
  }
  .note-workspace h2 {
    font-size: 27px;
  }
  .note-list {
    width: 100%;
    list-style: none;
    padding: 0;
    display: grid;
    gap: 14px;
  }
  .note-letter,
  .note-sheet,
  .note-empty {
    min-width: 0;
    width: 100%;
    padding: 14px;
    border: var(--bw) solid var(--ink);
    border-radius: 16px;
  }
  .note-letter {
    display: grid;
    gap: 10px;
    background:
      linear-gradient(
          27deg,
          transparent 49%,
          color-mix(in srgb, var(--act-deep) 28%, transparent) 50%,
          transparent 51%
        )
        left bottom / 50% 55% no-repeat,
      linear-gradient(
          -27deg,
          transparent 49%,
          color-mix(in srgb, var(--act-deep) 28%, transparent) 50%,
          transparent 51%
        )
        right bottom / 50% 55% no-repeat,
      var(--paper);
  }
  .note-addressee {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }
  .note-copy {
    min-width: 0;
    flex: 1;
  }
  .note-postage {
    width: 34px;
    flex: none;
    transform: rotate(7deg);
  }
  .note-letter p,
  blockquote {
    white-space: pre-wrap;
  }
  .note-letter-foot {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 8px;
  }
  .note-seal {
    display: inline-flex;
    gap: 6px;
    align-items: center;
    font-size: 13px;
    font-weight: 700;
  }
  .note-seal svg {
    width: 30px;
    height: 30px;
  }
  .note-empty {
    display: grid;
    justify-items: center;
    gap: 10px;
    background: var(--act-tint);
    text-align: center;
  }
  .note-empty-art {
    width: min(100%, 174px);
  }
  .note-sheet {
    display: grid;
    justify-items: start;
    gap: 12px;
    background: var(--paper);
    box-shadow: 0 3px 0 var(--act-tint);
  }
  blockquote {
    width: 100%;
    color: var(--ink);
    font: 700 clamp(36px, 5vw, 44px)/1.42 var(--f-type);
    background: var(--card);
    border: 2px solid var(--ink);
    border-radius: 12px;
    padding: 10px;
  }
  .note-done {
    background: color-mix(in srgb, var(--good) 39%, var(--card));
  }
  .note-next {
    box-shadow: inset 0 -4px 0 var(--act-deep);
  }
  textarea,
  select,
  input {
    min-height: 40px;
    min-width: 0;
    max-width: 100%;
    padding: 8px;
    border: 2px solid var(--ink);
    border-radius: 12px;
    font: 400 16px/1.4 var(--f-body);
    color: var(--ink);
    background: var(--card);
  }
  textarea {
    width: 100%;
    resize: vertical;
    user-select: text;
    line-height: 28px;
    caret-color: var(--act-deep);
    background-image: repeating-linear-gradient(
      transparent 0 27px,
      color-mix(in srgb, var(--act-deep) 35%, transparent) 27px 28px
    );
    background-origin: content-box;
  }
  input {
    width: 82px;
  }
  textarea:focus-visible,
  h2:focus-visible {
    outline: 3px solid var(--act-deep);
    outline-offset: 2px;
  }
  .note-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
  }
  .note-hint,
  small,
  label {
    font-size: 14px;
    color: var(--ink-soft);
  }
  details {
    width: 100%;
  }
  .note-try-again {
    animation: note-wobble 0.23s ease-out;
  }
  @keyframes note-wobble {
    30% {
      transform: translateX(-4px);
    }
    65% {
      transform: translateX(4px);
    }
  }
  :global(.still) .note-try-again {
    animation: none;
  }
  @media (prefers-reduced-motion: reduce) {
    .note-try-again {
      animation: none;
    }
  }
  summary {
    cursor: pointer;
    width: fit-content;
    max-width: 100%;
    margin-bottom: 9px;
  }
  summary:active {
    transform: translateY(3px);
    box-shadow: 0 1px 0 var(--ink);
  }
  .note-workspace :is(button, summary) {
    min-height: 40px;
  }
  .note-workspace .primary {
    background: color-mix(in srgb, var(--act-deep) 78%, var(--card));
    color: var(--ink);
  }
  button:disabled {
    opacity: 0.65;
  }
  p[role='status']:empty {
    display: none;
  }
  .note-drafts {
    width: 100%;
    display: grid;
    gap: 8px;
  }
  .note-draft-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 8px;
  }
  .note-draft-list li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 8px 12px;
    border: 2px solid var(--ink);
    border-radius: 14px;
    background: var(--paper-2);
  }
  .note-draft-meta {
    display: grid;
    gap: 2px;
    min-width: 0;
  }
  .note-draft-meta strong {
    font-size: 15px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  @media (max-width: 720px) {
    .note-mailroom {
      grid-template-columns: minmax(0, 1fr);
    }
    .note-stage {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 170px);
      align-items: center;
    }
    .note-title {
      padding: 10px;
      flex-wrap: wrap;
      gap: 2px;
    }
  }
</style>
