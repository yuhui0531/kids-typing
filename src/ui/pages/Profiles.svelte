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
  import Icon from '../components/Icon.svelte';
  import Account from './Account.svelte';

  let adding = $state(app.profiles.length === 0);
  // 新设备、没登录、没档案：首页直接是登录框；家长可以选「先不登录」
  let skipLogin = $state(false);
  const loginFirst = $derived(!app.family && !app.profiles.length && !skipLogin);
  // 隐藏入口：长按小八 1 秒进家长区（家长区本身还要 PIN）
  let pressTimer = 0;
  const pressStart = () => {
    clearTimeout(pressTimer);
    pressTimer = window.setTimeout(() => (app.route = { name: 'parent' }), 1000);
  };
  const pressEnd = () => clearTimeout(pressTimer);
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
    <div class="wl">
      <div class="wl-hero">
        <div class="wl-pal">
          <Mascot size={132} />
          <span class="wl-sand"></span>
        </div>
        <h1 class="wl-caps" aria-label="来练打字">
          {#each ['来', '练', '打', '字'] as ch, i (i)}
            <span class="wl-key" style:--d="{0.08 * i}s">{ch}</span>
          {/each}
        </h1>
        <p class="wl-tag">小八打字岛 · 十根手指去探险</p>
      </div>
      <Account embedded onskip={() => (skipLogin = true)} />
    </div>
  {:else}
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
          <Mascot size={110} />
          <span class="wl-sand"></span>
        </button>
        <div class="bubble">
          <div class="say">{adding ? '选一个头像吧！' : '谁来练打字？'}</div>
          <div class="sub">{adding ? '名字可以不写' : '点一下你的头像就开始'}</div>
        </div>
      </div>

      {#if adding}
        <div class="kids">
          {#each Object.keys(AVATARS) as a, i (a)}
            <button
              class="kid"
              class:picked={avatar === a}
              style:--bg={AVATARS[a]!.bg}
              style:--d="{0.06 * i}s"
              aria-pressed={avatar === a}
              onclick={() => (avatar = a)}
            >
              <Avatar name={a} />
              {#if avatar === a}
                <span class="tag">{name.trim() || '我'}</span>
                <span class="tick"><Icon name="check" size={20} /></span>
              {/if}
            </button>
          {/each}
        </div>
        <div class="make">
          <label>
            名字（可不填）
            <input class="cap name" maxlength="8" bind:value={name} />
          </label>
          {#if app.family && !app.pinOk}
            <label>
              家长 PIN
              <input
                class="cap name pin"
                inputmode="numeric"
                maxlength="4"
                placeholder="····"
                bind:value={pin}
              />
            </label>
          {/if}
          <button class="cap btn primary go" disabled={!avatar} onclick={start}>开始 →</button>
        </div>
        {#if addMsg}<div class="err-msg">{addMsg}</div>{/if}
        {#if app.profiles.length}
          <button class="quiet" onclick={() => (adding = false)}>← 回去选人</button>
        {/if}
      {:else}
        <div class="kids">
          {#each app.profiles as p, i (p.id)}
            <button
              class="kid"
              style:--bg={AVATARS[p.avatar]?.bg}
              style:--d="{0.06 * i}s"
              onclick={() => {
                unlockAudio();
                void app.selectProfile(p);
              }}
            >
              <Avatar name={p.avatar} />
              <span class="tag">{p.name ?? '小伙伴'}</span>
            </button>
          {/each}
          <button
            class="kid add"
            style:--d="{0.06 * app.profiles.length}s"
            onclick={() => (adding = true)}
          >
            <span class="plus">+</span>
            <span class="tag">新的小伙伴</span>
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
          <button class="quiet" onclick={() => (joining = true)}>
            <Icon name="cloud" size={18} /> 在别的设备上用过？输入同步码找回数据
          </button>
        {/if}
      {/if}

      <footer class="foot">
        {#if !app.family}
          <button class="quiet" onclick={toLogin}>
            <Icon name="users" size={16} /> 家长登录
          </button>
        {:else}
          <span class="chip"><i></i>{app.family.name}</span>
        {/if}
        <button class="quiet" onclick={() => (app.route = { name: 'parent' })}>
          <Icon name="lock" size={16} /> 家长区
        </button>
      </footer>
      {#if app.persistDenied}
        <div class="note">浏览器可能会清理数据，请家长记得在家长区导出备份</div>
      {/if}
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
  .wl {
    position: relative;
    z-index: 1;
    display: grid;
    grid-template-columns: 1fr minmax(0, 440px);
    align-items: center;
    gap: 72px;
    width: min(1000px, 100%);
    flex-shrink: 0;
    margin-block: auto;
    padding: 24px 0 120px;
  }
  .wl-hero {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 22px;
  }
  .wl-pal {
    position: relative;
    display: grid;
    place-items: center;
    animation: bob 3.2s ease-in-out infinite;
  }
  .wl-pal :global(.mascot) {
    position: relative;
    z-index: 1;
  }
  .wl-sand {
    position: absolute;
    bottom: -14px;
    width: 190px;
    height: 34px;
    border-radius: 50%;
    background: var(--paper-2);
    border: var(--bw) solid var(--ink);
  }
  .wl-caps {
    display: flex;
    gap: 14px;
    margin-top: 10px;
    font-weight: 400;
  }
  .wl-key {
    --c: var(--pinky);
    display: grid;
    place-items: center;
    width: 92px;
    height: 92px;
    font: 60px/1 var(--f-head);
    background: color-mix(in srgb, var(--c) 30%, var(--card));
    border: var(--bw) solid var(--ink);
    border-radius: 20px;
    border-bottom-width: 10px;
    rotate: -5deg;
    animation: drop 0.55s cubic-bezier(0.3, 1.6, 0.5, 1) var(--d) both;
  }
  .wl-key:nth-child(2) {
    --c: var(--ring);
    rotate: 4deg;
    translate: 0 8px;
  }
  .wl-key:nth-child(3) {
    --c: var(--middle);
    rotate: -2deg;
  }
  .wl-key:nth-child(4) {
    --c: var(--index);
    rotate: 6deg;
    translate: 0 6px;
  }
  .wl-tag {
    font: 22px var(--f-head);
    color: var(--ink-soft);
    letter-spacing: 2px;
  }
  .wl-sea {
    position: fixed;
    left: 0;
    bottom: 0;
    width: 100%;
    height: 90px;
    fill: var(--sea);
    stroke: var(--ink);
    stroke-width: 3;
    vector-effect: non-scaling-stroke;
    pointer-events: none;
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
    padding: 3px 14px;
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 19px;
    font-weight: 700;
    background: var(--card);
    border: 2px solid var(--ink);
    border-radius: 99px;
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
  .make label {
    display: flex;
    flex-direction: column;
    gap: 6px;
    font-size: 15px;
    font-weight: 700;
    color: var(--ink-soft);
  }
  .make input.name {
    height: 52px;
  }
  .make input.name:not(.pin) {
    width: 230px;
  }
  .make input.pin {
    width: 170px;
    padding: 9px 0 9px 10px;
    font-size: 22px;
    letter-spacing: 10px;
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
    opacity: 0.55;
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
  .note {
    font-size: 14px;
    color: var(--ink-soft);
    text-align: center;
  }
  @keyframes drop {
    from {
      opacity: 0;
      transform: translateY(-40px) scale(0.8);
    }
  }
  @keyframes bob {
    50% {
      transform: translateY(-6px);
    }
  }
  @media (max-width: 860px) {
    .wl {
      grid-template-columns: minmax(0, 440px);
      justify-content: center;
      gap: 22px;
      padding: 4px 0 72px;
    }
    .wl-pal :global(.mascot) {
      width: 84px !important;
      height: 84px !important;
    }
    .wl-sand {
      width: 140px;
      height: 26px;
      bottom: -10px;
    }
    .wl-hero {
      gap: 14px;
    }
    .wl-caps {
      gap: 10px;
      margin-top: 4px;
    }
    .wl-key {
      width: 62px;
      height: 62px;
      font-size: 40px;
      border-radius: 14px;
      border-bottom-width: 7px;
    }
    .wl-tag {
      font-size: 18px;
    }
    .wl-sea {
      height: 56px;
    }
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
    .make input.name:not(.pin),
    .make input.pin,
    .go {
      width: 100%;
    }
  }
</style>
