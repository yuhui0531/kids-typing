<script lang="ts">
  // 四种列表与指标下钻都由服务端分页。by AI.Coding
  import { getAbortSignal } from 'svelte';
  import { TZ_OFFSET } from '../src/engine/time';
  import {
    actions,
    api,
    detail,
    href,
    kinds,
    memberName,
    message,
    minutes,
    num,
    percent,
    stamp,
    titles,
    restoreListRow,
    trackList,
    type Params,
  } from './common';
  import { drillTypes, metricValue, groups, drillKey } from './metrics';
  import type { FamilyRow, MemberRow, RecordRow, Audit, Page, Summary } from './types';
  import Avatar from './Avatar.svelte';
  import FamilyTable from './FamilyTable.svelte';
  import RecordTable from './RecordTable.svelte';
  let { path, params }: { path: string; params: Params } = $props();
  const drilling = $derived(path === 'drill');
  const metric = $derived(params.metric ?? '');
  const section = $derived(
    drilling ? (Object.hasOwn(drillTypes, metric) ? drillTypes[metric]! : '') : path,
  );
  const field = $derived(params.field ?? 'total');
  // 快照时间随下钻链接传入，手工编辑过的链接也能打开列表。
  const snapshot = $derived(Number(params.asOf));
  const snapshotTime = $derived(
    Number.isSafeInteger(snapshot) &&
      snapshot >= 0 &&
      Number.isFinite(new Date(snapshot + TZ_OFFSET).getTime())
      ? stamp(snapshot)
      : '—',
  );
  const card = $derived(
    groups
      .flatMap((g) => g.metrics)
      .find(
        (m) =>
          drillKey(m.key) === metric &&
          (field === 'ms'
            ? m.field === 'ms'
            : field === 'accuracy' || field === 'wpm'
              ? m.key === field
              : m.field !== 'ms'),
      ),
  );
  const sorts: Record<string, Record<string, string>> = {
    families: {
      created: '注册时间',
      name: '家庭名称',
      active: '最近活跃时间',
      members: '成员数',
      suspicious: '可疑记录数',
    },
    members: { joined: '加入平台时间', created: '创建时间', active: '最近练习时间', name: '昵称' },
    records: { started: '开始时间' },
  };
  let retry = $state(0),
    invalid = $state('');
  const sortOptions = $derived(sorts[section] ?? {});
  const sort = $derived(
    params.sort && Object.hasOwn(sortOptions, params.sort)
      ? params.sort
      : (Object.keys(sortOptions)[0] ?? ''),
  );
  const page = $derived(
    Number.isSafeInteger(Number(params.page)) && Number(params.page) > 0 ? Number(params.page) : 1,
  );
  /** 对已展示的表单条件构造 API 请求，卡片快照字段仅供页面比较。 */
  async function list(signal: AbortSignal) {
    const query: Params = { page: String(page) };
    if (sort) {
      query.sort = sort;
      query.dir = params.dir === 'asc' ? 'asc' : 'desc';
    }
    const keys = drilling
      ? ['from', 'to', 'metric']
      : section === 'families'
        ? ['q', 'status', 'suspicious']
        : section === 'members'
          ? ['family', 'q', 'active']
          : section === 'records'
            ? ['family', 'member', 'kind', 'from', 'to', 'suspicious']
            : ['action'];
    for (const key of keys) if (params[key]) query[key] = params[key];
    if (!drilling && section === 'records') query.summary = '0';
    const url = path + '?' + new URLSearchParams(query);
    if (section === 'families')
      return { section, ...(await api<Page<FamilyRow>>(url, { signal })) } as const;
    if (section === 'members')
      return { section, ...(await api<Page<MemberRow>>(url, { signal })) } as const;
    if (section === 'records')
      return {
        section,
        ...(await api<Page<RecordRow> & { sum?: Summary }>(url, { signal })),
      } as const;
    if (section === 'audit')
      return { section, ...(await api<Page<Audit>>(url, { signal })) } as const;
    throw new Error('指标不存在');
  }
  async function validPage(signal: AbortSignal) {
    const data = await list(signal);
    const lastPage = Math.max(1, Math.ceil(data.total / data.pageSize));
    if (data.page > lastPage && !signal.aborted) {
      location.replace(href(path, { ...params, page: String(lastPage) }));
    }
    return data;
  }
  const result = $derived.by(() => {
    void retry;
    return validPage(getAbortSignal());
  });
  function filter(e: SubmitEvent) {
    e.preventDefault();
    const values: Params = {};
    for (const [key, value] of new FormData(e.currentTarget as HTMLFormElement))
      values[key] = String(value).trim();
    if (values.from && values.to && values.from > values.to) {
      invalid = '结束日不能早于开始日';
      return;
    }
    invalid = '';
    location.hash = href(path, { ...(drilling ? params : {}), ...values, page: '1' });
  }
  const dashLink = $derived(
    href('dashboard', {
      preset: params.preset ?? 'custom',
      from: params.from ?? '',
      to: params.to ?? '',
    }),
  );
</script>

{#if drilling}<a class="back" href={dashLink}>← 返回数据概览</a>{/if}
<header class="page-heading">
  <div>
    <h1>{drilling ? (card?.title ?? '指标明细') : titles[section as keyof typeof titles]}</h1>
    {#if drilling}<p class="muted">{params.from} 至 {params.to} · UTC+8</p>{/if}
  </div>
</header>
<section class="panel directory" use:trackList>
  <form
    class="filters"
    onsubmit={filter}
    onreset={() => {
      invalid = '';
      location.hash = href(path);
    }}
  >
    {#if !drilling}
      {#if section === 'families'}
        <label>
          家庭搜索<input name="q" value={params.q ?? ''} placeholder="家庭名称或账号" />
        </label>
        <label>
          状态<select name="status" value={params.status ?? ''}>
            <option value="">全部状态</option><option value="active">已启用</option><option
              value="disabled"
            >
              已禁用
            </option>
          </select>
        </label>
      {:else if section === 'members' || section === 'records'}
        <label>
          所属家庭<input name="family" value={params.family ?? ''} placeholder="家庭 ID" />
        </label>
        {#if section === 'members'}<label>
            成员昵称<input name="q" value={params.q ?? ''} placeholder="按昵称搜索" />
          </label>
          <label>
            近 7 天活跃状态<select name="active" value={params.active ?? ''}>
              <option value="">全部状态</option><option value="1">活跃</option><option value="0">
                非活跃
              </option>
            </select>
          </label>
        {:else}<label>
            成员<input name="member" value={params.member ?? ''} placeholder="成员 ID" />
          </label>
          <label>
            类型<select name="kind" value={params.kind ?? ''}>
              <option value="">
                全部类型
              </option>{#each Object.entries(kinds) as [key, name] (key)}<option value={key}>
                  {name}
                </option>{/each}
            </select>
          </label>
          <label>开始日期<input type="date" name="from" value={params.from ?? ''} /></label><label>
            结束日期<input type="date" name="to" value={params.to ?? ''} />
          </label>
        {/if}
      {:else if section === 'audit'}
        <label>
          操作类型<select name="action" value={params.action ?? ''}>
            <option value="">
              全部操作
            </option>{#each Object.entries(actions) as [key, title] (key)}<option value={key}>
                {title}
              </option>{/each}
          </select>
        </label>
      {/if}
      {#if section === 'families' || section === 'records'}<label>
          可疑筛选<select name="suspicious" value={params.suspicious ?? ''}>
            <option value="">全部</option><option value="1">仅可疑</option>
          </select>
        </label>{/if}
    {/if}
    {#if sort}<label>
        排序字段<select name="sort" value={sort}>
          {#each Object.entries(sortOptions) as [key, title] (key)}<option value={key}>
              {title}
            </option>{/each}
        </select>
      </label>
      <label>
        顺序<select name="dir" value={params.dir === 'asc' ? 'asc' : 'desc'}>
          <option value="desc">降序</option><option value="asc">升序</option>
        </select>
      </label>
    {/if}
    <div class="buttons filter-actions">
      <button class="primary">应用</button>
      {#if !drilling}<button type="reset">清除筛选</button>{/if}
    </div>
  </form>
  {#if invalid}<p role="alert">{invalid}</p>{/if}
  {#await result}<p role="status">正在加载列表…</p>
  {:then data}
    <div class="list-summary">
      <strong>共 {num(data.total)} 条</strong>
      {#if drilling && data.section === 'records' && data.sum}<span>
          总时长 {minutes(data.sum.ms)}
        </span>
        {#if metric === 'learning'}<span>平均 WPM {num(data.sum.wpm)}</span><span>
            准确率 {percent(data.sum.accuracy)}
          </span>{/if}{/if}
      {#if data.section === 'audit'}<small>按最新操作排序</small>{/if}
    </div>
    {#if drilling && params.expected !== undefined}
      {@const actual =
        data.section === 'records' &&
        data.sum &&
        (field === 'ms' || field === 'wpm' || field === 'accuracy')
          ? data.sum[field]
          : data.total}
      {@const expected = params.expected === 'null' ? null : Number(params.expected)}
      {#if metric === 'practice' || metric === 'cumPractice'}
        <p class="comparison">
          正式课程及加练有练习目标，且已完成或练满 30
          秒，就计入有效练习。入门、游戏与活动不计入。可疑记录会单独标记。
        </p>
      {/if}
      <p class="comparison">
        概览卡片 {metricValue(expected, field)} · 数据截至 {snapshotTime}
        {#if metricValue(actual, field) !== metricValue(expected, field)}<b>
            · 当前列表汇总已变化
          </b>{/if}
      </p>
    {/if}
    {#if data.section === 'families'}<FamilyTable rows={data.rows} />
    {:else if data.section === 'records'}<RecordTable rows={data.rows} />
    {:else if data.section === 'members'}<div class="scroll-table">
        <table>
          <thead>
            <tr>
              <th>昵称 / 头像</th><th>所属家庭</th><th>创建时间</th><th>最近练习时间</th><th>
                课程进度
              </th>
            </tr>
          </thead>
          <tbody>
            {#each data.rows as m (m.id)}<tr>
                <td>
                  <a class="person" href={detail('members/' + encodeURIComponent(m.id))}>
                    <Avatar name={m.avatar} />{memberName(m.name)}
                  </a>
                </td><td>
                  <a href={detail('families/' + encodeURIComponent(m.familyId))}>{m.familyName}</a>
                </td><td>{stamp(m.createdAt)}</td><td>{stamp(m.lastActiveAt)}</td><td>
                  已打通 {m.passedLessons} 课
                </td>
              </tr>
            {:else}<tr><td colspan="5" class="empty">暂无数据</td></tr>{/each}
          </tbody>
        </table>
      </div>
    {:else}<div class="scroll-table">
        <table>
          <thead>
            <tr><th>操作时间</th><th>操作</th><th>操作者</th><th>对象</th><th>原因</th></tr>
          </thead>
          <tbody>
            {#each data.rows as a (a.id)}<tr>
                <td>{stamp(a.at)}</td><td>{actions[a.action] ?? a.action}</td><td>
                  {a.actorType === 'admin' ? '管理员' : '家庭'}<small>{a.actorId ?? '—'}</small>
                </td><td>
                  {a.targetType === 'family'
                    ? '家庭'
                    : a.targetType === 'member'
                      ? '成员'
                      : a.targetType === 'admin'
                        ? '管理员'
                        : '—'}<small>{a.targetId ?? '—'}</small>
                </td><td>{a.reason ?? '—'}</td>
              </tr>
            {:else}<tr><td colspan="5" class="empty">暂无数据</td></tr>{/each}
          </tbody>
        </table>
      </div>
    {/if}
    {@const pages = Math.max(1, Math.ceil(data.total / data.pageSize))}
    <div class="pager" use:restoreListRow>
      <small>每页 {data.pageSize} 条</small>
      <div>
        <button
          disabled={data.page <= 1}
          onclick={() =>
            (location.hash = href(path, {
              ...params,
              page: String(Math.min(data.page - 1, pages)),
            }))}
        >
          上一页
        </button>
        <span>第 {data.page} / {pages} 页</span><button
          disabled={data.page >= pages}
          onclick={() => (location.hash = href(path, { ...params, page: String(data.page + 1) }))}
        >
          下一页
        </button>
      </div>
    </div>
  {:catch e}<p role="alert">{message(e)}</p>
    <button onclick={() => retry++}>重试</button>{/await}
</section>
