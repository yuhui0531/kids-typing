import type { KeycapId } from '../../engine/individual-keycaps';

/** Each engraving uses a 48 by 48 viewBox. The key legend uses a separate readable ink. */
export const individualKeycapArt = {
  'red-lantern': {
    top: '#ffdbad',
    side: '#bd3436',
    ink: '#651b26',
    motif:
      '<rect x="10" y="12" width="28" height="24" rx="11" fill="#df3947"/><ellipse cx="24" cy="24" rx="8" ry="11" fill="#fa6461"/><path d="M18 11h12m-12 26h12m-6 0v7m-4-2v3m8-3v3M24 6v5" stroke="#d79736"/><path d="M24 15v18" stroke="#ffe294"/><circle cx="38" cy="9" r="3" fill="#eab644" stroke="none"/>',
  },
  'blue-porcelain': {
    top: '#f4f0df',
    side: '#517eb3',
    ink: '#153b71',
    motif:
      '<circle cx="24" cy="24" r="19" fill="#e5edf5" stroke="#315c9f"/><circle cx="24" cy="24" r="16" fill="none" stroke="#7aa1c6" stroke-dasharray="1 3"/><path d="M13 35q17-4 17-18m-9 14q-7-8-10-2 3 5 10 2m5-5q11 0 8-6-5-2-8 6" fill="#5d8aba" stroke="#315c9f"/><path d="M29 18c-11 1-8-7-4-5-1-7 7-8 7-2 6-3 9 3 4 7q-3 4-7 0Z" fill="#547db4" stroke="#315c9f"/><circle cx="30" cy="15" r="2" fill="#f8ebcf" stroke="none"/>',
  },
  'ink-mountain': {
    top: '#e6efdf',
    side: '#719989',
    ink: '#223d39',
    motif:
      '<circle cx="33" cy="13" r="7" fill="#db6b57" stroke="none"/><path d="M4 36 18 13l8 13 6-6 12 16Z" fill="#799491" stroke="none"/><path d="m4 36 11-12 8 8 7-4 10 8Z" fill="#344e50" stroke="none"/><path d="M13 29h13m-4 8h20m-35 4h24" stroke="#c5d7c9"/><path d="m12 15 3-2 3 2m1-4 2-1 2 1" fill="none"/>',
  },
  'jade-koi': {
    top: '#d1f5df',
    side: '#369384',
    ink: '#194c4d',
    motif:
      '<circle cx="24" cy="24" r="18" fill="none" stroke="#6dbbab"/><path d="M12 22c0-11 15-17 23-8 6 7-2 14-8 17l4 7-8-3-4 5-1-9c9-6 14-10 11-13-4-4-10 2-14 6Z" fill="#fff0c3"/><path d="M25 12q-3 6 3 7l7 1m-10 5 4 3m-8 1 4 4" stroke="#e68a55" stroke-width="3"/><circle cx="17" cy="19" r="1.5" fill="#283d42" stroke="none"/>',
  },
  dunhuang: {
    top: '#f7dab2',
    side: '#ad674f',
    ink: '#643a37',
    motif:
      '<circle cx="24" cy="24" r="18" fill="#467d78" stroke="#a96146"/><circle cx="24" cy="24" r="15" fill="none" stroke="#ecd093" stroke-dasharray="2 2"/><path d="M24 35c-12-1-15-8-13-14 6 0 9 3 12 7-6-10-1-16 1-18 3 2 7 8 1 18 4-5 8-7 12-7 2 6-1 13-13 14Z" fill="#e99271" stroke="#f0ca82"/><path d="M18 36h12m-6-5v5" stroke="#ffdf95"/>',
  },
  'gold-dragon': {
    top: '#e9c981',
    side: '#8f6134',
    ink: '#4a2827',
    motif:
      '<circle cx="24" cy="24" r="18" fill="#673944" stroke="#aa7839"/><path d="M34 13c-1 6-7 5-10 3-9-6-15 1-12 8 2 5 8 5 11 2 3-4 10-1 8 4-2 6-9 6-14 4m15-17 4 2 3-2m-9-6 1 5m-5-5 1 4m-9 1-2-3m-3 7-4-1m17 15 1 4m4-7 4 1" fill="none" stroke="#f8d279" stroke-width="2.7"/><circle cx="32" cy="18" r="1" stroke="none" fill="#fff3c4"/><path d="m28 22 2-2 3 1" fill="none" stroke="#ff9e6f"/>',
  },
  'sea-shell': {
    top: '#fff0c6',
    side: '#c99056',
    ink: '#6a3d31',
    motif:
      '<path d="M19 39C3 32 3 15 12 14c1-6 8-6 12-2 4-4 11-4 12 2 9 1 9 18-7 25Z" fill="#ffd67d"/><path d="m20 36-8-17m10 17-4-21m6 21V14m2 22 4-21m-2 21 8-17" stroke="#cb7739" fill="none"/><rect x="18" y="36" width="12" height="4" rx="2" fill="#ecad60"/>',
  },
  'coral-reef': {
    top: '#ffe0dc',
    side: '#d17486',
    ink: '#652e4c',
    motif:
      '<path d="M24 39V15m0 14-9-8-3-8m4 9-8 1m16 1 8-6 3-8m-3 8 8-1M24 34l10-4 5-6m-15 9-9-4-6 1" fill="none" stroke="#d85275" stroke-width="3"/><path d="M12 41q12-8 24 0Z" fill="#be8eaa" stroke="none"/><circle cx="32" cy="7" r="2" fill="#fff3df" stroke="none"/><circle cx="7" cy="14" r="2" fill="#fff3df" stroke="none"/>',
  },
  'ocean-wave': {
    top: '#bfe9e7',
    side: '#469cae',
    ink: '#163e57',
    motif:
      '<circle cx="24" cy="24" r="18" fill="#82cdd4" stroke="none"/><path d="M7 29c11 5 12-16 22-16 7 0 10 6 8 11-3-4-7-5-9-3-3 4 4 9 12 8-7 13-25 16-33 0Z" fill="#347fa8" stroke="none"/><path d="M12 29c7-2 9-15 17-15 4 0 6 1 7 4-5-2-10-1-12 4-3 6 0 10 6 12" fill="none" stroke="#fff7e1"/><path d="m35 12 3-3m1 7 4-1" stroke="#e9fcf4"/>',
  },
  'fern-leaf': {
    top: '#dbe9ac',
    side: '#669465',
    ink: '#2a5034',
    motif:
      '<path d="M13 40q15-11 21-30" fill="none" stroke="#335c42"/><path d="M29 22q-8-1-10-9 9 1 10 9Zm-4 7q-10 0-14-8 10-2 14 8Zm-5 6q-10 2-14-4 8-4 14 4Zm11-16q0-10 8-12 1 8-8 12Zm-3 6q3-8 13-10-1 7-13 10Zm-5 7q6-8 15-6-4 8-15 6Zm-5 5q7-5 14-3-5 6-14 3Z" fill="#64a66d" stroke="#447858" stroke-width="1.2"/>',
  },
  'amber-beetle': {
    top: '#ffe1a7',
    side: '#b97645',
    ink: '#58332a',
    motif:
      '<path d="M24 8q16 0 17 16-1 14-17 16T7 24Q8 8 24 8Z" fill="#edab58" stroke="#cb7a39"/><path d="m18 18-5-4m17 4 5-4m-17 8-7 1m19-1 7 1m-19 5-5 5m17-5 5 5" stroke="#654139"/><ellipse cx="24" cy="26" rx="8" ry="10" fill="#6c7550"/><circle cx="24" cy="17" r="4" fill="#73523b"/><path d="M24 21v14m-5-12-3 4m15-12 2-3" stroke="#f4d382"/>',
  },
  'crystal-snow': {
    top: '#dcf4fb',
    side: '#689dc7',
    ink: '#23486d',
    motif:
      '<path d="m24 5 17 10v18L24 43 7 33V15Z" fill="#a4d8eb" stroke="#5d9dc8"/><path d="M24 9v30M11 17l26 14M11 31l26-14M20 14l4 4 4-4m-8 20 4-4 4 4m-15-12 6-2-1-5m17 11-6 2 1 5m5-11-6-2 1-5m-17 11 6 2-1 5" fill="none" stroke="#f9fcff"/>',
  },
  'ring-planet': {
    top: '#f2dcfa',
    side: '#745b9a',
    ink: '#422e62',
    motif:
      '<circle cx="25" cy="24" r="13" fill="#bd82d8"/><path d="M14 21h22m-22 7h21" stroke="#e8ace9"/><ellipse cx="24" cy="24" rx="21" ry="5.7" transform="rotate(-25 24 24)" fill="none" stroke="#74559b"/><path d="M9 31c4 2 19-2 29-11" fill="none" stroke="#f9d583"/><path d="m8 12 2 2-2 2-2-2Zm31 22 3 3-3 3-3-3Z" fill="#d19e55" stroke="none"/>',
  },
  'moon-rocket': {
    top: '#d9e9ff',
    side: '#6885b7',
    ink: '#25345e',
    motif:
      '<path d="m19 25-8 4 1 10 10-6m5-12 9-2 4 4-9 7" fill="#e97582"/><path d="M16 29C15 19 29 7 39 8c2 11-7 24-18 26Z" fill="#f6f5ee"/><path d="M32 10 38 9l-1 8Z" fill="#e97582" stroke="none"/><circle cx="29" cy="20" r="4" fill="#87d1e8"/><path d="M15 34q-9 0-9 9 9-2 10-6" fill="#ffc963" stroke="#d78455"/><path d="M10 16h6m-3-3v6m21 19h6m-3-3v6" stroke="#758ccc"/>',
  },
  'neon-chip': {
    top: '#354e65',
    side: '#203143',
    ink: '#f3ffed',
    motif:
      '<rect x="13" y="13" width="22" height="22" rx="5" fill="#245956" stroke="#78e4b6"/><rect x="18" y="18" width="12" height="12" rx="2" fill="#8cefac" stroke="none"/><path d="M17 8v5m7-7v7m7-5v5m-14 22v5m7-5v7m7-7v5M8 17h5m-7 7h7m-5 7h5m22-14h5m-5 7h7m-7 7h5" stroke="#78e4b6"/><path d="m25 20-5 5h4l-1 4 5-6h-4Z" fill="#245956" stroke="none"/>',
  },
  'galaxy-portal': {
    top: '#494672',
    side: '#302b56',
    ink: '#fff1f8',
    motif:
      '<ellipse cx="24" cy="24" rx="17" ry="12" transform="rotate(-38 24 24)" fill="#bc74dd" stroke="#e9acf3"/><ellipse cx="24" cy="24" rx="12" ry="8" transform="rotate(-38 24 24)" fill="#614ca8" stroke="#9fcbff"/><path d="M32 20q-10-5-14 4-2 6 4 6 5 0 6-4" fill="none" stroke="#e8d5ff"/><path d="m13 11 2 4 4 2-4 1-2 4-1-4-4-1 4-2Zm23 18 1 5 4 1-4 1-1 4-1-4-4-1 4-1Z" fill="#ffe593" stroke="none"/>',
  },
  radar: {
    top: '#cceadb',
    side: '#507f84',
    ink: '#1b4a4d',
    motif:
      '<circle cx="24" cy="24" r="18" fill="#23505a" stroke="#77c7a3"/><path d="M24 24 36 11a17 17 0 0 1 4 15Z" fill="#8ff1a2" stroke="none"/><circle cx="24" cy="24" r="12" fill="none" stroke="#87bb9a"/><circle cx="24" cy="24" r="5" fill="none" stroke="#87bb9a"/><path d="M24 6v36M6 24h36" stroke="#87bb9a" stroke-width="1"/><circle cx="34" cy="19" r="2.5" fill="#fff2a0" stroke="none"/><circle cx="15" cy="30" r="2" fill="#9fefaa" stroke="none"/>',
  },
  'lunar-phases': {
    top: '#e0dcfc',
    side: '#7c73ad',
    ink: '#343267',
    motif:
      '<path d="M9 32q13-19 30-16" fill="none" stroke="#9690bd" stroke-dasharray="1 3"/><circle cx="24" cy="23" r="10" fill="#ffdfa1" stroke="#a88a65"/><path d="M14 14a7 7 0 1 0-7 9 8 8 0 0 1 7-9Zm20 12a7 7 0 1 1 6 10 8 8 0 0 0-6-10Z" fill="#b293ca" stroke="none"/><circle cx="23" cy="20" r="2" fill="#e9b982" stroke="none"/><circle cx="28" cy="26" r="2.6" fill="#edc48a" stroke="none"/><path d="m36 8 2 3-2 3-2-3Zm-26 28 2 3-2 3-2-3Z" fill="#a283ca" stroke="none"/>',
  },
  'strawberry-tart': {
    top: '#ffdcee',
    side: '#d17b9c',
    ink: '#5f304c',
    motif:
      '<path d="m10 25 28 1-4 13H14Z" fill="#d38a53"/><path d="M9 26q2-7 8-6 3-5 7 0 4-4 7 0 6 0 8 6-8 7-30 0Z" fill="#fff0d5"/><path d="M24 13c15-8 12 15 0 15-12-2-16-23 0-15Z" fill="#eb6173"/><path d="m24 13-5-4 5 1 5-3-1 6" fill="#78a579"/><path d="m20 17 1 2m6-2-1 2m-2 4 1 1m-9 7 2 6m6-5v5m7-6-2 6" stroke="#ffe4a5" stroke-width="1.3"/>',
  },
  'caramel-pudding': {
    top: '#ffedc4',
    side: '#ce935f',
    ink: '#643d2e',
    motif:
      '<ellipse cx="24" cy="37" rx="18" ry="5" fill="#c4ddd8"/><path d="m10 33 5-18q9-6 18 0l5 18q-14 9-28 0Z" fill="#ffcd74"/><path d="M16 13q8-4 16 0l2 6c-4 5-6-1-10 2-4 3-5-3-10-1Z" fill="#a85b3a" stroke="none"/><path d="M19 27h.1m10 0h.1m-7 2q2 3 4 0" fill="none"/><path d="m12 7 2 3-2 3-2-3Zm25 9 2 3-2 3-2-3Z" fill="#eda85d" stroke="none"/>',
  },
  'matcha-roll': {
    top: '#e6edbb',
    side: '#82a45e',
    ink: '#34502f',
    motif:
      '<path d="M14 14q11-10 23 0 10 11-2 21l-12 4Z" fill="#88ac70"/><ellipse cx="20" cy="26" rx="14" ry="13" fill="#b5ca7c"/><path d="M26 27c-4 9-14 7-15-1 0-9 12-11 16-4 5 9-7 17-15 10" fill="none" stroke="#fff4d1" stroke-width="3"/><path d="M29 9q7-7 14-5-3 9-14 7Z" fill="#6d9f65" stroke="none"/>',
  },
  'paw-print': {
    top: '#ffe8d6',
    side: '#cb8892',
    ink: '#624254',
    motif:
      '<path d="M13 30q3-10 11-10t11 10c7 12-4 13-11 8-7 5-18 4-11-8Z" fill="#e79eb1" stroke="#ab647d"/><ellipse cx="9" cy="19" rx="4.3" ry="6" transform="rotate(-23 9 19)" fill="#ebb0bc"/><ellipse cx="18" cy="12" rx="4.4" ry="6" fill="#ebb0bc"/><ellipse cx="30" cy="12" rx="4.4" ry="6" fill="#ebb0bc"/><ellipse cx="39" cy="19" rx="4.3" ry="6" transform="rotate(23 39 19)" fill="#ebb0bc"/><path d="M17 31q1-4 5-5" fill="none" stroke="#ffe9eb"/>',
  },
  'peach-fizz': {
    top: '#ffe4cd',
    side: '#d98977',
    ink: '#633535',
    motif:
      '<path d="m14 15 4 25h14l4-25Z" fill="#ffb98c"/><ellipse cx="25" cy="15" rx="11" ry="4" fill="#fff0d4"/><path d="m27 16 4-10 8-3" fill="none" stroke="#d26d7b"/><path d="M18 17q8 4 15 0" fill="none" stroke="#fff1de"/><circle cx="22" cy="25" r="2" fill="#ffead9" stroke="none"/><circle cx="28" cy="31" r="2" fill="#ffead9" stroke="none"/><path d="M12 10c7-3 9 5 5 8-5 4-13 0-11-5q1-4 6-3Z" fill="#f58f85" stroke="none"/><path d="M12 10q-3-5 4-4" fill="none" stroke="#73a67c"/>',
  },
  'sugar-unicorn': {
    top: '#f6e2fb',
    side: '#a48bc4',
    ink: '#594079',
    motif:
      '<path d="M16 22c-1-11 10-14 17-8 9 7 8 20 3 26H23Z" fill="#cfa1df"/><path d="m25 16 4-12 6 13" fill="#ffdf95"/><path d="M18 22q-5-10 1-10 6 2 6 9 12 3 11 11-1 9-15 8-14 0-13-8 1-5 10-10Z" fill="#fff2ef"/><path d="M17 31h.1m5-4h.1m7 5h3" stroke="#8b5791"/><path d="M36 18q6 7 4 13M36 33q2 4 0 7" fill="none" stroke="#e68cb5"/>',
  },
  'pixel-heart': {
    top: '#ffe1e8',
    side: '#c66a89',
    ink: '#6d3552',
    motif:
      '<path d="M8 14h5V9h8v5h6V9h8v5h5v13h-5v5h-5v5h-5v5h-2v-5h-5v-5h-5v-5H8Z" fill="#e65d86" stroke="#874a70"/><path d="M13 20h5v-5m14 15v-5h5" fill="none" stroke="#ffd3df"/>',
  },
  'arcade-stick': {
    top: '#e6e0ff',
    side: '#7f72a9',
    ink: '#392c60',
    motif:
      '<path d="m8 29 12-8h16l7 9-4 9H8Z" fill="#6c6a9d"/><path d="m8 29 35 1-5 5H7Z" fill="#a6a1d4"/><path d="M22 29 16 14" stroke="#483b66" stroke-width="4"/><circle cx="15" cy="11" r="6" fill="#fa7f9a"/><path d="m16 8 2 1" stroke="#ffe0e7"/><circle cx="31" cy="27" r="2.7" fill="#fad280"/><circle cx="36" cy="29" r="2.7" fill="#95dacc"/>',
  },
  cassette: {
    top: '#e7ede0',
    side: '#668a88',
    ink: '#2b4347',
    motif:
      '<rect x="6" y="12" width="36" height="26" rx="4" fill="#73a29d"/><path d="M8 15h32v6H8Z" fill="#f5d798" stroke="none"/><rect x="12" y="20" width="24" height="8" rx="4" fill="#e7f2e9"/><circle cx="17" cy="24" r="2.6" fill="#59697a"/><circle cx="31" cy="24" r="2.6" fill="#59697a"/><path d="M14 37l3-6h14l3 6" fill="#9abfb4"/><path d="M22 23h4M11 16h8m3 0h3" stroke="#685f65" stroke-width="1.2"/>',
  },
  'color-tv': {
    top: '#e2e6f7',
    side: '#8589ad',
    ink: '#343b66',
    motif:
      '<path d="m24 15-8-8m8 8 8-10" fill="none"/><rect x="6" y="15" width="36" height="24" rx="5" fill="#9ea9d9"/><rect x="10" y="19" width="22" height="15" rx="4" fill="#4f577d"/><path d="M14 23v7m4-7v7m4-7v7m4-7v7" stroke="#e9a9c6" stroke-width="3"/><path d="M18 23v7" stroke="#fff1ad" stroke-width="3"/><path d="M26 23v7" stroke="#91e0d3" stroke-width="3"/><circle cx="37" cy="23" r="2" fill="#fad993"/><circle cx="37" cy="30" r="2" fill="#f4b3bb"/>',
  },
  camera: {
    top: '#ebdbc9',
    side: '#9e7976',
    ink: '#482f47',
    motif:
      '<path d="M13 15h7l2-5h9l3 5h5q3 0 3 4v15q0 4-4 4H10q-4 0-4-4V19q0-4 4-4Z" fill="#6f6372"/><path d="M7 21h34v11H7Z" fill="#ad7e74"/><circle cx="25" cy="26" r="9" fill="#e4cdaf"/><circle cx="25" cy="26" r="6" fill="#657d9a"/><path d="M22 26q0-3 3-3" fill="none" stroke="#d4ebf7"/><rect x="10" y="16" width="6" height="4" rx="1" fill="#ffecb9"/>',
  },
  'pixel-treasure': {
    top: '#f2e3a7',
    side: '#ae7d52',
    ink: '#604326',
    motif:
      '<path d="M8 19h4v-5h24v5h4v18H8Z" fill="#b0764d"/><path d="M8 23h32v5H8Zm4 11h24v3H12Zm3-20h4v23h-4Zm14 0h4v23h-4Z" fill="#e9b95c" stroke="none"/><path d="M20 22h8v10h-8Z" fill="#ffdf81"/><path d="M24 26v3" stroke="#755039"/><path d="m12 8 2 3-2 3-2-3Zm24-3 2 3-2 3-2-3Z" fill="#c38d45" stroke="none"/>',
  },
  'tangerine-bolt': {
    top: '#ffb13f',
    side: '#e35b26',
    ink: '#692c30',
    motif:
      '<path d="M5 29 36 5l7 8L14 38Z" fill="#fa743c" stroke="none"/><path d="m24 7-12 19h10l-3 15 17-23H25l5-11Z" fill="#fff19a"/><path d="m9 15 5-3m20 19 5-3m-2 10 4-2" stroke="#fff0aa" stroke-width="2.1"/>',
  },
  'rainbow-pinwheel': {
    top: '#d8c4ff',
    side: '#9270df',
    ink: '#432666',
    motif:
      '<path d="M24 24v18" stroke="#f8f1ff" stroke-width="4"/><path d="M24 24 9 20Q6 9 18 7l6 17Z" fill="#ff729f"/><path d="m24 24 4-15q11-3 13 9l-17 6Z" fill="#ffe265"/><path d="m24 24 15 4q3 11-9 13l-6-17Z" fill="#6de7c6"/><path d="m24 24-4 15q-11 3-13-9l17-6Z" fill="#64c7ff"/><circle cx="24" cy="24" r="3.3" fill="#fff3e7"/>',
  },
  'lime-dice': {
    top: '#bbef58',
    side: '#66aa41',
    ink: '#284f32',
    motif:
      '<rect x="10" y="10" width="29" height="29" rx="7" transform="rotate(-12 24 24)" fill="#58b47d"/><rect x="8" y="7" width="28" height="28" rx="7" transform="rotate(-12 22 21)" fill="#eeff9b"/><circle cx="15" cy="15" r="2.3" fill="#3e7b6d" stroke="none"/><circle cx="22" cy="21" r="2.3" fill="#3e7b6d" stroke="none"/><circle cx="29" cy="27" r="2.3" fill="#3e7b6d" stroke="none"/><path d="m39 9 1 3 3 1-3 1-1 3-1-3-3-1 3-1Z" fill="#fff7b8" stroke="none"/>',
  },
  'berry-roller': {
    top: '#ff9ac9',
    side: '#d74689',
    ink: '#652448',
    motif:
      '<path d="M11 10h11l3 10q4 6 12 6h3v7H10l-2-6Z" fill="#ffedf4"/><path d="M10 17h12m-13 5h13" stroke="#f55f9c" stroke-width="3"/><path d="m24 23 5 3-3 4m-16 3h30v4H10Z" fill="#ffd477" stroke="#652448"/><circle cx="15" cy="38" r="4" fill="#9166e3"/><circle cx="34" cy="38" r="4" fill="#9166e3"/><path d="M33 12h7m-3-3v6" stroke="#fff4c6" stroke-width="2.6"/>',
  },
  'turquoise-splash': {
    top: '#7ae8e0',
    side: '#24a4b6',
    ink: '#174e67',
    motif:
      '<path d="M11 31C5 23 10 16 16 20c1-8 8-13 11-6l-2 7c7-6 13-2 14 3-2 6-7 11-16 12-5 0-8-2-12-5Z" fill="#4cb8ed"/><path d="M11 26q5-2 7 2 5-5 9-3 5 3 10-2" fill="none" stroke="#ebfffc" stroke-width="2.4"/><path d="m28 9 4-4 2 5-4 3m9 4 6-1-1 5-5 1" fill="#e7fff6" stroke="#267eaa" stroke-width="1.5"/><circle cx="15" cy="11" r="2.1" fill="#f9eca2" stroke="none"/>',
  },
} satisfies Record<KeycapId, { top: string; side: string; ink: string; motif: string }>;
