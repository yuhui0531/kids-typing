<!-- 家庭档案的全局试衣间。只在应用时写入当前孩子的搭配。by AI.Coding -->
<script lang="ts">
  import { app, isMac, type FittingRoute } from '../state.svelte';
  import { islandAppearance } from '../island-appearance';
  import { beep, previewSwitch, unlockAudio } from '../../audio/sound';
  import { fingerFor, fingerIdFor, fingerName } from '../../engine/fingers';
  import { rows } from '../../engine/layout';
  import type { IslandStyle } from '../../engine/island-style';
  import { islandNames } from '../../activities/islands/content';
  import { memberLabel } from '../../activities/islands/history';
  import { islandIcon, keyIcon, mascotIcon, islandPalette } from '../art/island-icons';
  import { landmarks, palm, skyline } from '../art/island-art';
  import Avatar from '../components/Avatar.svelte';
  import Icon from '../components/Icon.svelte';
  import Mascot from '../components/Mascot.svelte';
  import Keyboard, { targetTones } from '../components/Keyboard.svelte';
  import Hands, { HAND_OPACITY } from '../components/Hands.svelte';

  let { route }: { route: FittingRoute } = $props();
  const owner = app.profile!.id;
  const repo = app.repo;
  const profile = $derived(app.profiles.find((p) => p.id === owner) ?? app.profile!);
  const children = $derived(
    [...app.profiles].sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id)),
  );
  const member = $derived(memberLabel(profile, children));
  const wear = $derived(profile.settings.wear);
  const covered = $derived(
    [
      wear?.keycap && '键帽',
      wear?.color && '体色',
      (wear?.head || wear?.face) && '头饰',
      wear?.neck && '领饰',
    ]
      .filter(Boolean)
      .join('、'),
  );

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
  const options = [islandNames, keys, islandNames, mascots];
  const sunset = $props.id();
  const platform = isMac ? 'mac' : 'win';
  const layout = rows(platform).flat();

  // 只暂存改过的部位。闯关来源中的岛和难度只用于返回，不带进搭配。
  type Outfit = Omit<IslandStyle, 'difficulty'>;
  let preview = $state.raw<Outfit>();
  let restore = $state(false);
  let tab = $state(0);
  let busy = $state(false);
  let note = $state('');
  let cheer = $state(0);
  let handGuide: ReturnType<typeof Hands> | undefined;
  let flash = $state<{ code: string; ok: boolean; n: number }>();
  const style = $derived<Outfit>({
    ...(restore ? {} : islandAppearance(profile.islandStyle)),
    ...preview,
  });
  const island = $derived(style.island ?? 0);
  const palette = $derived(islandPalette(island));
  const islandLabel = $derived(style.island === undefined ? '原装小岛' : islandNames[island]);
  const plants = $derived(
    [1, 3, 8].includes(island)
      ? landmarks[1]
      : island === 4 || island === 9
        ? landmarks[4]
        : island === 2
          ? landmarks[2]
          : palm,
  );
  const choice = $derived(
    [
      style.keyboard === island && style.mascot === island ? style.island : -1,
      style.keyboard,
      style.island,
      style.mascot,
    ][tab],
  );
  const target = $derived(flash?.code ?? 'KeyF');
  const finger = $derived(fingerIdFor(target));
  const keyLabel = $derived(
    target === 'Space' ? '空格' : layout.find((k) => k.code === target)?.label,
  );
  const summary = $derived(
    [
      style.keyboard === undefined ? '原装键盘' : keys[style.keyboard],
      islandLabel,
      style.mascot === undefined ? '经典小八' : mascots[style.mascot],
    ].join('  /  '),
  );

  function back() {
    if (busy) return;
    if (route.from === 'islands') {
      const { island, level, difficulty } = route;
      app.route = { name: 'islands', from: route.islandFrom ?? 'map', island, level, difficulty };
    } else app.route = { name: route.from };
  }

  async function switchTo(select: HTMLSelectElement) {
    const child = children.find((p) => p.id === select.value);
    if (busy || !child || child.id === owner || repo !== app.repo) return;
    select.value = owner;
    busy = true;
    handGuide?.releaseAll();
    try {
      await app.selectProfile(child, { name: 'fitting', from: 'map' });
    } catch {
      note = '暂时无法切换，请重试。';
    } finally {
      busy = false;
    }
  }

  function change(patch: Outfit) {
    if (busy) return;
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

  function reset() {
    restore = true;
    preview = undefined;
    flash = undefined;
    note = '正在试穿原装，点击应用后生效。';
  }

  function nextSound() {
    const sound = ((style.sound ?? 0) + 1) % sounds.length;
    change({ sound });
    previewSwitch(sound);
  }

  async function save() {
    if (busy || app.profile?.id !== owner || repo !== app.repo) return;
    busy = true;
    note = '';
    try {
      // 家庭同步可能在试穿过程中更新档案。交给档案事务合并最新值。
      if (!(await app.updateIslandStyle(owner, preview ?? {}, restore))) {
        note = '档案已切换，请重新进入试衣间。';
        return;
      }
      restore = false;
      preview = undefined;
      note = `已为${member}应用搭配`;
      cheer++;
    } catch {
      note = '搭配没有存好，请再试一次。';
    } finally {
      busy = false;
    }
  }

  // 与主线共用实体键的按压、松开和手影。这里不创建练习或成绩。
  function press(e: KeyboardEvent) {
    if (
      app.rest ||
      busy ||
      e.defaultPrevented ||
      e.isComposing ||
      e.repeat ||
      e.altKey ||
      e.metaKey ||
      e.ctrlKey ||
      e.target instanceof HTMLSelectElement
    )
      return;
    if (e.key === 'Escape') {
      back();
      return;
    }
    if (
      e.code === 'Tab' ||
      e.code === 'Enter' ||
      (e.code === 'Space' && e.target instanceof HTMLButtonElement)
    )
      return;
    if (!fingerIdFor(e.code)) return;
    e.preventDefault();
    if (profile.settings.sound) {
      unlockAudio();
      if (!style.sound) beep('ok');
    }
    flash = { code: e.code, ok: true, n: (flash?.n ?? 0) + 1 };
    if (profile.settings.animations !== false) handGuide?.press(e.code);
  }
</script>

<svelte:window
  onkeydown={press}
  onkeyup={(e) => handGuide?.release(e.code)}
  onblur={() => handGuide?.releaseAll()}
/>

<section class="screen on fitting" aria-label="试衣间">
  <header>
    <button class="cap btn" disabled={busy} onclick={back}>
      <Icon name="back" size={18} />{{ map: '地图', wardrobe: '衣橱', islands: '海岛闯关' }[
        route.from
      ]}
    </button>
    <h1>试衣间</h1>
    <div class="member">
      <Avatar name={profile.avatar} size={34} />
      {#if children.length > 1}
        <select
          aria-label="切换孩子"
          title="切换孩子"
          value={owner}
          disabled={busy}
          onchange={(e) => void switchTo(e.currentTarget)}
        >
          {#each children as child (child.id)}
            <option value={child.id}>{memberLabel(child, children)}</option>
          {/each}
        </select>
      {:else}<strong>{member}</strong>{/if}
    </div>
    <button
      class="cap btn wardrobe"
      title="购买或穿戴单件装扮"
      disabled={busy}
      onclick={() => (app.route = { name: 'wardrobe', from: 'fitting', back: route })}
    >
      <Icon name="shirt" size={20} />小八衣橱
    </button>
  </header>

  <main inert={busy}>
    <div class="cap fitting-preview">
      <div class="scene">
        <svg class="landscape" viewBox="0 0 960 308" preserveAspectRatio="none" aria-hidden="true">
          <rect width="960" height="308" fill={palette.sky} />
          <!-- eslint-disable-next-line svelte/no-at-html-tags -- 共用地图的内置天空和地平线 -->
          {@html skyline(island, sunset)}
          <path d="M0 107Q90 101 180 107T405 107T680 107T960 106V308H0Z" fill={palette.sea} />
          <g stroke="white" opacity=".58" fill="none" stroke-width="3" stroke-linecap="round">
            {#each Array(23) as _, i (i)}
              <path
                transform="translate({(i * 167 + 41) % 953} {128 + ((i * 41) % 172)}) scale({0.65 +
                  (i % 3) * 0.22})"
                d="M0 0q7 7 15 0q7 7 15 0"
              />
            {/each}
          </g>
          <ellipse cx="480" cy="247" rx="300" ry="47" fill={palette.foam} />
          <g stroke="var(--ink)" stroke-width="3.5">
            <ellipse cx="480" cy="237" rx="280" ry="45" fill={palette.sand} />
            <ellipse cx="480" cy="228" rx="280" ry="45" fill={palette.sand} />
          </g>
          <ellipse cx="480" cy="222" rx="255" ry="36" fill={palette.grass} />
          <ellipse cx="480" cy="224" rx="94" ry="13" fill="#29233b" opacity=".16" />
        </svg>
        <svg
          class="landmark"
          viewBox="-90 -138 180 150"
          preserveAspectRatio="xMidYMax meet"
          aria-hidden="true"
        >
          <g stroke-linecap="round" stroke-linejoin="round">
            <!-- eslint-disable-next-line svelte/no-at-html-tags -- 本地主题地标 -->
            {@html landmarks[island] ?? landmarks[0]}
          </g>
        </svg>
        <svg
          class="plants"
          viewBox="-70 -104 140 120"
          preserveAspectRatio="xMidYMax meet"
          aria-hidden="true"
        >
          <g stroke-linecap="round" stroke-linejoin="round">
            {#each [1, 0.7] as scale, i (i)}
              <g transform="translate({i ? 27 : -13} {i ? 4 : -5}) scale({scale})">
                <!-- eslint-disable-next-line svelte/no-at-html-tags -- 本地椰树、雪松与果树 -->
                {@html plants}
              </g>
            {/each}
          </g>
        </svg>
        <div class="model">
          <Mascot mascotPreview={style.mascot ?? -1} previewWear={wear} {cheer} cheerRepeats={1} />
        </div>
        <div class="sign"><Icon name="island" size={18} />{islandLabel}</div>
      </div>

      <div class="test-strip">
        <div class="finger">
          <b style:background={targetTones[style.tone ?? 0]}>{keyLabel}</b>
          {finger ? fingerName(finger) : ''}
        </div>
        <small>按实体键试试手感</small>
        <button
          class="sound"
          title={profile.settings.sound ? '切换轴音' : '当前孩子已关闭声音'}
          disabled={!profile.settings.sound}
          onclick={nextSound}
        >
          <Icon name={profile.settings.sound ? 'volume' : 'volumeOff'} size={17} />
          {profile.settings.sound ? sounds[style.sound ?? 0] : '静音'}
        </button>
      </div>
      <div class="kb-wrap">
        <Keyboard {target} {platform} {flash} stylePreview={style} previewKeycap={wear?.keycap}>
          {#snippet hands()}
            <Hands
              bind:this={handGuide}
              targets={[target]}
              finger={fingerFor(target)}
              opacity={profile.settings.handOpacity ?? HAND_OPACITY}
            />
          {/snippet}
        </Keyboard>
      </div>
    </div>

    <aside class="cap closet">
      <div class="bar">
        <h2>挑选搭配</h2>
        <button class="mix" onclick={shuffle}><Icon name="sparkles" size={18} />随机搭配</button>
      </div>
      <div class="tabs" role="group" aria-label="换装分类">
        {#each modes as mode, i (mode)}
          <button aria-pressed={tab === i} onclick={() => (tab = i)}>{mode}</button>
        {/each}
      </div>
      <div class="outfits">
        {#each options[tab]! as item, i (i)}
          <button
            class="outfit"
            aria-label={item}
            aria-pressed={choice === i}
            onclick={() => pick(i)}
          >
            <div class="art" class:set={tab === 0}>
              <!-- eslint-disable-next-line svelte/no-at-html-tags -- 仅按本地编号选择内置图标 -->
              {@html (tab === 1 ? keyIcon : tab === 3 ? mascotIcon : islandIcon)(i)}
              {#if tab === 0}
                <!-- eslint-disable-next-line svelte/no-at-html-tags -- 仅按本地编号选择内置小八 -->
                {@html mascotIcon(i)}
              {/if}
            </div>
            <b>{item}</b>
            {#if choice === i}<span><Icon name="check" size={14} /></span>{/if}
          </button>
        {/each}
      </div>
      <div class="bar paints">
        <span>目标键颜色</span>
        <div class="swatches">
          {#each targetTones as color, i (color)}
            <button
              style:background={color}
              title={'目标键 · ' + tones[i]}
              aria-label={'目标键 · ' + tones[i]}
              aria-pressed={(style.tone ?? 0) === i}
              onclick={() => change({ tone: i })}
            >
              {#if (style.tone ?? 0) === i}<Icon name="check" size={15} />{/if}
            </button>
          {/each}
        </div>
      </div>
      <div class="actions">
        <button class="reset" onclick={reset}>恢复原装</button>
        <button class="cap btn sun apply" disabled={busy} onclick={save}>
          <Icon name="check" size={18} />应用搭配
        </button>
      </div>
    </aside>
  </main>

  <footer>
    <span class="summary">{summary}</span>
    {#if covered}<button
        class="conflict"
        title="在小八衣橱中更换或脱下单件"
        disabled={busy}
        onclick={() => (app.route = { name: 'wardrobe', from: 'fitting', back: route })}
      >
        衣橱单件优先显示 · {covered}
      </button>{/if}
    <span role="status">
      {note || (preview ? '正在试穿，应用后仅对当前孩子生效' : '搭配在当前孩子的所有练习中生效')}
    </span>
  </footer>
</section>

<style>
  .fitting {
    --edge: clamp(12px, 1.28vw, 22px);
    --outline: 2px solid var(--ink);
    padding: clamp(12px, 2vh, 24px) clamp(18px, 2.4vw, 42px);
    gap: clamp(14px, 2.2vh, 24px);
    overflow: auto;
    align-items: center;
    font-size: clamp(13px, 1.08vw, 17px);
    font-weight: 700;
  }
  .fitting > :is(header, main, footer) {
    width: clamp(940px, 100%, 1460px);
  }
  header,
  .member,
  .sign,
  .test-strip,
  .finger,
  .sound,
  .bar,
  .mix,
  .tabs,
  .swatches,
  .actions,
  footer {
    display: flex;
    align-items: center;
  }
  header {
    gap: var(--edge);
    flex: none;
  }
  h1 {
    margin-right: auto;
    font: 400 clamp(26px, 2.35vw, 36px)/1.2 var(--f-head);
  }
  h2 {
    font-size: 1.32em;
  }
  .fitting .btn,
  .member,
  .tabs,
  .mix,
  .sound {
    border: var(--outline);
    border-radius: 13px;
    font-size: 1em;
    line-height: 1.3;
  }
  .fitting .btn {
    gap: 6px;
    justify-content: center;
    min-height: 42px;
    padding: 6px clamp(9px, 1vw, 16px);
  }
  .fitting :is(button, select):disabled {
    opacity: 0.7;
    cursor: default;
  }
  .member {
    background: var(--card);
    gap: 6px;
    padding: 3px 9px;
    max-width: clamp(164px, 21vw, 270px);
  }
  .member strong,
  footer span {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .member select {
    font: inherit;
    color: inherit;
    background: transparent;
    border: 0;
    cursor: pointer;
    min-width: 70px;
    max-width: calc(100% - 42px);
  }
  .wardrobe {
    background: #ffedb7;
  }
  main {
    flex: 1;
    max-height: 915px;
    min-height: 566px;
    display: grid;
    grid-template-columns: minmax(0, 1fr) 29%;
    gap: var(--edge);
  }
  .fitting-preview,
  .closet {
    border-radius: clamp(20px, 1.9vw, 28px);
    min-height: 0;
    min-width: 0;
    overflow: hidden;
    display: flex;
    flex-direction: column;
  }
  .scene {
    position: relative;
    flex: 1;
    min-height: 0;
    border-bottom: var(--outline);
    container-type: size;
    overflow: hidden;
  }
  .landscape {
    display: block;
    width: 100%;
    height: 100%;
  }
  .landmark,
  .plants {
    position: absolute;
    bottom: 22%;
    width: 18%;
    height: 55%;
    overflow: visible;
  }
  .landmark {
    left: 21%;
  }
  .plants {
    right: 21%;
    height: 43%;
  }
  .model {
    --mascot-size: min(27cqw, 78cqh);
    position: absolute;
    top: 73%;
    left: 50%;
    translate: -50% -83%;
    line-height: 0;
  }
  .sign {
    position: absolute;
    left: 2.3%;
    top: 6%;
    gap: 6px;
    background: #fffaf0;
    border: var(--outline);
    border-radius: 99px;
    box-shadow: 0 3px var(--ink);
    padding: 5px 12px;
  }
  .test-strip,
  .bar,
  .actions {
    justify-content: space-between;
    gap: 8px;
  }
  .test-strip {
    padding: clamp(10px, 1.55vh, 18px) var(--edge);
  }
  .test-strip small {
    font-size: 0.96em;
    color: #56536b;
  }
  .finger {
    gap: 9px;
  }
  .finger b {
    display: grid;
    place-items: center;
    min-width: 34px;
    height: 31px;
    border: var(--outline);
    border-radius: 9px;
    box-shadow: 0 2px var(--ink);
    padding: 0 6px;
  }
  .sound,
  .mix {
    gap: 6px;
    padding: 6px 10px;
    background: #dcf7ee;
    border-radius: 10px;
    box-shadow: 0 2px var(--ink);
    font-size: 0.95em;
  }
  .sound {
    background: #f7f4ec;
    min-width: 7em;
    justify-content: center;
  }
  .fitting-preview .kb-wrap {
    --kh: clamp(35px, 5.15vh, 56px);
    --kp: clamp(10px, 1.5vh, 17px);
    --key-gap: clamp(5px, 0.57vw, 9px);
    margin: 0 var(--edge);
    padding-bottom: calc(1.4 * var(--row-step));
  }
  .fitting-preview :global(.kb .k) {
    font-size: clamp(16px, 1.55vw, 24px);
  }
  .fitting-preview :global(.kb .k.mod) {
    font-size: clamp(11px, 1vw, 15px);
  }
  .closet {
    padding: var(--edge);
    gap: clamp(10px, 1.6vh, 18px);
  }
  .tabs {
    background: #f6f2eb;
    padding: 3px;
    gap: 2px;
  }
  .tabs button {
    flex: 1;
    padding: 0.55em 2px;
    border: 0;
    color: #514e65;
    background: transparent;
    border-radius: 9px;
  }
  .tabs button[aria-pressed='true'] {
    background: var(--ink);
    color: white;
  }
  .outfits {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    grid-template-rows: repeat(4, minmax(0, 1fr));
    gap: clamp(6px, 0.74vw, 12px);
  }
  .outfit {
    position: relative;
    min-width: 0;
    min-height: 0;
    background: #fffefa;
    border: 2px solid #e3ded5;
    border-radius: 14px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 3px;
    font-size: 0.97em;
    padding: 4px;
  }
  .art {
    width: 100%;
    height: 65%;
    min-height: 0;
    position: relative;
    pointer-events: none;
  }
  .art :global(svg) {
    display: block;
    width: 100%;
    height: 100%;
  }
  .set :global(svg:first-child) {
    width: 76%;
  }
  .set :global(svg:last-child) {
    width: 51%;
    height: 71%;
    position: absolute;
    bottom: 0;
    right: 0;
    filter: drop-shadow(0 1px #fff);
  }
  .outfit span {
    display: grid;
    place-items: center;
    position: absolute;
    right: 2px;
    top: 2px;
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
  .outfit:hover {
    border-color: var(--ink);
  }
  .paints {
    border-top: 2px dashed #e1dcd0;
    padding-top: clamp(12px, 1.7vh, 19px);
    padding-right: 4px;
  }
  .swatches {
    gap: clamp(9px, 0.8vw, 14px);
  }
  .swatches button {
    width: clamp(22px, 1.85vw, 29px);
    aspect-ratio: 1;
    border-radius: 50%;
    border: 1.5px solid var(--ink);
    padding: 0;
    display: grid;
    place-items: center;
  }
  .swatches button[aria-pressed='true'] {
    outline: 2px solid var(--ink);
    outline-offset: 2px;
  }
  .actions {
    gap: var(--edge);
    padding-bottom: 4px;
  }
  .fitting .apply {
    flex: 1;
    font-size: 1.12em;
  }
  .reset,
  .conflict {
    background: transparent;
    border: 0;
    text-decoration: underline;
    text-underline-offset: 4px;
    padding: 4px;
  }
  footer {
    gap: 1em;
    font-size: 0.94em;
    color: #58556c;
    min-height: 26px;
  }
  .summary {
    margin-right: auto;
    color: var(--ink);
  }
  .conflict {
    color: #784425;
    white-space: nowrap;
  }
</style>
