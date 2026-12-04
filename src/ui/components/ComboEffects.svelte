<!-- 文字行上方留出独立的连击反馈区。by AI.Coding -->
<script lang="ts">
  import { FRENZY, VISIBLE_COMBO, type PracticeFeedback } from '../practice-feedback.svelte';

  let { feedback }: { feedback: PracticeFeedback } = $props();
  const colors = ['pinky', 'ring', 'middle', 'index', 'thumb'];
</script>

<div class="combo-effects" class:animated={feedback.animated}>
  {#if feedback.energy !== undefined}
    <div
      class="energy"
      role="meter"
      aria-label="星轨能量"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(feedback.energy * 100)}
    >
      <i style:transform="scaleX({feedback.energy})"></i>
    </div>
  {/if}
  <div class="feedback">
    {#if feedback.combo >= VISIBLE_COMBO}
      {#key feedback.hit}
        <b class="count">连对 {feedback.combo}</b>
      {/key}
    {/if}
    {#if feedback.shields || feedback.shield}
      {#key feedback.shield}
        <span
          class:shield-lost={feedback.shield?.change === -1}
          class:shield-gained={feedback.shield?.change === 1}
          aria-label={feedback.shield?.change === -1
            ? '用掉一面护盾'
            : `${feedback.shields} 面护盾`}
        >
          {'🛡️'.repeat(feedback.shields)}{feedback.shield?.change === -1 ? '💨' : ''}
        </span>
      {/key}
    {/if}
    {#if feedback.points}
      {#key feedback.hit}<span class="points">+{feedback.points}</span>{/key}
    {/if}
    {#if feedback.award}
      {#key feedback.award}
        <span class="award">
          {feedback.award.name}{feedback.award.bonus ? ` +${feedback.award.bonus}` : ''}
        </span>
      {/key}
    {:else if feedback.combo >= FRENZY}
      <span class="frenzy">狂热模式</span>
    {/if}
    {#if feedback.note === 'broken'}<span class="puff">噗</span>{/if}
    {#if feedback.mascotLine}<span class="slow">{feedback.mascotLine}</span>{/if}
    {#if feedback.slowFrom !== undefined}<span class="slow">慢了一点～</span>{/if}
  </div>

  {#if feedback.animated && feedback.confetti}
    {#key feedback.confetti}
      <div class="confetti" aria-hidden="true">
        {#each colors as color, i (color)}
          <i style:--color="var(--{color})" style:--dx="{(i + 2) * -16}px"></i>
          <i style:--color="var(--{color})" style:--dx="{(i + 2) * 16}px"></i>
        {/each}
      </div>
    {/key}
  {/if}
</div>

<style>
  .combo-effects {
    display: grid;
    justify-items: center;
    position: relative;
    flex: none;
    min-height: 44px;
    padding: 8px 8px 0;
    overflow: clip;
  }
  .feedback {
    display: flex;
    align-items: center;
    justify-content: center;
    flex-wrap: wrap;
    gap: 2px 10px;
    z-index: 1;
    font-weight: 700;
  }
  .count {
    color: var(--pinky);
    font-size: 20px;
    font-variant-numeric: tabular-nums;
  }
  .points,
  .slow {
    color: var(--ink-soft);
    font-size: 14px;
  }
  .points {
    min-width: 3ch;
    font-variant-numeric: tabular-nums;
  }
  .award,
  .frenzy,
  .puff {
    background: var(--ring);
    color: var(--ink);
    padding: 1px 8px;
    border-radius: 99px;
    font-size: 14px;
  }
  .puff {
    background: var(--sea-2);
  }
  .energy {
    position: absolute;
    top: 2px;
    width: min(45%, 220px);
    height: 5px;
    border-radius: 99px;
    background: var(--paper-2);
    overflow: hidden;
  }
  .energy i {
    display: block;
    height: 100%;
    background: linear-gradient(90deg, var(--index), var(--pinky), var(--ring));
    transform-origin: left;
  }
  .animated .energy i {
    transition: transform 140ms ease-out;
  }
  .animated .count {
    animation: spring 200ms ease-out;
  }
  .animated .points {
    animation: float 460ms ease-out both;
  }
  .animated .award,
  .animated .puff {
    animation: arrive 400ms ease-out both;
  }
  .animated .shield-gained {
    animation: spring 390ms ease-out;
  }
  .animated .shield-lost {
    animation: crack 450ms ease-out;
  }
  .confetti {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }
  .confetti i {
    position: absolute;
    top: 45%;
    left: 50%;
    width: 5px;
    height: 9px;
    border-radius: 2px;
    background: var(--color);
    animation: ribbon 600ms ease-out both;
  }
  @keyframes spring {
    45% {
      transform: scale(1.12);
    }
  }
  @keyframes float {
    from {
      transform: translateY(3px);
    }
    to {
      opacity: 0;
      transform: translateY(-10px);
    }
  }
  @keyframes arrive {
    from {
      opacity: 0;
      transform: translateY(6px);
    }
    to {
      transform: translateY(0);
    }
  }
  @keyframes crack {
    35% {
      transform: rotate(-14deg) scale(1.12);
    }
    70% {
      transform: rotate(8deg);
    }
  }
  @keyframes ribbon {
    from {
      opacity: 0;
      transform: translate(var(--dx), 10px) rotate(0deg);
    }
    25% {
      opacity: 1;
    }
    to {
      opacity: 0;
      transform: translate(calc(var(--dx) * 2.5), -16px) rotate(160deg);
    }
  }
</style>
