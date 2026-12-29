// 商品和穿戴迁移单独提供给快照，避免后台备份加载全部活动、课程和题库。
import { season } from '../activities/calendar';
import { costumeItems } from './costume-items';
import { mascotPoseItems } from './mascot-poses';
import { keyboardSounds } from './keyboard-sounds';
import { keyboardSkins, styledKeycaps } from './keyboard-styles';
import { backgroundEffects } from './background-effects';
import { themePrices } from './island-style';
import { ymd } from './time';

export const SHOP = [
  { id: 'straw-hat', name: '草帽', slot: 'head', price: 30 },
  { id: 'crown', name: '皇冠', slot: 'head', price: 150 },
  { id: 'bow', name: '蝴蝶结', slot: 'head', price: 50 },
  { id: 'headphones', name: '耳机', slot: 'head', price: 120 },
  { id: 'pirate-hat', name: '海盗帽', slot: 'head', price: 90 },
  { id: 'flower-crown', name: '花环', slot: 'head', price: 60 },
  { id: 'goggles', name: '潜水镜', slot: 'face', price: 80 },
  { id: 'round-glasses', name: '圆框眼镜', slot: 'face', price: 50 },
  { id: 'heart-sunglasses', name: '爱心墨镜', slot: 'face', price: 90 },
  // 常驻脸饰和领饰沿用各自槽位，商品目录同时用于家庭同步。
  { id: 'star-cheek-stickers', name: '星星贴纸', slot: 'face', price: 30 },
  { id: 'cat-whiskers', name: '猫咪胡须', slot: 'face', price: 35 },
  { id: 'jelly-square-glasses', name: '果冻方框镜', slot: 'face', price: 55 },
  { id: 'moon-monocle', name: '月牙单片镜', slot: 'face', price: 65 },
  { id: 'salt-freckles', name: '海盐雀斑贴', slot: 'face', price: 50 },
  { id: 'tide-face-paint', name: '潮汐面绘', slot: 'face', price: 85 },
  { id: 'shell-goggles', name: '贝壳护目镜', slot: 'face', price: 130 },
  { id: 'seagull-face-paint', name: '海鸥面绘', slot: 'face', price: 65 },
  { id: 'comet-mask', name: '星轨面罩', slot: 'face', price: 120 },
  { id: 'aurora-goggles', name: '极光护目镜', slot: 'face', price: 150 },
  { id: 'scarf', name: '小围巾', slot: 'neck', price: 40 },
  { id: 'swim-ring', name: '泳圈', slot: 'neck', price: 70 },
  { id: 'bow-tie', name: '小领结', slot: 'neck', price: 40 },
  { id: 'pearl-necklace', name: '珍珠项链', slot: 'neck', price: 100 },
  { id: 'anchor-pendant', name: '船锚吊坠', slot: 'neck', price: 45 },
  { id: 'lemon-bandana', name: '柠檬方巾', slot: 'neck', price: 50 },
  { id: 'sea-bell', name: '海盐铃铛', slot: 'neck', price: 55 },
  { id: 'coral-lei', name: '珊瑚花串', slot: 'neck', price: 80 },
  { id: 'starfish-brooch', name: '海星胸针', slot: 'neck', price: 75 },
  { id: 'sailor-pocket-watch', name: '航海怀表', slot: 'neck', price: 150 },
  { id: 'aurora-crystal-necklace', name: '极光水晶领链', slot: 'neck', price: 200 },
  { id: 'star-wand', name: '星星魔杖', slot: 'hand', price: 100 },
  { id: 'balloon', name: '气球', slot: 'hand', price: 60 },
  { id: 'ice-cream', name: '冰淇淋', slot: 'hand', price: 50 },
  // 常驻手持饰品，购买和同步共用同一份商品目录。
  { id: 'rubber-duck', name: '小黄鸭', slot: 'hand', price: 30 },
  { id: 'message-bottle', name: '漂流信瓶', slot: 'hand', price: 35 },
  { id: 'rainbow-pinwheel', name: '彩虹风车', slot: 'hand', price: 40 },
  { id: 'bubble-tea', name: '珍珠奶茶', slot: 'hand', price: 55 },
  { id: 'sailor-spyglass', name: '航海望远镜', slot: 'hand', price: 75 },
  { id: 'whale-plush', name: '鲸鱼玩偶', slot: 'hand', price: 90 },
  { id: 'brass-compass', name: '小铜罗盘', slot: 'hand', price: 80 },
  { id: 'crystal-wind-chime', name: '水晶风铃', slot: 'hand', price: 130 },
  { id: 'firefly-lantern', name: '萤火提灯', slot: 'hand', price: 160 },
  { id: 'mint-green', name: '薄荷绿', slot: 'color', price: 120 },
  { id: 'starry-purple', name: '星空紫', slot: 'color', price: 150 },
  { id: 'lemon-yellow', name: '柠檬黄', slot: 'color', price: 120 },
  { id: 'coral-pink', name: '珊瑚粉', slot: 'keycap', price: 120 },
  { id: 'kelp-green', name: '海藻绿', slot: 'keycap', price: 120 },
  { id: 'glow-blue', name: '夜光蓝', slot: 'keycap', price: 120 },
  { id: 'rainbow-candy', name: '彩虹糖', slot: 'keycap', price: 150 },
  ...styledKeycaps,
  ...keyboardSkins,
  { id: 'spring-flower', name: '春天小花', slot: 'hand', price: 45, season: 'spring' },
  { id: 'summer-shell', name: '浪花贝壳', slot: 'hand', price: 45, season: 'summer' },
  { id: 'autumn-lantern', name: '金叶灯笼', slot: 'hand', price: 45, season: 'autumn' },
  { id: 'winter-star', name: '冬日星灯', slot: 'hand', price: 45, season: 'winter' },
  ...costumeItems,
  ...mascotPoseItems,
  ...keyboardSounds,
  ...backgroundEffects,
] as const;

type ShopItem = (typeof SHOP)[number];

/** 上架看 UTC+8 的购买日；已拥有装扮继续使用商品原价与部位。 */
export function shopItemAvailable(item: ShopItem, at: number) {
  return !('season' in item) || item.season === season(ymd(at));
}

export type Wear = { [Slot in ShopItem['slot']]?: Extract<ShopItem, { slot: Slot }>['id'] };
const shopById = new Map<string, ShopItem>(SHOP.map((item) => [item.id, item]));

/** 免费款直接可用。单独购买和套装授权都可穿戴，本单已包含的单件无需另买。 */
export function ownsShopItem(
  id: string,
  badges: Readonly<Record<string, number>> | undefined,
  purchasingThemes?: readonly number[],
): boolean {
  const item = shopById.get(id);
  if (!item) return false;
  if (item.price === 0 || badges?.[`own:${id}`] !== undefined) return true;
  return (
    'themeIndex' in item &&
    (themePrices[item.themeIndex] === 0 ||
      badges?.[`own:theme-${item.themeIndex}`] !== undefined ||
      !!purchasingThemes?.includes(item.themeIndex))
  );
}

const legacyWearSlots = new Map<string, string>([
  ['goggles', 'head'],
  ['scarf', 'prop'],
  ['swim-ring', 'prop'],
  ['star-wand', 'prop'],
  ['headphones', 'prop'],
]);

/** 只识别商品自己的部位和以前实际支持的旧部位，供迁移及服务端校验共用。 */
export function wearSlotFor(slot: string, id: unknown): keyof Wear | undefined {
  if (typeof id !== 'string') return;
  const item = shopById.get(id);
  if (item && (slot === item.slot || slot === legacyWearSlots.get(id))) return item.slot;
}

/** 把旧装扮移到新部位，明确放在新部位的物品优先，忽略无法识别的本机数据。 */
export function normalizeWear(raw: unknown): Wear {
  const wear: Wear = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return wear;
  for (const [slot, id] of Object.entries(raw)) {
    const target = wearSlotFor(slot, id);
    if (target && (target === slot || wear[target] === undefined)) {
      Object.assign(wear, { [target]: id });
    }
  }
  return wear;
}
