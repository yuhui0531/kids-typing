<!-- 各种"雨"（玩法见 content/games.ts）：掉下来的东西打对就消掉；多字的先打第一个字就锁定它。
     入门关只有漏掉扣心；每局最长 3 分钟。by AI.Coding -->
<script lang="ts">
  import ShellCoin from '../components/ShellCoin.svelte';
  import {
    initialActive,
    snapshotActive,
    type ActiveInterval,
  } from '../../engine/active-intervals';
  import { onMount, tick } from 'svelte';
  import { prefersReducedMotion } from 'svelte/motion';
  import { attachKeyboard, focusControl, type KeyInput } from '../../input/keyboard';
  import { beep, unlockAudio } from '../../audio/sound';
  import { GAMES, MEDALS, RAIN_COMBO_BONUS } from '../../content/games';
  import type { Badge } from '../../content/badges';
  import NewBadges from '../components/NewBadges.svelte';
  import RestartDialog from '../components/RestartDialog.svelte';
  import { canOpenRestart, hasRainAction } from '../../engine/restart';
  import { app } from '../state.svelte';
  import Mascot from '../components/Mascot.svelte';
  import GameEmblem, { gameLookOf } from '../components/GameEmblem.svelte';
  import MedalRow from '../components/MedalRow.svelte';
  import Icon from '../components/Icon.svelte';
  import {
    RainRun,
    RAIN_STEP,
    RAIN_HEIGHT,
    RAIN_LIVES,
    type RainEvidence,
    type RainDrop,
  } from '../../engine/rain';
  import { rainHasInput, rainPauseHint, rainRemainingMs } from '../rain-play';

  let { mode }: { mode: string } = $props();

  const game = GAMES.find((g) => g.id === mode) ?? GAMES[0]!;
  const look = gameLookOf(game.id);
  const best = app.profile?.games?.[game.id];
  const reduced = $derived(
    app.profile?.settings.animations === false || prefersReducedMotion.current,
  );
  const evidence: RainEvidence = {
    v: 1,
    keys: [...app.learnedKeys],
    seed: crypto.getRandomValues(new Uint32Array(1))[0]!,
    events: [],
  };
  let run = new RainRun(game, evidence.keys, evidence.seed);
  let drops = $state.raw<readonly RainDrop[]>([]);
  let lockId = $state<number>();
  let score = $state(0);
  let combo = $state(0);
  let maxCombo = $state(0);
  let comboReward = $state<{ at: number; bonus: number }>();
  let comboTimer: ReturnType<typeof setTimeout> | undefined;
  let missed = $state(0);
  let level = $state(1);
  let phase = $state<'ready' | 'run' | 'paused' | 'saving' | 'saveError' | 'over'>('ready');
  let exitAfterSave = false;
  let elapsed = $state(0);
  let earned = $state(0);
  const remaining = $derived(rainRemainingMs(elapsed));
  let pauseHint = $state('');
  let cheer = $state(0);
  let banner = $state('');
  let record = $state(false);
  let badges = $state<Badge[]>([]);
  let height = $state(RAIN_HEIGHT);
  let screen: HTMLElement;
  let last: number | undefined;
  let clock = 0;
  let activeIntervals: ActiveInterval[] = [];
  let windowAt = 0;
  let windowElapsed = 0;
  let raf = 0;
  const startedAt = Date.now();
  const runId = crypto.randomUUID();
  const saveKey = `rain:${app.profile!.id}:${game.id}` as const;
  const repo = app.repo!;

  // 回放数据保持普通对象供本机存档使用，只把参与状态同步给界面。
  let participated = $state(false);
  const exitLabel = $derived(participated ? '结束并保存' : '回游戏大厅');

  /** 顶栏和暂停页共用退出路径，空局返回大厅时不创建成绩。 */
  function leaveGame() {
    if (app.rest || restartOpen || (phase !== 'run' && phase !== 'paused')) return;
    if (participated) void end(true);
    else app.route = { name: 'games' };
  }

  function say(t: string, ms = 1400) {
    banner = t;
    setTimeout(() => banner === t && (banner = ''), ms);
  }

  /** 同步模拟状态，只由视图决定渲染时的比例。 */
  function render() {
    participated = rainHasInput(evidence);
    drops = run.drops.map((drop) => ({ ...drop }));
    lockId = run.lockId;
    score = run.score;
    combo = run.combo;
    maxCombo = run.maxCombo;
    missed = run.missed;
    level = run.level;
    elapsed = run.elapsed;
  }

  /** 暂停立即留下可重放的快照。 */
  async function pause(reason: string) {
    if (phase === 'run') closeWindow();
    pauseHint = reason;
    phase = 'paused';
    last = undefined;
    cancelAnimationFrame(raf);
    if (!participated) return true;
    try {
      await repo.saveRainDraft(saveKey, {
        evidence,
        elapsed,
        startedAt: attemptAt,
        runId: attemptId,
        activeIntervals,
      });
      return true;
    } catch {
      pauseHint = '暂时没存好，点继续可重试。';
      return false;
    }
  }

  /** 暂停和结算都冻结当前窗口，续玩另开一段。 */
  function closeWindow() {
    activeIntervals = snapshotActive(activeIntervals, windowAt, elapsed - windowElapsed);
    windowElapsed = elapsed;
  }

  function frame(t: number) {
    if (phase !== 'run') return;
    const before = run.elapsed;
    const lives = run.missed;
    if (last !== undefined) clock += Math.max(0, Math.min(100, t - last));
    last = t;
    run.advance(clock);
    app.activeTick(run.elapsed - before);
    if (run.elapsed !== before) render();
    if (run.missed > lives) beep('bad');
    if (run.ended) return void end();
    if ((run.missed > lives || !run.drops.length) && app.restAt(() => pause(''), start)) return;
    raf = requestAnimationFrame(frame);
  }

  async function start() {
    // 存档还没读完时先记下，读完再开局，免得刚进页按空格没反应
    if (!loaded) return void (startPending = true);
    if (app.rest || phase === 'run') return;
    unlockAudio();
    pauseHint = '';
    if (phase === 'ready') attemptAt = Date.now();
    phase = 'run';
    windowAt = Date.now();
    windowElapsed = elapsed;
    last = undefined;
    raf = requestAnimationFrame(frame);
    await tick();
    screen.focus({ preventScroll: true });
  }

  let loaded = $state(false);
  let startPending = false;
  let attemptAt = startedAt;
  let attemptId: string = runId;
  let restartOpen = $state(false);
  let restartFromPause = $state(false);
  let restartError = $state('');
  let restartEpoch = 0;

  function resetRainState() {
    cancelAnimationFrame(raf);
    last = undefined;
    clock = 0;
    activeIntervals = [];
    windowAt = 0;
    windowElapsed = 0;
    clearTimeout(comboTimer);
    comboReward = undefined;
    banner = '';
    pauseHint = '';
    cheer = 0;
    record = false;
    badges = [];
    earned = 0;
    evidence.events = [];
    attemptAt = Date.now();
    attemptId = crypto.randomUUID();
    run = new RainRun(game, evidence.keys, evidence.seed);
    render();
    phase = 'ready';
  }

  /** 重来会重置已经开始的掉落过程，仍按原规则确认。 */
  function requestRestart(source: 'bar' | 'pause') {
    if (!loaded || !canOpenRestart({ rest: app.rest, phase }) || restartOpen) return;
    if (!hasRainAction({ elapsed, eventCount: evidence.events.length, score, missed })) {
      resetRainState();
      return;
    }
    if (phase === 'run') {
      closeWindow();
      phase = 'paused';
      last = undefined;
      cancelAnimationFrame(raf);
    }
    restartFromPause = source === 'pause';
    restartError = '';
    restartOpen = true;
  }

  function cancelRestart() {
    restartOpen = false;
    restartError = '';
    if (!restartFromPause) void start();
  }

  async function confirmRestart() {
    restartError = '';
    const oldId = attemptId;
    try {
      await repo.clearRainDraft(saveKey, oldId);
      await repo.discardIncompleteAttempt(oldId, saveKey);
    } catch {
      restartError = '清理刚才这局记录失败，请再试一次。';
      return;
    }
    restartEpoch++;
    restartOpen = false;
    resetRainState();
  }

  async function end(exit = false) {
    if (app.rest || phase === 'saving' || phase === 'over') return;
    if (phase === 'run') closeWindow();
    cancelAnimationFrame(raf);
    // 没有输入也可能自然耗尽爱心。允许再玩，跳过计局、成绩和奖励。
    if (!participated) {
      phase = 'over';
      return;
    }
    const myEpoch = restartEpoch;
    exitAfterSave = exit;
    phase = 'saving';
    try {
      ({
        record,
        badges,
        coins: earned,
      } = await app.saveGame(
        game.id,
        attemptAt,
        elapsed,
        score,
        level,
        attemptId,
        maxCombo,
        evidence,
        activeIntervals,
        saveKey,
      ));
      if (restartEpoch !== myEpoch) return;
      app.gamesInRow++;
      phase = 'over';
      if (exit) app.route = { name: 'games' };
    } catch {
      if (restartEpoch !== myEpoch) return;
      phase = 'saveError';
    }
  }

  /** 同一模拟步只记录一次有效键盘事件。 */
  function press(key: string) {
    if (
      evidence.events.length >= 1500 ||
      (evidence.events.at(-1)?.[0] ?? -RAIN_STEP) + RAIN_STEP > run.elapsed
    )
      return;
    const before = run.level;
    evidence.events.push([run.elapsed, key]);
    const result = run.press(key);
    render();
    if (result === 'wrong') beep('bad');
    if (result === 'part') beep('ok', combo);
    if (result === 'hit') {
      const bonus = RAIN_COMBO_BONUS[combo];
      beep('ok', combo);
      if (bonus) {
        comboReward = { at: run.cleared, bonus };
        clearTimeout(comboTimer);
        comboTimer = setTimeout(() => (comboReward = undefined), 1000);
      }
      if (level > before) {
        cheer++;
        const m = MEDALS.find((x) => x.level === level);
        say(
          m
            ? `第 ${level} 关！拿到${{ 3: '铜', 6: '银', 10: '金' }[m.level]}牌`
            : `第 ${level} 关！`,
        );
      }
      if (!run.ended) app.restAt(() => pause(''), start);
    }
  }

  function onInput(i: KeyInput) {
    if (app.rest || restartOpen) return;
    if (phase === 'run') {
      const reason = rainPauseHint(i);
      if (reason !== undefined) {
        void pause(reason);
        return;
      }
    }
    if ((phase === 'ready' || phase === 'paused') && (i.type === 'ime' || i.type === 'caps'))
      pauseHint = rainPauseHint(i) ?? '';
    if (i.type !== 'key') return;
    if (phase === 'ready' || phase === 'paused') {
      if (i.key === ' ' || i.key === 'Enter') return start();
      // 暂停时再按 Escape 仍保留本局，准备页可以直接返回大厅。
      if (i.key === 'Escape' && phase === 'ready') app.route = { name: 'games' };
      return;
    }
    if (phase === 'over') {
      if (i.key === ' ') app.route = { name: 'rain', mode: game.id };
      else if (i.key === 'Enter') app.route = { name: 'lesson', lessonId: app.currentLesson.id };
      else if (i.key === 'Escape') app.route = { name: 'games' };
      return;
    }
    if (phase !== 'run') return;
    if (!/^[!-~]$/.test(i.key)) return;
    press(game.id === 'letters' ? i.key.toLowerCase() : i.key);
    if (missed >= RAIN_LIVES) void end();
  }

  onMount(() => {
    let live = true;
    const mountEpoch = restartEpoch;
    void repo
      .loadRainDraft(saveKey)
      .then((draft) => {
        // 旧版本只经过计时也会存档，忽略这种空局，避免每次进来都提示续玩。
        if (!live || restartEpoch !== mountEpoch || !draft || !rainHasInput(draft.evidence)) return;
        run = new RainRun(game, draft.evidence.keys, draft.evidence.seed);
        for (const [at, key] of draft.evidence.events) {
          run.advance(at);
          run.press(key);
        }
        run.advance(draft.elapsed);
        Object.assign(evidence, draft.evidence);
        attemptAt = draft.startedAt;
        attemptId = draft.runId;
        activeIntervals = initialActive(draft.activeIntervals, draft.startedAt, draft.elapsed);
        clock = draft.elapsed;
        phase = 'paused';
        render();
      })
      .catch(() => {})
      .finally(() => {
        if (!live) return;
        loaded = true;
        // 读到存档时进入暂停页，让孩子看到续玩提示再开始
        if (startPending && phase !== 'paused') void start();
        startPending = false;
      });
    const onHide = () => {
      if (phase === 'run') void pause('');
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') onHide();
    };
    window.addEventListener('pagehide', onHide);
    document.addEventListener('visibilitychange', onVisibility);
    // 大小写雨要打大写，Caps Lock 开着也照常玩
    const detach = attachKeyboard(onInput, {
      capsMatters: game.id !== 'caps' && game.id !== 'letters',
      // 游戏进行时先接收答题字符，避免触发网页快捷搜索。
      answerTarget: () => (phase === 'run' && !restartOpen && !app.rest ? screen : undefined),
    });
    return () => {
      live = false;
      window.removeEventListener('pagehide', onHide);
      document.removeEventListener('visibilitychange', onVisibility);
      detach();
      cancelAnimationFrame(raf);
      clearTimeout(comboTimer);
    };
  });
</script>

<section
  class="screen on"
  id="rain"
  inert={phase !== 'run' || restartOpen}
  bind:this={screen}
  tabindex="-1"
>
  <div class="pbar pagecol">
    <div class="rain-nav">
      <button type="button" class="cap btn small" onclick={leaveGame}>
        {exitLabel}
      </button>
      <button
        type="button"
        class="cap btn small"
        disabled={phase !== 'run' || !!app.rest}
        onclick={() => void pause('')}
      >
        暂停
      </button>
      <button
        type="button"
        class="cap btn small desktop-restart"
        disabled={!loaded || !canOpenRestart({ rest: app.rest, phase })}
        onclick={() => requestRestart('bar')}
      >
        这局重来
      </button>
    </div>
    <div class="title rain-title">
      <GameEmblem id={game.id} size={34} />
      {game.title}
    </div>
    <div class="spacer"></div>
    <div class="acc level-chip">第 {level} 关</div>
    <div class="acc rain-score">
      得分 {score}
      {#if combo > 0}
        <small class="rain-combo">连对 {combo}</small>
      {/if}
      {#if comboReward}
        {#key comboReward.at}
          <small class="combo-reward" class:flash={!reduced}>连击！ +{comboReward.bonus}</small>
        {/key}
      {/if}
    </div>
    <div class="acc hearts" role="img" aria-label="还剩 {Math.max(0, RAIN_LIVES - missed)} 颗心">
      {#each { length: RAIN_LIVES } as _, i (i)}
        <svg viewBox="0 0 24 24" width="22" height="22" class:lost={i >= RAIN_LIVES - missed}>
          <path
            d="M12 20.5s-8-4.9-8-10.6A4.4 4.4 0 0 1 12 7a4.4 4.4 0 0 1 8 2.9c0 5.7-8 10.6-8 10.6z"
            stroke="#2a2838"
            stroke-width="2.2"
            stroke-linejoin="round"
          />
        </svg>
      {/each}
    </div>
    <div class="acc timer">
      <Icon name="clock" size={18} />{Math.floor(remaining / 60000)}:{String(
        Math.floor((remaining % 60000) / 1000),
      ).padStart(2, '0')}
    </div>
  </div>
  <div
    class="field cap pagecol"
    bind:clientHeight={height}
    style:--g-tint={look.tint}
    style:--g-deep={look.deep}
  >
    {#each drops as d (d.id)}
      <div
        class="drop"
        class:long={d.item.show.length > 1}
        class:lock={d.id === lockId}
        style:left="{d.x}%"
        style:transform="translate(-50%, {(d.y * height) / RAIN_HEIGHT}px)"
      >
        {#if d.item.show === d.item.answer && d.typed > 0}
          <span>
            <span class="done">{d.item.show.slice(0, d.typed)}</span>{d.item.show.slice(d.typed)}
          </span>
        {:else}
          <span>{d.item.show}</span>
        {/if}
        {#if level <= 2 && d.item.show !== d.item.answer}
          <small class="answer">{d.item.answer}</small>
        {:else if d.id === lockId}
          <small>
            {d.item.show !== d.item.answer
              ? d.item.answer.slice(0, d.typed) + ' · '
              : ''}接着打这一个
          </small>
        {:else if d.item.show !== d.item.answer && d.typed > 0}
          <small class="done">{d.item.answer.slice(0, d.typed)}</small>
        {:else if d.item.sub}
          <small>{d.item.sub}</small>
        {/if}
      </div>
    {/each}
    {#if banner}<div class="h1 levelup">{banner}</div>{/if}
  </div>
</section>

{#if phase === 'ready' && !restartOpen}
  <div class="veil on">
    <button
      class="cap sheet rain-intro"
      onclick={start}
      use:focusControl
      style:--g-tint={look.tint}
      style:--g-deep={look.deep}
    >
      <span class="intro-head">
        <span class="intro-art"><GameEmblem id={game.id} size={84} /></span>
        <span class="intro-title">
          <span class="h2">{game.title}</span>
          <span class="intro-desc">{game.desc}</span>
        </span>
      </span>
      <span class="rules">
        <span><b class="rule-ic heart">♥</b>前两关只有漏掉才扣心</span>
        <span><b class="rule-ic"><Icon name="clock" size={18} /></b>一局最长 3 分钟</span>
        <span><b class="rule-ic"><Icon name="medal" size={18} /></b>到第 3 / 6 / 10 关拿奖牌</span>
      </span>
      {#if pauseHint}<span class="pause-note" role="status">{pauseHint}</span>{/if}
      {#if best}
        <span class="intro-best">
          <MedalRow level={best.level} size={24} />
          最好成绩：第 {best.level} 关，{best.score} 分
        </span>
      {/if}
      <span class="start-cta">准备好了按 <span class="kbd">空格</span></span>
    </button>
  </div>
{:else if phase === 'paused' && !restartOpen}
  <div class="veil on">
    <div
      class="cap sheet pause-sheet"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rain-pause-title"
    >
      <Mascot cheer={0} size={84} dressed={false} />
      <div class="h2" id="rain-pause-title">{pauseHint || '休息一下'}</div>
      <p class="pause-sub">
        {participated ? '结束后会保存这局成绩，回到游戏大厅。' : '先歇一会儿，随时可以接着玩'}
      </p>
      <div class="pause-actions">
        <button type="button" class="cap btn primary" onclick={start} use:focusControl>
          继续练习
        </button>
        <button type="button" class="cap btn" onclick={() => requestRestart('pause')}>
          这局重来
        </button>
        <button type="button" class="cap btn" onclick={leaveGame}>
          {exitLabel}
        </button>
      </div>
    </div>
  </div>
{:else if phase === 'saving' || phase === 'saveError'}
  <div class="veil on">
    <div class="cap sheet">
      {#if phase === 'saving'}
        <div class="h2" role="status">正在保存本局成绩…</div>
      {:else}
        <div class="h2" role="alert">本局成绩没有保存</div>
        <div class="big">第 {level} 关，得分 {score}</div>
        <div class="actions">
          <button class="cap btn primary" onclick={() => end(exitAfterSave)} use:focusControl>
            重新保存
          </button>
          <button class="cap btn" onclick={() => (app.route = { name: 'games' })}>
            返回游戏大厅
          </button>
        </div>
      {/if}
    </div>
  </div>
{:else if phase === 'over'}
  <div class="veil on">
    <div class="cap sheet score-sheet">
      <Mascot {cheer} size={100} />
      {#if record}<span class="record-chip"><Icon name="trophy" size={16} />新纪录！</span>{/if}
      <h2 class="h2" tabindex="-1" use:focusControl>
        {participated ? `到了第 ${level} 关，得了 ${score} 分` : '这局没有按键，未计入成绩'}
      </h2>
      <div class="over-stats">
        <span><Icon name="flame" size={18} />最高连击 <b>{maxCombo}</b></span>
        {#if earned}<span class="coin">
            <ShellCoin />贝壳币 <b>+{earned}</b>
          </span>{/if}
      </div>
      <MedalRow {level} size={46} />
      <NewBadges {badges} />
      {#if app.gamesInRow >= 2}
        <div class="big">玩得真开心，去上一节课吧？</div>
      {/if}
      <div class="actions">
        <button class="cap btn" onclick={() => (app.route = { name: 'rain', mode: game.id })}>
          再玩一局 <kbd class="shortcut">空格</kbd>
        </button>
        <button class="cap btn" onclick={() => (app.route = { name: 'games' })}>
          换个游戏 <kbd class="shortcut">Esc</kbd>
        </button>
        <button
          class="cap btn primary"
          onclick={() => (app.route = { name: 'lesson', lessonId: app.currentLesson.id })}
        >
          去上课 <kbd class="shortcut">回车</kbd>
        </button>
      </div>
    </div>
  </div>
{/if}

<RestartDialog
  open={restartOpen && !app.rest && phase !== 'saving' && phase !== 'saveError' && phase !== 'over'}
  cancelLabel={restartFromPause ? '回到暂停' : '接着练'}
  error={restartError}
  onCancel={cancelRestart}
  onConfirm={confirmRestart}
/>

<style>
  .rain-title {
    display: inline-flex;
    align-items: center;
    gap: 8px;
  }
  .level-chip {
    padding: 2px 12px;
    border: 2px solid var(--ink);
    border-radius: 99px;
    background: var(--ring);
  }
  .hearts {
    display: inline-flex;
    gap: 2px;
  }
  .hearts path {
    fill: var(--pinky);
  }
  .hearts .lost path {
    fill: var(--card);
  }
  .hearts .lost {
    opacity: 0.45;
  }
  .timer {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }
  .field {
    background:
      radial-gradient(60% 40% at 50% 0%, #ffffffb0, transparent 70%),
      linear-gradient(
        180deg,
        color-mix(in srgb, var(--g-tint) 70%, white) 0%,
        var(--sea) 72%,
        var(--sea-2) 100%
      );
  }
  .field::after {
    content: '';
    position: absolute;
    inset: auto 0 0;
    height: 46px;
    background:
      radial-gradient(30px 16px at 30px 46px, #7fc4de 98%, transparent) repeat-x 0 0 / 60px 46px,
      radial-gradient(30px 16px at 30px 46px, #9fd7ea 98%, transparent) repeat-x 30px -10px / 60px
        46px;
    pointer-events: none;
  }
  .rain-intro {
    width: min(560px, calc(100vw - 24px));
    max-width: none;
    gap: 18px;
    padding: 0 0 26px;
    overflow: hidden;
    cursor: pointer;
    background: var(--card);
  }
  .intro-head {
    display: flex;
    align-items: center;
    gap: 18px;
    width: 100%;
    padding: 22px 28px;
    border-bottom: var(--bw) solid var(--ink);
    background: linear-gradient(
      160deg,
      var(--g-tint),
      color-mix(in srgb, var(--g-tint) 50%, white)
    );
    text-align: left;
  }
  .intro-art {
    display: grid;
    place-items: center;
    flex: none;
    width: 112px;
    height: 112px;
    border: var(--bw) solid var(--ink);
    border-radius: 50%;
    background: var(--card);
    box-shadow: 0 5px 0 var(--ink);
  }
  .intro-title {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .intro-title .h2 {
    font-size: 40px;
    line-height: 1.1;
  }
  .intro-desc {
    font-size: 18px;
    font-weight: 700;
  }
  .rules {
    display: flex;
    flex-direction: column;
    gap: 8px;
    width: 100%;
    padding: 0 28px;
    text-align: left;
    font-size: 17px;
    font-weight: 700;
  }
  .rules > span {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .rule-ic {
    display: grid;
    place-items: center;
    flex: none;
    width: 32px;
    height: 32px;
    border: 2px solid var(--ink);
    border-radius: 10px;
    background: var(--paper-2);
  }
  .rule-ic.heart {
    color: var(--bad);
    font-size: 18px;
  }
  .pause-note,
  .intro-best {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 4px 14px 4px 8px;
    border-radius: 99px;
    background: var(--paper);
    color: var(--ink-soft);
    font-weight: 700;
  }
  .start-cta {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    font-size: 22px;
    font-weight: 800;
  }
  .start-cta .kbd {
    padding: 4px 44px;
    background: var(--g-deep);
    color: #fff;
    animation: nudge 1.4s ease-in-out infinite;
  }
  @keyframes nudge {
    50% {
      transform: translateY(2px);
      box-shadow: 0 1px 0 var(--ink);
    }
  }
  .record-chip {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 4px 12px;
    border: 2px solid var(--ink);
    border-radius: 99px;
    background: var(--ring);
    font-weight: 800;
  }
  .over-stats {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 10px;
  }
  .over-stats span {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 5px 14px;
    border-radius: 99px;
    background: var(--paper);
    font-weight: 700;
    color: var(--ink-soft);
  }
  .over-stats b {
    font-family: var(--f-num);
    font-size: 18px;
    color: var(--ink);
  }
  .over-stats .coin {
    color: #815108;
  }
  @media (prefers-reduced-motion: reduce) {
    .start-cta .kbd {
      animation: none;
    }
  }
  .field .drop.lock {
    outline: 3px solid var(--ink);
    background: #fff1a6;
    z-index: 2;
  }
  .answer {
    color: var(--ink);
    font-weight: 800;
  }
  .field .drop.lock small {
    color: var(--ink);
  }
  .rain-combo {
    font-weight: 800;
    color: var(--ink-soft);
  }
  .rain-score {
    position: relative;
  }
  .combo-reward {
    position: absolute;
    top: 100%;
    left: 0;
    z-index: 1;
    white-space: nowrap;
    pointer-events: none;
    color: var(--ink);
    background: #ffe5a0;
    border-radius: 8px;
    padding: 1px 5px;
  }
  .combo-reward.flash {
    animation: combo-flash 320ms ease-out both;
  }
  @keyframes combo-flash {
    from {
      transform: scale(0.85);
      opacity: 0.45;
    }
    45% {
      transform: scale(1.1);
    }
  }
  .score-sheet {
    max-width: min(760px, 100%);
  }
  .score-sheet .actions {
    flex-wrap: wrap;
    justify-content: center;
  }
  h2:focus {
    outline: none;
  }
  .rain-nav {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }
  .rain-nav .btn {
    min-height: 40px;
  }
  .pause-sheet {
    width: min(440px, calc(100vw - 24px));
    gap: 10px;
  }
  .pause-sheet .h2 {
    font-size: 32px;
  }
  .pause-sub {
    margin: 0 0 8px;
    color: var(--ink-soft);
    font-size: 17px;
    font-weight: 700;
  }
  .pause-actions {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
    width: 100%;
  }
  .pause-actions .btn {
    min-height: 46px;
    justify-content: center;
    font-size: 18px;
  }
  .pause-actions .primary {
    grid-column: 1 / -1;
    min-height: 54px;
    font-size: 21px;
  }
  @media (max-width: 700px) {
    .desktop-restart {
      display: none;
    }
    .pbar {
      flex-wrap: wrap;
      gap: 8px;
    }
  }
</style>
