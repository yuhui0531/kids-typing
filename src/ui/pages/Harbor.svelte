<!-- 出海码头展示玩法分类、解锁条件和可续玩的任务。by AI.Coding -->
<script lang="ts">
  import { onMount } from 'svelte';
  import { shouldSaveActivityDraft } from '../../activities/session-rules';
  import { ACTIVITIES } from '../../activities/index';
  import { weekKey, weeklyTheme } from '../../activities/calendar';
  import { currentPoster } from '../../activities/seasons/logic';
  import SeasonMark from '../../activities/seasons/SeasonMark.svelte';
  import { ymd } from '../../engine/time';
  import type { ActivityCategory, ActivityRun } from '../../activities/types';
  import { app } from '../state.svelte';
  import PageHeader from '../components/PageHeader.svelte';
  import SyncChip from '../components/SyncChip.svelte';

  const groups: [ActivityCategory, string][] = [
    ['learn', '练本领'],
    ['play', '去探险'],
    ['create', '做作品'],
    ['family', '全家一起'],
  ];
  const activities = [...ACTIVITIES.values()];
  let now = $state(Date.now());
  const date = $derived(ymd(now));
  const poster = $derived(currentPoster(now));
  const unlocked = $derived(activities.filter((a) => a.unlock(app.activityContext)));
  let saves = $state.raw<ActivityRun[]>([]);
  let mailSaved = $state(false);
  const featured = $derived(
    saves[0]
      ? ACTIVITIES.get(saves[0].id)
      : ([...unlocked]
          .filter((a) => (a.harborPriority?.(app.activityContext) ?? 0) > 0)
          .sort(
            (a, b) =>
              (b.harborPriority?.(app.activityContext) ?? 0) -
              (a.harborPriority?.(app.activityContext) ?? 0),
          )[0] ??
          unlocked.find((a) => a.id === 'lighthouse') ??
          unlocked.find((a) => a.id === 'cards') ??
          unlocked[0]),
  );
  const showMail = $derived(!saves[0] && (mailSaved || !featured?.unlock(app.activityContext)));

  onMount(() => {
    const refresh = setInterval(() => (now = Date.now()), 30_000);
    return () => clearInterval(refresh);
  });

  $effect(() => {
    const id = app.profile?.id;
    const repo = app.repo;
    const open = unlocked;
    if (!repo || !id) return;
    let live = true;
    void Promise.all([
      Promise.all(open.map((a) => repo.getMeta(`activity:${id}:${a.id}`))),
      repo.getMeta(`postcard:${id}`),
    ])
      .then(([drafts, mail]) => {
        if (!live) return;
        saves = drafts
          .filter((d): d is ActivityRun => !!d && shouldSaveActivityDraft(d.id, d.payload))
          .sort((a, b) => b.startedAt - a.startedAt);
        mailSaved = !!mail && !['cover', 'delivered'].includes(mail.step);
      })
      .catch(() => {});
    return () => (live = false);
  });
</script>

<section
  class="screen on content-screen harbor"
  class:still={app.profile?.settings.animations === false}
  aria-label="出海码头"
>
  <PageHeader title="出海码头" onBack={() => (app.route = { name: 'map' })}>
    <SyncChip />
  </PageHeader>
  <main class="pagecol">
    {#if app.familyItemNotice}<p role="status">{app.familyItemNotice}</p>{/if}
    <div class="cap hero" style:--season-water={poster.water}>
      <div>
        <p>{poster.theme} · 本周 {weeklyTheme(weekKey(date))}</p>
        <h1>{saves[0] ? '接着上次玩' : mailSaved ? '邮袋还在等你' : '今天先做这一件'}</h1>
        <p>
          {showMail ? '帮小八把漂流瓶送到岛民手里。' : (featured?.desc ?? '上完 3-6 就可以出海。')}
        </p>
        {#if showMail && app.activityContext.cleared('3-6')}
          <button
            class="cap btn primary"
            onclick={() => (app.route = { name: 'postoffice', from: 'harbor' })}
          >
            {mailSaved ? '接着送信' : '去漂流瓶邮局'}
          </button>
        {:else if featured?.unlock(app.activityContext)}
          <button
            class="cap btn primary"
            onclick={() => (app.route = { name: 'activity', id: featured!.id, resume: !!saves[0] })}
          >
            {saves[0] ? '继续 ' : ''}{featured.title}
          </button>
        {/if}
      </div>
      <svg viewBox="0 0 240 150" aria-hidden="true">
        <path
          d="M5 123q24-17 50 0t50 0t50 0t50 0t30 1M9 140q24-17 50 0t50 0t50 0t50 0t21 0"
          fill="none"
          stroke="#277d8a"
          stroke-width="5"
          stroke-linecap="round"
        />
        <path
          d="M40 90h155l-25 26H66Z"
          fill="#ffb273"
          stroke="#173943"
          stroke-width="5"
          stroke-linejoin="round"
        />
        <path
          d="M111 15v76m-8-64L58 80h45m18-56 54 56h-54"
          fill="#fff2d3"
          stroke="#173943"
          stroke-width="5"
          stroke-linejoin="round"
        />
        <circle cx="199" cy="30" r="23" fill={poster.sky} stroke="#173943" stroke-width="3" />
        <g transform="translate(181 12) scale(.75)"><SeasonMark season={poster.id} /></g>
      </svg>
    </div>

    {#each groups as [category, label] (category)}
      {@const list = activities.filter((a) => a.category === category)}
      {#if list.length || category === 'play'}
        <h2>{label}</h2>
        <div class="tiles cards">
          {#each list as a (a.id)}
            {@const open = a.unlock(app.activityContext)}
            <button
              class="cap card"
              disabled={!open}
              onclick={() => (app.route = { name: 'activity', id: a.id })}
            >
              <span aria-hidden="true">{a.icon}</span>
              <strong>{a.title}</strong>
              <small>{open ? a.desc : a.unlockHint}</small>
            </button>
          {/each}
          {#if category === 'play'}
            <button
              class="cap card"
              disabled={!app.activityContext.cleared('3-6')}
              onclick={() => (app.route = { name: 'postoffice', from: 'harbor' })}
            >
              <span aria-hidden="true">💌</span><strong>漂流瓶邮局</strong>
              <small>
                {app.activityContext.cleared('3-6') ? '帮小八送一封信。' : '通关 3-6 后开放'}
              </small>
            </button>
          {/if}
        </div>
      {/if}
    {/each}
  </main>
</section>

<style>
  h2 {
    margin: 22px 0 10px;
  }
  .still {
    animation: none;
  }
  .still :global(.cap) {
    transition: none;
  }
  main {
    padding: 20px 16px 48px;
  }
  .hero {
    background: var(--season-water);
    padding: clamp(20px, 4vw, 40px);
    display: flex;
    gap: 20px;
    align-items: center;
    justify-content: space-between;
  }
  .hero h1 {
    margin: 4px 0;
  }
  svg {
    width: min(36%, 260px);
  }
  @media (max-width: 560px) {
    .hero {
      flex-direction: column;
      align-items: stretch;
    }
    .hero svg {
      align-self: center;
      width: min(100%, 240px);
    }
  }
  .cards {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 185px), 1fr));
    gap: 14px;
  }
  .card {
    display: grid;
    text-align: left;
    gap: 5px;
    background: var(--card);
    padding: 14px;
  }
  .card span {
    font-size: 28px;
  }
  .card:disabled {
    opacity: 0.65;
  }
</style>
