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
  dive: () => import('./dive/View.svelte'),
  beat: () => import('./beat/View.svelte'),
  maze: () => import('./maze/View.svelte'),
  'maze-draw': () => import('./maze-draw/View.svelte'),
  paper: () => import('./paper/View.svelte'),
  story: () => import('./story/View.svelte'),
  cards: () => import('./cards/View.svelte'),
  repair: () => import('./repair/View.svelte'),
  grocery: () => import('./grocery/View.svelte'),
  'shadow-lab': () => import('./shadow-lab/View.svelte'),
  proofread: () => import('./proofread/View.svelte'),
  'route-book': () => import('./route-book/View.svelte'),
  islands: () => import('./islands/View.svelte'),
};
