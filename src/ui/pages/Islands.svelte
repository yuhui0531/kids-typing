<!-- 选岛与选关只决定练习内容，皮肤由全局试衣间管理。by AI.Coding -->
<script lang="ts">
  import { app } from '../state.svelte';
  import { unlockAudio } from '../../audio/sound';
  import { REPLAY_DAILY_COINS } from '../../engine/combo';
  import { isCleared } from '../../engine/progress';
  import { readStashedList } from '../../engine/stash';
  import { islandNames } from '../../activities/islands/content';
  import { challengeTracks as tracks } from '../../activities/islands/challenges';
  import {
    passTarget,
    readParams,
    segmentTarget,
    type IslandParams,
  } from '../../activities/islands/logic';
  import {
    earned,
    familyStars,
    islandRoute,
    voyageProgress,
    memberLabel,
    nextStop,
    soloMasks,
    type IslandRoute,
  } from '../../activities/islands/history';
  import { islandIcon } from '../art/island-icons';
  import { treasureSvg, treasures } from '../art/island-stickers';
  import Avatar from '../components/Avatar.svelte';
  import MemberMenu from '../components/MemberMenu.svelte';
  import JourneyHeader from '../components/JourneyHeader.svelte';
  import {
    memberNameColor,
    memberNameGradient,
    memberNameOutline,
  } from '../../engine/member-appearance';
  import Icon from '../components/Icon.svelte';
  import IslandScene from '../components/IslandScene.svelte';
  import { islandAppearance } from '../island-appearance';

  let { route }: { route: IslandRoute } = $props();
  const repo = app.repo!;
  const owner = app.profile!.id;
  const profile = $derived(app.profiles.find((p) => p.id === owner) ?? app.profile!);
  const children = $derived(
    [...app.profiles].sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id)),
  );
  const from = $derived(route.from ?? 'map');
  const canPlay = $derived(isCleared(app.progress['1-1']));

  const labels = ['轻松', '进阶'];
  // 从试衣间回来保留未开局的选择；重新进入大厅时跟随本人的练习历史。
  let selectedDifficulty = $state<number>();
  const difficulty = $derived(
    selectedDifficulty ?? route.difficulty ?? profile.islandStyle?.difficulty ?? 0,
  );
  let visiting = $derived(route.island);
  let progress = $state.raw(voyageProgress([], owner, 0));
  const recent = $derived(Math.floor(progress.frontier / 12));
  let chosen = $derived(route.level);
  const island = $derived(visiting ?? recent);
  const course = $derived(tracks[difficulty]![island]!);
  let reading = $state(true);
  let historyError = $state(false);
  let stickers = $state.raw<number[]>([]);
  const masks = $derived(progress.masks);
  const mask = $derived(masks[island] ?? 0);
  const completed = $derived((mask.toString(2).match(/1/g) ?? []).length);
  const stickerCount = $derived(
    stickers.reduce((n, m) => n + [0, 1, 2].filter((i) => earned(m, i)).length, 0),
  );
  const lastOpen = $derived(Math.min(11, progress.frontier - island * 12));
  const level = $derived(chosen !== undefined && chosen <= lastOpen ? chosen : nextStop(mask));
  const playable = $derived(canPlay && !reading && !historyError && level <= lastOpen);
  const mission = $derived({ island, level, difficulty });
  const question = $derived(course.levels[level]!);
  let busy = $state(false);
  let note = $state('');
  let modal: HTMLDialogElement;
  let panel = $state<'album' | 'relay'>();
  let eligible = $state.raw<string[]>([]);
  let selected = $state<string[]>([]);
  let stars = $state.raw<number[]>([]);
  let loading = $state(false);
  type Draft = { params: IslandParams; runId: string; version: number };
  let drafts = $state.raw<Draft[]>([]);
  const resumable = $derived(
    drafts.filter(
      ({ params: p }) =>
        !p.relay ||
        (p.relay.members[p.relay.leg] === owner &&
          p.relay.members.every((id) => children.some((child) => child.id === id))),
    ),
  );
  /** 按个人模式和棒次区分可续玩的存档。 */
  function draftTitle({ params: p, version }: Draft) {
    const mode = p.relay
      ? '接力 · 第 ' + (p.relay.leg + 1) + ' 棒'
      : p.review
        ? '回练'
        : '上次练习';
    return (
      '继续' +
      mode +
      ' · ' +
      islandNames[p.island] +
      ' ' +
      (p.level + 1) +
      ' · ' +
      labels[p.difficulty] +
      (version === 1 ? ' · 旧版短关' : '')
    );
  }
  const team = $derived([
    owner,
    ...selected.filter(
      (id) => id !== owner && eligible.includes(id) && children.some((p) => p.id === id),
    ),
  ]);
  const lineup = $derived([profile, ...children.filter((p) => p.id !== owner)]);

  // 个人进度只读当前成员。打开家庭面板时才读取其他人的可玩条件或接力成绩。
  $effect(() => {
    const track = difficulty;
    reading = true;
    void app.dataRev;
    let live = true;
    void Promise.all([
      repo.listScoredActivities(owner, 'islands'),
      repo.getMeta(`activity:${owner}:islands`),
      repo.getMeta(`activity-stash:${owner}`),
    ])
      .then(([rows, draft, stash]) => {
        if (!live) return;
        progress = voyageProgress(rows, owner, track);
        stickers = soloMasks(rows, owner, track);
        drafts = [draft, ...readStashedList(stash, 'islands')].flatMap((run) => {
          if (run?.profileId !== owner || run.id !== 'islands') return [];
          const params = readParams(run.params, run.activityVer);
          return params ? [{ params, runId: run.runId, version: run.activityVer }] : [];
        });
        historyError = false;
      })
      .catch(() => {
        if (live) historyError = true;
      })
      .finally(() => {
        if (live) reading = false;
      });
    return () => {
      live = false;
    };
  });

  /** 只有打开接力或贴纸册时才需要读取其他成员的记录。 */
  async function openPanel(mode: 'album' | 'relay') {
    panel = mode;
    eligible = [];
    selected = [];
    stars = [];
    loading = true;
    note = '';
    modal.showModal();
    const ids = children.map((p) => p.id);
    try {
      if (mode === 'relay') {
        const progress = await Promise.all(ids.map((id) => repo.getProgress(id)));
        eligible = ids.filter((_, i) => isCleared(progress[i]?.['1-1']));
        selected = eligible.filter((id) => id !== owner);
      } else if (ids.length > 1) {
        const sessions = await Promise.all(
          ids.map((id) => repo.listScoredActivities(id, 'islands')),
        );
        stars = [...familyStars(sessions.flat(), ids)];
      }
    } catch {
      note = '家庭记录暂时没读到，请关闭后再试。';
    } finally {
      loading = false;
    }
  }

  /** 选岛重置单关选择，绝不更改当前孩子的主题。 */
  function visit(i: number) {
    visiting = i;
    chosen = undefined;
  }

  /** 同一座岛的两条航线各自读取进度。 */
  function setDifficulty(index: number) {
    if (index === difficulty) return;
    visiting = island;
    chosen = undefined;
    selectedDifficulty = index;
  }

  /** 临时离开大厅时把当前关卡随路由带回，不写家庭存档。 */
  function fit() {
    app.route = { name: 'fitting', from: 'islands', islandFrom: from, island, level, difficulty };
  }

  /** 切换小伙伴后重新读本人的航线和存档。 */
  async function switchTo(id: string) {
    const child = children.find((p) => p.id === id);
    if (busy || !child || id === owner) return;
    busy = true;
    try {
      await app.selectProfile(child, { name: 'islands', from });
    } catch {
      note = '暂时无法切换，请重试。';
    } finally {
      busy = false;
    }
  }
  /** 只有开局才记录难度，传入的岛和关卡始终属于这次练习。 */
  async function launch(relay = false) {
    if (!playable || busy || app.rest || app.profile?.id !== owner || repo !== app.repo) return;
    unlockAudio();
    const params: IslandParams = { island, level, difficulty };
    if (relay) {
      if (team.length < 2 || !eligible.includes(owner)) return;
      params.relay = { id: crypto.randomUUID(), members: [...team], leg: 0 };
    }

    const entry = app.route;
    busy = true;
    try {
      if (
        difficulty !== (profile.islandStyle?.difficulty ?? 0) &&
        !(await app.updateIslandStyle(owner, { difficulty }))
      )
        return;
      if (app.route === entry && app.profile?.id === owner && app.repo === repo)
        app.route = islandRoute(params, from);
    } catch {
      note = '难度没有存好，请再试一次。';
    } finally {
      busy = false;
    }
  }

  /** 弹窗、菜单和按钮保留自己的键盘操作。 */
  function press(e: KeyboardEvent) {
    if (
      busy ||
      app.rest ||
      modal?.open ||
      e.defaultPrevented ||
      e.isComposing ||
      e.repeat ||
      e.altKey ||
      e.metaKey ||
      (e.target instanceof Element && e.target.closest('dialog[data-member-appearance]')) ||
      e.ctrlKey ||
      e.target instanceof HTMLSelectElement
    )
      return;
    if (e.key === 'Escape') app.route = { name: from };
    else if (e.code === 'Space' && !(e.target instanceof HTMLButtonElement)) {
      e.preventDefault();
      void launch();
    }
  }
</script>

<svelte:window onkeydown={press} />
<section class="screen on lobby" aria-label="海岛闯关">
  <JourneyHeader>
    <button class="cap btn small" disabled={busy} onclick={() => (app.route = { name: from })}>
      <Icon name="back" size={18} />{from === 'harbor' ? '码头' : '地图'}
    </button>
    <div class="brand">
      <h1>海岛闯关</h1>
      <small>{labels[difficulty]}航线 · {progress.completed} / 144 关</small>
    </div>
    <div class="is-top">
      <div class="member">
        <MemberMenu
          {profile}
          label={memberLabel(profile, children)}
          disabled={busy}
          onSwitch={switchTo}
        />
      </div>
      <div class="segmented">
        {#each labels as label, i (label)}<button
            disabled={busy}
            aria-pressed={difficulty === i}
            onclick={() => setDifficulty(i)}
          >
            {label}
          </button>{/each}
      </div>
      {#if children.length > 1}
        <button
          class="cap btn small relay"
          disabled={busy || !playable}
          onclick={() => openPanel('relay')}
        >
          <Icon name="users" size={20} />家庭接力
        </button>
      {/if}

      <button class="cap btn small album" disabled={busy} onclick={() => openPanel('album')}>
        <Icon name="book" size={19} />贴纸册 {stickerCount}/36
      </button>
      <button class="cap btn small fitting-link" disabled={busy || reading} onclick={fit}>
        <Icon name="shirt" size={19} />试衣间
      </button>
    </div>
  </JourneyHeader>

  <main class="voyages" inert={busy}>
    <div class="cap chart">
      <div class="scene-box">
        <IslandScene
          {island}
          mascot={islandAppearance(profile.islandStyle).mascot ?? -1}
          current={level}
          {mask}
          {lastOpen}
          best={progress.best.slice(island * 12, island * 12 + 12)}
          stickerMask={stickers[island] ?? 0}
          levelNames={course.levels.map((q) => q[0])}
          onselect={(index) => (chosen = index)}
        />
        <div class="sign">
          <b>{islandNames[island]}</b><span>{course.skill}</span><strong>{completed} / 12</strong>
        </div>
        <div class="sign star-count" title="每关只取最高星级，满星需要全部按对">
          <Icon name="star" size={19} />{progress.totalStars} / 432 星
        </div>
      </div>
      <div class="mission">
        <div>
          <small>
            第 {level + 1} 关 · {question[1].length} 键{(level + 1) % 4 === 0 ? ' · 综合关' : ''}
          </small>
          <h2>{question[0]}</h2>
        </div>
        <div class="sample" aria-label="本关练习">
          {#each question[1].slice(0, 7) as char, i (i)}
            <kbd class:space={char === ' '}>{char === ' ' ? '空格' : char}</kbd>
          {/each}
          …
        </div>
        {#if lastOpen < 0}
          <button class="plain return-course" onclick={() => visit(recent)}>
            <Icon name="lock" size={16} /> 先练{islandNames[recent]}第 {(progress.frontier % 12) +
              1} 关
          </button>
        {:else}
          <div class="target">
            <strong>全关命中 ≥ {passTarget(mission)}%</strong>
            <small>4 段各 ≥ {segmentTarget(mission)}%</small>
          </div>
        {/if}
        <button class="cap btn sun" disabled={!playable} onclick={() => launch()}>
          <Icon name={playable ? 'play' : 'lock'} size={18} />{canPlay
            ? '开始闯关'
            : '通关 1-1 开放'}
        </button>
      </div>
    </div>

    <div class="bar routes">
      <h2>选择小岛</h2>
      {#if historyError}<span role="alert">进度读取失败，请重新进入</span>
      {:else if note && !panel}<span role="status">{note}</span>
      {:else if !canPlay}<span>先在课程地图完成 1-1，就能出发啦</span>
      {:else if resumable[0]}
        {@const draft = resumable[0]}
        <button
          class="plain resume"
          disabled={busy}
          onclick={() => (app.route = islandRoute(draft.params, from, draft.runId))}
        >
          {draftTitle(draft)}
        </button>
        {#if resumable.length > 1}
          <select
            class="plain resume"
            aria-label="其他存档"
            disabled={busy}
            onchange={(e) => {
              const p = resumable[e.currentTarget.selectedIndex];
              if (p && e.currentTarget.selectedIndex > 0)
                app.route = islandRoute(p.params, from, p.runId);
            }}
          >
            <option>其他存档（{resumable.length - 1}）</option>
            {#each resumable.slice(1) as other, i (i)}
              <option>{draftTitle(other)}</option>
            {/each}
          </select>
        {/if}
      {:else}
        <span>
          每 4 关收一张贴纸 · 每关每天首过可得贝壳币，计分玩法共享每日 {REPLAY_DAILY_COINS} 枚上限
        </span>
      {/if}
    </div>
    <div class="route-grid">
      {#each islandNames as name, i (name)}
        {@const total = (masks[i] ?? 0).toString(2).split('1').length - 1}
        {@const locked = i > recent}
        <button
          class="cap harbor"
          class:charted={locked}
          aria-label={name}
          aria-pressed={island === i}
          title={name +
            ' · ' +
            tracks[difficulty]![i]!.skill +
            (locked ? ' · 完成上一座岛开放' : ' · ' + total + ' / 12')}
          onclick={() => visit(i)}
        >
          <span class="stamp">
            <!-- eslint-disable-next-line svelte/no-at-html-tags -- 使用项目内置的小岛插画 -->
            {@html islandIcon(i)}
          </span>
          <span class="details">
            <b>{name}</b>
            {#if locked}
              <small class="preview-lock"><Icon name="lock" size={14} />未解锁</small>
            {:else}
              <small>{total} / 12 关</small>
              <span class="meter"><i style:width={(total / 12) * 100 + '%'}></i></span>
            {/if}
          </span>
          {#if island === i}<span class="check"><Icon name="check" size={13} /></span>{/if}
        </button>
      {/each}
    </div>
  </main>
  <dialog
    bind:this={modal}
    aria-label={panel === 'relay' ? '家庭接力' : '贴纸册'}
    onclose={() => (panel = undefined)}
  >
    <div class="bar">
      <h2>{panel === 'relay' ? '家庭接力' : memberLabel(profile, children) + ' 的贴纸册'}</h2>
      <button class="mix" aria-label="关闭" onclick={() => modal.close()}>
        <Icon name="close" size={20} />
      </button>
    </div>
    {#if panel === 'relay'}
      <p>{islandNames[island]} · 第 {level + 1} 关 · 每人按自己的难度打一棒，一起点亮家庭星。</p>
      <div class="roster">
        {#each lineup as child (child.id)}
          {@const ready = eligible.includes(child.id)}
          {@const gradient = memberNameGradient(child.settings.nicknameColor)}
          <label class:locked={!ready}>
            <input
              type="checkbox"
              disabled={!ready || child.id === owner || busy}
              checked={child.id === owner || selected.includes(child.id)}
              onchange={(e) =>
                (selected = e.currentTarget.checked
                  ? [...selected, child.id]
                  : selected.filter((id) => id !== child.id))}
            />
            <Avatar name={child.avatar} frame={child.settings.avatarFrame} size={38} />
            <span>
              <strong
                class="member-name"
                data-gradient={gradient
                  ? child.settings.animations
                    ? 'moving'
                    : 'still'
                  : undefined}
                style:color={memberNameColor(child.settings.nicknameColor)}
                style:--nickname-gradient={gradient}
                style:--nickname-outline={memberNameOutline(child.settings.nicknameColor)}
              >
                {memberLabel(child, children)}
              </strong><small>
                {loading
                  ? '读取中…'
                  : ready
                    ? labels[child.id === owner ? difficulty : (child.islandStyle?.difficulty ?? 0)]
                    : '需先通关 1-1'}
              </small>
            </span>
            {#if ready && team.includes(child.id)}<b>第 {team.indexOf(child.id) + 1} 棒</b>{/if}
          </label>
        {/each}
      </div>
      <div class="bar">
        <span>{team.length < 2 ? '至少需要两位已通关 1-1 的成员' : '接力和个人贴纸分开记录'}</span>
        <button
          class="cap btn sun small"
          disabled={loading || busy || !playable || !eligible.includes(owner) || team.length < 2}
          onclick={() => launch(true)}
        >
          开始接力
        </button>
      </div>
    {:else if panel === 'album'}
      <p>
        {labels[difficulty]}航线 · {stickerCount} / 36 每过四关收集一张贴纸。旧版贴纸已保留，百键挑战单独计星。{#if children.length > 1}
          家庭星
          {loading ? '…' : stars.length} / 12{/if}
      </p>
      <div class="collection">
        {#each islandNames as name, i (name)}
          <button
            onclick={() => {
              visit(i);
              modal.close();
            }}
          >
            <strong>{name} {stars.includes(i) ? '★' : ''}</strong>
            <span>
              {#each treasures[i]! as sticker, j (sticker[0])}
                <i
                  class:locked={!earned(stickers[i] ?? 0, j)}
                  title={sticker[0] + ' · 第 ' + (4 * j + 1) + '–' + (4 * j + 4) + ' 关'}
                >
                  <!-- eslint-disable-next-line svelte/no-at-html-tags -- 仅渲染内置贴纸 -->
                  {@html treasureSvg(i, j)}
                </i>
              {/each}
            </span>
          </button>
        {/each}
      </div>
    {/if}
    {#if note}<p role="status">{note}</p>{/if}
  </dialog>
</section>

<style>
  dialog {
    margin: auto;
    color: var(--ink);
    background: var(--card);
    border: 3px solid;
    border-radius: 24px;
    box-shadow: 0 7px var(--ink);
    padding: 24px;
    width: min(800px, 85vw);
    max-height: 88vh;
    overflow: auto;
  }
  dialog::backdrop {
    background: #28283c77;
  }
  dialog p {
    margin: 12px 0 18px;
    color: #58556c;
  }
  .roster,
  .collection {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 12px;
    margin-bottom: 15px;
  }
  .roster label {
    gap: 10px;
    background: #fff3cd;
    padding: 10px 14px;
    border-radius: 14px;
    border: 2px solid;
    cursor: pointer;
  }
  .roster label:not(:has(:checked)) {
    background: #faf8f3;
    border-color: #ddd7c9;
  }
  .roster input {
    accent-color: #127865;
    width: 18px;
    height: 18px;
  }
  .roster b {
    margin-left: auto;
  }
  .collection {
    grid-template-columns: repeat(4, 1fr);
  }
  .collection button {
    padding: 10px 4px;
  }
  .collection i {
    width: 50px;
  }
  .locked {
    filter: grayscale(1);
    opacity: 0.48;
  }
  .lobby {
    --gap: clamp(10px, 1.8vh, 22px);
    align-items: center;
    overflow: auto;
    padding: clamp(14px, 2.2vh, 28px) clamp(16px, 2.4vw, 44px);
    gap: var(--gap);
    font-weight: 700;
    font-size: clamp(14px, 1.1vw, 18px);
  }
  .lobby > main {
    width: min(100%, 1460px);
  }
  .is-top,
  .segmented,
  .bar,
  .mix,
  .sign,
  .sample,
  .roster label,
  .collection span {
    display: flex;
    align-items: center;
    gap: 9px;
  }
  .is-top {
    gap: clamp(8px, 1vw, 18px);
    flex-wrap: wrap;
    min-width: 0;
  }
  h1,
  h2 {
    font: normal clamp(23px, 2vw, 34px)/1.2 var(--f-head);
  }
  h2 {
    font-size: clamp(21px, 1.7vw, 29px);
  }
  small {
    display: block;
    color: #55526a;
    font-size: 0.89em;
  }
  .brand {
    margin-right: auto;
  }
  .lobby .btn.small {
    padding: 7px clamp(9px, 0.8vw, 15px);
    font-size: 1em;
    gap: 6px;
    white-space: nowrap;
  }
  .segmented,
  .mix,
  .sign,
  .resume {
    background: var(--card);
    border: 2.5px solid var(--ink);
    border-radius: 15px;
    padding: 4px 9px;
  }
  .segmented button,
  .resume {
    font: inherit;
    color: inherit;
    cursor: pointer;
  }
  .member {
    max-width: clamp(120px, 17vw, 220px);
  }
  .segmented {
    padding: 3px;
    gap: 1px;
  }
  .segmented button {
    padding: 7px 13px;
    border: none;
    border-radius: 10px;
    background: transparent;
  }
  .segmented [aria-pressed='true'] {
    background: var(--ink);
    color: white;
  }
  .relay,
  .resume {
    background: #d0f4ed;
  }
  .album,
  .fitting-link {
    background: #ffe5a1;
  }
  .voyages {
    flex: 1;
    display: grid;
    grid-template-rows: minmax(318px, 1fr) auto clamp(156px, 23vh, 250px);
    gap: var(--gap);
    max-height: 1050px;
  }
  .chart {
    overflow: hidden;
    display: flex;
    flex-direction: column;
  }
  .scene-box {
    position: relative;
    flex: 1;
  }
  .sign {
    position: absolute;
    left: 1.7%;
    top: 5%;
    padding: 8px 14px;
    gap: 14px;
    box-shadow: 0 3px var(--ink);
    pointer-events: none;
  }
  .sign b {
    font: normal 1.28em var(--f-head);
  }
  .sign span {
    color: #5e5970;
  }
  .sign strong {
    color: #096653;
  }
  .star-count {
    left: auto;
    right: 1.7%;
    background: #ffe6a2;
    gap: 6px;
  }
  .star-count :global(svg) {
    fill: #ffb82f;
  }
  .target {
    line-height: 1.5;
    white-space: nowrap;
  }
  .return-course {
    display: flex;
    align-items: center;
    gap: 5px;
    text-decoration: underline;
  }
  .mission {
    display: grid;
    align-items: center;
    grid-template-columns: 1fr 1.7fr 1fr auto;
    gap: 12px;
    padding: clamp(10px, 1.7vh, 19px) 2%;
    border-top: 3px solid var(--ink);
  }
  .mission .btn {
    justify-self: end;
    padding: 10px 18px;
    white-space: nowrap;
    font-size: 1.15em;
  }
  .sample {
    justify-content: center;
    gap: 6px;
  }
  kbd {
    display: grid;
    place-items: center;
    min-width: clamp(31px, 3.1vw, 50px);
    height: clamp(39px, 5.1vh, 56px);
    border: 2px solid var(--ink);
    border-radius: 10px;
    background: #fff8e8;
    font: bold clamp(20px, 1.7vw, 29px) var(--f-type);
    box-shadow:
      0 3px var(--ink),
      inset 0 -4px #eae2cb;
  }
  kbd.space {
    font: inherit;
    padding-inline: 5px;
  }
  kbd:first-child {
    background: #ffce5a;
    box-shadow:
      0 3px var(--ink),
      inset 0 -4px #eca538;
  }
  .bar {
    justify-content: space-between;
  }
  .routes {
    padding-top: 6px;
  }
  .routes h2 {
    margin-right: auto;
  }
  .routes span {
    color: #5d5870;
  }
  .route-grid {
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    grid-template-rows: repeat(2, minmax(0, 1fr));
    gap: clamp(10px, 1.5vh, 16px) clamp(8px, 1vw, 18px);
  }
  .harbor {
    position: relative;
    display: flex;
    gap: 5%;
    align-items: center;
    padding: 5px 7%;
    font-size: clamp(14px, 1.15vw, 19px);
    box-shadow: 0 4px var(--ink);
  }
  .harbor[aria-pressed='true'] {
    background: #ffe6a2;
  }
  .charted:not([aria-pressed='true']) {
    background: #f8f4eb;
    border-color: #716a70;
    box-shadow: 0 4px #716a70;
  }
  .charted:not([aria-pressed='true']) .stamp {
    filter: saturate(0.57);
  }
  .preview-lock {
    display: flex;
    align-items: center;
    gap: 3px;
  }
  .harbor:hover,
  .collection button:hover {
    border-color: #14755e;
  }
  .stamp {
    width: 43%;
    height: 100%;
    display: grid;
    place-items: center;
  }
  .stamp :global(svg) {
    width: 100%;
    height: 100%;
    max-height: 84px;
  }
  .details {
    flex: 1;
    text-align: left;
    line-height: 1.3;
    white-space: nowrap;
  }
  .details small {
    font-size: 0.8em;
    margin-block: 2px;
  }
  .meter {
    display: block;
    width: 100%;
    height: 6px;
    background: #dedacc;
    border-radius: 5px;
    overflow: hidden;
  }
  .meter i {
    display: block;
    height: 100%;
    background: #0a8066;
  }
  .check {
    display: grid;
    place-items: center;
    position: absolute;
    right: -5px;
    top: -6px;
    background: #15795f;
    color: white;
    border: 2px solid var(--ink);
    border-radius: 50%;
    width: 23px;
    height: 23px;
  }
  .collection button {
    border: 2px solid #ddd7c9;
    border-radius: 14px;
    background: #fffcf4;
  }
  .collection span {
    justify-content: center;
    gap: 0;
  }
  .collection i :global(svg) {
    display: block;
    width: 100%;
  }
  .mix {
    padding: 7px;
  }
  @media (max-width: 1160px) {
    .segmented button {
      padding: 7px 9px;
    }
    .mission .btn {
      font-size: 16px;
      padding: 9px 14px;
    }
    .harbor {
      padding: 4px 7px;
    }
  }
  /* 分屏时保留返回和标题，切换成员、难度和收藏操作在下一行。 */
  @media (max-width: 979px) {
    .lobby {
      padding: 12px 14px;
      --gap: 14px;
    }
    .is-top {
      flex-basis: 100%;
    }
    .member {
      margin-right: auto;
      max-width: clamp(126px, 22vw, 180px);
    }
    .voyages {
      grid-template-rows: minmax(310px, 1fr) auto auto;
      min-height: min-content;
    }
    .mission {
      grid-template-columns: minmax(0, 1fr) auto auto;
      gap: 8px 14px;
      padding-block: 10px;
    }
    .sample {
      grid-column: 1 / -1;
      grid-row: 1;
    }
    .sample kbd {
      height: 30px;
      min-width: 29px;
    }
    .sign {
      gap: 7px;
      padding: 4px 9px;
    }
    .route-grid {
      grid-template-columns: repeat(4, minmax(0, 1fr));
      grid-template-rows: repeat(3, minmax(62px, 8dvh));
    }
    .stamp {
      max-width: 60px;
    }
    .routes {
      flex-wrap: wrap;
    }
    .routes h2 {
      flex: none;
    }
    .resume {
      max-width: 100%;
    }
    .collection {
      grid-template-columns: repeat(auto-fit, minmax(168px, 1fr));
    }
  }
  @media (max-width: 640px) {
    .mission {
      grid-template-columns: minmax(0, 1fr) auto;
    }
    .mission .btn {
      grid-column: 1 / -1;
      justify-self: stretch;
      justify-content: center;
    }
    .voyages {
      grid-template-rows: minmax(352px, 1fr) auto auto;
    }
    .route-grid {
      grid-template-columns: repeat(auto-fit, minmax(142px, 1fr));
      grid-template-rows: none;
      grid-auto-rows: 62px;
    }
    .sign span {
      display: none;
    }
    .roster {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
