<!-- 家庭成员头像入口，外观用当前档案保存，底部沿用家庭成员切换流程。by AI.Coding -->
<script lang="ts">
  import { AVATARS, featuredAvatarIds } from '../art';
  import { app } from '../state.svelte';
  import { memberLabel } from '../../activities/islands/history';
  import { errorText } from '../../store/family';
  import type { Profile } from '../../store/db';
  import {
    avatarFrames,
    isAvatarFrame,
    isNicknameColor,
    memberNameColor,
    nicknameColors,
    type AvatarFrame,
    type NicknameColor,
  } from '../../engine/member-appearance';
  import Avatar from './Avatar.svelte';
  import Icon from './Icon.svelte';

  let {
    profile,
    label,
    disabled = false,
    size = 34,
    onSwitch,
  }: {
    profile: Profile;
    label?: string;
    disabled?: boolean;
    size?: number;
    onSwitch?: (id: string) => Promise<void>;
  } = $props();

  const titleId = $props.id();
  const colors = Object.keys(nicknameColors) as NicknameColor[];
  const frames = Object.keys(avatarFrames) as AvatarFrame[];
  const avatarIds = Object.keys(AVATARS);
  let dialog: HTMLDialogElement;
  let nickname = $state('');
  let avatar = $state('');
  let frame = $state<AvatarFrame>('none');
  let featured = $state(featuredAvatarIds(''));
  let moreAvatars = $state(false);
  let color = $state<NicknameColor>('default');
  let pin = $state('');
  let message = $state('');
  let saving = $state(false);
  let picking = $state(false);
  const displayName = $derived(label ?? profile.name ?? '小伙伴');
  const needsPin = $derived(
    nickname.trim() !== (profile.name ?? '') ||
      frame !== (profile.settings.avatarFrame ?? 'none') ||
      color !== (profile.settings.nicknameColor ?? 'default'),
  );
  const edited = $derived(needsPin || avatar !== profile.avatar);

  /** 每次打开时读当前成员的已保存值。 */
  function open() {
    nickname = profile.name ?? '';
    avatar = profile.avatar;
    frame = isAvatarFrame(profile.settings.avatarFrame) ? profile.settings.avatarFrame : 'none';
    featured = featuredAvatarIds(avatar);
    moreAvatars = false;
    color = isNicknameColor(profile.settings.nicknameColor)
      ? profile.settings.nicknameColor
      : 'default';
    pin = message = '';
    picking = false;
    dialog.showModal();
  }

  /** 收起后仍可从前三张卡片看到刚选的头像。 */
  function toggleMoreAvatars() {
    if (moreAvatars) featured = featuredAvatarIds(avatar);
    moreAvatars = !moreAvatars;
  }

  /** 单独换头像时直接保存，其他外观改动沿用家长 PIN。 */
  async function save(event: SubmitEvent) {
    event.preventDefault();
    if (saving || !edited) return;
    const id = profile.id;
    const family = app.family?.id;
    const guarded = needsPin;
    saving = true;
    message = '';
    try {
      if (guarded && !app.pinOk) await app.verifyPin(pin);
      if (app.family?.id !== family || app.profile?.id !== id) return;
      const saved = guarded
        ? await app.setMemberAppearance(id, nickname.trim(), avatar, color, frame)
        : await app.setMemberAvatar(id, avatar);
      if (saved) dialog.close();
    } catch (error) {
      if (!(await app.onApiError(error))) message = errorText(error);
    } finally {
      pin = '';
      saving = false;
    }
  }

  /** 试衣间和海岛能在原页面切换，地图沿用既有选人页。 */
  function switchAccount() {
    if (onSwitch && app.profiles.some((person) => person.id !== profile.id)) {
      picking = !picking;
      return;
    }
    dialog.close();
    app.requestSync(0);
    app.route = { name: 'profiles' };
  }

  /** 关闭当前成员的设置后再读取选中成员的档案。 */
  async function select(id: string) {
    dialog.close();
    await onSwitch?.(id);
  }
</script>

<button
  class="cap btn member-trigger"
  type="button"
  aria-haspopup="dialog"
  data-member-id={profile.id}
  {disabled}
  onclick={open}
>
  <Avatar name={profile.avatar} frame={profile.settings.avatarFrame} {size} />
  <span style:color={memberNameColor(profile.settings.nicknameColor)}>{displayName}</span>
  <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
    <path
      d="m4 6 4 4 4-4"
      fill="none"
      stroke="currentColor"
      stroke-width="1.7"
      stroke-linecap="round"
      stroke-linejoin="round"
    />
  </svg>
</button>

<dialog
  class="cap member-sheet"
  data-member-appearance
  bind:this={dialog}
  aria-labelledby={titleId}
  oncancel={(event) => {
    if (saving) event.preventDefault();
  }}
  onclose={() => (pin = '')}
>
  <header>
    <div class="identity">
      <Avatar name={avatar || profile.avatar} {frame} size={50} />
      <h2 id={titleId} style:color={memberNameColor(color)}>{nickname.trim() || displayName}</h2>
    </div>
    <button
      class="cap ibtn flat"
      type="button"
      aria-label="关闭"
      disabled={saving}
      onclick={() => dialog.close()}
    >
      <Icon name="close" size={18} />
    </button>
  </header>

  <form onsubmit={save}>
    <fieldset disabled={saving}>
      <label>昵称<input class="cap" maxlength="20" bind:value={nickname} /></label>
      <fieldset>
        <legend>头像样式</legend>
        {#snippet avatarOption(id: string)}
          <button type="button" aria-pressed={avatar === id} onclick={() => (avatar = id)}>
            <Avatar name={id} size={44} />
            {AVATARS[id]!.label}
          </button>
        {/snippet}
        <div class="choices avatars">
          {#each featured as id (id)}
            {@render avatarOption(id)}
          {/each}
          <button
            type="button"
            class="more"
            aria-expanded={moreAvatars}
            onclick={toggleMoreAvatars}
          >
            <b aria-hidden="true">{moreAvatars ? '−' : '＋'}</b>
            {moreAvatars ? '收起头像' : '更多头像'}
          </button>
        </div>
        {#if moreAvatars}
          <div class="choices avatars expanded" role="group" aria-label="更多头像样式">
            {#each avatarIds.filter((id) => !featured.includes(id)) as id (id)}
              {@render avatarOption(id)}
            {/each}
          </div>
        {/if}
      </fieldset>

      <fieldset>
        <legend>头像框</legend>
        <div class="choices avatars frames">
          {#each frames as id (id)}
            <button type="button" aria-pressed={frame === id} onclick={() => (frame = id)}>
              <Avatar name={avatar || profile.avatar} frame={id} size={46} />
              {avatarFrames[id]}
            </button>
          {/each}
        </div>
      </fieldset>

      <fieldset>
        <legend>昵称颜色</legend>
        <div class="choices colors">
          {#each colors as id (id)}
            {@const tone = nicknameColors[id]}
            <button type="button" aria-pressed={color === id} onclick={() => (color = id)}>
              <i style:background={tone.value}></i>{tone.label}
            </button>
          {/each}
        </div>
      </fieldset>

      {#if needsPin && !app.pinOk}
        <label>
          家长 PIN
          <input
            class="cap pin"
            type="password"
            inputmode="numeric"
            maxlength="4"
            autocomplete="off"
            bind:value={pin}
          />
        </label>
      {/if}
      {#if message}<p class="error" role="alert">{message}</p>{/if}
      <button
        class="cap btn primary save"
        type="submit"
        disabled={!edited || (needsPin && !app.pinOk && !/^\d{4}$/.test(pin))}
      >
        {saving ? '正在保存…' : '保存设置'}
      </button>
    </fieldset>
  </form>

  <div class="switcher">
    {#if picking}
      <div class="accounts" role="group" aria-label="家庭成员">
        {#each app.profiles.filter((person) => person.id !== profile.id) as person (person.id)}
          <button
            class="cap btn"
            type="button"
            disabled={saving}
            data-member-id={person.id}
            onclick={() => void select(person.id)}
          >
            <Avatar name={person.avatar} frame={person.settings.avatarFrame} size={30} />
            <span style:color={memberNameColor(person.settings.nicknameColor)}>
              {memberLabel(person, app.profiles)}
            </span>
          </button>
        {/each}
      </div>
    {/if}
    <button class="cap btn switch" type="button" disabled={saving} onclick={switchAccount}>
      切换账号 <Icon name="back" size={16} />
    </button>
  </div>
</dialog>

<style>
  .member-trigger {
    display: inline-flex;
    align-items: center;
    justify-content: space-between;
    min-width: 0;
    max-width: 100%;
    gap: 6px;
    padding: 4px 9px;
    background: var(--card);
  }
  .member-trigger span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .member-trigger :global(svg) {
    flex: none;
  }
  .member-sheet {
    /* 覆盖全局外边距重置，菜单按可视窗口居中。 */
    position: fixed;
    inset: 0;
    margin: auto;
    width: min(490px, calc(100vw - 24px));
    height: fit-content;
    max-height: calc(100dvh - 32px);
    overflow: auto;
    padding: 18px;
    background: var(--card);
    color: var(--ink);
    border-radius: 21px;
    text-align: left;
  }
  .member-sheet::backdrop {
    background: #27233877;
  }
  header,
  .identity {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  header {
    justify-content: space-between;
    margin-bottom: 14px;
  }
  h2 {
    margin: 0;
    font: normal 25px/1.15 var(--f-head);
    overflow-wrap: anywhere;
  }
  fieldset {
    border: 0;
    margin: 0;
    padding: 0;
    min-width: 0;
  }
  form > fieldset {
    display: grid;
    gap: 12px;
  }
  label {
    display: grid;
    gap: 4px;
    font-weight: 800;
  }
  legend {
    padding: 0;
    margin-bottom: 5px;
    font-weight: 800;
  }
  input {
    width: 100%;
    padding: 7px 10px;
    font: inherit;
  }
  input.pin {
    max-width: 120px;
  }
  .choices {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 6px;
  }
  .colors {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  .choices button {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
    min-height: 40px;
    padding: 3px;
    border: 2px solid var(--ink);
    border-radius: 11px;
    color: var(--ink);
    background: var(--paper);
    font: inherit;
    cursor: pointer;
  }
  .choices button[aria-pressed='true'] {
    background: #ffdf8a;
  }
  .avatars button {
    flex-direction: column;
    font-size: 0.88em;
    padding: 6px 3px;
    text-align: center;
  }
  .avatars .more {
    background: #edf7f4;
    border-style: dashed;
    justify-content: center;
  }
  .more b {
    font: 850 31px/1 var(--f-num);
    color: #236b59;
  }
  .expanded {
    margin-top: 6px;
  }
  .frames {
    grid-template-columns: repeat(auto-fit, minmax(min(72px, 100%), 1fr));
  }
  .frames button {
    background: linear-gradient(160deg, #fffcf3, #edf3f9);
  }
  .frames button[aria-pressed='true'] {
    background: linear-gradient(150deg, #fff2be, #ffd880);
  }
  .colors i {
    width: 13px;
    height: 13px;
    border-radius: 50%;
  }
  .error {
    color: #a4333e;
    margin: 0;
  }
  .save,
  .switch {
    width: 100%;
    justify-content: center;
  }
  .switcher {
    border-top: 1px solid #d9d3c2;
    margin-top: 14px;
    padding-top: 12px;
  }
  .accounts {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
    margin-bottom: 9px;
  }
  .accounts span {
    overflow-wrap: anywhere;
  }
  .switch :global(svg) {
    rotate: 180deg;
  }
</style>
