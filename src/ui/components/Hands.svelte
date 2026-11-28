<!-- 双手图：当前手指着色并点动；soft 只淡淡着色不点动（提示出来前先指一下手指）；
     home=true 时播放"手指回家"动画 -->
<script lang="ts">
  import type { Finger } from '../../engine/fingers';

  let {
    finger = undefined,
    soft = undefined,
    home = false,
  }: { finger?: Finger; soft?: Finger; home?: boolean } = $props();

  const COLS = { p: 'pinky', r: 'ring', m: 'middle', i: 'index' } as const;
  const GEO: [keyof typeof COLS, number, number, number][] = [
    ['p', 18, 52, 58],
    ['r', 50, 26, 84],
    ['m', 82, 12, 98],
    ['i', 114, 30, 80],
  ];
  const is = (f: Finger | undefined, hand: 'L' | 'R', k: string) =>
    !!f && (k === 'th' ? f.kind === 'thumb' : f.hand === hand && f.kind[0] === k);
  const on = (hand: 'L' | 'R', k: string) => is(finger, hand, k);
  const tint = (hand: 'L' | 'R', k: string, c: string) =>
    on(hand, k)
      ? `var(--${c})`
      : `color-mix(in srgb,var(--${c}) ${is(soft, hand, k) ? 65 : 30}%,#fff)`;
</script>

<div class="hands" class:home>
  {#each ['L', 'R'] as const as hand (hand)}
    <svg viewBox="0 0 190 150" aria-label={hand === 'L' ? '左手' : '右手'}>
      <g transform={hand === 'R' ? 'translate(190 0) scale(-1 1)' : undefined}>
        <rect
          class="palm"
          x="16"
          y="92"
          width="132"
          height="58"
          rx="26"
          fill="#FFE2C7"
          stroke="var(--ink)"
          stroke-width="3"
        />
        {#each GEO as [k, x, y, h] (k)}
          <rect
            class="fg"
            class:on={on(hand, k)}
            class:homekey={k === 'i'}
            {x}
            {y}
            width="28"
            height={h}
            rx="14"
            fill={tint(hand, k, COLS[k])}
          />
        {/each}
        <g transform="rotate(-40 160 112)">
          <rect
            class="fg"
            class:on={on(hand, 'th')}
            x="146"
            y="70"
            width="28"
            height="56"
            rx="14"
            fill={tint(hand, 'th', 'thumb')}
          />
        </g>
      </g>
    </svg>
  {/each}
</div>
