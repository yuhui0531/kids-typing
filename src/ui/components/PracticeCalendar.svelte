<!-- 五周练习日历采用单一 Tab 入口，按天核对有效练习和其他活动。by AI.Coding -->
<script lang="ts">
  import { ACTIVITIES } from '../../activities';
  import { LESSONS } from '../../content/lessons';
  import { GAMES } from '../../content/games';
  import { isEffective, MIN_EFFECTIVE_MS } from '../../engine/metrics';
  import { POSTCARD } from '../../engine/postcard';
  import { calendar, formatPracticeTime, practiceDay } from '../../engine/stats';
  import { DAY, dayStart, monthDay, weekday, ymd } from '../../engine/time';
  import type { SessionRec } from '../../store/db';
  import Icon from './Icon.svelte';

  let { sessions, now }: { sessions: readonly SessionRec[]; now: number } = $props();
  const labels = ['一', '二', '三', '四', '五', '六', '日'];
  const kinds = { lesson: '上课', drill: '加练', activity: '出海', game: '游戏' };
  const kindKeys = ['lesson', 'drill', 'activity', 'game'] as const;
  const days = $derived(calendar(sessions, now));
  const today = $derived(dayStart(now));
  let picked = $state<number>();
  const date = $derived(
    picked !== undefined && picked >= days[0]!.day && picked <= today ? picked : today,
  );
  const selected = $derived(practiceDay(sessions, date));
  // 当天记录很多时，折叠的明细不必随概览一起渲染。
  let expanded = $state(false);
  const clock = new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Etc/GMT-8',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  let grid: HTMLDivElement;
  const hintId = $props.id();

  /** 保持五周的色阶，并用数字表示当月日期。 */
  function tone(m: number | null) {
    return m === null
      ? 'future'
      : m <= 0
        ? ''
        : m < 5
          ? 'l1'
          : m < 10
            ? 'l2'
            : m < 20
              ? 'l3'
              : 'l4';
  }

  /** 上下移动整周，左右移动一天；单次 Tab 即可离开日历。 */
  function move(event: KeyboardEvent, day: number) {
    if (
      event.defaultPrevented ||
      event.isComposing ||
      event.altKey ||
      event.metaKey ||
      event.ctrlKey
    )
      return;
    const offsets: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -7,
      ArrowDown: 7,
    };
    const offset = offsets[event.key];
    if (offset === undefined && event.key !== 'Home' && event.key !== 'End') return;
    event.preventDefault();
    const target =
      event.key === 'Home' ? days[0]!.day : event.key === 'End' ? today : day + offset! * DAY;
    if (target < days[0]!.day || target > today) return;
    picked = target;
    grid.querySelector<HTMLButtonElement>(`[data-day="${target}"]`)?.focus();
  }

  /** 只显示本人的项目名，不在历史列表中展示家庭作品正文。 */
  function name(row: SessionRec) {
    if (row.kind === 'activity') return ACTIVITIES.get(row.refId)?.title ?? '出海活动';
    if (row.kind === 'game')
      return GAMES.find((g) => 'rain:' + g.id === row.refId)?.title ?? '游戏';
    if (row.refId === POSTCARD) return '漂流瓶邮局';
    if (row.kind === 'drill') return row.coral ? '修补珊瑚' : '加练';
    return LESSONS.find((l) => l.id === row.refId)?.title ?? '课程';
  }

  /** 解释未计入原因，不改变学习时长的业务规则。 */
  function evidence(row: SessionRec) {
    if (row.kind === 'game') return '游戏另计';
    if (isEffective(row)) return row.complete ? '已计入' : '已满 30 秒，已计入';
    if (row.kind === 'lesson' && row.refId.startsWith('0-')) return '入门另计';
    if (row.suspicious || row.syncRejection) return '活动未通过校验';
    if (!row.targetChars) return '没有目标字符';
    if (!row.complete && row.durationMs < MIN_EFFECTIVE_MS) return '未完成且不足 30 秒';
    return '未计入';
  }
</script>

<section class="cap pcard2 history-card">
  <header>
    <span class="pbadge c-green"><Icon name="chart" /></span>
    <div class="ttl">练习日历</div>
    <button class="cap btn small" onclick={() => (picked = undefined)}>今天</button>
  </header>
  <small id={hintId} class="muted">近五周 · 颜色越深，练得越久。方向键选日期。</small>
  <div
    class="cal"
    bind:this={grid}
    role="group"
    aria-label="近五周练习日历"
    aria-describedby={hintId}
  >
    {#each labels as label (label)}<em>{label}</em>{/each}
    {#each days as cell (cell.day)}
      {@const label =
        ymd(cell.day) +
        ' 周' +
        labels[weekday(cell.day)] +
        ' · ' +
        (cell.minutes === null
          ? '尚未到来'
          : cell.practiced && !cell.minutes
            ? '完成练习，未记录时长'
            : formatPracticeTime(cell.minutes))}
      <button
        type="button"
        class={cell.practiced && !cell.minutes ? 'l1' : tone(cell.minutes)}
        data-day={cell.day}
        disabled={cell.minutes === null}
        tabindex={cell.day === date ? 0 : -1}
        aria-pressed={cell.day === date}
        aria-current={cell.today ? 'date' : undefined}
        aria-label={label}
        title={label}
        onfocus={() => (picked = cell.day)}
        onclick={() => (picked = cell.day)}
        onkeydown={(event) => move(event, cell.day)}
      >
        {monthDay(cell.day).day}
      </button>
    {/each}
  </div>
  <div class="day-summary" aria-live="polite" aria-atomic="true">
    <strong>
      {ymd(date)} · {selected.minutes === 0 && selected.rows.some(isEffective)
        ? '完成练习，未记录时长'
        : `有效练习 ${formatPracticeTime(selected.minutes)}`}
    </strong>
    <div class="legend">
      {#each kindKeys as kind (kind)}
        <span>
          {kinds[kind]}{kind === 'game' ? '（另计）' : ''}
          {formatPracticeTime(selected.kinds[kind])}
        </span>
      {/each}
    </div>
  </div>
  {#if selected.rows.length}
    <details bind:open={expanded}>
      <summary>看明细 · {selected.rows.length} 条</summary>
      {#if expanded || selected.rows.length <= 20}
        <ul>
          {#each selected.rows as row (row.id ?? row.clientId)}
            <li>
              <span>{clock.format(row.startedAt)} · {name(row)}</span>
              <span>{formatPracticeTime(row.durationMs / 60000)} · {evidence(row)}</span>
            </li>
          {/each}
        </ul>
      {/if}
    </details>
  {:else}
    <small class="muted">这一天没有保存的练习明细。</small>
  {/if}
  <small class="muted">按开始日期统计。入门和游戏不计入有效练习，未完成的练习需满 30 秒。</small>
</section>

<style>
  .cal button {
    justify-self: center;
    padding: 0;
    width: min(100%, 40px);
    height: 40px;
    font: 700 15px var(--f-num);
    color: var(--ink);
    border: 2px solid color-mix(in srgb, var(--ink) 28%, transparent);
    border-radius: 8px;
    cursor: pointer;
  }
  .cal button:not(.l1, .l2, .l3, .l4) {
    background: var(--paper-2);
  }
  .cal .future {
    opacity: 0.55;
    border-style: dashed;
    cursor: default;
  }
  .cal .l4 {
    color: white;
    background: #116549;
  }
  .cal button:hover:enabled,
  .cal button[aria-pressed='true'] {
    border-color: var(--ink);
    box-shadow: 0 2px 0 var(--ink);
  }
  .cal [aria-current='date'] {
    text-decoration: underline;
  }
  .day-summary {
    display: grid;
    gap: 8px;
  }
  summary {
    cursor: pointer;
    font-weight: 700;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  li {
    display: flex;
    gap: 4px 12px;
    flex-wrap: wrap;
    justify-content: space-between;
    border-bottom: 1px solid var(--paper-2);
    padding: 8px 0;
    font-size: 14px;
  }
</style>
