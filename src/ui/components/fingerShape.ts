import type { Point } from '../../engine/fingerReach';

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

export function prepareFingerShape(paths: FingerPaths, tip: Point) {
  const outline = points(paths.contour);
  const start = outline[0]!;
  const end = outline[outline.length - 1]!;
  const base = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
  const axis = { x: tip.x - base.x, y: tip.y - base.y };
  const length = Math.hypot(axis.x, axis.y);
  const fx = axis.x / length;
  const fy = axis.y / length;
  const fromBase = (x: number, y: number) =>
    (x - start.x) * (end.y - start.y) - (y - start.y) * (end.x - start.x);
  const span = fromBase(tip.x, tip.y);
  const pad = 20;

  function prepare(path: string) {
    const controls = points(path).map(({ command, x, y }) => {
      // 以指尖为原点，将控制点分解到手指的纵轴和横轴上。指根的两个连接点固定。
      const along = (x - tip.x) * fx + (y - tip.y) * fy;
      const across = (y - tip.y) * fx - (x - tip.x) * fy;
      const t = Math.max(0, Math.min(1, fromBase(x, y) / (0.5 * span)));
      const joint = Math.max(0, Math.min(1, (along + length) / (length - pad)));
      return {
        command,
        x,
        y,
        along,
        across,
        hinge: t * t * (3 - 2 * t),
        arch: 4 * joint * (1 - joint),
      };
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
    padTransform: undefined,
  };

  function poseAt(offset: Point) {
    if (!offset.x && !offset.y) return rest;
    const x = tip.x + offset.x;
    const y = tip.y + offset.y;
    const reach = Math.hypot(x - base.x, y - base.y);
    const dx = reach ? (x - base.x) / reach : fx;
    const dy = reach ? (y - base.y) / reach : fy;
    const stretch = Math.max(0.08, (reach - pad) / (length - pad));
    const bend = Math.min(20, Math.max(0, offset.y) * 0.26);
    function draw({ controls, close }: ReturnType<typeof prepare>) {
      return (
        controls
          .map((p) => {
            // 指节沿轴伸缩，收指时拱起。指腹只旋转，不拉长指甲。
            const along = p.along < -pad ? -pad + (p.along + pad) * stretch : p.along;
            const px = x + along * dx - p.across * dy;
            const py = y + along * dy + p.across * dx - bend * p.arch;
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
    const angle = (Math.atan2(fx * dy - fy * dx, fx * dx + fy * dy) * 180) / Math.PI;
    return {
      contour: draw(contour),
      shade: draw(shade),
      fold: draw(fold),
      padTransform: `translate(${x} ${y}) rotate(${angle}) translate(${-tip.x} ${-tip.y})`,
    };
  }
  return { axis, poseAt };
}
