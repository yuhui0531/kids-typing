// 国潮和古风款共用配色及纹样，货架与实际练习键盘使用相同图案。by AI.Coding
import type { KeyboardDesign } from '../../engine/keyboard-styles';

export const keyboardDesigns = {
  cloud: {
    rim: '#eeb870',
    shell: '#9d2931',
    base: '#52232d',
    paper: '#ffefcf',
    accent: '#efb199',
    ink: '#43222c',
    ornament: '#973e36',
    radius: '9px',
    pattern: 'repeating-linear-gradient(132deg, #ffd38d4d 0 1px, transparent 2px 8px)',
    motif: `<path d="M3 18h41a5 5 0 1 0-4.8-6.7 7 7 0 0 0-8.3 0A9 9 0 0 0 14 13a5 5 0 0 0-7 2H3m16 7h20m-32-1h8"
      fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
      <path d="m43 2 1.2 3.2L48 6.5l-3.8 1.3L43 11l-1.3-3.2-3.5-1.3 3.5-1.3Z" fill="currentColor"/>`,
  },
  bamboo: {
    rim: '#c0c799',
    shell: '#4d7964',
    base: '#26433b',
    paper: '#f8efcf',
    accent: '#b5d5a9',
    ink: '#1b3930',
    ornament: '#416a4e',
    radius: '15px',
    pattern: 'repeating-linear-gradient(5deg, #2c4f3238 0 1px, transparent 2px 7px)',
    motif: `<path d="M13 24 19 2m16 22L39 4M15 18h4m-2-7h4m15 7h3m-2-7h4"
      fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>
      <path d="M16 17Q9 10 3 12q4 6 13 5m3-7Q24 3 31 3q-4 6-12 7m17 10q-5-6-12-6 3 6 12 6m3-5q5-6 12-6-4 6-12 6"
      fill="currentColor"/>`,
  },
  porcelain: {
    rim: '#d6ebf4',
    shell: '#486c9f',
    base: '#22395e',
    paper: '#fcf8ea',
    accent: '#b4d5ed',
    ink: '#1a345a',
    ornament: '#3c61a3',
    radius: '11px',
    pattern: 'radial-gradient(#f8f6ed75 0.8px, transparent 1.6px) 0 0 / 7px 7px repeat',
    motif: `<path d="M4 20q7-9 15-4m14 0q8-5 15 4m-44 0q10 3 13-2m18 0q3 5 13 2"
      fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>
      <path d="M26 10c-8-10-17-3-10 4-7 6 3 13 10 5 7 8 17 1 10-5 7-7-2-14-10-4Zm0 1-3 3 3 3 3-3Z"
      fill="currentColor" fill-rule="evenodd"/><path d="M9 12q2-7 7-6-1 5-7 6m34 0q-2-7-7-6 1 5 7 6" fill="currentColor"/>`,
  },
  dunhuang: {
    rim: '#e1bb79',
    shell: '#53766f',
    base: '#37494f',
    paper: '#ffebcb',
    accent: '#dfae84',
    ink: '#4c3027',
    ornament: '#935343',
    radius: '7px',
    pattern:
      'repeating-linear-gradient(127deg, #be774864 0 2px, transparent 3px 11px, #f3ce7d4a 12px 13px, transparent 14px 21px)',
    motif: `<path d="M2 19C15 22 11 4 24 4c9 0 8 14 17 14 5 0 7-2 10-5M4 22C18 23 17 8 24 8s8 14 17 14c4 0 7-2 9-4"
      stroke="currentColor" fill="none" stroke-width="1.9" stroke-linecap="round"/>
      <path d="m8 3 1.4 3.1L13 7.5 9.4 9 8 12.5 6.5 9 3 7.5l3.5-1.4ZM39 2l1 2.4L43 6l-3 1.3-1 2.7-1.3-2.7L35 6l2.7-1.6Z"
      fill="currentColor"/>`,
  },
} satisfies Record<
  KeyboardDesign,
  {
    rim: string;
    shell: string;
    base: string;
    paper: string;
    accent: string;
    ink: string;
    ornament: string;
    radius: string;
    pattern: string;
    motif: string;
  }
>;
