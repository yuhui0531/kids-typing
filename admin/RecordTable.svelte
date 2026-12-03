<script lang="ts">
  // 记录列表只展示摘要；按键明细由详情页请求。by AI.Coding
  import { detail, kinds, memberName, num, percent, projectLabel, stamp } from './common';
  import type { Practice, RecordRow } from './types';
  let { rows, showOwner = true }: { rows: (Practice & Partial<RecordRow>)[]; showOwner?: boolean } =
    $props();
</script>

<div class="scroll-table">
  <table>
    <thead>
      <tr>
        <th>开始时间</th>{#if showOwner}<th>家庭 / 成员</th>{/if}<th>类型</th><th>
          课程 / 项目
        </th><th>时长（秒）</th><th>准确率</th><th>状态</th>
      </tr>
    </thead>
    <tbody>
      {#each rows as r (r.memberId + '/' + r.clientId)}<tr>
          <td>
            <a
              href={detail(
                'records/' + encodeURIComponent(r.memberId) + '/' + encodeURIComponent(r.clientId),
              )}
            >
              {stamp(r.startedAt)}
            </a>
          </td>
          {#if showOwner}<td>{r.familyName}<small>{memberName(r.nickname)}</small></td>{/if}
          <td>{kinds[r.kind]}</td><td>{projectLabel(r)}</td><td>{num(r.durationMs / 1000)}</td><td>
            {r.kind === 'game' ? '—' : percent(r.accuracy)}
          </td><td>
            {r.complete ? '已完成' : '未完成'}
            {#if r.suspicious}<span class="warning-tag">可疑</span>{/if}
          </td>
        </tr>{:else}<tr><td class="empty" colspan={showOwner ? 7 : 6}>暂无数据</td></tr>{/each}
    </tbody>
  </table>
</div>
