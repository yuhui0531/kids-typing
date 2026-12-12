<!-- 每一棒先使用本人的活动结算，交棒时才切换到下一份家庭档案。by AI.Coding -->
<script lang="ts">
  import type { ActivityResult, ActivityRun } from '../types';
  import { app, type Route } from '../../ui/state.svelte';
  import { treasures, treasureSvg } from '../../ui/art/island-stickers';
  import { islandIcon } from '../../ui/art/island-icons';
  import Avatar from '../../ui/components/Avatar.svelte';
  import Icon from '../../ui/components/Icon.svelte';
  import { islandNames, tracks } from './content';
  import { earned, islandRoute, memberLabel, readIslandHistory, type IslandRoute } from './history';
  import { readParams, replayKeys, type IslandParams } from './logic';

  let {
    run,
    result,
    pending,
    backRoute,
  }: { run: ActivityRun; result: ActivityResult; pending?: string; backRoute: Route } = $props();
  const repo = app.repo!;
  const params = $derived(readParams(run.params)!);
  const relay = $derived(params.relay);
  const from = $derived(backRoute.name === 'islands' ? backRoute.from : 'harbor');
  const home = $derived<IslandRoute>({ name: 'islands', from, island: params.island });
  const stage = $derived(tracks[params.difficulty]![params.island]!.levels[params.level]!);
  const stats = $derived(
    replayKeys(params.review?.repeat(2) ?? stage[1], run.payload, run.elapsedMs),
  );
  const members = $derived(
    relay?.members.map((id) => app.profiles.find((person) => person.id === id)) ?? [],
  );
  const current = $derived(app.profiles.find((p) => p.id === run.profileId));
  const next = $derived(relay ? members[relay.leg + 1] : undefined);
  const last = $derived(relay && relay.leg === members.length - 1);
  const valid = $derived(
    !relay || (members.every(Boolean) && members[relay.leg]?.id === run.profileId),
  );
  const success = $derived(result.passed && pending !== 'rejected');
  const group = $derived(Math.floor(params.level / 4));
  let mask = $state(0);
  const sticker = $derived(!relay && !params.review && success && earned(mask, group));
  const original = $derived({
    island: params.island,
    level: params.level,
    difficulty: params.difficulty,
  });
  let switching = $state(false);
  let error = $state('');

  $effect(() => {
    if (relay || params.review) return;
    let live = true;
    const { island, difficulty } = params;
    void readIslandHistory(repo, run.profileId, difficulty)
      .then((masks) => {
        if (live) mask = masks[island] ?? 0;
      })
      .catch(() => {
        if (live) error = '贴纸进度暂时无法读取。';
      });
    return () => {
      live = false;
    };
  });
  function play(p: IslandParams) {
    if (!switching && app.repo === repo && app.profile?.id === run.profileId)
      app.route = islandRoute(p, from);
  }
  async function handOff() {
    if (
      !relay ||
      !valid ||
      switching ||
      !success ||
      app.repo !== repo ||
      app.profile?.id !== run.profileId
    )
      return;
    const person = last ? members[0] : next;
    if (!person) return;
    switching = true;
    try {
      const route = last
        ? home
        : islandRoute(
            {
              ...original,
              difficulty: person.islandStyle?.difficulty ?? 0,
              relay: { ...relay, members: [...relay.members], leg: relay.leg + 1 },
            },
            from,
          );
      await app.selectProfile(person, route);
    } catch {
      error = '切换成员没有成功，请返回海岛再试。';
    } finally {
      switching = false;
    }
  }
</script>

<div class="cap logbook">
  <div class="stamp">
    <!-- eslint-disable-next-line svelte/no-at-html-tags -- 来自内置岛屿与贴纸图案 -->
    {@html sticker ? treasureSvg(params.island, group) : islandIcon(params.island)}
  </div>
  <div class="eyebrow">
    {#if current}<Avatar name={current.avatar} size={30} />{memberLabel(current, app.profiles)} ·
    {/if}{islandNames[params.island]} · 第 {params.level + 1} 关 · {params.difficulty
      ? '进阶'
      : '轻松'}
  </div>
  <h1>
    {#if !success}{pending === 'rejected' ? '这次练习未获确认' : '歇一歇，再试一次'}
    {:else if relay}{last ? '全队抵达！' : '第 ' + (relay.leg + 1) + ' 棒完成！'}
    {:else if params.review}错键回练完成！
    {:else if sticker}已收集「{treasures[params.island]![group]![0]}」
    {:else}{stage[0]} · 过关啦！{/if}
  </h1>
  <div class="metrics">
    <strong>完成 {result.chars} 键</strong><strong>纠正 {stats?.errors ?? 0} 次</strong><strong>
      用时 {Math.ceil(run.elapsedMs / 1000)} 秒
    </strong>
  </div>
  {#if relay}
    <div class="members">
      {#each members as person, i (i)}
        <div class:done={i < relay.leg || (success && i === relay.leg)}>
          {#if person}<Avatar name={person.avatar} size={35} />{memberLabel(
              person,
              app.profiles,
            )}{:else}成员已离开{/if}
          {#if i < relay.leg || (success && i === relay.leg)}<Icon name="check" size={18} />{/if}
        </div>
      {/each}
    </div>
    <p>
      {!valid
        ? '家庭成员已变化，请回海岛重新组队。'
        : last
          ? '全员的记录确认后，这座岛就会点亮家庭星。'
          : '请把键盘交给下一位，换棒后使用对方的难度和搭配。'}
    </p>
  {:else}
    <p>{stage[2]}</p>
    {#if !params.review && !sticker}
      <div class="points" aria-label="本岛进度">
        {#each Array(12) as _, i (i)}<b class:done={!!(mask & (1 << i))}>{i + 1}</b>{/each}
      </div>
    {/if}
  {/if}
  {#if pending === 'pending'}<small>已保存在本机，等待同步</small>{/if}
  {#if error}<small role="alert">{error}</small>{/if}
  <div class="actions">
    <button class="cap btn small" disabled={switching} onclick={() => (app.route = home)}>
      回海岛
    </button>
    {#if relay && success && valid}
      {@const person = last ? members[0] : next}
      {#if person}
        <button class="cap btn sun" disabled={switching} onclick={handOff}>
          {last ? '回到' : '交给'}
          {memberLabel(person, app.profiles)}
          <Icon name="users" size={21} />
        </button>
      {/if}
    {:else if !success && valid}
      <button class="cap btn sun" onclick={() => play(params)}>再试一次</button>
    {:else if !relay}
      {#if !params.review && stats?.missed}
        {@const missed = stats.missed}
        <button class="cap btn small" onclick={() => play({ ...original, review: missed })}>
          错键回练 · {missed.replaceAll(' ', '␣').toUpperCase()}
        </button>
      {/if}
      <button class="cap btn small" onclick={() => play(original)}>
        {params.review ? '重练原关' : '再练一次'}
      </button>
      {#if params.level < 11}
        <button class="cap btn sun" onclick={() => play({ ...original, level: params.level + 1 })}>
          下一关 <Icon name="play" size={17} />
        </button>
      {:else}
        <button
          class="cap btn sun"
          onclick={() =>
            (app.route = { ...home, island: (params.island + 1) % islandNames.length })}
        >
          下一座岛 <Icon name="sail" size={21} />
        </button>
      {/if}
    {/if}
  </div>
</div>

<style>
  .logbook {
    width: min(820px, 100%);
    padding: clamp(18px, 3vh, 35px) 26px 30px;
    display: flex;
    align-items: center;
    flex-direction: column;
    gap: clamp(10px, 1.7vh, 19px);
    border-radius: 28px;
    background: linear-gradient(180deg, #def6f5 0%, var(--card) 50%);
  }
  .stamp {
    height: clamp(90px, 15vh, 155px);
  }
  .stamp :global(svg) {
    height: 100%;
    width: auto;
  }
  .eyebrow,
  .metrics,
  .actions,
  .points,
  .members,
  .members div {
    display: flex;
    gap: 10px;
    justify-content: center;
    align-items: center;
    flex-wrap: wrap;
    font-weight: 700;
  }
  h1 {
    font: 400 clamp(30px, 4vh, 46px)/1.2 var(--f-head);
  }
  .eyebrow,
  small,
  p {
    color: #514f65;
  }
  p {
    font-weight: 600;
    font-size: 18px;
  }
  .metrics strong,
  .members div,
  .points b {
    border: 2px solid;
    border-radius: 14px;
    padding: 7px 14px;
    background: var(--card);
  }
  .metrics strong {
    background: #ffefc9;
  }
  .points b {
    border-color: #b6b2a9;
    border-radius: 50%;
    width: 36px;
    line-height: 32px;
    padding: 0;
  }
  .members .done,
  .points .done {
    color: #fff;
    border-color: var(--ink);
    background: #087867;
  }
  .actions {
    gap: 14px;
    margin-top: 5px;
  }
</style>
