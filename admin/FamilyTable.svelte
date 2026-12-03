<script lang="ts">
  // 家庭列表与最近注册使用相同的字段显示。by AI.Coding
  import { detail, stamp, stateName } from './common';
  import type { Family, FamilyRow } from './types';
  let {
    rows,
    recent = false,
  }: { rows: (Family & { members: number } & Partial<FamilyRow>)[]; recent?: boolean } = $props();
</script>

<div class="scroll-table">
  <table>
    <thead>
      <tr>
        <th>家庭名称</th><th>账号</th><th>注册时间</th><th>状态</th><th>成员数</th>{#if !recent}<th>
            最近活跃时间
          </th><th>可疑记录</th>{/if}
      </tr>
    </thead>
    <tbody>
      {#each rows as f (f.id)}<tr>
          <td><a href={detail('families/' + encodeURIComponent(f.id))}>{f.name}</a></td><td>
            {f.account}
          </td><td>{stamp(f.createdAt)}</td><td>
            <span class:disabled={f.status === 'disabled'} class="badge">
              {stateName(f.status)}
            </span>
          </td><td>{f.members}</td>{#if !recent}<td>{stamp(f.lastActiveAt)}</td><td>
              {f.suspicious}
            </td>{/if}
        </tr>
      {:else}<tr><td class="empty" colspan={recent ? 5 : 7}>暂无数据</td></tr>{/each}
    </tbody>
  </table>
</div>
