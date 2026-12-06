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

<section class="cap pcard2 rf-card" class:still aria-labelledby="reef-title">
  <header class="rf-head">
    <span class="pbadge c-red rf-badge-ico" aria-hidden="true">
      <svg
        viewBox="0 0 32 32"
        width="26"
        height="26"
        fill="none"
        stroke="#2a2838"
        stroke-width="2.5"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        <path
          d="M16 27V10M16 19 9 12M16 16l7-6M11 14 7 17M21 12l4 3"
          stroke="#2a2838"
          stroke-width="5.6"
        />
        <path
          d="M16 27V10M16 19 9 12M16 16l7-6M11 14 7 17M21 12l4 3"
          stroke="#ff7b6b"
          stroke-width="2.6"
        />
        <path d="M8 27h16" stroke="#2a2838" stroke-width="2.5" />
      </svg>
    </span>
    <h2 class="ttl" id="reef-title">珊瑚礁画卷</h2>
    <span
      class="pill rf-pill"
      class:ok={reef.repairedCorals === reef.totalCorals && reef.totalCorals > 0}
    >
      <b class="rf-num">{reef.repairedCorals}/{reef.totalCorals}</b> 株 ·
      <b class="rf-num">{reef.litZones}/{reef.zones.length}</b> 岛
    </span>
  </header>

  {#if reef.repairedCorals === 0}
    <div class="rf-empty">
      <svg viewBox="0 0 72 58" width="66" height="54" aria-hidden="true" class="rf-empty-svg">
        <rect
          x="2"
          y="2"
          width="68"
          height="54"
          rx="14"
          fill="#c9f0fa"
          stroke="#2a2838"
          stroke-width="2.5"
        />
        <path d="M2 42 Q36 32 70 42 V56 H2 Z" fill="#f6dfa4" stroke="#2a2838" stroke-width="2.2" />
        <path
          d="M36 44V24M36 34 26 26M36 32l10-7"
          fill="none"
          stroke="#2a2838"
          stroke-width="6"
          stroke-linecap="round"
        />
        <path
          d="M36 44V24M36 34 26 26M36 32l10-7"
          fill="none"
          stroke="#ff7b6b"
          stroke-width="3"
          stroke-linecap="round"
        />
        <circle cx="20" cy="18" r="3" fill="#fff" opacity="0.85" />
        <circle cx="52" cy="14" r="4" fill="#fff" opacity="0.8" />
      </svg>
      <div class="rf-empty-copy">
        <strong>海底珊瑚礁正等你来点亮！</strong>
        <p>每通关一课就能修补一株彩色珊瑚，攒得多还会有海草和小鱼游来串门。</p>
      </div>
      <button
        type="button"
        class="cap btn small primary"
        onclick={() => (app.route = { name: 'map' })}
      >
        去小岛种珊瑚
      </button>
    </div>
  {:else}
    <p class="rf-intro">点一座小岛礁区，看看你亲手种下的珊瑚森林。每多修好一株，海底就会更热闹！</p>
  {/if}

  <div class="rf-scroll-box">
    <div class="rf-scroll-wrap" role="region" aria-label="海底珊瑚礁全景画卷">
      <svg
        viewBox={`0 0 ${viewW} ${VIEW_H}`}
        class="rf-svg"
        style:min-width={`${Math.max(760, reef.zones.length * 108)}px`}
        role="group"
        aria-label={`十座小岛的珊瑚礁画卷，已点亮 ${reef.litZones} 座礁区，共修好 ${reef.repairedCorals} 株珊瑚`}
      >
        <defs>
          <linearGradient id="reef-water" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#ccf2fc" />
            <stop offset="62%" stop-color="#96d7ec" />
            <stop offset="100%" stop-color="#70bcd9" />
          </linearGradient>
        </defs>

        <!-- 海水底色与阳光光束 -->
        <rect x="0" y="0" width={viewW} height={VIEW_H} rx="16" fill="url(#reef-water)" />
        {#each reef.zones as zone, zi (zone.unit)}
          {@const x0 = zi * ZONE_W}
          <polygon
            points={`${x0 + 24},0 ${x0 + 76},0 ${x0 + 112},192 ${x0 + 4},192`}
            fill="#ffffff"
            opacity={zone.stage > 0 ? 0.17 + zone.stage * 0.03 : 0.08}
          />
        {/each}

        <!-- 顶部海浪纹 -->
        <path
          d={`M0 24 ${reef.zones.map(() => `q35 -10 70 0 t70 0`).join(' ')}`}
          fill="none"
          stroke="#ffffff"
          stroke-width="3.5"
          stroke-linecap="round"
          opacity="0.72"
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
                opacity="0.24"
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
            <ellipse
              cx={cx - 26}
              cy={moundY + 14}
              rx="8"
              ry="3"
              fill={zone.stage > 0 ? '#e3c47e' : '#c7c1b4'}
            />
            <ellipse
              cx={cx + 28}
              cy={moundY + 16}
              rx="6"
              ry="2.5"
              fill={zone.stage > 0 ? '#e3c47e' : '#c7c1b4'}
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
              <g class="rf-bubbles">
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
              x={x0 + 14}
              y="224"
              width={ZONE_W - 28}
              height="24"
              rx="12"
              fill={isSelected ? '#ffbe2e' : '#fffdf8'}
              stroke="#2a2838"
              stroke-width="2.2"
            />
            <text x={cx} y="240" text-anchor="middle" class="rf-zone-label">
              {zone.isleName}
              {zone.repaired}/{zone.total}
            </text>
          </g>
        {/each}
      </svg>
    </div>
    <p class="rf-scroll-hint" aria-hidden="true">← 左右滑动，游览十座海岛的珊瑚礁 →</p>
  </div>

  <!-- 键盘友好的岛屿礁区切换条 -->
  <div class="rf-zone-tabs" role="tablist" aria-label="按小岛查看珊瑚">
    {#each reef.zones as zone (zone.unit)}
      {@const active = activeZone?.unit === zone.unit}
      <button
        type="button"
        role="tab"
        class="cap rf-zone-tab"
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
    <div class="rf-zone-detail" style:--zone-tint={activeZone.tint}>
      <div class="rf-detail-head">
        <div>
          <h3>{activeZone.isleName} · {activeZone.reefName}</h3>
          <small>当前状态：{reefStageLabel(activeZone.stage)}</small>
        </div>
        <span class="pill rf-pill" class:ok={activeZone.stage === 4}>
          已种 <b class="rf-num">{activeZone.repaired}/{activeZone.total}</b> 株
        </span>
      </div>

      <div class="rf-coral-grid">
        {#each activeZone.corals as coral (coral.lessonId)}
          {@const got = coral.repairedAt !== undefined}
          <div class="rf-coral-tile" class:got>
            <span
              class="rf-coral-dot"
              style:background={got ? `color-mix(in srgb, ${coral.color} 22%, #fff)` : '#ede8dd'}
              aria-hidden="true"
            >
              <svg viewBox="-16 -34 32 38" width="28" height="28">
                {#if !got}
                  <path
                    d="M-7 2 q0-13 7-16 q7 3 7 16 Z"
                    fill="#c7c2b8"
                    stroke="#2a2838"
                    stroke-width="2.2"
                    stroke-dasharray="3 2"
                  />
                {:else if coral.shape === 'staghorn'}
                  <path
                    d="M0 2 V-26 M0 -10 L-11 -22 M0 -14 L11 -24"
                    fill="none"
                    stroke="#2a2838"
                    stroke-width="8"
                    stroke-linecap="round"
                  />
                  <path
                    d="M0 2 V-26 M0 -10 L-11 -22 M0 -14 L11 -24"
                    fill="none"
                    stroke={coral.color}
                    stroke-width="4.5"
                    stroke-linecap="round"
                  />
                {:else if coral.shape === 'fan'}
                  <path
                    d="M0 2 Q-13 -14 -9 -27 Q0 -32 9 -27 Q13 -14 0 2 Z"
                    fill={coral.color}
                    stroke="#2a2838"
                    stroke-width="2.4"
                  />
                {:else if coral.shape === 'brain'}
                  <ellipse
                    cx="0"
                    cy="-11"
                    rx="12"
                    ry="10"
                    fill={coral.color}
                    stroke="#2a2838"
                    stroke-width="2.4"
                  />
                  <path
                    d="M-7 -12 q3.5 -4 7 0 t7 0"
                    fill="none"
                    stroke="#fffdf8"
                    stroke-width="2"
                    stroke-linecap="round"
                  />
                {:else if coral.shape === 'tube'}
                  <rect
                    x="-10"
                    y="-21"
                    width="6.5"
                    height="23"
                    rx="3"
                    fill={coral.color}
                    stroke="#2a2838"
                    stroke-width="2.2"
                  />
                  <rect
                    x="-3"
                    y="-27"
                    width="6.5"
                    height="29"
                    rx="3"
                    fill={coral.color}
                    stroke="#2a2838"
                    stroke-width="2.2"
                  />
                  <rect
                    x="4"
                    y="-18"
                    width="6.5"
                    height="20"
                    rx="3"
                    fill={coral.color}
                    stroke="#2a2838"
                    stroke-width="2.2"
                  />
                {:else}
                  <path
                    d="M-8 2 C-11 -10 -11 -21 -6 -25 C-2 -19 -2 -10 -1 2 M0 2 C-1 -12 -1 -25 2 -28 C6 -22 5 -10 4 2 M6 2 C7 -10 11 -21 9 -24 C4 -18 3 -8 3 2"
                    fill={coral.color}
                    stroke="#2a2838"
                    stroke-width="2.2"
                    stroke-linejoin="round"
                  />
                {/if}
              </svg>
            </span>
            <b>{coral.lessonId} · {coral.title}</b>
            {#if coral.repairedAt !== undefined}
              <small class="rf-when">{fmtDate(coral.repairedAt)}修好</small>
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
  .rf-card {
    display: grid;
    gap: 14px;
    min-width: 0;
    max-width: 100%;
  }
  .rf-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px 12px;
  }
  .rf-badge-ico {
    background: color-mix(in srgb, var(--sea) 75%, #fff);
  }
  .rf-pill {
    white-space: nowrap;
  }
  .rf-num {
    font-family: var(--f-num);
    font-weight: 800;
  }
  .rf-intro {
    margin: 0;
    font-size: 14.5px;
    font-weight: 700;
    color: var(--ink-soft);
  }
  .rf-empty {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px 16px;
    padding: 14px 16px;
    border: 2.5px dashed color-mix(in srgb, var(--ink) 40%, transparent);
    border-radius: 18px;
    background: color-mix(in srgb, var(--sea) 36%, #fff);
  }
  .rf-empty-svg {
    flex: none;
    display: block;
  }
  .rf-empty-copy {
    flex: 1 1 200px;
    min-width: 0;
    display: grid;
    gap: 3px;
  }
  .rf-empty-copy strong {
    font-family: var(--f-head);
    font-weight: 400;
    font-size: 20px;
  }
  .rf-empty-copy p {
    margin: 0;
    font-size: 14px;
    color: var(--ink-soft);
    line-height: 1.45;
  }
  .rf-scroll-box {
    display: grid;
    gap: 6px;
    min-width: 0;
  }
  .rf-scroll-wrap {
    overflow-x: auto;
    -webkit-overflow-scrolling: touch;
    border: var(--bw) solid var(--ink);
    border-radius: 20px;
    background: #8ad2ea;
    box-shadow: 0 5px 0 var(--ink);
    min-width: 0;
    max-width: 100%;
  }
  .rf-svg {
    display: block;
    width: 100%;
    height: auto;
  }
  .rf-scroll-hint {
    display: none;
    margin: 0;
    text-align: center;
    font-size: 12.5px;
    font-weight: 700;
    color: var(--ink-soft);
  }
  .zone-group {
    cursor: pointer;
    outline: none;
  }
  .zone-group:focus-visible > .zone-focus {
    stroke: var(--index);
    stroke-width: 4;
  }
  .rf-zone-label {
    font-family: var(--f-body);
    font-size: 11px;
    font-weight: 800;
    fill: var(--ink);
  }
  .kelp-sway {
    transform-origin: var(--ox) var(--oy);
    animation: rf-sway 3.4s ease-in-out infinite;
  }
  .kelp-sway.alt {
    animation-delay: -1.4s;
  }
  .rf-bubbles {
    animation: rf-float-up 2.8s ease-in-out infinite;
  }
  .fish-swim {
    animation: rf-swim 3.6s ease-in-out infinite;
  }
  .still .kelp-sway,
  .still .rf-bubbles,
  .still .fish-swim {
    animation: none;
  }
  @keyframes rf-sway {
    50% {
      transform: rotate(5deg);
    }
  }
  @keyframes rf-float-up {
    50% {
      transform: translateY(-6px);
      opacity: 0.95;
    }
  }
  @keyframes rf-swim {
    50% {
      transform: translateX(10px);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .kelp-sway,
    .rf-bubbles,
    .fish-swim {
      animation: none;
    }
  }

  .rf-zone-tabs {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    min-width: 0;
  }
  .rf-zone-tab {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 6px 12px;
    min-height: 40px;
    font-size: 13.5px;
    font-weight: 700;
    background: var(--paper);
    border-radius: 14px;
    box-shadow: 0 3px 0 var(--ink);
  }
  .rf-zone-tab.lit {
    background: color-mix(in srgb, var(--middle) 22%, #fff);
  }
  .rf-zone-tab.active {
    background: var(--ring);
  }
  .rf-zone-tab small {
    font-family: var(--f-num);
    font-weight: 800;
    font-size: 14px;
  }

  .rf-zone-detail {
    background: var(--zone-tint, var(--paper));
    border: var(--bw) solid var(--ink);
    border-radius: 20px;
    padding: 16px;
    display: grid;
    gap: 12px;
    min-width: 0;
  }
  .rf-detail-head {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
  }
  .rf-detail-head h3 {
    font-family: var(--f-head);
    font-weight: 400;
    font-size: 22px;
    margin: 0;
  }
  .rf-detail-head small {
    font-size: 13px;
    font-weight: 700;
    color: var(--ink-soft);
  }
  .rf-coral-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 140px), 1fr));
    gap: 10px;
  }
  .rf-coral-tile {
    background: var(--card);
    border: 2px dashed color-mix(in srgb, var(--ink) 26%, transparent);
    border-radius: 16px;
    padding: 11px 8px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 5px;
    text-align: center;
    min-width: 0;
  }
  .rf-coral-tile.got {
    border-style: solid;
    border-color: var(--ink);
    box-shadow: 0 3px 0 var(--ink);
  }
  .rf-coral-dot {
    width: 44px;
    height: 44px;
    border-radius: 50%;
    border: 2.5px solid var(--ink);
    display: grid;
    place-items: center;
    flex: none;
  }
  .rf-coral-tile b {
    font-size: 14px;
    line-height: 1.3;
    overflow-wrap: anywhere;
  }
  .rf-coral-tile small {
    font-size: 12px;
    color: var(--ink-soft);
  }
  .rf-coral-tile .rf-when {
    color: #9e6000;
    font-weight: 700;
  }

  @media (max-width: 720px) {
    .rf-scroll-hint {
      display: block;
    }
  }
  @media (max-width: 520px) {
    .rf-zone-detail {
      padding: 12px;
    }
    .rf-coral-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px;
    }
    .rf-zone-tab {
      padding: 5px 10px;
      font-size: 13px;
    }
  }
</style>
