<!-- 已同步的建材、周末点灯和家庭纪念册。by AI.Coding -->
<script lang="ts">
  import { onMount } from 'svelte';
  import { beep } from '../../audio/sound';
  import { DAY, weekStart, ymd } from '../../engine/time';
  import { app, REST_AFTER_MS } from '../../ui/state.svelte';
  import { AVATARS } from '../../ui/art';
  import { weekKey, weeklyTheme } from '../calendar';
  import { buildProgress, canLightAt, memoryId, memoryWeek } from './logic';
  import type { ActivityViewProps } from '../types';
  import LighthouseArt from './LighthouseArt.svelte';

  let { elapsedMs, paused, checkpoint, update, leave }: ActivityViewProps = $props();
  let now = $state(Date.now());
  const monday = $derived(weekStart(now));
  const week = $derived(weekKey(ymd(now)));
  const last = $derived(weekKey(ymd(monday - DAY)));
  let cache = $state.raw<{
    at: number;
    rows: Parameters<typeof buildProgress>[0];
    archive: { key: string; pending: boolean }[];
  }>();
  let failed = $state(false);
  let retry = $state(0);
  let busy = $state(false);
  let notice = $state('');
  const currentBuild = $derived(buildProgress(cache?.rows ?? [], monday, cache?.at ?? monday));
  const previousBuild = $derived(
    buildProgress(cache?.rows ?? [], monday - 7 * DAY, cache?.at ?? monday),
  );
  const current = $derived({
    ...currentBuild,
    canLight: canLightAt(currentBuild.bricks, currentBuild.goal, monday, now),
  });
  const previous = $derived({
    ...previousBuild,
    canLight: canLightAt(previousBuild.bricks, previousBuild.goal, monday - 7 * DAY, now),
  });
  const selected = $derived(typeof checkpoint === 'string' ? checkpoint : week);
  const archived = $derived(cache?.archive.find((memory) => memory.key === selected));
  const viewingLast = $derived(!archived && selected === last);
  const progress = $derived(viewingLast ? previous : current);
  const pastReady = $derived(
    previous.canLight && !cache?.archive.some((entry) => entry.key === last),
  );

  onMount(() => {
    const refresh = setInterval(() => (now = Date.now()), 20_000);
    return () => clearInterval(refresh);
  });

  $effect(() => {
    void app.dataRev;
    void app.pending;
    void retry;
    const repo = app.repo;
    const since = monday - 14 * DAY;
    const people = app.profiles.map((member) => member.id);
    if (!repo) return;
    let live = true;
    void Promise.all([
      Promise.all(people.map((id) => repo.listSessions(id, since))),
      repo.listFamilyItems('memory'),
      repo.listOutbox(),
    ]).then(
      ([groups, items, outbox]) => {
        if (!live) return;
        const pending = new Set(outbox.map((r) => r.clientId));
        cache = {
          at: Date.now(),
          rows: groups
            .flat()
            .flatMap((row) =>
              row.clientId && !pending.has(row.clientId)
                ? [{ ...row, memberId: row.profileId }]
                : [],
            ),
          archive: items
            .flatMap((item) => {
              const key = memoryWeek(item);
              return key ? [{ key, pending: !!item.pending }] : [];
            })
            .sort((a, b) => b.key.localeCompare(a.key)),
        };
        failed = false;
        if (
          typeof checkpoint === 'string' &&
          ![week, last].includes(checkpoint) &&
          !cache.archive.some((entry) => entry.key === checkpoint)
        )
          update(null);
      },
      () => {
        if (live) failed = true;
      },
    );
    return () => (live = false);
  });

  $effect(() => {
    const mark = Math.floor(elapsedMs / 5000);
    if (mark && !paused && !busy && app.practiceMs >= REST_AFTER_MS) update(checkpoint, true);
  });

  /** 翻看某周，并把当前位置存入本局。 */
  function select(key: string | null) {
    notice = '';
    update(key, true);
  }

  /** 家庭册先写本机；服务器用同一套建材规则确认。 */
  async function collect() {
    if (paused || busy || !app.repo || !app.profile || !app.family) return;
    if (!archived && (!progress.canLight || failed || ![week, last].includes(selected))) return;
    const repo = app.repo;
    const member = app.profile.id;
    const key = selected;
    busy = true;
    try {
      if (!archived) {
        await app.saveFamilyItem({
          id: memoryId(app.family.id, key),
          type: 'memory',
          json: { week: key, title: weeklyTheme(key) },
          deleted: false,
        });
        notice = '灯塔亮啦，已放进家庭纪念册！';
      } else notice = '已收下这周的奇观。';
      await repo.awardBadges(member, [`wonder:${key}`]);
      if (app.repo === repo) {
        await app.afterDataReplaced();
        app.requestSync(0);
        beep('ok');
      }
    } catch {
      notice = '暂时没能保存，请再试一次。';
    } finally {
      busy = false;
      update(checkpoint, true);
    }
  }
</script>

<section class="cap lighthouse" aria-label="家庭灯塔">
  <header>
    <p>{selected}</p>
    <h1>{weeklyTheme(selected)}</h1>
  </header>
  <LighthouseArt week={selected} stage={progress.stage} lit={!!archived} />
  {#if failed}
    <p role="alert">暂时读不到建材。</p>
    <button class="cap btn small" disabled={busy || paused} onclick={() => retry++}>
      再读一次
    </button>
  {:else if !cache}
    <p role="status">正在数灯塔砖…</p>
  {:else if archived}
    <p>{archived.pending ? '已经点亮，等联网收进全家的册子。' : '这周的奇观已经点亮。'}</p>
    {#if !app.profile?.badges?.[`wonder:${selected}`]}
      <button class="cap btn small sun" disabled={busy || paused} onclick={collect}>
        收下奇观
      </button>
    {/if}
  {:else}
    <div class="bricks">
      <strong>{progress.bricks} / {progress.goal} 块砖</strong>
      <progress
        max={progress.goal}
        value={Math.min(progress.bricks, progress.goal)}
        aria-label="灯塔建造进度"
      ></progress>
      <p>练习同步后，每打对 10 个字换 1 块砖。</p>
      <p>每人每天最多添 12 块砖。</p>
      {#if progress.members.size}
        <ul aria-label="家人的建材">
          {#each app.profiles.filter( (profile) => progress.members.has(profile.id) ) as profile (profile.id)}
            <li>
              {profile.name || AVATARS[profile.avatar]?.label || '家人'} · {progress.members.get(
                profile.id,
              )} 块
            </li>
          {/each}
        </ul>
      {/if}
    </div>
    {#if progress.canLight}
      <button class="cap btn small sun" disabled={busy || paused} onclick={collect}>
        点亮灯塔
      </button>
    {:else}
      <p>
        {progress.bricks >= progress.goal
          ? '砖攒齐了，周末就能点灯。'
          : `还差 ${progress.goal - progress.bricks} 块砖，全家一起攒！`}
      </p>
    {/if}
  {/if}
  {#if selected !== week}
    <button class="cap btn small" disabled={busy || paused} onclick={() => select(null)}>
      看本周
    </button>
  {/if}
  <details>
    <summary>家庭纪念册</summary>
    <div class="memories">
      {#if pastReady}
        <button class="cap btn small" disabled={busy || paused} onclick={() => select(last)}>
          点亮上周灯塔
        </button>
      {/if}
      {#each cache?.archive ?? [] as memory (memory.key)}
        <button
          class="cap btn small"
          disabled={busy || paused}
          aria-pressed={selected === memory.key}
          onclick={() => select(memory.key)}
        >
          {weeklyTheme(memory.key)} · {memory.key}
        </button>
      {:else}
        {#if !pastReady}<p>点亮的灯塔会留在这里。</p>{/if}
      {/each}
    </div>
  </details>
  <p role="status">{notice}</p>
  <button class="cap btn small" disabled={busy || paused} onclick={leave}> 回码头 </button>
</section>

<style>
  .lighthouse {
    display: grid;
    justify-items: start;
    gap: 13px;
    width: min(560px, 100%);
    padding: clamp(12px, 4vw, 23px);
    text-align: left;
  }
  h1 {
    font: 400 clamp(29px, 6vw, 45px)/1.15 var(--f-head);
  }
  header p {
    font: 700 16px var(--f-num);
    color: var(--ink-soft);
  }
  .bricks {
    display: grid;
    width: 100%;
    gap: 6px;
  }
  progress {
    width: 100%;
    accent-color: #268060;
  }
  ul {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 18px;
    padding-left: 20px;
  }
  details {
    width: 100%;
    border-top: 2px dashed #b4adbf;
    padding-top: 10px;
  }
  summary {
    cursor: pointer;
    font-weight: bold;
  }
  .memories {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    margin-top: 10px;
  }
</style>
