<!-- 结算页：星星、成绩、新解锁；空格 = 主按钮，R = 再练一次 -->
<script lang="ts">
  import { buildDrill } from '../../engine/adaptive';
  import { LESSONS, materialFor } from '../../content/lessons';
  import { app, type LessonResult, type Route } from '../state.svelte';
  import Mascot from '../components/Mascot.svelte';
  import Stars from '../components/Stars.svelte';
  import NewBadges from '../components/NewBadges.svelte';
  import Icon from '../components/Icon.svelte';

  let { result }: { result: LessonResult } = $props();

  // svelte-ignore state_referenced_locally
  const res = result;
  const nextLessonId = res.nextLessonId;
  const lesson = LESSONS.find((l) => l.id === (res.lessonId ?? res.rescueFor));
  const s = res.summary;
  const secs = Math.round(s.activeMs / 1000);
  const time = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;

  const headline =
    res.kind === 'drill'
      ? '加练完成！'
      : res.needRescue
        ? lesson?.ime
          ? '先练练刚才选错的字词'
          : '这课有点难，先练练弱键'
        : res.stars === 3 && s.accuracy >= 1
          ? '太棒了，满分！'
          : ['差一点点，再来一次！', '过关啦！', '真厉害！', '太棒了，三颗星！'][res.stars]!;

  function rescueDrill(): Route {
    if (lesson?.ime) {
      const ime = res.retryWords?.length ? res.retryWords : lesson.ime;
      return {
        name: 'drill',
        ime,
        text: ime.map((w) => w.hanzi).join(''),
        weak: [],
        rescueFor: lesson.id,
      };
    }
    const d = buildDrill(app.keyStats, lesson!.learned, materialFor(lesson!.learned), 60);
    // 没有错误记录时，就练这课的新键
    const weak = d.weak.length ? d.weak : lesson!.newKeys.length ? lesson!.newKeys : ['f', 'j'];
    const text =
      d.text ||
      weak
        .map((k) => `${k}${k}${k} ${k}f${k} ${k}j${k}`)
        .join(' ')
        .repeat(3)
        .trim();
    return { name: 'drill', text, weak, rescueFor: lesson!.id };
  }

  const primary: { label: string; go: () => Route } = res.needRescue
    ? { label: '去加练 →', go: rescueDrill }
    : res.kind === 'lesson' && !res.passed
      ? { label: '↻ 再来一次', go: () => ({ name: 'lesson', lessonId: lesson!.id }) }
      : nextLessonId
        ? {
            label: `下一课 ${nextLessonId} →`,
            go: () => ({ name: 'lesson', lessonId: nextLessonId }),
          }
        : { label: '回地图', go: () => ({ name: 'map' }) };
  const retry: Route | undefined =
    res.kind === 'lesson' && res.passed ? { name: 'lesson', lessonId: lesson!.id } : undefined;

  function onkeydown(e: KeyboardEvent) {
    if (e.repeat) return;
    if (e.key === ' ' || e.key === 'Enter') {
      if (e.target instanceof HTMLButtonElement) return;
      e.preventDefault();
      app.route = primary.go();
    } else if ((e.key === 'r' || e.key === 'R') && retry) app.route = retry;
    else if (e.key === 'Escape') app.route = { name: 'map' };
  }
</script>

<svelte:window {onkeydown} />

<section class="screen on" id="result">
  <div class="cap rcard">
    <div class="rmascot"><Mascot cheer={res.passed ? 1 : 0} size={150} /></div>
    <div class="h1">{headline}</div>
    {#if res.kind === 'lesson'}<Stars n={res.stars} />{/if}
    <div class="tiles">
      <div class="cap tile">
        <div class="v">{Math.round(s.accuracy * 100)}%</div>
        <div class="l">准确率</div>
      </div>
      <div class="cap tile">
        <div class="v">{Math.round(res.inputMode === 'ime' ? s.cpm : s.wpm)}</div>
        <div class="l">{res.inputMode === 'ime' ? '每分钟字数' : '每分钟单词'}</div>
      </div>
      <div class="cap tile">
        <div class="v">{s.maxCombo}</div>
        <div class="l">最多连对</div>
      </div>
      <div class="cap tile">
        <div class="v">{time}</div>
        <div class="l">用时</div>
      </div>
    </div>
    {#if res.unlocked}
      <div class="cap unlock">
        <div class="unlock-id">{res.unlocked.id}</div>
        <div><b>新关卡解锁！</b><br />{res.unlocked.title}</div>
      </div>
    {/if}
    <NewBadges badges={res.badges ?? []} />
    {#if res.rescueFor}
      <div class="muted">可以往后走了，以后记得回来重练 {res.rescueFor}</div>
    {/if}
    {#if res.saveNotice}<p role="status">{res.saveNotice}</p>{/if}
    <div role="status" class="cloud" class:ok={!app.pending}>
      <Icon name={app.pending ? 'cloud' : 'check'} size={16} />
      {!app.pending
        ? '成绩已存到云端'
        : app.syncState === 'error'
          ? '成绩已保存在本机，稍后重试上传'
          : app.online
            ? '正在上传成绩…'
            : '没有网络，联网后会自动上传'}
    </div>
    <div class="actions">
      {#if primary.label !== '回地图'}
        <button class="cap btn" onclick={() => (app.route = { name: 'map' })}>回地图</button>
      {/if}
      {#if retry}
        <button class="cap btn" onclick={() => (app.route = retry)}>
          ↻ 再练一次 <kbd class="shortcut">R</kbd>
        </button>
      {/if}
      <button class="cap btn primary" onclick={() => (app.route = primary.go())}>
        {primary.label} <kbd class="shortcut">空格</kbd>
      </button>
    </div>
  </div>
</section>
