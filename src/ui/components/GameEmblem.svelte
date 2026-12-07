<!-- 游戏大厅手绘墨线徽章：与出海玩法徽章保持一致的 3px 墨线 + 平涂色块风格 -->
<script lang="ts" module>
  export interface GameLook {
    readonly tint: string;
    readonly deep: string;
  }

  export const GAME_LOOKS: Readonly<Record<string, GameLook>> = {
    letters: { tint: '#dcefff', deep: '#3a9bef' },
    words: { tint: '#d6f1d9', deep: '#2fae6b' },
    caps: { tint: '#ffe6a8', deep: '#e79a0c' },
    math: { tint: '#ffdcd2', deep: '#ee8526' },
    pinyin: { tint: '#e6dcff', deep: '#8466e4' },
    english: { tint: '#ffd8e5', deep: '#de5689' },
  };

  export const FALLBACK_GAME_LOOK: GameLook = { tint: '#e8f4f8', deep: '#3a9bef' };
  export const gameLookOf = (id: string) => GAME_LOOKS[id] ?? FALLBACK_GAME_LOOK;
</script>

<script lang="ts">
  let { id, locked = false, size = 62 }: { id: string; locked?: boolean; size?: number } = $props();
  const look = $derived(gameLookOf(id));
</script>

<svg
  class="game-emblem"
  viewBox="0 0 64 64"
  width={size}
  height={size}
  aria-hidden="true"
  fill="none"
  stroke="#2a2838"
  stroke-width="3"
  stroke-linecap="round"
  stroke-linejoin="round"
>
  {#if locked}
    <path d="M22 28v-6a10 10 0 0 1 20 0v6" />
    <rect x="15" y="28" width="34" height="26" rx="7" fill="#e9e4da" />
    <circle cx="32" cy="39" r="4" fill="#6b6880" />
    <path d="M32 43v5" stroke="#2a2838" stroke-width="3" />
  {:else if id === 'letters'}
    <path d="M17 29a9 9 0 0 1 2-17.8 11 11 0 0 1 21-1.2 8.5 8.5 0 0 1 7 15.5H17z" fill="#fff" />
    <rect x="16" y="34" width="18" height="18" rx="5" fill={look.deep} />
    <path d="M25 38l-4 10m8 0l-4-10m-2.5 6.5h5" stroke="#fff" stroke-width="2.6" />
    <rect x="38" y="38" width="14" height="14" rx="4" fill="#ffd36b" />
    <path
      d="M45 41v8m0-8h3a2.2 2.2 0 0 1 0 4.4H45m0 0h3.5a2.2 2.2 0 0 1 0 4.4H45"
      stroke-width="2.2"
    />
  {:else if id === 'words'}
    <ellipse cx="22" cy="20" rx="12" ry="9" fill="#fff" />
    <ellipse cx="43" cy="17" rx="10" ry="7.5" fill={look.tint} />
    <rect x="10" y="31" width="44" height="22" rx="7" fill={look.deep} />
    <path d="M19 42h26M23 48h18" stroke="#fff" stroke-width="3" />
  {:else if id === 'caps'}
    <rect x="10" y="16" width="22" height="28" rx="6" fill={look.deep} />
    <path d="M21 22l-6 7h4v8h4v-8h4l-6-7z" fill="#fff" stroke="none" />
    <rect x="33" y="24" width="22" height="26" rx="6" fill="#fff" />
    <path d="M44 30l-4 13m8 0l-4-13m-2.5 8.5h5" stroke-width="2.6" />
  {:else if id === 'math'}
    <rect x="10" y="10" width="20" height="20" rx="5" fill={look.deep} />
    <path d="M20 15v10m-5-5h10" stroke="#fff" stroke-width="2.8" />
    <rect x="34" y="10" width="20" height="20" rx="5" fill="#fff" />
    <path d="M39 20h10" stroke-width="2.8" />
    <rect x="14" y="34" width="36" height="20" rx="6" fill="#ffd36b" />
    <path d="M24 41h16M24 47h16" stroke-width="2.8" />
  {:else if id === 'pinyin'}
    <path d="M12 18q7-7 14 0t14 0 12-4" stroke={look.deep} stroke-width="3.5" />
    <rect x="14" y="25" width="36" height="30" rx="7" fill="#fff" />
    <path d="M32 25v30M14 40h36" stroke="#c9c2d8" stroke-width="2" />
    <path d="M22 33h20M32 29v20M22 47h20" stroke={look.deep} stroke-width="3" />
  {:else if id === 'english'}
    <path d="M32 18c-3-6 2-11 7-11 0 5-3 9-7 11z" fill="#3fbf84" />
    <path
      d="M32 20c-8-3-16 3-16 14 0 11 7 20 14 20 2 0 3-1 4-1s2 1 4 1c7 0 14-9 14-20 0-11-8-17-16-14l-2 1-2-1z"
      fill={look.deep}
    />
    <rect x="20" y="33" width="24" height="13" rx="4" fill="#fff" />
    <path d="M25 39.5h14" stroke-width="2.5" />
  {/if}
</svg>
