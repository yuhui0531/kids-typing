<!-- 中文课：用输入法打汉字。聚焦一个输入框，按上屏的字逐字比对（整词上屏也行）；按错就停，选对才前进 -->
<script lang="ts">
  import { onMount } from 'svelte';
  import { SvelteSet } from 'svelte/reactivity';
  import { Session } from '../../engine/session';
  import { beep, unlockAudio } from '../../audio/sound';
  import type { Lesson } from '../../content/lessons';
  import { app } from '../state.svelte';
  import StatsBar from '../components/StatsBar.svelte';
  import Mascot from '../components/Mascot.svelte';

  let { lesson }: { lesson: Lesson } = $props();

  // svelte-ignore state_referenced_locally
  const L = lesson;
  // 每次随机出题
  const g = L.gen?.();
  const words = g?.ime ?? L.ime!;
  const text = g?.text ?? L.text;
  /** 每个词在 text 里的起点 */
  const starts = words.map((_, i) => words.slice(0, i).reduce((n, w) => n + w.hanzi.length, 0));
  /** 英文标点 → 中文标点（输入法在英文标点模式时也算对） */
  const FULL: Record<string, string> = { ',': '，', '.': '。', '?': '？', '!': '！' };
  const PUNCT_KEY: Record<string, string> = { '，': ',', '。': '.', '？': '?', '！': '!' };

  const session = new Session(text);
  const startedAt = Date.now();
  let sessionId: number | undefined;
  let saving: Promise<unknown> = Promise.resolve();

  let phase = $state<'ready' | 'run' | 'paused' | 'done'>('ready');
  let v = $state(0);
  let now = $state(performance.now());
  const missed = new SvelteSet<number>();
  let box = $state<HTMLInputElement>();
  let composing = false;
  let tip = $state('');
  let cheer = $state(0);

  const after = <T,>(_: number, x: T) => x;
  const cursor = $derived(after(v, session.cursor));
  const curWord = $derived(starts.findLastIndex((s) => s <= cursor));
  const accuracy = $derived(cursor === 0 ? null : (cursor - missed.size) / cursor);
  const seconds = $derived(after(v, Math.floor(session.activeMs(now) / 1000)));

  function save() {
    if (session.cursor === 0) return saving;
    const summary = session.summary(performance.now());
    saving = saving
      .then(() =>
        app.save({ sessionId, kind: 'lesson', refId: L.id, startedAt, summary, newObs: [] }),
      )
      .then((id) => (sessionId = id as number | undefined))
      .catch(() => {});
    return saving;
  }

  function start() {
    unlockAudio();
    if (phase === 'paused') session.resume(performance.now());
    phase = 'run';
    v++;
    box?.focus();
  }

  function pause() {
    if (phase !== 'run') return;
    session.pause(performance.now());
    phase = 'paused';
    void save();
  }

  async function finish() {
    phase = 'done';
    const summary = session.summary(performance.now());
    await saving;
    app.practiceMs += summary.activeMs;
    const result = await app.finishLesson(L, summary, { sessionId, startedAt, newObs: [] });
    app.route = { name: 'result', result };
  }

  /** 处理上屏的文字：逐字比对，遇到错字就停（后面的字丢掉，重新选） */
  function commit(s: string) {
    if (phase !== 'run') return;
    for (const raw of s) {
      if (raw === ' ' || raw === '\n') continue;
      if (/[a-z]/i.test(raw)) {
        tip = '请切换到中文输入法';
        return;
      }
      const res = session.press(FULL[raw] ?? raw, performance.now());
      if (res.type === 'ignored' || res.type === 'backspaceHint') continue;
      v++;
      if (res.type === 'wrong') {
        if (res.firstMiss) missed.add(res.index);
        beep('bad');
        tip = '这个字不对，再选一次';
        return;
      }
      tip = '';
      beep('ok');
      if (res.combo % 10 === 0) cheer++;
      if (res.done) return void finish();
    }
  }

  function take() {
    if (!box || composing) return;
    const s = box.value;
    box.value = '';
    if (s) commit(s);
  }

  onMount(() => {
    const tick = setInterval(() => (now = performance.now()), 200);
    const onKey = (e: KeyboardEvent) => {
      if (phase !== 'run' && (e.key === 'Enter' || e.key === ' ') && !e.isComposing) {
        e.preventDefault();
        start();
      }
    };
    const onVis = () => document.visibilityState === 'hidden' && pause();
    const onHide = () => void save();
    window.addEventListener('keydown', onKey);
    window.addEventListener('blur', pause);
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pagehide', onHide);
    return () => {
      clearInterval(tick);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('blur', pause);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pagehide', onHide);
    };
  });

  async function back() {
    if (phase !== 'done') await save();
    app.route = { name: 'map' };
  }
</script>

<section class="screen on" id="practice">
  <StatsBar
    title="{L.id}  {L.title}"
    progress={cursor / text.length}
    {accuracy}
    {seconds}
    sound={app.profile?.settings.sound ?? true}
    onBack={back}
    onSound={() => app.setSoundOn(!app.profile?.settings.sound)}
  />
  <div class="stage">
    <Mascot {cheer} size={88} />
    <div class="bubble">
      {#if tip}
        {tip}
      {:else if words[curWord]?.pinyin}
        打 <b>{words[curWord]!.pinyin.replaceAll(' ', '')}</b>，按空格选字
      {:else if words[curWord]}
        按 <b>{PUNCT_KEY[words[curWord]!.hanzi]}</b> 打出「{words[curWord]!.hanzi}」
      {:else}
        真棒！
      {/if}
    </div>
  </div>
  <div class="ime-text">
    {#each words as w, i (i)}
      <span class="w" class:cur={i === curWord}>
        <small>{w.pinyin || ' '}</small>
        <span>
          {#each [...w.hanzi] as c, j (j)}
            {@const k = starts[i]! + j}
            <b class:ok={k < cursor && !missed.has(k)} class:miss={k < cursor && missed.has(k)}>
              {c}
            </b>
          {/each}
        </span>
      </span>
    {/each}
  </div>
  <input
    class="cap ime-box"
    bind:this={box}
    placeholder="在这里打字"
    autocomplete="off"
    autocapitalize="off"
    spellcheck="false"
    oncompositionstart={() => (composing = true)}
    oncompositionend={() => {
      composing = false;
      take();
    }}
    oninput={take}
  />
  <div class="muted">用中文输入法打拼音，按空格或数字键选字。整个词一起打也可以。</div>
</section>

{#if phase === 'ready' || phase === 'paused'}
  <div class="veil on">
    <button class="cap sheet" onclick={start}>
      <div class="h2">{phase === 'ready' ? '用输入法打汉字' : '休息一下 ☕'}</div>
      <div class="big">
        {#if phase === 'ready'}
          先打开<b>中文输入法</b>，<br />准备好了按回车，或点这里
        {:else}
          点这里继续
        {/if}
      </div>
    </button>
  </div>
{/if}
