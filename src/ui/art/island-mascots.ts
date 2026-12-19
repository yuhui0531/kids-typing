// 套装和单件共用同一套小八坐标与原画。by AI.Coding
import { costumeItems } from '../../engine/costume-items';

export interface IslandCostume {
  body: string;
  arm: string;
  head: string;
  neck: string;
  face?: string;
  coversFace?: boolean;
}

export const islandCostumes = [
  // 小船长
  {
    body: '#ffa082',
    arm: '#f17d64',
    head: '<path fill="#fffdf3" d="M30 26C8 13 31 3 49 2Q71 -5 92 8Q103 17 88 26Z"/><path fill="#295477" d="M30 24Q60 17 89 24L87 30Q57 27 32 30Z"/><path d="M40 30Q61 40 83 30Z" fill="#76c5e7"/><circle cx="60" cy="14" r="8.5" fill="#ffcb53"/><path d="M60 9v10m-5 -4q5 9 10 0M57 12h6" fill="none" stroke-width="1.8"/>',
    neck: '<path d="M31 78q29 10 58-1l-10 9-20 4-18-5Z" fill="#2469a7"/><path d="M55 86l-11 9 12 1 5-8 7 7 10-3-11-9Z" fill="#ffbf46"/>',
  },
  // 雪地向导
  {
    body: '#9ed9f5',
    arm: '#72b6e4',
    head: '<path d="M24 30Q31 5 57 3Q84 3 96 29Z" fill="#fa7667"/><path d="M40 27Q42 11 56 5M72 26Q71 8 62 5" stroke="#bc494d" fill="none"/><circle cx="58" cy="1" r="9" fill="#fffdf5"/><path d="M26 24Q59 14 95 24Q101 28 96 36Q59 26 23 36Q16 30 26 24Z" fill="#fffef8"/>',
    neck: '<path d="M31 78Q59 88 88 76L90 84 77 89 86 101 75 104 65 90Q36 92 28 84Z" fill="#f57d61"/><path stroke="#fff5b6" d="M40 82l-2 4m35 7 6-3"/>',
  },
  // 果园小八
  {
    body: '#ffbc59',
    arm: '#ef9053',
    head: '<path d="M34 24Q35 4 57 3Q81 2 87 26Z" fill="#ff9638"/><path d="M60 7Q56 -8 38 -6Q43 8 60 7Z" fill="#84c759"/><path d="M59 5Q72 -8 82 -2Q75 9 59 5Z" fill="#509d59"/><path d="M30 21Q59 14 88 22L95 32Q63 26 28 34Z" fill="#56b175"/>',
    neck: '<path d="M40 77q18 10 39 0l-5 14H44Z" fill="#fff4d6"/><path d="M50 82l-14-3 2 12 13-3m5-5 13-6-1 13-12-2Z" fill="#5aab60"/><circle cx="53" cy="85" r="4" fill="#ff9a3b"/>',
  },
  // 观星师
  {
    body: '#dbaff4',
    arm: '#a985e4',
    head: '<path d="M30 24Q47 -3 81 -9Q71 1 89 23Z" fill="#565297"/><path d="M16 30Q31 20 60 20Q89 20 104 31Q101 38 91 36Q61 28 29 36Q16 37 16 30Z" fill="#7c79cb"/><path d="M34 20Q57 12 86 19L88 24Q57 18 30 26Z" fill="#ffc848"/><g transform="translate(60 11) scale(0.81)" stroke-linecap="round" stroke-linejoin="round"><path d="M0 -9L3 -3L9 -2L4 2L6 9L0 5L-6 9L-4 2L-9 -2L-3 -3Z" fill="#ffcd45"/></g>',
    neck: '<path d="M32 78L23 99L57 86L94 97L86 75Q60 86 32 78Z" fill="#57519a"/><g transform="translate(58 85) scale(0.88)" stroke-linecap="round" stroke-linejoin="round"><path d="M0 -9L3 -3L9 -2L4 2L6 9L0 5L-6 9L-4 2L-9 -2L-3 -3Z" fill="#ffcd45"/></g>',
  },
  // 花信使
  {
    body: '#ffa8bc',
    arm: '#e77790',
    head: '<path d="M21 32Q55 5 96 31L95 24Q61 -3 20 19Z" fill="#c94972"/><path d="M33 20Q4 18 8 2Q23 -6 34 12Q38 -9 56 -8Q62 8 41 21Z" fill="#fa729a"/><path d="M22 23Q7 37 14 62L20 54L26 59L29 29Z" fill="#e24d7d"/><g transform="translate(32 19) scale(1.46)" stroke-linecap="round" stroke-linejoin="round"><g fill="#fff8ef" stroke="#952f65" stroke-width="1.5"><path transform="rotate(0)" d="M0 1Q-10 -7 -4 -11L0 -9L4 -11Q10 -7 0 1Z"/><path transform="rotate(72)" d="M0 1Q-10 -7 -4 -11L0 -9L4 -11Q10 -7 0 1Z"/><path transform="rotate(144)" d="M0 1Q-10 -7 -4 -11L0 -9L4 -11Q10 -7 0 1Z"/><path transform="rotate(216)" d="M0 1Q-10 -7 -4 -11L0 -9L4 -11Q10 -7 0 1Z"/><path transform="rotate(288)" d="M0 1Q-10 -7 -4 -11L0 -9L4 -11Q10 -7 0 1Z"/><circle r="3.5" fill="#ffce52"/></g></g><g transform="translate(85 18) scale(0.76)" stroke-linecap="round" stroke-linejoin="round"><g fill="#fff8ef" stroke="#952f65" stroke-width="1.5"><path transform="rotate(0)" d="M0 1Q-10 -7 -4 -11L0 -9L4 -11Q10 -7 0 1Z"/><path transform="rotate(72)" d="M0 1Q-10 -7 -4 -11L0 -9L4 -11Q10 -7 0 1Z"/><path transform="rotate(144)" d="M0 1Q-10 -7 -4 -11L0 -9L4 -11Q10 -7 0 1Z"/><path transform="rotate(216)" d="M0 1Q-10 -7 -4 -11L0 -9L4 -11Q10 -7 0 1Z"/><path transform="rotate(288)" d="M0 1Q-10 -7 -4 -11L0 -9L4 -11Q10 -7 0 1Z"/><circle r="3.5" fill="#ffce52"/></g></g>',
    neck: '<path d="M34 78Q60 95 84 78L78 90L60 95L41 91Z" fill="#ef568c"/><rect x="51" y="83" width="23" height="15" rx="3" fill="#fff1da"/><path d="M52 85l10 6 11-6" fill="none"/>',
  },
  // 小角龙
  {
    body: '#9fdf90',
    arm: '#49ad92',
    head: '<path d="M13 37Q-1 25 13 16Q6 5 30 4Q33 -11 50 0Q60 -14 72 -1Q88 -10 92 7Q113 3 107 21Q120 35 100 39L91 49Q83 28 64 29Q34 26 23 44Z" fill="#239a82"/><path d="M18 30Q27 7 58 6Q88 4 102 32Q68 21 18 36Z" fill="#9fde78"/><path d="M26 22Q12 14 14 1Q25 11 38 14ZM80 14Q96 10 99 0Q102 14 91 23ZM52 19L58 5L66 19Z" fill="#fff0b7"/><path d="M25 34L31 42L37 31M85 31L91 41L95 33" fill="#fff"/>',
    neck: '<path d="M31 76Q56 89 88 76L59 99Z" fill="#ffc742"/><path d="M41 83L49 83M57 89l6-1" stroke="#945a2a" stroke-width="3"/>',
  },
  // 甜点师
  {
    body: '#ffcf89',
    arm: '#ef9d64',
    head: '<path d="M32 23C12 25 9 1 29 0Q42 -13 59 -3Q81 -12 91 3C110 8 105 27 88 27Z" fill="#fffdf2"/><path d="M39 9l1 9m40-9-3 9" stroke="#e4c7ad"/><path d="M29 18Q61 12 91 19L89 31Q60 25 30 31Z" fill="#fc7a85"/><g transform="translate(60 14) scale(1)" stroke-linecap="round" stroke-linejoin="round"><path d="M-10 -6Q-2 -11 10 -6Q15 -1 3 11Q-1 16 -8 6Q-14 -2 -10 -6Z" fill="#ff5d68"/><path d="M-2 -6L-10 -11L-3 -10L0 -14L3 -10L10 -11L5 -6Z" fill="#6bbe68"/><path d="M-6 -1h.1M0 4h.1M6 -2h.1" stroke="#ffe39a" stroke-width="2.3"/></g>',
    neck: '<path d="M33 77L44 95L76 95L87 78L73 81L71 86H47L45 81Z" fill="#fff9e8"/><path d="M49 82l-9-3-2 11 13-3m4-5 13-5-1 13-12-3Z" fill="#f55b70"/><circle cx="52" cy="85" r="4" fill="#ffd15e"/>',
  },
  // 宇航员
  {
    coversFace: true,
    body: '#8ce4da',
    arm: '#4bb7bc',
    head: '<path d="M96 24L105 2" fill="none" stroke-width="3"/><circle cx="106" cy="0" r="5" fill="#ff806b"/><ellipse cx="59.5" cy="44" rx="51" ry="47" fill="#bde6ff" fill-opacity=".13" stroke="#fffde9" stroke-width="6"/><ellipse cx="59.5" cy="44" rx="54" ry="50" fill="none"/><path d="M17 47A42 39 0 0 1 103 47" fill="none" stroke-width="3"/><path d="M23 29Q30 9 57 7M72 9l7 3" stroke="#fff" stroke-width="5.5" fill="none"/><g fill="#c6d0ed"><rect x="1" y="37" rx="5" width="14" height="25"/><rect x="104" y="37" rx="5" width="14" height="25"/></g>',
    neck: '<g fill="#c6d0ed"><path d="M30 77Q60 91 90 77L90 86Q61 102 31 86Z"/></g><rect x="45" y="83" width="30" height="12" rx="3" fill="#fff"/><path d="M51 89h6" stroke="#f26f45" stroke-width="4"/><path d="M65 89h4" stroke="#378be5" stroke-width="4"/>',
  },
  // 听歌客
  {
    body: '#7dd1c8',
    arm: '#43949a',
    head: '<path d="M14 46C11 -18 109 -18 106 46" fill="none" stroke="#25263c" stroke-width="12"/><path d="M14 46C11 -18 109 -18 106 46" fill="none" stroke="#487688" stroke-width="6"/><path d="M34 8Q60 -7 84 8" fill="none" stroke="#ffd188" stroke-width="5"/><g transform=""><rect x="6" y="32" width="20" height="33" rx="9" fill="#386377"/><rect x="15" y="30" width="12" height="36" rx="5" fill="#203447"/><path d="M10 40v12" stroke="#ffd786" stroke-width="4"/></g><g transform="translate(120,0) scale(-1,1)"><rect x="6" y="32" width="20" height="33" rx="9" fill="#386377"/><rect x="15" y="30" width="12" height="36" rx="5" fill="#203447"/><path d="M10 40v12" stroke="#ffd786" stroke-width="4"/></g>',
    face: '<g fill="#e1f4fa" fill-opacity=".14"><circle cx="44" cy="51" r="13"/><circle cx="76" cy="51" r="13"/><path d="M57 50q3-4 6 0M32 49l-6-4M89 49l5-5" fill="none"/></g>',
    neck: '<path d="M37 81L25 94L46 90L60 104L79 88L97 93L86 80Q60 89 37 81Z" fill="#284f61"/><path d="M48 86l12 9 12-9" stroke="#ffe0a1" fill="none"/>',
  },
  // 蝶语师
  {
    body: '#ecd2ed',
    arm: '#b592dd',
    head: '<path d="M20 41Q48 -7 104 35Q62 -4 20 41Z" fill="#ffd687"/><g transform="translate(22 30) rotate(-42)"><path d="M0 0Q-9 -4 -6 -14Q3 -8 0 0Z" fill="#9adbc0" stroke-width="1.8"/></g><g transform="translate(29 24.94) rotate(-28)"><path d="M0 0Q-9 -4 -6 -14Q3 -8 0 0Z" fill="#fff0ad" stroke-width="1.8"/></g><g transform="translate(36 20.56) rotate(-14)"><path d="M0 0Q-9 -4 -6 -14Q3 -8 0 0Z" fill="#9adbc0" stroke-width="1.8"/></g><g transform="translate(43 17.46) rotate(0)"><path d="M0 0Q-9 -4 -6 -14Q3 -8 0 0Z" fill="#fff0ad" stroke-width="1.8"/></g><g transform="translate(50 16.06) rotate(14)"><path d="M0 0Q-9 -4 -6 -14Q3 -8 0 0Z" fill="#9adbc0" stroke-width="1.8"/></g><g transform="translate(57 16.54) rotate(28)"><path d="M0 0Q-9 -4 -6 -14Q3 -8 0 0Z" fill="#fff0ad" stroke-width="1.8"/></g><g transform="translate(64 18.85) rotate(42)"><path d="M0 0Q-9 -4 -6 -14Q3 -8 0 0Z" fill="#9adbc0" stroke-width="1.8"/></g><g transform="translate(71 22.66) rotate(56)"><path d="M0 0Q-9 -4 -6 -14Q3 -8 0 0Z" fill="#fff0ad" stroke-width="1.8"/></g><g transform="translate(78 27.47) rotate(70)"><path d="M0 0Q-9 -4 -6 -14Q3 -8 0 0Z" fill="#9adbc0" stroke-width="1.8"/></g><g transform="translate(87 16) scale(0.97)" stroke-linecap="round" stroke-linejoin="round"><g fill="#bd8be8" stroke="#302c54" stroke-width="2.6"><path d="M0 0C-40 -33 -35 2 -17 3Q-32 22 -11 18Q-3 17 0 4Q17 31 23 11Q24 6 17 3C40 -3 35 -32 0 0Z"/><path fill="#ebd9ff" d="M-7 0L-19 -6L-12 2ZM7 0L19 -6L12 2Z" stroke="none"/><path d="M0 -1v8M-4 -9l4 7L5 -9" fill="none"/></g></g>',
    neck: '<path d="M38 77q22 20 44 0l-7 14-16 8-14-9Z" fill="#8c73bb"/><g transform="translate(59 89) scale(0.95)" stroke-linecap="round" stroke-linejoin="round"><path d="M0 -9L3 -3L9 -2L4 2L6 9L0 5L-6 9L-4 2L-9 -2L-3 -3Z" fill="#ffcd45"/></g>',
    face: '<path d="M17 45v13l-4 7 5 5 4-6-5-6M102 45v13l-4 7 4 5 5-6-5-6" fill="#ffdc72"/>',
  },
  // 领航员
  {
    coversFace: true,
    body: '#ffaf52',
    arm: '#f47044',
    head: '<path d="M13 50C8 -17 113 -17 107 50L99 66L91 43Q59 28 29 43L21 66Z" fill="#f66f29"/><path d="M45 32L50 3L71 3L76 32Z" fill="#fff5dd"/><path d="M53 31L57 3H65L68 32" fill="#308fb9" stroke="none"/><path d="M18 43Q58 24 102 43L101 29Q58 12 17 29Z" fill="#2e475e"/><path d="M31 28l7-2M45 25l8-1" stroke="white" stroke-width="3"/><circle cx="16" cy="49" r="7" fill="#ffdf70"/><circle cx="104" cy="49" r="7" fill="#ffdf70"/>',
    neck: '<path d="M36 77q18 16 48 0l12 21-35-8-22 8Z" fill="#319fcd"/><path d="M60 85l27 5" stroke="white"/>',
  },
  // 机械师
  {
    coversFace: true,
    body: '#94d3f2',
    arm: '#42729b',
    head: '<path d="M14 43L3 10L26 26Q53 -3 95 25L116 9L105 51L95 59L87 38L60 32L34 38L25 63L12 56Z" fill="#3d5a79"/><path d="M17 16L36 23L50 3H71L84 23L105 17L95 41L73 31L59 43L46 31L24 42Z" fill="#d4edfc"/><path d="M46 12H75L60 34Z" fill="#54e1d8"/><path d="M7 38h17v27H10ZM96 38h17l-4 27H96Z" fill="#4784a8"/><path d="M13 44l3 13m88-13-2 13" stroke="#7dfff6" stroke-width="4"/>',
    neck: '<path d="M32 77L42 95H74L89 78L73 81L59 87L50 80Z" fill="#4673a2"/><path d="M47 83H72L60 101Z" fill="#68eee4"/>',
  },
] as const satisfies readonly IslandCostume[];

// 独立货架按头饰轮廓取景，罩住整个头部的款式也保留完整画面。
const headViews = [
  '14 -5 88 44',
  '13 -12 90 52',
  '23 -11 76 49',
  '12 -14 96 56',
  '3 -13 98 79',
  '1 -12 121 65',
  '8 -14 103 50',
  '-4 -10 128 109',
  '1 -10 118 82',
  '4 -18 120 67',
  '5 -7 110 77',
  '-1 -1 121 71',
] as const;

/** 从套装原画提取公开上架的装饰，默认套装和拆出的单件不分别维护图案。 */
export const costumeAccessoryArt = new Map<string, { svg: string; viewBox: string }>(
  costumeItems.flatMap((item) => {
    if (item.slot === 'color') return [];
    const costume: IslandCostume = islandCostumes[item.themeIndex];
    const svg = costume[item.slot];
    if (!svg) return [];
    const viewBox =
      item.slot === 'head'
        ? headViews[item.themeIndex]
        : item.slot === 'neck'
          ? '18 63 86 46'
          : item.themeIndex === 8
            ? '22 33 76 36'
            : '9 42 103 31';
    return [[item.id, { svg, viewBox }] as const];
  }),
);
