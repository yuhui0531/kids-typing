<!-- 贝壳任务只采集键盘输入，计时和持久化由活动外壳提供。by AI.Coding -->
<script lang="ts">
  import { attachKeyboard, type KeyInput } from '../../input/keyboard';
  import { beep } from '../../audio/sound';
  import { onMount } from 'svelte';
  import { SHELL_MS, sortShells, type ShellTask } from './logic';
  import type { ActivityViewProps, Json } from '../types';

  let { task, elapsedMs, paused, checkpoint, update, finish }: ActivityViewProps = $props();
  const shell = $derived(task as ShellTask);
  let sorted = $derived(sortShells(shell, checkpoint ?? [], Math.min(elapsedMs, SHELL_MS)));
  let message = $state('');
  const target = $derived(shell.targets[sorted?.index ?? 0]);
  const seconds = $derived(Math.max(0, Math.ceil((SHELL_MS - elapsedMs) / 1000)));

  /** 只记录英文字母，同一时刻的重复按键不进入证据。 */
  function onInput(input: KeyInput) {
    if (paused || !target || elapsedMs >= SHELL_MS) return;
    if (input.type === 'ime' || input.type === 'caps') {
      message = '请切回英文小写。';
      return;
    }
    if (
      input.type !== 'key' ||
      !/^[a-z]$/.test(input.key) ||
      (document.activeElement instanceof HTMLElement &&
        document.activeElement.matches('input, textarea'))
    )
      return;
    const events = (checkpoint ?? []) as [number, string][];
    const at = Math.floor(elapsedMs);
    if (events.length >= 250 || at - (events.at(-1)?.[0] ?? -40) < 40) return;
    const next: Json = [...events, [at, input.key]];
    const correct = input.key === target;
    message = correct ? '' : '看看贝壳上的字母，再按一次。';
    beep(correct ? 'ok' : 'bad');
    if (correct && sorted?.index === shell.targets.length - 1) finish(next);
    else update(next, correct);
  }

  onMount(() => attachKeyboard(onInput, { capsMatters: true }));

  $effect(() => {
    if (elapsedMs >= SHELL_MS && !paused) finish(checkpoint ?? []);
  });
</script>

<div class="shell-game cap">
  <div class="timer">还剩 {seconds} 秒</div>
  <p>按贝壳上的字母，把它放进盒子。</p>
  <div class="shell cap" aria-label={target ? `当前贝壳 ${target.toUpperCase()}` : '全部收好'}>
    {target?.toUpperCase() ?? '✓'}
  </div>
  <div class="boxes">
    {#each shell.keys as letter (letter)}
      {@const n = sorted?.boxes.get(letter) ?? 0}
      <div class="cap box" class:full={n === 10}>
        <kbd>{letter.toUpperCase()}</kbd>
        <progress max="10" value={n} aria-label={`${letter.toUpperCase()} 盒`}></progress>
        <strong>{n} / 10</strong>
      </div>
    {/each}
  </div>
  <p class="hint" role="status">{message}</p>
</div>

<style>
  .shell-game {
    background: #d9f5f2;
    width: min(560px, calc(100vw - 44px));
    padding: 20px;
  }
  .timer {
    color: var(--ink-soft);
    font-weight: bold;
  }
  .shell {
    background: #ffdcaa;
    font: 700 76px/1.2 var(--font-typing, monospace);
    padding: 12px 26px;
    margin: 10px auto 26px;
    border-radius: 46% 46% 25% 25%;
    width: max-content;
  }
  .boxes {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
  }
  .box {
    background: var(--card);
    padding: 12px;
    display: grid;
    gap: 6px;
    justify-items: center;
  }
  .box.full {
    background: #d5eeac;
  }
  progress {
    width: 100%;
    accent-color: #277b6b;
  }
  .hint {
    min-height: 1.4em;
    margin-bottom: 0;
  }
</style>
