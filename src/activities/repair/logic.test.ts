// 港口报修：已学键过滤、对侧 Shift 判定与重放测试。
import { describe, expect, it } from 'vitest';
import { LESSONS } from '../../content/lessons';
import { keyFor } from '../../engine/fingers';
import { ACTIVITIES, replayActivity } from '../index';
import type { ActivityContext } from '../types';
import {
  buildRepair,
  REPAIR_COUNT,
  REPAIR_MS,
  repairActivity,
  repairParamsFor,
  replayRepair,
  verifyRepair,
  type RepairKeyEvent,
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

function typeCode(
  code: string,
  startAt: number,
  useOppositeShift: boolean,
): { events: RepairKeyEvent[]; endAt: number } {
  const events: RepairKeyEvent[] = [];
  let at = startAt;
  for (const ch of code) {
    const target = keyFor(ch);
    let shift: 0 | 1 | 2 | 3 = 0;
    if (target?.shift) {
      if (useOppositeShift) {
        shift = target.shift === 'ShiftLeft' ? 1 : 2;
      } else {
        shift = target.shift === 'ShiftLeft' ? 2 : 1;
      }
    }
    events.push([at, ch, shift]);
    at += 120;
  }
  return { events, endAt: at };
}

describe('港口报修', () => {
  it('按 5-1 / 5-4 / 6-3 已学键严格过滤工单字符，同种子确定生成', () => {
    expect(ACTIVITIES.get('repair')).toBe(repairActivity);
    const ctx43 = ctxAtLesson('4-3');
    const ctx51 = ctxAtLesson('5-1');
    const ctx63 = ctxAtLesson('6-3');

    expect(repairActivity.unlock(ctx43)).toBe(false);
    expect(repairActivity.unlock(ctx51)).toBe(true);

    const p51 = repairParamsFor(ctx51.learnedKeys);
    expect(p51.digits).toBe('4567');
    expect(p51.endings).toBe('');

    const task51 = buildRepair(88, p51, ctx51)!;
    expect(buildRepair(88, p51, ctx51)).toEqual(task51);
    expect(task51.tickets).toHaveLength(REPAIR_COUNT);
    const set51 = new Set(ctx51.learnedKeys);
    for (const t of task51.tickets) {
      expect([...t.code].every((ch) => set51.has(ch))).toBe(true);
    }

    // 5-1 玩家传入未学数字 0/1 或标点 ! 必须被拒绝
    expect(buildRepair(88, { digits: '0123456789', seps: './', endings: '' }, ctx51)).toBeNull();
    expect(buildRepair(88, { digits: '4567', seps: '-', endings: '!' }, ctx51)).toBeNull();

    // 6-3 玩家会用到 - : ! ? 等标点
    const p63 = repairParamsFor(ctx63.learnedKeys);
    expect(p63.digits).toBe('0123456789');
    expect(p63.seps).toContain('-');
    expect(p63.seps).toContain(':');
    expect(p63.endings).toBe('!?');
    const task63 = buildRepair(88, p63, ctx63)!;
    expect(task63.tickets.some((t) => /[!?]$/.test(t.code))).toBe(true);
  });

  it('正确对侧 Shift 加分高于同侧 Shift；错键停顿不前进；支持暂停续玩和超时结算', () => {
    const ctx = ctxAtLesson('6-3');
    const params = repairParamsFor(ctx.learnedKeys);
    const task = buildRepair(19, params, ctx)!;

    let tGood = 100;
    const goodEvents: RepairKeyEvent[] = [];
    for (const tk of task.tickets) {
      const part = typeCode(tk.code, tGood, true);
      goodEvents.push(...part.events);
      tGood = part.endAt + 300;
    }

    let tSame = 100;
    const sameEvents: RepairKeyEvent[] = [];
    for (const tk of task.tickets) {
      const part = typeCode(tk.code, tSame, false);
      sameEvents.push(...part.events);
      tSame = part.endAt + 300;
    }

    const resGood = verifyRepair(task, goodEvents, tGood)!;
    const resSame = verifyRepair(task, sameEvents, tSame)!;
    expect(resGood.passed).toBe(true);
    expect(resSame.passed).toBe(true);
    expect(resGood.score).toBeGreaterThan(resSame.score);

    const stGood = replayRepair(task, goodEvents, tGood)!;
    expect(stGood.goodShifts).toBeGreaterThan(10);
    expect(stGood.wrongShifts).toBe(0);

    // 错键不前进
    const withWrong: RepairKeyEvent[] = [[50, '~', 0], ...goodEvents.slice(0, 2)];
    const mid = replayRepair(task, withWrong, 500)!;
    expect(mid.wrong).toBe(1);
    expect(mid.chars).toBe(2);
    expect(verifyRepair(task, withWrong, 500)).toBeNull();

    // 超时结算：只修好 2 台不通过，修好 3 台通过
    const threeEnd = task.tickets.slice(0, 3).reduce((acc, tk) => acc + tk.code.length, 0);
    const threeEvents = goodEvents.slice(0, threeEnd);
    const timeoutPass = verifyRepair(task, threeEvents, REPAIR_MS)!;
    expect(timeoutPass.passed).toBe(true);
    const timeoutFail = verifyRepair(task, goodEvents.slice(0, threeEnd - 5), REPAIR_MS)!;
    expect(timeoutFail.passed).toBe(false);

    // 经统一 replayActivity 入口校验
    const viaRegistry = replayActivity(
      repairActivity,
      {
        activityVer: 1,
        seed: 19,
        params: params as unknown as Record<string, string>,
        payload: goodEvents,
      },
      tGood,
      ctx,
    );
    expect(viaRegistry).toEqual(resGood);
  });
});
