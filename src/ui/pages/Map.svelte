<!-- 课程地图：每个单元一座岛；空格 / 回车 = 继续上课 -->
<script lang="ts">
  import { buildDrill, weakKeys } from '../../engine/adaptive';
  import { daysPracticed, GOAL_MINUTES, today, weekMinutes } from '../../engine/goal';
  import { isCleared } from '../../engine/progress';
  import { LESSONS, materialFor } from '../../content/lessons';
  import { GAMES } from '../../content/games';
  import { unlockAudio } from '../../audio/sound';
  import { app } from '../state.svelte';
  import Avatar from '../components/Avatar.svelte';
  import GoalRing from '../components/GoalRing.svelte';

  const ISLES = [
    { name: '入门岛', sub: '坐姿和手型' },
    { name: '基准键岛', sub: 'ASDF JKL;' },
    { name: '上排岛', sub: 'QWERTYUIOP' },
    { name: '下排岛', sub: 'ZXCVBNM,./' },
    { name: '大写岛', sub: 'Shift + 字母' },
    { name: '数字岛', sub: '1234567890' },
    { name: '标点岛', sub: `? ! ' " - :` },
    { name: '句子岛', sub: '短句和短段落' },
    { name: '拼音岛', sub: '连着打、难拼的音' },
    { name: '英语岛', sub: '单词和句子' },
    { name: '中文岛', sub: '用输入法打汉字' },
  ];
  /** 一屏放 4 座岛 */
  const PER_PAGE = 4;
  const pages = Math.ceil(ISLES.length / PER_PAGE);
  const POS = [
    [32, 10],
    [68, 23],
    [34, 36],
    [66, 49],
    [34, 62],
    [66, 75],
    [42, 89],
  ];

  const now = Date.now();
  const goal = $derived(today(app.sessions, now));
  const week = $derived(weekMinutes(app.sessions, now));
  const cur = $derived(app.currentLesson);
  let page = $state(Math.floor(app.currentLesson.unit / PER_PAGE));
  // 弱项加练：U1 完成后开放
  const drillOpen = $derived(isCleared(app.progress['1-6']));
  const unlockedGames = $derived(
    GAMES.filter((g) => isCleared(app.progress[g.unlockAfter])).length,
  );
  const weak = $derived(weakKeys(app.keyStats, app.learnedKeys, 2));

  function startLesson(id: string) {
    unlockAudio();
    app.route = { name: 'lesson', lessonId: id };
  }
  function startDrill() {
    unlockAudio();
    const learned = app.learnedKeys;
    const d = buildDrill(app.keyStats, learned, materialFor(learned), 90);
    if (d.text) app.route = { name: 'drill', text: d.text, weak: d.weak };
  }
  function onkeydown(e: KeyboardEvent) {
    if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
      e.preventDefault();
      startLesson(cur.id);
    }
  }
</script>

<svelte:window {onkeydown} />

<section class="screen on" id="map">
  <div class="top">
    <button class="cap me" onclick={() => (app.route = { name: 'profiles' })}>
      <Avatar name={app.profile!.avatar} size={46} />{app.profile!.name ?? ''}
    </button>
    <div class="cap goal">
      <GoalRing minutes={goal.minutes} goal={GOAL_MINUTES} met={goal.met} />
      <div class="t">
        <b>{goal.met ? '今天的目标完成啦！' : `今天目标：上 1 节课或练 ${GOAL_MINUTES} 分钟`}</b><br
        />本周练了
        {daysPracticed(week)} 天
        <div class="week">
          {#each week as m, i (i)}<i class:y={m > 0}></i>{/each}
        </div>
      </div>
    </div>
    <div class="spacer"></div>
    <button class="cap btn small" onclick={() => (app.route = { name: 'progress' })}>
      📈 我的进步
    </button>
    <button class="cap parent" title="家长区" onclick={() => (app.route = { name: 'parent' })}>
      🔒
    </button>
  </div>
  <div class="sea">
    <div class="isles">
      {#each ISLES.slice(page * PER_PAGE, (page + 1) * PER_PAGE) as isle, i (isle.name)}
        {@const u = page * PER_PAGE + i}
        {@const ls = LESSONS.filter((l) => l.unit === u)}
        {@const locked = !app.isUnlocked(ls[0]!.id)}
        <div class="isle" class:lock={locked}>
          <div class="name">{locked ? '🔒 ' : ''}{isle.name}</div>
          <div class="sub">{isle.sub}</div>
          <div class="nodes">
            {#each ls as l, j (l.id)}
              {@const p = app.progress[l.id]}
              {@const open = app.isUnlocked(l.id)}
              {@const isCur = l.id === cur.id}
              <button
                class="node"
                class:done={!isCur && isCleared(p)}
                class:cur={isCur}
                class:lock={!open}
                class:quiz={l.kind === 'quiz'}
                style:left="{POS[j]![0]}%"
                style:top="{POS[j]![1]}%"
                disabled={!open}
                title={l.title}
                onclick={() => startLesson(l.id)}
              >
                {l.kind === 'quiz' ? '考' : l.id}
                {#if p?.stars && l.kind !== 'guide'}
                  <span class="st">{'★'.repeat(p.stars)}{'☆'.repeat(3 - p.stars)}</span>
                {/if}
                {#if p?.provisional}<span class="redo">待回炉</span>{/if}
                {#if isCur}<span class="go">点我或按空格</span>{/if}
              </button>
            {/each}
          </div>
        </div>
      {/each}
    </div>
    {#if page > 0}
      <button class="cap btn small turn prev" onclick={() => page--}>← 前面的岛</button>
    {/if}
    {#if page < pages - 1}
      <button class="cap btn small turn next" onclick={() => page++}>后面的岛 →</button>
    {/if}
    <div class="dock">
      {#if drillOpen && weak.length}
        <button class="cap btn sun" onclick={startDrill}>
          🎯 今日加练<span class="hint">
            {weak.map((k) => k.toUpperCase()).join(' 和 ')} 有点调皮，来练练？
          </span>
        </button>
      {/if}
      <button class="cap btn primary" onclick={() => startLesson(cur.id)}>
        ▶ 继续上课<span class="hint">{cur.id} · {cur.title}</span>
      </button>
      {#if app.learnedKeys.length > 1}
        <button
          class="cap btn"
          style="background:var(--pinky);color:#fff"
          onclick={() => {
            unlockAudio();
            app.route = { name: 'games' };
          }}
        >
          🎮 游戏<span class="hint">{unlockedGames} 种玩法，一局 3 分钟</span>
        </button>
      {/if}
    </div>
  </div>
</section>
