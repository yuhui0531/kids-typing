<!-- 练习文字：按单词换行，分页显示；已打 / 当前 / 未打 三色 -->
<script lang="ts">
  import { BOUNTY_BONUS, type BountyRange } from '../../engine/combo';

  let {
    text,
    cursor,
    missed,
    errN = 0,
    bounty = [],
    earned = new Set<number>(),
    animated = true,
  }: {
    text: string;
    cursor: number;
    /** 第一次没按对的字符下标 */
    missed: ReadonlySet<number>;
    /** 变化时让当前字符抖一下 */
    errN?: number;
    bounty?: readonly BountyRange[];
    earned?: ReadonlySet<number>;
    animated?: boolean;
  } = $props();

  const PAGE = 28;
  /** 按单词切页，每页不超过 PAGE 个字符 */
  const pages = $derived.by(() => {
    const out: { start: number; end: number }[] = [];
    let start = 0;
    while (start < text.length) {
      let end = Math.min(text.length, start + PAGE);
      if (end < text.length) {
        const sp = text.lastIndexOf(' ', end);
        if (sp > start) end = sp + 1;
      }
      out.push({ start, end });
      start = end;
    }
    return out;
  });
  const page = $derived(
    pages.find((p) => cursor < p.end) ?? pages[pages.length - 1] ?? { start: 0, end: 0 },
  );
  const words = $derived.by(() => {
    const ws: number[][] = [];
    let cur: number[] = [];
    for (let i = page.start; i < page.end; i++) {
      cur.push(i);
      if (text[i] === ' ') {
        ws.push(cur);
        cur = [];
      }
    }
    if (cur.length) ws.push(cur);
    return ws;
  });
  const nextPage = $derived(text.slice(page.end, page.end + PAGE));
</script>

{#snippet character(i: number)}
  {#key i === cursor ? errN : 0}
    <span
      class="ch"
      class:sp={text[i] === ' '}
      class:done={i < cursor && !missed.has(i)}
      class:miss={i < cursor && missed.has(i)}
      class:cur={i === cursor}
      class:err={i === cursor && errN > 0}
    >
      {text[i] === ' ' ? '' : text[i]}
    </span>
  {/key}
{/snippet}

<div class="line" class:has-bounty={bounty.length} class:still={!animated}>
  {#each words as w (w[0])}
    {@const range = bounty.find(([start]) => start === w[0])}
    {@const last = w.at(-1)!}
    {@const trailingSpace = text[last] === ' '}
    <span class="word">
      {#if range}
        {@const opened = earned.has(range[0])}
        <span class="bounty" class:faded={!opened && cursor >= range[1]}>
          {#if opened}
            <svg class="chest" viewBox="0 0 24 20" aria-hidden="true">
              <path class="lid" d="M3 10 5 3h15l2 7Z" />
              <path d="M2 10h20l-2 8H4Z" />
              <path d="M10 10h4v4h-4Z" fill="#fff3b4" />
            </svg>
            <b>+{BOUNTY_BONUS}</b>
          {:else}
            <svg class="star" viewBox="0 0 24 24" role="img" aria-label="金星赏金词">
              <path d="m12 2 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1Z" />
            </svg>
          {/if}
        </span>
      {/if}
      <span class="letters">
        {#each trailingSpace ? w.slice(0, -1) : w as i (i)}
          {@render character(i)}
        {/each}
      </span>
      {#if trailingSpace}{@render character(last)}{/if}
    </span>
  {/each}
</div>
<div class="next-page">{nextPage}</div>

<style>
  .word {
    display: grid;
    grid-template-columns: auto auto;
    justify-items: center;
  }
  .has-bounty .word {
    grid-template-rows: 28px auto;
  }
  .letters {
    display: flex;
    grid-column: 1;
    grid-row: 2;
  }
  .word > .sp {
    grid-column: 2;
    grid-row: 2;
  }
  /* 赏金占用独立的一行和足够的宽度，相邻短词开箱也不会叠在一起。 */
  .bounty {
    grid-column: 1;
    grid-row: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 2px;
    color: #7d4607;
    font: 800 13px/18px var(--f-body);
    letter-spacing: 0;
    white-space: nowrap;
    pointer-events: none;
    min-width: 56px;
  }
  .bounty svg {
    width: 18px;
    height: 18px;
    fill: #ffc93c;
    stroke: #7d4607;
    stroke-width: 1.5;
    stroke-linejoin: round;
  }
  .bounty .star {
    width: 22px;
    height: 22px;
  }
  .bounty.faded {
    opacity: 0.25;
    filter: grayscale(1);
  }
  .line:not(.still) .faded {
    transition: opacity 180ms;
  }
  .line:not(.still) .lid {
    transform-origin: 3px 10px;
    animation: open-chest 320ms ease-out both;
  }
  @keyframes open-chest {
    from {
      transform: scaleY(0.1);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .line:not(.still) .lid {
      animation: none;
    }
    .line:not(.still) .faded {
      transition: none;
    }
  }
</style>
