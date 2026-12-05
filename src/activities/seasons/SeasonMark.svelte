<!-- 季节海报和码头旗帜共用的 48×48 图案。by AI.Coding -->
<script lang="ts">
  import type { SeasonId } from './logic';
  let { season }: { season: SeasonId } = $props();
</script>

<g stroke="var(--ink)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round">
  {#if season === 'spring'}
    <path d="M24 38v-8m0 11c-2-7 5-9 9-8-2 6-5 8-9 8Z" fill="#79cc9d" />
    <path
      d="M24 12C30 2 39 9 35 17c12 1 11 11 1 13-1 9-11 11-13 2-8 6-15-2-10-9-9-5-4-15 5-13Z"
      fill="#ffa9c5"
    />
    <circle cx="24" cy="22" r="5" fill="#ffe082" />
  {:else if season === 'summer'}
    <path
      d="M14 36C2 30 3 17 10 16c0-6 7-8 11-5 5-6 14-4 15 2 8 1 11 13 0 22l-8 5H18Z"
      fill="#9de4ea"
    />
    <path d="m18 35-7-14m12 14-2-18m7 18 7-16" fill="none" />
  {:else if season === 'autumn'}
    <path d="m19 14 5-6 5 6m-5 22v7m-3-2h6" fill="none" />
    <rect x="9" y="14" width="30" height="23" rx="11" fill="#ffbc68" />
    <path d="M24 33q-12-7 0-15 10 9 0 15Z" fill="#fff2a4" />
  {:else}
    <path d="M24 5l6 11 13 2-9 9 2 13-12-6-12 6 2-13-9-9 13-2Z" fill="#ffe082" />
    <path d="M20 23h.1m8 0h.1m-7 4q3 3 6 0" fill="none" />
  {/if}
</g>
