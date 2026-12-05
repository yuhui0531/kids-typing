<!-- 珊瑚礁画卷：勋章页按岛分区、随修补数量生长的 SVG 海底礁景。 -->
<script lang="ts">
  import { monthDay } from '../../engine/time';
  import { app } from '../../ui/state.svelte';
  import { buildReef, reefStageLabel, type ReefZone } from './logic';

  interface Props {
    collected: Readonly<Record<string, number>>;
  }

  let { collected }: Props = $props();

  const reef = $derived(buildReef(collected));
  const still = $derived(app.profile?.settings.animations === false);

  let selectedUnit = $state<number | null>(null);
  const activeZone = $derived<ReefZone | undefined>(
    reef.zones.find((z) => z.unit === selectedUnit) ??
      reef.zones.find((z) => z.repaired > 0) ??
      reef.zones[0],
  );

  const ZONE_W = 140;
  const VIEW_H = 260;
  const viewW = $derived(reef.zones.length * ZONE_W);

  const fmtDate = (t: number) => {
    const d = monthDay(t);
    return `${d.month}月${d.day}日`;
  };

  function selectZone(unit: number) {
    selectedUnit = unit;
  }
</script>

<section class="cap pcard2 reef-card" class:still aria-labelledby="reef-title">
  <header>
    <span class="pbadge c-red emoji" aria-hidden="true">🪸</span>
    <h2 class="ttl" id="reef-title">珊瑚礁画卷</h2>
    <span class="pill" class:ok={reef.repairedCorals === reef.totalCorals && reef.totalCorals > 0}>
      {reef.repairedCorals} / {reef.totalCorals} 株 · {reef.litZones} / {reef.zones.length} 岛
    </span>
  </header>

  <p class="reef-intro">
    {#if reef.repairedCorals === 0}
      每过一课修补一株珊瑚，就能让对应小岛的海底礁景长出彩色珊瑚和鱼群！
    {:else}
      点一座小岛礁区，看看你亲手种下的珊瑚森林。每多修好一株，海底就会更热闹！
    {/if}
  </p>

  <div class="scroll-wrap" role="region" aria-label="海底珊瑚礁全景画卷">
    <svg
      viewBox={`0 0 ${viewW} ${VIEW_H}`}
      class="reef-svg"
      style:min-width={`${Math.max(760, reef.zones.length * 108)}px`}
      role="group"
      aria-label={`十座小岛的珊瑚礁画卷，已点亮 ${reef.litZones} 座礁区，共修好 ${reef.repairedCorals} 株珊瑚`}
    >
      <defs>
        <linearGradient id="reef-water" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#c9f0fa" />
          <stop offset="68%" stop-color="#9ad8ec" />
          <stop offset="100%" stop-color="#7ec4dd" />
        </linearGradient>
      </defs>

      <!-- 海水底色与阳光光束 -->
      <rect x="0" y="0" width={viewW} height={VIEW_H} rx="18" fill="url(#reef-water)" />
      {#each reef.zones as zone, zi (zone.unit)}
        {@const x0 = zi * ZONE_W}
        <polygon
          points={`${x0 + 24},0 ${x0 + 76},0 ${x0 + 112},190 ${x0 + 4},190`}
          fill="#ffffff"
          opacity={zone.stage > 0 ? 0.16 + zone.stage * 0.03 : 0.07}
        />
      {/each}

      <!-- 顶部海浪纹 -->
      <path
        d={`M0 24 ${reef.zones.map(() => `q35 -10 70 0 t70 0`).join(' ')}`}
        fill="none"
        stroke="#ffffff"
        stroke-width="3.5"
        stroke-linecap="round"
        opacity="0.7"
      />

      <!-- 按岛分区的海床丘陵、海草、珊瑚、鱼群 -->
      {#each reef.zones as zone, zi (zone.unit)}
        {@const x0 = zi * ZONE_W}
        {@const cx = x0 + ZONE_W / 2}
        {@const moundY = zi % 2 === 0 ? 198 : 206}
        {@const isSelected = activeZone?.unit === zone.unit}

        <g
          class="zone-group"
          class:selected={isSelected}
          tabindex="0"
          role="button"
          aria-label={`${zone.isleName} ${zone.reefName}：已修 ${zone.repaired} / ${zone.total} 株，${reefStageLabel(zone.stage)}`}
          aria-pressed={isSelected}
          onclick={() => selectZone(zone.unit)}
          onkeydown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              selectZone(zone.unit);
            }
          }}
        >
          <!-- 选中光晕 -->
          {#if isSelected}
            <rect
              class="zone-focus"
              x={x0 + 5}
              y="10"
              width={ZONE_W - 10}
              height={VIEW_H - 20}
              rx="14"
              fill="#fffdf8"
              opacity="0.22"
              stroke="#2a2838"
              stroke-width="2.5"
              stroke-dasharray="6 4"
            />
          {/if}

          <!-- 海底礁石丘 -->
          <path
            d={`M${x0 - 4} ${VIEW_H} V${moundY + 18} Q${cx} ${moundY - 20} ${x0 + ZONE_W + 4} ${moundY + 18} V${VIEW_H} Z`}
            fill={zone.stage > 0 ? '#f6dfa4' : '#ded8ca'}
            stroke="#2a2838"
            stroke-width="2.5"
          />

          <!-- 生长阶段 >= 2：摇曳海草 -->
          {#if zone.stage >= 2}
            <g class="kelp-sway" style:--ox={`${x0 + 18}px`} style:--oy={`${moundY + 10}px`}>
              <path
                d={`M${x0 + 18} ${moundY + 10} q-7 -18 2 -36 q8 -12 0 -24`}
                fill="none"
                stroke="#3fbf84"
                stroke-width="5"
                stroke-linecap="round"
              />
            </g>
            <g
              class="kelp-sway alt"
              style:--ox={`${x0 + ZONE_W - 18}px`}
              style:--oy={`${moundY + 10}px`}
            >
              <path
                d={`M${x0 + ZONE_W - 18} ${moundY + 10} q7 -16 -2 -34 q-7 -12 1 -22`}
                fill="none"
                stroke="#2da06c"
                stroke-width="5"
                stroke-linecap="round"
              />
            </g>
          {/if}

          <!-- 本岛的每一株珊瑚 -->
          {#each zone.corals as coral, ci (coral.lessonId)}
            {@const px = x0 + coral.xRatio * ZONE_W}
            {@const py = moundY + 4 + (ci % 2 === 0 ? 0 : 7)}
            {@const lit = coral.repairedAt !== undefined}
            <g
              transform={`translate(${px}, ${py}) scale(${coral.scale})`}
              class:coral-lit={lit}
              opacity={lit ? 1 : 0.45}
            >
              {#if !lit}
                <!-- 未修补的小礁芽 -->
                <path
                  d="M-7 2 q0-11 7-13 q7 2 7 13 Z"
                  fill="#c7c2b8"
                  stroke="#2a2838"
                  stroke-width="2"
                  stroke-dasharray="3 2"
                />
              {:else if coral.shape === 'staghorn'}
                <path
                  d="M0 2 V-26 M0 -10 L-11 -22 M0 -14 L11 -24 M-6 -17 L-12 -12 M6 -18 L12 -12"
                  fill="none"
                  stroke="#2a2838"
                  stroke-width="8.5"
                  stroke-linecap="round"
                />
                <path
                  d="M0 2 V-26 M0 -10 L-11 -22 M0 -14 L11 -24 M-6 -17 L-12 -12 M6 -18 L12 -12"
                  fill="none"
                  stroke={coral.color}
                  stroke-width="4.8"
                  stroke-linecap="round"
                />
              {:else if coral.shape === 'fan'}
                <path
                  d="M0 2 Q-14 -14 -10 -28 Q0 -34 10 -28 Q14 -14 0 2 Z"
                  fill={coral.color}
                  stroke="#2a2838"
                  stroke-width="2.5"
                />
                <path
                  d="M0 0 V-26 M0 -8 L-8 -21 M0 -8 L8 -21"
                  fill="none"
                  stroke="#fffdf8"
                  stroke-width="1.8"
                  stroke-linecap="round"
                  opacity="0.7"
                />
              {:else if coral.shape === 'brain'}
                <ellipse
                  cx="0"
                  cy="-9"
                  rx="13"
                  ry="11"
                  fill={coral.color}
                  stroke="#2a2838"
                  stroke-width="2.5"
                />
                <path
                  d="M-8 -10 q4 -5 8 0 t8 0 M-6 -5 q3 -3 6 0 t6 0"
                  fill="none"
                  stroke="#fffdf8"
                  stroke-width="2"
                  stroke-linecap="round"
                  opacity="0.8"
                />
              {:else if coral.shape === 'tube'}
                <rect
                  x="-11"
                  y="-22"
                  width="7"
                  height="24"
                  rx="3.5"
                  fill={coral.color}
                  stroke="#2a2838"
                  stroke-width="2.3"
                />
                <rect
                  x="-3"
                  y="-28"
                  width="7"
                  height="30"
                  rx="3.5"
                  fill={coral.color}
                  stroke="#2a2838"
                  stroke-width="2.3"
                />
                <rect
                  x="5"
                  y="-19"
                  width="7"
                  height="21"
                  rx="3.5"
                  fill={coral.color}
                  stroke="#2a2838"
                  stroke-width="2.3"
                />
              {:else}
                <path
                  d="M-9 2 C-12 -10 -12 -22 -7 -26 C-3 -20 -3 -10 -2 2 M0 2 C-1 -12 -1 -26 2 -30 C6 -24 5 -10 4 2 M7 2 C8 -10 12 -22 10 -25 C5 -19 4 -8 4 2"
                  fill={coral.color}
                  stroke="#2a2838"
                  stroke-width="2.3"
                  stroke-linejoin="round"
                />
                <circle cx="-7" cy="-26" r="2.6" fill="#fffdf8" />
                <circle cx="2" cy="-30" r="2.6" fill="#fffdf8" />
                <circle cx="10" cy="-25" r="2.6" fill="#fffdf8" />
              {/if}
            </g>
          {/each}

          <!-- 生长阶段 >= 1：小气泡 -->
          {#if zone.stage >= 1}
            <g class="bubbles">
              <circle cx={cx - 16} cy={moundY - 58} r="4" fill="#ffffff" opacity="0.8" />
              <circle cx={cx + 14} cy={moundY - 78} r="3" fill="#ffffff" opacity="0.7" />
              {#if zone.stage >= 2}
                <circle cx={cx - 2} cy={moundY - 98} r="5" fill="#ffffff" opacity="0.75" />
              {/if}
            </g>
          {/if}

          <!-- 生长阶段 >= 3：小鱼来访 -->
          {#if zone.stage >= 3}
            <g transform={`translate(${cx - 18}, ${84 + (zi % 3) * 14})`}>
              <g class="fish-swim">
                <polygon
                  points="-10,0 -19,-6 -19,6"
                  fill="#ff7b6b"
                  stroke="#2a2838"
                  stroke-width="2"
                />
                <ellipse
                  cx="0"
                  cy="0"
                  rx="11"
                  ry="7"
                  fill="#ffbe2e"
                  stroke="#2a2838"
                  stroke-width="2.2"
                />
                <circle cx="5" cy="-1.5" r="1.8" fill="#2a2838" />
              </g>
            </g>
          {/if}

          <!-- 生长阶段 === 4：满礁盛放星冠 -->
          {#if zone.stage === 4}
            <polygon
              points={`${cx},34 ${cx + 4},43 ${cx + 14},44 ${cx + 7},50 ${cx + 9},60 ${cx},55 ${cx - 9},60 ${cx - 7},50 ${cx - 14},44 ${cx - 4},43`}
              fill="#ffbe2e"
              stroke="#2a2838"
              stroke-width="2.2"
              stroke-linejoin="round"
            />
          {/if}

          <!-- 礁区铭牌 -->
          <rect
            x={x0 + 16}
            y="224"
            width={ZONE_W - 32}
            height="24"
            rx="12"
            fill={isSelected ? '#ffbe2e' : '#fffdf8'}
            stroke="#2a2838"
            stroke-width="2.2"
          />
          <text x={cx} y="240" text-anchor="middle" class="zone-label">
            {zone.isleName}
            {zone.repaired}/{zone.total}
          </text>
        </g>
      {/each}
    </svg>
  </div>

  <!-- 键盘友好的岛屿礁区切换条 -->
  <div class="zone-tabs" role="tablist" aria-label="按小岛查看珊瑚">
    {#each reef.zones as zone (zone.unit)}
      {@const active = activeZone?.unit === zone.unit}
      <button
        type="button"
        role="tab"
        class="cap zone-tab"
        class:active
        class:lit={zone.repaired > 0}
        aria-selected={active}
        onclick={() => selectZone(zone.unit)}
      >
        <span>{zone.isleName}</span>
        <small>{zone.repaired}/{zone.total}</small>
      </button>
    {/each}
  </div>

  <!-- 选中岛屿的珊瑚明细 -->
  {#if activeZone}
    <div class="zone-detail" style:--zone-tint={activeZone.tint}>
      <div class="detail-head">
        <div>
          <h3>{activeZone.isleName} · {activeZone.reefName}</h3>
          <small>当前状态：{reefStageLabel(activeZone.stage)}</small>
        </div>
        <span class="pill" class:ok={activeZone.stage === 4}>
          已种 {activeZone.repaired} / {activeZone.total} 株
        </span>
      </div>

      <div class="coral-grid">
        {#each activeZone.corals as coral (coral.lessonId)}
          <div class="coral-tile" class:got={coral.repairedAt !== undefined}>
            <span
              class="coral-dot"
              style:background={coral.repairedAt !== undefined ? coral.color : '#ded8ca'}
              aria-hidden="true"
            >
              🪸
            </span>
            <b>{coral.lessonId} · {coral.title}</b>
            {#if coral.repairedAt !== undefined}
              <small class="when">{fmtDate(coral.repairedAt)}修好</small>
            {:else}
              <small>过关后可修补</small>
            {/if}
          </div>
        {/each}
      </div>
    </div>
  {/if}
</section>

<style>
  .reef-card {
    display: grid;
    gap: 14px;
  }
  .reef-intro {
    margin: 0;
    font-size: 14px;
    color: var(--ink-soft);
  }
  .scroll-wrap {
    overflow-x: auto;
    border: 3px solid var(--ink);
    border-radius: 18px;
    background: #9ad8ec;
    padding-bottom: 2px;
  }
  .reef-svg {
    display: block;
    width: 100%;
    height: auto;
  }
  .zone-group {
    cursor: pointer;
    outline: none;
  }
  .zone-group:focus-visible > .zone-focus {
    stroke: var(--index);
    stroke-width: 4;
  }
  .zone-label {
    font-family: var(--f-body);
    font-size: 11px;
    font-weight: 800;
    fill: var(--ink);
  }
  .kelp-sway {
    transform-origin: var(--ox) var(--oy);
    animation: sway 3.4s ease-in-out infinite;
  }
  .kelp-sway.alt {
    animation-delay: -1.4s;
  }
  .bubbles {
    animation: float-up 2.8s ease-in-out infinite;
  }
  .fish-swim {
    animation: swim 3.6s ease-in-out infinite;
  }
  .still .kelp-sway,
  .still .bubbles,
  .still .fish-swim {
    animation: none;
  }
  @keyframes sway {
    50% {
      transform: rotate(5deg);
    }
  }
  @keyframes float-up {
    50% {
      transform: translateY(-6px);
      opacity: 0.95;
    }
  }
  @keyframes swim {
    50% {
      transform: translateX(10px);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .kelp-sway,
    .bubbles,
    .fish-swim {
      animation: none;
    }
  }

  .zone-tabs {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .zone-tab {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 5px 11px;
    font-size: 13px;
    font-weight: 700;
    background: var(--paper);
    box-shadow: 0 3px 0 var(--ink);
  }
  .zone-tab.lit {
    background: color-mix(in srgb, var(--middle) 20%, #fff);
  }
  .zone-tab.active {
    background: var(--ring);
  }
  .zone-tab small {
    font-family: var(--f-num);
    font-weight: 800;
  }

  .zone-detail {
    background: var(--zone-tint, var(--paper));
    border: 2.5px solid var(--ink);
    border-radius: 16px;
    padding: 14px;
    display: grid;
    gap: 12px;
  }
  .detail-head {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
  }
  .detail-head h3 {
    font-family: var(--f-head);
    font-weight: 400;
    font-size: 22px;
    margin: 0;
  }
  .detail-head small {
    font-size: 13px;
    font-weight: 700;
    color: var(--ink-soft);
  }
  .coral-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(136px, 1fr));
    gap: 10px;
  }
  .coral-tile {
    background: var(--card);
    border: 2px dashed color-mix(in srgb, var(--ink) 22%, transparent);
    border-radius: 14px;
    padding: 10px 8px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    text-align: center;
  }
  .coral-tile.got {
    border-style: solid;
    border-color: var(--ink);
  }
  .coral-dot {
    width: 38px;
    height: 38px;
    border-radius: 50%;
    border: 2px solid var(--ink);
    display: grid;
    place-items: center;
    font-size: 18px;
  }
  .coral-tile b {
    font-size: 14px;
  }
  .coral-tile small {
    font-size: 12px;
    color: var(--ink-soft);
  }
  .coral-tile .when {
    color: #a86a00;
    font-weight: 700;
  }
</style>
