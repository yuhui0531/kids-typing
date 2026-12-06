<!-- 已同步的建材、周末点灯和家庭纪念册。by AI.Coding -->
<script lang="ts">
  import { onMount } from 'svelte';
  import { beep } from '../../audio/sound';
  import { DAY, weekStart, ymd } from '../../engine/time';
  import { app, REST_AFTER_MS } from '../../ui/state.svelte';
  import Avatar from '../../ui/components/Avatar.svelte';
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

<section class="light-yard" aria-label="家庭灯塔">
  {#if cache && !failed && !archived}
    <p class="light-hud">已运来 <b>{progress.bricks} / {progress.goal}</b> 块砖</p>
  {/if}
  <div class="light-builder">
    <div class="light-stage">
      <header>
        <h1>{weeklyTheme(selected)}</h1>
        <time>{selected}</time>
      </header>
      <LighthouseArt week={selected} stage={progress.stage} lit={!!archived} />
    </div>
    <div class="light-work">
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
          <button class="cap btn small primary" disabled={busy || paused} onclick={collect}>
            收下奇观
          </button>
        {/if}
      {:else}
        <h2>灯塔建材</h2>
        <div
          class="light-bricks"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={progress.goal}
          aria-valuenow={Math.min(progress.bricks, progress.goal)}
          aria-label="灯塔建造进度"
        >
          {#each Array.from({ length: progress.goal }, (_, index) => index) as index (index)}
            <span class:light-laid={index < progress.bricks} aria-hidden="true"></span>
          {/each}
        </div>
        <p class="light-rules">练习同步后，每打对 10 个字换 1 块砖。每人每天最多添 12 块砖。</p>
        {#if progress.members.size}
          <ul class="light-contributions" aria-label="家人的建材">
            {#each app.profiles.filter( (profile) => progress.members.has(profile.id) ) as profile (profile.id)}
              <li>
                <Avatar name={profile.avatar} size={28} />
                <span>{profile.name || AVATARS[profile.avatar]?.label || '家人'}</span>
                <span><b>{progress.members.get(profile.id)}</b> 块</span>
              </li>
            {/each}
          </ul>
        {/if}
        {#if progress.canLight}
          <button class="cap btn small primary" disabled={busy || paused} onclick={collect}>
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
    </div>
  </div>
  <details class="light-album">
    <summary class="cap btn small">家庭纪念册</summary>
    <div class="light-photos">
      {#if pastReady}
        <button
          class="cap btn small light-photo"
          disabled={busy || paused}
          onclick={() => select(last)}
        >
          <LighthouseArt week={last} stage={previous.stage} lit={false} />
          <span>点亮上周灯塔</span>
          <small>{last}</small>
        </button>
      {/if}
      {#each cache?.archive ?? [] as memory (memory.key)}
        <button
          class="cap btn small light-photo"
          disabled={busy || paused}
          aria-pressed={selected === memory.key}
          onclick={() => select(memory.key)}
        >
          <LighthouseArt week={memory.key} stage={4} lit />
          <span>{weeklyTheme(memory.key)}</span>
          <small>{memory.key}</small>
        </button>
      {:else}
        {#if !pastReady}
          <div class="light-empty">
            <svg
              viewBox="0 0 130 94"
              aria-hidden="true"
              fill="none"
              stroke="var(--ink)"
              stroke-width="3"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <path d="m15 16 83-8 7 66-83 8Z" fill="var(--act-tint)" />
              <rect x="33" y="20" width="79" height="65" rx="6" fill="var(--card)" />
              <path d="M42 29h61v43H42Z" fill="var(--sea)" />
              <path d="m47 64 15-12 12 8 11-16 14 18v7H47Z" fill="var(--act-tint)" />
              <circle cx="63" cy="42" r="5" fill="var(--ring)" />
            </svg>
            <p>点亮的灯塔会留在这里。</p>
          </div>
        {/if}
      {/each}
    </div>
  </details>
  <p role="status">{notice}</p>
  <button class="cap btn small" disabled={busy || paused} onclick={leave}> 回码头 </button>
</section>

<style>
  .light-yard {
    display: grid;
    width: min(100%, 860px);
    gap: 15px;
    text-align: left;
    justify-items: start;
    overflow-wrap: anywhere;
  }
  .light-hud {
    padding: 3px 12px;
    border: 2px solid var(--ink);
    border-radius: 99px;
    background: #fff;
    font-size: 14px;
  }
  .light-hud b,
  .light-contributions b,
  time {
    font: 800 19px/1.15 var(--f-num);
  }
  .light-builder {
    width: 100%;
    display: grid;
    grid-template-columns: minmax(0, 1.06fr) minmax(0, 0.94fr);
    gap: 14px;
    align-items: start;
  }
  .light-stage,
  .light-work,
  .light-album {
    min-width: 0;
    border: var(--bw) solid var(--ink);
    border-radius: 24px;
    box-shadow: 0 6px 0 var(--ink);
    background: var(--card);
  }
  .light-stage {
    isolation: isolate;
    overflow: hidden;
    background: var(--act-tint);
  }
  .light-stage header {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 8px;
    align-items: center;
    padding: 15px 16px 8px;
  }
  .light-stage h1 {
    font: 400 clamp(29px, 5vw, 44px)/1.1 var(--f-head);
  }
  .light-stage time,
  .light-photo small {
    color: var(--ink-soft);
  }
  .light-work {
    height: 100%;
    display: grid;
    align-content: center;
    justify-items: start;
    gap: 13px;
    padding: clamp(13px, 3vw, 21px);
  }
  .light-work h2 {
    font: 400 26px/1.2 var(--f-head);
  }
  .light-bricks {
    width: 100%;
    display: grid;
    grid-template-columns: repeat(15, minmax(0, 1fr));
    gap: 3px;
  }
  .light-bricks span {
    aspect-ratio: 1.45;
    border: 1px dashed var(--ink-soft);
    border-radius: 3px;
    background: var(--paper);
  }
  .light-bricks .light-laid {
    background: var(--act-deep);
    box-shadow: inset 0 -2px color-mix(in srgb, var(--ink) 23%, transparent);
    border: 1px solid var(--ink);
  }
  .light-rules {
    color: var(--ink-soft);
    font-size: 14px;
  }
  .light-contributions {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    list-style: none;
    padding: 0;
  }
  .light-contributions li {
    display: flex;
    align-items: center;
    gap: 5px;
    min-width: 0;
    max-width: 100%;
    padding: 4px 9px 4px 4px;
    border: 2px solid var(--ink);
    border-radius: 99px;
    background: var(--act-tint);
    font-size: 14px;
  }
  .light-contributions li > span:last-child {
    flex: none;
  }
  .light-album {
    width: 100%;
    padding: 13px clamp(13px, 3vw, 20px) 15px;
    background: linear-gradient(90deg, var(--act-tint) 0 9px, transparent 9px), var(--card);
  }
  .light-album summary {
    width: fit-content;
    max-width: 100%;
  }
  .light-photos {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 152px), 1fr));
    gap: 13px;
    margin-top: 14px;
    align-items: start;
  }
  .light-photo {
    display: grid;
    justify-items: start;
    width: 100%;
    gap: 4px;
    padding: 7px 7px 10px;
    background: var(--paper);
    border-radius: 13px;
    text-align: left;
  }
  .light-photo span {
    font: 400 20px/1.15 var(--f-head);
    padding-inline: 3px;
  }
  .light-photo small {
    padding-inline: 3px;
    font: 800 14px var(--f-num);
  }
  .light-photo[aria-pressed='true'] {
    background: var(--act-tint);
  }
  .light-empty {
    grid-column: 1 / -1;
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 10px;
  }
  .light-empty svg {
    width: 116px;
  }
  summary:active {
    transform: translateY(3px);
    box-shadow: 0 1px 0 var(--ink);
  }
  .light-yard :is(button, summary) {
    min-height: 40px;
  }
  .light-yard .primary {
    background: var(--act-deep);
    color: var(--ink);
  }
  button:disabled {
    opacity: 0.65;
  }
  p[role='status']:empty {
    display: none;
  }
  @media (max-width: 720px) {
    .light-builder {
      grid-template-columns: minmax(0, 1fr);
    }
    .light-photos {
      grid-template-columns: repeat(auto-fill, minmax(min(100%, 127px), 1fr));
    }
  }
</style>
