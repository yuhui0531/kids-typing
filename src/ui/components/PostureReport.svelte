<!-- 家长周报与 30 秒亲眼观察。by AI.Coding -->
<script lang="ts">
  import { fingeringWeek, suggestedFinger } from '../../content/fingering';
  import { FINGER_IDS, fingerName, type FingerId } from '../../engine/fingers';
  import type { PostureCheck } from '../../engine/posture';
  import type { SessionRec } from '../../store/db';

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

  let lookedDown = $state(false);
  let fingers = $state<FingerId[]>([]);
  let saving = $state(false);
  let saved = $state(false);
  let observationAt: number | undefined;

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

<div class="posture-report">
  <h3>指法观察</h3>
  {#if latest}
    <p>
      <strong>最近家长观察优先</strong>
      <time datetime={new Date(latest.at).toISOString()}>
        {new Intl.DateTimeFormat('zh-CN', {
          month: 'numeric',
          day: 'numeric',
          timeZone: 'Asia/Shanghai',
        }).format(latest.at)}
      </time>
    </p>
    <p>
      {latest.lookedDown ? '有低头' : '没有低头'} · 用到{latest.fingers.length
        ? ` ${latest.fingers.map(fingerName).join('、')}`
        : '的手指未勾选'}
    </p>
  {/if}
  <p>
    键盘观察 · 本周疑似一指找键 {report.hunt} 局 · 疑似词首低头看键盘 {report.peek} 局 · 指法稳定 {report.ok}
    局
  </p>
  <p>
    左右 Shift 用错边 {report.shiftWrongSide} 次（左手键配右 Shift，右手键配左 Shift）
    {#if report.slowFinger}
      · 最常偏慢：{fingerName(report.slowFinger)}{/if}
  </p>
  <p>{advice}</p>
  <details class="cap observe">
    <summary>30 秒观察</summary>
    <ol>
      <li>选一课孩子练过的熟键，请孩子慢打约 30 秒。</li>
      <li>看看有没有低头、哪些手指敲了键。</li>
    </ol>
    <form
      onsubmit={(event) => {
        event.preventDefault();
        void saveCheck();
      }}
    >
      <label>
        <input
          type="checkbox"
          bind:checked={lookedDown}
          disabled={saving}
          onchange={() => {
            observationAt = undefined;
            saved = false;
          }}
        />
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
      {#if !fingers.length && !saved}<p>至少勾选一根手指后保存。</p>{/if}
      <button
        class="cap btn small primary"
        type="submit"
        disabled={saving || saved || !fingers.length}
      >
        {saving ? '保存中…' : '保存观察'}
      </button>
      {#if saved}<span role="status">已保存</span>{/if}
    </form>
  </details>
</div>

<style>
  .posture-report {
    margin-block: 0.75rem;
    border-top: 1px solid var(--ink-soft);
    padding-top: 0.6rem;
  }
  h3,
  p {
    margin: 0.25rem 0;
  }
  .observe {
    margin-top: 0.55rem;
    padding: 0.5rem 0.75rem;
  }
  summary {
    cursor: pointer;
    font-weight: 700;
  }
  fieldset {
    min-width: 0;
    border: 0;
    padding: 0;
    margin: 0.45rem 0;
  }
  .fingers {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }
  button[aria-pressed='true'] {
    background: #bdebd5;
  }
</style>
