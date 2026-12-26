<!-- 每一棒先使用本人的活动结算，交棒时才切换到下一份家庭档案。by AI.Coding -->
<script lang="ts">
  import ShellCoin from '../../ui/components/ShellCoin.svelte';
  import { suspiciousActivity } from '../index';
  import { ACTIVITY_MAX_MS, type ActivityResult, type ActivityRun } from '../types';
  import { app, type Route } from '../../ui/state.svelte';
  import { treasures, treasureSvg } from '../../ui/art/island-stickers';
  import { islandIcon } from '../../ui/art/island-icons';
  import Avatar from '../../ui/components/Avatar.svelte';
  import Icon from '../../ui/components/Icon.svelte';
  import ModalSheet from '../../ui/components/ModalSheet.svelte';
  import { challengeTracks } from './challenges';
  import { islandNames, tracks } from './content';
  import { earned, islandHome, islandRoute, memberLabel, readIslandHistory } from './history';
  import {
    ISLAND_MAX_MS,
    hitRate,
    islandSegments,
    passTarget,
    readParams,
    replayKeys,
    segmentTarget,
    starsFor,
    type IslandParams,
  } from './logic';

  let {
    run,
    result,
    coins = 0,
    pending,
    backRoute,
  }: {
    run: ActivityRun;
    result: ActivityResult;
    coins?: number;
    pending?: string;
    backRoute: Route;
  } = $props();
  const repo = app.repo!;
  const legacy = $derived(run.activityVer === 1);
  const params = $derived(readParams(run.params, run.activityVer)!);
  const relay = $derived(params.relay);
  const from = $derived(backRoute.name === 'islands' ? backRoute.from : 'harbor');
  const home = $derived(islandHome(params, from));
  // 只按开局版本恢复题面。旧短关和错键回练均不参与本轮星级。
  const book = $derived(legacy ? tracks : challengeTracks);
  const stage = $derived(book[params.difficulty]![params.island]!.levels[params.level]!);
  const text = $derived(params.review?.repeat(2) ?? stage[1]);
  const stats = $derived(replayKeys(text, run.payload, run.elapsedMs));
  const complete = $derived(result.chars === text.length);
  const timedOut = $derived(run.elapsedMs >= (legacy ? ACTIVITY_MAX_MS : ISLAND_MAX_MS));
  const rate = $derived(
    stats && stats.pos + stats.errors > 0 ? hitRate(stats.pos, stats.errors) : undefined,
  );
  const goal = $derived(legacy ? 0 : passTarget(params));
  const segmentGoal = $derived(legacy ? 0 : segmentTarget(params));
  const segments = $derived(goal ? islandSegments(text, run.payload) : []);
  const lowParts = $derived(
    segments.flatMap((s, i) =>
      s.correct === s.size && s.rate < segmentGoal
        ? [{ number: i + 1, gap: segmentGoal - s.rate }]
        : [],
    ),
  );
  const missed = $derived(stats?.missed ?? '');
  const practiceKeys = $derived(
    [...missed.slice(0, 5)].map((key) => (key === ' ' ? '空格' : key.toUpperCase())).join('、'),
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
  const accepted = $derived(pending !== 'rejected' && !suspiciousActivity('islands', run, result));
  const success = $derived(result.passed && accepted);
  const solo = $derived(!relay && !params.review);
  const rated = $derived(!legacy && solo && accepted && complete);
  const stars = $derived(rated && success ? starsFor(result.score, params) : 0);
  const nextGoal = $derived.by(() => {
    if (!stars || stars === 3) return;
    for (let score = result.score + 1; score <= 100; score++)
      if (starsFor(score, params) > stars) return score;
  });
  const group = $derived(Math.floor(params.level / 4));
  const groupStart = $derived(group * 4);
  let mask = $state<number>();
  const sticker = $derived(solo && mask !== undefined && earned(mask, group));
  const original = $derived({
    island: params.island,
    level: params.level,
    difficulty: params.difficulty,
  });
  let switching = $state(false);
  let waiting = $state(false);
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
    if (!legacy && !switching && app.repo === repo && app.profile?.id === run.profileId)
      app.route = islandRoute(p, from);
  }
  /** 交棒只显示下一位的提示。等本人接棒后再切档开局，换座时间不计入练习。 */
  async function handOff() {
    if (
      !relay ||
      legacy ||
      !valid ||
      switching ||
      (!last && !waiting) ||
      !success ||
      app.rest ||
      app.repo !== repo ||
      app.profile?.id !== run.profileId
    )
      return;
    const person = last ? members[0] : next;
    if (!person) return;
    switching = true;
    error = '';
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
      waiting = false;
      error = '切换成员没有成功，请返回海岛再试。';
    } finally {
      switching = false;
    }
  }
</script>

<div class="cap logbook">
  <div class="eyebrow">
    {#if current}<Avatar
        name={current.avatar}
        frame={current.settings.avatarFrame}
        size={29}
      />{memberLabel(current, app.profiles)} ·
    {/if}{islandNames[params.island]} · 第 {params.level + 1} 关 · {params.difficulty
      ? '进阶'
      : '轻松'}
    {#if legacy}
      · 旧版{/if}
  </div>

  <div class="headline">
    <div class="stamp">
      <!-- eslint-disable-next-line svelte/no-at-html-tags -- 来自内置岛屿与贴纸图案 -->
      {@html sticker && success ? treasureSvg(params.island, group) : islandIcon(params.island)}
    </div>
    <div>
      <h1>
        {#if !accepted}这次练习未获确认
        {:else if !complete}{timedOut ? '时间到啦' : '这轮按键已用完'}，还差 {text.length -
            result.chars} 键
        {:else if !success}全部打完了，再练稳一点！
        {:else if relay}{last ? '全队抵达！' : '第 ' + (relay.leg + 1) + ' 棒完成！'}
        {:else if params.review}错键回练完成！
        {:else if params.island === islandNames.length - 1 && params.level === 11}
          {params.difficulty ? '进阶' : '轻松'}航线 · 144 关全部完成！
        {:else if stars === 3}{stage[0]} · 全对通关！
        {:else}{stage[0]} · 过关啦！{/if}
      </h1>
      <div class="awards">
        {#if rated}
          <span class="stars" role="img" aria-label={`本局 ${stars} 星`}>
            {#each [1, 2, 3] as n (n)}
              <i class:lit={n <= stars}><Icon name="star" size={30} /></i>
            {/each}
          </span>
        {/if}
        {#if success && !legacy && !params.review && coins > 0}
          <strong class="coins"><ShellCoin size={22} />+{coins} 贝壳币</strong>
        {/if}
      </div>
    </div>
  </div>

  <div class="metrics">
    <div class:met={rate !== undefined && goal > 0 && rate >= goal}>
      <small>命中率{goal ? ` · 目标 ${goal}%` : ''}</small>
      <strong>{rate === undefined ? '—' : rate + '%'}</strong>
    </div>
    <div><small>完成按键</small><strong>{result.chars} / {text.length}</strong></div>
    <div><small>按错次数</small><strong>{stats?.errors ?? 0}</strong></div>
    <div><small>练习用时</small><strong>{Math.ceil(run.elapsedMs / 1000)} 秒</strong></div>
  </div>

  {#if segments.length}
    <div class="breakdown">
      <strong>每段目标 {segmentGoal}%</strong>
      {#each segments as segment, i (i)}
        {@const done = segment.correct === segment.size}
        {@const low = done && segment.rate < segmentGoal}
        <span class:met={done && !low} class:low>
          第 {i + 1} 段
          {#if done}
            <b>{segment.rate}%</b>
            {#if low}再练{:else}<Icon name="check" size={16} />{/if}
          {:else}
            <b>{segment.correct} / {segment.size} 键</b>
          {/if}
        </span>
      {/each}
    </div>
  {/if}

  <p class="feedback">
    {#if legacy}
      旧版按原来的规则结算。回海岛后可以从百键挑战的第一关开始。
    {:else if !accepted}
      这局没有计入进度，请回海岛核对记录后再试。
    {:else if !complete}
      {timedOut
        ? '先用轻松的节奏连起来练，熟悉了再提速。'
        : '先看提示，摸到 F 和 J 的凸条，再慢慢敲。'}
    {:else if !success}
      {#if rate !== undefined && rate < goal}整关命中率还差 {goal - rate} 个百分点。{/if}
      {#if lowParts.length === 1}
        第 {lowParts[0]!.number} 段还差 {lowParts[0]!.gap} 个百分点，再试时放慢一点。
      {:else if lowParts.length}
        第 {lowParts.map((part) => part.number).join('、')} 段还没达标，再试时放慢一点。
      {/if}
      {#if missed}先练稳 {practiceKeys}。{/if}
    {:else if params.review}
      {missed ? `再练练 ${practiceKeys}，熟悉后回到原关。` : '这次都按对了，回原关试试看！'}
    {:else if nextGoal}
      四段都达标了！下次保持每段稳定，整关达到 {nextGoal}% 就能拿到第 {stars + 1} 颗星。
    {:else if stars === 3}
      {text.length} 键一次都没按错，三颗星全部点亮！
    {:else}
      {stage[2]}
    {/if}
  </p>

  {#if relay}
    <div class="members">
      {#each members as person, i (i)}
        <div class:done={i < relay.leg || (success && i === relay.leg)}>
          {#if person}<Avatar
              name={person.avatar}
              frame={person.settings.avatarFrame}
              size={30}
            />{memberLabel(person, app.profiles)}{:else}成员已离开{/if}
          {#if i < relay.leg || (success && i === relay.leg)}<Icon name="check" size={18} />{/if}
        </div>
      {/each}
    </div>
    {#if !legacy}
      <p>
        {!valid
          ? '家庭成员已变化，请回海岛重新组队。'
          : !success
            ? '再试这一棒，达标后就能继续接力。'
            : last
              ? '全员的记录确认后，这座岛就会点亮家庭星。'
              : '请把键盘交给下一位，换棒后使用对方的难度和搭配。'}
      </p>
    {/if}
  {:else if solo && mask !== undefined && accepted}
    <div class="points" aria-label="贴纸进度">
      <span class="miniature">
        <!-- eslint-disable-next-line svelte/no-at-html-tags -- 内置贴纸图案 -->
        {@html treasureSvg(params.island, group)}
      </span>
      <strong>
        {sticker ? '已收集' : `通过第 ${groupStart + 1}–${groupStart + 4} 关收集`}「{treasures[
          params.island
        ]![group]![0]}」
      </strong>
      {#each [0, 1, 2, 3] as offset (offset)}
        {@const index = groupStart + offset}
        <b class:done={!!(mask & (1 << index))}>{index + 1}</b>
      {/each}
    </div>
  {/if}
  {#if pending === 'pending'}<small>已保存在本机，等待同步</small>{/if}
  {#if error}<small role="alert">{error}</small>{/if}
  <div class="actions">
    <button class="cap btn small" disabled={switching} onclick={() => (app.route = home)}>
      回海岛
    </button>
    {#if !legacy && valid}
      {#if relay}
        {#if success}
          {@const person = last ? members[0] : next}
          {#if person}
            <button
              class="cap btn sun"
              disabled={switching}
              onclick={() => {
                if (last) void handOff();
                else waiting = true;
              }}
            >
              {last ? '回到' : '交给'}
              {memberLabel(person, app.profiles)}
              <Icon name="users" size={21} />
            </button>
          {/if}
        {:else}
          <button class="cap btn sun" onclick={() => play(params)}>重试本棒</button>
        {/if}
      {:else if params.review}
        <button class="cap btn small" onclick={() => play(params)}>再练错键</button>
        <button class="cap btn sun" onclick={() => play(original)}>重练原关</button>
      {:else}
        {#if missed}
          <button class="cap btn small" onclick={() => play({ ...original, review: missed })}>
            错键回练 · {missed.length} 个键
          </button>
        {/if}
        {#if !success}
          <button class="cap btn sun" onclick={() => play(original)}>再试一次</button>
        {:else}
          <button class="cap btn small" onclick={() => play(original)}>再练一次</button>
          {#if params.level < 11}
            <button
              class="cap btn sun"
              onclick={() => play({ ...original, level: params.level + 1 })}
            >
              下一关 <Icon name="play" size={17} />
            </button>
          {:else if params.island < islandNames.length - 1}
            <button
              class="cap btn sun"
              onclick={() => (app.route = { ...home, island: params.island + 1 })}
            >
              下一座岛 <Icon name="sail" size={21} />
            </button>
          {:else if params.difficulty === 0}
            <button
              class="cap btn sun"
              onclick={() => (app.route = { name: 'islands', from, difficulty: 1 })}
            >
              挑战进阶 <Icon name="sail" size={21} />
            </button>
          {/if}
        {/if}
      {/if}
    {/if}
  </div>
</div>

{#if next && relay && valid && success && !legacy && !app.rest}
  <ModalSheet
    open={waiting}
    title={`轮到${memberLabel(next, app.profiles)}了`}
    subtitle={`家庭接力 · 第 ${relay.leg + 2} / ${members.length} 棒`}
    busy={switching}
    onClose={() => (waiting = false)}
  >
    <div class="handoff">
      <Avatar name={next.avatar} frame={next.settings.avatarFrame} size={86} />
      <p>坐好，摸到 F 和 J 上的凸点。接棒后才开始计时。</p>
      <button
        type="button"
        class="cap btn sun"
        data-modal-focus
        disabled={switching}
        onclick={handOff}
      >
        {switching ? '正在换人…' : '我准备好了，接棒'}
        {#if !switching}<kbd class="shortcut">空格</kbd>{/if}
      </button>
    </div>
  </ModalSheet>
{/if}

<style>
  .handoff {
    display: grid;
    gap: 16px;
    justify-items: center;
    text-align: center;
    font-weight: 700;
    padding-bottom: 6px;
  }
  :global(.activity-screen .stage):has(.logbook) {
    padding-block: clamp(3px, 1vh, 14px) 10px;
  }
  .logbook {
    width: min(850px, 100%);
    padding: clamp(14px, 2.3vh, 26px) 26px clamp(20px, 3vh, 32px);
    display: flex;
    align-items: center;
    flex-direction: column;
    gap: clamp(9px, 1.6vh, 18px);
    border-radius: 28px;
    background: linear-gradient(180deg, #def6f5 0%, var(--card) 44%);
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }
  .headline,
  .eyebrow,
  .awards,
  .stars,
  .actions,
  .points,
  .members,
  .members div,
  .breakdown,
  .breakdown span {
    display: flex;
    gap: 9px;
    justify-content: center;
    align-items: center;
    flex-wrap: wrap;
  }
  .stamp {
    height: clamp(76px, 11.5vh, 126px);
  }
  .stamp :global(svg),
  .miniature :global(svg) {
    height: 100%;
    width: auto;
  }
  .headline {
    gap: 20px;
  }
  h1 {
    font: 400 clamp(30px, 4vh, 46px)/1.2 var(--f-head);
  }
  .awards:not(:empty) {
    margin-top: 6px;
    gap: 16px;
  }
  .stars {
    gap: 2px;
    line-height: 0;
  }
  .stars i {
    color: #aaa695;
  }
  .stars .lit {
    color: var(--ink);
  }
  .stars .lit :global(svg) {
    fill: var(--ring);
  }
  @media (prefers-reduced-motion: no-preference) {
    .stars .lit {
      animation: light 0.36s ease-out both;
    }
    .stars .lit:nth-child(2) {
      animation-delay: 0.12s;
    }
    .stars .lit:nth-child(3) {
      animation-delay: 0.24s;
    }
  }
  @keyframes light {
    from {
      transform: scale(0.72);
    }
    60% {
      transform: scale(1.16);
    }
  }
  .coins {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 4px 10px;
    border-radius: 20px;
    background: #ffe6a3;
    color: #704001;
  }
  .eyebrow,
  small,
  p {
    color: #514f65;
  }
  p {
    line-height: 1.6;
    text-wrap: balance;
  }
  .metrics {
    width: 100%;
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 10px;
  }
  .metrics div,
  .members div,
  .points b {
    border: 2px solid var(--ink);
    border-radius: 14px;
    padding: 7px 12px;
    background: var(--card);
  }
  .metrics small {
    font-size: 14px;
  }
  .metrics strong {
    display: block;
    font-size: clamp(20px, 2.7vh, 27px);
  }
  .breakdown,
  .points {
    font-size: 15px;
  }
  .breakdown span {
    gap: 4px;
    padding: 5px 10px;
    border-radius: 8px;
    background: #eeeae0;
  }
  .metrics .met,
  .breakdown .met {
    background: #dbf6e8;
    color: #10604c;
  }
  .breakdown .low {
    background: #ffe2da;
    color: #98301a;
  }
  .points b {
    border-color: #b6b2a9;
    border-radius: 50%;
    width: 31px;
    line-height: 27px;
    padding: 0;
  }
  .miniature {
    height: 42px;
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
