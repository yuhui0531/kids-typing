<!-- 勋章墙：上面一张总览（得到几枚 + 快要得到的三枚），下面按组一张卡片。
     得到的亮起来并写上日期；没得到的灰着，写怎么得，能计数的显示进度条。Esc 回地图 -->
<script lang="ts">
  import { COLLECTIONS } from '../../activities/index';
  import PageHeader from '../components/PageHeader.svelte';
  import { monthDay } from '../../engine/time';
  import { BADGES, BADGE_GROUPS, type Badge, type BadgeGroup } from '../../content/badges';
  import { LESSONS } from '../../content/lessons';
  import { app } from '../state.svelte';
  import Icon from '../components/Icon.svelte';

  const GROUP_ICON: Record<BadgeGroup, string> = {
    学习: '📘',
    小岛: '🏝️',
    坚持: '🔥',
    本领: '💪',
    游戏: '🎮',
  };
  const GROUP_COLOR: Record<BadgeGroup, string> = {
    学习: 'c-sea',
    小岛: 'c-green',
    坚持: 'c-red',
    本领: 'c-sun',
    游戏: 'c-violet',
  };

  const collected = $derived(app.profile?.badges ?? {});
  const got = $derived(
    Object.fromEntries(
      BADGES.filter((b) => Object.hasOwn(collected, b.id)).map((b) => [b.id, collected[b.id]]),
    ),
  );
  const corals = $derived(
    LESSONS.filter((lesson) => collected[`coral:${lesson.id}`] !== undefined),
  );
  const collection = $derived(
    Object.entries(collected).flatMap(([key, at]) => {
      const [namespace, id] = key.split(':');
      const entry = COLLECTIONS.get(namespace!);
      return entry && id
        ? [{ key, at, label: entry.rule.label(id), icon: entry.activity.icon }]
        : [];
    }),
  );
  const count = $derived(Object.keys(got).length);
  const date = (t: number) => {
    const d = monthDay(t);
    return `${d.month}月${d.day}日`;
  };

  // 计数类勋章显示进度：需要全部练习记录
  let values = $state<Record<string, number>>({});
  void app.repo?.listSessions(app.profile!.id).then((sessions) => {
    const input = { progress: app.progress, sessions, games: app.profile?.games ?? {} };
    values = Object.fromEntries(BADGES.map((b) => [b.id, b.value(input)]));
  });
  const goal = (b: Badge) => b.goal ?? 1;
  const ratio = (b: Badge) => Math.min(1, (values[b.id] ?? 0) / goal(b));
  const left = (b: Badge) => Math.max(0, goal(b) - Math.floor(values[b.id] ?? 0));

  /** 快要得到的：能计数、已经有进度的，按完成比例排 */
  const soon = $derived(
    BADGES.filter((b) => !got[b.id] && goal(b) > 1 && (values[b.id] ?? 0) > 0)
      .sort((a, b) => ratio(b) - ratio(a))
      .slice(0, 3),
  );

  // 总进度圆环
  const R = 40;
  const C = 2 * Math.PI * R;
</script>

<svelte:window
  onkeydown={(e) => {
    if (e.key === 'Escape') app.route = { name: 'map' };
  }}
/>

<section class="screen on content-screen" id="badges">
  <PageHeader
    title="勋章墙"
    subtitle="每一枚都是你努力的证明"
    onBack={() => (app.route = { name: 'map' })}
  />

  <div class="pagecol stack">
    <section class="cap pcard2 bhero">
      <div class="bring">
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <circle cx="50" cy="50" r={R} class="bg" />
          <circle
            cx="50"
            cy="50"
            r={R}
            class="fg"
            stroke-dasharray="{(count / BADGES.length) * C} {C}"
          />
        </svg>
        <div><b>{count}</b><small>/ {BADGES.length}</small></div>
      </div>
      <div class="hero-text">
        <div class="h2">已经得到 {count} 枚勋章！</div>
        <div class="ptip">
          {count === BADGES.length
            ? '全部集齐了，太厉害了！'
            : `还有 ${BADGES.length - count} 枚等你来拿，坚持练习就能点亮它们。`}
        </div>
      </div>
      {#if soon.length}
        <div class="soon">
          <div class="label"><Icon name="sparkle" size={16} /> 快要得到</div>
          {#each soon as b (b.id)}
            <div class="soon-row">
              <span class="medal sm">{b.icon}</span>
              <div class="soon-main">
                <div class="soon-top"><b>{b.title}</b><small>还差 {left(b)}</small></div>
                <div class="meter"><i style:width="{ratio(b) * 100}%"></i></div>
              </div>
            </div>
          {/each}
        </div>
      {/if}
    </section>

    {#if collection.length}
      <section class="cap pcard2">
        <header><div class="ttl">出海图鉴</div></header>
        <div class="bw-grid">
          {#each collection as item (item.key)}
            <div class="bw-tile got">
              <span class="medal got" aria-hidden="true">{item.icon}</span><b>{item.label}</b>
              <small class="when">{date(item.at)}得到</small>
            </div>
          {/each}
        </div>
      </section>
    {/if}

    {#each BADGE_GROUPS as g (g)}
      {@const list = BADGES.filter((b) => b.group === g)}
      <section class="cap pcard2">
        <header>
          <span class="pbadge {GROUP_COLOR[g]} emoji">{GROUP_ICON[g]}</span>
          <div class="ttl">{g}</div>
          <span class="pill" class:ok={list.every((b) => got[b.id])}>
            {list.filter((b) => got[b.id]).length} / {list.length}
          </span>
        </header>
        <div class="bw-grid">
          {#each list as b (b.id)}
            {@const at = got[b.id]}
            <div class="bw-tile" class:got={at}>
              <span class="medal" class:got={at}>{b.icon}</span>
              <b>{b.title}</b>
              {#if at}
                <small class="when">{date(at)}得到</small>
              {:else}
                <small>{b.how}</small>
                {#if goal(b) > 1}
                  <div class="meter"><i style:width="{ratio(b) * 100}%"></i></div>
                  <small class="left">还差 {left(b)}</small>
                {/if}
              {/if}
            </div>
          {/each}
        </div>
      </section>
    {/each}
    <section class="cap pcard2" aria-labelledby="reef-title">
      <header>
        <span class="pbadge c-red emoji" aria-hidden="true">🪸</span>
        <h2 class="ttl" id="reef-title">珊瑚礁</h2>
        <span class="pill">{corals.length} 株</span>
      </header>
      {#if corals.length}
        <div class="bw-grid">
          {#each corals as lesson (lesson.id)}
            <div class="bw-tile got">
              <span class="medal got" aria-hidden="true">🪸</span>
              <b>{lesson.id} · {lesson.title}</b>
              <small class="when">{date(collected[`coral:${lesson.id}`]!)}修好</small>
            </div>
          {/each}
        </div>
      {:else}
        <p class="muted">过关后，试试修补珊瑚吧。</p>
      {/if}
    </section>
  </div>
</section>
