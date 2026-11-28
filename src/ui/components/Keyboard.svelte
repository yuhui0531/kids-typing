<!-- 虚拟键盘：手指分色、F/J 凸点、目标高亮；传 heat 时兼作热力图 -->
<script lang="ts" module>
  import { bottomRow, fingerFor, type Platform } from '../../engine/fingers';

  interface KeyDef {
    code: string;
    label: string;
    w: number;
    mod?: boolean;
  }
  const ch = (chars: string, codes: string[]): KeyDef[] =>
    [...chars].map((c, i) => ({ code: codes[i]!, label: c.toUpperCase(), w: 1 }));
  const L = (s: string) => [...s].map((c) => 'Key' + c.toUpperCase());

  export function rows(platform: Platform): KeyDef[][] {
    return [
      [
        ...ch('`1234567890-=', [
          'Backquote',
          ...[...'1234567890'].map((d) => 'Digit' + d),
          'Minus',
          'Equal',
        ]),
        { code: 'Backspace', label: '⌫', w: 2, mod: true },
      ],
      [
        { code: 'Tab', label: 'Tab', w: 1.5, mod: true },
        ...ch('qwertyuiop[]', [...L('qwertyuiop'), 'BracketLeft', 'BracketRight']),
        { code: 'Backslash', label: '\\', w: 1.5 },
      ],
      [
        { code: 'CapsLock', label: 'Caps', w: 1.8, mod: true },
        ...ch("asdfghjkl;'", [...L('asdfghjkl'), 'Semicolon', 'Quote']),
        { code: 'Enter', label: '回车', w: 2.2, mod: true },
      ],
      [
        { code: 'ShiftLeft', label: 'Shift', w: 2.4, mod: true },
        ...ch('zxcvbnm,./', [...L('zxcvbnm'), 'Comma', 'Period', 'Slash']),
        { code: 'ShiftRight', label: 'Shift', w: 2.6, mod: true },
      ],
      bottomRow(platform).map((k) =>
        k.code === 'Space'
          ? { code: 'Space', label: '空格', w: 6.4 }
          : { ...k, w: k.label.length > 1 ? 1.3 : 1.1, mod: true },
      ),
    ];
  }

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
</script>

<script lang="ts">
  import type { Snippet } from 'svelte';

  let {
    platform,
    target = undefined,
    shift = undefined,
    flash = undefined,
    heat = undefined,
    hands,
  }: {
    platform: Platform;
    target?: string;
    shift?: string;
    /** 按键反馈：n 变化时重新触发动画 */
    flash?: { code: string; ok: boolean; n: number };
    heat?: Record<string, number>;
    hands?: Snippet;
  } = $props();

  const layout = $derived(rows(platform));
  let shown = $state<{ code: string; ok: boolean } | null>(null);
  $effect(() => {
    if (!flash) return;
    shown = { code: flash.code, ok: flash.ok };
    const t = setTimeout(() => (shown = null), flash.ok ? 90 : 300);
    return () => clearTimeout(t);
  });
</script>

<div class="kb" class:heat={!!heat}>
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
        <div
          class="k"
          class:mod={k.mod}
          class:bump={k.code === 'KeyF' || k.code === 'KeyJ'}
          class:target={!heat && (k.code === target || k.code === shift)}
          class:hit={shown?.ok && shown.code === k.code}
          class:wrong={shown && !shown.ok && shown.code === k.code}
          data-code={k.code}
          data-f={fingerAttr(k.code)}
          style:--w={k.w}
          style:background={heat?.[k.code] !== undefined ? heatColor(heat[k.code]!) : undefined}
        >
          {k.label}
        </div>
      {/each}
      {#if homeRow}
        {@render hands?.()}
      {/if}
    </div>
  {/each}
</div>
