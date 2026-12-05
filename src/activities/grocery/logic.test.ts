// 潮汐杂货铺：4-1/9-1 解锁、口碑解锁新货架、商品约束与重放测试。
import { describe, expect, it } from 'vitest';
import { LESSONS } from '../../content/lessons';
import { ACTIVITIES, replayActivity } from '../index';
import type { ActivityContext } from '../types';
import {
  activeOrder,
  buildGrocery,
  GROCERY_MS,
  GROCERY_ORDERS,
  groceryActivity,
  groceryParamsFor,
  replayGrocery,
  tierForReputation,
  verifyGrocery,
  type GroceryKeyEvent,
} from './logic';

function ctxAtLesson(lessonId: string): ActivityContext {
  const idx = LESSONS.findIndex((l) => l.id === lessonId);
  const cleared = new Set(LESSONS.slice(0, idx + 1).map((l) => l.id));
  return {
    cleared: (id) => cleared.has(id),
    learnedKeys: LESSONS[idx]!.learned,
    familyItem: () => undefined,
  };
}

describe('潮汐杂货铺', () => {
  it('4-1 阶段无数字自动用拼音数量词；9-1 之后开放英文模式且所有键已学', () => {
    expect(ACTIVITIES.get('grocery')).toBe(groceryActivity);
    const ctx36 = ctxAtLesson('3-6');
    const ctx41 = ctxAtLesson('4-1');
    const ctx51 = ctxAtLesson('5-1');
    const ctx91 = ctxAtLesson('9-1');

    expect(groceryActivity.unlock(ctx36)).toBe(false);
    expect(groceryActivity.unlock(ctx41)).toBe(true);

    const p41 = groceryParamsFor(ctx41);
    expect(p41).toEqual({ lang: 'pinyin', digits: '' });
    const t41 = buildGrocery(33, p41, ctx41)!;
    expect(buildGrocery(33, p41, ctx41)).toEqual(t41);
    expect(t41.usesDigits).toBe(false);
    const set41 = new Set(ctx41.learnedKeys);
    for (const slot of t41.ordersByTier) {
      for (const order of slot) {
        // 每单商品不重复且字符全在已学键中
        expect(new Set(order.lines.map((l) => l.item.id)).size).toBe(order.lines.length);
        for (const line of order.lines) {
          expect([...line.target].every((c) => set41.has(c))).toBe(true);
        }
      }
    }

    // 未通 9-1 不能选英文模式；未学数字不能传数字
    expect(buildGrocery(33, { lang: 'en', digits: '' }, ctx41)).toBeNull();
    expect(buildGrocery(33, { lang: 'pinyin', digits: '1234' }, ctx41)).toBeNull();

    // 5-1 学会 4567 后自动启用数字数量
    const p51 = groceryParamsFor(ctx51);
    expect(p51).toEqual({ lang: 'pinyin', digits: '4567' });
    expect(buildGrocery(33, p51, ctx51)?.usesDigits).toBe(true);

    // 9-1 之后默认英文模式
    const p91 = groceryParamsFor(ctx91);
    expect(p91.lang).toBe('en');
    expect(p91.digits).toBe('123456789');
    expect(buildGrocery(33, p91, ctx91)?.lang).toBe('en');
  });

  it('连续流畅服务涨口碑并按 2/4/6 依次解锁新货架，订单动态切换高档商品', () => {
    expect(tierForReputation(0)).toBe(1);
    expect(tierForReputation(2)).toBe(2);
    expect(tierForReputation(4)).toBe(3);
    expect(tierForReputation(6)).toBe(4);

    const ctx = ctxAtLesson('9-1');
    const params = groceryParamsFor(ctx);
    const task = buildGrocery(101, params, ctx)!;

    const events: GroceryKeyEvent[] = [];
    let at = 100;
    const seenTiers = new Set<number>();

    for (let o = 0; o < GROCERY_ORDERS; o++) {
      const curState = replayGrocery(task, events, at)!;
      const order = activeOrder(task, curState)!;
      seenTiers.add(curState.unlockedTier);
      for (const line of order.lines) {
        for (const ch of line.target) {
          events.push([at, ch]);
          at += 80;
        }
      }
    }

    const finalState = replayGrocery(task, events, at)!;
    expect(finalState.done).toBe(true);
    expect(finalState.served).toBe(GROCERY_ORDERS);
    expect(finalState.reputation).toBe(GROCERY_ORDERS);
    expect(finalState.unlockedTier).toBe(4);
    expect([...seenTiers]).toEqual([1, 2, 3, 4]);

    const res = replayActivity(
      groceryActivity,
      { activityVer: 1, seed: 101, params: { ...params }, payload: events },
      at,
      ctx,
    )!;
    expect(res.passed).toBe(true);
    expect(res.score).toBeGreaterThan(600);

    // 中途未完成且未到时间不能结算
    expect(verifyGrocery(task, events.slice(0, 10), 2000)).toBeNull();
    // 超时：服务满 3 位通过，不足 3 位不通过
    const twoOrdersEnd =
      task.ordersByTier[0]![0].lines[0]!.target.length +
      task.ordersByTier[1]![0].lines[0]!.target.length;
    expect(verifyGrocery(task, events.slice(0, twoOrdersEnd), GROCERY_MS)?.passed).toBe(false);
    expect(verifyGrocery(task, events.slice(0, twoOrdersEnd + 40), GROCERY_MS)?.passed).toBe(true);
  });
});
