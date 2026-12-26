<script lang="ts">
  // 家庭详情与需要确认的管理员操作。临时密码仅存在当前后台会话内存。by AI.Coding
  import { getAbortSignal, onDestroy, onMount, tick } from 'svelte';
  import {
    api,
    back,
    detail,
    href,
    memberName,
    message,
    minutes,
    stamp,
    stateName,
    type Params,
  } from './common';
  import type { FamilyDetail } from './types';
  import Avatar from './Avatar.svelte';
  import { clearReset, familyActions, resetPassword, type Action } from './familyActions.svelte';
  let { id, params, adminId }: { id: string; params: Params; adminId: string } = $props();
  const path = $derived('families/' + id);
  let revision = $state(0),
    action = $state<'' | Action>('');
  let reason = $state(''),
    confirmName = $state(''),
    error = $state(''),
    notice = $state(''),
    busy = $state(false);
  const reset = $derived(familyActions.reset?.id === id ? familyActions.reset : null);
  onMount(() => {
    const draft = familyActions.draft;
    if (draft?.id === id && draft.adminId === adminId) {
      action = draft.action;
      reason = draft.reason;
      familyActions.draft = null;
    }
  });
  let live = true;
  onDestroy(() => {
    live = false;
  });
  const result = $derived.by(() => {
    void revision;
    return api<FamilyDetail>(path, { signal: getAbortSignal() });
  });
  let confirmForm = $state<HTMLFormElement>();
  let actionTrigger: HTMLButtonElement | undefined;
  async function open(next: typeof action, trigger?: HTMLButtonElement) {
    if (trigger) actionTrigger = trigger;
    action = next;
    reason = '';
    confirmName = '';
    error = '';
    notice = '';
    await tick();
    if (action !== next) return;
    if (next) {
      confirmForm?.querySelector('h3')?.focus({ preventScroll: true });
      confirmForm?.scrollIntoView({ block: 'nearest' });
    } else actionTrigger?.focus();
  }
  /** 在同一表单内二次确认，防止重复提交。 */
  async function submit(e: SubmitEvent, name: string) {
    e.preventDefault();
    if (!action || busy) return;
    if ((action === 'reset-password' || action === 'delete') && !reason.trim()) {
      error = '请填写操作原因';
      return;
    }
    if (action === 'delete' && confirmName !== name) {
      error = '请输入完整的家庭名称';
      return;
    }
    error = '';
    busy = true;
    const draft = { id, adminId, action, reason };
    const onUnauthorized = () => {
      familyActions.draft = draft;
    };
    try {
      if (action === 'delete') {
        await api(path, {
          method: 'DELETE',
          body: { confirmName, reason: reason.trim() },
          onUnauthorized,
        });
        if (live) {
          familyActions.notice = '已删除家庭「' + name + '」';
          location.hash = back(params, 'families');
        }
      } else if (action === 'reset-password') {
        await resetPassword(id, name, reason.trim(), onUnauthorized);
      } else {
        await api(path + '/' + action, { method: 'POST', onUnauthorized });
        notice = action === 'enable' ? '家庭已启用' : '家庭已禁用，全部家庭会话已作废';
        revision++;
      }
      action = '';
      reason = '';
      confirmName = '';
    } catch (e) {
      error = message(e);
    } finally {
      busy = false;
    }
  }
</script>

<a class="back" href={back(params, 'families')}>← 返回上页</a>
{#await result}<p role="status">正在加载家庭…</p>
{:then data}
  <header class="page-heading">
    <div>
      <h1>{data.family.name}</h1>
      <p class="muted">家庭详情 · {data.family.account}</p>
    </div>
    <span class="badge" class:disabled={data.family.status === 'disabled'}>
      {stateName(data.family.status)}
    </span>
  </header>
  <section class="panel">
    <h2>练习概况 · 课程及加练</h2>
    <p class="muted">
      游戏和活动不计入以下汇总。
      <a href={href('records', { family: data.family.id, kind: 'activity' })}>单看家庭活动 →</a>
    </p>
    <dl class="facts">
      <div>
        <dt>有效练习</dt>
        <dd>{data.summary.count} 次</dd>
      </div>
      <div>
        <dt>练习时长</dt>
        <dd>{minutes(data.summary.ms)}</dd>
      </div>
      <div>
        <dt>可疑有效练习</dt>
        <dd>{data.summary.suspicious} 次</dd>
      </div>
      <div>
        <dt>最近活跃时间</dt>
        <dd>{stamp(data.summary.lastActiveAt)}</dd>
      </div>
      <div>
        <dt>注册时间</dt>
        <dd>{stamp(data.family.createdAt)}</dd>
      </div>
      <div>
        <dt>家庭 ID</dt>
        <dd>{data.family.id}</dd>
      </div>
    </dl>
    <a href={href('records', { family: data.family.id })}>查看家庭练习记录 →</a>
  </section>
  <section class="panel">
    <h2>家庭成员 <small>{data.members.length} 人</small></h2>
    <div class="scroll-table">
      <table>
        <thead><tr><th>成员</th><th>创建时间</th><th>加入平台时间</th></tr></thead>
        <tbody>
          {#each data.members as m (m.id)}<tr>
              <td>
                <a class="person" href={detail('members/' + encodeURIComponent(m.id))}>
                  <Avatar name={m.avatar} />{memberName(m.name)}
                </a>
              </td><td>{stamp(m.createdAt)}</td><td>{stamp(m.joinedAt)}</td>
            </tr>
          {:else}<tr><td colspan="3" class="empty">暂无数据</td></tr>{/each}
        </tbody>
      </table>
    </div>
  </section>
  <section class="panel">
    <h2>家庭操作</h2>
    <div class="buttons">
      <button
        disabled={busy}
        onclick={(event) =>
          open(data.family.status === 'active' ? 'disable' : 'enable', event.currentTarget)}
      >
        {data.family.status === 'active' ? '禁用家庭' : '启用家庭'}
      </button>
      <button
        disabled={busy || !!familyActions.reset}
        onclick={(event) => open('reset-password', event.currentTarget)}
      >
        重置密码
      </button>
      <button
        class="danger-outline"
        disabled={busy || !!reset}
        onclick={(event) => open('delete', event.currentTarget)}
      >
        删除家庭
      </button>
    </div>
    {#if action}
      <form
        bind:this={confirmForm}
        class="confirm stack"
        onsubmit={(e) => submit(e, data.family.name)}
      >
        {#if action === 'delete'}<h3 tabindex="-1">确认删除家庭</h3>
          <p>将永久删除该家庭及其成员和练习数据。</p>
          <label>输入家庭名称<input bind:value={confirmName} required autocomplete="off" /></label>
        {:else if action === 'reset-password'}<h3 tabindex="-1">确认重置密码</h3>
          <p class="warning">请先通过线下方式确认对方身份</p>
          <p>重置后全部家庭会话作废，家庭下次登录时必须修改密码。</p>
        {:else}<h3 tabindex="-1">
            确认{action === 'disable' ? '禁用' : '启用'}「{data.family.name}」？
          </h3>
          <p>
            {action === 'disable' ? '禁用后，全部家庭会话立即作废。' : '启用后，家庭可以重新登录。'}
          </p>{/if}
        {#if action === 'delete' || action === 'reset-password'}<label>
            操作原因<textarea bind:value={reason} required maxlength="200" rows="2"></textarea>
          </label>{/if}
        {#if error}<p role="alert">{error}</p>{/if}
        <div class="buttons">
          <button class:danger={action === 'delete'} class="primary" disabled={busy}>
            确认{action === 'delete'
              ? '删除'
              : action === 'reset-password'
                ? '重置'
                : action === 'disable'
                  ? '禁用'
                  : '启用'}
          </button>
          <button type="button" disabled={busy} onclick={() => open('')}>取消</button>
        </div>
      </form>
    {/if}
    {#if reset?.error}<p role="alert">{reset.error}</p>
      <a href={href('audit', { action: 'family.reset-password' })}>查看重置日志</a>
      <button onclick={clearReset}>已了解，关闭</button>
    {:else if reset?.result}{@const temporary = reset.result}
      <div class="confirm stack" role="status">
        <h3>临时密码</h3>
        <p>仅显示一次，24 小时有效。请交给已核实身份的家长。</p>
        <code>{temporary.tempPassword}</code>
        <span>到期时间 {stamp(temporary.expiresAt)}（UTC+8）</span><button onclick={clearReset}>
          已记下，关闭
        </button>
      </div>{:else if reset}<p role="status">正在重置密码…可稍后回到这里领取结果。</p>{/if}
    {#if notice}<p role="status">{notice}</p>{/if}
  </section>
{:catch e}<p role="alert">{message(e)}</p>
  <button onclick={() => revision++}>重试</button>{/await}
