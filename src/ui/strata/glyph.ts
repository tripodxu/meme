import type { ControllerSnapshot } from '../../app/types.js';

/**
 * 向量绘制的阶级符号（○ △ □ ◇ ☆）、方向三角（▲ ▼）与 12 态运行状态徽标。
 * 彻底替代脆弱的 Unicode 字符，确保全平台等宽、等线宽与一致对齐。
 */

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number>,
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) {
    el.setAttribute(key, String(value));
  }
  return el;
}

function starPath(cx: number, cy: number, rOuter: number): string {
  let d = '';
  for (let k = 0; k < 10; k += 1) {
    const r = k % 2 === 1 ? rOuter * 0.44 : rOuter;
    const a = -Math.PI / 2 + (k * Math.PI) / 5;
    d += `${k === 0 ? 'M' : 'L'}${(cx + r * Math.cos(a)).toFixed(2)} ${(cy + r * Math.sin(a)).toFixed(2)}`;
  }
  return `${d}Z`;
}

/**
 * 创建内联 SVG 五阶级几何符号（与地层色绑定）。
 * C0 空心圆 · C1 三角 · C2 正方 · C3 菱形 · C4 五角星。
 */
export function classGlyph(
  classIndex: number,
  size = 12,
  options: { readonly filled?: boolean } = {},
): SVGSVGElement {
  const c = Math.max(0, Math.min(4, Math.floor(classIndex)));
  const filled = options.filled ?? true;
  const colorVar = `var(--c${c})`;
  const svg = svgEl('svg', {
    viewBox: '0 0 14 14',
    width: size,
    height: size,
    class: 'strata-glyph',
    'aria-hidden': 'true',
  });

  if (c === 0) {
    svg.append(
      svgEl('circle', {
        cx: 7,
        cy: 7,
        r: 4.6,
        fill: 'none',
        stroke: colorVar,
        'stroke-width': 1.8,
      }),
    );
  } else if (c === 1) {
    svg.append(
      svgEl('path', {
        d: 'M7 2.2 L11.8 11.2 H2.2 Z',
        fill: filled ? colorVar : 'none',
        stroke: filled ? 'var(--ink-1)' : colorVar,
        'stroke-width': filled ? 1.15 : 1.6,
        'stroke-linejoin': 'miter',
      }),
    );
  } else if (c === 2) {
    svg.append(
      svgEl('rect', {
        x: 2.6,
        y: 2.6,
        width: 8.8,
        height: 8.8,
        fill: filled ? colorVar : 'none',
        stroke: filled ? 'var(--ink-1)' : colorVar,
        'stroke-width': filled ? 1.15 : 1.6,
      }),
    );
  } else if (c === 3) {
    svg.append(
      svgEl('path', {
        d: 'M7 1.8 L12.2 7 L7 12.2 L1.8 7 Z',
        fill: filled ? colorVar : 'none',
        stroke: filled ? 'var(--ink-1)' : colorVar,
        'stroke-width': filled ? 1.15 : 1.6,
      }),
    );
  } else {
    svg.append(
      svgEl('path', {
        d: starPath(7, 7.2, 5.4),
        fill: filled ? colorVar : 'none',
        stroke: filled ? 'var(--ink-1)' : colorVar,
        'stroke-width': filled ? 1.1 : 1.5,
        'stroke-linejoin': 'miter',
      }),
    );
  }
  return svg;
}

/**
 * 在 Canvas 2D 上绘制与 `classGlyph` 严格一致的五阶级几何符号。
 */
export function drawCanvasClassGlyph(
  ctx: CanvasRenderingContext2D,
  classIndex: number,
  x: number,
  y: number,
  r: number,
  fill: string,
  stroke: string,
): void {
  const c = Math.max(0, Math.min(4, Math.floor(classIndex)));
  ctx.save();
  ctx.beginPath();
  if (c === 0) {
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.strokeStyle = fill;
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.restore();
    return;
  }
  if (c === 1) {
    ctx.moveTo(x, y - r);
    ctx.lineTo(x + r, y + r * 0.82);
    ctx.lineTo(x - r, y + r * 0.82);
    ctx.closePath();
  } else if (c === 2) {
    const s = r * 0.85;
    ctx.rect(x - s, y - s, s * 2, s * 2);
  } else if (c === 3) {
    ctx.moveTo(x, y - r * 1.05);
    ctx.lineTo(x + r * 1.05, y);
    ctx.lineTo(x, y + r * 1.05);
    ctx.lineTo(x - r * 1.05, y);
    ctx.closePath();
  } else {
    for (let k = 0; k < 10; k += 1) {
      const rad = k % 2 === 1 ? r * 0.45 : r * 1.08;
      const a = -Math.PI / 2 + (k * Math.PI) / 5;
      const px = x + rad * Math.cos(a);
      const py = y + rad * Math.sin(a);
      if (k === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.1;
  ctx.stroke();
  ctx.restore();
}

/** 方向三角（替代 ▲/▼ 字符，严禁红绿情绪化编码）。 */
export function directionGlyph(
  direction: 'up' | 'down' | 'both' | 'flat',
  size = 10,
): SVGSVGElement {
  const svg = svgEl('svg', {
    viewBox: '0 0 12 12',
    width: size,
    height: size,
    class: `strata-glyph dir-${direction}`,
    'aria-hidden': 'true',
  });
  if (direction === 'up') {
    svg.append(svgEl('path', { d: 'M6 2.5 L10 9.5 H2 Z', fill: 'currentColor' }));
  } else if (direction === 'down') {
    svg.append(svgEl('path', { d: 'M2 2.5 H10 L6 9.5 Z', fill: 'currentColor' }));
  } else if (direction === 'both') {
    svg.append(
      svgEl('path', { d: 'M3.5 2 L6 5.5 H1 Z', fill: 'currentColor' }),
      svgEl('path', { d: 'M6 6.5 H11 L8.5 10 Z', fill: 'currentColor' }),
    );
  } else {
    svg.append(svgEl('rect', { x: 2.5, y: 5.2, width: 7, height: 1.6, fill: 'currentColor' }));
  }
  return svg;
}

/** 12 态 RunController 状态专用矢量徽标（图标 + 颜色 + 文字三通道区分）。 */
export function statusGlyph(status: ControllerSnapshot['status'], size = 12): SVGSVGElement {
  const svg = svgEl('svg', {
    viewBox: '0 0 12 12',
    width: size,
    height: size,
    class: 'strata-glyph status-glyph',
    'aria-hidden': 'true',
  });
  switch (status) {
    case 'idle':
      svg.append(
        svgEl('circle', {
          cx: 6,
          cy: 6,
          r: 3.8,
          fill: 'none',
          stroke: 'var(--ink-3)',
          'stroke-width': 1.6,
        }),
      );
      break;
    case 'validating':
    case 'settling_tick':
    case 'cancelling':
      svg.append(
        svgEl('circle', {
          cx: 6,
          cy: 6,
          r: 4,
          fill: 'none',
          stroke: 'var(--ink-2)',
          'stroke-width': 1.5,
          'stroke-dasharray': '3 2',
        }),
      );
      break;
    case 'awaiting_decision':
      svg.append(
        svgEl('circle', {
          cx: 6,
          cy: 6,
          r: 4,
          fill: 'none',
          stroke: 'var(--now)',
          'stroke-width': 1.6,
          'stroke-dasharray': '3 2',
        }),
      );
      break;
    case 'ready':
      svg.append(svgEl('circle', { cx: 6, cy: 6, r: 3.8, fill: 'var(--ok)' }));
      break;
    case 'running':
      svg.append(svgEl('circle', { cx: 6, cy: 6, r: 3.8, fill: 'var(--now)' }));
      break;
    case 'paused':
      svg.append(
        svgEl('rect', { x: 2.5, y: 2, width: 2.5, height: 8, fill: 'var(--warn)' }),
        svgEl('rect', { x: 7, y: 2, width: 2.5, height: 8, fill: 'var(--warn)' }),
      );
      break;
    case 'replaying':
      svg.append(
        svgEl('rect', {
          x: 1.5,
          y: 2,
          width: 9,
          height: 8,
          fill: 'none',
          stroke: 'var(--replay)',
          'stroke-width': 1.4,
        }),
        svgEl('path', { d: 'M4 2v8M8 2v8', stroke: 'var(--replay)', 'stroke-width': 1 }),
      );
      break;
    case 'completed':
      svg.append(
        svgEl('path', {
          d: 'M2 6.5 L4.8 9.2 L10.2 3',
          fill: 'none',
          stroke: 'var(--ok)',
          'stroke-width': 1.8,
        }),
      );
      break;
    case 'invalid':
      svg.append(
        svgEl('path', {
          d: 'M6 1.2 L11.2 10.6 H0.8 Z',
          fill: 'none',
          stroke: 'var(--danger)',
          'stroke-width': 1.4,
        }),
        svgEl('path', {
          d: 'M6 4.4v3M6 8.6v.8',
          stroke: 'var(--danger)',
          'stroke-width': 1.4,
        }),
      );
      break;
    case 'cancelled':
    case 'failed':
      svg.append(
        svgEl('path', {
          d: 'M2.8 2.8 L9.2 9.2 M9.2 2.8 L2.8 9.2',
          stroke: 'var(--danger)',
          'stroke-width': 1.7,
        }),
      );
      break;
  }
  return svg;
}

/** 品牌五地层 + 勘探橙钻孔标志（22×22 SVG）。 */
export function brandMarkSvg(size = 22): SVGSVGElement {
  const svg = svgEl('svg', {
    viewBox: '0 0 22 22',
    width: size,
    height: size,
    class: 'brand-strata-mark',
    'aria-hidden': 'true',
  });
  svg.append(
    svgEl('rect', { x: 1, y: 1, width: 20, height: 4, fill: 'var(--c4)' }),
    svgEl('rect', { x: 1, y: 5, width: 20, height: 4, fill: 'var(--c3)' }),
    svgEl('rect', { x: 1, y: 9, width: 20, height: 4, fill: 'var(--c2)' }),
    svgEl('rect', { x: 1, y: 13, width: 20, height: 4, fill: 'var(--c1)' }),
    svgEl('rect', { x: 1, y: 17, width: 20, height: 4, fill: 'var(--c0)' }),
    svgEl('path', { d: 'M7 1 V21', stroke: 'var(--now)', 'stroke-width': 2.2 }),
  );
  return svg;
}
