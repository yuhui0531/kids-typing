<!-- 多人家庭先选成员，再按需编辑当前档案的外观。by AI.Coding -->
<script lang="ts">
  import { tick } from 'svelte';
  import OfflineStatus from '../../pwa/OfflineStatus.svelte';
  import { AVATARS, featuredAvatarIds } from '../art';
  import { app } from '../state.svelte';
  import { memberLabel } from '../../activities/islands/history';
  import { ApiError, errorText } from '../../store/family';
  import type { Profile } from '../../store/db';
  import {
    animatedAvatarFrames,
    animatedAvatarIds,
    avatarFrames,
    featuredAppearance,
    isAvatarFrame,
    isNicknameColor,
    MAX_NICKNAME_LENGTH,
    memberNameColor,
    memberNameGradient,
    memberNameOutline,
    nicknameColors,
    occupiedAppearance,
    SHOWCASE_LIMIT,
    visibleMemberAvatar,
    type AvatarFrame,
    type MemberAppearancePatch,
    type NicknameColor,
  } from '../../engine/member-appearance';
  import Avatar from './Avatar.svelte';
  import Icon from './Icon.svelte';
  import BadgeArt from './BadgeArt.svelte';
  import MiniBadgeStrip from './MiniBadgeStrip.svelte';
  import { ownedShowcaseItems, selectedShowcaseItems, type ShowcaseItem } from '../showcase';

  let {
    profile,
    label,
    disabled = false,
    size = 34,
    prominent = false,
    trial = false,
    onSwitch,
  }: {
    profile: Profile;
    label?: string;
    disabled?: boolean;
    size?: number;
    prominent?: boolean;
    trial?: boolean;
    onSwitch?: (id: string) => Promise<void>;
  } = $props();

  const titleId = $props.id();
  const formId = titleId + '-form';
  const colors = Object.keys(nicknameColors) as NicknameColor[];
  const frames = Object.keys(avatarFrames) as AvatarFrame[];
  const avatarIds = Object.keys(AVATARS);
  let dialog: HTMLDialogElement;
  let nickname = $state('');
  let avatar = $state('');
  let frame = $state<AvatarFrame>('none');
  let featured = $state(featuredAvatarIds(''));
  let moreAvatars = $state(false);
  let featuredFrames = $state(featuredAppearance<AvatarFrame>(frames, 'none'));
  let moreFrames = $state(false);
  let featuredColors = $state(featuredAppearance<NicknameColor>(colors, 'default'));
  let moreColors = $state(false);
  let color = $state<NicknameColor>('default');
  let showcase = $state.raw<string[]>([]);
  let originalShowcase = $state.raw<readonly string[]>([]);
  let showcaseOpen = $state(false);
  let showcaseNotice = $state('');
  const showcaseEditLabel = $derived(showcaseOpen ? '收起徽章选择' : '编辑徽章展览');
  const ownedBadges = $derived(ownedShowcaseItems(profile.badges));
  const shownBadges = $derived(selectedShowcaseItems(ownedBadges, showcase));
  const savedBadges = $derived(selectedShowcaseItems(ownedBadges, profile.showcase));
  const badgeChanged = $derived(
    showcase.length !== originalShowcase.length ||
      showcase.some((id, index) => id !== originalShowcase[index]),
  );
  let initial = $state.raw<Required<MemberAppearancePatch>>({
    avatar: '',
    nickname: '',
    nicknameColor: 'default',
    avatarFrame: 'none',
  });
  let message = $state('');
  let saving = $state(false);
  let picking = $state(false);
  let chooseOnStart = $state<boolean>();
  let savingStartup = $state(false);
  let discard: HTMLDialogElement;
  let pendingAction = $state<'profiles' | 'pick' | 'close'>('close');
  let pendingMember = $state('');
  const multiple = $derived(app.profiles.length > 1);
  const displayName = $derived(label ?? memberLabel(profile, app.profiles));
  const patch = $derived<MemberAppearancePatch>({
    ...(avatar !== initial.avatar && { avatar }),
    ...(nickname.trim() !== initial.nickname && { nickname: nickname.trim() }),
    ...(color !== initial.nicknameColor && { nicknameColor: color }),
    ...(frame !== initial.avatarFrame && { avatarFrame: frame }),
  });
  const edited = $derived(badgeChanged || Object.keys(patch).length > 0);
  const occupied = $derived(occupiedAppearance(app.profiles, profile.id));
  const unavailable = $derived(
    (patch.avatar !== undefined && occupied.avatar.has(patch.avatar)) ||
      (patch.avatarFrame !== undefined && occupied.avatarFrame.has(patch.avatarFrame)) ||
      (patch.nicknameColor !== undefined && occupied.nicknameColor.has(patch.nicknameColor)),
  );

  /** 重读本人已保存的外观，放弃修改后不将草稿带入下一次编辑。 */
  function readAppearance() {
    nickname = profile.name ?? '';
    avatar = visibleMemberAvatar(profile.avatar);
    frame = isAvatarFrame(profile.settings.avatarFrame) ? profile.settings.avatarFrame : 'none';
    featured = featuredAvatarIds(avatar);
    moreAvatars = false;
    color = isNicknameColor(profile.settings.nicknameColor)
      ? profile.settings.nicknameColor
      : 'default';
    featuredFrames = featuredAppearance(frames, frame);
    featuredColors = featuredAppearance(colors, color);
    moreFrames = moreColors = false;
    originalShowcase = (profile.showcase ?? [])
      .filter((id) => ownedBadges.has(id))
      .slice(0, SHOWCASE_LIMIT);
    showcase = [...originalShowcase];
    showcaseOpen = false;
    showcaseNotice = '';
    initial = { avatar, nickname: nickname.trim(), nicknameColor: color, avatarFrame: frame };
    message = '';
  }

  /** 多人家庭直接显示同一家庭的其他头像。设备偏好只读当前家庭的本机库。 */
  async function open() {
    app.syncIfStale();
    readAppearance();
    picking = multiple;
    chooseOnStart = undefined;
    await tick();
    if (!dialog?.isConnected || dialog.open) return;
    dialog.showModal();
    const repo = app.repo;
    if (!repo || !multiple) return;
    dialog.querySelector<HTMLButtonElement>('.accounts button')?.focus();
    try {
      const value = await repo.getMeta('chooseMemberOnStart');
      if (repo === app.repo) chooseOnStart = !!value;
    } catch {
      message = '暂时读不到这台电脑的选人设置，请重新打开头像试试。';
    }
  }

  /** 设备偏好立即保存，不改动云端的家庭成员设置。 */
  async function setStartup(input: HTMLInputElement) {
    const repo = app.repo;
    if (!repo || savingStartup) {
      input.checked = !!chooseOnStart;
      return;
    }
    const next = input.checked;
    savingStartup = true;
    message = '';
    try {
      await repo.setMeta('chooseMemberOnStart', next);
      if (repo === app.repo) chooseOnStart = next;
    } catch {
      input.checked = !!chooseOnStart;
      message = '选人设置未保存，请重试。';
    } finally {
      savingStartup = false;
    }
  }

  /** 收起后仍可从前三张卡片看到刚选的头像。 */
  function toggleMoreAvatars() {
    if (moreAvatars) featured = featuredAvatarIds(avatar);
    moreAvatars = !moreAvatars;
  }

  function toggleMoreFrames() {
    if (moreFrames) featuredFrames = featuredAppearance(frames, frame);
    moreFrames = !moreFrames;
  }

  function toggleMoreColors() {
    if (moreColors) featuredColors = featuredAppearance(colors, color);
    moreColors = !moreColors;
  }

  function toggleBadge(id: string) {
    showcaseNotice = '';
    if (showcase.includes(id)) showcase = showcase.filter((badge) => badge !== id);
    else if (showcase.length < SHOWCASE_LIMIT) showcase = [...showcase, id];
    else showcaseNotice = `最多展示 ${SHOWCASE_LIMIT} 枚，请先取下一枚。`;
  }

  /** 只保存本次编辑的外观项，防止覆盖其他设备更新的字段。 */
  async function save(event?: SubmitEvent) {
    event?.preventDefault();
    if (saving || !edited || unavailable) return;
    saving = true;
    message = '';
    try {
      const memberId = profile.id;
      if (Object.keys(patch).length && !(await app.setMemberAppearance(memberId, patch))) return;
      if (badgeChanged && !(await app.setShowcase(showcase, memberId))) return;
      if (event) dialog.close();
      else await finishAction();
    } catch (error) {
      if (error instanceof ApiError && error.code === 'appearance in use') app.requestSync(0);
      if (!(await app.onApiError(error))) message = errorText(error);
    } finally {
      saving = false;
    }
  }

  /** 只有真正有改动时才询问。未应用的试穿不能代替购买或应用确认。 */
  function requestAction(action: typeof pendingAction, id = '') {
    if (saving) return;
    pendingAction = action;
    pendingMember = id;
    if ((!picking && edited) || (trial && (id || action === 'profiles'))) discard.showModal();
    else void finishAction();
  }

  /** 按档案 ID 切换，读取完成前保持遮罩，防止误开下一人的课程。 */
  async function finishAction() {
    discard?.close();
    if (pendingMember && onSwitch) {
      saving = true;
      try {
        await onSwitch(pendingMember);
      } finally {
        saving = false;
        dialog?.close();
      }
    } else if (pendingAction === 'pick') {
      readAppearance();
      picking = true;
      await tick();
      dialog.querySelector<HTMLButtonElement>('.accounts button')?.focus();
    } else {
      dialog.close();
      if (pendingAction === 'profiles') {
        app.requestSync(0);
        app.route = { name: 'profiles' };
      }
    }
  }

  /** 从换人页进入外观表单后，让键盘从新面板的首个控件开始。 */
  async function editAppearance() {
    readAppearance();
    picking = false;
    await tick();
    dialog.querySelector<HTMLInputElement>('input[type="text"],input:not([type])')?.focus();
  }
</script>

<button
  class="cap btn member-trigger"
  class:prominent
  type="button"
  aria-haspopup="dialog"
  aria-label={displayName}
  data-member-id={profile.id}
  {disabled}
  onclick={open}
>
  <span class="trigger-portrait">
    <Avatar name={profile.avatar} frame={profile.settings.avatarFrame} {size} />
  </span>
  <span class="trigger-info">
    <span class="trigger-name" class:long={displayName.length > 4}>
      {@render nameColor(displayName, profile.settings.nicknameColor, profile.settings.animations)}
    </span>
    {#if prominent}<MiniBadgeStrip items={savedBadges} large decorative />{/if}
  </span>
  <svg class="trigger-chevron" viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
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

{#snippet nameColor(text: string, tone: NicknameColor | undefined, motion: boolean)}
  {@const gradient = memberNameGradient(tone)}
  <span
    class="member-name"
    data-gradient={gradient ? (motion ? 'moving' : 'still') : undefined}
    style:color={memberNameColor(tone)}
    style:--nickname-gradient={gradient}
    style:--nickname-outline={memberNameOutline(tone)}
  >
    {text}
  </span>
{/snippet}

{#snippet miniBadge(item: ShowcaseItem)}
  {#if !item.collectionInfo}
    <BadgeArt id={item.id} size={18} />
  {:else}
    <span aria-hidden="true">{item.icon}</span>
  {/if}
{/snippet}

<dialog
  class="popup-panel member-sheet"
  class:quick={picking}
  data-member-appearance
  bind:this={dialog}
  aria-labelledby={titleId}
  oncancel={(event) => {
    event.preventDefault();
    requestAction('close');
  }}
>
  <header>
    <div class="identity">
      <div class="identity-portrait">
        <Avatar name={avatar || profile.avatar} {frame} size={50} />
      </div>
      <div class="identity-label">
        <h2 id={titleId}>
          {@render nameColor(
            picking ? displayName : nickname.trim() || displayName,
            color,
            profile.settings.animations,
          )}
        </h2>
        <div class="mini-showcase">
          <MiniBadgeStrip items={shownBadges} />
          <button
            class="showcase-edit"
            class:bare={shownBadges.length > 0}
            type="button"
            aria-label={showcaseEditLabel}
            title={showcaseEditLabel}
            aria-expanded={showcaseOpen}
            aria-controls={showcaseOpen ? titleId + '-badges' : undefined}
            disabled={saving}
            onclick={() => (showcaseOpen = !showcaseOpen)}
          >
            <span aria-hidden="true">{showcaseOpen ? '−' : '+'}</span>
            {#if !shownBadges.length}徽章展览{/if}
          </button>
        </div>
      </div>
    </div>
    <button
      class="popup-close"
      type="button"
      aria-label="关闭"
      disabled={saving}
      onclick={() => requestAction('close')}
    >
      <Icon name="close" size={18} />
    </button>
  </header>

  <form id={formId} onsubmit={save}>
    <div class="appearance-scroll">
      <fieldset class="appearance-fields" disabled={saving}>
        {#if showcaseOpen}
          <fieldset class="showcase-picker" id={titleId + '-badges'}>
            <legend>
              徽章展览 <span class="current-color">{showcase.length} / {SHOWCASE_LIMIT}</span>
            </legend>
            {#if ownedBadges.size}
              <div class="badge-options">
                {#each ownedBadges.values() as item (item.id)}
                  <button
                    type="button"
                    aria-pressed={showcase.includes(item.id)}
                    onclick={() => toggleBadge(item.id)}
                  >
                    <span class="mini-badge">{@render miniBadge(item)}</span>
                    {item.title}
                  </button>
                {/each}
              </div>
              {#if showcaseNotice}<p class="showcase-notice" role="status">{showcaseNotice}</p>{/if}
            {:else}
              <p class="showcase-notice">获得徽章后，就可以摆在这里。</p>
            {/if}
          </fieldset>
        {/if}
        <div class="identity-options">
          <label>
            昵称<input class="cap" maxlength={MAX_NICKNAME_LENGTH} bind:value={nickname} />
          </label>
          <fieldset>
            <legend>
              昵称颜色 <span class="current-color">{nicknameColors[color].label}</span>
            </legend>
            {#snippet colorOption(id: NicknameColor)}
              {@const tone = nicknameColors[id]}
              {@const taken =
                id !== profile.settings.nicknameColor && occupied.nicknameColor.has(id)}
              <button
                type="button"
                aria-label={taken ? tone.label + '，家人正在使用' : tone.label}
                title={taken ? tone.label + ' · 家人正在使用' : tone.label}
                class:taken
                disabled={taken}
                aria-pressed={color === id}
                onclick={() => (color = id)}
              >
                <span
                  class:gradient={'gradient' in tone}
                  style:background-image={memberNameGradient(id)}
                  style:background-color={tone.value}
                  style:color={'outline' in tone ? tone.outline : undefined}
                  aria-hidden="true"
                >
                  {#if color === id}<Icon name="check" size={13} />{/if}
                </span>
              </button>
            {/snippet}
            <div class="colors">
              {#each featuredColors as id (id)}
                {@render colorOption(id)}
              {/each}
              <button
                class="color-more"
                type="button"
                aria-expanded={moreColors}
                onclick={toggleMoreColors}
              >
                <b aria-hidden="true">{moreColors ? '−' : '+'}</b>
                {moreColors ? '收起昵称颜色' : '更多昵称颜色'}
              </button>
            </div>
            {#if moreColors}
              <div class="colors color-extras" role="group" aria-label="更多昵称色板">
                {#each colors.filter((id) => !featuredColors.includes(id)) as id (id)}
                  {@render colorOption(id)}
                {/each}
              </div>
            {/if}
          </fieldset>
        </div>

        <fieldset class="avatar-options">
          <legend>头像样式</legend>
          {#snippet avatarOption(id: string)}
            {@const taken = id !== visibleMemberAvatar(profile.avatar) && occupied.avatar.has(id)}
            <button
              type="button"
              aria-label={AVATARS[id]!.label + (taken ? '，家人正在使用' : '')}
              title={taken ? '家人正在使用' : undefined}
              class:taken
              disabled={taken}
              aria-pressed={avatar === id}
              onclick={() => (avatar = id)}
            >
              <Avatar name={id} size={44} animated={avatar === id} />
              <span class="choice-name">{AVATARS[id]!.label}</span>
              {#if animatedAvatarIds.some((animated) => animated === id)}
                <span class="motion-label" aria-hidden="true">动态</span>
              {/if}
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
              <span class="choice-name">{moreAvatars ? '收起头像' : '更多头像'}</span>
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

        <fieldset class="frame-options">
          <legend>头像框</legend>
          {#snippet frameOption(id: AvatarFrame)}
            {@const taken = id !== profile.settings.avatarFrame && occupied.avatarFrame.has(id)}
            <button
              type="button"
              aria-label={avatarFrames[id] + (taken ? '，家人正在使用' : '')}
              title={taken ? '家人正在使用' : undefined}
              class:taken
              disabled={taken}
              aria-pressed={frame === id}
              onclick={() => (frame = id)}
            >
              <Avatar
                name={avatar || profile.avatar}
                frame={id}
                size={46}
                animated={frame === id}
              />
              {avatarFrames[id]}
              {#if Object.hasOwn(animatedAvatarFrames, id)}
                <span class="motion-label" aria-hidden="true">动态</span>
              {/if}
            </button>
          {/snippet}
          <div class="choices avatars frames frame-featured">
            {#each featuredFrames as id (id)}
              {@render frameOption(id)}
            {/each}
            <button
              type="button"
              class="more"
              aria-expanded={moreFrames}
              onclick={toggleMoreFrames}
            >
              <b aria-hidden="true">{moreFrames ? '−' : '＋'}</b>
              <span class="choice-name">{moreFrames ? '收起头像框' : '更多头像框'}</span>
            </button>
          </div>
          {#if moreFrames}
            <div class="choices avatars frames expanded" role="group" aria-label="更多头像框样式">
              {#each frames.filter((id) => !featuredFrames.includes(id)) as id (id)}
                {@render frameOption(id)}
              {/each}
            </div>
          {/if}
        </fieldset>
      </fieldset>
    </div>
  </form>

  <footer class="sheet-footer">
    <OfflineStatus />
    {#if message || unavailable}
      <p class="error" role="alert">{message || '刚选的样式已被家人使用，请换一个。'}</p>
    {/if}
    {#if picking}
      <h3>换人练习</h3>
      <div class="accounts" role="group" aria-label="家庭成员">
        {#each app.profiles.filter((person) => person.id !== profile.id) as person (person.id)}
          {@const personName = memberLabel(person, app.profiles)}
          {@const badges = selectedShowcaseItems(
            ownedShowcaseItems(person.badges),
            person.showcase,
          )}
          <button
            class="cap btn"
            type="button"
            disabled={saving}
            aria-label={personName}
            data-member-id={person.id}
            onclick={() => requestAction('pick', person.id)}
          >
            <Avatar name={person.avatar} frame={person.settings.avatarFrame} size={30} />
            <span class="account-label">
              {@render nameColor(
                personName,
                person.settings.nicknameColor,
                person.settings.animations,
              )}
              <MiniBadgeStrip items={badges} decorative />
            </span>
          </button>
        {/each}
      </div>
      {#if multiple}
        <label class="shared">
          <input
            type="checkbox"
            disabled={saving || chooseOnStart === undefined}
            aria-busy={savingStartup}
            onclick={(e) => {
              if (savingStartup) e.preventDefault();
            }}
            checked={!!chooseOnStart}
            onchange={(e) => setStartup(e.currentTarget)}
          />
          这台电脑每次先选人
        </label>
      {/if}
    {/if}
    <div class="dialog-actions">
      <button
        class="cap btn switch"
        type="button"
        disabled={saving}
        onclick={() => requestAction(multiple && !picking ? 'pick' : 'profiles')}
      >
        {multiple && !picking ? '返回选人' : '切换账号'}
        <Icon name="back" size={16} />
      </button>
      {#if picking}
        <button class="cap btn" type="button" disabled={saving} onclick={editAppearance}>
          <Icon name="edit" size={18} />编辑外观
        </button>
      {:else}
        <button
          class="cap btn primary save"
          type="submit"
          form={formId}
          disabled={saving || !edited || unavailable}
        >
          {saving ? '正在保存…' : '保存设置'}
        </button>
      {/if}
    </div>
  </footer>
</dialog>

<!-- 始终由最上层弹窗接管 Esc。放弃试穿不扣币，也不提交当前搭配。 -->
<dialog
  class="popup-panel discard"
  data-member-appearance
  bind:this={discard}
  aria-labelledby={titleId + '-discard'}
>
  <h3 id={titleId + '-discard'}>{edited ? '外观修改还没保存' : '试穿的搭配还没应用'}</h3>
  <p>{edited ? '要保存刚才的修改吗？' : '换人后这套试穿会取消，已保存的搭配不变。'}</p>
  <div class="dialog-actions">
    <button class="cap btn small" onclick={() => discard.close()}>
      {edited ? '继续编辑' : '先不换人'}
    </button>
    <button class="cap btn small" onclick={finishAction}>
      {edited ? '放弃修改' : '放弃试穿并换人'}
    </button>
    {#if edited}
      <button
        class="cap btn small primary"
        disabled={unavailable}
        onclick={() => {
          discard.close();
          void save();
        }}
      >
        保存修改
      </button>
    {/if}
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
  .trigger-portrait {
    display: grid;
    flex: none;
    place-items: center;
  }
  .trigger-info {
    display: grid;
    min-width: 0;
    grid-template-columns: minmax(0, 1fr);
  }
  /* 海岛页的顶栏空间有限，允许昵称和同名编号换行以保留区分信息。 */
  .trigger-name {
    white-space: normal;
    text-wrap: balance;
    overflow-wrap: anywhere;
    line-height: 1.1;
  }
  .member-trigger:not(.prominent) .trigger-name.long {
    font-size: 0.9em;
  }
  .member-trigger :global(svg) {
    flex: none;
  }
  .member-trigger.prominent {
    justify-content: flex-start;
    gap: 7px;
    padding: 4px 8px;
  }
  .prominent .trigger-name {
    font-size: clamp(15px, 1.5vw, 22px);
    line-height: 1.1;
    font-weight: 800;
  }
  .prominent .trigger-info {
    gap: 2px;
  }
  .prominent .trigger-chevron {
    margin-inline-start: auto;
  }
  /* 地图直接显示全名和同名编号。五枚徽章缩在单独一行，不挤高顶栏。 */
  @media (min-width: 980px) {
    .member-trigger.prominent {
      gap: 4px;
      padding: 3px 6px;
    }
    .prominent .trigger-info {
      flex: 1;
      container-type: inline-size;
    }
    .prominent .trigger-name.long {
      font-size: 16px;
    }
    .prominent .trigger-info :global(.mini-badge-strip.large) {
      --badge-size: min(22px, 20cqi - 2px);
      justify-content: center;
    }
  }
  @media (min-width: 980px) and (max-height: 655px) {
    .member-trigger.prominent {
      padding-block: 1px;
    }
    .prominent .trigger-info :global(.mini-badge-strip.large) {
      --badge-size: 16px;
    }
    .prominent .trigger-info :global(.mini-badge) {
      font-size: 14px;
    }
  }
  @media (max-width: 700px) {
    .member-trigger.prominent {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
      justify-items: start;
      align-content: center;
      gap: 2px 4px;
      padding: 4px;
    }
    .prominent .trigger-portrait :global(svg) {
      max-width: 41px;
      max-height: 41px;
    }
    .prominent .trigger-info {
      display: contents;
    }
    .prominent .trigger-name {
      justify-self: stretch;
      min-width: 0;
      white-space: normal;
      overflow-wrap: anywhere;
    }
    .prominent .trigger-info :global(.mini-badge-strip) {
      grid-row: 2;
      grid-column: 1 / -1;
    }
    .prominent .trigger-chevron {
      grid-column: 3;
      width: 12px;
    }
  }
  .member-sheet {
    /* 覆盖全局外边距重置，菜单按可视窗口居中。 */
    position: fixed;
    inset: 0;
    margin: auto;
    width: min(820px, calc(100vw - 28px));
    height: fit-content;
    max-height: calc(100dvh - 32px);
    overflow: hidden;
    padding: clamp(14px, 2.8vw, 24px);
    color: var(--ink);
    text-align: left;
  }
  .member-sheet[open] {
    display: flex;
    flex-direction: column;
  }
  .quick {
    width: min(530px, calc(100vw - 28px));
    overflow-y: auto;
  }
  .quick .mini-showcase,
  .quick form {
    display: none;
  }
  .quick header {
    margin-bottom: 0;
  }
  .quick h3 {
    font-size: 17px;
    margin-bottom: 10px;
  }
  .shared {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 12px 0 18px;
    font-size: 16px;
    cursor: pointer;
  }
  .shared input {
    width: 18px;
    height: 18px;
    accent-color: #1666b3;
  }
  .discard {
    width: min(450px, calc(100vw - 28px));
    margin: auto;
    padding: 20px;
    color: var(--ink);
  }
  .discard p {
    margin: 12px 0 18px;
  }
  .discard .dialog-actions {
    flex-wrap: wrap;
  }
  header,
  .identity {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  header {
    flex: none;
    align-items: flex-start;
    justify-content: space-between;
    margin-bottom: 14px;
  }
  .identity,
  .identity-label {
    min-width: 0;
  }
  .identity-portrait {
    flex: none;
    display: grid;
    place-items: center;
  }
  .mini-showcase {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 4px;
    margin-top: 2px;
  }
  .mini-badge {
    display: inline-grid;
    flex: none;
    width: 22px;
    height: 22px;
    place-items: center;
    border: 1px solid #e3ce9e;
    border-radius: 6px;
    background: #fff3d3;
    font-size: 13px;
    line-height: 1;
  }
  .showcase-edit.bare:not(:hover, :focus-visible, [aria-expanded='true']) {
    border-color: transparent;
    background: transparent;
  }
  .showcase-edit {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
    min-width: 26px;
    min-height: 26px;
    padding: 0 5px;
    border: 1px dashed #718a82;
    border-radius: 6px;
    background: #edf7f4;
    color: #255e52;
    font: 700 12px/1 var(--f-body);
  }
  .showcase-edit span {
    font-size: 17px;
  }
  .badge-options {
    display: flex;
    max-height: 135px;
    flex-wrap: wrap;
    gap: 4px;
    overflow-y: auto;
    padding: 2px 3px 4px 1px;
  }
  .badge-options button {
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 2px 5px;
    border: 1px solid #d6cfc1;
    border-radius: 7px;
    background: var(--paper);
    color: var(--ink);
    font: 650 12px/1.2 var(--f-body);
  }
  .badge-options button[aria-pressed='true'] {
    border-color: #9b742f;
    background: #ffdf8a;
  }
  .showcase-notice {
    margin: 4px 0 0;
    font-size: 13px;
    color: var(--ink-soft);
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
  /* 展开全部头像时只滚动选项，保存和切换账号都留在菜单底部。 */
  form {
    display: flex;
    flex-direction: column;
    min-height: 0;
  }
  .appearance-scroll {
    min-height: 0;
    overflow-y: auto;
    scrollbar-width: thin;
    padding: 4px 4px 8px;
  }
  /* 选项各自占满一行，展开头像时后面的头像框整体下移。 */
  .appearance-fields {
    display: grid;
    gap: 14px;
  }
  .identity-options {
    display: grid;
    grid-template-columns: minmax(0, 360px) auto;
    align-items: start;
    gap: 20px;
  }
  label {
    display: grid;
    gap: 5px;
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
  .choices {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 7px;
  }
  .colors {
    display: flex;
    align-items: center;
    gap: 5px;
    min-height: 40px;
    flex-wrap: wrap;
  }
  .color-extras {
    display: grid;
    grid-template-columns: repeat(8, 40px);
    justify-content: start;
    margin-top: 4px;
  }
  .current-color {
    margin-left: 4px;
    color: var(--ink-soft);
    font-size: 0.85em;
    font-weight: 600;
  }
  .colors button {
    display: grid;
    place-items: center;
    width: 40px;
    height: 40px;
    border: 1.5px solid #d6cfc1;
    border-radius: 50%;
    padding: 3px;
    background: var(--card);
  }
  .colors button[aria-pressed='true'] {
    border: 2px solid var(--ink);
    background: #ffdf8a;
  }
  .colors button.taken,
  .choices button.taken {
    opacity: 0.46;
    cursor: not-allowed;
  }
  .colors .color-more {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    width: auto;
    padding: 3px 7px;
    border-style: dashed;
    border-radius: 7px;
    background: #edf7f4;
    color: #255e52;
    font: 700 0.78em/1.1 var(--f-body);
    white-space: nowrap;
  }
  .color-more b {
    font-size: 17px;
  }
  .colors button span {
    display: grid;
    place-items: center;
    width: 21px;
    height: 21px;
    border-radius: 50%;
    color: white;
  }
  .colors button .gradient {
    background-size: 120% 100%;
    box-shadow: inset 0 0 0 1px #fff5;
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
    position: relative;
    flex-direction: column;
    font-size: 0.88em;
    padding: 8px 3px;
    text-align: center;
  }
  .avatar-options .avatars button {
    flex-direction: row;
    justify-content: flex-start;
    gap: 7px;
    min-height: 59px;
    padding: 5px 9px;
    text-align: left;
  }
  .avatar-options .avatars button :global(svg) {
    flex: none;
  }
  .choice-name {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .motion-label {
    position: absolute;
    top: 3px;
    right: 3px;
    padding: 1px 3px;
    border-radius: 5px;
    background: #e5dff8;
    color: #493d70;
    font-size: 0.7em;
    line-height: 1.2;
  }
  .avatar-options .avatars .more,
  .frame-options .frames .more {
    background: #edf7f4;
    border-style: dashed;
  }
  .more b {
    flex: none;
    width: 36px;
    font: 850 29px/1 var(--f-num);
    text-align: center;
    color: #236b59;
  }
  .expanded {
    margin-top: 6px;
  }
  .frames:not(.frame-featured) {
    grid-template-columns: repeat(6, minmax(0, 1fr));
  }
  .frames button {
    background: linear-gradient(160deg, #fffcf3, #edf3f9);
  }
  .frames button[aria-pressed='true'] {
    background: linear-gradient(150deg, #fff2be, #ffd880);
  }
  .error {
    color: #a4333e;
    margin: 0 0 8px;
  }
  .save,
  .switch {
    justify-content: center;
    white-space: nowrap;
  }
  .save {
    min-width: 184px;
  }
  .sheet-footer {
    flex: none;
    border-top: 1px solid #d9d3c2;
    margin-top: 12px;
    padding: 12px 4px 5px;
  }
  .dialog-actions {
    display: flex;
    justify-content: space-between;
    gap: 12px;
  }
  .accounts {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
    margin-bottom: 9px;
    max-height: min(26dvh, 170px);
    overflow-y: auto;
    padding-bottom: 6px;
  }
  .account-label {
    display: grid;
    gap: 2px;
    min-width: 0;
    text-align: left;
    text-wrap: balance;
    overflow-wrap: anywhere;
  }
  .switch :global(svg) {
    rotate: 180deg;
  }

  @media (max-width: 800px) {
    .frames:not(.frame-featured) {
      grid-template-columns: repeat(5, minmax(0, 1fr));
    }
  }
  @media (max-width: 540px) {
    .identity-options {
      grid-template-columns: minmax(0, 1fr);
      gap: 10px;
    }
    .avatar-options .avatars {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .frames:not(.frame-featured) {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
  }
  @media (max-width: 440px) {
    .color-extras {
      grid-template-columns: repeat(5, 40px);
    }
    .dialog-actions > button {
      flex: 1;
      min-width: 0;
      padding: 9px 6px;
      font-size: 16px;
    }
    .accounts {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
