// Each badge has its own struck-metal silhouette, enamel palette and illustration.
interface BadgeIllustration {
  outline: string;
  colors: readonly [
    ink: string,
    rimLight: string,
    rimDark: string,
    enamelLight: string,
    enamelDark: string,
  ];
  motif: string;
}

export const badgeIllustrations: Readonly<Partial<Record<string, BadgeIllustration>>> = {
  'first-lesson': {
    outline:
      'M8 30Q8 19 17 18l22 3 9 7 9-7 22-3q9 1 9 12v38q0 6-6 6l-24 2-10 8-10-8-24-2q-6 0-6-6Z',
    colors: ['#5d3d27', '#fff3bc', '#c48644', '#a2edd2', '#3fab98'],
    motif: `<path d="M20 43q15-7 28 4 13-11 28-4v21q-15-3-28 7-13-10-28-7Z" fill="#fff9e9"/><path d="M48 47v24m-22-21q8-3 16 2m-16 5q8-2 16 2m12-7q8-5 16-2m-16 9q8-4 16-2" stroke="#9b694c" stroke-width="2"/><path d="m43 38 5-12 5 12" fill="#ffdc66" stroke="#fff6b7" stroke-width="2.5"/>`,
  },
  'first-3star': {
    outline: 'M9 29l19 7 13-22q7-11 14 0l13 22 19-7-10 43q-2 9-11 10H30q-9-1-11-10Z',
    colors: ['#6a3d4a', '#fff5af', '#ce8450', '#f9bcea', '#ba5896'],
    motif: `<path d="m45 43 4-10 4 10 11 1-8 7 2 11-9-6-9 6 2-11-8-7Z" fill="#ffe383"/><path d="m28 49 3 5 6 1-4 4 1 6-6-3-5 3 1-6-4-4 6-1Zm40 0 3 5 6 1-4 4 1 6-6-3-5 3 1-6-4-4 6-1Z" fill="#fff1c5" stroke-width="1.7"/><path d="M35 72h26" stroke="#ffcfce" stroke-width="3.4"/>`,
  },
  'stars-30': {
    outline:
      'M35 11h26q6 0 6 6v10l8 9q8 8 8 20v13q0 13-13 14H26Q13 82 13 69V56q0-12 8-20l8-9V17q0-6 6-6Z',
    colors: ['#41306d', '#f9d6ff', '#a577d2', '#97a5f8', '#4d44a4'],
    motif: `<path d="M32 28h32v9l8 12v18q0 5-5 5H29q-5 0-5-5V49l8-12Z" fill="#6861b5"/><path d="M33 26h30v8H33Z" fill="#ffc59d"/><path d="m45 48 4-8 4 8 8 1-6 6 1 8-7-4-8 4 2-8-6-6Z" fill="#ffde74"/><path d="M32 49v12m32-1v5m-29-1v2" stroke="#f2dafa" stroke-width="2.8"/><path d="M35 29h16" stroke="#fff1d7" stroke-width="2"/>`,
  },
  'stars-100': {
    outline:
      'M43 8q11-3 18 7l10 4 6 10q12 6 11 17l-5 11-2 12-11 4-8 11-13 3-12-5-14-2-4-12-10-10 4-13-1-12 10-8 6-12Z',
    colors: ['#202d57', '#d2edff', '#7389d7', '#537dc0', '#1d294d'],
    motif: `<path d="M64 61a23 23 0 1 1-20-33 19 19 0 0 0 20 33Z" fill="#ffe6a3"/><path d="m59 28 5 14 14 5-14 5-5 14-5-14-14-5 14-5Z" fill="#fff7d0" stroke="#9f804a"/><path d="m72 22 1 4 5 2-5 1-1 4-2-4-4-1 4-2ZM45 64l1 3 4 2-4 1-1 4-2-4-3-1 3-2Z" fill="#abddff" stroke="none"/><path d="M29 46q-5 10 4 18" stroke="#fff5dc" stroke-width="2"/>`,
  },
  'quiz-3star': {
    outline: 'M18 20h13l6-8h22l6 8h13l9 11v37L75 81H21L9 68V31Z',
    colors: ['#674251', '#fff4ca', '#d59350', '#ffceaf', '#e77877'],
    motif: `<path d="M27 46v13q21 20 42 0V46" fill="#8a496b"/><path d="m18 44 30-14 30 14-30 13Z" fill="#573b6b"/><path d="m27 43 21-9 17 8" stroke="#cc9ed6" stroke-width="2.6"/><path d="M70 47v15m-3 3 3-6 3 6" stroke="#fff1b5" stroke-width="3"/><path d="m31 67 1 4m16-1v4m15-7-1 4" stroke="#ffe18a" stroke-width="3" />`,
  },
  comeback: {
    outline:
      'M49 8c12 9 24 20 21 31l14 2q7 2 5 10l-3 9-17 18-16 10-19-5L9 65q-5-4-1-11l8-11 12-9 2-15q2-9 9-9Z',
    colors: ['#673a33', '#ffecd2', '#d38569', '#fad19a', '#d65f54'],
    motif: `<path d="M21 64 40 43l9 6 8-9 17 15-19 17Z" fill="#b04c52"/><path d="m39 65 6-13 9-3 6-12 9-3" stroke="#fff4c7" stroke-width="4.2"/><path d="M54 45V24l15 5-15 6" fill="#ffe276" stroke-width="2.5"/><path d="m23 52 4-8m4-4 5-6m-3 32 8 4" stroke="#ffede3" stroke-width="2.2"/>`,
  },
  'isle-0': {
    outline: 'M12 72V45a36 36 0 0 1 72 0v27l-10 10H22Z',
    colors: ['#34504a', '#fff3c8', '#c5aa62', '#d2f6cd', '#69b492'],
    motif: `<path d="M24 65h48v10H24Z" fill="#509d9a"/><path d="m28 64 8-13 12-4 19 7 5 10Z" fill="#ffe2a2"/><path d="M46 52q2-15 10-22M55 32q-8-9-19-4m19 4q0-11 11-12M55 32q11-5 17 5" stroke="#275f61" stroke-width="3.5"/><path d="M29 70q5-4 10 0t10 0 10 0 10 0" stroke="#d1f9f2" stroke-width="2"/><circle cx="31" cy="41" r="6" fill="#fff6a2" stroke="none"/>`,
  },
  'isle-1': {
    outline: 'M16 18h63q7 0 7 7v41l-7 12H16L9 66V25q0-7 7-7Z',
    colors: ['#244965', '#e3fcff', '#7fa6cb', '#7ed9ed', '#4690be'],
    motif: `<path d="M21 33h22l3 6v26l-5 6H20l-4-5V40Zm34 0h22l4 7v26l-4 5H55l-4-6V39Z" fill="#fff3cf"/><path d="M23 38h15q3 0 3 3v16q0 4-3 4H23q-3 0-3-4V41q0-3 3-3Zm35 0h15q3 0 3 3v16q0 4-3 4H58q-3 0-3-4V41q0-3 3-3Z" fill="#b8f4f6" stroke="#4a8aa5" stroke-width="1.7"/><path d="M28 55V44h8m-8 5h6m35-5v8q0 5-6 3" stroke-width="2.6"/><path d="M27 65h7m28 0h7" stroke="#a87e57" stroke-width="2"/>`,
  },
  'isle-2': {
    outline: 'M12 40 40 11q8-7 16 0l28 29v27L69 83H27L12 67Z',
    colors: ['#323d74', '#e9e2ff', '#9294db', '#b5b6f7', '#6d78d4'],
    motif: `<path d="M26 48 47 25l24 23H58v18H37V48Z" fill="#fff2c2"/><path d="M47 34v24m-5 12h12" stroke="#ae7380" stroke-width="2.4"/><path d="M20 61h10m36 0h10M23 56l3-3 3 3m38 0 3-3 3 3" stroke="#d4f6ff" stroke-width="2.5"/><path d="M34 74h28" stroke="#494082" stroke-width="2.6"/>`,
  },
  'isle-3': {
    outline: 'M10 22q0-7 7-7h62q7 0 7 7v26L62 81q-14 12-28 0L10 48Z',
    colors: ['#254e66', '#d0fcff', '#6d9fbc', '#a1e3ee', '#407da9'],
    motif: `<path d="M21 34q6-6 13 0t14 0 14 0 13 0M23 40q5-5 12 0m28 0q6-5 10 0" stroke="#f3fdff" stroke-width="2.4"/><path d="M37 28h22v24h11L48 74 26 52h11Z" fill="#e8f6ff"/><path d="M43 34v24h-7l12 12 11-12h-7V34" fill="#86c6e9" stroke="none"/>`,
  },
  'isle-4': {
    outline: 'M8 68 31 21 47 10l18 10 23 48-6 12H60l-12-8-12 8H14Z',
    colors: ['#583650', '#ffe3bc', '#c88384', '#f9c8dd', '#d579a8'],
    motif: `<path d="M26 66 43 29h10l17 37H59l-4-10H41l-4 10Z" fill="#fff2c9"/><path d="m45 47 3-9 4 9Z" fill="#8e547d" stroke-width="2"/><path d="m22 58 10-22 9-7m31 34 3 5" stroke="#ffedea" stroke-width="2"/><path d="m68 35 2-5 2 5 5 2-5 2-2 5-2-5-5-2Z" fill="#fff8bc" stroke="none"/>`,
  },
  'isle-5': {
    outline: 'M21 10h53l11 15v45L73 85H23L11 70V25Z',
    colors: ['#286052', '#def5c0', '#91b875', '#bbec99', '#68b480'],
    motif: `<path d="M24 27h48v43H24Z" fill="#edfbd5"/><path d="M40 27v43m16-43v43M24 48h48" stroke="#80ab82" stroke-width="1.9"/><path d="m32 34 3-2v10m10-8q0-4 6-2 5 2-4 9h7m7-8h6l-4 4q6 0 4 4l-5 1m-8 12q-8-4-10 3-1 6 5 6 5 0 5-4-1-3-9-1" stroke="#2a675e" stroke-width="2.3"/><path d="M28 57h8m28-4v8m-4-4h8" stroke="#db785e" stroke-width="2.1"/>`,
  },
  'isle-6': {
    outline: 'M12 21Q12 11 24 11h49q13 0 13 14v34q0 14-13 14H53L38 86l-4-13H24q-12 0-12-12Z',
    colors: ['#713d33', '#ffeeaf', '#da9552', '#ffcf87', '#e98a5d'],
    motif: `<path d="M26 35q1-10 12-10 11 0 11 10 0 7-7 10-3 2-3 6" stroke="#783952" stroke-width="6.8"/><circle cx="39" cy="61" r="4.2" fill="#783952" stroke="none"/><path d="M60 28h9l-2.5 25h-4Z" fill="#fff5d1"/><circle cx="64.5" cy="61" r="4.2" fill="#fff5d1"/>`,
  },
  'isle-7': {
    outline: 'M24 9h41l17 18v46q0 12-12 12H25q-11 0-11-12V20q0-11 10-11Z',
    colors: ['#5a416b', '#ffe5f3', '#c692c7', '#efdae9', '#bda1d9'],
    motif: `<path d="M28 25h33l11 12v32H28Z" fill="#fff7e8"/><path d="M61 25v13h11" fill="#f5b9cb"/><path d="M36 43h25M36 52h28m-28 9h13" stroke="#7d5791" stroke-width="2.8"/><path d="M21 38v25l6 5" stroke="#ffeafa" stroke-width="2.2"/><circle cx="54" cy="61" r="1.7" stroke="none" fill="#e78a91"/>`,
  },
  'isle-8': {
    outline: 'M12 34q5-9 13-10 5-14 20-14 12-4 20 10 18 1 22 15l2 24q-2 16-17 18H26q-20 0-20-18Z',
    colors: ['#275c63', '#dbfff3', '#80bfc5', '#b8ede7', '#6eb9bf'],
    motif: `<path d="M23 63V40m0 5q6-8 13-2 7 8 0 15-7 4-13-2M47 58V44m0-9v1m12 22 7-15h7m-11 8h10m-12 7h13" stroke="#275c63" stroke-width="3.8"/><path d="m33 32 10-6m10 5 6 3" stroke="#fffbcc" stroke-width="3.4"/><path d="M32 67q8 3 27 0" stroke="#f2fff5" stroke-width="2"/>`,
  },
  'isle-9': {
    outline: 'M17 17 69 11l15 14 4 39-14 17-54 2L8 71V34Z',
    colors: ['#40436b', '#feeac8', '#d9a689', '#a4d5ea', '#627eaf'],
    motif: `<path d="M48 37q-13-8-25-4v30q12-3 25 6 13-9 25-6V33q-12-4-25 4Z" fill="#fff5da"/><path d="M48 37v32m-13-12 4-14 5 15m-8-6h6m13-5 8 10m0-10-8 10" stroke="#79546b" stroke-width="2.5"/><path d="M56 27l5-4 7 1M26 68l8 4 9-1m11 0 9 1 7-4" stroke="#cceafa" stroke-width="2"/>`,
  },
  'isle-10': {
    outline: 'M15 24 26 12h44l11 12-3 11 6 11v26L73 83H23L12 72V46l6-11Z',
    colors: ['#7b3538', '#ffe5bb', '#d39761', '#fbb9a3', '#d66c62'],
    motif: `<rect x="27" y="26" width="42" height="45" rx="6" fill="#a14446"/><path d="M48 33v32M34 42h28v13H34Z" stroke="#fff2d0" stroke-width="3.8"/><path d="M32 32v30l4 4" stroke="#e5a693" stroke-width="1.7"/><path d="m19 46 2-5 2 5-2 5Zm54 9 2-5 2 5-2 5Z" fill="#fff1b9" stroke="none"/>`,
  },
  'streak-3': {
    outline:
      'M51 8q4 17 18 20l8 13 6 3q10 18-8 35-26 20-53-1Q7 66 12 47l12 6q4-13 13-22 9-8 14-23Z',
    colors: ['#763933', '#fff1ab', '#df8b4a', '#ffa564', '#d75248'],
    motif: `<path d="M49 28q2 12 14 21 15 14-3 26-14 7-27-3-10-8 0-22l5 7q7-8 11-29Z" fill="#ffe178"/><path d="M49 49q3 10 8 14 3 6-3 11-8 5-13-2-3-5 8-23Z" fill="#fff9de" stroke="none"/><path d="M24 65h2m43-1h2m-7-20 3 4" stroke="#ffe9bb" stroke-width="2.7"/>`,
  },
  'streak-7': {
    outline: 'M8 57q0-40 40-46 40 5 40 46v12l-7 10H64l-6-12H38l-7 12H16L8 69Z',
    colors: ['#514271', '#ffe5c7', '#c38fba', '#b5dafa', '#827fcc'],
    motif: `<path d="M22 62V53a26 26 0 0 1 52 0v9" stroke="#f88891" stroke-width="6"/><path d="M29 63v-9a19 19 0 0 1 38 0v9" stroke="#ffe296" stroke-width="5"/><path d="M35 63v-9a13 13 0 0 1 26 0v9" stroke="#a2e6d7" stroke-width="5"/><path d="M42 49h12l-9 17" stroke="#fff9ed" stroke-width="4"/><path d="M16 66q0-7 6-5 4-5 9 0 8 0 6 6H16Zm43 1q-2-6 6-6 5-5 9 0 6-2 6 5v1Z" fill="#f2f6ff" stroke-width="1.7"/>`,
  },
  'week-5': {
    outline: 'M13 20h12v-9h12v9h21v-9h12v9h13l5 9v43l-9 11H17L8 72V29Z',
    colors: ['#59455f', '#fff0c3', '#cba578', '#f1e7bf', '#accc9f'],
    motif: `<rect x="23" y="35" width="50" height="34" rx="5" fill="#fff9e2"/><path d="M24 43h49M33 36v-6m29 0v6" stroke="#ae696d" stroke-width="3.2"/><path d="m28 53 3 3 5-5m-8 11 3 3 5-5m6-7 3 3 5-5m-8 11 3 3 5-5m6-7 3 3 5-5" stroke="#4d8a6c" stroke-width="2.8"/><circle cx="60" cy="62" r="2.9" fill="#e49b75" stroke="none"/>`,
  },
  'time-60': {
    outline:
      'M36 10h24l2 10q14 4 20 15l7 3v19l-7 4Q72 85 48 86 22 85 14 61l-7-4V38l7-3q8-12 20-15Z',
    colors: ['#2e5367', '#e4f8f2', '#79a9b6', '#a1ded9', '#5aadae'],
    motif: `<circle cx="48" cy="52" r="21" fill="#e8f9f5"/><path d="M41 28v-5h14v5" fill="#f6c889"/><path d="M48 36v4m0 25v4m-16-17h4m24 0h4" stroke="#41918e" stroke-width="2.4"/><path d="M48 43v9l8 6" stroke-width="3.8"/><circle cx="48" cy="52" r="3" fill="#f2a66c" stroke-width="1.3"/><path d="m23 44-2 8 2 7m50-15 2 8-2 7" stroke="#eafff5" stroke-width="2.2"/>`,
  },
  'time-300': {
    outline: 'M17 10h62l7 8-5 13-13 16 13 17 5 13-7 9H17l-7-9 5-13 13-17-13-16-5-13Z',
    colors: ['#543b62', '#fff1bd', '#c49a6f', '#d5c3f6', '#926fb5'],
    motif: `<path d="M34 25h28v7q0 8-9 15 0 3 5 7 5 5 5 13v4H33v-4q0-9 6-14 5-4 4-6-9-7-9-15Z" fill="#f9e9f4"/><path d="M39 36h18q-1 4-9 12-7-5-9-12Zm0 29 9-9 9 9Z" fill="#e8aa56" stroke="none"/><circle cx="48" cy="52" r="1.7" fill="#bc8e63" stroke="none"/><path d="M29 25h38m-38 46h38" stroke="#fff0a0" stroke-width="4.4"/><path d="M32 25h30m-30 46h30" stroke="#ad7952" stroke-width="1.3"/>`,
  },
  'combo-50': {
    outline:
      'M47 8q6 0 10 10l8 1 8-5 10 10-5 8 2 8 9 6v11l-9 6-4 8 4 8-12 7-7-5-9 3-6 6-8-8-9-3-8 5-10-9 4-9-3-8-8-6V42l9-6 1-8-4-8 11-9 8 6 9-1Z',
    colors: ['#6f3d48', '#fff1c6', '#c38a69', '#ffcfbb', '#db7f89'],
    motif: `<circle cx="45" cy="52" r="23" fill="#fff1d4"/><circle cx="45" cy="52" r="15" fill="#f18082"/><circle cx="45" cy="52" r="7" fill="#ffd875"/><path d="m44 51 27-24" stroke="#683a5b" stroke-width="4"/><path d="m62 26 14-7 2 13-13 3Z" fill="#96ded4"/><path d="M27 52q0-8 6-13" stroke="#fff9ea" stroke-width="2"/>`,
  },
  'combo-100': {
    outline: 'M13 19q21-18 45-5l8 9 16 5q8 4 3 12l-8 10-3 19-12 12q-23 16-49-4 8-15 8-30T13 19Z',
    colors: ['#593a30', '#ffeac3', '#bd8653', '#e7be99', '#ba7562'],
    motif: `<path d="M27 25q31 2 39 24-6 18-36 22" stroke="#81414a" stroke-width="5.5"/><path d="m28 25 12 24-11 22M33 49l38-7" stroke="#fff3d1" stroke-width="2.8"/><path d="m61 38 13 3-10 8 1-6Z" fill="#fff3c7"/><path d="m29 47 10-7m-9 11 8 3" stroke="#b3e3dd" stroke-width="3"/><path d="M34 27q17 3 26 13" stroke="#ffdaa8" stroke-width="2.4"/>`,
  },
  'wpm-20': {
    outline: 'M42 9q11-7 22 3l5 11 11 9 5 21-9 16-13 1-8 14-22 4-4-12-16-3-2-15 9-15 5-15Z',
    colors: ['#3f426a', '#dff4ff', '#7d92ca', '#adcfec', '#718fce'],
    motif: `<path d="m37 47-10 3-7 13 17-4m18-6 3 9-9 12-1-14" fill="#ec8598"/><path d="M32 57Q35 33 64 24q6 29-13 39Z" fill="#fff5e6"/><path d="M51 30q7-5 13-6l1 14Z" fill="#fa929a"/><circle cx="53" cy="43" r="6" fill="#a5e2f6"/><path d="M32 62q-8 2-10 12 10 0 15-10" fill="#ffd17a"/><path d="m23 43 2-5m43 8 3 4" stroke="#e3fcff" stroke-width="2.4"/>`,
  },
  'wpm-30': {
    outline: 'M52 7h22l6 8-10 22h13l6 11-40 41-19-1-4-8 9-20H15L9 49l19-31Z',
    colors: ['#664843', '#ffffbc', '#d99b4d', '#ffe28d', '#f3a15b'],
    motif: `<path d="M54 21 29 48h17L34 74l33-34H53l12-19Z" fill="#fff7aa" stroke="#7a4b45" stroke-width="3"/><path d="m48 36-8 9h13l-6 13 13-14H49l8-17" fill="#ffc55b" stroke="none"/><path d="m27 36-8 10m53 5-13 14m12-6-6 7" stroke="#fff2ce" stroke-width="2.8"/>`,
  },
  'ten-finger-knight': {
    outline: 'M47 9q16 12 36 13v31q0 22-36 34Q13 75 13 53V22q21-1 34-13Z',
    colors: ['#3a3d69', '#fff1c9', '#bf9780', '#aab9ec', '#777cb5'],
    motif: `<path d="M29 40q0-4 4-4 4 0 4 4v4-11q0-4 4-4t4 4v9-14q0-4 4-4t4 4v17-12q0-4 4-4t4 4v17l2-5q2-4 6-2 3 2 1 6l-6 13-7 8H41l-8-11-6-13q-2-4 2-6Z" fill="#fff0bc" stroke-width="2.5"/><path d="M37 61q12-6 26 0m-20 6h12" stroke="#bb785d" stroke-width="2.3"/><path d="m43 50 6-3 6 3-6 5Z" fill="#9c9edc" stroke-width="1.4"/>`,
  },
  'game-gold': {
    outline: 'M22 10h15l11 14 11-14h15l7 8-6 25q9 12 5 25-5 18-32 20-27-2-32-20-4-13 5-25l-6-25Z',
    colors: ['#6c4434', '#fff6b1', '#d89d49', '#f6cd99', '#f09d64'],
    motif: `<path d="M28 21h10l19 24H43Zm40 0H57L39 45h14Z" fill="#b45e81"/><circle cx="48" cy="58" r="18" fill="#ffc965"/><circle cx="48" cy="58" r="13.5" fill="#ffdf83" stroke="#fff3b6" stroke-width="2"/><path d="m43 52 7-4v18m-6 0h11" stroke="#8e5438" stroke-width="3.4"/><path d="M34 56l2-4m23 10-2 4" stroke="#fff7c4" stroke-width="2"/>`,
  },
  'game-all': {
    outline:
      'M27 19h42q10 0 14 12l7 25q4 14-4 20-6 6-15 1L58 65H38L25 77q-9 5-15-1Q2 70 6 56l7-25q4-12 14-12Z',
    colors: ['#4e3e66', '#ffdcf7', '#aa8bd5', '#d8c5f3', '#aa87ce'],
    motif: `<path d="M31 34h35q7 0 10 8l5 14q5 13-6 11l-14-9H35l-14 9q-11 2-6-11l5-14q3-8 11-8Z" fill="#80559e"/><path d="M30 41h6v6h6v6h-6v6h-6v-6h-6v-6h6Z" fill="#e5fff0" stroke-width="1.5"/><circle cx="62" cy="46" r="4.2" fill="#fbc882"/><circle cx="70" cy="52" r="4.2" fill="#ff9fba"/><path d="M43 43h10m-8 10h5" stroke="#dfaff8" stroke-width="2.4"/>`,
  },
  'island-shell-postman': {
    outline:
      'M13 25q4-8 14-9l6-6h21l8 7q11 0 16 9l9 16q5 10-2 21L61 81q-13 9-26 0L11 63Q4 52 9 42Z',
    colors: ['#754245', '#ffe8c7', '#d69776', '#f7d0cf', '#ea939e'],
    motif: `<path d="M20 43h56v22q0 5-5 5H25q-5 0-5-5Z" fill="#fff1d8"/><path d="m20 43 28 18 28-18M21 66l16-12m38 12L59 54" stroke="#aa6c67" stroke-width="2.2"/><path d="M34 29q4-6 8-4 6-5 12 0 7-2 10 6l-8 14H42Z" fill="#ffac9e"/><path d="m41 31 5 11m3-13v13m8-11-5 11" stroke="#fff0d2" stroke-width="1.8"/><circle cx="48" cy="61" r="4.4" fill="#e76773" stroke-width="1.4"/>`,
  },
  'island-explorer': {
    outline:
      'M48 7 61 23l14-2 2 14 13 13-13 13-2 14-14-2-13 16-13-16-14 2-2-14L6 48l13-13 2-14 14 2Z',
    colors: ['#375263', '#fff2bb', '#bda171', '#b5e5e1', '#4ea6ae'],
    motif: `<circle cx="48" cy="48" r="23" fill="#eef4ca"/><circle cx="48" cy="48" r="17.5" fill="#8fcbc4" stroke="#5e958e" stroke-width="1.6"/><path d="m57 35-4 18-14 8 4-18Z" fill="#f69a79"/><path d="m43 43 10 10-14 8Z" fill="#fff4cf"/><path d="M48 26v4m0 36v4m-22-22h4m36 0h4" stroke="#735c55" stroke-width="2"/><circle cx="48" cy="48" r="2.6" fill="#fff3bd" stroke-width="1.2"/>`,
  },
  'island-light-observer': {
    outline: 'M34 11h28l3 12 10 9 8 30-7 21H20L13 62l8-30 10-9Z',
    colors: ['#4c4569', '#fff4bf', '#c39770', '#c3c8e9', '#777cb2'],
    motif: `<path d="M39 31h18l11 36H28Z" fill="#ffdb83"/><path d="M37 31h22l-4-6H41Zm-9 35h40v5H28Z" fill="#543f62"/><path d="m42 33-6 33m18-33 6 33" stroke="#8f6776" stroke-width="2"/><path d="M48 45q-7 8-3 13 4 4 8 0 2-4-5-13Z" fill="#fff9de" stroke="none"/><path d="m22 44 5 3m-6 6h4m47-9-3 3m6 6h-4" stroke="#fff6d4" stroke-width="2.6"/>`,
  },
  'island-shadow-transfer': {
    outline: 'M20 12h35l9 9 14-4 9 9v44l-9 12-21-6-14 8H21L9 72V27Z',
    colors: ['#523c63', '#f4dcff', '#ac89bd', '#d1bbe4', '#9477b6'],
    motif: `<path d="M20 44 72 29v34L20 51Z" fill="#ffecad" stroke="#f6d087"/><path d="M20 43h10v11H20Z" fill="#624777"/><rect x="45" y="31" width="27" height="36" rx="4" fill="#f9dcd4"/><path d="M71 33v32l7-4V37Z" fill="#b38fc3"/><path d="M50 51q8-10 15-2l3-4v10l-4-4q-7 8-14 0Z" fill="#61527b" stroke="none"/><circle cx="54" cy="50" r="1" fill="#ffedb3" stroke="none"/><path d="M33 70h36" stroke="#e5cffa" stroke-width="2.3"/>`,
  },
  'island-number-lens': {
    outline: 'M42 9q29 0 36 29l-2 15 12 17q4 7-6 14l-8 3-18-13-12 4Q12 78 9 47 7 16 42 9Z',
    colors: ['#2c5267', '#dbfaf8', '#75aabd', '#a6d9e4', '#5699bb'],
    motif: `<path d="m55 54 22 17-6 8-22-18Z" fill="#d9ae7d"/><circle cx="41" cy="43" r="20" fill="#9cdee6"/><circle cx="41" cy="43" r="14.5" fill="#def9f1" stroke="#538f9f" stroke-width="2"/><path d="M35 35h9l-4 6q8 0 5 6-2 4-9 3" stroke="#2b6f7e" stroke-width="3.2"/><path d="m57 55 4 3 6-7m-35-15 3-3" stroke="#fffef0" stroke-width="2"/>`,
  },
  'island-meaning-detective': {
    outline:
      'M13 25q9-8 25-9l10-7 11 7q15 1 24 9l5 13-3 19-13 15-14-5-10 14-11-14-14 5L11 57 8 38Z',
    colors: ['#654149', '#fff0cc', '#ce9c7b', '#f1c9b3', '#d48f94'],
    motif: `<path d="M22 31h32v23H40l-10 7v-7h-8Z" fill="#fff3d2"/><path d="M43 44h31v20h-8v7l-8-7H43Z" fill="#9bd6cd"/><path d="M28 38h19m-19 6h8m13 8h4l3 6 9-8" stroke="#74466c" stroke-width="2.5"/><path d="M15 44v8l4 6m58-20 3 4" stroke="#ffe9d5" stroke-width="2.4"/>`,
  },
  'island-route-fixer': {
    outline: 'M10 24 29 14l17 5 22-9 8 10 13 4v49l-19 10-18-6-22 10-20-8Z',
    colors: ['#3c5b5b', '#f7ecc8', '#a0b582', '#d4e9b7', '#85b498'],
    motif: `<path d="m22 33 15-7 15 6 20-7v39l-19 7-16-5-15 7Z" fill="#fff1ca"/><path d="M37 26v40m15-34v39" stroke="#d3ac82" stroke-width="2"/><path d="M28 59h12l5-17 11 4 9-10" stroke="#478987" stroke-width="2.5" stroke-dasharray="3 3"/><circle cx="28" cy="59" r="3" fill="#df806f" stroke-width="1.3"/><path d="m51 58 20-19 5 5-20 19-7 2Z" fill="#ffcb62"/><path d="m69 41 5 5m-23 12 5 5" stroke-width="1.6"/>`,
  },
  'island-route-author': {
    outline: 'M25 9h41l10 8v29l11 9-1 16-10 6-4 10-13-6H22L10 73V20Z',
    colors: ['#6b4248', '#ffeac5', '#cd946e', '#f3c1ae', '#ca858e'],
    motif: `<path d="M28 26q10-7 19 0 9-7 19 0v35q-10-4-19 2-9-6-19-2Z" fill="#fff0d4"/><path d="M47 26v37m-13-28 8 1m-8 5 8 1m-8 5 8 1m11-12 6-1" stroke="#a46d6e" stroke-width="2"/><path d="m61 61-3 13 7-4 5 5 2-14Z" fill="#de9165"/><circle cx="66" cy="57" r="9" fill="#bd5667"/><path d="m66 51 1 4 4 2-4 1-1 4-2-4-4-1 4-2Z" fill="#ffdb9d" stroke="none"/><path d="M22 28v37l6 4" stroke="#ffe0bc" stroke-width="2"/>`,
  },
};
