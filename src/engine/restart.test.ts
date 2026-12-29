import { describe, expect, it } from 'vitest';
import {
  canOpenRestart,
  canonicalJson,
  extractCreativeDraftTitle,
  formatActivityParamsLabel,
  hasActivityAction,
  hasImeLessonAction,
  hasLessonAction,
  hasRainAction,
  paramsEqual,
  resolveActivityRestartMode,
  resolvePauseDialogState,
} from './restart';

describe('局中重来共享决策与参数比较', () => {
  it('canOpenRestart 拒绝护眼、结算、保存、组合态与 none 活动', () => {
    expect(canOpenRestart({ rest: null, phase: 'run' })).toBe(true);
    expect(canOpenRestart({ rest: null, phase: 'paused' })).toBe(true);
    expect(canOpenRestart({ rest: { ready: true }, phase: 'run' })).toBe(false);
    expect(canOpenRestart({ rest: null, phase: 'run', busy: true })).toBe(false);
    expect(canOpenRestart({ rest: null, phase: 'run', finishing: true })).toBe(false);
    expect(canOpenRestart({ rest: null, phase: 'run', leaving: true })).toBe(false);
    expect(canOpenRestart({ rest: null, phase: 'run', composing: true })).toBe(false);
    expect(canOpenRestart({ rest: null, phase: 'run', restartMode: 'none' })).toBe(false);
    for (const phase of ['done', 'result', 'saving', 'saveError', 'over', 'loading']) {
      expect(canOpenRestart({ rest: null, phase })).toBe(false);
    }
  });

  it('hasLessonAction / hasImeLessonAction / hasRainAction 准确识别无意义操作', () => {
    expect(hasLessonAction({ cursor: 0, errN: 0, wrongsOnCurrent: 0 })).toBe(false);
    expect(hasLessonAction({ cursor: 1, errN: 0, wrongsOnCurrent: 0 })).toBe(true);
    expect(hasLessonAction({ cursor: 0, errN: 1, wrongsOnCurrent: 0 })).toBe(true);
    expect(hasLessonAction({ cursor: 0, errN: 0, wrongsOnCurrent: 1 })).toBe(true);
    expect(hasLessonAction({ cursor: 0, errN: 0, wrongsOnCurrent: 0, hasHintExposed: true })).toBe(
      true,
    );

    expect(hasImeLessonAction({ cursor: 0, wrongsOnCurrent: 0, missedCount: 0 })).toBe(false);
    expect(hasImeLessonAction({ cursor: 0, wrongsOnCurrent: 1 })).toBe(true);
    expect(hasImeLessonAction({ cursor: 2, wrongsOnCurrent: 0 })).toBe(true);
    expect(hasImeLessonAction({ cursor: 0, wrongsOnCurrent: 0, missedCount: 1 })).toBe(true);

    expect(hasRainAction({ elapsed: 0, eventCount: 0, score: 0, missed: 0 })).toBe(false);
    expect(hasRainAction({ elapsed: 200, eventCount: 0, score: 0, missed: 0 })).toBe(true);
    expect(hasRainAction({ elapsed: 0, eventCount: 1, score: 0, missed: 0 })).toBe(true);
    expect(hasRainAction({ elapsed: 0, eventCount: 0, score: 10, missed: 0 })).toBe(true);
    expect(hasRainAction({ elapsed: 0, eventCount: 0, score: 0, missed: 1 })).toBe(true);
  });

  it('resolveActivityRestartMode 与 hasActivityAction 覆盖各类玩法', () => {
    expect(resolveActivityRestartMode(undefined)).toBe('none');
    expect(resolveActivityRestartMode({ scoring: 'none' })).toBe('none');
    expect(resolveActivityRestartMode({ scoring: 'creative' })).toBe('creative');
    expect(resolveActivityRestartMode({ scoring: 'replay' })).toBe('round');
    expect(resolveActivityRestartMode({ scoring: 'replay', restartMode: 'none' })).toBe('none');
    expect(resolveActivityRestartMode({ scoring: 'creative', restartMode: 'round' })).toBe('round');
    for (const scoring of ['creative', 'replay'] as const) {
      const restartMode = resolveActivityRestartMode({ scoring, restartMode: 'round' }, true);
      expect(restartMode).toBe('none');
      expect(canOpenRestart({ rest: null, phase: 'paused', restartMode })).toBe(false);
    }

    expect(hasActivityAction(undefined, null)).toBe(false);
    expect(hasActivityAction(undefined, [])).toBe(false);
    expect(hasActivityAction(undefined, [[120, 's']])).toBe(true);
    expect(hasActivityAction(undefined, { scriptId: 'harbor', steps: [] })).toBe(false);
    expect(hasActivityAction(undefined, { scriptId: 'harbor', steps: [[150, 'go']] })).toBe(true);
    expect(hasActivityAction(undefined, { tempo: 'slow', start: 0, hits: [] })).toBe(false);
    expect(hasActivityAction(undefined, { tempo: 'slow', start: 0, hits: [[500]] })).toBe(true);
    expect(hasActivityAction(undefined, { programs: [], code: '   ' })).toBe(false);
    expect(hasActivityAction(undefined, { programs: ['go'], code: '' })).toBe(true);
    expect(hasActivityAction(undefined, { title: '', text: '  ' })).toBe(false);
    expect(hasActivityAction(undefined, { title: '海岛快报', text: '' })).toBe(true);
    expect(hasActivityAction(undefined, { lines: ['  ', ''] })).toBe(false);
    expect(hasActivityAction(undefined, { lines: ['go 2'] })).toBe(true);
    expect(
      hasActivityAction(undefined, {
        entries: [{ itemId: 'q1', actions: [], hintUsed: false }],
      }),
    ).toBe(false);
    expect(
      hasActivityAction(undefined, {
        entries: [{ itemId: 'q1', actions: [], hintUsed: true }],
      }),
    ).toBe(true);
    expect(
      hasActivityAction({ hasMeaningfulAction: (p) => Array.isArray(p) && p.length > 1 }, [1]),
    ).toBe(false);
  });

  it('extractCreativeDraftTitle 提取草稿摘要', () => {
    expect(extractCreativeDraftTitle(null)).toBeUndefined();
    expect(extractCreativeDraftTitle({ title: '  小八出海记  ', text: '正文' })).toBe('小八出海记');
    expect(extractCreativeDraftTitle({ code: 'paint go 2' })).toBe('paint go 2');
    expect(extractCreativeDraftTitle({ lines: ['go 3', 'turn left'] })).toBe('go 3');
  });

  it('paramsEqual 与 formatActivityParamsLabel 正确识别异键对与参数顺序', () => {
    expect(paramsEqual(['s', 'l'], ['s', 'l'])).toBe(true);
    expect(paramsEqual(['s', 'l'], ['d', 's'])).toBe(false);
    expect(paramsEqual(['s', 'l'], ['l', 's'])).toBe(false);
    expect(paramsEqual({ a: 1, b: 2 }, { b: 2, a: 1 })).toBe(true);
    expect(canonicalJson({ b: 2, a: 1 })).toBe('{"a":1,"b":2}');
    expect(formatActivityParamsLabel('shells', ['s', 'l'])).toBe('S / L');
    expect(formatActivityParamsLabel('shells', ['d', 's'])).toBe('D / S');
    expect(formatActivityParamsLabel('proofread', { layer: 'semantic' })).toBe('语义校对');
    expect(formatActivityParamsLabel('shadow-lab', { guidedSilhouette: 'shell' })).toBe('贝壳影子');
    expect(
      extractCreativeDraftTitle({
        tab: 'author',
        repair: { title: '修好小八', lines: ['go 1'] },
        author: { title: '我的海岛路书', lines: ['go 2'] },
      }),
    ).toBe('我的海岛路书');
    expect(
      extractCreativeDraftTitle({ mode: 'write', id: 'n1', to: 'm2', text: '第一行\n第二行' }),
    ).toBe('第一行 第二行');
    expect(
      extractCreativeDraftTitle({
        thread: 't1',
        pageId: '',
        order: 1,
        text: '很久以前',
        writing: true,
      }),
    ).toBe('很久以前');
  });

  it('resolvePauseDialogState 区分普通暂停与结算失败重试弹窗', () => {
    expect(resolvePauseDialogState({ error: '', hasRetryEvidence: false, timeUp: false })).toEqual({
      isSettlementRetry: false,
      showResume: true,
      showRetry: false,
      heading: '先歇一会儿',
    });

    expect(resolvePauseDialogState({ error: '', hasRetryEvidence: false, timeUp: true })).toEqual({
      isSettlementRetry: false,
      showResume: true,
      showRetry: false,
      heading: '这段时间到了',
    });

    expect(
      resolvePauseDialogState({
        error: '成绩没有存好，点这里重新结算。',
        hasRetryEvidence: true,
        timeUp: false,
      }),
    ).toEqual({
      isSettlementRetry: true,
      showResume: false,
      showRetry: true,
      heading: '成绩还没存好',
    });
  });
});
