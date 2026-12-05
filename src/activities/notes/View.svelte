<!-- 家庭信箱保留纸条、打字稿和拆信回执。by AI.Coding -->
<script lang="ts">
  import { tick } from 'svelte';
  import { beep } from '../../audio/sound';
  import { AVATARS } from '../../ui/art';
  import { app, REST_AFTER_MS } from '../../ui/state.svelte';
  import type { ActivityViewProps, FamilyItem } from '../types';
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
    void repo.listFamilyItems('note').then(
      (rows) => {
        if (live) {
          items = rows;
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

  /** 切换纸条时把焦点带到新标题或正在写的纸条。 */
  async function switchTo(mode: Mode, id = '', saved = false) {
    if (
      !saved &&
      draft.text.trim() &&
      !window.confirm('离开这张纸条会丢掉刚才写的内容，确定返回吗？')
    )
      return;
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

{#snippet pinForm()}
  {#if !app.pinOk}
    <label for="note-pin">寄新纸条请家长输入 PIN</label>
    <div class="actions">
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

<section class="cap mailbox" aria-label="家庭信箱">
  <header>
    <svg viewBox="0 0 68 56" aria-hidden="true">
      <rect
        x="5"
        y="11"
        width="58"
        height="37"
        rx="6"
        fill="#fff2cb"
        stroke="var(--ink)"
        stroke-width="3"
      />
      <path
        d="m8 14 26 20 26-20M8 45l16-15m36 15L44 30"
        fill="none"
        stroke="var(--ink)"
        stroke-width="3"
        stroke-linecap="round"
      />
      <path
        d="M34 26c-10-8-14 3 0 10 14-7 10-18 0-10Z"
        fill="#ff8a91"
        stroke="var(--ink)"
        stroke-width="2"
      />
    </svg>
    <h1>家庭纸条</h1>
  </header>
  {#if draft.mode === 'inbox'}
    <h2 tabindex="-1" bind:this={heading}>我的信箱</h2>
    {#if items}
      {#if !inbox.length}<p>还没有给你的纸条。</p>{/if}
      <ul aria-label="收到的纸条">
        {#each inbox as { item, note } (item.id)}
          {@const read = opened.has(item.id)}
          <li class="letter">
            <div>
              <strong>{name(item.memberId)} 的纸条</strong>
              {#if read}<p>{note.text}</p>{:else}<p>还没拆开</p>{/if}
            </div>
            <button
              class="cap btn small"
              disabled={paused}
              onclick={() => switchTo(read ? 'read' : 'copy', item.id)}
            >
              {read ? '查看' : '拆开'}
            </button>
          </li>
        {/each}
      </ul>
    {:else if !failed}<p role="status">正在打开信箱…</p>{/if}
    <button
      class="cap btn small sun"
      disabled={paused}
      onclick={() => switchTo('write', crypto.randomUUID())}
    >
      写新纸条
    </button>
    {#if sent.length}
      <details>
        <summary>寄过的纸条</summary>
        {#if sent.some(({ item }) => item.pending)}{@render pinForm()}{/if}
        <ul aria-label="寄过的纸条">
          {#each sent as { item, note } (item.id)}
            <li class="letter">
              <div>
                <strong>给 {name(note.to)}</strong>
                <p>{note.text}</p>
                {#if item.pending}<small>等同步寄出</small>{/if}
              </div>
            </li>
          {/each}
        </ul>
      </details>
    {/if}
  {:else if draft.mode === 'write'}
    <div class="sheet">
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
      <div class="actions" aria-label="纸条模板">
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
      <div class="actions">
        <button
          class="cap btn small sun"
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
    <div class="sheet">
      <h2>{name(source.memberId)} 写给你</h2>
      <blockquote id="note-source">{original.text}</blockquote>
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
          <p class="hint">再看看纸条上的字。</p>
        {/if}
        <div class="actions">
          <button
            class="cap btn small sun"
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
    <p role="status">暂时找不到这张纸条。</p>
    <button class="cap btn small" disabled={paused || busy} onclick={() => switchTo('inbox')}>
      回信箱
    </button>
  {:else if !failed}
    <p role="status">正在找纸条…</p>
  {/if}
  {#if failed}
    <p role="alert">暂时没能读到信箱。</p>
    <button class="cap btn small" disabled={paused || busy} onclick={() => refresh++}>
      重读信箱
    </button>
  {/if}
  <p role="status">{notice}</p>
</section>

<style>
  .mailbox {
    background: #ffebe1;
    display: grid;
    justify-items: start;
    width: min(560px, 100%);
    gap: 11px;
    padding: clamp(12px, 4vw, 22px);
    text-align: left;
  }
  header {
    display: flex;
    align-items: center;
    gap: 9px;
  }
  svg {
    width: 58px;
    flex: none;
  }
  h1,
  h2 {
    font: 400 clamp(24px, 5vw, 36px)/1.15 var(--f-head);
  }
  h2 {
    font-size: 25px;
  }
  ul {
    width: 100%;
    list-style: none;
    padding: 0;
    display: grid;
    gap: 9px;
  }
  .letter,
  .sheet {
    min-width: 0;
    width: 100%;
    padding: 13px;
    background: #fff9e9;
    border: 2px solid var(--ink);
    border-radius: 11px;
  }
  .letter {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 9px;
    justify-content: space-between;
  }
  .letter > div {
    min-width: 0;
  }
  .letter p,
  blockquote {
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }
  .sheet {
    display: grid;
    justify-items: start;
    gap: 10px;
  }
  blockquote {
    border-left: 4px solid var(--pinky);
    padding-left: 10px;
    font-size: 18px;
  }
  textarea,
  select,
  input {
    max-width: 100%;
    padding: 8px;
    border: 2px solid var(--ink);
    border-radius: 7px;
    font: 400 16px/1.4 var(--f-body);
    color: var(--ink);
    background: white;
  }
  textarea {
    width: 100%;
    resize: vertical;
  }
  input {
    width: 82px;
  }
  textarea:focus-visible,
  h2:focus-visible {
    outline: 3px solid var(--index);
    outline-offset: 2px;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 9px;
  }
  .hint,
  small {
    color: #644764;
  }
  details {
    width: 100%;
  }
  summary {
    cursor: pointer;
    padding: 6px 0;
  }
  button:disabled {
    opacity: 0.65;
  }
</style>
