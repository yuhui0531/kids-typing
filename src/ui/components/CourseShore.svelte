<!-- 课程岛共用海岸，用同一条轮廓画浅滩、沙层和草地。by AI.Coding -->
<script lang="ts">
  import { landmarks, palm } from '../art/island-art';

  let {
    unit,
    theme,
    current,
    locked,
  }: {
    unit: number;
    theme: number;
    current: boolean;
    locked: boolean;
  } = $props();

  const id = $props.id();
  // 每座岛有自己的地标，正在练习的岛跟随孩子选择的主题。
  const feature = $derived(current ? landmarks[theme] : unit === 0 ? palm : landmarks[unit]);
</script>

<div class="coast" class:locked class:current aria-hidden="true">
  <svg
    class="land"
    class:reflected={unit % 2 === 1}
    viewBox="0 0 300 420"
    preserveAspectRatio="none"
  >
    <defs>
      <path
        {id}
        vector-effect="non-scaling-stroke"
        d="M151 3C188 -1 216 22 235 27C276 37 295 67 287 116Q284 134 294 164C305 201 280 213 286 244Q303 309 263 330C232 349 242 384 183 397Q146 416 106 394C62 388 63 354 35 339C9 318 4 280 14 249C23 222 -6 196 8 154C18 124 6 101 19 73Q37 37 77 35C101 32 112 6 151 3Z"
      />
    </defs>
    <g stroke="var(--ink)" stroke-linejoin="round" stroke-width="3">
      <use
        href="#{id}"
        fill="var(--shore)"
        stroke="var(--shore)"
        stroke-width="19"
        transform="translate(0 7)"
      />
      <use href="#{id}" fill="var(--cliff)" transform="translate(0 8)" />
      <use href="#{id}" fill="var(--sand)" />
      <use
        href="#{id}"
        stroke="none"
        fill="var(--grass)"
        transform="translate(13 10) scale(.912 .93)"
      />
    </g>
    <g stroke="#245734" stroke-opacity=".32" stroke-width="3" fill="none" stroke-linecap="round">
      <path
        d="M32 153l-3 -5m7 4 4 -7M267 215l-4 -6m8 5 4 -8M63 311l-5 -6m9 4 1 -6M225 89l2 -6m-6 5 -3 -4M196 362l-4 -6m9 6 4 -7"
      />
    </g>
    <path
      fill="#fffdf5"
      d="M62 75l2 -8 2 8 6 2 -6 2 -2 8 -2 -8 -6 -2zM250 280l2 -7 2 7 6 2 -6 2 -2 8 -2 -8 -6 -2z"
    />
    <path
      stroke="#fff"
      stroke-width="3.5"
      opacity=".9"
      d="M17 353q8 7 16 0q8 7 16 0M266 48q6 5 12 0q6 5 12 0"
      fill="none"
      stroke-linecap="round"
    />
  </svg>
  <svg class="landmark" viewBox="-66 -126 132 144" stroke-linecap="round" stroke-linejoin="round">
    <ellipse rx="46" ry="10" fill="#224453" opacity=".18" />
    <!-- eslint-disable-next-line svelte/no-at-html-tags -- 只渲染项目内置的矢量地标 -->
    {@html feature}
  </svg>
</div>

<style>
  .coast {
    position: absolute;
    inset: 0;
    pointer-events: none;
    --shore: color-mix(in srgb, var(--sea-2) 65%, white);
    --cliff: color-mix(in srgb, var(--sand) 70%, #925431);
  }
  .land {
    width: 100%;
    height: 100%;
    overflow: visible;
  }
  .reflected {
    transform: scaleX(-1);
  }
  .current {
    --shore: #ffea91;
  }
  .locked {
    --grass: #dcebd6;
    --sand: #f4ebd5;
    --ink: #607985;
    --cliff: #c3c7b7;
  }
  .landmark {
    position: absolute;
    width: min(27%, 22cqh);
    top: -4%;
    right: 4%;
  }
  .locked .landmark {
    opacity: 0.64;
    filter: saturate(0.45);
  }
</style>
