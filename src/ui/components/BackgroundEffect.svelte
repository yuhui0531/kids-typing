<!-- 小岛背景的半透明粒子层，货架共用静态缩略图。by AI.Coding -->
<script lang="ts">
  import type { BackgroundEffectId } from '../../engine/background-effects';

  let {
    effect,
    animated = true,
    thumbnail = false,
  }: {
    effect: BackgroundEffectId;
    animated?: boolean;
    thumbnail?: boolean;
  } = $props();

  const designs = {
    'effect-petals': { count: 24, direction: 1, seconds: 12, drift: 17 },
    'effect-snow': { count: 36, direction: 1, seconds: 15, drift: 9 },
    'effect-bubbles': { count: 19, direction: -1, seconds: 13, drift: 8 },
    'effect-fireflies': { count: 26, direction: 0, seconds: 7, drift: 7 },
    'effect-stardust': { count: 18, direction: 1, seconds: 9, drift: -27 },
  } as const;
  const design = $derived(designs[effect]);
  const moving = $derived(animated && !thumbnail);
  const particles = $derived(Array.from({ length: thumbnail ? 8 : design.count }, (_, i) => i));
</script>

<div class="background-effect" class:moving class:thumbnail data-effect={effect} aria-hidden="true">
  {#each particles as i (i)}
    {@const duration = design.seconds + ((i * 11) % 7) * (effect === 'effect-stardust' ? 0.5 : 1)}
    <span
      style:left="{6 + ((i * 47 + 13) % 87)}%"
      style:--rest-y="{6 + ((i * 31 + 11) % 88)}%"
      style:--size-factor={0.5 + ((i * 7) % 11) / 12}
      style:--angle="{(i * 113) % 360}deg"
      style:--travel-x="{design.drift * (0.55 + (i % 5) * 0.19)}cqw"
      style:--travel-y={design.direction === 0 ? '-13cqh' : design.direction * 115 + 'cqh'}
      style:--duration="{duration}s"
      style:--delay="-{(((i * 37 + 17) % 97) * duration) / 97}s"
    >
      <i></i>
    </span>
  {/each}
</div>

<style>
  .background-effect {
    position: absolute;
    inset: 0;
    overflow: hidden;
    container-type: size;
    pointer-events: none;
    --particle-size: clamp(6px, 1.6cqw, 18px);
  }
  /* 仅当直接父级已是同尺寸的查询容器时复用它，保留粒子层独立的堆叠顺序。 */
  :global(.particle-container) > .background-effect {
    container-type: normal;
    isolation: isolate;
  }
  .thumbnail {
    position: relative;
    width: 95%;
    height: 90%;
    border-radius: 13px;
    background: linear-gradient(165deg, #4d507f, #368480);
    --particle-size: 20cqw;
  }
  span {
    position: absolute;
    top: var(--rest-y);
    width: calc(var(--particle-size) * var(--size-factor));
    aspect-ratio: 1;
    display: grid;
    place-items: center;
    opacity: 0.62;
  }
  i {
    width: 100%;
    height: 100%;
    display: block;
  }
  [data-effect='effect-petals'] i {
    background: linear-gradient(125deg, #ffe1f1 12%, #ff85b7 86%);
    border-radius: 72% 28% 58% 42% / 70% 48% 52% 30%;
    rotate: var(--angle);
    scale: 1 0.65;
  }
  [data-effect='effect-snow'] i {
    background:
      linear-gradient(#fff, #fff) center / 18% 85% no-repeat,
      linear-gradient(30deg, transparent 42%, #e3faff 43% 57%, transparent 58%),
      linear-gradient(-30deg, transparent 42%, #e3faff 43% 57%, transparent 58%);
    rotate: var(--angle);
    scale: 0.78;
  }
  [data-effect='effect-snow'] span:nth-child(3n) i {
    background: #eefaff;
    border-radius: 50%;
    scale: 0.42;
  }
  [data-effect='effect-bubbles'] i {
    border-radius: 50%;
    border: max(1px, 0.12em) solid #b9f4ff;
    background:
      radial-gradient(circle at 30% 25%, #fff 0 10%, transparent 19%),
      radial-gradient(circle at 63% 66%, transparent 27%, #83dcf799 70%, #f3fbff99);
  }
  [data-effect='effect-fireflies'] i {
    background: radial-gradient(circle, #fffcdc 0 11%, #ffe574 19%, #e4f97c70 37%, transparent 68%);
    scale: 1.7;
  }
  [data-effect='effect-stardust'] i {
    height: 200%;
    width: 42%;
    background: linear-gradient(transparent 6%, #9db8ff 55%, #ffdca7 84%, #fff9cf);
    clip-path: polygon(51% 0, 70% 72%, 100% 88%, 50% 100%, 0 88%, 30% 72%);
    rotate: 28deg;
  }
  @media (prefers-reduced-motion: no-preference) {
    .moving span {
      top: -7%;
      animation: float var(--duration) linear var(--delay) infinite;
    }
    .moving[data-effect='effect-bubbles'] span {
      top: 105%;
    }
    .moving[data-effect='effect-fireflies'] span {
      top: var(--rest-y);
      animation-name: glimmer;
      animation-timing-function: ease-in-out;
    }
  }
  @keyframes float {
    0% {
      opacity: 0;
      translate: 0 0;
    }
    12%,
    82% {
      opacity: 0.65;
    }
    100% {
      opacity: 0;
      translate: var(--travel-x) var(--travel-y);
    }
  }
  @keyframes glimmer {
    0%,
    100% {
      opacity: 0.12;
      translate: 0 0;
    }
    53% {
      opacity: 0.68;
      translate: var(--travel-x) var(--travel-y);
    }
  }
</style>
