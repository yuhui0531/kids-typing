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

it('孩子和家长都能区分大小写及上档符号，热图不再把不同字符的提示合并为同一个字', () => {
  const stat = { n: 100, emaErr: 0, emaMs: 400, confusions: {}, updatedAt: 0 };
  const keyStats = {
    d: stat,
    D: { ...stat, n: 20, emaErr: 0.6, confusions: { d: 12 } },
    '!': { ...stat, n: 10, emaErr: 0.3, confusions: { '1': 3 } },
  };
  for (const readonly of [true, false]) {
    const { body } = render(ProgressView, {
      props: { sessions: [], progress: {}, keyStats, readonly },
    });
    expect(body).toContain('打大写 D 时，记得按住 Shift');
    expect(body).toContain('常按成 小写 d');
    expect(body).toContain('小写 d');
    expect(body).toMatch(/大写 D\s+60%/);
    expect(body).toMatch(/!\s+30%/);
    expect(body).not.toMatch(/D 和 D|常按成 D/);
  }
});

it.each([true, false])('逐键熟练度提供无颜色的说明，家长只读=%s', (readonly) => {
  const stat = { n: 20, emaErr: 0, emaMs: 400, confusions: {}, updatedAt: 0 };
  const props = { sessions: [], progress: {}, readonly };
  const empty = render(ProgressView, { props: { ...props, keyStats: {} } }).body;
  expect(empty).toContain('暂无逐键练习样本');
  const keyStats = { f: stat, j: stat, D: { ...stat, emaErr: 0.2 }, d: { ...stat, emaErr: 0.2 } };
  const { body } = render(ProgressView, { props: { ...props, keyStats } });
  const list = body.match(/<details class="key-mastery\b[^>]*>[\s\S]+?<\/details>/)?.[0];
  /** 按物理键取单项，防止不小心比对到了后续键的状态。 */
  const item = (key: string) =>
    list?.match(new RegExp(`<li[^>]*data-key="${key}"[^>]*>.*?<\\/li>`, 's'))?.[0];
  expect(list).toContain('查看逐键熟练度');
  expect(item('KeyF')).toContain('已较熟练');
  expect(item('KeyJ')).toContain('已较熟练');
  expect(item('KeyD')).toContain('优先多练');
  expect(list?.match(/data-key="KeyD"/g)).toHaveLength(1);
  expect(item('KeyK')).toContain('暂无样本');
  expect(body).not.toContain('最熟练');
  expect(body).not.toContain('还要多练</div>');
});

it('本周没有有效练习给出引导，保留入门目标、家长只读及首条短练习的秒数', () => {
  const now = Date.now();
  const sample = samples(now)[0]!;
  const guide = { ...sample, refId: '0-1' };
  const props = { progress: { '0-1': { ...emptyProgress(), firstPassedAt: now } }, keyStats: {} };
  for (const sessions of [[], [guide], [{ ...sample, kind: 'game' as const }]]) {
    const child = render(ProgressView, { props: { ...props, sessions } }).body;
    expect(child).toContain('这周还没有有效练习');
    expect(child).toContain('继续上课');
    if (sessions[0] === guide) expect(child).toContain('入门也能完成今天的目标');
    const parent = render(ProgressView, { props: { ...props, sessions, readonly: true } }).body;
    expect(parent).not.toContain('继续上课');
    expect(parent).not.toContain('回地图选课');
  }
  const active = render(ProgressView, { props: { ...props, sessions: [sample] } }).body;
  expect(active).not.toContain('这周还没有有效练习');
  expect(active).toContain('20秒');
});
