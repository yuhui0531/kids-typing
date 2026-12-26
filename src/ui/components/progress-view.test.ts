// 进步页按键推荐、家长只读边界和日历 Tab 顺序。by AI.Coding
import { render } from 'svelte/server';
import { expect, it } from 'vitest';
import { emptyProgress } from '../../engine/progress';
import type { SessionRec } from '../../store/db';
import ProgressView from './ProgressView.svelte';
import PracticeCalendar from './PracticeCalendar.svelte';

/** 两段同日的短练习，保留目标和混淆证据。 */
function samples(now: number): SessionRec[] {
  const row: SessionRec = {
    id: 1,
    profileId: 'test',
    kind: 'lesson',
    refId: '1-2',
    startedAt: now,
    durationMs: 20000,
    complete: true,
    targetChars: 20,
    firstTryCorrect: 17,
    extraErrors: 0,
    accuracy: 0.85,
    cpm: 60,
    wpm: 12,
    maxCombo: 8,
    perKey: { d: { n: 10, err: 3 }, k: { n: 10, err: 0 } },
    sessionConfusions: { d: { k: 3 } },
  };
  return [row, { ...row, id: 2, kind: 'drill', refId: 'daily' }];
}

it('练习日历单 Tab 入口，能直接核对每天的时长和记录', () => {
  const now = Date.UTC(2026, 11, 26, 17);
  const { body } = render(PracticeCalendar, { props: { now, sessions: samples(now) } });
  expect(body.match(/data-day=/g)).toHaveLength(35);
  expect(body.match(/tabindex="0"/g)).toHaveLength(1);
  expect(body).toContain('2026-12-27 · 有效练习 40 秒');
  expect(body).toContain('看明细 · 2 条');
  expect(body).toContain('20 秒 · 已计入');
  expect(render(PracticeCalendar, { props: { now, sessions: [] } }).body).toContain(
    '这一天没有保存的练习明细',
  );
});

it('入门单列，只有已学错键的孩子可以开始针对性加练', () => {
  const now = Date.now();
  const cleared = { ...emptyProgress(), firstPassedAt: now };
  const intro = { '0-1': cleared, '0-2': cleared, '0-3': cleared };
  const keyStats = { k: { n: 20, emaErr: 0.3, emaMs: 400, updatedAt: now, confusions: { x: 5 } } };
  const props = { sessions: samples(now), keyStats, progress: { ...intro, '1-2': cleared } };
  const fresh = render(ProgressView, { props: { ...props, progress: intro } }).body;
  expect(fresh).toContain('入门 3/3 · 正式课 0/');
  expect(fresh).not.toContain('练这两个键');
  const child = render(ProgressView, { props }).body;
  expect(child).toContain('6 次把 D 按成 K');
  expect(child).toContain('练这两个键');
  expect(child).not.toContain('下次可以重点分清 K 和 X');
  const parent = render(ProgressView, { props: { ...props, readonly: true } }).body;
  expect(parent).toContain('6 次把 D 按成 K');
  expect(parent).not.toContain('练这两个键');
});
