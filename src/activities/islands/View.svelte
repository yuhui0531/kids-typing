<!-- 海岛闯关：家庭接力、单人和错键回练共用同一套实体键练习。by AI.Coding -->
<script lang="ts">
  import { prefersReducedMotion } from 'svelte/motion';
  import { beep } from '../../audio/sound';
  import { fingerFor, fingerIdFor, fingerName, keyFor } from '../../engine/fingers';
  import { rows } from '../../engine/layout';
  import { classify, editableKey } from '../../input/keyboard';
  import { treasures, treasureSvg } from '../../ui/art/island-stickers';
  import Avatar from '../../ui/components/Avatar.svelte';
  import IslandScene from '../../ui/components/IslandScene.svelte';
  import Keyboard, { targetTones } from '../../ui/components/Keyboard.svelte';
  import { app, isMac } from '../../ui/state.svelte';
  import { islandAppearance } from '../../ui/island-appearance';
  import type { ActivityViewProps } from '../types';
  import { islandNames, tracks } from './content';
  import { earned, memberLabel, readIslandHistory } from './history';
  import { ISLAND_KEY, MAX_ISLAND_KEYS, replayKeys, type IslandTask } from './logic';

  let { task, time, paused, checkpoint, update, finish }: ActivityViewProps = $props();
  const voyage = $derived(task as IslandTask);
  const course = $derived(tracks[voyage.difficulty]![voyage.island]!);
  const levelNames = $derived(course.levels.map(([title]) => title));
  const profile = $derived(app.profile);
  const player = $derived(profile ? memberLabel(profile, app.profiles) : '家人');
  const platform = isMac ? 'mac' : 'win';
  const layout = rows(platform).flat();
  const markers = [
    ['pinky', '小指', 19, 56],
    ['ring', '无名指', 41, 33],
    ['middle', '中指', 63, 22],
    ['index', '食指', 85, 33],
    ['thumb', '拇指', 121, 81],
  ] as const;

  const keys = $derived((Array.isArray(checkpoint) ? checkpoint : []) as [number, string][]);
  const run = $derived(replayKeys(voyage.text, checkpoint, keys.at(-1)?.[0] ?? 0));
  const pos = $derived(run?.pos ?? 0);
  const target = $derived(voyage.text[pos]);
  const code = $derived(target ? keyFor(target)?.code : undefined);
  const finger = $derived(code ? fingerFor(code) : undefined);
  const fingerId = $derived(code ? fingerIdFor(code) : undefined);
  const label = $derived(target === ' ' ? '空格' : target?.toUpperCase());
  const hand = $derived(fingerId ? fingerName(fingerId) : '');
  const home = $derived([...'ASDFJKL;'].find((ch) => fingerIdFor(keyFor(ch)!.code) === fingerId));
  const reminder = $derived(
    !run
      ? '这局的进度无法读取，请点“这局重来”。'
      : target === ' '
        ? '用右手拇指轻敲空格。'
        : label === home
          ? '手指轻轻弯曲，放在基准键上。'
          : `从 ${home} 移到 ${label}，敲完回到 ${home}。`,
  );

  // 长句保留已敲的三个键，接近句末时停住，避免最后几个键来回挪动。
  const windowSize = 12;
  const start = $derived(Math.max(0, Math.min(pos - 3, voyage.text.length - windowSize)));
  const sequence = $derived(voyage.text.slice(start, start + windowSize));
  const sticker = $derived(Math.floor(voyage.level / 4));
  const first = $derived(sticker * 4);
  let mask = $state(0);
  let hints = $state(true);
  let prompt = $state('');
  let combo = $state(0);
  let cheer = $state(0);
  let flash = $state<{ code: string; ok: boolean; n: number; spark: boolean }>();
  const wrong = $derived(flash?.ok === false);
  const guided = $derived(hints || profile?.settings.alwaysHint || wrong);
  const animated = $derived(
    !paused && profile?.settings.animations !== false && !prefersReducedMotion.current,
  );

  // 进度只来自当前档案当前难度的单人通关记录。切换档案后丢弃尚未返回的查询。
  $effect(() => {
    void app.dataRev;
    const repo = app.repo;
    const id = profile?.id;
    const { island, difficulty } = voyage;
    if (!repo || !id) return;
    let live = true;
    void readIslandHistory(repo, id, difficulty).then(
      (masks) => {
        if (live) mask = masks[island] ?? 0;
      },
      () => {
        if (live) mask = 0;
      },
    );
    return () => (live = false);
  });

  // 不从存档重放键帽下压或轴音。
  $effect(() => {
    if (paused) {
      flash = undefined;
      prompt = '';
      cheer = 0;
    }
  });

  /** 沿用课程的输入法、自动重复和快捷键过滤。只记录有实体键位的题库字符。 */
  function press(event: KeyboardEvent) {
    if (
      paused ||
      app.rest ||
      !run ||
      !target ||
      event.defaultPrevented ||
      editableKey(event, document.activeElement) ||
      (event.target instanceof Element &&
        event.target.closest('button, a, select, [role="button"]'))
    )
      return;
    const input = classify(event, false);
    if (input?.type === 'ime') {
      prompt = '请切换到英文输入法';
      return;
    }
    if (input?.type !== 'key' || input.shiftKey) return;
    const key =
      input.code === 'Space'
        ? ' '
        : layout.find((item) => item.code === input.code)?.label.toLowerCase();
    if (!key || !ISLAND_KEY.test(key)) return;
    event.preventDefault();
    const ok = key === target;
    combo = ok ? combo + 1 : 0;
    const celebrate = combo === 3 || (combo > 0 && combo % 6 === 0);
    if (celebrate) cheer++;
    flash = { code: input.code, ok, n: (flash?.n ?? 0) + 1, spark: celebrate };
    if (profile?.settings.sound) beep(ok ? 'ok' : 'bad', combo, !!profile.islandStyle?.sound);
    prompt = !ok ? `再找找 ${label}` : celebrate ? `连对 ${combo} 键！` : '';

    // 到达重放上限就按实际输入结算，避免丢掉后续错键。
    const payload = [...keys, [time(), key] as [number, string]];
    if ((ok && pos + 1 === voyage.text.length) || payload.length === MAX_ISLAND_KEYS)
      finish(payload);
    else update(payload, true);
  }
</script>

<svelte:window onkeydown={press} />

<div class="island-game" style:--accent={targetTones[profile?.islandStyle?.tone ?? 0]}>
  <section class="deck cap" aria-label="海岛练习">
    <div class="sea-view">
      <IslandScene
        island={voyage.island}
        mascot={islandAppearance(profile?.islandStyle).mascot ?? -1}
        current={voyage.level}
        {mask}
        {levelNames}
        {animated}
        {cheer}
        progress={pos / voyage.text.length}
      />
      <div class="sign">
        <b>{islandNames[voyage.island]}</b>
        <span>{course.skill}</span>
        <strong>{voyage.difficulty ? '进阶' : '轻松'}</strong>
      </div>
      {#if prompt}
        <strong class="speech" role="status">{prompt}</strong>
      {/if}
    </div>

    <div class="lesson">
      <div>
        <small>
          {voyage.review ? '错键回练' : `第 ${voyage.level + 1} 关`} · {pos} / {voyage.text.length}
        </small>
        <h2>{voyage.title}</h2>
      </div>
      <div class="sequence" aria-label="练习内容">
        {#if start > 0}<span>…</span>{/if}
        {#each sequence as char, i (start + i)}
          <b
            class:done={start + i < pos}
            class:now={start + i === pos}
            class:miss={start + i === pos && wrong}
            class:space={char === ' '}
            aria-current={start + i === pos ? 'step' : undefined}
          >
            {char === ' ' ? '空格' : char}
          </b>
        {/each}
        {#if start + windowSize < voyage.text.length}<span>…</span>{/if}
      </div>
    </div>

    <div class="keyboard">
      <Keyboard {platform} {flash} {animated} target={guided ? code : undefined} />
    </div>

    <div class="under-board">
      <b>
        {#if !target}到港啦！{:else if guided}<kbd>{label}</kbd> {hand}{:else}自己找键{/if}
      </b>
      <div class="key-colors">
        {#each markers as [kind, name] (kind)}
          <span style:--dot={`var(--${kind})`}>{name}</span>
        {/each}
      </div>
      <span class="player">
        {#if profile && !voyage.relay}
          <Avatar name={profile.avatar} size={24} />
          {player} ·
        {/if}
        {isMac ? 'macOS' : 'Windows'}
      </span>
    </div>
  </section>
  <aside class="coach cap" aria-label="练习向导">
    <div class="coach-top">
      <h2>指法提示</h2>
      {#if !profile?.settings.alwaysHint}
        <button
          type="button"
          aria-pressed={hints}
          onclick={(event) => {
            hints = !hints;
            event.currentTarget.blur();
          }}
        >
          {hints ? '收起提示' : '显示提示'}
        </button>
      {/if}
    </div>
    <div class="guide" aria-live="polite">
      {#if !target}
        <h2>到港啦！</h2>
      {:else if guided}
        <div class="next"><kbd>{label}</kbd> {hand}</div>
        {#if profile?.settings.handDemo !== false}
          <svg
            viewBox="-2 0 288 160"
            stroke="var(--ink)"
            stroke-linecap="round"
            stroke-linejoin="round"
            stroke-width="3.2"
            aria-hidden="true"
          >
            {#each ['L', 'R'] as side (side)}
              <g transform={side === 'L' ? 'translate(0 1)' : 'translate(284 1) scale(-1 1)'}>
                <path
                  d="M28 148Q8 130 8 92V52A11 11 0 0 1 30 52V28A11 11 0 0 1 52 28V17A11 11 0 0 1 74 17V28A11 11 0 0 1 96 28V89L117 67C131 56 142 72 132 86L103 131L91 148Q60 156 28 148Z"
                  fill="#ffe0ba"
                />
                <path d="M30 50V79M52 28V74M74 28V73M96 84V96Q80 103 81 119" fill="none" />
                {#each markers as [kind, , x, y] (kind)}
                  {@const active = finger?.kind === kind && finger.hand === side}
                  <circle
                    cx={x}
                    cy={y}
                    r={active ? 13 : 6.3}
                    fill={active ? `var(--${kind})` : '#fff5de'}
                    stroke={active ? 'var(--ink)' : '#937467'}
                    stroke-width={active ? 2.6 : 1.4}
                  />
                  {#if active}<circle cx={x} cy={y} r="4" fill="var(--ink)" />{/if}
                {/each}
              </g>
            {/each}
          </svg>
        {/if}
        <p>{wrong ? '慢慢来，再试一次。' : ''}{reminder}</p>
      {:else}
        <h2>试试自己找键</h2>
        <p>食指摸到 F 和 J 的小凸条，把视线留在题目上。按错时会自动提示。</p>
      {/if}
    </div>

    <p class="lesson-tip">{voyage.review ? '把刚才按错的目标键按顺序再练两遍。' : voyage.tip}</p>
    {#if voyage.relay}
      <div class="reward">
        {#if profile}<Avatar name={profile.avatar} size={64} />{/if}
        <div>
          <small>家庭接力 · 第 {voyage.relay.leg + 1} / {voyage.relay.members.length} 棒</small>
          <h3>{player} 在练习</h3>
        </div>
      </div>
    {:else if !voyage.review}
      <div class="reward">
        <div class="sticker">
          <!-- eslint-disable-next-line svelte/no-at-html-tags -- 内置贴纸图案 -->
          {@html treasureSvg(voyage.island, sticker)}
        </div>
        <div>
          <small>{earned(mask, sticker) ? '已收集' : `完成 ${first + 1}–${first + 4} 关`}</small>
          <h3>{treasures[voyage.island]![sticker]![0]}</h3>
          <div class="stops">
            {#each [first, first + 1, first + 2, first + 3] as level (level)}
              <b class:collected={!!(mask & (1 << level))} class:here={level === voyage.level}>
                {level + 1}
              </b>
            {/each}
          </div>
        </div>
      </div>
    {/if}
  </aside>
</div>

<style>
  /* 练习中的桌面尽量把海图、题目和五排键放进同一屏，保留外壳的暂停与重来。 */
  :global(.activity-screen):has(.island-game) {
    gap: clamp(12px, 2vh, 20px);
    padding-block: clamp(12px, 1.8vh, 21px);
  }
  :global(.activity-screen .stage):has(.island-game) {
    padding: 0 0 8px;
  }
  .island-game {
    --pad: clamp(12px, 1.35vw, 22px);
    display: grid;
    grid-template-columns: minmax(0, 1fr) clamp(260px, 25.5vw, 382px);
    gap: var(--pad);
    width: min(100%, 1480px);
    font-weight: 700;
    text-align: left;
  }
  .cap {
    border-radius: 24px;
    overflow: hidden;
    min-width: 0;
  }
  .deck {
    container-type: inline-size;
  }
  .sea-view {
    position: relative;
    height: clamp(200px, min(34vh, 37.5cqw), 380px);
    border-bottom: var(--bw) solid var(--ink);
  }
  .sign,
  .speech {
    position: absolute;
    top: 5%;
    border: 2px solid var(--ink);
    border-radius: 24px;
    padding: 5px 13px;
    box-shadow: 0 3px var(--ink);
    background: #fffdf1;
    font-size: clamp(13px, 1.25vw, 18px);
  }
  .sign {
    display: flex;
    align-items: center;
    gap: 10px;
    left: 2%;
  }
  .sign span {
    padding-left: 10px;
    border-left: 1px solid #bfb6a8;
    color: #504d64;
    font-size: 0.86em;
  }
  .sign strong {
    color: #126351;
    font-size: 0.86em;
  }
  .speech {
    right: 3%;
  }
  .speech::after {
    content: '';
    position: absolute;
    right: 45%;
    bottom: -7px;
    width: 10px;
    height: 10px;
    border: solid var(--ink);
    border-width: 0 2px 2px 0;
    background: inherit;
    transform: rotate(45deg);
  }
  .lesson,
  .under-board,
  .coach-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }
  .lesson {
    padding: clamp(8px, 1.45vh, 18px) var(--pad);
  }
  h2,
  h3 {
    font-size: clamp(16px, 1.42vw, 22px);
  }
  small {
    font-size: clamp(12px, 1vw, 15px);
    font-variant-numeric: tabular-nums;
    color: #5a586c;
  }
  .sequence {
    flex: 1;
    display: flex;
    min-width: 0;
    justify-content: center;
    align-items: center;
    gap: clamp(3px, 0.37vw, 7px);
    container-type: inline-size;
  }
  .sequence b {
    flex: 0 1 clamp(31px, min(3.25vw, 5.25vh), 48px);
    min-width: 0;
    aspect-ratio: 1;
    display: grid;
    place-items: center;
    font: 800 clamp(17px, 1.75vw, 26px)/1 var(--f-type);
    color: #474459;
    background: #f9f6ed;
    border: 2px solid #dfdbd0;
    border-radius: 9px;
    box-shadow: 0 2px #dfdbd0;
  }
  .sequence .space {
    font: 750 clamp(11px, 1vw, 15px)/1 var(--f-body);
    white-space: nowrap;
  }
  .sequence .done {
    background: #dcf6e7;
    border-color: #aed7c9;
    color: #146554;
    box-shadow: none;
  }
  .sequence .now {
    background: var(--accent);
    color: var(--ink);
    border-color: var(--ink);
    box-shadow: 0 3px var(--ink);
    translate: 0 -2px;
  }
  .sequence .miss {
    background: #ffaca1;
  }
  .keyboard {
    padding-inline: var(--pad);
  }
  .keyboard :global(.kb) {
    width: 100%;
  }
  .keyboard :global(.k) {
    height: clamp(35px, 5.05vh, 51px);
  }
  .under-board {
    padding: clamp(14px, 2.2vh, 23px) var(--pad) clamp(10px, 1.5vh, 18px);
    font-size: clamp(12px, 1vw, 15px);
  }
  .under-board b {
    min-width: 9em;
  }
  .player {
    display: inline-flex;
    align-items: center;
    gap: 5px;
  }
  kbd {
    display: inline-grid;
    place-items: center;
    font: 800 1.1em var(--f-body);
    min-width: 2.35em;
    padding: 2px 6px;
    background: var(--accent);
    border: 2px solid var(--ink);
    border-radius: 8px;
  }
  .key-colors {
    display: flex;
    gap: clamp(7px, 0.94vw, 18px);
  }
  .key-colors span::before {
    content: '';
    display: inline-block;
    margin-right: 4px;
    width: 10px;
    height: 10px;
    vertical-align: -1px;
    border: 1px solid var(--ink);
    border-radius: 50%;
    background: var(--dot);
  }
  .coach,
  .guide {
    display: flex;
    flex-direction: column;
    gap: clamp(10px, 1.7vh, 21px);
  }
  .coach {
    padding: var(--pad);
    font-size: clamp(14px, 1.14vw, 18px);
  }
  .coach-top button {
    padding: 5px 10px;
    border: 2px solid var(--ink);
    border-radius: 10px;
    box-shadow: 0 2px var(--ink);
    background: #d5f5e9;
    font-size: 0.92em;
  }
  .coach-top button:hover {
    background: #95e8cb;
  }
  .guide {
    flex: 1;
    align-items: center;
    justify-content: space-evenly;
    text-align: center;
    text-wrap: balance;
  }
  .next {
    display: flex;
    align-items: center;
    gap: 13px;
    font-size: clamp(18px, 1.65vw, 26px);
  }
  .next kbd {
    min-width: 1.85em;
    padding: 0.18em 0.38em;
    border-radius: 14px;
    font-size: 1.68em;
    box-shadow: 0 4px var(--ink);
  }
  .guide svg {
    width: 95%;
    max-height: 17vh;
  }
  .coach p {
    line-height: 1.6;
    color: #46475f;
  }
  .lesson-tip {
    padding-block: clamp(10px, 1.5vh, 18px);
    text-align: center;
    text-wrap: balance;
    border-top: 2px dashed #dfdbd0;
  }
  .reward {
    display: flex;
    align-items: center;
    justify-content: center;
    padding: clamp(9px, 1.55vh, 20px) 8px;
    gap: clamp(12px, 1.4vw, 24px);
    background: #fff2d1;
    border: 2px solid #f6c052;
    border-radius: 18px;
    overflow-wrap: anywhere;
  }
  .sticker {
    width: 34%;
    max-width: 98px;
  }
  .sticker :global(svg) {
    display: block;
    width: 100%;
  }
  .stops {
    display: flex;
    gap: 5px;
    margin-top: 7px;
  }
  .stops b {
    display: grid;
    place-items: center;
    width: 1.85em;
    aspect-ratio: 1;
    background: white;
    border: 1.5px solid var(--ink);
    border-radius: 50%;
    font-size: 0.86em;
  }
  .stops .here {
    background: var(--ring);
  }
  .stops .collected {
    background: #107e65;
    color: white;
  }
</style>
