<!-- 练习文字：按单词换行，分页显示；已打 / 当前 / 未打 三色 -->
<script lang="ts">
  let {
    text,
    cursor,
    missed,
    errN = 0,
  }: {
    text: string;
    cursor: number;
    /** 第一次没按对的字符下标 */
    missed: ReadonlySet<number>;
    /** 变化时让当前字符抖一下 */
    errN?: number;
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

<div class="line">
  {#each words as w, wi (wi)}
    <span style="display:inline-flex">
      {#each w as i (i)}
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
      {/each}
    </span>
  {/each}
</div>
<div class="next-page">{nextPage}</div>
