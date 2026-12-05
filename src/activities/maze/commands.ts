// 小八的指令语法和网格坐标约定。by AI.Coding
export const MAX_CODE = 96;
const MAX_COMMANDS = 64;
const MAX_DEPTH = 2;
export const DIRECTIONS = [
  { dx: 0, dy: -1, label: '上', arrow: '↑' },
  { dx: 1, dy: 0, label: '右', arrow: '→' },
  { dx: 0, dy: 1, label: '下', arrow: '↓' },
  { dx: -1, dy: 0, label: '左', arrow: '←' },
] as const;
export interface Pose {
  x: number;
  y: number;
  facing: number;
}
type Command =
  { kind: 'go'; steps: number } | { kind: 'turn'; by: number } | { kind: 'jump' | 'paint' };
type Parsed = { commands: Command[]; chars: number } | { error: string };

/** 编辑中的文字也有上限，断线存档保留未打完的指令。 */
export function codeSize(value: unknown): value is string {
  return typeof value === 'string' && value.length <= MAX_CODE;
}

/** 逐层读重复块，报出短提示，并限制展开后的指令数量。 */
export function parseProgram(code: string, drawing = false, legacy = false): Parsed {
  if (!codeSize(code)) return { error: '这段太长啦，分成两次试试。' };
  if (/[^a-z0-9{} \t\r\n]/i.test(code)) return { error: '用英文字母和数字写指令。' };
  const tokens = code.toLowerCase().match(/[a-z]+|[0-9]+|[{}]|[^\s]/gu) ?? [];
  if (!tokens.length) return { error: '先试试打一条指令。' };
  let cursor = 0;

  /** 步数和重复次数都用一位数字。 */
  function count(hint: string) {
    const value = tokens[cursor++];
    if (!value || !/^[1-9]$/.test(value)) throw new Error(hint);
    return Number(value);
  }

  /** 每层在右花括号前结束，由调用它的 repeat 检查是否配对。 */
  function block(depth: number, single = false): Command[] {
    const commands: Command[] = [];
    while (cursor < tokens.length && tokens[cursor] !== '}') {
      const token = tokens[cursor++];
      if (token === 'go') {
        commands.push({
          kind: 'go',
          steps:
            legacy || /^[0-9]/.test(tokens[cursor] ?? '')
              ? count('go 后面写 1 到 9，比如 go 3。')
              : 1,
        });
      } else if (token === 'turn') {
        const side = tokens[cursor++];
        if (side !== 'left' && side !== 'right' && (legacy || side !== 'back'))
          throw new Error('turn 后面接 left、right 或 back。');
        commands.push({ kind: 'turn', by: side === 'left' ? -1 : side === 'back' ? 2 : 1 });
      } else if (token === 'jump' || (token === 'paint' && drawing)) {
        commands.push({ kind: token });
      } else if (token === 'repeat') {
        if (depth >= MAX_DEPTH) throw new Error('里面的 repeat 太多啦，拆成几段吧。');
        const times = count('repeat 后面写 1 到 9，比如 repeat 2。');
        const grouped = tokens[cursor] === '{';
        if (legacy && !grouped) throw new Error('试试写一条重复指令。');
        if (grouped) cursor++;
        const inside = block(depth + 1, !grouped);
        if (grouped && tokens[cursor++] !== '}') throw new Error('重复的指令还没写完。');
        if (!inside.length) throw new Error('试试 repeat 2 turn right。');
        if (commands.length + inside.length * times > MAX_COMMANDS)
          throw new Error('重复的动作太多啦，少重复几次吧。');
        for (let i = 0; i < times; i++) commands.push(...inside);
      } else {
        throw new Error(
          drawing ? '试试 go、turn、jump、paint 或 repeat。' : '试试 go、turn、jump 或 repeat。',
        );
      }
      if (single) break;
    }
    return commands;
  }

  try {
    const commands = block(0);
    if (cursor !== tokens.length) return { error: '这条重复指令没写完整。' };
    return { commands, chars: code.replace(/\s/gu, '').length };
  } catch (error) {
    if (error instanceof Error) return { error: error.message };
    throw error;
  }
}

/** 按相对方向前进，棋盘用左上角作为原点。 */
export function ahead(pose: Pose, steps = 1): Pose {
  const dir = DIRECTIONS[pose.facing]!;
  return { x: pose.x + steps * dir.dx, y: pose.y + steps * dir.dy, facing: pose.facing };
}

/** 左右转都绕四个方向循环。 */
export function turn(pose: Pose, by: number): Pose {
  return { ...pose, facing: (pose.facing + by + 4) % 4 };
}
