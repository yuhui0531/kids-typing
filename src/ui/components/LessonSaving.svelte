<!-- 成绩立即写入。快速结算时让最后一键完整回位，慢保存和保存失败仍有明确反馈。 -->
<script lang="ts">
  import { onMount } from 'svelte';
  import { focusControl } from '../../input/keyboard';

  let {
    finishing,
    saveError,
    leaveAfterSave = $bindable(false),
    onRetry,
    onBack,
  }: {
    finishing: boolean;
    saveError: string;
    leaveAfterSave: boolean;
    onRetry: () => void;
    onBack: () => void;
  } = $props();

  let slow = $state(false);
  const savingResult = $derived(finishing && !saveError);
  onMount(() => {
    const timer = setTimeout(() => (slow = true), 300);
    return () => clearTimeout(timer);
  });
</script>

{#if !finishing || slow || saveError}
  <!-- 慢写入只显示状态，保留整页遮挡和 inert，不反复暂停、恢复下层动效。 -->
  <div class="veil" class:on={!savingResult} class:saving-result={savingResult}>
    <div class="cap sheet" role={saveError ? 'alert' : 'status'}>
      <div class="big">
        {saveError || (leaveAfterSave ? '保存完成后将返回地图…' : '正在保存到本机…')}
      </div>
      {#if finishing && !leaveAfterSave}
        <!-- 末键后还可能敲空格或回车，保留 Tab 导航，不自动把焦点移到跳过成绩的按钮。 -->
        <button class="cap btn" onclick={() => (leaveAfterSave = true)}> 保存后回地图 </button>
      {/if}
      {#if saveError}
        <div class="pause-actions">
          <button class="cap btn primary" onclick={onRetry} use:focusControl>重新保存</button>
          <button class="cap btn" onclick={onBack}>先回地图</button>
        </div>
      {/if}
    </div>
  </div>
{/if}

<style>
  .veil.saving-result {
    display: grid;
  }
  .pause-actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 10px;
    width: 100%;
  }
  .pause-actions .btn {
    min-height: 44px;
  }
</style>
