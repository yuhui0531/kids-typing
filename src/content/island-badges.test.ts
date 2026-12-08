import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import { buildShells, SHELL_MS } from '../activities/shells/logic';
import type { FamilyItem } from '../activities/types';
import { BADGES } from './badges';
import {
  BADGE_STORIES,
  evaluateIslandBadges,
  getBadgeStory,
  ISLAND_BADGES,
  ISLAND_BADGE_IDS,
  type IslandBadgeSession,
} from './island-badges';
import IslandBadgeArt from '../ui/components/IslandBadgeArt.svelte';
import BadgeShowcase from '../ui/components/BadgeShowcase.svelte';
import BadgePostcard from '../ui/components/BadgePostcard.svelte';
import NewBadges from '../ui/components/NewBadges.svelte';

function makeValidShellPayload(seed = 101, params: [string, string] = ['f', 'j']) {
  const task = buildShells(seed, params, params)!;
  const payload = task.targets.map((key, index) => [100 + index * 120, key]);
  return { seed, params, payload };
}

function makeShadowSession(
  overrides: Partial<IslandBadgeSession> & {
    predict?: Record<string, unknown>;
    explore?: Record<string, unknown>;
    challenge?: Record<string, unknown>;
    params?: Record<string, unknown>;
  } = {},
): IslandBadgeSession {
  const {
    predict = { question: 'nearer', firstChoice: 'bigger', resolved: true },
    explore = {
      startPos: 5,
      steps: [
        [100, 'f'],
        [250, 'j'],
        [400, 'j'],
      ],
    },
    challenge = {
      variantId: 'shadow:shell:s7:t3',
      startPos: 7,
      targetPos: 3,
      steps: [
        [500, 'f'],
        [650, 'f'],
        [800, 'f'],
        [950, 'f'],
      ],
      hintUsed: false,
      confirmedAt: 1100,
    },
    params = { guidedSilhouette: 'fish', challengeVariantId: 'shadow:shell:s7:t3' },
    ...rest
  } = overrides;

  return {
    profileId: 'child-1',
    kind: 'activity',
    refId: 'shadow-lab',
    startedAt: 1000,
    durationMs: 2000,
    complete: true,
    activityPassed: true,
    activity: {
      activityVer: 1,
      seed: 1,
      params,
      payload: { predict, explore, challenge },
    },
    ...rest,
  };
}

function makeProofreadSession(
  entries: Record<string, unknown>[],
  overrides: Partial<IslandBadgeSession> = {},
): IslandBadgeSession {
  return {
    profileId: 'child-1',
    kind: 'activity',
    refId: 'proofread',
    startedAt: 1000,
    durationMs: 5000,
    complete: true,
    activityPassed: true,
    activity: {
      activityVer: 1,
      seed: 1,
      params: { layer: 'quantity' },
      payload: { entries },
    },
    ...overrides,
  };
}

function makeRouteItem(
  json: Record<string, unknown>,
  overrides: Partial<FamilyItem> = {},
): FamilyItem {
  return {
    id: 'rb-1',
    familyId: 'fam-1',
    memberId: 'child-1',
    type: 'routebook',
    json: json as FamilyItem['json'],
    ver: 1,
    createdAt: 1000,
    updatedAt: 1000,
    deleted: false,
    ...overrides,
  };
}

describe('island-badges 定义与故事', () => {
  it('8 枚海岛徽章 ID 唯一且完整，文案真实可读', () => {
    expect(ISLAND_BADGES).toHaveLength(8);
    expect(new Set(ISLAND_BADGES.map((b) => b.id)).size).toBe(8);
    expect(ISLAND_BADGES.map((b) => b.id)).toEqual([...ISLAND_BADGE_IDS]);
    for (const badge of ISLAND_BADGES) {
      expect(badge.title.length).toBeGreaterThan(0);
      expect(badge.how.length).toBeGreaterThan(0);
      expect(badge.storyTemplate.length).toBeGreaterThan(0);
      expect(BADGE_STORIES[badge.id]).toBe(badge.storyTemplate);
      expect(getBadgeStory(badge.id)).toBe(badge.storyTemplate);
    }
  });

  it('老勋章与图鉴藏品故事不包含未经证明的“没看键盘/盲打”夸大描述', () => {
    for (const b of BADGES) {
      const story = getBadgeStory(b.id);
      expect(story.length).toBeGreaterThan(0);
      expect(story).not.toMatch(/没低头|盲打|闭眼/);
    }
    expect(getBadgeStory('shell:f')).toContain('F');
    expect(getBadgeStory('fish:clownfish')).toContain('深海');
    expect(getBadgeStory('coral:1-1')).toContain('1-1');
  });
});

describe('逐枚海岛徽章判定（正例与反例）', () => {
  it('1. island-shell-postman：重放收齐一盒与老记录补发正例，未完成/可疑/伪造载荷反例', () => {
    const validShell = makeValidShellPayload();
    expect(
      evaluateIslandBadges({
        memberId: 'child-1',
        sessions: [
          {
            profileId: 'child-1',
            kind: 'activity',
            refId: 'shells',
            complete: true,
            durationMs: 4000,
            activityPassed: true,
            activity: { activityVer: 2, ...validShell },
          },
        ],
        familyItems: [],
      }),
    ).toContain('island-shell-postman');

    // 老用户历史记录（无完整 payload 但标记已通过）可补发
    expect(
      evaluateIslandBadges({
        memberId: 'child-1',
        sessions: [
          {
            profileId: 'child-1',
            kind: 'activity',
            refId: 'shells',
            complete: true,
            activityPassed: true,
          },
        ],
        familyItems: [],
      }),
    ).toContain('island-shell-postman');

    // 反例：只打开未完成 / 中途重来 / 可疑 / 伪造 activityPassed 但 payload 不满一盒
    expect(
      evaluateIslandBadges({
        memberId: 'child-1',
        sessions: [
          {
            profileId: 'child-1',
            kind: 'activity',
            refId: 'shells',
            complete: false,
            activityPassed: true,
          },
          {
            profileId: 'child-1',
            kind: 'activity',
            refId: 'shells',
            complete: true,
            suspicious: true,
            activityPassed: true,
          },
          {
            profileId: 'child-1',
            kind: 'activity',
            refId: 'shells',
            complete: true,
            durationMs: SHELL_MS,
            activityPassed: true,
            activity: {
              activityVer: 2,
              seed: 101,
              params: ['f', 'j'],
              payload: [[100, 'f']],
            },
          },
        ],
        familyItems: [],
      }),
    ).not.toContain('island-shell-postman');
  });

  it('2. island-explorer：3 种不同单人出海或邮局累计正例，重复/纯浏览反例', () => {
    expect(
      evaluateIslandBadges({
        memberId: 'child-1',
        sessions: [
          { profileId: 'child-1', kind: 'activity', refId: 'shells', complete: true },
          { profileId: 'child-1', kind: 'activity', refId: 'dive', complete: true },
          {
            profileId: 'child-1',
            kind: 'drill',
            refId: 'postcard-v1',
            complete: true,
            postcard: {},
          },
        ],
        familyItems: [],
      }),
    ).toContain('island-explorer');

    // 反例：同一活动重复 3 次 + 纯浏览 lighthouse/seasons + 未完成记录
    expect(
      evaluateIslandBadges({
        memberId: 'child-1',
        sessions: [
          { profileId: 'child-1', kind: 'activity', refId: 'shells', complete: true },
          { profileId: 'child-1', kind: 'activity', refId: 'shells', complete: true },
          { profileId: 'child-1', kind: 'activity', refId: 'shells', complete: true },
          { profileId: 'child-1', kind: 'activity', refId: 'lighthouse', complete: true },
          { profileId: 'child-1', kind: 'activity', refId: 'seasons', complete: true },
          { profileId: 'child-1', kind: 'activity', refId: 'notes', complete: true },
          { profileId: 'child-1', kind: 'activity', refId: 'cards', complete: false },
          {
            profileId: 'child-1',
            kind: 'activity',
            refId: 'beat',
            complete: true,
            suspicious: true,
          },
        ],
        familyItems: [],
      }),
    ).not.toContain('island-explorer');
  });

  it('3. island-light-observer：双向移动并完成观察（允许首猜错与用提示）正例，单向移动伪造反例', () => {
    // 正例：首次预测猜错但 resolved=true，双向移动，挑战用了提示
    expect(
      evaluateIslandBadges({
        memberId: 'child-1',
        sessions: [
          makeShadowSession({
            predict: { question: 'nearer', firstChoice: 'smaller', resolved: true },
            challenge: {
              variantId: 'shadow:shell:s7:t3',
              startPos: 7,
              targetPos: 3,
              steps: [
                [500, 'f'],
                [600, 'f'],
                [700, 'f'],
                [800, 'f'],
              ],
              hintUsed: true,
              confirmedAt: 900,
            },
          }),
        ],
        familyItems: [],
      }),
    ).toContain('island-light-observer');

    // 反例：只向一侧移动（或顶着边界 pos=2 按 f 无变化），即使 activityPassed=true 也不通过
    expect(
      evaluateIslandBadges({
        memberId: 'child-1',
        sessions: [
          makeShadowSession({
            explore: {
              startPos: 2,
              steps: [
                [100, 'f'],
                [200, 'j'],
              ],
            },
            activityPassed: true,
          }),
        ],
        familyItems: [],
      }),
    ).not.toContain('island-light-observer');

    // 反例：只按 f 不按 j
    expect(
      evaluateIslandBadges({
        memberId: 'child-1',
        sessions: [
          makeShadowSession({
            explore: {
              startPos: 5,
              steps: [
                [100, 'f'],
                [200, 'f'],
              ],
            },
            activityPassed: true,
          }),
        ],
        familyItems: [],
      }),
    ).not.toContain('island-light-observer');

    // 反例：未完成预测讨论
    expect(
      evaluateIslandBadges({
        memberId: 'child-1',
        sessions: [
          makeShadowSession({
            predict: { question: 'nearer', firstChoice: 'bigger', resolved: false },
          }),
        ],
        familyItems: [],
      }),
    ).not.toContain('island-light-observer');
  });

  it('4. island-shadow-transfer：引导后新变式无提示一次达成正例，用提示/同变式重开/曝光反例', () => {
    // 正例：单局完整引导 + 新变式无提示达成
    expect(
      evaluateIslandBadges({
        memberId: 'child-1',
        sessions: [makeShadowSession()],
        familyItems: [],
      }),
    ).toContain('island-shadow-transfer');

    // 正例：第 1 局用提示做了变式 A，第 2 局无提示做新变式 B
    expect(
      evaluateIslandBadges({
        memberId: 'child-1',
        sessions: [
          makeShadowSession({
            startedAt: 1000,
            challenge: {
              variantId: 'shadow:shell:s7:t3',
              startPos: 7,
              targetPos: 3,
              steps: [
                [500, 'f'],
                [600, 'f'],
                [700, 'f'],
                [800, 'f'],
              ],
              hintUsed: true,
              confirmedAt: 900,
            },
          }),
          makeShadowSession({
            startedAt: 5000,
            params: { guidedSilhouette: 'fish', challengeVariantId: 'shadow:crab:s3:t7' },
            challenge: {
              variantId: 'shadow:crab:s3:t7',
              startPos: 3,
              targetPos: 7,
              steps: [
                [500, 'j'],
                [600, 'j'],
                [700, 'j'],
                [800, 'j'],
              ],
              hintUsed: false,
              confirmedAt: 900,
            },
          }),
        ],
        familyItems: [],
      }),
    ).toContain('island-shadow-transfer');

    // 反例 1：第 1 局看过提示做同一变式，第 2 局重开同一变式关提示再做
    expect(
      evaluateIslandBadges({
        memberId: 'child-1',
        sessions: [
          makeShadowSession({
            startedAt: 1000,
            challenge: {
              variantId: 'shadow:shell:s7:t3',
              startPos: 7,
              targetPos: 3,
              steps: [
                [500, 'f'],
                [600, 'f'],
                [700, 'f'],
                [800, 'f'],
              ],
              hintUsed: true,
              confirmedAt: 900,
            },
          }),
          makeShadowSession({
            startedAt: 5000,
            challenge: {
              variantId: 'shadow:shell:s7:t3',
              startPos: 7,
              targetPos: 3,
              steps: [
                [500, 'f'],
                [600, 'f'],
                [700, 'f'],
                [800, 'f'],
              ],
              hintUsed: false,
              confirmedAt: 900,
            },
          }),
        ],
        familyItems: [],
      }),
    ).not.toContain('island-shadow-transfer');

    // 反例 2：即使中途重开清除了旧局，variantExposure 已记录该变式曾曝光提示
    expect(
      evaluateIslandBadges({
        memberId: 'child-1',
        sessions: [makeShadowSession()],
        familyItems: [],
        variantExposure: {
          'shadow:shell:s7:t3': { hintExposed: true },
        },
      }),
    ).not.toContain('island-shadow-transfer');

    // 反例 3：同变式先失败完成一次，再重刷一次
    expect(
      evaluateIslandBadges({
        memberId: 'child-1',
        sessions: [
          makeShadowSession({
            startedAt: 1000,
            challenge: {
              variantId: 'shadow:shell:s7:t3',
              startPos: 7,
              targetPos: 3,
              steps: [[500, 'f']],
              hintUsed: false,
              confirmedAt: 600,
            },
          }),
          makeShadowSession({
            startedAt: 5000,
          }),
        ],
        familyItems: [],
      }),
    ).not.toContain('island-shadow-transfer');
  });

  it('5. island-number-lens：跨局累计两张不同 quantity 单据正例，同题刷/值不对反例', () => {
    expect(
      evaluateIslandBadges({
        memberId: 'child-1',
        sessions: [
          makeProofreadSession([
            {
              questionId: 'q-qty-1',
              layer: 'quantity',
              selectedField: 'count',
              expectedField: 'count',
              wrongValue: '8',
              submittedValue: '3',
              expectedValue: '3',
              wrongFieldCount: 2,
              correct: true,
            },
          ]),
          makeProofreadSession(
            [
              {
                questionId: 'q-qty-2',
                layer: 'quantity',
                selectedField: 'boxes',
                expectedField: 'boxes',
                wrongValue: '4',
                submittedValue: '6',
                expectedValue: '6',
                correct: true,
              },
            ],
            { startedAt: 9000, activityPassed: false },
          ),
        ],
        familyItems: [],
      }),
    ).toContain('island-number-lens');

    // 反例：同一 questionId 刷两次，或伪造 correct=true 但 submittedValue !== expectedValue
    expect(
      evaluateIslandBadges({
        memberId: 'child-1',
        sessions: [
          makeProofreadSession([
            {
              questionId: 'q-qty-1',
              layer: 'quantity',
              selectedField: 'count',
              expectedField: 'count',
              submittedValue: '3',
              expectedValue: '3',
              correct: true,
            },
            {
              questionId: 'q-qty-1',
              layer: 'quantity',
              selectedField: 'count',
              expectedField: 'count',
              submittedValue: '3',
              expectedValue: '3',
              correct: true,
            },
            {
              questionId: 'q-qty-2',
              layer: 'quantity',
              selectedField: 'count',
              expectedField: 'count',
              submittedValue: '9',
              expectedValue: '5',
              correct: true,
            },
          ]),
        ],
        familyItems: [],
      }),
    ).not.toContain('island-number-lens');
  });

  it('6. island-meaning-detective：两个不同中文 semantic 场景改对短词正例，仅改标点/仅选对字段反例', () => {
    expect(
      evaluateIslandBadges({
        memberId: 'child-1',
        sessions: [
          makeProofreadSession([
            {
              questionId: 'sem-1',
              layer: 'semantic',
              selectedField: 'status',
              expectedField: 'status',
              wrongValue: '还没到港',
              submittedValue: '已经到港',
              expectedValue: '已经到港',
              correct: true,
            },
            {
              questionId: 'sem-2',
              layer: 'semantic',
              selectedField: 'sail',
              expectedField: 'sail',
              wrongValue: '暂停出海',
              submittedValue: '照常出海',
              expectedValue: '照常出海',
              correct: true,
            },
          ]),
        ],
        familyItems: [],
      }),
    ).toContain('island-meaning-detective');

    // 反例：只改标点、或只找对字段没改对词
    expect(
      evaluateIslandBadges({
        memberId: 'child-1',
        sessions: [
          makeProofreadSession([
            {
              questionId: 'sem-1',
              layer: 'semantic',
              selectedField: 'status',
              expectedField: 'status',
              wrongValue: '已经到港',
              submittedValue: '已经到港。',
              expectedValue: '已经到港。',
              correct: true,
            },
            {
              questionId: 'sem-2',
              layer: 'semantic',
              selectedField: 'sail',
              expectedField: 'sail',
              foundField: true,
              correct: false,
            },
            {
              questionId: 'sem-3',
              layer: 'semantic',
              punctuationOnly: true,
              correct: true,
            },
          ]),
        ],
        familyItems: [],
      }),
    ).not.toContain('island-meaning-detective');
  });

  it('7. island-route-fixer：修改偏航指令并抵达港口正例，未修改/已删除/未达终点反例', () => {
    expect(
      evaluateIslandBadges({
        memberId: 'child-1',
        sessions: [],
        familyItems: [
          makeRouteItem({
            kind: 'routebook',
            mode: 'repair',
            repairedFrom: ['forward 2', 'left', 'forward 2'],
            lines: ['forward 2', 'right', 'forward 2'],
            outcome: { reachedGoal: true, reachedStep: 3, totalLines: 3 },
          }),
        ],
      }),
    ).toContain('island-route-fixer');

    // 反例：未修改原指令 / 已删除 / 未到达终点 / 他人条目
    expect(
      evaluateIslandBadges({
        memberId: 'child-1',
        sessions: [],
        familyItems: [
          makeRouteItem(
            {
              kind: 'routebook',
              mode: 'repair',
              repairedFrom: ['forward 2', 'right', 'forward 2'],
              lines: ['forward 2', 'right', 'forward 2'],
              outcome: { reachedGoal: true, reachedStep: 3, totalLines: 3 },
            },
            { id: 'same-lines' },
          ),
          makeRouteItem(
            {
              kind: 'routebook',
              mode: 'repair',
              repairedFrom: ['forward 2', 'left', 'forward 2'],
              lines: ['forward 2', 'right', 'forward 2'],
              outcome: { reachedGoal: true, reachedStep: 3, totalLines: 3 },
            },
            { id: 'deleted', deleted: true },
          ),
          makeRouteItem(
            {
              kind: 'routebook',
              mode: 'repair',
              repairedFrom: ['forward 2', 'left', 'forward 2'],
              lines: ['forward 2', 'right', 'forward 1'],
              outcome: { reachedGoal: false, reachedStep: 2, totalLines: 3 },
            },
            { id: 'not-goal' },
          ),
          makeRouteItem(
            {
              kind: 'routebook',
              mode: 'repair',
              repairedFrom: ['forward 2', 'left', 'forward 2'],
              lines: ['forward 2', 'right', 'forward 2'],
              outcome: { reachedGoal: true, reachedStep: 3, totalLines: 3 },
            },
            { id: 'other-member', memberId: 'child-2' },
          ),
        ],
      }),
    ).not.toContain('island-route-fixer');
  });

  it('8. island-route-author：单人写好路书并走到终点正例，未抵达/他人作品反例', () => {
    expect(
      evaluateIslandBadges({
        memberId: 'child-1',
        sessions: [],
        familyItems: [
          makeRouteItem({
            kind: 'routebook',
            mode: 'author',
            title: '小八到灯塔港',
            lines: ['forward 2', 'right', 'forward 2'],
            outcome: { reachedGoal: true, reachedStep: 3, totalLines: 3 },
          }),
        ],
      }),
    ).toContain('island-route-author');

    expect(
      evaluateIslandBadges({
        memberId: 'child-1',
        sessions: [],
        familyItems: [
          makeRouteItem(
            {
              kind: 'routebook',
              mode: 'author',
              title: '半路停下',
              lines: ['forward 1'],
              outcome: { reachedGoal: false, reachedStep: 1, totalLines: 1 },
            },
            { id: 'fail-goal' },
          ),
          makeRouteItem(
            {
              kind: 'routebook',
              mode: 'author',
              title: '别人的路书',
              lines: ['forward 2'],
              outcome: { reachedGoal: true, reachedStep: 1, totalLines: 1 },
            },
            { id: 'other', memberId: 'child-2' },
          ),
        ],
      }),
    ).not.toContain('island-route-author');
  });

  it('成员隔离：孩子 A 的新章记录不串给孩子 B，且老用户无新证据不凭空补发后 6 枚', () => {
    const legacySessions: IslandBadgeSession[] = [
      {
        profileId: 'child-a',
        kind: 'activity',
        refId: 'shells',
        complete: true,
        activityPassed: true,
      },
      { profileId: 'child-a', kind: 'activity', refId: 'dive', complete: true },
      { profileId: 'child-a', kind: 'activity', refId: 'cards', complete: true },
    ];
    expect(
      evaluateIslandBadges({
        memberId: 'child-a',
        sessions: legacySessions,
        familyItems: [],
      }),
    ).toEqual(['island-shell-postman', 'island-explorer']);

    expect(
      evaluateIslandBadges({
        memberId: 'child-b',
        sessions: legacySessions,
        familyItems: [],
      }),
    ).toEqual([]);
  });
});

describe('海岛徽章插画与展示组件渲染校验', () => {
  it('8 枚海岛徽章均渲染 64×64 独特轮廓 SVG', () => {
    const rendered = ISLAND_BADGE_IDS.map((id) => {
      const { body } = render(IslandBadgeArt, { props: { id, size: 64 } });
      expect(body).toContain('viewBox="0 0 64 64"');
      expect(body).toContain(`data-badge-art="${id}"`);
      return body;
    });
    expect(new Set(rendered).size).toBe(8);
  });

  it('BadgeShowcase 按 1/2/3 枚实际数量展示，不含空槽、账号、排名或速度指标', () => {
    const sample = ISLAND_BADGES.slice(0, 3).map((b) => ({
      id: b.id,
      title: b.title,
      icon: b.icon,
      story: b.storyTemplate,
      isIslandBadge: true,
    }));

    for (const count of [1, 2, 3]) {
      const { body } = render(BadgeShowcase, {
        props: {
          open: true,
          selectedBadges: sample.slice(0, count),
          onClose: () => {},
        },
      });
      expect(body).toContain(`data-count="${count}"`);
      expect(body).not.toMatch(/空槽|WPM|总排名|错误次数|账号|编辑/);
    }
  });

  it('BadgePostcard 仅展示小八头像、徽章与故事，绝不含姓名/账号/日期', () => {
    const { body } = render(BadgePostcard, {
      props: {
        open: true,
        selectedBadges: [
          {
            id: 'island-route-author',
            title: '领航小作者',
            icon: '📘',
            story: getBadgeStory('island-route-author'),
            isIslandBadge: true,
          },
        ],
        onClose: () => {},
      },
    });
    expect(body).toContain('小八打字岛 · 徽章明信片');
    expect(body).toContain('领航小作者');
    expect(body).toContain('class="mascot');
    const sheetMatch = body.match(/<article class="postcard-sheet[\s\S]*?<\/article>/);
    expect(sheetMatch?.[0]).toBeTruthy();
    expect(sheetMatch![0]).not.toMatch(/2026年|账号|家庭|姓名|child-/);
  });

  it('proofread 真实 { itemId, actions } 载荷可准确判定数字校对镜与小小语义侦探', () => {
    expect(
      evaluateIslandBadges({
        memberId: 'child-1',
        sessions: [
          makeProofreadSession([
            {
              itemId: 'qty-pear-3',
              actions: [
                { at: 100, fieldId: 'qty', kind: 'pick' },
                { at: 200, fieldId: 'qty', kind: 'submit', value: '3' },
              ],
            },
            {
              itemId: 'qty-boat-4',
              actions: [{ at: 300, fieldId: 'qty', kind: 'submit', value: '4' }],
            },
          ]),
          makeProofreadSession(
            [
              {
                itemId: 'sem-arrived',
                actions: [
                  { at: 100, fieldId: 'status', kind: 'pick' },
                  { at: 250, fieldId: 'status', kind: 'submit', value: '还没到港' },
                ],
              },
              {
                itemId: 'sem-sail',
                actions: [{ at: 400, fieldId: 'order', kind: 'submit', value: '暂停出海' }],
              },
            ],
            { startedAt: 2000 },
          ),
        ],
        familyItems: [],
      }),
    ).toEqual(expect.arrayContaining(['island-number-lens', 'island-meaning-detective']));
  });

  it('NewBadges 单枚提示与多枚合并提示均提供放到展示板按钮且不弹遮罩', () => {
    const single = render(NewBadges, {
      props: {
        badges: [
          {
            id: 'island-shell-postman',
            group: '海岛',
            icon: '🐚',
            title: '贝壳邮差',
            how: '第一次在贝壳辨键中收齐一盒',
            value: () => 1,
          },
        ],
      },
    }).body;
    expect(single).toContain('你得到了一枚新章！');
    expect(single).toContain('放到展示板');
    expect(single).not.toContain('class="veil');

    const multi = render(NewBadges, {
      props: {
        badges: [
          {
            id: 'island-shell-postman',
            group: '海岛',
            icon: '🐚',
            title: '贝壳邮差',
            how: '第一次在贝壳辨键中收齐一盒',
            value: () => 1,
          },
          {
            id: 'island-explorer',
            group: '海岛',
            icon: '🚩',
            title: '海岛尝鲜家',
            how: '完成 3 种不同的单人出海练习',
            value: () => 1,
          },
        ],
      },
    }).body;
    expect(multi).toContain('你得到了 2 枚新章！');
    expect(multi.match(/你得到了/g)).toHaveLength(1);
  });
});
