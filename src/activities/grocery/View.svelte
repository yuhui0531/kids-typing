<!-- 潮汐杂货铺界面：四档货架解锁、海岛顾客订单、装袋进度与拼音/英文模式切换。 -->
<script lang="ts">
  import { onMount } from 'svelte';
  import { prefersReducedMotion } from 'svelte/motion';
  import { attachKeyboard, type KeyInput } from '../../input/keyboard';
  import { fingerFor, fingerIdFor, fingerName, keyFor } from '../../engine/fingers';
  import { beep } from '../../audio/sound';
  import { SHELVES } from '../../content/packs/grocery';
  import { app } from '../../ui/state.svelte';
  import type { ActivityViewProps, Json } from '../types';
  import {
    activeOrder,
    GROCERY_MS,
    GROCERY_ORDERS,
    groceryParamsFor,
    replayGrocery,
    type GroceryKeyEvent,
    type GroceryLang,
    type GroceryTask,
  } from './logic';

  let { task, elapsedMs, paused, checkpoint, update, finish }: ActivityViewProps = $props();
  const groceryTask = $derived(task as GroceryTask);
  const events = $derived((Array.isArray(checkpoint) ? checkpoint : []) as GroceryKeyEvent[]);
  const replayed = $derived(replayGrocery(groceryTask, events, Math.min(elapsedMs, GROCERY_MS)));
  const order = $derived(replayed ? activeOrder(groceryTask, replayed) : undefined);
  const currentLine = $derived(order?.lines[replayed?.lineIndex ?? 0]);
  const charIdx = $derived(replayed?.charIndex ?? 0);
  const expected = $derived(currentLine?.target[charIdx]);
  const expectedTarget = $derived(expected ? keyFor(expected) : undefined);
  const expectedFingerId = $derived(expectedTarget ? fingerIdFor(expectedTarget.code) : undefined);
  const expectedFingerKind = $derived(
    expectedTarget ? fingerFor(expectedTarget.code)?.kind : undefined,
  );
  const seconds = $derived(Math.max(0, Math.ceil((GROCERY_MS - elapsedMs) / 1000)));
  const timePct = $derived(
    Math.max(0, Math.min(100, ((GROCERY_MS - elapsedMs) / GROCERY_MS) * 100)),
  );
  const reducedMotion = $derived(
    app.profile?.settings.animations === false || prefersReducedMotion.current,
  );
  const enUnlocked = $derived(app.activityContext.cleared('9-1'));

  let message = $state('按顾客清单打出「品名 空格 数量」，立刻装袋！');
  let msgKind = $state<'ok' | 'bad' | 'unlock' | 'info'>('info');
  let shake = $state(false);
  let bagPop = $state(false);

  function triggerShake() {
    if (reducedMotion) return;
    shake = false;
    requestAnimationFrame(() => {
      shake = true;
    });
  }

  function triggerBagPop() {
    if (reducedMotion) return;
    bagPop = false;
    requestAnimationFrame(() => {
      bagPop = true;
    });
  }

  function switchLang(lang: GroceryLang) {
    const base = groceryParamsFor(app.activityContext);
    app.route = {
      name: 'activity',
      id: 'grocery',
      params: { ...base, lang } as unknown as Json,
    };
  }

  function onInput(input: KeyInput) {
    if (paused || !order || !currentLine || !expected || elapsedMs >= GROCERY_MS || !replayed)
      return;
    if (
      document.activeElement instanceof HTMLElement &&
      document.activeElement.matches('input, textarea')
    ) {
      return;
    }
    if (input.type === 'ime' || input.type === 'caps') {
      message = '请切换到英文小写输入法来打品名哦。';
      msgKind = 'info';
      return;
    }
    if (input.type !== 'key' || !/^[a-z0-9 ]$/.test(input.key)) return;

    const at = Math.floor(Math.min(elapsedMs, GROCERY_MS));
    const last = events.at(-1)?.[0] ?? -35;
    if (events.length >= 480 || at < last + 35) return;

    const next: Json = [...events, [at, input.key]];
    if (input.key !== expected) {
      message =
        expected === ' '
          ? '品名打完后记得按一下空格，再打数量！'
          : `不对哦，下一个字符是「${expected}」`;
      msgKind = 'bad';
      beep('bad');
      triggerShake();
      update(next, false);
      return;
    }

    const lineDone = charIdx === currentLine.target.length - 1;
    const orderDone = lineDone && replayed.lineIndex === order.lines.length - 1;
    const allDone = orderDone && replayed.orderIndex === GROCERY_ORDERS - 1;

    if (orderDone) {
      const nextRep = replayed.orderWrong <= 1 ? replayed.reputation + 1 : replayed.reputation;
      const unlockedNew = SHELVES.find(
        (s) => s.unlockRep === nextRep && s.tier > replayed.unlockedTier,
      );
      triggerBagPop();
      if (unlockedNew) {
        message = `🎉 口碑暴涨！新货架「${unlockedNew.name}」开门上货啦！`;
        msgKind = 'unlock';
        beep('pop');
      } else {
        message = `${order.customer.name}：${order.customer.thanks}`;
        msgKind = 'ok';
        beep('pop');
      }
    } else if (lineDone) {
      triggerBagPop();
      message = `${currentLine.item.zh} ×${currentLine.qty} 装进纸袋啦！`;
      msgKind = 'ok';
      beep('ok', 20);
    } else {
      message = '装袋中…';
      msgKind = 'info';
      beep('ok');
    }

    if (allDone) finish(next);
    else update(next, orderDone);
  }

  onMount(() => attachKeyboard(onInput, { capsMatters: true }));

  $effect(() => {
    if (elapsedMs >= GROCERY_MS && !paused) finish(events as unknown as Json);
  });
</script>

<div class="shop-wrap cap" class:still={reducedMotion}>
  <header class="top-bar">
    <div class="title-pill">🧺 潮汐杂货铺</div>
    <div class="stats">
      <span class="chip">顾客 {replayed?.served ?? 0} / {GROCERY_ORDERS}</span>
      <span class="chip rep">🌟 口碑 {replayed?.reputation ?? 0}</span>
      <span class="chip score">⭐ {replayed?.score ?? 0}</span>
      {#if enUnlocked}
        <div class="lang-toggle" role="group" aria-label="切换语言模式">
          <button
            type="button"
            class="cap btn small"
            class:primary={groceryTask.lang === 'pinyin'}
            onclick={() => switchLang('pinyin')}
          >
            拼音
          </button>
          <button
            type="button"
            class="cap btn small"
            class:primary={groceryTask.lang === 'en'}
            onclick={() => switchLang('en')}
          >
            英文
          </button>
        </div>
      {/if}
    </div>
  </header>

  <div class="timer-row" aria-label={`剩余 ${seconds} 秒`}>
    <div class="timer-track">
      <div class="timer-fill" class:low={seconds <= 20} style:width="{timePct}%"></div>
    </div>
    <span class="timer-num">⏱ {seconds}s</span>
  </div>

  <!-- 4 档货架灯牌 -->
  <div class="shelves" role="list" aria-label="杂货铺货架">
    {#each SHELVES as shelf (shelf.tier)}
      {@const open = (replayed?.unlockedTier ?? 1) >= shelf.tier}
      <div class="shelf cap" class:open style:--accent={shelf.color} role="listitem">
        <span class="awning" aria-hidden="true"></span>
        <b>{open ? '✨' : '🔒'} {shelf.name}</b>
        <small>{open ? '正在供货' : `口碑 ${shelf.unlockRep} 解锁`}</small>
      </div>
    {/each}
  </div>

  {#if order && currentLine}
    <div class="counter">
      <div class="customer cap">
        <svg viewBox="0 0 80 80" class="avatar-svg" aria-hidden="true">
          <circle cx="40" cy="40" r="34" fill="#d9f2fc" stroke="#2a2838" stroke-width="4" />
          {#if order.customer.id === 'crab'}
            <circle cx="40" cy="46" r="18" fill="#ff7b6b" stroke="#2a2838" stroke-width="3" />
            <circle cx="33" cy="40" r="3" fill="#2a2838" />
            <circle cx="47" cy="40" r="3" fill="#2a2838" />
            <path
              d="M20 34q-6-10 4-14M60 34q6-10-4-14"
              fill="none"
              stroke="#ff7b6b"
              stroke-width="5"
              stroke-linecap="round"
            />
          {:else if order.customer.id === 'turtle'}
            <ellipse
              cx="40"
              cy="48"
              rx="20"
              ry="15"
              fill="#3fbf84"
              stroke="#2a2838"
              stroke-width="3"
            />
            <circle cx="40" cy="34" r="11" fill="#8ce99a" stroke="#2a2838" stroke-width="3" />
            <circle cx="36" cy="32" r="2.5" fill="#2a2838" />
            <circle cx="44" cy="32" r="2.5" fill="#2a2838" />
          {:else if order.customer.id === 'penguin'}
            <ellipse cx="40" cy="46" rx="18" ry="22" fill="#2a2838" />
            <ellipse cx="40" cy="50" rx="11" ry="15" fill="#fff" />
            <polygon points="36,38 44,38 40,44" fill="#ffbe2e" />
            <circle cx="34" cy="34" r="2.5" fill="#fff" />
            <circle cx="46" cy="34" r="2.5" fill="#fff" />
          {:else}
            <circle cx="40" cy="42" r="19" fill="#fffdf8" stroke="#2a2838" stroke-width="3" />
            <circle cx="33" cy="39" r="3" fill="#2a2838" />
            <circle cx="47" cy="39" r="3" fill="#2a2838" />
            <path
              d="M35 48q5 5 10 0"
              fill="none"
              stroke="#ff922b"
              stroke-width="3"
              stroke-linecap="round"
            />
          {/if}
        </svg>
        <div class="cust-info">
          <strong>{order.customer.name}</strong>
          <p>{order.customer.greeting}</p>
        </div>
        <div
          class="bag"
          class:pop={bagPop}
          onanimationend={() => (bagPop = false)}
          aria-label="装袋纸袋"
        >
          <svg viewBox="0 0 64 68" width="54" height="58" aria-hidden="true">
            <path
              d="M22 20a10 10 0 0 1 20 0"
              fill="none"
              stroke="#2a2838"
              stroke-width="4"
              stroke-linecap="round"
            />
            <rect
              x="10"
              y="20"
              width="44"
              height="42"
              rx="8"
              fill="#f3c583"
              stroke="#2a2838"
              stroke-width="3.5"
            />
            <text
              x="32"
              y="47"
              text-anchor="middle"
              font-size="18"
              font-weight="800"
              fill="#2a2838"
            >
              {replayed?.lineIndex ?? 0}/{order.lines.length}
            </text>
          </svg>
          <small>已装袋</small>
        </div>
      </div>

      <div class="order-card cap" class:shake onanimationend={() => (shake = false)}>
        <div class="order-lines">
          {#each order.lines as line, idx (line.item.id)}
            {@const done = idx < (replayed?.lineIndex ?? 0)}
            {@const cur = idx === (replayed?.lineIndex ?? 0)}
            <div class="line-pill" class:done class:cur style:--item-color={line.item.accent}>
              <span class="swatch" aria-hidden="true"></span>
              <b>{line.item.zh}</b>
              <span class="qty-badge">× {line.qty}{line.item.unit}</span>
              <span class="sub-code">{line.target}</span>
              {#if done}<span class="check" aria-hidden="true">✓</span>{/if}
            </div>
          {/each}
        </div>

        <div class="typing-target" aria-label={`请输入 ${currentLine.target}`}>
          {#each [...currentLine.target] as ch, i (i)}
            <span
              class="t-cap"
              class:done={i < charIdx}
              class:cur={i === charIdx}
              class:space={ch === ' '}
            >
              {ch === ' ' ? '␣' : ch}
            </span>
          {/each}
        </div>

        {#if expected && expectedFingerId}
          <div class="guide-row">
            <span class="f-pill {expectedFingerKind ?? ''}">
              用 <b>{fingerName(expectedFingerId)}</b> 按
              <code>{expected === ' ' ? '空格' : expected}</code>
            </span>
            <span class="mode-badge">
              {groceryTask.lang === 'en' ? '英文品名' : '拼音品名'} ·
              {groceryTask.usesDigits ? '数字数量' : '拼音数量词'}
            </span>
          </div>
        {/if}
      </div>
    </div>
  {:else}
    <p role="status">今天 12 位顾客全部服务完啦，正在打烊结算…</p>
  {/if}

  <p
    class="msg"
    class:ok={msgKind === 'ok'}
    class:bad={msgKind === 'bad'}
    class:unlock={msgKind === 'unlock'}
    role="status"
    aria-live="polite"
  >
    {message}
  </p>
</div>

<style>
  .shop-wrap {
    background: linear-gradient(180deg, #fff2d8 0%, #fffdf8 100%);
    width: min(700px, calc(100vw - 32px));
    padding: 18px 20px;
    display: grid;
    gap: 12px;
    text-align: center;
  }
  .top-bar {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
  }
  .title-pill {
    font-family: var(--f-head);
    font-weight: 400;
    font-size: 22px;
  }
  .stats {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }
  .chip {
    background: var(--card);
    border: 2px solid var(--ink);
    border-radius: 999px;
    padding: 3px 10px;
    font-size: 14px;
    font-weight: 700;
  }
  .chip.rep {
    background: #ffe3f0;
  }
  .chip.score {
    background: #fff1b8;
  }
  .lang-toggle {
    display: inline-flex;
    gap: 4px;
  }
  .lang-toggle .btn {
    padding: 4px 10px;
    font-size: 13px;
  }
  .timer-row {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .timer-track {
    flex: 1;
    height: 12px;
    border-radius: 999px;
    background: #f0e3cb;
    border: 2px solid var(--ink);
    overflow: hidden;
  }
  .timer-fill {
    height: 100%;
    background: var(--middle);
    transition: width 0.2s linear;
  }
  .timer-fill.low {
    background: var(--pinky);
  }
  .timer-num {
    font-family: var(--f-num);
    font-weight: 700;
    min-width: 56px;
    text-align: right;
  }
  .shelves {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 8px;
  }
  .shelf {
    padding: 8px 6px;
    background: #eee7d8;
    opacity: 0.65;
    display: grid;
    gap: 3px;
    position: relative;
    overflow: hidden;
    font-size: 13px;
  }
  .shelf.open {
    background: var(--card);
    opacity: 1;
  }
  .awning {
    display: block;
    height: 7px;
    border-radius: 4px;
    background: var(--accent);
    border: 2px solid var(--ink);
    margin-bottom: 2px;
  }
  .counter {
    display: grid;
    gap: 12px;
  }
  .customer {
    background: var(--card);
    padding: 12px 14px;
    display: flex;
    align-items: center;
    gap: 12px;
    text-align: left;
  }
  .avatar-svg {
    width: 60px;
    height: 60px;
    flex: none;
  }
  .cust-info {
    flex: 1;
    min-width: 0;
  }
  .cust-info strong {
    font-family: var(--f-head);
    font-weight: 400;
    font-size: 20px;
  }
  .cust-info p {
    font-size: 14px;
    color: var(--ink-soft);
    margin-top: 2px;
  }
  .bag {
    display: grid;
    justify-items: center;
    font-size: 12px;
    font-weight: 700;
    flex: none;
  }
  .bag.pop {
    animation: bag-pop 0.3s ease;
  }
  @keyframes bag-pop {
    50% {
      transform: scale(1.16);
    }
  }
  .order-card {
    background: var(--card);
    padding: 16px;
    display: grid;
    gap: 12px;
    justify-items: center;
  }
  .order-card.shake {
    animation: g-shake 0.28s ease;
  }
  @keyframes g-shake {
    25% {
      transform: translateX(-6px);
    }
    75% {
      transform: translateX(6px);
    }
  }
  .order-lines {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 8px;
    width: 100%;
  }
  .line-pill {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 6px 12px;
    border-radius: 12px;
    border: 2px solid var(--ink);
    background: #f8f2e4;
    font-size: 15px;
  }
  .line-pill.cur {
    background: #fff3bf;
    border-color: var(--index);
  }
  .line-pill.done {
    background: #d8f5e3;
    opacity: 0.78;
  }
  .swatch {
    width: 12px;
    height: 12px;
    border-radius: 50%;
    background: var(--item-color);
    border: 2px solid var(--ink);
  }
  .qty-badge {
    font-weight: 800;
    color: var(--ink);
  }
  .sub-code {
    font-family: var(--f-type);
    color: var(--ink-soft);
    font-size: 14px;
  }
  .check {
    color: var(--good);
    font-weight: 800;
  }
  .typing-target {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 6px;
  }
  .t-cap {
    min-width: 38px;
    height: 48px;
    padding: 0 7px;
    border: 3px solid var(--ink);
    border-radius: 11px;
    box-shadow: 0 4px 0 var(--ink);
    background: #f8f2e4;
    font: 700 25px/42px var(--f-type);
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }
  .t-cap.cur {
    background: #fff0a6;
    border-color: var(--index);
    transform: translateY(-2px);
  }
  .t-cap.done {
    background: #c7f2d8;
    box-shadow: 0 2px 0 var(--ink);
    transform: translateY(2px);
  }
  .t-cap.space {
    border-style: dashed;
  }
  .guide-row {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 8px;
    align-items: center;
  }
  .f-pill {
    border: 2px solid var(--ink);
    border-radius: 999px;
    padding: 3px 12px;
    font-size: 14px;
    font-weight: 700;
    background: #f5efe0;
  }
  .f-pill.pinky {
    background: color-mix(in srgb, var(--pinky) 28%, #fff);
  }
  .f-pill.ring {
    background: color-mix(in srgb, var(--ring) 32%, #fff);
  }
  .f-pill.middle {
    background: color-mix(in srgb, var(--middle) 28%, #fff);
  }
  .f-pill.index {
    background: color-mix(in srgb, var(--index) 25%, #fff);
  }
  .f-pill.thumb {
    background: color-mix(in srgb, var(--thumb) 28%, #fff);
  }
  .mode-badge {
    font-size: 13px;
    color: var(--ink-soft);
    font-weight: 700;
  }
  .msg {
    font-weight: 700;
    min-height: 1.5em;
    color: var(--ink-soft);
  }
  .msg.ok {
    color: var(--good);
  }
  .msg.bad {
    color: var(--bad);
  }
  .msg.unlock {
    color: #9c36b5;
  }
  .still,
  .still * {
    animation: none !important;
    transition: none !important;
  }
  @media (prefers-reduced-motion: reduce) {
    .order-card.shake,
    .bag.pop,
    .timer-fill {
      animation: none;
      transition: none;
    }
  }
  @media (max-width: 560px) {
    .shop-wrap {
      padding: 14px 12px;
    }
    .shelves {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .t-cap {
      min-width: 30px;
      height: 40px;
      font-size: 20px;
      line-height: 34px;
    }
  }
</style>
