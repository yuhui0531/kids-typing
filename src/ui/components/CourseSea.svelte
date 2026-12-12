<!-- 海岛航线的天空、远景和海面。地平线随当前主题变化。by AI.Coding -->
<script lang="ts">
  import { skyline, vessel } from '../art/island-art';
  let { theme }: { theme: number } = $props();
  const id = $props.id();
</script>

<div aria-hidden="true" class="ocean">
  <div class="sky">
    <svg
      viewBox="0 0 960 112"
      preserveAspectRatio={theme === 0 || theme === 2 || theme === 3 ? 'xMidYMid meet' : 'none'}
    >
      <!-- eslint-disable-next-line svelte/no-at-html-tags -- 复用内置试装间天空 -->
      {@html skyline(theme, id)}
    </svg>
    <svg viewBox="0 0 1200 90" preserveAspectRatio="none">
      <path
        d="M0 30Q35 8 80 48T160 65Q212 38 265 79L0 90ZM1200 32Q1178 54 1141 48T1090 55Q1060 80 1040 69T949 80L1200 90Z"
        fill="var(--sea-2)"
        opacity=".78"
      />
      <path
        d="M0 69Q58 75 123 72T298 79Q368 82 460 75T700 78Q848 86 953 75T1200 72V90H0Z"
        fill="var(--sea)"
      />
    </svg>
    <svg class="boat" viewBox="-36 -40 72 55">
      <!-- eslint-disable-next-line svelte/no-at-html-tags -- 只渲染内置小船或贴纸 -->
      {@html vessel(theme)}
    </svg>
  </div>
  <svg class="water">
    <defs>
      <pattern id="{id}-waves" width="324" height="169" patternUnits="userSpaceOnUse">
        <g stroke="white" fill="none" stroke-linecap="round" opacity=".59" stroke-width="3">
          <path d="M48 34q7 7 14 0t14 0M143 104q6 5 12 0q6 5 12 0M282 62h12m5 0h3M9 145h24m6 0h5" />
          <path d="M250 144v10m-5 -5h10M92 85h2" />
        </g>
      </pattern>
    </defs>
    <rect width="100%" height="100%" fill="url(#{id}-waves)" />
  </svg>
</div>

<style>
  .ocean {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }
  .sky {
    position: relative;
    height: var(--sky-height);
    background: var(--sky);
  }
  svg {
    position: absolute;
    width: 100%;
    height: 100%;
    inset: 0;
  }
  .boat {
    inset: auto auto 0 17%;
    width: 5%;
    height: 48%;
  }
  .water {
    top: var(--sky-height);
  }
</style>
