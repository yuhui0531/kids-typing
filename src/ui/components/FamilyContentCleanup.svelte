<!-- 家长区清理家庭作品与通信条目。by AI.Coding -->
<script lang="ts">
  import { app } from '../state.svelte';
  import { ymd } from '../../engine/time';
  import type { FamilyItem } from '../../activities/types';

  const groups = [
    ['note', '家庭纸条'],
    ['relay', '接力故事'],
    ['creation', '群岛小报'],
    ['maze-pattern', '迷宫画图'],
    ['memory', '灯塔纪念'],
  ] as const;
  let selected = $state<string>('note');
  let items = $state.raw<FamilyItem[]>([]);
  let confirm = $state('');
  let message = $state('');
  let busy = $state(false);

  $effect(() => {
    const type = selected;
    const repo = app.repo;
    void app.dataRev;
    items = [];
    confirm = '';
    let current = true;
    void repo?.listFamilyItems(type).then(
      (rows) => {
        if (current) items = rows.sort((a, b) => a.createdAt - b.createdAt);
      },
      () => {
        if (current) message = '暂时无法读取家庭内容。';
      },
    );
    return () => {
      current = false;
    };
  });

  /** 预览类型各异，优先显示标题或正文。 */
  function description(item: FamilyItem) {
    const data = item.json;
    if (!data || typeof data !== 'object' || Array.isArray(data)) return item.id.slice(-8);
    const label = data.title ?? data.text ?? data.code;
    return typeof label === 'string' ? label.slice(0, 50) : item.id.slice(-8);
  }

  /** PIN 有效时允许清理同一家庭里其他成员的旧条目。 */
  async function remove(item: FamilyItem) {
    if (busy || !app.pinOk) return;
    if (confirm !== item.id) {
      confirm = item.id;
      return;
    }
    busy = true;
    try {
      await app.saveFamilyItem({ id: item.id, type: item.type, json: null, deleted: true });
      message = '已清理，联网后会同步给家人。';
    } catch {
      message = '暂时无法清理，请重试。';
    } finally {
      busy = false;
    }
  }
</script>

<details class="cap pcard2">
  <summary>清理家庭内容</summary>
  {#if app.familyItemNotice}<p role="status">{app.familyItemNotice}</p>{/if}
  <label>
    内容类型
    <select bind:value={selected}>
      {#each groups as [type, label] (type)}
        <option value={type}>{label}</option>
      {/each}
    </select>
  </label>
  {#if items.length}
    <ul>
      {#each items as item (item.id)}
        <li>
          <span>{ymd(item.createdAt)} · {description(item)}</span>
          <button class="cap btn small" disabled={busy} onclick={() => remove(item)}>
            {confirm === item.id ? '确认删除' : '删除'}
          </button>
        </li>
      {/each}
    </ul>
  {:else}
    <p>这里没有可清理的条目。</p>
  {/if}
  <p role="status">{message}</p>
</details>

<style>
  summary {
    cursor: pointer;
    min-height: 40px;
  }
  ul {
    list-style: none;
    padding: 0;
    max-height: 24rem;
    overflow-y: auto;
  }
  li {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    justify-content: space-between;
    align-items: center;
    padding: 6px 0;
  }
  li button {
    min-height: 36px;
  }
</style>
