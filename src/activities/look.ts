// 每个玩法的视觉身份：浅色底 tint、强调色 deep。码头卡片、开场页、结算页和玩法页共用。
export interface ActivityLook {
  readonly tint: string;
  readonly deep: string;
}

const LOOKS: Readonly<Record<string, ActivityLook>> = {
  islands: { tint: '#b9f1ec', deep: '#10877d' },
  cards: { tint: '#ffe6a8', deep: '#e79a0c' },
  repair: { tint: '#d3e5ff', deep: '#3a7bd5' },
  shells: { tint: '#ffdcd2', deep: '#ec6f50' },
  beat: { tint: '#e6dcff', deep: '#8466e4' },
  dive: { tint: '#c9eef3', deep: '#1c97ad' },
  grocery: { tint: '#ffe7c4', deep: '#ee8526' },
  maze: { tint: '#d6f1d9', deep: '#37a067' },
  story: { tint: '#ffd8e5', deep: '#de5689' },
  'maze-draw': { tint: '#efe1ff', deep: '#9a66dd' },
  paper: { tint: '#dcefff', deep: '#3389d3' },
  lighthouse: { tint: '#fff0b5', deep: '#d99c00' },
  notes: { tint: '#ffdcd5', deep: '#ea6450' },
  relay: { tint: '#e5e0ff', deep: '#6a59e0' },
  seasons: { tint: '#dcf1ff', deep: '#3f95d4' },
  postoffice: { tint: '#d3f2ea', deep: '#2b9b82' },
  'shadow-lab': { tint: '#ffeab8', deep: '#d98218' },
  proofread: { tint: '#d4f2ec', deep: '#1e9585' },
  'route-book': { tint: '#dbeeff', deep: '#2b78c6' },
};

const FALLBACK: ActivityLook = { tint: '#e8f4f8', deep: '#3a9bef' };

export const lookOf = (id: string | undefined): ActivityLook => (id && LOOKS[id]) || FALLBACK;

/** 给根元素用的 CSS 变量：--act-tint、--act-deep。 */
export const lookStyle = (id: string | undefined): string => {
  const look = lookOf(id);
  return `--act-tint:${look.tint};--act-deep:${look.deep}`;
};
