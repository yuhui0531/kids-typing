<!-- 海岛电台场景插画：按场景氛围渲染内联 SVG 海岛画面与电台调频表。 -->
<script lang="ts">
  import type { SceneMood, ScriptId } from '../../content/packs/stories';

  interface Props {
    mood: SceneMood;
    scriptId: ScriptId;
    sceneId: string;
    freq: string;
    sceneTitle: string;
    color: string;
    still?: boolean;
  }

  let { mood, scriptId, sceneId, freq, sceneTitle, color, still = false }: Props = $props();
</script>

<div class="st-radio-frame" class:still style:--ch-accent={color}>
  <div class="st-dial-bar" aria-hidden="true">
    <span class="st-freq-tag">{freq}</span>
    <div class="st-tuner-scale">
      <div class="st-wave-bars">
        <i></i><i></i><i></i><i></i><i></i>
      </div>
      <span class="st-scale-ticks">88 · 92 · 96 · 100 · 104</span>
    </div>
    <span class="st-on-air">
      <i class="st-air-dot"></i>
      ON AIR
    </span>
  </div>

  <div class="st-screen-deck">
    <div class="st-speaker-grille" aria-hidden="true">
      {#each [0, 1, 2, 3, 4, 5] as dot (dot)}<i></i>{/each}
    </div>

    <div class="st-viewport">
      <svg
        viewBox="0 0 360 148"
        preserveAspectRatio="xMidYMid slice"
        class="st-scene-svg"
        role="img"
        aria-label={`场景插画：${sceneTitle}`}
      >
        {#if scriptId === 'lighthouse' && (mood === 'harbor' || mood === 'sea')}
          <rect width="360" height="148" fill="#334365" />
          <path d="M0 94q60-10 120 0t120 0t120 0v54H0Z" fill="#496887" />
          <path d="M244 109l10-64h22l10 64Z" fill="#edf2e9" />
          <path d="M251 45h28l-14-14Zm26 4 83-22v55l-83-21Z" fill="#ffe6a0" />
          <path
            d="M0 77h210m-191 32h289M44 126h309"
            stroke="#b9cad7"
            stroke-width="6"
            opacity=".45"
            stroke-linecap="round"
          />
          <path d="M30 112h101l-20 14H51Z" fill="#a68873" />
        {:else if scriptId === 'submarine' && /wreck|arch|vent|lift|stage|garden/.test(sceneId)}
          <rect width="360" height="148" fill="#204967" />
          <path d="M0 119q60-14 120 0t120 0t120 0v29H0Z" fill="#3c8394" />
          <path d="M83 100l182-17-31 36-120 4Z" fill="#a27a64" stroke="#152d44" stroke-width="3" />
          <path
            d="M165 91l-8-56m47 50-4-39m-49 5 64-14"
            fill="none"
            stroke="#c4a383"
            stroke-width="5"
          />
          <path
            d="M57 132c18-17-7-23 4-39m235 33c-12-14 9-26 0-42"
            fill="none"
            stroke="#72c6a3"
            stroke-width="6"
          />
          <circle cx="285" cy="49" r="5" fill="#9fd8ea" /><circle
            cx="302"
            cy="34"
            r="3"
            fill="#9fd8ea"
          />
        {:else if mood === 'tower'}
          <rect width="360" height="148" fill="#d7ecfa" />
          <circle cx="298" cy="34" r="18" fill="#ffe184" stroke="#2a2838" stroke-width="3" />
          <path d="M0 118q60-16 120 0t120 0t120 0v30H0Z" fill="#7ec8e3" />
          <path d="M150 124l12-84h36l12 84Z" fill="#fffdf8" stroke="#2a2838" stroke-width="3" />
          <path d="M156 84h48l3 16h-54Z" fill="#ff7b6b" />
          <rect
            x="163"
            y="24"
            width="34"
            height="18"
            rx="4"
            fill="#ffbe2e"
            stroke="#2a2838"
            stroke-width="3"
          />
          <polygon
            points="157,24 180,8 203,24"
            fill="#3a9bef"
            stroke="#2a2838"
            stroke-width="3"
            stroke-linejoin="round"
          />
          <polygon points="198,28 330,10 330,52 198,38" fill="#ffe999" opacity="0.55" />
        {:else if mood === 'sea'}
          <rect width="360" height="148" fill="#bfe9f5" />
          <path d="M0 32q45-12 90 0t90 0t90 0t90 0v116H0Z" fill="#8fd3eb" />
          <path
            d="M40 148c-8-26 6-46 0-72m26 72c8-24-4-42 4-64m230 64c-10-24 6-44-2-68"
            fill="none"
            stroke="#3fbf84"
            stroke-width="7"
            stroke-linecap="round"
          />
          <rect
            x="128"
            y="64"
            width="96"
            height="44"
            rx="22"
            fill="#ffbe2e"
            stroke="#2a2838"
            stroke-width="3"
          />
          <rect
            x="162"
            y="48"
            width="28"
            height="18"
            rx="6"
            fill="#ffbe2e"
            stroke="#2a2838"
            stroke-width="3"
          />
          <circle cx="158" cy="86" r="10" fill="#dff6ff" stroke="#2a2838" stroke-width="3" />
          <circle cx="192" cy="86" r="10" fill="#dff6ff" stroke="#2a2838" stroke-width="3" />
          <circle cx="242" cy="70" r="6" fill="#fff" opacity="0.8" />
          <circle cx="256" cy="54" r="4.5" fill="#fff" opacity="0.7" />
        {:else if mood === 'cave'}
          <rect width="360" height="148" fill="#3b4d71" />
          <path d="M0 0h360v52q-60-24-120 4T120 42 0 58Z" fill="#2a3752" />
          <path d="M0 116q90-14 180 0t180 0v32H0Z" fill="#5089b8" />
          <polygon
            points="88,120 100,72 114,120"
            fill="#ae95f0"
            stroke="#2a2838"
            stroke-width="3"
          />
          <polygon
            points="248,120 264,62 280,120"
            fill="#3fbf84"
            stroke="#2a2838"
            stroke-width="3"
          />
          <circle cx="180" cy="80" r="16" fill="#ffe680" opacity="0.85" />
          <circle cx="180" cy="80" r="8" fill="#fffdf8" />
        {:else if mood === 'sky'}
          <rect width="360" height="148" fill="#d9f3ff" />
          <path
            d="M24 114a22 22 0 0 1 40-10 26 26 0 0 1 50 4 18 18 0 0 1 20 20H24Z"
            fill="#fffdf8"
            stroke="#2a2838"
            stroke-width="3"
          />
          <path
            d="M230 120a20 20 0 0 1 36-8 22 22 0 0 1 42 4 16 16 0 0 1 18 18h-96Z"
            fill="#fffdf8"
            stroke="#2a2838"
            stroke-width="3"
          />
          <circle cx="180" cy="58" r="30" fill="#ff7b6b" stroke="#2a2838" stroke-width="3" />
          <path
            d="M180 28c-12 10-12 50 0 60m0-60c12 10 12 50 0 60"
            fill="none"
            stroke="#ffbe2e"
            stroke-width="6"
          />
          <rect
            x="169"
            y="96"
            width="22"
            height="16"
            rx="4"
            fill="#d89652"
            stroke="#2a2838"
            stroke-width="3"
          />
          <path d="M172 88l2 8m14-8-2 8" stroke="#2a2838" stroke-width="2.5" />
        {:else if mood === 'market'}
          <rect width="360" height="148" fill="#fff4d6" />
          <path
            d="M56 64h248l-14-30H70Z"
            fill="#ff7b6b"
            stroke="#2a2838"
            stroke-width="3"
            stroke-linejoin="round"
          />
          <path d="M104 34h40v30h-40Zm80 0h40v30h-40Z" fill="#fffdf8" />
          <rect
            x="74"
            y="64"
            width="212"
            height="66"
            rx="8"
            fill="#fffdf8"
            stroke="#2a2838"
            stroke-width="3"
          />
          <circle cx="122" cy="96" r="14" fill="#3a9bef" stroke="#2a2838" stroke-width="3" />
          <circle cx="180" cy="96" r="14" fill="#ffbe2e" stroke="#2a2838" stroke-width="3" />
          <circle cx="238" cy="96" r="14" fill="#3fbf84" stroke="#2a2838" stroke-width="3" />
        {:else if mood === 'music'}
          <rect width="360" height="148" fill="#efe8ff" />
          <path
            d="M0 108q45-16 90 0t90 0t90 0t90 0"
            fill="none"
            stroke="#ae95f0"
            stroke-width="6"
            stroke-linecap="round"
          />
          <path
            d="M0 124q45-16 90 0t90 0t90 0t90 0"
            fill="none"
            stroke="#3a9bef"
            stroke-width="5"
            stroke-linecap="round"
          />
          <circle cx="116" cy="80" r="14" fill="#ff7b6b" stroke="#2a2838" stroke-width="3" />
          <path
            d="M130 80V34l54-10v44"
            fill="none"
            stroke="#2a2838"
            stroke-width="4"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
          <circle cx="170" cy="70" r="14" fill="#ffbe2e" stroke="#2a2838" stroke-width="3" />
          <circle cx="246" cy="54" r="11" fill="#3fbf84" stroke="#2a2838" stroke-width="3" />
          <path
            d="M257 54V26l22 6"
            fill="none"
            stroke="#2a2838"
            stroke-width="4"
            stroke-linecap="round"
          />
        {:else if mood === 'star'}
          <rect width="360" height="148" fill="#2e3b63" />
          <path d="M0 116q60-14 120 0t120 0t120 0v32H0Z" fill="#3a6b9e" />
          <polygon
            points="180,22 190,48 218,50 196,68 203,95 180,80 157,95 164,68 142,50 170,48"
            fill="#ffbe2e"
            stroke="#2a2838"
            stroke-width="3"
            stroke-linejoin="round"
          />
          <circle cx="72" cy="36" r="5" fill="#fff3b0" />
          <circle cx="112" cy="64" r="3.5" fill="#fff3b0" />
          <circle cx="268" cy="40" r="5" fill="#fff3b0" />
          <circle cx="302" cy="74" r="4" fill="#ffd6a5" />
        {:else}
          <rect width="360" height="148" fill="#d9f5f2" />
          <circle cx="292" cy="36" r="19" fill="#ffbe2e" stroke="#2a2838" stroke-width="3" />
          <path d="M0 108q45-14 90 0t90 0t90 0t90 0v40H0Z" fill="#7ec8e3" />
          <path
            d="M88 94h156l-24 24H112Z"
            fill="#ffb273"
            stroke="#2a2838"
            stroke-width="3"
            stroke-linejoin="round"
          />
          <path
            d="M164 34v60m-6-50-42 44h42m12-40 44 40h-44"
            fill="#fffdf8"
            stroke="#2a2838"
            stroke-width="3"
            stroke-linejoin="round"
          />
        {/if}
      </svg>
    </div>

    <div class="st-speaker-grille" aria-hidden="true">
      {#each [0, 1, 2, 3, 4, 5] as dot (dot)}<i></i>{/each}
    </div>
  </div>
</div>

<style>
  .st-radio-frame {
    background: linear-gradient(
      180deg,
      color-mix(in srgb, var(--act-tint, #ffd8e5) 90%, #fff) 0%,
      color-mix(in srgb, var(--act-tint, #ffd8e5) 62%, #fff) 100%
    );
    border: var(--bw) solid var(--ink);
    border-radius: 22px;
    padding: 12px 14px 14px;
    display: grid;
    gap: 10px;
    box-shadow: 0 5px 0 var(--ink);
  }
  .st-dial-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }
  .st-freq-tag {
    font-family: var(--f-num);
    font-weight: 800;
    font-size: 14px;
    background: var(--act-deep, #de5689);
    color: #fff;
    border: 2px solid var(--ink);
    padding: 2px 11px;
    border-radius: 99px;
    white-space: nowrap;
  }
  .st-tuner-scale {
    flex: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 12px;
    padding: 3px 12px;
    border: 2px solid var(--ink);
    border-radius: 99px;
    background: var(--card);
    min-width: 0;
  }
  .st-wave-bars {
    display: flex;
    align-items: end;
    gap: 3px;
    height: 16px;
    flex: none;
  }
  .st-wave-bars i {
    display: block;
    width: 4px;
    height: 14px;
    border-radius: 4px;
    background: var(--act-deep, #de5689);
    transform-origin: bottom;
    animation: st-eq 1.1s ease-in-out infinite;
  }
  .st-wave-bars i:nth-child(2) {
    animation-delay: -0.2s;
  }
  .st-wave-bars i:nth-child(3) {
    animation-delay: -0.45s;
  }
  .st-wave-bars i:nth-child(4) {
    animation-delay: -0.7s;
  }
  .st-wave-bars i:nth-child(5) {
    animation-delay: -0.9s;
  }
  .st-scale-ticks {
    font-family: var(--f-num);
    font-size: 12px;
    font-weight: 800;
    color: var(--ink-soft);
    letter-spacing: 0.04em;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .still .st-wave-bars i {
    animation: none;
    transform: scaleY(0.65);
  }
  @keyframes st-eq {
    0%,
    100% {
      transform: scaleY(0.35);
    }
    50% {
      transform: scaleY(1);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .st-wave-bars i,
    .st-air-dot {
      animation: none;
    }
    .st-wave-bars i {
      transform: scaleY(0.65);
    }
  }
  .st-on-air {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-family: var(--f-num);
    font-size: 12px;
    font-weight: 800;
    color: #fff;
    background: var(--bad);
    border: 2px solid var(--ink);
    border-radius: 99px;
    padding: 2px 9px;
    white-space: nowrap;
  }
  .st-air-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: #fff4b0;
    animation: st-air-blink 1.3s ease-in-out infinite alternate;
  }
  .still .st-air-dot {
    animation: none;
  }
  @keyframes st-air-blink {
    to {
      opacity: 0.3;
    }
  }
  .st-screen-deck {
    display: grid;
    grid-template-columns: 22px minmax(0, 1fr) 22px;
    align-items: center;
    gap: 10px;
  }
  .st-speaker-grille {
    display: grid;
    gap: 8px;
    justify-items: center;
  }
  .st-speaker-grille i {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: color-mix(in srgb, var(--ink) 70%, transparent);
  }
  .st-viewport {
    border: var(--bw) solid var(--ink);
    border-radius: 16px;
    overflow: hidden;
    background: var(--card);
    aspect-ratio: 360 / 148;
    max-height: 230px;
    width: 100%;
    margin-inline: auto;
  }
  .st-scene-svg {
    width: 100%;
    height: 100%;
    display: block;
  }
  @media (max-width: 560px) {
    .st-scale-ticks {
      display: none;
    }
    .st-screen-deck {
      grid-template-columns: minmax(0, 1fr);
    }
    .st-speaker-grille {
      display: none;
    }
  }
</style>
