import type { TickStats } from '../../core/macros/tick-metrics.js';
import { emptyChart, svgEl } from './core.js';
import { hoveredTick } from './crosshair.js';
import { lttb } from './lttb.js';

export type PhaseYAxis = 'segregation' | 'gini';

export function renderPhasePortrait(
  rows: readonly TickStats[],
  options: {
    readonly yAxis?: PhaseYAxis;
    readonly ghostRows?: readonly TickStats[];
    readonly width?: number;
    readonly height?: number;
  } = {},
): SVGSVGElement {
  const yAxis = options.yAxis ?? 'segregation';
  if (rows.length === 0) {
    return emptyChart('尚无该窗口相空间数据', { height: options.height ?? 210 });
  }
  const width = options.width ?? 460;
  const height = options.height ?? 210;
  const left = 44;
  const top = 22;
  const boxW = width - 60;
  const boxH = height - 50;

  const yMin = yAxis === 'segregation' ? -0.2 : 0;
  const yMax = yAxis === 'segregation' ? 0.65 : 1;

  const xOf = (o: number): number => left + Math.min(1, Math.max(0, o)) * boxW;
  const yOf = (val: number): number => {
    const ratio = (Math.min(yMax, Math.max(yMin, val)) - yMin) / (yMax - yMin);
    return top + (1 - ratio) * boxH;
  };
  const yVal = (row: TickStats): number => (yAxis === 'segregation' ? row.segregation : row.gini);

  const svg = svgEl('svg', {
    viewBox: `0 0 ${width} ${height}`,
    class: 'chart',
    role: 'img',
    'aria-label': `相空间轨迹图 O vs ${yAxis === 'segregation' ? 'S' : 'G'}`,
  });

  for (let i = 0; i <= 4; i += 1) {
    const y = top + (boxH * i) / 4;
    const val = yMax - ((yMax - yMin) * i) / 4;
    svg.append(
      svgEl('line', {
        x1: left,
        y1: y,
        x2: left + boxW,
        y2: y,
        stroke: i === 4 ? 'var(--ink-1)' : 'var(--rule)',
      }),
      svgEl(
        'text',
        { x: left - 6, y: y + 3, 'text-anchor': 'end', class: 'chart-axis' },
        val.toFixed(2),
      ),
    );
    const x = left + (boxW * i) / 4;
    svg.append(
      svgEl('line', {
        x1: x,
        y1: top + boxH,
        x2: x,
        y2: top + boxH + 4,
        stroke: 'var(--ink-1)',
      }),
      svgEl(
        'text',
        { x, y: top + boxH + 14, 'text-anchor': 'middle', class: 'chart-axis' },
        (i * 0.25).toFixed(2),
      ),
    );
  }
  svg.append(
    svgEl('line', { x1: left, y1: top, x2: left, y2: top + boxH, stroke: 'var(--ink-1)' }),
  );

  // D1 参考质心（仅在 S 轴展示；右端文字自动向内夹紧防止逼近右框）
  if (yAxis === 'segregation') {
    const centroids = [
      { label: 'D1 体制 I', o: 0.672, s: 0.257 },
      { label: 'D1 体制 II', o: 0.901, s: 0.016 },
    ];
    for (const c of centroids) {
      const cx = xOf(c.o);
      const cy = yOf(c.s);
      const labelX = Math.min(left + boxW - 28, Math.max(left + 28, cx));
      const ring = svgEl('circle', {
        cx,
        cy,
        r: 7,
        fill: 'transparent',
        stroke: 'var(--ink-3)',
        'stroke-dasharray': '2 2',
        'stroke-width': 1.2,
      });
      ring.append(
        svgEl('title', {}, `${c.label} 参考质心 · O=${c.o.toFixed(3)}, S=${c.s.toFixed(3)}`),
      );
      svg.append(
        ring,
        svgEl(
          'text',
          { x: labelX.toFixed(1), y: cy - 10, 'text-anchor': 'middle', class: 'chart-axis' },
          c.label,
        ),
      );
    }
  }

  const buildPath = (src: readonly TickStats[]): string => {
    const sampled =
      src.length > 260
        ? lttb(
            src.map((r) => ({ x: r.openness, y: yVal(r) })),
            260,
          )
        : src.map((r) => ({ x: r.openness, y: yVal(r) }));
    return sampled
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'}${xOf(p.x).toFixed(1)},${yOf(p.y).toFixed(1)}`)
      .join(' ');
  };

  if (options.ghostRows !== undefined && options.ghostRows.length > 0) {
    svg.append(
      svgEl('path', {
        d: buildPath(options.ghostRows),
        fill: 'none',
        stroke: 'var(--ink-3)',
        'stroke-width': 1.2,
        'stroke-dasharray': '3 3',
        'stroke-opacity': 0.55,
      }),
    );
  }

  svg.append(
    svgEl('path', {
      d: buildPath(rows),
      fill: 'none',
      stroke: 'var(--c2)',
      'stroke-width': 1.85,
      'stroke-linejoin': 'round',
    }),
  );

  const first = rows[0]!;
  const last = rows[rows.length - 1]!;
  const yStart = yVal(first);
  const yEnd = yVal(last);
  const ySymbol = yAxis === 'segregation' ? 'S' : 'G';
  const startDot = svgEl('circle', {
    cx: xOf(first.openness),
    cy: yOf(yStart),
    r: 3.5,
    fill: 'var(--surface)',
    stroke: 'var(--ink-1)',
    'stroke-width': 1.5,
  });
  startDot.append(
    svgEl(
      'title',
      {},
      `起点 t=${first.tick} · O=${first.openness.toFixed(3)} · ${ySymbol}=${yStart.toFixed(3)}`,
    ),
  );
  const endDot = svgEl('circle', {
    cx: xOf(last.openness),
    cy: yOf(yEnd),
    r: 4.5,
    fill: 'var(--now)',
    stroke: 'var(--ink-1)',
    'stroke-width': 1.2,
  });
  endDot.append(
    svgEl(
      'title',
      {},
      `末端 t=${last.tick} · O=${last.openness.toFixed(3)} · ${ySymbol}=${yEnd.toFixed(3)}`,
    ),
  );
  svg.append(
    startDot,
    endDot,
    svgEl(
      'text',
      { x: left + 4, y: 12, class: 'chart-label' },
      yAxis === 'segregation' ? 'S (隔离度)' : 'G (基尼系数)',
    ),
    svgEl(
      'text',
      { x: left + boxW, y: height - 4, 'text-anchor': 'end', class: 'chart-axis' },
      'O (制度开放度)',
    ),
  );

  // 跨图联动游标环：悬停任何时序图或沉积时间尺时，实时沿相空间轨迹追踪对应 tick 状态
  const tracker = svgEl('g', {
    class: 'phase-hover-tracker',
    style: 'display:none;pointer-events:none',
  });
  const trackHalo = svgEl('circle', {
    cx: left,
    cy: top,
    r: 7,
    fill: 'var(--now)',
    'fill-opacity': 0.2,
    stroke: 'var(--now)',
    'stroke-width': 1.4,
  });
  const trackDot = svgEl('circle', {
    cx: left,
    cy: top,
    r: 3,
    fill: 'var(--now)',
    stroke: 'var(--surface)',
    'stroke-width': 1,
  });
  const trackBg = svgEl('rect', {
    x: left + 4,
    y: top + 2,
    width: 148,
    height: 17,
    rx: 2,
    fill: 'var(--surface)',
    stroke: 'var(--rule-2)',
    'fill-opacity': 0.96,
  });
  const trackText = svgEl('text', {
    x: left + 10,
    y: top + 13.5,
    class: 'chart-axis',
    fill: 'var(--ink-1)',
  });
  tracker.append(trackHalo, trackDot, trackBg, trackText);

  const showAtTick = (tick: number | null): void => {
    if (tick === null) {
      tracker.style.display = 'none';
      return;
    }
    let lo = 0;
    let hi = rows.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if ((rows[mid]?.tick ?? 0) + 1 < tick) lo = mid + 1;
      else hi = mid;
    }
    const chosenIdx =
      lo > 0 &&
      Math.abs((rows[lo - 1]?.tick ?? 0) + 1 - tick) < Math.abs((rows[lo]?.tick ?? 0) + 1 - tick)
        ? lo - 1
        : lo;
    const row = rows[chosenIdx];
    if (row === undefined) {
      tracker.style.display = 'none';
      return;
    }
    const px = xOf(row.openness);
    const py = yOf(yVal(row));
    trackHalo.setAttribute('cx', px.toFixed(1));
    trackHalo.setAttribute('cy', py.toFixed(1));
    trackDot.setAttribute('cx', px.toFixed(1));
    trackDot.setAttribute('cy', py.toFixed(1));
    const summary = `t ${row.tick + 1} · O ${row.openness.toFixed(3)} · ${ySymbol} ${yVal(row).toFixed(3)}`;
    trackText.textContent = summary;
    const approxW = Math.min(boxW - 8, Math.max(116, summary.length * 5.8 + 14));
    const bx = left + boxW - approxW - 2;
    trackBg.setAttribute('x', Math.max(left + 2, bx).toFixed(1));
    trackBg.setAttribute('width', approxW.toFixed(1));
    trackText.setAttribute('x', (Math.max(left + 2, bx) + 6).toFixed(1));
    tracker.style.display = '';
  };

  let unsub: (() => void) | null = null;
  unsub = hoveredTick.subscribe((tick) => {
    if (!svg.isConnected) {
      unsub?.();
      unsub = null;
      return;
    }
    showAtTick(tick);
  });

  // 悬停相空间本身时，捕捉最近轨迹样本并反向广播至全部时序图与沉积时间尺
  const hitStride = Math.max(1, Math.floor(rows.length / 260));
  const hitOverlay = svgEl('rect', {
    x: left,
    y: top,
    width: boxW,
    height: boxH,
    fill: 'transparent',
    style: 'cursor:crosshair',
  });
  hitOverlay.addEventListener('mousemove', (event: MouseEvent) => {
    const ctm = svg.getScreenCTM();
    if (ctm === null) return;
    const mx = (event.clientX - ctm.e) / ctm.a;
    const my = (event.clientY - ctm.f) / ctm.d;
    let bestRow: TickStats | null = null;
    let bestDistSq = Infinity;
    for (let i = 0; i < rows.length; i += hitStride) {
      const r = rows[i]!;
      const dx = xOf(r.openness) - mx;
      const dy = yOf(yVal(r)) - my;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestDistSq) {
        bestDistSq = d2;
        bestRow = r;
      }
    }
    const lastRow = rows[rows.length - 1];
    if (lastRow !== undefined) {
      const dx = xOf(lastRow.openness) - mx;
      const dy = yOf(yVal(lastRow)) - my;
      if (dx * dx + dy * dy < bestDistSq) bestRow = lastRow;
    }
    if (bestRow !== null) {
      hoveredTick.set(bestRow.tick + 1);
    }
  });
  hitOverlay.addEventListener('mouseleave', () => {
    hoveredTick.set(null);
  });

  // 把命中底板插在轨迹路径与标记圆点之下，让质心与起止点原生 <title> 提示仍可触发
  svg.insertBefore(hitOverlay, svg.querySelector('path') ?? startDot);
  svg.append(tracker);
  return svg;
}
