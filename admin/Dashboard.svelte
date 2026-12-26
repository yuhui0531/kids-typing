<script lang="ts">
  // 日期范围、卡片与图表都来自同一次 Dashboard 请求。by AI.Coding
  import { getAbortSignal } from 'svelte';
  import { dayStart, monthStart, weekStart, ymd } from '../src/engine/time';
  import { api, dates, href, message, presets, stamp, validRange, type Params } from './common';
  import { groups, drillKey, metricValue } from './metrics';
  import type { Dashboard } from './types';
  import Chart from './Chart.svelte';
  import FamilyTable from './FamilyTable.svelte';
  import RecordTable from './RecordTable.svelte';
  let { params }: { params: Params } = $props();
  const preset = $derived(params.preset ?? 'week');
  const range = $derived(
    params.from && params.to ? { from: params.from, to: params.to } : dates(preset),
  );
  let custom = $state(false),
    rangeError = $state('');
  let revision = $state(0);
  const result = $derived.by(() => {
    void revision;
    return validRange(range.from, range.to)
      ? api<Dashboard>('dashboard?' + new URLSearchParams(range), { signal: getAbortSignal() })
      : Promise.reject(new Error('日期范围无效，最长 366 天'));
  });
  function choose(key: string) {
    rangeError = '';
    if (key === 'custom') {
      custom = true;
      return;
    }
    custom = false;
    location.hash = href('dashboard', { preset: key, ...dates(key) });
  }
  function apply(e: SubmitEvent) {
    e.preventDefault();
    const form = new FormData(e.currentTarget as HTMLFormElement);
    const start = String(form.get('from') ?? '');
    const end = String(form.get('to') ?? '');
    if (!validRange(start, end)) {
      rangeError = '结束日不能早于开始日，且最多选择 366 天';
      return;
    }
    rangeError = '';
    custom = false;
    location.hash = href('dashboard', { preset: 'custom', from: start, to: end });
  }
  function drill(metric: string, field: string, value: number | null, asOf: number) {
    return href('drill', {
      metric,
      field,
      expected: String(value),
      asOf: String(asOf),
      preset,
      ...range,
    });
  }
</script>

<header class="page-heading">
  <div>
    <h1>数据概览</h1>
    <p class="muted">{range.from} 至 {range.to} · UTC+8</p>
  </div>
  <div class="segments" aria-label="时间范围">
    {#each Object.entries(presets) as [key, label] (key)}<button
        aria-pressed={(custom ? 'custom' : preset) === key}
        onclick={() => choose(key)}
      >
        {label}
      </button>{/each}
  </div>
</header>
{#if custom || preset === 'custom'}<form class="filters" onsubmit={apply}>
    <label>
      开始日期<input type="date" name="from" value={range.from} required />
    </label>
    <label>
      结束日期<input type="date" name="to" value={range.to} required />
    </label>
    <button class="primary">应用日期</button>{#if rangeError}<span role="alert">
        {rangeError}
      </span>{/if}
  </form>{/if}
{#await result}<p role="status">正在加载数据…</p>
{:then d}
  {@const last = d.asOf - 1}
  {@const windows: Partial<Record<string, string>> = {
    dau: '当日 ' + ymd(dayStart(last)).slice(5),
    wau: '本周 ' + ymd(weekStart(last)).slice(5) + ' 至 ' + ymd(last).slice(5),
    mau: '本月 ' + ymd(monthStart(last)).slice(5) + ' 至 ' + ymd(last).slice(5),
  }}
  <p class="as-of">数据截至 <time>{stamp(d.asOf)}</time>（UTC+8）</p>
  <!-- 沿用后台既有的统计范围，单列同一时段的活动记录。 -->
  <p class="muted">
    有效练习和活跃度只统计正式课程及加练。游戏与活动另列。
    <a href={href('records', { kind: 'activity', ...range })}>查看期间活动记录 →</a>
  </p>
  <div class="metric-groups">
    {#each groups as group (group.title)}
      <section class="metric-group" style:--metric-count={group.metrics.length}>
        <h2>{group.title}</h2>
        <div class="metrics">
          {#each group.metrics as m (m.title)}
            {@const card = d.cards[m.key]}
            {@const value = 'value' in card ? card.value : card[m.field ?? 'n']}
            {@const field =
              m.field === 'ms' ? 'ms' : m.key === 'accuracy' || m.key === 'wpm' ? m.key : 'total'}
            {@const metric = drillKey(m.key)}
            {#snippet body()}
              <span class="card-title">{m.title}</span><strong>{metricValue(value, field)}</strong>
              <small>
                {windows[m.key] ??
                  (card.kind === 'period' ? '期间' : '累计（截至期末）')}{#if m.key === 'families'}
                  · 禁用 {d.cards.families.disabled}{/if}
              </small>
            {/snippet}
            {#if metric}<a class="metric" href={drill(metric, field, value, d.asOf)}>
                {@render body()}<span class="arrow" aria-hidden="true">↗</span>
              </a>
            {:else}<div class="metric">{@render body()}</div>{/if}
          {/each}
        </div>
      </section>
    {/each}
  </div>
  <section class="panel units">
    <h2>各单元达标成员数</h2>
    <small>累计（截至期末）</small>
    <div>
      {#each d.unitCleared as u (u.unit)}<span>
          单元 {u.unit}<strong>{u.members} 人</strong>
        </span>{:else}<p>暂无数据</p>{/each}
    </div>
  </section>
  <h2 class="section-title">趋势与分布</h2>
  <div class="charts">
    {#each [{ title: '家庭注册趋势', rows: d.charts.families }, { title: '成员增长', rows: d.charts.members }] as c (c.title)}
      <Chart
        title={c.title}
        labels={c.rows.map((r) => ymd(r.day))}
        series={[
          { label: '每日新增', values: c.rows.map((r) => r.n) },
          { label: '累计', values: c.rows.map((r) => r.total) },
        ]}
      />
    {/each}
    <Chart
      title="家庭规模分布"
      bars
      labels={d.charts.sizes.map((r) => (r.size === 5 ? '5+ 人' : r.size + ' 人'))}
      series={[{ label: '家庭数', values: d.charts.sizes.map((r) => r.n) }]}
    />
    <Chart
      title="活跃趋势"
      labels={d.charts.active.map((r) => ymd(r.day))}
      series={[
        { label: '活跃家庭', values: d.charts.active.map((r) => r.families) },
        { label: '活跃成员', values: d.charts.active.map((r) => r.members) },
      ]}
    />
    <Chart
      title="练习趋势 · 课程及加练"
      labels={d.charts.practice.map((r) => ymd(r.day))}
      series={[
        { label: '练习次数', values: d.charts.practice.map((r) => r.n) },
        { label: '练习人数', values: d.charts.practice.map((r) => r.members) },
        { label: '练习分钟', values: d.charts.practice.map((r) => r.ms / 60000) },
      ]}
    />
    <Chart
      title="学习效果趋势"
      labels={d.charts.learning.map((r) => ymd(r.day))}
      series={[
        { label: '平均 WPM', values: d.charts.learning.map((r) => r.wpm) },
        {
          label: '准确率（%）',
          values: d.charts.learning.map((r) => (r.accuracy === null ? null : r.accuracy * 100)),
        },
      ]}
    />
  </div>
  <section class="panel">
    <h2>最近注册的 10 个家庭</h2>
    <FamilyTable rows={d.recentFamilies} recent />
  </section>
  <section class="panel">
    <h2>最近 20 条练习动态</h2>
    <RecordTable rows={d.recentRecords} />
  </section>
{:catch e}<p role="alert">{message(e)}</p>
  <button onclick={() => revision++}>重试</button>{/await}
