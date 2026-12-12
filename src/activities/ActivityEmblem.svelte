<!-- 玩法徽章：统一 64×64 墨线插画，替代 emoji。新玩法在这里加一个分支。 -->
<script lang="ts">
  import { lookOf } from './look';

  let { id, size = 56 }: { id: string; size?: number } = $props();
  const look = $derived(lookOf(id));
</script>

<svg
  class="emblem"
  viewBox="0 0 64 64"
  width={size}
  height={size}
  aria-hidden="true"
  fill="none"
  stroke="#2a2838"
  stroke-width="3"
  stroke-linecap="round"
  stroke-linejoin="round"
>
  {#if id === 'islands'}
    <circle cx="43" cy="20" r="10" fill="#ffce51" />
    <ellipse cx="32" cy="49" rx="27" ry="8" fill={look.tint} />
    <path d="M9 47Q26 24 55 47Q32 55 9 47Z" fill="#ffe29c" />
    <path d="M22 42Q28 29 24 18L29 18Q34 33 28 42Z" fill="#da955f" />
    <path
      d="M26 17Q16 6 5 19L18 20Q7 24 10 33L26 22L40 29Q41 20 32 17L42 12Q31 4 26 17Z"
      fill="#52ce9f"
    />
  {:else if id === 'cards'}
    <rect x="9" y="14" width="30" height="40" rx="5" fill="#fff" transform="rotate(-12 24 34)" />
    <rect
      x="24"
      y="10"
      width="30"
      height="40"
      rx="5"
      fill={look.tint}
      transform="rotate(8 39 30)"
    />
    <path
      d="m39 21 3.2 6.4 7 1-5 5 1.2 7-6.4-3.4-6.3 3.4 1.2-7-5-5 7-1Z"
      fill={look.deep}
      stroke-width="2.5"
      transform="rotate(8 39 30)"
    />
  {:else if id === 'repair'}
    <path
      d="M41 9a12 12 0 0 0-11 16L11 44a5 5 0 0 0 7 7l19-19a12 12 0 0 0 16-11l-7 4-7-4V14Z"
      fill={look.deep}
    />
    <circle cx="15" cy="47" r="2" fill="#fff" stroke="none" />
    <path d="M44 41l8 8m-4-12 8 8-4 4-8-8Z" fill="#ffd36b" />
  {:else if id === 'shells'}
    <path d="M32 8C18 8 8 20 10 34c2 11 10 18 22 18s20-7 22-18C56 20 46 8 32 8Z" fill={look.tint} />
    <path d="M32 52V12M32 52 19 15M32 52 45 15M32 52 12 26M32 52 52 26" stroke-width="2.5" />
    <path d="M24 52h16l-3 6H27Z" fill={look.deep} />
  {:else if id === 'beat'}
    <ellipse cx="32" cy="30" rx="20" ry="7" fill="#fff" />
    <path d="M12 30v16c0 4 9 8 20 8s20-4 20-8V30" fill={look.deep} />
    <path d="m12 30 8 22m12-15v17m20-24-8 22" stroke="#fff" stroke-width="2.5" />
    <path d="M18 8l12 18M48 6 36 26" />
    <circle cx="17" cy="7" r="3.5" fill="#ffd36b" />
    <circle cx="49" cy="5" r="3.5" fill="#ffd36b" />
  {:else if id === 'dive'}
    <path d="M30 18h8v8" fill={look.tint} />
    <path d="M34 18v-7h6" />
    <rect x="8" y="24" width="44" height="22" rx="11" fill="#ffd36b" />
    <path d="M52 30l8-5v20l-8-5" fill={look.deep} />
    <circle cx="22" cy="35" r="5" fill={look.tint} />
    <circle cx="37" cy="35" r="5" fill={look.tint} />
    <circle cx="14" cy="14" r="3" stroke-width="2" />
    <circle cx="8" cy="7" r="2" stroke-width="2" />
    <path d="M10 54q6-4 12 0t12 0 12 0 12 0" stroke={look.deep} />
  {:else if id === 'grocery'}
    <circle cx="22" cy="22" r="8" fill="#ee5a4f" />
    <path d="M22 14q2-5 6-6" />
    <circle cx="38" cy="20" r="9" fill="#ffd36b" />
    <path d="M8 28h48l-6 26H14Z" fill={look.deep} />
    <path d="M18 34v14m8-14v14m8-14v14m8-14v14" stroke="#fff" stroke-width="2.5" />
    <path d="M14 28 24 12m26 16L40 12" />
  {:else if id === 'maze'}
    <rect x="8" y="8" width="48" height="48" rx="9" fill={look.tint} />
    <path d="M8 22h22v12M42 8v16h14M20 56V44h16v-10M56 44H46" />
    <path d="M14 15h1" stroke-width="5" />
    <path d="M48 36V26" stroke={look.deep} />
    <path d="M48 26h7l-2 3 2 3h-7" fill={look.deep} stroke-width="2" />
    <path d="M15 15h6v14h18v12" stroke={look.deep} stroke-dasharray="1 5" stroke-width="3.5" />
  {:else if id === 'story'}
    <path d="M18 20 46 8" />
    <circle cx="47" cy="7.5" r="2.5" fill={look.deep} />
    <rect x="6" y="20" width="52" height="34" rx="8" fill={look.deep} />
    <circle cx="20" cy="37" r="9" fill="#fff" />
    <circle cx="20" cy="37" r="3" fill="#2a2838" />
    <rect x="34" y="28" width="17" height="10" rx="2" fill="#ffd36b" />
    <path d="M36 45h13" stroke="#fff" />
  {:else if id === 'maze-draw'}
    <rect x="6" y="10" width="40" height="40" rx="6" fill="#fff" />
    <path d="M6 23h40M6 37h40M19 10v40M33 10v40" stroke-width="2" />
    <rect x="19" y="23" width="14" height="14" fill={look.tint} stroke-width="2" />
    <rect x="33" y="37" width="13" height="13" fill={look.deep} stroke-width="2" />
    <path d="M38 44 55 18l5 4-17 25-7 3Z" fill="#ffd36b" />
    <path d="m53 21 5 4" />
  {:else if id === 'paper'}
    <path d="M10 14h38v38a6 6 0 0 1-6 6H14a6 6 0 0 1-4-6Z" fill="#fff" />
    <path d="M48 24h8v28a6 6 0 0 1-12 0" fill={look.tint} />
    <rect x="16" y="20" width="14" height="12" rx="2" fill={look.deep} stroke-width="2.5" />
    <path d="M35 21h7m-7 6h7M16 39h26m-26 7h20" stroke-width="2.5" />
  {:else if id === 'lighthouse'}
    <path d="M6 22 18 26M58 22 46 26" stroke={look.deep} />
    <path d="M24 14h16l-2 8H26Z" fill={look.deep} />
    <path d="M32 6v8" />
    <path d="M26 22h12l4 30H22Z" fill="#fff" />
    <path d="M24.5 32h15M23.3 42h17.4" stroke="#ee5a4f" stroke-width="5" />
    <path d="M14 56h36" />
    <path d="M23 7h18" stroke={look.deep} stroke-width="2" />
  {:else if id === 'notes'}
    <rect x="6" y="16" width="52" height="36" rx="6" fill="#fff" />
    <path d="m6 20 26 18 26-18" fill={look.tint} />
    <path
      d="M32 33c-6-5-10-8-10-12a5 5 0 0 1 10-1 5 5 0 0 1 10 1c0 4-4 7-10 12Z"
      fill={look.deep}
      stroke-width="2.5"
      transform="translate(0 -12)"
    />
  {:else if id === 'relay'}
    <path d="M32 16c-8-5-16-6-24-4v38c8-2 16-1 24 4 8-5 16-6 24-4V12c-8-2-16-1-24 4Z" fill="#fff" />
    <path d="M32 16v38" />
    <path d="M13 22h12m-12 7h12m-12 7h9" stroke-width="2.5" />
    <path d="M40 12v20l4-3 4 3V11" fill={look.deep} stroke-width="2.5" />
    <path d="M39 38h11m-11 7h8" stroke-width="2.5" />
  {:else if id === 'seasons'}
    <path d="M6 8h52" />
    <path d="M10 8l6 12 6-12m6 0 4 9 4-9m6 0 6 12 6-12" fill={look.tint} stroke-width="2.5" />
    <circle cx="32" cy="40" r="15" fill="#ffd36b" />
    <path
      d="m32 30 3 6.2 6.8 1-5 4.8 1.2 6.8-6-3.2-6 3.2 1.2-6.8-5-4.8 6.8-1Z"
      fill={look.deep}
      stroke-width="2"
    />
  {:else if id === 'postoffice'}
    <path d="M27 6h10v8l4 6v32a6 6 0 0 1-6 6h-6a6 6 0 0 1-6-6V20l4-6Z" fill={look.tint} />
    <path d="M26 6h12" stroke-width="4" />
    <rect x="24" y="28" width="16" height="12" rx="2" fill="#fff" transform="rotate(-8 32 34)" />
    <path d="m25 30 7 5 7-6" stroke-width="2" transform="rotate(-8 32 34)" />
    <path d="M6 56q6-4 12 0m28 0q6-4 12 0" stroke={look.deep} />
  {:else if id === 'shadow-lab'}
    <path d="M12 21h8l2 14H10Z" fill="#ffd36b" />
    <circle cx="16" cy="19" r="3.5" fill={look.deep} />
    <path d="M10 47h12M16 35v12" />
    <path d="M22 25l26-10M22 32l26 14" stroke={look.deep} stroke-width="2" stroke-dasharray="3 3" />
    <ellipse cx="34" cy="31" rx="6" ry="4" fill={look.tint} />
    <path d="m28 31-4-3v6Z" fill={look.deep} stroke-width="2.2" />
    <rect x="48" y="12" width="8" height="40" rx="3" fill="#fff" />
    <ellipse cx="52" cy="31" rx="2.5" ry="9" fill="#2a2838" stroke="none" />
  {:else if id === 'proofread'}
    <rect x="8" y="10" width="32" height="38" rx="5" fill={look.tint} />
    <path d="M14 19h18M14 26h14" stroke-width="2.5" />
    <rect x="18" y="16" width="32" height="40" rx="5" fill="#fff" />
    <path d="M24 25h20M24 33h12" stroke-width="2.5" />
    <rect x="24" y="39" width="13" height="8" rx="2" fill="#ffd36b" stroke-width="2" />
    <circle cx="46" cy="43" r="9" fill={look.tint} />
    <path d="m52 50 5 5" stroke-width="4" />
    <path d="m42 43 3 3 5-6" stroke={look.deep} stroke-width="2.5" />
  {:else if id === 'route-book'}
    <rect x="8" y="10" width="48" height="44" rx="7" fill={look.tint} />
    <rect x="13" y="15" width="38" height="34" rx="4" fill="#fff" stroke-width="2.5" />
    <path d="M20 41V27h18v-5" stroke={look.deep} stroke-width="3" stroke-dasharray="2 5" />
    <circle cx="20" cy="41" r="3.5" fill="#ffd36b" stroke-width="2" />
    <path d="M40 28V18h7l-2 3 2 3h-7" fill={look.deep} stroke-width="2" />
    <path d="M39 45 51 33l4 4-12 12-5 1Z" fill="#ffd36b" stroke-width="2.2" />
  {:else}
    <circle cx="32" cy="32" r="22" fill={look.tint} />
    <path d="M22 34q10 10 20 0" />
  {/if}
</svg>

<style>
  .emblem {
    display: block;
    flex: none;
    overflow: visible;
  }
</style>
