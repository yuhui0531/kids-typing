<!-- 勋章墙：按组排列；得到的亮起来并写上日期，没得到的灰着，写怎么得、还差多少。Esc 回地图 -->
<script lang="ts">
  import { BADGES, BADGE_GROUPS, type Badge } from '../../content/badges';
  import { app } from '../state.svelte';

  const got = $derived(app.profile?.badges ?? {});
  const count = $derived(BADGES.filter((b) => got[b.id]).length);
  const date = (t: number) => {
    const d = new Date(t);
    return `${d.getMonth() + 1}月${d.getDate()}日`;
  };

  // 计数类勋章显示进度：需要全部练习记录
  let values = $state<Record<string, number>>({});
  void app.repo?.listSessions(app.profile!.id).then((sessions) => {
    const input = { progress: app.progress, sessions, games: app.profile?.games ?? {} };
    values = Object.fromEntries(BADGES.map((b) => [b.id, b.value(input)]));
  });
  const left = (b: Badge) =>
    b.goal && values[b.id] !== undefined ? Math.max(0, b.goal - Math.floor(values[b.id]!)) : 0;
</script>

<svelte:window
  onkeydown={(e) => {
    if (e.key === 'Escape') app.route = { name: 'map' };
  }}
/>

<section class="screen on" id="badges">
  <div class="top">
    <button class="cap btn small" onclick={() => (app.route = { name: 'map' })}>← 地图</button>
    <div class="h2">🏅 勋章墙</div>
    <div class="muted">得到 {count} / {BADGES.length} 枚</div>
  </div>
  <div class="bwall">
    {#each BADGE_GROUPS as g (g)}
      <div class="bgroup">
        <b class="gname">{g}</b>
        <div class="bgrid">
          {#each BADGES.filter((b) => b.group === g) as b (b.id)}
            {@const at = got[b.id]}
            <div class="badge" class:got={at}>
              <span class="medal" class:got={at}>{b.icon}</span>
              <b>{b.title}</b>
              <small>
                {#if at}{date(at)}得到{:else}{b.how}{#if left(b)}，还差 {left(b)}{/if}{/if}
              </small>
            </div>
          {/each}
        </div>
      </div>
    {/each}
  </div>
</section>
