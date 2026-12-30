import { svgEl } from './core.js';

const CLASS_COLORS = ['var(--c0)', 'var(--c1)', 'var(--c2)', 'var(--c3)', 'var(--c4)'] as const;

export function renderFlowRibbon(
  matrix: readonly (readonly number[])[],
  labels: readonly string[],
  options: { readonly width?: number; readonly height?: number; readonly title?: string } = {},
): SVGSVGElement {
  const width = options.width ?? 420;
  const height = options.height ?? 190;
  const n = Math.min(labels.length, matrix.length);
  const svg = svgEl('svg', {
    viewBox: `0 0 ${width} ${height}`,
    class: 'chart',
    role: 'img',
    'aria-label': options.title ?? '阶层流动流带图',
  });

  if (n === 0) return svg;

  const rowTotals = matrix.slice(0, n).map((row) => row.reduce((a, b) => a + b, 0));
  const colTotals = new Array<number>(n).fill(0);
  let grandTotal = 0;
  for (let r = 0; r < n; r += 1) {
    for (let c = 0; c < n; c += 1) {
      const v = matrix[r]?.[c] ?? 0;
      colTotals[c] = (colTotals[c] ?? 0) + v;
      grandTotal += v;
    }
  }

  if (grandTotal <= 0) {
    svg.append(
      svgEl(
        'text',
        {
          x: width / 2,
          y: height / 2,
          'text-anchor': 'middle',
          class: 'chart-empty-text',
        },
        '当前窗口暂无跨阶层转移事件',
      ),
    );
    return svg;
  }

  const leftX = 62;
  const rightX = width - 62;
  const topY = 22;
  const usableH = height - 34;
  const slotGap = 6;
  const nodeW = 10;

  const scaleH = (usableH - slotGap * Math.max(0, n - 1)) / grandTotal;
  const leftNodes: { y: number; h: number; cursor: number }[] = [];
  const rightNodes: { y: number; h: number; cursor: number }[] = [];

  let ly = topY;
  let ry = topY;
  for (let i = 0; i < n; i += 1) {
    const lh = Math.max(6, (rowTotals[i] ?? 0) * scaleH);
    leftNodes.push({ y: ly, h: lh, cursor: ly });
    ly += lh + slotGap;

    const rh = Math.max(6, (colTotals[i] ?? 0) * scaleH);
    rightNodes.push({ y: ry, h: rh, cursor: ry });
    ry += rh + slotGap;
  }

  // 顶部静默流向读数栏（悬停任意流带时显示精确频次与占比）
  const readoutText = svgEl(
    'text',
    {
      x: width / 2,
      y: 12,
      'text-anchor': 'middle',
      class: 'chart-axis',
      fill: 'var(--ink-2)',
    },
    `总转移 ${grandTotal} 次 · 悬停流带查看明细`,
  );
  const defaultReadout = readoutText.textContent ?? '';
  svg.append(readoutText);

  const ribbonEntries: { readonly el: SVGPathElement; readonly baseOpacity: string }[] = [];

  for (let r = 0; r < n; r += 1) {
    for (let c = 0; c < n; c += 1) {
      const val = matrix[r]?.[c] ?? 0;
      if (val <= 0) continue;
      const src = leftNodes[r];
      const dst = rightNodes[c];
      if (src === undefined || dst === undefined) continue;
      const bandH = Math.max(2, val * scaleH);
      const y1 = src.cursor + bandH / 2;
      const y2 = dst.cursor + bandH / 2;
      src.cursor += bandH;
      dst.cursor += bandH;

      const midX = (leftX + nodeW + rightX) / 2;
      const d = `M${leftX + nodeW},${y1.toFixed(1)} C${midX},${y1.toFixed(1)} ${midX},${y2.toFixed(1)} ${rightX},${y2.toFixed(1)}`;
      const color =
        c > r
          ? (CLASS_COLORS[c] ?? 'var(--c2)')
          : c < r
            ? 'var(--now-ink)'
            : (CLASS_COLORS[r] ?? 'var(--c0)');
      const baseOpacity = c === r ? '0.22' : '0.68';
      const srcLabel = labels[r] ?? `C${r}`;
      const dstLabel = labels[c] ?? `C${c}`;
      const dirTag = c > r ? '上行' : c < r ? '下行' : '同层';
      const sharePct = ((val / grandTotal) * 100).toFixed(1);
      const tip = `${srcLabel} → ${dstLabel}（${dirTag}）· ${val} 次 (${sharePct}%)`;

      const pathEl = svgEl('path', {
        d,
        fill: 'none',
        stroke: color,
        'stroke-width': bandH.toFixed(1),
        'stroke-opacity': baseOpacity,
        class: 'flow-ribbon-band',
        style: 'cursor:pointer',
      });
      pathEl.append(svgEl('title', {}, tip));
      ribbonEntries.push({ el: pathEl, baseOpacity });
      pathEl.addEventListener('mouseenter', () => {
        for (const item of ribbonEntries) {
          item.el.setAttribute('stroke-opacity', item.el === pathEl ? '0.94' : '0.12');
        }
        readoutText.textContent = tip;
        readoutText.setAttribute('fill', 'var(--ink-1)');
      });
      pathEl.addEventListener('mouseleave', () => {
        for (const item of ribbonEntries) {
          item.el.setAttribute('stroke-opacity', item.baseOpacity);
        }
        readoutText.textContent = defaultReadout;
        readoutText.setAttribute('fill', 'var(--ink-2)');
      });
      svg.append(pathEl);
    }
  }

  // 纵向标签防撞（低频末端阶级如 C3/C4 保持最小 11.5px 间距）
  const placeNonCollidingY = (centers: readonly number[]): number[] => {
    const out: number[] = [];
    const minGap = 11.5;
    for (let i = 0; i < centers.length; i += 1) {
      const target = centers[i] ?? topY;
      const prev = i > 0 ? out[i - 1]! : -Infinity;
      out.push(Math.max(target, prev + minGap));
    }
    const maxY = height - 4;
    if (out.length > 0 && out[out.length - 1]! > maxY) {
      out[out.length - 1] = maxY;
      for (let i = out.length - 2; i >= 0; i -= 1) {
        out[i] = Math.min(out[i]!, out[i + 1]! - minGap);
      }
    }
    return out;
  };

  const leftLabelYs = placeNonCollidingY(leftNodes.map((nd) => nd.y + nd.h / 2 + 3));
  const rightLabelYs = placeNonCollidingY(rightNodes.map((nd) => nd.y + nd.h / 2 + 3));

  for (let i = 0; i < n; i += 1) {
    const ln = leftNodes[i];
    const rn = rightNodes[i];
    const color = CLASS_COLORS[i] ?? 'var(--c0)';
    const label = labels[i] ?? `C${i}`;
    if (ln !== undefined) {
      svg.append(
        svgEl('rect', { x: leftX, y: ln.y, width: nodeW, height: ln.h, rx: 1, fill: color }),
        svgEl(
          'text',
          {
            x: leftX - 6,
            y: (leftLabelYs[i] ?? ln.y + ln.h / 2 + 3).toFixed(1),
            'text-anchor': 'end',
            class: 'chart-axis',
          },
          `${label} (${rowTotals[i] ?? 0})`,
        ),
      );
    }
    if (rn !== undefined) {
      svg.append(
        svgEl('rect', { x: rightX, y: rn.y, width: nodeW, height: rn.h, rx: 1, fill: color }),
        svgEl(
          'text',
          {
            x: rightX + nodeW + 6,
            y: (rightLabelYs[i] ?? rn.y + rn.h / 2 + 3).toFixed(1),
            'text-anchor': 'start',
            class: 'chart-axis',
          },
          `${label} (${colTotals[i] ?? 0})`,
        ),
      );
    }
  }

  return svg;
}
