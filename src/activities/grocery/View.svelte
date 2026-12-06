<!-- 潮汐杂货铺界面：四档货架解锁、海岛顾客订单、装袋进度与拼音/英文模式切换。 -->
<script lang="ts">
  import { onMount } from 'svelte';
  import { prefersReducedMotion } from 'svelte/motion';
  import { attachKeyboard, type KeyInput } from '../../input/keyboard';
  import { fingerFor, fingerIdFor, fingerName, keyFor } from '../../engine/fingers';
  import { beep } from '../../audio/sound';
  import { SHELVES } from '../../content/packs/grocery';
  import { app } from '../../ui/state.svelte';
  import ActivityEmblem from '../ActivityEmblem.svelte';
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

  let {
    task,
    elapsedMs,
    time,
    activityVer,
    restart,
    paused,
    checkpoint,
    update,
    finish,
  }: ActivityViewProps = $props();
  const groceryTask = $derived(task as GroceryTask);
  const events = $derived((Array.isArray(checkpoint) ? checkpoint : []) as GroceryKeyEvent[]);
  const replayed = $derived(
    replayGrocery(groceryTask, events, events.at(-1)?.[0] ?? 0, activityVer === 1),
  );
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
    void restart({ ...base, lang } as unknown as Json);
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

    const at = time();
    const last = events.at(-1)?.[0] ?? -35;
    if (events.length >= 480 || at < last + (activityVer === 1 ? 35 : 0)) return;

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
        message = `口碑暴涨！新货架「${unlockedNew.name}」开门上货啦！`;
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

<div class="gr-wrap cap" class:still={reducedMotion}>
  <header class="gr-hud">
    <div class="gr-brand">
      <span class="gr-emblem"><ActivityEmblem id="grocery" size={34} /></span>
      <strong class="gr-title">潮汐杂货铺</strong>
    </div>
    <div class="gr-chips" aria-label="店铺营业数据">
      <span class="gr-chip">
        顾客 <b class="gr-num">{replayed?.served ?? 0}/{GROCERY_ORDERS}</b>
      </span>
      <span class="gr-chip gr-chip-rep">
        <svg viewBox="0 0 20 20" width="15" height="15" aria-hidden="true">
          <path
            d="M10 17S3 12.6 3 7.5A4 4 0 0 1 10 5a4 4 0 0 1 7 2.5C17 12.6 10 17 10 17Z"
            fill="var(--pinky)"
            stroke="#2a2838"
            stroke-width="2"
            stroke-linejoin="round"
          />
        </svg>
        口碑 <b class="gr-num">{replayed?.reputation ?? 0}</b>
      </span>
      <span class="gr-chip gr-chip-score">
        <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
          <path
            d="m10 2 2.4 5 5.4.8-4 3.8 1 5.4-4.8-2.6L5.2 17l1-5.4-4-3.8 5.4-.8Z"
            fill="var(--ring)"
            stroke="#2a2838"
            stroke-width="2"
            stroke-linejoin="round"
          />
        </svg>
        <b class="gr-num">{replayed?.score ?? 0}</b> 分
      </span>
      <span
        class="gr-chip gr-chip-time"
        class:low={seconds <= 20}
        aria-label={`剩余 ${seconds} 秒`}
      >
        <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
          <circle cx="10" cy="11" r="7" fill="var(--act-tint)" stroke="#2a2838" stroke-width="2" />
          <path
            d="M10 7v4l2.5 1.8M8 2h4"
            fill="none"
            stroke="#2a2838"
            stroke-width="2"
            stroke-linecap="round"
          />
        </svg>
        <b class="gr-num">{seconds}s</b>
      </span>
      {#if enUnlocked}
        <div class="gr-lang-toggle" role="group" aria-label="切换语言模式">
          <button
            type="button"
            class="cap btn small gr-lang-btn"
            class:active={groceryTask.lang === 'pinyin'}
            onclick={() => switchLang('pinyin')}
          >
            拼音
          </button>
          <button
            type="button"
            class="cap btn small gr-lang-btn"
            class:active={groceryTask.lang === 'en'}
            onclick={() => switchLang('en')}
          >
            英文
          </button>
        </div>
      {/if}
    </div>
  </header>

  <div class="gr-timer-bar" aria-hidden="true">
    <div class="gr-timer-fill" class:low={seconds <= 20} style:width="{timePct}%"></div>
  </div>

  <!-- 4 档货架灯牌场景区 -->
  <section class="gr-market-stage" aria-label="杂货铺货架">
    <div class="gr-awning-roof" aria-hidden="true"></div>
    <div class="gr-shelves" role="list">
      {#each SHELVES as shelf (shelf.tier)}
        {@const open = (replayed?.unlockedTier ?? 1) >= shelf.tier}
        <div class="gr-shelf cap" class:open style:--accent={shelf.color} role="listitem">
          <span class="gr-shelf-stripe" aria-hidden="true"></span>
          <div class="gr-shelf-title">
            {#if open}
              <svg viewBox="0 0 18 18" width="15" height="15" aria-hidden="true">
                <path
                  d="m9 1.5 1.8 4.4 4.7.5-3.5 3.1 1 4.7L9 11.7 5 14.2l1-4.7-3.5-3.1 4.7-.5Z"
                  fill="var(--ring)"
                  stroke="#2a2838"
                  stroke-width="1.6"
                  stroke-linejoin="round"
                />
              </svg>
            {:else}
              <svg viewBox="0 0 18 18" width="15" height="15" aria-hidden="true">
                <rect
                  x="4"
                  y="8"
                  width="10"
                  height="8"
                  rx="2"
                  fill="#e6dfd2"
                  stroke="#2a2838"
                  stroke-width="1.8"
                />
                <path
                  d="M6.5 8V5.8a2.5 2.5 0 0 1 5 0V8"
                  fill="none"
                  stroke="#2a2838"
                  stroke-width="1.8"
                />
              </svg>
            {/if}
            <b>{shelf.name}</b>
          </div>
          <small>{open ? '正在供货' : `口碑 ${shelf.unlockRep} 解锁`}</small>
        </div>
      {/each}
    </div>
  </section>

  {#if order && currentLine}
    <div class="gr-counter">
      <div class="gr-customer cap">
        <svg viewBox="0 0 80 80" class="gr-avatar-svg" aria-hidden="true">
          <circle
            cx="40"
            cy="40"
            r="34"
            fill="var(--act-tint, #ffe7c4)"
            stroke="#2a2838"
            stroke-width="4"
          />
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
        <div class="gr-cust-info">
          <strong>{order.customer.name}</strong>
          <p class="gr-cust-say">{order.customer.greeting}</p>
        </div>
        <div
          class="gr-bag"
          class:pop={bagPop}
          onanimationend={() => (bagPop = false)}
          aria-label="装袋纸袋"
        >
          <svg viewBox="0 0 64 68" width="56" height="60" aria-hidden="true">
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
            <path d="M10 30h44" stroke="#d49c54" stroke-width="2.5" />
            <text
              x="32"
              y="50"
              text-anchor="middle"
              font-size="18"
              font-weight="800"
              font-family="var(--f-num)"
              fill="#2a2838"
            >
              {replayed?.lineIndex ?? 0}/{order.lines.length}
            </text>
          </svg>
          <small>已装袋</small>
        </div>
      </div>

      <div class="gr-order-card cap" class:shake onanimationend={() => (shake = false)}>
        <div class="gr-order-lines">
          {#each order.lines as line, idx (line.item.id)}
            {@const done = idx < (replayed?.lineIndex ?? 0)}
            {@const cur = idx === (replayed?.lineIndex ?? 0)}
            <div class="gr-line-pill" class:done class:cur style:--item-color={line.item.accent}>
              <span class="gr-swatch" aria-hidden="true"></span>
              <b>{line.item.zh}</b>
              <span class="gr-qty-badge">× {line.qty}{line.item.unit}</span>
              <span class="gr-sub-code">{line.target}</span>
              {#if done}<span class="gr-check" aria-hidden="true">✓</span>{/if}
            </div>
          {/each}
        </div>

        <div
          class="gr-typing-target"
          style:--n={Math.max(1, [...currentLine.target].length)}
          aria-label={`请输入 ${currentLine.target}`}
        >
          {#each [...currentLine.target] as ch, i (i)}
            <span
              class="gr-t-cap"
              class:done={i < charIdx}
              class:cur={i === charIdx}
              class:space={ch === ' '}
            >
              {ch === ' ' ? '␣' : ch}
            </span>
          {/each}
        </div>

        {#if expected && expectedFingerId}
          <div class="gr-guide-row">
            <span class="gr-f-pill {expectedFingerKind ?? ''}">
              用 <b>{fingerName(expectedFingerId)}</b> 按
              <code>{expected === ' ' ? '空格' : expected}</code>
            </span>
            <span class="gr-mode-badge">
              {groceryTask.lang === 'en' ? '英文品名' : '拼音品名'} ·
              {groceryTask.usesDigits ? '数字数量' : '数量词'}
            </span>
          </div>
        {/if}
      </div>
    </div>
  {:else}
    <div class="gr-done-box cap">
      <ActivityEmblem id="grocery" size={48} />
      <p role="status">今天 12 位顾客全部服务完啦，正在打烊结算…</p>
    </div>
  {/if}

  <div class="gr-callout-wrap" role="status" aria-live="polite">
    <div
      class="gr-callout"
      class:ok={msgKind === 'ok'}
      class:bad={msgKind === 'bad'}
      class:unlock={msgKind === 'unlock'}
    >
      <span class="gr-callout-ico" aria-hidden="true">
        {#if msgKind === 'ok' || msgKind === 'unlock'}
          <svg viewBox="0 0 20 20" width="18" height="18">
            <circle
              cx="10"
              cy="10"
              r="8"
              fill={msgKind === 'unlock' ? 'var(--ring)' : 'var(--good)'}
              stroke="#2a2838"
              stroke-width="2"
            />
            <path
              d="M6.5 10.5l2.3 2.3 4.8-5"
              fill="none"
              stroke={msgKind === 'unlock' ? '#2a2838' : '#fff'}
              stroke-width="2.2"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
        {:else if msgKind === 'bad'}
          <svg viewBox="0 0 20 20" width="18" height="18">
            <circle cx="10" cy="10" r="8" fill="var(--bad)" stroke="#2a2838" stroke-width="2" />
            <path
              d="M10 6v4.5M10 13.5h.01"
              fill="none"
              stroke="#fff"
              stroke-width="2.4"
              stroke-linecap="round"
            />
          </svg>
        {:else}
          <svg viewBox="0 0 20 20" width="18" height="18">
            <circle
              cx="10"
              cy="10"
              r="8"
              fill="var(--act-deep)"
              stroke="#2a2838"
              stroke-width="2"
            />
            <path
              d="M10 9v4.5M10 6.2h.01"
              fill="none"
              stroke="#fff"
              stroke-width="2.2"
              stroke-linecap="round"
            />
          </svg>
        {/if}
      </span>
      <span>{message}</span>
    </div>
  </div>
</div>

<style>
  .gr-wrap {
    background: linear-gradient(
      180deg,
      color-mix(in srgb, var(--act-tint, #ffe7c4) 65%, #fff) 0%,
      var(--card) 100%
    );
    width: min(860px, 100%);
    padding: 18px 22px 22px;
    border-radius: 26px;
    display: grid;
    gap: 14px;
    text-align: center;
  }
  .gr-hud {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 10px;
  }
  .gr-brand {
    display: inline-flex;
    align-items: center;
    gap: 10px;
  }
  .gr-emblem {
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    border: 2.5px solid var(--ink);
    border-radius: 14px;
    background: var(--act-tint, #ffe7c4);
    box-shadow: 0 3px 0 var(--ink);
    flex: none;
  }
  .gr-title {
    font-family: var(--f-head);
    font-weight: 400;
    font-size: clamp(20px, 2.8vw, 25px);
  }
  .gr-chips {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }
  .gr-chip {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    background: var(--card);
    border: 2.5px solid var(--ink);
    border-radius: 999px;
    box-shadow: 0 3px 0 var(--ink);
    padding: 4px 12px;
    font-size: 14px;
    font-weight: 700;
    white-space: nowrap;
  }
  .gr-num {
    font-family: var(--f-num);
    font-weight: 800;
    font-size: 17px;
    line-height: 1;
  }
  .gr-chip-rep {
    background: color-mix(in srgb, var(--pinky) 18%, #fff);
  }
  .gr-chip-score {
    background: color-mix(in srgb, var(--ring) 28%, #fff);
  }
  .gr-chip-time.low {
    background: color-mix(in srgb, var(--bad) 18%, #fff);
    color: var(--bad);
  }
  .gr-lang-toggle {
    display: inline-flex;
    gap: 4px;
  }
  .gr-lang-btn {
    padding: 4px 11px;
    font-size: 13px;
    min-height: 34px;
  }
  .gr-lang-btn.active {
    background: var(--act-deep, #ee8526);
    color: #fff;
  }
  .gr-timer-bar {
    height: 12px;
    border-radius: 999px;
    background: color-mix(in srgb, var(--act-tint, #ffe7c4) 55%, #fff);
    border: 2.5px solid var(--ink);
    overflow: hidden;
  }
  .gr-timer-fill {
    height: 100%;
    background: var(--act-deep, #ee8526);
    border-radius: 999px;
    transition: width 0.2s linear;
  }
  .gr-timer-fill.low {
    background: var(--bad);
  }

  /* ---------- 货架雨棚场景 ---------- */
  .gr-market-stage {
    border: var(--bw) solid var(--ink);
    border-radius: 22px;
    overflow: hidden;
    background: color-mix(in srgb, var(--act-tint, #ffe7c4) 75%, #fff);
    padding: 0 12px 12px;
    display: grid;
    gap: 10px;
  }
  .gr-awning-roof {
    margin: 0 -12px;
    height: 16px;
    border-bottom: 2.5px solid var(--ink);
    background: repeating-linear-gradient(
      90deg,
      var(--act-deep, #ee8526) 0 26px,
      #fffdf8 26px 52px
    );
  }
  .gr-shelves {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 10px;
  }
  .gr-shelf {
    padding: 9px 8px 10px;
    background: #eee7d8;
    opacity: 0.72;
    display: grid;
    gap: 4px;
    position: relative;
    overflow: hidden;
    font-size: 13px;
    border-radius: 15px;
    box-shadow: 0 4px 0 var(--ink);
  }
  .gr-shelf.open {
    background: var(--card);
    opacity: 1;
  }
  .gr-shelf-stripe {
    display: block;
    height: 7px;
    border-radius: 4px;
    background: var(--accent, var(--act-deep));
    border: 2px solid var(--ink);
    margin-bottom: 2px;
  }
  .gr-shelf-title {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
  }
  .gr-shelf small {
    color: var(--ink-soft);
    font-weight: 700;
  }

  /* ---------- 顾客柜台与订单 ---------- */
  .gr-counter {
    display: grid;
    gap: 14px;
  }
  .gr-customer {
    background: var(--card);
    border-radius: 22px;
    padding: 14px 18px;
    display: flex;
    align-items: center;
    gap: 14px;
    text-align: left;
  }
  .gr-avatar-svg {
    width: 66px;
    height: 66px;
    flex: none;
  }
  .gr-cust-info {
    flex: 1;
    min-width: 0;
    display: grid;
    gap: 4px;
  }
  .gr-cust-info strong {
    font-family: var(--f-head);
    font-weight: 400;
    font-size: 22px;
  }
  .gr-cust-say {
    display: inline-block;
    justify-self: start;
    padding: 4px 12px;
    border-radius: 12px;
    border: 2px solid color-mix(in srgb, var(--act-deep, #ee8526) 45%, var(--ink));
    background: color-mix(in srgb, var(--act-tint, #ffe7c4) 48%, #fff);
    font-size: 14px;
    font-weight: 700;
    color: var(--ink);
  }
  .gr-bag {
    display: grid;
    justify-items: center;
    font-size: 12px;
    font-weight: 700;
    flex: none;
  }
  .gr-bag.pop {
    animation: gr-bag-pop 0.3s ease;
  }
  @keyframes gr-bag-pop {
    50% {
      transform: scale(1.16);
    }
  }
  .gr-order-card {
    width: 100%;
    min-width: 0;
    container-type: inline-size;
    background: var(--card);
    border-radius: 22px;
    padding: 20px 18px 22px;
    display: grid;
    gap: 14px;
    justify-items: center;
    border-top: 8px solid var(--act-deep, #ee8526);
  }
  .gr-order-card.shake {
    animation: gr-shake 0.28s ease;
  }
  @keyframes gr-shake {
    25% {
      transform: translateX(-7px);
    }
    75% {
      transform: translateX(7px);
    }
  }
  .gr-order-lines {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 8px;
    width: 100%;
  }
  .gr-line-pill {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 7px 14px;
    border-radius: 14px;
    border: 2.5px solid var(--ink);
    background: var(--paper);
    font-size: 16px;
  }
  .gr-line-pill.cur {
    background: color-mix(in srgb, var(--act-tint, #ffe7c4) 85%, #fff);
    border-color: var(--act-deep, #ee8526);
    box-shadow: 0 3px 0 var(--act-deep, #ee8526);
  }
  .gr-line-pill.done {
    background: color-mix(in srgb, var(--good) 22%, #fff);
    opacity: 0.82;
  }
  .gr-swatch {
    width: 12px;
    height: 12px;
    border-radius: 50%;
    background: var(--item-color);
    border: 2px solid var(--ink);
    flex: none;
  }
  .gr-qty-badge {
    font-weight: 800;
    color: var(--ink);
  }
  .gr-sub-code {
    font-family: var(--f-type);
    color: var(--ink-soft);
    font-size: 15px;
    font-weight: 700;
  }
  .gr-check {
    color: var(--good);
    font-weight: 800;
  }

  /* ---------- 加大打字字格 + 按字符数容器自适应 ---------- */
  .gr-typing-target {
    width: 100%;
    --cap-gap: clamp(2px, calc((100cqi - 4px - var(--n, 8) * 35px) / max(1, var(--n, 8) - 1)), 8px);
    --cap-w: clamp(
      22px,
      calc((100cqi - 4px - (var(--n, 8) - 1) * var(--cap-gap)) / var(--n, 8)),
      52px
    );
    --cap-h: clamp(38px, calc(var(--cap-w) * 1.27), 66px);
    --cap-fs: clamp(18px, calc(var(--cap-w) * 0.76), 38px);
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: var(--cap-gap);
    padding-block: 4px;
  }
  .gr-t-cap {
    position: relative;
    flex: 0 0 var(--cap-w);
    width: var(--cap-w);
    height: var(--cap-h);
    padding: 0;
    border: clamp(2px, calc(var(--cap-w) * 0.08), var(--bw)) solid var(--ink);
    border-radius: clamp(7px, calc(var(--cap-w) * 0.28), 15px);
    box-shadow: 0 clamp(3px, calc(var(--cap-w) * 0.095), 5px) 0 var(--ink);
    background: var(--paper);
    font: 700 var(--cap-fs) / 1 var(--f-type);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    transition: transform 0.12s ease;
  }
  .gr-t-cap.cur {
    z-index: 1;
    background: color-mix(in srgb, var(--act-tint, #ffe7c4) 88%, #fff);
    border-color: var(--act-deep, #ee8526);
    box-shadow:
      0 clamp(4px, calc(var(--cap-w) * 0.11), 6px) 0 var(--act-deep, #ee8526),
      0 0 0 clamp(2px, calc(var(--cap-w) * 0.075), 4px)
        color-mix(in srgb, var(--act-deep, #ee8526) 26%, transparent);
    transform: translateY(-4px);
    color: var(--ink);
  }
  .gr-t-cap.cur::after {
    content: '';
    position: absolute;
    left: clamp(3px, 18%, 10px);
    right: clamp(3px, 18%, 10px);
    bottom: clamp(3px, 9%, 6px);
    height: clamp(3px, 7%, 4px);
    border-radius: 99px;
    background: var(--act-deep, #ee8526);
    animation: gr-blink 0.95s steps(2) infinite;
  }
  .gr-t-cap.done {
    background: color-mix(in srgb, var(--good) 26%, #fff);
    box-shadow: 0 2px 0 var(--ink);
    transform: translateY(2px);
  }
  .gr-t-cap.space {
    border-style: dashed;
  }
  @keyframes gr-blink {
    50% {
      opacity: 0.2;
    }
  }
  .gr-guide-row {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 8px;
    align-items: center;
  }
  .gr-f-pill {
    border: 2px solid var(--ink);
    border-radius: 999px;
    padding: 5px 14px;
    font-size: 14px;
    font-weight: 700;
    background: var(--paper);
  }
  .gr-f-pill code {
    font-family: var(--f-type);
    font-size: 16px;
    font-weight: 700;
    margin-left: 2px;
  }
  .gr-f-pill.pinky {
    background: color-mix(in srgb, var(--pinky) 26%, #fff);
  }
  .gr-f-pill.ring {
    background: color-mix(in srgb, var(--ring) 32%, #fff);
  }
  .gr-f-pill.middle {
    background: color-mix(in srgb, var(--middle) 26%, #fff);
  }
  .gr-f-pill.index {
    background: color-mix(in srgb, var(--index) 24%, #fff);
  }
  .gr-f-pill.thumb {
    background: color-mix(in srgb, var(--thumb) 26%, #fff);
  }
  .gr-mode-badge {
    font-size: 13px;
    color: var(--ink-soft);
    font-weight: 700;
  }
  .gr-done-box {
    padding: 28px 16px;
    display: grid;
    justify-items: center;
    gap: 10px;
    font-family: var(--f-head);
    font-size: 22px;
  }

  /* ---------- 气泡提示 ---------- */
  .gr-callout-wrap {
    display: flex;
    justify-content: center;
    padding-top: 4px;
  }
  .gr-callout {
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: 8px;
    max-width: 100%;
    padding: 9px 18px;
    border: 2.5px solid var(--ink);
    border-radius: 18px;
    background: color-mix(in srgb, var(--act-tint, #ffe7c4) 48%, #fff);
    box-shadow: 0 3px 0 var(--ink);
    font-size: 15px;
    font-weight: 700;
    color: var(--ink);
    text-align: left;
  }
  .gr-callout::before {
    content: '';
    position: absolute;
    top: -10px;
    left: 50%;
    transform: translateX(-50%);
    width: 0;
    height: 0;
    border-left: 9px solid transparent;
    border-right: 9px solid transparent;
    border-bottom: 9px solid var(--ink);
  }
  .gr-callout::after {
    content: '';
    position: absolute;
    top: -6px;
    left: 50%;
    transform: translateX(-50%);
    width: 0;
    height: 0;
    border-left: 7px solid transparent;
    border-right: 7px solid transparent;
    border-bottom: 7px solid color-mix(in srgb, var(--act-tint, #ffe7c4) 48%, #fff);
  }
  .gr-callout-ico {
    display: inline-flex;
    flex: none;
  }
  .gr-callout.ok {
    background: color-mix(in srgb, var(--good) 20%, #fff);
    color: #16653b;
  }
  .gr-callout.ok::after {
    border-bottom-color: color-mix(in srgb, var(--good) 20%, #fff);
  }
  .gr-callout.bad {
    background: color-mix(in srgb, var(--bad) 15%, #fff);
    border-color: var(--bad);
    box-shadow: 0 3px 0 var(--bad);
    color: #a91e27;
  }
  .gr-callout.bad::before {
    border-bottom-color: var(--bad);
  }
  .gr-callout.bad::after {
    border-bottom-color: color-mix(in srgb, var(--bad) 15%, #fff);
  }
  .gr-callout.unlock {
    background: color-mix(in srgb, var(--ring) 32%, #fff);
    color: #7a4200;
  }
  .gr-callout.unlock::after {
    border-bottom-color: color-mix(in srgb, var(--ring) 32%, #fff);
  }

  .still,
  .still * {
    animation: none !important;
    transition: none !important;
  }
  @media (prefers-reduced-motion: reduce) {
    .gr-order-card.shake,
    .gr-bag.pop,
    .gr-t-cap.cur::after,
    .gr-timer-fill {
      animation: none;
      transition: none;
    }
  }
  @media (max-width: 580px) {
    .gr-wrap {
      padding: 14px 10px 16px;
    }
    .gr-shelves {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .gr-customer {
      padding: 12px;
      gap: 10px;
    }
    .gr-avatar-svg {
      width: 52px;
      height: 52px;
    }
    .gr-order-card {
      padding: 16px 8px 18px;
    }
  }
</style>
