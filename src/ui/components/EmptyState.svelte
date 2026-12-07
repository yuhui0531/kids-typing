<!-- 通用空状态容器：暖纸虚线框 + 线描图标/自定义插画 + 标题与引导语 + 操作位 -->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import Icon, { type IconName } from './Icon.svelte';

  let {
    icon,
    title,
    hint,
    compact = false,
    art,
    action,
  }: {
    icon?: IconName;
    title?: string;
    hint?: string;
    compact?: boolean;
    art?: Snippet;
    action?: Snippet;
  } = $props();
</script>

<div class="empty-state" class:compact>
  {#if art}
    {@render art()}
  {:else if icon}
    <span class="empty-ico"><Icon name={icon} size={compact ? 24 : 28} /></span>
  {/if}
  {#if title}<b class="empty-title">{title}</b>{/if}
  {#if hint}<p class="ptip empty-hint">{hint}</p>{/if}
  {#if action}
    <div class="empty-action">{@render action()}</div>
  {/if}
</div>

<style>
  .empty-state {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 6px;
    padding: 28px 16px;
    border-radius: 16px;
    background: var(--paper);
    border: 2px dashed color-mix(in srgb, var(--ink) 20%, transparent);
    color: var(--ink-soft);
    text-align: center;
  }
  .empty-state.compact {
    flex-direction: row;
    flex-wrap: wrap;
    gap: 10px;
    padding: 18px 16px;
  }
  .empty-ico {
    display: inline-grid;
    place-items: center;
    color: var(--ink-soft);
  }
  .empty-title {
    font-size: 18px;
    color: var(--ink);
  }
  .empty-hint {
    margin: 0;
    font-size: 14px;
    line-height: 1.5;
  }
  .empty-action {
    margin-top: 6px;
  }
</style>
