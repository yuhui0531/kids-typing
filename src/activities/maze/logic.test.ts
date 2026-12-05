// 指令语法、种子迷宫可达性、完整重放及计时。by AI.Coding
import { expect, it } from 'vitest';
import { parseProgram } from './commands';
import {
  activity,
  buildMaze,
  MAZE_MS,
  MAX_PROGRAMS,
  nextDirection,
  readMaze,
  startWalk,
  walkProgram,
  type Programs,
} from './logic';

it('短指令支持转向、跳跃和重复，给孩子可操作的语法反馈', () => {
  expect(parseProgram('repeat 2 { go 2 turn left }')).toMatchObject({
    commands: [
      { kind: 'go', steps: 2 },
      { kind: 'turn', by: -1 },
      { kind: 'go', steps: 2 },
      { kind: 'turn', by: -1 },
    ],
  });
  expect(parseProgram('go 0')).toMatchObject({ error: expect.stringContaining('1 到 9') });
  expect(parseProgram('turn up')).toMatchObject({
    error: expect.stringContaining('left、right 或 back'),
  });
  expect(parseProgram('jump }')).toMatchObject({ error: expect.stringContaining('没写完整') });
  expect(parseProgram('repeat 2 { jump')).toMatchObject({
    error: expect.stringContaining('还没写完'),
  });
  expect(parseProgram('repeat 9 { repeat 9 { jump } }')).toMatchObject({
    error: expect.stringContaining('太多'),
  });
  expect(parseProgram('paint')).toHaveProperty('error');
});

it('多组种子生成的三座岛都能步行通过，岛屿和收集目标随关增加', () => {
  for (const seed of [...Array.from({ length: 128 }, (_, i) => i), 0xffffffff]) {
    const task = buildMaze(seed, null)!;
    expect(task.islands.map((island) => island.size)).toEqual([5, 6, 7]);
    expect(task.islands.map((island) => island.stars.length)).toEqual([1, 2, 2]);
    let submissions = 0;
    for (const island of task.islands) {
      let walk = startWalk(island);
      for (let n = 0; !walk.arrived && n < MAX_PROGRAMS; n++) {
        const command = nextDirection(island, walk);
        const next = walkProgram(island, walk, command);
        expect(next, `种子 ${seed}，指令 ${command}`).not.toHaveProperty('error');
        if ('error' in next) break;
        walk = next.walk;
        submissions++;
      }
      expect(walk.arrived).toBe(true);
    }
    expect(submissions).toBeLessThanOrEqual(MAX_PROGRAMS);
  }
  expect(buildMaze(19, null)).toEqual(buildMaze(19, null));
  expect(buildMaze(19, [1])).toBeNull();
});

it('跳跃和越界按格子重放，半局可接续，伪造的完成与时间线无效', () => {
  const task = buildMaze(19, null)!;
  const first = task.islands[0]!;
  const start = startWalk(first);
  expect(walkProgram(first, start, 'jump')).toMatchObject({
    chars: 4,
    walk: { pose: expect.not.objectContaining({ x: start.pose.x, y: start.pose.y }) },
  });
  expect(walkProgram(first, start, 'go 9')).toHaveProperty('error');
  const programs: Programs = [];
  let run = readMaze(task, programs, 0)!;
  while (!run.done) {
    const hint = nextDirection(task.islands[run.level]!, run.walk);
    programs.push([programs.length * 1500 + 1500, hint]);
    run = readMaze(task, programs, programs.at(-1)![0])!;
  }
  expect(run).toMatchObject({ score: 510, done: true });
  expect(activity.replay!.verify(task, programs.slice(0, 1), 1500)).toBeNull();
  expect(activity.replay!.verify(task, programs, programs.at(-1)![0] + 0.5)).toEqual({
    score: 510,
    chars: run.chars,
    passed: true,
  });
  expect(activity.replay!.verify(task, [[1, 'go 1']], MAZE_MS)).toBeNull();
  expect(activity.replay!.verify(task, [[MAZE_MS, 'go 1']], MAZE_MS)).toBeNull();
  expect(activity.replay!.verify(task, [], MAZE_MS)).toEqual({ score: 0, chars: 0, passed: false });
});
