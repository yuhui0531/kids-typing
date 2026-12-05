// 只有客户端加载玩法界面。by AI.Coding
import type { Component } from 'svelte';
import type { ActivityViewProps } from './types';

export const ACTIVITY_VIEWS: Readonly<
  Record<string, () => Promise<{ default: Component<ActivityViewProps> }>>
> = {
  shells: () => import('./shells/View.svelte'),
  dive: () => import('./dive/View.svelte'),
  beat: () => import('./beat/View.svelte'),
  maze: () => import('./maze/View.svelte'),
  'maze-draw': () => import('./maze-draw/View.svelte'),
};
