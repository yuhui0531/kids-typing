<!-- 我的进步按成员读取摘要与近期明细，家长查看时保留只读视角。by AI.Coding -->
<script lang="ts">
  import PageHeader from '../components/PageHeader.svelte';
  import type { FamilyItem, VariantExposure } from '../../activities/types';
  import type { KeyStat } from '../../engine/adaptive';
  import type { LessonProgress } from '../../engine/progress';
  import type { Profile, SessionRec } from '../../store/db';
  import type { ProgressOverview } from '../../store/history';
  import { app } from '../state.svelte';
  import { fingeringLearned, suggestedFinger } from '../../content/fingering';
  import ProgressView from '../components/ProgressView.svelte';

  const route = $derived(
    app.route.name === 'progress' ? app.route : { memberId: undefined, parentFrom: undefined },
  );
  const viewer = $derived(!!route.memberId);
  const member = $derived<Profile | undefined>(
    route.memberId ? app.profiles.find((p) => p.id === route.memberId) : (app.profile ?? undefined),
  );
  // 查询结果只读，同步或切人时整批替换，避免给每条历史建立深层代理。
  let data = $state.raw<{
    memberId: string;
    progress: Record<string, LessonProgress>;
    keyStats: Record<string, KeyStat>;
    overview: ProgressOverview;
    growth?: readonly SessionRec[];
    variantExposure: Record<string, VariantExposure>;
    familyItems: FamilyItem[];
  } | null>(null);

  let failed = $state(false);
  let growthFailed = $state(false);
  let retry = $state(0);
  app.syncIfStale();
  $effect(() => {
    const id = member?.id;
    void retry;
    void app.dataRev; // 同步拉到新数据时重读
    const repo = app.repo;
    if (!id || !repo) return;
    let live = true;
    failed = false;
    growthFailed = false;
    void Promise.all([
      repo.getProgress(id),
      repo.getKeyStats(id),
      repo.progressOverview(id, Date.now()),
      repo.getVariantExposure(id),
      repo.listFamilyItems('routebook'),
    ])
      .then(([progress, keyStats, overview, variantExposure, familyItems]) => {
        if (!live) return;
        const current = {
          memberId: id,
          progress,
          keyStats,
          overview,
          variantExposure,
          familyItems,
        };
        data = current;
        if (overview.growthCount)
          void repo
            .progressGrowth(id)
            .then((growth) => {
              if (live) data = { ...current, growth };
            })
            .catch(() => {
              if (live) growthFailed = true;
            });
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
          data.overview.latest,
          fingeringLearned(data.progress),
          member.settings.postureChecks?.at(-1)?.fingers,
        )}
    <ProgressView
      {finger}
      progress={data.progress}
      keyStats={data.keyStats}
      snapshot={data.overview}
      growthSessions={data.growth}
      {growthFailed}
      retryGrowth={() => retry++}
      variantExposure={data.variantExposure}
      familyItems={data.familyItems}
      alwaysHint={member.settings.alwaysHint ?? false}
      readonly={viewer}
    />
  {/if}
</section>
