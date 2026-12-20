<script lang="ts">
  // 使用内置配色，SVG 节点直接渲染。by AI.Coding
  import { AVATARS, avatarSvg } from '../src/ui/art';
  let { name }: { name: string } = $props();
  const id = $props.id();
  const style = $derived(Object.hasOwn(AVATARS, name) ? AVATARS[name]! : AVATARS.bear!);
</script>

<svg class="avatar" viewBox={'portrait' in style ? '0 0 110 110' : '0 0 40 40'} aria-hidden="true">
  {#if 'portrait' in style}
    <g style:--ink="#493f42">
      <!-- eslint-disable-next-line svelte/no-at-html-tags -- 内置头像插画 -->
      {@html avatarSvg(name, id)}
    </g>
  {:else}
    <rect width="40" height="40" rx="12" fill={style.bg} />
    <g fill={style.face} stroke="#493f42" stroke-width="1.3">
      {#if style.shape === 'bear'}<circle cx="10" cy="12" r="5" /><circle cx="30" cy="12" r="5" />
      {:else}<path d="M7 19 9 5 19 13 M33 19 31 5 21 13Z" />{/if}
      <ellipse cx="20" cy="22" rx="13" ry="12" />
    </g>
    <g fill="#40373c"><circle cx="15" cy="21" r="1.3" /><circle cx="25" cy="21" r="1.3" /></g>
    <ellipse cx="20" cy="26" rx="3" ry="2" fill={style.nose} stroke="#493f42" stroke-width="1" />
  {/if}
</svg>
