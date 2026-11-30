<!-- 本周排行：速度榜和准确率榜（family-design 6）。家庭模式从服务端拿，本机模式用本机档案算 -->
<script lang="ts">
  import { leaderboard, type BoardRow } from '../../engine/metrics';
  import { DAY, monthDay, weekStart, ymd } from '../../engine/time';
  import { api, errorText } from '../../store/family';
  import { app } from '../state.svelte';
  import Avatar from '../components/Avatar.svelte';
  import Icon from '../components/Icon.svelte';

  type Board = { weekStart: number; speed: BoardRow[]; accuracy: BoardRow[] };
  /** 0 = 本周，1 = 上周 */
  let back = $state(0);
  let board = $state<Board | null>(null);
  let msg = $state('');
  const week = $derived(weekStart(Date.now()) - back * 7 * DAY);

  $effect(() => {
    const w = week;
    let live = true;
    board = null;
    msg = '';
    void load(w)
      .then((b) => live && (board = b))
      .catch(async (e) => {
        if (live && !(await app.onApiError(e))) msg = errorText(e);
      });
    return () => (live = false);
  });

  async function load(w: number): Promise<Board> {
    if (app.family) return api<Board>('GET', `/api/leaderboard?week=${ymd(w)}`);
    const members = app.profiles.map((p) => ({
      id: p.id,
      nickname: p.name,
      avatar: p.avatar,
      inBoard: p.inBoard ?? true,
    }));
    const recs = (
      await Promise.all(
        app.profiles.map(async (p) =>
          (await app.repo!.listSessions(p.id, w)).map((s) => ({ ...s, memberId: p.id })),
        ),
      )
    ).flat();
    return leaderboard(members, recs, w);
  }

  const label = (t: number) => {
    const a = monthDay(t);
    const b = monthDay(t + 6 * DAY);
    return `${a.month}月${a.day}日 – ${b.month}月${b.day}日`;
  };
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && (app.route = { name: 'map' })} />

<section class="screen on" id="board">
  <div class="top">
    <button class="cap btn small" onclick={() => (app.route = { name: 'map' })}>
      <Icon name="back" size={18} /> 地图
    </button>
    <div class="h2">{back ? '上周排行' : '本周排行'}</div>
    <span class="muted">{label(week)}</span>
    <button class="cap btn small" onclick={() => (back = back ? 0 : 1)}>
      {back ? '看本周' : '看上周'}
    </button>
  </div>
  {#if msg}
    <div class="err-msg">{msg}</div>
  {:else if !board}
    <div class="muted">读取中…</div>
  {:else}
    <div class="boards">
      {#each [{ t: '速度榜', rows: board.speed, fmt: (v: number) => `${Math.round(v)} 词/分` }, { t: '准确率榜', rows: board.accuracy, fmt: (v: number) => `${Math.round(v * 100)}%` }] as b (b.t)}
        <div class="cap card">
          <div class="h3">{b.t}</div>
          {#each b.rows as r (r.memberId)}
            <div class="row" class:me={r.memberId === app.profile?.id}>
              <span class="rank">{r.rank ?? '·'}</span>
              <Avatar name={r.avatar} size={40} />
              <b>{r.nickname ?? ''}</b>
              <span class="val">
                {r.value !== null
                  ? b.fmt(r.value)
                  : r.need
                    ? `再练 ${r.need} 节上榜`
                    : '还没有速度'}
              </span>
            </div>
          {:else}
            <div class="muted">还没有人参加</div>
          {/each}
        </div>
      {/each}
    </div>
    <div class="muted">每周一 0 点重新开始。完成的课、打对的字够多才上榜。</div>
  {/if}
</section>

<style>
  #board {
    display: flex;
    flex-direction: column;
    gap: 18px;
  }
  .top {
    display: flex;
    gap: 14px;
    align-items: center;
    flex-wrap: wrap;
  }
  .boards {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
    gap: 18px;
  }
  .card {
    padding: 18px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .row {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 6px 8px;
    border-radius: 12px;
  }
  .row.me {
    background: #fff3c4;
  }
  .rank {
    width: 28px;
    font-weight: 800;
    font-size: 22px;
    text-align: center;
  }
  .val {
    margin-left: auto;
    white-space: nowrap;
  }
</style>
