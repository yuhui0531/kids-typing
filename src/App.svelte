<script lang="ts">
  import { onMount } from 'svelte';
  import { app } from './ui/state.svelte';
  import Profiles from './ui/pages/Profiles.svelte';
  import Map from './ui/pages/Map.svelte';
  import Lesson from './ui/pages/Lesson.svelte';
  import ImeLesson from './ui/pages/ImeLesson.svelte';
  import { LESSONS } from './content/lessons';
  import Result from './ui/pages/Result.svelte';
  import Progress from './ui/pages/Progress.svelte';
  import Parent from './ui/pages/Parent.svelte';
  import Rain from './ui/pages/Rain.svelte';
  import Games from './ui/pages/Games.svelte';
  import Badges from './ui/pages/Badges.svelte';
  import Account from './ui/pages/Account.svelte';
  import Board from './ui/pages/Board.svelte';
  import Mascot from './ui/components/Mascot.svelte';

  onMount(() => void app.init());
</script>

{#if app.error}
  <div class="veil on">
    <div class="cap sheet"><div class="big">数据打不开：{app.error}</div></div>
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
  {#key app.route}
    {@const r = app.route}
    {#if r.name === 'profiles'}<Profiles />
    {:else if r.name === 'map'}<Map />
    {:else if r.name === 'lesson' && LESSONS.find((l) => l.id === r.lessonId)?.ime}
      <ImeLesson lesson={LESSONS.find((l) => l.id === r.lessonId)!} />
    {:else if r.name === 'lesson' || r.name === 'drill'}<Lesson route={r} />
    {:else if r.name === 'result'}<Result result={r.result} />
    {:else if r.name === 'progress'}<Progress />
    {:else if r.name === 'parent'}<Parent />
    {:else if r.name === 'games'}<Games />
    {:else if r.name === 'badges'}<Badges />
    {:else if r.name === 'account'}<Account />
    {:else if r.name === 'board'}<Board />
    {:else if r.name === 'rain'}<Rain mode={r.mode} />
    {/if}
  {/key}
  {#if app.notice}
    <div class="cap notice" role="status">
      <Mascot cheer={1} size={56} />
      {app.notice}
    </div>
  {/if}
{/if}

<style>
  /* 小八播报：别的设备上的新成绩 */
  .notice {
    position: fixed;
    left: 50%;
    bottom: 24px;
    z-index: 50;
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
