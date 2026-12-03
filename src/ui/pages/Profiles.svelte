<!-- 选档案 / 新建档案（选头像即可，名字可选） -->
<script lang="ts">
  import { unlockAudio } from '../../audio/sound';
  import { AVATARS } from '../art';
  import type { Profile } from '../../store/db';
  import { app } from '../state.svelte';
  import { normalizeCode } from '../../store/sync';
  import { pasteText } from '../clipboard';
  import Avatar from '../components/Avatar.svelte';
  import Mascot from '../components/Mascot.svelte';

  let adding = $state(app.profiles.length === 0);
  let avatar = $state('');
  let name = $state('');

  let entering = $state(false);
  let connecting = $state(false);
  const busy = $derived(entering || connecting);
  let entryError = $state('');

  async function enter(profile?: Profile) {
    if (busy || (!profile && !avatar)) return;
    entering = true;
    entryError = '';
    unlockAudio();
    const count = app.profiles.length;
    try {
      if (profile) await app.selectProfile(profile);
      else await app.createProfile(avatar, name.trim() || undefined);
    } catch {
      if (app.profiles.length > count) adding = false;
      entryError = '档案暂时打不开，请再试一次。';
    } finally {
      entering = false;
    }
  }

  // 新设备：还没有档案时，可以直接输入同步码把别的设备上的数据拿过来（没数据，不用家长 PIN）
  let joining = $state(false);
  let code = $state('');
  let joinMsg = $state('');
  async function join() {
    if (busy) return;
    const c = normalizeCode(code);
    if (!c) return (joinMsg = '同步码不对：应该是 24 个字母或数字');
    joinMsg = '正在同步…';
    connecting = true;
    const connected = await app.setSyncCode(c);
    connecting = false;
    if (!connected) joinMsg = app.syncError ? `同步失败：${app.syncError}` : '';
    else if (!app.profiles.length) joinMsg = '同步成功，但这个同步码下还没有档案';
    else adding = false;
  }
  async function paste() {
    const t = await pasteText();
    if (t === null)
      return (joinMsg = '浏览器不让读剪贴板：请点输入框，按 Ctrl+V（平板上长按选“粘贴”）');
    code = t.trim();
    await join();
  }
</script>

<section class="screen on" id="profiles">
  <div class="who">
    <Mascot />
    <div>
      <div class="h1">{adding ? '选一个头像' : '谁来练打字？'}</div>
      <div class="muted" style="font-size:20px;margin-top:6px">
        {adding ? '名字可以不写' : '点一下你的头像就开始'}
      </div>
    </div>
  </div>
  {#if adding}
    <div class="plist">
      {#each Object.keys(AVATARS) as a (a)}
        <button
          class="cap pcard"
          disabled={busy}
          aria-label={AVATARS[a]!.label}
          aria-pressed={avatar === a}
          class:picked={avatar === a}
          onclick={() => (avatar = a)}
        >
          <Avatar name={a} />
        </button>
      {/each}
    </div>
    <div class="actions">
      <input
        class="cap name"
        placeholder="名字（可不填）"
        maxlength="8"
        disabled={busy}
        bind:value={name}
      />
      {#if app.profiles.length}
        <button class="cap btn" disabled={busy} onclick={() => (adding = false)}>返回</button>
      {/if}
      <button class="cap btn primary" disabled={!avatar || busy} onclick={() => enter()}>
        {entering ? '正在进入…' : '开始 →'}
      </button>
    </div>
  {:else}
    <div class="plist">
      {#each app.profiles as p (p.id)}
        <button
          class="cap pcard"
          disabled={busy}
          aria-label={p.name || (AVATARS[p.avatar]?.label ?? '孩子档案')}
          onclick={() => enter(p)}
        >
          <Avatar name={p.avatar} />{p.name ?? ''}
        </button>
      {/each}
      <button class="cap pcard add" disabled={busy} onclick={() => (adding = true)}>
        <span class="plus">+</span>新的小伙伴
      </button>
    </div>
  {/if}
  {#if entryError}<p role="alert">{entryError}</p>{/if}
  {#if !app.profiles.length}
    {#if joining}
      <div class="actions join">
        <input
          class="cap name"
          placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX"
          disabled={busy}
          bind:value={code}
          onkeydown={(e) => e.key === 'Enter' && void join()}
        />
        <button class="cap btn" disabled={busy} onclick={paste}>📋 粘贴</button>
        <button class="cap btn primary" disabled={busy} onclick={join}>连接</button>
        <button
          class="cap btn"
          onclick={() => {
            if (connecting) void app.setSyncCode(undefined);
            joining = false;
            joinMsg = '';
          }}
        >
          取消
        </button>
      </div>
      {#if joinMsg}<div class="muted">{joinMsg}</div>{/if}
    {:else}
      <button class="cap btn join-link" disabled={busy} onclick={() => (joining = true)}>
        ☁ 在别的设备上用过？输入同步码，找回数据
      </button>
    {/if}
  {/if}
  <button
    class="cap btn small parent-link"
    disabled={busy}
    onclick={() => (app.route = { name: 'parent' })}
  >
    🔒 家长区（备份、云同步）
  </button>
  {#if app.recoveryPending}
    <div role="status" class="recovery">
      有 {app.recoveryPending} 次成绩尚未写入本机。保留这个标签页，可先去家长区备份已有记录。
      <button class="cap btn small" disabled={app.recovering} onclick={() => app.recoverResults()}>
        {app.recovering ? '正在保存…' : '重试保存成绩'}
      </button>
    </div>
  {/if}
  {#if app.persistDenied}
    <div class="muted note">浏览器可能会清理数据，请家长记得在家长区导出备份</div>
  {/if}
</section>
