<!-- 家长区自制卡包，保留未提交草稿并逐行校对。by AI.Coding -->
<script lang="ts">
  import { tick } from 'svelte';
  import { app } from '../../ui/state.svelte';
  import RejectedFamilyDrafts from '../../ui/components/RejectedFamilyDrafts.svelte';
  import type { FamilyItem, Json } from '../types';
  import { cardsActivity, familyPackInfo, isPackAnswer, isValidPackJson } from './logic';
  import {
    SAMPLES,
    copyPack,
    inferPackMode,
    inspectCards,
    newPackDraft,
    type PackDraft,
    type PackIssue,
  } from './parse';

  const limit = cardsActivity.familyItems!.pack!;
  const MAX_BYTES = limit.maxBytes!;
  const samples = [
    ['en', '英语单词表'],
    ['poetry', '古诗下一句'],
    ['words', '生词听写'],
  ] as const;
  let { draft = $bindable(newPackDraft()) }: { draft?: PackDraft } = $props();
  let packs = $state.raw<FamilyItem[]>([]);
  let expanded = $state(false);
  let loadFailed = $state(false);
  let loaded = $state(false);
  let refresh = $state(0);
  let source = $state<HTMLTextAreaElement>();
  let confirm: HTMLDialogElement;
  let incoming = $state.raw<PackDraft>();
  let deleting = $state.raw<FamilyItem>();

  $effect(() => {
    const repo = app.repo;
    void app.dataRev;
    void refresh;
    if (!repo) return;
    let live = true;
    void repo
      .listFamilyItems('pack')
      .then((list) => {
        if (!live) return;
        packs = list
          .filter((item) => !item.deleted && isValidPackJson(item.json, true))
          .sort((a, b) => b.updatedAt - a.updatedAt);
        loadFailed = false;
        loaded = true;
      })
      .catch(() => {
        if (live) loadFailed = true;
      });
    return () => (live = false);
  });

  const review = $derived(inspectCards(draft));
  const cards = $derived(review.rows.map((row) => row.card));
  const mode = $derived(draft.mode === 'auto' ? inferPackMode(cards) : draft.mode);
  const payload = $derived({ title: draft.title.trim() || '家长自制卡包', mode, cards });
  const issues = $derived<PackIssue[]>([
    ...review.issues,
    ...review.rows
      .filter((row) => !isPackAnswer(row.card.a, mode))
      .map((row) => ({
        line: row.line,
        type: 'invalid' as const,
        message: '答案不符合当前模式，请修改或切换模式',
      })),
  ]);
  const byteSize = $derived(new TextEncoder().encode(JSON.stringify(payload)).byteLength);
  const canSave = $derived(
    !draft.saving &&
      !loadFailed &&
      loaded &&
      !!app.profile &&
      app.pinOk &&
      !issues.some((issue) => issue.type !== 'duplicate') &&
      byteSize <= MAX_BYTES &&
      packs.length < limit.maxItems &&
      isValidPackJson(payload),
  );

  /** 把原始行选中，修改后重新解析；一行多张生词也能回到原文。 */
  function locate(line: number) {
    if (!source) return;
    const lines = source.value.split('\n');
    const start = lines.slice(0, line - 1).reduce((sum, v) => sum + v.length + 1, 0);
    source.focus();
    source.setSelectionRange(start, start + (lines[line - 1]?.length ?? 0));
    source.scrollIntoView({ block: 'nearest' });
  }

  /** 有未提交内容时必须先选择追加或替换。 */
  function offer(next: PackDraft) {
    if (draft.saving) return;
    deleting = undefined;
    incoming = next;
    if (draft.raw.trim() || draft.title.trim() || draft.mode !== 'auto') confirm.showModal();
    else apply(false);
  }

  /** 追加保留手动选择的模式、排除项和标题。 */
  function apply(append: boolean) {
    if (!incoming) return;
    if (append) {
      draft.raw = [draft.raw, incoming.raw].filter(Boolean).join('\n');
      draft.originals = { ...draft.originals, ...incoming.originals };
      draft.error = draft.notice = '';
    } else Object.assign(draft, incoming);
    expanded = false;
    confirm.close();
    void tick().then(() => source?.focus());
  }

  /** 复制时保留旧包 ID 对应的历史成绩，始终另存。 */
  function duplicate(item: FamilyItem) {
    if (isValidPackJson(item.json, true)) offer(copyPack(item.json));
  }

  /** 复用同一个具名确认层，未确认不写入删除标记。 */
  function askDelete(item: FamilyItem) {
    incoming = undefined;
    deleting = item;
    confirm.showModal();
  }

  /** 写入后才清空草稿，同步失败提示由家庭同步状态展示。 */
  async function savePack() {
    if (!canSave) return;
    draft.saving = true;
    draft.error = draft.notice = '';
    try {
      const saved = await app.saveFamilyItem({
        id: 'pack-' + crypto.randomUUID().slice(0, 12),
        type: 'pack',
        json: $state.snapshot(payload) as unknown as Json,
        deleted: false,
      });
      const info = familyPackInfo(saved, app.activityContext);
      const next = info?.locked || '可以从出海码头直接开始';
      Object.assign(draft, newPackDraft(), {
        notice:
          '卡包已保存到本机。' +
          (app.profile?.name || '当前孩子') +
          ' · ' +
          next +
          '。同步后全家可见。',
      });
      expanded = false;
    } catch (e) {
      draft.error = e instanceof Error ? e.message : '保存失败，请重试。';
    } finally {
      draft.saving = false;
    }
  }

  /** 仅允许删除刚才确认的那个版本，跨设备更改后请重新选择。 */
  async function removePack() {
    if (!deleting || draft.saving || !app.pinOk) return;
    draft.error = draft.notice = '';
    const item = deleting;
    confirm.close();
    draft.saving = true;
    try {
      await app.saveFamilyItem({ id: item.id, type: 'pack', json: null, deleted: true }, item.ver);
      draft.notice = '卡包已移除，同步后全家生效。';
    } catch (e) {
      refresh++;
      draft.error = e instanceof Error ? e.message : '删除失败，请重试。';
    } finally {
      draft.saving = false;
    }
  }
</script>

<section class="cap pcard2 packs-card" aria-labelledby="custom-packs-title">
  <header>
    <span class="pbadge c-violet" aria-hidden="true">
      <svg
        viewBox="0 0 28 28"
        width="24"
        height="24"
        fill="none"
        stroke="#2a2838"
        stroke-width="2.2"
      >
        <rect x="4" y="6" width="13" height="17" rx="3" fill="#fff" transform="rotate(-10 10 14)" />
        <rect
          x="11"
          y="4"
          width="13"
          height="17"
          rx="3"
          fill="#ffe6a8"
          transform="rotate(8 17 12)"
        />
        <circle cx="17.5" cy="12.5" r="2.6" fill="#e79a0c" stroke="none" />
      </svg>
    </span>
    <div class="ttl" id="custom-packs-title">自制知识卡包</div>
    <span class="pill">{packs.length} / {limit.maxItems}</span>
  </header>

  <div class="ptip">
    粘贴课文诗句、生词或英语单词表，一键生成专属卡包，全家设备同步后孩子就能在码头闯关。
  </div>
  <RejectedFamilyDrafts types={['pack']} parentOnly />

  {#if !app.profile}
    <div class="ptip">请先选一个档案再创建或删除自定义卡包。</div>
  {:else}
    <fieldset disabled={draft.saving}>
      <div class="sample-row">
        <span class="muted">试试模板</span>
        {#each samples as [key, label] (key)}
          <button
            type="button"
            class="cap btn small"
            onclick={() => offer({ ...newPackDraft(), ...SAMPLES[key] })}
          >
            {label}
          </button>
        {/each}
      </div>
      <div class="form-grid">
        <label class="pfield">
          <span>卡包名称</span>
          <input
            class="cap inp"
            maxlength="80"
            placeholder="例如四年级 Unit 3 单词"
            bind:value={draft.title}
          />
        </label>
        <label class="pfield">
          <span>模式</span>
          <select class="cap inp" bind:value={draft.mode}>
            <option value="auto">
              自动识别 · {mode === 'en' ? '英文拼写' : mode === 'tf' ? '判断对错' : '中文输入法'}
            </option>
            <option value="en">英文拼写</option>
            <option value="zh">中文输入法</option>
            <option value="tf">判断对错（答案写 对/错 或 y/n）</option>
          </select>
        </label>
        <label class="pfield full">
          <span>
            粘贴文本（每行一条，如 <code>apple 苹果</code>、<code>上句，下句</code> 或用顿号分隔生词）
          </span>
          <textarea
            class="cap inp area"
            rows="4"
            placeholder="把课文句子、生词或单词表粘到这里…"
            bind:this={source}
            bind:value={draft.raw}></textarea>
        </label>
      </div>

      {#if draft.raw.trim()}
        <div class="preview">
          <div class="preview-head" role="status">
            <strong>已识别 {cards.length} 张卡片</strong>
            {#if cards.length < 4}<span class="muted">每个卡包至少需要 4 张卡片</span>{/if}
            {#if byteSize >= MAX_BYTES * 0.85}
              <span class="muted" class:over={byteSize > MAX_BYTES}>
                {byteSize} / {MAX_BYTES} 字节{byteSize > MAX_BYTES ? '，请缩短或分包' : ''}
              </span>
            {/if}
            {#if review.excluded}<button
                type="button"
                class="rm"
                onclick={() => (draft.removed = {})}
              >
                恢复已移除项（{review.excluded}）
              </button>{/if}
          </div>
          {#if issues.length}
            <div class="errors">
              {#each issues as issue (issue)}
                <button
                  type="button"
                  class="issue"
                  class:over={issue.type !== 'duplicate'}
                  onclick={() => locate(issue.line)}
                >
                  第 {issue.line} 行 · {issue.message} ↗
                </button>
              {/each}
            </div>
          {/if}
          <ul class="card-list">
            {#each review.rows.slice(0, expanded ? undefined : 12) as row (row.key)}
              <li>
                <button
                  class="line"
                  type="button"
                  aria-label={'修改第 ' + row.line + ' 行'}
                  onclick={() => locate(row.line)}
                >
                  第 {row.line} 行
                </button>
                <span class="q">{row.card.q}</span>
                <span aria-hidden="true">→</span>
                <b class="a">{row.card.a}</b>
                <button
                  type="button"
                  class="rm"
                  aria-label={'移除 ' + row.card.a}
                  onclick={() => (draft.removed[row.key] = true)}
                >
                  ×
                </button>
              </li>
            {/each}
          </ul>
          {#if cards.length > 12}
            <button
              type="button"
              class="cap btn small"
              aria-expanded={expanded}
              onclick={() => (expanded = !expanded)}
            >
              {expanded ? '收起' : '展开全部 ' + cards.length + ' 张'}
            </button>
          {/if}
        </div>
      {/if}
      <div class="prow">
        <button type="button" class="cap btn small primary" disabled={!canSave} onclick={savePack}>
          {draft.saving ? '正在保存…' : draft.copied ? '另存为新卡包' : '保存为家庭卡包'}
        </button>
        {#if packs.length >= limit.maxItems}<span class="muted">
            已达 {limit.maxItems} 个上限，可先整理旧卡包。
          </span>{/if}
      </div>
    </fieldset>
  {/if}
  {#if draft.notice}<div class="ok-msg" role="status">{draft.notice}</div>{/if}
  {#if draft.error}<div class="err-msg" role="alert">{draft.error}</div>{/if}
  {#if loadFailed}
    <div class="err-msg" role="alert">
      卡包列表读取失败，草稿仍保留。<button class="cap btn small" onclick={() => refresh++}>
        重试
      </button>
    </div>
  {:else if packs.length}
    <div class="saved-list">
      <div class="saved-title">已创建的家庭卡包</div>
      {#each packs as item (item.id)}
        {@const json = item.json as { title: string; cards: unknown[] }}
        {@const info = familyPackInfo(item, app.activityContext)}
        <div class="saved-row">
          <div>
            <b>{json.title}</b>
            <span class="muted">
              · {json.cards.length} 张 · {info?.input ?? '旧版卡包'}{app.profile && info
                ? ' · ' + (info.locked || '可以练习')
                : ''}
            </span>
          </div>
          {#if app.profile}
            <button
              type="button"
              class="cap btn small"
              disabled={draft.saving}
              onclick={() => duplicate(item)}
            >
              复制编辑
            </button>
            <button
              type="button"
              class="cap btn small"
              disabled={draft.saving || loadFailed}
              onclick={() => askDelete(item)}
            >
              删除
            </button>
          {/if}
        </div>
      {/each}
    </div>
  {/if}
  <dialog bind:this={confirm} class="popup-panel confirmation" aria-labelledby="pack-question">
    <h3 id="pack-question">{deleting ? '删除家庭卡包？' : '已有草稿，怎么处理？'}</h3>
    {#if deleting}
      <p>
        删除「{(deleting.json as { title: string })
          .title}」后，全家都不能再选择这份卡包。已有练习记录会保留。
      </p>
    {:else}
      <p>追加会保留当前标题和输入模式。替换会覆盖未保存的内容。</p>
    {/if}
    <div class="sample-row">
      <button type="button" class="cap btn small" onclick={() => confirm.close()}>取消</button>
      {#if deleting}
        <button type="button" class="cap btn small danger" onclick={removePack}>确定删除</button>
      {:else}
        <button type="button" class="cap btn small" onclick={() => apply(false)}>替换</button>
        <button type="button" class="cap btn small primary" onclick={() => apply(true)}>
          追加
        </button>
      {/if}
    </div>
  </dialog>
</section>

<style>
  .packs-card {
    display: grid;
    gap: 10px;
  }
  fieldset {
    display: grid;
    min-width: 0;
    border: 0;
    gap: 12px;
    padding: 0;
    margin: 0;
  }
  .confirmation {
    width: min(420px, 92vw);
    margin: auto;
    padding: 22px;
    color: var(--ink);
    overflow-wrap: anywhere;
  }
  .confirmation p {
    margin: 14px 0;
    line-height: 1.6;
  }
  .sample-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }
  .form-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
    gap: 10px;
  }
  .pfield {
    display: grid;
    gap: 4px;
    font-size: 14px;
    font-weight: 700;
  }
  .pfield.full {
    grid-column: 1 / -1;
  }
  .inp {
    font: inherit;
    font-weight: 500;
    padding: 9px 12px;
    background: #fff;
    width: 100%;
    border-radius: 12px;
    box-shadow: 0 3px 0 var(--ink);
  }
  select.inp {
    cursor: pointer;
  }
  .area {
    resize: vertical;
    min-height: 92px;
    line-height: 1.5;
  }
  .preview {
    background: #faf3e3;
    border: 2px solid var(--ink);
    border-radius: 12px;
    padding: 10px 12px;
    display: grid;
    gap: 6px;
  }
  .line,
  .issue {
    background: none;
    color: #185b9a;
    border: 0;
    text-align: left;
    font-weight: 700;
    padding: 4px;
    text-decoration: underline;
  }
  .errors {
    display: grid;
    max-height: 140px;
    overflow: auto;
    font-size: 14px;
  }
  .preview-head {
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    display: flex;
    justify-content: space-between;
    font-size: 14px;
  }
  .over {
    color: #aa2732;
    font-weight: 700;
  }
  .card-list {
    list-style: none;
    padding: 0;
    display: grid;
    gap: 4px;
    font-size: 14px;
  }
  .card-list li {
    display: flex;
    align-items: center;
    gap: 6px;
    background: #fff;
    padding: 4px 8px;
    border-radius: 8px;
  }
  .q {
    flex: 1;
    overflow-wrap: anywhere;
  }
  .a {
    max-width: 36%;
    overflow-wrap: anywhere;
    color: #126947;
  }
  .rm {
    border: none;
    background: transparent;
    font-size: 16px;
    font-weight: 700;
    color: var(--ink-soft);
    padding: 0 4px;
  }
  .ok-msg {
    color: #126947;
    font-weight: 700;
    font-size: 14px;
  }
  .saved-list {
    border-top: 2px dashed #e2d5bd;
    padding-top: 10px;
    display: grid;
    gap: 8px;
  }
  .saved-title {
    font-weight: 700;
    font-size: 14px;
  }
  .saved-row > div {
    flex: 1;
    overflow-wrap: anywhere;
    min-width: 130px;
  }
  .saved-row {
    flex-wrap: wrap;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    font-size: 14px;
  }
</style>
