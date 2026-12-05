// 只有客户端加载玩法界面。by AI.Coding
import type { Component } from 'svelte';
import type { ActivityViewProps } from './types';

export const ACTIVITY_VIEWS: Readonly<
  Record<string, () => Promise<{ default: Component<ActivityViewProps> }>>
> = {
  shells: () => import('./shells/View.svelte'),
  cards: () => import('./cards/View.svelte'),
  repair: () => import('./repair/View.svelte'),
  grocery: () => import('./grocery/View.svelte'),
};
