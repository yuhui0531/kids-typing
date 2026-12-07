<!-- 家长区清理家庭作品与通信条目。by AI.Coding -->
<script lang="ts">
  import { app } from '../state.svelte';
  import { ymd } from '../../engine/time';
  import type { FamilyItem } from '../../activities/types';
  import Icon from './Icon.svelte';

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

<section class="cap pcard2 cleanup-card" aria-labelledby="cleanup-title">
  <header>
    <span class="pbadge c-rose"><Icon name="trash" /></span>
    <div class="ttl" id="cleanup-title">清理家庭内容</div>
    <span class="pill">{items.length} 条</span>
  </header>
  <div class="ptip">可以按分类查看和删除全家成员创作的旧纸条、故事、小报和画图。</div>
  {#if app.familyItemNotice}<p class="ptip ok" role="status">{app.familyItemNotice}</p>{/if}
  <div class="type-pills" role="group" aria-label="内容类型">
    {#each groups as [type, label] (type)}
      <button
        type="button"
        class="cap btn small type-pill"
        aria-pressed={selected === type}
        onclick={() => (selected = type)}
      >
        {label}
      </button>
    {/each}
  </div>
  {#if items.length}
    <ul class="cleanup-list">
      {#each items as item (item.id)}
        <li class="cleanup-row">
          <div class="cleanup-meta">
            <span class="cleanup-date">{ymd(item.createdAt)}</span>
            <span class="cleanup-desc">{description(item)}</span>
          </div>
          <div class="cleanup-actions">
            {#if confirm === item.id}
              <button
                type="button"
                class="cap btn small"
                disabled={busy}
                onclick={() => (confirm = '')}
              >
                取消
              </button>
              <button
                type="button"
                class="cap btn small danger"
                disabled={busy}
                onclick={() => remove(item)}
              >
                确认删除
              </button>
            {:else}
              <button
                type="button"
                class="cap btn small"
                disabled={busy}
                onclick={() => remove(item)}
              >
                删除
              </button>
            {/if}
          </div>
        </li>
      {/each}
    </ul>
  {:else}
    <div class="empty-box">
      <Icon name="folder" size={26} />
      <span>这个分类里还没有可清理的条目</span>
    </div>
  {/if}
  {#if message}<p class="ptip" role="status">{message}</p>{/if}
</section>

<style>
  .cleanup-card {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .type-pills {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .type-pill {
    font-size: 14px;
    padding: 6px 12px;
    border-radius: 12px;
    background: var(--paper);
  }
  .type-pill[aria-pressed='true'] {
    background: var(--ring);
    color: var(--ink);
  }
  .cleanup-list {
    list-style: none;
    padding: 0;
    margin: 0;
    max-height: 24rem;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .cleanup-row {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 12px;
    justify-content: space-between;
    align-items: center;
    padding: 10px 12px;
    border-radius: 14px;
    background: var(--paper);
    border: 2px solid color-mix(in srgb, var(--ink) 16%, transparent);
  }
  .cleanup-meta {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    flex: 1;
  }
  .cleanup-date {
    font-size: 12px;
    font-weight: 700;
    color: var(--ink-soft);
  }
  .cleanup-desc {
    font-size: 15px;
    font-weight: 600;
    overflow-wrap: anywhere;
  }
  .cleanup-actions {
    display: flex;
    gap: 6px;
    align-items: center;
  }
  .cleanup-actions .btn {
    min-height: 36px;
    font-size: 14px;
    padding: 6px 12px;
  }
  .empty-box {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 8px;
    padding: 26px 16px;
    border-radius: 16px;
    background: var(--paper);
    border: 2px dashed color-mix(in srgb, var(--ink) 20%, transparent);
    color: var(--ink-soft);
    font-size: 14px;
    text-align: center;
  }
</style>
