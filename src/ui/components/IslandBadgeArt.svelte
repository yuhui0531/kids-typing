<!-- 海岛徽章 64×64 独立手绘 SVG 插画（暖纸墨线 3px 圆角、平涂色块，按轮廓一眼辨认） -->
<script lang="ts">
  let {
    id,
    size = 64,
    earned = true,
  }: {
    id: string;
    size?: number;
    earned?: boolean;
  } = $props();
</script>

<svg
  class="island-badge-art"
  class:unearned={!earned}
  data-badge-art={id}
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
  {#if id === 'island-shell-postman'}
    <!-- 两盒相对的贝壳 -->
    <rect x="6" y="14" width="24" height="36" rx="5" fill="#ffdcd2" />
    <rect x="34" y="14" width="24" height="36" rx="5" fill="#bfe6f2" />
    <path d="M12 36c0-8 5-14 12-14v20c-7 0-12-3-12-6Z" fill="#ff7b6b" />
    <path d="M24 32h-9M24 27l-7 3M24 37l-7-1" stroke-width="2.2" />
    <path d="M52 36c0-8-5-14-12-14v20c7 0 12-3 12-6Z" fill="#3a9bef" />
    <path d="M40 32h9M40 27l7 3M40 37l7-1" stroke-width="2.2" />
  {:else if id === 'island-explorer'}
    <!-- 三角小船旗 -->
    <path d="M16 10v38" />
    <path d="M16 12l32 10-32 11Z" fill="#ffbe2e" />
    <path d="M16 19l18 3.5L16 27Z" fill="#ff7b6b" stroke="none" />
    <path d="M16 12l32 10-32 11Z" />
    <path d="M10 47h44l-5 8H15Z" fill="#3a9bef" />
    <path d="M8 57q8-4 16 0t16 0 16 0" stroke="#3a9bef" stroke-width="2.6" />
  {:else if id === 'island-light-observer'}
    <!-- 灯与小鱼影子 -->
    <rect x="7" y="25" width="9" height="16" rx="3" fill="#ffbe2e" />
    <path d="M16 27l7-3v18l-7-3Z" fill="#fffdf8" />
    <path d="M24 27l18-9M24 39l18 9" stroke="#ffbe2e" stroke-width="2.2" stroke-dasharray="3 3" />
    <path d="M25 33c3-4 8-4 10 0-2 4-7 4-10 0Zm0 0-3-3v6Z" fill="#ff7b6b" />
    <rect x="43" y="11" width="14" height="42" rx="4" fill="#ffebc9" />
    <path d="M46 32c2-7 8-7 10 0-2 7-8 7-10 0Zm0 0-2-5v10Z" fill="#2a2838" stroke="none" />
  {:else if id === 'island-shadow-transfer'}
    <!-- 两种轮廓一束光 -->
    <path d="M8 32L52 12v40Z" fill="#fff0b5" stroke="none" />
    <path d="M8 32l44-20M8 32l44 20" stroke="#ffbe2e" stroke-width="2.4" />
    <circle cx="10" cy="32" r="5" fill="#ffbe2e" />
    <!-- 轮廓1：贝壳轮廓 -->
    <path d="M26 24c0-5 4-9 9-9s9 4 9 9c0 3-2 6-5 7H31c-3-1-5-4-5-7Z" fill="#ae95f0" />
    <!-- 轮廓2：小鱼轮廓 -->
    <path d="M29 44c3-4 9-4 13 0-4 4-10 4-13 0Zm0 0-4-3v6Z" fill="#3fbf84" />
    <line x1="54" y1="10" x2="54" y2="54" />
  {:else if id === 'island-number-lens'}
    <!-- 放大镜里的数字 -->
    <circle cx="28" cy="27" r="18" fill="#bfe6f2" />
    <circle cx="28" cy="27" r="13" fill="#fffdf8" stroke-width="2.4" />
    <path d="M41 40l14 14" stroke-width="5" />
    <path d="M41 40l14 14" stroke="#3a9bef" stroke-width="2.4" />
    <!-- 清晰可辨的数字 3 与对勾 -->
    <path d="M22 21h7l-4 5c4 0 5 6 0 7h-4" stroke="#2a2838" stroke-width="2.8" />
    <path d="M32 30l3 3 5-6" stroke="#2fae6b" stroke-width="2.8" />
  {:else if id === 'island-meaning-detective'}
    <!-- 双面消息牌 -->
    <rect x="8" y="11" width="28" height="24" rx="5" fill="#fffdf8" />
    <rect x="28" y="25" width="28" height="24" rx="5" fill="#bfe6f2" />
    <path d="M14 19h14M14 26h10" stroke="#ff7b6b" stroke-width="2.8" />
    <path d="M34 33h14M34 40l4 3 7-6" stroke="#2fae6b" stroke-width="2.8" />
    <path d="M22 35v17M42 49v7" />
    <path d="M40 13l5 4-5 4" stroke="#3a9bef" stroke-width="2.5" />
  {:else if id === 'island-route-fixer'}
    <!-- 带铅笔的航线图 -->
    <rect x="8" y="10" width="40" height="44" rx="6" fill="#fffdf8" />
    <path d="M15 44V28h14V18h10" stroke="#3a9bef" stroke-dasharray="4 4" stroke-width="3" />
    <circle cx="15" cy="44" r="3.5" fill="#ff7b6b" />
    <circle cx="39" cy="18" r="4" fill="#3fbf84" />
    <path d="M37 45 53 23l5 4-16 22-7 3Z" fill="#ffbe2e" />
    <path d="M50 27l5 4" stroke-width="2.4" />
  {:else if id === 'island-route-author'}
    <!-- 有签章的航海册 -->
    <path
      d="M32 16c-7-4-15-5-23-3v36c8-2 16-1 23 3 7-4 15-5 23-3V13c-8-2-16-1-23 3Z"
      fill="#fffdf8"
    />
    <path d="M32 16v36" />
    <path d="M14 23h12M14 30h12M14 37h9" stroke="#3a9bef" stroke-width="2.5" />
    <circle cx="44" cy="31" r="7" fill="#ff7b6b" />
    <path d="M41 37l-2 9 5-3 5 3-2-9" fill="#ffbe2e" stroke-width="2.2" />
  {:else}
    <circle cx="32" cy="32" r="20" fill="#ffbe2e" />
    <path d="M24 32l6 6 11-12" />
  {/if}
</svg>

<style>
  .island-badge-art {
    display: block;
    flex: none;
    overflow: visible;
  }
  .island-badge-art.unearned {
    filter: grayscale(1);
    opacity: 0.45;
  }
</style>
