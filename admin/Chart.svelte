<script lang="ts">
  // 分行显示不同量纲，共用日期轴；缺失的学习样本断开折线。by AI.Coding
  import { num } from './common';
  let {
    title,
    labels,
    series,
    bars = false,
  }: {
    title: string;
    labels: string[];
    series: { label: string; values: (number | null)[] }[];
    bars?: boolean;
  } = $props();
  const colors = ['#087d71', '#3269a7', '#a96419'];
  const W = 390,
    H = 55;
  const x = (i: number) => (labels.length <= 1 ? W / 2 : 5 + (i * (W - 10)) / (labels.length - 1));
  const y = (n: number, max: number) => H - 4 - (n / Math.max(max, 1)) * (H - 12);
  function line(values: (number | null)[], max: number) {
    return values
      .map((v, i) =>
        v === null ? '' : (i === 0 || values[i - 1] == null ? 'M' : 'L') + x(i) + ' ' + y(v, max),
      )
      .join(' ');
  }
  const empty = $derived(!series.some((s) => s.values.some((v) => v !== null && v !== 0)));
</script>

<section class="panel chart">
  <h3>{title}</h3>
  {#if empty}<p class="empty">暂无数据</p>
  {:else}
    {#each series as s, index (s.label)}
      {@const samples = s.values.filter((n) => n !== null)}
      {@const max = Math.max(0, ...samples)}
      <div class="chart-legend">
        <span style:background={colors[index]}></span>{s.label}<small>
          {samples.length ? '峰值 ' + num(max) : '暂无数据'}
        </small>
      </div>
      <svg viewBox={'0 0 ' + W + ' ' + (H + 3)} role="img" aria-label={title + '，' + s.label}>
        <path d={'M0 ' + (H - 4) + ' H' + W} stroke="#d7e4e3" />
        {#if bars}
          {#each s.values as v, i (i)}{#if v !== null}<rect
                x={((i + 0.5) * W) / labels.length - 12}
                y={y(v, max)}
                width="24"
                height={H - 4 - y(v, max)}
                rx="2"
                fill={colors[index]}
              >
                <title>{labels[i]} · {num(v)}</title>
              </rect>{/if}{/each}
        {:else}
          <path
            d={line(s.values, max)}
            fill="none"
            stroke={colors[index]}
            stroke-width="2"
            stroke-linejoin="round"
          />
          {#each s.values as v, i (i)}{#if v !== null}<circle
                cx={x(i)}
                cy={y(v, max)}
                r={labels.length <= 31 || (s.values[i - 1] == null && s.values[i + 1] == null)
                  ? 2.4
                  : 1}
                fill={colors[index]}
              >
                <title>{labels[i]} · {s.label} {num(v)}</title>
              </circle>{/if}{/each}
        {/if}
      </svg>
    {/each}
    <div class="chart-axis" class:bars>
      {#if bars}{#each labels as label (label)}<span>{label}</span>{/each}{:else}<span>
          {labels[0]}
        </span>{#if labels.length > 1}<span>{labels.at(-1)}</span>{/if}{/if}
    </div>
  {/if}
</section>
