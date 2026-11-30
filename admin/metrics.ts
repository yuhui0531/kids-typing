// 卡片和下钻共享的名称、单位及服务端维度。by AI.Coding
import { minutes, num, percent } from './common';
import type { Dashboard } from './types';

type Metric = { key: keyof Dashboard['cards']; title: string; field?: 'ms' | 'n' };
export const groups: { title: string; metrics: Metric[] }[] = [
  {
    title: '注册与家庭',
    metrics: [
      { key: 'families', title: '累计家庭数' },
      { key: 'newFamilies', title: '新增家庭' },
      { key: 'activeFamilies', title: '活跃家庭' },
      { key: 'inactiveFamilies', title: '非活跃家庭' },
      { key: 'avgMembers', title: '平均成员数' },
    ],
  },
  {
    title: '成员',
    metrics: [
      { key: 'members', title: '成员总数' },
      { key: 'newMembers', title: '新增成员' },
      { key: 'activeMembers', title: '活跃成员' },
      { key: 'inactiveMembers', title: '非活跃成员' },
    ],
  },
  {
    title: '练习',
    metrics: [
      { key: 'practice', field: 'n', title: '有效练习次数' },
      { key: 'practice', field: 'ms', title: '有效练习时长' },
      { key: 'cumPractice', field: 'n', title: '累计练习次数' },
      { key: 'cumPractice', field: 'ms', title: '累计练习时长' },
      { key: 'games', field: 'n', title: '游戏局数' },
    ],
  },
  {
    title: '学习效果',
    metrics: [
      { key: 'wpm', title: '平均 WPM' },
      { key: 'accuracy', title: '平均准确率' },
    ],
  },
  {
    title: '活跃度',
    metrics: [
      { key: 'dau', title: '日活跃成员 · DAU' },
      { key: 'wau', title: '周活跃成员 · WAU' },
      { key: 'mau', title: '月活跃成员 · MAU' },
    ],
  },
];
export const drillTypes: Record<string, 'families' | 'members' | 'records'> = {
  families: 'families',
  newFamilies: 'families',
  activeFamilies: 'families',
  inactiveFamilies: 'families',
  members: 'members',
  newMembers: 'members',
  activeMembers: 'members',
  inactiveMembers: 'members',
  practice: 'records',
  cumPractice: 'records',
  games: 'records',
  learning: 'records',
};
export function drillKey(key: string) {
  if (key === 'accuracy' || key === 'wpm') return 'learning';
  return Object.hasOwn(drillTypes, key) ? key : null;
}
export const metricValue = (v: number | null, field: string) =>
  field === 'ms' && v !== null ? minutes(v) : field === 'accuracy' ? percent(v) : num(v);
