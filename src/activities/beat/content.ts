// 基准键节奏词、速度和合成乐器的音色。by AI.Coding
export const BEAT_WORDS = [
  'fa',
  'da',
  'sa',
  'la',
  'ga',
  'ha',
  'ka',
  'sha',
  'haha',
  'lala',
] as const;
export const TEMPOS = [
  { id: 'slow', label: '慢拍', period: 1000 },
  { id: 'medium', label: '中拍', period: 750 },
  { id: 'fast', label: '快拍', period: 550 },
] as const;
export type Tempo = (typeof TEMPOS)[number]['id'];

export const TONES = [
  { id: 'bell', label: '贝壳铃', hint: '现在就能用。' },
  { id: 'wood', label: '珊瑚木琴', hint: '弹完 16 个音后解锁。' },
  { id: 'bass', label: '鲸鱼贝斯', hint: '弹完 24 个音，平均每音拿 8 分后解锁。' },
] as const;
export type Tone = (typeof TONES)[number]['id'];
