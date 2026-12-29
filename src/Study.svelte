<!-- 地图和整条上课路径共享一个入口。切换局次仍由 App 按路由重建。 -->
<script lang="ts">
  import { MediaQuery } from 'svelte/reactivity';
  import { LESSONS } from './content/lessons';
  import { DESKTOP_QUERY } from './desktop';
  import type { Route } from './ui/state.svelte';
  import Map from './ui/pages/Map.svelte';
  import Lesson from './ui/pages/Lesson.svelte';
  import ImeLesson from './ui/pages/ImeLesson.svelte';
  import Result from './ui/pages/Result.svelte';

  let { route: r }: { route: Extract<Route, { name: 'map' | 'lesson' | 'drill' | 'result' }> } =
    $props();

  // 分片抵达前窗口可能已经变窄。首次显示后由练习页处理暂停，不卸载已开始的练习。
  const viewport = new MediaQuery(DESKTOP_QUERY);
  let opened = $state(false);
  $effect(() => {
    if (viewport.current) opened = true;
  });
</script>

{#if opened || viewport.current}
  {#if r.name === 'map'}
    <Map />
  {:else if r.name === 'lesson' && LESSONS.find((l) => l.id === r.lessonId)?.ime}
    <ImeLesson lesson={LESSONS.find((l) => l.id === r.lessonId)!} />
  {:else if r.name === 'drill' && r.ime && (r.coralFor || r.rescueFor || r.reviewFor)}
    <ImeLesson
      lesson={LESSONS.find((l) => l.id === (r.coralFor ?? r.rescueFor ?? r.reviewFor))!}
      drill={r}
    />
  {:else if r.name === 'lesson' || r.name === 'drill'}
    <Lesson route={r} />
  {:else if r.name === 'result'}
    <Result result={r.result} />
  {/if}
{/if}
