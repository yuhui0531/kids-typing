// 「领航员路书」地图构建、逐行回放、不可变版本与回执校验测试。by AI.Coding
import { describe, expect, it } from 'vitest';
import type { ActivityContext, FamilyItem, Json } from '../types';
import {
  activity,
  buildRouteMap,
  getXiaobaDraft,
  isValidRouteMapSpec,
  lineEditDistance,
  readRouteBook,
  readRouteBookReceipt,
  repairHintLine,
  routeBook,
  ROUTE_MAX_ITEMS,
  ROUTE_RECEIPT_MAX_ITEMS,
  suggestRouteLines,
  traceRouteBook,
  XIAOBA_BROKEN_ROUTES,
} from './logic';

const makeItem = (
  id: string,
  memberId: string,
  type: string,
  json: Json,
  familyId = 'fam-1',
  deleted = false,
): FamilyItem => ({
  id,
  familyId,
  memberId,
  type,
  json,
  ver: 1,
  createdAt: 1000,
  updatedAt: 1000,
  deleted,
});

function makeActivityCtx(
  itemsMap: Map<string, FamilyItem>,
  memberId = 'kid-1',
  runId = 'run-1',
  cleared36 = true,
): ActivityContext {
  return {
    cleared: (id) => cleared36 && id === '3-6',
    learnedKeys: [],
    identity: { memberId, runId },
    familyItem: (id) => itemsMap.get(id),
  };
}

describe('buildRouteMap 与三种确定性地图', () => {
  it('starter 与 turn 地图同 seed 确定且在多种子下均可解', () => {
    expect(buildRouteMap(42, 'starter')).toEqual(buildRouteMap(42, 'starter'));
    expect(buildRouteMap(42, 'turn')).toEqual(buildRouteMap(42, 'turn'));

    for (const seed of [0, 1, 2, 3, 7, 19, 99, 1024, 0xffffffff]) {
      const starter = buildRouteMap(seed, 'starter');
      expect(starter.size).toBe(5);
      const starterSol = suggestRouteLines(starter);
      expect(starterSol.length).toBeGreaterThan(0);
      expect(traceRouteBook(starter, starterSol).reachedGoal).toBe(true);

      const turn = buildRouteMap(seed, 'turn');
      expect(turn.size).toBe(6);
      const turnSol = suggestRouteLines(turn);
      expect(turnSol.length).toBeGreaterThanOrEqual(4);
      expect(traceRouteBook(turn, turnSol).reachedGoal).toBe(true);
    }
  });

  it('XIAOBA_BROKEN_ROUTES 全部 4 套草稿都恰好偏航且仅改 1 条即可到港', () => {
    expect(XIAOBA_BROKEN_ROUTES).toHaveLength(4);
    for (const draft of XIAOBA_BROKEN_ROUTES) {
      const island = buildRouteMap(draft.mapSeed, 'fix-xiaoba');
      expect(island.size).toBe(6);
      expect(draft.brokenLines).toHaveLength(4);
      expect(draft.solutionLines).toHaveLength(4);
      expect(getXiaobaDraft(draft.mapSeed).id).toBe(draft.id);

      const brokenTrace = traceRouteBook(island, draft.brokenLines);
      expect(brokenTrace.reachedGoal, draft.id).toBe(false);
      expect(brokenTrace.deviatedLine, draft.id).not.toBeNull();
      expect(brokenTrace.deviatedPose, draft.id).not.toBeNull();

      expect(lineEditDistance(draft.brokenLines, draft.solutionLines)).toBe(1);
      const fixedTrace = traceRouteBook(island, draft.solutionLines);
      expect(fixedTrace.reachedGoal, draft.id).toBe(true);
      expect(fixedTrace.reachedStep, draft.id).toBe(4);
      expect(fixedTrace.deviatedLine, draft.id).toBeNull();
    }
  });

  it('撞礁和转向位置分开，改动多行或恢复正确后不再猜测错误行', () => {
    for (const [i, puzzle] of XIAOBA_BROKEN_ROUTES.entries()) {
      const expected = [2, 0, 2, 2][i]!;
      expect(repairHintLine(puzzle, puzzle.brokenLines)).toBe(expected);
      expect(repairHintLine(puzzle, puzzle.solutionLines)).toBeNull();
      expect(repairHintLine(puzzle, puzzle.brokenLines.slice(1))).toBeNull();
      const edited = [...puzzle.brokenLines];
      edited[expected] = 'turn back';
      expect(repairHintLine(puzzle, edited)).toBe(expected);
      edited[1] = 'go 1';
      expect(repairHintLine(puzzle, edited)).toBeNull();
    }
  });

  it('拒绝非法 mapKind、rulesVer 或越界 mapSeed', () => {
    expect(isValidRouteMapSpec(0, 'starter', 1)).toBe(true);
    expect(isValidRouteMapSpec(-1, 'starter', 1)).toBe(false);
    expect(isValidRouteMapSpec(1.5, 'starter', 1)).toBe(false);
    expect(isValidRouteMapSpec(0, 'unknown', 1)).toBe(false);
    expect(isValidRouteMapSpec(0, 'starter', 2)).toBe(false);
    expect(() => buildRouteMap(0, 'starter', 2)).toThrow(RangeError);
    expect(() => buildRouteMap(0, 'invalid' as 'starter', 1)).toThrow(RangeError);
  });
});

describe('traceRouteBook 逐行回放追踪', () => {
  it('撞水/越界时停止后续行执行并准确报告首个偏航行与坐标', () => {
    const island = buildRouteMap(0, 'fix-xiaoba');
    // start (1,3) facing 0 -> turn right (1) -> go 3 to (4,3) -> turn right (2) -> go 3: (4,4) ok, (4,5) 水！
    const traced = traceRouteBook(island, ['turn right', 'go 3', 'turn right', 'go 3']);
    expect(traced.reachedGoal).toBe(false);
    expect(traced.reachedStep).toBe(3);
    expect(traced.totalLines).toBe(4);
    expect(traced.deviatedLine).toBe(3);
    expect(traced.deviatedPose).toEqual({ x: 4, y: 5, facing: 2 });
    expect(traced.finalPose).toEqual({ x: 4, y: 4, facing: 2 });
    expect(traced.steps.map((s) => s.status)).toEqual(['ok', 'ok', 'ok', 'deviated']);
  });

  it('语法错误或空行在第 1 时间被定位，后续行标记为 skipped', () => {
    const island = buildRouteMap(0, 'starter');
    const traced = traceRouteBook(island, ['go 1', 'fly high', 'go 2']);
    expect(traced.reachedGoal).toBe(false);
    expect(traced.reachedStep).toBe(1);
    expect(traced.deviatedLine).toBe(1);
    expect(traced.deviatedPose).toEqual(traced.steps[0]!.endPose);
    expect(traced.steps.map((s) => s.status)).toEqual(['ok', 'syntax-error', 'skipped']);
  });

  it('未撞水但停在半路或走过终点都算未抵达终点', () => {
    const island = buildRouteMap(0, 'starter'); // straight: (0,2)->(4,2) or L
    // mapSeed 0 -> straight: 0%3===0, start=(0,2) or transformed
    const sol = suggestRouteLines(island);
    const shortTrace = traceRouteBook(island, ['turn back', 'turn back']);
    expect(shortTrace.deviatedLine).toBeNull();
    expect(shortTrace.reachedStep).toBe(2);
    expect(shortTrace.reachedGoal).toBe(false);

    // 走到终点再走回来不算到达终点
    const passAndLeave = traceRouteBook(island, [...sol, 'turn back', 'go 1']);
    expect(passAndLeave.reachedGoal).toBe(false);
  });

  it('支持 jump 与 repeat 指令的完整追踪', () => {
    const island = buildRouteMap(3, 'fix-xiaoba');
    const traced = traceRouteBook(island, ['repeat 2 go', 'turn left', 'go 2', 'jump']);
    expect(traced.reachedGoal).toBe(true);
    expect(traced.reachedStep).toBe(4);
    expect(traced.deviatedLine).toBeNull();
  });
});

describe('活动定义与单人结算校验', () => {
  it('导出符合规范的 activity 与 routeBook 元数据', () => {
    expect(activity).toBe(routeBook);
    expect(activity.id).toBe('route-book');
    expect(activity.scoring).toBe('creative');
    expect(activity.dailyLimit).toBe(20);
    expect(activity.ranked).toBe(false);
    expect(activity.coins.perRun({ score: 0, chars: 10, passed: true })).toBe(0);
    expect(activity.coins.dailyFullCap).toBe(0);
    expect(activity.unlock({ cleared: (id) => id === '3-6', learnedKeys: [] })).toBe(true);
    expect(activity.unlock({ cleared: () => false, learnedKeys: [] })).toBe(false);
    expect(activity.familyItems!.routebook!.maxItems).toBe(ROUTE_MAX_ITEMS);
    expect(activity.familyItems!['routebook-receipt']!.maxItems).toBe(ROUTE_RECEIPT_MAX_ITEMS);
  });

  it('单人可保存到达或未到达终点的路书并正确结算，且校验成员与 runId 归属', () => {
    const island = buildRouteMap(1, 'starter');
    const sol = suggestRouteLines(island);
    const tracedOk = traceRouteBook(island, sol);
    const okJson: Json = {
      kind: 'routebook',
      rootId: 'rb-1',
      rev: 1,
      mapSeed: 1,
      mapKind: 'starter',
      rulesVer: 1,
      title: '我的第一份路书',
      lines: sol,
      mode: 'author',
      outcome: {
        reachedGoal: tracedOk.reachedGoal,
        reachedStep: tracedOk.reachedStep,
        totalLines: tracedOk.totalLines,
      },
    };

    const partialLines = [sol[0]!];
    const partialTrace = traceRouteBook(island, partialLines);
    const partialJson: Json = {
      kind: 'routebook',
      rootId: 'rb-2',
      rev: 1,
      mapSeed: 1,
      mapKind: 'starter',
      rulesVer: 1,
      title: '半程路书探索',
      lines: partialLines,
      mode: 'author',
      outcome: {
        reachedGoal: partialTrace.reachedGoal,
        reachedStep: partialTrace.reachedStep,
        totalLines: partialTrace.totalLines,
      },
    };

    const items = new Map<string, FamilyItem>([
      ['run-ok', makeItem('run-ok', 'kid-1', 'routebook', okJson)],
      ['run-partial', makeItem('run-partial', 'kid-1', 'routebook', partialJson)],
      ['run-other', makeItem('run-other', 'kid-2', 'routebook', okJson)],
      ['run-deleted', makeItem('run-deleted', 'kid-1', 'routebook', okJson, 'fam-1', true)],
    ]);

    const resOk = activity.validateCreation!('run-ok', makeActivityCtx(items, 'kid-1', 'run-ok'));
    expect(resOk).toEqual({
      score: 0,
      chars: sol.join('').replace(/\s/g, '').length,
      passed: true,
    });

    // 未到港的自主作品依然可以合法保存并完成结算，但 passed 为 false（区分保存作品与执行结果）
    const resPartial = activity.validateCreation!(
      'run-partial',
      makeActivityCtx(items, 'kid-1', 'run-partial'),
    );
    expect(resPartial).toEqual({
      score: 0,
      chars: partialLines[0]!.replace(/\s/g, '').length,
      passed: false,
    });

    // 伪造 runId、跨成员、已删除均被拒绝
    expect(
      activity.validateCreation!('run-ok', makeActivityCtx(items, 'kid-1', 'run-other')),
    ).toBeNull();
    expect(
      activity.validateCreation!('run-other', makeActivityCtx(items, 'kid-1', 'run-other')),
    ).toBeNull();
    expect(
      activity.validateCreation!('run-deleted', makeActivityCtx(items, 'kid-1', 'run-deleted')),
    ).toBeNull();
    expect(
      activity.validateCreation!('run-missing', makeActivityCtx(items, 'kid-1', 'run-missing')),
    ).toBeNull();
  });
});

describe('家庭共享条目 routebook 与 routebook-receipt 规则校验', () => {
  const rbRule = activity.familyItems!.routebook!;
  const receiptRule = activity.familyItems!['routebook-receipt']!;

  function ruleCtx(items: Map<string, FamilyItem>, memberId = 'kid-1', previous?: FamilyItem) {
    return {
      id: 'item-new',
      familyId: 'fam-1',
      pin: false,
      memberId,
      previous,
      now: 1000,
      familyItem: (id: string) => {
        const row = items.get(id);
        return row && !row.deleted && row.familyId === 'fam-1' ? row : undefined;
      },
      hasMember: (id: string) => ['kid-1', 'kid-2', 'parent-1'].includes(id),
      records: () => [],
    };
  }

  it('校验 routebook 不可变性、标题/指令限制、outcome 重放一致与目标成员限制', () => {
    const items = new Map<string, FamilyItem>();
    const base = {
      kind: 'routebook',
      rootId: 'rb-root',
      rev: 1,
      mapSeed: 0,
      mapKind: 'fix-xiaoba' as const,
      rulesVer: 1 as const,
      title: '小八到港啦',
      lines: [...XIAOBA_BROKEN_ROUTES[0]!.solutionLines],
      mode: 'repair' as const,
      repairedFrom: [...XIAOBA_BROKEN_ROUTES[0]!.brokenLines],
      targetMemberId: 'kid-2',
      outcome: { reachedGoal: true, reachedStep: 4, totalLines: 4 },
    };

    expect(readRouteBook(base)).toBeDefined();
    expect(rbRule.validate(base, ruleCtx(items, 'kid-1'))).toBe(true);
    // 不可变：有 previous 时拒绝覆盖
    expect(
      rbRule.validate(
        base,
        ruleCtx(items, 'kid-1', makeItem('item-new', 'kid-1', 'routebook', base)),
      ),
    ).toBe(false);
    // 标题空或超 30 字拒绝
    expect(rbRule.validate({ ...base, title: '   ' }, ruleCtx(items))).toBe(false);
    expect(rbRule.validate({ ...base, title: '一'.repeat(31) }, ruleCtx(items))).toBe(false);
    // 指令行数 0 或 >16 或含语法错误拒绝
    expect(rbRule.validate({ ...base, lines: [] }, ruleCtx(items))).toBe(false);
    expect(
      rbRule.validate(
        { ...base, mode: 'author', repairedFrom: undefined, lines: Array(17).fill('go 1') },
        ruleCtx(items),
      ),
    ).toBe(false);
    expect(
      rbRule.validate(
        { ...base, lines: ['turn right', 'go 3', 'bad cmd', 'go 3'] },
        ruleCtx(items),
      ),
    ).toBe(false);
    // 伪造 outcome 拒绝
    expect(
      rbRule.validate(
        { ...base, outcome: { reachedGoal: false, reachedStep: 4, totalLines: 4 } },
        ruleCtx(items),
      ),
    ).toBe(false);
    expect(
      rbRule.validate(
        { ...base, outcome: { reachedGoal: true, reachedStep: 3, totalLines: 4 } },
        ruleCtx(items),
      ),
    ).toBe(false);
    // 目标成员不能是自己或家庭外成员
    expect(rbRule.validate({ ...base, targetMemberId: 'kid-1' }, ruleCtx(items))).toBe(false);
    expect(rbRule.validate({ ...base, targetMemberId: 'outsider' }, ruleCtx(items))).toBe(false);
    // 无目标成员（单人）完全允许
    const { targetMemberId: _, ...solo } = base;
    expect(rbRule.validate(solo, ruleCtx(items))).toBe(true);
  });

  it('mode=repair 严格要求原路书未到港、新路书到港且只修改 1–2 行', () => {
    const items = new Map<string, FamilyItem>();
    const repairBase = {
      kind: 'routebook',
      rootId: 'rb-repair',
      rev: 1,
      mapSeed: 0,
      mapKind: 'fix-xiaoba' as const,
      rulesVer: 1 as const,
      title: '修好小八的路书',
      lines: [...XIAOBA_BROKEN_ROUTES[0]!.solutionLines],
      mode: 'repair' as const,
      repairedFrom: [...XIAOBA_BROKEN_ROUTES[0]!.brokenLines],
      outcome: { reachedGoal: true, reachedStep: 4, totalLines: 4 },
    };

    expect(rbRule.validate(repairBase, ruleCtx(items))).toBe(true);
    // 原路书本来就到港（故意从好改好），拒绝！
    expect(
      rbRule.validate(
        { ...repairBase, repairedFrom: [...XIAOBA_BROKEN_ROUTES[0]!.solutionLines] },
        ruleCtx(items),
      ),
    ).toBe(false);
    // 修改后仍未到港，拒绝！
    expect(
      rbRule.validate(
        {
          ...repairBase,
          lines: [...XIAOBA_BROKEN_ROUTES[0]!.brokenLines],
          outcome: { reachedGoal: false, reachedStep: 3, totalLines: 4 },
        },
        ruleCtx(items),
      ),
    ).toBe(false);
    // 重写超过 2 行（改了 3 行），拒绝！
    expect(
      rbRule.validate(
        {
          ...repairBase,
          repairedFrom: ['go 1', 'go 1', 'go 1', 'go 1'],
        },
        ruleCtx(items),
      ),
    ).toBe(false);
    // 修改 2 行且修复到港，允许
    expect(
      rbRule.validate(
        {
          ...repairBase,
          repairedFrom: ['turn left', 'go 3', 'turn right', 'go 3'],
        },
        ruleCtx(items),
      ),
    ).toBe(true);
  });

  it('routebook-receipt 绑定不可变版本快照，作者发布 v2 后旧回执仍绑定 v1', () => {
    const v1Json: Json = {
      kind: 'routebook',
      rootId: 'root-a',
      rev: 1,
      mapSeed: 2,
      mapKind: 'starter',
      rulesVer: 1,
      title: '第一版海港路书',
      lines: ['go 1'],
      mode: 'author',
      outcome: {
        reachedGoal: false,
        reachedStep: 1,
        totalLines: 1,
      },
    };
    const island2 = buildRouteMap(2, 'starter');
    const v2Sol = suggestRouteLines(island2);
    const v2Trace = traceRouteBook(island2, v2Sol);
    const v2Json: Json = {
      kind: 'routebook',
      rootId: 'root-a',
      rev: 2,
      mapSeed: 2,
      mapKind: 'starter',
      rulesVer: 1,
      title: '第二版海港路书',
      lines: v2Sol,
      mode: 'author',
      outcome: {
        reachedGoal: v2Trace.reachedGoal,
        reachedStep: v2Trace.reachedStep,
        totalLines: v2Trace.totalLines,
      },
    };

    const items = new Map<string, FamilyItem>([
      ['root-a-v1', makeItem('root-a-v1', 'kid-1', 'routebook', v1Json)],
      ['root-a-v2', makeItem('root-a-v2', 'kid-1', 'routebook', v2Json)],
      ['other-fam-v1', makeItem('other-fam-v1', 'outsider', 'routebook', v1Json, 'fam-2')],
    ]);

    const v1Receipt = {
      kind: 'routebook-receipt' as const,
      routeItemId: 'root-a-v1',
      rootId: 'root-a',
      routeRev: 1,
      authorId: 'kid-1',
      followedLines: ['go 1'],
      reachedGoal: false,
      reachedStep: 1,
      note: '我照着走了第一步，前面还可以继续写！',
    };

    expect(readRouteBookReceipt(v1Receipt)).toBeDefined();
    // 收件人 kid-2 验证通过（即使 v2 已经发布，v1 回执仍有效）
    expect(receiptRule.validate(v1Receipt, ruleCtx(items, 'kid-2'))).toBe(true);
    // 作者不能给自己发回执
    expect(receiptRule.validate(v1Receipt, ruleCtx(items, 'kid-1'))).toBe(false);
    // 不可变：已有 previous 拒绝覆盖
    expect(
      receiptRule.validate(
        v1Receipt,
        ruleCtx(items, 'kid-2', makeItem('item-new', 'kid-2', 'routebook-receipt', v1Receipt)),
      ),
    ).toBe(false);
    // 篡改 followedLines 拒绝
    expect(
      receiptRule.validate({ ...v1Receipt, followedLines: ['go 2'] }, ruleCtx(items, 'kid-2')),
    ).toBe(false);
    // 篡改 reachedGoal 拒绝
    expect(receiptRule.validate({ ...v1Receipt, reachedGoal: true }, ruleCtx(items, 'kid-2'))).toBe(
      false,
    );
    // 混用 v1 itemId 与 v2 rev 拒绝
    expect(receiptRule.validate({ ...v1Receipt, routeRev: 2 }, ruleCtx(items, 'kid-2'))).toBe(
      false,
    );
    // 跨家庭条目拒绝
    expect(
      receiptRule.validate(
        { ...v1Receipt, routeItemId: 'other-fam-v1', authorId: 'outsider' },
        ruleCtx(items, 'kid-2'),
      ),
    ).toBe(false);
    // note 超过 60 字拒绝
    expect(
      receiptRule.validate({ ...v1Receipt, note: '字'.repeat(61) }, ruleCtx(items, 'kid-2')),
    ).toBe(false);

    // 校验收件人发回执也可作为活动作品结算
    items.set('run-receipt', makeItem('run-receipt', 'kid-2', 'routebook-receipt', v1Receipt));
    expect(
      activity.validateCreation!('run-receipt', makeActivityCtx(items, 'kid-2', 'run-receipt')),
    ).toEqual({
      score: 0,
      chars: 'go1'.length + [...v1Receipt.note].length,
      passed: false,
    });
  });

  it('三成员家庭中定向路书仅允许指定收件人回执，全家人路书允许其他成员各自回执', () => {
    const items = new Map<string, FamilyItem>();
    const targetedBook = {
      kind: 'routebook',
      rootId: 'rb-target',
      rev: 1,
      mapSeed: 0,
      mapKind: 'starter' as const,
      rulesVer: 1 as const,
      title: '给 B 的路书',
      lines: ['go 2', 'turn right', 'go 2'],
      mode: 'author' as const,
      targetMemberId: 'kid-2',
      outcome: { reachedGoal: false, reachedStep: 2, totalLines: 3 },
    };
    const familyBook = {
      kind: 'routebook',
      rootId: 'rb-family',
      rev: 1,
      mapSeed: 0,
      mapKind: 'starter' as const,
      rulesVer: 1 as const,
      title: '全家都能走',
      lines: ['go 2', 'turn right', 'go 2'],
      mode: 'author' as const,
      outcome: { reachedGoal: false, reachedStep: 2, totalLines: 3 },
    };
    items.set('rb-to-b', makeItem('rb-to-b', 'kid-1', 'routebook', targetedBook));
    items.set('rb-to-all', makeItem('rb-to-all', 'kid-1', 'routebook', familyBook));

    const receiptForB = {
      kind: 'routebook-receipt',
      routeItemId: 'rb-to-b',
      rootId: 'rb-target',
      routeRev: 1,
      authorId: 'kid-1',
      followedLines: targetedBook.lines,
      reachedGoal: false,
      reachedStep: 2,
      note: '我来试试',
    };
    // C 不能替 B 回执定向路书，B 可以回执
    expect(receiptRule.validate(receiptForB, ruleCtx(items, 'kid-3'))).toBe(false);
    expect(receiptRule.validate(receiptForB, ruleCtx(items, 'kid-2'))).toBe(true);

    // 全家路书允许 B 和 C 各自回执
    const receiptForAll = {
      ...receiptForB,
      routeItemId: 'rb-to-all',
      rootId: 'rb-family',
    };
    expect(receiptRule.validate(receiptForAll, ruleCtx(items, 'kid-2'))).toBe(true);
    expect(receiptRule.validate(receiptForAll, ruleCtx(items, 'kid-3'))).toBe(true);
  });
});
