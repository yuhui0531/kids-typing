// 海岛电台故事：剧本图结构完整性、同种子确定重放、防作弊边界与结局收藏测试。
import { describe, expect, it } from 'vitest';
import { activityBadges, replayActivity } from '../index';
import {
  STORY_ENDINGS,
  STORY_MS,
  STORY_SCRIPTS,
  buildStory,
  matchStoryChoice,
  replayStory,
  story,
  verifyStory,
  type BuiltScript,
} from './logic';

const ctx = {
  cleared: (id: string) => id === '6-4',
  learnedKeys: [],
  familyItem: () => undefined,
};

/** 广度优先搜索从起点到指定结局的最短指令路径。 */
function findPathToEnding(script: BuiltScript, endingId: string): string[] | null {
  const queue: { nodeId: string; cmds: string[] }[] = [{ nodeId: script.start, cmds: [] }];
  const seen = new Set<string>([script.start]);
  while (queue.length) {
    const { nodeId, cmds } = queue.shift()!;
    const node = script.nodes[nodeId]!;
    if (node.ending?.id === endingId) return cmds;
    for (const choice of node.choices) {
      if (seen.has(choice.to)) continue;
      seen.add(choice.to);
      queue.push({ nodeId: choice.to, cmds: [...cmds, choice.en] });
    }
  }
  return null;
}

describe('海岛电台故事剧本与重放', () => {
  it('3 个首发剧本均满足至少 15 个场景、3 个结局，且全节点与全结局可达', () => {
    expect(STORY_SCRIPTS).toHaveLength(3);
    const task = buildStory(12345, null)!;
    const allEndings = new Set<string>();

    for (const def of STORY_SCRIPTS) {
      const built = task.scripts[def.id];
      const nodeIds = Object.keys(built.nodes);
      expect(nodeIds.length, `${def.id} 场景数`).toBeGreaterThanOrEqual(15);

      const endings = Object.values(built.nodes).filter((n) => n.ending);
      expect(endings.length, `${def.id} 结局数`).toBeGreaterThanOrEqual(3);

      // BFS 检查全部场景可达、出边合法且指令只用 6-4 已学键（小写字母与空格）
      const visited = new Set<string>([built.start]);
      const queue = [built.start];
      while (queue.length) {
        const cur = built.nodes[queue.shift()!]!;
        if (cur.ending) {
          expect(cur.choices).toHaveLength(0);
          expect(cur.ending.id).toMatch(/^[a-zA-Z0-9_-]{1,80}$/);
          allEndings.add(cur.ending.id);
          continue;
        }
        expect(cur.choices.length).toBeGreaterThanOrEqual(1);
        for (const c of cur.choices) {
          expect(built.nodes[c.to], `${def.id}:${cur.id} -> ${c.to}`).toBeDefined();
          expect(c.en).toMatch(/^[a-z ]+$/);
          expect(c.zh.trim().length).toBeGreaterThan(0);
          if (!visited.has(c.to)) {
            visited.add(c.to);
            queue.push(c.to);
          }
        }
      }
      expect(visited.size, `${def.id} 不可达场景`).toBe(nodeIds.length);
      for (const endingNode of endings) {
        const path = findPathToEnding(built, endingNode.ending!.id);
        expect(path, `${def.id} -> ${endingNode.ending!.id}`).not.toBeNull();
        expect(path!.length).toBeGreaterThanOrEqual(4);
      }
    }
    expect(allEndings.size).toBe(STORY_ENDINGS.size);
    expect(allEndings.size).toBeGreaterThanOrEqual(9);
  });

  it('同种子确定实例化事件模板，拒绝非法参数', () => {
    expect(buildStory(99, null)).toEqual(buildStory(99, null));
    expect(buildStory(99, 'submarine')?.defaultScript).toBe('submarine');
    expect(buildStory(99, 'unknown-script')).toBeNull();
    expect(buildStory(99, 123)).toBeNull();
  });

  it('支持英文与中文指令推进到结局，并正确发放分数与 story 结局收藏', () => {
    const task = buildStory(77, 'lighthouse')!;
    const script = task.scripts.lighthouse;
    const cmds = findPathToEnding(script, 'lh-starlight')!;

    // 把第 1 步换成中文指令，验证中英混打同样可重放
    const firstNode = script.nodes[script.start]!;
    const firstChoice = matchStoryChoice(firstNode, cmds[0]!)!;
    const mixedSteps: [number, string][] = cmds.map((cmd, i) => [
      500 + i * 800,
      i === 0 ? firstChoice.zh : cmd.toUpperCase(),
    ]);
    const payload = { scriptId: 'lighthouse' as const, steps: mixedSteps };
    const elapsedMs = 500 + cmds.length * 800 + 200;

    const result = verifyStory(task, payload, elapsedMs)!;
    expect(result.passed).toBe(true);
    expect(result.score).toBeGreaterThan(150);
    expect(result.chars).toBeGreaterThan(15);

    const evidence = { activityVer: 1, seed: 77, params: 'lighthouse', payload };
    expect(replayActivity(story, evidence, elapsedMs, ctx)).toEqual(result);
    expect(activityBadges(story, evidence, result)).toEqual(['story:lh-starlight']);
    expect(story.collections?.story?.label('lh-starlight')).toContain('星海守灯人');
  });

  it('拒绝未解锁、错指令、时间倒流、间隔过短、结局后继续追加与提前未完成结算', () => {
    const task = buildStory(77, 'submarine')!;
    const script = task.scripts.submarine;
    const cmds = findPathToEnding(script, 'sub-pearl')!;
    const validSteps: [number, string][] = cmds.map((cmd, i) => [400 + i * 500, cmd]);

    // 未解锁
    expect(
      replayActivity(
        story,
        {
          activityVer: 1,
          seed: 77,
          params: 'submarine',
          payload: { scriptId: 'submarine', steps: validSteps },
        },
        10_000,
        { ...ctx, cleared: () => false },
      ),
    ).toBeNull();

    // 错指令
    expect(
      replayStory(task, { scriptId: 'submarine', steps: [[400, 'fly away']] }, 5000),
    ).toBeNull();

    // 间隔小于 120ms
    expect(
      replayStory(
        task,
        {
          scriptId: 'submarine',
          steps: [
            [400, cmds[0]!],
            [450, cmds[1]!],
          ],
        },
        5000,
      ),
    ).toBeNull();

    // 超过 elapsedMs
    expect(
      replayStory(task, { scriptId: 'submarine', steps: [[6000, cmds[0]!]] }, 5000),
    ).toBeNull();

    // 到达结局后追加指令
    expect(
      replayStory(
        task,
        {
          scriptId: 'submarine',
          steps: [...validSteps, [9000, 'extra']],
        },
        10_000,
      ),
    ).toBeNull();

    // 半路未到时间不能结算
    expect(
      verifyStory(task, { scriptId: 'submarine', steps: validSteps.slice(0, 3) }, 5000),
    ).toBeNull();

    // 时间用完且走了 >= 3 步可以作为未通关结算（不给结局徽章）
    const timeoutRes = verifyStory(
      task,
      { scriptId: 'submarine', steps: validSteps.slice(0, 3) },
      STORY_MS,
    );
    expect(timeoutRes?.passed).toBe(false);
    expect(timeoutRes?.score).toBeGreaterThan(0);
    expect(
      activityBadges(
        story,
        {
          activityVer: 1,
          seed: 77,
          params: 'submarine',
          payload: { scriptId: 'submarine', steps: validSteps.slice(0, 3) },
        },
        timeoutRes!,
      ),
    ).toEqual([]);
  });
});
