<script lang="ts">
  import ModalSheet from './ModalSheet.svelte';

  let {
    open,
    message,
    onClose,
    onDiscard,
  }: {
    open: boolean;
    message: string;
    onClose: () => void;
    onDiscard: () => void;
  } = $props();
</script>

<ModalSheet {open} title="放弃这份草稿？" {onClose}>
  <p>{message}</p>
  <div class="popup-decisions">
    <button type="button" class="cap btn small primary" data-modal-focus onclick={onClose}>
      继续编辑
    </button>
    <button type="button" class="cap btn small danger" onclick={onDiscard}>放弃草稿</button>
  </div>
</ModalSheet>
