// 海岛插图均使用内置矢量，从小图标到整幅地图复用同一组地标。by AI.Coding
import { islandPalette } from './island-palette';
import { treasures } from './island-stickers';

export const ink = '#28273b';
export function svg(body: string, box: string) {
  return `<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" viewBox="${box}">${body}</svg>`;
}
export function group(x: number, y: number, k: number, body: string) {
  return `<g transform="translate(${x} ${y}) scale(${k})" stroke-linecap="round" stroke-linejoin="round">${body}</g>`;
}
const strokeArt = (body: string) =>
  `<g stroke="${ink}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round">${body}</g>`;
const flower =
  '<g fill="#fff8ef" stroke="#952f65" stroke-width="1.5">' +
  [0, 72, 144, 216, 288]
    .map(
      (a) => '<path transform="rotate(' + a + ')" d="M0 1Q-10 -7 -4 -11L0 -9L4 -11Q10 -7 0 1Z"/>',
    )
    .join('') +
  '<circle r="3.5" fill="#ffce52"/></g>';
const fruit =
  '<path d="M-10 -6Q-2 -11 10 -6Q15 -1 3 11Q-1 16 -8 6Q-14 -2 -10 -6Z" fill="#ff5d68"/><path d="M-2 -6L-10 -11L-3 -10L0 -14L3 -10L10 -11L5 -6Z" fill="#6bbe68"/><path d="M-6 -1h.1M0 4h.1M6 -2h.1" stroke="#ffe39a" stroke-width="2.3"/>';
const tower =
  '<g stroke="' +
  ink +
  '" stroke-width="3" fill="#fff9e7"><path d="M-23 0L-15 -71H15L23 0Z"/><path fill="#f16b53" d="M-20 -22L-18 -40H18L20 -22Z"/><rect x="-23" y="-77" width="46" height="9" rx="3" fill="#3f7199"/><rect x="-13" y="-97" width="26" height="20" fill="#ffe16e"/><path d="M-20 -98L0 -113L20 -98Z" fill="#f16b53"/><path d="M-6 0v-10a6 6 0 0 1 12 0V0Z" fill="#416793"/><path d="M0 -60v9M0 -113v-7"/></g>';
const pine =
  '<g stroke="' +
  ink +
  '" stroke-width="3"><path d="M0 -23V0" stroke-width="7"/><path d="M-24 -13L-10 -39H-20L0 -84L21 -39H10L25 -13Z" fill="#49918a"/><path d="M-15 -50L0 -84L16 -50L6 -48L0 -54L-7 -47Z" fill="#fff"/></g>';
const tree =
  '<g stroke="' +
  ink +
  '" stroke-width="3"><path d="M0 -21V0" stroke-width="8"/><path fill="#60b563" d="M-26 -22Q-43 -32 -28 -52Q-26 -81 -6 -76Q12 -93 24 -68Q41 -65 34 -44Q44 -24 20 -18Z"/><g fill="#ffad37"><circle cx="-13" cy="-49" r="8"/><circle cx="14" cy="-60" r="7"/><circle cx="12" cy="-31" r="8"/></g></g>';
const dome =
  '<g stroke="' +
  ink +
  '" stroke-width="3"><path d="M-34 0V-36H34V0" fill="#ffdfac"/><path d="M-40 -37A40 40 0 0 1 40 -37Z" fill="#9983cb"/><path d="M-15 -37Q-14 -72 1 -77M12 -37Q14 -72 1 -77" fill="none"/><rect x="-44" y="-40" width="88" height="10" rx="5" fill="#7067a6"/><path d="M-7 0v-14a7 7 0 0 1 14 0V0Z" fill="#585187"/><path d="M0 -56L39 -97L54 -79L11 -47Z" fill="#fde278"/><path d="M40 -97l14 18" stroke-width="9"/></g>';
export const palm =
  '<g stroke="' +
  ink +
  '" stroke-width="3"><path d="M-4 0Q0 -33 -16 -57L-10 -61Q8 -44 6 0Z" fill="#d69662"/><path d="M-12 -54Q-38 -35 -49 -46Q-43 -58 -25 -60Q-48 -61 -50 -74Q-26 -82 -14 -65Q-6 -90 16 -82Q11 -69 -3 -63Q19 -70 25 -49Q8 -48 -8 -55Q4 -43 -4 -33Q-14 -36 -12 -54Z" fill="#51b98a"/></g>';
const blossom = strokeArt(
  '<path d="M-5 0L-3 -29L-19 -46L-13 -49L0 -40L15 -51L19 -45L6 -29L6 0Z" fill="#ae6457"/><path d="M-36 -49C-53 -48 -53 -75 -34 -74C-45 -91 -19 -102 -11 -91C2 -111 23 -97 22 -85C45 -91 53 -70 41 -59C60 -42 37 -31 20 -40Q0 -25 -12 -40Q-32 -29 -36 -49Z" fill="#ff8fb2"/><path d="M-37 -57Q-31 -86 -12 -76Q-2 -99 18 -81Q34 -81 33 -67Q28 -52 9 -60Q-2 -46 -17 -58Q-27 -51 -37 -57Z" fill="#ffd5d8" stroke="none"/>' +
    group(-25, -67, 0.9, flower) +
    group(10, -82, 0.8, flower) +
    group(25, -52, 0.67, flower),
);
const bridge = strokeArt(
  '<path d="M-78 -3Q0 -67 78 -3L78 10Q0 -48 -78 10Z" fill="#b9444e"/><path d="M-74 -3V-29M-38 -23V-46M0 -32V-53M38 -23V-46M74 -3V-29" stroke-width="5"/><path d="M-80 -21Q0 -78 80 -21" fill="none" stroke-width="8"/><path d="M-80 -21Q0 -78 80 -21" fill="none" stroke-width="3" stroke="#ff7961"/><path d="M-57 6Q0 -16 57 6Q-2 18 -57 6Z" fill="#7bcaca" stroke="none"/>',
);
const baby = strokeArt(
  '<path d="M-40 -16Q-16 -5 -7 -30Q-2 -46 -9 -67C-37 -73 -26 -109 4 -104Q33 -106 35 -83Q38 -67 12 -65Q20 -48 17 -22Q42 -18 50 -33C52 -6 24 2 6 -6L3 0H-10L-13 -9Q-31 -2 -40 -16Z" fill="#51bc80"/><path d="M-9 -67L-20 -58L-8 -55L-18 -46L-6 -43L-14 -34L-6 -30" fill="#ffc450"/><circle cx="2" cy="-87" r="3"/><circle cx="27" cy="-82" r="1.5"/><path d="M12 -76q5 4 12 0" fill="none"/><path d="M-1 -59l5 5m-4 10 5 3m1 12 5 3" stroke="#237765" fill="none" stroke-width="5"/>',
);
const cycad = strokeArt(
  '<path fill="#ba6a47" d="M-7 0L-4 -39H4L7 0Z"/><path d="M0 -40Q-28 -65 -42 -36Q-20 -42 -7 -32Q-36 -35 -33 -10Q-12 -31 1 -26Q28 -31 30 -16Q41 -39 10 -36Q27 -52 41 -45Q25 -68 3 -42Q11 -70 -10 -71Q-15 -52 0 -40Z" fill="#36936a"/>',
);
const candy = strokeArt(
  '<path d="M-22 -64L-5 0H7L21 -64Z" fill="#ffce76"/><path d="M-18 -53l27 26m-23-10 20 20M18 -53L-9 -27m23-10-21 22" stroke-width="2" stroke="#bf743c"/><path d="M-24 -60C-37 -62 -29 -76 -19 -76C-32 -89 -15 -97 -7 -96Q-13 -108 3 -118Q2 -108 17 -101Q27 -96 21 -82Q38 -75 25 -61Q17 -54 9 -62Q0 -50 -9 -62Q-16 -56 -24 -60Z" fill="#fff1d7"/><path d="M-21 -77q31 2 43 -10M-10 -96q16 2 22 -3" stroke="#e68e83" fill="none"/>' +
    group(17, -91, 0.86, fruit),
);
const cupcake = strokeArt(
  '<path d="M-41 -38L-29 0H28L42 -38Z" fill="#b394f1"/><path d="M-23 -36l6 30M0 -36V-6M23 -36L17 -6" stroke="#fbe3f6" stroke-width="6"/><path d="M-43 -39Q-52 -59 -33 -66Q-32 -83 -12 -81Q3 -104 21 -80Q42 -81 40 -63Q55 -54 43 -39Q32 -25 21 -38Q11 -22 1 -37Q-14 -21 -22 -38Q-34 -26 -43 -39Z" fill="#fffdf0"/><path d="M-27 -61l7 6M12 -67l7 -4" stroke="#6ac8db" stroke-width="5"/><path d="M-5 -60l6 -4M31 -57l-4 5" stroke="#ff8798" stroke-width="5"/>' +
    group(0, -88, 1.22, fruit),
);
const rocket = strokeArt(
  '<path fill="#ffd462" d="M-13 -31L0 1L15 -31Z"/><path fill="#f97763" d="M-12 -70Q-44 -59 -41 -18L-14 -38H16L42 -18Q42 -55 12 -70Z"/><path fill="#f4f6ff" d="M-17 -26Q-35 -85 0 -119Q35 -87 17 -26Z"/><path d="M-17 -94Q-10 -110 0 -119Q10 -110 17 -94Z" fill="#ff7961"/><circle cy="-68" r="14" fill="#4872ad"/><circle cy="-68" r="9" fill="#95eaf7"/><path d="M-3 -71l4 -3" stroke="#fff"/><rect x="-20" y="-36" width="40" height="11" rx="3" fill="#7b89b9"/>',
);
const satellite = strokeArt(
  '<path stroke-width="5" d="M-17 0H14M0 0V-40"/><path d="M-31 -65L31 -35Q-23 -7 -31 -65Z" fill="#fdf5d8"/><path d="M-1 -49l9 -18" stroke-width="4"/><circle cx="11" cy="-71" r="6" fill="#ff967c"/>',
);
const balloon = strokeArt(
  '<path d="M-12 -16L-9 -4H9L12 -16Z" fill="#cb885e"/><path d="M-10 -16L-16 -34M10 -16L16 -34"/><path d="M-13 -27C-63 -81 -18 -102 0 -102C36 -102 53 -69 13 -27Z" fill="#ff9292"/><path d="M-4 -27Q-29 -82 0 -102Q27 -82 4 -27Z" fill="#fff1af"/>',
);
const butterfly =
  '<g fill="#bd8be8" stroke="#302c54" stroke-width="2.6"><path d="M0 0C-40 -33 -35 2 -17 3Q-32 22 -11 18Q-3 17 0 4Q17 31 23 11Q24 6 17 3C40 -3 35 -32 0 0Z"/><path fill="#ebd9ff" d="M-7 0L-19 -6L-12 2ZM7 0L19 -6L12 2Z" stroke="none"/><path d="M0 -1v8M-4 -9l4 7L5 -9" fill="none"/></g>';
const bookshop = strokeArt(
  '<path d="M-52 0V-68L0-104L52-68V0Z" fill="#3a6671"/><path d="M-61 -64L0-111L61-64L52-57L0-95L-52-57Z" fill="#cf795f"/><path d="M-41 -45H-6V-11H-41ZM7-43H35V0H7Z" fill="#ffce73"/><path d="M-23-45V-11M-41-28H-6M7-17H35" stroke="#915640"/><path d="M-53-50L-48-63H48L54-50Z" fill="#f5e5be"/><path d="M-43-60v9m19-9v9m19-9v9m19-9v9m19-9v9" stroke="#e89370" stroke-width="8"/><path d="M0-67Q-7-72-15-70V-85Q-6-87 0-82Q8-87 15-85V-70Q7-72 0-67Z" fill="#fff0cf"/><path d="M0 -81v11"/><path d="M38 -87v-16H46V-80" fill="#bb6353"/>',
);
const wisteria = strokeArt(
  '<path d="M-35 0V-58A35 35 0 1 1 35 -58V0H20V-58A20 20 0 1 0 -20 -58V0Z" fill="#fff5dd"/><path d="M-45-6h33v9h-33ZM13-6h33v9H13Z" fill="#e5d9ff"/><path d="M-39-22C-63-86 3-129 45-62" stroke="#548677" stroke-width="6" fill="none"/>' +
    (
      [
        [-42, -48],
        [-35, -74],
        [-20, -87],
        [4, -95],
        [24, -85],
        [38, -60],
        [29, -32],
        [-26, -23],
      ] as const
    )
      .map(([x, y]) => group(x, y, 0.88, flower))
      .join('') +
    group(-2, -43, 0.65, butterfly),
);
const flag = strokeArt(
  '<path d="M-17 0L-32-111" stroke-width="6"/><path d="M-30-103C-4-124 12-82 49-104L55-55C21-32 4-74-24-55Z" fill="#fff"/>' +
    Array.from({ length: 15 }, (_, j) => {
      if (j % 2) return '';
      const x = j % 5;
      const y = Math.floor(j / 5);
      const start = [-3, -3, 3, 8, 4][x]!;
      const slope = [0, 6, 5, -3, -5][x]!;
      return `<path d="M${-29 + x * 16 + y * 2} ${-103 + y * 16 + start}l16 ${slope} 2 16 -16 ${-slope}Z" fill="#2b354a" stroke="none"/>`;
    }).join('') +
    '<circle cx="-32" cy="-111" r="6" fill="#ff6f33"/>',
);
const racerCar = strokeArt(
  '<path d="M-65-19L-60-38H-30L-9-58H25L43-39L64-33L71-13H-68Z" fill="#ff783a"/><path d="M-18-39L-4-53H20L33-39Z" fill="#afe9ee"/><path d="M6 -52v12M-59 -38l-5-13h-9"/><path d="M-66-48h-17v-8h26v8Z" fill="#5d7492"/><path d="M-24-24h47" stroke="white" stroke-width="9"/><path d="M-6 -30L7-30L-1-18" stroke-width="4" fill="none"/>' +
    [-42, 43]
      .map(
        (x) =>
          `<circle cx="${x}" cy="-16" r="15" fill="#353953"/><circle cx="${x}" cy="-16" r="7" fill="#ecece3"/>`,
      )
      .join('') +
    '<path d="M58 -29l8 3" stroke="#fff06a" stroke-width="5"/>',
);
const factory = strokeArt(
  '<path d="M-47-10v-59h90v60Z" fill="#37607c"/><path d="M-52-67l17-18h59l24 18Z" fill="#83b6da"/><path d="M-24-85v-15h30v15M-16-100v-14M1-100v-9" fill="#7d9db7"/><circle cx="-16" cy="-114" r="5" fill="#ff7764"/><path d="M-56-5V-45l16-15v51M38-5V-60L54-45V-5Z" fill="#6996af"/><path d="M-26 -2V-38L-17 -49H17L27 -38V-2Z" fill="#213b5d"/><path d="M-57 -9H59V0H-57Z" fill="#a6c1e1"/><path d="M-21-35h42M-21-26h42M-21-17h42" stroke="#63e6e5" stroke-width="4"/><path d="M-45 -48V-19M44-48V-19" stroke="#ffaf54" stroke-width="6"/>',
);

export const landmarks = [
  tower,
  pine,
  tree,
  dome,
  blossom,
  baby,
  candy,
  rocket,
  bookshop,
  wisteria,
  racerCar,
  factory,
] as const;
const sceneryProps = [
  group(114, 160, 0.8, palm) + group(590, 144, 1, tower) + group(650, 154, 0.52, palm),
  group(100, 164, 0.9, pine) +
    group(146, 150, 0.63, pine) +
    group(530, 140, 0.56, pine) +
    group(603, 142, 1.18, pine) +
    group(650, 160, 0.87, pine),
  group(106, 158, 0.94, tree) +
    group(147, 148, 0.66, tree) +
    group(559, 133, 0.84, tree) +
    group(602, 150, 1.25, tree) +
    group(665, 172, 0.63, tree),
  group(99, 146, 0.72, pine) + group(602, 145, 1.03, dome) + group(658, 157, 0.59, pine),
  group(109, 159, 0.92, blossom) +
    group(153, 144, 0.54, blossom) +
    group(465, 127, 0.69, bridge) +
    group(594, 143, 1.14, blossom) +
    group(663, 159, 0.69, blossom),
  group(107, 155, 0.97, cycad) +
    group(604, 143, 1.12, baby) +
    group(672, 155, 0.66, cycad) +
    group(483, 141, 0.65, cycad),
  group(105, 155, 0.85, candy) + group(603, 144, 1.1, cupcake) + group(667, 161, 0.59, candy),
  group(110, 154, 0.83, satellite) +
    group(595, 137, 1.04, rocket) +
    group(668, 160, 0.55, satellite),
  group(102, 143, 0.82, pine) + group(586, 145, 1.12, bookshop) + group(672, 160, 0.69, pine),
  group(106, 160, 0.82, blossom) +
    group(594, 139, 1.05, wisteria) +
    group(644, 157, 0.53, blossom) +
    group(490, 82, 0.75, butterfly),
  group(119, 153, 0.8, flag) + group(600, 133, 1.25, racerCar) + group(682, 151, 0.57, flag),
  group(115, 154, 0.87, satellite) +
    group(597, 138, 1.11, factory) +
    group(674, 154, 0.61, satellite),
] as const;

// 地平线上方的天空与远景。
const cloud =
  '<path d="M0 0Q-5 -18 18 -17Q27 -41 48 -24Q61 -26 64 -12Q82 -10 82 0Z" fill="#fff" opacity=".83"/>';
const lights = Array.from({ length: 42 }, (_, k) =>
  group(
    (k * 173) % 939,
    12 + ((k * 13) % 84),
    0.27 + (k % 3) * 0.11,
    '<path fill="#fff2b9" d="M0 -10L2 -2L11 0L2 2L0 10L-2 2L-11 0L-2 -2Z"/>',
  ),
).join('');
function themedSky(i: number) {
  const petals = Array.from({ length: 23 }, (_, k) =>
    group(
      (k * 167 + 53) % 941,
      11 + ((k * 43) % 112),
      0.56 + (k % 3) * 0.19,
      '<path transform="rotate(' + k * 79 + ')" d="M-7 1Q0 -10 7 -4Q4 6 -7 1" fill="#ec6691"/>',
    ),
  ).join('');
  const bkg =
    '<path d="M0 106Q139 41 234 103Q411 36 505 101Q682 48 717 96Q857 26 960 94V114Q759 98 627 111Q557 104 414 110Q175 96 0 113Z"';
  if (i === 4)
    return (
      '<circle cx="733" cy="54" r="36" fill="#ff967a"/>' +
      group(199, 63, 1, cloud) +
      group(786, 79, 0.82, cloud) +
      '<path d="M233 109L364 13L489 105" fill="#9c98cd"/><path d="M318 47L364 13L413 50L390 42L375 55L357 42L335 53Z" fill="#fff9fd"/>' +
      bkg +
      ' fill="#ea96ad"/>' +
      group(462, 51, 0.66, cloud) +
      petals
    );
  if (i === 5)
    return (
      '<circle cx="749" cy="47" r="34" fill="#fff6bc"/>' +
      group(818, 67, 0.82, cloud) +
      group(505, 41, 0.77, cloud) +
      group(196, 61, 1.1, cloud) +
      '<path fill="#c28267" d="M246 113L350 41H402L510 113Z"/><path d="M325 58L350 41H402L442 68L407 60L415 78L385 60L375 89L362 59L338 71L346 54Z" fill="#f65d42"/><path d="M355 33Q322 0 301 22M371 29Q387 1 405 12M394 32Q423 16 442 30" fill="none" stroke="#f66a35" stroke-width="6" stroke-linecap="round"/>' +
      bkg +
      ' fill="#6eaa73"/>' +
      strokeArt('<path d="M645 41l22-7 21-21-9 25 31 4-23 3-24 13 8-13Z" fill="#99615e"/>')
    );
  if (i === 6)
    return (
      '<g fill="none" stroke-width="15"><path d="M265 114a94 94 0 0 1 188 0" stroke="#ff8897"/><path d="M279 114a80 80 0 0 1 160 0" stroke="#ffbf62"/><path d="M293 114a66 66 0 0 1 132 0" stroke="#ffea9d"/><path d="M307 114a52 52 0 0 1 104 0" stroke="#63ceb6"/></g>' +
      group(195, 93, 1.4, cloud) +
      group(394, 89, 1.15, cloud) +
      group(766, 63, 1.5, cloud) +
      group(707, 94, 0.81, balloon) +
      group(478, 57, 0.52, balloon) +
      bkg +
      ' fill="#fff4f0"/>'
    );
  if (i === 7)
    return (
      lights +
      '<g transform="translate(334 57) rotate(-19)"><ellipse rx="70" ry="13" fill="none" stroke="#eab8fc" stroke-width="8"/><circle r="42" fill="#ffbb68"/><path d="M-37 -16Q3 -7 37 -16M-34 20Q0 32 34 20" stroke="#e57570" stroke-width="8" fill="none"/><path d="M-70 0A70 13 0 0 0 70 0" fill="none" stroke="#eab8fc" stroke-width="8"/></g><circle cx="747" cy="37" r="19" fill="#82e4d8"/><circle cx="753" cy="30" r="5" fill="#56adaf"/><path d="M485 25L424 61M880 32L812 75" stroke="#ffeac9" stroke-width="3.5" stroke-linecap="round"/>'
    );
  return '';
}
function duskSky(i: number, sunsetId: string) {
  const ridge = (c: string) =>
    `<path d="M0 105Q92 40 203 92Q279 40 361 83Q527 38 677 93Q852 47 960 85V104H0" fill="${c}"/>`;
  if (i === 8)
    return (
      `<defs><linearGradient id="${sunsetId}" x2="0" y2="1"><stop stop-color="#434578"/><stop offset="1" stop-color="#f5a782"/></linearGradient></defs><path d="M0 0H960V104H0Z" fill="url(#${sunsetId})"/>` +
      lights +
      '<circle cx="407" cy="71" r="42" fill="#fff3b7"/>' +
      ridge('#595276') +
      group(652, 61, 0.72, cloud) +
      Array.from(
        { length: 17 },
        (_, j) => `<path d="M${j * 58} 106v-${12 + ((j * 13) % 35)}h60V106" fill="#334b67"/>`,
      ).join('') +
      group(
        746,
        56,
        1,
        strokeArt(
          '<path d="M-14 0V-27L15-34V-7" stroke="#28273b" fill="none" stroke-width="5"/><ellipse cx="-18" rx="8" ry="6" fill="#ffcf64"/><ellipse cx="11" cy="-6" rx="8" ry="6" fill="#ffcf64"/>',
        ),
      )
    );
  if (i === 9)
    return (
      lights +
      '<circle cx="388" cy="57" r="53" fill="#ffe6cb" opacity=".27"/><circle cx="388" cy="57" r="42" fill="#fff5d8"/>' +
      ridge('#7866a3') +
      group(248, 84, 0.82, cloud) +
      group(663, 70, 0.94, cloud) +
      group(742, 39, 0.78, butterfly)
    );
  if (i === 10)
    return (
      '<circle cx="708" cy="47" r="36" fill="#fff5bd"/>' +
      group(207, 81, 0.91, cloud) +
      group(773, 60, 1.33, cloud) +
      ridge('#5cb2b3') +
      strokeArt(
        '<path d="M284 111V55L306 37H446L466 55V106H441V62H308V111Z" fill="#f7883c"/><path d="M314 49h125" stroke="#ffebb1" stroke-width="7"/><path d="M294 71v18M454 71v18" stroke="#fff" stroke-width="6"/>',
      ) +
      [-1, 0, 1]
        .map(
          (j) =>
            `<circle cx="${375 + j * 23}" cy="50" r="9" stroke="#28273b" stroke-width="3" fill="${['#fc6861', '#ffd552', '#59db99'][j + 1]}"/>`,
        )
        .join('')
    );
  return (
    lights +
    `<path d="M0 73Q283 137 475 25T960 60" fill="none" stroke="#43b3cf" stroke-width="2" opacity=".55"/><circle cx="707" cy="56" r="37" fill="#67ded9"/><ellipse cx="707" cy="56" rx="59" ry="9" transform="rotate(-23,707,56)" stroke="#ffd476" fill="none" stroke-width="5"/>` +
    Array.from(
      { length: 24 },
      (_, j) =>
        `<g transform="translate(${j * 41} 107)"><path d="M0 0v-${20 + ((j * 13) % 58)}h34V0" fill="#426883"/><path d="M11 -8v-${4 + ((j * 13) % 58)}" stroke="#53beda" stroke-width="4" stroke-dasharray="5 4"/></g>`,
    ).join('')
  );
}

export const spots = [
  [82, 193],
  [137, 158],
  [193, 193],
  [248, 222],
  [298, 170],
  [354, 136],
  [410, 167],
  [457, 219],
  [512, 187],
  [564, 148],
  [622, 179],
  [683, 207],
] as const;
export const chest = svg(
  strokeArt(
    '<path d="M-24 -3V-12Q-24 -22 -13 -22H13Q24 -22 24 -12V-3Z" fill="#ef7940"/><path d="M-23 -2H23V16H-23Z" fill="#cc603b"/><path d="M-19-20h7v36h-7ZM12-20h7v36h-7Z" fill="#ffd552"/><path d="M-25 -7H25V1H-25Z" fill="#ffdb60"/><rect x="-6" y="-6" width="12" height="13" rx="3" fill="#fff48f"/><path d="M0 -1v4"/><path d="M18-28h11m-5-6v12" stroke="#fff6c9" stroke-width="4"/>',
  ),
  '-28 -37 60 58',
);
const land =
  'M33 215Q9 183 46 158C33 111 104 100 157 112Q213 126 277 95Q337 73 407 99C477 119 499 72 584 98Q632 109 678 127C751 122 784 180 742 218Q724 252 645 244C570 230 514 268 438 261Q372 255 315 259C228 278 187 251 116 255Q52 255 33 215Z';
const waves = Array.from({ length: 31 }, (_, k) =>
  group(
    (k * 167) % 960,
    119 + ((k * 41) % 174),
    0.6 + (k % 3) * 0.25,
    '<path d="M0 0q7 7 15 0q7 7 15 0" stroke="white" fill="none" opacity=".53" stroke-width="3" stroke-linecap="round"/>',
  ),
).join('');
const trail = `<polyline points="${spots.join(' ')}" fill="none" stroke="#fffce0" stroke-linecap="round" stroke-width="12" stroke-linejoin="round" opacity=".65"/><polyline points="${spots.join(' ')}" fill="none" stroke="${ink}" stroke-width="4.5" stroke-linecap="round" stroke-dasharray="3 9" opacity=".64"/>`;
const strip =
  '<path d="M65 289h663" stroke="white" stroke-opacity=".55" stroke-width="3" stroke-linecap="round" stroke-dasharray="2 10"/>' +
  group(739, 290, 0.9, strokeArt('<path d="M0 0V-29L21-21L0-12Z" fill="#ff7255"/>'));

/** 课程地图和试装间共用地平线，渐变标识由各自的组件提供。 */
export function skyline(i: number, sunsetId: string) {
  if (i >= 8) return duskSky(i, sunsetId);
  if (i >= 4) return themedSky(i);
  if (i === 1)
    return '<path d="M-10 74L112 7L243 65L438 1L587 48L726 14L850 51L990 2" stroke="#8cfad8" opacity=".6" stroke-width="19" fill="none"/><path d="M0 110L75 62L118 88L187 26L295 112L390 59L466 109L592 28L695 112L828 36L960 110Z" fill="#77a3c6"/><path d="M145 64L187 26L233 63L205 54L193 65L179 51ZM552 54L592 28L626 53L600 48L587 56L581 47Z" fill="#f1ffff"/>';
  if (i === 3) return lights + '<path d="M710 13a35 35 0 1 0 34 48Q690 71 710 13" fill="#ffe192"/>';
  return (
    group(219, 65, 0.85, cloud) +
    group(465, 43, 0.6, cloud) +
    '<circle cx="737" cy="49" r="33" fill="#ffd267" stroke="#fff4bb" stroke-width="6"/>' +
    group(696, 80, 0.68, cloud) +
    group(828, 61, 1.15, cloud) +
    '<path d="M324 36q9-2 14 7q4-10 14-8m18-12q6-1 10 5q4-6 9-5" fill="none" stroke="' +
    ink +
    '" stroke-width="3" stroke-linecap="round"/>'
  );
}

// 关卡和虚线共用 spots，通过同一个 960 × 308 的画布定位。
export function scenery(i: number, sunsetId: string) {
  const { sky, sea, foam, sand, grass } = islandPalette(i);
  const body = `
    <rect width="960" height="308" fill="${sky}"/>
    <path d="M0 105Q110 98 225 105T480 105T705 104T960 102V308H0Z" fill="${sea}"/>`;
  const island = `
    <path d="${land}" stroke="${foam}" stroke-width="25" fill="${foam}"/>
    <path d="${land}" transform="translate(0,6)" fill="${sand}" stroke="${ink}" stroke-width="4"/>
    <path d="${land}" fill="${sand}" stroke="${ink}" stroke-width="3.4"/>
    <path d="${land}" transform="translate(26 17) scale(.93 .88)" fill="${grass}"/>`;
  const raft = `
    <ellipse cx="850" cy="251" rx="91" ry="21" fill="${foam}"/>
    <ellipse cx="849" cy="243" rx="80" ry="19" fill="${sand}" stroke="${ink}" stroke-width="3"/>
    <ellipse cx="849" cy="236" rx="80" ry="18" fill="${grass}" stroke="${ink}" stroke-width="3"/>`;
  const sprouts = (
    [
      [176, 220],
      [273, 135],
      [356, 204],
      [508, 123],
      [535, 213],
      [650, 153],
    ] as const
  )
    .map(([x, y], j) =>
      group(
        x,
        y,
        0.85,
        j % 2
          ? '<path d="M-6 0l-3 -6M-1-2v-6M4 0l4 -5" stroke="' +
              ink +
              '" opacity=".35" fill="none" stroke-width="3"/>'
          : i === 9 || i === 4
            ? flower
            : '<circle r="4" fill="#ffb741" stroke="#fff" stroke-width="4"/>',
      ),
    )
    .join('');
  const plants = sceneryProps[i] ?? sceneryProps[0];
  return (
    body +
    skyline(i, sunsetId) +
    waves +
    island +
    '<g transform="translate(37 2) scale(.93 .80)">' +
    plants +
    '</g>' +
    sprouts +
    trail +
    strip +
    raft
  );
}
// 有些岛屿的进度标记使用本岛贴纸图案。坐标以贴纸的 80 × 80 画布为准。
const riders = [
  null,
  [2, 0.54],
  [1, 0.49],
  [1, 0.6],
  [1, 0.55],
  [0, 0.56],
  [0, 0.54],
  null,
  [1, 0.49],
  [1, 0.6],
  null,
  [1, 0.62],
] as const;

export function vessel(i: number) {
  const rider = riders[i];
  if (rider) {
    const [sticker, size] = rider;
    return group(-40 * size, -59 * size, size, treasures[i]![sticker]![1]);
  }
  if (i === 10) return group(0, 5, 0.63, racerCar);
  return i === 7
    ? group(
        0,
        -5,
        0.54,
        strokeArt(
          '<path fill="#b6dffc" d="M-45 0Q0 48 45 0Z"/><path fill="#9aece5" d="M-28 -4A28 28 0 0 1 28 -4Z"/><ellipse rx="56" ry="10" fill="#a3afdf"/><path d="M-34 0h6M-3 0h6M28 0h6" stroke="#fff497" stroke-width="6"/>',
        ),
      )
    : group(
        0,
        0,
        0.8,
        strokeArt(
          '<path d="M-30 -6h60l-13 15h-36Z" fill="#f9794c"/><path d="M-4 -9v-35l-23 32h23Z" fill="#fff"/><path d="M2 -37l18 23H2Z" fill="#ffdc55"/><path d="M-52 6h12M-63-2h9" stroke="#ffffff"/>',
        ),
      );
}
