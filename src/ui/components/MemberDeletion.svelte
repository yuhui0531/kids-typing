<!-- 删除与下载分开。只有本次文件回读正确并经家长再次确认，才会发出删除请求。by AI.Coding -->
<script lang="ts">
  import { onDestroy, tick } from 'svelte';
  import { app } from '../state.svelte';
  import type { Profile } from '../../store/db';
  import { ApiError, errorText } from '../../store/family';
  import { downloadFile, prepareMemberArchive } from '../../store/member-archive';
  import ModalSheet from './ModalSheet.svelte';
  import Avatar from './Avatar.svelte';
  import { memberLabel } from '../../activities/islands/history';

  let { member, onClose }: { member: Profile; onClose: () => void } = $props();
  const label = $derived(memberLabel(member, app.profiles));
  const repo = app.repo!;
  const familyId = app.family!.id;
  let archive = $state.raw<Awaited<ReturnType<typeof prepareMemberArchive>>>();
  let verified = $state(false);
  let busy = $state(false);
  let deleting = $state(false);
  let message = $state('');
  let keepButton: HTMLButtonElement;
  let fileField = $state<HTMLInputElement>();
  let live = true;
  let deletion: AbortController | undefined;
  const filename = $derived(
    '孩子档案-' + member.id.slice(0, 8) + '-' + new Date().toISOString().slice(0, 10) + '.json',
  );
  onDestroy(() => {
    live = false;
    deletion?.abort();
  });

  /** 等待文件与网络时，切换家庭、重新锁定或关闭窗口都要终止原操作。 */
  function active() {
    return (
      live &&
      app.pinOk &&
      repo === app.repo &&
      app.family?.id === familyId &&
      app.profiles.some((p) => p.id === member.id)
    );
  }

  /** 先同步，再获取服务器版本。其他设备尚未上传的数据无法在本机读取。 */
  async function prepare() {
    if (busy || !active()) return;
    archive = undefined;
    verified = false;
    busy = true;
    message = '正在核对同步状态…';
    try {
      await app.syncNow();
      if (!active()) return;
      if (!app.online || app.syncState !== 'ok' || app.recoveryPending)
        throw new ApiError(409, 'pending archive');
      const result = await prepareMemberArchive(repo, familyId, member.id);
      if (!active()) return;
      downloadFile(result.file, filename);
      archive = result;
      message = '已发起下载。请从下载位置选回刚才的文件，内容只在本机核对。';
    } catch (error) {
      if (active() && !(await app.onApiError(error))) message = errorText(error);
    } finally {
      busy = false;
      await tick();
      if (active()) (archive ? fileField : keepButton)?.focus();
    }
  }

  /** 取消或核对失败时维持保留状态，允许重选。 */
  async function verify(input: HTMLInputElement) {
    const chosen = input.files?.[0];
    input.value = '';
    verified = false;
    if (!chosen || !archive || busy) return;
    busy = true;
    try {
      verified = await archive.matches(chosen);
      message = verified
        ? '文件核对通过。请最后确认要删除的孩子。'
        : '文件与本次下载不一致，档案已保留。请重选文件。';
    } catch {
      message = '读不到这个文件，请重新选择。';
    } finally {
      busy = false;
      await tick();
      // 核对通过时文件控件会卸载。焦点始终留在弹层内，避免回车误删。
      if (active()) (verified ? keepButton : fileField)?.focus();
    }
  }

  /** 确认一次只发送一次。若响应中断，先同步确认状态，禁止盲目重复。 */
  async function remove() {
    if (busy || !verified || !archive || !active() || !app.online) return;
    busy = deleting = true;
    let requested = false;
    try {
      deletion = new AbortController();
      const removed = await archive.remove(deletion, () => {
        if (!active()) return false;
        if (app.recoveryPending || !app.online) throw new ApiError(409, 'pending archive');
        requested = true;
        return true;
      });
      if (!removed) return;
      if (repo === app.repo) await app.afterDataReplaced();
      if (live) onClose();
    } catch (error) {
      verified = false;
      archive = undefined;
      if (live && !(await app.onApiError(error)))
        message =
          requested && !(error instanceof ApiError)
            ? '请联网同步，确认档案是否已删除。已下载的文件请妥善保管。'
            : errorText(error);
    } finally {
      deletion = undefined;
      if (requested && repo === app.repo) app.requestSync(0);
      busy = deleting = false;
    }
  }
</script>

<ModalSheet open title={'删除「' + label + '」的档案？'} busy={deleting} {onClose}>
  <div class="target">
    <Avatar name={member.avatar} size={54} />
    <div>
      <strong>{label}</strong>
      <p>云端及本机的档案、练习和该孩子名下的家庭作品将永久删除。其他设备同步后也会移除。</p>
    </div>
  </div>
  <div class="scope">
    <strong>先保存记录，再决定是否删除</strong>
    <p>
      文件包含该孩子的云端进度、按键统计、记录与作品，以及这台电脑的本地记录和草稿。其他设备请先同步。
    </p>
    <p>文件仅供留存，不能导回应用。请放在家长保管的位置。</p>
  </div>
  {#if archive}
    <strong>练习 {archive.sessions} 条 · 作品 {archive.works} 件</strong>
    {#if !verified}
      <label>
        选择刚下载的 JSON 文件
        <input
          bind:this={fileField}
          type="file"
          accept=".json,application/json"
          disabled={busy}
          onchange={(e) => verify(e.currentTarget)}
        />
      </label>
    {/if}
  {/if}
  {#if !app.online}<p role="alert">离线时无法核对云端，请联网后重试。</p>
  {:else if message}<p role="status">{message}</p>{/if}
  <div class="actions">
    <button
      type="button"
      class="cap btn small"
      bind:this={keepButton}
      data-modal-focus
      disabled={deleting}
      onclick={onClose}
    >
      保留档案
    </button>
    {#if verified}
      <button
        type="button"
        class="cap btn small danger"
        disabled={busy || !app.online}
        onclick={remove}
      >
        {deleting ? '删除中…' : '永久删除「' + label + '」'}
      </button>
    {:else}
      <button
        type="button"
        class="cap btn small primary"
        disabled={busy || !app.online}
        onclick={prepare}
      >
        {archive ? '重新下载' : '下载这个孩子的档案'}
      </button>
    {/if}
  </div>
</ModalSheet>

<style>
  .target,
  .actions {
    display: flex;
    align-items: center;
    gap: 14px;
  }
  .actions {
    justify-content: space-between;
    flex-wrap: wrap;
  }
  .target {
    overflow-wrap: anywhere;
  }
  .scope {
    padding: 14px 16px;
    background: var(--paper);
    border-radius: 14px;
  }
  p {
    font-size: 15px;
    line-height: 1.6;
    margin: 4px 0 0;
  }
  .scope p:last-child {
    font-weight: 700;
  }
  label {
    display: grid;
    gap: 8px;
    font-size: 15px;
  }
  input {
    font: inherit;
    padding: 8px;
    max-width: 100%;
  }
  button {
    overflow-wrap: anywhere;
    white-space: normal;
  }
</style>
