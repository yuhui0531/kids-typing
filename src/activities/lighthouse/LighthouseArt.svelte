<!-- 四段灯塔和点亮后的航标。by AI.Coding -->
<script lang="ts">
  let { week, stage, lit }: { week: string; stage: number; lit: boolean } = $props();
  // 周主题仍然轮换，用码头色板给塔身刷不同颜色。
  const colors = ['var(--act-deep)', 'var(--sea)', 'var(--good)', 'var(--bad)', 'var(--ring)'];
  const paint = $derived(colors[(Number(week.slice(-2)) - 1) % colors.length] ?? colors[0]);
</script>

<svg viewBox="0 0 360 222" aria-hidden="true">
  <rect width="360" height="222" rx="18" fill="var(--act-tint)" />
  <g stroke="var(--ink)" stroke-width="3" stroke-linejoin="round" stroke-linecap="round">
    <circle cx="77" cy="63" r="22" fill="var(--ring)" />
    <path d="M24 95h28m-19-8h33m236-26h28m-48-10h37" stroke="var(--card)" stroke-width="5" />
    <path
      d="M0 167q25 6 46 0t45 0t45 0t46 0t45 0t45 0t45 0t43 0v55H0Z"
      fill="var(--sea)"
      stroke="none"
    />
    <path
      d="M20 188q13-7 27 0m241 4q15-8 32 0m-270 14q17-7 34 0m185 0q14-7 29 0"
      stroke="var(--ink)"
      opacity=".48"
      fill="none"
    />
    <path d="M84 195q15-20 37-17l15-17h88l17 17q23-3 35 17Z" fill="var(--paper-2)" />
    <path d="m102 195 19-9h115l20 9" stroke="var(--act-deep)" fill="none" />
    {#if !lit && stage === 0}
      <!-- 虚线轮廓是待建位置，真实塔身仍随建造阶段显示。 -->
      <path
        d="M128 182v-12h14l13-75h-4V66h-8l37-28 37 28h-8v29h-4l13 75h14v12Z"
        fill="var(--card)"
        fill-opacity=".5"
        stroke="var(--act-deep)"
        stroke-dasharray="5 6"
      />
      <path d="M155 95h50m-56 41h62" stroke="var(--act-deep)" stroke-dasharray="5 6" />
      <path d="M88 186h28v-9H88Zm6-9h22v-9H94Z" fill="var(--ring)" />
    {/if}
    {#if stage >= 1 || lit}
      <path d="M128 170h104v12H128Z" fill="var(--ring)" />
      <path d="M142 170l6-34h64l6 34Z" fill="var(--card)" />
      <path d="M172 170v-13a8 8 0 0 1 16 0v13" fill={paint} />
    {/if}
    {#if stage >= 2 || lit}
      <path d="M148 136l7-41h50l7 41Z" fill={paint} />
      <path d="M173 112h14v12h-14Z" fill="var(--card)" />
    {/if}
    {#if stage >= 3 || lit}
      <path d="M151 95V66h58v29Z" fill={lit ? 'var(--ring)' : 'var(--card)'} />
      <path d="M170 67v27m20-27v27m-47 0h74" fill="none" />
    {/if}
    {#if stage >= 4 || lit}
      <path d="m143 67 37-28 37 28Z" fill={paint} />
      <circle cx="180" cy="37" r="4" fill="var(--ring)" />
    {/if}
    {#if lit}
      <path d="m224 77 112-35v51l-112-8Z" fill="#fff3a9" stroke="none" opacity=".85" />
      <path d="m120 81-31 8m36-19L99 56m169 43h12m-6-6v12" stroke="#fff8cf" fill="none" />
    {/if}
  </g>
</svg>

<style>
  svg {
    width: 100%;
    display: block;
  }
</style>
