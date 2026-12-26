// 自绘 SVG（沿用原型）：小八、头像、星星。返回 SVG 内部片段。by AI.Coding

import type { Wear } from '../engine/combo';
import { costumeItems, type CostumeItem } from '../engine/costume-items';
import {
  featuredAppearance,
  memberAvatarIds,
  type MemberAvatarId,
} from '../engine/member-appearance';
import { islandCostumes } from './art/island-mascots';
import { avatarPortraits } from './art/avatar-portraits';

type Point = [number, number];
type ArmCurve = readonly [Point, Point, Point];

// 沿中心线两侧偏移出一条由粗到细的触手轮廓，尖端收成圆头。
function taperedPath(line: Point[], root = 6, tip = 1.4): string {
  const side = (sign: number) =>
    line.map(([x, y], i) => {
      const [ax, ay] = line[Math.max(i - 1, 0)]!;
      const [bx, by] = line[Math.min(i + 1, line.length - 1)]!;
      const len = Math.hypot(bx - ax, by - ay) || 1;
      const w = (root + (tip - root) * (i / (line.length - 1))) * sign;
      return `${(x - ((by - ay) / len) * w).toFixed(1)} ${(y + ((bx - ax) / len) * w).toFixed(1)}`;
    });
  return `M${side(1).join('L')}A${tip} ${tip} 0 0 0 ${side(-1).reverse().join('L')}Z`;
}

// 吸盘落在卷曲内侧，越靠近尖端越小。
function suckers(line: Point[], curl: number): { x: number; y: number; r: number }[] {
  return [0.42, 0.56, 0.69, 0.8, 0.89].map((t) => {
    const i = Math.round(t * (line.length - 1));
    const [x, y] = line[i]!;
    const [nx, ny] = line[i + 1]!;
    const len = Math.hypot(nx - x, ny - y) || 1;
    const off = (6 - 4.6 * t) * 0.3 * curl;
    return {
      x: +(x + ((ny - y) / len) * off).toFixed(1),
      y: +(y - ((nx - x) / len) * off).toFixed(1),
      r: +(1.9 - t * 1.2).toFixed(1),
    };
  });
}

// 8 条触手从身体下沿散开，外侧更长、尖端向外卷；后排先画，中间的压在最前面。
const ARM_COUNT = 8;
const ARM_STEPS = 26;
const holdingRoot = ARM_COUNT - 1;
const DRAW_ORDER = [0, 7, 1, 6, 2, 5, 3, 4];

/** 每条触手从原位置伸出，姿势只改控制点和尖端。 */
function armLine(index: number, curve?: ArmCurve): Point[] {
  const spread = (index - 3.5) / 3.5;
  const rootX = 60 + spread * 27;
  if (curve) {
    const [first, second, tip] = curve;
    return Array.from({ length: ARM_STEPS }, (_, i) => {
      const t = i / (ARM_STEPS - 1);
      const u = 1 - t;
      return [
        u ** 3 * rootX + 3 * u ** 2 * t * first[0] + 3 * u * t ** 2 * second[0] + t ** 3 * tip[0],
        u ** 3 * 70 + 3 * u ** 2 * t * first[1] + 3 * u * t ** 2 * second[1] + t ** 3 * tip[1],
      ];
    });
  }
  if (index === holdingRoot) {
    // 右侧外触手抬起，尖端停在 (112, 91) 握住手持道具。
    return Array.from({ length: ARM_STEPS }, (_, i) => {
      const t = i / (ARM_STEPS - 1);
      const u = 1 - t;
      return [
        u * u * rootX + 2 * u * t * 116 + t * t * 112,
        u * u * 70 + 2 * u * t * 108 + t * t * 91,
      ];
    });
  }
  const out = spread < 0 ? 1 : -1;
  const length = 44 - Math.abs(spread) * 5;
  const curl = 150 + Math.abs(spread) * 90;
  const angle = 90 - spread * 58;
  let [x, y] = [rootX, 70];
  const line: Point[] = [[x, y]];
  for (let i = 1; i < ARM_STEPS; i++) {
    const t = i / (ARM_STEPS - 1);
    const turn = (angle + out * (curl * t ** 3 - 9 * Math.sin(t * Math.PI))) * (Math.PI / 180);
    x += (Math.cos(turn) * length) / ARM_STEPS;
    y += (Math.sin(turn) * length) / ARM_STEPS;
    line.push([x, y]);
  }
  return line;
}

/** 所有姿势复用触手的描边、吸盘和前后排顺序。 */
export function buildMascotArms(curves: Partial<Record<number, ArmCurve>> = {}) {
  return DRAW_ORDER.map((index) => {
    const line = armLine(index, curves[index]);
    const outward = index < 4 ? -1 : 1;
    return {
      rootX: +line[0]![0].toFixed(1),
      back: index === 0 || index === 7 || index === 1 || index === 6,
      path: taperedPath(line, index === holdingRoot ? 5.2 : 6),
      suckers: index === holdingRoot && !curves[index] ? [] : suckers(line, outward),
    };
  });
}

export const mascotArms = buildMascotArms();
export const holdingArm = DRAW_ORDER.indexOf(holdingRoot);

type MascotPalette = { body: string; arm: string };
type CostumeColor = Extract<CostumeItem, { slot: 'color' }>['id'];
// 体色取自原套装，同时沿用单件颜色与小八触手配套的规则。
const costumePalettes = Object.fromEntries(
  costumeItems
    .filter((item) => item.slot === 'color')
    .map(({ id, themeIndex }) => {
      const { body, arm } = islandCostumes[themeIndex];
      return [id, { body, arm }];
    }),
) as Record<CostumeColor, MascotPalette>;

export const mascotPalettes: Record<NonNullable<Wear['color']>, MascotPalette> = {
  'mint-green': { body: '#8be8c6', arm: '#5fd6b2' },
  'starry-purple': { body: '#bfa5f4', arm: '#a88be8' },
  'lemon-yellow': { body: '#ffdf77', arm: '#fcc95a' },
  ...costumePalettes,
};
export const DEFAULT_ARM = '#fb8b76';

// 头像和整身共用同一张脸：圆顶章鱼头、高光、斑点、亮晶晶的大眼睛。
export const mascotFaceSvg = `
  <path d="M60 14C85 14 99 31 99 51C99 66 94 75 84 78Q72 81 60 80Q48 81 36 78C26 75 21 66 21 51C21 31 35 14 60 14Z" fill="var(--mascot-body, #ff9f8a)" stroke="var(--ink)" stroke-width="3" stroke-linejoin="round"/>
  <ellipse cx="41" cy="28" rx="9" ry="5" transform="rotate(-32 41 28)" fill="#fff" opacity=".55"/>
  <circle cx="52" cy="21" r="2.2" fill="#fff" opacity=".55"/>
  <g fill="#000" opacity=".09"><circle cx="75" cy="24" r="3.4"/><circle cx="84" cy="33" r="2.3"/><circle cx="67" cy="19" r="1.8"/></g>
  <ellipse cx="46" cy="50" rx="7.5" ry="9" fill="var(--ink)"/>
  <ellipse cx="74" cy="50" rx="7.5" ry="9" fill="var(--ink)"/>
  <circle cx="48.6" cy="46.4" r="3" fill="#fff"/><circle cx="43.6" cy="54.2" r="1.4" fill="#fff"/>
  <circle cx="76.6" cy="46.4" r="3" fill="#fff"/><circle cx="71.6" cy="54.2" r="1.4" fill="#fff"/>
  <path d="M55 63q5 4.5 10 0" stroke="var(--ink)" stroke-width="2.6" fill="none" stroke-linecap="round"/>
  <ellipse cx="35" cy="61" rx="5.5" ry="3.4" fill="#FF6F7D" opacity=".42"/><ellipse cx="85" cy="61" rx="5.5" ry="3.4" fill="#FF6F7D" opacity=".42"/>`;

type AvatarStyle = { label: string; bg: string } & (
  | {
      shape: 'bear' | 'cat';
      face: string;
      nose: string;
    }
  | { portrait: string; gradient?: readonly [string, string, string]; landscape?: boolean }
);

export const AVATARS: Record<string, AvatarStyle> = {
  bear: { label: '小熊', shape: 'bear', face: '#D9A066', bg: 'var(--sea)', nose: '#F3D7B5' },
  cat: { label: '小猫', shape: 'cat', face: '#FFC94D', bg: '#FFE3DD', nose: '#FF8C7A' },
  fox: { label: '小狐狸', shape: 'cat', face: '#FF9F5A', bg: '#FFF0C9', nose: '#2A2838' },
  koala: { label: '考拉', shape: 'bear', face: '#B8B4C8', bg: '#DDF3E4', nose: '#6B6880' },
  ...avatarPortraits,
} satisfies Record<MemberAvatarId, AvatarStyle>;

/** 收起时保留已选头像与两款常用样式，其余收进更多选项。 */
export function featuredAvatarIds(selected: string, taken?: ReadonlySet<string>) {
  const choices = featuredAppearance<string>(memberAvatarIds, selected);
  // 常用头像全部占用时，把可用项直接放到新伙伴首屏。
  if (!taken || choices.some((id) => !taken.has(id))) return choices;
  const free = memberAvatarIds.filter((id) => !taken.has(id));
  return free.length ? free.slice(0, 3) : choices;
}

/** 老头像保留原画，新增头像用各自的轮廓和细节。 */
export function avatarSvg(name: string, instanceId: string): string {
  const a = Object.hasOwn(AVATARS, name) ? AVATARS[name]! : AVATARS.bear!;
  if ('portrait' in a) {
    if (a.landscape) {
      const clip = instanceId + '-scenery';
      return `<defs><clipPath id="${clip}"><circle cx="55" cy="55" r="52"/></clipPath></defs>
        <g clip-path="url(#${clip})" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="55" cy="55" r="52" fill="${a.bg}"/>${a.portrait}
        </g>`;
    }
    const gradientId = instanceId + '-portrait';
    const portrait = a.gradient
      ? a.portrait.replaceAll('url(#portrait-wash)', `url(#${gradientId})`)
      : a.portrait;
    const colors = a.gradient;
    const wash = colors
      ? `<defs><linearGradient id="${gradientId}" x1="0%" y1="0%" x2="100%" y2="100%">
          ${colors
            .map(
              (color, i) =>
                `<stop class="avatar-color-wave" offset="${i * 50}%" stop-color="${color}" style="--next-stop:${colors[(i + 1) % colors.length]}"/>`,
            )
            .join('')}
        </linearGradient></defs>
        <circle cx="55" cy="55" r="52" fill="url(#${gradientId})" opacity=".64"/>`
      : '';
    return `<circle cx="55" cy="55" r="52" fill="${a.bg}"/>${wash}
      <g stroke="var(--ink)" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round">${portrait}</g>`;
  }
  const bear = a.shape === 'bear';
  const ears = bear
    ? `<circle cx="28" cy="28" r="14" fill="${a.face}" stroke="var(--ink)" stroke-width="3"/><circle cx="82" cy="28" r="14" fill="${a.face}" stroke="var(--ink)" stroke-width="3"/>`
    : `<path d="M20 40 L26 8 L48 28Z M90 40 L84 8 L62 28Z" fill="${a.face}" stroke="var(--ink)" stroke-width="3" stroke-linejoin="round"/>`;
  return `<circle cx="55" cy="55" r="52" fill="${a.bg}"/>${ears}
  <circle cx="55" cy="60" r="34" fill="${a.face}" stroke="var(--ink)" stroke-width="3"/>
  <circle cx="43" cy="56" r="4" fill="var(--ink)"/><circle cx="67" cy="56" r="4" fill="var(--ink)"/>
  <ellipse cx="55" cy="70" rx="${bear ? 10 : 6}" ry="${bear ? 7 : 4}" fill="${a.nose}" stroke="var(--ink)" stroke-width="2"/>`;
}

export const STAR_PATH =
  '<path d="M48 6l12.6 26 28.4 4-20.5 20 4.9 28.2L48 70.8 22.6 84.2l4.9-28.2L7 36l28.4-4z" fill="#FFC93C" stroke="var(--ink)" stroke-width="4" stroke-linejoin="round"/>';
