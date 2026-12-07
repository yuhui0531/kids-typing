<!-- 家长区自定义知识卡包：粘贴课文、生词或单词表，一键生成 family_items(pack)。 -->
<script lang="ts">
  import { app } from '../../ui/state.svelte';
  import type { CardMode } from '../../content/packs/cards';
  import type { FamilyItem, Json } from '../types';
  import { isValidPackJson } from './logic';
  import { CUSTOM_MAX_CARDS, inferPackMode, parsePastedCards, type CustomCardRaw } from './parse';

  const MAX_BYTES = 8192;
  const SAMPLES: Record<string, { title: string; raw: string }> = {
    en: {
      title: '本周英语单词',
      raw: 'apple 苹果\nbanana 香蕉\nlibrary 图书馆\ncompass 指南针\nplanet 行星',
    },
    poetry: {
      title: '本周背诵古诗',
      raw: '床前明月光，疑是地上霜。\n春眠不觉晓，处处闻啼鸟。\n白日依山尽，黄河入海流。',
    },
    words: {
      title: '语文生词听写',
      raw: '春暖花开、鸟语花香、山清水秀、专心致志、坚持不懈',
    },
  };

  let title = $state('');
  let rawText = $state('');
  let modeChoice = $state<'auto' | CardMode>('auto');
  let removed = $state<Record<string, boolean>>({});
  let saving = $state(false);
  let notice = $state('');
  let err = $state('');
  let packs = $state.raw<FamilyItem[]>([]);

  $effect(() => {
    const repo = app.repo;
    void app.dataRev;
    if (!repo) return;
    let live = true;
    void repo
      .listFamilyItems('pack')
      .then((list) => {
        if (live) packs = list.filter((item) => !item.deleted && isValidPackJson(item.json, true));
      })
      .catch(() => {});
    return () => (live = false);
  });

  const parsed = $derived<CustomCardRaw[]>(parsePastedCards(rawText, CUSTOM_MAX_CARDS));
  const activeCards = $derived(parsed.filter((c) => !removed[`${c.q}\0${c.a}`]));
  const finalMode = $derived<CardMode>(
    modeChoice === 'auto' ? inferPackMode(activeCards) : modeChoice,
  );
  const payloadJson = $derived({
    title: title.trim() || '家长自制卡包',
    mode: finalMode,
    cards: activeCards,
  });
  const byteSize = $derived(new TextEncoder().encode(JSON.stringify(payloadJson)).byteLength);
  const canSave = $derived(
    !saving &&
      activeCards.length >= 4 &&
      byteSize <= MAX_BYTES &&
      isValidPackJson(payloadJson) &&
      packs.length < 24 &&
      !!app.profile,
  );

  function loadSample(key: keyof typeof SAMPLES) {
    const s = SAMPLES[key]!;
    title = s.title;
    rawText = s.raw;
    modeChoice = 'auto';
    removed = {};
    notice = '';
    err = '';
  }

  async function savePack() {
    if (!canSave) return;
    saving = true;
    err = '';
    notice = '';
    try {
      const id = `pack-${crypto.randomUUID().slice(0, 12)}`;
      await app.saveFamilyItem({
        id,
        type: 'pack',
        json: payloadJson as unknown as Json,
        deleted: false,
      });
      title = '';
      rawText = '';
      removed = {};
      notice = '卡包已保存！孩子在「出海码头 → 知识卡包闯关」里就能选到它。';
    } catch (e) {
      err = e instanceof Error ? e.message : '保存失败，请确认已选择档案并重试。';
    } finally {
      saving = false;
    }
  }

  async function removePack(item: FamilyItem) {
    err = '';
    notice = '';
    try {
      await app.saveFamilyItem({
        id: item.id,
        type: 'pack',
        json: null,
        deleted: true,
      });
      notice = '已删除该卡包。';
    } catch (e) {
      err = e instanceof Error ? e.message : '删除失败，请重试。';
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
    <span class="pill">{packs.length} / 24</span>
  </header>

  <div class="ptip">
    粘贴课文诗句、生词或英语单词表，一键生成专属卡包，全家设备同步后孩子就能在码头闯关。
  </div>

  {#if !app.profile}
    <div class="ptip">请先选一个档案再创建或删除自定义卡包。</div>
  {:else}
    <div class="sample-row">
      <span class="muted">试试模板：</span>
      <button type="button" class="cap btn small" onclick={() => loadSample('en')}>
        英语单词表
      </button>
      <button type="button" class="cap btn small" onclick={() => loadSample('poetry')}>
        古诗下一句
      </button>
      <button type="button" class="cap btn small" onclick={() => loadSample('words')}>
        生词听写
      </button>
    </div>

    <div class="form-grid">
      <label class="pfield">
        <span>卡包名称</span>
        <input
          class="cap inp"
          maxlength="80"
          placeholder="例如：四年级 Unit 3 单词"
          bind:value={title}
        />
      </label>

      <label class="pfield">
        <span>模式</span>
        <select class="cap inp" bind:value={modeChoice}>
          <option value="auto">
            自动识别（当前：{finalMode === 'en'
              ? '英文拼写'
              : finalMode === 'tf'
                ? '判断对错'
                : '中文输入法'}）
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
          bind:value={rawText}></textarea>
      </label>
    </div>

    {#if activeCards.length > 0}
      <div class="preview">
        <div class="preview-head">
          <strong>已识别 {activeCards.length} 张卡片</strong>
          {#if activeCards.length < 4}
            <span class="muted">每个卡包至少需要 4 张卡片</span>
          {:else if !isValidPackJson(payloadJson)}
            <span class="muted">有答案无法用当前模式输入，请检查答案或切换模式。</span>
          {/if}
          <span class="muted" class:over={byteSize > MAX_BYTES}>
            {byteSize} / {MAX_BYTES} 字节
          </span>
        </div>
        <ul class="card-list">
          {#each activeCards.slice(0, 12) as c (`${c.q}\0${c.a}`)}
            <li>
              <span class="q">{c.q}</span>
              <span class="arrow" aria-hidden="true">→</span>
              <b class="a">{c.a}</b>
              <button
                type="button"
                class="rm"
                aria-label={`移除 ${c.a}`}
                onclick={() => (removed = { ...removed, [`${c.q}\0${c.a}`]: true })}
              >
                ×
              </button>
            </li>
          {/each}
        </ul>
        {#if activeCards.length > 12}
          <div class="muted">还有 {activeCards.length - 12} 张未展开…</div>
        {/if}
      </div>
    {/if}

    <div class="prow">
      <button type="button" class="cap btn small primary" disabled={!canSave} onclick={savePack}>
        {saving ? '正在保存…' : '保存为家庭卡包'}
      </button>
      {#if packs.length >= 24}
        <span class="muted">已达 24 个上限，可先删掉旧卡包。</span>
      {/if}
    </div>
  {/if}

  {#if notice}<div class="ok-msg" role="status">{notice}</div>{/if}
  {#if err}<div class="err-msg" role="alert">{err}</div>{/if}

  {#if packs.length > 0}
    <div class="saved-list">
      <div class="saved-title">已创建的家庭卡包</div>
      {#each packs as item (item.id)}
        {@const json = item.json as { title: string; cards: unknown[]; mode?: string }}
        <div class="saved-row">
          <div>
            <b>{json.title}</b>
            <span class="muted">
              · {json.cards.length} 张 · {json.mode === 'en'
                ? '英文'
                : json.mode === 'tf'
                  ? '判断'
                  : '中文'}
            </span>
          </div>
          {#if app.profile}
            <button type="button" class="cap btn small" onclick={() => removePack(item)}>
              删除
            </button>
          {/if}
        </div>
      {/each}
    </div>
  {/if}
</section>

<style>
  .packs-card {
    display: grid;
    gap: 10px;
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
  .preview-head {
    display: flex;
    justify-content: space-between;
    font-size: 14px;
  }
  .over {
    color: var(--bad);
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
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .a {
    color: var(--good);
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
    color: var(--good);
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
  .saved-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    font-size: 14px;
  }
</style>
