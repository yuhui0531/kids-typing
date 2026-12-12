<!-- 群岛小报 / 故事卡片：每日三词命题写作、贴纸排版、个人故事书、家庭墙与打印。 -->
<script lang="ts">
  import { tick } from 'svelte';
  import { beep } from '../../audio/sound';
  import { DAY, dayIndex, dayStart, ymd } from '../../engine/time';
  import { app } from '../../ui/state.svelte';
  import type { ActivityViewProps, Json } from '../types';
  import PaperCard from './PaperCard.svelte';
  import {
    PAPER_COINS,
    PAPER_FRAMES,
    PAPER_MAX_CHARS,
    PAPER_MAX_STICKERS,
    PAPER_MAX_TITLE,
    PAPER_MIN_CHARS,
    PAPER_STAMPS,
    PAPER_STICKERS,
    countPaperChars,
    dailyPrompts,
    matchPromptWords,
    parsePaperCreation,
    restorePaperDraft,
    toPaperCreation,
    validatePaperPayload,
    type PaperCardItem,
    type PaperDraft,
    type PaperFrameId,
    type PaperStampId,
    type PaperStickerId,
  } from './logic';

  let {
    runId,
    elapsedMs,
    paused,
    checkpoint,
    update,
    finish,
    discard,
    print,
    compose,
    leave,
  }: ActivityViewProps = $props();

  let todayYmd = $state(ymd(Date.now()));
  // svelte-ignore state_referenced_locally
  let draft = $state<PaperDraft>({ ...restorePaperDraft(checkpoint, todayYmd), date: todayYmd });
  let tab = $state<'write' | 'book' | 'wall'>('write');
  let shareToWall = $state(true);
  let publishedItem = $state<PaperCardItem | null>(null);
  let printingId = $state<string>();
  let visibleCount = $state(12);
  let savedWithoutReward = $state(false);
  let saving = $state(false);
  let statusMsg = $state('');
  let confirmDeleteId = $state<string | null>(null);
  let items = $state.raw<PaperCardItem[]>([]);
  let draftCopies = $state.raw<
    Array<{ id: string; savedAt: number; title?: string; payload: Json }>
  >([]);
  let draftBoxOpen = $state(false);
  let rewardedToday = $state(false);

  const prompts = $derived(dailyPrompts(draft.date));
  const matched = $derived(matchPromptWords(draft.title, draft.text, prompts));
  const charCount = $derived(countPaperChars(draft.text));
  const validResult = $derived(validatePaperPayload(draft));
  const authorName = $derived(app.profile?.name?.trim() || '小岛作者');
  const myBooks = $derived(items.filter((item) => item.memberId === app.profile?.id));
  const wallBooks = $derived(items.filter((item) => item.data.shared));
  const printDefault = $derived(
    tab === 'write' ? '__preview__' : (tab === 'book' ? myBooks : wallBooks)[0]?.id,
  );
  const still = $derived(app.profile?.settings.animations === false);

  const countHint = $derived.by(() => {
    if (charCount < PAPER_MIN_CHARS) return `再写 ${PAPER_MIN_CHARS - charCount} 字就可以出版啦`;
    if (charCount > PAPER_MAX_CHARS)
      return `超出 ${charCount - PAPER_MAX_CHARS} 字，精简一点更上版`;
    if (!draft.title.trim()) return '字数刚好！别忘了给小报起个标题';
    if (!validResult) return '试着多用不同的字词来写故事吧';
    return '字数刚刚好，随时可以出版！';
  });

  function syncDraft(next: PaperDraft, safePoint = false) {
    draft = { ...next, date: ymd(Date.now()) };
    savedWithoutReward = false;
    publishedItem = null;
    statusMsg = '';
    if (!paused) update(draft as unknown as Json, safePoint);
  }

  function restoreDraftCopy(payload: Json) {
    if (paused) return;
    const restored = restorePaperDraft(payload, todayYmd);
    syncDraft(restored, true);
    draftBoxOpen = false;
    statusMsg = '已恢复历史草稿！';
    beep('ok');
  }

  function insertPrompt(word: string) {
    if (paused) return;
    const sep = draft.text && !/\s$/.test(draft.text) ? ' ' : '';
    const nextText = `${draft.text}${sep}${word}`.slice(0, 300);
    syncDraft({ ...draft, text: nextText }, true);
    beep('ok');
  }

  function setFrame(frame: PaperFrameId) {
    if (paused) return;
    syncDraft({ ...draft, frame }, true);
    beep('ok');
  }

  function setStamp(stamp: PaperStampId) {
    if (paused) return;
    syncDraft({ ...draft, stamp }, true);
    beep('ok');
  }

  function toggleSticker(id: PaperStickerId) {
    if (paused) return;
    const has = draft.stickers.includes(id);
    if (has) {
      syncDraft({ ...draft, stickers: draft.stickers.filter((s) => s !== id) }, true);
      beep('ok');
      return;
    }
    if (draft.stickers.length >= PAPER_MAX_STICKERS) {
      statusMsg = `每张小报最多贴 ${PAPER_MAX_STICKERS} 枚贴纸，点已选贴纸可以取下。`;
      beep('bad');
      return;
    }
    syncDraft({ ...draft, stickers: [...draft.stickers, id] }, true);
    beep('ok');
  }

  async function publishPaper() {
    if (paused || saving || !validResult) {
      statusMsg = countHint;
      beep('bad');
      return;
    }
    saving = true;
    statusMsg = '';
    try {
      const repo = app.repo;
      const profile = app.profile;
      const route = app.route;
      if (!repo || !profile) return;
      const day = dayStart(Date.now());
      const next = { ...draft, date: ymd(day) };
      const records = await repo.listCoinRecordsOnDay(profile.id, day, day + DAY);
      if (app.route !== route || app.profile?.id !== profile.id) return;
      const alreadyRewarded = records.some((r) => r.refId === 'paper' && r.activityPassed);
      const id = alreadyRewarded ? `paper-${crypto.randomUUID()}` : runId;
      const json = toPaperCreation(next, shareToWall, authorName);
      const saved = await app.saveFamilyItem({ id, type: 'creation', json, deleted: false });
      if (app.route !== route || app.profile?.id !== profile.id) return;
      const parsed = parsePaperCreation(saved);
      publishedItem = parsed;
      printingId = parsed?.id ?? '__preview__';
      beep('pop');
      statusMsg = shareToWall
        ? '小报已存入你的故事书，并贴上了家庭墙！'
        : '小报已存入你的个人故事书！';
      if (alreadyRewarded) {
        await discard();
        savedWithoutReward = true;
      } else finish(next as unknown as Json);
    } catch {
      statusMsg = '保存失败了，请再试一次。';
      beep('bad');
    } finally {
      saving = false;
    }
  }

  async function printCard(targetId: string) {
    printingId = targetId;
    print(true);
    await tick();
    try {
      window.print();
    } finally {
      printingId = undefined;
      print(false);
    }
  }

  async function toggleShare(card: PaperCardItem) {
    if (paused) return;
    const nextShared = !card.data.shared;
    try {
      await app.saveFamilyItem({
        id: card.id,
        type: 'creation',
        json: { ...card.data, shared: nextShared } as unknown as Json,
        deleted: false,
      });
      if (publishedItem?.id === card.id) {
        publishedItem = { ...publishedItem, data: { ...publishedItem.data, shared: nextShared } };
      }
      beep('ok');
      statusMsg = nextShared ? '已分享到家庭墙！' : '已改为仅自己可见。';
    } catch {
      statusMsg = '切换分享状态失败，请重试。';
    }
  }

  async function removeCard(card: PaperCardItem) {
    if (paused) return;
    if (confirmDeleteId !== card.id) {
      confirmDeleteId = card.id;
      return;
    }
    confirmDeleteId = null;
    try {
      await app.saveFamilyItem({
        id: card.id,
        type: 'creation',
        json: null,
        deleted: true,
      });
      if (publishedItem?.id === card.id) publishedItem = null;
      beep('ok');
      statusMsg = '已从故事书移除这张小报。';
    } catch {
      statusMsg = '删除失败，请重试。';
    }
  }

  $effect(() => {
    // 跨午夜只换命题日期，已输入的段落继续保留。
    if (elapsedMs >= 0) {
      const date = ymd(Date.now());
      if (todayYmd !== date) {
        todayYmd = date;
        draft = { ...draft, date };
      }
    }
  });

  function openTab(next: typeof tab) {
    tab = next;
    visibleCount = 12;
    printingId = undefined;
  }

  // 加载个人故事书、家庭墙作品及今日是否已领币
  $effect(() => {
    const repo = app.repo;
    const profileId = app.profile?.id;
    void todayYmd;
    void app.dataRev;
    if (!repo || !profileId) return;
    let live = true;
    const day = dayStart(Date.now());
    void Promise.all([
      repo.listFamilyItems('creation'),
      repo.listCoinRecordsOnDay(profileId, day, day + DAY),
      repo.listCreativeDraftCopies(profileId, 'paper'),
    ])
      .then(([rawItems, records, copies]) => {
        if (!live) return;
        items = rawItems
          .map(parsePaperCreation)
          .filter((item): item is PaperCardItem => item !== null)
          .sort((a, b) => b.createdAt - a.createdAt);
        draftCopies = copies;
        const todayIdx = dayIndex(Date.now());
        rewardedToday = records.some(
          (r) =>
            r.kind === 'activity' &&
            r.refId === 'paper' &&
            r.complete &&
            r.activityPassed &&
            !r.suspicious &&
            !r.syncRejection &&
            dayIndex(r.startedAt) === todayIdx,
        );
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  });
</script>

<svelte:window
  onkeydown={(event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'p' && printDefault) {
      event.preventDefault();
      void printCard(printDefault);
    }
  }}
/>

{#snippet pressArt(empty = false, wall = false)}
  <svg
    class="paper-scene"
    viewBox="0 0 304 150"
    aria-hidden="true"
    fill="none"
    stroke="var(--ink)"
    stroke-width="3.5"
    stroke-linejoin="round"
    stroke-linecap="round"
  >
    {#if empty}
      <path d="M47 136h211" stroke="var(--act-deep)" />
      {#if wall}
        <path d="M63 21h177v106H63Z" fill="var(--act-tint)" />
        <path d="M74 31h155v85H74Z" fill="var(--paper-2)" />
        <path d="m117 48 66-8 9 61-66 9Z" fill="var(--card)" stroke-dasharray="4 6" />
        <path d="m150 43 9-1" stroke="var(--act-deep)" stroke-width="7" />
        <path d="M145 72h22m-11-11v22" stroke="var(--act-deep)" />
      {:else}
        <path d="M68 114q48-17 84 4 36-21 84-4V54q-48-17-84 3-36-20-84-3Z" fill="var(--act-deep)" />
        <path d="M77 104q48-12 75 10 27-22 75-10V47q-45-13-75 8-30-21-75-8Z" fill="var(--card)" />
        <path
          d="M152 55v59m-60-52q23-5 44 8m-44 6q21-4 42 8m36-20q17-8 39-5m-39 18q17-8 39-5"
          stroke="var(--act-deep)"
        />
        <path d="M187 43v22l6-4 6 4V41" fill="var(--ring)" />
      {/if}
    {:else}
      <path d="M19 135h268" stroke="var(--act-deep)" />
      <path d="M41 124h190v13H41Z" fill="var(--paper-2)" />
      <path d="M224 124 250 76h11l-16 49" fill="var(--act-deep)" />
      <path d="M55 118V74q0-18 18-18h124q19 0 19 18v44Z" fill="var(--act-tint)" />
      <path d="M61 99h149v24H61Z" fill="var(--act-deep)" />
      <path d="M77 114h121" stroke="var(--card)" />
      <path d="m87 22 97-6 5 69-96 5Z" fill="var(--card)" />
      <path
        d="m99 33 72-4m-71 10 72-4M107 49l25-2 1 24-25 2Zm33 2 29-2m-28 11 29-2m-28 10 29-2"
        stroke="var(--act-deep)"
      />
      <path d="m113 66 5-9 8 8" stroke="var(--ink)" />
      <path d="M243 43h23m-12-12v24M53 37h14m-7-7v14" stroke="var(--act-deep)" />
      <circle cx="260" cy="76" r="8" fill="var(--ring)" />
    {/if}
  </svg>
{/snippet}

<div class="paper-shell" class:still>
  <header class="paper-press no-print">
    <h1>群岛小报</h1>
    {@render pressArt()}
  </header>
  {#if !printDefault}<p class="print-empty">这一页还没有可打印的小报。</p>{/if}
  <nav class="paper-tabs no-print" aria-label="群岛小报视图切换">
    <button
      type="button"
      class="cap btn small tab-btn"
      class:active={tab === 'write'}
      aria-pressed={tab === 'write'}
      onclick={() => openTab('write')}
    >
      写小报
    </button>
    <button
      type="button"
      class="cap btn small tab-btn"
      class:active={tab === 'book'}
      aria-pressed={tab === 'book'}
      onclick={() => openTab('book')}
    >
      我的故事书 <b>{myBooks.length}</b>
    </button>
    <button
      type="button"
      class="cap btn small tab-btn"
      class:active={tab === 'wall'}
      aria-pressed={tab === 'wall'}
      onclick={() => openTab('wall')}
    >
      家庭墙 <b>{wallBooks.length}</b>
    </button>
  </nav>

  {#if tab === 'write'}
    <div class="paper-workspace">
      <section class="cap paper-editor no-print" aria-label="小报编辑区">
        <div class="prompt-box">
          <div class="prompt-head">
            <span class="label">今日三词命题（点一下可加入正文）</span>
            <span class="date-pill">{draft.date}</span>
          </div>
          <div class="prompt-chips">
            {#each prompts as word, i (`${i}:${word.zh}`)}
              <button
                type="button"
                class="cap btn small prompt-chip"
                class:lit={matched[i]}
                onclick={() => insertPrompt(word.zh)}
              >
                <strong>{word.zh}</strong>
                <small>{word.en}</small>
                {#if matched[i]}<span class="check" aria-label="已用到">✓</span>{/if}
              </button>
            {/each}
          </div>
        </div>

        <label class="pfield">
          <span>小报标题（1–{PAPER_MAX_TITLE} 字）</span>
          <input
            type="text"
            maxlength={PAPER_MAX_TITLE}
            placeholder="例如：小八在彩虹码头拾到发光贝壳"
            value={draft.title}
            oncompositionstart={() => compose(true)}
            oncompositionend={() => compose(false)}
            oninput={(e) => syncDraft({ ...draft, title: e.currentTarget.value })}
          />
        </label>

        <label class="pfield">
          <span>故事正文（{PAPER_MIN_CHARS}–{PAPER_MAX_CHARS} 字，中英文都可以）</span>
          <textarea
            rows="5"
            maxlength="240"
            placeholder="写下你的奇思妙想吧！可以用中文，也可以用英文写哦。"
            value={draft.text}
            oncompositionstart={() => compose(true)}
            oncompositionend={() => compose(false)}
            oninput={(e) => syncDraft({ ...draft, text: e.currentTarget.value })}></textarea>
        </label>

        <div class="meter-row">
          <div class="meter-bar" aria-hidden="true">
            <i
              class:ready={charCount >= PAPER_MIN_CHARS && charCount <= PAPER_MAX_CHARS}
              class:over={charCount > PAPER_MAX_CHARS}
              style:transform={`scaleX(${Math.min(1, charCount / PAPER_MAX_CHARS)})`}
            ></i>
          </div>
          <strong class="count" class:over={charCount > PAPER_MAX_CHARS}>
            {charCount} / {PAPER_MAX_CHARS}
          </strong>
        </div>
        <p class="hint" role="status">{statusMsg || countHint}</p>

        <div class="pick-group">
          <span class="label">选边框</span>
          <div class="pick-row">
            {#each PAPER_FRAMES as frame (frame.id)}
              <button
                type="button"
                class="cap btn small pick-chip"
                class:selected={draft.frame === frame.id}
                aria-pressed={draft.frame === frame.id}
                style:--dot={frame.accent}
                onclick={() => setFrame(frame.id)}
              >
                <i class="dot" aria-hidden="true"></i>{frame.name}
              </button>
            {/each}
          </div>
        </div>

        <div class="pick-group">
          <span class="label">盖邮戳</span>
          <div class="pick-row">
            {#each PAPER_STAMPS as stamp (stamp.id)}
              <button
                type="button"
                class="cap btn small pick-chip"
                class:selected={draft.stamp === stamp.id}
                aria-pressed={draft.stamp === stamp.id}
                style:--dot={stamp.color}
                onclick={() => setStamp(stamp.id)}
              >
                <i class="dot" aria-hidden="true"></i>{stamp.name}
              </button>
            {/each}
          </div>
        </div>

        <div class="pick-group">
          <span class="label">贴纸（最多 {PAPER_MAX_STICKERS} 枚）</span>
          <div class="pick-row">
            {#each PAPER_STICKERS as sticker (sticker.id)}
              {@const on = draft.stickers.includes(sticker.id)}
              <button
                type="button"
                class="cap btn small pick-chip"
                class:selected={on}
                aria-pressed={on}
                onclick={() => toggleSticker(sticker.id)}
              >
                {on ? '★ ' : ''}{sticker.name}
              </button>
            {/each}
          </div>
        </div>

        <label class="share-toggle">
          <input type="checkbox" bind:checked={shareToWall} />
          <span>同时分享到家庭墙，让爸爸妈妈和家人看到</span>
        </label>

        <div class="action-bar">
          <button
            type="button"
            class="cap btn primary"
            disabled={!validResult || saving || savedWithoutReward}
            onclick={publishPaper}
          >
            {saving ? '正在排版…' : rewardedToday ? '存进故事书' : '存进故事书并领币'}
          </button>
          <button
            type="button"
            class="cap btn"
            onclick={() => printCard(publishedItem?.id ?? '__preview__')}
          >
            打印卡片
          </button>
          {#if savedWithoutReward}
            <button type="button" class="cap btn" onclick={leave}>回出海码头</button>
          {/if}
        </div>
        {#if rewardedToday}
          <p class="reward-note">今天的 {PAPER_COINS} 枚贝壳币已经领完啦。</p>
        {/if}
        {#if elapsedMs >= 150_000}
          <p class="reward-note">这一段快结束了，草稿会保留。</p>
        {/if}
        {#if draftCopies.length > 0}
          <div class="draft-history">
            <button
              type="button"
              class="cap btn small"
              aria-expanded={draftBoxOpen}
              onclick={() => (draftBoxOpen = !draftBoxOpen)}
            >
              历史草稿 · {draftCopies.length} 份
            </button>
            {#if draftBoxOpen}
              <ul class="draft-list" aria-label="保留的历史草稿">
                {#each draftCopies as copy (copy.id)}
                  {@const restored = restorePaperDraft(copy.payload, todayYmd)}
                  <li>
                    <div class="draft-meta">
                      <strong>{copy.title || restored.title || '未命名草稿'}</strong>
                      <small>{restored.date} · {countPaperChars(restored.text)} 字</small>
                    </div>
                    <button
                      type="button"
                      class="cap btn small"
                      onclick={() => restoreDraftCopy(copy.payload)}
                    >
                      恢复草稿
                    </button>
                  </li>
                {/each}
              </ul>
            {/if}
          </div>
        {/if}
      </section>

      <section class="preview-col" aria-label="小报排版预览">
        <div class="preview-label no-print">成品卡片预览</div>
        <PaperCard
          title={draft.title}
          text={draft.text}
          date={draft.date}
          words={prompts.map((p) => p.zh)}
          {matched}
          frame={draft.frame}
          stamp={draft.stamp}
          stickers={draft.stickers}
          {authorName}
          printTarget={printingId === undefined ||
            printingId === '__preview__' ||
            printingId === publishedItem?.id}
        />
      </section>
    </div>
  {:else if tab === 'book'}
    <section class="paper-gallery" aria-label="我的故事书">
      {#if statusMsg}<p class="hint no-print" role="status">{statusMsg}</p>{/if}
      {#if myBooks.length === 0}
        <div class="paper-empty no-print">
          {@render pressArt(true)}
          <p>你的故事书还是空的，快写第一张群岛小报吧！</p>
          <button type="button" class="cap btn primary" onclick={() => openTab('write')}>
            去写第一篇
          </button>
        </div>
      {:else}
        <div class="paper-clippings">
          {#each myBooks.slice(0, visibleCount) as card (card.id)}
            <div class="paper-clipping">
              <PaperCard
                title={card.data.title}
                text={card.data.text}
                date={card.data.date}
                words={card.data.words}
                frame={card.data.frame}
                stamp={card.data.stamp}
                stickers={card.data.stickers}
                authorName={card.data.authorName}
                printTarget={printingId === card.id ||
                  (printingId === undefined && card.id === myBooks[0]?.id)}
                compact
              />
              <div class="item-actions no-print">
                <button type="button" class="cap btn small" onclick={() => toggleShare(card)}>
                  {card.data.shared ? '已在家庭墙' : '仅自己看 · 点此分享'}
                </button>
                <button type="button" class="cap btn small" onclick={() => printCard(card.id)}>
                  打印
                </button>
                <button type="button" class="cap btn small danger" onclick={() => removeCard(card)}>
                  {confirmDeleteId === card.id ? '再点确认删除' : '删除'}
                </button>
              </div>
            </div>
          {/each}
        </div>
        {#if myBooks.length > visibleCount}
          <button class="cap btn no-print" onclick={() => (visibleCount += 12)}>再看 12 张</button>
        {/if}
      {/if}
    </section>
  {:else}
    <section class="paper-gallery" aria-label="家庭墙">
      {#if wallBooks.length === 0}
        <div class="paper-empty no-print">
          {@render pressArt(true, true)}
          <p>家庭墙还没有贴出小报，把你的故事分享上来做第一位小记者吧！</p>
          <button type="button" class="cap btn primary" onclick={() => openTab('write')}>
            去投稿
          </button>
        </div>
      {:else}
        <div class="paper-clippings">
          {#each wallBooks.slice(0, visibleCount) as card (card.id)}
            <div class="paper-clipping">
              <PaperCard
                title={card.data.title}
                text={card.data.text}
                date={card.data.date}
                words={card.data.words}
                frame={card.data.frame}
                stamp={card.data.stamp}
                stickers={card.data.stickers}
                authorName={card.data.authorName}
                printTarget={printingId === card.id ||
                  (printingId === undefined && card.id === wallBooks[0]?.id)}
                compact
              />
              <div class="item-actions no-print">
                <button type="button" class="cap btn small" onclick={() => printCard(card.id)}>
                  打印这张小报
                </button>
              </div>
            </div>
          {/each}
        </div>
        {#if wallBooks.length > visibleCount}
          <button class="cap btn no-print" onclick={() => (visibleCount += 12)}>再看 12 张</button>
        {/if}
      {/if}
    </section>
  {/if}
</div>

<style>
  .paper-shell {
    width: min(860px, 100%);
    display: grid;
    gap: 15px;
    text-align: left;
  }
  .paper-shell :is(button, .share-toggle) {
    min-height: 40px;
  }
  .paper-press {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 41%);
    align-items: center;
    padding: 5px clamp(12px, 4vw, 30px) 0;
    overflow: hidden;
    border: var(--bw) solid var(--ink);
    border-radius: 24px;
    background:
      repeating-linear-gradient(-35deg, transparent 0 24px, #fff5 24px 29px), var(--act-tint);
    box-shadow: 0 6px 0 var(--ink);
  }
  .paper-press h1 {
    font: 400 clamp(29px, 6vw, 47px)/1.1 var(--f-head);
  }
  .paper-scene {
    display: block;
    width: 100%;
  }
  .paper-tabs {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 6px;
    padding: 6px 6px 9px;
    border: 2px solid var(--ink);
    border-radius: 17px;
    background: var(--act-tint);
  }
  .tab-btn {
    justify-content: center;
    flex-wrap: wrap;
    gap: 4px;
    text-align: center;
    line-height: 1.2;
    font-weight: 700;
    border-radius: 12px;
    padding: 6px 4px;
  }
  .tab-btn b,
  .count {
    font: 800 16px/1.15 var(--f-num);
  }
  .tab-btn.active {
    background: color-mix(in srgb, var(--act-deep) 77%, var(--card));
    color: var(--ink);
  }
  .paper-workspace {
    display: grid;
    grid-template-columns: minmax(0, 1.1fr) minmax(0, 0.9fr);
    gap: 16px;
    align-items: start;
  }
  .paper-editor {
    min-width: 0;
    background: var(--card);
    padding: 17px;
    border-radius: 24px;
    display: grid;
    gap: 12px;
  }
  .prompt-box {
    background: var(--act-tint);
    border: 2px solid var(--ink);
    border-radius: 14px;
    padding: 12px;
    display: grid;
    gap: 10px;
  }
  .prompt-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }
  .label {
    font-size: 14px;
    font-weight: 700;
    color: var(--ink-soft);
  }
  .date-pill {
    font-family: var(--f-num);
    font-size: 13px;
    font-weight: 800;
    padding: 2px 10px;
    border-radius: 99px;
    background: var(--card);
    border: 2px solid var(--ink);
  }
  .prompt-chips {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 8px;
  }
  .prompt-chip {
    display: grid;
    justify-items: center;
    gap: 2px;
    padding: 8px 6px;
    background: var(--card);
    box-shadow: 0 4px 0 var(--ink);
    position: relative;
  }
  .prompt-chip strong {
    font-family: var(--f-head);
    font-weight: 400;
    font-size: 19px;
  }
  .prompt-chip small {
    font-family: var(--f-type);
    font-size: 13px;
    color: var(--ink-soft);
  }
  .prompt-chip.lit {
    background: color-mix(in srgb, var(--good) 36%, #fff);
  }
  .prompt-chip .check {
    position: absolute;
    top: 4px;
    right: 6px;
    font-size: 13px;
    font-weight: 800;
    color: var(--ink);
    animation: paper-check 0.23s ease-out both;
  }
  @keyframes paper-check {
    from {
      transform: scale(0.6);
      opacity: 0;
    }
  }
  .pfield {
    display: grid;
    gap: 6px;
    font-size: 14px;
    font-weight: 700;
  }
  .pfield input,
  .pfield textarea {
    min-width: 0;
    width: 100%;
    min-height: 40px;
    font: inherit;
    font-size: 17px;
    font-weight: 400;
    line-height: 1.5;
    padding: 10px 12px;
    border: 2.5px solid var(--ink);
    border-radius: 12px;
    background: #fff;
    color: var(--ink);
    resize: vertical;
    user-select: text;
  }
  .pfield input {
    font: 400 22px/1.25 var(--f-head);
    border-bottom: 4px double var(--ink);
  }
  .pfield textarea {
    line-height: 29px;
    caret-color: var(--act-deep);
    background-image: repeating-linear-gradient(
      transparent 0 28px,
      color-mix(in srgb, var(--act-deep) 32%, transparent) 28px 29px
    );
    background-origin: content-box;
  }
  .pfield :is(input, textarea):focus-visible {
    outline: 3px solid var(--act-deep);
    outline-offset: 2px;
  }
  .meter-row {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .meter-bar {
    flex: 1;
    height: 12px;
    border-radius: 99px;
    border: 2px solid var(--ink);
    background: var(--paper-2);
    overflow: hidden;
  }
  .meter-bar i {
    display: block;
    height: 100%;
    background: var(--act-deep);
    transform-origin: left;
    transition: transform 0.18s ease;
  }
  .meter-bar i.ready {
    background: var(--good);
  }
  .meter-bar i.over {
    background: var(--bad);
  }
  .count {
    font-family: var(--f-num);
    font-size: 15px;
    min-width: 72px;
    text-align: right;
  }
  .count.over {
    color: var(--bad);
  }
  .hint {
    margin: 0;
    font-size: 14px;
    font-weight: 700;
    color: var(--ink-soft);
    min-height: 1.3em;
  }
  .pick-group {
    display: grid;
    gap: 6px;
  }
  .pick-row {
    display: flex;
    flex-wrap: wrap;
    gap: 7px;
  }
  .pick-chip {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 5px 10px;
    font-size: 14px;
    font-weight: 700;
    background: var(--paper);
    box-shadow: 0 3px 0 var(--ink);
  }
  .pick-chip.selected {
    background: color-mix(in srgb, var(--ring) 45%, #fff);
  }
  .pick-chip .dot {
    width: 11px;
    height: 11px;
    border-radius: 50%;
    background: var(--dot, var(--index));
    border: 2px solid var(--ink);
  }
  .share-toggle {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 15px;
    font-weight: 700;
    cursor: pointer;
  }
  .share-toggle input {
    width: 18px;
    height: 18px;
    accent-color: var(--act-deep);
    flex: none;
  }
  .action-bar {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
  }
  .action-bar .btn {
    font-size: 16px;
    padding: 10px 16px;
  }
  .paper-shell .primary {
    background: color-mix(in srgb, var(--act-deep) 77%, var(--card));
    color: var(--ink);
  }
  .action-bar .btn:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
  .reward-note {
    margin: 0;
    font-size: 14px;
    color: var(--good);
    font-weight: 700;
  }
  .draft-history {
    display: grid;
    gap: 8px;
    justify-items: start;
    padding-top: 4px;
    border-top: 1.5px dashed color-mix(in srgb, var(--ink) 24%, transparent);
  }
  .draft-list {
    width: 100%;
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 8px;
  }
  .draft-list li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 8px 10px;
    border: 2px solid var(--ink);
    border-radius: 12px;
    background: var(--paper);
  }
  .draft-meta {
    display: grid;
    gap: 2px;
    min-width: 0;
  }
  .draft-meta strong {
    font-size: 14px;
    overflow-wrap: anywhere;
  }
  .draft-meta small {
    font-size: 12px;
    color: var(--ink-soft);
  }
  .preview-col {
    display: grid;
    gap: 8px;
    position: sticky;
    top: 12px;
  }
  .preview-label {
    font-size: 14px;
    font-weight: 700;
    color: var(--ink-soft);
    text-align: center;
  }
  .paper-gallery {
    display: grid;
    gap: 14px;
  }
  .paper-empty {
    background: var(--act-tint);
    border: var(--bw) solid var(--ink);
    border-radius: 24px;
    box-shadow: 0 6px 0 var(--ink);
    padding: 28px 20px;
    text-align: center;
    display: grid;
    gap: 14px;
    justify-items: center;
  }
  .paper-empty .paper-scene {
    width: min(100%, 255px);
  }
  .paper-clippings {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 302px), 1fr));
    gap: 21px 15px;
    padding: clamp(10px, 3vw, 19px);
    border: var(--bw) solid var(--ink);
    border-radius: 24px;
    background:
      radial-gradient(color-mix(in srgb, var(--ink) 15%, transparent) 1px, transparent 1.5px) 0 0 /
        12px 12px,
      var(--paper-2);
  }
  .paper-clipping {
    position: relative;
    min-width: 0;
    display: grid;
    gap: 14px;
    align-content: start;
  }
  .paper-clipping::before {
    content: '';
    position: absolute;
    inset: -8px auto auto 43%;
    z-index: 1;
    width: 46px;
    height: 16px;
    background: var(--act-tint);
    border: 2px solid var(--ink);
    border-radius: 4px;
    transform: rotate(-8deg);
    pointer-events: none;
  }
  .item-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .danger {
    background: color-mix(in srgb, var(--pinky) 24%, var(--card));
  }

  .still .meter-bar i {
    transition: none;
  }
  .still .prompt-chip .check {
    animation: none;
  }
  @media (prefers-reduced-motion: reduce) {
    .meter-bar i {
      transition: none;
    }
    .prompt-chip .check {
      animation: none;
    }
  }
  @media (max-width: 720px) {
    .paper-workspace {
      grid-template-columns: minmax(0, 1fr);
    }
    .preview-col {
      position: static;
    }
  }
  @media (max-width: 520px) {
    .prompt-chip strong {
      font-size: 17px;
      overflow-wrap: anywhere;
    }
    .prompt-chip small {
      overflow-wrap: anywhere;
    }
    .paper-editor {
      padding: 12px;
    }
  }

  .print-empty {
    display: none;
  }
  @media print {
    .print-empty {
      display: block;
    }
    :global(body) {
      overflow: visible !important;
      background: #fff !important;
      background-image: none !important;
    }
    :global(.screen) {
      position: static !important;
      inset: auto !important;
      padding: 0 !important;
      overflow: visible !important;
    }
    :global(.sheet),
    :global(.eye-rest),
    :global(.stage > p),
    :global(header.ptop),
    :global(.stage > button),
    .no-print,
    .paper-clipping::before {
      display: none !important;
    }
    .paper-shell,
    .paper-workspace,
    .preview-col,
    .paper-gallery,
    .paper-clippings {
      display: block !important;
      width: 100% !important;
      margin: 0 !important;
    }
    .paper-clippings {
      border: 0;
      background: none;
      padding: 0;
    }
    :global(.paper-card:not(.print-target)) {
      display: none !important;
    }
    :global(.paper-card.print-target) {
      max-width: 620px !important;
      margin: 24px auto !important;
      box-shadow: none !important;
      print-color-adjust: exact;
      -webkit-print-color-adjust: exact;
      break-inside: avoid;
    }
  }
</style>
