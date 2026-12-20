<!-- 独立皮肤缩略图呈现外壳、主键和空格纹样；键帽单独显示立体键面。by AI.Coding -->
<script lang="ts">
  import type { KeyboardDesign } from '../../engine/keyboard-styles';
  import { keyboardDesigns } from '../art/keyboard-designs';
  let { design, caps = false }: { design: KeyboardDesign; caps?: boolean } = $props();
  const style = $derived(keyboardDesigns[design]);
</script>

{#if caps}
  <svg viewBox="0 0 100 65">
    <rect
      x="5"
      y="11"
      width="41"
      height="39"
      rx="9"
      fill={style.shell}
      stroke={style.ink}
      stroke-width="2.5"
    />
    <rect
      x="53"
      y="19"
      width="42"
      height="39"
      rx="9"
      fill={style.shell}
      stroke={style.ink}
      stroke-width="2.5"
    />
    <rect
      x="7"
      y="9"
      width="37"
      height="35"
      rx="7"
      fill={style.paper}
      stroke={style.rim}
      stroke-width="1.6"
    />
    <rect
      x="55"
      y="17"
      width="38"
      height="35"
      rx="7"
      fill={style.accent}
      stroke={style.rim}
      stroke-width="1.6"
    />
    <text x="26" y="29" fill={style.ink} text-anchor="middle" font-size="18" font-weight="800">
      F
    </text>
    <g color={style.ornament} transform="translate(60 25) scale(.55)">
      <!-- eslint-disable-next-line svelte/no-at-html-tags -- 内置键帽纹样 -->
      {@html style.motif}
    </g>
    <path d="M21 34h10m39 12h9" stroke={style.ink} stroke-linecap="round" stroke-width="1.6" />
  </svg>
{:else}
  <svg viewBox="0 0 122 74">
    <rect
      x="4"
      y="10"
      width="114"
      height="58"
      rx="13"
      fill={style.base}
      stroke={style.ink}
      stroke-width="2"
    />
    <rect
      x="4"
      y="7"
      width="114"
      height="55"
      rx="11"
      fill={style.shell}
      stroke={style.rim}
      stroke-width="2.5"
    />
    <rect x="11" y="13" width="100" height="42" rx="7" fill={style.base} />
    {#each [0, 1] as row (row)}
      {#each [0, 1, 2, 3, 4, 5, 6, 7] as col (col)}
        <rect
          x={15 + col * 12}
          y={17 + row * 12}
          width="10"
          height="9"
          rx="2"
          fill={col === 0 || col === 7 ? style.accent : style.paper}
        />
      {/each}
    {/each}
    <rect x="15" y="41" width="22" height="10" rx="2" fill={style.accent} />
    <rect x="39" y="41" width="46" height="10" rx="2" fill={style.paper} />
    <rect x="87" y="41" width="22" height="10" rx="2" fill={style.accent} />
    <g color={style.ornament} transform="translate(53 41) scale(.35)">
      <!-- eslint-disable-next-line svelte/no-at-html-tags -- 内置空格键纹样 -->
      {@html style.motif}
    </g>
    <path
      d="M9 53v3h4m100-3v3h-4M10 14v-2h3m99 2v-2h-3"
      fill="none"
      stroke={style.rim}
      stroke-width="1.2"
      stroke-linecap="round"
    />
  </svg>
{/if}
