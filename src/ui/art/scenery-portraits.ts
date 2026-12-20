// Large shapes and simple silhouettes keep these scenes readable at avatar scale.
export const sceneryPortraits = {
  'mist-pine-island': {
    label: '晨雾松岛',
    bg: '#dcefe8',
    landscape: true,
    portrait: `
      <circle cx="75" cy="31" r="13" fill="#fff0b4" stroke="none"/>
      <path d="M-1 63 25 34 47 53 69 43 111 66V94H-1Z" fill="#a4c2ba" stroke="none"/>
      <path d="M0 68Q28 60 55 68T110 67v43H0Z" fill="#9ed3ce" stroke="none"/>
      <path class="avatar-drift" d="M-8 54q22-9 49-1t52-1 35 2m-121 8q19-6 39 0" fill="none" stroke="#eff9ee" stroke-width="4" opacity=".8"/>
      <path d="M22 78q18-19 46-14 16 2 22 13-22 10-68 1Z" fill="#619b88" stroke="#528677"/>
      <path d="m31 69 9-20 8 20Zm17 0 12-29 12 29Zm19 2 8-16 9 16Z" fill="#427d71" stroke="#427d71"/>
      <path d="M37 84h29m6 6h19m-65 3h30" stroke="#e6f6e8" stroke-width="2" opacity=".8"/>
    `,
  },
  'sunset-sail-cove': {
    label: '晚霞帆湾',
    bg: '#f7d3d8',
    landscape: true,
    portrait: `
      <path d="M0 49q26-12 57-5t53-8v27H0Z" fill="#efa8ab" stroke="none"/>
      <circle cx="72" cy="44" r="18" fill="#ffe4a0" stroke="none"/>
      <path d="M0 55q15-10 33 2l14 11H0m110-15q-10-5-20 5l-13 11h33" fill="#9c7899" stroke="none"/>
      <path d="M0 64q25 4 54 0 26-4 56 0v46H0Z" fill="#8babc9" stroke="none"/>
      <path d="M66 69h24m-31 7h21m-15 7h14" stroke="#ffe3ae" stroke-width="2" stroke-linecap="round"/>
      <g class="avatar-float" stroke="#785777">
        <path d="M38 63V42l-14 21Z" fill="#fff0c4"/><path d="m41 45 10 18H41Z" fill="#faacaa"/>
        <path d="M19 67h38l-7 7H26Z" fill="#b87783"/>
      </g>
      <path class="avatar-drift" d="M-8 83h25m9 7h26m23 4h27" stroke="#d8e5f4" stroke-width="2.2" opacity=".85"/>
    `,
  },
  'moonlit-snow-ridge': {
    label: '月照雪岭',
    bg: '#c6d9f3',
    landscape: true,
    portrait: `
      <circle cx="72" cy="28" r="13" fill="#fff1ce" stroke="none"/>
      <path d="M0 77 37 29l20 22L72 42l38 33v35H0Z" fill="#788eb7" stroke="#6d84a7"/>
      <path d="m18 54 19-25 18 21-10-3-5 6-7-6-9 7Zm42 0 12-12 21 18-14-5-5 4-6-7Z" fill="#f6fbff" stroke="none"/>
      <path d="M0 82q22-11 51-2t59 1v29H0Z" fill="#dbe9f6" stroke="none"/>
      <path d="m17 91 7-15 8 15m46 4 8-20 10 20" fill="#718ba9" stroke="#718ba9"/>
      <g class="avatar-fall" fill="#faffff" stroke="none"><circle cx="17" cy="35" r="2.2"/><circle cx="33" cy="63" r="2"/><circle cx="56" cy="23" r="2.6"/><circle cx="80" cy="60" r="2"/><circle cx="90" cy="40" r="1.8"/></g>
    `,
  },
  'blossom-stone-bridge': {
    label: '樱雨石桥',
    bg: '#f9e2ed',
    landscape: true,
    portrait: `
      <path d="M0 62q23-28 43-15l18 15q19-8 49-9v57H0Z" fill="#d6bed5" stroke="none"/>
      <path d="M0 79q26-10 55-1 26 6 55-1v33H0Z" fill="#9fd0d7" stroke="none"/>
      <path d="M14 79Q52 37 96 79l-1 6H77q-6-17-24-17t-24 17H14Z" fill="#c2a4b1" stroke="#9c839a" stroke-width="2"/>
      <path d="M15 77q37-39 80 0M30 68l1-5m15-1v-6m17 5 2-4m13 9 3-4" fill="none" stroke="#f0d3d9" stroke-width="2"/>
      <path d="M-2 28q16 9 44-10" fill="none" stroke="#986b85" stroke-width="5"/>
      <path d="M1 34q-4-10 5-11 1-10 12-7 8-11 19-6 12-4 16 6-2 11-15 12-6 8-19 5-8 8-18 1Z" fill="#eda7c1" stroke="#d78eae"/>
      <g class="avatar-fall" fill="#f3a5c6" stroke="none"><ellipse cx="38" cy="34" rx="3" ry="1.8"/><ellipse cx="55" cy="22" rx="3.2" ry="1.5"/><ellipse cx="67" cy="42" rx="3" ry="1.7"/><ellipse cx="79" cy="24" rx="3" ry="1.8"/><ellipse cx="93" cy="49" rx="2.5" ry="1.5"/></g>
    `,
  },
  'rainy-lighthouse': {
    label: '雨后灯塔',
    bg: '#bcd7e3',
    landscape: true,
    portrait: `
      <path d="M0 61q25-6 45 4t65-6v51H0Z" fill="#83b1c5" stroke="none"/>
      <path d="M0 83 20 73l20 6 15-11 31 13 24-3v32H0Z" fill="#78948f" stroke="none"/>
      <path class="avatar-spark" d="m52 39 48-12v24L52 43Z" fill="#fff1b3" stroke="none" opacity=".65"/>
      <g stroke="#657b96" stroke-width="2">
        <path d="m40 76 5-34h12l5 34Z" fill="#fff3e4"/>
        <path d="m43 55-2 8h19l-2-8Z" fill="#df9297" stroke="none"/>
        <path d="M44 32h14v13H44Z" fill="#fff0ab"/><path d="m41 33 10-8 10 8Z" fill="#c8818f"/>
        <path d="M51 33v11" stroke-width="1.5"/>
      </g>
      <path class="avatar-drift" d="M8 70h13m54-2h19m-9 27h21m-95-2h17" fill="none" stroke="#d4eff0" stroke-width="2"/>
      <path d="M13 23q4-6 10-2 4-9 12-3 8 0 10 6" fill="none" stroke="#deedf1" stroke-width="3"/>
    `,
  },
  'aurora-ice-lake': {
    label: '极光冰湖',
    bg: '#8595c1',
    landscape: true,
    portrait: `
      <path d="M0 0h110v60H0Z" fill="#596c9f" stroke="none"/>
      <g class="avatar-drift" stroke="none">
        <path d="M-9 47Q19 14 44 36T115 13v13Q82 57 51 45T-9 52Z" fill="#9ee0d0" opacity=".85"/>
        <path d="M-10 35Q29 15 42 30T111 14l4 8Q76 47 44 36T-10 42Z" fill="#c5bced" opacity=".72"/>
      </g>
      <path d="M0 72 23 47l16 13 22-9 18 8 18-13 13 18v46H0Z" fill="#7c89b0" stroke="none"/>
      <path d="M0 76q31 2 53-6t57 4v36H0Z" fill="#9fc7d5" stroke="none"/>
      <path d="m14 86 19-1 10 6-7 5-22-3m47-9 18-2 15 4-5 6-22-2" fill="#d0eff2" stroke="none"/>
      <g class="avatar-spark" fill="#fff4c6" stroke="none"><circle cx="23" cy="19" r="2"/><circle cx="48" cy="15" r="1.6"/><circle cx="85" cy="29" r="2.3"/></g>
    `,
  },
  'golden-wind-hill': {
    label: '金穗风丘',
    bg: '#e7f1cd',
    landscape: true,
    portrait: `
      <circle cx="31" cy="30" r="12" fill="#ffe59e" stroke="none"/>
      <path d="M0 61q18-15 43-14 24-1 67 13v50H0Z" fill="#afca86" stroke="none"/>
      <path d="M0 77q27 3 55-12t55 5v40H0Z" fill="#edce82" stroke="none"/>
      <path d="M1 92q27-2 50-13m-10 17q27-11 62-9" fill="none" stroke="#f9e7aa" stroke-width="2.3"/>
      <g class="avatar-sway" fill="none" stroke="#b28d59" stroke-width="2.3">
        <path d="M63 91q-1-23 6-39m8 40q-3-21 10-40m-3 41q4-13 11-17"/>
        <path d="M69 56q-8-2-8-9 7-1 8 9Zm-3 8q-8-1-10-7 8-2 10 7Zm19-8q-5-5-1-11 6 2 1 11Zm-3 6q8-1 11-8-8-2-11 8Zm9 19q7 0 9-6-6-2-9 6Z" fill="#ffd984" stroke="#d0a568" stroke-width="1.5"/>
      </g>
      <path class="avatar-drift" d="M68 28h16m-11 8h21" stroke="#f7fae1" stroke-width="2.3"/>
    `,
  },
  'starlit-dunes': {
    label: '星河沙丘',
    bg: '#938ab8',
    landscape: true,
    portrait: `
      <path d="M0 1h110v65H0Z" fill="#635c97" stroke="none"/>
      <path d="M71 15q-7 8 2 15-13 2-15-7 0-10 10-11Z" fill="#ffe6b5" stroke="none"/>
      <path d="M0 78q28-32 61-13 22 12 49-9v54H0Z" fill="#c99ba0" stroke="none"/>
      <path d="M0 85q34-18 70-9 20 4 40-1v35H0Z" fill="#e7b691" stroke="none"/>
      <path d="M5 91q28-10 52-6m14 5q16 2 33-4" fill="none" stroke="#f7d7ad" stroke-width="2"/>
      <g class="avatar-spark" fill="#fff0b5" stroke="none">
        <path d="m29 27 3 5 5 2-5 2-3 5-2-5-5-2 5-2Zm53 13 2 4 4 2-4 1-2 4-2-4-4-1 4-2Z"/>
        <circle cx="17" cy="47" r="1.8"/><circle cx="46" cy="24" r="2"/><circle cx="91" cy="22" r="1.5"/>
      </g>
    `,
  },
  'moss-waterfall': {
    label: '瀑布苔谷',
    bg: '#d6eadc',
    landscape: true,
    portrait: `
      <path d="M0 65 16 43l19 3 14-15 28 4 33 23v52H0Z" fill="#91b0a5" stroke="none"/>
      <path d="M0 64q20-11 42-13 10-7 34-7 12 8 34 11v39H0Z" fill="#709a8b" stroke="none"/>
      <path d="M39 52q9-11 27-9l12 5-10 46H46l-8-22Z" fill="#ecfaf0" stroke="none"/>
      <path d="M48 50v36m12-38-6 33m13-30-4 35" fill="none" stroke="#9bd6d3" stroke-width="2.2"/>
      <path class="avatar-fall" d="M46 60v8m10-6-2 9m10-4-2 8" fill="none" stroke="#fff" stroke-width="2.2"/>
      <path d="M0 89q21-14 47-7t63-1v29H0Z" fill="#8bc9c4" stroke="none"/>
      <path d="m14 79 7-13 6 13m57 1 7-17 9 17" fill="#548e7d" stroke="#548e7d"/>
      <path class="avatar-drift" d="M29 92h27m3 6h23" stroke="#eef9e8" stroke-width="2" fill="none"/>
    `,
  },
  'coral-sea-window': {
    label: '海底珊瑚窗',
    bg: '#c2e8ee',
    landscape: true,
    portrait: `
      <path d="M0 54q22-6 47 2t63-5v59H0Z" fill="#87c5d2" stroke="none"/>
      <path d="M1 90q23-13 51-8 31 8 57-6v34H0Z" fill="#e8cdb7" stroke="none"/>
      <path class="avatar-sway" d="M25 87V60m0 16-9-6-4-11m13 10 7-8m-7 20 9-3 5-8M82 87V67m0 9 10-8 3-8m-13 19-10-8" fill="none" stroke="#dd90a6" stroke-width="3.5"/>
      <g class="avatar-drift" fill="#ffe3a0" stroke="#a98389" stroke-width="1.6">
        <path d="M38 44q9-10 20 0-10 10-20 0Zm19 0 9-4v8Zm12 9q6-7 12 0-6 7-12 0Zm12 0 6-3v6Z"/>
        <circle cx="43" cy="43" r="1" fill="#625469" stroke="none"/>
      </g>
      <g class="avatar-bubble" fill="#edffff" stroke="#79b5ca" stroke-width="1.6"><circle cx="29" cy="31" r="4"/><circle cx="35" cy="22" r="2.5"/><circle cx="78" cy="33" r="5"/></g>
      <path d="M7 38Q29-2 66 6t41 43" fill="none" stroke="#dff8f5" stroke-width="3.4" opacity=".58"/>
    `,
  },
} as const;
