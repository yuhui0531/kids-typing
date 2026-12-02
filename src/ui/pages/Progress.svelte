<!-- 我的进步：读这个成员的全部记录交给 ProgressView。带 memberId 时是家长只读视角，返回家长区 -->
<script lang="ts">
  import type { KeyStat } from '../../engine/adaptive';
  import type { LessonProgress } from '../../engine/progress';
  import type { Profile, SessionRec } from '../../store/db';
  import { app } from '../state.svelte';
  import ProgressView from '../components/ProgressView.svelte';

  const route = $derived(app.route.name === 'progress' ? app.route : { memberId: undefined });
  const viewer = $derived(!!route.memberId);
  const member = $derived<Profile | undefined>(
    route.memberId ? app.profiles.find((p) => p.id === route.memberId) : (app.profile ?? undefined),
  );
  let data = $state<{
    progress: Record<string, LessonProgress>;
    keyStats: Record<string, KeyStat>;
    sessions: SessionRec[];
  } | null>(null);

  app.syncIfStale();
  $effect(() => {
    const id = member?.id;
    void app.dataRev; // 同步拉到新数据时重读
    if (!id || !app.repo) return;
    let live = true;
    void Promise.all([
      app.repo.getProgress(id),
      app.repo.getKeyStats(id),
      app.repo.listSessions(id),
    ]).then(([progress, keyStats, sessions]) => {
      if (live) data = { progress, keyStats, sessions };
    });
    return () => (live = false);
  });

  const back = () => (app.route = viewer ? { name: 'parent' } : { name: 'map' });
</script>

{#if member && data}
  <ProgressView
    progress={data.progress}
    keyStats={data.keyStats}
    sessions={data.sessions}
    title={viewer || member.name ? `${member.name}的进步` : '我的进步'}
    sub={viewer ? '只看不改' : '看看自己变厉害了多少'}
    backLabel={viewer ? '家长区' : '地图'}
    onBack={back}
  />
{/if}
