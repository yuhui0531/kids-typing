<script lang="ts">
  // 记录列表只展示摘要；按键明细由详情页请求。by AI.Coding
  import { detail, kinds, memberName, num, percent, projectLabel, stamp } from './common';
  import type { Practice, RecordRow } from './types';
  import { islandRates } from './practice';
  let { rows, showOwner = true }: { rows: (Practice & Partial<RecordRow>)[]; showOwner?: boolean } =
    $props();
</script>

<div class="scroll-table record-table">
  <table>
    <thead>
      <tr>
        <th scope="col">开始时间</th>
        {#if showOwner}<th scope="col">家庭 / 成员</th>{/if}
        <th scope="col" class="record-extra">类型</th>
        <th scope="col">课程 / 项目</th>
        <th scope="col" class="record-extra">时长（秒）</th>
        <th scope="col" class="record-extra">首次正确率</th>
        <th scope="col" class="record-extra">状态</th>
      </tr>
    </thead>
    <tbody>
      {#each rows as r (r.memberId + '/' + r.clientId)}
        {@const rates = islandRates(r)}
        {@const started = stamp(r.startedAt)}
        {@const project = projectLabel(r)}
        <tr>
          <td>
            <a
              aria-label={`${started} · ${project}${showOwner ? ' · ' + memberName(r.nickname) : ''} · 查看详情`}
              href={detail(
                'records/' + encodeURIComponent(r.memberId) + '/' + encodeURIComponent(r.clientId),
              )}
            >
              {started}
              <small class="record-detail-label">查看详情</small>
            </a>
          </td>
          {#if showOwner}<td>{r.familyName}<small>{memberName(r.nickname)}</small></td>{/if}
          <td class="record-extra">{kinds[r.kind]}</td>
          <td>{project}</td>
          <td class="record-extra">{num(r.durationMs / 1000)}</td>
          <td class="record-extra">
            {#if r.kind === 'activity'}
              {percent(rates?.targets ? rates.first / rates.targets : null)}
              {#if rates}<small>按键命中率 {rates.hit}%</small>{/if}
            {:else}
              {r.kind === 'game' || !r.targetChars ? '—' : percent(r.accuracy)}
            {/if}
          </td>
          <td class="record-extra">
            {r.complete ? '已完成' : '未完成'}
            {#if r.suspicious}<span class="warning-tag">可疑</span>{/if}
          </td>
        </tr>{:else}<tr><td class="empty" colspan={showOwner ? 7 : 6}>暂无数据</td></tr>{/each}
    </tbody>
  </table>
</div>
