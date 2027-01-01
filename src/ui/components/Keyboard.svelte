<!-- 虚拟键盘支持手指分色、F/J 凸点、目标高亮和热力图。by AI.Coding -->
<script lang="ts" module>
  import { fingerFor, type Platform } from '../../engine/fingers';
  import { rows } from '../../engine/layout';

  export const targetTones = ['#ffcb54', '#ffaaca', '#71e3d6', '#c4adff'] as const;

  export function fingerAttr(code: string): string {
    if (/^(Control|Alt|Meta)/.test(code)) return '';
    const f = fingerFor(code);
    if (!f) return '';
    return f.kind === 'thumb' ? 'th' : f.hand.toLowerCase() + f.kind[0];
  }

  /** 0 = 很熟（绿）→ 1 = 要加油（红） */
  export const heatColor = (v: number) =>
    v < 0.5
      ? `color-mix(in srgb,#7ED6A6 ${100 - v * 200}%,#FFE07A)`
      : `color-mix(in srgb,#FFE07A ${200 - v * 200}%,#FF8C7A)`;

  /** 热度来自加权平滑值，文字档位不将它作为原始正确率展示。 */
  export function heatLabel(value: number | undefined) {
    if (value === undefined) return '暂无样本';
    if (value <= 1 / 6) return '已较熟练';
    if (value < 0.5) return '再练一练';
    return '优先多练';
  }
</script>

<script lang="ts">
  import { untrack, type Snippet } from 'svelte';
  import { prefersReducedMotion } from 'svelte/motion';
  import { playSwitch } from '../../audio/sound';
  import type { Wear } from '../../engine/combo';
  import type { IslandStyle } from '../../engine/island-style';
  import { keyboardSound } from '../../engine/keyboard-sounds';
  import { keyboardSkins, styledKeycaps } from '../../engine/keyboard-styles';
  import type { KeycapStates } from '../../engine/individual-keycaps';
  import { islandAppearance } from '../island-appearance';
  import { keyboardDesigns } from '../art/keyboard-designs';
  import { individualKeycapArt } from '../art/individual-keycaps';
  import IndividualKeycapArt from './IndividualKeycapArt.svelte';
  import { app } from '../state.svelte';
  import './mechanical-keyboard.css';

  let {
    platform,
    target = undefined,
    pressCodes = undefined,
    keepPressHints = false,
    shift = undefined,
    flash = undefined,
    shiftCue = undefined,
    frenzy = false,
    animated = true,
    heat = undefined,
    stylePreview = undefined,
    previewKeyboard = undefined,
    previewKeycap = undefined,
    previewIndividualKeycaps = undefined,
    previewSound = undefined,
    silent = false,
    hands,
  }: {
    platform: Platform;
    target?: string;
    /** 只为本关会下压的键帽提前准备变换，暂停或减弱动画时释放提示。 */
    pressCodes?: ReadonlySet<string>;
    /** 保存海岛成绩时沿用退出前的键帽提示。 */
    keepPressHints?: boolean;
    shift?: string;
    /** 按键反馈：n 变化时重新触发动画 */
    flash?: { code: string; ok: boolean; n: number; spark?: boolean };
    shiftCue?: { code: string; n: number };
    frenzy?: boolean;
    animated?: boolean;
    heat?: Record<string, number>;
    /** 试穿时整个替换当前档案的偏好，传 {} 即可预览原版。 */
    stylePreview?: IslandStyle;
    previewKeyboard?: Wear['keyboard'];
    /** 试穿时叠加指定商店键帽。只传 stylePreview 则展示套装本身。 */
    previewKeycap?: Wear['keycap'];
    previewIndividualKeycaps?: KeycapStates;
    previewSound?: Wear['sound'];
    silent?: boolean;
    hands?: Snippet;
  } = $props();

  let shiftDown = $state(false);
  function trackShift(event: KeyboardEvent) {
    if (!heat) shiftDown = event.shiftKey;
  }

  const layout = $derived(rows(platform));
  const motionEnabled = $derived(
    app.profile?.settings.animations !== false && !prefersReducedMotion.current,
  );
  const moving = $derived(animated && motionEnabled);
  // 键帽的动画和输入照常停止，已经存在的渲染提示可延续到本局卸载。
  const hintPress = $derived((moving || keepPressHints) && motionEnabled);
  const preference = $derived.by(() => {
    if (heat) return undefined;
    if (stylePreview !== undefined || !app.profile) return stylePreview;
    return islandAppearance(app.profile.islandStyle);
  });
  // 独立皮肤覆盖套装键盘，键帽可单独混搭，热力图沿用熟练度着色。
  const theme = $derived.by(() => {
    if (heat) return undefined;
    if (stylePreview !== undefined || previewKeycap !== undefined) return previewKeycap;
    return app.profile?.settings.wear?.keycap;
  });
  const skinId = $derived(
    heat
      ? undefined
      : stylePreview !== undefined || previewKeyboard !== undefined
        ? previewKeyboard
        : app.profile?.settings.wear?.keyboard,
  );
  const skin = $derived(keyboardSkins.find((item) => item.id === skinId));
  const individual = $derived(
    heat ? undefined : (previewIndividualKeycaps ?? app.profile?.settings.individualKeycaps),
  );
  const cap = $derived(styledKeycaps.find((item) => item.id === theme));
  const skinArt = $derived(skin && keyboardDesigns[skin.design]);
  const capArt = $derived(cap && keyboardDesigns[cap.design]);
  const emblem = $derived(capArt ?? (theme ? undefined : skinArt));
  const mechanical = $derived(skinId ?? preference?.keyboard);
  const tone = $derived(
    preference?.tone !== undefined || mechanical !== undefined
      ? targetTones[preference?.tone ?? 0]
      : undefined,
  );
  // 每个键只订阅自己的状态。连打时无需逐键重算整副键盘的高亮、火花和变换提示。
  class KeyFeedback {
    target = $state(false);
    prepared = $state(false);
    hit = $state<'hit' | 'wrong'>();
    spark = $state<number>();
  }
  const keys = $derived(new Map(layout.flat().map((key) => [key.code, new KeyFeedback()])));
  // 在下一次更新时撤销上一次的标记。销毁回调里写信号会让运行时一直持有旧键位。
  const active: {
    main?: KeyFeedback;
    shift?: KeyFeedback;
    spark?: KeyFeedback;
    hit?: KeyFeedback;
    prepared: Map<string, KeyFeedback>;
  } = { prepared: new Map() };
  $effect.pre(() => {
    if (active.main) active.main.target = false;
    if (active.shift) active.shift.target = false;
    active.main = target && !heat ? keys.get(target) : undefined;
    active.shift = shift && !heat ? keys.get(shift) : undefined;
    if (active.main) active.main.target = true;
    if (active.shift) active.shift.target = true;
  });
  $effect.pre(() => {
    const key = moving && flash?.spark ? keys.get(flash.code) : undefined;
    if (active.spark && active.spark !== key) active.spark.spark = undefined;
    if (key) key.spark = flash?.n;
    active.spark = key;
  });
  $effect.pre(() => {
    const codes = hintPress ? pressCodes : undefined;
    for (const [code, key] of active.prepared) {
      if (codes?.has(code) && keys.get(code) === key) continue;
      key.prepared = false;
      active.prepared.delete(code);
    }
    if (!codes) return;
    for (const code of codes) {
      const key = keys.get(code);
      if (!key || active.prepared.has(code)) continue;
      key.prepared = true;
      active.prepared.set(code, key);
    }
  });
  $effect(() => {
    const key = flash && !heat ? keys.get(flash.code) : undefined;
    if (active.hit && active.hit !== key) active.hit.hit = undefined;
    active.hit = key;
    if (!flash || heat) return;
    const { code, ok } = flash;
    if (key) key.hit = ok ? 'hit' : 'wrong';
    // 由练习页判定有效击键。切换皮肤、开关声音或关掉弹窗都不重播上一次按键。
    untrack(() => {
      if (!silent && app.profile?.settings.sound && !app.rest) {
        const sound = stylePreview === undefined ? app.profile.settings.wear?.sound : previewSound;
        playSwitch(keyboardSound(sound, preference?.sound).tone, code);
      }
    });
    if (!key) return;
    const t = setTimeout(() => (key.hit = undefined), ok ? 90 : 300);
    return () => clearTimeout(t);
  });
  let shownShift = $state<string>();
  // 正确侧的 Shift 提示和真实按键的反馈可以同时出现。
  $effect(() => {
    if (!shiftCue) {
      shownShift = undefined;
      return;
    }
    shownShift = shiftCue.code;
    const t = setTimeout(() => (shownShift = undefined), 420);
    return () => clearTimeout(t);
  });
</script>

<svelte:window onkeydown={trackShift} onkeyup={trackShift} onblur={() => (shiftDown = false)} />

<div
  class="kb"
  class:heat={!!heat}
  class:still={!moving}
  class:frenzy
  data-keycap={theme}
  data-mechanical={mechanical}
  data-skin={skinId}
  style:--target-tone={tone}
  style:--rim={skinArt?.rim}
  style:--case={skinArt?.shell}
  style:--base={skinArt?.base}
  style:--plastic={skinArt?.paper}
  style:--letter={skinArt?.ink}
  style:--pattern={skinArt?.pattern}
  style:--cap-radius={skinArt?.radius}
  style:--skin-accent={skinArt?.accent}
  style:--cap-tint={capArt?.paper}
  style:--cap-special={capArt?.accent}
  style:--cap-letter={capArt?.ink}
  style:--finger-share={capArt ? '14%' : undefined}
>
  {#if frenzy && moving}
    <div class="glow" aria-hidden="true"><i></i><i></i></div>
  {/if}
  {#each layout as row, ri (ri)}
    {@const homeRow = hands && row[0]?.code === 'CapsLock'}
    <div
      class="row"
      class:home-row={homeRow}
      style:grid-template-columns={homeRow
        ? row.map((k) => `[${k.code}] minmax(0, ${k.w}fr)`).join(' ')
        : undefined}
    >
      {#each row as k (k.code)}
        {@const feedback = keys.get(k.code)!}
        {@const design = individual?.[k.code]?.design}
        {@const art = design && individualKeycapArt[design]}
        <div
          class="k"
          class:custom={!!art}
          class:mod={k.mod}
          class:bump={k.code === 'KeyF' || k.code === 'KeyJ'}
          class:target={feedback.target}
          class:hit={feedback.hit === 'hit'}
          class:wrong={feedback.hit === 'wrong'}
          data-code={k.code}
          title={heat && !k.mod && k.code !== 'Space'
            ? `${k.label} · ${heatLabel(heat[k.code])}`
            : undefined}
          data-f={fingerAttr(k.code)}
          data-individual-keycap={art ? design : undefined}
          style:--w={k.w}
          style:will-change={feedback.prepared ? 'transform' : undefined}
          style:--custom-top={art ? art.top : undefined}
          style:--custom-side={art ? art.side : undefined}
          style:--custom-ink={art ? art.ink : undefined}
          style:background={heat?.[k.code] !== undefined ? heatColor(heat[k.code]!) : undefined}
        >
          <span class="cap-face">
            {#if k.shifted}
              {@const useShift = !heat && (shiftDown || (k.code === target && !!shift))}
              <span class="legend upper" class:primary-legend={useShift}>{k.shifted}</span>
              <span class="legend lower" class:primary-legend={!useShift}>{k.label}</span>
            {:else}
              {k.label}
            {/if}
          </span>
          {#if design && art}
            <span class="individual-motif" aria-hidden="true">
              <IndividualKeycapArt {design} />
            </span>
          {:else if emblem && k.code === 'Space' && k.code !== target && !feedback.hit}
            <svg
              class="key-motif"
              viewBox="0 0 52 24"
              style:color={emblem.ornament}
              aria-hidden="true"
            >
              <!-- eslint-disable-next-line svelte/no-at-html-tags -- 内置空格键纹样 -->
              {@html emblem.motif}
            </svg>
          {/if}
          {#if shownShift === k.code && shiftCue}
            {#key shiftCue.n}<span class="shift-cue" aria-hidden="true"></span>{/key}
          {/if}
          {#if feedback.spark !== undefined}
            {#key feedback.spark}
              <span class="sparks" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
            {/key}
          {/if}
        </div>
      {/each}
      {#if homeRow}
        {@render hands?.()}
      {/if}
    </div>
  {/each}
</div>

<style>
  .kb:not([data-mechanical]) .cap-face {
    display: contents;
  }
  .kb:not([data-mechanical]) .k.target:not(.wrong, .hit) {
    background: var(--target-tone, color-mix(in srgb, var(--c) 80%, #fff));
  }
  .shift-cue {
    position: absolute;
    inset: 1px;
    border: 3px solid #cb7400;
    border-radius: inherit;
    pointer-events: none;
  }
  .kb:not(.still) .shift-cue {
    animation: shift-cue 420ms ease-out both;
  }
  @keyframes shift-cue {
    from {
      opacity: 1;
    }
    to {
      opacity: 0;
    }
  }
  /* 商店键帽沿用手指分色，机械键面和裙边共享底色。深色外壳配浅色键帽时同步换深色字。 */
  [data-keycap='rainbow-candy'] {
    --finger-share: 70%;
  }
  [data-keycap='rainbow-candy'] .k[data-f=''] {
    --finger-share: 20%;
  }
  .kb[data-skin]:not([data-keycap]) .k:is(.mod, [data-code='Space']):not(.target, .hit, .wrong) {
    --key: var(--skin-accent);
  }
  .kb[data-keycap] .k:not(.target, .hit, .wrong) {
    --key: color-mix(
      in srgb,
      var(--c) var(--finger-share, 28%),
      var(--key-tint, var(--cap-tint, #fff))
    );
    --lettering: var(--cap-letter, #18253b);
  }
  .kb[data-keycap] .k:is(.mod, [data-code='Space']) {
    --key-tint: var(--cap-special, var(--cap-tint, #fff));
  }
  .kb[data-keycap]:not([data-mechanical]) .k:not(.target, .hit, .wrong) {
    background: var(--key);
  }
  .key-motif {
    position: absolute;
    inset: 10% 8% auto auto;
    width: min(20%, 46px);
    height: 60%;
    pointer-events: none;
  }
  .kb[data-mechanical] .k.custom:not(.target, .hit, .wrong) {
    --key: var(--custom-top);
    --lettering: var(--custom-ink);
  }
  .kb[data-mechanical] .k.custom:not(.target, .hit, .wrong)::before {
    background: linear-gradient(var(--custom-top), var(--custom-side));
  }
  .kb:not([data-mechanical]) .k.custom:not(.target, .hit, .wrong) {
    background: var(--custom-top);
    color: var(--custom-ink);
    box-shadow: 0 3px var(--custom-side);
  }
  .individual-motif {
    position: absolute;
    inset: 5% 5% auto auto;
    width: min(50%, 27px);
    height: 51%;
    pointer-events: none;
  }
  .custom.mod .individual-motif {
    width: min(24%, 24px);
  }
  .custom[data-code='Space'] .individual-motif {
    width: min(35%, 44px);
    height: 68%;
  }
  .custom:is(.target, .hit, .wrong) .individual-motif {
    opacity: 0.45;
  }
  /* 进入或退出狂热时不切换键盘的定位方式。光带在键帽上方、手影下方，
     避免增加或移除最底层的动画时连带重绘整排按键。 */
  :global(#practice) .kb,
  .kb.frenzy {
    position: relative;
  }
  .glow {
    position: absolute;
    z-index: 1;
    inset: -4px;
    overflow: hidden;
    border-radius: inherit;
    pointer-events: none;
  }
  .glow i {
    position: absolute;
    inset: 0 0 auto;
    height: 4px;
    background: radial-gradient(ellipse at center, var(--ring), var(--pinky) 10%, transparent 32%);
    animation: shimmer 1.8s linear infinite;
  }
  .glow i + i {
    inset: auto 0 0;
    animation-direction: reverse;
  }
  @keyframes shimmer {
    from {
      transform: translateX(-70%);
    }
    to {
      transform: translateX(70%);
    }
  }
  /* 火花沿键帽边缘散开，字母和重复按同一个目标键时的提示仍可见。 */
  .sparks {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }
  .sparks i {
    position: absolute;
    width: 5px;
    height: 5px;
    border-radius: 1px;
    background: var(--c);
    animation: spark 320ms ease-out both;
    --dx: -4px;
    --dy: -5px;
  }
  .sparks i:nth-child(1) {
    top: 2px;
    left: 2px;
  }
  .sparks i:nth-child(2) {
    top: 2px;
    right: 2px;
    --dx: 4px;
  }
  .sparks i:nth-child(3) {
    bottom: 2px;
    left: 2px;
    --dy: 5px;
  }
  .sparks i:nth-child(4) {
    bottom: 2px;
    right: 2px;
    --dx: 4px;
    --dy: 5px;
  }
  @keyframes spark {
    from {
      transform: scale(0.7);
    }
    to {
      opacity: 0;
      transform: translate(var(--dx), var(--dy)) rotate(45deg);
    }
  }
  .still .k {
    animation: none;
    transition: none;
  }
  .legend {
    position: absolute;
    font-size: 0.72em;
    line-height: 1;
    opacity: 0.7;
    -webkit-text-stroke: 0;
  }
  .upper {
    top: 5%;
    left: 14%;
  }
  .lower {
    bottom: 5%;
    right: 14%;
  }
  .primary-legend {
    font-size: 0.9em;
    opacity: 1;
  }
  .target .primary-legend {
    -webkit-text-stroke: 2px white;
    paint-order: stroke fill;
  }
</style>
