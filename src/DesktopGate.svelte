<script lang="ts">
  import { onMount } from 'svelte';
  import { DESKTOP_QUERY, MIN_DESKTOP_WIDTH, isMobileDevice } from './desktop';
  import { modalFocus } from './ui/modal';
  import StartupStatus from './StartupStatus.svelte';

  const mobile = isMobileDevice(navigator);
  const viewport = window.matchMedia(DESKTOP_QUERY);
  let allowed = $state(!mobile && viewport.matches);
  let started = $state(!mobile && viewport.matches);

  onMount(() => {
    const update = () => {
      allowed = !mobile && viewport.matches;
      if (allowed) started = true;
    };
    // 原生模态框隔离指针和焦点，另行拦住练习和地图的全局按键监听。
    const guard = (event: KeyboardEvent) => {
      if (!mobile && viewport.matches) return;
      if (event.key === 'Escape') event.preventDefault();
      event.stopImmediatePropagation();
    };
    viewport.addEventListener('change', update);
    window.addEventListener('keydown', guard, true);
    window.addEventListener('keyup', guard, true);
    return () => {
      viewport.removeEventListener('change', update);
      window.removeEventListener('keydown', guard, true);
      window.removeEventListener('keyup', guard, true);
    };
  });
</script>

<!-- 首次达到要求才加载家庭数据。之后保留当前页面和未提交的操作。 -->
{#if started}
  {#await import('./App.svelte')}
    <StartupStatus />
  {:then { default: App }}
    <App />
  {:catch}
    <StartupStatus failed />
  {/await}
{/if}

{#if !allowed}
  <dialog
    use:modalFocus
    closedby="none"
    aria-labelledby="desktop-title"
    oncancel={(event) => event.preventDefault()}
    class="screen on"
  >
    <section>
      <img src="{import.meta.env.BASE_URL}icon.svg" width="112" height="104" alt="" />
      <p>小八打字岛</p>
      <h1 id="desktop-title">{mobile ? '请用电脑打开' : '请放大浏览器窗口'}</h1>
      {#if mobile}
        <div>练习需要电脑和实体键盘。<br />手机和平板不支持使用。</div>
      {:else}
        <div>
          练习需要至少 {MIN_DESKTOP_WIDTH} 像素的窗口宽度。<br
          />请拉宽窗口、全屏或缩小网页显示比例。
        </div>
      {/if}
      <div class="keys" aria-hidden="true"><span>F</span><span>J</span></div>
    </section>
  </dialog>
{/if}

<style>
  dialog::backdrop {
    background: var(--paper);
  }
  dialog.screen {
    margin: 0;
    border: 0;
    width: 100%;
    height: 100%;
    max-width: none;
    max-height: none;
    color: var(--ink);
    animation: none;
    align-items: center;
    justify-content: safe center;
    overflow-y: auto;
    background:
      url('./ui/art/popup-wave.svg') center top / 100% 18% no-repeat,
      radial-gradient(#2a283817 1px, transparent 1.4px) 0 0 / 22px 22px var(--paper);
  }
  section {
    text-align: center;
    padding: 24px 0;
  }
  p {
    font: 22px var(--f-head);
    margin-top: 8px;
  }
  h1 {
    font: clamp(32px, 8vw, 42px) var(--f-head);
    margin: 24px 0 12px;
  }
  div {
    line-height: 1.7;
    color: var(--ink-soft);
  }
  .keys {
    display: flex;
    justify-content: center;
    gap: 12px;
    margin-top: 24px;
  }
  span {
    font: bold 24px/44px var(--f-type);
    width: 48px;
    border: 3px solid var(--ink);
    color: var(--ink);
    border-radius: 12px;
    box-shadow: 0 4px var(--ink);
    background: var(--sea);
    transform: rotate(-5deg);
  }
  span + span {
    background: var(--ring);
    transform: rotate(5deg);
  }
</style>
