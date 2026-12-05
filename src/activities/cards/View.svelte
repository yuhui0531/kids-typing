<!-- 知识卡包闯关界面：英语拼写、百科判断、古诗/成语（IME）及家长自定义卡包。 -->
<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { prefersReducedMotion } from 'svelte/motion';
  import { attachKeyboard, type KeyInput } from '../../input/keyboard';
  import { ImeField, preventTextTransfer } from '../../input/ime-field';
  import { beep } from '../../audio/sound';
  import { app } from '../../ui/state.svelte';
  import { limitedJson } from '../../engine/bounded-json';
  import { ACTIVITY_MAX_BYTES } from '../types';
  import type { ActivityViewProps, FamilyItem, Json } from '../types';
  import {
    BUILTIN_PACKS,
    CARD_MS,
    MAX_EVENTS,
    compactCardAttempt,
    isValidPackJson,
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

  let draft = $state('');
  let showHint = $state(false);
  let feedback = $state('');
  let feedbackKind = $state<'ok' | 'bad' | 'info'>('info');
  let lastExplain = $state('');
  let shake = $state(false);
  let pickerOpen = $state(false);
  let customPacks = $state.raw<FamilyItem[]>([]);
  let imeBox = $state<HTMLInputElement>();
  const imeField = new ImeField();

  // 读取家庭自定义卡包列表（随同步 dataRev 刷新）
  $effect(() => {
    const repo = app.repo;
    void app.dataRev;
    if (!repo) return;
    let live = true;
    void repo
      .listFamilyItems('pack')
      .then((list) => {
        if (live) customPacks = list.filter((it) => !it.deleted && isValidPackJson(it.json));
      })
      .catch(() => {});
    return () => (live = false);
  });

  // 切到下一张卡时清空输入与提示
  let prevIdx = -1;
  $effect(() => {
    if (currentIdx !== prevIdx) {
      prevIdx = currentIdx;
      draft = '';
      showHint = false;
      imeField.clear(imeBox);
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

<div class="cards-wrap cap" class:still={reducedMotion}>
  <header class="top-bar">
    <div class="pack-pill">
      <span aria-hidden="true">{cardsTask.icon}</span>
      <strong>{cardsTask.title}</strong>
    </div>
    <div class="stats">
      <span class="chip">第 {Math.min(currentIdx + 1, total)} / {total} 张</span>
      <span class="chip score">⭐ {replayed?.score ?? 0}</span>
      {#if (replayed?.combo ?? 0) >= 2}
        <span class="chip combo">🔥 {replayed?.combo} 连对</span>
      {/if}
      <button
        type="button"
        class="cap btn small switch-btn"
        onclick={() => (pickerOpen = !pickerOpen)}
      >
        {pickerOpen ? '返回答题' : '换卡包'}
      </button>
    </div>
  </header>

  <div class="timer-row" aria-label={`剩余 ${seconds} 秒`}>
    <div class="timer-track">
      <div class="timer-fill" class:low={seconds <= 15} style:width="{timePct}%"></div>
    </div>
    <span class="timer-num">⏱ {seconds}s</span>
  </div>

  {#if pickerOpen}
    <div class="picker" role="region" aria-label="选择知识卡包">
      <p class="picker-tip">选择一个卡包重新开始一局：</p>
      <div class="pack-grid">
        {#each BUILTIN_PACKS as pack (pack.id)}
          {@const locked = pack.requiresIme && !imeUnlocked}
          {@const active = cardsTask.kind === 'builtin' && cardsTask.packId === pack.id}
          <button
            type="button"
            class="cap pack-tile"
            class:active
            disabled={locked}
            onclick={() => switchPack({ kind: 'builtin', packId: pack.id })}
          >
            <span class="p-ico" aria-hidden="true">{pack.icon}</span>
            <b>{pack.title}</b>
            <small>{locked ? '通关 10-1 中文课后开放' : pack.subtitle}</small>
          </button>
        {/each}
        {#each customPacks as item (item.id)}
          {@const json = item.json as { title: string; cards: unknown[]; mode?: string }}
          {@const needIme =
            json.mode === 'zh' ||
            json.cards.some((c) =>
              /[\u4e00-\u9fff]/.test(typeof c === 'string' ? c : (c as { a: string }).a),
            )}
          {@const locked = needIme && !imeUnlocked}
          {@const active = cardsTask.kind === 'custom' && cardsTask.packId === item.id}
          <button
            type="button"
            class="cap pack-tile custom"
            class:active
            disabled={locked}
            onclick={() => switchPack({ kind: 'custom', packId: item.id, ver: item.ver })}
          >
            <span class="p-ico" aria-hidden="true">📦</span>
            <b>{json.title}</b>
            <small>
              {locked ? '含汉字，通关 10-1 后开放' : `家长自制 · ${json.cards.length} 张卡`}
            </small>
          </button>
        {/each}
      </div>
    </div>
  {:else if currentCard}
    <div class="dots" aria-hidden="true">
      {#each cardsTask.cards as c, i (c.id)}
        {@const out = replayed?.outcomes[i]}
        <span
          class="dot"
          class:cur={i === currentIdx}
          class:ok={out === 'correct'}
          class:bad={out === 'wrong'}
          class:skip={out === 'skipped'}
        ></span>
      {/each}
    </div>

    <div class="flashcard cap" class:shake onanimationend={() => (shake = false)}>
      {#if currentCard.sub}
        <div class="card-sub">{currentCard.sub}</div>
      {/if}
      <div class="card-prompt">{currentCard.prompt}</div>

      {#if cardsTask.mode === 'tf'}
        <div class="tf-actions">
          <button
            type="button"
            class="cap btn tf-btn yes"
            onclick={() => commitAttempt('y')}
            aria-label="选择对，快捷键 Y"
          >
            <svg viewBox="0 0 28 28" width="24" height="24" aria-hidden="true">
              <circle cx="14" cy="14" r="11" fill="#3fbf84" stroke="#2a2838" stroke-width="2.5" />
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
            class="cap btn tf-btn no"
            onclick={() => commitAttempt('n')}
            aria-label="选择错，快捷键 N"
          >
            <svg viewBox="0 0 28 28" width="24" height="24" aria-hidden="true">
              <circle cx="14" cy="14" r="11" fill="#ff7b6b" stroke="#2a2838" stroke-width="2.5" />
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
        <p class="mode-tip">直接按键盘 <kbd>Y</kbd>（对）或 <kbd>N</kbd>（错）最快哦！</p>
      {:else if cardsTask.mode === 'en'}
        <div class="en-slots" aria-label="当前输入">
          {#each [...currentCard.answer] as ch, idx (idx)}
            <span
              class="slot"
              class:filled={idx < draft.length}
              class:cur={idx === draft.length}
              class:space={ch === ' '}
            >
              {draft[idx] ?? (showHint && idx === 0 ? ch : '')}
            </span>
          {/each}
        </div>
        <div class="en-bar">
          <span class="typed-echo" aria-live="polite">{draft || '直接打字母拼出来…'}</span>
          <div class="action-row">
            <button
              type="button"
              class="cap btn small"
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
        <div class="zh-area">
          <div class="zh-preview" aria-live="polite">
            {#each Array.from( { length: Math.max([...draft].length, [...currentCard.answer].length) } ) as _, i (i)}
              <span class="zh-cell" class:filled={i < [...draft].length}>
                {[...draft][i] ?? (showHint && i === 0 ? [...currentCard.answer][0] : '')}
              </span>
            {/each}
          </div>
          <form
            class="zh-form"
            onsubmit={(e) => {
              e.preventDefault();
              if (draft.trim()) commitAttempt(draft.trim());
            }}
          >
            <input
              class="cap zh-input"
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
                handleImeTake('isComposing' in e ? e.isComposing === true : imeField.composing)}
              onkeydown={(e) => {
                if (e.key === 'Backspace' && !imeField.composing && !imeBox?.value) {
                  draft = [...draft].slice(0, -1).join('');
                }
              }}
            />
            <div class="action-row">
              <button type="submit" class="cap btn small primary">提交</button>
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
        <div class="hint-pill">💡 {currentCard.hint}</div>
      {/if}
    </div>

    <div class="feedback-bar" role="status" aria-live="polite">
      {#if feedback}
        <div class="fb" class:ok={feedbackKind === 'ok'} class:bad={feedbackKind === 'bad'}>
          {feedback}
        </div>
      {/if}
      {#if lastExplain}
        <div class="explain">🔎 科普小记：{lastExplain}</div>
      {/if}
    </div>
  {:else}
    <p role="status">全部卡片答完啦，正在结算…</p>
  {/if}
</div>

<style>
  .cards-wrap {
    background: linear-gradient(180deg, #fff5dc 0%, #fffdf8 100%);
    width: min(680px, 100%);
    padding: 18px 20px 20px;
    display: grid;
    gap: 12px;
    text-align: center;
  }
  .top-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .pack-pill {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-family: var(--f-head);
    font-weight: 400;
    font-size: 22px;
  }
  .stats {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }
  .chip {
    background: var(--card);
    border: 2px solid var(--ink);
    border-radius: 999px;
    padding: 3px 10px;
    font-size: 14px;
    font-weight: 700;
  }
  .chip.score {
    background: #fff1b8;
  }
  .chip.combo {
    background: #ffd6cc;
  }
  .switch-btn {
    font-size: 14px;
    padding: 5px 12px;
  }
  .timer-row {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .timer-track {
    flex: 1;
    height: 12px;
    border-radius: 999px;
    background: #efe4ce;
    border: 2px solid var(--ink);
    overflow: hidden;
  }
  .timer-fill {
    height: 100%;
    background: var(--middle);
    transition: width 0.2s linear;
  }
  .timer-fill.low {
    background: var(--pinky);
  }
  .timer-num {
    font-family: var(--f-num);
    font-weight: 700;
    min-width: 56px;
    text-align: right;
  }
  .dots {
    display: flex;
    justify-content: center;
    gap: 6px;
    flex-wrap: wrap;
  }
  .dot {
    width: 12px;
    height: 12px;
    border-radius: 50%;
    border: 2px solid var(--ink);
    background: #f2e8d5;
  }
  .dot.cur {
    background: var(--ring);
    transform: scale(1.2);
  }
  .dot.ok {
    background: var(--middle);
  }
  .dot.bad {
    background: var(--pinky);
  }
  .dot.skip {
    background: #c8c4d4;
  }
  .flashcard {
    background: var(--card);
    padding: 20px 18px;
    display: grid;
    gap: 14px;
    justify-items: center;
  }
  .flashcard.shake {
    animation: card-shake 0.28s ease;
  }
  @keyframes card-shake {
    25% {
      transform: translateX(-6px);
    }
    75% {
      transform: translateX(6px);
    }
  }
  .card-sub {
    font-size: 15px;
    color: var(--ink-soft);
    background: #f5efe0;
    padding: 3px 12px;
    border-radius: 999px;
    font-weight: 700;
  }
  .card-prompt {
    font-family: var(--f-head);
    font-weight: 400;
    font-size: clamp(22px, 4.5vw, 32px);
    line-height: 1.35;
    color: var(--ink);
    text-wrap: balance;
  }
  .tf-actions {
    display: flex;
    gap: 14px;
    flex-wrap: wrap;
    justify-content: center;
  }
  .tf-btn {
    min-width: 140px;
    justify-content: center;
    font-size: 20px;
  }
  .tf-btn.yes {
    background: #d8f5e3;
  }
  .tf-btn.no {
    background: #ffe1dc;
  }
  .tf-btn kbd,
  .mode-tip kbd {
    background: var(--card);
    border: 2px solid var(--ink);
    border-radius: 6px;
    padding: 1px 6px;
    font-family: var(--f-num);
    font-size: 14px;
  }
  .mode-tip {
    font-size: 14px;
    color: var(--ink-soft);
  }
  .en-slots {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 6px;
    max-width: 100%;
  }
  .slot {
    min-width: 34px;
    height: 44px;
    padding: 0 6px;
    border: 3px solid var(--ink);
    border-radius: 10px;
    background: #f8f2e4;
    font: 700 26px/38px var(--f-type);
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }
  .slot.cur {
    background: #fff3bf;
    border-color: var(--index);
  }
  .slot.filled {
    background: #d8f5e3;
  }
  .slot.space {
    border-style: dashed;
    min-width: 24px;
  }
  .en-bar {
    display: grid;
    gap: 10px;
    width: 100%;
    justify-items: center;
  }
  .typed-echo {
    font-family: var(--f-type);
    font-size: 18px;
    color: var(--ink-soft);
    min-height: 1.4em;
  }
  .zh-area {
    width: 100%;
    display: grid;
    gap: 12px;
    justify-items: center;
  }
  .zh-preview {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 8px;
  }
  .zh-cell {
    width: 44px;
    height: 44px;
    border: 3px solid var(--ink);
    border-radius: 10px;
    background: #f8f2e4;
    font-size: 24px;
    font-weight: 700;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }
  .zh-cell.filled {
    background: #d8f5e3;
  }
  .zh-form {
    width: 100%;
    display: grid;
    gap: 10px;
    justify-items: center;
  }
  .zh-input {
    width: min(360px, 100%);
    padding: 10px 14px;
    font-size: 20px;
    text-align: center;
    background: #fff;
  }
  .action-row {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    justify-content: center;
  }
  .hint-pill {
    background: #fff3bf;
    border: 2px solid var(--ink);
    border-radius: 12px;
    padding: 4px 12px;
    font-size: 15px;
    font-weight: 700;
  }
  .feedback-bar {
    min-height: 44px;
    display: grid;
    gap: 4px;
    justify-items: center;
  }
  .fb {
    font-weight: 700;
    font-size: 16px;
    color: var(--ink-soft);
  }
  .fb.ok {
    color: var(--good);
  }
  .fb.bad {
    color: var(--bad);
  }
  .explain {
    font-size: 14px;
    color: var(--ink);
    background: #e7f5ff;
    border: 2px solid var(--ink);
    border-radius: 12px;
    padding: 4px 12px;
  }
  .picker {
    display: grid;
    gap: 10px;
    text-align: left;
  }
  .picker-tip {
    font-weight: 700;
    color: var(--ink-soft);
  }
  .pack-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(175px, 1fr));
    gap: 10px;
  }
  .pack-tile {
    display: grid;
    gap: 4px;
    text-align: left;
    padding: 12px;
    background: var(--card);
  }
  .pack-tile.active {
    background: #d8f5e3;
  }
  .pack-tile.custom {
    background: #f3ecff;
  }
  .pack-tile:disabled {
    opacity: 0.6;
  }
  .p-ico {
    font-size: 24px;
  }
  .still,
  .still * {
    animation: none !important;
    transition: none !important;
  }
  @media (prefers-reduced-motion: reduce) {
    .flashcard.shake,
    .timer-fill {
      animation: none;
      transition: none;
    }
  }
  @media (max-width: 520px) {
    .cards-wrap {
      padding: 14px 12px;
    }
    .slot {
      min-width: 28px;
      height: 38px;
      font-size: 20px;
    }
    .zh-cell {
      width: 36px;
      height: 36px;
      font-size: 20px;
    }
  }
</style>
