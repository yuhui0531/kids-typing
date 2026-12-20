<script lang="ts">
  import { badgeIllustrations } from '../art/badges';

  let { id, size = 64, earned = true }: { id: string; size?: number; earned?: boolean } = $props();

  const instance = $props.id();
  const art = $derived(badgeIllustrations[id]);
</script>

{#if art}
  {@const [ink, rimLight, rimDark, enamelLight, enamelDark] = art.colors}
  <svg
    class="badge-art"
    class:unearned={!earned}
    data-badge-art={id}
    viewBox="0 0 96 96"
    width={size}
    height={size}
    aria-hidden="true"
    fill="none"
    stroke-linecap="round"
    stroke-linejoin="round"
  >
    <defs>
      <linearGradient id="{instance}-metal" x2="28%" y2="100%">
        <stop stop-color={rimLight} />
        <stop offset=".39" stop-color={rimDark} />
        <stop offset=".54" stop-color={rimLight} />
        <stop offset="1" stop-color={rimDark} />
      </linearGradient>
      <linearGradient id="{instance}-enamel" x2="40%" y2="100%">
        <stop stop-color={enamelLight} />
        <stop offset="1" stop-color={enamelDark} />
      </linearGradient>
      <linearGradient id="{instance}-bevel" x2="55%" y2="100%">
        <stop stop-color="#fff" stop-opacity=".8" />
        <stop offset=".48" stop-color="#fff" stop-opacity="0" />
        <stop offset="1" stop-color={ink} stop-opacity=".53" />
      </linearGradient>
    </defs>
    <path d={art.outline} transform="translate(0 2.4)" fill={ink} opacity=".28" />
    <path d={art.outline} fill="url(#{instance}-metal)" stroke={ink} stroke-width="2.6" />
    <path
      d={art.outline}
      transform="translate(4 4) scale(.9167)"
      stroke="url(#{instance}-bevel)"
      stroke-width="1.5"
    />
    <path
      d={art.outline}
      transform="translate(8.2 8.2) scale(.8292)"
      fill="url(#{instance}-enamel)"
      stroke={ink}
      stroke-opacity=".56"
      stroke-width="2"
    />
    <g fill="none" stroke={ink} stroke-width="2.6">
      <!-- eslint-disable-next-line svelte/no-at-html-tags -->
      {@html art.motif}
    </g>
  </svg>
{/if}

<style>
  .badge-art {
    display: block;
    flex: none;
  }

  .unearned {
    filter: saturate(0.16);
    opacity: 0.64;
  }
</style>
