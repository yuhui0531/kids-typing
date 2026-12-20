<script lang="ts">
  import type { KeycapId } from '../../engine/individual-keycaps';
  import { individualKeycapArt } from '../art/individual-keycaps';

  let { design, cap = false }: { design: KeycapId; cap?: boolean } = $props();
  const art = $derived(individualKeycapArt[design]);
</script>

<svg viewBox={cap ? '0 0 68 66' : '0 0 48 48'} style:color={art.ink} aria-hidden="true">
  {#if cap}
    <rect
      x="5"
      y="5"
      width="58"
      height="57"
      rx="13"
      fill={art.side}
      stroke={art.ink}
      stroke-width="2"
    />
    <rect
      x="9"
      y="6"
      width="50"
      height="49"
      rx="10"
      fill={art.top}
      stroke={art.ink}
      stroke-width="1.6"
    />
    <path
      d="M14 16q0-5 6-5h27"
      fill="none"
      stroke="#fff"
      stroke-opacity=".68"
      stroke-width="1.8"
      stroke-linecap="round"
    />
  {/if}
  <g
    transform={cap ? 'translate(13 9) scale(.875)' : undefined}
    stroke="currentColor"
    stroke-width="1.8"
    stroke-linecap="round"
    stroke-linejoin="round"
  >
    <!-- eslint-disable-next-line svelte/no-at-html-tags -- fixed motif artwork -->
    {@html art.motif}
  </g>
</svg>

<style>
  svg {
    display: block;
    width: 100%;
    height: 100%;
  }
</style>
