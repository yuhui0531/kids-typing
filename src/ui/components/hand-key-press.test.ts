// 手影动画保留每帧下压结果，跳过等值样式写入。by AI.Coding
import { expect, it, vi } from 'vitest';
import { syncHandKeyPress, type HandKeyPress } from './hand-key-press';

/** 模拟键帽节点，精确记录 CSS 属性的写入和移除。 */
function keycap() {
  return { style: { setProperty: vi.fn(), removeProperty: vi.fn(() => '') } };
}

it('相同的三位小数不再重写 Shift，其他键照常变化并释放', () => {
  const shift = keycap(),
    key = keycap();
  const elements = new Map([
    ['ShiftLeft', shift],
    ['KeyJ', key],
  ]);
  const rendered = new Map<string, HandKeyPress>();
  syncHandKeyPress(
    rendered,
    elements,
    new Map([
      ['ShiftLeft', 1],
      ['KeyJ', 0.0301],
    ]),
  );
  syncHandKeyPress(
    rendered,
    elements,
    new Map([
      ['ShiftLeft', 1],
      ['KeyJ', 0.0303],
    ]),
  );
  syncHandKeyPress(
    rendered,
    elements,
    new Map([
      ['ShiftLeft', 1],
      ['KeyJ', 0.131],
    ]),
  );
  const released = new Map([['ShiftLeft', 1]]);
  syncHandKeyPress(rendered, elements, released);
  syncHandKeyPress(rendered, elements, released);
  expect(shift.style.setProperty.mock.calls).toEqual([['--press', '1.000']]);
  expect(key.style.setProperty.mock.calls).toEqual([
    ['--press', '0.030'],
    ['--press', '0.131'],
  ]);
  expect(key.style.removeProperty.mock.calls).toEqual([['--press']]);
  expect([...rendered.keys()]).toEqual(['ShiftLeft']);
});

it('同一个物理键的 DOM 重新挂载时移除旧节点的下压，并给新节点相同下压', () => {
  const old = keycap(),
    current = keycap();
  const elements = new Map([['KeyF', old]]);
  const rendered = new Map<string, HandKeyPress>();
  const frame = new Map([['KeyF', 0.5]]);
  syncHandKeyPress(rendered, elements, frame);
  elements.set('KeyF', current);
  syncHandKeyPress(rendered, elements, frame);
  expect(old.style.removeProperty.mock.calls).toEqual([['--press']]);
  expect(current.style.setProperty.mock.calls).toEqual([['--press', '0.500']]);
});
