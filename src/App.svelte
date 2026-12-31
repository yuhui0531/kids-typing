<!-- 家庭应用路由，试衣间与海岛闯关各自按需加载。by AI.Coding -->
<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { registerOffline } from './pwa/register';
  import { app } from './ui/state.svelte';
  import { loadActivityPage } from './activities/activity-window';
  import PageLoad from './ui/components/PageLoad.svelte';
  import Account from './ui/pages/Account.svelte';
  import Profiles from './ui/pages/Profiles.svelte';
  import { focusControl } from './input/keyboard';
  import Mascot from './ui/components/Mascot.svelte';
  import { islandPalette } from './ui/art/island-palette';
  import { islandAppearance } from './ui/island-appearance';

  const popupTheme = $derived(islandAppearance(app.profile?.islandStyle).island);
  const popupPalette = $derived(popupTheme === undefined ? undefined : islandPalette(popupTheme));
  // 登录不需要手影、键盘与地图。首次进入课程时一起加载，后续切课和结算仍同步挂载。
  let study: typeof import('./Study.svelte') | undefined;
  const loadStudy = () => study ?? import('./Study.svelte').then((page) => (study = page));
  const loadProgress = () => import('./ui/pages/Progress.svelte');
  const loadParent = () => import('./ui/pages/Parent.svelte');
  const loadPostOffice = () => import('./ui/pages/PostOffice.svelte');
  const loadHarbor = () => import('./ui/pages/Harbor.svelte');
  const loadActivity = () => loadActivityPage(() => import('./ui/pages/Activity.svelte'));
  const loadGames = () => import('./ui/pages/Games.svelte');
  const loadBadges = () => import('./ui/pages/Badges.svelte');
  const loadFitting = () => import('./ui/pages/Fitting.svelte');
  const loadIslands = () => import('./ui/pages/Islands.svelte');
  const loadBoard = () => import('./ui/pages/Board.svelte');
  const loadRain = () => import('./ui/pages/Rain.svelte');

  $effect(() => {
    const route = app.route.name;
    untrack(() => app.onRouteChange(route));
  });

  let showLoading = $state(false);
  onMount(() => {
    if (import.meta.env.PROD) registerOffline();
    const timer = setTimeout(() => (showLoading = true), 250);
    void app.init().finally(() => clearTimeout(timer));
    return () => clearTimeout(timer);
  });
</script>

{#if app.error}
  <div class="veil on">
    <div class="cap sheet">
      <div class="big">本机数据暂时无法读取或保存</div>
      <p>{app.error}</p>
      <button class="cap btn primary" onclick={() => location.reload()}>重新尝试</button>
    </div>
  </div>
{:else if app.dbBlocked}
  <div class="veil on">
    <div class="cap sheet"><div class="big">请关掉其他打开本页的窗口，再刷新</div></div>
  </div>
{:else if app.stale}
  <div class="veil on">
    <button class="cap sheet" onclick={() => location.reload()}>
      <div class="big">有新版本啦，点这里刷新</div>
    </button>
  </div>
{:else if app.ready}
  <div
    class="route-view"
    class:checking-session={app.sessionChecking}
    inert={!!app.rest?.ready || app.sessionChecking}
    style:--popup-sky={popupPalette?.sky}
    style:--popup-sea={popupPalette?.sea}
    style:--popup-foam={popupPalette?.foam}
  >
    {#key app.route}
      <svelte:boundary>
        {@const r = app.route}
        {#if r.name === 'profiles'}<Profiles />
        {:else if r.name === 'map' || r.name === 'lesson' || r.name === 'drill' || r.name === 'result'}
          {#await loadStudy()}
            <PageLoad backToProfiles />
          {:then m}
            <m.default route={r} />
          {:catch}
            <PageLoad failed backToProfiles />
          {/await}
        {:else if r.name === 'progress'}{#await loadProgress()}<PageLoad />{:then m}<m.default
            />{:catch}<PageLoad failed />{/await}
        {:else if r.name === 'parent'}{#await loadParent()}<PageLoad />{:then m}<m.default
            />{:catch}<PageLoad failed />{/await}
        {:else if r.name === 'postoffice'}{#await loadPostOffice()}<PageLoad />{:then m}<m.default
              from={r.from}
            />{:catch}<PageLoad failed />{/await}
        {:else if r.name === 'harbor'}{#await loadHarbor()}<PageLoad />{:then m}<m.default
            />{:catch}<PageLoad failed />{/await}
        {:else if r.name === 'activity'}{#await loadActivity()}<PageLoad />{:then m}<m.page.default
              route={r}
              interrupted={m.interrupted}
            />{:catch}<PageLoad failed />{/await}
        {:else if r.name === 'games'}{#await loadGames()}<PageLoad />{:then m}<m.default
            />{:catch}<PageLoad failed />{/await}
        {:else if r.name === 'badges'}{#await loadBadges()}<PageLoad />{:then m}<m.default
            />{:catch}<PageLoad failed />{/await}
        {:else if r.name === 'fitting'}{#await loadFitting()}<PageLoad />{:then m}<m.default
              route={r}
            />{:catch}<PageLoad failed />{/await}
        {:else if r.name === 'islands'}{#await loadIslands()}<PageLoad />{:then m}<m.default
              route={r}
            />{:catch}<PageLoad failed />{/await}
        {:else if r.name === 'account'}<Account />
        {:else if r.name === 'board'}{#await loadBoard()}<PageLoad />{:then m}<m.default
            />{:catch}<PageLoad failed />{/await}
        {:else if r.name === 'rain'}{#await loadRain()}<PageLoad />{:then m}<m.default
              mode={r.mode}
            />{:catch}<PageLoad failed />{/await}
        {/if}
        {#snippet failed(_error, reset)}
          <div class="veil on" role="alert">
            <div class="cap sheet">
              <p>这一页没能正常显示，请重新打开。</p>
              <button type="button" class="cap btn primary" onclick={reset} use:focusControl>
                重试
              </button>
              <button type="button" class="cap btn small" onclick={() => location.reload()}>
                刷新应用
              </button>
            </div>
          </div>
        {/snippet}
      </svelte:boundary>
    {/key}
  </div>
  {#if app.rest?.ready && !app.sessionChecking}
    <div
      class="veil on eye-rest"
      role="dialog"
      aria-modal="true"
      aria-labelledby="eye-rest-title"
      style:--popup-sky={popupPalette?.sky}
      style:--popup-sea={popupPalette?.sea}
      style:--popup-foam={popupPalette?.foam}
    >
      <div class="cap sheet">
        <h2 id="eye-rest-title">休息一下，转转手腕</h2>
        <p>看看远处，让眼睛歇一会儿。</p>
        <button class="cap btn primary" onclick={() => app.finishRest()} use:focusControl>
          休息好了
        </button>
      </div>
    </div>
  {/if}
  {#if app.pinLockPending && !app.busy && !app.sessionChecking}
    <div class="cap notice" role="status">
      本机家长区已锁定，{app.online ? '正在等待服务器确认，将自动重试。' : '联网后将同步锁定状态。'}
    </div>
  {:else if app.notice && !app.busy && !app.sessionChecking}
    <div class="cap notice" role="status">
      <Mascot cheer={1} size={56} dressed={false} />
      {app.notice}
    </div>
  {/if}
{:else if showLoading}
  <div class="veil on" role="status"><div class="cap sheet">正在读取本机档案…</div></div>
{/if}

<style>
  .route-view {
    display: contents;
  }
  /* 恢复前台时先校验共享会话版本，不重挂正在练习的组件。 */
  .route-view.checking-session {
    display: none;
  }
  .eye-rest {
    z-index: 40;
  }
  /* 小八播报：别的设备上的新成绩 */
  .notice {
    position: fixed;
    left: 50%;
    bottom: 24px;
    z-index: 15;
    pointer-events: none;
    transform: translateX(-50%);
    display: flex;
    align-items: center;
    gap: 10px;
    max-width: calc(100vw - 32px);
    padding: 8px 18px 8px 10px;
    font-weight: 700;
    background: var(--card);
    animation: rise 0.3s ease both;
  }
  @keyframes rise {
    from {
      opacity: 0;
      transform: translate(-50%, 12px);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .notice {
      animation: none;
    }
  }
</style>
