<script lang="ts">
  // 只读成员进度和单次成绩，按键详情按需请求。by AI.Coding
  import { getAbortSignal } from 'svelte';
  import { LESSONS } from '../src/content/lessons';
  import { openedCount, errorKeys, isIme } from '../src/engine/metrics';
  import { hintLevel } from '../src/engine/mastery';
  import {
    api,
    back,
    detail,
    href,
    kinds,
    memberName,
    message,
    num,
    percent,
    projectLabel,
    stamp,
    type Params,
  } from './common';
  import type { MemberDetail, RecordDetail } from './types';
  import Avatar from './Avatar.svelte';
  import RecordTable from './RecordTable.svelte';
  import { islandRates } from './practice';
  import { POSTCARD } from '../src/engine/postcard';
  let { path, params }: { path: string; params: Params } = $props();
  let reload = $state(0);
  const result = $derived.by(() => {
    void reload;
    const opts = { signal: getAbortSignal() };
    return path.startsWith('members/')
      ? api<MemberDetail>(path + '?recent=20', opts)
      : api<RecordDetail>(path, opts);
  });
</script>

<a class="back" href={back(params, path.startsWith('members/') ? 'members' : 'records')}>
  ← 返回上页
</a>
{#await result}<p role="status">正在加载详情…</p>
{:then d}
  {#if 'member' in d}
    {@const progress = Object.fromEntries(d.progress.map((p) => [p.lessonId, p]))}
    <header class="page-heading">
      <div>
        <h1 class="person"><Avatar name={d.member.avatar} />{memberName(d.member.name)}</h1>
        <p class="muted">成员详情 · {d.member.id}</p>
      </div>
      <a href={detail('families/' + encodeURIComponent(d.member.familyId))}>查看所属家庭 →</a>
    </header>
    <section class="panel">
      <h2>课程进度</h2>
      <p class="muted">按已保存的各课通关进度和最佳星级统计。</p>
      <dl class="facts">
        <div>
          <dt>已打通课数</dt>
          <dd>{openedCount(LESSONS, progress)} 课</dd>
        </div>
        <div>
          <dt>星星总数</dt>
          <dd>
            {LESSONS.reduce(
              (n, l) => n + (l.kind === 'guide' ? 0 : (progress[l.id]?.stars ?? 0)),
              0,
            )} 颗
          </dd>
        </div>
        <div>
          <dt>创建时间</dt>
          <dd>{stamp(d.member.createdAt)}</dd>
        </div>
        <div>
          <dt>加入平台时间</dt>
          <dd>{stamp(d.member.joinedAt)}</dd>
        </div>
      </dl>
    </section>
    <section class="panel">
      <div class="panel-heading">
        <h2>最近练习</h2>
        <a href={href('records', { member: d.member.id })}>全部记录 →</a>
      </div>
      <RecordTable rows={d.records} showOwner={false} />
    </section>
    <section class="panel">
      <h2>按键熟练度</h2>
      <div class="scroll-table">
        <table>
          <thead>
            <tr>
              <th>按键</th><th>样本次数</th><th>近期错误率</th><th>近期耗时</th><th>熟练度</th>
            </tr>
          </thead>
          <tbody>
            {#each d.keyStats as s (s.key)}<tr>
                <td>{s.key === ' ' ? '空格' : s.key}</td><td>{s.n}</td><td>
                  {percent(s.emaErr)}
                </td><td>{num(s.emaMs)} ms</td><td>
                  {{ strong: '练习中', medium: '较熟练', weak: '熟练' }[hintLevel(s)]}
                </td>
              </tr>
            {:else}<tr><td colspan="5" class="empty">暂无数据</td></tr>{/each}
          </tbody>
        </table>
      </div>
    </section>
  {:else}
    <header class="page-heading">
      <div>
        <h1>单次练习成绩</h1>
        <p class="muted">{kinds[d.kind]} · {projectLabel(d)} · {stamp(d.startedAt)}</p>
      </div>
      <a href={detail('members/' + encodeURIComponent(d.memberId))}>查看成员 →</a>
    </header>
    <section class="panel">
      <h2>成绩明细</h2>
      <dl class="facts">
        <div>
          <dt>完成状态</dt>
          <dd>{d.complete ? '已完成' : '未完成'}{d.suspicious ? ' · 可疑' : ''}</dd>
        </div>
        <div>
          <dt>练习时长</dt>
          <dd>{num(d.durationMs / 1000)} 秒</dd>
        </div>
        {#if d.kind === 'game'}<div>
            <dt>游戏得分</dt>
            <dd>{d.targetChars}</dd>
          </div>
        {:else if d.kind === 'activity'}
          {@const rates = islandRates(d)}
          <!-- 活动写入的默认速度和连击不代表键盘练习成绩。 -->
          <div>
            <dt>按键命中率</dt>
            <dd>{rates ? rates.hit + '%' : '—'}</dd>
          </div>
          <div>
            <dt>首次正确率</dt>
            <dd>{percent(rates?.targets ? rates.first / rates.targets : null)}</dd>
          </div>
          <div>
            <dt>速度</dt>
            <dd>—</dd>
          </div>
          {#if rates}
            <div>
              <dt>命中 / 总按键</dt>
              <dd>{rates.targets} / {rates.targets + rates.errors}</dd>
            </div>
            <div>
              <dt>首次正确 / 已打目标</dt>
              <dd>{rates.first} / {rates.targets}</dd>
            </div>
            <div>
              <dt>错键数（含重复）</dt>
              <dd>{rates.errors}</dd>
            </div>
          {/if}
        {:else}<div>
            <dt>首次正确率</dt>
            <dd>{percent(d.targetChars > 0 ? d.accuracy : null)}</dd>
          </div>
          <div>
            <dt>速度</dt>
            <dd>
              {!d.targetChars || !d.durationMs || d.refId === POSTCARD
                ? '—'
                : isIme(d)
                  ? num(d.cpm) + ' 字/分钟'
                  : num(d.wpm) + ' WPM'}
            </dd>
          </div>
          <div>
            <dt>首次正确 / 目标字符</dt>
            <dd>{d.firstTryCorrect} / {d.targetChars}</dd>
          </div>
          <div>
            <dt>错键数</dt>
            <dd>{d.complete ? errorKeys(d) : '—'}</dd>
          </div>
        {/if}
        {#if d.kind !== 'activity'}<div>
            <dt>最高连击</dt>
            <dd>{d.maxCombo}</dd>
          </div>
          <div>
            <dt>按键中位耗时</dt>
            <dd>{d.medianMs == null ? '—' : num(d.medianMs) + ' ms'}</dd>
          </div>{/if}
      </dl>
      {#if d.kind === 'activity'}
        <p class="muted">
          活动单独记录，不计入后台的课程及加练汇总。命中率按实际按键次数计算，首次正确率按目标位置计算。无法从记录还原的指标显示为横线。
        </p>
      {/if}
    </section>
    <section class="panel">
      <h2>按键明细</h2>
      {#if d.perKey && Object.keys(d.perKey).length}<div class="scroll-table">
          <table>
            <thead><tr><th>按键</th><th>次数</th><th>错误次数</th><th>中位耗时</th></tr></thead>
            <tbody>
              {#each Object.entries(d.perKey) as [key, s] (key)}<tr>
                  <td>{key === ' ' ? '空格' : key}</td><td>{s.n}</td><td>{s.err}</td><td>
                    {s.medianMs == null ? '—' : num(s.medianMs) + ' ms'}
                  </td>
                </tr>{/each}
            </tbody>
          </table>
        </div>
      {:else}<p class="empty">{d.perKey === null ? '旧版没有保存' : '暂无数据'}</p>{/if}
    </section>
  {/if}
{:catch e}<p role="alert">{message(e)}</p>
  <button onclick={() => reload++}>重试</button>{/await}
