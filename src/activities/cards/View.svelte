<!-- 知识卡包闯关界面：英语拼写、百科判断、古诗/成语（IME）及家长自定义卡包。by AI.Coding -->
<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { prefersReducedMotion } from 'svelte/motion';
  import { attachKeyboard, type KeyInput } from '../../input/keyboard';
  import { ImeField, preventTextTransfer } from '../../input/ime-field';
  import { beep } from '../../audio/sound';
  import { app } from '../../ui/state.svelte';
  import { limitedJson } from '../../engine/bounded-json';
  import ActivityEmblem from '../ActivityEmblem.svelte';
  import { ACTIVITY_MAX_BYTES } from '../types';
  import type { ActivityViewProps, Json } from '../types';
  import {
    BUILTIN_PACKS,
    CARD_MS,
    MAX_EVENTS,
    compactCardAttempt,
    familyPackShelf,
    matchesCard,
    parseTfAnswer,
    replayCards,
    type CardAttempt,
    type CardParams,
    type CardsTask,
  } from './logic';

  let {
    task,
    elapsedMs,
    time,
    restart,
    hold,
    paused,
    checkpoint,
    update,
    finish,
  }: ActivityViewProps = $props();
  const cardsTask = $derived(task as CardsTask);
  const events = $derived(
    ((Array.isArray(checkpoint) ? checkpoint : []) as CardAttempt[]).map((entry) =>
      compactCardAttempt(cardsTask, entry),
    ),
  );
  const replayed = $derived(replayCards(cardsTask, events, events.at(-1)?.[0] ?? 0));
  const currentIdx = $derived(replayed?.index ?? 0);
  const currentCard = $derived(cardsTask.cards[currentIdx]);
  const total = $derived(cardsTask.cards.length);
  const seconds = $derived(Math.max(0, Math.ceil((CARD_MS - elapsedMs) / 1000)));
  const timePct = $derived(Math.max(0, Math.min(100, ((CARD_MS - elapsedMs) / CARD_MS) * 100)));
  const reducedMotion = $derived(
    app.profile?.settings.animations === false || prefersReducedMotion.current,
  );
  const imeUnlocked = $derived(app.activityContext.cleared('10-1'));
  const modeLabel = $derived(
    cardsTask.mode === 'en' ? '英语拼写' : cardsTask.mode === 'tf' ? '科学判断' : '中文输入',
  );
  const cardNo = $derived(String(Math.min(currentIdx + 1, total)).padStart(2, '0'));

  let draft = $state('');
  const draftChars = $derived([...draft]);
  let showHint = $state(false);
  let feedback = $state('');
  let feedbackKind = $state<'ok' | 'bad' | 'info'>('info');
  let lastExplain = $state('');
  let shake = $state(false);
  let flipping = $state(false);
  let pickerOpen = $state(false);
  let customPacks = $state.raw<ReturnType<typeof familyPackShelf>>([]);
  let loadError = $state(false);
  let refresh = $state(0);
  let imeBox = $state<HTMLInputElement>();
  const imeField = new ImeField();

  // 读取家庭自定义卡包列表（随同步 dataRev 刷新）
  $effect(() => {
    const repo = app.repo;
    void app.dataRev;
    void refresh;
    if (!repo) return;
    let live = true;
    void repo
      .listFamilyItems('pack')
      .then((list) => {
        if (!live) return;
        customPacks = familyPackShelf(list, app.family?.id ?? '', app.activityContext);
        loadError = false;
      })
      .catch(() => {
        if (live) loadError = true;
      });
    return () => (live = false);
  });

  // 切到下一张卡时清空输入与提示，并触发翻牌动效
  let prevIdx = -1;
  $effect(() => {
    if (currentIdx !== prevIdx) {
      const hadPrev = prevIdx !== -1;
      prevIdx = currentIdx;
      draft = '';
      showHint = false;
      imeField.clear(imeBox);
      if (hadPrev && !reducedMotion) {
        flipping = false;
        requestAnimationFrame(() => {
          flipping = true;
        });
      }
    }
  });

  // 中文模式恢复时自动聚焦输入框
  $effect(() => {
    if (cardsTask.mode === 'zh' && !paused && !pickerOpen && currentCard) {
      void tick().then(() => imeBox?.focus({ preventScroll: true }));
    }
  });

  function triggerShake() {
    if (reducedMotion) return;
    shake = false;
    requestAnimationFrame(() => {
      shake = true;
    });
  }

  let autoSubmit: ReturnType<typeof setTimeout> | undefined;

  function commitAttempt(text: string) {
    if (paused || pickerOpen || !currentCard || elapsedMs >= CARD_MS || !replayed) return;
    const at = time();
    const last = events.at(-1)?.[0] ?? -80;
    if (events.length >= MAX_EVENTS || at >= CARD_MS) return;
    if (at < last + 80) {
      if (text && matchesCard(currentCard, text, cardsTask.mode, cardsTask.legacy)) {
        clearTimeout(autoSubmit);
        const card = currentCard;
        autoSubmit = setTimeout(
          () => {
            if (currentCard === card && draft.trim() === text.trim()) commitAttempt(text);
          },
          last + 81 - at,
        );
      }
      return;
    }

    const clean = text.slice(0, 60);
    const correct = !!clean && matchesCard(currentCard, clean, cardsTask.mode, cardsTask.legacy);
    // 正答只存规范答案，错答仅存标记，UTF-8 体积不会随重试次数膨胀。
    const next: Json = [...events, compactCardAttempt(cardsTask, [at, currentIdx, clean])];
    if (!limitedJson(next, ACTIVITY_MAX_BYTES - 512)) {
      feedback = '这份答案太长，请精简后再提交。';
      feedbackKind = 'info';
      return;
    }
    const full = events.length + 1 === MAX_EVENTS;
    const record = (safePoint: boolean) => {
      if (full) finish(next);
      else update(next, safePoint);
    };

    if (clean === '') {
      feedback = `跳过啦！正确答案是「${cardsTask.mode === 'tf' ? (currentCard.truth ? '对' : '错') : currentCard.answer}」`;
      feedbackKind = 'info';
      lastExplain = currentCard.explain ?? '';
      beep('bad');
      if (currentIdx >= total - 1) finish(next);
      else record(true);
      return;
    }

    if (cardsTask.mode === 'tf') {
      if (parseTfAnswer(clean) === null) return;
      const ok = matchesCard(currentCard, clean, 'tf');
      feedback = ok ? '答对啦！科学小达人！' : `这题应该选「${currentCard.truth ? '对' : '错'}」哦`;
      feedbackKind = ok ? 'ok' : 'bad';
      lastExplain = currentCard.explain ?? '';
      beep(ok ? 'ok' : 'bad', ok ? (replayed.combo + 1) * 5 : 0);
      if (!ok) triggerShake();
      if (currentIdx >= total - 1) finish(next);
      else record(true);
      return;
    }

    const ok = correct;
    if (ok) {
      feedback = replayed.combo >= 2 ? `连对 ${replayed.combo + 1} 张，太棒啦！` : '答对啦！';
      feedbackKind = 'ok';
      lastExplain = '';
      draft = '';
      imeField.clear(imeBox);
      beep('ok', (replayed.combo + 1) * 5);
      if (currentIdx >= total - 1) finish(next);
      else record(true);
    } else {
      feedback = currentCard.hint ? `再试一次！${currentCard.hint}` : '不太对哦，检查一下再试！';
      feedbackKind = 'bad';
      beep('bad');
      triggerShake();
      record(false);
    }
  }

  function onEnglishOrTfKey(input: KeyInput) {
    if (paused || pickerOpen || !currentCard || elapsedMs >= CARD_MS) return;
    if (cardsTask.mode === 'zh') return;
    if (
      document.activeElement instanceof HTMLElement &&
      document.activeElement.matches('input, textarea')
    ) {
      return;
    }
    if (input.type === 'ime') {
      feedback = '请先切换到英文输入法哦。';
      feedbackKind = 'info';
      return;
    }
    if (input.type !== 'key') return;

    if (cardsTask.mode === 'tf') {
      const k = input.key.toLowerCase();
      if (k === 'y' || k === 't') commitAttempt('y');
      else if (k === 'n' || k === 'f') commitAttempt('n');
      return;
    }

    // 英语模式
    if (input.key === 'Backspace') {
      draft = draft.slice(0, -1);
      return;
    }
    if (input.key === 'Enter') {
      if (draft.trim()) commitAttempt(draft.trim());
      return;
    }
    if (/^[ -~]$/.test(input.key) && draft.length < 40) {
      const nextDraft = draft + input.key;
      draft = nextDraft;
      if (matchesCard(currentCard, nextDraft, 'en', cardsTask.legacy)) commitAttempt(nextDraft);
    }
  }

  function handleImeTake(composing: boolean) {
    const s = imeField.take(imeBox, composing);
    if (!s || paused || !currentCard) return;
    const cleaned = s.replace(/[\r\n]/g, '');
    if (!cleaned) return;
    draft = (draft + cleaned).slice(0, 40);
    if (matchesCard(currentCard, draft, 'zh', cardsTask.legacy)) {
      commitAttempt(draft);
    }
  }

  function switchPack(params: CardParams) {
    pickerOpen = false;
    void restart(params as unknown as Json);
  }

  onMount(() => {
    const detach =
      cardsTask.mode === 'zh'
        ? undefined
        : attachKeyboard(onEnglishOrTfKey, { capsMatters: false });
    return () => {
      detach?.();
      clearTimeout(autoSubmit);
    };
  });

  $effect(() => hold(pickerOpen));

  $effect(() => {
    if (!paused && (elapsedMs >= CARD_MS || events.length === MAX_EVENTS))
      finish(events as unknown as Json);
  });
</script>

{#snippet packArtwork(kind: string)}
  <svg viewBox="0 0 48 48" width="40" height="40" aria-hidden="true" class="c-box-svg">
    {#if kind.startsWith('en-')}
      <rect
        x="6"
        y="10"
        width="36"
        height="28"
        rx="7"
        fill="#fff"
        stroke="#2a2838"
        stroke-width="3"
      />
      <path
        d="M13 30 18 17l5 13m-8-4h6"
        fill="none"
        stroke="var(--act-deep)"
        stroke-width="3"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
      <path
        d="M27 18h5a3.5 3.5 0 0 1 0 6h-5v6h6a3.5 3.5 0 0 0 0-6"
        fill="none"
        stroke="#2a2838"
        stroke-width="2.8"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
    {:else if kind === 'science'}
      <circle cx="24" cy="24" r="12" fill="var(--act-tint)" stroke="#2a2838" stroke-width="3" />
      <ellipse
        cx="24"
        cy="24"
        rx="20"
        ry="7"
        fill="none"
        stroke="var(--act-deep)"
        stroke-width="3"
        transform="rotate(-22 24 24)"
      />
      <circle cx="20" cy="20" r="3" fill="#fff" />
    {:else if kind === 'poetry'}
      <rect
        x="10"
        y="8"
        width="28"
        height="32"
        rx="5"
        fill="#fffdf8"
        stroke="#2a2838"
        stroke-width="3"
      />
      <path d="M6 12h36M6 36h36" stroke="var(--act-deep)" stroke-width="4" stroke-linecap="round" />
      <circle cx="24" cy="21" r="6" fill="var(--ring)" stroke="#2a2838" stroke-width="2.5" />
      <path
        d="M16 30q8-5 16 0"
        fill="none"
        stroke="#2a2838"
        stroke-width="2.5"
        stroke-linecap="round"
      />
    {:else if kind === 'idioms'}
      <rect
        x="9"
        y="9"
        width="30"
        height="30"
        rx="7"
        fill="var(--act-deep)"
        stroke="#2a2838"
        stroke-width="3"
      />
      <rect
        x="14"
        y="14"
        width="20"
        height="20"
        rx="4"
        fill="#fffdf8"
        stroke="#2a2838"
        stroke-width="2.2"
      />
      <path
        d="M19 20h10M24 18v12M19 27h10"
        stroke="var(--act-deep)"
        stroke-width="2.6"
        stroke-linecap="round"
      />
    {:else}
      <path
        d="M8 18h32v20a5 5 0 0 1-5 5H13a5 5 0 0 1-5-5Z"
        fill="#fff"
        stroke="#2a2838"
        stroke-width="3"
      />
      <path
        d="M8 18 14 10h20l6 8Z"
        fill="var(--act-tint)"
        stroke="#2a2838"
        stroke-width="3"
        stroke-linejoin="round"
      />
      <path
        d="M24 24l2.2 4.4 4.8.7-3.5 3.4.8 4.8-4.3-2.3-4.3 2.3.8-4.8-3.5-3.4 4.8-.7Z"
        fill="var(--act-deep)"
        stroke="#2a2838"
        stroke-width="2"
        stroke-linejoin="round"
      />
    {/if}
  </svg>
{/snippet}

<div class="c-wrap cap" class:still={reducedMotion}>
  <header class="c-hud">
    <div class="c-brand">
      <span class="c-emblem"><ActivityEmblem id="cards" size={34} /></span>
      <div class="c-title-col">
        <strong class="c-title">{cardsTask.title}</strong>
        <span class="c-mode-tag">{modeLabel}</span>
      </div>
    </div>

    <div class="c-chips" aria-label="本局进度与成绩">
      <span class="c-chip">
        第 <b class="c-num">{Math.min(currentIdx + 1, total)}/{total}</b> 张
      </span>
      <span class="c-chip c-chip-score">
        <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
          <path
            d="m10 2 2.4 5 5.4.8-4 3.8 1 5.4-4.8-2.6L5.2 17l1-5.4-4-3.8 5.4-.8Z"
            fill="var(--ring)"
            stroke="#2a2838"
            stroke-width="2"
            stroke-linejoin="round"
          />
        </svg>
        <b class="c-num">{replayed?.score ?? 0}</b> 分
      </span>
      {#if (replayed?.combo ?? 0) >= 2}
        <span class="c-chip c-chip-combo">
          连对 <b class="c-num">×{replayed?.combo}</b>
        </span>
      {/if}
      <span class="c-chip c-chip-time" class:low={seconds <= 15} aria-label={`剩余 ${seconds} 秒`}>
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
        <b class="c-num">{seconds}s</b>
      </span>
      <button
        type="button"
        class="cap btn small c-switch-btn"
        onclick={() => (pickerOpen = !pickerOpen)}
      >
        {pickerOpen ? '返回答题' : '换卡包'}
      </button>
    </div>
  </header>

  <div class="c-timer-bar" aria-hidden="true">
    <div class="c-timer-fill" class:low={seconds <= 15} style:width="{timePct}%"></div>
  </div>

  {#if pickerOpen}
    <section class="c-shelf-stage" aria-label="选择知识卡包">
      <div class="c-shelf-banner">
        <svg viewBox="0 0 40 36" width="34" height="30" aria-hidden="true">
          <rect
            x="4"
            y="6"
            width="14"
            height="24"
            rx="3"
            fill="#fff"
            stroke="#2a2838"
            stroke-width="2.5"
            transform="rotate(-8 11 18)"
          />
          <rect
            x="16"
            y="4"
            width="16"
            height="26"
            rx="3"
            fill="var(--act-tint)"
            stroke="#2a2838"
            stroke-width="2.5"
            transform="rotate(6 24 17)"
          />
          <circle cx="24" cy="17" r="4" fill="var(--act-deep)" />
        </svg>
        <div>
          <h2>海岛卡盒货架</h2>
          <p>挑一盒喜欢的知识卡包，立刻开启新一局挑战！</p>
        </div>
      </div>

      {#if loadError}
        <p role="alert">
          家庭卡包暂时读不出来。<button class="cap btn small" onclick={() => refresh++}>
            重试
          </button>
        </p>
      {/if}
      <div class="c-pack-shelf">
        {#each BUILTIN_PACKS as pack (pack.id)}
          {@const locked = pack.requiresIme && !imeUnlocked}
          {@const active = cardsTask.kind === 'builtin' && cardsTask.packId === pack.id}
          <button
            type="button"
            class="cap c-pack-box"
            class:active
            class:locked
            disabled={locked}
            onclick={() => switchPack({ kind: 'builtin', packId: pack.id })}
          >
            <span class="c-box-flap" aria-hidden="true">
              <span class="c-box-notch"></span>
              {#if active}<span class="c-box-ribbon">当前</span>{/if}
              {#if locked}
                <svg viewBox="0 0 18 18" width="15" height="15" class="c-lock-ico">
                  <rect
                    x="4"
                    y="8"
                    width="10"
                    height="8"
                    rx="2"
                    fill="#fff"
                    stroke="#2a2838"
                    stroke-width="2"
                  />
                  <path
                    d="M6.5 8V5.8a2.5 2.5 0 0 1 5 0V8"
                    fill="none"
                    stroke="#2a2838"
                    stroke-width="2"
                  />
                </svg>
              {/if}
            </span>
            <span class="c-box-body">
              <span class="c-box-art">{@render packArtwork(pack.id)}</span>
              <b>{pack.title}</b>
              <small>{locked ? '通关 10-1 中文课后开放' : pack.subtitle}</small>
            </span>
            <span class="c-shelf-ledge" aria-hidden="true"></span>
          </button>
        {/each}

        {#each customPacks as item (item.params.packId)}
          {@const locked = !!item.locked}
          {@const active =
            cardsTask.kind === 'custom' &&
            cardsTask.packId === item.params.packId &&
            cardsTask.ver === item.params.ver}
          <button
            type="button"
            class="cap c-pack-box c-pack-custom"
            class:active
            class:locked
            disabled={locked}
            onclick={() => switchPack(item.params)}
          >
            <span class="c-box-flap" aria-hidden="true">
              <span class="c-box-notch"></span>
              {#if active}<span class="c-box-ribbon">当前</span>{/if}
            </span>
            <span class="c-box-body">
              <span class="c-box-art">{@render packArtwork('custom')}</span>
              <b>{item.title}</b>
              <small>
                {item.locked || `家长自制 · ${item.count} 张卡`}
              </small>
            </span>
            <span class="c-shelf-ledge" aria-hidden="true"></span>
          </button>
        {/each}
      </div>
    </section>
  {:else if currentCard}
    <section class="c-table-stage" aria-label="知识卡桌面">
      <div class="c-dots" aria-hidden="true">
        {#each cardsTask.cards as c, i (c.id)}
          {@const out = replayed?.outcomes[i]}
          <span
            class="c-dot"
            class:cur={i === currentIdx}
            class:ok={out === 'correct'}
            class:bad={out === 'wrong'}
            class:skip={out === 'skipped'}
          ></span>
        {/each}
      </div>

      <div class="c-deck-arena">
        <!-- 真实卡叠：两张带几何花纹的卡背在后方探出 -->
        <div class="c-card-back c-back-far" aria-hidden="true">
          <svg viewBox="0 0 120 160" preserveAspectRatio="none">
            <defs>
              <pattern id="c-back-pat-a" width="20" height="20" patternUnits="userSpaceOnUse">
                <path
                  d="M10 2 18 10 10 18 2 10Z"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  opacity="0.35"
                />
                <circle cx="10" cy="10" r="2" fill="currentColor" opacity="0.45" />
              </pattern>
            </defs>
            <rect width="120" height="160" fill="url(#c-back-pat-a)" />
          </svg>
        </div>
        <div class="c-card-back c-back-near" aria-hidden="true">
          <svg viewBox="0 0 120 160" preserveAspectRatio="none">
            <defs>
              <pattern id="c-back-pat-b" width="20" height="20" patternUnits="userSpaceOnUse">
                <path
                  d="M10 2 18 10 10 18 2 10Z"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  opacity="0.35"
                />
                <circle cx="10" cy="10" r="2" fill="currentColor" opacity="0.45" />
              </pattern>
            </defs>
            <rect width="120" height="160" fill="url(#c-back-pat-b)" />
          </svg>
        </div>

        <article
          class="c-card cap"
          class:shake
          class:flipping
          onanimationend={() => {
            shake = false;
            flipping = false;
          }}
        >
          <div class="c-card-frame">
            <div class="c-card-meta" aria-hidden="true">
              <span class="c-corner">
                <svg viewBox="0 0 16 16" width="14" height="14">
                  <path
                    d="m8 1 2 4.5 5 .7-3.6 3.4.9 5L8 12.2 3.7 14.6l.9-5L1 6.2l5-.7Z"
                    fill="var(--act-deep)"
                    stroke="#2a2838"
                    stroke-width="1.5"
                    stroke-linejoin="round"
                  />
                </svg>
                #{cardNo}
              </span>
              {#if currentCard.sub}
                <span class="c-card-sub">{currentCard.sub}</span>
              {:else}
                <span class="c-card-sub">{modeLabel}</span>
              {/if}
              <span class="c-corner c-corner-right">#{cardNo}</span>
            </div>

            <div class="c-card-prompt">{currentCard.prompt}</div>

            {#if cardsTask.mode === 'tf'}
              <div class="c-tf-actions">
                <button
                  type="button"
                  class="cap btn c-tf-btn c-tf-yes"
                  onclick={() => commitAttempt('y')}
                  aria-label="选择对，快捷键 Y"
                >
                  <svg viewBox="0 0 28 28" width="26" height="26" aria-hidden="true">
                    <circle
                      cx="14"
                      cy="14"
                      r="11"
                      fill="var(--good)"
                      stroke="#2a2838"
                      stroke-width="2.5"
                    />
                    <path
                      d="M9 14.5l3.5 3.5L19.5 10"
                      fill="none"
                      stroke="#fff"
                      stroke-width="3"
                      stroke-linecap="round"
                      stroke-linejoin="round"
                    />
                  </svg>
                  对 <kbd>Y</kbd>
                </button>
                <button
                  type="button"
                  class="cap btn c-tf-btn c-tf-no"
                  onclick={() => commitAttempt('n')}
                  aria-label="选择错，快捷键 N"
                >
                  <svg viewBox="0 0 28 28" width="26" height="26" aria-hidden="true">
                    <circle
                      cx="14"
                      cy="14"
                      r="11"
                      fill="var(--pinky)"
                      stroke="#2a2838"
                      stroke-width="2.5"
                    />
                    <path
                      d="M10 10l8 8M18 10l-8 8"
                      fill="none"
                      stroke="#fff"
                      stroke-width="3"
                      stroke-linecap="round"
                    />
                  </svg>
                  错 <kbd>N</kbd>
                </button>
              </div>
              <p class="c-mode-tip">直接按键盘 <kbd>Y</kbd>（对）或 <kbd>N</kbd>（错）最快哦！</p>
            {:else if cardsTask.mode === 'en'}
              <div
                class="c-en-slots"
                style:--n={Math.max(1, [...currentCard.answer].length)}
                aria-label="当前输入"
              >
                {#each [...currentCard.answer] as ch, idx (idx)}
                  <span
                    class="c-slot"
                    class:filled={idx < draft.length}
                    class:cur={idx === draft.length}
                    class:space={ch === ' '}
                  >
                    {draft[idx] ?? (showHint && idx === 0 ? ch : '')}
                  </span>
                {/each}
              </div>
              <div class="c-en-bar">
                <span class="c-typed-echo" aria-live="polite">{draft || '直接打字母拼出来…'}</span>
                <div class="c-action-row">
                  <button
                    type="button"
                    class="cap btn small primary c-primary-btn"
                    onclick={() => {
                      if (draft.trim()) commitAttempt(draft.trim());
                    }}
                  >
                    确认 ⏎
                  </button>
                  {#if currentCard.hint}
                    <button
                      type="button"
                      class="cap btn small sun"
                      onclick={() => (showHint = !showHint)}
                    >
                      {showHint ? '隐藏提示' : '看提示'}
                    </button>
                  {/if}
                  <button type="button" class="cap btn small" onclick={() => commitAttempt('')}>
                    跳过
                  </button>
                </div>
              </div>
            {:else}
              <div class="c-zh-area">
                <div
                  class="c-zh-preview"
                  style:--n={Math.max(1, draftChars.length, [...currentCard.answer].length)}
                  aria-live="polite"
                >
                  {#each Array.from( { length: Math.max(draftChars.length, [...currentCard.answer].length) } ) as _, i (i)}
                    <span
                      class="c-zh-cell"
                      class:filled={i < draftChars.length}
                      class:cur={i === draftChars.length}
                    >
                      {draftChars[i] ?? (showHint && i === 0 ? [...currentCard.answer][0] : '')}
                    </span>
                  {/each}
                </div>
                <form
                  class="c-zh-form"
                  onsubmit={(e) => {
                    e.preventDefault();
                    if (draft.trim()) commitAttempt(draft.trim());
                  }}
                >
                  <input
                    class="cap c-zh-input"
                    bind:this={imeBox}
                    aria-label="用中文输入法输入答案"
                    placeholder="打开中文输入法，在这里打出答案"
                    autocomplete="off"
                    autocapitalize="off"
                    spellcheck="false"
                    onpaste={preventTextTransfer}
                    ondrop={preventTextTransfer}
                    oncompositionstart={() => (imeField.composing = true)}
                    oncompositionend={() => {
                      if (imeField.composing) handleImeTake(false);
                    }}
                    oninput={(e) =>
                      handleImeTake(
                        'isComposing' in e ? e.isComposing === true : imeField.composing,
                      )}
                    onkeydown={(e) => {
                      if (e.key === 'Backspace' && !imeField.composing && !imeBox?.value) {
                        draft = [...draft].slice(0, -1).join('');
                      }
                    }}
                  />
                  <div class="c-action-row">
                    <button type="submit" class="cap btn small primary c-primary-btn">提交</button>
                    <button
                      type="button"
                      class="cap btn small"
                      onclick={() => {
                        draft = '';
                        imeField.clear(imeBox);
                        imeBox?.focus();
                      }}
                    >
                      重写
                    </button>
                    {#if currentCard.hint}
                      <button
                        type="button"
                        class="cap btn small sun"
                        onclick={() => (showHint = !showHint)}
                      >
                        {showHint ? '隐藏提示' : '看提示'}
                      </button>
                    {/if}
                    <button type="button" class="cap btn small" onclick={() => commitAttempt('')}>
                      跳过
                    </button>
                  </div>
                </form>
              </div>
            {/if}

            {#if showHint && currentCard.hint}
              <div class="c-hint-pill">💡 {currentCard.hint}</div>
            {/if}
          </div>
        </article>
      </div>
    </section>

    <div class="c-feedback-bar" role="status" aria-live="polite">
      {#if feedback}
        <div class="c-callout" class:ok={feedbackKind === 'ok'} class:bad={feedbackKind === 'bad'}>
          {feedback}
        </div>
      {/if}
      {#if lastExplain}
        <div class="c-explain">🔎 科普小记：{lastExplain}</div>
      {/if}
    </div>
  {:else}
    <div class="c-empty-done">
      <svg viewBox="0 0 84 68" width="76" height="62" aria-hidden="true">
        <rect
          x="14"
          y="14"
          width="32"
          height="44"
          rx="7"
          fill="#fff"
          stroke="#2a2838"
          stroke-width="3"
          transform="rotate(-10 30 36)"
        />
        <rect
          x="34"
          y="10"
          width="34"
          height="46"
          rx="7"
          fill="var(--act-tint)"
          stroke="#2a2838"
          stroke-width="3"
          transform="rotate(8 51 33)"
        />
        <path
          d="m51 23 2.5 5.4 6 .8-4.4 4.2 1 6-5.1-2.8-5.1 2.8 1-6-4.4-4.2 6-.8Z"
          fill="var(--act-deep)"
          stroke="#2a2838"
          stroke-width="2"
          stroke-linejoin="round"
        />
      </svg>
      <p role="status">全部卡片答完啦，正在结算…</p>
    </div>
  {/if}
</div>

<style>
  .c-wrap {
    background: linear-gradient(
      180deg,
      color-mix(in srgb, var(--act-tint, #ffe6a8) 55%, #fff) 0%,
      var(--card) 100%
    );
    width: min(860px, 100%);
    padding: 18px 22px 22px;
    border-radius: 26px;
    display: grid;
    gap: 14px;
    text-align: center;
  }
  .c-hud {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }
  .c-brand {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    text-align: left;
    min-width: 0;
  }
  .c-emblem {
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    border: 2.5px solid var(--ink);
    border-radius: 14px;
    background: var(--act-tint, #ffe6a8);
    box-shadow: 0 3px 0 var(--ink);
    flex: none;
  }
  .c-title-col {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 8px;
    min-width: 0;
  }
  .c-title {
    font-family: var(--f-head);
    font-weight: 400;
    font-size: clamp(20px, 2.8vw, 25px);
    line-height: 1.15;
  }
  .c-mode-tag {
    padding: 2px 9px;
    border-radius: 999px;
    background: var(--act-deep, #e79a0c);
    color: #fff;
    font-size: 12px;
    font-weight: 800;
    letter-spacing: 0.04em;
  }
  .c-chips {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }
  .c-chip {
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
  .c-num {
    font-family: var(--f-num);
    font-weight: 800;
    font-size: 17px;
    line-height: 1;
  }
  .c-chip-score {
    background: color-mix(in srgb, var(--ring) 28%, #fff);
  }
  .c-chip-combo {
    background: color-mix(in srgb, var(--act-deep, #e79a0c) 18%, #fff);
    color: var(--ink);
  }
  .c-chip-time.low {
    background: color-mix(in srgb, var(--bad) 18%, #fff);
    color: var(--bad);
  }
  .c-switch-btn {
    font-size: 14px;
    padding: 6px 14px;
    min-height: 36px;
  }
  .c-timer-bar {
    height: 12px;
    border-radius: 999px;
    background: color-mix(in srgb, var(--act-tint, #ffe6a8) 45%, #fff);
    border: 2.5px solid var(--ink);
    overflow: hidden;
  }
  .c-timer-fill {
    height: 100%;
    background: var(--act-deep, #e79a0c);
    border-radius: 999px;
    transition: width 0.2s linear;
  }
  .c-timer-fill.low {
    background: var(--bad);
  }

  /* ---------- 卡桌舞台与真实卡牌 ---------- */
  .c-table-stage {
    position: relative;
    border: var(--bw) solid var(--ink);
    border-radius: 24px;
    padding: 18px 20px 28px;
    display: grid;
    gap: 16px;
    justify-items: center;
    background:
      radial-gradient(circle at 14% 20%, #fff8 0 18px, transparent 19px),
      radial-gradient(circle at 86% 78%, #fff7 0 24px, transparent 25px),
      repeating-linear-gradient(
        -35deg,
        transparent 0 24px,
        color-mix(in srgb, #fff 24%, transparent) 24px 32px
      ),
      var(--act-tint, #ffe6a8);
  }
  .c-dots {
    display: flex;
    justify-content: center;
    gap: 8px;
    flex-wrap: wrap;
    padding: 5px 14px;
    background: color-mix(in srgb, #fff 78%, transparent);
    border: 2px solid var(--ink);
    border-radius: 999px;
  }
  .c-dot {
    width: 13px;
    height: 13px;
    border-radius: 50%;
    border: 2px solid var(--ink);
    background: var(--paper);
    transition: transform 0.16s ease;
  }
  .c-dot.cur {
    background: var(--act-deep, #e79a0c);
    transform: scale(1.28);
  }
  .c-dot.ok {
    background: var(--good);
  }
  .c-dot.bad {
    background: var(--bad);
  }
  .c-dot.skip {
    background: #c8c4d4;
  }
  .c-deck-arena {
    position: relative;
    width: min(680px, 100%);
    padding-bottom: 10px;
    perspective: 900px;
  }
  .c-card-back {
    position: absolute;
    inset: 4px 12px 6px;
    border: var(--bw) solid var(--ink);
    border-radius: 26px;
    background: color-mix(in srgb, var(--act-deep, #e79a0c) 26%, #fff);
    color: var(--act-deep, #e79a0c);
    overflow: hidden;
    pointer-events: none;
  }
  .c-card-back svg {
    width: 100%;
    height: 100%;
    display: block;
  }
  .c-back-far {
    transform: translate(12px, 10px) rotate(2.4deg);
    opacity: 0.72;
  }
  .c-back-near {
    transform: translate(-10px, 6px) rotate(-1.8deg);
    background: color-mix(in srgb, var(--act-tint, #ffe6a8) 80%, #fff);
  }
  .c-card {
    position: relative;
    z-index: 1;
    background: var(--card);
    border-radius: 26px;
    padding: 12px;
    box-shadow: 0 8px 0 var(--ink);
    transform-origin: center;
  }
  .c-card.flipping {
    animation: c-flip-in 0.34s cubic-bezier(0.2, 1.25, 0.4, 1);
  }
  .c-card.shake {
    animation: c-shake 0.28s ease;
  }
  @keyframes c-flip-in {
    0% {
      opacity: 0.4;
      transform: rotateY(-22deg) translateY(8px) scale(0.96);
    }
    100% {
      opacity: 1;
      transform: rotateY(0deg) translateY(0) scale(1);
    }
  }
  @keyframes c-shake {
    25% {
      transform: translateX(-7px);
    }
    75% {
      transform: translateX(7px);
    }
  }
  .c-card-frame {
    width: 100%;
    min-width: 0;
    container-type: inline-size;
    border: 2.5px dashed color-mix(in srgb, var(--act-deep, #e79a0c) 45%, transparent);
    border-radius: 18px;
    padding: 16px 20px 22px;
    display: grid;
    gap: 16px;
    justify-items: center;
    background: radial-gradient(
      circle at 50% 0%,
      color-mix(in srgb, var(--act-tint, #ffe6a8) 28%, transparent) 0%,
      transparent 65%
    );
  }
  .c-card-meta {
    width: 100%;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .c-corner {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-family: var(--f-num);
    font-weight: 800;
    font-size: 14px;
    color: var(--ink-soft);
  }
  .c-corner-right {
    opacity: 0.7;
  }
  .c-card-sub {
    font-size: 14px;
    color: var(--ink);
    background: var(--act-tint, #ffe6a8);
    border: 2px solid var(--ink);
    padding: 2px 12px;
    border-radius: 999px;
    font-weight: 700;
  }
  .c-card-prompt {
    font-family: var(--f-head);
    font-weight: 400;
    font-size: clamp(26px, 4.8vw, 38px);
    line-height: 1.3;
    color: var(--ink);
    text-wrap: balance;
    padding-block: 4px;
  }
  .c-tf-actions {
    display: flex;
    gap: 16px;
    flex-wrap: wrap;
    justify-content: center;
  }
  .c-tf-btn {
    min-width: 156px;
    min-height: 56px;
    justify-content: center;
    font-size: 22px;
  }
  .c-tf-yes {
    background: color-mix(in srgb, var(--good) 24%, #fff);
  }
  .c-tf-no {
    background: color-mix(in srgb, var(--pinky) 24%, #fff);
  }
  .c-tf-btn kbd,
  .c-mode-tip kbd {
    background: var(--card);
    border: 2px solid var(--ink);
    border-radius: 7px;
    padding: 1px 7px;
    font-family: var(--f-num);
    font-size: 14px;
  }
  .c-mode-tip {
    font-size: 14px;
    color: var(--ink-soft);
    font-weight: 700;
  }

  /* ---------- 加大打字字格 + 按字符数容器自适应 ---------- */
  .c-en-slots {
    width: 100%;
    --cap-gap: clamp(3px, calc((100cqi - 4px - var(--n, 6) * 34px) / max(1, var(--n, 6) - 1)), 8px);
    --cap-w: clamp(
      24px,
      calc((100cqi - 4px - (var(--n, 6) - 1) * var(--cap-gap)) / var(--n, 6)),
      52px
    );
    --cap-h: clamp(40px, calc(var(--cap-w) * 1.27), 66px);
    --cap-fs: clamp(20px, calc(var(--cap-w) * 0.76), 38px);
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: var(--cap-gap);
    max-width: 100%;
    padding-block: 4px;
  }
  .c-slot {
    position: relative;
    flex: 0 0 var(--cap-w);
    width: var(--cap-w);
    height: var(--cap-h);
    padding: 0;
    border: clamp(2px, calc(var(--cap-w) * 0.08), var(--bw)) solid var(--ink);
    border-radius: clamp(8px, calc(var(--cap-w) * 0.27), 14px);
    box-shadow: 0 clamp(3px, calc(var(--cap-w) * 0.08), 4px) 0 var(--ink);
    background: var(--paper);
    font: 700 var(--cap-fs) / 1 var(--f-type);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    transition: transform 0.12s ease;
  }
  .c-slot.cur {
    z-index: 1;
    background: color-mix(in srgb, var(--act-tint, #ffe6a8) 85%, #fff);
    border-color: var(--act-deep, #e79a0c);
    box-shadow:
      0 clamp(4px, calc(var(--cap-w) * 0.1), 5px) 0 var(--act-deep, #e79a0c),
      0 0 0 clamp(2px, calc(var(--cap-w) * 0.075), 4px)
        color-mix(in srgb, var(--act-deep, #e79a0c) 24%, transparent);
    transform: translateY(-3px);
  }
  .c-slot.cur::after {
    content: '';
    position: absolute;
    left: clamp(4px, 18%, 10px);
    right: clamp(4px, 18%, 10px);
    bottom: clamp(3px, 9%, 6px);
    height: clamp(3px, 7%, 4px);
    border-radius: 99px;
    background: var(--act-deep, #e79a0c);
    animation: c-blink 0.95s steps(2) infinite;
  }
  .c-slot.filled {
    background: color-mix(in srgb, var(--good) 26%, #fff);
    box-shadow: 0 2px 0 var(--ink);
    transform: translateY(2px);
  }
  .c-slot.space {
    border-style: dashed;
    flex-basis: calc(var(--cap-w) * 0.72);
    width: calc(var(--cap-w) * 0.72);
  }
  @keyframes c-blink {
    50% {
      opacity: 0.2;
    }
  }
  .c-en-bar {
    display: grid;
    gap: 12px;
    width: 100%;
    justify-items: center;
  }
  .c-typed-echo {
    font-family: var(--f-type);
    font-size: 18px;
    font-weight: 700;
    color: var(--ink-soft);
    min-height: 1.4em;
  }
  .c-zh-area {
    width: 100%;
    display: grid;
    gap: 14px;
    justify-items: center;
  }
  .c-zh-preview {
    width: 100%;
    --cap-gap: clamp(3px, calc((100cqi - 4px - var(--n, 5) * 36px) / max(1, var(--n, 5) - 1)), 8px);
    --cap-w: clamp(
      32px,
      calc((100cqi - 4px - (var(--n, 5) - 1) * var(--cap-gap)) / var(--n, 5)),
      58px
    );
    --cap-fs: clamp(19px, calc(var(--cap-w) * 0.56), 30px);
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: var(--cap-gap);
  }
  .c-zh-cell {
    position: relative;
    flex: 0 0 var(--cap-w);
    width: var(--cap-w);
    height: var(--cap-w);
    border: clamp(2px, calc(var(--cap-w) * 0.07), var(--bw)) solid var(--ink);
    border-radius: clamp(8px, calc(var(--cap-w) * 0.24), 14px);
    box-shadow: 0 clamp(3px, calc(var(--cap-w) * 0.07), 4px) 0 var(--ink);
    background: var(--paper);
    font-size: var(--cap-fs);
    font-weight: 700;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }
  .c-zh-cell.cur {
    background: color-mix(in srgb, var(--act-tint, #ffe6a8) 80%, #fff);
    border-color: var(--act-deep, #e79a0c);
    box-shadow: 0 4px 0 var(--act-deep, #e79a0c);
  }
  .c-zh-cell.filled {
    background: color-mix(in srgb, var(--good) 26%, #fff);
    box-shadow: 0 2px 0 var(--ink);
    transform: translateY(2px);
  }
  .c-zh-form {
    width: 100%;
    display: grid;
    gap: 12px;
    justify-items: center;
  }
  .c-zh-input {
    width: min(400px, 100%);
    padding: 12px 16px;
    font-size: 22px;
    text-align: center;
    background: #fff;
    user-select: text;
  }
  .c-zh-input:focus-visible {
    outline: 3px solid var(--act-deep, #e79a0c);
    outline-offset: 2px;
  }
  .c-action-row {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    justify-content: center;
  }
  .c-primary-btn {
    background: var(--act-deep, #e79a0c);
    color: #fff;
  }
  .c-hint-pill {
    background: color-mix(in srgb, var(--ring) 32%, #fff);
    border: 2.5px solid var(--ink);
    border-radius: 14px;
    padding: 6px 14px;
    font-size: 15px;
    font-weight: 700;
  }

  /* ---------- 气泡反馈 ---------- */
  .c-feedback-bar {
    min-height: 46px;
    display: grid;
    gap: 8px;
    justify-items: center;
  }
  .c-callout {
    position: relative;
    display: inline-flex;
    align-items: center;
    padding: 8px 18px;
    border: 2.5px solid var(--ink);
    border-radius: 16px;
    background: var(--paper);
    box-shadow: 0 3px 0 var(--ink);
    font-weight: 700;
    font-size: 15px;
    color: var(--ink);
  }
  .c-callout.ok {
    background: color-mix(in srgb, var(--good) 20%, #fff);
    color: #16653b;
  }
  .c-callout.bad {
    background: color-mix(in srgb, var(--bad) 15%, #fff);
    border-color: var(--bad);
    color: #a91e27;
  }
  .c-explain {
    font-size: 14px;
    font-weight: 700;
    color: var(--ink);
    background: color-mix(in srgb, var(--sea) 50%, #fff);
    border: 2px solid var(--ink);
    border-radius: 14px;
    padding: 6px 14px;
  }

  /* ---------- 卡盒货架 ---------- */
  .c-shelf-stage {
    border: var(--bw) solid var(--ink);
    border-radius: 24px;
    padding: 18px;
    display: grid;
    gap: 16px;
    text-align: left;
    background: linear-gradient(
      180deg,
      color-mix(in srgb, var(--act-tint, #ffe6a8) 85%, #fff) 0%,
      var(--paper) 100%
    );
  }
  .c-shelf-banner {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 10px 14px;
    background: var(--card);
    border: 2.5px solid var(--ink);
    border-radius: 16px;
    box-shadow: 0 4px 0 var(--ink);
  }
  .c-shelf-banner h2 {
    font-family: var(--f-head);
    font-weight: 400;
    font-size: 22px;
    line-height: 1.2;
  }
  .c-shelf-banner p {
    font-size: 14px;
    color: var(--ink-soft);
    font-weight: 700;
  }
  .c-pack-shelf {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 210px), 1fr));
    gap: 14px;
  }
  .c-pack-box {
    position: relative;
    display: grid;
    grid-template-rows: 22px 1fr 10px;
    padding: 0;
    overflow: hidden;
    text-align: left;
    background: var(--card);
    border-radius: 18px;
    box-shadow: 0 6px 0 var(--ink);
    min-height: 138px;
  }
  .c-box-flap {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: flex-end;
    padding: 0 8px;
    background: var(--act-deep, #e79a0c);
    border-bottom: 2.5px solid var(--ink);
  }
  .c-pack-custom .c-box-flap {
    background: var(--thumb);
  }
  .c-box-notch {
    position: absolute;
    left: 50%;
    bottom: -2px;
    width: 26px;
    height: 10px;
    transform: translateX(-50%);
    background: var(--card);
    border: 2.5px solid var(--ink);
    border-bottom: 0;
    border-radius: 10px 10px 0 0;
  }
  .c-box-ribbon {
    padding: 0 7px;
    border-radius: 99px;
    background: var(--card);
    border: 2px solid var(--ink);
    font-size: 11px;
    font-weight: 800;
    color: var(--ink);
    line-height: 1.3;
  }
  .c-lock-ico {
    flex: none;
  }
  .c-box-body {
    display: grid;
    align-content: start;
    gap: 5px;
    padding: 12px 14px 10px;
  }
  .c-box-art {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 46px;
    height: 46px;
    border-radius: 12px;
    border: 2px solid var(--ink);
    background: color-mix(in srgb, var(--act-tint, #ffe6a8) 70%, #fff);
  }
  .c-box-svg {
    display: block;
  }
  .c-box-body b {
    font-family: var(--f-head);
    font-weight: 400;
    font-size: 18px;
    line-height: 1.25;
  }
  .c-box-body small {
    font-size: 13px;
    color: var(--ink-soft);
    line-height: 1.4;
  }
  .c-shelf-ledge {
    display: block;
    background: #e5c28d;
    border-top: 2px solid var(--ink);
  }
  .c-pack-box.active {
    background: color-mix(in srgb, var(--act-tint, #ffe6a8) 55%, #fff);
  }
  .c-pack-box.locked {
    opacity: 0.65;
    cursor: not-allowed;
    border-style: dashed;
    box-shadow: 0 3px 0 color-mix(in srgb, var(--ink) 45%, transparent);
  }
  .c-pack-box.locked .c-box-flap {
    background: #b9b5c4;
  }
  .c-empty-done {
    display: grid;
    justify-items: center;
    gap: 10px;
    padding: 28px 16px;
    font-family: var(--f-head);
    font-size: 22px;
  }

  .still,
  .still * {
    animation: none !important;
    transition: none !important;
  }
  @media (prefers-reduced-motion: reduce) {
    .c-card.shake,
    .c-card.flipping,
    .c-slot.cur::after,
    .c-timer-fill {
      animation: none;
      transition: none;
    }
  }
  @media (max-width: 600px) {
    .c-wrap {
      padding: 14px 10px 16px;
    }
    .c-table-stage {
      padding: 14px 8px 18px;
    }
    .c-card {
      padding: 8px;
    }
    .c-card-frame {
      padding: 14px 8px 18px;
    }
    .c-back-far,
    .c-back-near {
      display: none;
    }
    .c-tf-btn {
      min-width: 128px;
      font-size: 19px;
    }
  }
</style>
