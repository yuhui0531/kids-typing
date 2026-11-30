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

  onMount(() => void app.init());

  /** 旧站最后一版：构建时设 VITE_MOVED_TO=<新网址>，顶部提示搬家（family-design 1.10） */
  const MOVED_TO: string | undefined = import.meta.env.VITE_MOVED_TO || undefined;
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
  {#if MOVED_TO && ['profiles', 'map', 'parent'].includes(app.route.name)}
    <div class="moved">
      <b>我们搬家了！</b>
      请家长：① 在这里的家长区开启云同步，复制同步码（或导出备份文件）；② 打开
      <a href={MOVED_TO} target="_blank" rel="noopener">{MOVED_TO}</a>
      注册家庭账户，在家长区「把以前的数据搬进来」。
    </div>
  {/if}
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
{/if}

<style>
  .moved {
    position: sticky;
    top: 0;
    z-index: 50;
    padding: 10px 16px;
    background: #fff3c4;
    border-bottom: 2px solid #f0d77a;
    font-size: 15px;
    line-height: 1.5;
    text-align: center;
  }
  .moved a {
    font-weight: 700;
    word-break: break-all;
  }
</style>
