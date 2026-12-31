<!-- 选档案 / 新建档案（选头像即可，名字可选）。by AI.Coding -->
<script lang="ts">
  import { memberLabel } from '../../activities/islands/history';
  import { tick } from 'svelte';
  import OfflineStatus from '../../pwa/OfflineStatus.svelte';
  import { unlockAudio } from '../../audio/sound';
  import { AVATARS, featuredAvatarIds } from '../art';
  import {
    MAX_NICKNAME_LENGTH,
    memberNameColor,
    memberNameGradient,
    memberNameOutline,
    occupiedAppearance,
  } from '../../engine/member-appearance';
  import { app } from '../state.svelte';
  import { ApiError, errorText } from '../../store/family';
  import Avatar from '../components/Avatar.svelte';
  import Mascot from '../components/Mascot.svelte';
  import Icon from '../components/Icon.svelte';
  import MiniBadgeStrip from '../components/MiniBadgeStrip.svelte';
  import SyncChip from '../components/SyncChip.svelte';
  import PinField from '../components/PinField.svelte';
  import Account from './Account.svelte';
  import { ownedShowcaseItems, selectedShowcaseItems } from '../showcase';

  let wantAdd = $state(false);
  // 未确认云端名单时只显示已存在的本机成员，不把暂时空白的名单当作空家庭。
  const waitingForRoster = $derived(app.familyRosterPending && !app.profiles.length);
  const adding = $derived(!app.familyRosterPending && (wantAdd || !app.profiles.length));
  const rosterHelp = $derived(
    app.authRequired === 'change'
      ? '请改密后继续同步。'
      : app.authRequired
        ? '请重新登录后继续同步。'
        : !app.online
          ? '联网后继续同步。'
          : app.syncState === 'error'
            ? '同步中断，可以从上次的位置继续。'
            : app.syncWaiting
              ? '家庭档案还在下载，请稍等。'
              : '同步完成后就能选人。',
  );
  // 没登录：首页直接是登录框
  const loginFirst = $derived(!app.family);
  // 选人前先看看别的设备上有没有新成员、新成绩
  app.syncIfStale();
  // 隐藏入口：长按小八 1 秒进家长区（家长区本身还要 PIN）
  let pressTimer = 0;
  const pressStart = () => {
    clearTimeout(pressTimer);
    pressTimer = window.setTimeout(() => (app.route = { name: 'parent', from: 'profiles' }), 1000);
  };
  const pressEnd = () => clearTimeout(pressTimer);
  let avatar = $state('');
  let name = $state('');
  let showMore = $state(false);
  let featuredSelection = $state('');
  const unavailableAvatars = $derived(occupiedAppearance(app.profiles).avatar);
  const featured = $derived(featuredAvatarIds(featuredSelection, unavailableAvatars));

  /** 新建档案也先显示三款常用头像，收起时保留当前选中的样式。 */
  function toggleAvatars() {
    if (showMore) featuredSelection = avatar;
    showMore = !showMore;
  }

  // 家庭模式：加成员要家长 PIN（服务端验证）
  let pin = $state('');
  let pinInput = $state<HTMLInputElement>();
  let addMsg = $state('');
  let entering = $state(false);
  async function select(p: (typeof app.profiles)[number]) {
    if (entering) return;
    entering = true;
    addMsg = '';
    unlockAudio();
    try {
      await app.selectProfile(p);
    } catch (e) {
      addMsg = errorText(e);
    } finally {
      entering = false;
    }
  }
  /** 离开新增流程就清空输入，不把家长凭据留给下一个孩子。 */
  function cancelNew() {
    pin = addMsg = name = avatar = featuredSelection = '';
    showMore = false;
    wantAdd = false;
  }

  /** 回车和点击都提交一次，PIN 验证完成后立即清空。 */
  async function start() {
    if (entering || app.familyRosterPending || !avatar || unavailableAvatars.has(avatar)) return;
    const family = app.family?.id;
    entering = true;
    unlockAudio();
    addMsg = '';
    try {
      if (!app.pinOk) await app.verifyPin(pin);
      pin = '';
      if (app.family?.id !== family || app.familyRosterPending) return;
      await app.createProfile(avatar, name.trim() || undefined);
    } catch (e) {
      if (e instanceof ApiError && e.code === 'appearance in use') app.requestSync(0);
      if (!(await app.onApiError(e))) addMsg = errorText(e);
    } finally {
      entering = false;
      if (addMsg && !app.pinOk) {
        pin = '';
        await tick();
        pinInput?.focus();
      }
    }
  }
</script>

<section class="screen on" id="profiles">
  {#if loginFirst}
    <div class="wl">
      <div class="wl-hero">
        <div class="wl-pal">
          <Mascot size={132} dressed={false} />
          <span class="wl-sand"></span>
        </div>
        <h1 class="wl-caps" aria-label="来练打字">
          {#each ['来', '练', '打', '字'] as ch, i (i)}
            <span class="wl-key" style:--d="{0.08 * i}s">{ch}</span>
          {/each}
        </h1>
        <p class="wl-tag">小八打字岛 · 十根手指去探险</p>
      </div>
      <Account embedded />
    </div>
  {:else}
    {#if app.recoveryPending}
      <p class="cap recovery-bar" role="status">
        <span>有 {app.recoveryPending} 次成绩尚未写入本机，请保留这个标签页。</span>
        <button
          class="cap btn small"
          disabled={app.recovering}
          onclick={() => app.recoverResults()}
        >
          重试保存成绩
        </button>
      </p>
    {/if}
    <div class="stage">
      <div class="hello">
        <button
          class="wl-pal pal-btn"
          tabindex="-1"
          aria-label="小八"
          onpointerdown={pressStart}
          onpointerup={pressEnd}
          onpointerleave={pressEnd}
          onpointercancel={pressEnd}
          oncontextmenu={(e) => e.preventDefault()}
        >
          <Mascot size={110} dressed={false} />
          <span class="wl-sand"></span>
        </button>
        <div class="bubble" role={waitingForRoster ? 'status' : undefined}>
          <div class="say">
            {waitingForRoster ? '同步家庭档案' : adding ? '选一个头像吧！' : '谁来练打字？'}
          </div>
          <div class="sub">
            {waitingForRoster ? rosterHelp : adding ? '名字可以不写' : '点一下你的头像就开始'}
          </div>
        </div>
      </div>

      {#if waitingForRoster}
        {#if app.online && (app.authRequired || app.syncState !== 'syncing' || app.syncWaiting)}
          <button type="button" class="cap btn primary" onclick={() => app.retrySync()}>
            {app.authRequired === 'change'
              ? '前往改密'
              : app.authRequired
                ? '前往登录'
                : app.syncState === 'error' || app.syncWaiting
                  ? '重试同步'
                  : '继续同步'}
          </button>
        {/if}
      {:else if adding}
        <div class="kids">
          {#each featured as a, i (a)}
            {@const taken = unavailableAvatars.has(a)}
            <button
              class="kid"
              disabled={entering || taken}
              aria-label={AVATARS[a]!.label + (taken ? '，家人正在使用' : '')}
              title={taken ? '家人正在使用' : undefined}
              class:picked={avatar === a}
              style:--bg={AVATARS[a]!.bg}
              style:--d="{0.06 * i}s"
              aria-pressed={avatar === a}
              onclick={() => (avatar = a)}
            >
              <Avatar name={a} animated={avatar === a} />
              {#if avatar === a}
                <span class="tag">{name.trim() || '我'}</span>
                <span class="tick"><Icon name="check" size={20} /></span>
              {/if}
            </button>
          {/each}
          <button
            class="kid add"
            type="button"
            disabled={entering}
            aria-expanded={showMore}
            style:--d="0.18s"
            onclick={toggleAvatars}
          >
            <span class="plus" aria-hidden="true">{showMore ? '−' : '+'}</span>
            <span class="tag">{showMore ? '收起头像' : '更多头像'}</span>
          </button>
        </div>
        {#if showMore}
          <div class="avatar-extras" role="group" aria-label="更多头像样式">
            {#each Object.entries(AVATARS).filter(([id]) => !featured.includes(id)) as [id, option] (id)}
              {@const taken = unavailableAvatars.has(id)}
              <button
                class="cap extra-avatar"
                type="button"
                disabled={entering || taken}
                aria-label={option.label + (taken ? '，家人正在使用' : '')}
                title={taken ? '家人正在使用' : undefined}
                aria-pressed={avatar === id}
                onclick={() => (avatar = id)}
              >
                <Avatar name={id} size={48} animated={avatar === id} />
                {option.label}
              </button>
            {/each}
          </div>
        {/if}
        <form
          class="make"
          onsubmit={(event) => {
            event.preventDefault();
            void start();
          }}
        >
          <label>
            名字（可不填）
            <input class="cap name" maxlength={MAX_NICKNAME_LENGTH} bind:value={name} />
          </label>
          {#if !app.pinOk}
            <div class="pin-label">
              家长 PIN
              <PinField compact bind:input={pinInput} bind:value={pin} disabled={entering} />
            </div>
          {/if}
          <button
            type="submit"
            class="cap btn primary go"
            disabled={!avatar || entering || unavailableAvatars.has(avatar)}
          >
            {entering ? '正在进入…' : '开始 →'}
          </button>
        </form>
        {#if app.profiles.length}
          <button class="quiet" disabled={entering} onclick={cancelNew}>← 回去选人</button>
        {/if}
      {:else}
        <div class="kids">
          {#each app.profiles as p, i (p.id)}
            {@const label = memberLabel(p, app.profiles)}
            {@const nickname = p.name?.trim() || label}
            {@const gradient = memberNameGradient(p.settings.nicknameColor)}
            {@const badges = selectedShowcaseItems(ownedShowcaseItems(p.badges), p.showcase)}
            <button
              class="kid"
              aria-label={p.recoveryLocalOnly ? label + '，档案仅存本机，请家长核对' : label}
              disabled={entering}
              style:--bg={AVATARS[p.avatar]?.bg}
              style:--d="{0.06 * i}s"
              onclick={() => select(p)}
            >
              <Avatar name={p.avatar} frame={p.settings.avatarFrame} />
              <span class="tag">
                <span
                  class="member-name"
                  data-gradient={gradient
                    ? p.settings.animations
                      ? 'moving'
                      : 'still'
                    : undefined}
                  style:color={memberNameColor(p.settings.nicknameColor)}
                  style:--nickname-gradient={gradient}
                  style:--nickname-outline={memberNameOutline(p.settings.nicknameColor)}
                >
                  {nickname}
                </span>
                {#if label !== nickname}
                  <span class="member-number">{label.slice(nickname.length)}</span>
                {/if}
              </span>
              {#if p.recoveryLocalOnly}
                <small>仅本机 · 请家长核对</small>
              {:else}
                <MiniBadgeStrip items={badges} decorative />
              {/if}
            </button>
          {/each}
          {#if !app.familyRosterPending}
            <button
              class="kid add"
              disabled={entering}
              style:--d="{0.06 * app.profiles.length}s"
              onclick={() => (wantAdd = true)}
            >
              <span class="plus">+</span>
              <span class="tag">新的小伙伴</span>
            </button>
          {/if}
        </div>
      {/if}
      {#if addMsg}<div class="err-msg" role="alert">{addMsg}</div>{/if}

      <footer class="foot">
        <span class="chip"><i></i>{app.family?.name}</span>
        <SyncChip />
        <button
          class="cap btn small"
          onclick={() => (app.route = { name: 'parent', from: 'profiles' })}
        >
          <Icon name="lock" size={16} /> 家长区
        </button>
      </footer>
      <OfflineStatus />
    </div>
  {/if}
  <svg class="wl-sea" viewBox="0 0 1200 120" preserveAspectRatio="none" aria-hidden="true">
    <path
      d="M0 50 Q 75 20 150 50 T 300 50 T 450 50 T 600 50 T 750 50 T 900 50 T 1050 50 T 1200 50 V120 H0 Z"
    />
  </svg>
</section>

<style>
  #profiles {
    overflow-y: auto;
    justify-content: flex-start;
  }
  /* ---------- 有档案 / 选头像 ---------- */
  .stage {
    position: relative;
    z-index: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 30px;
    width: min(1000px, 100%);
    flex-shrink: 0;
    margin-block: auto;
    padding: 16px 0 110px;
  }
  .hello {
    display: flex;
    align-items: center;
    gap: 34px;
  }
  .bubble {
    position: relative;
    padding: 16px 26px 14px;
    background: var(--card);
    border: var(--bw) solid var(--ink);
    border-radius: 26px;
    box-shadow: 0 6px 0 var(--ink);
    rotate: -1.5deg;
  }
  .bubble::before {
    content: '';
    position: absolute;
    left: -15px;
    top: 50%;
    width: 22px;
    height: 22px;
    background: var(--card);
    border-left: var(--bw) solid var(--ink);
    border-bottom: var(--bw) solid var(--ink);
    transform: translateY(-50%) rotate(45deg);
    border-radius: 0 0 0 5px;
  }
  .say {
    font: 42px/1.15 var(--f-head);
    letter-spacing: 2px;
  }
  .sub {
    margin-top: 4px;
    font-size: 18px;
    color: var(--ink-soft);
  }
  .kids {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 26px;
    padding-top: 6px;
  }
  .avatar-extras {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 8px;
    padding: 4px;
  }
  .extra-avatar {
    display: grid;
    justify-items: center;
    gap: 3px;
    padding: 5px 8px;
    min-width: 76px;
    font-weight: 700;
  }
  .extra-avatar[aria-pressed='true'] {
    background: #ffdf8a;
  }
  .kid {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
    width: 176px;
    padding: 20px 12px 16px;
    background: color-mix(in srgb, var(--bg, var(--paper-2)) 55%, var(--card));
    border: var(--bw) solid var(--ink);
    border-bottom-width: 10px;
    border-radius: 24px;
    rotate: -2deg;
    transition:
      rotate 0.18s,
      translate 0.18s,
      border-bottom-width 0.08s;
    animation: drop 0.5s cubic-bezier(0.3, 1.5, 0.5, 1) var(--d) both;
  }
  .kid:nth-child(even) {
    rotate: 2.5deg;
  }
  .kid > :global(svg) {
    width: 112px;
    height: 112px;
  }
  .kid:hover,
  .kid.picked {
    rotate: 0deg;
    translate: 0 -6px;
  }
  .kid:active {
    translate: 0 3px;
    border-bottom-width: 5px;
  }
  .kid.picked {
    outline: 5px solid var(--ring);
    outline-offset: 3px;
  }
  .tag {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 4px 10px;
    max-width: 100%;
    overflow-wrap: anywhere;
    text-wrap: balance;
    line-height: 1.2;
    font-size: 19px;
    font-weight: 700;
    background: var(--card);
    border: 2px solid var(--ink);
    border-radius: 18px;
  }
  .member-number {
    flex: none;
    white-space: nowrap;
    font: 800 16px/1.2 var(--f-num);
  }
  .tick {
    position: absolute;
    top: -12px;
    right: -12px;
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    color: #fff;
    background: var(--good);
    border: var(--bw) solid var(--ink);
    border-radius: 50%;
  }
  .kid.add {
    background: transparent;
    border-style: dashed;
    border-bottom-width: var(--bw);
    color: var(--ink-soft);
  }
  .kid.add .tag {
    background: none;
    border-color: transparent;
  }
  .plus {
    display: grid;
    place-items: center;
    width: 112px;
    height: 112px;
    font: 60px/1 var(--f-num);
    border: var(--bw) dashed var(--ink-soft);
    border-radius: 50%;
  }
  .make {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    align-items: flex-end;
    gap: 16px;
    padding: 16px 20px 20px;
    background: var(--card);
    border: var(--bw) solid var(--ink);
    border-radius: 22px;
    box-shadow: 0 8px 0 var(--ink);
  }
  .make label,
  .pin-label {
    display: flex;
    flex-direction: column;
    gap: 6px;
    font-size: 15px;
    font-weight: 700;
    color: var(--ink-soft);
  }
  .make input.name {
    height: 52px;
    box-shadow: 0 3px 0 color-mix(in srgb, var(--ink) 22%, transparent);
    transition:
      border-color 0.15s,
      box-shadow 0.15s;
  }
  .make input.name:focus {
    outline: none;
    border-color: var(--index);
    box-shadow: 0 4px 0 var(--index);
  }
  .recovery-bar {
    position: relative;
    z-index: 2;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 10px 14px;
    margin: 14px auto 0;
    width: min(680px, 100%);
    padding: 10px 16px;
    background: var(--paper-2);
    font-size: 15px;
    font-weight: 700;
  }
  .make input.name {
    width: 230px;
  }
  .go {
    min-width: 150px;
    justify-content: center;
  }
  .quiet {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 6px 10px;
    background: none;
    border: 0;
    font-size: 16px;
    font-weight: 700;
    color: var(--ink-soft);
  }
  .quiet:hover {
    color: var(--index);
  }
  .pal-btn {
    padding: 0;
    background: none;
    border: 0;
    touch-action: manipulation;
    -webkit-touch-callout: none;
  }
  .foot {
    opacity: 0.88;
    transition: opacity 0.2s;
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    align-items: center;
    gap: 18px;
    margin-top: 6px;
  }
  .foot:hover,
  .foot:focus-within {
    opacity: 1;
  }
  .chip {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 6px 16px;
    font-weight: 700;
    background: var(--card);
    border: 2px solid var(--ink);
    border-radius: 99px;
  }
  .chip i {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: var(--good);
  }
  @keyframes drop {
    from {
      opacity: 0;
      transform: translateY(-40px) scale(0.8);
    }
  }
  @media (max-width: 860px) {
    .stage {
      gap: 22px;
      padding-bottom: 72px;
    }
    .hello :global(.mascot) {
      width: 76px !important;
      height: 76px !important;
    }
    .hello {
      gap: 20px;
    }
    .hello .wl-sand {
      width: 96px;
    }
    .bubble {
      padding: 12px 18px 10px;
    }
    .say {
      font-size: 24px;
      white-space: nowrap;
    }
    .sub {
      font-size: 15px;
    }
    .kids {
      gap: 16px;
    }
    .kid {
      width: 142px;
      padding: 14px 8px 12px;
    }
    .kid > :global(svg),
    .plus {
      width: 84px !important;
      height: 84px !important;
    }
    .make {
      width: 100%;
      flex-direction: column;
      align-items: stretch;
    }
    .make input.name,
    .go {
      width: 100%;
    }
  }
</style>
