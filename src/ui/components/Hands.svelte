<script lang="ts">
  import { onMount } from 'svelte';
  import { prefersReducedMotion } from 'svelte/motion';
  import { SvelteMap } from 'svelte/reactivity';
  import type { Finger, FingerKind, Hand } from '../../engine/fingers';
  import {
    fingerReach,
    handPose,
    HAND_WIDTH,
    HAND_HEIGHT,
    REST,
    REST_TOUCH,
    REST_TIP,
    STROKE_MS,
    strokePosition,
    type FingerReach,
    type FingerStroke,
  } from '../../engine/fingerReach';
  import { prepareFingerShape } from './fingerShape';

  let {
    finger = undefined,
    soft = undefined,
    home = false,
  }: { finger?: Finger; soft?: Finger; home?: boolean } = $props();

  const id = $props.id();

  // 横纵各 60 个绘图单位对应一列、一排键距。左手四个落点距各列起点半个键距。
  const fingers = [
    {
      kind: 'pinky',
      contour:
        'M-7 101 C-6 83 -10 59 -8 41 Q-7 26 6 13 C12 5 18 -6 27 -8 C36 -11 45 -4 45 5 Q45 14 35 23 Q24 33 23 46 C21 59 23 74 26 83',
      shade: 'M26 83 Q18 78 18 58 Q16 35 28 22 Q41 9 42 0 Q49 9 35 23 Q24 33 23 46 Q21 69 26 83Z',
      nail: 'M20 -3 Q28 -10 35 -5 Q41 -1 39 5 Q32 8 25 5 Q21 3 20 -3Z',
      fold: 'M-1 34 Q3 30 9 30',
      tip: [30, -7],
      fade: [-2, 74, 6, 96],
      pivot: 101,
    },
    {
      kind: 'ring',
      contour:
        'M26 83 C32 76 33 61 36 48 Q39 26 53 11 C64 -2 73 -15 87 -14 C99 -14 109 -6 108 3 Q107 14 94 20 C85 25 83 38 80 50 Q75 72 80 82',
      shade:
        'M80 82 Q72 78 73 65 Q74 30 87 18 Q104 8 106 -1 Q112 11 94 20 C84 26 83 40 80 50 Q75 72 80 82Z',
      nail: 'M79 -6 Q88 -12 97 -6 Q103 -2 101 3 Q94 6 86 3 Q81 1 79 -6Z',
      fold: 'M46 28 Q52 25 59 27',
      tip: [90, -10],
      fade: [54, 58, 54, 82],
      pivot: 83,
    },
    {
      kind: 'middle',
      contour:
        'M80 82 C89 74 94 57 98 42 Q104 22 118 9 C130 -4 141 -16 154 -14 C166 -12 175 -4 172 6 Q170 16 157 22 Q145 30 140 46 C134 60 128 76 131 89',
      shade:
        'M131 89 Q124 85 125 73 Q130 39 148 20 Q167 10 170 0 Q177 12 157 22 Q145 30 140 46 Q128 78 131 89Z',
      nail: 'M138 -7 Q148 -12 157 -6 Q164 -2 162 4 Q155 7 146 3 Q140 1 138 -7Z',
      fold: 'M107 28 Q115 26 123 31',
      tip: [150, -10],
      fade: [109, 61, 106, 86],
      pivot: 89,
    },
    {
      kind: 'index',
      contour:
        'M131 89 C141 80 149 60 157 47 Q167 29 183 15 C193 5 199 -6 209 -8 C221 -11 231 -3 230 7 Q229 16 217 29 Q201 49 189 75 C175 98 160 138 156 164',
      shade:
        'M156 164 Q154 149 164 120 Q178 75 205 36 Q225 12 229 1 Q234 11 217 29 Q201 49 189 75 Q163 124 156 164Z',
      nail: 'M198 -1 Q204 -10 213 -6 Q223 -4 223 3 Q220 10 212 10 Q204 7 198 -1Z',
      fold: 'M168 37 Q175 38 183 45',
      tip: [210, -7],
      fade: [160, 86, 134, 96],
      pivot: 164,
    },
    {
      kind: 'thumb',
      contour:
        'M156 164 C169 161 181 147 191 135 Q200 121 216 112 C226 105 237 102 245 106 C255 110 258 120 252 128 Q245 138 232 147 C220 158 214 172 205 185 Q192 205 161 221',
      shade:
        'M161 221 Q188 201 197 183 Q215 150 226 143 Q248 127 250 111 Q261 121 252 128 Q245 138 232 147 C220 158 214 172 205 185 Q192 205 161 221Z',
      nail: 'M230 117 Q236 107 244 109 Q253 111 253 119 Q250 129 241 133 Q234 129 230 117Z',
      fold: 'M199 145 Q205 146 211 152',
      tip: [242, 107],
      fade: [185, 181, 160, 184],
      pivot: 221,
    },
  ] satisfies {
    kind: FingerKind;
    contour: string;
    shade: string;
    nail: string;
    fold: string;
    tip: [number, number];
    /** 上色从指根的斜切面自然过渡到手背。 */
    fade: [number, number, number, number];
    pivot: number;
  }[];

  const matches = (hint: Finger | undefined, hand: Hand, kind: FingerKind) =>
    hint?.kind === kind && (kind === 'thumb' || hint.hand === hand);

  const cuff =
    'M-153 465 L-88 325 L-44 231 Q-37 212 -22 212 C14 212 64 233 87 261 Q99 277 109 325 L138 465Z';

  const artwork = fingers.map((f) => ({ ...f, ...prepareFingerShape(f, REST_TIP[f.kind]) }));
  const axes = new Map(artwork.map((f) => [f.kind, f.axis]));
  const hands = ['L', 'R'] as const;
  let root: HTMLDivElement;
  const reaches = new SvelteMap<string, FingerReach>();
  const strokes = {
    L: new SvelteMap<FingerKind, FingerStroke>(),
    R: new SvelteMap<FingerKind, FingerStroke>(),
  };
  const atRest = $derived(!strokes.L.size && !strokes.R.size);
  let aspect = $state({ L: 1, R: 1 });
  let frame = 0;
  let time = $state(0);

  onMount(() => {
    const keyboard = root.closest('.kb')!;
    const rows = Array.from(keyboard.querySelectorAll<HTMLElement>('.row'), (row) => ({
      row,
      keys: row.querySelectorAll<HTMLElement>('.k[data-code]'),
    }));
    const left = root.querySelector<SVGSVGElement>('svg[data-hand="L"]')!;
    const right = root.querySelector<SVGSVGElement>('svg[data-hand="R"]')!;
    function measure() {
      const frames = { L: left.getBoundingClientRect(), R: right.getBoundingClientRect() };
      for (const hand of hands) {
        const { width, height } = frames[hand];
        if (width && height) aspect[hand] = width / HAND_WIDTH / (height / HAND_HEIGHT);
      }
      reaches.clear();
      for (const { row, keys } of rows) {
        const origin = row.getBoundingClientRect();
        for (const key of keys) {
          const code = key.dataset.code!;
          // offset 不受键帽高亮、下压和晃动的 transform 影响。
          const reach = fingerReach(
            code,
            {
              left: origin.left + key.offsetLeft,
              top: origin.top + key.offsetTop,
              width: key.offsetWidth,
              height: key.offsetHeight,
            },
            frames,
          );
          if (reach) reaches.set(code, reach);
        }
      }
    }
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(keyboard, { box: 'border-box' });
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  });

  function advance(now: number) {
    time = now;
    for (const hand of hands) {
      for (const [kind, stroke] of strokes[hand]) {
        if (now - stroke.start >= STROKE_MS) strokes[hand].delete(kind);
      }
    }
    frame = atRest ? 0 : requestAnimationFrame(advance);
  }

  export function press(code: string) {
    const reach = reaches.get(code);
    if (!reach) return;
    const hand = strokes[reach.hand];
    const previous = hand.get(reach.kind);
    const now = performance.now();
    hand.set(reach.kind, {
      start: now,
      from: previous ? strokePosition(previous, now) : REST_TOUCH,
      to: reach.offset,
    });
    time = now;
    if (!frame) frame = requestAnimationFrame(advance);
  }

  export function whenHome() {
    if (atRest || prefersReducedMotion.current) return;
    const lastPress = Math.max(
      ...hands.flatMap((hand) => Array.from(strokes[hand].values(), (s) => s.start)),
    );
    return new Promise<void>((resolve) =>
      setTimeout(resolve, lastPress + STROKE_MS - performance.now()),
    );
  }
</script>

<div bind:this={root} class="hands" class:home={home && atRest} aria-hidden="true">
  {#each hands as hand (hand)}
    {@const prefix = id + hand}
    {@const pose =
      strokes[hand].size && !prefersReducedMotion.current
        ? handPose(strokes[hand], time, axes, aspect[hand])
        : undefined}
    {@const mirror = hand === 'R' ? 'translate(240 0) scale(-1 1)' : ''}
    <svg data-hand={hand} viewBox="0 0 {HAND_WIDTH} {HAND_HEIGHT}" preserveAspectRatio="none">
      <defs>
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
      </defs>
      <g transform="{mirror} translate({pose?.palm.x ?? 0} {pose?.palm.y ?? 0})">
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
          {@const offset = pose?.fingers[f.kind] ?? REST}
          {@const shape = f.poseAt(offset)}
          {@const hint = atRest && matches(finger, hand, f.kind)}
          <g
            class="fg"
            class:on={hint}
            class:striking={!!stroke}
            class:soft={atRest && matches(soft, hand, f.kind)}
            class:homekey={f.kind === 'index'}
            style:transform-origin="0px {f.pivot}px"
          >
            <defs>
              <linearGradient
                id="{prefix}-{f.kind}"
                gradientUnits="userSpaceOnUse"
                x1={stroke ? REST_TIP[f.kind].x + offset.x : f.fade[0]}
                y1={stroke ? REST_TIP[f.kind].y + offset.y : f.fade[1]}
                x2={f.fade[2]}
                y2={f.fade[3]}
              >
                <stop offset={stroke ? 0.65 : 0} stop-color="var(--finger-fill)" />
                <stop offset="1" stop-color="var(--skin)" />
              </linearGradient>
            </defs>
            <path d={shape.contour} fill="url(#{prefix}-{f.kind})" />
            <path class="skin-shade" d={shape.shade} />
            <path class="nail" d={f.nail} transform={shape.padTransform} />
            <path class="fold" d={shape.fold} />
            <path class="hand-line" d={shape.contour} />
            {#if hint || stroke}
              <path
                class="tap-rays"
                transform="{shape.padTransform ?? ''} translate({f.tip[0]} {f.tip[1]})"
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
    </svg>
  {/each}
</div>
