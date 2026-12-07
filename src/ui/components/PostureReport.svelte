<!-- 家长周报与 30 秒亲眼观察。by AI.Coding -->
<script lang="ts">
  import { fingeringWeek, suggestedFinger } from '../../content/fingering';
  import { FINGER_IDS, fingerName, type FingerId } from '../../engine/fingers';
  import type { PostureCheck } from '../../engine/posture';
  import type { SessionRec } from '../../store/db';

  import Icon from './Icon.svelte';

  let {
    sessions,
    checks,
    learned,
    now,
    save,
  }: {
    sessions: readonly SessionRec[];
    checks?: readonly PostureCheck[];
    learned: readonly string[];
    now: number;
    save: (check: PostureCheck) => Promise<boolean>;
  } = $props();

  const report = $derived(fingeringWeek(sessions, now));
  const latest = $derived(checks?.at(-1));
  const advice = $derived.by(() => {
    if (latest?.lookedDown) return '先陪孩子摸摸 F 和 J 的凸点，再试着看屏幕打字。';
    const missing = latest && suggestedFinger([], learned, latest.fingers);
    if (missing) return `下次陪孩子试试用${fingerName(missing)}按自己负责的键。`;
    if (latest) return '下次练习也留意孩子有没有保持这个手型。';
    if (report.hunt) return '有空陪孩子观察 30 秒，看看用了哪些手指。';
    if (report.peek) return '可以从熟键开始，陪孩子试试看屏幕打字。';
    if (report.slowFinger) return `可以陪孩子慢练${fingerName(report.slowFinger)}的键。`;
    return '练习前摸摸 F 和 J 的小凸点，手指放松。';
  });

  let open = $state(false);
  let lookedDown = $state(false);
  let fingers = $state<FingerId[]>([]);
  let saving = $state(false);
  let saved = $state(false);
  let observationAt: number | undefined;

  function openModal() {
    saved = false;
    open = true;
  }

  function closeModal() {
    if (!saving) open = false;
  }

  /** 重新选择时清除上一次保存状态。 */
  function toggle(id: FingerId) {
    fingers = fingers.includes(id) ? fingers.filter((f) => f !== id) : [...fingers, id];
    observationAt = undefined;
    saved = false;
  }

  /** 重试使用同一观察时间戳，提交后清空表单。 */
  async function saveCheck() {
    if (saving || saved || !fingers.length) return;
    saving = true;
    try {
      observationAt ??= Date.now();
      if (!(await save({ at: observationAt, lookedDown, fingers: [...fingers] }))) return;
      fingers = [];
      lookedDown = false;
      observationAt = undefined;
      saved = true;
    } catch {
      // 家长区显示服务端错误，保留表单供重试。
    } finally {
      saving = false;
    }
  }
</script>

<svelte:window onkeydown={(e) => open && e.key === 'Escape' && closeModal()} />

<div class="posture-report">
  <div class="posture-head">
    <div class="posture-title">
      <h3>指法观察</h3>
      {#if latest}
        <span class="pill ok">
          家长观察 · {new Intl.DateTimeFormat('zh-CN', {
            month: 'numeric',
            day: 'numeric',
            timeZone: 'Asia/Shanghai',
          }).format(latest.at)}
        </span>
      {/if}
    </div>
    <button type="button" class="cap btn small" onclick={openModal}>
      <Icon name="eye" size={16} /> 记录 30 秒观察
    </button>
  </div>

  <div class="posture-tags">
    {#if latest}
      <span class="ptag">
        {latest.lookedDown ? '有低头看键盘' : '没有低头'} · 用到{latest.fingers.length
          ? ` ${latest.fingers.map(fingerName).join('、')}`
          : '的手指未勾选'}
      </span>
    {/if}
    <span class="ptag">疑似一指找键 {report.hunt} 局</span>
    <span class="ptag">疑似词首低头 {report.peek} 局</span>
    <span class="ptag">指法稳定 {report.ok} 局</span>
    {#if report.shiftWrongSide > 0}
      <span class="ptag warn">Shift 用错边 {report.shiftWrongSide} 次</span>
    {/if}
    {#if report.slowFinger}
      <span class="ptag">最常偏慢：{fingerName(report.slowFinger)}</span>
    {/if}
  </div>
  <p class="posture-advice">{advice}</p>
</div>

{#if open}
  <div
    class="veil on"
    role="dialog"
    aria-modal="true"
    aria-labelledby="posture-modal-title"
    tabindex="-1"
    onclick={(e) => {
      if (e.target === e.currentTarget) closeModal();
    }}
    onkeydown={(e) => {
      if (e.key === 'Escape') closeModal();
    }}
  >
    <div class="cap sheet observe-modal">
      <header class="modal-head">
        <div>
          <h3 id="posture-modal-title">30 秒亲眼观察</h3>
          <p class="muted">观察结果会结合键盘数据，优先给出下一步指法建议。</p>
        </div>
        <button
          type="button"
          class="cap ibtn flat close-btn"
          aria-label="关闭"
          disabled={saving}
          onclick={closeModal}
        >
          <Icon name="close" size={18} />
        </button>
      </header>
      <ol class="observe-steps">
        <li>选一课孩子练过的熟键，请孩子慢打约 30 秒。</li>
        <li>留意孩子有没有低头看键盘，以及哪些手指敲了键。</li>
      </ol>
      <form
        class="observe-form"
        onsubmit={(event) => {
          event.preventDefault();
          void saveCheck();
        }}
      >
        <label class="switch">
          <input
            type="checkbox"
            bind:checked={lookedDown}
            disabled={saving}
            onchange={() => {
              observationAt = undefined;
              saved = false;
            }}
          />
          <span class="track"><span class="knob"></span></span>
          有没有低头看键盘
        </label>
        <fieldset disabled={saving}>
          <legend>用到的手指</legend>
          <div class="fingers">
            {#each FINGER_IDS as id (id)}
              <button
                class="cap btn small"
                type="button"
                aria-pressed={fingers.includes(id)}
                onclick={() => toggle(id)}
              >
                {fingerName(id)}
              </button>
            {/each}
          </div>
        </fieldset>
        {#if !fingers.length && !saved}<p class="tip">至少勾选一根手指后保存。</p>{/if}
        <div class="modal-actions">
          <button type="button" class="cap btn small" disabled={saving} onclick={closeModal}>
            {saved ? '关闭' : '取消'}
          </button>
          <button
            class="cap btn small primary"
            type="submit"
            disabled={saving || saved || !fingers.length}
          >
            {saving ? '保存中…' : saved ? '已保存' : '保存观察'}
          </button>
          {#if saved}<span class="ok-status" role="status">已保存</span>{/if}
        </div>
      </form>
    </div>
  </div>
{/if}

<style>
  .posture-report {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding-top: 12px;
    border-top: 2px dashed color-mix(in srgb, var(--ink) 16%, transparent);
  }
  .posture-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }
  .posture-title {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }
  h3 {
    margin: 0;
    font-size: 16px;
    font-weight: 800;
  }
  .posture-tags {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 8px;
  }
  .ptag {
    font-size: 13px;
    font-weight: 600;
    padding: 4px 10px;
    border-radius: 99px;
    background: var(--card);
    border: 2px solid color-mix(in srgb, var(--ink) 20%, transparent);
    color: var(--ink);
  }
  .ptag.warn {
    background: color-mix(in srgb, var(--ring) 25%, white);
    color: #965e00;
  }
  .posture-advice {
    margin: 0;
    font-size: 14px;
    color: var(--ink-soft);
    line-height: 1.5;
  }
  .observe-modal {
    width: min(560px, calc(100vw - 24px));
    max-height: calc(100dvh - 32px);
    overflow-y: auto;
    padding: 22px 24px;
    align-items: stretch;
    text-align: left;
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .modal-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
  }
  .modal-head h3 {
    font-family: var(--f-head);
    font-size: 24px;
    font-weight: 400;
  }
  .modal-head .muted {
    font-size: 14px;
    margin-top: 2px;
  }
  .close-btn {
    color: var(--ink-soft);
    flex: none;
  }
  .observe-steps {
    margin: 0;
    padding: 10px 14px 10px 32px;
    background: var(--paper);
    border-radius: 14px;
    border: 2px dashed color-mix(in srgb, var(--ink) 18%, transparent);
    font-size: 14px;
    line-height: 1.65;
  }
  .observe-form {
    display: flex;
    flex-direction: column;
    gap: 14px;
    width: 100%;
  }
  fieldset {
    min-width: 0;
    border: 0;
    padding: 0;
    margin: 0;
  }
  legend {
    font-size: 14px;
    font-weight: 700;
    margin-bottom: 8px;
  }
  .fingers {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(96px, 1fr));
    gap: 8px;
  }
  .fingers button {
    justify-content: center;
    padding: 7px 8px;
    font-size: 14px;
  }
  .fingers button[aria-pressed='true'] {
    background: #bdebd5;
    transform: translateY(2px);
    box-shadow: 0 2px 0 var(--ink);
  }
  .tip {
    margin: 0;
    font-size: 13px;
    color: var(--ink-soft);
  }
  .modal-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    gap: 10px;
    padding-top: 6px;
  }
  .ok-status {
    color: var(--good);
    font-weight: 700;
    font-size: 14px;
  }
</style>
