<!-- 群岛小报的报头、正文和邮印用于预览、剪贴墙和打印。by AI.Coding -->
<script lang="ts">
  import {
    PAPER_FRAMES,
    PAPER_STAMPS,
    PAPER_STICKERS,
    type PaperFrameId,
    type PaperStampId,
    type PaperStickerId,
  } from './logic';

  interface Props {
    title: string;
    text: string;
    date: string;
    words: readonly string[];
    matched?: readonly boolean[];
    frame: PaperFrameId;
    stamp: PaperStampId;
    stickers: readonly PaperStickerId[];
    authorName?: string;
    printTarget?: boolean;
    compact?: boolean;
  }

  let {
    title,
    text,
    date,
    words,
    matched = [],
    frame,
    stamp,
    stickers,
    authorName = '小岛作者',
    printTarget = false,
    compact = false,
  }: Props = $props();

  const frameInfo = $derived(PAPER_FRAMES.find((f) => f.id === frame) ?? PAPER_FRAMES[0]);
  const stampInfo = $derived(PAPER_STAMPS.find((s) => s.id === stamp) ?? PAPER_STAMPS[0]);
  const stickerName = (id: PaperStickerId) =>
    PAPER_STICKERS.find((s) => s.id === id)?.name ?? '贴纸';
</script>

<article
  class="paper-card"
  class:print-target={printTarget}
  class:compact
  data-frame={frameInfo.id}
  style:--card-bg={frameInfo.bg}
  style:--card-border={frameInfo.border}
  style:--card-accent={frameInfo.accent}
  aria-label={`群岛小报：${title || '未命名故事'}`}
>
  <div class="paper-inner">
    <header class="masthead">
      <div class="mast-left">
        <span class="edition">群岛小报</span>
        <span class="date">{date}</span>
      </div>
      <div class="postmark" style:color={stampInfo.color} aria-label={`邮戳：${stampInfo.name}`}>
        <svg viewBox="0 0 88 88" class="stamp-svg" aria-hidden="true">
          <circle
            cx="44"
            cy="44"
            r="38"
            fill="none"
            stroke="currentColor"
            stroke-width="3.5"
            stroke-dasharray="7 4"
          />
          <circle cx="44" cy="44" r="30" fill="none" stroke="currentColor" stroke-width="2" />
          <path
            d="M12 44h64M18 33h52M18 55h52"
            stroke="currentColor"
            stroke-width="1.5"
            opacity="0.35"
          />
          {#if stamp === 'sun'}
            <circle cx="44" cy="44" r="9" fill="currentColor" opacity="0.22" />
            <circle cx="44" cy="44" r="5" fill="currentColor" />
          {:else if stamp === 'wave'}
            <path
              d="M24 46q5-6 10 0t10 0t10 0t10 0"
              fill="none"
              stroke="currentColor"
              stroke-width="3"
              stroke-linecap="round"
            />
          {:else if stamp === 'octo'}
            <circle cx="44" cy="41" r="8" fill="currentColor" opacity="0.22" />
            <circle cx="41" cy="40" r="1.8" fill="currentColor" />
            <circle cx="47" cy="40" r="1.8" fill="currentColor" />
            <path
              d="M36 49q4 4 8 0t8 0"
              fill="none"
              stroke="currentColor"
              stroke-width="2.2"
              stroke-linecap="round"
            />
          {:else}
            <polygon
              points="44,32 47,40 55,40 49,45 51,53 44,48 37,53 39,45 33,40 41,40"
              fill="currentColor"
              opacity="0.8"
            />
          {/if}
        </svg>
        <span class="stamp-name">{stampInfo.name}</span>
      </div>
    </header>

    <div class="rule-line" aria-hidden="true"></div>

    <h3 class="headline">{title.trim() || '给你的故事起个响亮的标题吧'}</h3>

    <p class="story-body" class:placeholder={!text.trim()}>
      {text.trim() || '试着用上今天的三个灵感词，写一段 30–150 字的海岛小故事……'}
    </p>

    {#if stickers.length}
      <div class="sticker-row" aria-label="小报贴纸">
        {#each stickers as sticker, idx (sticker)}
          <span
            class="sticker-badge"
            style:--rot={`${idx % 2 === 0 ? -5 : 5}deg`}
            title={stickerName(sticker)}
          >
            <svg viewBox="0 0 48 48" class="sticker-svg" aria-hidden="true">
              {#if sticker === 'octo'}
                <circle cx="24" cy="20" r="13" fill="#ff7b6b" stroke="#2a2838" stroke-width="2.8" />
                <circle cx="19.5" cy="19" r="2.2" fill="#2a2838" />
                <circle cx="28.5" cy="19" r="2.2" fill="#2a2838" />
                <path
                  d="M21 24q3 3 6 0"
                  fill="none"
                  stroke="#2a2838"
                  stroke-width="2.4"
                  stroke-linecap="round"
                />
                <path
                  d="M12 31q2 7 6 7m6-6q0 7 0 8m6-9q-2 7 2 7m6-9q4 6 0 9"
                  fill="none"
                  stroke="#ff7b6b"
                  stroke-width="4"
                  stroke-linecap="round"
                />
              {:else if sticker === 'starfish'}
                <polygon
                  points="24,6 29,18 42,19 32,27 35,40 24,33 13,40 16,27 6,19 19,18"
                  fill="#ffbe2e"
                  stroke="#2a2838"
                  stroke-width="2.8"
                  stroke-linejoin="round"
                />
                <circle cx="21" cy="23" r="1.8" fill="#2a2838" />
                <circle cx="27" cy="23" r="1.8" fill="#2a2838" />
              {:else if sticker === 'shell'}
                <path
                  d="M8 31C8 17 16 10 24 10s16 7 16 21l-8 7H16Z"
                  fill="#ffd3a5"
                  stroke="#2a2838"
                  stroke-width="2.8"
                  stroke-linejoin="round"
                />
                <path
                  d="M24 10v28M16 14l4 24M32 14l-4 24"
                  stroke="#2a2838"
                  stroke-width="2"
                  stroke-linecap="round"
                />
              {:else if sticker === 'lighthouse'}
                <path
                  d="M19 18h10l3 22H16Z"
                  fill="#fffdf8"
                  stroke="#2a2838"
                  stroke-width="2.6"
                  stroke-linejoin="round"
                />
                <path d="M18 25h12l1 5H17Z" fill="#ff7b6b" />
                <rect
                  x="19"
                  y="11"
                  width="10"
                  height="7"
                  rx="2"
                  fill="#ffbe2e"
                  stroke="#2a2838"
                  stroke-width="2.4"
                />
                <polygon
                  points="17,11 24,5 31,11"
                  fill="#3a9bef"
                  stroke="#2a2838"
                  stroke-width="2.4"
                  stroke-linejoin="round"
                />
              {:else if sticker === 'boat'}
                <path
                  d="M8 31h32l-5 9H13Z"
                  fill="#ff9e64"
                  stroke="#2a2838"
                  stroke-width="2.6"
                  stroke-linejoin="round"
                />
                <path
                  d="M24 9v22M24 10L12 28h12m0-15 11 15H24"
                  fill="#fff4d2"
                  stroke="#2a2838"
                  stroke-width="2.5"
                  stroke-linejoin="round"
                />
              {:else if sticker === 'whale'}
                <path
                  d="M8 28c0-10 8-15 18-15 8 0 13 5 13 13 0 6-5 10-13 10H15c-4 0-7-3-7-8Z"
                  fill="#3a9bef"
                  stroke="#2a2838"
                  stroke-width="2.6"
                />
                <circle cx="17" cy="24" r="2" fill="#2a2838" />
                <path
                  d="M25 8q-3-4-6-2m6 2q3-4 6-2"
                  fill="none"
                  stroke="#3a9bef"
                  stroke-width="2.5"
                  stroke-linecap="round"
                />
              {:else if sticker === 'crab'}
                <ellipse
                  cx="24"
                  cy="27"
                  rx="13"
                  ry="9"
                  fill="#ff7b6b"
                  stroke="#2a2838"
                  stroke-width="2.6"
                />
                <circle cx="19" cy="25" r="1.8" fill="#2a2838" />
                <circle cx="29" cy="25" r="1.8" fill="#2a2838" />
                <path
                  d="M12 21c-4-4-3-9 2-9m22 9c4-4 3-9-2-9M11 32l-4 5m30-5 4 5"
                  fill="none"
                  stroke="#2a2838"
                  stroke-width="2.6"
                  stroke-linecap="round"
                />
              {:else if sticker === 'palm'}
                <path
                  d="M24 41c-1-9 1-16 2-22"
                  fill="none"
                  stroke="#b07b42"
                  stroke-width="5"
                  stroke-linecap="round"
                />
                <path
                  d="M26 19c-8-6-15-4-17 1m17-1c-4-9 2-13 8-11m-8 11c8-5 14-2 15 4m-15-4c5 3 8 7 8 11"
                  fill="none"
                  stroke="#3fbf84"
                  stroke-width="4"
                  stroke-linecap="round"
                />
              {:else if sticker === 'rainbow'}
                <path
                  d="M8 35a16 16 0 0 1 32 0"
                  fill="none"
                  stroke="#ff7b6b"
                  stroke-width="4.5"
                  stroke-linecap="round"
                />
                <path
                  d="M13 35a11 11 0 0 1 22 0"
                  fill="none"
                  stroke="#ffbe2e"
                  stroke-width="4.5"
                  stroke-linecap="round"
                />
                <path
                  d="M18 35a6 6 0 0 1 12 0"
                  fill="none"
                  stroke="#3a9bef"
                  stroke-width="4.5"
                  stroke-linecap="round"
                />
              {:else}
                <rect
                  x="15"
                  y="14"
                  width="18"
                  height="22"
                  rx="7"
                  fill="#ffbe2e"
                  stroke="#2a2838"
                  stroke-width="2.6"
                />
                <path
                  d="M20 14V9h8v5M19 36h10M24 19v12"
                  stroke="#2a2838"
                  stroke-width="2.4"
                  stroke-linecap="round"
                />
              {/if}
            </svg>
            <span class="sr-only">{stickerName(sticker)}</span>
          </span>
        {/each}
      </div>
    {/if}

    <footer class="card-foot">
      <div class="word-pills" aria-label="灵感词">
        {#each words as word, i (`${i}:${word}`)}
          <span class="word-pill" class:lit={matched[i]}>
            {#if matched[i]}★
            {/if}{word}
          </span>
        {/each}
      </div>
      <span class="byline">记者：{authorName}</span>
    </footer>
  </div>
</article>

<style>
  .paper-card {
    background: var(--card-bg, #e8f8fd);
    border: var(--bw) solid var(--ink);
    border-radius: 19px;
    padding: 12px;
    box-shadow: 0 7px 0 var(--ink);
    text-align: left;
    color: var(--ink);
  }
  .paper-card[data-frame='post'] {
    background: repeating-linear-gradient(
      -45deg,
      #ff7b6b 0 12px,
      #fffdf8 12px 24px,
      #3a9bef 24px 36px,
      #fffdf8 36px 48px
    );
  }
  .paper-inner {
    min-width: 0;
    background:
      repeating-linear-gradient(
        0deg,
        transparent 0 5px,
        color-mix(in srgb, var(--ink) 2%, transparent) 5px 6px
      ),
      var(--card);
    border: 2px solid var(--card-border, var(--ink));
    border-radius: 9px;
    padding: 13px clamp(10px, 2vw, 17px);
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
    position: relative;
  }
  .compact .paper-inner {
    padding: 12px 14px;
    gap: 8px;
  }
  .masthead {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 10px;
  }
  .mast-left {
    min-width: 0;
    display: grid;
    gap: 4px;
  }
  .edition {
    font: 400 clamp(31px, 5vw, 47px)/1.04 var(--f-head);
    color: var(--ink);
  }
  .compact .edition {
    font-size: clamp(25px, 4vw, 35px);
  }
  .date {
    font-family: var(--f-num);
    font-size: 14px;
    color: var(--ink-soft);
    font-weight: 700;
  }
  .postmark {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    transform: rotate(-8deg);
    flex: none;
  }
  .stamp-svg {
    width: 54px;
    height: 54px;
  }
  .compact .stamp-svg {
    width: 44px;
    height: 44px;
  }
  .stamp-name {
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.5px;
  }
  .rule-line {
    height: 8px;
    border-top: 3px solid var(--ink);
    border-bottom: 1px solid var(--ink);
  }
  .headline {
    font-family: var(--f-head);
    font-weight: 400;
    font-size: 26px;
    line-height: 1.25;
    margin: 0;
    overflow-wrap: anywhere;
  }
  .compact .headline {
    font-size: 21px;
  }
  .story-body {
    font-size: 17px;
    line-height: 1.75;
    margin: 0;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    min-height: 4.5em;
  }
  .compact .story-body {
    font-size: 16px;
    min-height: 3em;
  }
  .story-body:not(.placeholder) {
    column-width: 8.2em;
    column-count: 2;
    column-gap: 16px;
    column-rule: 1px solid color-mix(in srgb, var(--ink) 49%, transparent);
  }
  .story-body.placeholder {
    color: var(--ink-soft);
    font-style: italic;
  }
  .sticker-row {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .sticker-badge {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 44px;
    height: 44px;
    border-radius: 12px;
    background: var(--card-bg, #fff7e8);
    border: 2px solid var(--ink);
    transform: rotate(var(--rot, 0deg));
  }
  .sticker-svg {
    width: 34px;
    height: 34px;
  }
  .card-foot {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding-top: 8px;
    border-top: 2px dotted color-mix(in srgb, var(--ink) 20%, transparent);
  }
  .word-pills {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .word-pill {
    font-size: 13px;
    font-weight: 700;
    padding: 2px 9px;
    border-radius: 99px;
    background: var(--paper);
    border: 2px solid color-mix(in srgb, var(--ink) 35%, transparent);
  }
  .word-pill.lit {
    background: color-mix(in srgb, var(--good) 35%, #fff);
    border-color: var(--ink);
  }
  .byline {
    font-size: 13px;
    font-weight: 700;
    color: var(--ink-soft);
  }
  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
</style>
