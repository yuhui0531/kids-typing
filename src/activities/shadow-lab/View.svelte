<!-- 影子实验船：预测 → 自由移动观察 → 换物体调目标影子。 -->
<script lang="ts">
  import { onMount } from 'svelte';
  import { prefersReducedMotion } from 'svelte/motion';
  import { beep } from '../../audio/sound';
  import { attachKeyboard, type KeyInput } from '../../input/keyboard';
  import { app } from '../../ui/state.svelte';
  import type { ActivityViewProps, Json } from '../types';
  import {
    MAX_PHASE_STEPS,
    MAX_POS,
    MIN_POS,
    MIN_STEP_GAP_MS,
    SILHOUETTE_LABELS,
    createEmptyShadowDraft,
    expectedPredictChoice,
    replayShadowChallenge,
    replayShadowExplore,
    shadowHeightAt,
    stepShadowPos,
    type PredictChoice,
    type ShadowDraftPayload,
    type ShadowKey,
    type ShadowSilhouette,
    type ShadowStep,
    type ShadowTask,
  } from './logic';

  let {
    task,
    elapsedMs,
    time,
    paused,
    checkpoint,
    update,
    finish,
    readingMode,
    recordExposure,
    getExposure,
    onMeaningfulAction,
  }: ActivityViewProps = $props();

  const shadowTask = $derived(task as ShadowTask);
  const reducedMotion = $derived(
    app.profile?.settings.animations === false || prefersReducedMotion.current,
  );
  const isVisualMode = $derived(
    (readingMode ?? app.profile?.settings.readingMode ?? 'short') === 'visual',
  );

  function parseDraft(raw: Json, t: ShadowTask): ShadowDraftPayload {
    const empty = createEmptyShadowDraft(t);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return empty;
    const obj = raw as Record<string, unknown>;
    const p = obj.predict as Record<string, unknown> | undefined;
    const e = obj.explore as Record<string, unknown> | undefined;
    const c = obj.challenge as Record<string, unknown> | undefined;

    const firstChoice =
      p?.firstChoice === 'bigger' || p?.firstChoice === 'smaller' ? p.firstChoice : null;
    const resolved = typeof p?.resolved === 'boolean' ? p.resolved : false;
    const exploreSteps = Array.isArray(e?.steps) ? (e.steps as ShadowStep[]) : [];
    const challengeSteps = Array.isArray(c?.steps) ? (c.steps as ShadowStep[]) : [];
    const hintUsed = typeof c?.hintUsed === 'boolean' ? c.hintUsed : false;
    const confirmedAt = typeof c?.confirmedAt === 'number' ? c.confirmedAt : null;
    const wrongKeyCount = typeof c?.wrongKeyCount === 'number' ? c.wrongKeyCount : 0;

    return {
      predict: {
        question: t.predictQuestion,
        firstChoice,
        resolved,
      },
      explore: {
        startPos: t.exploreStartPos,
        steps: exploreSteps,
      },
      challenge: {
        variantId: t.challengeVariant.variantId,
        startPos: t.challengeVariant.startPos,
        targetPos: t.challengeVariant.targetPos,
        steps: challengeSteps,
        hintUsed,
        confirmedAt,
        wrongKeyCount,
      },
    };
  }

  const draft = $derived(parseDraft(checkpoint, shadowTask));
  const replayLimit = $derived(Math.max(elapsedMs, 180_000));
  const exploreState = $derived(
    replayShadowExplore(draft.explore.startPos, draft.explore.steps, replayLimit) ?? {
      finalPos: shadowTask.exploreStartPos,
      minPos: shadowTask.exploreStartPos,
      maxPos: shadowTask.exploreStartPos,
      movedNearer: false,
      movedFarther: false,
      sawBigger: false,
      sawSmaller: false,
      observedBothDirections: false,
      boundaryHits: { lamp: 0, screen: 0 },
      stepCount: 0,
    },
  );
  const challengeState = $derived(
    replayShadowChallenge(shadowTask.challengeVariant, draft.challenge, replayLimit) ?? {
      variantId: shadowTask.challengeVariant.variantId,
      silhouette: shadowTask.challengeVariant.silhouette,
      startPos: shadowTask.challengeVariant.startPos,
      targetPos: shadowTask.challengeVariant.targetPos,
      finalPos: shadowTask.challengeVariant.startPos,
      matched: false,
      hintUsed: draft.challenge.hintUsed,
      confirmedAt: draft.challenge.confirmedAt,
      wrongKeyCount: draft.challenge.wrongKeyCount ?? 0,
      boundaryHits: { lamp: 0, screen: 0 },
      stepCount: 0,
    },
  );

  // svelte-ignore state_referenced_locally
  const initialDraft = parseDraft(checkpoint, shadowTask);
  let activeStep = $state<'predict' | 'explore' | 'challenge'>(
    initialDraft.challenge.steps.length > 0 ||
      initialDraft.challenge.hintUsed ||
      initialDraft.challenge.confirmedAt !== null
      ? 'challenge'
      : initialDraft.explore.steps.length > 0
        ? 'explore'
        : 'predict',
  );
  let hintOpen = $state(initialDraft.challenge.hintUsed);
  let message = $state('');
  let messageTone = $state<'info' | 'good' | 'warn'>('info');
  let shaking = $state(false);
  let shakeTimer: ReturnType<typeof setTimeout> | undefined;
  let exposureRecordedFor = '';

  function triggerShake() {
    if (reducedMotion) return;
    shaking = false;
    clearTimeout(shakeTimer);
    requestAnimationFrame(() => {
      shaking = true;
      shakeTimer = setTimeout(() => {
        shaking = false;
      }, 240);
    });
  }

  const currentSilhouette = $derived<ShadowSilhouette>(
    activeStep === 'challenge'
      ? shadowTask.challengeVariant.silhouette
      : shadowTask.guidedSilhouette,
  );
  const currentPos = $derived(
    activeStep === 'predict'
      ? shadowTask.exploreStartPos
      : activeStep === 'explore'
        ? exploreState.finalPos
        : challengeState.finalPos,
  );
  const currentShadowH = $derived(shadowHeightAt(currentPos));
  const targetShadowH = $derived(shadowHeightAt(shadowTask.challengeVariant.targetPos));
  const predictExpected = $derived(expectedPredictChoice(shadowTask.predictQuestion));
  const predictCorrect = $derived(draft.predict.firstChoice === predictExpected);
  const exploreReadyNext = $derived(exploreState.observedBothDirections && draft.predict.resolved);
  const challengeMatched = $derived(activeStep === 'challenge' && challengeState.matched);

  // 几何坐标：灯在左 (x=96)，轨道 pos ∈ [2, 8] -> [218, 608]，屏在右 (x=748)。
  const LAMP_CX = 96;
  const STAGE_CY = 136;
  const TRACK_LEFT = 218;
  const TRACK_STEP = 65;
  const SCREEN_X = 748;
  const puppetX = $derived(TRACK_LEFT + (currentPos - MIN_POS) * TRACK_STEP);
  const shadowSvgH = $derived(currentShadowH * 1.54);
  const targetSvgH = $derived(targetShadowH * 1.54);
  const shadowScale = $derived(shadowSvgH / 52);
  const targetScale = $derived(targetSvgH / 52);
  const rayTopY = $derived(STAGE_CY - shadowSvgH / 2);
  const rayBotY = $derived(STAGE_CY + shadowSvgH / 2);

  function saveDraft(next: ShadowDraftPayload, safePoint = false) {
    update(next as unknown as Json, safePoint);
  }

  function recordVariantSeen(hintExposed = false) {
    const vid = shadowTask.challengeVariant.variantId;
    if (!recordExposure) return;
    if (!hintExposed && exposureRecordedFor === vid) return;
    exposureRecordedFor = vid;
    const existing = getExposure?.(vid);
    void recordExposure(vid, {
      concept: 'shadow-size',
      firstSeenAt: existing?.firstSeenAt ?? Date.now(),
      ...(hintExposed ? { hintExposed: true } : {}),
    });
  }

  function choosePrediction(choice: PredictChoice) {
    if (paused || activeStep !== 'predict' || draft.predict.firstChoice !== null) return;
    const right = choice === predictExpected;
    const next: ShadowDraftPayload = {
      ...draft,
      predict: {
        question: shadowTask.predictQuestion,
        firstChoice: choice,
        resolved: right,
      },
    };
    saveDraft(next, true);
    onMeaningfulAction?.();
    beep(right ? 'ok' : 'pop');
    message = right
      ? isVisualMode
        ? '猜对了！去动一动看看。'
        : '猜对方向了！接下来按 F 和 J 移动纸偶，亲眼看看变化。'
      : isVisualMode
        ? '先动一动看看结果吧！'
        : '我们先用实验试试看！纸偶靠灯越近，挡住的光越宽，先动一动验证一下。';
    messageTone = right ? 'good' : 'info';
  }

  function enterExplore() {
    if (paused || activeStep !== 'predict' || !draft.predict.firstChoice) return;
    activeStep = 'explore';
    message = isVisualMode
      ? '按 F 移近灯，按 J 移远灯。'
      : '按 F 把纸偶移近灯，按 J 把纸偶移远灯，往两边都试试。';
    messageTone = 'info';
    beep('pop');
  }

  function enterChallenge() {
    if (paused || activeStep !== 'explore' || !exploreReadyNext) return;
    activeStep = 'challenge';
    recordVariantSeen(false);
    message = isVisualMode
      ? `换成${SILHOUETTE_LABELS[shadowTask.challengeVariant.silhouette]}，对齐虚线框！`
      : `换成了${SILHOUETTE_LABELS[shadowTask.challengeVariant.silhouette]}！用 F 或 J 把影子调到虚线框大小。`;
    messageTone = 'info';
    beep('pop');
  }

  function movePuppet(key: ShadowKey) {
    if (paused || (activeStep !== 'explore' && activeStep !== 'challenge')) return;
    const at = Math.floor(time());
    if (activeStep === 'explore') {
      const steps = draft.explore.steps;
      if (
        steps.length >= MAX_PHASE_STEPS ||
        at - (steps.at(-1)?.[0] ?? -MIN_STEP_GAP_MS) < MIN_STEP_GAP_MS
      ) {
        return;
      }
      const stepRes = stepShadowPos(exploreState.finalPos, key);
      const nextSteps: ShadowStep[] = [...steps, [at, key]];
      const nextExplore = replayShadowExplore(
        draft.explore.startPos,
        nextSteps,
        Math.max(at, replayLimit),
      );
      const directionMatched =
        (shadowTask.predictQuestion === 'nearer' && !!nextExplore?.sawBigger) ||
        (shadowTask.predictQuestion === 'farther' && !!nextExplore?.sawSmaller);
      const nextResolved =
        draft.predict.resolved || directionMatched || !!nextExplore?.observedBothDirections;

      const next: ShadowDraftPayload = {
        ...draft,
        predict: { ...draft.predict, resolved: nextResolved },
        explore: { ...draft.explore, steps: nextSteps },
      };
      saveDraft(next, true);
      onMeaningfulAction?.();

      if (stepRes.hitBoundary === 'lamp') {
        triggerShake();
        beep('bad');
        message = '已经贴近灯旁边了，不能穿过灯哦。试试按 J 移远灯！';
        messageTone = 'warn';
      } else if (stepRes.hitBoundary === 'screen') {
        triggerShake();
        beep('bad');
        message = '已经靠到屏幕前面了，不能穿过屏幕哦。试试按 F 移近灯！';
        messageTone = 'warn';
      } else {
        beep('ok');
        const newH = shadowHeightAt(stepRes.pos);
        if (!draft.predict.resolved && nextResolved) {
          message =
            shadowTask.predictQuestion === 'nearer'
              ? `看到了吗？移近灯后影子变大到 ${newH} 了！`
              : `看到了吗？移远灯后影子变小到 ${newH} 了！`;
          messageTone = 'good';
        } else if (nextExplore?.observedBothDirections) {
          message = '两边都观察到啦！点击下一步，换个物体挑战看看。';
          messageTone = 'good';
        } else {
          message =
            key === 'f'
              ? `移近了灯，影子变大（${newH}）。${nextExplore?.sawSmaller ? '' : '再按 J 移远试试！'}`
              : `移远了灯，影子变小（${newH}）。${nextExplore?.sawBigger ? '' : '再按 F 移近试试！'}`;
          messageTone = 'info';
        }
      }
      return;
    }

    // 挑战阶段
    const steps = draft.challenge.steps;
    if (
      steps.length >= MAX_PHASE_STEPS ||
      at - (steps.at(-1)?.[0] ?? -MIN_STEP_GAP_MS) < MIN_STEP_GAP_MS
    ) {
      return;
    }
    const stepRes = stepShadowPos(challengeState.finalPos, key);
    const nextSteps: ShadowStep[] = [...steps, [at, key]];
    const next: ShadowDraftPayload = {
      ...draft,
      challenge: {
        ...draft.challenge,
        steps: nextSteps,
      },
    };
    saveDraft(next, true);
    onMeaningfulAction?.();

    if (stepRes.hitBoundary === 'lamp') {
      triggerShake();
      beep('bad');
      message = hintOpen
        ? '已经到灯边了，不能穿过灯。试试按 J 往屏幕方向移。'
        : '已经到灯边了，不能穿过灯。';
      messageTone = 'warn';
    } else if (stepRes.hitBoundary === 'screen') {
      triggerShake();
      beep('bad');
      message = hintOpen
        ? '已经到屏幕边了，不能穿过屏幕。试试按 F 往灯方向移。'
        : '已经到屏幕边了，不能穿过屏幕。';
      messageTone = 'warn';
    } else if (stepRes.pos === shadowTask.challengeVariant.targetPos) {
      beep('pop');
      message = isVisualMode
        ? '刚好重合！点确认完成。'
        : '影子和虚线框刚好一样大啦！按 Enter 或点确认完成。';
      messageTone = 'good';
    } else {
      beep('ok');
      if (hintOpen) {
        const h = shadowHeightAt(stepRes.pos);
        message =
          h > targetShadowH
            ? `现在影子 (${h}) 比虚线框大一点，按 J 移远试试。`
            : `现在影子 (${h}) 比虚线框小一点，按 F 移近试试。`;
      } else {
        message = isVisualMode
          ? '再看看影子有没有和虚线框一样大。'
          : '已移动纸偶，观察当前影子与虚线框的大小对比。';
      }
      messageTone = 'info';
    }
  }

  function showChallengeHint() {
    if (paused || activeStep !== 'challenge') return;
    hintOpen = true;
    if (!draft.challenge.hintUsed) {
      const next: ShadowDraftPayload = {
        ...draft,
        challenge: {
          ...draft.challenge,
          hintUsed: true,
        },
      };
      saveDraft(next, true);
      onMeaningfulAction?.();
    }
    recordVariantSeen(true);
    beep('pop');
  }

  function retryChallenge() {
    if (paused || activeStep !== 'challenge') return;
    // 保留 hintUsed 与曝光证据，不靠局内重洗抹掉提示记录。
    const next: ShadowDraftPayload = {
      ...draft,
      challenge: {
        ...draft.challenge,
        steps: [],
        confirmedAt: null,
      },
    };
    saveDraft(next, true);
    message = '纸偶已回到起点，再调一次看看！';
    messageTone = 'info';
    beep('pop');
  }

  function confirmChallenge() {
    if (paused || activeStep !== 'challenge') return;
    if (!challengeState.matched) {
      triggerShake();
      beep('bad');
      message = hintOpen
        ? currentShadowH > targetShadowH
          ? '影子还比虚线框大一点，按 J 移远灯试试！'
          : '影子还比虚线框小一点，按 F 移近灯试试！'
        : '还没重合，再观察一下影子大小。';
      messageTone = 'warn';
      return;
    }
    const at = Math.floor(time());
    const lastStepAt = draft.challenge.steps.at(-1)?.[0] ?? 0;
    const confirmedAt = Math.max(at, lastStepAt);
    const finalPayload: ShadowDraftPayload = {
      ...draft,
      challenge: {
        ...draft.challenge,
        confirmedAt,
      },
    };
    const vid = shadowTask.challengeVariant.variantId;
    if (recordExposure) {
      const existing = getExposure?.(vid);
      void recordExposure(vid, {
        concept: 'shadow-size',
        firstSeenAt: existing?.firstSeenAt ?? Date.now(),
        ...(finalPayload.challenge.hintUsed ? { hintExposed: true } : {}),
        firstPredictionCorrect: predictCorrect,
        guidedDone: true,
      });
    }
    beep('pop');
    finish(finalPayload as unknown as Json);
  }

  function onInput(input: KeyInput) {
    if (paused) return;
    if (input.type === 'ime' || input.type === 'caps') {
      message = '请切回英文小写输入法，再按 F 或 J。';
      messageTone = 'warn';
      return;
    }
    if (input.type !== 'key') return;
    const key = input.key.toLowerCase();

    if (activeStep === 'predict') {
      if (draft.predict.firstChoice === null) {
        if (key === '1') choosePrediction('bigger');
        else if (key === '2') choosePrediction('smaller');
      } else if (input.key === 'Enter' || input.key === ' ') {
        enterExplore();
      }
      return;
    }

    if (activeStep === 'explore') {
      if (key === 'f' || key === 'j') {
        movePuppet(key);
      } else if (input.key === 'Enter' && exploreReadyNext) {
        enterChallenge();
      } else if (/^[a-z0-9]$/.test(key)) {
        triggerShake();
        beep('bad');
        message = '现在只用按 F（移近灯）或 J（移远灯）移动纸偶哦。';
        messageTone = 'warn';
      }
      return;
    }

    if (activeStep === 'challenge') {
      if (key === 'f' || key === 'j') {
        movePuppet(key);
      } else if (input.key === 'Enter') {
        confirmChallenge();
      } else if (/^[a-z0-9]$/.test(key)) {
        triggerShake();
        beep('bad');
        const next: ShadowDraftPayload = {
          ...draft,
          challenge: {
            ...draft.challenge,
            wrongKeyCount: (draft.challenge.wrongKeyCount ?? 0) + 1,
          },
        };
        saveDraft(next, false);
        message = '请按 F（移近灯）或 J（移远灯）调节影子大小。';
        messageTone = 'warn';
      }
    }
  }

  onMount(() => {
    if (activeStep === 'challenge') {
      recordVariantSeen(initialDraft.challenge.hintUsed);
    }
    const detach = attachKeyboard(onInput, { capsMatters: true });
    return () => {
      clearTimeout(shakeTimer);
      detach();
    };
  });
</script>

{#snippet silhouettePath(kind: ShadowSilhouette)}
  {#if kind === 'fish'}
    <path d="M-20 0c9-15 27-16 39-5l12-9v28L19 5C7 16-11 15-20 0Z" />
    <circle cx="-9" cy="-3" r="2.6" class="sl-eye" />
  {:else if kind === 'shell'}
    <path d="M0-20c13 0 22 9 22 20 0 10-8 17-22 18-14-1-22-8-22-18 0-11 9-20 22-20Z" />
    <path d="M0 16V-16M0 16-11-11M0 16 11-11" class="sl-rib" />
  {:else}
    <ellipse cx="0" cy="4" rx="17" ry="12" />
    <path d="M-15-5c-7-5-7-13 1-14-2 5 0 9 5 11M15-5c7-5 7-13-1-14 2 5 0 9-5 11" />
    <path d="M-15 8l-9 7M-11 12l-6 8M15 8l9 7M11 12l6 8" />
    <circle cx="-6" cy="-4" r="2.2" class="sl-eye" />
    <circle cx="6" cy="-4" r="2.2" class="sl-eye" />
  {/if}
{/snippet}

<section class="sl-game" aria-label="影子实验船">
  <!-- 顶部三步进度条（无分数/连击/倒计时噪音） -->
  <div class="sl-hud" role="list" aria-label="实验步骤">
    <span
      role="listitem"
      class="sl-step-chip"
      class:sl-step-active={activeStep === 'predict'}
      class:sl-step-done={activeStep !== 'predict' && draft.predict.resolved}
    >
      <span class="sl-step-num">
        {activeStep !== 'predict' && draft.predict.resolved ? '✓' : '1'}
      </span>
      猜一猜
    </span>
    <span class="sl-step-link" aria-hidden="true"></span>
    <span
      role="listitem"
      class="sl-step-chip"
      class:sl-step-active={activeStep === 'explore'}
      class:sl-step-done={activeStep === 'challenge' && exploreState.observedBothDirections}
    >
      <span class="sl-step-num">
        {activeStep === 'challenge' && exploreState.observedBothDirections ? '✓' : '2'}
      </span>
      动一动
    </span>
    <span class="sl-step-link" aria-hidden="true"></span>
    <span
      role="listitem"
      class="sl-step-chip"
      class:sl-step-active={activeStep === 'challenge'}
      class:sl-step-done={challengeMatched}
    >
      <span class="sl-step-num">{challengeMatched ? '✓' : '3'}</span>
      调一调
    </span>
    <span class="sl-step-chip sl-puppet-tag">
      纸偶：{SILHOUETTE_LABELS[currentSilhouette]}
    </span>
  </div>

  <!-- 统一光影实验舞台 -->
  <div class="sl-stage">
    <div class="sl-zone-labels" aria-hidden="true">
      <span class="sl-zone-badge">灯（固定）</span>
      <span class="sl-zone-badge sl-zone-move">
        纸偶在移动 · 第 {currentPos} 格
      </span>
      <span class="sl-zone-badge">屏（固定）</span>
    </div>

    <div class="sl-canvas-wrap" class:sl-shake={shaking}>
      <svg
        class="sl-svg"
        viewBox="0 0 860 270"
        role="img"
        aria-label={`灯在左边，${SILHOUETTE_LABELS[currentSilhouette]}纸偶在第 ${currentPos} 格，右边屏幕上影子高度 ${currentShadowH}${activeStep === 'challenge' ? `，目标虚线影子高度 ${targetShadowH}` : ''}`}
      >
        <!-- 海风船舱背景与木质实验台 -->
        <rect x="0" y="0" width="860" height="270" rx="20" fill="var(--card)" />
        <rect
          x="0"
          y="0"
          width="860"
          height="214"
          fill="color-mix(in srgb, var(--act-tint) 60%, var(--card))"
        />
        <!-- 甲板与标尺轨道 -->
        <rect x="0" y="214" width="860" height="56" fill="var(--paper-2)" />
        <line x1="0" y1="214" x2="860" y2="214" stroke="var(--ink)" stroke-width="3" />

        <!-- 从灯发出的光锥与投影几何线 -->
        <polygon
          points={`${LAMP_CX},${STAGE_CY} ${SCREEN_X},${rayTopY} ${SCREEN_X},${rayBotY}`}
          fill="var(--ring)"
          opacity="0.18"
        />
        <line
          x1={LAMP_CX}
          y1={STAGE_CY}
          x2={SCREEN_X}
          y2={rayTopY}
          stroke="var(--ring)"
          stroke-width="2.5"
          stroke-dasharray="7 6"
        />
        <line
          x1={LAMP_CX}
          y1={STAGE_CY}
          x2={SCREEN_X}
          y2={rayBotY}
          stroke="var(--ring)"
          stroke-width="2.5"
          stroke-dasharray="7 6"
        />

        <!-- 固定底座轨道 (pos 2..8) -->
        <rect
          x={TRACK_LEFT - 26}
          y="204"
          width={TRACK_STEP * 6 + 52}
          height="18"
          rx="9"
          fill="var(--card)"
          stroke="var(--ink)"
          stroke-width="3"
        />
        <!-- 轨道两端防穿越挡块 -->
        <rect
          x={TRACK_LEFT - 34}
          y="188"
          width="12"
          height="32"
          rx="5"
          fill={currentPos === MIN_POS ? 'var(--bad)' : 'var(--ink-soft)'}
          stroke="var(--ink)"
          stroke-width="2.5"
        />
        <rect
          x={TRACK_LEFT + TRACK_STEP * 6 + 22}
          y="188"
          width="12"
          height="32"
          rx="5"
          fill={currentPos === MAX_POS ? 'var(--bad)' : 'var(--ink-soft)'}
          stroke="var(--ink)"
          stroke-width="2.5"
        />
        {#each [2, 3, 4, 5, 6, 7, 8] as tick (tick)}
          {@const tx = TRACK_LEFT + (tick - MIN_POS) * TRACK_STEP}
          <circle
            cx={tx}
            cy="213"
            r={tick === currentPos ? 6 : 4}
            fill={tick === currentPos ? 'var(--act-deep)' : 'var(--ink-soft)'}
          />
          <text
            x={tx}
            y="244"
            text-anchor="middle"
            class="sl-svg-tick"
            fill={tick === currentPos ? 'var(--ink)' : 'var(--ink-soft)'}
          >
            {tick}
          </text>
        {/each}

        <!-- 左侧固定灯 -->
        <g
          transform={`translate(${LAMP_CX}, ${STAGE_CY})`}
          stroke="var(--ink)"
          stroke-width="3"
          stroke-linejoin="round"
          stroke-linecap="round"
        >
          <rect x="-24" y="64" width="48" height="14" rx="6" fill="var(--paper-2)" />
          <path d="M-8 64V30h16v34" fill="var(--sea)" />
          <path d="M-24-22h32l14 22-14 22h-32Z" fill="var(--ring)" />
          <circle cx="14" cy="0" r="10" fill="#fff7d1" />
        </g>

        <!-- 中部可移动纸偶与滑块 -->
        <g
          class="sl-puppet-group"
          transform={`translate(${puppetX}, ${STAGE_CY})`}
          stroke="var(--ink)"
          stroke-width="3"
          stroke-linejoin="round"
          stroke-linecap="round"
        >
          <!-- 滑块底座 -->
          <rect x="-24" y="54" width="48" height="16" rx="8" fill="var(--act-deep)" />
          <line x1="0" y1="22" x2="0" y2="54" stroke="var(--ink)" stroke-width="4" />
          <!-- 纸偶轮廓 -->
          <g fill="var(--paper)" class="sl-puppet-shape">
            {@render silhouettePath(currentSilhouette)}
          </g>
        </g>

        <!-- 操作点旁的 F / J 方向键帽提示（探索与挑战步骤显示） -->
        {#if activeStep !== 'predict'}
          {@const leftHintX = Math.max(152, puppetX - 72)}
          {@const rightHintX = Math.min(672, puppetX + 72)}
          <g transform={`translate(${leftHintX}, 44)`} opacity={currentPos === MIN_POS ? 0.45 : 1}>
            <rect
              x="-34"
              y="-18"
              width="68"
              height="36"
              rx="10"
              fill="var(--card)"
              stroke="var(--ink)"
              stroke-width="2.5"
            />
            <text x="0" y="6" text-anchor="middle" class="sl-svg-kbd">← F</text>
          </g>
          <g transform={`translate(${rightHintX}, 44)`} opacity={currentPos === MAX_POS ? 0.45 : 1}>
            <rect
              x="-34"
              y="-18"
              width="68"
              height="36"
              rx="10"
              fill="var(--card)"
              stroke="var(--ink)"
              stroke-width="2.5"
            />
            <text x="0" y="6" text-anchor="middle" class="sl-svg-kbd">J →</text>
          </g>
        {/if}

        <!-- 右侧固定实验屏幕 -->
        <g stroke="var(--ink)" stroke-width="3" stroke-linejoin="round" stroke-linecap="round">
          <rect x="706" y="28" width="96" height="196" rx="14" fill="var(--card)" />
          <!-- 屏幕木框底座 -->
          <rect x="720" y="224" width="68" height="14" rx="6" fill="var(--paper-2)" />
          <!-- 屏幕高度刻度线 -->
          {#each [26, 52, 80, 100] as mark (mark)}
            {@const mh = mark * 1.54}
            <line
              x1="712"
              y1={STAGE_CY - mh / 2}
              x2="720"
              y2={STAGE_CY - mh / 2}
              stroke="var(--ink-soft)"
              stroke-width="2"
            />
            <line
              x1="712"
              y1={STAGE_CY + mh / 2}
              x2="720"
              y2={STAGE_CY + mh / 2}
              stroke="var(--ink-soft)"
              stroke-width="2"
            />
          {/each}

          <!-- 实时投射的影子 -->
          <g
            class="sl-cast-shadow"
            transform={`translate(${SCREEN_X + 6}, ${STAGE_CY}) scale(${shadowScale})`}
            fill={challengeMatched ? 'var(--good)' : 'var(--ink)'}
            opacity={challengeMatched ? 0.85 : 0.78}
            stroke="none"
          >
            {@render silhouettePath(currentSilhouette)}
          </g>

          <!-- 挑战步骤：目标影子虚线框与高度标尺 -->
          {#if activeStep === 'challenge'}
            <g
              transform={`translate(${SCREEN_X + 6}, ${STAGE_CY}) scale(${targetScale})`}
              fill="none"
              stroke={challengeMatched ? 'var(--good)' : 'var(--act-deep)'}
              stroke-width={3.5 / targetScale}
              stroke-dasharray={`${7 / targetScale} ${5 / targetScale}`}
            >
              {@render silhouettePath(currentSilhouette)}
            </g>
            <!-- 目标上下界标记线 -->
            <line
              x1="792"
              y1={STAGE_CY - targetSvgH / 2}
              x2="808"
              y2={STAGE_CY - targetSvgH / 2}
              stroke={challengeMatched ? 'var(--good)' : 'var(--act-deep)'}
              stroke-width="3"
            />
            <line
              x1="792"
              y1={STAGE_CY + targetSvgH / 2}
              x2="808"
              y2={STAGE_CY + targetSvgH / 2}
              stroke={challengeMatched ? 'var(--good)' : 'var(--act-deep)'}
              stroke-width="3"
            />
            <line
              x1="808"
              y1={STAGE_CY - targetSvgH / 2}
              x2="808"
              y2={STAGE_CY + targetSvgH / 2}
              stroke={challengeMatched ? 'var(--good)' : 'var(--act-deep)'}
              stroke-width="3"
            />
          {/if}
        </g>

        <!-- 屏幕顶部实时高度读数 -->
        <text x="754" y="21" text-anchor="middle" class="sl-svg-readout">
          影子 {currentShadowH}{activeStep === 'challenge' ? ` / 目标 ${targetShadowH}` : ''}
        </text>
      </svg>
    </div>

    <!-- 反馈状态行（占位固定高度避免布局跳动） -->
    <div class="sl-feedback-slot">
      {#if message}
        <p class={`sl-feedback sl-tone-${messageTone}`} role="status">{message}</p>
      {/if}
    </div>

    <!-- 分步交互面板：同屏只呈现当前一步 -->
    {#if activeStep === 'predict'}
      <div class="sl-panel" aria-label="第一步：先猜一猜">
        <p class="sl-instruction">
          {#if isVisualMode}
            {shadowTask.predictQuestion === 'nearer'
              ? '纸偶移近左边的灯，影子会？'
              : '纸偶移远灯，影子会？'}
          {:else}
            {shadowTask.predictQuestion === 'nearer'
              ? '先猜一猜：如果把纸偶移近左边的灯，屏上的影子会怎样变化？'
              : '先猜一猜：如果把纸偶移远灯（移向屏幕），屏上的影子会怎样变化？'}
          {/if}
        </p>

        {#if draft.predict.firstChoice === null}
          <div class="sl-choice-row">
            <button
              type="button"
              class="cap btn sl-choice-btn"
              onclick={() => choosePrediction('bigger')}
            >
              <svg class="sl-mini-icon" viewBox="0 0 36 28" aria-hidden="true">
                <circle cx="9" cy="14" r="4" fill="var(--ink-soft)" />
                <path d="M16 14h5" stroke="var(--ink)" stroke-width="2.5" stroke-linecap="round" />
                <circle cx="28" cy="14" r="8" fill="var(--ink)" />
              </svg>
              <span>影子变大</span>
              <kbd>1</kbd>
            </button>
            <button
              type="button"
              class="cap btn sl-choice-btn"
              onclick={() => choosePrediction('smaller')}
            >
              <svg class="sl-mini-icon" viewBox="0 0 36 28" aria-hidden="true">
                <circle cx="10" cy="14" r="8" fill="var(--ink)" />
                <path d="M20 14h5" stroke="var(--ink)" stroke-width="2.5" stroke-linecap="round" />
                <circle cx="30" cy="14" r="4" fill="var(--ink-soft)" />
              </svg>
              <span>影子变小</span>
              <kbd>2</kbd>
            </button>
          </div>
        {:else}
          <div class="sl-predict-result">
            <span class="sl-choice-pill">
              你的猜测：{draft.predict.firstChoice === 'bigger' ? '影子变大' : '影子变小'}
            </span>
            <button type="button" class="cap btn primary" onclick={enterExplore}>
              {predictCorrect ? '开始移动观察' : '去动一动验证'}
              <kbd>Enter</kbd>
            </button>
          </div>
        {/if}
      </div>
    {:else if activeStep === 'explore'}
      <div class="sl-panel" aria-label="第二步：自由移动观察">
        <p class="sl-instruction">
          {isVisualMode
            ? '按 F 移近灯，按 J 移远灯，两边都试试看！'
            : '用键盘按 F（移近灯）和 J（移远灯），往两边都移动看看影子怎样变化。'}
        </p>

        <div class="sl-checklist" aria-label="观察进度">
          <span class="sl-check-pill" class:sl-checked={exploreState.sawBigger}>
            {exploreState.sawBigger ? '✓' : '○'} 靠灯一侧：影子变大
          </span>
          <span class="sl-check-pill" class:sl-checked={exploreState.sawSmaller}>
            {exploreState.sawSmaller ? '✓' : '○'} 靠屏一侧：影子变小
          </span>
        </div>

        <div class="sl-controls">
          <button
            type="button"
            class="cap btn sl-move-btn"
            onclick={() => movePuppet('f')}
            aria-label="按 F 移近灯"
          >
            <kbd>F</kbd> 移近灯（变大）
          </button>
          <button
            type="button"
            class="cap btn sl-move-btn"
            onclick={() => movePuppet('j')}
            aria-label="按 J 移远灯"
          >
            <kbd>J</kbd> 移远灯（变小）
          </button>
          {#if exploreReadyNext}
            <button type="button" class="cap btn primary" onclick={enterChallenge}>
              下一步：换物体挑战 <kbd>Enter</kbd>
            </button>
          {/if}
        </div>
      </div>
    {:else}
      <div class="sl-panel" aria-label="第三步：换物体挑战">
        <p class="sl-instruction">
          {isVisualMode
            ? `把${SILHOUETTE_LABELS[shadowTask.challengeVariant.silhouette]}的影子调到虚线框大小！`
            : `换成了${SILHOUETTE_LABELS[shadowTask.challengeVariant.silhouette]}！用 F 和 J 把影子调到与虚线框一样大。`}
        </p>

        <div class="sl-meter-card" aria-label="影子大小对比">
          <div class="sl-gauge-row">
            <div class="sl-gauge">
              <span class="sl-gauge-label">当前影子</span>
              <div class="sl-gauge-track">
                <i
                  class="sl-gauge-bar"
                  class:sl-gauge-match={challengeMatched}
                  style:width="{Math.min(100, currentShadowH)}%"
                ></i>
              </div>
              <b class="sl-gauge-val">{currentShadowH}</b>
            </div>
            <div class="sl-gauge">
              <span class="sl-gauge-label">目标虚线框</span>
              <div class="sl-gauge-track sl-gauge-track-target">
                <i
                  class="sl-gauge-bar sl-gauge-target"
                  class:sl-gauge-match={challengeMatched}
                  style:width="{Math.min(100, targetShadowH)}%"
                ></i>
              </div>
              <b class="sl-gauge-val">{targetShadowH}</b>
            </div>
          </div>
          {#if challengeMatched}
            <span class="sl-meter-pill sl-checked">刚好重合！点确认完成</span>
          {:else if hintOpen}
            <span class="sl-meter-pill">
              {currentShadowH > targetShadowH ? '还需变小（按 J）' : '还需变大（按 F）'}
            </span>
          {/if}
        </div>

        {#if hintOpen}
          <p class="sl-hint-box" role="note">
            提示：{currentShadowH > targetShadowH
              ? '目标影子更小，试着按 J 把纸偶移远灯。'
              : currentShadowH < targetShadowH
                ? '目标影子更大，试着按 F 把纸偶移近灯。'
                : '已经和虚线框一样大了！点击「确认完成」即可。'}
          </p>
        {/if}

        <div class="sl-controls-stack">
          <div class="sl-controls sl-controls-main">
            <button
              type="button"
              class="cap btn sl-move-btn"
              onclick={() => movePuppet('f')}
              aria-label="按 F 移近灯"
            >
              <kbd>F</kbd> 移近
            </button>
            <button
              type="button"
              class="cap btn sl-move-btn"
              onclick={() => movePuppet('j')}
              aria-label="按 J 移远灯"
            >
              <kbd>J</kbd> 移远
            </button>
            <button
              type="button"
              class="cap btn sl-confirm-btn"
              class:primary={challengeMatched}
              disabled={!challengeMatched}
              onclick={confirmChallenge}
            >
              {#if challengeMatched}
                确认完成 <kbd>Enter</kbd>
              {:else}
                调好后确认
              {/if}
            </button>
          </div>
          <div class="sl-controls sl-controls-aux">
            <button
              type="button"
              class="cap btn small"
              onclick={showChallengeHint}
              disabled={hintOpen}
            >
              {hintOpen ? '已看提示' : '看看提示'}
            </button>
            <button type="button" class="cap btn small" onclick={retryChallenge}> 再试一下 </button>
          </div>
        </div>
      </div>
    {/if}
  </div>
</section>

<style>
  .sl-game {
    width: min(100%, 860px);
    display: grid;
    gap: 10px;
  }
  .sl-hud {
    display: flex;
    justify-content: center;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
  }
  .sl-step-chip {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    background: var(--card);
    border: 2px solid var(--ink);
    border-radius: 99px;
    padding: 4px 12px 4px 6px;
    font-size: 14px;
    font-weight: 700;
    color: var(--ink-soft);
  }
  .sl-step-num {
    width: 22px;
    height: 22px;
    border-radius: 50%;
    border: 2px solid var(--ink);
    background: var(--paper-2);
    color: var(--ink);
    display: grid;
    place-items: center;
    font: 800 12px/1 var(--f-num);
  }
  .sl-step-link {
    width: 14px;
    height: 3px;
    border-radius: 99px;
    background: color-mix(in srgb, var(--ink) 30%, transparent);
  }
  .sl-step-active {
    background: var(--act-tint);
    color: var(--ink);
    box-shadow: 0 3px 0 var(--ink);
  }
  .sl-step-active .sl-step-num {
    background: var(--ring);
  }
  .sl-step-done {
    background: color-mix(in srgb, var(--good) 24%, var(--card));
    color: var(--ink);
  }
  .sl-step-done .sl-step-num {
    background: var(--good);
    color: #fff;
  }
  .sl-puppet-tag {
    color: var(--ink);
    background: var(--paper-2);
    padding-left: 12px;
    margin-left: 4px;
  }

  .sl-stage {
    display: grid;
    gap: 10px;
    padding: 16px clamp(12px, 3vw, 24px) 18px;
    border: var(--bw) solid var(--ink);
    border-radius: 28px;
    box-shadow: 0 7px 0 var(--ink);
    background: var(--act-tint);
  }
  .sl-zone-labels {
    display: grid;
    grid-template-columns: auto 1fr auto;
    align-items: center;
    gap: 8px;
  }
  .sl-zone-badge {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 4px 12px;
    border: 2px solid var(--ink);
    border-radius: 99px;
    background: var(--card);
    font-size: 13px;
    font-weight: 700;
  }
  .sl-zone-move {
    justify-self: center;
    background: var(--paper-2);
  }

  .sl-canvas-wrap {
    border: var(--bw) solid var(--ink);
    border-radius: 20px;
    overflow: hidden;
    background: var(--card);
  }
  .sl-svg {
    display: block;
    width: 100%;
    height: auto;
  }
  .sl-eye {
    fill: var(--ink);
  }
  .sl-rib {
    fill: none;
    stroke: var(--ink);
    stroke-width: 2.2;
  }
  .sl-svg-tick {
    font: 800 15px var(--f-num);
  }
  .sl-svg-kbd {
    font: 800 17px var(--f-type);
    fill: var(--ink);
  }
  .sl-svg-readout {
    font: 800 16px var(--f-num);
    fill: var(--ink);
  }
  .sl-puppet-group,
  .sl-cast-shadow {
    transition: transform 0.16s ease-out;
  }
  .sl-shake {
    animation: sl-wobble 0.22s ease;
  }

  .sl-feedback-slot {
    min-height: 36px;
    display: grid;
    place-items: center;
  }
  .sl-feedback {
    padding: 6px 14px;
    border: 2px solid var(--ink);
    border-radius: 12px;
    background: var(--card);
    font-size: 15px;
    font-weight: 600;
    text-align: center;
  }
  .sl-tone-good {
    background: color-mix(in srgb, var(--good) 20%, var(--card));
  }
  .sl-tone-warn {
    background: color-mix(in srgb, var(--ring) 26%, var(--card));
  }

  .sl-panel {
    display: grid;
    justify-items: center;
    gap: 12px;
    padding: 12px 14px;
    border: 2px solid var(--ink);
    border-radius: 18px;
    background: var(--card);
  }
  .sl-instruction {
    font-size: 17px;
    font-weight: 700;
    text-align: center;
    line-height: 1.45;
  }

  .sl-choice-row,
  .sl-predict-result,
  .sl-controls {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    align-items: center;
    gap: 10px;
  }
  .sl-controls-stack {
    display: grid;
    gap: 10px;
    justify-items: center;
  }
  .sl-controls-aux {
    padding-top: 8px;
    border-top: 2px dashed color-mix(in srgb, var(--ink) 22%, transparent);
    width: min(100%, 420px);
  }
  .sl-confirm-btn {
    min-height: 46px;
    min-width: 152px;
    justify-content: center;
    font-size: 16px;
  }
  .sl-choice-btn,
  .sl-move-btn {
    min-height: 46px;
    min-width: 46px;
    font-size: 17px;
  }
  .sl-mini-icon {
    width: 34px;
    height: 26px;
    flex: none;
  }
  .sl-choice-pill {
    padding: 6px 14px;
    border: 2px solid var(--ink);
    border-radius: 99px;
    background: var(--paper-2);
    font-size: 15px;
    font-weight: 700;
  }

  .sl-checklist {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 8px;
  }
  .sl-meter-card {
    width: min(100%, 480px);
    justify-self: center;
    display: grid;
    gap: 8px;
    justify-items: center;
    padding: 10px 14px;
    border-radius: 16px;
    border: 2px solid color-mix(in srgb, var(--ink) 25%, transparent);
    background: var(--paper);
  }
  .sl-gauge-row {
    width: 100%;
    display: grid;
    gap: 6px;
  }
  .sl-gauge {
    display: grid;
    grid-template-columns: 74px minmax(0, 1fr) 34px;
    align-items: center;
    gap: 8px;
  }
  .sl-gauge-label {
    font-size: 12.5px;
    font-weight: 800;
    color: var(--ink-soft);
    text-align: right;
  }
  .sl-gauge-track {
    height: 12px;
    border-radius: 99px;
    border: 2px solid var(--ink);
    background: var(--card);
    overflow: hidden;
  }
  .sl-gauge-track-target {
    border-style: dashed;
  }
  .sl-gauge-bar {
    display: block;
    height: 100%;
    border-radius: 99px;
    background: var(--ink);
    transition: width 0.2s ease;
  }
  .sl-gauge-bar.sl-gauge-target {
    background: var(--act-deep);
    opacity: 0.72;
  }
  .sl-gauge-bar.sl-gauge-match {
    background: var(--good);
    opacity: 1;
  }
  .sl-gauge-val {
    font: 800 14px/1 var(--f-num);
    color: var(--ink);
    text-align: right;
  }
  .sl-check-pill,
  .sl-meter-pill {
    padding: 4px 12px;
    border: 2px solid var(--ink);
    border-radius: 99px;
    background: var(--paper);
    font-size: 14px;
    font-weight: 700;
  }
  .sl-checked {
    background: color-mix(in srgb, var(--good) 28%, var(--card));
  }

  .sl-hint-box {
    padding: 8px 14px;
    border: 2px dashed var(--ink);
    border-radius: 12px;
    background: color-mix(in srgb, var(--ring) 18%, var(--card));
    font-size: 15px;
    text-align: center;
  }
  .sl-controls button:disabled {
    opacity: 0.65;
    cursor: default;
    transform: none;
    box-shadow: 0 2px 0 var(--ink);
  }

  kbd {
    display: inline-grid;
    place-items: center;
    min-width: 26px;
    padding: 1px 6px;
    border: 2px solid currentColor;
    border-radius: 7px;
    font: 800 13px var(--f-type);
  }

  @keyframes sl-wobble {
    30% {
      transform: translateX(-4px);
    }
    65% {
      transform: translateX(4px);
    }
  }

  :global(.still) .sl-puppet-group,
  :global(.still) .sl-cast-shadow {
    transition: none;
  }
  :global(.still) .sl-shake {
    animation: none;
  }
  @media (prefers-reduced-motion: reduce) {
    .sl-puppet-group,
    .sl-cast-shadow {
      transition: none;
    }
    .sl-shake {
      animation: none;
    }
  }

  @media (max-width: 560px) {
    .sl-stage {
      padding: 12px 10px 14px;
      border-radius: 22px;
    }
    .sl-zone-badge {
      padding: 3px 8px;
      font-size: 12px;
    }
    .sl-instruction {
      font-size: 16px;
    }
    .sl-choice-btn,
    .sl-move-btn {
      font-size: 16px;
      padding: 10px 14px;
    }
  }
</style>
