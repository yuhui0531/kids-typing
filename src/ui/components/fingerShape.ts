import type { FingerPose, Point } from '../../engine/fingerReach';

interface FingerPaths {
  contour: string;
  shade: string;
  fold: string;
}

// 手绘路径只用绝对坐标的 M/L/Q/C/Z。
function points(path: string) {
  return Array.from(path.matchAll(/([MLQC]?)\s*(-?\d+)\s+(-?\d+)/g), ([, command, x, y]) => ({
    command,
    x: Number(x),
    y: Number(y),
  }));
}

/** 指尖肉垫（含指甲）的长度：这一段只做刚体旋转，不伸缩。 */
const PAD = 20;

export function prepareFingerShape(paths: FingerPaths, tip: Point) {
  const outline = points(paths.contour);
  const start = outline[0]!;
  const end = outline[outline.length - 1]!;
  const base = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
  const axis = { x: tip.x - base.x, y: tip.y - base.y };
  const fromBase = (x: number, y: number) =>
    (x - start.x) * (end.y - start.y) - (y - start.y) * (end.x - start.x);
  const span = fromBase(tip.x, tip.y);

  function prepare(path: string) {
    const controls = points(path).map(({ command, x, y }) => {
      // 指根的两个连接点固定，越靠近指尖越完整地跟随指骨转动。
      const t = Math.max(0, Math.min(1, fromBase(x, y) / (0.5 * span)));
      return { command, x, y, hinge: t * t * (3 - 2 * t) };
    });
    return { controls, close: path.endsWith('Z') ? 'Z' : '' };
  }
  const contour = prepare(paths.contour);
  const shade = prepare(paths.shade);
  const fold = prepare(paths.fold);
  const rest = {
    contour: paths.contour,
    shade: paths.shade,
    fold: paths.fold,
    padTransform: undefined as string | undefined,
    tip,
  };

  /** 在等比空间（x 乘 aspect）里绕指根转 angle，指节段按 scale 伸屈，指尖肉垫和指甲保持刚体。 */
  function poseAt({ angle, scale }: FingerPose, aspect: number) {
    if (!angle && scale === 1) return rest;
    const a = aspect;
    const ax = axis.x * a;
    const ay = axis.y;
    const length = Math.hypot(ax, ay);
    const fx = ax / length;
    const fy = ay / length;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const dx = fx * cos - fy * sin;
    const dy = fx * sin + fy * cos;
    const tx = base.x * a + dx * length * scale;
    const ty = base.y + dy * length * scale;
    const stretch = (length * scale - PAD) / (length - PAD);

    function draw({ controls, close }: ReturnType<typeof prepare>) {
      return (
        controls
          .map((p) => {
            const rx = p.x * a - tip.x * a;
            const ry = p.y - tip.y;
            const along = rx * fx + ry * fy;
            const across = ry * fx - rx * fy;
            const k = along < -PAD ? -PAD + (along + PAD) * stretch : along;
            const px = (tx + k * dx - across * dy) / a;
            const py = ty + k * dy + across * dx;
            return (
              p.command +
              (p.x + (px - p.x) * p.hinge).toFixed(2) +
              ' ' +
              (p.y + (py - p.y) * p.hinge).toFixed(2)
            );
          })
          .join(' ') + close
      );
    }
    const deg = (angle * 180) / Math.PI;
    return {
      contour: draw(contour),
      shade: draw(shade),
      fold: draw(fold),
      padTransform: `scale(${1 / a} 1) translate(${tx} ${ty}) rotate(${deg}) translate(${-tip.x * a} ${-tip.y}) scale(${a} 1)`,
      tip: { x: tx / a, y: ty },
    };
  }
  return { axis, poseAt };
}
