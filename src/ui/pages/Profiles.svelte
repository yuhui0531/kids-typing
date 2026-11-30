<!-- 选档案 / 新建档案（选头像即可，名字可选） -->
<script lang="ts">
  import { unlockAudio } from '../../audio/sound';
  import { AVATARS } from '../art';
  import { app } from '../state.svelte';
  import { normalizeCode } from '../../store/sync';
  import { pasteText } from '../clipboard';
  import { errorText } from '../../store/family';
  import Avatar from '../components/Avatar.svelte';
  import Mascot from '../components/Mascot.svelte';
  import Account from './Account.svelte';

  let adding = $state(app.profiles.length === 0);
  // 新设备、没登录、没档案：首页直接是登录框；家长可以选「先不登录」
  let skipLogin = $state(false);
  const loginFirst = $derived(!app.family && !app.profiles.length && !skipLogin);
  function toLogin() {
    if (app.profiles.length) app.route = { name: 'account', mode: 'login' };
    else skipLogin = false;
  }
  let avatar = $state('');
  let name = $state('');

  // 家庭模式：加成员要家长 PIN（服务端验证）
  let pin = $state('');
  let addMsg = $state('');
  async function start() {
    unlockAudio();
    addMsg = '';
    try {
      if (app.family && !app.pinOk) await app.verifyPin(pin);
      await app.createProfile(avatar, name.trim() || undefined);
    } catch (e) {
      if (!(await app.onApiError(e))) addMsg = errorText(e);
    }
  }

  // 新设备：还没有档案时，可以直接输入同步码把别的设备上的数据拿过来（没数据，不用家长 PIN）
  let joining = $state(false);
  let code = $state('');
  let joinMsg = $state('');
  async function join() {
    const c = normalizeCode(code);
    if (!c) return (joinMsg = '同步码不对：应该是 24 个字母或数字');
    joinMsg = '正在同步…';
    await app.setSyncCode(c);
    if (app.syncState === 'error') joinMsg = `同步失败：${app.syncError}`;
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
  {#if loginFirst}
    <div class="who">
      <Mascot />
      <div class="h1">来练打字吧！</div>
    </div>
    <Account embedded onskip={() => (skipLogin = true)} />
  {:else}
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
          <button class="cap pcard" class:picked={avatar === a} onclick={() => (avatar = a)}>
            <Avatar name={a} />
          </button>
        {/each}
      </div>
      <div class="actions">
        <input class="cap name" placeholder="名字（可不填）" maxlength="8" bind:value={name} />
        {#if app.profiles.length}
          <button class="cap btn" onclick={() => (adding = false)}>返回</button>
        {/if}
        {#if app.family && !app.pinOk}
          <input
            class="cap name pin"
            inputmode="numeric"
            maxlength="4"
            placeholder="家长 PIN"
            bind:value={pin}
          />
        {/if}
        <button class="cap btn primary" disabled={!avatar} onclick={start}> 开始 → </button>
      </div>
      {#if addMsg}<div class="err-msg">{addMsg}</div>{/if}
    {:else}
      <div class="plist">
        {#each app.profiles as p (p.id)}
          <button
            class="cap pcard"
            onclick={() => {
              unlockAudio();
              void app.selectProfile(p);
            }}
          >
            <Avatar name={p.avatar} />{p.name ?? ''}
          </button>
        {/each}
        <button class="cap pcard add" onclick={() => (adding = true)}>
          <span class="plus">+</span>新的小伙伴
        </button>
      </div>
    {/if}
    {#if !app.profiles.length && !app.family}
      {#if joining}
        <div class="actions join">
          <input
            class="cap name"
            placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX"
            bind:value={code}
            onkeydown={(e) => e.key === 'Enter' && void join()}
          />
          <button class="cap btn" onclick={paste}>📋 粘贴</button>
          <button class="cap btn primary" onclick={join}>连接</button>
          <button class="cap btn" onclick={() => (joining = false)}>取消</button>
        </div>
        {#if joinMsg}<div class="muted">{joinMsg}</div>{/if}
      {:else}
        <button class="cap btn join-link" onclick={() => (joining = true)}>
          ☁ 在别的设备上用过？输入同步码，找回数据
        </button>
      {/if}
    {/if}
    {#if !app.family}
      <button class="cap fam-card" onclick={toLogin}>
        <span class="fam-ic">👪</span>
        <span>
          <b>家长：登录家庭账户</b>
          <span class="muted">多台设备共享进度，还有本周排行</span>
        </span>
      </button>
    {:else}
      <div class="muted">家庭：{app.family.name}</div>
    {/if}
    <button class="cap btn small parent-link" onclick={() => (app.route = { name: 'parent' })}>
      🔒 家长区（备份、云同步）
    </button>
    {#if app.persistDenied}
      <div class="muted note">浏览器可能会清理数据，请家长记得在家长区导出备份</div>
    {/if}
  {/if}
</section>
