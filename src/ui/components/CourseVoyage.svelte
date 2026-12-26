<!-- 课程总进度含入门课，与周报正式课计数明确区分。by AI.Coding -->
<script lang="ts">
  import { vessel } from '../art/island-art';

  let { completed, total }: { completed: number; total: number } = $props();
</script>

<div
  class="voyage"
  role="progressbar"
  aria-label="课程进度"
  aria-valuenow={completed}
  aria-valuemin={0}
  aria-valuemax={total}
  aria-valuetext="已完成 {completed} 课，共 {total} 课，含入门课"
>
  <span class="log">已完成 <b>{completed} / {total}</b> 课（含入门）</span>
  <div class="route" style:--sailed="{(completed / total) * 100}%" aria-hidden="true">
    <svg class="ship" viewBox="-52 -40 82 55">
      <!-- eslint-disable-next-line svelte/no-at-html-tags -- 复用晴帆港内置小帆船 -->
      {@html vessel(0)}
    </svg>
    <svg
      class="finish"
      viewBox="0 0 40 46"
      stroke="var(--ink)"
      stroke-width="3"
      stroke-linejoin="round"
      stroke-linecap="round"
    >
      <path d="M8 41V4" />
      <path d="M8 5Q16 0 23 5T37 5V24Q30 29 23 24T8 24Z" fill="#ff795d" />
      <path d="M15 12L19 17L28 10" fill="none" stroke="#fff" />
    </svg>
  </div>
</div>

<style>
  .voyage {
    position: relative;
    display: flex;
    align-items: center;
    gap: 52px;
    width: min(70%, 980px);
    align-self: center;
    flex: none;
    padding: 8px 60px 0 0;
    margin-block: 8px clamp(18px, 4vh - 16px, 44px);
  }
  .log {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 3px 12px;
    border-radius: 14px;
    background: #fffdf8ec;
    font-size: 14px;
    font-weight: 700;
  }
  .log b {
    font: 800 18px/1.3 var(--f-num);
  }
  .route {
    flex: 1;
    position: relative;
    height: 6px;
    border-radius: 6px;
    background: radial-gradient(circle, #fff 2px, transparent 3px) 0 center / 14px 100%;
  }
  .route::before {
    content: '';
    display: block;
    width: var(--sailed);
    height: 100%;
    border-radius: inherit;
    background: #ffdf7a;
    box-shadow: 0 2px #78563366;
  }
  .ship {
    position: absolute;
    bottom: -8px;
    width: 68px;
    left: var(--sailed);
    transform: translateX(-63%);
  }
  .finish {
    position: absolute;
    left: calc(100% + 26px);
    bottom: -3px;
    width: 34px;
  }
  /* 矮窗口把高度让给七课小岛和操作栏。 */
  @media (max-height: 859px), (max-width: 979px) {
    .voyage {
      display: none;
    }
  }
</style>
