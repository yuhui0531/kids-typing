// 每座岛屿的天空、海水、浪花、沙滩和草地颜色。
const palettes = [
  // 晴帆港
  { sky: '#c4effa', sea: '#6cc7df', foam: '#79d2c5', sand: '#ffe2a1', grass: '#b1df86' },
  // 极光湾
  { sky: '#5b86b2', sea: '#3f95af', foam: '#b5e8f1', sand: '#d0f5fb', grass: '#f0fdff' },
  // 橘子洲
  { sky: '#ffe5bc', sea: '#78ccc7', foam: '#b1ebe2', sand: '#f8d19b', grass: '#bcdc75' },
  // 星灯礁
  { sky: '#22284d', sea: '#404a81', foam: '#7577b6', sand: '#a2a6df', grass: '#c4c5f4' },
  // 樱花汀
  { sky: '#ffdddf', sea: '#7bbecd', foam: '#e6fdff', sand: '#ffd8b6', grass: '#f9ecc3' },
  // 恐龙岛
  { sky: '#ffdc91', sea: '#4db5a7', foam: '#9de4c9', sand: '#eca96c', grass: '#a4d464' },
  // 甜筒湾
  { sky: '#bfe8ff', sea: '#b396de', foam: '#ffe7f4', sand: '#d5945a', grass: '#ffcfde' },
  // 火箭港
  { sky: '#181e46', sea: '#393f73', foam: '#636ab0', sand: '#bd644b', grass: '#f6ab79' },
  // 暮色书屿
  { sky: '#59618f', sea: '#28566c', foam: '#498693', sand: '#daa675', grass: '#8ec3b5' },
  // 月桂花园
  { sky: '#a497d5', sea: '#6989bc', foam: '#afc0f3', sand: '#ede2ff', grass: '#d5cbf8' },
  // 疾风湾
  { sky: '#8eddf5', sea: '#359fb9', foam: '#96e7ee', sand: '#f9c877', grass: '#b2dc73' },
  // 机甲坞
  { sky: '#244361', sea: '#273958', foam: '#4397ac', sand: '#476485', grass: '#8da3c3' },
] as const;

export function islandPalette(i: number) {
  return palettes[i] ?? palettes[0];
}
