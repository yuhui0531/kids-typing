<!-- 带框头像共用原插画，装饰位于外圈并给动物轮廓留出空间。by AI.Coding -->
<script lang="ts">
  import { avatarSvg } from '../art';
  import { app } from '../state.svelte';
  import { isAvatarFrame, type AvatarFrame } from '../../engine/member-appearance';

  let {
    name,
    size = 110,
    frame,
    animated = true,
  }: {
    name: string;
    size?: number;
    frame?: AvatarFrame;
    animated?: boolean;
  } = $props();

  const gradientId = $props.id();
  const motion = $derived(animated && app.profile?.settings.animations !== false);
  const frameArt = {
    'shell-gold': {
      light: '#FFF2B0',
      deep: '#BE7834',
      line: '#80522B',
      details: `<path d="M43 97q-8-6-7-13 1-5 6-4 2-6 8-4 5-5 10 0 6-2 8 4 5-1 6 4 1 7-7 13l-8 4h-8Z" fill="#FFD67C"/>
        <path d="m42 84 8 13m0-18 4 17m6-17-4 17m12-12-8 13" stroke="#BA7940" fill="none"/>
        <circle cx="13" cy="50" r="3.5" fill="#FFEFC0"/><circle cx="97" cy="50" r="3.5" fill="#FFEFC0"/>`,
    },
    'pearl-tide': {
      light: '#D1FBF6',
      deep: '#358FA6',
      line: '#265F79',
      details: `<path d="M13 77q6 10 16 10-6 4-10 1m78-11q-6 10-16 10 6 4 10 1" fill="#79DCCB"/>
        <circle cx="45" cy="96" r="5" fill="#FFF7E5"/><circle cx="55" cy="98" r="6" fill="#FFFEF1"/><circle cx="65" cy="96" r="5" fill="#FFF7E5"/>
        <path d="M53 96q2-2 4-1" fill="none" stroke="#FFF"/><circle cx="22" cy="25" r="3" fill="#F7F5E8"/><circle cx="88" cy="25" r="3" fill="#F7F5E8"/>`,
    },
    'coral-bloom': {
      light: '#FFD5B7',
      deep: '#D97288',
      line: '#974C66',
      details: `<path d="M23 89c-8-1-13-10-12-16q5 0 10 8-2-8 4-10 4 6 1 13 8-4 12 1-5 7-15 4Zm64 0c8-1 13-10 12-16q-5 0-10 8 2-8-4-10-4 6-1 13-8-4-12 1 5 7 15 4Z" fill="#F9939C"/>
        <path d="M53 94q-10-6-12 1-1 5 7 6 7 8 15 0 8-1 7-6-2-7-12-1Z" fill="#E68AB2"/>
        <circle cx="55" cy="98" r="4" fill="#FFE1A0"/><path d="M32 14q-6-3-9 2 5 4 9-2m46 0q6-3 9 2-5 4-9-2" fill="#FFE4CE"/>`,
    },
    'star-compass': {
      light: '#B8BAF6',
      deep: '#51467D',
      line: '#362F5C',
      details: `<path d="M55 3l4 8 8 4-8 4-4 8-4-8-8-4 8-4Z" fill="#FFE019"/>
        <path d="M55 87l3 6 7 3-7 3-3 7-3-7-7-3 7-3Z" fill="#FFDBA0"/>
        <path d="M14 47l2 5 5 3-5 3-2 5-2-5-5-3 5-3Zm82 0 2 5 5 3-5 3-2 5-2-5-5-3 5-3Z" fill="#CEEEFD"/>
        <circle cx="26" cy="26" r="2" fill="#F6E9FF"/><circle cx="84" cy="26" r="2" fill="#F6E9FF"/>`,
    },
    'orbit-stars': {
      light: '#BDAEFB',
      deep: '#4D4D8C',
      line: '#383666',
      details: `<circle cx="55" cy="55" r="46" stroke="#CFDFFF" stroke-width="1.7" stroke-dasharray="2 7"/>
        <g class="avatar-orbit" fill="#FFDB84">
          <path d="m56 2 3 6 6 3-6 2-3 6-3-6-6-2 6-3Z"/>
          <path d="m100 75 2 4 4 2-4 2-2 4-2-4-4-2 4-2Z" fill="#D5EEFF"/>
          <path d="m30 91 2 4 5 2-5 2-2 4-2-4-4-2 4-2Z" fill="#F2CEFF"/>
        </g>`,
    },
    'bubble-glass': {
      light: '#D0FFFD',
      deep: '#48A8BE',
      line: '#33758D',
      details: `<path d="M12 40A46 46 0 0 1 89 23M21 87a46 46 0 0 0 78-18" stroke="#F0FFFE" stroke-width="2.4" stroke-linecap="round"/>
        <g class="avatar-bubble" fill="#D8FCFF" stroke="#4BA4C0">
          <circle cx="11" cy="67" r="6.4"/><circle cx="20" cy="85" r="4.6"/>
          <circle cx="99" cy="49" r="7"/><circle cx="92" cy="30" r="4.8"/><circle cx="86" cy="17" r="3"/>
          <path d="M8 67q0-3 2-3m87-15q0-4 3-4" stroke="#FFF" stroke-linecap="round"/>
        </g>`,
    },
    'petal-breeze': {
      light: '#FFE3CE',
      deep: '#DC87A9',
      line: '#A45783',
      details: `<path d="M13 71Q23 102 53 100m44-29q-10 31-40 29" stroke="#8A9C72" stroke-width="2.2" fill="none" stroke-linecap="round"/>
        <path d="M15 76q10-3 12 10-10 0-12-10m16 16q7-7 14 4-11 4-14-4m64-16q-10-3-12 10 10 0 12-10M79 92q-7-7-14 4 11 4 14-4" fill="#B6C596"/>
        <g class="avatar-petal">
          <path d="M19 20q5-10 14-4 2 8-12 12Zm62-4q9-6 14 4l-2 8q-14-4-12-12Zm-31 81q-9-7-5-12 7 0 10 6 3-6 10-6 4 5-5 12l-5 7Z" fill="#FFD0DD"/>
          <circle cx="55" cy="97" r="3" fill="#FFECB5"/>
        </g>`,
    },
    'aurora-glow': {
      light: '#B9F5E5',
      deep: '#6677BB',
      line: '#3E618D',
      details: `<circle class="avatar-shimmer" cx="55" cy="55" r="45.5" stroke="#E0FFF9" stroke-width="2.6" stroke-dasharray="44 13 23 17 58 18"/>
        <path d="M12 59q10-8 12-18m74 10Q87 61 86 70" stroke="#C6F3FD" stroke-width="3" stroke-linecap="round"/>
        <path d="m55 2 2.5 7 7 3-7 2.5-2.5 7-3-7-7-2.5 7-3Z" fill="#E1FBF1"/>
        <path d="m54 94 2 5 5 2-5 2-2 5-2-5-5-2 5-2Z" fill="#D5C5FF"/>`,
    },
    'lantern-festival': {
      light: '#ffe5a0',
      deep: '#c6535b',
      line: '#853c46',
      details: `<circle cx="55" cy="55" r="46.5" stroke="#ffdb85" stroke-dasharray="2 3"/>
        <g class="avatar-petal" fill="#eb7564">
          <rect x="11" y="34" width="15" height="16" rx="6"/><rect x="84" y="34" width="15" height="16" rx="6"/>
          <path d="M14 34h9m-9 16h9m-4 0v7m68-23h9m-9 16h9m-4 0v7" stroke="#ffe5a0"/>
        </g>
        <path d="M35 96q20 11 40 0M45 11q10-6 20 0" stroke="#ffdf8d" stroke-width="2.5"/>`,
    },
    'lotus-ripples': {
      light: '#e2f3c1',
      deep: '#55a49c',
      line: '#3d716a',
      details: `<circle class="avatar-shimmer" cx="55" cy="55" r="46.5" stroke="#e5ffea" stroke-dasharray="30 12 18 12" stroke-width="2.5"/>
        <path d="M14 74q17 21 38 21m44-21Q79 95 58 95" fill="none" stroke="#c7eac4"/>
        <path class="avatar-petal" d="M55 102q-15 0-19-11 9-4 16 5-7-10 3-17 10 7 3 17 7-9 16-5-4 11-19 11Z" fill="#ffbecb"/>
        <circle cx="20" cy="31" r="3" fill="#fff8c9"/><circle cx="90" cy="31" r="3" fill="#fff8c9"/>`,
    },
    'snow-prism': {
      light: '#edfcff',
      deep: '#83a7d8',
      line: '#51769d',
      details: `<path d="m55 8 41 24v46l-41 24L14 78V32Z" stroke="#b9ecf8"/>
        <g class="avatar-orbit" stroke="#effdff" stroke-width="2" stroke-linecap="round">
          <path d="M55 4v16m-7-12 14 8m-14 0 14-8M18 75v14m-6-10 12 6m-12 0 12-6m68-4v14m-6-10 12 6m-12 0 12-6"/>
        </g>
        <path d="m29 19 3 4-3 4-3-4Zm52 0 3 4-3 4-3-4Z" fill="#e9dcff"/>`,
    },
    'reef-lights': {
      light: '#ffdfd4',
      deep: '#5e9cac',
      line: '#49657b',
      details: `<path d="M15 83V70m0 10-6-3m6 0 7-5m73 11V70m0 10 6-3m-6 0-7-5" stroke="#f49596" stroke-width="3" stroke-linecap="round"/>
        <g class="avatar-bubble" fill="#ffe2bb"><circle cx="13" cy="59" r="4"/><circle cx="22" cy="48" r="3"/><circle cx="97" cy="59" r="4"/><circle cx="88" cy="48" r="3"/><circle cx="56" cy="97" r="3"/></g>
        <path d="M33 96q22 9 44 0" stroke="#e7f4dc"/>`,
    },
    clockwork: {
      light: '#f5dd9c',
      deep: '#8b726b',
      line: '#574751',
      details: `<circle cx="55" cy="55" r="46.5" stroke="#714f49" stroke-dasharray="2 4" stroke-width="4"/>
        <g class="avatar-orbit" fill="#ddaf70">
          <path d="m52 5 6 0 1 4 4 1v6l-4 1-1 4h-6l-1-4-4-1v-6l4-1Z"/>
          <path d="m80 89 6-1 2 3 4 1 1 6-4 2-1 4-6 1-2-3-4-1-1-6 4-2Z"/>
          <circle cx="55" cy="13" r="2.5" fill="#644e5c"/><circle cx="84" cy="96" r="2.5" fill="#644e5c"/>
        </g>
        <path d="M20 26l6 4m64-4-6 4M40 99l2-4m28 4-2-4" stroke="#fff0bc" stroke-width="2"/>`,
    },
    'kite-breeze': {
      light: '#fff0ba',
      deep: '#74bac1',
      line: '#487384',
      details: `<path d="M12 75q9 24 35 26m17 0q25-1 34-25M22 18q13-9 28-10m12 0q17 2 27 11" stroke="#e6faf0" stroke-width="2.2" stroke-linecap="round"/>
        <path d="M16 81q-5 10 12 9 5-1 3 5-1 3 8 6m49-80q10 1 11 12 0 5 4 5" fill="none" stroke="#f6deb0" stroke-width="1.5"/>
        <g class="avatar-sway">
          <path d="m17 63 9 9-8 12-9-11Z" fill="#facf87"/><path d="m17 63 1 21m-9-11 17-1" stroke="#c48e72"/>
          <path d="m85 8 10 8-6 12-11-8Z" fill="#f6b5ab"/><path d="m85 8 4 20m-11-8 17-4" stroke="#bd7785"/>
        </g>
        <path class="avatar-spark" d="m52 101 3-5 3 5-3 5Z" fill="#fff0be"/>`,
    },
    'honeycomb-glow': {
      light: '#fff0b9',
      deep: '#c89050',
      line: '#916449',
      details: `<circle cx="55" cy="55" r="46.5" stroke="#ffebaa" stroke-dasharray="1 3" stroke-width="2.5"/>
        <g fill="#efb765" stroke="#a8774d">
          <path d="m16 22 5-3 5 3v6l-5 3-5-3Zm-5 9 5-3 5 3v6l-5 3-5-3Zm12 0 5-3 5 3v6l-5 3-5-3Z"/>
          <path d="m79 80 5-3 5 3v6l-5 3-5-3Zm-6 9 5-3 5 3v6l-5 3-5-3Zm12 0 5-3 5 3v6l-5 3-5-3Z"/>
        </g>
        <g fill="#fff4ba" stroke="none">
          <path class="avatar-spark" d="m83 15 2 5 5 2-5 1-2 5-1-5-5-1 5-2Z"/>
          <path class="avatar-spark" style="animation-delay:-2s" d="m29 89 2 5 5 2-5 1-2 5-1-5-5-1 5-2Z"/>
          <circle cx="98" cy="56" r="2.3"/><circle cx="54" cy="11" r="2.6"/>
        </g>`,
    },
    'moon-chart': {
      light: '#e1e5fd',
      deep: '#8083bb',
      line: '#4b527e',
      details: `<circle class="avatar-shimmer" cx="55" cy="55" r="46.5" stroke="#edf2ff" stroke-dasharray="12 7 1 6" stroke-width="1.8"/>
        <path d="m55 6 49 49-49 49L6 55Z" fill="none" stroke="#a6b8db" stroke-width=".9" stroke-dasharray="1 4"/>
        <g class="avatar-orbit">
          <path d="M63 10q-11 3-8 13-10-2-9-10 2-9 13-7Z" fill="#fff0ac" stroke="#7b7097"/>
          <path d="m99 67 2 5 5 2-5 2-2 5-2-5-5-2 5-2Zm-70 25 2 5 5 2-5 2-2 5-2-5-5-2 5-2Z" fill="#e8e6ff" stroke="#788bb4"/>
        </g>
        <path d="m17 26 5 2-2 4m69 47 4 2-1 4" fill="none" stroke="#fff2b9"/>`,
    },
    'berry-fireflies': {
      light: '#f3f4bd',
      deep: '#78ab83',
      line: '#4f775d',
      details: `<path d="M17 73q4 23 27 26m49-26Q89 96 66 99M22 24q12-12 26-12m16 0q13 0 24 12" stroke="#426d62" stroke-width="2.4" stroke-linecap="round"/>
        <path d="M21 80q-9-1-9-9 8 0 9 9Zm5 9q-1-8 7-12 1 8-7 12Zm63-9q9-1 9-9-8 0-9 9Zm-5 9q1-8-7-12-1 8 7 12Z" fill="#bcdb9d"/>
        <path d="M38 97q7-9 17 1 10-10 17-1-6 8-17 2-11 6-17-2Z" fill="#91ba84"/>
        <g fill="#e98d9f" stroke="#a25f7a"><circle cx="34" cy="92" r="3.7"/><circle cx="40" cy="95" r="3"/><circle cx="76" cy="92" r="3.7"/><circle cx="70" cy="95" r="3"/></g>
        <g fill="#fff4a6" stroke="none"><circle class="avatar-spark" cx="21" cy="32" r="3.4"/><circle class="avatar-spark" style="animation-delay:-1.5s" cx="92" cy="42" r="3.7"/><circle class="avatar-spark" style="animation-delay:-3s" cx="59" cy="9" r="3"/></g>`,
    },
  } satisfies Record<
    Exclude<AvatarFrame, 'none'>,
    { light: string; deep: string; line: string; details: string }
  >;
  const border = $derived(isAvatarFrame(frame) && frame !== 'none' ? frameArt[frame] : undefined);
</script>

<svg
  class:motion
  viewBox="0 0 110 110"
  style:width="{size}px"
  style:height="{size}px"
  aria-hidden="true"
>
  {#if border}
    <defs>
      <linearGradient id={gradientId} x1="0%" x2="100%" y1="0%" y2="100%">
        <stop stop-color={border.light} />
        <stop offset=".56" stop-color={border.deep} />
        <stop offset="1" stop-color={border.light} />
      </linearGradient>
    </defs>
    <circle
      cx="55"
      cy="55"
      r="49"
      fill="url(#{gradientId})"
      stroke={border.line}
      stroke-width="2.6"
    />
    <circle cx="55" cy="55" r="44" fill="none" stroke={border.light} stroke-width="1.5" />
    <g transform="translate(12.1 12.1) scale(.78)">
      <!-- eslint-disable-next-line svelte/no-at-html-tags -- 内置头像插画 -->
      {@html avatarSvg(name, gradientId)}
    </g>
    <circle cx="55" cy="55" r="40.5" fill="none" stroke={border.line} stroke-width="1.1" />
    <g
      fill="none"
      stroke={border.line}
      stroke-width="1.6"
      stroke-linejoin="round"
      data-avatar-frame={frame}
    >
      <!-- eslint-disable-next-line svelte/no-at-html-tags -- 内置头像框装饰 -->
      {@html border.details}
    </g>
  {:else}
    <!-- eslint-disable-next-line svelte/no-at-html-tags -- 内置头像插画 -->
    {@html avatarSvg(name, gradientId)}
  {/if}
</svg>

<style>
  /* 只移动插画内的小部件，缩略图停用动画时保留完整图案。 */
  @media (prefers-reduced-motion: no-preference) {
    .motion :global(.avatar-float) {
      animation: avatar-float 5s ease-in-out infinite;
    }
    .motion :global(.avatar-wing) {
      transform-box: fill-box;
      transform-origin: center;
      animation: avatar-wing 3.4s ease-in-out infinite;
    }
    .motion :global(.avatar-bubble) {
      animation: avatar-bubble 5.2s ease-in-out infinite;
    }
    .motion :global(.avatar-sway) {
      transform-box: fill-box;
      transform-origin: 50% 80%;
      animation: avatar-sway 4.2s ease-in-out infinite;
    }
    .motion :global(.avatar-color-wave) {
      animation: avatar-color-wave 5.8s ease-in-out infinite alternate;
    }
    .motion :global(.avatar-breathe) {
      transform-box: fill-box;
      transform-origin: center;
      animation: avatar-breathe 3.8s ease-in-out infinite;
    }
    .motion :global(.avatar-drift) {
      animation: avatar-drift 7s ease-in-out infinite alternate;
    }
    .motion :global(.avatar-fall) {
      animation: avatar-fall 4.6s ease-in-out infinite;
    }
    .motion :global(.avatar-spark) {
      animation: avatar-spark 4.6s ease-in-out infinite;
    }
    .motion :global(.avatar-orbit) {
      transform-origin: center;
      animation: avatar-orbit 15s linear infinite;
    }
    .motion :global(.avatar-petal) {
      transform-origin: center;
      animation: avatar-petal 6s ease-in-out infinite;
    }
    .motion :global(.avatar-shimmer) {
      animation: avatar-shimmer 8s linear infinite;
    }
  }
  @keyframes avatar-float {
    50% {
      transform: translateY(-4px);
    }
  }
  @keyframes avatar-wing {
    50% {
      transform: scaleX(0.8);
    }
  }
  @keyframes avatar-bubble {
    50% {
      transform: translateY(-5px);
      opacity: 0.68;
    }
  }
  @keyframes avatar-spark {
    55% {
      opacity: 0.42;
    }
  }
  @keyframes avatar-sway {
    25% {
      transform: rotate(7deg);
    }
    75% {
      transform: rotate(-7deg);
    }
  }
  @keyframes avatar-color-wave {
    to {
      stop-color: var(--next-stop);
    }
  }
  @keyframes avatar-breathe {
    50% {
      transform: scale(1.09);
    }
  }
  @keyframes avatar-drift {
    to {
      transform: translateX(7px);
    }
  }
  @keyframes avatar-fall {
    65% {
      transform: translate(2px, 6px);
      opacity: 0.55;
    }
  }
  @keyframes avatar-orbit {
    to {
      transform: rotate(360deg);
    }
  }
  @keyframes avatar-petal {
    35% {
      transform: rotate(8deg);
    }
    75% {
      transform: rotate(-7deg);
    }
  }
  @keyframes avatar-shimmer {
    to {
      stroke-dashoffset: -173;
    }
  }
</style>
