// 小八姿势商品由前端和家庭同步共同识别。by AI.Coding
export const mascotPoseItems = [
  { id: 'pose-relaxed', name: '自在落座', slot: 'pose', price: 0 },
  { id: 'pose-hello', name: '挥手问好', slot: 'pose', price: 0 },
  { id: 'pose-confident', name: '自信叉腰', slot: 'pose', price: 50 },
  { id: 'pose-hug', name: '张臂抱抱', slot: 'pose', price: 100 },
  { id: 'pose-starfish', name: '海星伸展', slot: 'pose', price: 160 },
  { id: 'pose-surf', name: '海浪回旋', slot: 'pose', price: 220 },
  { id: 'pose-dance', name: '八爪起舞', slot: 'pose', price: 300 },
  { id: 'pose-dive', name: '潜水漂浮', slot: 'pose', price: 75 },
  { id: 'pose-salute', name: '探险敬礼', slot: 'pose', price: 135 },
  { id: 'pose-double-wave', name: '双浪托举', slot: 'pose', price: 260 },
] as const;

export type MascotPoseId = (typeof mascotPoseItems)[number]['id'];
