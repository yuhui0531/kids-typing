// 试装卡片均返回完整的小图，不读取当前档案。by AI.Coding
import { mascotArms, mascotFaceSvg } from '../art';
import { ink, svg, group, landmarks } from './island-art';
import { islandCostumes, type IslandCostume } from './island-mascots';
import { islandPalette } from './island-palette';
export { islandPalette };

export function islandIcon(i: number) {
  const { sky, sea, sand, grass } = islandPalette(i);
  const bg = `
    <circle cx="0" cy="-50" r="66" fill="${sky}"/>
    <circle cx="36" cy="-77" r="16" fill="#fff5bd"/>
    <ellipse cx="0" cy="1" rx="79" ry="15" fill="${sea}"/>
    <ellipse cy="-6" rx="65" ry="16" fill="${sand}" stroke="${ink}" stroke-width="4"/>
    <ellipse cy="-10" rx="61" ry="11" fill="${grass}"/>`;
  return svg(
    bg + group(0, -10, i === 10 ? 0.91 : 1, landmarks[i] ?? landmarks[0]),
    '-87 -134 174 154',
  );
}

// 对应机械键盘的键顶、外壳和圆角，保留食指基准键的定位横杠。
const keycaps = [
  { top: '#fffbe5', side: '#70a5b3', radius: 9 }, // 风帆白
  { top: '#d6ffff', side: '#539aca', radius: 7 }, // 冰晶蓝
  { top: '#ffe7bd', side: '#a9683b', radius: 20 }, // 榉木圆键
  { top: '#30385c', side: '#575eaf', radius: 7 }, // 星轨靛
  { top: '#ffdfeb', side: '#d67fa2', radius: 12 }, // 樱花瓷
  { top: '#c0eca7', side: '#438464', radius: 21 }, // 恐龙蛋
  { top: '#fff2c9', side: '#f2afbb', radius: 14 }, // 奶油糖
  { top: '#dae3f5', side: '#6d7ba6', radius: 6 }, // 月球银
  { top: '#255761', side: '#b48b5f', radius: 8 }, // 深海墨
  { top: '#efe6ff', side: '#b2a1d3', radius: 11 }, // 月光紫
  { top: '#ffce81', side: '#ec6025', radius: 7 }, // 竞速橙
  { top: '#39516b', side: '#307288', radius: 5 }, // 炫光钛
] as const;

export function keyIcon(i: number) {
  const { top, side, radius } = keycaps[i] ?? keycaps[0];
  const letter = [3, 8, 11].includes(i) ? '#fff' : ink;
  return svg(
    `
    <g stroke="${ink}" stroke-width="2.6" stroke-linejoin="round">
      <rect x="7" y="10" width="54" height="51" rx="${radius + 2}" fill="${side}"/>
      <rect x="10" y="5" width="48" height="44" rx="${radius}" fill="${top}"/>
      <path d="M21 11h26" stroke="white" stroke-linecap="round" opacity=".45"/>
      <path d="M28 42h12" stroke="${letter}" stroke-linecap="round"/>
    </g>
    <text x="34" y="35" text-anchor="middle" font-family="system-ui" font-weight="900" font-size="26" fill="${letter}">F</text>`,
    '0 0 68 68',
  );
}

/** 小八套装卡片同时预览拆出的头饰、脸饰和领饰。 */
export function mascotIcon(i: number) {
  const {
    body,
    arm,
    head,
    neck,
    face = '',
  }: IslandCostume = islandCostumes[i] ?? islandCostumes[0];
  const tentacles = mascotArms
    .map(
      ({ path, suckers }) =>
        `<path d="${path}" stroke="${ink}" stroke-width="2.6" fill="${arm}"/>` +
        suckers
          .map(({ x, y, r }) => `<circle fill="white" opacity=".6" cx="${x}" cy="${y}" r="${r}"/>`)
          .join(''),
    )
    .join('');
  return svg(
    `<g style="--ink:${ink};--mascot-body:${body}">${tentacles}${mascotFaceSvg}<g stroke="${ink}" stroke-width="2.35" stroke-linejoin="round" stroke-linecap="round">${head}${face}${neck}</g></g>`,
    '-7 -16 134 132',
  );
}
