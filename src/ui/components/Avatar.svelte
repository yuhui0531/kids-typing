<!-- 带框头像共用原插画，装饰位于外圈并给动物轮廓留出空间。by AI.Coding -->
<script lang="ts">
  import { avatarSvg } from '../art';
  import { isAvatarFrame, type AvatarFrame } from '../../engine/member-appearance';

  let { name, size = 110, frame }: { name: string; size?: number; frame?: AvatarFrame } = $props();

  const gradientId = $props.id();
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
  } satisfies Record<
    Exclude<AvatarFrame, 'none'>,
    { light: string; deep: string; line: string; details: string }
  >;
  const border = $derived(isAvatarFrame(frame) && frame !== 'none' ? frameArt[frame] : undefined);
</script>

<svg viewBox="0 0 110 110" style:width="{size}px" style:height="{size}px" aria-hidden="true">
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
      {@html avatarSvg(name)}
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
    {@html avatarSvg(name)}
  {/if}
</svg>
