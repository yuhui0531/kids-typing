// 海风校对员：题库完整性、早期解锁、已学键过滤、错因分类与严格重放测试。
import { describe, expect, it } from 'vitest';
import { LESSONS } from '../../content/lessons';
import { PROOFREAD_BY_ID, PROOFREAD_ITEMS } from '../../content/packs/proofread';
import { checkActivityEvidence } from '../index';
import { ACTIVITY_MAX_BYTES, type Json, type UnlockCtx } from '../types';
import {
  appendProofreadAction,
  availableProofreadItems,
  buildProofread,
  classifyProofreadAttempt,
  describeLayerAvailability,
  evaluateProofreadEvidence,
  evaluateProofreadRecord,
  hasProofreadMeaningfulAction,
  MAX_ACTIONS_PER_ENTRY,
  PROOFREAD_MS,
  proofread,
  proofreadParamsFor,
  verifyProofread,
  type ProofreadAction,
  type ProofreadEntry,
} from './logic';

function ctxAtLesson(lessonId: string): UnlockCtx {
  const idx = LESSONS.findIndex((l) => l.id === lessonId);
  if (idx < 0) throw new Error(`Unknown lesson ${lessonId}`);
  const cleared = new Set(LESSONS.slice(0, idx + 1).map((l) => l.id));
  return {
    cleared: (id) => cleared.has(id),
    learnedKeys: LESSONS[idx]!.learned,
  };
}

describe('海风校对员题库', () => {
  it('三个层次各至少 6 题，总计 >= 18 题，ID 唯一且每题恰有一处明确差异', () => {
    const byLayer = {
      quantity: PROOFREAD_ITEMS.filter((i) => i.layer === 'quantity'),
      label: PROOFREAD_ITEMS.filter((i) => i.layer === 'label'),
      semantic: PROOFREAD_ITEMS.filter((i) => i.layer === 'semantic'),
    };
    expect(byLayer.quantity.length).toBeGreaterThanOrEqual(6);
    expect(byLayer.label.length).toBeGreaterThanOrEqual(6);
    expect(byLayer.semantic.length).toBeGreaterThanOrEqual(6);
    expect(PROOFREAD_ITEMS.length).toBeGreaterThanOrEqual(18);
    expect(PROOFREAD_BY_ID.size).toBe(PROOFREAD_ITEMS.length);

    for (const item of PROOFREAD_ITEMS) {
      expect(item.fields).toHaveLength(3);
      const diffs = item.fields.filter((f) => f.isDiff);
      expect(diffs).toHaveLength(1);
      const diff = diffs[0]!;
      expect(diff.id).toBe(item.diffFieldId);
      expect(diff.docValue).toBe(item.wrongValue);
      expect(diff.expectedValue).toBe(item.expectedValue);
      expect(diff.sourceValue).toBe(item.expectedValue);
      expect(diff.docValue).not.toBe(diff.expectedValue);

      for (const f of item.fields.filter((x) => !x.isDiff)) {
        expect(f.docValue).toBe(f.sourceValue);
        expect(f.expectedValue).toBe(f.sourceValue);
      }

      if (item.layer === 'semantic') {
        expect(item.requiresIme).toBe(true);
        const stripPunct = (s: string) => s.replace(/[，。！？、；：“”‘’\s]/g, '');
        expect(stripPunct(item.wrongValue)).not.toBe(stripPunct(item.expectedValue));
      } else {
        const expectedUnique = [...new Set([...item.expectedValue])];
        expect([...item.requiredKeys].sort()).toEqual(expectedUnique.sort());
      }
    }

    // 覆盖提示要求的关键示例
    const expectedValues = new Set(PROOFREAD_ITEMS.map((i) => i.expectedValue));
    for (const sample of [
      '3',
      'pear',
      'fish',
      'dock a',
      'ship',
      'sand',
      'port',
      '还没到港',
      '暂停出海',
      '是甜的',
      '晚上亮灯',
      '东码头',
      '不用带伞',
    ]) {
      expect(expectedValues.has(sample)).toBe(true);
    }
  });
});

describe('海风校对员解锁、抽题与退回说明', () => {
  it('按实际已学键早早开放，不阻塞到 3-6；逐题检查数字、字母和 10-1 解锁', () => {
    const ctx11 = ctxAtLesson('1-1');
    const ctx15 = ctxAtLesson('1-5');
    const ctx51 = ctxAtLesson('5-1');
    const ctx52 = ctxAtLesson('5-2');
    const ctx101 = ctxAtLesson('10-1');

    expect(proofread.unlock(ctx11)).toBe(false);
    expect(proofread.unlock(ctx15)).toBe(true);
    expect(availableProofreadItems(ctx15, 'quantity')).toHaveLength(0);
    expect(availableProofreadItems(ctx15, 'label').length).toBeGreaterThanOrEqual(2);
    expect(availableProofreadItems(ctx15, 'semantic')).toHaveLength(0);

    // 5-1 只学了 4 5 6 7，不能出现需要 3 或 8 的题
    const qty51 = availableProofreadItems(ctx51, 'quantity');
    expect(qty51.length).toBeGreaterThanOrEqual(3);
    expect(qty51.every((item) => item.requiredKeys.every((k) => '4567'.includes(k)))).toBe(true);
    expect(qty51.some((item) => item.id === 'qty-pear-3')).toBe(false);

    // 5-2 学了 3 和 8 后即可抽到 3 和 8 的题目
    const qty52 = availableProofreadItems(ctx52, 'quantity');
    expect(qty52.some((item) => item.id === 'qty-pear-3')).toBe(true);
    expect(qty52.some((item) => item.id === 'qty-crate-8')).toBe(true);

    // 中文词义层必须通关 10-1
    expect(availableProofreadItems(ctx52, 'semantic')).toHaveLength(0);
    expect(availableProofreadItems(ctx101, 'semantic').length).toBeGreaterThanOrEqual(6);
  });

  it('同种子确定抽题；仅 2 题可用时抽 2 题；请求未解锁层次时自动退回并附带解锁说明', () => {
    const ctx15 = ctxAtLesson('1-5');
    const t1 = buildProofread(42, { layer: 'auto' }, ctx15)!;
    const t2 = buildProofread(42, { layer: 'auto' }, ctx15)!;
    expect(t1).toEqual(t2);
    expect(t1.activeLayer).toBe('label');
    expect(t1.items).toHaveLength(3);

    // 仅学了 2 个数字键时抽 2 题
    const twoQtyCtx: UnlockCtx = { cleared: () => false, learnedKeys: ['3', '8'] };
    expect(proofread.unlock(twoQtyCtx)).toBe(true);
    const twoTask = buildProofread(7, { layer: 'quantity' }, twoQtyCtx)!;
    expect(twoTask.items).toHaveLength(2);
    expect(twoTask.items.map((i) => i.id).sort()).toEqual(['qty-crate-8', 'qty-pear-3']);

    // 1-5 玩家请求 semantic 时退回 label 且给出 10-1 解锁说明
    const fallbackSem = buildProofread(7, { layer: 'semantic' }, ctx15)!;
    expect(fallbackSem.activeLayer).toBe('label');
    expect(fallbackSem.fallbackNotice).toContain('10-1');

    // 1-5 玩家请求 quantity 时退回 label 且给出 5-1 / 缺键说明
    const fallbackQty = buildProofread(7, { layer: 'quantity' }, ctx15)!;
    expect(fallbackQty.activeLayer).toBe('label');
    expect(fallbackQty.fallbackNotice).toContain('5-1');

    const qtyAvail = describeLayerAvailability('quantity', ctx15);
    expect(qtyAvail.unlocked).toBe(false);
    expect(qtyAvail.missingKeys.length).toBeGreaterThan(0);

    // 不足 2 题或非法参数拒绝构建
    expect(
      buildProofread(1, { layer: 'auto' }, { cleared: () => false, learnedKeys: ['3'] }),
    ).toBeNull();
    expect(buildProofread(1, { layer: 'invalid' }, ctx15)).toBeNull();
    expect(proofreadParamsFor(ctxAtLesson('10-1'))).toEqual({ layer: 'semantic' });
    expect(proofreadParamsFor(ctxAtLesson('5-1'))).toEqual({ layer: 'quantity' });
    expect(proofreadParamsFor(ctx15)).toEqual({ layer: 'label' });
  });
});

describe('海风校对员错误分类与重放校验', () => {
  it('区分找错位置、找对但输错（含拼音未上屏与选错字）和改对含义', () => {
    const qtyItem = PROOFREAD_BY_ID.get('qty-pear-3')!;
    expect(classifyProofreadAttempt(qtyItem, 'item')).toMatchObject({ kind: 'wrong-field' });
    expect(classifyProofreadAttempt(qtyItem, 'qty')).toMatchObject({ kind: 'field-found' });
    expect(classifyProofreadAttempt(qtyItem, 'qty', '9')).toMatchObject({
      kind: 'wrong-value',
      subkind: 'wrong-text',
    });
    expect(classifyProofreadAttempt(qtyItem, 'qty', '3')).toMatchObject({ kind: 'fixed' });

    const semItem = PROOFREAD_BY_ID.get('sem-arrived')!;
    expect(classifyProofreadAttempt(semItem, 'ship')).toMatchObject({ kind: 'wrong-field' });
    expect(classifyProofreadAttempt(semItem, 'status', 'haimeidaogang')).toMatchObject({
      kind: 'wrong-value',
      subkind: 'uncommitted-pinyin',
    });
    expect(classifyProofreadAttempt(semItem, 'status', '已经到港')).toMatchObject({
      kind: 'wrong-value',
      subkind: 'unchanged',
    });
    expect(classifyProofreadAttempt(semItem, 'status', '还没到港。')).toMatchObject({
      kind: 'wrong-value',
      subkind: 'wrong-hanzi',
    });
    expect(classifyProofreadAttempt(semItem, 'status', '还没到港')).toMatchObject({
      kind: 'fixed',
    });
  });

  it('严格重放提交证据，支持 H 徽章统计与 E 学习结果判定', () => {
    const ctx = ctxAtLesson('10-1');
    const task = buildProofread(99, { layer: 'semantic' }, ctx)!;
    const entries: ProofreadEntry[] = task.items.map((item, idx) => {
      const base = (idx + 1) * 1000;
      const otherField = item.fields.find((f) => !f.isDiff)!;
      if (idx === 0) {
        return {
          itemId: item.id,
          actions: [
            { at: base, fieldId: otherField.id, kind: 'pick' },
            { at: base + 200, fieldId: item.diffFieldId, kind: 'pick' },
            { at: base + 400, fieldId: item.diffFieldId, kind: 'submit', value: 'pinyin' },
            {
              at: base + 700,
              fieldId: item.diffFieldId,
              kind: 'submit',
              value: item.expectedValue,
            },
          ],
          hintUsed: false,
        };
      }
      return {
        itemId: item.id,
        actions: [
          { at: base, fieldId: item.diffFieldId, kind: 'pick' },
          { at: base + 300, fieldId: item.diffFieldId, kind: 'submit', value: item.expectedValue },
        ],
        hintUsed: false,
      };
    });

    const evalRes = evaluateProofreadEvidence(task, { entries }, 5000)!;
    expect(evalRes.done).toBe(true);
    expect(evalRes.passed).toBe(true);
    expect(evalRes.fixedCount).toBe(3);
    expect(evalRes.fixedSemanticIds).toEqual(task.items.map((i) => i.id));
    expect(evalRes.wrongFieldTotal).toBe(1);
    expect(evalRes.wrongValueTotal).toBe(1);
    expect(evalRes.uncommittedPinyinTotal).toBe(1);
    expect(evalRes.learningOutcome).toBe('independent');

    const verified = verifyProofread(task, { entries }, 5000)!;
    expect(verified).toEqual({
      score: evalRes.score,
      chars: task.items.reduce((s, i) => s + [...i.expectedValue].length, 0),
      passed: true,
    });

    // 若前置曝光表显示做过引导、且本轮新变式均未曝光过，则升级为 transfer
    const otherId = PROOFREAD_ITEMS.find(
      (i) => i.layer === 'semantic' && !task.items.some((t) => t.id === i.id),
    )!.id;
    const transferEval = evaluateProofreadEvidence(task, { entries }, 5000, {
      [otherId]: { guidedDone: true },
    })!;
    expect(transferEval.learningOutcome).toBe('transfer');

    // 若本轮使用了提示，即使有前置曝光也只能是 guided
    const guidedEntries = entries.map((e, i) => (i === 0 ? { ...e, hintUsed: true } : e));
    const guidedEval = evaluateProofreadEvidence(task, { entries: guidedEntries }, 5000, {
      [otherId]: { guidedDone: true },
    })!;
    expect(guidedEval.learningOutcome).toBe('guided');
    expect(guidedEval.hintUsedCount).toBe(1);

    // 复用 evaluateProofreadRecord 供 H 徽章统计
    const recEval = evaluateProofreadRecord({
      activityVer: 1,
      seed: 99,
      params: { layer: 'semantic' },
      payload: { entries } as unknown as Json,
    });
    expect(recEval?.fixedSemanticIds).toHaveLength(3);
  });

  it('拒绝非法或伪造证据、未完成提前结算，以及正确判定超时与重来有意义操作', () => {
    const ctx = ctxAtLesson('5-4');
    const task = buildProofread(12, { layer: 'quantity' }, ctx)!;
    const first = task.items[0]!;

    // 提前未做完返回 null
    expect(
      verifyProofread(
        task,
        {
          entries: [
            {
              itemId: first.id,
              actions: [
                { at: 500, fieldId: first.diffFieldId, kind: 'submit', value: first.expectedValue },
              ],
            },
          ],
        },
        1000,
      ),
    ).toBeNull();

    // 时间戳超界或倒退拒绝
    expect(
      evaluateProofreadEvidence(
        task,
        {
          entries: [
            {
              itemId: first.id,
              actions: [{ at: 2000, fieldId: first.diffFieldId, kind: 'pick' }],
            },
          ],
        },
        1000,
      ),
    ).toBeNull();

    // 未学键篡改任务快照拒绝
    const illegalTask = { ...task, learnedKeys: [] as string[] };
    expect(evaluateProofreadEvidence(illegalTask, { entries: [] }, 1000)).toBeNull();

    // 超时已改对 2 题可通过，改对 1 题不通过
    const twoDone: ProofreadEntry[] = task.items.slice(0, 2).map((item, idx) => ({
      itemId: item.id,
      actions: [
        {
          at: (idx + 1) * 1000,
          fieldId: item.diffFieldId,
          kind: 'submit',
          value: item.expectedValue,
        },
      ],
    }));
    expect(verifyProofread(task, { entries: twoDone }, PROOFREAD_MS)?.passed).toBe(true);
    expect(verifyProofread(task, { entries: twoDone.slice(0, 1) }, PROOFREAD_MS)?.passed).toBe(
      false,
    );

    // hasProofreadMeaningfulAction & activity.restartMode
    expect(proofread.restartMode).toBe('round');
    expect(proofread.hasMeaningfulAction?.(null)).toBe(false);
    expect(hasProofreadMeaningfulAction(null)).toBe(false);
    expect(hasProofreadMeaningfulAction({ entries: [{ itemId: first.id, actions: [] }] })).toBe(
      false,
    );
    expect(
      proofread.hasMeaningfulAction?.({
        entries: [{ itemId: first.id, actions: [], hintUsed: true }],
      } as unknown as Json),
    ).toBe(true);
  });

  it('单题反复尝试超过 40 个动作后仍可压缩保留并正常结算', () => {
    const ctx = ctxAtLesson('5-4');
    const task = buildProofread(12, { layer: 'quantity' }, ctx)!;
    const item = task.items[0]!;
    const wrongField = item.fields.find((f) => f.id !== item.diffFieldId)!;

    let actions: ProofreadAction[] = [{ at: 100, fieldId: item.diffFieldId, kind: 'pick' }];
    for (let i = 1; i <= 42; i++) {
      actions = appendProofreadAction(
        actions,
        { at: 100 + i * 10, fieldId: wrongField.id, kind: 'pick' },
        item.diffFieldId,
      );
    }
    actions = appendProofreadAction(
      actions,
      { at: 700, fieldId: item.diffFieldId, kind: 'submit', value: item.expectedValue },
      item.diffFieldId,
    );
    expect(actions.length).toBeLessThanOrEqual(MAX_ACTIONS_PER_ENTRY);

    const restEntries: ProofreadEntry[] = task.items.slice(1).map((it, idx) => ({
      itemId: it.id,
      actions: [
        { at: 800 + idx * 50, fieldId: it.diffFieldId, kind: 'submit', value: it.expectedValue },
      ],
    }));
    const evalRes = verifyProofread(
      task,
      { entries: [{ itemId: item.id, actions }, ...restEntries] },
      1200,
    );
    expect(evalRes).not.toBeNull();
    expect(evalRes?.passed).toBe(true);

    // 三题各 41 次长字符串错误提交、最后全部改对，仍能通过公共结算入口 checkActivityEvidence（<= 8192 字节）
    const heavyEntries: ProofreadEntry[] = task.items.map((it, idx) => {
      let acts: ProofreadAction[] = [
        { at: 100 + idx * 1000, fieldId: it.diffFieldId, kind: 'pick' },
      ];
      for (let i = 1; i <= 41; i++) {
        acts = appendProofreadAction(
          acts,
          {
            at: 100 + idx * 1000 + i * 10,
            fieldId: it.diffFieldId,
            kind: 'submit',
            value: '错误的很长输入'.repeat(6),
          },
          it.diffFieldId,
        );
      }
      acts = appendProofreadAction(
        acts,
        {
          at: 900 + idx * 1000,
          fieldId: it.diffFieldId,
          kind: 'submit',
          value: it.expectedValue,
        },
        it.diffFieldId,
      );
      return { itemId: it.id, actions: acts };
    });
    const heavyPayload = { entries: heavyEntries, itemIds: task.items.map((it) => it.id) };
    expect(new TextEncoder().encode(JSON.stringify(heavyPayload)).byteLength).toBeLessThan(
      ACTIVITY_MAX_BYTES,
    );
    const settled = checkActivityEvidence(
      proofread,
      {
        activityVer: 1,
        seed: 12,
        params: { layer: 'quantity' },
        payload: heavyPayload as unknown as Json,
      },
      5000,
      { ...ctx, familyItem: () => undefined },
    );
    expect(settled).not.toBeNull();
    expect(settled?.result.passed).toBe(true);
  });
});
