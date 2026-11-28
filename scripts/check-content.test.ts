import { expect, it } from 'vitest';
import { checkContent } from './check-content';

it('check-content：每节课素材合格', () => {
  expect(checkContent()).toEqual([]);
});
