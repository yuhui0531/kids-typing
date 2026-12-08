<!-- 海风校对员：同屏对照来信原话与待发单据，键盘改对唯一差异并即时反馈情境变化。 -->
<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { prefersReducedMotion } from 'svelte/motion';
  import { beep } from '../../audio/sound';
  import type { ProofreadItem, ProofreadLayer } from '../../content/packs/proofread';
  import { ImeField, preventTextTransfer } from '../../input/ime-field';
  import { app } from '../../ui/state.svelte';
  import type { ActivityViewProps, Json } from '../types';
  import {
    appendProofreadAction,
    classifyProofreadAttempt,
    describeLayerAvailability,
    evaluateProofreadEvidence,
    PROOFREAD_MS,
    type ProofreadAction,
    type ProofreadEntry,
    type ProofreadPayload,
    type ProofreadTask,
  } from './logic';

  let {
    task,
    elapsedMs,
    startedAt,
    time,
    paused,
    checkpoint,
    update,
    finish,
    restart,
    compose,
    readingMode = 'visual',
    recordExposure,
    getExposure,
    onMeaningfulAction,
  }: ActivityViewProps = $props();

  const LAYERS: readonly { id: ProofreadLayer; label: string }[] = [
    { id: 'quantity', label: '数量校对' },
    { id: 'label', label: '字母编号' },
    { id: 'semantic', label: '中文词义' },
  ];

  const proofTask = $derived(task as ProofreadTask);
  const items = $derived(proofTask.items);
  const rawPayload = $derived.by<ProofreadPayload>(() => {
    const cp = checkpoint as Partial<ProofreadPayload> | null;
    if (cp && Array.isArray(cp.entries)) {
      return { entries: cp.entries as ProofreadEntry[] };
    }
    return { entries: [] };
  });

  const evaluation = $derived(
    evaluateProofreadEvidence(
      proofTask,
      rawPayload,
      Math.min(Math.max(elapsedMs, rawLastAt()), PROOFREAD_MS),
    ),
  );

  function rawLastAt(): number {
    let max = 0;
    for (const entry of rawPayload.entries) {
      for (const act of entry.actions ?? []) {
        if (typeof act.at === 'number' && act.at > max) max = act.at;
      }
    }
    return max;
  }

  function firstUnfixedIndex(): number {
    const idx = evaluation?.items.findIndex((o) => !o.fixed) ?? 0;
    return idx < 0 ? Math.max(0, items.length - 1) : idx;
  }

  let activeIndex = $state(firstUnfixedIndex());
  let selectedFieldId = $state<string | null>(null);
  let draftValue = $state('');
  let wrongFieldId = $state<string | null>(null);
  let feedback = $state('');
  let feedbackKind = $state<'ok' | 'bad' | 'info'>('info');
  let shake = $state(false);
  let lockedNotice = $state('');
  let composing = $state(false);

  let editInput = $state<HTMLInputElement>();
  let nextBtn = $state<HTMLButtonElement>();
  let fieldButtons = $state<Record<string, HTMLButtonElement | null>>({});
  const imeField = new ImeField();

  const currentItem = $derived(items[activeIndex]);
  const currentEntry = $derived(
    currentItem
      ? (rawPayload.entries[activeIndex] ?? {
          itemId: currentItem.id,
          actions: [],
          hintUsed: false,
        })
      : undefined,
  );
  const currentOutcome = $derived(evaluation?.items[activeIndex]);
  const currentFixed = $derived(currentOutcome?.fixed ?? false);
  const currentHintUsed = $derived(currentEntry?.hintUsed === true);
  const foundDiff = $derived(
    !!currentItem &&
      (currentOutcome?.foundField || selectedFieldId === currentItem.diffFieldId) &&
      !currentFixed,
  );
  const reducedMotion = $derived(
    app.profile?.settings.animations === false || prefersReducedMotion.current,
  );

  const layerInfos = $derived(
    LAYERS.map((l) => ({
      ...l,
      availability: describeLayerAvailability(l.id, app.activityContext),
    })),
  );

  // 恢复存档或切换题面时，若当前题已定位差异字段，自动展开输入框。
  $effect(() => {
    const item = currentItem;
    const outcome = currentOutcome;
    if (!item || !outcome) return;
    if (outcome.fixed) {
      selectedFieldId = item.diffFieldId;
      draftValue = item.expectedValue;
    } else if (outcome.foundField && selectedFieldId !== item.diffFieldId) {
      selectedFieldId = item.diffFieldId;
    }
  });

  // 暂停或切题时复位组合态，防止卡在 compose(true)。
  $effect(() => {
    if (paused && composing) {
      composing = false;
      imeField.composing = false;
      compose(false);
    }
  });

  // 超时由活动外壳统一触发时也兜底结算。
  $effect(() => {
    if (!paused && elapsedMs >= PROOFREAD_MS) {
      finish(rawPayload as unknown as Json);
    }
  });

  onMount(() => {
    return () => {
      if (composing) compose(false);
    };
  });

  function triggerShake() {
    if (reducedMotion) return;
    shake = false;
    requestAnimationFrame(() => {
      shake = true;
    });
  }

  function nextActionTime(): number {
    return Math.min(PROOFREAD_MS, Math.max(Math.floor(time()), rawLastAt()));
  }

  function buildNextPayload(
    idx: number,
    patch: { action?: ProofreadAction; hintUsed?: boolean },
  ): ProofreadPayload {
    const entries: ProofreadEntry[] = items.slice(0, idx + 1).map((item, i) => {
      const existing = rawPayload.entries[i];
      if (i !== idx) {
        return existing ?? { itemId: item.id, actions: [], hintUsed: false };
      }
      const prevActions = existing?.actions ?? [];
      return {
        itemId: item.id,
        actions: patch.action
          ? appendProofreadAction(prevActions, patch.action, item.diffFieldId)
          : prevActions,
        hintUsed: patch.hintUsed ?? existing?.hintUsed ?? false,
      };
    });
    return { entries, itemIds: items.map((item) => item.id) };
  }

  async function pickField(fieldId: string) {
    if (paused || !currentItem || currentFixed) return;
    onMeaningfulAction?.();
    const at = nextActionTime();
    const res = classifyProofreadAttempt(currentItem, fieldId);

    if (res.kind === 'wrong-field') {
      wrongFieldId = fieldId;
      selectedFieldId = fieldId;
      feedback = res.message;
      feedbackKind = 'bad';
      beep('bad');
      triggerShake();
      update(
        buildNextPayload(activeIndex, { action: { at, fieldId, kind: 'pick' } }) as unknown as Json,
        false,
      );
      return;
    }

    const alreadySelected = selectedFieldId === fieldId;
    wrongFieldId = null;
    selectedFieldId = fieldId;
    draftValue = '';
    imeField.clear(editInput);
    feedback =
      currentItem.requiresIme && readingMode !== 'visual'
        ? '找对地方啦！用中文输入法打出正确的词，选好汉字后再按确认。'
        : res.message;
    feedbackKind = 'info';
    beep('ok');
    if (!alreadySelected) {
      update(
        buildNextPayload(activeIndex, { action: { at, fieldId, kind: 'pick' } }) as unknown as Json,
        false,
      );
    }

    await tick();
    editInput?.focus({ preventScroll: true });
    editInput?.scrollIntoView?.({ block: 'nearest' });
  }

  async function submitEdit() {
    if (paused || !currentItem || currentFixed || composing || imeField.composing) return;
    if (selectedFieldId !== currentItem.diffFieldId) return;

    onMeaningfulAction?.();
    const at = nextActionTime();
    const value = draftValue;
    const res = classifyProofreadAttempt(currentItem, currentItem.diffFieldId, value);
    const nextPayload = buildNextPayload(activeIndex, {
      action: { at, fieldId: currentItem.diffFieldId, kind: 'submit', value },
    });

    if (res.kind === 'fixed') {
      feedback = res.message;
      feedbackKind = 'ok';
      draftValue = currentItem.expectedValue;
      imeField.clear(editInput);
      beep('pop');

      const prior = getExposure?.(currentItem.id);
      void recordExposure?.(currentItem.id, {
        concept: `proofread:${currentItem.layer}`,
        firstSeenAt: prior?.firstSeenAt ?? startedAt,
        ...(currentHintUsed && { hintExposed: true }),
        guidedDone: true,
      });

      update(nextPayload as unknown as Json, true);
      await tick();
      nextBtn?.focus({ preventScroll: true });
      return;
    }

    feedback = res.message;
    feedbackKind = 'bad';
    beep('bad');
    triggerShake();
    update(nextPayload as unknown as Json, false);
    await tick();
    editInput?.focus({ preventScroll: true });
  }

  function useHint() {
    if (paused || !currentItem || currentFixed) return;
    onMeaningfulAction?.();
    const prior = getExposure?.(currentItem.id);
    void recordExposure?.(currentItem.id, {
      concept: `proofread:${currentItem.layer}`,
      firstSeenAt: prior?.firstSeenAt ?? startedAt,
      hintExposed: true,
    });
    update(buildNextPayload(activeIndex, { hintUsed: true }) as unknown as Json, true);
    feedback = currentItem.hintText;
    feedbackKind = 'info';
    beep('ok');
  }

  async function advanceRound() {
    if (paused || !currentFixed) return;
    if (activeIndex < items.length - 1) {
      activeIndex++;
      selectedFieldId = null;
      wrongFieldId = null;
      draftValue = '';
      feedback = '';
      feedbackKind = 'info';
      imeField.clear(editInput);
      await tick();
      const firstField = items[activeIndex]?.fields[0];
      if (firstField) fieldButtons[firstField.id]?.focus({ preventScroll: true });
      return;
    }
    finish(rawPayload as unknown as Json);
  }

  function handleLayerClick(layer: ProofreadLayer, unlocked: boolean, unlockHint: string) {
    if (paused) return;
    if (!unlocked) {
      lockedNotice = unlockHint;
      beep('bad');
      return;
    }
    lockedNotice = '';
    if (proofTask.activeLayer === layer) return;
    void restart({ layer });
  }

  function onFieldButtonKeydown(e: KeyboardEvent, idx: number, item: ProofreadItem) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
      e.preventDefault();
      const next = item.fields[(idx + 1) % item.fields.length]!;
      fieldButtons[next.id]?.focus();
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const prev = item.fields[(idx - 1 + item.fields.length) % item.fields.length]!;
      fieldButtons[prev.id]?.focus();
    }
  }

  function visualCountFor(item: ProofreadItem, fixed: boolean): number {
    if (item.visualCounts) return fixed ? item.visualCounts[1] : item.visualCounts[0];
    return 1;
  }

  function currentSignText(item: ProofreadItem, fixed: boolean): string {
    return fixed ? item.expectedValue : item.wrongValue;
  }
</script>

{#snippet sceneSvg(item: ProofreadItem, fixed: boolean)}
  {@const kind = item.visualKind}
  <svg
    class="pf-scene-svg"
    viewBox="0 0 260 180"
    role="img"
    aria-label={fixed ? `${item.title}：已按原话改对` : `${item.title}：单据有误待校对`}
    fill="none"
    stroke="#2a2838"
    stroke-width="3"
    stroke-linecap="round"
    stroke-linejoin="round"
  >
    <!-- 天空与海面背景 -->
    <rect
      x="4"
      y="4"
      width="252"
      height="172"
      rx="18"
      fill="var(--act-tint, #d8f0e4)"
      stroke-width="3"
    />
    <path d="M4 134q32-9 64 0t64 0t64 0t60 0v42H4Z" fill="var(--sea, #bfe6f2)" stroke="none" />
    <path d="M16 144q20-6 40 0m48 4q20-6 40 0m54-5q18-5 36 0" stroke="#fff" stroke-width="2.5" />

    {#if kind === 'pear-crate' || kind === 'apple-bowl'}
      {@const n = visualCountFor(item, fixed)}
      {@const isPear = kind === 'pear-crate'}
      <rect x="34" y="88" width="192" height="58" rx="10" fill="var(--paper-2, #ffebc9)" />
      <path d="M34 114h192" stroke-width="2.5" opacity="0.45" />
      {#each Array.from({ length: n }, (_, i) => i) as i (i)}
        {@const col = i % 5}
        {@const row = Math.floor(i / 5)}
        {@const cx = 56 + col * 36}
        {@const cy = 78 - row * 28}
        {#if isPear}
          <path
            d={`M${cx} ${cy - 14}c5 0 8 5 8 10 0 5 4 7 4 12 0 7-5 12-12 12s-12-5-12-12c0-5 4-7 4-12 0-5 3-10 8-10Z`}
            fill="#d9e76c"
          />
          <path d={`M${cx} ${cy - 14}q2-6 6-7`} stroke="#2fae6b" stroke-width="2.5" />
        {:else}
          <circle {cx} cy={cy + 2} r="13" fill="#ff6b6b" />
          <path d={`M${cx} ${cy - 11}q3-6 7-7`} stroke="#2fae6b" stroke-width="2.5" />
        {/if}
      {/each}
    {:else if kind === 'harbor-boats'}
      {@const n = visualCountFor(item, fixed)}
      <path d="M18 126h224" stroke="#7c5b3e" stroke-width="6" />
      {#each Array.from({ length: n }, (_, i) => i) as i (i)}
        {@const x = 22 + (i % 4) * 56 + (i >= 4 ? 26 : 0)}
        {@const y = i >= 4 ? 104 : 138}
        <path d={`M${x} ${y}h38l-6 12H${x + 6}Z`} fill="#fff" />
        <path d={`M${x + 19} ${y}v-22l14 14h-14`} fill={fixed ? 'var(--good)' : 'var(--ring)'} />
      {/each}
    {:else if kind === 'lantern-rack'}
      {@const n = visualCountFor(item, fixed)}
      <path d="M24 52h212M38 52v96M222 52v96" stroke="#6c5238" stroke-width="5" />
      {#each Array.from({ length: n }, (_, i) => i) as i (i)}
        {@const x = 50 + i * 32}
        <path d={`M${x} 52v14`} />
        <rect
          x={x - 10}
          y="66"
          width="20"
          height="28"
          rx="6"
          fill={fixed ? '#ffd43b' : '#fffdf8'}
        />
        <path d={`M${x - 12} 66h24`} />
      {/each}
    {:else if kind === 'shell-tray'}
      {@const n = visualCountFor(item, fixed)}
      <rect x="26" y="72" width="208" height="74" rx="16" fill="var(--card)" />
      {#each Array.from({ length: n }, (_, i) => i) as i (i)}
        {@const cx = 54 + (i % 4) * 48 + (i >= 4 ? 18 : 0)}
        {@const cy = i >= 4 ? 124 : 94}
        <path
          d={`M${cx} ${cy - 12}c8 0 13 6 12 14-1 6-6 9-12 9s-11-3-12-9c-1-8 4-14 12-14Z`}
          fill={fixed ? '#ffdcd2' : '#ffe7c4'}
        />
        <path d={`M${cx} ${cy - 10}v18`} stroke-width="2" />
      {/each}
    {:else if kind === 'fish-basket'}
      {@const n = visualCountFor(item, fixed)}
      <path d="M38 96h184l-16 48H54Z" fill="#e6be8a" />
      {#each Array.from({ length: n }, (_, i) => i) as i (i)}
        {@const cx = 56 + (i % 4) * 44 + (i >= 4 ? 18 : 0)}
        {@const cy = i >= 4 ? 70 : 94}
        <ellipse {cx} {cy} rx="15" ry="9" fill="#74c0fc" />
        <path d={`M${cx + 14} ${cy}l8-6v12Z`} fill="#3a9bef" />
        <circle cx={cx - 7} cy={cy - 2} r="2" fill="#2a2838" stroke="none" />
      {/each}
    {:else if kind === 'salt-sacks'}
      {@const n = visualCountFor(item, fixed)}
      <rect x="26" y="132" width="208" height="14" rx="4" fill="#d9a86c" />
      {#each Array.from({ length: n }, (_, i) => i) as i (i)}
        {@const col = i % 4}
        {@const row = Math.floor(i / 4)}
        {@const x = 40 + col * 46}
        {@const y = 96 - row * 34}
        <rect {x} {y} width="38" height="34" rx="10" fill="#fffdf8" />
        <path d={`M${x + 12} ${y}l7-7 7 7`} fill="#fffdf8" />
      {/each}
    {:else if kind === 'starfish-shore'}
      {@const n = visualCountFor(item, fixed)}
      <path d="M4 114q65-12 130 0t122 0v62H4Z" fill="var(--paper-2)" stroke="none" />
      {#each Array.from({ length: n }, (_, i) => i) as i (i)}
        {@const cx = 36 + (i % 5) * 46}
        {@const cy = i >= 5 ? 142 : 98}
        <path
          d={`M${cx} ${cy - 12}l4 8 8 1-6 6 2 8-8-4-8 4 2-8-6-6 8-1Z`}
          fill="#ff922b"
          stroke-width="2.2"
        />
      {/each}
    {:else if kind === 'label-flag'}
      <path d="M84 28v118" stroke-width="5" />
      <path d="M62 146h44" stroke-width="5" />
      <path
        d={fixed ? 'M86 34h96l-18 24 18 24H86Z' : 'M86 58h80l-12 20 12 20H86Z'}
        fill={fixed ? '#ffbe2e' : '#e5e7eb'}
      />
      <text
        x="128"
        y={fixed ? 65 : 85}
        text-anchor="middle"
        font-size="20"
        font-weight="800"
        fill="#2a2838"
        stroke="none"
      >
        {currentSignText(item, fixed)}
      </text>
    {:else if kind === 'label-glass'}
      <rect x="44" y="124" width="172" height="16" rx="6" fill="var(--paper-2)" />
      {#if fixed}
        <path d="M98 48h64l-8 76h-48Z" fill="#c9eef3" />
        <path d="M101 76h58" stroke="#3a9bef" />
      {:else}
        <path d="M118 42h24v22l22 60H96l22-60Z" fill="#e5e0ff" />
      {/if}
      <rect x="74" y="138" width="112" height="28" rx="8" fill="#fff" />
      <text
        x="130"
        y="158"
        text-anchor="middle"
        font-size="18"
        font-weight="800"
        fill="#2a2838"
        stroke="none"
      >
        {currentSignText(item, fixed)}
      </text>
    {:else if kind === 'label-hall' || kind === 'label-dock'}
      <rect x="52" y="42" width="156" height="94" rx="14" fill="var(--card)" />
      <path d="M90 136V88h80v48" fill={fixed ? '#d6f1d9' : '#ffe6a8'} />
      <rect x="72" y="24" width="116" height="34" rx="10" fill={fixed ? '#3fbf84' : '#ffbe2e'} />
      <text
        x="130"
        y="47"
        text-anchor="middle"
        font-size="18"
        font-weight="800"
        fill="#2a2838"
        stroke="none"
      >
        {currentSignText(item, fixed)}
      </text>
    {:else if kind === 'label-fish' || kind === 'label-pear'}
      <rect x="48" y="68" width="164" height="72" rx="12" fill="var(--paper-2)" />
      {#if kind === 'label-fish'}
        {#if fixed}
          <ellipse cx="130" cy="70" rx="34" ry="18" fill="#74c0fc" />
          <path d="M164 70l18-12v24Z" fill="#3a9bef" />
          <circle cx="110" cy="66" r="3" fill="#2a2838" stroke="none" />
        {:else}
          <ellipse cx="130" cy="72" rx="42" ry="12" fill="#fff" />
          <ellipse cx="130" cy="72" rx="24" ry="6" fill="#d8e3ed" stroke-width="2" />
        {/if}
      {:else if fixed}
        <path
          d="M130 34c8 0 13 8 13 15 0 8 7 12 7 20 0 12-9 20-20 20s-20-8-20-20c0-8 7-12 7-20 0-7 5-15 13-15Z"
          fill="#d9e76c"
        />
        <path d="M130 34q4-9 10-10" stroke="#2fae6b" />
      {:else}
        <circle cx="114" cy="48" r="9" fill="#c98e5b" />
        <circle cx="146" cy="48" r="9" fill="#c98e5b" />
        <circle cx="130" cy="64" r="22" fill="#c98e5b" />
        <circle cx="122" cy="61" r="2.5" fill="#2a2838" stroke="none" />
        <circle cx="138" cy="61" r="2.5" fill="#2a2838" stroke="none" />
      {/if}
      <rect x="78" y="102" width="104" height="28" rx="8" fill="#fff" />
      <text
        x="130"
        y="122"
        text-anchor="middle"
        font-size="18"
        font-weight="800"
        fill="#2a2838"
        stroke="none"
      >
        {currentSignText(item, fixed)}
      </text>
    {:else if kind === 'label-ship' || kind === 'sem-ship-arrival'}
      <!-- 码头墩子 -->
      <rect x="18" y="106" width="58" height="34" rx="6" fill="#d9a86c" />
      {#if kind === 'label-ship' && !fixed}
        <!-- 误作 shop 店铺棚 -->
        <rect x="128" y="64" width="90" height="62" rx="8" fill="#fff" />
        <path d="M122 64h102l-8-18h-86Z" fill="#ff7b6b" />
      {:else}
        {@const shipX = kind === 'sem-ship-arrival' ? (fixed ? 142 : 76) : 112}
        <path d={`M${shipX} 110h80l-12 22H${shipX + 12}Z`} fill="#fff" />
        <rect x={shipX + 18} y="82" width="38" height="28" rx="4" fill="#ffbe2e" />
        <path d={`M${shipX + 36} 62v20`} />
        {#if kind === 'sem-ship-arrival' && fixed}
          <path d="M84 122h48" stroke-dasharray="5 6" stroke="var(--act-deep)" />
        {/if}
      {/if}
      <rect x="82" y="138" width="96" height="28" rx="8" fill="#fff" />
      <text
        x="130"
        y="158"
        text-anchor="middle"
        font-size="15"
        font-weight="800"
        fill="#2a2838"
        stroke="none"
      >
        {currentSignText(item, fixed)}
      </text>
    {:else if kind === 'label-port' || kind === 'sem-compass-dock'}
      <circle cx="130" cy="80" r="46" fill="#fffdf8" />
      <circle cx="130" cy="80" r="36" fill="var(--paper-2)" stroke-width="2" />
      {#if kind === 'sem-compass-dock'}
        <path
          d={fixed ? 'M102 80h56m-14-14 14 14-14 14' : 'M158 80h-56m14-14-14 14 14 14'}
          stroke={fixed ? 'var(--good)' : 'var(--bad)'}
          stroke-width="5"
        />
      {:else}
        <path d="M130 48l10 32-10 32-10-32Z" fill={fixed ? 'var(--good)' : '#ffbe2e'} />
      {/if}
      <rect x="76" y="136" width="108" height="28" rx="8" fill="#fff" />
      <text
        x="130"
        y="156"
        text-anchor="middle"
        font-size="16"
        font-weight="800"
        fill="#2a2838"
        stroke="none"
      >
        {currentSignText(item, fixed)}
      </text>
    {:else if kind === 'label-sand'}
      <path d="M4 106q65-16 130 0t122 0v70H4Z" fill={fixed ? '#ffe39f' : '#b7d69c'} />
      <circle cx="88" cy="122" r="2" fill="#2a2838" stroke="none" />
      <circle cx="164" cy="118" r="2.5" fill="#2a2838" stroke="none" />
      <rect x="78" y="136" width="104" height="28" rx="8" fill="#fff" />
      <text
        x="130"
        y="156"
        text-anchor="middle"
        font-size="18"
        font-weight="800"
        fill="#2a2838"
        stroke="none"
      >
        {currentSignText(item, fixed)}
      </text>
    {:else if kind === 'sem-harbor-sail'}
      <path d="M16 74v60h56" stroke="#8a7968" stroke-width="6" />
      {@const bx = fixed ? 36 : 148}
      <path d={`M${bx} 112h60l-8 16H${bx + 8}Z`} fill="#fff" />
      <path d={`M${bx + 30} 112V74l24 26h-24`} fill={fixed ? 'var(--good)' : '#ff7b6b'} />
      {#if !fixed}
        <path d="M130 128q15-12 30 0t30 0t30 0" stroke="#3a9bef" stroke-width="3.5" />
      {/if}
      <rect x="72" y="138" width="116" height="28" rx="8" fill="#fff" />
      <text
        x="130"
        y="158"
        text-anchor="middle"
        font-size="15"
        font-weight="800"
        fill="#2a2838"
        stroke="none"
      >
        {currentSignText(item, fixed)}
      </text>
    {:else if kind === 'sem-fruit-taste'}
      <circle cx="130" cy="78" r="38" fill={fixed ? '#ffa94d' : '#a9e34b'} />
      <path d="M130 40q6-12 16-12" stroke="#2fae6b" stroke-width="4" />
      {#if fixed}
        <circle cx="116" cy="74" r="3.5" fill="#2a2838" stroke="none" />
        <circle cx="144" cy="74" r="3.5" fill="#2a2838" stroke="none" />
        <path d="M118 88q12 12 24 0" />
        <path d="M68 46l4 8 8 2-6 5 1 8-7-4-7 4 1-8-6-5 8-2Z" fill="#ffd43b" stroke-width="2" />
      {:else}
        <path d="M112 72l8 4-8 4M148 72l-8 4 8 4M116 92q7-6 14 0t14 0" />
      {/if}
      <rect x="76" y="136" width="108" height="28" rx="8" fill="#fff" />
      <text
        x="130"
        y="156"
        text-anchor="middle"
        font-size="15"
        font-weight="800"
        fill="#2a2838"
        stroke="none"
      >
        {currentSignText(item, fixed)}
      </text>
    {:else if kind === 'sem-lighthouse'}
      <rect x="4" y="4" width="252" height="130" rx="18" fill="#1e314f" stroke-width="3" />
      {#if fixed}
        <polygon points="130,52 242,20 242,84" fill="#ffe066" opacity="0.45" stroke="none" />
        <polygon points="130,52 18,20 18,84" fill="#ffe066" opacity="0.45" stroke="none" />
      {/if}
      <path d="M110 134l8-68h24l8 68Z" fill="#fff" />
      <path d="M115 96h30M113 114h34" stroke="#ee5a4f" stroke-width="6" />
      <rect x="114" y="44" width="32" height="22" rx="4" fill={fixed ? '#ffd43b' : '#4a5c73'} />
      <path d="M110 44l20-16 20 16Z" fill="#ff7b6b" />
      <rect x="72" y="138" width="116" height="28" rx="8" fill="#fff" />
      <text
        x="130"
        y="158"
        text-anchor="middle"
        font-size="15"
        font-weight="800"
        fill="#2a2838"
        stroke="none"
      >
        {currentSignText(item, fixed)}
      </text>
    {:else if kind === 'sem-umbrella'}
      {#if fixed}
        <circle cx="130" cy="68" r="28" fill="#ffd43b" />
        <path
          d="M130 24v10m0 68v10m-44-44h10m68 0h10m-72-32 7 7m46 46 7 7m0-60-7 7m-46 46-7 7"
          stroke="#f59f00"
        />
      {:else}
        <path d="M84 74a46 42 0 0 1 92 0Z" fill="#3a9bef" />
        <path d="M130 74v44a8 8 0 0 1-16 0" />
        <path d="M90 36l-4 12m44-16-4 12m44-8-4 12" stroke="#3a9bef" />
      {/if}
      <rect x="72" y="138" width="116" height="28" rx="8" fill="#fff" />
      <text
        x="130"
        y="158"
        text-anchor="middle"
        font-size="15"
        font-weight="800"
        fill="#2a2838"
        stroke="none"
      >
        {currentSignText(item, fixed)}
      </text>
    {:else if kind === 'sem-shop-door'}
      <rect x="64" y="34" width="132" height="100" rx="10" fill="#fffdf8" />
      {#if fixed}
        <rect x="98" y="54" width="64" height="80" fill="#ffe89e" />
        <path d="M98 54l26 12v68H98Z" fill="#d98a4a" />
      {:else}
        <rect x="98" y="54" width="64" height="80" fill="#adb5bd" />
        <rect x="118" y="88" width="24" height="20" rx="4" fill="#ffd43b" />
        <path d="M123 88v-6a7 7 0 0 1 14 0v6" />
      {/if}
      <rect x="72" y="138" width="116" height="28" rx="8" fill="#fff" />
      <text
        x="130"
        y="158"
        text-anchor="middle"
        font-size="15"
        font-weight="800"
        fill="#2a2838"
        stroke="none"
      >
        {currentSignText(item, fixed)}
      </text>
    {:else}
      <!-- sem-wind-sail -->
      <path d="M74 114h104l-14 22H88Z" fill="#fff" />
      <path d="M126 114V44" stroke-width="4" />
      {#if fixed}
        <path d="M126 48q42 26 32 60H126Z" fill="#ffbe2e" />
        <path d="M40 62h38q10 0 10-8m-44 26h44q10 0 10 8" stroke="#3a9bef" />
      {:else}
        <path d="M126 48q-30 24-22 60h22Z" fill="#d8e3ed" />
        <path d="M214 62h-36q-10 0-10-8m40 26h-40q-10 0-10 8" stroke="#ee4b55" />
      {/if}
      <rect x="72" y="138" width="116" height="28" rx="8" fill="#fff" />
      <text
        x="130"
        y="158"
        text-anchor="middle"
        font-size="15"
        font-weight="800"
        fill="#2a2838"
        stroke="none"
      >
        {currentSignText(item, fixed)}
      </text>
    {/if}
  </svg>
{/snippet}

<div class="pf-wrap cap" class:still={reducedMotion}>
  <header class="pf-hud">
    <div class="pf-brand">
      <span class="pf-emblem" aria-hidden="true">
        <svg
          viewBox="0 0 36 36"
          width="28"
          height="28"
          fill="none"
          stroke="#2a2838"
          stroke-width="2.6"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <rect x="6" y="6" width="20" height="24" rx="4" fill="#fff" />
          <path d="M11 4h10v4H11Z" fill="var(--act-deep, #289672)" />
          <path d="M10 14h10M10 20h6" />
          <circle cx="23" cy="23" r="6" fill="var(--ring, #ffbe2e)" />
          <path d="m27.5 27.5 4.5 4.5" stroke-width="3" />
        </svg>
      </span>
      <div class="pf-title-col">
        <strong class="pf-title">海风校对台</strong>
        {#if currentItem}
          <span class="pf-sub">{currentItem.title}</span>
        {/if}
      </div>
    </div>

    <div class="pf-chips" aria-label="校对进度">
      <div class="pf-stamps" role="list" aria-label="单据进度">
        {#each items as item, idx (item.id)}
          {@const itemDone = evaluation?.items[idx]?.fixed ?? false}
          <span
            role="listitem"
            class="pf-stamp"
            class:done={itemDone}
            class:current={idx === activeIndex && !itemDone}
          >
            {itemDone ? '✓' : idx + 1}
          </span>
        {/each}
      </div>
      <span class="pf-chip pf-chip-good">
        已改对 <b class="pf-num">{evaluation?.fixedCount ?? 0}/{items.length}</b>
      </span>
    </div>
  </header>

  <!-- 层次切换胶囊（未解锁清晰提示缺哪一课或哪几个键，不卡死） -->
  <div class="pf-layers" role="group" aria-label="切换校对层次">
    {#each layerInfos as info (info.id)}
      {@const active = proofTask.activeLayer === info.id}
      {@const unlocked = info.availability.unlocked}
      <button
        type="button"
        class="cap btn small pf-layer-pill"
        class:active
        class:locked={!unlocked}
        aria-pressed={active}
        onclick={() => handleLayerClick(info.id, unlocked, info.availability.unlockHint)}
      >
        {#if !unlocked}
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
            <rect
              x="3"
              y="7"
              width="10"
              height="7"
              rx="2"
              fill="#fff"
              stroke="#2a2838"
              stroke-width="2"
            />
            <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" fill="none" stroke="#2a2838" stroke-width="2" />
          </svg>
        {/if}
        <span>{info.label}</span>
      </button>
    {/each}
  </div>

  {#if lockedNotice || proofTask.fallbackNotice}
    <p class="pf-notice" role="status">{lockedNotice || proofTask.fallbackNotice}</p>
  {/if}

  {#if currentItem}
    <p class="pf-instruction">
      {#if currentFixed}
        核对完成！看看右边单据带来的变化，准备好就继续下一份。
      {:else if foundDiff}
        {currentItem.requiresIme
          ? '用中文输入法打出正确词句并上屏，再按确认。'
          : '对照上方/左侧原话，用键盘打出正确内容后按回车确认。'}
      {:else if readingMode === 'visual'}
        找出右边写错的那一栏，点一下再改对。
      {:else}
        对照左边来信原话，点出待发单据里唯一写错的那一栏，用键盘改对它。
      {/if}
    </p>

    <div class="pf-workspace">
      <!-- 左侧 / 主对照区：原始消息与待发送单据逐行齐平（<= 720px 改为就近上下对照） -->
      <section
        class="pf-board cap"
        class:shake
        onanimationend={() => (shake = false)}
        aria-label="原话与单据对照区"
      >
        <div class="pf-quote">
          <span class="pf-speaker">{currentItem.speaker}</span>
          <p>{currentItem.sourceText}</p>
        </div>

        <div class="pf-col-heads" aria-hidden="true">
          <span>原始消息</span>
          <span>{currentItem.docTitle}</span>
        </div>

        <div class="pf-rows">
          {#each currentItem.fields as field, idx (field.id)}
            {@const isThisEditing = foundDiff && field.isDiff}
            {@const isThisFixed = currentFixed && field.isDiff}
            {@const isThisWrong = wrongFieldId === field.id && !field.isDiff}
            <div
              class="pf-row"
              class:pf-row-active={isThisEditing}
              class:pf-row-fixed={isThisFixed}
            >
              <!-- 原始消息对应字段 -->
              <div class="pf-source-cell">
                <span class="pf-field-label">{field.label}</span>
                <strong class="pf-source-val">{field.sourceValue}</strong>
              </div>

              <!-- 待发送单据对应字段 -->
              <div class="pf-doc-cell">
                {#if isThisFixed}
                  <div class="pf-fixed-box">
                    <span class="pf-mob-label">{field.label}</span>
                    <strong class="pf-fixed-val">{field.expectedValue}</strong>
                    <span class="pf-done-pill">
                      <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
                        <path
                          d="M3 8.5l3.2 3.2 6.8-7"
                          fill="none"
                          stroke="#fff"
                          stroke-width="2.5"
                          stroke-linecap="round"
                          stroke-linejoin="round"
                        />
                      </svg>
                      已改对
                    </span>
                  </div>
                {:else if isThisEditing}
                  <div class="pf-edit-box">
                    <div class="pf-edit-meta">
                      <span class="pf-mob-label">{field.label}</span>
                      <span class="pf-wrong-strike">原写：{field.docValue}</span>
                    </div>
                    <div class="pf-edit-controls">
                      <input
                        bind:this={editInput}
                        class="pf-input"
                        type="text"
                        inputmode={currentItem.layer === 'quantity' ? 'numeric' : 'text'}
                        aria-label={`修改${field.label}`}
                        placeholder={currentItem.requiresIme
                          ? '中文输入法选字上屏…'
                          : '输入正确内容'}
                        value={draftValue}
                        maxlength={40}
                        autocomplete="off"
                        autocapitalize="off"
                        spellcheck="false"
                        onpaste={preventTextTransfer}
                        ondrop={preventTextTransfer}
                        oncompositionstart={() => {
                          imeField.composing = true;
                          composing = true;
                          compose(true);
                        }}
                        oncompositionend={(e) => {
                          draftValue = e.currentTarget.value;
                          imeField.composing = false;
                          queueMicrotask(() => {
                            composing = false;
                            compose(false);
                          });
                        }}
                        oninput={(e) => {
                          draftValue = e.currentTarget.value;
                          if (draftValue.length > 0) onMeaningfulAction?.();
                        }}
                        onkeydown={(e) => {
                          if (e.key === 'Process' || e.keyCode === 229) return;
                          if (
                            e.key === 'Escape' &&
                            (e.isComposing || composing || imeField.composing)
                          ) {
                            e.stopPropagation();
                            return;
                          }
                          if (e.key === 'Enter') {
                            if (e.isComposing || composing || imeField.composing) {
                              return;
                            }
                            e.preventDefault();
                            void submitEdit();
                          }
                        }}
                      />
                      <button
                        type="button"
                        class="cap btn small primary pf-confirm-btn"
                        onclick={() => void submitEdit()}
                      >
                        确认修改
                      </button>
                    </div>
                  </div>
                {:else}
                  <button
                    type="button"
                    class="cap pf-pick-btn"
                    class:wrong={isThisWrong}
                    bind:this={fieldButtons[field.id]}
                    onclick={() => void pickField(field.id)}
                    onkeydown={(e) => onFieldButtonKeydown(e, idx, currentItem)}
                    disabled={currentFixed}
                  >
                    <span class="pf-pick-main">
                      <span class="pf-mob-label">{field.label}</span>
                      <strong class="pf-doc-val">{field.docValue}</strong>
                    </span>
                    <span class="pf-pick-cue">
                      {isThisWrong ? '和原话一致' : '改这里'}
                    </span>
                  </button>
                {/if}
              </div>
            </div>
          {/each}
        </div>

        {#if currentHintUsed && !currentFixed}
          <div class="pf-hint-banner" role="note">
            <strong>小提示：</strong>{currentItem.hintText}
            {#if currentItem.pinyin}
              <span class="pf-pinyin-pill">拼音：{currentItem.pinyin}</span>
            {/if}
          </div>
        {/if}

        {#if feedback}
          <div
            class="pf-callout"
            class:ok={feedbackKind === 'ok'}
            class:bad={feedbackKind === 'bad'}
            role="status"
            aria-live="polite"
          >
            {feedback}
          </div>
        {/if}

        <div class="pf-board-foot">
          {#if currentFixed}
            <button
              bind:this={nextBtn}
              type="button"
              class="cap btn primary pf-next-btn"
              onclick={() => void advanceRound()}
            >
              {activeIndex < items.length - 1 ? '下一份单据' : '完成校对'}
              <kbd class="pf-kbd">Enter</kbd>
            </button>
          {:else}
            <button type="button" class="cap btn small pf-hint-btn" onclick={useHint}>
              {currentHintUsed ? '提示已打开' : '看看提示'}
            </button>
          {/if}
        </div>
      </section>

      <!-- 右侧：实时反映更改后因果变化的情境插画 -->
      <aside class="pf-scene-card cap" class:fixed={currentFixed} aria-label="单据结果画面">
        <div class="pf-scene-head">
          <span class="pf-scene-badge" class:fixed={currentFixed}>
            {currentFixed ? '已按原话生效' : '改前效果'}
          </span>
          {#if currentItem.visualCounts}
            <span class="pf-count-diff pf-num">
              {currentFixed
                ? `${currentItem.visualCounts[0]} → ${currentItem.visualCounts[1]}`
                : `${currentItem.visualCounts[0]}（待改）`}
            </span>
          {/if}
        </div>
        {@render sceneSvg(currentItem, currentFixed)}
        <p class="pf-scene-caption">
          {currentFixed
            ? currentItem.explainSuccess
            : `目前单据写着「${currentItem.wrongValue}」，改对后画面会立刻变过来。`}
        </p>
      </aside>
    </div>
  {/if}
</div>

<style>
  .pf-wrap {
    width: min(860px, 100%);
    background: linear-gradient(
      180deg,
      color-mix(in srgb, var(--act-tint, #d8f0e4) 55%, #fff) 0%,
      var(--card) 100%
    );
    border-radius: 26px;
    padding: 16px 18px 20px;
    display: grid;
    gap: 12px;
    text-align: left;
  }
  .pf-hud {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }
  .pf-brand {
    display: inline-flex;
    align-items: center;
    gap: 10px;
  }
  .pf-emblem {
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    border: 2.5px solid var(--ink);
    border-radius: 14px;
    background: var(--act-tint, #d8f0e4);
    box-shadow: 0 3px 0 var(--ink);
    flex: none;
  }
  .pf-title-col {
    display: grid;
    gap: 1px;
  }
  .pf-title {
    font: 400 clamp(20px, 2.8vw, 25px) / 1.15 var(--f-head);
  }
  .pf-sub {
    font-size: 13px;
    font-weight: 700;
    color: var(--ink-soft);
  }
  .pf-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .pf-chip {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 4px 12px;
    background: var(--card);
    border: 2.5px solid var(--ink);
    border-radius: 999px;
    box-shadow: 0 3px 0 var(--ink);
    font-size: 14px;
    font-weight: 700;
  }
  .pf-chip-good {
    background: color-mix(in srgb, var(--good) 18%, #fff);
  }
  .pf-num {
    font-family: var(--f-num);
    font-weight: 800;
    font-size: 16px;
  }
  .pf-layers {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .pf-layer-pill {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 40px;
    padding: 6px 14px;
    background: var(--card);
    font-size: 14px;
    font-weight: 700;
  }
  .pf-layer-pill.active {
    background: var(--ring);
    color: var(--ink);
  }
  .pf-layer-pill.locked {
    background: var(--paper-2);
    color: var(--ink-soft);
  }
  .pf-notice {
    padding: 9px 13px;
    border: 2px solid var(--ink);
    border-radius: 14px;
    background: color-mix(in srgb, var(--ring) 24%, #fff);
    font-size: 14px;
    font-weight: 700;
  }
  .pf-instruction {
    font-size: 15px;
    font-weight: 700;
    color: var(--ink);
  }

  .pf-workspace {
    display: grid;
    grid-template-columns: minmax(0, 1.35fr) minmax(240px, 0.78fr);
    gap: 14px;
    align-items: start;
  }

  .pf-stamps {
    display: inline-flex;
    align-items: center;
    gap: 5px;
  }
  .pf-stamp {
    width: 28px;
    height: 28px;
    border-radius: 50%;
    border: 2px solid var(--ink);
    background: var(--card);
    color: var(--ink-soft);
    display: grid;
    place-items: center;
    font: 800 13px/1 var(--f-num);
  }
  .pf-stamp.current {
    background: var(--ring);
    color: var(--ink);
    box-shadow: 0 2px 0 var(--ink);
  }
  .pf-stamp.done {
    background: var(--good);
    color: #fff;
  }
  .pf-board {
    min-width: 0;
    background: linear-gradient(
      180deg,
      color-mix(in srgb, var(--act-tint, #d8f0e4) 24%, #fff) 0,
      var(--card) 74px
    );
    border-radius: 22px;
    padding: 16px;
    display: grid;
    gap: 12px;
  }
  .pf-board.shake {
    animation: pf-shake 0.28s ease;
  }
  @keyframes pf-shake {
    25% {
      transform: translateX(-6px);
    }
    75% {
      transform: translateX(6px);
    }
  }
  .pf-quote {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    padding: 10px 12px;
    border-radius: 14px;
    border: 2px solid var(--ink);
    background: var(--paper-2);
  }
  .pf-speaker {
    padding: 2px 10px;
    border-radius: 999px;
    border: 2px solid var(--ink);
    background: var(--card);
    font-size: 13px;
    font-weight: 800;
    flex: none;
  }
  .pf-quote p {
    font-size: 16px;
    font-weight: 700;
    line-height: 1.45;
  }

  .pf-col-heads {
    display: grid;
    grid-template-columns: minmax(0, 0.85fr) minmax(0, 1.25fr);
    gap: 10px;
    padding: 0 4px;
    font-size: 13px;
    font-weight: 800;
    color: var(--ink-soft);
  }
  .pf-rows {
    display: grid;
    gap: 10px;
    min-width: 0;
  }
  .pf-row {
    display: grid;
    grid-template-columns: minmax(0, 0.85fr) minmax(0, 1.25fr);
    gap: 10px;
    align-items: stretch;
    min-width: 0;
    padding: 6px;
    border-radius: 16px;
    background: var(--paper);
    border: 2px solid color-mix(in srgb, var(--ink) 16%, transparent);
  }
  .pf-row-active {
    border-color: var(--act-deep, #289672);
    background: color-mix(in srgb, var(--act-tint, #d8f0e4) 48%, #fff);
  }
  .pf-row-fixed {
    border-color: var(--good);
    background: color-mix(in srgb, var(--good) 12%, #fff);
  }

  .pf-source-cell {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 8px 10px;
    border-radius: 12px;
    background: var(--card);
    border: 2px solid color-mix(in srgb, var(--ink) 22%, transparent);
    min-width: 0;
  }
  .pf-field-label,
  .pf-mob-label {
    font-size: 13px;
    font-weight: 800;
    color: var(--ink-soft);
    flex: none;
  }
  .pf-mob-label {
    display: none;
  }
  .pf-source-val {
    font-family: var(--f-type);
    font-size: 20px;
    font-weight: 700;
    color: var(--ink);
    word-break: break-word;
  }

  .pf-doc-cell {
    display: grid;
    min-width: 0;
  }
  .pf-pick-btn {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    width: 100%;
    min-height: 48px;
    padding: 8px 12px;
    border-radius: 12px;
    background: var(--card);
    text-align: left;
    box-shadow: 0 4px 0 var(--ink);
    transition:
      transform 0.12s ease,
      box-shadow 0.12s ease;
  }
  .pf-pick-btn:hover:not(:disabled) {
    transform: translateY(-1px);
    box-shadow: 0 5px 0 var(--ink);
    background: color-mix(in srgb, var(--act-tint, #d8f0e4) 28%, #fff);
  }
  .pf-pick-btn.wrong {
    background: color-mix(in srgb, var(--bad) 14%, #fff);
    border-color: var(--bad);
  }
  .pf-pick-main {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }
  .pf-doc-val {
    font-family: var(--f-type);
    font-size: 20px;
    font-weight: 700;
    word-break: break-word;
  }
  .pf-pick-cue {
    font-size: 12px;
    font-weight: 800;
    color: var(--ink-soft);
    padding: 2px 8px;
    border-radius: 999px;
    background: var(--paper-2);
    flex: none;
  }
  .pf-pick-btn.wrong .pf-pick-cue {
    background: color-mix(in srgb, var(--bad) 18%, #fff);
    color: var(--ink);
  }

  .pf-edit-box {
    display: grid;
    gap: 6px;
    min-width: 0;
    padding: 6px 8px;
    border-radius: 12px;
    background: var(--card);
    border: 2.5px solid var(--act-deep, #289672);
  }
  .pf-edit-meta {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    min-width: 0;
  }
  .pf-wrong-strike {
    font-size: 12px;
    font-weight: 700;
    color: var(--bad);
    text-decoration: line-through;
  }
  .pf-edit-controls {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    align-items: center;
    min-width: 0;
  }
  .pf-input {
    flex: 1 1 120px;
    width: 100%;
    min-width: 0;
    min-height: 42px;
    padding: 6px 10px;
    border: 2.5px solid var(--ink);
    border-radius: 10px;
    background: #fff;
    color: var(--ink);
    font: 700 20px/1.2 var(--f-type);
    user-select: text;
  }
  .pf-input:focus-visible {
    outline: 3px solid color-mix(in srgb, var(--act-deep, #289672) 45%, transparent);
    border-color: var(--act-deep, #289672);
  }
  .pf-confirm-btn {
    min-height: 42px;
    padding: 6px 12px;
    white-space: nowrap;
    flex: none;
  }

  .pf-fixed-box {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 8px 12px;
    border-radius: 12px;
    background: color-mix(in srgb, var(--good) 20%, #fff);
    border: 2.5px solid var(--good);
  }
  .pf-fixed-val {
    font-family: var(--f-type);
    font-size: 20px;
    font-weight: 800;
    color: var(--ink);
  }
  .pf-done-pill {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 3px 9px;
    border-radius: 999px;
    background: var(--good);
    color: #fff;
    font-size: 12px;
    font-weight: 800;
    flex: none;
  }

  .pf-board-foot {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
  }
  .pf-hint-btn,
  .pf-next-btn {
    min-height: 42px;
  }
  .pf-kbd {
    display: inline-grid;
    place-items: center;
    padding: 1px 6px;
    border: 2px solid currentColor;
    border-radius: 6px;
    font: 800 12px var(--f-type);
  }

  /* 右侧情境变化插画 */
  .pf-scene-card {
    min-width: 0;
    background: var(--card);
    border-radius: 22px;
    padding: 12px;
    display: grid;
    gap: 10px;
  }
  .pf-scene-card.fixed {
    border-color: var(--good);
    box-shadow:
      0 6px 0 var(--good),
      0 0 0 4px color-mix(in srgb, var(--good) 16%, transparent);
  }
  .pf-scene-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
  }
  .pf-scene-badge {
    padding: 3px 10px;
    border-radius: 999px;
    border: 2px solid var(--ink);
    background: var(--paper-2);
    font-size: 12px;
    font-weight: 800;
  }
  .pf-scene-badge.fixed {
    background: var(--good);
    color: #fff;
  }
  .pf-count-diff {
    font-size: 14px;
    color: var(--ink);
  }
  .pf-scene-svg {
    width: 100%;
    height: auto;
    display: block;
  }
  .pf-scene-caption {
    font-size: 13px;
    font-weight: 700;
    line-height: 1.45;
    color: var(--ink-soft);
  }

  .pf-hint-banner {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    padding: 10px 14px;
    border-radius: 14px;
    border: 2px solid var(--ink);
    background: color-mix(in srgb, var(--ring) 22%, #fff);
    font-size: 14px;
    font-weight: 700;
  }
  .pf-pinyin-pill {
    padding: 2px 10px;
    border-radius: 999px;
    border: 2px solid var(--ink);
    background: var(--card);
    font-family: var(--f-type);
    font-size: 14px;
  }

  .pf-callout {
    padding: 10px 14px;
    border-radius: 14px;
    border: 2.5px solid var(--ink);
    background: var(--card);
    font-size: 15px;
    font-weight: 700;
  }
  .pf-callout.ok {
    background: color-mix(in srgb, var(--good) 20%, #fff);
  }
  .pf-callout.bad {
    background: color-mix(in srgb, var(--bad) 14%, #fff);
  }

  :global(.still) .pf-board.shake {
    animation: none;
  }

  @media (prefers-reduced-motion: reduce) {
    .pf-board.shake {
      animation: none;
    }
  }

  /* 窄屏 <= 720px：改为就近上下对照，软键盘弹出时原话与正在改的字段同时可见 */
  @media (max-width: 720px) {
    .pf-wrap {
      padding: 12px 12px 16px;
      gap: 10px;
    }
    .pf-workspace {
      grid-template-columns: minmax(0, 1fr);
    }
    .pf-col-heads {
      display: none;
    }
    .pf-row {
      grid-template-columns: minmax(0, 1fr);
      gap: 6px;
    }
    .pf-mob-label {
      display: inline;
    }
    .pf-source-cell {
      justify-content: flex-start;
      padding: 6px 10px;
      background: var(--paper-2);
    }
    .pf-source-cell::before {
      content: '原话 ·';
      font-size: 12px;
      font-weight: 800;
      color: var(--ink-soft);
    }
    .pf-edit-controls {
      flex-wrap: wrap;
    }
    .pf-confirm-btn {
      width: 100%;
    }
  }
</style>
