<!-- 币名由旁边的文字或价格说明提供，避免读屏时重复播报。 -->
<script lang="ts">
  import shell from '../art/shell-coin.webp';

  let { size = 20 }: { size?: number } = $props();
</script>

<img class="shell-coin" src={shell} alt="" width={size} height={size} draggable="false" />

<style>
  .shell-coin {
    flex: none;
    vertical-align: middle;
  }
</style>
