<!-- 海岛闯关：家庭接力、单人和错键回练共用同一套实体键练习。by AI.Coding -->
<script lang="ts">
  import { prefersReducedMotion } from 'svelte/motion';
  import { beep } from '../../audio/sound';
  import { DEMO_DELAY_MS, DEMO_REPEAT_MS } from '../../engine/fingerReach';
  import { fingerFor, fingerIdFor, fingerName, keyFor } from '../../engine/fingers';
  import { rows } from '../../engine/layout';
  import { classify, editableKey } from '../../input/keyboard';
  import { treasures, treasureSvg } from '../../ui/art/island-stickers';
  import Avatar from '../../ui/components/Avatar.svelte';
  import Hands, { HAND_OPACITY } from '../../ui/components/Hands.svelte';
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
  let handGuide: ReturnType<typeof Hands> | undefined;
  let demoing = $state(false);
  let lastInput = $state(0);
  let returnHome = $state(false);
  let flash = $state<{ code: string; ok: boolean; n: number; spark: boolean }>();
  // 续玩时只恢复上次尚未改正的提示，不能补播按键动作和声音。
  const wrong = $derived.by(() => {
    if (flash) return !flash.ok;
    if (!run?.errors) return false;
    const before = replayKeys(voyage.text, keys.slice(0, -1), keys.at(-1)![0]);
    return before?.pos === pos;
  });
  const guided = $derived(hints || profile?.settings.alwaysHint || wrong);
  const animated = $derived(
    !paused && profile?.settings.animations !== false && !prefersReducedMotion.current,
  );
  const targetCode = $derived(guided && !paused ? code : undefined);
  const handTargets = $derived(targetCode ? [targetCode] : []);

  // 与主线共用停顿时长和演示速度。示范只驱动手影，不产生击键、音效或成绩。
  $effect(() => {
    void lastInput;
    const next = targetCode;
    if (!next || !animated || profile?.settings.handDemo === false) return;
    const speed = profile?.settings.demoSpeed ?? 'slow';
    const play = () => {
      handGuide?.demo(next, undefined, speed);
      timer = setTimeout(play, DEMO_REPEAT_MS);
    };
    let timer = setTimeout(play, DEMO_DELAY_MS);
    return () => {
      clearTimeout(timer);
      handGuide?.cancelDemo();
    };
  });

  // 敲完单词的空格，提醒双手食指回到 F、J。
  $effect(() => {
    if (!animated || !flash?.ok || flash.code !== 'Space') return;
    returnHome = true;
    const timer = setTimeout(() => (returnHome = false), 450);
    return () => {
      clearTimeout(timer);
      returnHome = false;
    };
  });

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
      handGuide?.releaseAll();
    }
  });

  /** 沿用课程的输入法、自动重复和快捷键过滤。只记录有实体键位的题库字符。 */
  function press(event: KeyboardEvent) {
    if (paused || app.rest) return;
    // 长按、切输入法和快捷键也会结束演示，但不计作练习输入。
    lastInput++;
    handGuide?.cancelDemo();
    if (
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
    // Shift 只让手影跟随按下、松开，不计入题目的键序。
    if (
      event.key === 'Shift' &&
      !event.repeat &&
      !event.metaKey &&
      !event.ctrlKey &&
      !event.altKey &&
      animated
    ) {
      handGuide?.press(event.code);
    }
    if (input?.type !== 'key' || input.shiftKey) return;
    const key =
      input.code === 'Space'
        ? ' '
        : layout.find((item) => item.code === input.code)?.label.toLowerCase();
    if (!key || !ISLAND_KEY.test(key)) return;
    event.preventDefault();
    if (animated) handGuide?.press(input.code);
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

<svelte:window onkeydown={press} onkeyup={(event) => handGuide?.release(event.code)} />

<section
  class="island-game"
  aria-label="海岛练习"
  style:--accent={targetTones[profile?.islandStyle?.tone ?? 0]}
>
  <div class="voyage cap">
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
      {#if prompt}<strong class="speech" role="status">{prompt}</strong>{/if}
    </div>

    <div class="mission">
      <div class="mission-top">
        <h2>{voyage.review ? '错键回练' : `第 ${voyage.level + 1} 关`} · {voyage.title}</h2>
        <span class="player" title={player}>
          {#if profile}<Avatar name={profile.avatar} size={28} />{/if}
          <b>{player}</b>
        </span>
      </div>
      <p class="lesson-tip">
        {#if !run}这局的进度无法读取，请点“这局重来”。
        {:else if voyage.review}把刚才按错的目标键按顺序再练两遍。
        {:else}{voyage.tip}{/if}
      </p>
      {#if voyage.relay}
        <div class="reward">
          <strong>家庭接力 · 第 {voyage.relay.leg + 1} / {voyage.relay.members.length} 棒</strong>
          <div class="stops" aria-hidden="true">
            {#each voyage.relay.members as member, i (member)}
              <b class:collected={i < voyage.relay.leg} class:here={i === voyage.relay.leg}>
                {i + 1}
              </b>
            {/each}
          </div>
        </div>
      {:else if voyage.review}
        <div class="reward">
          <strong>错键回练</strong>
          <span>第 {pos < voyage.review.length ? 1 : 2} / 2 轮</span>
        </div>
      {:else}
        <div class="reward">
          <div class="sticker">
            <!-- eslint-disable-next-line svelte/no-at-html-tags -- 内置贴纸图案 -->
            {@html treasureSvg(voyage.island, sticker)}
          </div>
          <div>
            <small>{earned(mask, sticker) ? '已收集' : `完成 ${first + 1}–${first + 4} 关`}</small>
            <strong>{treasures[voyage.island]![sticker]![0]}</strong>
          </div>
          <div class="stops">
            {#each [first, first + 1, first + 2, first + 3] as level (level)}
              <b class:collected={!!(mask & (1 << level))} class:here={level === voyage.level}>
                {level + 1}
              </b>
            {/each}
          </div>
        </div>
      {/if}
    </div>
  </div>

  <div class="lesson">
    <div class="cue" aria-live="polite">
      {#if !target}
        <strong>到港啦！</strong>
      {:else if guided}
        <kbd>{label}</kbd>
        <div>
          <strong>{hand}</strong>
          <small>
            {#if demoing}看小手示范
            {:else if wrong}慢慢来，再试一次
            {:else if target === ' '}轻敲空格
            {:else if home === label}轻放在基准键上
            {:else}从 {home} 移到 {label}，再回 {home}{/if}
          </small>
        </div>
      {:else}
        <div><strong>自己找键</strong><small>按错时自动提示</small></div>
      {/if}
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

    <div class="controls">
      <span aria-label="已完成按键">{pos} / {voyage.text.length}</span>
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
  </div>

  <div class="kb-wrap" class:still={!animated}>
    <Keyboard {platform} {flash} {animated} target={targetCode}>
      {#snippet hands()}
        <Hands
          bind:this={handGuide}
          bind:demoing
          targets={handTargets}
          opacity={profile?.settings.handOpacity ?? HAND_OPACITY}
          finger={targetCode ? finger : undefined}
          home={returnHome}
        />
      {/snippet}
    </Keyboard>
  </div>
</section>

<style>
  /* 只收紧此玩法的外壳空隙，保留顶栏的暂停、重来、同步和返回。 */
  :global(.activity-screen):has(.island-game) {
    gap: clamp(10px, 1.5vh, 18px);
    padding-block: clamp(10px, 1.5vh, 18px) 0;
  }
  :global(.activity-screen):has(.island-game) :global(.ptop) {
    max-width: 1240px;
  }
  :global(.activity-screen .stage):has(.island-game) {
    flex: 1;
    align-content: stretch;
    padding: 0;
  }
  .island-game {
    width: min(100%, 1264px);
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: minmax(166px, 1fr) clamp(68px, 10vh, 104px) auto;
    overflow: clip;
    padding: 0 12px;
    font-weight: 700;
    text-align: left;
  }
  .voyage {
    display: grid;
    grid-template-columns: minmax(0, 1fr) clamp(360px, 35%, 435px);
    min-height: 0;
    overflow: hidden;
    border-radius: 22px;
    box-shadow: 0 4px 0 var(--ink);
  }
  .sea-view {
    position: relative;
    border-right: var(--bw) solid var(--ink);
  }
  .sign,
  .speech {
    position: absolute;
    top: 5%;
    border: 2px solid var(--ink);
    border-radius: 24px;
    padding: 4px 11px;
    box-shadow: 0 2px var(--ink);
    background: #fffdf1;
    font-size: clamp(13px, 1.75vh, 17px);
  }
  .sign {
    display: flex;
    align-items: center;
    gap: 9px;
    left: 2%;
  }
  .sign span {
    padding-left: 9px;
    border-left: 1px solid #bfb6a8;
    color: #504d64;
    font-size: 0.9em;
  }
  .sign strong {
    color: #126351;
    font-size: 0.9em;
  }
  .speech {
    right: 3%;
  }
  .mission {
    padding: clamp(9px, 1.5vh, 17px) clamp(13px, 1.45vw, 23px);
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 5px;
    font-size: clamp(14px, 1.85vh, 18px);
  }
  .mission-top,
  .reward,
  .player,
  .cue,
  .controls,
  .stops {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .mission-top {
    justify-content: space-between;
  }
  .mission-top h2,
  .cue strong {
    font-size: clamp(17px, 2.35vh, 23px);
    white-space: nowrap;
  }
  .player {
    min-width: 0;
    gap: 4px;
    font-size: 0.94em;
  }
  .player b {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .lesson-tip {
    font-weight: 600;
    color: #46475f;
    line-height: 1.45;
    text-wrap: balance;
  }
  .reward {
    padding: clamp(4px, 0.7vh, 8px) 10px;
    background: #fff2d1;
    border: 2px solid #f6c052;
    border-radius: 14px;
    font-size: clamp(13px, 1.7vh, 17px);
  }
  .reward > :last-child {
    margin-left: auto;
  }
  .sticker {
    width: clamp(34px, 5.1vh, 56px);
  }
  .sticker :global(svg) {
    display: block;
    width: 100%;
  }
  small {
    display: block;
    color: #5a586c;
    font-size: clamp(12px, 1.52vh, 15px);
  }
  .stops {
    gap: 4px;
  }
  .stops b {
    display: grid;
    place-items: center;
    width: 1.8em;
    aspect-ratio: 1;
    background: white;
    border: 1.5px solid var(--ink);
    border-radius: 50%;
    font: 800 0.9em var(--f-num);
  }
  .stops .here {
    background: var(--ring);
  }
  .stops .collected {
    background: #107e65;
    color: white;
  }
  .lesson {
    display: grid;
    grid-template-columns: 1fr minmax(0, 2.95fr) 1fr;
    gap: 10px;
    align-items: center;
    padding-top: 4px;
  }
  .cue {
    gap: 12px;
  }
  kbd {
    display: inline-grid;
    place-items: center;
    font: 800 clamp(19px, 2.65vh, 26px) var(--f-body);
    min-width: 2em;
    padding: 5px 8px;
    background: var(--accent);
    border: 2px solid var(--ink);
    border-radius: 10px;
    box-shadow: 0 3px var(--ink);
  }
  .sequence {
    display: flex;
    justify-content: center;
    align-items: center;
    gap: clamp(3px, 0.4vw, 7px);
  }
  .sequence b {
    flex: 0 1 clamp(34px, min(3.65vw, 5.85vh), 52px);
    min-width: 0;
    aspect-ratio: 1;
    display: grid;
    place-items: center;
    font: 800 clamp(19px, 2.75vh, 28px)/1 var(--f-type);
    color: #474459;
    background: #f9f6ed;
    border: 2px solid #d7d2c5;
    border-radius: 9px;
    box-shadow: 0 2px #d7d2c5;
  }
  .sequence .space {
    font: 750 clamp(12px, 1.55vh, 16px)/1 var(--f-body);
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
  .controls {
    justify-content: flex-end;
    gap: 14px;
    font-size: clamp(14px, 1.9vh, 18px);
    font-variant-numeric: tabular-nums;
  }
  .controls button {
    padding: 6px 10px;
    border: 2px solid var(--ink);
    border-radius: 10px;
    box-shadow: 0 2px var(--ink);
    background: #d5f5e9;
    font-size: 0.94em;
  }
  .controls button:hover {
    background: #95e8cb;
  }
  /* 与主线相同的五排键距和基准行网格。视口下端只裁掉袖口延伸，不遮指尖和手掌。 */
  .kb-wrap {
    --kh: clamp(40px, min(6vh, 4.9vw), 68px);
    padding-bottom: calc(2.45 * var(--row-step));
    margin-top: 0;
  }
  .kb-wrap.still :global(.hands *) {
    animation: none;
  }
</style>
