<script lang="ts" module>
  /** 手的默认不透明度、手指与目标键重叠处的不透明度。 */
  export const HAND_OPACITY = 0.75;
  export const HAND_OVER_KEY_OPACITY = 0.25;
</script>

<!-- 键盘上方的两只手：静止时停在基准键，按键和演示时用 IK 姿态驱动（engine/fingerReach）。by AI.Coding -->
<script lang="ts">
  import { onMount } from 'svelte';
  import { prefersReducedMotion } from 'svelte/motion';
  import { SvelteMap } from 'svelte/reactivity';
  import type { Finger, FingerKind, Hand } from '../../engine/fingers';
  import {
    DEMO_SPEED,
    fingerReach,
    handPose,
    isHolding,
    pressEnd,
    HAND_WIDTH,
    HAND_HEIGHT,
    releaseHold,
    REST_FINGER,
    REST_TIP,
    retreat,
    scheduleStroke,
    shiftCombo,
    strokeEnd,
    WRIST,
    type Box,
    type DemoSpeed,
    type FingerReach,
    type FingerStroke,
    type PalmPose,
    type FingerPose,
  } from '../../engine/fingerReach';
  import { FINGER_ART } from './handArt';
  import { prepareFingerShape } from './fingerShape';

  let {
    finger = undefined,
    soft = undefined,
    home = false,
    targets = [],
    opacity = HAND_OPACITY,
    demoing = $bindable(false),
  }: {
    finger?: Finger;
    soft?: Finger;
    home?: boolean;
    /** 要按的键（含 Shift）：手在这些键上方局部变透明，并画方向提示 */
    targets?: string[];
    opacity?: number;
    demoing?: boolean;
  } = $props();

  const id = $props.id();

  const matches = (hint: Finger | undefined, hand: Hand, kind: FingerKind) =>
    hint?.kind === kind && hint.hand === hand;

  const cuff =
    'M-153 465 L-88 325 L-44 231 Q-37 212 -22 212 C14 212 64 233 87 261 Q99 277 109 325 L138 465Z';

  const artwork = FINGER_ART.map((f) => ({ ...f, ...prepareFingerShape(f, REST_TIP[f.kind]) }));
  const axes = new Map(artwork.map((f) => [f.kind, f.axis]));
  const hands = ['L', 'R'] as const;
  let root: HTMLDivElement;
  // 以下几个集合只在事件和 rAF 里读写，不参与渲染，不需要响应式。
  // eslint-disable-next-line svelte/prefer-svelte-reactivity
  const reaches = new Map<string, FingerReach>();
  // eslint-disable-next-line svelte/prefer-svelte-reactivity
  const keyEls = new Map<string, HTMLElement>();
  /** 实时测量的键帽矩形和两只手的绘图框（屏幕坐标） */
  let boxes = $state.raw<{ keys: Map<string, Box>; frames: Record<Hand, Box> }>();
  const strokes = {
    L: new SvelteMap<FingerKind, FingerStroke>(),
    R: new SvelteMap<FingerKind, FingerStroke>(),
  };
  const atRest = $derived(!strokes.L.size && !strokes.R.size);
  let aspect = $state({ L: 1, R: 1 });
  let poses = $state.raw<
    Partial<Record<Hand, { palm: PalmPose; fingers: Partial<Record<FingerKind, FingerPose>> }>>
  >({});
  let frame = 0;
  /** 正在被手指压下的键（逐帧写入 --press） */
  // eslint-disable-next-line svelte/prefer-svelte-reactivity
  const pressed = new Set<string>();
  /** 同上，供遮罩使用：正在被按的键在释放前也保持局部透明 */
  let pressedCodes = $state.raw<string[]>([]);

  /** 用已有测量把原阴影的 CSS 像素换到 SVG 坐标，兼容横纵缩放不同的键盘。 */
  function shadowFor(bounds: Box | undefined) {
    if (!bounds?.width || !bounds.height) return;
    const sx = bounds.width / HAND_WIDTH;
    const sy = bounds.height / HAND_HEIGHT;
    // 袖口横段宽 291、纵深 253，腕部旋转 ±6° 时两轴仍至少覆盖 280、245。
    // 用这个下界预留阴影偏移、模糊与箭头边距，无需逐帧读取实际绘制边界。
    const padX = (100 * (18 / sx + 4)) / 280;
    const padY = (100 * (21 / sy + 4)) / 245;
    return {
      dx: 3 / sx,
      dy: 6 / sy,
      deviation: `${2 / sx} ${2 / sy}`,
      x: `-${padX}%`,
      y: `-${padY}%`,
      width: `${100 + 2 * padX}%`,
      height: `${100 + 2 * padY}%`,
    };
  }

  function measure() {
    const keyboard = root.closest('.kb')!;
    const left = root.querySelector<SVGSVGElement>('svg[data-hand="L"]')!;
    const right = root.querySelector<SVGSVGElement>('svg[data-hand="R"]')!;
    const frames = { L: left.getBoundingClientRect(), R: right.getBoundingClientRect() };
    for (const hand of hands) {
      const { width, height } = frames[hand];
      if (width && height) aspect[hand] = width / HAND_WIDTH / (height / HAND_HEIGHT);
    }
    reaches.clear();
    // eslint-disable-next-line svelte/prefer-svelte-reactivity -- 整体替换 boxes 触发更新
    const keys = new Map<string, Box>();
    for (const row of keyboard.querySelectorAll<HTMLElement>('.row')) {
      const origin = row.getBoundingClientRect();
      for (const key of row.querySelectorAll<HTMLElement>('.k[data-code]')) {
        const code = key.dataset.code!;
        keyEls.set(code, key);
        // offset 不受键帽下压和晃动的 transform 影响。
        const box = {
          left: origin.left + key.offsetLeft,
          top: origin.top + key.offsetTop,
          width: key.offsetWidth,
          height: key.offsetHeight,
        };
        keys.set(code, box);
        const reach = fingerReach(code, box, frames);
        if (reach) reaches.set(code, reach);
      }
    }
    boxes = { keys, frames };
    // 缩放时，正在进行的动作改瞄新的键位。
    for (const hand of hands)
      for (const [kind, s] of strokes[hand]) {
        const reach = s.code && reaches.get(s.code);
        if (reach && !s.returning) strokes[hand].set(kind, { ...s, to: reach.offset });
      }
    // 立刻按新几何重画当前帧，不等下一帧。
    if (strokes.L.size || strokes.R.size) kick(performance.now());
  }

  onMount(() => {
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root.closest('.kb')!, { box: 'border-box' });
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      for (const code of pressed) keyEls.get(code)?.style.removeProperty('--press');
    };
  });

  function advance(now: number) {
    // eslint-disable-next-line svelte/prefer-svelte-reactivity
    const keys = new Map<string, number>();
    const next: typeof poses = {};
    for (const hand of hands) {
      const map = strokes[hand];
      if (!map.size) continue;
      const pose = handPose(map, now, axes, aspect[hand]);
      next[hand] = pose;
      for (const k of pose.keys) keys.set(k.code, Math.max(keys.get(k.code) ?? 0, k.down));
      for (const [kind, s] of map) if (now >= strokeEnd(s)) map.delete(kind);
    }
    // 动作在这一帧结束的手回到静止姿态，姿态和键帽一起清掉，不留残影。
    for (const hand of hands) if (!strokes[hand].size) delete next[hand];
    poses = next;
    // 键帽下压与手指在同一帧更新。
    for (const code of pressed)
      if (!keys.get(code) || !next[reaches.get(code)?.hand ?? 'L']) {
        keyEls.get(code)?.style.removeProperty('--press');
        pressed.delete(code);
      }
    for (const [code, down] of keys)
      if (down > 0 && next[reaches.get(code)?.hand ?? 'L']) {
        keyEls.get(code)?.style.setProperty('--press', down.toFixed(3));
        pressed.add(code);
      }
    // 遮罩只在下压键集合变化时重算，保持原有键序与淡入状态。
    if (pressed.size !== pressedCodes.length || pressedCodes.some((code) => !pressed.has(code)))
      pressedCodes = [...pressed].sort();
    if (demoing && !hasStroke((s) => !!s.demo && !s.returning)) demoing = false;
    // 只剩按住不放的键（Shift 已按到底）时画面静止，停掉 rAF，等松键再唤醒。
    const moving = hasStroke((s) => !isHolding(s, now));
    frame = moving ? requestAnimationFrame(advance) : 0;
  }

  const hasStroke = (test: (s: FingerStroke) => boolean) =>
    hands.some((h) => Array.from(strokes[h].values()).some(test));

  /** 立刻画出当前帧，并保证只有一个 rAF 循环；静止后循环自行停止。 */
  function kick(now: number) {
    cancelAnimationFrame(frame);
    advance(now);
  }

  function schedule(
    reach: FingerReach,
    code: string,
    now: number,
    opts: Parameters<typeof scheduleStroke>[7] = {},
  ) {
    scheduleStroke(
      strokes[reach.hand],
      reach.kind,
      now,
      code,
      reach.offset,
      axes,
      aspect[reach.hand],
      opts,
    );
  }

  /** 真实按键（keydown）。减弱动画时不动手，只保留静态提示和键帽变色。 */
  export function press(code: string) {
    cancelDemo();
    if (prefersReducedMotion.current) return;
    const reach = reaches.get(code);
    if (!reach) return;
    const now = performance.now();
    schedule(reach, code, now, { hold: code.startsWith('Shift') ? Infinity : 0 });
    kick(now);
  }

  /**
   * 真实松键（keyup），只用于 Shift 这类按住的键。
   * 字符已经打出、但另一只手的动画还没按下时，Shift 等它一起释放，画面上始终是"先按住 Shift 再敲键"。
   */
  export function release(code: string) {
    const reach = reaches.get(code);
    const s = reach && strokes[reach.hand].get(reach.kind);
    if (!reach || !s || s.code !== code || Number.isFinite(s.hold)) return;
    const now = performance.now();
    let until = now;
    for (const o of strokes[reach.hand === 'L' ? 'R' : 'L'].values())
      if (!o.returning && !o.demo && o.start >= s.start)
        until = Math.max(until, o.start + o.scale * (pressEnd(o) + o.hold));
    strokes[reach.hand].set(reach.kind, releaseHold(s, until));
    kick(now);
  }

  /** 松开所有按住的键（失焦、结课）。 */
  export function releaseAll() {
    const now = performance.now();
    for (const hand of hands)
      for (const [kind, s] of strokes[hand])
        if (!Number.isFinite(s.hold)) strokes[hand].set(kind, releaseHold(s, now));
    if (!atRest) kick(now);
  }

  /** 教学演示：从基准位出发敲一次目标键（需要时先按住对侧 Shift），再回到基准位。 */
  export function demo(code: string, shift: string | undefined, speed: DemoSpeed) {
    if (prefersReducedMotion.current) return;
    // 孩子正在按（例如按住 Shift）时不演示，免得盖掉真实动作。
    if (hasStroke((s) => !s.demo && !s.returning)) return;
    const reach = reaches.get(code);
    if (!reach) return;
    cancelDemo();
    const now = performance.now();
    const scale = DEMO_SPEED[speed];
    const shiftReach = shift ? reaches.get(shift) : undefined;
    let delay = 0;
    if (shiftReach) {
      schedule(shiftReach, shift!, now, { scale, hold: Infinity, demo: true });
      delay = scale * pressEnd(strokes[shiftReach.hand].get(shiftReach.kind)!);
    }
    schedule(reach, code, now, { scale, delay, demo: true });
    if (shiftReach) {
      const map = strokes[shiftReach.hand];
      map.set(
        shiftReach.kind,
        shiftCombo(map.get(shiftReach.kind)!, strokes[reach.hand].get(reach.kind)!),
      );
    }
    demoing = true;
    kick(now);
  }

  /** 取消演示：演示中的手指从当前位置回位，不跳变；还没开始的部分直接撤销。 */
  export function cancelDemo() {
    if (!demoing) return;
    const now = performance.now();
    for (const hand of hands)
      for (const [kind, s] of strokes[hand])
        if (s.demo && !s.returning) {
          if (s.start > now) strokes[hand].delete(kind);
          else strokes[hand].set(kind, retreat(s, now));
        }
    demoing = false;
    kick(now);
  }

  /** 真实按键的动画都回到基准位时 resolve（演示的回位不算）。 */
  export function whenHome() {
    cancelDemo();
    releaseAll();
    if (prefersReducedMotion.current) return;
    const ends = hands.flatMap((hand) =>
      Array.from(strokes[hand].values(), (s) => (s.demo ? 0 : strokeEnd(s))),
    );
    const end = Math.max(0, ...ends);
    if (end <= performance.now()) return;
    return new Promise<void>((resolve) => setTimeout(resolve, end - performance.now()));
  }

  /** 屏幕矩形 → 某只手 SVG 的 viewBox 坐标（未镜像）。 */
  function toSvg(box: Box, hand: Hand) {
    const f = boxes!.frames[hand];
    const sx = f.width / HAND_WIDTH;
    const sy = f.height / HAND_HEIGHT;
    return {
      x: (box.left - f.left) / sx,
      y: (box.top - f.top) / sy,
      width: box.width / sx,
      height: box.height / sy,
    };
  }

  // 双手共用去重后的目标键集合，重叠的键仍按各自的坐标绘制。
  const maskCodes = $derived(new Set([...targets, ...pressedCodes]));

  /** 方向提示：负责的手指离目标键超过半个键距时，从指尖画一条淡色弧线到键中心。 */
  const guides = $derived.by(() => {
    if (!boxes || !(atRest || demoing)) return [];
    return targets.flatMap((code) => {
      const reach = reaches.get(code);
      const key = boxes!.keys.get(code);
      if (!reach || !key) return [];
      const k = toSvg(key, reach.hand);
      const tip = REST_TIP[reach.kind];
      const from = { x: reach.hand === 'R' ? HAND_WIDTH - tip.x : tip.x, y: tip.y };
      const to = { x: k.x + k.width / 2, y: k.y + k.height * 0.55 };
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      if (Math.hypot(dx, dy) < 30) return [];
      // 向外侧拱起，指向键中心前留一点空隙给箭头
      const bow = 0.25;
      const c = {
        x: from.x + dx / 2 - dy * bow,
        y: from.y + dy / 2 + dx * bow * (dy < 0 ? -1 : 1),
      };
      const len = Math.hypot(to.x - c.x, to.y - c.y);
      const end = { x: to.x - ((to.x - c.x) / len) * 10, y: to.y - ((to.y - c.y) / len) * 10 };
      return [
        {
          hand: reach.hand,
          kind: reach.kind,
          d: `M${from.x} ${from.y - 14} Q${c.x} ${c.y} ${end.x} ${end.y}`,
        },
      ];
    });
  });
</script>

<div
  bind:this={root}
  class="hands"
  class:home={home && atRest}
  class:demo={demoing}
  aria-hidden="true"
>
  {#each hands as hand (hand)}
    {@const prefix = id + hand}
    {@const pose = poses[hand]}
    {@const a = aspect[hand]}
    {@const shadow = shadowFor(boxes?.frames[hand])}
    {@const mirror = hand === 'R' ? 'translate(240 0) scale(-1 1)' : ''}
    {@const palm = pose
      ? `translate(${pose.palm.x} ${pose.palm.y}) scale(${1 / a} 1) rotate(${(pose.palm.angle * 180) / Math.PI} ${WRIST.x * a} ${WRIST.y}) scale(${a} 1)`
      : ''}
    <svg
      data-hand={hand}
      class:scoped-shadow={shadow}
      viewBox="0 0 {HAND_WIDTH} {HAND_HEIGHT}"
      preserveAspectRatio="none"
    >
      <defs>
        {#if shadow}
          <filter
            id="{prefix}-shadow"
            x={shadow.x}
            y={shadow.y}
            width={shadow.width}
            height={shadow.height}
            color-interpolation-filters="sRGB"
          >
            <feDropShadow
              dx={shadow.dx}
              dy={shadow.dy}
              stdDeviation={shadow.deviation}
              flood-color="#2a2838"
              flood-opacity="0.13"
            />
          </filter>
        {/if}
        <linearGradient id="{prefix}-back" x1="0" y1="0" x2=".35" y2="1">
          <stop offset=".46" stop-color="var(--skin)" />
          <stop offset="1" stop-color="#ffd2b1" />
        </linearGradient>
        <linearGradient
          id="{prefix}-wool"
          gradientUnits="userSpaceOnUse"
          gradientTransform="translate(-88 212) scale(197 113)"
          x1="0"
          y1="0"
          x2="1"
          y2=".45"
        >
          <stop stop-color="#344264" />
          <stop offset=".33" stop-color="#53658c" />
          <stop offset="1" stop-color="#404e75" />
        </linearGradient>
        <clipPath id="{prefix}-cuff"><path d={cuff} /></clipPath>
        <!-- 整只手统一透明度，目标键上方再淡一些，让键帽字符透出来。 -->
        <mask
          id="{prefix}-see"
          maskUnits="userSpaceOnUse"
          x="-400"
          y="-400"
          width="1100"
          height="1200"
        >
          <rect x="-400" y="-400" width="1100" height="1200" fill="#fff" fill-opacity={opacity} />
          {#if boxes}
            {#each maskCodes as code (code)}
              {@const key = boxes.keys.get(code)}
              {#if key}
                {@const r = toSvg(key, hand)}
                <rect
                  class="see-through"
                  x={r.x}
                  y={r.y}
                  width={r.width}
                  height={r.height}
                  rx="6"
                  fill="#000"
                  fill-opacity={Math.max(0, 1 - HAND_OVER_KEY_OPACITY / opacity)}
                />
              {/if}
            {/each}
          {/if}
        </mask>
        <marker
          id="{prefix}-arrow"
          viewBox="0 0 10 10"
          refX="5"
          refY="5"
          markerWidth="5"
          markerHeight="5"
          orient="auto-start-reverse"
        >
          <path d="M0 0 L10 5 L0 10z" fill="context-stroke" />
        </marker>
      </defs>
      <!-- 阴影留在 SVG 绘制组内，仅覆盖手和方向提示，仍在透视遮罩之后合成。 -->
      <g filter={shadow ? `url(#${prefix}-shadow)` : undefined}>
        <g mask="url(#{prefix}-see)">
          <g transform="{mirror} {palm}">
            <!-- 手背两侧一直延伸到袖内；指缝的留白由上层手指的曲线勾出。 -->
            <path
              fill="url(#{prefix}-back)"
              d="M-7 101 Q-6 85 2 72 L26 81 L80 79 L131 87 L151 100 L156 163 L178 146 L193 162 L205 184 L161 221 C140 232 120 249 102 257 Q88 263 80 275 L-27 225 Q-17 182 -14 145 Q-12 119 -7 101Z"
            />
            <path
              class="skin-shade"
              d="M76 271 Q85 250 107 242 C128 234 139 221 158 212 Q185 199 198 186 Q184 209 161 221 C140 232 120 249 102 257 Q88 263 80 275Z"
            />
            <path
              class="hand-line"
              d="M-27 225 Q-17 182 -14 145 Q-12 119 -7 101 M161 221 C140 232 120 249 102 257 Q88 263 80 275"
            />

            {#each artwork as f (f.kind)}
              {@const stroke = strokes[hand].get(f.kind)}
              {@const shape = f.poseAt(pose?.fingers[f.kind] ?? REST_FINGER, a)}
              {@const hint = atRest && matches(finger, hand, f.kind)}
              {@const active = !!stroke && !stroke.returning}
              <g
                class="fg"
                class:on={hint}
                class:striking={active}
                class:soft={atRest && matches(soft, hand, f.kind)}
                class:homekey={f.kind === 'index'}
                style:--zone="var(--{f.kind})"
              >
                <defs>
                  <linearGradient
                    id="{prefix}-{f.kind}"
                    gradientUnits="userSpaceOnUse"
                    x1={active ? shape.tip.x : f.fade[0]}
                    y1={active ? shape.tip.y : f.fade[1]}
                    x2={f.fade[2]}
                    y2={f.fade[3]}
                  >
                    <stop offset={active ? 0.65 : 0} stop-color="var(--finger-fill)" />
                    <stop offset="1" stop-color="var(--skin)" />
                  </linearGradient>
                </defs>
                <path d={shape.contour} fill="url(#{prefix}-{f.kind})" />
                <path class="skin-shade" d={shape.shade} />
                <path class="nail" d={f.nail} transform={shape.padTransform} />
                <path class="fold" d={shape.fold} />
                <path class="hand-line finger-line" d={shape.contour} />
                {#if hint}
                  <path
                    class="tap-rays"
                    transform="translate({f.tip[0]} {f.tip[1]})"
                    d="M-4 -5 l-2 -4 M2 -6 l1 -6 M8 -3 l4 -3"
                  />
                {/if}
              </g>
            {/each}

            <!-- 指节处薄薄的暖色暗面。 -->
            <path
              class="knuckles"
              d="M3 104 q4 -5 4 -1 q-1 5 -5 7 q-2 -1 1 -6Z M39 96 q4 -4 3 1 l-3 5 q-3 2 -2 -1Z M86 96 q4 -5 4 -1 q-1 5 -5 8 q-2 -2 1 -7Z M116 108 q5 -6 5 -1 q-1 6 -6 9 q-2 -2 1 -8Z"
            />

            <path d={cuff} fill="url(#{prefix}-wool)" />
            <g clip-path="url(#{prefix}-cuff)">
              <path class="cuff-edge" d="M-43 238 Q-36 213 -22 215 Q25 219 62 243" />
              <path
                class="rib"
                d="M-24 210 Q-42 252 -72 326 L-129 466 M-5 213 Q-23 254 -50 326 L-103 466 M14 218 Q-2 259 -27 326 L-79 466 M33 224 Q19 263 -4 326 L-55 466 M51 232 Q39 267 20 326 L-25 466 M68 241 Q59 275 44 326 L3 466 M83 254 Q79 278 69 326 L40 466 M96 273 L81 466"
              />
            </g>
            <path class="hand-line" d={cuff} />
          </g>
        </g>
        {#each guides.filter((g) => g.hand === hand) as g (g.kind)}
          <path
            class="guide"
            style:--zone="var(--{g.kind})"
            d={g.d}
            marker-end="url(#{prefix}-arrow)"
          />
        {/each}
      </g>
    </svg>
  {/each}
</div>
