<!-- 家庭内容被拒后，只给当前作者查看和处理本机原文。by AI.Coding -->
<script lang="ts">
  import type { FamilyItem, Json } from '../../activities/types';
  import type { RejectedFamilyItem } from '../../store/db';
  import { canCopyRejectedFamilyItem } from '../../store/family-item-recovery';
  import type { Repo } from '../../store/repo';
  import { app } from '../state.svelte';

  let { types, parentOnly = false }: { types: readonly string[]; parentOnly?: boolean } = $props();
  let loaded = $state.raw<{
    repo: Repo;
    familyId: string;
    memberId: string;
    rows: RejectedFamilyItem[];
  }>();
  let confirming = $state('');
  let busy = $state(false);
  let notice = $state('');
  let error = $state('');
  let refresh = $state(0);
  const allowed = $derived(!parentOnly || app.pinOk);
  const rows = $derived(
    allowed &&
      loaded?.repo === app.repo &&
      loaded?.familyId === app.family?.id &&
      loaded?.memberId === app.profile?.id
      ? (loaded?.rows ?? [])
      : [],
  );

  $effect(() => {
    const repo = app.repo;
    const familyId = app.family?.id;
    const memberId = app.profile?.id;
    const rejected = app.syncItems.rejected;
    const acceptedTypes = types;
    void app.dataRev;
    void refresh;
    if (!allowed || !repo || !familyId || !memberId || !rejected) {
      loaded = undefined;
      return;
    }
    let live = true;
    void repo.listRejectedFamilyItems(memberId).then(
      (items) => {
        if (!live) return;
        loaded = {
          repo,
          familyId,
          memberId,
          rows: items.filter(
            ({ item }) =>
              item.familyId === familyId &&
              item.memberId === memberId &&
              acceptedTypes.includes(item.type),
          ),
        };
        error = '';
      },
      () => {
        if (live) error = '暂时无法读取本机草稿。';
      },
    );
    return () => (live = false);
  });

  const keyOf = (item: FamilyItem) => `${item.familyId}:${item.memberId}:${item.id}:${item.ver}`;

  function asObject(value: Json) {
    return value && typeof value === 'object' && !Array.isArray(value) ? value : undefined;
  }

  function preview(item: FamilyItem) {
    const source = asObject(item.json);
    if (item.type === 'pack' && Array.isArray(source?.cards)) {
      const cards = source.cards.map((card) => {
        if (typeof card === 'string') return card;
        const fields = asObject(card);
        return fields ? [fields.q, fields.a, fields.hint].filter(Boolean).join(' · ') : '';
      });
      return [source.title, ...cards].filter(Boolean).join('\n');
    }
    const text = [source?.title, source?.text, source?.note, source?.code].filter(
      (value): value is string => typeof value === 'string' && !!value,
    );
    return text.length ? text.join('\n') : JSON.stringify(item.json, null, 2);
  }

  function explanation(reason: string) {
    if (reason === 'family item conflict') return '另一台设备已保存这个版本。';
    if (reason === 'family item removed') return '云端原件已移除。';
    if (reason === 'note already answered') return '这张纸条已有回执。';
    if (reason === 'drawing already exists') return '图册已有相同的作品。';
    return '这份内容未通过同步校验。';
  }

  async function copyOriginal(item: FamilyItem) {
    if (!rows.some((row) => row.item === item)) return;
    try {
      await navigator.clipboard.writeText(preview(item));
      notice = '已复制原文。';
    } catch {
      notice = '可以选中上方原文并复制。';
    }
  }

  async function resolve(item: FamilyItem, action: 'copy' | 'discard') {
    if (busy || !allowed || !rows.some((row) => row.item === item)) return;
    busy = true;
    notice = error = '';
    try {
      if (await app.resolveFamilyItem(item, action)) {
        notice = action === 'copy' ? '已另存副本，等待同步。' : '已放弃这份本机草稿。';
        confirming = '';
      } else {
        notice =
          action === 'copy' ? '暂时不能另存，请核对内容和当前档案。' : '草稿有变化，请重新选择。';
        refresh++;
      }
    } catch {
      notice = '暂时无法处理，原文仍保存在本机。';
    } finally {
      busy = false;
    }
  }
</script>

{#if rows.length}
  <details class="local-drafts">
    <summary>未同步的本机草稿 · {rows.length} 份</summary>
    <ul>
      {#each rows as { item, reason } (keyOf(item))}
        <li>
          <p>{explanation(reason)}</p>
          {#if item.type === 'note'}
            {@const to = asObject(item.json)?.to}
            {@const recipient = app.profiles.find((person) => person.id === to)}
            {#if recipient}<p>收件人 {recipient.name || '家人'}</p>{/if}
          {/if}
          <pre>{preview(item)}</pre>
          <div class="draft-actions">
            {#if confirming === keyOf(item)}
              <span>放弃后，本机草稿原文会清除。</span>
              <button
                type="button"
                class="cap btn small"
                disabled={busy}
                onclick={() => (confirming = '')}
              >
                取消
              </button>
              <button
                type="button"
                class="cap btn small danger"
                disabled={busy}
                onclick={() => resolve(item, 'discard')}
              >
                确认放弃
              </button>
            {:else}
              {#if canCopyRejectedFamilyItem(item)}
                <button
                  type="button"
                  class="cap btn small primary"
                  disabled={busy}
                  onclick={() => resolve(item, 'copy')}
                >
                  {item.type === 'note' ? '另存为新纸条' : '另存为副本'}
                </button>
              {/if}
              <button
                type="button"
                class="cap btn small"
                disabled={busy}
                onclick={() => copyOriginal(item)}
              >
                复制原文
              </button>
              <button
                type="button"
                class="cap btn small"
                disabled={busy}
                onclick={() => (confirming = keyOf(item))}
              >
                放弃草稿
              </button>
            {/if}
          </div>
        </li>
      {/each}
    </ul>
  </details>
{/if}
{#if error && allowed}
  <p role="alert">
    {error} <button type="button" class="cap btn small" onclick={() => refresh++}>重试</button>
  </p>
{/if}
{#if notice && allowed}<p role="status">{notice}</p>{/if}

<style>
  .local-drafts {
    width: min(100%, 680px);
    padding: 12px 14px;
    border: 1px solid color-mix(in srgb, var(--ink) 20%, transparent);
    border-radius: 14px;
    background: var(--card);
    text-align: left;
  }
  summary {
    cursor: pointer;
    font-weight: 700;
  }
  ul {
    margin: 8px 0 0;
    padding: 0;
    list-style: none;
  }
  li + li {
    border-top: 1px solid color-mix(in srgb, var(--ink) 20%, transparent);
    margin-top: 12px;
    padding-top: 12px;
  }
  p {
    margin-block: 6px;
  }
  pre {
    max-height: 220px;
    overflow: auto;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .draft-actions {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
  }
</style>
