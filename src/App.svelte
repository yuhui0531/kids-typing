<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { app } from './ui/state.svelte';
  import Profiles from './ui/pages/Profiles.svelte';
  import Map from './ui/pages/Map.svelte';
  import Lesson from './ui/pages/Lesson.svelte';
  import ImeLesson from './ui/pages/ImeLesson.svelte';
  import { LESSONS } from './content/lessons';
  import Result from './ui/pages/Result.svelte';
  import Progress from './ui/pages/Progress.svelte';
  import Parent from './ui/pages/Parent.svelte';
  import PostOffice from './ui/pages/PostOffice.svelte';
  import Harbor from './ui/pages/Harbor.svelte';
  import Activity from './ui/pages/Activity.svelte';
  import { focusControl } from './input/keyboard';
  import Rain from './ui/pages/Rain.svelte';
  import Games from './ui/pages/Games.svelte';
  import Badges from './ui/pages/Badges.svelte';
  import Wardrobe from './ui/pages/Wardrobe.svelte';
  import Account from './ui/pages/Account.svelte';
  import Board from './ui/pages/Board.svelte';
  import Mascot from './ui/components/Mascot.svelte';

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
      {:else if r.name === 'progress'}<Progress />
      {:else if r.name === 'parent'}<Parent />
      {:else if r.name === 'postoffice'}<PostOffice from={r.from} />
      {:else if r.name === 'harbor'}<Harbor />
      {:else if r.name === 'activity'}<Activity route={r} />
      {:else if r.name === 'games'}<Games />
      {:else if r.name === 'badges'}<Badges />
      {:else if r.name === 'wardrobe'}<Wardrobe />
      {:else if r.name === 'account'}<Account />
      {:else if r.name === 'board'}<Board />
      {:else if r.name === 'rain'}<Rain mode={r.mode} />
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
