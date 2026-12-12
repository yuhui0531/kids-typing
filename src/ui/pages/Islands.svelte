<!-- 当前家庭的海岛试装间。只保存主动应用的搭配，预览不写学习记录。by AI.Coding -->
<script lang="ts">
  import { app, isMac } from '../state.svelte';
  import { islandAppearance } from '../island-appearance';
  import { beep, previewSwitch, unlockAudio } from '../../audio/sound';
  import { fingerIdFor, fingerName, keyFor, type Platform } from '../../engine/fingers';
  import { rows } from '../../engine/layout';
  import { isCleared } from '../../engine/progress';
  import { readStashedList } from '../../engine/stash';
  import type { IslandStyle } from '../../engine/island-style';
  import { islandNames, tracks } from '../../activities/islands/content';
  import { readParams, type IslandParams } from '../../activities/islands/logic';
  import {
    earned,
    familyStars,
    islandRoute,
    memberLabel,
    nextStop,
    soloMasks,
    type IslandRoute,
  } from '../../activities/islands/history';
  import { islandIcon, keyIcon, mascotIcon } from '../art/island-icons';
  import { treasureSvg, treasures } from '../art/island-stickers';
  import Avatar from '../components/Avatar.svelte';
  import Icon from '../components/Icon.svelte';
  import IslandScene from '../components/IslandScene.svelte';
  import Keyboard, { targetTones } from '../components/Keyboard.svelte';

  let { route }: { route: IslandRoute } = $props();
  const repo = app.repo!;
  const owner = app.profile!.id;
  const profile = $derived(app.profiles.find((p) => p.id === owner) ?? app.profile!);
  const children = $derived(
    [...app.profiles].sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id)),
  );
  const from = $derived(route.from ?? 'map');
  const canPlay = $derived(isCleared(app.progress['1-1']));
  const keys = [
    '风帆白',
    '冰晶蓝',
    '榉木圆键',
    '星轨靛',
    '樱花瓷',
    '恐龙蛋',
    '奶油糖',
    '月球银',
    '深海墨',
    '月光紫',
    '竞速橙',
    '炫光钛',
  ];
  const mascots = [
    '小船长',
    '雪地向导',
    '果园小八',
    '观星师',
    '花信使',
    '小角龙',
    '甜点师',
    '宇航员',
    '听歌客',
    '蝶语师',
    '领航员',
    '机械师',
  ];
  const modes = ['套装', '键盘', '小岛', '小八'];
  const tones = ['蜂蜜黄', '蜜桃粉', '薄荷青', '葡萄紫'];
  const sounds = ['原音', '奶油轴', '青轴', '红轴'];
  const labels = ['轻松', '进阶'];
  const options = [islandNames, keys, islandNames, mascots];
  // 预览只记本页主动改过的部位。应用后继续跟随家庭同步和其他标签页的新搭配。
  let preview = $state.raw<IslandStyle>();
  let visiting = $derived(route.island);
  const style = $derived<IslandStyle>({
    ...islandAppearance(profile.islandStyle),
    ...(visiting === undefined ? {} : { island: visiting }),
    ...preview,
  });
  const island = $derived(style.island ?? 0);
  const difficulty = $derived(style.difficulty ?? 0);
  const course = $derived(tracks[difficulty]![island]!);
  let tab = $state(0);
  const choice = $derived(
    [
      style.keyboard === island && style.mascot === island ? island : -1,
      style.keyboard,
      island,
      style.mascot,
    ][tab],
  );
  let masks = $state.raw<number[]>([]);
  const mask = $derived(masks[island] ?? 0);
  const completed = $derived((mask.toString(2).match(/1/g) ?? []).length);
  const stickerCount = $derived(
    masks.reduce((n, m) => n + [0, 1, 2].filter((i) => earned(m, i)).length, 0),
  );
  let chosen = $state<number>();
  const level = $derived(chosen ?? nextStop(mask));
  const question = $derived(course.levels[level]!);
  let platform = $state<Platform>(isMac ? 'mac' : 'win');
  let flash = $state<{ code: string; ok: boolean; n: number }>();
  const target = $derived(flash?.code ?? keyFor(question[1][0]!)?.code ?? 'KeyF');
  const finger = $derived(fingerIdFor(target));
  const keyLabel = $derived(
    rows(platform)
      .flat()
      .find((k) => k.code === target)?.label,
  );
  let busy = $state(false);
  let note = $state('');
  let modal: HTMLDialogElement;
  let panel = $state<'album' | 'relay'>();
  let eligible = $state.raw<string[]>([]);
  let selected = $state<string[]>([]);
  let stars = $state.raw<number[]>([]);
  let loading = $state(false);
  let historyError = $state(false);
  let drafts = $state.raw<IslandParams[]>([]);
  const resumable = $derived(
    drafts.filter(
      (p) =>
        !p.relay ||
        (p.relay.members[p.relay.leg] === owner &&
          p.relay.members.every((id) => children.some((child) => child.id === id))),
    ),
  );
  function draftTitle(p: IslandParams) {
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
      labels[p.difficulty]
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
    void app.dataRev;
    let live = true;
    void Promise.all([
      repo.listScoredActivities(owner, 'islands'),
      repo.getMeta(`activity:${owner}:islands`),
      repo.getMeta(`activity-stash:${owner}`),
    ])
      .then(([rows, draft, stash]) => {
        if (!live) return;
        masks = soloMasks(rows, owner, track);
        drafts = [draft, ...readStashedList(stash, 'islands')].flatMap((run) => {
          if (run?.profileId !== owner || run.id !== 'islands') return [];
          const params = readParams(run.params);
          return params ? [params] : [];
        });
        historyError = false;
      })
      .catch(() => {
        if (live) historyError = true;
      });
    return () => {
      live = false;
    };
  });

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
  function change(patch: IslandStyle) {
    if (busy) return;
    if (patch.island !== undefined || patch.difficulty !== undefined) chosen = undefined;
    preview = { ...preview, ...patch };
    flash = undefined;
    note = '';
  }
  function pick(i: number) {
    change(
      [{ keyboard: i, mascot: i, island: i }, { keyboard: i }, { island: i }, { mascot: i }][tab]!,
    );
  }
  function shuffle() {
    const random = () => Math.floor(Math.random() * islandNames.length);
    change({
      keyboard: random(),
      island: random(),
      mascot: random(),
      tone: Math.floor(Math.random() * tones.length),
    });
  }
  function chooseLevel(i: number) {
    chosen = i;
    flash = undefined;
  }
  function press(e: KeyboardEvent) {
    if (
      app.rest ||
      busy ||
      modal.open ||
      e.isComposing ||
      e.repeat ||
      e.altKey ||
      e.metaKey ||
      e.ctrlKey
    )
      return;
    if (e.key === 'Escape') {
      app.route = { name: from };
      return;
    }
    if (
      e.target instanceof HTMLSelectElement ||
      e.code === 'Tab' ||
      e.code === 'Enter' ||
      (e.code === 'Space' && e.target instanceof HTMLButtonElement)
    )
      return;
    if (!fingerIdFor(e.code)) return;
    e.preventDefault();
    if (profile.settings.sound && !style.sound) beep('ok');
    flash = { code: e.code, ok: true, n: (flash?.n ?? 0) + 1 };
  }
  async function save(reset = false) {
    if (busy) return false;
    busy = true;
    note = '';
    try {
      const next: IslandStyle = reset ? (difficulty ? { difficulty } : {}) : style;
      const ok = await app.updateIslandStyle(owner, next);
      if (!ok) return false;
      preview = undefined;
      visiting = undefined;
      if (reset) {
        flash = undefined;
        chosen = undefined;
      }
      note = reset ? '已恢复原装，保留练习进度' : '已应用到 ' + memberLabel(profile, children);
      return true;
    } catch {
      note = '搭配没有存好，请再试一次。';
      return false;
    } finally {
      busy = false;
    }
  }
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
  async function launch(relay = false) {
    if (!canPlay || busy || app.rest || app.profile?.id !== owner || repo !== app.repo) return;
    unlockAudio();
    const params: IslandParams = { island, level, difficulty };
    if (relay) {
      if (team.length < 2 || !eligible.includes(owner)) return;
      params.relay = { id: crypto.randomUUID(), members: [...team], leg: 0 };
    }
    const entry = app.route;
    if ((preview || !profile.islandStyle) && !(await save())) return;
    if (app.route === entry && app.profile?.id === owner && app.repo === repo)
      app.route = islandRoute(params, from);
  }
</script>

<svelte:window onkeydown={press} />
<section class="screen on fitting" aria-label="海岛试装间">
  <header class="is-top">
    <button class="cap btn small" disabled={busy} onclick={() => (app.route = { name: from })}>
      <Icon name="back" size={18} />{{ map: '地图', wardrobe: '衣橱', harbor: '码头' }[from]}
    </button>
    <div class="brand">
      <h1>海岛试装间</h1>
      <small>12 座小岛 · {labels[difficulty]}航线</small>
    </div>
    <div class="member">
      <Avatar name={profile.avatar} size={34} />
      {#if children.length > 1}
        <select
          aria-label="切换孩子"
          value={owner}
          disabled={busy}
          onchange={(e) => void switchTo(e.currentTarget.value)}
        >
          {#each children as child (child.id)}<option value={child.id}>
              {memberLabel(child, children)}
            </option>{/each}
        </select>
      {:else}<strong>{memberLabel(profile, children)}</strong>{/if}
    </div>
    <div class="segmented">
      {#each labels as label, i (label)}<button
          aria-pressed={difficulty === i}
          onclick={() => change({ difficulty: i })}
        >
          {label}
        </button>{/each}
    </div>
    {#if children.length > 1}
      <button class="cap btn small relay" disabled={busy} onclick={() => openPanel('relay')}>
        <Icon name="users" size={20} />家庭接力
      </button>
    {/if}
    <button
      class="cap btn small sound"
      title={profile.settings.sound ? '切换轴音' : '本档案已关闭声音'}
      disabled={!profile.settings.sound || busy}
      onclick={() => {
        const sound = ((style.sound ?? 0) + 1) % sounds.length;
        change({ sound });
        previewSwitch(sound);
      }}
    >
      <Icon name={profile.settings.sound ? 'volume' : 'volumeOff'} size={18} />{profile.settings
        .sound
        ? sounds[style.sound ?? 0]
        : '静音'}
    </button>
    <button class="cap btn small album" disabled={busy} onclick={() => openPanel('album')}>
      <Icon name="book" size={20} />贴纸册 {stickerCount}/36
    </button>
  </header>

  <main class="workspace" inert={busy}>
    <div class="cap playground">
      <div class="scene-box">
        <IslandScene
          {island}
          mascot={style.mascot ?? -1}
          current={level}
          {mask}
          levelNames={course.levels.map((q) => q[0])}
          onselect={chooseLevel}
          preview
        />
        <div class="sign">
          <b>{islandNames[island]}</b><span>{course.skill}</span><strong>{completed} / 12</strong>
        </div>
      </div>
      <div class="mission">
        <div>
          <small>第 {level + 1} 关 · {question[1].length} 键</small>
          <h2>{question[0]}</h2>
        </div>
        <div class="sample" title={question[1]}>
          {#each question[1].slice(0, 11) as char, i (i)}
            <b
              class:space={char === ' '}
              style:background={i === 0 ? targetTones[style.tone ?? 0] : undefined}
            >
              {char === ' ' ? '空格' : char}
            </b>
          {/each}
          {#if question[1].length > 11}…{/if}
        </div>
        <button
          class="cap btn sun small"
          title={canPlay ? '应用当前搭配，进入练习' : '先在地图上通关 1-1'}
          disabled={!canPlay || historyError}
          onclick={() => launch()}
        >
          {canPlay ? '开始闯关' : '通关 1-1 开放'}<Icon
            name={canPlay ? 'play' : 'lock'}
            size={15}
          />
        </button>
      </div>
      <div class="keys">
        <Keyboard {target} {platform} {flash} stylePreview={style} />
      </div>
      <div class="base">
        <div class="finger">
          <b style:background={targetTones[style.tone ?? 0]}>{keyLabel}</b>{finger
            ? fingerName(finger)
            : ''}
        </div>
        <div class="guide-colors">
          {#each ['小指', '无名指', '中指', '食指', '拇指'] as name, i (name)}
            <span>
              <i
                style:background={'var(--' + ['pinky', 'ring', 'middle', 'index', 'thumb'][i] + ')'}
              ></i>{name}
            </span>
          {/each}
        </div>
        <div class="segmented">
          <button aria-pressed={platform === 'win'} onclick={() => (platform = 'win')}>
            Windows
          </button>
          <button aria-pressed={platform === 'mac'} onclick={() => (platform = 'mac')}>
            macOS
          </button>
        </div>
      </div>
    </div>
    <aside class="cap closet">
      <div class="bar">
        <h2>换装小屋</h2>
        <button class="mix" onclick={shuffle}><Icon name="sparkles" size={18} />随机搭配</button>
      </div>
      <div class="segmented">
        {#each modes as mode, i (mode)}<button aria-pressed={tab === i} onclick={() => (tab = i)}>
            {mode}
          </button>{/each}
      </div>
      <div class="wardrobe-grid">
        {#each options[tab]! as item, i (i)}
          <button
            class="outfit"
            aria-label={item}
            aria-pressed={choice === i}
            onclick={() => pick(i)}
          >
            <!-- eslint-disable-next-line svelte/no-at-html-tags -- 仅按本地编号选择内置图案 -->
            {@html (tab === 1 ? keyIcon : tab === 3 ? mascotIcon : islandIcon)(i)}
            <b>{item}</b>
            {#if choice === i}<span><Icon name="check" size={14} /></span>{/if}
          </button>
        {/each}
      </div>
      <div class="bar paints">
        <div class="swatches">
          {#each targetTones as color, i (color)}
            <button
              style:background={color}
              title={'目标键 · ' + tones[i]}
              aria-label={'目标键 · ' + tones[i]}
              aria-pressed={(style.tone ?? 0) === i}
              onclick={() => {
                change({ tone: i });
                flash = undefined;
              }}
            >
              {#if (style.tone ?? 0) === i}<Icon name="check" size={15} />{/if}
            </button>
          {/each}
        </div>
        <button class="cap btn sun small" onclick={() => save()}>应用搭配</button>
      </div>
    </aside>
  </main>
  <footer>
    <span>
      当前搭配 {style.keyboard === undefined ? '原装键盘' : keys[style.keyboard]} / {islandNames[
        island
      ]} / {style.mascot === undefined ? '经典小八' : mascots[style.mascot]}
    </span>
    <button class="plain" disabled={busy} onclick={() => save(true)}>恢复原装</button>
    {#if resumable[0] && canPlay}
      {@const draft = resumable[0]}
      <button
        class="plain resume"
        disabled={busy}
        onclick={() => (app.route = islandRoute(draft, from))}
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
            if (p && e.currentTarget.selectedIndex > 0) app.route = islandRoute(p, from);
          }}
        >
          <option>其他存档（{resumable.length - 1}）</option>
          {#each resumable.slice(1) as other, i (i)}
            <option>{draftTitle(other)}</option>
          {/each}
        </select>
      {/if}
    {/if}
    <span class="message" role="status">
      {historyError
        ? '进度读取失败，请重新进入'
        : note ||
          (Object.values(profile.settings.wear ?? {}).some(Boolean)
            ? '正式练习优先显示衣橱中已穿戴的装扮'
            : '按实体键看指法 · 闯关时自动应用搭配')}
    </span>
  </footer>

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
            <Avatar name={child.avatar} size={38} />
            <span>
              <strong>{memberLabel(child, children)}</strong><small>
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
          disabled={loading || busy || !canPlay || !eligible.includes(owner) || team.length < 2}
          onclick={() => launch(true)}
        >
          开始接力
        </button>
      </div>
    {:else if panel === 'album'}
      <p>
        {labels[difficulty]}航线 · {stickerCount} / 36 每组四关全部完成就能收集贴纸。{#if children.length > 1}
          家庭星
          {loading ? '…' : stars.length} / 12{/if}
      </p>
      <div class="collection">
        {#each islandNames as name, i (name)}
          <button
            onclick={() => {
              change({ island: i });
              modal.close();
            }}
          >
            <strong>{name} {stars.includes(i) ? '★' : ''}</strong>
            <span>
              {#each treasures[i]! as sticker, j (sticker[0])}
                <i
                  class:locked={!earned(masks[i] ?? 0, j)}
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
  .fitting {
    --edge: clamp(12px, 1.35vw, 22px);
    --outline: 2px solid var(--ink);
    padding: clamp(12px, 2vh, 24px) clamp(18px, 2.4vw, 42px);
    gap: clamp(13px, 2vh, 22px);
    overflow: auto;
    align-items: center;
    color: var(--ink);
    font-size: clamp(13px, 1.08vw, 17px);
    font-weight: 700;
  }
  .fitting > :is(header, main, footer) {
    width: clamp(960px, 100%, 1460px);
  }
  .is-top,
  .member,
  .segmented,
  .bar,
  .mix,
  .sign,
  .mission,
  .base,
  .guide-colors,
  .guide-colors span,
  .finger,
  .sample,
  .swatches,
  footer,
  .roster label,
  .collection span {
    display: flex;
    align-items: center;
  }
  .is-top {
    gap: clamp(8px, 1vw, 16px);
    white-space: nowrap;
    flex: none;
  }
  .brand {
    margin-right: auto;
  }
  h1 {
    font: 400 clamp(25px, 2.25vw, 34px)/1.2 var(--f-head);
  }
  h2 {
    font-size: 1.32em;
    line-height: 1.4;
  }
  small {
    color: var(--ink-soft);
    display: block;
    font-size: 0.93em;
  }
  .fitting .btn.small,
  .member,
  .segmented,
  .mix {
    border: var(--outline);
    border-radius: 13px;
    font-size: 1em;
    line-height: 1.3;
  }
  .fitting .btn.small {
    gap: 6px;
    min-height: 42px;
    padding: 6px clamp(9px, 1vw, 16px);
  }
  .fitting :is(button, select):disabled {
    opacity: 0.7;
    cursor: default;
  }
  .member,
  .segmented {
    background: var(--card);
    gap: 3px;
    padding: 3px;
  }
  .member {
    padding-inline: 8px;
    max-width: clamp(130px, 15vw, 205px);
  }
  .member strong {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .member select {
    font: inherit;
    color: inherit;
    background: transparent;
    border: 0;
    cursor: pointer;
    min-width: 65px;
    max-width: calc(100% - 34px);
  }
  .segmented button {
    border: 0;
    border-radius: 9px;
    background: transparent;
    color: #514e65;
    font-weight: 700;
    flex: 1;
    padding: 0.55em 0.85em;
    white-space: nowrap;
  }
  .segmented button[aria-pressed='true'] {
    background: var(--ink);
    color: white;
  }
  .album {
    background: #ffedb7;
  }
  .relay,
  .mix {
    background: #dcf7ee;
  }
  .workspace {
    flex: 1;
    max-height: 925px;
    min-height: 570px;
    display: grid;
    grid-template-columns: minmax(0, 1fr) 26.5%;
    gap: var(--edge);
  }
  .playground,
  .closet {
    border-radius: clamp(20px, 1.9vw, 28px);
    min-height: 0;
    overflow: hidden;
    display: flex;
    flex-direction: column;
  }
  .playground {
    padding: 0 var(--edge);
  }
  .scene-box {
    flex: 1;
    min-height: 0;
    position: relative;
    margin: 0 calc(-1 * var(--edge));
    border-bottom: var(--outline);
  }
  .sign {
    position: absolute;
    top: 5%;
    left: 2%;
    font-size: 1em;
    border: var(--outline);
    border-radius: 99px;
    background: #fffcf1;
    gap: 0.8em;
    padding: 0.55em 1em;
    box-shadow: 0 3px var(--ink);
    pointer-events: none;
  }
  .sign span {
    border-left: 1px solid #bcb2a3;
    color: #544f66;
    padding-left: 0.8em;
  }
  .sign strong {
    color: #007259;
  }
  .mission,
  .base,
  .bar {
    justify-content: space-between;
    gap: 8px;
  }
  .mission {
    padding: clamp(9px, 1.5vh, 17px) 0;
    white-space: nowrap;
  }
  .sample {
    min-width: 0;
    gap: clamp(3px, 0.42vw, 7px);
    font: 700 1.5em var(--f-type);
  }
  .sample b,
  .finger b {
    min-width: 0;
    display: grid;
    place-items: center;
    width: clamp(27px, 2.9vw, 44px);
    height: clamp(29px, 3.9vh, 45px);
    border: 2px solid #e2dece;
    box-shadow: 0 2px #d9d6ca;
    border-radius: 8px;
    color: #514e65;
    background: #f9f7ef;
    line-height: 1;
  }
  .sample b:first-child,
  .finger b {
    color: var(--ink);
    border-color: var(--ink);
    box-shadow: 0 2px var(--ink);
  }
  .sample b.space {
    font: 700 0.6em var(--f-body);
  }
  .keys {
    --kp: clamp(11px, 1.5vh, 17px);
    margin-bottom: 7px;
  }
  .keys :global(.kb) {
    padding: var(--kp);
    width: 100%;
    gap: clamp(7px, 1vh, 11px);
  }
  .keys :global(.row) {
    gap: clamp(4px, 0.55vw, 9px);
  }
  .keys :global(.k) {
    height: clamp(35px, 5.03vh, 58px);
    font-size: clamp(16px, 1.6vw, 24px);
  }
  .keys :global(.k.mod) {
    font-size: clamp(12px, 1vw, 15px);
  }
  .base {
    padding: clamp(9px, 1.65vh, 19px) 0;
    font-size: 0.95em;
  }
  .base .segmented {
    font-size: 0.92em;
    border: 1px solid #dcd7cb;
    padding: 2px;
    background: #f5f3eb;
    border-radius: 9px;
  }
  .base .segmented button {
    padding: 5px 8px;
    border-radius: 7px;
  }
  .finger {
    gap: 8px;
  }
  .finger b {
    width: auto;
    min-width: 31px;
    height: 26px;
    padding: 1px 6px;
  }
  .guide-colors {
    gap: clamp(8px, 1vw, 16px);
  }
  .guide-colors span {
    gap: 4px;
  }
  .guide-colors i {
    height: 0.95em;
    width: 0.95em;
    border: 1.5px solid var(--ink);
    border-radius: 50%;
  }
  .closet {
    gap: clamp(9px, 1.65vh, 20px);
    padding: var(--edge);
  }
  .closet .segmented {
    background: #f7f4ec;
  }
  .closet .segmented button {
    padding-inline: 2px;
  }
  .mix {
    display: inline-flex;
    gap: 5px;
    padding: 6px 9px;
    font-size: 0.95em;
    box-shadow: 0 2px var(--ink);
    border-radius: 10px;
  }
  .wardrobe-grid {
    display: grid;
    flex: 1;
    min-height: 0;
    grid-template-columns: repeat(3, 1fr);
    grid-template-rows: repeat(4, 1fr);
    gap: clamp(6px, 0.75vw, 13px);
  }
  .outfit,
  .collection button {
    border: 2px solid #e3ded5;
    border-radius: 15px;
    background: #fffefa;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 4px;
    min-height: 0;
    min-width: 0;
    position: relative;
    gap: 4px;
  }
  .outfit {
    font-size: 0.96em;
  }
  .outfit :global(svg) {
    width: 100%;
    height: auto;
    max-height: 68%;
    pointer-events: none;
  }
  .outfit span {
    display: grid;
    place-items: center;
    position: absolute;
    right: 1px;
    top: 1px;
    width: 21px;
    height: 21px;
    border-radius: 50%;
    border: 1.5px solid var(--ink);
    background: #ffcf52;
  }
  .outfit[aria-pressed='true'] {
    border-color: var(--ink);
    background: #fff0c8;
    box-shadow: 0 3px var(--ink);
  }
  .outfit:hover,
  .collection button:hover {
    border-color: var(--ink);
  }
  .paints {
    border-top: 2px dashed #e1dcd0;
    padding-top: clamp(9px, 1.55vh, 18px);
  }
  .swatches {
    gap: clamp(5px, 0.6vw, 11px);
  }
  .swatches button {
    width: clamp(20px, 1.8vw, 27px);
    aspect-ratio: 1;
    border-radius: 100%;
    padding: 0;
    display: grid;
    place-items: center;
    border: 1.5px solid var(--ink);
  }
  .swatches button[aria-pressed='true'] {
    outline: 2px solid var(--ink);
    outline-offset: 2px;
  }
  footer {
    font-size: 0.95em;
    color: #58556c;
    gap: 1em;
    flex-wrap: wrap;
  }
  .message {
    margin-left: auto;
  }
  .plain {
    border: none;
    background: transparent;
    text-decoration: underline;
    font-weight: 700;
  }
  .plain.resume {
    color: #096d5c;
  }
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
  @media (max-height: 760px) {
    .fitting {
      padding-block: 10px;
      gap: 12px;
    }
    .keys :global(.k) {
      height: clamp(34px, 4.95vh, 38px);
    }
    .fitting .btn.small {
      min-height: 37px;
    }
    .closet {
      padding: 13px;
      gap: 10px;
    }
    .mission,
    .base {
      padding: 9px 0;
    }
  }
</style>
