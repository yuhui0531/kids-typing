<!-- 英文和中文课共用暂停操作，恢复窗口后仍须确认继续。by AI.Coding -->
<script lang="ts">
  import { MediaQuery } from 'svelte/reactivity';
  import { DESKTOP_QUERY } from '../../desktop';
  import ModalSheet from './ModalSheet.svelte';

  let {
    hasInput,
    onResume,
    onRestart,
    onBack,
  }: {
    hasInput: boolean;
    onResume: () => void;
    onRestart: () => void;
    onBack: () => void;
  } = $props();
  const viewport = new MediaQuery(DESKTOP_QUERY);
</script>

<ModalSheet
  open={viewport.current}
  title="休息一下 ☕"
  subtitle="先歇一会儿，随时可以接着练"
  onClose={onResume}
>
  {#if hasInput}<p class="muted">回地图后，下次会从头开始。</p>{/if}
  <div class="actions">
    <button type="button" class="cap btn primary" onclick={onResume} data-modal-focus>
      继续练习
    </button>
    <button type="button" class="cap btn" onclick={onRestart}>这局重来</button>
    <button type="button" class="cap btn" onclick={onBack}>回地图</button>
  </div>
</ModalSheet>

<style>
  p {
    margin: 0;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 10px;
  }
  .actions .btn {
    min-height: 44px;
  }
</style>
