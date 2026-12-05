// 只有客户端加载玩法界面。by AI.Coding
import type { Component } from 'svelte';
import type { ActivityViewProps } from './types';

export const ACTIVITY_VIEWS: Readonly<
  Record<string, () => Promise<{ default: Component<ActivityViewProps> }>>
> = {
  shells: () => import('./shells/View.svelte'),
  lighthouse: () => import('./lighthouse/View.svelte'),
  seasons: () => import('./seasons/View.svelte'),
  notes: () => import('./notes/View.svelte'),
  relay: () => import('./relay/View.svelte'),
};
