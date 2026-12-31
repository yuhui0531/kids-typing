import { describe, expect, it } from 'vitest';
import { resultRunFeedback } from './result-feedback';

describe('家庭练习结算的计入状态', () => {
  it('第三次未通过若被排除或拒收，只回原课，不进入能临时解锁的救援', () => {
    expect(resultRunFeedback({ status: 'pending' }, false, false, true).rescue).toBe(true);
    expect(resultRunFeedback({ status: 'synced' }, false, true, true).rescue).toBe(true);
    expect(
      resultRunFeedback({ status: 'synced', suspicious: true }, false, true, true).rescue,
    ).toBe(false);
    expect(
      resultRunFeedback({ status: 'rejected', reason: 'bad input' }, false, true, true).rescue,
    ).toBe(false);
  });

  it('迟到的已保存回执取消本局通关、星星和奖励，已独立通过的课程仍可继续', () => {
    const pending = resultRunFeedback({ status: 'pending' }, false, true);
    expect(pending).toMatchObject({ credited: true, saved: false });

    const first = resultRunFeedback({ status: 'synced', suspicious: true }, false, true);
    expect(first).toMatchObject({ credited: false, saved: false, retry: true });
    expect(first.message).toContain('未计入通关或排行');
    expect(first.message).toContain('再练一次');

    const replay = resultRunFeedback(
      { status: 'synced', suspicious: true, lessonCleared: true },
      false,
      true,
    );
    expect(replay).toMatchObject({ credited: false, lessonCleared: true, retry: true });
    expect(resultRunFeedback({ status: 'synced' }, false, true)).toMatchObject({
      credited: true,
      saved: true,
      retry: false,
    });
  });

  it('家庭挑战识别已保存但未上榜的成绩；离线待传与原有拒收口径可区分', () => {
    expect(resultRunFeedback({ status: 'synced', suspicious: true }, true, true)).toMatchObject({
      credited: false,
      retry: true,
      message: '本局已保存，未计入挑战通关或排行。按平时的节奏再练一次吧。',
    });
    expect(resultRunFeedback({ status: 'pending' }, true, false).message).toContain('联网后');
    const rejected = resultRunFeedback({ status: 'rejected', reason: 'bad input' }, true, true);
    expect(rejected).toMatchObject({ credited: false, saved: false, retry: true });
    expect(rejected.message).toContain('记录已保存在本机');
  });
});
