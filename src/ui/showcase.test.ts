// 徽章按钮与拖动共用排序语义。by AI.Coding
import { expect, it } from 'vitest';
import { moveShowcaseItem } from './showcase';

it('拖动与连续点击箭头顺序一致，不修改原始数组', () => {
  const ids = ['a', 'b', 'c', 'd', 'e'];
  const right = moveShowcaseItem(ids, 1, 3)!;
  expect(right).toEqual(['a', 'c', 'd', 'b', 'e']);
  expect(right).toEqual(moveShowcaseItem(moveShowcaseItem(ids, 1, 2)!, 2, 3));
  expect(moveShowcaseItem(right, 3, 1)).toEqual(ids);
  expect(ids).toEqual(['a', 'b', 'c', 'd', 'e']);
});

it('原位、空展位、越界拖放都不写入', () => {
  for (const index of [-1, 0, 2, 3]) {
    expect(moveShowcaseItem(['a', 'b'], 0, index)).toBeUndefined();
    expect(moveShowcaseItem(['a', 'b'], index, 0)).toBeUndefined();
  }
});
