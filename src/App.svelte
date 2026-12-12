<!-- 家庭应用路由，试衣间与海岛闯关各自按需加载。by AI.Coding -->
<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { app } from './ui/state.svelte';
  import Profiles from './ui/pages/Profiles.svelte';
  import Map from './ui/pages/Map.svelte';
  import Lesson from './ui/pages/Lesson.svelte';
  import ImeLesson from './ui/pages/ImeLesson.svelte';
  import { LESSONS } from './content/lessons';
  import Result from './ui/pages/Result.svelte';
  import { focusControl } from './input/keyboard';
  import Mascot from './ui/components/Mascot.svelte';
  // 次要页面按需加载（PWA 已预缓存全部分片，离线可用）。
  const loadProgress = () => import('./ui/pages/Progress.svelte');
  const loadParent = () => import('./ui/pages/Parent.svelte');
  const loadPostOffice = () => import('./ui/pages/PostOffice.svelte');
  const loadHarbor = () => import('./ui/pages/Harbor.svelte');
  const loadActivity = () => import('./ui/pages/Activity.svelte');
  const loadGames = () => import('./ui/pages/Games.svelte');
  const loadBadges = () => import('./ui/pages/Badges.svelte');
  const loadWardrobe = () => import('./ui/pages/Wardrobe.svelte');
  const loadFitting = () => import('./ui/pages/Fitting.svelte');
  const loadIslands = () => import('./ui/pages/Islands.svelte');
  const loadAccount = () => import('./ui/pages/Account.svelte');
  const loadBoard = () => import('./ui/pages/Board.svelte');
  const loadRain = () => import('./ui/pages/Rain.svelte');

  $effect(() => {
    const route = app.route.name;
    untrack(() => app.onRouteChange(route));
  });

  let showLoading = $state(false);
  onMount(() => {
    const timer = setTimeout(() => (showLoading = true), 250);
    void app.init().finally(() => clearTimeout(timer));
    return () => clearTimeout(timer);
  });
</script>

{#snippet loadFailed()}
  <div class="screen on" role="alert">
    <p>这一页没加载出来。</p>
    <button class="cap btn" onclick={() => location.reload()}>刷新试试</button>
  </div>
{/snippet}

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
  <div class="route-view" inert={!!app.rest?.ready}>
    {#key app.route}
      {@const r = app.route}
      {#if r.name === 'profiles'}<Profiles />
      {:else if r.name === 'map'}<Map />
      {:else if r.name === 'lesson' && LESSONS.find((l) => l.id === r.lessonId)?.ime}
        <ImeLesson lesson={LESSONS.find((l) => l.id === r.lessonId)!} />
      {:else if r.name === 'drill' && r.ime && (r.coralFor || r.rescueFor)}
        <ImeLesson lesson={LESSONS.find((l) => l.id === (r.coralFor ?? r.rescueFor))!} drill={r} />
      {:else if r.name === 'lesson' || r.name === 'drill'}<Lesson route={r} />
      {:else if r.name === 'result'}<Result result={r.result} />
      {:else if r.name === 'progress'}{#await loadProgress() then m}<m.default
          />{:catch}{@render loadFailed()}{/await}
      {:else if r.name === 'parent'}{#await loadParent() then m}<m.default
          />{:catch}{@render loadFailed()}{/await}
      {:else if r.name === 'postoffice'}{#await loadPostOffice() then m}<m.default
            from={r.from}
          />{:catch}{@render loadFailed()}{/await}
      {:else if r.name === 'harbor'}{#await loadHarbor() then m}<m.default
          />{:catch}{@render loadFailed()}{/await}
      {:else if r.name === 'activity'}{#await loadActivity() then m}<m.default
            route={r}
          />{:catch}{@render loadFailed()}{/await}
      {:else if r.name === 'games'}{#await loadGames() then m}<m.default
          />{:catch}{@render loadFailed()}{/await}
      {:else if r.name === 'badges'}{#await loadBadges() then m}<m.default
          />{:catch}{@render loadFailed()}{/await}
      {:else if r.name === 'fitting'}{#await loadFitting() then m}<m.default
            route={r}
          />{:catch}{@render loadFailed()}{/await}
      {:else if r.name === 'wardrobe'}{#await loadWardrobe() then m}<m.default
            back={r.back}
          />{:catch}{@render loadFailed()}{/await}
      {:else if r.name === 'islands'}{#await loadIslands() then m}<m.default
            route={r}
          />{:catch}{@render loadFailed()}{/await}
      {:else if r.name === 'account'}{#await loadAccount() then m}<m.default
          />{:catch}{@render loadFailed()}{/await}
      {:else if r.name === 'board'}{#await loadBoard() then m}<m.default
          />{:catch}{@render loadFailed()}{/await}
      {:else if r.name === 'rain'}{#await loadRain() then m}<m.default
            mode={r.mode}
          />{:catch}{@render loadFailed()}{/await}
      {/if}
    {/key}
  </div>
  {#if app.rest?.ready}
    <div class="veil on eye-rest" role="dialog" aria-modal="true" aria-labelledby="eye-rest-title">
      <div class="cap sheet">
        <h2 id="eye-rest-title">休息一下，转转手腕</h2>
        <p>看看远处，让眼睛歇一会儿。</p>
        <button class="cap btn primary" onclick={() => app.finishRest()} use:focusControl>
          休息好了
        </button>
      </div>
    </div>
  {/if}
  {#if app.notice && !app.busy}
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
