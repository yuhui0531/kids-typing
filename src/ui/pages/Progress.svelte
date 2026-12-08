<!-- 我的进步：读这个成员的全部记录交给 ProgressView。带 memberId 时是家长只读视角，返回家长区 -->
<script lang="ts">
  import PageHeader from '../components/PageHeader.svelte';
  import type { FamilyItem, VariantExposure } from '../../activities/types';
  import type { KeyStat } from '../../engine/adaptive';
  import type { LessonProgress } from '../../engine/progress';
  import type { Profile, SessionRec } from '../../store/db';
  import { app } from '../state.svelte';
  import { fingeringLearned, suggestedFinger } from '../../content/fingering';
  import FingerDrillButton from '../components/FingerDrillButton.svelte';
  import ProgressView from '../components/ProgressView.svelte';

  const route = $derived(
    app.route.name === 'progress' ? app.route : { memberId: undefined, parentFrom: undefined },
  );
  const viewer = $derived(!!route.memberId);
  const member = $derived<Profile | undefined>(
    route.memberId ? app.profiles.find((p) => p.id === route.memberId) : (app.profile ?? undefined),
  );
  let data = $state<{
    memberId: string;
    progress: Record<string, LessonProgress>;
    keyStats: Record<string, KeyStat>;
    sessions: SessionRec[];
    variantExposure: Record<string, VariantExposure>;
    familyItems: FamilyItem[];
  } | null>(null);

  let failed = $state(false);
  let retry = $state(0);
  app.syncIfStale();
  $effect(() => {
    const id = member?.id;
    void retry;
    void app.dataRev; // 同步拉到新数据时重读
    if (!id || !app.repo) return;
    let live = true;
    failed = false;
    void Promise.all([
      app.repo.getProgress(id),
      app.repo.getKeyStats(id),
      app.repo.listSessions(id),
      app.repo.getVariantExposure(id),
      app.repo.listFamilyItems('routebook'),
    ])
      .then(([progress, keyStats, sessions, variantExposure, familyItems]) => {
        if (live) {
          data = { memberId: id, progress, keyStats, sessions, variantExposure, familyItems };
        }
      })
      .catch(() => {
        if (live) failed = true;
      });
    return () => (live = false);
  });

  const back = () =>
    (app.route = viewer ? { name: 'parent', from: route.parentFrom } : { name: 'map' });
</script>

<svelte:window onkeydown={(event) => event.key === 'Escape' && back()} />

<section class="screen on content-screen" id="progress">
  <PageHeader
    title={member?.name ? `${member.name}的进步` : '我的进步'}
    subtitle={viewer ? '只看不改' : '看看自己变厉害了多少'}
    backLabel={viewer ? '家长区' : '地图'}
    onBack={back}
  />
  {#if failed || !member}
    <div class="cap pcard2 pagecol read-state">
      <p role="alert">{member ? '暂时读不出练习记录' : '找不到这个档案'}</p>
      {#if member}<button class="cap btn small" onclick={() => retry++}>重试</button>{/if}
    </div>
  {:else if data?.memberId !== member.id}
    <div class="cap pcard2 pagecol muted" role="status">正在读取练习记录…</div>
  {/if}
  {#if member && data && data.memberId === member.id}
    {@const finger = viewer
      ? undefined
      : suggestedFinger(
          data.sessions,
          fingeringLearned(data.progress),
          member.settings.postureChecks?.at(-1)?.fingers,
        )}
    {#if finger}
      <div class="pagecol"><FingerDrillButton {finger} sessions={data.sessions} /></div>
    {/if}
    <ProgressView
      progress={data.progress}
      keyStats={data.keyStats}
      sessions={data.sessions}
      variantExposure={data.variantExposure}
      familyItems={data.familyItems}
      alwaysHint={member.settings.alwaysHint ?? false}
      readonly={viewer}
    />
  {/if}
</section>
